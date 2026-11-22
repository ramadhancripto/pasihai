-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 039: Phase 1 authorization repairs
--
-- Fixes three confirmed authorization defects found in the
-- 2026-11-22 master audit (docs/MASTER-AUDIT-2026-11-22.md):
--
--   P1-C1  notifications: INSERT policy allowed ANY authenticated user to
--          write an arbitrary notification into ANY other user's inbox
--          (no constraint on user_id).
--   P1-C3  comments:      INSERT policy had no post-visibility check, so a
--          user could comment on private / blocked / soft-deleted posts.
--   P1-H1  reactions:     INSERT had no post-visibility check and SELECT
--          used `USING (true)`, leaking who reacted to private posts.
--
-- Approach:
--   * Notifications are no longer writable through the table API. All
--     inserts go through a hardened SECURITY DEFINER RPC `notify_user()`
--     that forces actor_id = auth.uid() (no impersonation), validates the
--     target/type/lengths, refuses self-notification, refuses when the
--     target has blocked the actor, and rate-limits per actor.
--   * Comment and reaction INSERT now require `can_see_post()` — the SAME
--     predicate their SELECT policies already used. This closes the gap
--     between "can read" and "can write".
--   * Reaction SELECT is scoped to visible posts only.
--
-- Safety:
--   * Idempotent: DROP POLICY IF EXISTS + CREATE POLICY, CREATE OR REPLACE FUNCTION.
--   * No table is dropped, no data is deleted, no column changes.
--   * Backward compatible: legitimate notification types and payload
--     shapes are unchanged; only the write path changes.
--
-- Rollback:
--   Recreate the original three policies from 013/009/004 and
--   DROP FUNCTION public.notify_user(uuid, text, text, text, uuid);
--
-- Dependency: 003 (posts, can_see_post), 004 (reactions), 008 (blocks),
--             009 (comments), 013 (notifications), 019 (can_see_post),
--             020 (is_blocked_by)
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ══════════════════════════════════════════════════════════════
-- 1. notify_user — the ONLY way to create a notification
-- ══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.notify_user(
  p_target_user uuid,
  p_type        text,
  p_title       text,
  p_body        text DEFAULT NULL,
  p_post_id     uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_id    uuid;
  v_recent int;
BEGIN
  -- 1. Must be authenticated. No anonymous notifications.
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'notify_user_unauthenticated' USING ERRCODE = '42501';
  END IF;

  -- 2. Target is required and must be a real, active profile.
  IF p_target_user IS NULL THEN
    RAISE EXCEPTION 'notify_user_target_required' USING ERRCODE = '22004';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = p_target_user AND p.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'notify_user_target_not_found' USING ERRCODE = '42501';
  END IF;

  -- 3. Self-notification is not a supported product flow. Refuse it so a
  --    caller cannot use the RPC to inflate its own unread counter.
  IF p_target_user = v_actor THEN
    RAISE EXCEPTION 'notify_user_self_not_allowed' USING ERRCODE = '42501';
  END IF;

  -- 4. Respect blocks in BOTH directions:
  --    actor blocked target  -> actor should not be able to reach them
  --    target blocked actor  -> target must not hear from them
  IF EXISTS (
    SELECT 1 FROM public.blocks b
    WHERE (b.blocker_id = v_actor      AND b.blocked_id = p_target_user)
       OR (b.blocker_id = p_target_user AND b.blocked_id = v_actor)
  ) THEN
    RAISE EXCEPTION 'notify_user_blocked' USING ERRCODE = '42501';
  END IF;

  -- 5. Validate the type against the table CHECK constraint's domain.
  IF p_type IS NULL OR p_type NOT IN (
       'like','comment','reply','follow','friend_request',
       'friend_accept','mention','share','system'
     ) THEN
    RAISE EXCEPTION 'notify_user_invalid_type' USING ERRCODE = '22023';
  END IF;

  -- 6. Validate lengths (defensive; the CHECK constraint is the backstop).
  IF p_title IS NULL OR char_length(btrim(p_title)) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'notify_user_invalid_title' USING ERRCODE = '22023';
  END IF;
  IF p_body IS NOT NULL AND char_length(p_body) > 500 THEN
    RAISE EXCEPTION 'notify_user_invalid_body' USING ERRCODE = '22023';
  END IF;

  -- 7. Per-actor rate limit. The table is no longer directly writable, so
  --    this is the only throttle needed. 40/hour is far above any organic
  --    social flow and low enough to stop inbox flooding.
  SELECT count(*) INTO v_recent
  FROM public.notifications n
  WHERE n.actor_id = v_actor
    AND n.created_at > now() - interval '1 hour';

  IF v_recent >= 40 THEN
    RAISE EXCEPTION 'notify_user_rate_limited' USING ERRCODE = '42501';
  END IF;

  -- 8. Insert. actor_id is ALWAYS the caller — it is never a parameter.
  INSERT INTO public.notifications (user_id, type, actor_id, post_id, title, body)
  VALUES (
    p_target_user,
    p_type,
    v_actor,
    p_post_id,
    left(btrim(p_title), 200),
    CASE WHEN p_body IS NULL THEN NULL ELSE left(p_body, 500) END
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- Default EXECUTE on a function is granted to PUBLIC. Remove it, then grant
-- only to authenticated. anon must never be able to call this.
REVOKE ALL ON FUNCTION public.notify_user(uuid, text, text, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.notify_user(uuid, text, text, text, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.notify_user(uuid, text, text, text, uuid) TO authenticated;

-- ══════════════════════════════════════════════════════════════
-- 2. notifications — remove the direct INSERT path (P1-C1)
-- ══════════════════════════════════════════════════════════════

-- The old policy allowed any authenticated user to insert a row for ANY
-- user_id as long as actor_id was themselves. Drop it entirely; the RPC is
-- now the single write path.
DROP POLICY IF EXISTS "notifications_insert_auth" ON public.notifications;

-- Belt and braces: even if a future migration reintroduces a table-level
-- INSERT policy, make sure the table itself is not writable by API roles.
-- (FORCE RLS is already on from 013; this just removes table-level grants.)
REVOKE INSERT ON TABLE public.notifications FROM anon;
REVOKE INSERT ON TABLE public.notifications FROM authenticated;

-- ══════════════════════════════════════════════════════════════
-- 3. comments — require post visibility on INSERT (P1-C3)
-- ══════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "comments_insert_auth" ON public.comments;

CREATE POLICY "comments_insert_auth"
  ON public.comments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = author_id
    -- Must be able to SEE the post to comment on it. Same predicate as the
    -- SELECT policy, so read and write can never disagree.
    AND public.can_see_post(
      (SELECT p FROM public.posts p WHERE p.id = comments.post_id)
    )
  );

-- ══════════════════════════════════════════════════════════════
-- 4. reactions — require post visibility on INSERT, scope SELECT (P1-H1)
-- ══════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "reactions_insert_own" ON public.reactions;

CREATE POLICY "reactions_insert_own"
  ON public.reactions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.can_see_post(
      (SELECT p FROM public.posts p WHERE p.id = reactions.post_id)
    )
  );

-- `USING (true)` leaked the reactor list of private posts. Scope it to the
-- same visibility rule used everywhere else.
DROP POLICY IF EXISTS "reactions_select_all" ON public.reactions;

CREATE POLICY "reactions_select_all"
  ON public.reactions
  FOR SELECT
  TO authenticated
  USING (
    public.can_see_post(
      (SELECT p FROM public.posts p WHERE p.id = reactions.post_id)
    )
  );

COMMIT;

-- ══════════════════════════════════════════════════════════════
-- VERIFY (read-only; safe to leave in place)
-- ══════════════════════════════════════════════════════════════

SELECT 'notify_user security' AS check_name,
       prosecdef AS security_definer,
       proconfig AS config
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'notify_user';

SELECT 'notifications policies' AS check_name, policyname, cmd, roles::text
FROM pg_policies
WHERE tablename = 'notifications'
ORDER BY cmd, policyname;

SELECT 'comments insert policy' AS check_name, qual::text AS with_check
FROM pg_policies
WHERE tablename = 'comments' AND cmd = 'INSERT';

SELECT 'reactions policies' AS check_name, policyname, cmd, qual::text
FROM pg_policies
WHERE tablename = 'reactions'
ORDER BY cmd, policyname;

SELECT 'notify_user grants' AS check_name, grantee, privilege_type
FROM information_schema.routine_privileges
WHERE routine_schema = 'public' AND routine_name = 'notify_user'
ORDER BY grantee;

-- Expected: no row for 'notifications' with cmd = 'INSERT'.
