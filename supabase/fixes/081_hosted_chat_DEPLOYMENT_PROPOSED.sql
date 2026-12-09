-- REVIEW ONLY: confirmed hosted DM and read-receipt dependencies.
-- Derived from 059, 070, 071 and the nullable columns proposal. Not applied.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- Require the inspected baseline. Do not install this on a different schema.
DO $preflight$
BEGIN
  IF to_regprocedure('public.chat_group_is_active(uuid,uuid)') IS NULL
    OR EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname IN ('chat_messages','chat_participants','chat_conversations','comments')
        AND NOT c.relrowsecurity
    ) THEN
    RAISE EXCEPTION 'Chat prerequisite missing or RLS disabled; stop deployment.';
  END IF;
END;
$preflight$;


ALTER TABLE public.comments
  ADD COLUMN IF NOT EXISTS mentioned_user_ids uuid[];
ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS client_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS chat_messages_sender_client_id_uniq
  ON public.chat_messages (sender_id, client_id)
  WHERE client_id IS NOT NULL;

-- IF NOT EXISTS only checks names. Fail atomically if a conflicting object
-- already occupies one of these names rather than trusting it silently.
DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'public.comments'::regclass AND attname = 'mentioned_user_ids'
      AND NOT attisdropped AND atttypid = 'uuid[]'::regtype AND NOT attnotnull
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'public.chat_messages'::regclass AND attname = 'client_id'
      AND NOT attisdropped AND atttypid = 'uuid'::regtype AND NOT attnotnull
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_index i
    WHERE i.indexrelid = to_regclass('public.chat_messages_sender_client_id_uniq')
      AND i.indrelid = 'public.chat_messages'::regclass
      AND i.indisunique AND i.indisvalid AND i.indisready AND i.indnatts = 2
      AND pg_get_indexdef(i.indexrelid, 1, true) = 'sender_id'
      AND pg_get_indexdef(i.indexrelid, 2, true) = 'client_id'
      AND pg_get_expr(i.indpred, i.indrelid) = '(client_id IS NOT NULL)'
  ) THEN
    RAISE EXCEPTION 'Existing column or index conflicts with the proposed interaction schema; no changes committed.';
  END IF;
END;
$verify$;

CREATE OR REPLACE FUNCTION public.create_direct_conversation(p_other_user uuid)
RETURNS TABLE (conversation_id uuid, title text, created boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_me       uuid := auth.uid();
  v_conv_id  uuid;
  v_other    public.profiles%ROWTYPE;
  v_lock_a   uuid;
  v_lock_b   uuid;
BEGIN
  -- ── 1. Caller must be authenticated ────────────────────────
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'direct_conversation_unauthenticated' USING ERRCODE = '42501';
  END IF;

  -- ── 2. Target must be supplied and must not be self ───────
  IF p_other_user IS NULL THEN
    RAISE EXCEPTION 'direct_conversation_target_required' USING ERRCODE = '22004';
  END IF;
  IF p_other_user = v_me THEN
    RAISE EXCEPTION 'direct_conversation_self_not_allowed' USING ERRCODE = '22023';
  END IF;

  -- ── 3. Target must be a live profile ──────────────────────
  SELECT * INTO v_other
  FROM public.profiles p
  WHERE p.user_id = p_other_user AND p.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'direct_conversation_target_not_found' USING ERRCODE = '42501';
  END IF;

  -- ── 4. Blocks are symmetric for DM creation ───────────────
  --    If EITHER side blocked the other, no direct conversation may exist.
  IF EXISTS (
    SELECT 1 FROM public.blocks b
    WHERE (b.blocker_id = v_me AND b.blocked_id = p_other_user)
       OR (b.blocker_id = p_other_user AND b.blocked_id = v_me)
  ) THEN
    RAISE EXCEPTION 'direct_conversation_blocked' USING ERRCODE = '42501';
  END IF;

  -- ── 5. Serialize concurrent creation for this exact pair ──
  --    The lock key is built from the SORTED pair so A→B and B→A
  --    contend on the same lock. hashtextextended gives a stable 64-bit key;
  --    pg_advisory_xact_lock releases automatically at COMMIT/ROLLBACK.
  IF v_me < p_other_user THEN
    v_lock_a := v_me; v_lock_b := p_other_user;
  ELSE
    v_lock_a := p_other_user; v_lock_b := v_me;
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended('pasihai:dm:' || v_lock_a::text || ':' || v_lock_b::text, 0)
  );

  -- ── 6. Reuse an existing direct conversation, if any ──────
  --    One query instead of the frontend's N+1 loop: find a 'direct'
  --    conversation whose participant set is EXACTLY {v_me, p_other_user}.
  SELECT c.id INTO v_conv_id
  FROM public.chat_conversations c
  JOIN public.chat_participants cp1
    ON cp1.conversation_id = c.id AND cp1.user_id = v_me
  JOIN public.chat_participants cp2
    ON cp2.conversation_id = c.id AND cp2.user_id = p_other_user
  WHERE c.type = 'direct'
    AND NOT EXISTS (
      SELECT 1 FROM public.chat_participants cp3
      WHERE cp3.conversation_id = c.id
        AND cp3.user_id NOT IN (v_me, p_other_user)
    )
  ORDER BY c.created_at ASC
  LIMIT 1;

  IF v_conv_id IS NOT NULL THEN
    RETURN QUERY SELECT
      v_conv_id,
      COALESCE(v_other.display_name, v_other.username, 'Mazungumzo'),
      false;
    RETURN;
  END IF;

  -- ── 7. Create conversation + both participants atomically ─
  --    Any error below aborts the whole transaction, so the orphan-
  --    conversation failure mode of the old client-side flow is impossible.
  INSERT INTO public.chat_conversations (type, title, created_by)
  VALUES ('direct', NULL, v_me)
  RETURNING id INTO v_conv_id;

  INSERT INTO public.chat_participants (conversation_id, user_id, role, status)
  VALUES
    (v_conv_id, v_me,         'member', 'active'),
    (v_conv_id, p_other_user, 'member', 'active');

  RETURN QUERY SELECT
    v_conv_id,
    COALESCE(v_other.display_name, v_other.username, 'Mazungumzo mapya'),
    true;
END;
$$;

REVOKE ALL ON FUNCTION public.create_direct_conversation(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_direct_conversation(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.create_direct_conversation(uuid) TO authenticated;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS read_receipts boolean NOT NULL DEFAULT true;

REVOKE SELECT ON public.chat_participants FROM authenticated;
GRANT SELECT (conversation_id, user_id, joined_at, role, status, permissions)
  ON public.chat_participants TO authenticated;

CREATE OR REPLACE FUNCTION public.chat_my_read_states()
RETURNS TABLE (conversation_id uuid, last_read_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT cp.conversation_id, cp.last_read_at
  FROM public.chat_participants cp
  WHERE cp.user_id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION public.chat_read_receipts(p_conversation uuid)
RETURNS TABLE (user_id uuid, last_read_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_me uuid := auth.uid();
  v_mine boolean;
BEGIN
  IF v_me IS NULL OR p_conversation IS NULL OR NOT public.chat_group_is_active(p_conversation, v_me) THEN
    RETURN; -- si mshiriki: hakuna safu (hakuna kuvuja kama mazungumzo yapo)
  END IF;
  SELECT coalesce(p.read_receipts, true) INTO v_mine FROM public.profiles p WHERE p.user_id = v_me;
  RETURN QUERY
    SELECT cp.user_id,
           CASE WHEN coalesce(v_mine, true) AND coalesce(op.read_receipts, true) THEN cp.last_read_at END
    FROM public.chat_participants cp
    LEFT JOIN public.profiles op ON op.user_id = cp.user_id
    WHERE cp.conversation_id = p_conversation AND cp.user_id <> v_me AND cp.status = 'active';
END $$;

REVOKE ALL ON FUNCTION public.chat_my_read_states() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chat_read_receipts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_my_read_states() TO authenticated;
GRANT EXECUTE ON FUNCTION public.chat_read_receipts(uuid) TO authenticated;

-- Check the actual effective privileges, including inherited grants.
DO $acl$
BEGIN
  IF has_column_privilege('authenticated', 'public.chat_participants', 'last_read_at', 'SELECT')
     OR has_function_privilege('anon', 'public.create_direct_conversation(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.chat_my_read_states()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.chat_read_receipts(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected inherited chat privileges; no changes committed.';
  END IF;
END;
$acl$;

NOTIFY pgrst, 'reload schema';
COMMIT;
