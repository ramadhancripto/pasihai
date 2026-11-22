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
| P2-5 | sessions | No active-session list, no sign-out-all-devices | Medium | OPEN |
| P2-6 | account | No account data export | Medium | OPEN |
| P2-7 | account | No account deletion flow | Medium | OPEN — destructive, needs design + approval |
| P2-8 | auth | MFA | Low | OPEN — Supabase TOTP available; not wired |

---

## 4. Phases 3–8 — not started

| Phase | Scope | Status |
|---|---|---|
| 3 | Post edit/delete/repost; comment replies/edit/delete. Confirmed absent from `src/`; `comments.parent_id` is never written | OPEN |
| 4 | Message reactions, read receipts, typing indicators | OPEN |
| 5 | Discover, spaces, moderation queue, private-account follow approvals | OPEN |
| 6 | Business features | OPEN |
| 7 | Offline queue, sync conflicts, LAN relay (BLE/Wi-Fi Direct are **not** implemented and must not be reported as working) | PARTIAL |
| 8 | Bundle size (1.33 MB main chunk), lazy routes, remaining N+1s, a11y | OPEN |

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

---

## 6. Test evidence (reproducible)

All commands run in this session on PostgreSQL-free code paths unless stated.

| Suite | Result |
|---|---|
| `npm run smoke` | **546/546** — first reproducible green run |
| `npm run build` | **PASS** (9.75 s) |
| 15 `test:*` suites | **355 checks, 0 failures** |
| `supabase/verify/phase1-behaviour.mjs` | **34/34** — real PostgreSQL 17 + shim (recorded in Session 2; the local cluster does not persist between sessions) |
| `supabase/verify/run-migrations.mjs` | 001–042 apply on a fresh DB; 039–042 idempotent |

**Not runnable here:** hosted-project tests (no staging credentials). **Never
run, by design:** migrations against production.

---

## 7. Open product decisions

| # | Decision needed | Blocks |
|---|---|---|
| D1 | Delete the two accidental tracked files? (ordinary commit, no history rewrite) | P1-L1 |
| D2 | Should users be able to choose `entity_type` at signup, or is `person`-only correct? | P2-4 |
| D3 | Account deletion: hard delete via `auth.users` CASCADE, or soft-delete + retention window? | P2-7 |
| D4 | Apply the migration set to the live project (rehearsal → branch → one at a time)? | §5 entirely |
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
