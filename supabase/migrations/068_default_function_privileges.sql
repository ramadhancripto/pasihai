-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 068: functions are NOT executable by anon by default
-- Tarehe: 2026-11-28 · Local tu (HAIJAENDESHWA kwenye Supabase ya mtandaoni)
--
-- Tatizo (ukaguzi M-3): 060 iliondoa EXECUTE ya anon/PUBLIC kwenye functions
-- zilizokuwepo WAKATI ILE. Supabase ina default privileges zinazompa anon
-- EXECUTE kwa kila function MPYA itakayoundwa na `postgres` kwenye schema
-- public, pamoja na default ya Postgres yenyewe (PUBLIC EXECUTE). Hivyo
-- function yoyote ya baadaye ingefunguka tena kwa watu wasioingia.
--
-- Suluhisho: badilisha default privileges za role `postgres` (role
-- inayoendesha migrations kwenye Supabase) ili functions mpya:
--   • hazipewi PUBLIC wala anon EXECUTE;
--   • zinaendelea kupewa authenticated na service_role (tabia ya sasa).
-- Function inayohitaji anon (k.m. predicate ya Public Preview) lazima ipewe
-- GRANT ya wazi, kama 064 inavyofanya.
--
-- M-4: contact_friend_state / contact_message_gate (SECURITY INVOKER) — app
-- inaziita baada ya kuingia tu; anon haizihitaji.
--
-- Haibadilishi data. Idempotent.
-- Rollback:
--   ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
--   ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon;
-- ══════════════════════════════════════════════════════════════

ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO authenticated, service_role;

-- Athari ya REVOKE ya juu ni ya schema ZOTE (Postgres haina njia ya kuiondoa kwa schema moja).
-- Functions za extensions zinazowekwa baadaye na `postgres` (CREATE EXTENSION) zinarudishiwa
-- PUBLIC EXECUTE kwenye schema `extensions`, kama Supabase inavyotarajia.
-- KUMBUKA: function maalum ambayo `postgres` ataunda kwenye schema nyingine (si public/extensions)
-- itahitaji GRANT ya wazi. Hii lazima ijaribiwe kwenye nakala ya hosted kabla ya production.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
    ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA extensions GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
  END IF;
END $$;

DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p
           WHERE p.pronamespace = 'public'::regnamespace
             AND p.proname IN ('contact_friend_state', 'contact_message_gate')
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $$;
