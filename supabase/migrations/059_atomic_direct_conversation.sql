-- ══════════════════════════════════════════════════════════════
-- PORT 2026-11-28: faili hili ni 041_atomic_direct_conversation.sql kutoka branch
--   fix/pasihai-phase1-security-integrity (c397fc4), limehamishiwa namba 059
--   ili lije BAADA ya historia ya local (001–056). Haikuwahi kuendeshwa kwenye
--   hosted DB chini ya namba yake ya awali (docs/LIVE-DB-DRIFT-2026-11-22 ya branch hiyo).
--   Mabadiliko ya port (kama yapo) yamewekwa alama 'PORT-PATCH'.
-- ══════════════════════════════════════════════════════════════
-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 041: atomic direct-conversation creation
--
-- Master audit finding P1-H4.
--
-- Problem (before this migration):
--   `supabaseChatRepository.startDirect()` performed, from the browser:
--     1. a SELECT of every direct conversation the current user participates in,
--     2. then, FOR EACH ONE, a separate SELECT looking for the other user  → O(n) round-trips (N+1),
--     3. then INSERT chat_conversations,
--     4. then INSERT chat_participants (two rows).
--
--   Consequences:
--   a) NOT ATOMIC — a failure between (3) and (4) leaves an ORPHAN conversation
--      with no participants that no one can ever see or delete.
--   b) RACE — two users tapping "Message" on each other simultaneously both see
--      "no existing conversation" and both create one, producing DUPLICATE DMs.
--   c) N+1 — a user with 200 direct conversations issues ~201 queries to open a chat.
--   d) NO BLOCK ENFORCEMENT — a blocked user could still open a DM with the blocker
--      (the messages INSERT policy blocks *sending*, but the conversation was created).
--
-- Solution:
--   A single SECURITY DEFINER RPC that does all of the above inside ONE
--   transaction, serialized by a transaction-scoped advisory lock derived from the
--   *ordered* participant pair (so A→B and B→A take the SAME lock and cannot race).
--
-- Security:
--   * search_path = '' and every relation schema-qualified.
--   * EXECUTE granted to `authenticated` only; revoked from PUBLIC and anon.
--   * Actor is always auth.uid(); the caller cannot impersonate the other party.
--   * Refuses self-DMs, missing/deleted profiles, and blocks in EITHER direction.
--   * Never reads/writes another user's data beyond participant existence checks.
--
-- Backward compatibility:
--   Additive only. `chat_conversations` / `chat_participants` policies and shapes
--   are unchanged; legacy direct inserts keep working for group flows.
--
-- Rollback:
--   DROP FUNCTION IF EXISTS public.create_direct_conversation(uuid);
-- ══════════════════════════════════════════════════════════════

BEGIN;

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

COMMIT;

-- ══════════════════════════════════════════════════════════════
-- VERIFY
-- ══════════════════════════════════════════════════════════════

-- 1. Function exists, is SECURITY DEFINER, has an empty search_path.
--    Expected: exactly 1 row, prosecdef = true, proconfig = {search_path=""}
SELECT p.proname, p.prosecdef, p.proconfig, pg_get_function_identity_arguments(p.oid)
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'create_direct_conversation';

-- 2. anon cannot execute it. Expected: false.
SELECT has_function_privilege('anon', 'public.create_direct_conversation(uuid)', 'EXECUTE') AS anon_can_execute;

-- 3. No orphan direct conversations currently in the database.
--    Expected: 0 (if > 0, these are the historical artefacts of the old flow and
--    are safe to delete after review — do NOT delete automatically).
SELECT c.id, c.created_at
FROM public.chat_conversations c
WHERE c.type = 'direct'
  AND NOT EXISTS (
    SELECT 1 FROM public.chat_participants cp WHERE cp.conversation_id = c.id
  );

-- 4. Duplicate direct conversations between the same pair (pre-existing damage).
--    Expected: 0. If rows exist, the RPC will keep reusing the OLDEST one, so the
--    duplicates are inert; decide manually whether to merge history.
SELECT least(cp1.user_id, cp2.user_id) AS user_a,
       greatest(cp1.user_id, cp2.user_id) AS user_b,
       count(DISTINCT c.id) AS conversations
FROM public.chat_conversations c
JOIN public.chat_participants cp1 ON cp1.conversation_id = c.id
JOIN public.chat_participants cp2 ON cp2.conversation_id = c.id AND cp2.user_id <> cp1.user_id
WHERE c.type = 'direct'
GROUP BY 1, 2
HAVING count(DISTINCT c.id) > 1;
