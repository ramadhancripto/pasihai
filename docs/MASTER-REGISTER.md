# PASIHAI — MASTER DEVELOPMENT REGISTER

**Single authoritative status document.** Supersedes the status sections of all
earlier reports. When this file and another report disagree, this file wins.

- **Branch:** `fix/pasihai-phase1-security-integrity`
- **Baseline:** `1dabf3f` (`local-relay-lab-review`)
- **Pushed:** **NO** — awaiting explicit approval
- **Production DB touched:** **NO**

---

## How to read this register

`DONE` means implemented **and** tested by execution. Code that exists but has
not been exercised is `PARTIAL`. Nothing is marked `DONE` on the strength of
the code merely being present — that rule was added because two earlier reports
described Phase 1 as complete while the fixes had never been run against a
database.

Statuses: `DONE` · `PARTIAL` · `OPEN` · `BLOCKED` · `ACCEPTED RISK`

---

## 1. Readiness reconciliation

Three different scores have been quoted for this codebase. They measured
different things, which is why they looked contradictory:

| Score | What it actually measured | Still valid? |
|---|---|---|
| 5.5 / 10 | **The live hosted database**, before Phase 1 | **Yes** — Phase 1 is not applied there |
| 7.5 / 10 | **The repository**, after Phase 1 | **Yes** — repo work is verified |
| "544 checks passing" | A historical smoke run | **No** — was not reproducible; now 546/546 |

**Canonical statement:** *The repository is at ~7.5/10. The deployed system is
at ~5.5/10. The gap is the unapplied migration set.* Do not quote a single
number without saying which of the two you mean.

---

## 2. Phase 1 — Security & integrity

| ID | Module | Problem | Priority | Status | Implementation | Tests |
|---|---|---|---|---|---|---|
| P1-C1 | notifications | Any authenticated user could insert a notification into **any** inbox; `user_id` was unconstrained | Critical | **DONE (repo)** · **OPEN (live)** | `039`: `notify_user()` RPC derives actor from `auth.uid()`, refuses self/blocked/unknown-type, 40/hr limit; INSERT policy dropped; table INSERT revoked | `phase1-behaviour` 1.1–1.6 |
| P1-C2 | offline | One global IndexedDB shared by every account; never cleared on sign-out → cross-account cache leak | Critical | **DONE** | `localDatabase.js` scopes DB as `pasihai:<userId>`, wipes on sign-out; `AuthContext` syncs scope on *every* identity transition | `test-phase1` 1.1–1.13 |
| P1-C3 | comments | No post-visibility check on INSERT → comment on private/followers posts by guessing id | Critical | **DONE (repo)** · **OPEN (live)** | `039`: `comments_insert_auth` requires `can_see_post()` | `phase1-behaviour` 2.3, 2.8, 2.9 |
| P1-H1 | reactions | Same missing visibility check, plus `SELECT USING (true)` exposed every reaction platform-wide | High | **DONE (repo)** · **OPEN (live)** | `039`: INSERT requires `can_see_post()`; SELECT scoped to visible posts | `phase1-behaviour` 2.4, 2.7 |
| P1-H2 | RLS helpers | `is_space_member` SECURITY DEFINER, no `search_path`, no REVOKE | High | **DONE** | `040` | `phase1-behaviour` 5.1–5.3 |
| P1-H3 | RLS helpers | `can_see_post`, `is_blocked_by` unhardened | High | **DONE** | `040` | idem |
| P1-H4 | chat | `startDirect` non-atomic (orphan conversations), N+1, duplicate DMs, ignored blocks | High | **DONE** | `041`: `create_direct_conversation()` — advisory lock on ordered pair, single transaction, block-aware | `phase1-behaviour` 3.1–3.12, 4.1–4.3 |
| P1-H5 | chat | `react()` had no try/catch; `resolveMedia()` toasted success before knowing the outcome | High | **DONE** | `Chat.jsx` reports real outcomes; unavailable actions labelled unavailable | `test-phase1` 4.1–4.4 |
| P1-M2 | chat | `getUnreadCount` issued one COUNT per conversation | Medium | **DONE** | 2 queries total, client-side comparison | `test-phase1` |
| P1-M6 | DB grants | 16 definer RPCs reachable by `anon` because `pg_default_acl` grants anon directly and `CREATE OR REPLACE` preserves ACLs, so `REVOKE FROM PUBLIC` alone never denied anon | Medium | **DONE** | `042`: revoke PUBLIC **and** anon on every callable definer fn | `phase1-behaviour` 5.3, `test-phase1` 5.23–5.25 |
| P1-M1 | tests | `npm run smoke` failed before running a check; "544 checks" not reproducible | Medium | **DONE** | See §6 | **546/546** |
| — | chat | Message reactions | — | **OPEN** (deliberately) | No table exists. Must NOT be marked done until implemented and tested | honesty suite asserts it does *not* fake success |
| P1-L1 | repo hygiene | Two accidental tracked files (shell-output artefacts, **not** credentials) | Low | **BLOCKED** | Needs approval — deletes files from a branch | — |
| P1-L3 | android | `NEARBY_WIFI_DEVICES` declared but unused | Low | OPEN | — | — |
| P1-L4 | feed | Repost button opens the share sheet | Low | OPEN | — | — |

---

## 3. Phase 2 — Account & security

| ID | Module | Problem | Priority | Status |
|---|---|---|---|---|
| P2-1 | profiles | **Live DB has an orphan auth user with no profile row** (`pasihai01@gmail.com`, created 2026-10-11) | High | **OPEN** |
| P2-2 | profiles | Live `handle_new_user` has unqualified `INSERT INTO profiles` and **no `search_path`** — a SECURITY DEFINER auth trigger that resolves `profiles` through the caller's search path. `040` already fixes this; it is simply unapplied | High | **DONE (repo)** · **OPEN (live)** |
| P2-3 | profiles | `entity_type` escalation guard | — | **DONE (already correct)** — policy pins `verified`, `entity_type` and all counts. No change needed |
| P2-4 | signup | Signup only ever passes `displayName`; every account becomes `person` although the schema permits channel/hub/community/business/creator | Medium | OPEN — needs a product decision (see §7) |
| P2-5 | sessions | No active-session list, no sign-out-all-devices | Medium | **DONE (repo)** — `signOutAllDevices()` global scope; `listSessions()` returns the current session plus an explicit `limitation` string. Supabase exposes no client endpoint listing other sessions, so no device list is invented. Settings UI wiring still OPEN |
| P2-6 | account | No account data export | Medium | **DONE (repo)** — `dataExportService` reads 17 sections under normal RLS, excludes phone numbers, and reports per-section `errors[]` so a failed read never reads as "no data". Settings UI wiring still OPEN |
| P2-7 | account | No account deletion flow | Medium | **DONE (design + repo + verified)** — see §3a. Requires the literal word `FUTA` plus the current password; refuses while the user owns groups; records an intent and signs out. The client never deletes `auth.users`. Needs a privileged backend worker to complete a deletion |
| P2-8 | auth | MFA | Low | OPEN — Supabase TOTP available; not wired |

### 3a. Account deletion — why it does not delete

A browser client holds a publishable key and an authenticated session. It
cannot delete from `auth.users`, and a policy permitting that would let any
user destroy any account. So deletion is a two-part design:

1. **Client** (`accountDeletionService`): requires the literal word `FUTA`
   *and* the current password (verified through `signInWithPassword`),
   refuses while the user still owns groups (deleting would strand them),
   then writes an intent to `account_deletion_requests` and signs out.
2. **Privileged backend** (service_role, not yet written): reads pending
   requests and performs the actual deletion.

The client reports `state: 'submitted'`, never "deleted". If the insert
fails it says the account still exists.

**Migration 043 — `account_deletion_requests`**, verified on PostgreSQL 17:

| Attack attempted | Result |
|---|---|
| A requests deletion for B | RLS violation |
| A sets own request to `completed` | permission denied (no UPDATE grant) |
| A deletes own request | permission denied (no DELETE grant) |
| B reads A's request | 0 rows |
| A files a second open request | unique violation (partial index) |
| `anon` reads the table | permission denied |

RLS is enabled **and forced**; `authenticated` holds SELECT/INSERT only.

---

## 4. Phases 3–8 — not started

| Phase | Scope | Status |
|---|---|---|
| 3 | Post edit/delete/repost; comment replies/edit/delete | **DONE (repo)** — `updatePost`, `deletePost` (soft), `repost`, `updateComment`, `deleteComment` (soft) in the existing content repository; `addComment` now writes `parent_id`. Found and fixed a blocking defect (§4a). UI wiring for edit/delete still OPEN |
| 4 | Message reactions, read receipts, typing indicators, attachments | **PARTIAL** — reactions, read receipts, typing indicators and attachment validation/storage **DONE and tested** (§4b). Remaining OPEN: realtime consistency across reconnects, delivery guarantees |
| 5 | Discover, spaces, moderation queue, private-account follow approvals | **PARTIAL** — private accounts + follow approvals **DONE and tested** (§5a): migrations 047/048, 26 DB behaviours verified. Remaining OPEN: Discover search/recommendations, space membership requests, space roles, moderation queue, reporting/blocking UI |
| 6 | Business features | OPEN |
| 7 | Offline queue, sync conflicts, LAN relay (BLE/Wi-Fi Direct are **not** implemented and must not be reported as working) | PARTIAL |
| 8 | Bundle size, lazy routes, N+1s, a11y | **PARTIAL** — entry chunk **1,330.71 kB → 1,093.21 kB** (−18.6% gzip) via three lazy routes; thread-reaction N+1 avoided with one `.in()` query. Remaining OPEN: loading/error states audit, mobile responsiveness sweep, a11y audit, visual consistency |

### 4a. Defect found in Phase 3 — comment soft-delete was impossible

`comments` is soft-deleted by setting `deleted_at`, and the UPDATE policy
existed for that purpose. But `comments_select_visible` filtered on
`deleted_at IS NULL`, and **PostgreSQL applies the SELECT policy to the NEW
row of an UPDATE**. The moment `deleted_at` was set, the row failed its own
SELECT policy:

```
ERROR: 42501: new row violates row-level security policy for table "comments"
LOCATION: ExecWithCheckOptions, execMain.c
```

Bisected on PostgreSQL 17 — `USING (true)` passes, `USING (can_see_post(...))`
alone passes, `USING (deleted_at IS NULL)` alone fails. Net effect: **no user
could ever delete a comment**, author included. It was invisible because
`deleteComment` did not exist in the client until Phase 3.

`posts` never had the bug because `can_see_post()` returns TRUE for the author
before it checks `deleted_at`. Migration `044` gives comments the same author
carve-out — one extra branch, `author_id = auth.uid()`, so nothing new is
exposed. Verified on real roles: author soft-delete now returns the row,
other users still see 0, and non-authors still cannot delete.

### 4b. Message reactions — why they were not "done" before Phase 4

`chatService.reactToMessage` existed and looked implemented. In live mode it
was a hard stub:

```js
async reactToMessage() {
  const err = new Error('Hisia kwenye ujumbe bado hazijaunganishwa na database.')
  err.code = 'NOT_IMPLEMENTED'
  throw err
}
```

Only `mockChatRepository` produced reactions — by incrementing a counter in
the in-memory fixture database. Anyone testing offline saw working reactions;
any real user got an exception. There was no `message_reactions` table.

Phase 4 replaced both halves: migration `045` (table + four owner- and
participant-scoped policies) and a real repository implementation with
toggle semantics. `test-phase4-reactions.mjs` fails if the stub ever returns.

**Read receipts** were half-present: `last_read_at` was read for unread
counts but only `markAllRead()` wrote it, so opening one thread never cleared
its badge. `markThreadRead` / `listReadState` close that gap; the existing
`participants_update_own` policy already permitted exactly this write.

**Typing indicators** had no implementation of any kind. They use Supabase
Realtime broadcast, not a table — persisting "is typing" would leave stale
rows after every dropped connection. The code states its own limit: it is
best-effort, not queued, and a stale indicator would be a lie.

**Attachments** were the same pattern a third time: `attachMedia` returned
`{ convId }`, uploaded nothing, and there was no chat bucket to upload to.
Migration `046` adds a **private** bucket with conversation-scoped policies
(`chat_group_is_active`, the same predicate as messages and reactions) and
the client now validates → checks participation → uploads → inserts →
returns a signed URL, cleaning up the object if the insert fails.

Still genuinely absent and OPEN: realtime consistency across reconnects, and
delivery guarantees.

---

## 5. Live database state — the deployment gap

Read-only audit of `lbcpacijbiukqcpkfktp` on 2026-11-22.

**The live schema is a ~031/032-era snapshot. Eleven repository migrations were
never applied:** `016`, `034` (partially — helper functions exist, tables do
not), and `039`–`042`.

| Confirmed live | Evidence |
|---|---|
| P1-C1 exploitable | `notifications_insert_auth WITH CHECK ((auth.uid()=actor_id) OR (actor_id IS NULL))` — no `user_id` constraint |
| P1-H1 exploitable | `reactions_select_all USING (true)`; INSERT has no visibility predicate |
| `handle_new_user` unhardened | no `proconfig`; body uses unqualified `profiles` |
| Orphan user | `pasihai01@gmail.com` has no profile row |

Live data is small and non-sensitive: 3 auth users, 2 profiles, 10 posts,
5 messages, 0 notifications.

**Nothing has been applied.** The rehearsal plan is in
`docs/LIVE-DB-DRIFT-2026-11-22.md`.

### 5a. Private accounts — what was actually missing

Checked against the deployed project first: neither `profiles` nor `follows`
had **any** column for a privacy flag, a follow request or a status. Zero
rows returned from `information_schema`. So this was absent, not unwired.

The graph was also world-readable (`follows_select_all USING (true)`), which
is merely unprivate in a public product and actively leaks once privacy
exists.

Two holes were found by testing rather than reasoning:

1. **A pending request would have granted access.** `can_see_post`'s
   followers branch matched any row in `follows`, so the request itself would
   have unlocked every followers-only post. Migration 048 requires
   `status = 'accepted'`.
2. **A requester could self-accept.** My first UPDATE policy allowed either
   party — `UPDATE 1` on PostgreSQL 17. RLS gates which *rows* you may write,
   not which *transition* you may make. The policy is now followee-only.

The same class of error appeared in the decline path: `follows_delete_own`
is follower-only, so a target deleting a pending request silently affected 0
rows. 047 adds a narrow policy allowing the followee to delete a pending row
and nothing else.

Verified: 26 behaviours in `phase5-behaviour.mjs` against real roles.

### 8a. Bundle — what was measured, what moved, what did not

Baseline entry chunk: **1,330.71 kB / 372.88 kB gzip**, one chunk.

A sourcemap analysis of that chunk: 44.1% app code, 20.2% `react-dom`,
~29% supabase client libraries (`auth-js` alone 406 kB source), 7.3%
`libphonenumber-js`.

| Change | Entry chunk | Gzip |
|---|---|---|
| baseline | 1,330.71 kB | 372.88 kB |
| `CreatorStudio` lazy | 1,106.85 kB | 307.71 kB |
| + `StyleGuide`, `LocalRelayLab` lazy | **1,093.21 kB** | **303.38 kB** |

The creative editor cluster (CreativeEditor, PropertiesPanel, CanvasStage,
toolRegistry, creativeModel, creativeRender — ~230 kB of source) is what
moved, and only after confirming the route was already gated behind
`visitedRoutes`, so a normal session never fetches it.

**A change that did NOT help, recorded so it is not credited later:**
`src/utils/phone.js` was switched to `libphonenumber-js/min`. Built both
ways, the output was byte-identical — Vite already tree-shakes the unused
metadata. The import is kept because it states the intended contract; the
size claim is withdrawn.

What remains is genuine first-screen cost: `react-dom` and the supabase
client are needed immediately. Splitting them would defer working
functionality, so they are recorded as a known limit.

## 6. Test evidence (reproducible)

All commands run in this session on PostgreSQL-free code paths unless stated.

| Suite | Result |
|---|---|
| `npm run smoke` | **546/546** — first reproducible green run |
| `npm run build` | **PASS** (7.1 s) |
| 20 `test:*` suites | **543 checks, 0 failures** |
| `supabase/verify/phase1-behaviour.mjs` | **34/34** — real PostgreSQL 17 + shim |
| `supabase/verify/phase5-behaviour.mjs` | **26/26** — real PostgreSQL 17 + shim, run this session |
| `supabase/verify/run-migrations.mjs` | 001–042 apply on a fresh DB; 039–042 idempotent |

**Not runnable here:** `test:live` and `test:hosted-relay` need staging
credentials and report SKIPPED — they are **not** counted as passing.
**Never run, by design:** migrations against production.

Migrations `043`–`048` were applied to a **fresh local PostgreSQL 17
database** (all 001–044, 45/46; the 46th file is the known-broken
`PASIHAI_FULL_MIGRATION.sql` — see M4) and their behaviour verified against
real roles via `SET ROLE authenticated` with JWT claims.

---

## 7. Open product decisions

| # | Decision needed | Blocks |
|---|---|---|
| D1 | Delete the two accidental tracked files? (ordinary commit, no history rewrite) | P1-L1 |
| D2 | Should users be able to choose `entity_type` at signup, or is `person`-only correct? | P2-4 |
| D3 | ~~Account deletion: hard delete vs soft delete~~ — **partly answered by implemented design**: the client can only file an intent; the destructive step is a privileged backend action, so hard-vs-soft is now a *backend worker* decision, not a client one. Still open: retention window before irreversible deletion, and whether to build that worker now | P2-7 completion |
| D4 | Apply the migration set to the live project (rehearsal → branch → one at a time)? Now `016`, `034`, `039`–`048` | §5 entirely |
| D5 | Merge or discard pre-existing duplicate/orphan DM conversations? | P1-H4 residue |

---

## 8. Change log

| Commit | Summary |
|---|---|
| `cd49663` | Master audit 2026-11-22 |
| `be67ed2` | Migrations 039–041 |
| `d85964f` | Notifications via RPC |
| `ae6ddbb` | Atomic `startDirect`, 2-query unread count |
| `64830f9` | Per-user IndexedDB + sign-out wipe |
| `361db09` | Honest chat outcomes |
| `1a0991a` | Phase 1 regression suite |
| `3b7a899` | Migration 042 (anon grant closure) |
| `08fdcb0` | Behaviour test harness |
| `558b28c` | Fixed inverted verification query in 040 |
| `8ed8cfe` | 042 coverage in regression suite |
| `3efcc6e` | Verification results recorded |
| `3b41aba` | Progress log Session 1 |
| `7092a13` | Live DB drift report |
| `75acea2` | **`npm run smoke` repaired — 546/546** |
| `767020b` | Single authoritative master development register |
| `44df5c3` | Phase 2 — sessions, data export, account deletion + migration 043 |
| `31ba37f` | Phase 3 — post & comment writes, `parent_id`, migration 044 |
| `f41b182` | Register: Phase 2 and Phase 3 recorded, plus §3a and §4a |
| `37a9ad3` | Phase 4 — real message reactions, migration 045 |
| `95b20e5` | Phase 4 — read receipts + typing indicators |
| `fd3089b` | Phase 4 — attachment validation + private chat storage, migration 046 |
| `277294b` | Phase 5 — private accounts, migrations 047/048 |
| `e17f0c1` | Phase 8 — lazy CreatorStudio, entry chunk −224 kB |
| `9a274e2` | Phase 8 — lazy developer surfaces |
| `715b3d0` | Register: Phase 5 recorded |
