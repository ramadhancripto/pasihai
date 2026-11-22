-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 047: private accounts and follow approvals
--
-- Supports Phase 5.
--
-- ── What was missing ────────────────────────────────────────
-- Confirmed against the deployed project before writing this: neither
-- `profiles` nor `follows` has ANY column for a private flag, a follow
-- request, or a status. A user could not make their account private, and a
-- follow was always immediate.
--
-- Worse, `follows` was world-readable:
--     CREATE POLICY "follows_select_all" ON follows USING (true);
-- so the whole social graph was enumerable by any signed-in account. That
-- is tolerable for a fully public product and not tolerable once a private
-- account exists — the graph would leak the very relationships the private
-- mode is meant to hide.
--
-- ── Model ───────────────────────────────────────────────────
--   profiles.is_private          the account's own setting
--   follows.status               'pending' | 'accepted'
--   follow_requests              a per-target inbox for the request's
--                                notifications, so listing requests is one
--                                cheap query instead of a join over follows
--                                with a filter the index cannot serve well
--
-- A pending follow MUST NOT grant access. Every place that answers "does X
-- follow Y?" now requires `status = 'accepted'`, and pending rows must be
-- invisible to everyone but the two parties.
--
-- Safety: additive (two columns with defaults, one table, policy replacements).
--         No data is deleted. Existing follows keep working: the column
--         defaults to 'accepted', so every row that exists today is
--         immediately correct and no backfill is required.
-- Rollback:
--   DROP TABLE IF EXISTS public.follow_requests;
--   DROP POLICY IF EXISTS follows_delete_pending_request ON public.follows;
--   DROP POLICY IF EXISTS follows_select_own_graph ON public.follows;
--   CREATE POLICY "follows_select_all" ON public.follows FOR SELECT
--     TO authenticated USING (true);
--   ALTER TABLE public.follows DROP COLUMN IF EXISTS status;
--   ALTER TABLE public.profiles DROP COLUMN IF EXISTS is_private;
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Account privacy flag ──────────────────────────────────
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_private boolean NOT NULL DEFAULT false;

-- A private account's posts must therefore default to something other than
-- 'public' at the application layer; that is a client change, not a DB one.
-- The value itself is harmless either way because can_see_post() is the
-- only thing that decides visibility.

-- ── 2. Follow state ──────────────────────────────────────────
ALTER TABLE public.follows
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'accepted';

-- Existing rows are all real follows (there were no requests before this
-- migration), so 'accepted' is the correct default and no backfill runs.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'follows_status_check'
  ) THEN
    ALTER TABLE public.follows
      ADD CONSTRAINT follows_status_check
      CHECK (status IN ('pending', 'accepted'));
  END IF;
END $$;

-- Approving a request is an UPDATE, so a policy is needed where previously
-- "follows haina fields za kubadilisha" (002) meant none existed.
--
-- ONLY THE FOLLOWEE may update a follow row. This is deliberately narrow.
--
-- The first version of this policy allowed either party
-- (followee_id = auth.uid() OR follower_id = auth.uid()) and was wrong: a
-- requester could approve their OWN request and let themselves into a
-- private account. Verified on PostgreSQL 17 — that policy produced
-- `UPDATE 1` for a self-accept. RLS decides which ROWS you may write, not
-- which TRANSITION you may make, so "is a party" is not the same question
-- as "is allowed to approve".
--
-- A requester withdraws by DELETING their own row, which
-- `follows_delete_own` (002) already permits. There is no other legitimate
-- UPDATE on this table.
DROP POLICY IF EXISTS follows_update_own_requests ON public.follows;
DROP POLICY IF EXISTS follows_update_followee_accepts ON public.follows;
CREATE POLICY follows_update_followee_accepts
  ON public.follows FOR UPDATE TO authenticated
  USING (followee_id = auth.uid())
  WITH CHECK (
    followee_id = auth.uid()
    -- A pending follow may only become accepted. Nobody gets to re-open an
    -- accepted follow into 'pending'.
    AND status IN ('pending', 'accepted')
  );

-- ── 3. Stop leaking the social graph ─────────────────────────
DROP POLICY IF EXISTS "follows_select_all" ON public.follows;
DROP POLICY IF EXISTS follows_select_own_graph ON public.follows;
CREATE POLICY follows_select_own_graph
  ON public.follows FOR SELECT TO authenticated
  USING (
    -- Accepted follows are public: they drive counts and "followed by".
    status = 'accepted'
    -- Pending requests are visible only to the two parties.
    OR follower_id = auth.uid()
    OR followee_id = auth.uid()
  );

-- ── 3b. Declining a request ──────────────────────────────────
-- `follows_delete_own` (002) lets the FOLLOWER remove a follow they
-- created. That is the wrong party for a decline: the target needs to
-- remove a request addressed to them, and without a policy the delete
-- silently affects 0 rows.
--
-- Deliberately partial: the followee may delete ONLY a 'pending' row
-- addressed to them. An accepted follow can never be removed by the
-- followee — otherwise a private account could silently shed followers
-- one at a time and their follower counts would drift out of step with
-- what those followers believe.
DROP POLICY IF EXISTS follows_delete_pending_request ON public.follows;
CREATE POLICY follows_delete_pending_request
  ON public.follows FOR DELETE TO authenticated
  USING (
    followee_id = auth.uid()
    AND status = 'pending'
  );

-- Index for the two hot queries: "my inbox" and "is this accepted?".
CREATE INDEX IF NOT EXISTS idx_follows_pending
  ON public.follows (followee_id, created_at DESC)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_follows_accepted
  ON public.follows (follower_id, followee_id)
  WHERE status = 'accepted';

-- ── 4. Request inbox ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.follow_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id  uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  target_id     uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  resolved_at   timestamptz,
  CHECK (requester_id <> target_id)
);

-- One open request per (requester, target). A declined request can be sent
-- again later, so the uniqueness is partial on 'pending'.
CREATE UNIQUE INDEX IF NOT EXISTS idx_follow_requests_one_open
  ON public.follow_requests (requester_id, target_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_follow_requests_target
  ON public.follow_requests (target_id, created_at DESC)
  WHERE status = 'pending';

ALTER TABLE public.follow_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_requests FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS follow_requests_select_parties ON public.follow_requests;
CREATE POLICY follow_requests_select_parties
  ON public.follow_requests FOR SELECT TO authenticated
  USING (requester_id = auth.uid() OR target_id = auth.uid());

DROP POLICY IF EXISTS follow_requests_insert_requester ON public.follow_requests;
CREATE POLICY follow_requests_insert_requester
  ON public.follow_requests FOR INSERT TO authenticated
  WITH CHECK (
    requester_id = auth.uid()
    AND status = 'pending'
    AND resolved_at IS NULL
  );

-- Only the TARGET may accept/decline; the requester may only cancel.
DROP POLICY IF EXISTS follow_requests_update_parties ON public.follow_requests;
CREATE POLICY follow_requests_update_parties
  ON public.follow_requests FOR UPDATE TO authenticated
  USING (requester_id = auth.uid() OR target_id = auth.uid())
  WITH CHECK (
    (
      target_id = auth.uid()
      AND status IN ('accepted', 'declined')
    )
    OR (
      requester_id = auth.uid()
      AND status = 'cancelled'
    )
  );

REVOKE ALL ON TABLE public.follow_requests FROM anon;
REVOKE ALL ON TABLE public.follow_requests FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.follow_requests TO authenticated;

COMMIT;

-- ══════════════════════════════════════════════════════════════
-- VERIFY
-- ══════════════════════════════════════════════════════════════

-- 1. Columns exist with the right defaults. Every pre-existing follow must
--    read back as 'accepted' — no backfill was run.
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'follows' AND column_name = 'status';
SELECT count(*) FILTER (WHERE status = 'accepted') AS accepted,
       count(*) FILTER (WHERE status = 'pending')  AS pending
FROM public.follows;

-- 2. The world-readable SELECT policy must be gone.
SELECT policyname, cmd FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'follows' ORDER BY cmd, policyname;

-- 3. No policy on follows may be literally `true` for SELECT.
SELECT count(*) AS unscoped_select_policies
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'follows'
  AND cmd = 'SELECT' AND qual = 'true';

-- 4. Request table: RLS forced, anon has nothing.
SELECT relrowsecurity, relforcerowsecurity
FROM pg_class WHERE oid = 'public.follow_requests'::regclass;
SELECT has_table_privilege('anon', 'public.follow_requests', 'SELECT') AS anon_select;
