-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 080: Live RPC contract completion
--
-- Adds the five RPCs that live repositories / services already call
-- but no migration defines:
--   private_channel_get_identity_mode(uuid)   → text
--   community_clear_draft(uuid)                → jsonb
--   get_mutual_friends(uuid)                   → table("userId", …)
--   get_interaction_score(uuid, uuid)          → numeric
--   get_relationship_strength(uuid, uuid)      → numeric
--
-- Security: every function is SECURITY DEFINER with a pinned
-- search_path, requires an authenticated actor, and is granted to
-- `authenticated` only. No RLS policy or table grant is relaxed.
--
-- Dependency: 001 (profiles), 002/067 (follows.status), 003 (posts),
--             004 (reactions), 009 (comments), 014/076 (spaces +
--             private_channel_member_active), 077 (community_drafts)
-- Rollback:
--   DROP FUNCTION IF EXISTS public.get_relationship_strength(uuid, uuid);
--   DROP FUNCTION IF EXISTS public.get_interaction_score(uuid, uuid);
--   DROP FUNCTION IF EXISTS public.get_mutual_friends(uuid);
--   DROP FUNCTION IF EXISTS public.community_clear_draft(uuid);
--   DROP FUNCTION IF EXISTS public.private_channel_get_identity_mode(uuid);
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ── Read the channel-wide identity mode ──────────────────────
-- Reads the value written by private_channel_set_identity_mode(076).
-- Returns a bare text value ('personal'|'channel'|'hidden') because
-- spacesService.getIdentity() treats the result as a string.
CREATE OR REPLACE FUNCTION public.private_channel_get_identity_mode(p_space uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_cfg jsonb;
  v_mode text;
BEGIN
  IF v_actor IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT s.private_config INTO v_cfg
  FROM public.spaces s
  WHERE s.id = p_space AND s.deleted_at IS NULL;

  IF NOT FOUND OR v_cfg IS NULL THEN
    RETURN 'personal';
  END IF;

  IF NOT public.private_channel_member_active(p_space, v_actor) THEN
    RETURN 'personal';
  END IF;

  v_mode := v_cfg->>'identityMode';
  IF v_mode IS NULL OR v_mode NOT IN ('personal', 'channel', 'hidden') THEN
    v_mode := 'personal';
  END IF;

  RETURN v_mode;
END;
$$;

-- ── Clear the caller's own community draft ───────────────────
-- The UI checks `cleared` for its toast, so report whether a row
-- was actually removed. Only the caller's row is ever deleted.
CREATE OR REPLACE FUNCTION public.community_clear_draft(p_space uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_removed integer := 0;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;

  DELETE FROM public.community_drafts d
  WHERE d.space_id = p_space AND d.user_id = v_actor;

  GET DIAGNOSTICS v_removed = ROW_COUNT;

  RETURN jsonb_build_object(
    'ok', true,
    'cleared', v_removed > 0,
    'removed', v_removed
  );
END;
$$;

-- ── Mutual (accepted, two-way) follows ───────────────────────
-- Returned key is "userId" because the delivery engine reads
-- friend.userId. The follow graph is already readable by any
-- authenticated user (002 follows_select_all), so this adds no
-- visibility beyond the table policy.
CREATE OR REPLACE FUNCTION public.get_mutual_friends(p_user_id uuid)
RETURNS TABLE("userId" uuid, username text, display_name text, avatar_tone text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR p_user_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT p.user_id AS "userId", p.username, p.display_name, p.avatar_tone
  FROM public.follows f1
  JOIN public.follows f2
    ON f2.follower_id = f1.followee_id
   AND f2.followee_id = f1.follower_id
  JOIN public.profiles p ON p.user_id = f1.followee_id
  WHERE f1.follower_id = p_user_id
    AND f1.status = 'accepted'
    AND f2.status = 'accepted'
    AND p.deleted_at IS NULL
  ORDER BY p.display_name, p.user_id;
END;
$$;

-- ── Interaction score between two accounts (0..1) ────────────
-- Counts reactions and comments the two accounts exchanged on
-- each other's posts. Only a party to the pair may ask; anyone
-- else gets 0. Normalised at 50 interactions = 1.0.
CREATE OR REPLACE FUNCTION public.get_interaction_score(p_user1 uuid, p_user2 uuid)
RETURNS numeric
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_total numeric := 0;
BEGIN
  IF v_actor IS NULL
     OR p_user1 IS NULL
     OR p_user2 IS NULL
     OR p_user1 = p_user2
     OR v_actor NOT IN (p_user1, p_user2) THEN
    RETURN 0;
  END IF;

  SELECT COUNT(*)::numeric INTO v_total
  FROM public.reactions r
  JOIN public.posts p ON p.id = r.post_id
  WHERE (r.user_id = p_user1 AND p.author_id = p_user2)
     OR (r.user_id = p_user2 AND p.author_id = p_user1);

  v_total := v_total + (
    SELECT COUNT(*)::numeric
    FROM public.comments c
    JOIN public.posts p ON p.id = c.post_id
    WHERE c.deleted_at IS NULL
      AND ((c.author_id = p_user1 AND p.author_id = p_user2)
        OR (c.author_id = p_user2 AND p.author_id = p_user1))
  );

  RETURN LEAST(1.0, v_total / 50.0);
END;
$$;

-- ── Relationship strength between two accounts (0..1) ────────
-- 0.5 for a mutual accepted follow, 0.25 for a one-way accepted
-- follow, plus half of the interaction score; capped at 1.0.
CREATE OR REPLACE FUNCTION public.get_relationship_strength(p_user1 uuid, p_user2 uuid)
RETURNS numeric
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_forward boolean := false;
  v_back boolean := false;
  v_base numeric := 0;
BEGIN
  IF v_actor IS NULL
     OR p_user1 IS NULL
     OR p_user2 IS NULL
     OR p_user1 = p_user2
     OR v_actor NOT IN (p_user1, p_user2) THEN
    RETURN 0;
  END IF;

  SELECT EXISTS (
           SELECT 1 FROM public.follows f
           WHERE f.follower_id = p_user1
             AND f.followee_id = p_user2
             AND f.status = 'accepted'
         ),
         EXISTS (
           SELECT 1 FROM public.follows f
           WHERE f.follower_id = p_user2
             AND f.followee_id = p_user1
             AND f.status = 'accepted'
         )
  INTO v_forward, v_back;

  IF v_forward AND v_back THEN
    v_base := 0.5;
  ELSIF v_forward OR v_back THEN
    v_base := 0.25;
  END IF;

  RETURN LEAST(
    1.0,
    v_base + 0.5 * public.get_interaction_score(p_user1, p_user2)
  );
END;
$$;

-- ── Grants: authenticated only ───────────────────────────────
REVOKE ALL ON FUNCTION public.private_channel_get_identity_mode(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.community_clear_draft(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.get_mutual_friends(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.get_interaction_score(uuid, uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.get_relationship_strength(uuid, uuid) FROM public, anon;

GRANT EXECUTE ON FUNCTION public.private_channel_get_identity_mode(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.community_clear_draft(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_mutual_friends(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_interaction_score(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_relationship_strength(uuid, uuid) TO authenticated;

COMMIT;
