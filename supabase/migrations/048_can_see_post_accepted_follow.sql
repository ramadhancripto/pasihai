-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 048: can_see_post requires an ACCEPTED follow
--
-- Supports Phase 5. Depends on 047 (follows.status).
--
-- ── The hole 047 would otherwise open ───────────────────────
-- 007b's "followers" branch was:
--
--     IF EXISTS (SELECT 1 FROM follows
--                WHERE follower_id = v_user AND followee_id = post_row.author_id)
--     THEN RETURN TRUE;
--
-- With follow requests introduced in 047, that EXISTS matches a PENDING
-- row too. A stranger could request to follow a private account, and the
-- request itself would immediately unlock every 'followers'-visibility post.
-- The privacy setting would be decorative.
--
-- The fix is to require status = 'accepted' everywhere a follow is treated
-- as granting access. This is the only visibility function in the schema,
-- so fixing it here fixes posts, comments, reactions and storage at once —
-- they all call can_see_post().
--
-- ── Also: a private account's posts ─────────────────────────
-- A user can set is_private = true while having older 'public' posts. Those
-- rows would stay world-readable. A private account means "my posts are for
-- people I approved", so the function now gates public rows behind the same
-- accepted-follow check when the author is private.
--
-- The author always sees their own posts (unchanged, and checked first).
--
-- Safety: replaces one function body; no table or data change.
--         Strictly narrows visibility for everyone except the author.
-- Rollback: re-run 007b_update_can_see_post.sql.
-- ══════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.can_see_post(post_row public.posts)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_author_private boolean;
BEGIN
  -- 1. The author always sees their own posts, deleted or not, private or
  --    not. This branch is unchanged from 007b and must stay first: it is
  --    what makes soft-delete and post management possible at all.
  IF post_row.author_id = v_user THEN RETURN TRUE; END IF;

  -- 2. Nobody else sees a soft-deleted post.
  IF post_row.deleted_at IS NOT NULL THEN RETURN FALSE; END IF;

  -- 3. Is the author a private account?
  SELECT p.is_private INTO v_author_private
  FROM public.profiles p WHERE p.user_id = post_row.author_id;

  -- 4. Explicit per-post privacy wins regardless of the account setting.
  IF post_row.visibility = 'private' THEN RETURN FALSE; END IF;

  -- 5. Public post on a private account: restricted to accepted followers
  --    and friends. A pending request must NOT qualify.
  IF post_row.visibility = 'public' AND v_author_private THEN
    IF EXISTS (
      SELECT 1 FROM public.follows f
      WHERE f.follower_id = v_user
        AND f.followee_id = post_row.author_id
        AND f.status = 'accepted'
    ) THEN RETURN TRUE; END IF;
    IF EXISTS (
      SELECT 1 FROM public.friendships fr
      WHERE fr.status = 'accepted'
        AND ((fr.requester_id = post_row.author_id AND fr.addressee_id = v_user)
          OR (fr.addressee_id = post_row.author_id AND fr.requester_id = v_user))
    ) THEN RETURN TRUE; END IF;
    RETURN FALSE;
  END IF;

  -- 6. Public post on a public account.
  IF post_row.visibility = 'public' THEN RETURN TRUE; END IF;

  -- 7. Followers-only post: friends, or an ACCEPTED follow.
  IF post_row.visibility = 'followers' THEN
    IF EXISTS (
      SELECT 1 FROM public.friendships fr
      WHERE fr.status = 'accepted'
        AND ((fr.requester_id = post_row.author_id AND fr.addressee_id = v_user)
          OR (fr.addressee_id = post_row.author_id AND fr.requester_id = v_user))
    ) THEN RETURN TRUE; END IF;

    -- status = 'accepted' is the whole point of this migration: a pending
    -- request must never unlock a followers-only post.
    IF EXISTS (
      SELECT 1 FROM public.follows f
      WHERE f.follower_id = v_user
        AND f.followee_id = post_row.author_id
        AND f.status = 'accepted'
    ) THEN RETURN TRUE; END IF;

    RETURN FALSE;
  END IF;

  -- 8. Fail closed on any visibility value we do not recognise.
  RETURN FALSE;
END;
$$;

-- Keep the same lock-down as every other definer function (042's rule):
-- anon must not be able to call this, and the body must not resolve
-- anything through a caller-controlled search_path.
REVOKE ALL ON FUNCTION public.can_see_post(public.posts) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_see_post(public.posts) FROM anon;
GRANT EXECUTE ON FUNCTION public.can_see_post(public.posts) TO authenticated;

COMMIT;

-- ══════════════════════════════════════════════════════════════
-- VERIFY
-- ══════════════════════════════════════════════════════════════

-- 1. The function must be SECURITY DEFINER with a pinned, empty search_path.
SELECT proname, prosecdef, proconfig
FROM pg_proc WHERE proname = 'can_see_post';

-- 2. It must mention 'accepted' — a follow only grants access once approved.
SELECT position('accepted' in prosrc) > 0 AS requires_accepted
FROM pg_proc WHERE proname = 'can_see_post';

-- 3. anon must not hold EXECUTE.
SELECT has_function_privilege('anon', 'public.can_see_post(public.posts)', 'EXECUTE') AS anon_exec;

-- 4. is_private must actually be consulted.
SELECT position('is_private' in prosrc) > 0 AS honours_private_account
FROM pg_proc WHERE proname = 'can_see_post';
