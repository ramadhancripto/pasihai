# PasiHai — Engineering Baseline, Reconciliation & Readiness (2026-11-28)

**Bottom line:** the project on this computer is a mix of three separate lines of work that have never been combined, and it did not build. I preserved all of it. I made 13 small, tested repairs to files in the working folder and recorded every one here (no commits, pushes, merges, deployments or hosted migrations). PasiHai is **not production-ready**. Two security problems that are still open on every line are now closed locally (G-01, G-02), but the security work on branch `fix/pasihai-phase1-security-integrity` has not been brought into the line you work on, and no real-device, realtime or hosted-database testing exists.

Evidence environment: a reconstruction of this working folder in the Claude cloud sandbox (git objects copied from `.git/objects/pack` plus the 168 uncommitted files from `SOMA-Kwanza.txt`), Node 22.23.4, PostgreSQL 16.15 on 127.0.0.1:54329 with the repo's Supabase shim, and Chromium 1243 for browser checks. The tooling in the local VM was unavailable (the device did not have the 17 GB of free disk it needs), so tests were run in the sandbox against identical file contents. Byte-for-byte equality was checked before each write.

---

## A. Local project baseline (before any change)

| Item | Value |
| --- | --- |
| Folder | `C:\Users\user\Desktop\PYTHON\pasihai\pasihai` |
| Checked-out branch | `release/pasihai-ui-ux-20261123` |
| HEAD | `21a561f` — "fix(ui): remediate build warnings" (2026-11-24) |
| `.git` | Re-cloned 2026-11-24 09:36 (single pack, 42 MB); one `FETCH_HEAD` from `Downloads\pasihai-ui-release (1).bundle` |
| Staged changes | 0 (the index equals HEAD) |
| Uncommitted files | **168** listed in `SOMA-Kwanza.txt` (113 new, 55 modified vs HEAD), all written 2026-11-28 10:11 |
| Declared base of those 168 files | `e4aacb9` — **this commit does not exist in the local repository, either bundle, or GitHub** |
| Other untracked items | `pasihai-ui-release.bundle` (HEAD `7ab88db`), `pasihai-ui-release (1).bundle` (HEAD `21a561f`), `SOMA-Kwanza.txt`, `preview/index.html`, old audit `.txt` dumps, `orodha.txt`, `tconfig`, a `.lnk` shortcut, a second `-files .env…` junk file |
| Ignored but present | `.env.local`, `supabase/.temp/` (**the Supabase CLI is linked to the hosted project**), `migration-archive/`, `migration-backup/`, `node_modules/`, `dist/` |

**What the 168 uncommitted files contain:** Communities (creation stages 1–10, home, manage, settings, groups tab), hubs merged into communities, Public Channel wizard, Private Channel (wizard, invites, membership, publishing, member reads, interactions), group creation stages and governance, Creator Studio checks, plus migrations **037–038 and 041–054** (039 and 040 are absent) and their verification scripts.

**State of that work as found:**

| Check | Result |
| --- | --- |
| `npm run build` | **FAIL** — `IconImage`, `IconSmile` and `IconReply` are imported by 4 files, but no `icons.jsx` in any reachable commit exports them (they were presumably in `e4aacb9`) |
| `npm run smoke` | **FAIL** (same cause) |
| `npm run db:verify` | **FAIL** — 053/054: the runner also executes the stale `PASIHAI_FULL_MIGRATION.sql` |
| Numbered migrations 001–054 (local Postgres) | PASS (53 files; there is no 021, 039 or 040) |

Completeness of the local-only work: the community, channel and group modules are **functionally implemented in mock mode and verified by their own scripts** (see section I). Live-mode (Supabase) paths exist for private channels through RPCs, but they have never run against a real Supabase stack.

## B. Git comparison: local, GitHub and other lines

| Line | Where it exists | Relation to `main` (c18028e) | Migrations it adds |
| --- | --- | --- | --- |
| `main` | local + GitHub | — | up to 036 |
| `local-relay-lab-review` (1dabf3f) | local + GitHub | +1 commit | 037 relay ack, 038 relay quota |
| `fix/pasihai-phase1-security-integrity` (c397fc4) | local branch; on GitHub only as an ancestor of `feature/…` | +47 commits | **039–049** (security, account deletion, message reactions, chat media, private accounts, …) |
| `feature/pasihai-ui-ux-redesign-20261123` (179834e) | local + GitHub | fix + 1 commit | same as fix |
| `release/pasihai-ui-ux-20261123` (21a561f) **checked out** | local + GitHub | +15 commits (UI cherry-picks only) | **none** — it has none of the security migrations |
| Uncommitted working tree (168 files) | **only on this computer** | based on the missing `e4aacb9` | 037–038, 041–054 |
| Claude cloud draft `repair/full-system` | Claude sandbox only, never pushed | +1 commit + 4 uncommitted migrations | 039–042 (superseded, see H) |

**Migration-number collisions (the central integration risk):**

| Number | relay branch | fix branch | local working tree |
| --- | --- | --- | --- |
| 037 | relay_recipient_ack | — | remove_hubs |
| 038 | relay_quota_commission_hai | — | public_channel |
| 039–040 | — | phase1 authorization, SECURITY DEFINER hardening | *(missing)* |
| 041–049 | — | atomic DM … live function repair | space posts RLS … private channel publish remediation |
| 050–054 | — | — | private channel publish/read/interactions |

Compatibility test: the 11 fix-branch migrations (039–049), renumbered 055–065 and applied **after** local 001–054 on a fresh database, all succeed (64/64). Merging the fix branch's *client code* has not been attempted: it touches 223 files (+15,902 / −757 lines) relative to `release`.

Nothing was pulled, merged, rebased, reset or overwritten. The unknown `e4aacb9` is the most important open question. If another computer or tool holds it, it should be pushed or bundled before further work.

## C. System architecture map (as implemented)

- **Client:** React 19 + Vite 7 single-page app, Capacitor Android shell, hash routing in `App.jsx`, no global state store.
- **Layers:** UI → `src/services/*` (15) → `src/data/repositories/index.js` (mock or live, chosen by `VITE_SUPABASE_MODE`) → Supabase (Auth, Postgres + RLS, Storage) and Cloudinary.
- **Exception:** `socialService.js` writes to Supabase directly from the feed.
- **Offline:** IndexedDB database `pasihai` (outbox with idempotency keys, content cache, sync engine) and a service worker for static assets only.
- **Modules on the local line:** Home feed and Status, Reels viewer, Chat (DMs and groups with roles), Contacts (HMAC phone lookup), Gundua (discovery), Spaces → **Communities** and **Channels** (public; private with wizard, invites, membership, publishing and interactions), Creator Studio, Creative editor, System panels (relay/nearby/sync UI).
- **Not present on the local line:** realtime subscriptions (no `supabase.channel()` anywhere), push notifications, an Edge Function for media signing, a native Android plugin, an Internet Relay policy, a Core Engine service.

## D. Component inventory (key items)

| Component | Location | Actual behaviour (verified) | Status |
| --- | --- | --- | --- |
| Auth | `services/authService.js`, `lib/Auth*` | Email/password, session, recovery | Works in mock; live not run here |
| Feed | `services/feedService.js`, `supabaseContentRepository` | Newest-first, fixed `limit(50)`, authors resolved from the first 100 profiles | Partial |
| Notifications (live) | `supabaseActivityRepository`, `notificationService` | Mark read/all failed; unread always 0 | **Repaired (C-05)** |
| Friendships | `supabaseFriendshipRepository`, `socialService` | Requests and responses work | DB gap **repaired (C-03)** |
| Direct messages | `supabaseChatRepository.startDirect` | Non-atomic, N+1 lookups; blocked users could message | Block gap **repaired (C-03)**; atomicity only on fix branch |
| Message reactions / receipts (live) | `supabaseChatRepository` | Stubs that return success without saving (`reactToMessage`, `setMessageState`) | Real versions exist only on the fix branch (045) |
| Communities / Channels / Private Channel | `spacesService` (80 kB), `components/spaces`, `privateChannel`, migrations 037–054 | Verified in mock mode and by DB scripts | Level 2–3 |
| Reels | `components/video/VideoReelViewer.jsx` | One active video, 9:16, action rail; repost is a stub | Person label **repaired (C-06)** |
| Relay / Nearby / Data saved | `SystemPanels`, `systemService`, `supabaseSystemRepository`, `transportInterfaces.js` | Interfaces and UI; the file itself says "HIZI NI INTERFACES TU" (interfaces only) | Level 1 |
| Status media storage | migration 017 | Owners could never delete their media once the status was gone | **Repaired (C-04)** |

## E. Data and permission map (sources of truth)

| Concern | Source of truth | Enforcement |
| --- | --- | --- |
| Identity | `auth.users` → `profiles` (trigger `handle_new_user`) | `profiles_update_own` pins `verified`, counters and `entity_type` |
| Friendship | `friendships` (requester, addressee, status) | **055**: insert must be `pending` and not between blocked users; transition trigger |
| Following | `follows` | Anyone may follow anyone (private accounts exist only on the fix branch, 047) |
| Blocking | `blocks` | **055**: blocks DM messages, adding participants and friend requests; a new block removes friendships and follows |
| Group chat | `chat_participants.role/status` + RPCs (034–036) | Guard triggers; 61/61 RBAC checks |
| Community / Channel membership | `space_members` + private-channel RPCs (045–054) | `private_channel_self_role` guard; joining works (the earlier recursion is fixed on this line) |
| Notifications | `notifications` | **Still client-insertable on the local line** (closed only on the fix branch, 039) |
| SECURITY DEFINER functions | — | **41** are callable by `anon` on the local line (17 after the fix branch; all of those are trigger functions) |

## F. Core Engine — current reality versus the target architecture

There is **no Core Engine service** today. The table maps each target responsibility to what exists.

| Responsibility | Existing implementation | Level |
| --- | --- | --- |
| Content identity / lifecycle | Post, status and channel-post rows; `idempotency_keys` (016); soft delete | 2 |
| Content intelligence / classification | Post `kind`; private-channel policy config | 1 |
| Audience matching / authorization | RLS (`can_see_post`, channel RPCs); no relevance model | 2 (authorization), 0 (relevance) |
| Interaction engine | Per-table writes; outbox with idempotency; optimistic UI in places | 2 |
| Delivery orchestrator / priority (P0–P4) | None | 0 |
| Transport adapters (BLE, Wi-Fi Direct, LAN) | `transportInterfaces.js` contracts only; no native plugin in `android/` | 0–1 |
| Internet Relay (policy, gateway, quotas) | Tables and RPCs from 028 (`relay_message`, `register_relay_provider`); 3/5 MB logic only on the relay branch (038); **no policy acknowledgement anywhere** | 1 |
| Local relay / multi-peer | Simulation only on the relay branch (`localRelayLab`, loopback transport) | 1 (simulated) |
| Local cache / sync | IndexedDB outbox, cache and sync engine (tested); not scoped per user, not cleared on sign-out | 2 |
| Delivery receipts | Chat `last_read_at`; real receipts only on the fix branch | 1 |
| Data / cost accounting | "Data saved" panel built from local estimates; no measured network accounting | 1 |
| Monitoring / abuse | Phone-lookup rate limit, group slow mode, reports table without a review path | 1 |

**Recommended shape:** extend the existing services rather than adding twenty engines. The main pieces would be one `delivery` module (route selection plus priority queue over the existing outbox), one `transport` adapter registry (server adapter first, native adapters later), the existing outbox/sync as the reliability layer, and RLS/RPCs as the single authorization gate.

## G. Gap analysis

| ID | Problem | Root cause | Impact | Priority | Correction |
| --- | --- | --- | --- | --- | --- |
| G-00 | Local tree did not build | 168-file overlay applied on `21a561f` instead of its base `e4aacb9`; 3 icons missing | Nothing runs | Critical | **Fixed (C-01)**. Recover `e4aacb9` |
| G-01 | Forced "accepted" friendship | `friendships_insert_own` had no status check (open on every line) | Privacy bypass for friends-only content | Critical | **Fixed (C-03, 055)** |
| G-02 | Blocked user can start a DM and send messages | Chat RLS checks membership only (open on every line, including the fix branch) | Harassment | Critical | **Fixed (C-03, 055)** |
| G-03 | Status media cannot be deleted by its owner | DELETE needs SELECT visibility | Orphaned files | Medium | **Fixed (C-04, 056)** |
| G-04 | Notification spoofing (client insert) | `notifications_insert_auth` | Phishing inside the app | Critical | Port fix-branch 039 (`notify_user` RPC) **together with** client changes |
| G-05 | 41 SECURITY DEFINER functions callable by anon | Default PUBLIC execute grant | Data exposure / abuse | High | Port fix-branch 040 and 042 |
| G-06 | Live notifications broken | Mock/live method-name and field drift | Feature unusable live | High | **Fixed (C-05)** |
| G-07 | Three divergent lines, colliding migration numbers | Parallel work on separate branches and machines | Merge risk; hosted DB ambiguity | Critical | Decision D-1 below |
| G-08 | No realtime | Not implemented | Chat and notifications need a refresh | High | Supabase Realtime adapter |
| G-09 | Live chat stubs return fake success | Unimplemented methods | Misleading UI | High | Port fix-branch 045/046 with client code |
| G-10 | Offline data not scoped to the user | Single IndexedDB, no sign-out wipe | Shared-phone leakage | High | Key by user and wipe on sign-out |
| G-11 | Unsigned Cloudinary uploads | Preset name is public | Cost/abuse | High | Signed upload via Edge Function |
| G-12 | Bundle 1.99 MB JS + 433 kB CSS (up from 1.42 MB) | Eager imports; the fix branch's lazy loading is not on this line | Slow first load | Medium | Port fix-branch e17f0c1 / 9a274e2 |
| G-13 | Internet Relay policy, quotas and accounting | Not built on this line | Product requirement unmet | — | Needs decisions D-2…D-5 |

## H. Repair and implementation log (this session)

All changes are in the working folder, uncommitted. Originals were backed up first to `_claude_backup_2026-11-28/` (see that folder's `README.txt`).

| Change | Files | Problem fixed | Test | Result |
| --- | --- | --- | --- | --- |
| C-01 | `src/components/icons.jsx` (+3 icons appended) | Build failure (G-00) | `npm run build`; `npm run smoke` | PASS; smoke 785/785 |
| C-02 | `supabase/verify/run-migrations.mjs` | Runner executed the stale full snapshot | `npm run db:verify` | PASS (55/55 numbered; FULL skipped and logged) |
| C-03 | `supabase/migrations/055_block_and_friendship_integrity.sql` (new) | G-01, G-02 | `supabase/verify/block-friendship-integrity-test.mjs` (new) | 13/13 PASS |
| C-04 | `supabase/migrations/056_status_media_owner_cleanup.sql` (new) | G-03 | `storage-rls-test` | 16/17 → 17/17 |
| C-05 | `src/data/repositories/supabaseActivityRepository.js`, `src/components/panels.jsx` | G-06; mark-all spinner stuck on error | `scripts/test-notification-contract.mjs` (new) | 11/11 PASS |
| C-06 | `src/data/repositories/supabaseIdentityRepository.js`, `src/components/video/VideoReelViewer.jsx` | Person action label "Fuata" → "Omba urafiki" (established product decision) | build + smoke | PASS |
| C-07 | `src/utils/syncEngine.js`, `src/data/repositories/supabaseContentRepository.js` | Node/WebView without `navigator.onLine` was treated as offline | `test-sync`, `test-batch-d` | 37/38 → 38/38; 30/31 → 31/31 |
| C-08 | `scripts/test-network-failure.mjs`, `scripts/test-batch-c-integration.mjs` | Test harness crash on Node ≥ 21 | same | CRASH → 18/18, 42/42 |
| C-09 | `supabase/verify/contacts-test.mjs`, `supabase/verify/messages-security-test.mjs` | Both asserted the old vulnerable behaviour ("KNOWN GAP") | same | 35/35, 42/42 |

**Not carried over:** the cloud draft migrations 039–042 written on 2026-10-30. They duplicate fix-branch work, collide in numbering, and the user asked to reuse existing work. They remain only in the sandbox.

## I. Test report (executed on 2026-11-28; reconstruction of the local tree with C-01…C-09)

| Suite | Command | Result |
| --- | --- | --- |
| Build | `npm run build` | PASS (JS 1,994 kB / 543 kB gzip; CSS 433 kB) |
| Smoke | `npm run smoke` | 785/785 |
| Migrations | `node supabase/verify/run-migrations.mjs . pasihai_verify` | 55/55 |
| DB behaviour | `behavior-test` | 8/8 |
| Contacts | `contacts-test` | 35/35 |
| Groups | `groups-test`, `groups-rbac-test` | 14/14, 61/61 |
| Messages security | `messages-security-test` | 42/42 |
| Storage RLS | `storage-rls-test` | 17/17 |
| Space posts security | `space-posts-security-test` | 32/32 |
| Block/friendship integrity (new) | `block-friendship-integrity-test` | 13/13 |
| Private channel SQL checks | `scripts/verify-private-channel-*.sql` (3) | 0 errors |
| Browser journeys (mock, Chromium, dev server) | `verify-community-creation-stage1/-stages`, `verify-group-creation-ui` | 43/43, 75/75, 22/22 |
| Browser journeys with one environmental failure | `verify-hubs` 28/29, `verify-public-channel` 80/81, `verify-creator-studio` 59/60, `verify-community-platform` 95/96 | The only failures are external font/resource requests blocked by the sandbox network (`ERR_TUNNEL_CONNECTION_FAILED`) |
| Unit suites `scripts/test-*.mjs` | individually | All pass except below |
| Known non-passing | `migration-guard-test` 42/45 (assumes the FULL file still runs and that 036 is last); `test-repair-verification` 64/65 (expects `getHubs`, removed with hubs); `test-post-studio` 34/36 (palette contrast, a real a11y issue); `test-supabase-repos` (needs live mode); `test-live-rest` SKIP (credentials) | Pre-existing; documented, not hidden |

**Not tested (and not claimed):** real Supabase Auth/PostgREST/Realtime/Storage, hosted database state, Android build on a device, Bluetooth/Wi-Fi Direct/LAN transfers, multi-device relay, push notifications, Cloudinary uploads.

## J. Readiness assessment

Scale: 0 not implemented · 1 foundation · 2 partially functional · 3 functionally integrated · 4 production candidate · 5 production verified. The percentages are judgment from the evidence above, not measurements.

| Dimension | Level | % | Evidence / next action |
| --- | --- | --- | --- |
| Product module completeness | 2 | 50 | Many modules exist; communities and channels are rich in mock. Next: unify the lines |
| Frontend functionality | 3 | 65 | Builds after C-01; 785 smoke checks; browser journeys pass |
| Backend functionality | 2 | 40 | RLS/RPCs for core plus channels; no live-stack test |
| Database integrity | 2 | 50 | Fresh migrations pass; numbering collisions; hosted drift unknown |
| AuthN / AuthZ | 2 | 45 | G-01/G-02 closed; G-04/G-05 open on this line |
| Privacy & access governance | 2 | 40 | Private channels guarded; private accounts only on the fix branch |
| Chat reliability | 2 | 40 | No realtime, stubs, non-atomic DMs on this line |
| Groups & Communities | 3 | 60 | 61 RBAC checks; community stages verified (mock) |
| Channels | 3 | 55 | Private channel RPCs + SQL checks; live untested |
| Spaces | 2 | 50 | Hubs consolidated into communities |
| Content publishing | 2 | 50 | Edit/delete/repost only on the fix branch |
| Interaction processing | 2 | 45 | Outbox + idempotency; uneven coverage |
| Content transmission / delivery orchestration | 0 | 5 | Not implemented |
| Offline functionality / sync / cache | 2 | 40 | Outbox and sync tested; no user scoping |
| Internet Relay | 1 | 10 | Tables/RPCs only; no policy or acknowledgement |
| Device-to-device transport | 0 | 0 | No native code; simulation only on the relay branch |
| Security | 2 | 40 | Critical items G-04 and G-05 still open on this line |
| Performance | 2 | 40 | 2 MB entry bundle; N+1 queries in chat and feed |
| Error handling / observability | 1 | 20 | No error boundary, no logging service |
| Automated test coverage | 2 | 50 | Many suites, no single runner on this line |
| Integration test coverage | 1 | 15 | Only the local Postgres shim |
| Deployment / operations | 1 | 15 | No CI; hosted state unknown |

- **Overall engineering maturity:** Level 2 (partially functional).
- **Functional readiness:** about 45%.
- **Security readiness:** about 40% (blocker: G-04).
- **Integration readiness:** about 25% (blocker: G-07).
- **Production readiness:** about 15%.

Scores were not averaged. Integration and security are weighted as gates, because one critical authorization hole or an unknown hosted schema blocks launch whatever the other scores are.

**Critical blockers:** G-07 (three lines and the missing `e4aacb9`), G-04 (notification spoofing), G-05 (anon RPC execution), and unknown hosted database state.

**Recommended next milestone — "One line, secure":**
1. Recover `e4aacb9`.
2. Commit the local working tree on a new branch (owner action).
3. Port fix-branch migrations 039–049 renumbered from 057, together with their client changes, module by module.
4. Run `supabase/verify/PRODUCTION_SCHEMA_CHECK.sql` (read-only) on the hosted project.
5. Then realtime.

## Decisions needed from the owner

| ID | Decision | Technical consequence | Recommendation |
| --- | --- | --- | --- |
| D-1 | Which line is canonical? | Migration numbering and merge order | Local working tree as the base; port the fix branch onto it (already shown to apply as 055+ — renumber to 057+ now that 055/056 exist) |
| D-2 | What happens if a user does not acknowledge the Internet Relay policy? | Gate at onboarding versus feature-level gate | Feature-level gate: the app works, relay stays off |
| D-3 | Deliver and cache content while PasiHai is closed? | Android background limits; battery | Only on Wi-Fi + charging, user-controlled |
| D-4 | Which interactions may stay pending offline? | Outbox scope and conflict rules | Likes, saves, messages yes; membership/admin actions need the server |
| D-5 | Accounting period for the 3 MB / 5 MB quotas | Schema of quota tables | Store per-day counters; choose the period in a setting |
| D-6 | First-release transports | Native work scope | Server + Internet Relay first; BLE/Wi-Fi Direct later, behind real-device tests |
| D-7 | Data-sharing relay: free, paid or both | Payments, compliance | Defer; separate specification |
