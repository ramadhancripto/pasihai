-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 056: mmiliki anaweza kufuta media ya status yake
-- Tarehe: 2026-11-28 · Local tu (HAIJAENDESHWA kwenye Supabase ya mtandaoni)
--
-- Tatizo (G-03, lilithibitishwa na storage-rls-test 16/17):
--   Postgres huruhusu DELETE kwenye safu zinazoonekana kwa SELECT policy pekee.
--   Policy ya SELECT ya bucket 'pasihai-status-media' inaonyesha media tu
--   wakati status bado iko hai. Status ikifutwa au kuisha, mmiliki hawezi tena
--   kuiona media yake — kwa hiyo policy yake ya DELETE haiwezi kufanya kazi,
--   na faili zinabaki milele (gharama ya storage + matarajio ya faragha).
--
-- Suluhisho: mmiliki anaona folder yake mwenyewe (<auth.uid()>/...).
--   Wengine hawapati ruhusa mpya yoyote. Idempotent.
-- Rollback: DROP POLICY "status_media_select_own_folder" ON storage.objects;
-- ══════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "status_media_select_own_folder" ON storage.objects;
CREATE POLICY "status_media_select_own_folder" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'pasihai-status-media'
         AND (storage.foldername(name))[1] = auth.uid()::text);
