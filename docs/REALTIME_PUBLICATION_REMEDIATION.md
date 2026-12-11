# Supabase Realtime remediation — review only

**Status:** no production changes made. Do not execute the draft below without explicit production authorization and a migration-history reconciliation plan.

## Read-only findings (2026-12-09)

- Project `lbcpacijbiukqcpkfktp` reports DB and Realtime services `ACTIVE_HEALTHY`; Realtime's own health details still report `db_connected=false` and `replication_connected=false`.
- `pg_publication` contains `supabase_realtime` with INSERT/UPDATE/DELETE enabled, but `pg_publication_tables` contains **zero** rows for that publication.
- The database has `public.chat_messages` and `public.notifications`; `public.message_reactions` is absent. `pg_stat_replication` and `pg_replication_slots` returned no rows to the read-only queries.
- Hosted migration history currently ends at `038` plus four timestamped 2026-11-26 entries. Local migrations `062_message_reactions.sql` and `065_realtime_publication.sql`, as well as later migration files, are not reflected in that hosted history. This gap makes a normal sequence rollout unsafe to improvise. In particular, do not apply local migrations 081/082 to production.
- `src/lib/liveUpdates.js` now binds the chat channel only to the two existing `chat_messages` events. It no longer attempts a `message_reactions` binding against a table that is absent from this hosted schema. Message polling remains the fallback; reaction Realtime is intentionally not claimed.

## Proposed additive SQL (not run)

This is a review draft for the two *currently existing* tables only. It is idempotent, refuses to proceed if the publication or either expected table is missing, and does not create tables, alter RLS, write application rows, or change project settings. Add `message_reactions` only after migration 062 and its prerequisites have been reconciled and deployed through an authorized, complete migration plan.

```sql
BEGIN;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    RAISE EXCEPTION 'Required publication supabase_realtime is missing; stop for operator review.';
  END IF;

  IF to_regclass('public.chat_messages') IS NULL
     OR to_regclass('public.notifications') IS NULL THEN
    RAISE EXCEPTION 'Expected Realtime table is missing; stop for operator review.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'chat_messages'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications';
  END IF;
END $$;
COMMIT;

-- Verify membership; this is read-only.
SELECT pubname, schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
ORDER BY schemaname, tablename;
```

Adding publication membership is necessary for `postgres_changes`, but **not sufficient** to fix the present disconnected Realtime database/replication health. Supabase operators must diagnose the managed Realtime-to-Postgres replication connection separately. Do not restart, restore, or alter project settings without explicit authorization.

## Two-account test readiness

`scripts/test-two-account-live.mjs` uses only pre-existing credentials from a secure local environment, does not create records/uploads or log credentials, tokens, or user IDs, and includes own-profile/notification/post RLS reads, membership role/permission reads, member-message reads, and optional cross-account private message/post visibility checks. It was not run because no authorized test-account credentials are available. Run only with specifically authorized existing accounts; lack of credentials is not permission to create accounts or test data.

## Read-only refresh and safe rollout sequence (2026-12-09 local)

Fresh read-only checks confirm the publication is present, configured for INSERT/UPDATE/DELETE/TRUNCATE, and currently contains zero tables. `wal_level=logical`, `max_replication_slots=5`, and `max_wal_senders=5`; current replication connections and replication slots both remain zero. Thus PostgreSQL is configured to support logical replication, but no active Realtime replication connection is visible from the database snapshot. Management health still reports `ACTIVE_HEALTHY` while Realtime details say `db_connected=false` and `replication_connected=false`. The available read-only interface does not expose managed-worker logs/configuration, so it cannot determine whether the disconnect is a control-plane, network, credential, or worker problem. Do not guess or change credentials/settings; project-owner/Supabase-operator diagnostics are required.

`chat_messages` exists with RLS enabled, replica identity DEFAULT, and authenticated participant-scoped policies. `notifications` exists with RLS and FORCE RLS enabled, replica identity DEFAULT, and own-row policies. `message_reactions` is absent from hosted schema. Local migration 065 adds `chat_messages`, `message_reactions`, and `notifications` only if each table exists; prerequisite migration 062 creates `message_reactions` and depends on earlier chat schema and authorization functions. Hosted history lacks 062 and 065 and is drifted, so do not replay these migration files or represent 065 as applied. The SQL draft intentionally limits itself to the two existing tables and cannot repair worker health.

### Safe, reversible implementation plan (not authorized or executed)

1. Obtain explicit project-owner approval for a controlled change window and an isolated staging environment. Reconcile complete hosted schema/history against repository state first; the default project/branch is production, not a staging target.
2. In staging, verify target relation names, RLS policies, replica identity, publication owner/options, and provider Realtime health. Apply only the reviewed additive membership change for existing `public.chat_messages` and `public.notifications` in a transaction. Exclude `message_reactions` until its schema and prerequisite security migrations have been separately reviewed and safely reconciled.
3. Verify publication membership; subscribe using two authorized existing accounts; test a real event from an explicitly approved test fixture; separately test RLS visibility and nonmember denial; and confirm Realtime reports DB and replication connected. Publication membership alone is not acceptance.
4. If events/health still fail, remove only the two publication memberships with `ALTER PUBLICATION supabase_realtime DROP TABLE public.chat_messages, public.notifications` in the approved environment, then escalate worker/replication diagnostics. Never drop tables, reset a branch, or alter managed settings as a diagnostic.
5. Production rollout requires separate explicit authorization after staging passes, drift/migration reconciliation, backup/change-window review, and a named rollback owner. This plan is not authorization to deploy.

A second read-only Supabase connector check on 2026-12-09 returned the publication row with INSERT/UPDATE/DELETE/TRUNCATE enabled and `publication_tables=[]`; `wal_level=logical`, both configured limits are 5, and replication connection/logical slot/active logical slot counts are all zero. `get_project_health` reports DB and Realtime `ACTIVE_HEALTHY`, while its Realtime details still have both `db_connected=false` and `replication_connected=false`. The SQL performed was SELECT-only; no secrets were retrieved and no production setting or migration was changed.

No production changes were made during the 2026-12-09 local refresh.
