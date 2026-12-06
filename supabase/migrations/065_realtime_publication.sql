-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 065: Realtime for chat and notifications
-- Tarehe: 2026-11-28 · Local tu (HAIJAENDESHWA kwenye Supabase ya mtandaoni)
--
-- Client (src/lib/liveUpdates.js) inasikiliza postgres_changes kwenye
-- chat_messages, message_reactions na notifications. Supabase Realtime
-- inatuma mabadiliko ya tables zilizo kwenye publication `supabase_realtime`
-- tu, na inaheshimu RLS (mtumiaji anapokea safu anazoruhusiwa kusoma tu).
--
-- Bila Realtime server (k.m. stack ya ndani), client inatumia polling ya
-- akiba — kwa hiyo migration hii haihitajiki ili app ifanye kazi, lakini
-- inahitajika ili ujumbe ufike papo hapo kwenye Supabase halisi.
--
-- Guarded: inaruka kimya ikiwa publication haipo. Idempotent.
-- Rollback: ALTER PUBLICATION supabase_realtime DROP TABLE public.<table>;
-- ══════════════════════════════════════════════════════════════

DO $$
DECLARE t text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RAISE NOTICE '065: publication supabase_realtime haipo — imerukwa (hakuna Realtime server hapa).';
    RETURN;
  END IF;
  FOREACH t IN ARRAY ARRAY['chat_messages', 'message_reactions', 'notifications'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;
