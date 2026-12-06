-- ══════════════════════════════════════════════════════════════
-- PORT 2026-11-28: faili hili ni 040_security_definer_hardening.sql kutoka branch
--   fix/pasihai-phase1-security-integrity (c397fc4), limehamishiwa namba 058
--   ili lije BAADA ya historia ya local (001–056). Haikuwahi kuendeshwa kwenye
--   hosted DB chini ya namba yake ya awali (docs/LIVE-DB-DRIFT-2026-11-22 ya branch hiyo).
--   Mabadiliko ya port (kama yapo) yamewekwa alama 'PORT-PATCH'.
-- ══════════════════════════════════════════════════════════════
-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 040: SECURITY DEFINER hardening sweep
--
-- Master audit findings P1-H2, P1-H3 and P1-M6.
--
-- Problem: several SECURITY DEFINER functions were created without
--   SET search_path = ''  and/or without REVOKE ... FROM PUBLIC.
-- A SECURITY DEFINER function runs as the table owner. If its body contains
-- an UNQUALIFIED relation name and the caller can create an object with the
-- same name in a schema that precedes it in search_path, the caller can make
-- the owner execute against an attacker-controlled object (CVE-class
-- "search_path injection"). Default EXECUTE is also granted to PUBLIC, so
-- `anon` could call helpers that are only meaningful for `authenticated`.
--
-- Functions hardened here (effective final definitions verified across
-- every migration in the chain):
--   public.can_see_post(posts)              -- called by EVERY post policy
--   public.is_blocked_by(uuid, uuid)        -- called by EVERY post policy
--   public.is_space_member(uuid, uuid)      -- called by EVERY space policy
--   public.is_conversation_participant(uuid, uuid)
--   public.is_conversation_creator(uuid, uuid)
--   public.is_chat_group_owner(uuid, uuid)  -- already had search_path, lacked REVOKE
--   public.ensure_profile(uuid)             -- callable RPC
--   public.handle_new_user()                -- auth trigger
--   public.update_follow_counts()           -- trigger
--   public.update_friends_count()           -- trigger
--   public.update_reaction_count()          -- trigger
--   public.update_comment_count()           -- trigger
--   public.update_poll_votes_count()        -- trigger
--   public.update_share_count()             -- trigger
--
-- Note: public.is_chat_member(uuid, uuid) was already hardened in 031 and is
-- NOT touched here. 032/034 helpers are already exemplary.
--
-- Every body below is byte-for-byte equivalent in behaviour to the original;
-- the ONLY changes are schema qualification, SET search_path = '', and
-- explicit REVOKE/GRANT.
--
-- Safety: idempotent (CREATE OR REPLACE), no data change, no table change.
-- Rollback: recreate the originals from 019/020/026/023/033/025/001/002/007/
--           004/009/010/011.
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ══════════════════════════════════════════════════════════════
-- 1. can_see_post — the single most important predicate in the system
-- ══════════════════════════════════════════════════════════════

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
  -- The author sees ALL of their own posts (including soft-deleted ones,
  -- which they must be able to see in order to manage them).
  IF post_row.author_id = v_user THEN
    RETURN true;
  END IF;
  -- Soft-deleted posts are invisible to everyone else.
  IF post_row.deleted_at IS NOT NULL THEN
    RETURN false;
  END IF;
  -- Public: visible to all.
  IF post_row.visibility = 'public' THEN
    RETURN true;
  END IF;
  -- Private: author only (already handled above).
  IF post_row.visibility = 'private' THEN
    RETURN false;
  END IF;
  -- Followers: friend OR follower.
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

  -- Fail-closed for any unknown visibility value.
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.can_see_post(public.posts) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_see_post(public.posts) FROM anon;
GRANT EXECUTE ON FUNCTION public.can_see_post(public.posts) TO authenticated;

-- ══════════════════════════════════════════════════════════════
-- 2. is_blocked_by
-- ══════════════════════════════════════════════════════════════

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

-- ══════════════════════════════════════════════════════════════
-- 3. is_space_member  (was the worst offender: no search_path, no REVOKE)
-- ══════════════════════════════════════════════════════════════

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
      -- PORT-PATCH: local 047_private_channel_membership iliongeza muda wa
      -- uanachama (expires_at). Toleo la branch lingeuondoa — tunauhifadhi.
      AND (sm.expires_at IS NULL OR sm.expires_at > now())
  );
$$;

REVOKE ALL ON FUNCTION public.is_space_member(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_space_member(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_space_member(uuid, uuid) TO authenticated;

-- ══════════════════════════════════════════════════════════════
-- 4. is_conversation_participant / is_conversation_creator
--    (bodies were already qualified; search_path was `public`, must be '')
-- ══════════════════════════════════════════════════════════════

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

-- ══════════════════════════════════════════════════════════════
-- 5. is_chat_group_owner (had search_path, lacked REVOKE/GRANT)
-- ══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.is_chat_group_owner(
  p_conversation_id uuid,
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
    FROM public.chat_participants cp
    WHERE cp.conversation_id = p_conversation_id
      AND cp.user_id = p_user_id
      AND cp.role = 'owner'
      AND cp.status = 'active'
  );
$$;

REVOKE ALL ON FUNCTION public.is_chat_group_owner(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_chat_group_owner(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_chat_group_owner(uuid, uuid) TO authenticated;

-- ══════════════════════════════════════════════════════════════
-- 6. ensure_profile — callable RPC that reads auth.users
-- ══════════════════════════════════════════════════════════════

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
  -- If the profile already exists, return it.
  SELECT * INTO v_profile FROM public.profiles WHERE user_id = p_user_id;
  IF FOUND THEN
    RETURN v_profile;
  END IF;

  -- No profile — build it from auth.users metadata.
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

-- ══════════════════════════════════════════════════════════════
-- 7. handle_new_user — auth.users trigger
-- ══════════════════════════════════════════════════════════════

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
  -- Sanitize username: lower() FIRST, then strip disallowed characters, then truncate.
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
  VALUES (NEW.id, v_username, v_display, 'green');

  RETURN NEW;
END;
$$;

-- ══════════════════════════════════════════════════════════════
-- 8. Denormalized count triggers
-- ══════════════════════════════════════════════════════════════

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

COMMIT;

-- ══════════════════════════════════════════════════════════════
-- VERIFY
-- ══════════════════════════════════════════════════════════════

-- Every SECURITY DEFINER function in public must have an explicit search_path.
--
-- NOTE (corrected after a live verification run): the array element PostgreSQL
-- returns is the literal text `search_path=""` and NOT `search_path=` followed
-- by an empty string, so the obvious `c <> 'search_path='` test is always true
-- and the query reported every function as unhardened. Compare against the
-- exact stored value instead.
--
-- Two accepted forms:
--   search_path=""              ← the strict form used by 031–034 and 039–042
--   search_path=public, pg_temp ← the form used by the 028/038 relay RPCs
-- Any other value, or none at all, is a finding.
--
-- Expected: 0 rows.
SELECT n.nspname AS schema, p.proname AS function,
       coalesce(array_to_string(p.proconfig, ','), '(no search_path set)') AS config
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prosecdef
  AND p.prokind = 'f'
  AND coalesce(array_to_string(p.proconfig, ','), '')
      NOT IN ('search_path=""', 'search_path=public, pg_temp')
ORDER BY p.proname;

-- No SECURITY DEFINER function in public may still be executable by anon.
-- Expected: 0 rows.
SELECT p.proname AS function, 'anon' AS grantee
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prosecdef
  AND p.prokind = 'f'
  AND has_function_privilege('anon', p.oid, 'EXECUTE')
ORDER BY p.proname;
