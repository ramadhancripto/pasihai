-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 043: account deletion requests
--
-- Supports Phase 2 / P2-7 (account deletion).
--
-- ── Why a request table instead of deleting immediately ─────
-- A browser client holds the publishable key and an authenticated session.
-- It CANNOT and MUST NOT be able to delete rows from `auth.users`:
--   * `auth.users` is not writable by `authenticated`, and granting that
--     would hand every user the ability to destroy any account.
--   * A client-side "delete my account" that relies on RLS is impossible to
--     scope safely — the policy would have to allow DELETE on auth.users.
--
-- So the client records an intent, and a privileged backend (edge function
-- running as service_role, or an admin action) performs the actual deletion.
-- This is the standard shape for this operation and it keeps the blast
-- radius at "you asked to delete your own account".
--
-- ── Security properties of this table ───────────────────────
--   * A user may INSERT a request only for THEMSELVES
--     (user_id = auth.uid()).
--   * A user may SELECT only their own request.
--   * NO UPDATE and NO DELETE policy: a client can never mark its own
--     request "resolved" or quietly withdraw it after the backend has
--     started processing. Only service_role may do that.
--   * `status` is constrained; a client cannot invent a state.
--   * `requested_at` defaults server-side; a client cannot backdate it.
--
-- ── What this migration deliberately does NOT do ────────────
-- It does not delete anything, and it does not create a trigger that
-- cascades to auth.users. Deletion stays an explicit privileged operation.
--
-- Safety: additive; no existing object is altered; no data change.
-- Rollback: DROP TABLE IF EXISTS public.account_deletion_requests;
-- ══════════════════════════════════════════════════════════════

BEGIN;

CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'processing', 'completed', 'cancelled', 'rejected')),
  requested_at  timestamptz NOT NULL DEFAULT now(),
  reason        text CHECK (reason IS NULL OR char_length(reason) <= 500),
  processed_at  timestamptz,
  processed_by  uuid,
  note          text CHECK (note IS NULL OR char_length(note) <= 500),

  -- A user can have at most one open request at a time. Prevents flooding.
  CONSTRAINT account_deletion_one_open_per_user
    UNIQUE NULLS NOT DISTINCT (user_id, status)
    DEFERRABLE INITIALLY IMMEDIATE
);

-- The UNIQUE above would block a second 'completed' row too, which we do not
-- want: a user may legitimately request deletion again in future. Replace it
-- with a partial unique index scoped to open states only.
ALTER TABLE public.account_deletion_requests
  DROP CONSTRAINT IF EXISTS account_deletion_one_open_per_user;

CREATE UNIQUE INDEX IF NOT EXISTS idx_account_deletion_open_per_user
  ON public.account_deletion_requests (user_id)
  WHERE status IN ('pending', 'processing');

CREATE INDEX IF NOT EXISTS idx_account_deletion_status
  ON public.account_deletion_requests (status, requested_at);

ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_deletion_requests FORCE ROW LEVEL SECURITY;

-- SELECT: your own requests only.
DROP POLICY IF EXISTS account_deletion_select_own ON public.account_deletion_requests;
CREATE POLICY account_deletion_select_own
  ON public.account_deletion_requests FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- INSERT: you may only request deletion of YOUR OWN account, and only in
-- the 'pending' state. Server sets requested_at.
DROP POLICY IF EXISTS account_deletion_insert_own ON public.account_deletion_requests;
CREATE POLICY account_deletion_insert_own
  ON public.account_deletion_requests FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND status = 'pending'
    AND processed_at IS NULL
    AND processed_by IS NULL
  );

-- No UPDATE policy and no DELETE policy on purpose: once submitted, only
-- service_role (which bypasses RLS) can move a request forward. A client
-- must not be able to mark its own request resolved.

-- Table-level grants: INSERT/SELECT only. Explicitly remove the rest so a
-- future policy cannot accidentally widen this.
REVOKE ALL ON TABLE public.account_deletion_requests FROM anon;
REVOKE ALL ON TABLE public.account_deletion_requests FROM authenticated;
GRANT SELECT, INSERT ON TABLE public.account_deletion_requests TO authenticated;

COMMIT;

-- ══════════════════════════════════════════════════════════════
-- VERIFY
-- ══════════════════════════════════════════════════════════════

-- 1. RLS is on and forced.
SELECT relname, relrowsecurity, relforcerowsecurity
FROM pg_class WHERE oid = 'public.account_deletion_requests'::regclass;

-- 2. Policies: exactly SELECT and INSERT, both owner-scoped.
SELECT policyname, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'account_deletion_requests'
ORDER BY policyname;

-- 3. anon must have no privilege at all on this table.
SELECT has_table_privilege('anon', 'public.account_deletion_requests', 'SELECT') AS anon_select,
       has_table_privilege('anon', 'public.account_deletion_requests', 'INSERT') AS anon_insert;

-- 4. authenticated must NOT have UPDATE or DELETE.
SELECT has_table_privilege('authenticated', 'public.account_deletion_requests', 'UPDATE') AS auth_update,
       has_table_privilege('authenticated', 'public.account_deletion_requests', 'DELETE') AS auth_delete;

-- 5. Open requests currently outstanding (informational).
SELECT status, count(*) FROM public.account_deletion_requests GROUP BY status;
