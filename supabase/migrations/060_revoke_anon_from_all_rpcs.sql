-- ══════════════════════════════════════════════════════════════
-- PORT 2026-11-28: faili hili ni 042_revoke_anon_from_all_rpcs.sql kutoka branch
--   fix/pasihai-phase1-security-integrity (c397fc4), limehamishiwa namba 060
--   ili lije BAADA ya historia ya local (001–056). Haikuwahi kuendeshwa kwenye
--   hosted DB chini ya namba yake ya awali (docs/LIVE-DB-DRIFT-2026-11-22 ya branch hiyo).
--   Mabadiliko ya port (kama yapo) yamewekwa alama 'PORT-PATCH'.
-- ══════════════════════════════════════════════════════════════
-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 042: make the anon-execution invariant REAL
--
-- Found by supabase/verify/phase1-behaviour.mjs (check 5.3) during the
-- Phase 1 verification run. This is a defence-in-depth fix, NOT a
-- confirmed exploitable vulnerability — every function below already
-- guards itself. But the guard is a convention, not an enforced invariant.
--
-- ── What the verification run proved ────────────────────────
-- On a schema mirroring Supabase's default privileges, 16 SECURITY DEFINER
-- functions are executable by `anon`, even though NO migration contains a
-- `GRANT ... TO anon`. Three separate causes stack:
--
--   1. PostgreSQL grants EXECUTE to PUBLIC on every new function.
--   2. Supabase mirrors pg_default_acl, which grants EXECUTE on new
--      functions *directly* to anon/authenticated/service_role.
--   3. `CREATE OR REPLACE FUNCTION` PRESERVES the existing ACL. So a later
--      migration that adds `REVOKE ALL ... FROM PUBLIC` removes the PUBLIC
--      grant but leaves the DIRECT anon grant from (2) in place.
--
-- Net effect: `REVOKE ... FROM PUBLIC` — the pattern used by 031, 032, 033,
-- 034 and 039–041 — does not by itself deny anon on a Supabase project.
-- That is why 032's lookup_contact_phone still carried `anon=X` after it had
-- explicitly revoked PUBLIC.
--
-- ── Why this is not exploitable today ───────────────────────
-- Each function was invoked as `anon` with no session and each one refused
-- or no-opped:
--   lookup_contact_phone   → ERROR: auth_required
--   clear_my_phone         → ERROR: auth_required
--   fetch_relay_inbox      → {"ok": false, "reason": "unauthenticated"}
--   provider_heartbeat     → UPDATE scoped to auth.uid() = NULL → 0 rows
--   register_relay_provider→ ERROR: Hujaingia (42501)
-- The rest follow the same `v_me := auth.uid(); IF v_me IS NULL THEN RAISE`
-- shape. So the blast radius today is zero.
--
-- ── Why fix it anyway ───────────────────────────────────────
-- The security of 16 RPCs currently depends on every future author
-- remembering the guard. One forgotten `IF v_me IS NULL` turns an anon-
-- reachable SECURITY DEFINER function into an unauthenticated write path
-- that runs as the table owner. Removing the grant makes that impossible
-- regardless of what the body does.
--
-- ── What this does ──────────────────────────────────────────
--   * Revokes EXECUTE from anon on EVERY SECURITY DEFINER function in public.
--   * Revokes EXECUTE from authenticated on the two service-role-only
--     functions (credit_mb, cleanup_expired_relay_queue), matching the
--     GRANTs already declared in 028.
--   * Leaves authenticated access to everything else untouched.
--
-- Behaviour for legitimate users is identical: no authenticated flow loses
-- a capability it had. Nothing else changes.
--
-- Safety: idempotent, no data change, no table change.
-- Rollback: re-run the GRANT statements from 028/032/033/034/038/039/041.
-- ══════════════════════════════════════════════════════════════

BEGIN;

DO $$
DECLARE
  v_fn    record;
  v_args  text;
  v_keep_authenticated boolean;
BEGIN
  FOR v_fn IN
    SELECT p.oid, p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND p.prokind = 'f'
      AND p.prorettype <> 'trigger'::regtype   -- trigger fns are not callable anyway
  LOOP
    v_args := v_fn.args;

    -- Revoke PUBLIC as well as anon. This is essential: PostgreSQL's default
    -- `=X` (PUBLIC EXECUTE) entry survives a REVOKE aimed only at `anon`, and
    -- anon inherits it. Revoking anon alone therefore fixes nothing — it is
    -- what made the first attempt at this migration only partially effective
    -- (16 → 11 functions remained anon-reachable). Any grantee added later
    -- would inherit PUBLIC too, so PUBLIC must go regardless.
    EXECUTE format('REVOKE ALL ON FUNCTION public.%I(%s) FROM PUBLIC', v_fn.proname, v_args);
    EXECUTE format('REVOKE ALL ON FUNCTION public.%I(%s) FROM anon', v_fn.proname, v_args);

    -- Two RPCs are provider/service-side only. Their bodies validate the
    -- arguments they are handed, so a plain authenticated client must not
    -- reach them either — 028 already granted them to service_role alone.
    v_keep_authenticated := v_fn.proname NOT IN (
      'credit_mb', 'cleanup_expired_relay_queue'
    );

    IF NOT v_keep_authenticated THEN
      EXECUTE format('REVOKE ALL ON FUNCTION public.%I(%s) FROM authenticated',
                     v_fn.proname, v_args);
    END IF;
  END LOOP;
END;
$$;

COMMIT;

-- ══════════════════════════════════════════════════════════════
-- VERIFY
-- ══════════════════════════════════════════════════════════════

-- 1. anon must not execute ANY callable SECURITY DEFINER function.
--    Expected: 0 rows.
SELECT p.proname AS anon_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prosecdef
  AND p.prokind = 'f'
  AND p.prorettype <> 'trigger'::regtype
  AND has_function_privilege('anon', p.oid, 'EXECUTE')
ORDER BY 1;

-- 2. service-only RPCs must not be reachable by a normal client either.
--    Expected: 0 rows.
SELECT p.proname AS authenticated_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prosecdef
  AND p.proname IN ('credit_mb', 'cleanup_expired_relay_queue')
  AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
ORDER BY 1;

-- 3. Authenticated users must still reach every normal RPC.
--    Expected: 0 rows (an empty list means nothing was over-revoked).
SELECT p.proname AS authenticated_CANNOT_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prosecdef
  AND p.prokind = 'f'
  AND p.prorettype <> 'trigger'::regtype
  AND p.proname NOT IN ('credit_mb', 'cleanup_expired_relay_queue')
  AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
ORDER BY 1;
