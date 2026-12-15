# Production completion · Batch 01 · 2026-12-12

## Live chat and notification recovery

**Implemented locally.** The path is `Chat` / `Thread` or `NotificationsPanel` → service → live repository → `src/lib/liveUpdates.js` → authenticated Supabase query and Realtime channel. A change invalidates the UI's existing live queries; the socket payload is never displayed as a record and a failed snapshot does not clear prior state or become fake success.

- Chat falls back to a 4-second poll; notifications to a 15-second poll. A joined socket keeps a slower 45-second reconciliation poll. Rejoining also triggers a read. Backgrounded screens skip polls.
- Snapshots are limited to 50 records per topic, ordered by `(created_at DESC, id DESC)`. This covers timestamp ties, new rows, visible chat soft deletes, and notification read-state changes/deletions within the latest window. A completely replaced full chat window invalidates every mounted chat consumer.
- Known row states are deduplicated between the socket and the read, with a bounded history; the app does not replay a socket callback as a mutation. Account teardown removes listeners and timers and ignores stale results. A transient initial `getUser()` failure retries without creating a channel before auth succeeds. An absent session does not retry.

**Limits.** This is bounded reconciliation, not a durable change feed. It does not cover arbitrary changes outside the latest window, chat updates without an observable marker when their socket event is lost, or message reactions. Confirm hosted query plans before production; 50-row responses do not guarantee low database cost. The client change does not establish any RLS or publication property on a server.

## Evidence

- Passed: `test:live-updates`, `test:auth`, `test:config`, `test:notification-contract`, `test:chat-search-contract`, `test:live-session-contract`, `test:sync-auth-lifecycle`, and `test:live-read-error-contract`.
- The live-read source check reproduced a pre-existing failure against the preserved prior source. It expected an inline Gundua friendship query. The updated check requires error propagation in both directions through the existing helper and from the auth call; no Gundua behavior was changed.
- Vite compiled with explicit mock mode, dotenv loading disabled, and a separate output directory. The build reported mixed dynamic/static import warnings and an oversized main chunk. This is neither hosted integration nor web/Android runtime evidence.
- No hosted query, migration, publication change, deployment, device test or release signing was performed. Previous debug APK, source ZIP and verified download page remain the earlier mock-build deliverables and do not contain Batch 01.

## Acceptance still required

On independently verified, authorized isolated staging: inspect actual `supabase_realtime` membership, observe delivery of persisted chat and notification rows to an allowed recipient, verify an unrelated account does not see them, interrupt and reconnect the socket, and confirm reconciliation reads back real state. Use the private staging credentials mechanism described in the older export—not production. Publication and policy changes require a separate reviewed scope and rollback plan. The staging gate and the hosted migration ledger remain unresolved. A live Android package needs that acceptance plus installation/runtime verification; no live APK has been issued.
