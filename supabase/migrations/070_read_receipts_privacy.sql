-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 070: read receipts controlled by a privacy setting
-- Tarehe: 2026-11-28 · Local tu (HAIJAENDESHWA kwenye Supabase ya mtandaoni)
-- Inategemea: 012 (chat_participants), 034 (chat_group_is_active), 064 (anon revoke)
--
-- Tatizo: chat_participants.last_read_at ilisomeka na kila mshiriki kwa SELECT ya
-- moja kwa moja, hivyo "risiti za kusoma" zingeweza kuzimwa kwenye UI tu.
--
-- Suluhisho (server ndiyo inatekeleza):
--  • profiles.read_receipts (default true) — mpangilio wa faragha wa mtumiaji.
--  • authenticated haina tena SELECT ya safu last_read_at (column privileges;
--    REVOKE ya safu peke yake haifanyi kazi wakati SELECT ya table yote ipo).
--  • chat_my_read_states(): mtumiaji anasoma last_read_at YAKE tu (unread counts).
--  • chat_read_receipts(conv): last_read_at ya washiriki wengine, ikiwa TU mwombaji
--    ni mshiriki hai NA wote wawili wamewasha read_receipts (usawa: ukizima, huoni
--    za wengine pia). Vinginevyo NULL.
--  • UPDATE ya last_read_at yako inaendelea (privilege ya UPDATE haiguswi).
--
-- KUMBUKA: safu MPYA itakayoongezwa kwenye chat_participants baadaye inahitaji
-- GRANT SELECT (safu) TO authenticated ya wazi.
-- Idempotent. Haibadilishi data.
-- ══════════════════════════════════════════════════════════════

BEGIN;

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
    WHERE cp.conversation_id = p_conversation AND cp.user_id <> v_me;
END $$;

REVOKE ALL ON FUNCTION public.chat_my_read_states() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chat_read_receipts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_my_read_states() TO authenticated;
GRANT EXECUTE ON FUNCTION public.chat_read_receipts(uuid) TO authenticated;

COMMIT;
