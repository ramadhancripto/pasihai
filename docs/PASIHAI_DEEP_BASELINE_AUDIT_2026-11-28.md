# PasiHai — Deep Baseline Audit (2026-11-28)

**Scope:** the local project `C:\Users\user\Desktop\PYTHON\pasihai\pasihai` as found on 2026-11-28 (branch `release/pasihai-ui-ux-20261123`, HEAD `21a561f`, plus 168 uncommitted files), after only the build-unblocking repairs C-01…C-09 recorded in `docs/ENGINEERING_BASELINE_AND_READINESS_2026-11-28.md`.
**Rule:** this document describes the state **before** the deep repair. Results after the repair are in `docs/PASIHAI_DEEP_REPAIR_AND_READINESS_REPORT.md`.
**Method:** every finding below comes from something that was executed: a build, a test suite, a SQL probe run as a real database role, or a journey through the real repositories against a local Supabase-compatible stack. Findings that are inferred from reading code are marked *(code reading)*.

---

## 1. Test environment used for the baseline

The hosted Supabase project was **not** touched. All testing ran in an isolated Linux environment:

| Component | Version / detail |
| --- | --- |
| PostgreSQL | 16, `127.0.0.1:54329`, databases `pasihai_verify` (suites) and `pasihai_live` (live stack) |
| Auth | GoTrue v2.177.0, the same server Supabase runs (real signup, password login, JWT) |
| REST | PostgREST v12.2.3, roles `anon` / `authenticated` / `authenticator` as on Supabase |
| Gateway | Small node proxy on `127.0.0.1:54321` (`/auth/v1` → GoTrue, `/rest/v1` → PostgREST), so `@supabase/supabase-js` talks to it exactly as to a hosted project |
| Schema | Numbered migrations 001…056 applied in order (the stale `PASIHAI_FULL_MIGRATION.sql` excluded) |
| **Not available** | Supabase Realtime, Storage API, Edge Functions, Cloudinary, Android devices |

The app was run in live mode (`VITE_SUPABASE_MODE=live`) against this stack, with separate accounts.

## 2. Architecture and module inventory

| Layer | What exists | State found |
| --- | --- | --- |
| UI | React 19 + Vite 7 SPA; pages Home, Feed, Chat, Gundua, Spaces/Communities, Profile, Creator Studio; Capacitor Android shell | Builds after C-01; 785 smoke checks pass in mock mode |
| Services | `authService`, `chatService`, `socialService`, `syncEngine`, outbox | Mock-first; several live paths never exercised |
| Repositories | `data/repositories/index.js` chooses mock or Supabase repos by `VITE_SUPABASE_MODE`; 9 Supabase repos | Live repos load lazily; some methods are stubs |
| Database | 55 numbered migrations, RLS on all public tables, SECURITY DEFINER RPCs | Fresh install passes; three branches use colliding numbers |
| Storage | Supabase Storage policies (`storage-rls-test`); media uploads go to Cloudinary unsigned | Storage API never run; Cloudinary upload unsigned |
| Offline | IndexedDB (`localDb`), outbox with idempotency keys, sync engine | Unit-tested; data not cleared on sign-out |
| Realtime | None | Chat and notifications need a manual refresh |
| Core Engine (transmission orchestration, Internet Relay, device-to-device) | Interfaces and tables only | Not implemented (out of scope for this initiative) |

## 3. Real versus mock functionality (baseline)

| Area | Mock mode | Live mode (local stack) |
| --- | --- | --- |
| Signup / login | Works (simulated) | **Broken.** Signup returns HTTP 500 "Database error saving new user". Every live journey is blocked by this. |
| Friends | Works | Blocked by signup; in SQL probes a user could **insert an "accepted" friendship without consent** |
| Direct messages | Works | Blocked by signup; non-atomic creation (two inserts) could leave orphan conversations *(code reading)*; a blocked user could still message the person who blocked them |
| Message reactions, tone, media clear/resolve/attach | Works in memory | **Fake success.** Live stubs returned `ok` without saving anything |
| Sending a message via `chatService` | Works | The message saves, then `chatService` throws a TypeError (`updated.find` on a non-array), so the UI reports a failure for a message that was delivered |
| Notifications | Works | Client-side insert allowed **spoofed system notifications** from any user |
| Status row | Works | Shows **fake demo statuses** when the live list is empty or fails |
| Feed comments | Works | Shows **demo comments** in live mode |
| Feed | Works | Fails when IndexedDB is unavailable (cache write throws and aborts the feed) |
| Community creation | Works | Creates the space but **the creator never becomes owner** (owner insert blocked by a guard trigger; error swallowed). Any member could rename the community. |
| Internet Relay daily limit | Works | Reports `ok:true` even when the save fails |

## 4. Frontend findings

| ID | Finding | Evidence |
| --- | --- | --- |
| F-01 | Build failed: 3 icons imported but not exported (C-01 fixed) | `npm run build` |
| F-02 | Demo data rendered in live mode (StatusRow, FeedPanels) | Code + live-mode render |
| F-03 | UI calls to chat media/tone functions have no error handling, so stub errors would be unhandled | *(code reading)* `Chat.jsx`, `ChatPanels.jsx` |
| F-04 | Entry bundle about 1.99 MB JS (gzip 543 kB) | Build output |
| F-05 | Creator Studio palette contrast: 2 checks fail | `test-post-studio.mjs` 34/36 |
| F-06 | No global error boundary or logging service | *(code reading)* |

## 5. Backend and database findings

| ID | Finding | Evidence |
| --- | --- | --- |
| B-01 | `handle_new_user` trigger uses an unqualified `profiles`; GoTrue runs it with `search_path=auth`, so signup fails | Live signup HTTP 500; GoTrue log |
| B-02 | Owner row for a new space is blocked by `private_channel_guard_member()`; client ignores the error | E2E probe: no owner row after create |
| B-03 | `spaces_update_admin` lets any member update the space | E2E probe as member: rename succeeds |
| B-04 | Migration numbers collide across three lines (relay 037–038, fix branch 039–049, local 037/038/041–054) | Git comparison |
| B-05 | `db:verify` executed the stale full-migration file (C-02 fixed) | `npm run db:verify` |
| B-06 | Hosted database state unknown; the fix branch's drift note says the hosted DB is at about 031–038 | Document on fix branch (not re-verified, read-only rule) |
| B-07 | Direct conversation created with separate inserts, not atomically | *(code reading)* |

## 6. Authentication and security findings

Probes ran as the real roles (`anon`, `authenticated` with a JWT subject), not as superuser.

| ID | Severity | Finding | Probe result |
| --- | --- | --- | --- |
| S-01 | Critical | Forced friendship: insert with `status='accepted'` | Allowed (C-03/055 fixed) |
| S-02 | Critical | Blocked user can create a DM and send messages to the blocker | Allowed (C-03/055 fixed) |
| S-03 | Critical | Notification spoofing: any user inserts a notification for anyone, any type, any title | Allowed |
| S-04 | High | 41 SECURITY DEFINER functions executable by `anon` (default PUBLIC grant) | Confirmed in `pg_proc` |
| S-05 | High | `anon` (no login, publishable key) can read follows, reactions and other social tables where policies are `USING (true)` | Rows returned to anon |
| S-06 | High | Any member can rename or alter a community (B-03) | Allowed |
| S-07 | High | Reactions and comments: private-channel rules not applied consistently to insert policies | SQL checks |
| S-08 | High | Offline data (IndexedDB, caches) is not removed on sign-out, which leaks data on shared phones | *(code reading)* |
| S-09 | High | Cloudinary upload preset is unsigned and public | *(code reading)*; not fixable without a server-side signer |
| S-10 | Medium | Status media cannot be deleted by its owner (C-04/056 fixed) | SQL probe |

## 7. Broken workflows (baseline)

1. Live signup, and therefore **every** live journey (S-01…S-07 were found through SQL probes because the app journey could not start).
2. Live message send through `chatService` (reports failure after saving).
3. Community creation without an owner; owner-only settings unreachable.
4. Feed without IndexedDB.
5. Live chat reactions, tone, media actions (fake success).

## 8. Test evidence at baseline

| Suite | Result |
| --- | --- |
| `npm run build` / `npm run smoke` | FAIL before C-01; PASS 785/785 after |
| DB suites (behavior, contacts, groups, groups-rbac, messages-security, storage-rls, space-posts, block-friendship) | PASS on migrations 001–056 |
| Script tests (`scripts/test-*.mjs`) | PASS except post-studio 34/36; live-rest SKIP (no credentials) |
| Live-stack E2E | **0 journeys possible** (signup HTTP 500) |
| Realtime, Storage API, Cloudinary, devices | Not testable here (BLOCKED) |

## 9. Performance

- Entry bundle about 1.99 MB (gzip 543 kB), up from 1.42 MB on the fix branch, which has lazy loading.
- Chat list and feed issue per-item queries (N+1) *(code reading)*.
- No measurements on a real device were possible.

## 10. Prioritized repair plan (as decided at baseline)

| Order | Item | Why first |
| --- | --- | --- |
| 1 | B-01 signup trigger | Unblocks every live test |
| 2 | S-03, S-04, S-05 (port fix-branch 039/040/042 as 057+, plus a new anon table lock) | Critical/high security |
| 3 | B-02, B-03 space ownership and governance | Communities are unusable without an owner |
| 4 | B-07 atomic DM, message reactions (fix-branch 041/045) | Replace fake success with real persistence |
| 5 | Remove fake success and demo data in live mode | Truthful UI |
| 6 | S-08 sign-out wipe; feed resilience | Shared-phone privacy; reliability |
| 7 | Multi-account live E2E plus UI journey | Evidence for every claim |
| Deferred | S-09 Cloudinary signing, Realtime, Storage API, attachments (fix-branch 046), private accounts (047/048), bundle size | Need external infrastructure or a larger port |

## 11. Baseline scores and methodology

**Method.** Each category gets a percentage from the evidence above, then is multiplied by the weight from the directive. A category cannot score above 50% if its main journey has never run end to end, and the security score is capped while any critical item is open. The Core category measures the Core Engine (delivery orchestration, Internet Relay, device transport, offline). It is scored but not built in this initiative.

| Category | Weight | Baseline % | Points | Basis |
| --- | --- | --- | --- | --- |
| Core system | 20 | 15 | 3.0 | Orchestration about 5%, relay about 10%, device transport 0%, offline about 40% |
| Frontend | 10 | 65 | 6.5 | Builds, 785 smoke checks; demo data in live mode; 2 MB bundle |
| Backend | 15 | 30 | 4.5 | Never run live; signup broken; fake-success stubs |
| Database | 15 | 50 | 7.5 | Fresh install passes; signup trigger broken; numbering collisions; hosted state unknown |
| Security | 15 | 25 | 3.75 | 3 critical, 6 high open (2 critical fixed by C-03 during baseline work) |
| Realtime / messaging / notifications | 10 | 15 | 1.5 | No realtime; live send reports failure; notifications spoofable |
| Storage / media | 5 | 30 | 1.5 | Policies pass on shim; API untested; unsigned uploads |
| Reliability / offline | 5 | 40 | 2.0 | Outbox and sync tested; no sign-out wipe; feed fails without IndexedDB |
| Performance / operations | 5 | 15 | 0.75 | 2 MB bundle, no CI, hosted state unknown |
| **Total** | **100** | | **31.0** | |

**Baseline readiness: 31 / 100.** Confidence: medium. Live-mode scores rely on SQL probes because the app journey could not start.
