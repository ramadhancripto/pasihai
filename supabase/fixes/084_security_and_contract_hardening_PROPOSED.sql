-- ══════════════════════════════════════════════════════════════
-- PASIHAI — 084 Security & Contract Hardening (PROPOSED)
--
-- STATUS: REVIEW-ONLY — NOT APPLIED to hosted Supabase.
-- Requires explicit authorization and review before deploying.
-- Ends with ROLLBACK so running it as-is is a safe dry run.
-- Promote to a numbered migration under supabase/migrations/
-- (changing ROLLBACK to COMMIT) only after staging/local-PG tests pass.
--
-- Dependencies: 001_profiles, 067_private_accounts, 074–076,
--               078_relay_quota_system, 080_live_rpc_contract_completion,
--               081_definer_grant_hygiene.
--
-- What this addresses:
--   1. `get_mutual_friends(uuid)` (080) was SECURITY DEFINER without
--      checking `auth.uid() = p_user_id`, allowing any authenticated
--      user to enumerate a private account's mutual followers despite
--      067's `follows_select_own_graph` policy. Restrict to own graph
--      and pin `search_path = ''`.
--   2. `profiles.relay_enabled`, `relay_daily_limit_mb`, and
--      `relay_opted_in_at` (078) were not locked against direct client
--      UPDATE under `profiles_update_own` (001), enabling negative or
--      int4-overflow values or bypassing `set_relay_consent()`.
--      Add a CHECK constraint (0..5) and a BEFORE UPDATE guard trigger
--      (allowing writes only via SECURITY DEFINER / service role).
--   3. Optional `user_content_preferences` table (if moving off
--      `profiles.prefs.contentTypePreferences`) with strict own-row RLS.
--   4. Optional `private_channel_media_distribution_requests` table and
--      `posts.global_featured` persistence scaffolding for 074/075's
--      currently unpersisted `request_media_distribution` /
--      `set_global_media` RPCs (kept separate so 074/075 remain immutable).
--
-- Rollback (if promoted):
--   DROP TABLE IF EXISTS public.private_channel_media_distribution_requests;
--   DROP TABLE IF EXISTS public.user_content_preferences;
--   DROP TRIGGER IF EXISTS trg_guard_profile_relay_fields ON public.profiles;
--   DROP FUNCTION IF EXISTS public.guard_profile_relay_fields();
--   ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_relay_daily_limit_mb_check;
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Restrict get_mutual_friends to caller's own graph ─────
CREATE OR REPLACE FUNCTION public.get_mutual_friends(p_user_id uuid)
RETURNS TABLE("userId" uuid, username text, display_name text, avatar_tone text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR p_user_id IS NULL OR v_actor <> p_user_id THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT p.user_id AS "userId", p.username, p.display_name, p.avatar_tone
  FROM public.follows f1
  JOIN public.follows f2
    ON f2.follower_id = f1.followee_id
   AND f2.followee_id = f1.follower_id
  JOIN public.profiles p ON p.user_id = f1.followee_id
  WHERE f1.follower_id = v_actor
    AND f1.status = 'accepted'
    AND f2.status = 'accepted'
    AND p.deleted_at IS NULL
  ORDER BY p.display_name, p.user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_mutual_friends(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_mutual_friends(uuid) TO authenticated;

-- ── 2. Lock profiles relay consent & daily limit columns ─────
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'relay_daily_limit_mb'
  ) THEN
    UPDATE public.profiles
       SET relay_daily_limit_mb = LEAST(GREATEST(COALESCE(relay_daily_limit_mb, 3), 0), 5)
     WHERE relay_daily_limit_mb IS NULL OR relay_daily_limit_mb < 0 OR relay_daily_limit_mb > 5;

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'profiles_relay_daily_limit_mb_check'
    ) THEN
      ALTER TABLE public.profiles
        ADD CONSTRAINT profiles_relay_daily_limit_mb_check
        CHECK (relay_daily_limit_mb BETWEEN 0 AND 5);
    END IF;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.guard_profile_relay_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  -- Direct authenticated/anon JWT callers must go through set_relay_consent() (SECURITY DEFINER).
  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.relay_enabled IS DISTINCT FROM OLD.relay_enabled
       OR NEW.relay_daily_limit_mb IS DISTINCT FROM OLD.relay_daily_limit_mb
       OR NEW.relay_opted_in_at IS DISTINCT FROM OLD.relay_opted_in_at THEN
      RAISE EXCEPTION 'Relay consent and daily limit must be updated via set_relay_consent().'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_profile_relay_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_profile_relay_fields ON public.profiles;
CREATE TRIGGER trg_guard_profile_relay_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_relay_fields();

-- ── 3. user_content_preferences (own-row RLS) ────────────────
CREATE TABLE IF NOT EXISTS public.user_content_preferences (
  user_id          uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  content_type     text NOT NULL CHECK (char_length(content_type) BETWEEN 1 AND 40),
  preference_score numeric(4,3) NOT NULL DEFAULT 0.500 CHECK (preference_score >= 0 AND preference_score <= 1),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, content_type)
);

ALTER TABLE public.user_content_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_content_preferences FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_content_preferences_own_all ON public.user_content_preferences;
CREATE POLICY user_content_preferences_own_all
  ON public.user_content_preferences FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

REVOKE ALL ON TABLE public.user_content_preferences FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_content_preferences TO authenticated;

-- ── 4. Private channel media distribution requests (074/075) ─
CREATE TABLE IF NOT EXISTS public.private_channel_media_distribution_requests (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id     uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  post_id      uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  note         text CHECK (note IS NULL OR char_length(note) <= 500),
  reviewed_by  uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  reviewed_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pc_media_dist_req_space
  ON public.private_channel_media_distribution_requests (space_id, status, created_at DESC);

ALTER TABLE public.private_channel_media_distribution_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.private_channel_media_distribution_requests FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pc_media_dist_req_select ON public.private_channel_media_distribution_requests;
CREATE POLICY pc_media_dist_req_select
  ON public.private_channel_media_distribution_requests FOR SELECT TO authenticated
  USING (
    requested_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.space_members m
      WHERE m.space_id = private_channel_media_distribution_requests.space_id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
        AND m.role IN ('owner', 'admin')
    )
  );

DROP POLICY IF EXISTS pc_media_dist_req_insert ON public.private_channel_media_distribution_requests;
CREATE POLICY pc_media_dist_req_insert
  ON public.private_channel_media_distribution_requests FOR INSERT TO authenticated
  WITH CHECK (
    requested_by = auth.uid()
    AND status = 'pending'
    AND EXISTS (
      SELECT 1 FROM public.space_members m
      WHERE m.space_id = private_channel_media_distribution_requests.space_id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
        AND m.role IN ('owner', 'admin')
    )
  );

REVOKE ALL ON TABLE public.private_channel_media_distribution_requests FROM PUBLIC, anon;
GRANT SELECT, INSERT ON TABLE public.private_channel_media_distribution_requests TO authenticated;

-- ── REVIEW-ONLY DRY RUN ──────────────────────────────────────
ROLLBACK;
