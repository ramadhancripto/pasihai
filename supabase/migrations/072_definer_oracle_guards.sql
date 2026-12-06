-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 072: close information oracles in SECURITY DEFINER RPCs
-- Tarehe: 2026-11-28 · Local tu (HAIJAENDESHWA kwenye Supabase ya mtandaoni)
-- Chanzo: docs/PASIHAI_SECURITY_DEFINER_AUDIT.md (ukaguzi wa round 3)
--
-- 1. ensure_profile(p_user_id): mtumiaji yeyote aliyeingia angeweza kuiita kwa
--    uuid ya MTU MWINGINE → (a) kujua kama uuid ni akaunti iliyosajiliwa (kosa vs
--    jibu), (b) kupata safu nzima ya profile, (c) kuunda profile kwa niaba yake.
--    App inaiita kwa id yake tu. Sasa: p_user_id lazima iwe auth.uid() (service/admin
--    bila session ya mtumiaji wanaruhusiwa).
-- 2. is_blocked_by / is_blocked_pair: zinaitwa na RLS (daima na auth.uid() kama hoja
--    moja) na triggers. Kama RPC ya moja kwa moja, mtu yeyote angeuliza "A amemzuia B?"
--    kwa watu wowote wawili. Sasa: inaruhusiwa ndani ya trigger, au mwombaji akiwa mmoja
--    wa wahusika, au bila session ya mtumiaji. Vinginevyo 42501.
--    (current_user haiwezi kutumika: ndani ya SECURITY DEFINER ni mmiliki wa function.)
-- 3. is_blocked_pair: search_path 'public, pg_temp' → '' (sawa na nyingine zote).
-- Matokeo kwa njia halali hayabadiliki. Idempotent.
-- ══════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.is_blocked_by(blocked_user uuid, blocker uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_me uuid := auth.uid();
BEGIN
  IF v_me IS NOT NULL AND pg_trigger_depth() = 0
     AND v_me IS DISTINCT FROM blocked_user AND v_me IS DISTINCT FROM blocker THEN
    RAISE EXCEPTION 'block_lookup_forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN EXISTS (SELECT 1 FROM public.blocks b WHERE b.blocker_id = blocker AND b.blocked_id = blocked_user);
END $$;

CREATE OR REPLACE FUNCTION public.is_blocked_pair(a uuid, b uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_me uuid := auth.uid();
BEGIN
  IF a IS NULL OR b IS NULL THEN RETURN false; END IF;
  IF v_me IS NOT NULL AND pg_trigger_depth() = 0
     AND v_me IS DISTINCT FROM a AND v_me IS DISTINCT FROM b THEN
    RAISE EXCEPTION 'block_lookup_forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN EXISTS (SELECT 1 FROM public.blocks x
                 WHERE (x.blocker_id = a AND x.blocked_id = b) OR (x.blocker_id = b AND x.blocked_id = a));
END $$;

DO $$
DECLARE
  v_def text := pg_get_functiondef('public.ensure_profile(uuid)'::regprocedure);
  v_marker text := '-- If the profile already exists, return it.';
  v_guard text := E'-- 072: mwombaji anaweza kuhakikisha profile YAKE tu.\n  IF auth.uid() IS NOT NULL AND p_user_id IS DISTINCT FROM auth.uid() THEN\n    RAISE EXCEPTION ''ensure_profile_forbidden'' USING ERRCODE = ''42501'';\n  END IF;\n  ';
BEGIN
  IF position('ensure_profile_forbidden' IN v_def) > 0 THEN RETURN; END IF;
  IF position(v_marker IN v_def) = 0 THEN
    RAISE EXCEPTION '072: ensure_profile haina alama inayotarajiwa — kagua kwa mkono';
  END IF;
  EXECUTE replace(v_def, v_marker, v_guard || v_marker);
END $$;

COMMIT;
