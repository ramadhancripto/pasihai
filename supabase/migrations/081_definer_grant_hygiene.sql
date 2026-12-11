-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 081: is_space_member oracle guard + trigger EXECUTE hygiene
-- Tarehe: 2026-12-09 · Local tu (HAIJAENDESHWA kwenye Supabase ya mtandaoni)
-- Chanzo: docs/PASIHAI_SECURITY_DEFINER_AUDIT.md §2 (is_space_member — OPEN MEDIUM)
--
-- 1. is_space_member(p_space_id, p_user_id DEFAULT auth.uid()):
--    Kila policy inaiita kwa hoja MOJA (p_user_id = auth.uid()); function pekee
--    inayopitisha hoja ya pili ni private_channel_guard_member (trigger, auth.uid()).
--    Kama RPC ya moja kwa moja, mtu yeyote aliyeingia (na anon, kupitia grant ya 064
--    ya Public Preview) angeweza kuuliza "je, mtumiaji X ni mwanachama wa space Y?"
--    — yaani orodha ya wanachama wa space za siri kwa kubahatisha uuid.
--    Sasa: hoja ya pili lazima iwe auth.uid(), isipokuwa ndani ya trigger au bila
--    role ya API (service_role / postgres). Anon akiuliza mtu mwingine → 42501.
--    Grant ya anon ya 064 INABAKI (Public Preview RLS inaihitaji; anon → false).
--    search_path inabaki '' (058); sasa ni plpgsql (STABLE) badala ya sql.
-- 2. Trigger functions za schema public: EXECUTE haikaguliwi trigger inapowaka
--    (inakaguliwa tu wakati wa CREATE TRIGGER, ambao unafanywa na mmiliki).
--    Hivyo grant ya PUBLIC/anon/authenticated haina kazi yoyote halali na
--    inaonekana kama uso wa mashambulizi kwenye audit. Inaondolewa.
-- Matokeo kwa njia halali hayabadiliki. Idempotent. Hakuna data inayoguswa.
-- ══════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.is_space_member(p_space_id uuid, p_user_id uuid DEFAULT auth.uid())
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_me uuid := auth.uid();
  v_role text := coalesce(nullif(current_setting('role', true), ''), 'none');
BEGIN
  -- Ndani ya SECURITY DEFINER current_user ni mmiliki; GUC 'role' bado ni role
  -- iliyowekwa na PostgREST (SET LOCAL ROLE anon/authenticated/service_role).
  IF pg_trigger_depth() = 0
     AND p_user_id IS DISTINCT FROM v_me
     AND (v_me IS NOT NULL OR v_role IN ('anon', 'authenticated')) THEN
    RAISE EXCEPTION 'space_member_lookup_forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_space_id IS NULL OR p_user_id IS NULL THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.space_members sm
    WHERE sm.space_id = p_space_id
      AND sm.user_id = p_user_id
      AND sm.status = 'active'
      AND (sm.expires_at IS NULL OR sm.expires_at > now())
  );
END $$;

-- ACL: sawa na 058 + 064 (CREATE OR REPLACE inahifadhi ACL, hii ni kuthibitisha tu).
REVOKE ALL ON FUNCTION public.is_space_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_space_member(uuid, uuid) TO anon, authenticated, service_role;

-- Trigger functions: hakuna mtumiaji wa API anayehitaji EXECUTE.
DO $hyg$
DECLARE f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prorettype = 'pg_catalog.trigger'::regtype
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.signature);
  END LOOP;
END
$hyg$;

NOTIFY pgrst, 'reload schema';
COMMIT;
