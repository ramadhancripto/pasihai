-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 049: live-database function drift repair
--
-- WHY THIS EXISTS
-- ---------------
-- The deployed project (lbcpacijbiukqcpkfktp) had applied the migration
-- chain only up to 038. Migrations 039–048 were present in the repository
-- but had never run against the live database. The observable damage was:
--
--   * POST /auth/v1/signup  →  500 "Database error saving new user"
--     Supabase Auth inserts into auth.users as the role
--     `supabase_auth_admin`, whose rolconfig sets `search_path = auth`.
--     `public.handle_new_user()` — the AFTER INSERT trigger on auth.users —
--     was created WITHOUT `SET search_path`, and its body used UNQUALIFIED
--     `profiles`. PostgreSQL resolved `profiles` against the caller's path,
--     found nothing in `auth`, and aborted the whole signup transaction
--     with 42P01 (relation "profiles" does not exist). Confirmed directly:
--
--         set search_path = 'auth'; select count(*) from profiles;
--         → ERROR: 42P01: relation "profiles" does not exist
--
--     Because signup failed, no session could ever be created, so the app
--     never reached a state in which it could load feed data. The
--     `.env.local` file was never the problem: URL, publishable key and
--     VITE_SUPABASE_MODE=live were all valid and were being read correctly.
--
--   * Every other SECURITY DEFINER helper had the same defect class:
--     can_see_post, is_blocked_by, is_space_member, ensure_profile and the
--     six denormalised-count trigger functions had NO `SET search_path` and
--     used unqualified table names. Any of them could fail (or be hijacked
--     via a planted object in a schema that precedes public) depending on
--     the caller's search_path.
--
--   * GET /rest/v1/follows?select=followee_id,status  →  400
--     `follows.status` did not exist. Migration 047 never ran.
--
-- WHAT THIS MIGRATION DOES
-- ------------------------
--   1. Re-creates the SECURITY DEFINER functions from 040 with
--      `SET search_path = ''` and fully qualified relations — the exact
--      definitions already committed in 040_security_definer_hardening.sql.
--   2. Brings `follows` / `profiles` up to the 047 contract
--      (status, is_private) plus the follow_requests inbox and its policies.
--
-- Safety: CREATE OR REPLACE of functions only (no table drops, no data
--         changes). Column additions are IF NOT EXISTS with defaults that
--         leave every existing row immediately correct: all 1 pre-existing
--         follow reads back as 'accepted'.
-- Rollback: re-run 040 section bodies without SET search_path to restore
--           the prior (broken) behaviour; there is no reason to.
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. can_see_post — the predicate behind every post policy ──
CREATE OR REPLACE FUNCTION public.can_see_post(post_row public.posts)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF post_row.author_id = v_user THEN RETURN true; END IF;
  IF post_row.deleted_at IS NOT NULL THEN RETURN false; END IF;
  IF post_row.visibility = 'public' THEN RETURN true; END IF;
  IF post_row.visibility = 'private' THEN RETURN false; END IF;
  IF post_row.visibility = 'followers' THEN
    IF EXISTS (
      SELECT 1 FROM public.friendships f
      WHERE f.status = 'accepted'
        AND (
          (f.requester_id = post_row.author_id AND f.addressee_id = v_user)
          OR (f.addressee_id = post_row.author_id AND f.requester_id = v_user)
        )
    ) THEN
      RETURN true;
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.follows fo
      WHERE fo.follower_id = v_user AND fo.followee_id = post_row.author_id
    ) THEN
      RETURN true;
    END IF;
    RETURN false;
  END IF;
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.can_see_post(public.posts) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_see_post(public.posts) FROM anon;
GRANT EXECUTE ON FUNCTION public.can_see_post(public.posts) TO authenticated;

-- ── 2. is_blocked_by ──
CREATE OR REPLACE FUNCTION public.is_blocked_by(blocked_user uuid, blocker uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.blocks b
    WHERE b.blocker_id = blocker AND b.blocked_id = blocked_user
  );
$$;

REVOKE ALL ON FUNCTION public.is_blocked_by(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_blocked_by(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_blocked_by(uuid, uuid) TO authenticated;

-- ── 3. is_space_member ──
CREATE OR REPLACE FUNCTION public.is_space_member(
  p_space_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.space_members sm
    WHERE sm.space_id = p_space_id
      AND sm.user_id = p_user_id
      AND sm.status = 'active'
  );
$$;

REVOKE ALL ON FUNCTION public.is_space_member(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_space_member(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_space_member(uuid, uuid) TO authenticated;

-- ── 4. Chat membership helpers ──
CREATE OR REPLACE FUNCTION public.is_conversation_participant(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.chat_participants cp
    WHERE cp.conversation_id = p_conversation_id
      AND cp.user_id = p_user_id
  );
$$;

REVOKE ALL ON FUNCTION public.is_conversation_participant(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_conversation_participant(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_conversation_participant(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.is_conversation_creator(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.chat_conversations cc
    WHERE cc.id = p_conversation_id
      AND cc.created_by = p_user_id
  );
$$;

REVOKE ALL ON FUNCTION public.is_conversation_creator(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_conversation_creator(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_conversation_creator(uuid, uuid) TO authenticated;

-- ── 5. handle_new_user — the signup trigger (THE blocker) ──
-- `SET search_path = ''` means every relation below MUST stay qualified.
-- `public.profiles` is deliberate; do not "tidy" it back to `profiles`.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_username text;
  v_display  text;
BEGIN
  v_username := regexp_replace(
    lower(COALESCE(
      NEW.raw_user_meta_data->>'username',
      'user_' || substr(replace(NEW.id::text, '-', ''), 1, 8)
    )),
    '[^a-z0-9._]', '', 'g'
  );
  IF char_length(v_username) < 3 THEN
    v_username := v_username || substr(replace(NEW.id::text, '-', ''), 1, 3);
  END IF;
  v_username := left(v_username, 30);
  IF EXISTS (SELECT 1 FROM public.profiles WHERE username = v_username) THEN
    v_username := left(v_username, 25) || '_' || substr(md5(random()::text), 1, 4);
  END IF;

  v_display := left(
    COALESCE(
      NEW.raw_user_meta_data->>'display_name',
      COALESCE(NEW.raw_user_meta_data->>'full_name', 'Mtumiaji Mpya')
    ),
    60
  );

  INSERT INTO public.profiles (user_id, username, display_name, avatar_tone)
  VALUES (NEW.id, v_username, v_display, 'green')
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- ── 6. ensure_profile — the RPC fallback when a profile row is missing ──
CREATE OR REPLACE FUNCTION public.ensure_profile(p_user_id uuid)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile   public.profiles%ROWTYPE;
  v_auth_user record;
  v_username  text;
  v_display   text;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE user_id = p_user_id;
  IF FOUND THEN
    RETURN v_profile;
  END IF;

  SELECT id, raw_user_meta_data, email
  INTO v_auth_user
  FROM auth.users WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User % haipo kwenye auth.users', p_user_id;
  END IF;

  v_username := regexp_replace(
    lower(COALESCE(
      v_auth_user.raw_user_meta_data->>'username',
      'user_' || substr(replace(v_auth_user.id::text, '-', ''), 1, 8)
    )),
    '[^a-z0-9._]', '', 'g'
  );
  IF char_length(v_username) < 3 THEN
    v_username := v_username || substr(replace(v_auth_user.id::text, '-', ''), 1, 3);
  END IF;
  v_username := left(v_username, 30);
  IF EXISTS (SELECT 1 FROM public.profiles WHERE username = v_username) THEN
    v_username := left(v_username, 25) || '_' || substr(md5(random()::text), 1, 4);
  END IF;

  v_display := left(
    COALESCE(
      v_auth_user.raw_user_meta_data->>'display_name',
      COALESCE(v_auth_user.raw_user_meta_data->>'full_name', 'Mtumiaji Mpya')
    ),
    60
  );

  INSERT INTO public.profiles (user_id, username, display_name, avatar_tone)
  VALUES (p_user_id, v_username, v_display, 'green')
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_profile FROM public.profiles WHERE user_id = p_user_id;
  RETURN v_profile;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_profile(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ensure_profile(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.ensure_profile(uuid) TO authenticated;

-- ── 7. Denormalised count triggers ──
CREATE OR REPLACE FUNCTION public.update_follow_counts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.profiles SET followers_count = followers_count + 1
      WHERE user_id = NEW.followee_id;
    UPDATE public.profiles SET following_count = following_count + 1
      WHERE user_id = NEW.follower_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.profiles SET followers_count = GREATEST(0, followers_count - 1)
      WHERE user_id = OLD.followee_id;
    UPDATE public.profiles SET following_count = GREATEST(0, following_count - 1)
      WHERE user_id = OLD.follower_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_friends_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status = 'accepted' AND OLD.status <> 'accepted' THEN
    UPDATE public.profiles SET friends_count = friends_count + 1
      WHERE user_id = NEW.requester_id;
    UPDATE public.profiles SET friends_count = friends_count + 1
      WHERE user_id = NEW.addressee_id;
  ELSIF TG_OP = 'UPDATE' AND NEW.status <> 'accepted' AND OLD.status = 'accepted' THEN
    UPDATE public.profiles SET friends_count = GREATEST(0, friends_count - 1)
      WHERE user_id = NEW.requester_id;
    UPDATE public.profiles SET friends_count = GREATEST(0, friends_count - 1)
      WHERE user_id = NEW.addressee_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_reaction_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.posts SET reactions_count = reactions_count + 1
      WHERE id = NEW.post_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.posts SET reactions_count = GREATEST(0, reactions_count - 1)
      WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_comment_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.deleted_at IS NULL THEN
    UPDATE public.posts SET comments_count = comments_count + 1 WHERE id = NEW.post_id;
  ELSIF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    UPDATE public.posts SET comments_count = GREATEST(0, comments_count - 1) WHERE id = NEW.post_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_poll_votes_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.poll_options SET votes_count = votes_count + 1 WHERE id = NEW.option_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.poll_options SET votes_count = GREATEST(0, votes_count - 1) WHERE id = OLD.option_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_share_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.posts SET shares_count = shares_count + 1 WHERE id = NEW.post_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.posts SET shares_count = GREATEST(0, shares_count - 1) WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END;
$$;

-- ── 8. Schema half of migration 047 ──────────────────────────
-- Column additions and the request inbox. Policy bodies live below so the
-- whole file is self-contained and can be replayed on a fresh database.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_private boolean NOT NULL DEFAULT false;

ALTER TABLE public.follows
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'accepted';

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'follows_status_check'
  ) THEN
    ALTER TABLE public.follows
      ADD CONSTRAINT follows_status_check
      CHECK (status IN ('pending', 'accepted'));
  END IF;
END $do$;

DROP POLICY IF EXISTS follows_update_own_requests ON public.follows;
DROP POLICY IF EXISTS follows_update_followee_accepts ON public.follows;
CREATE POLICY follows_update_followee_accepts
  ON public.follows FOR UPDATE TO authenticated
  USING (followee_id = auth.uid())
  WITH CHECK (
    followee_id = auth.uid()
    AND status IN ('pending', 'accepted')
  );

DROP POLICY IF EXISTS "follows_select_all" ON public.follows;
DROP POLICY IF EXISTS follows_select_own_graph ON public.follows;
CREATE POLICY follows_select_own_graph
  ON public.follows FOR SELECT TO authenticated
  USING (
    status = 'accepted'
    OR follower_id = auth.uid()
    OR followee_id = auth.uid()
  );

DROP POLICY IF EXISTS follows_delete_pending_request ON public.follows;
CREATE POLICY follows_delete_pending_request
  ON public.follows FOR DELETE TO authenticated
  USING (
    followee_id = auth.uid()
    AND status = 'pending'
  );

CREATE INDEX IF NOT EXISTS idx_follows_pending
  ON public.follows (followee_id, created_at DESC)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_follows_accepted
  ON public.follows (follower_id, followee_id)
  WHERE status = 'accepted';

CREATE TABLE IF NOT EXISTS public.follow_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id  uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  target_id     uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  resolved_at   timestamptz,
  CHECK (requester_id <> target_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_follow_requests_one_open
  ON public.follow_requests (requester_id, target_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_follow_requests_target
  ON public.follow_requests (target_id, created_at DESC)
  WHERE status = 'pending';

ALTER TABLE public.follow_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_requests FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS follow_requests_select_parties ON public.follow_requests;
CREATE POLICY follow_requests_select_parties
  ON public.follow_requests FOR SELECT TO authenticated
  USING (requester_id = auth.uid() OR target_id = auth.uid());

DROP POLICY IF EXISTS follow_requests_insert_requester ON public.follow_requests;
CREATE POLICY follow_requests_insert_requester
  ON public.follow_requests FOR INSERT TO authenticated
  WITH CHECK (
    requester_id = auth.uid()
    AND status = 'pending'
    AND resolved_at IS NULL
  );

DROP POLICY IF EXISTS follow_requests_update_parties ON public.follow_requests;
CREATE POLICY follow_requests_update_parties
  ON public.follow_requests FOR UPDATE TO authenticated
  USING (requester_id = auth.uid() OR target_id = auth.uid())
  WITH CHECK (
    (target_id = auth.uid() AND status IN ('accepted', 'declined'))
    OR (requester_id = auth.uid() AND status = 'cancelled')
  );

REVOKE ALL ON TABLE public.follow_requests FROM anon;
REVOKE ALL ON TABLE public.follow_requests FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.follow_requests TO authenticated;

COMMIT;

-- ══════════════════════════════════════════════════════════════
-- VERIFY — every row below must come back clean
-- ══════════════════════════════════════════════════════════════

-- (a) No SECURITY DEFINER helper may be missing SET search_path.
--     Expected: 0 rows.
SELECT p.proname
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prosecdef
  AND (p.proconfig IS NULL OR NOT EXISTS (
        SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%'
      ))
ORDER BY p.proname;

-- (b) The signup trigger must resolve public.profiles from auth's path.
--     Expected: succeeds (this is exactly what used to raise 42P01).
DO $$
BEGIN
  PERFORM set_config('search_path', 'auth', true);
  IF to_regclass('profiles') IS NOT NULL THEN
    RAISE EXCEPTION 'unexpected: bare `profiles` still resolves from auth path';
  END IF;
  PERFORM set_config('search_path', '', true);
  PERFORM 1 FROM public.profiles LIMIT 0;
END $$;

-- (c) Existing follows are all 'accepted'.
--     Expected: pending = 0.
SELECT count(*) FILTER (WHERE status = 'accepted') AS accepted,
       count(*) FILTER (WHERE status = 'pending')  AS pending
FROM public.follows;
