-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 071: duplicate-safe chat messages (client idempotency key)
-- Tarehe: 2026-11-28 · Local tu (HAIJAENDESHWA kwenye Supabase ya mtandaoni)
--
-- Tatizo: kutuma tena baada ya timeout (ambapo INSERT ya kwanza ilifika) kuliunda
-- ujumbe wa pili. Sasa kila ujumbe una client_id (uuid inayotengenezwa mara moja na
-- kifaa); jaribio la pili lenye client_id ile ile linakataliwa na index (23505) na
-- client inarudisha safu iliyopo. Outbox (syncEngine) inatumia key ile ile.
-- Safu za zamani: client_id = NULL (haziathiriwi). Idempotent.
-- ══════════════════════════════════════════════════════════════
ALTER TABLE public.chat_messages ADD COLUMN IF NOT EXISTS client_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS chat_messages_sender_client_id_uniq
  ON public.chat_messages (sender_id, client_id) WHERE client_id IS NOT NULL;
