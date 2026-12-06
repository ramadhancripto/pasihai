# PasiHai — Deep Repair and Readiness Report (2026-11-28)

**Baseline:** `docs/PASIHAI_DEEP_BASELINE_AUDIT_2026-11-28.md` (31/100).
**Result:** **51 / 100 verified.** The 90% target is **not** reached. The remaining gap is mostly work that needs external infrastructure (Realtime, Storage API, a server-side upload signer, the hosted database, real Android devices) or the Core Engine, which this initiative was told not to build.

**Boundaries respected:** nothing was committed, pushed, merged or deployed. No hosted Supabase project, production configuration or live account was touched. No migration was run against any non-local database. Every original file overwritten on disk was first copied to `_claude_backup_2026-11-28b/`, and earlier backups were left untouched. No secrets appear in this report.

---

## 1. What was repaired

### 1.1 Database migrations (new, local only, not applied to the hosted project)

Migrations 057–062 are **ports** of the fix branch `fix/pasihai-phase1-security-integrity` (c397fc4, files 039–045). They were renumbered because 039–054 are already taken on this line, and each file's header names its origin. Lines marked `PORT-PATCH` are changes made during porting; each one is explained in the file.

| File | Origin | What it does |
| --- | --- | --- |
| `057_phase1_authorization_repairs.sql` | fix 039 | `notify_user` RPC replaces client inserts into notifications. The server checks that the triggering event really exists (pending/accepted friendship, follow, like/comment/share on the target's post, mention by the actor), writes the title itself, and refuses `system` notifications. Comment and reaction insert policies now respect post visibility, including private-channel member rules (PORT-PATCH) |
| `058_security_definer_hardening.sql` | fix 040 | Fixed `search_path` on every SECURITY DEFINER function; schema-qualified `handle_new_user` (**this is what fixes live signup**); `is_space_member` ignores expired memberships (PORT-PATCH) |
| `059_atomic_direct_conversation.sql` | fix 041 | `create_direct_conversation(p_other_user)`: one transaction, no duplicates, block-aware |
| `060_revoke_anon_from_all_rpcs.sql` | fix 042 | Removes the default PUBLIC/anon EXECUTE on public functions |
| `061_comment_soft_delete_policy.sql` | fix 044 | Authors can soft-delete their own comments |
| `062_message_reactions.sql` | fix 045 | Real `message_reactions` table with RLS (participants only) |
| `063_space_ownership_and_governance.sql` | **new** | The creator of a space with no members can insert their own owner row (the guard trigger blocked it); only owners/admins can update a space; owner rows backfilled for existing spaces without one |
| `064_anon_private_table_access.sql` | **new** | `anon` loses all access to 16 relationship and messaging tables; the four read-only visibility predicates needed for Public Preview stay executable |

All eight are idempotent. **Upgrade test:** a database at 001–056 with data, upgraded with 057–064 twice: no errors, data preserved, owner rows backfilled.

### 1.2 Application code

| File | Change |
| --- | --- |
| `src/data/repositories/supabaseChatRepository.js` | `startDirect` uses the atomic RPC; real `reactToMessage` / `listMessageReactions` / `listThreadReactions`; `setMessageState` returns `persisted:false` instead of pretending; tone, clear/resolve/attach media now **throw `LIVE_NOT_IMPLEMENTED`** instead of returning fake success |
| `src/services/chatService.js` | `sendMessage` accepts both the mock (array) and live (object) result, so a delivered message is no longer reported as failed |
| `src/pages/Chat.jsx`, `src/components/chat/ChatPanels.jsx` | Reactions, resolve/attach media and clear media show the real error to the user |
| `src/services/socialService.js`, `supabaseActivityRepository.js` | Notifications go through `notify_user`; `friend_accepted` corrected to `friend_accept` |
| `src/services/authService.js` | Sign-out first tries to flush the outbox (8 s limit, online only), then wipes IndexedDB, local storage and app caches; reports how many unsent items were discarded |
| `src/data/repositories/supabaseContentRepository.js` | Cache write failures no longer break the feed |
| `src/data/repositories/supabaseSpacesRepository.js` | `createSpace` fails loudly if the owner row cannot be created |
| `src/data/repositories/supabaseSystemRepository.js` | `setRelayDailyLimit` returns `ok:false` with the real error when saving fails |
| `src/data/repositories/index.js` | "Failed to load" is reported only after a real load failure, not while still loading |
| `src/components/home/StatusRow.jsx`, `src/components/feed/FeedPanels.jsx` | No demo statuses or demo comments in live mode; real empty and error states |

### 1.3 Tests added or updated

- **New:** `scripts/e2e-live-stack.mjs` (43 checks, three accounts, real repositories, live stack), `scripts/test-logout-wipe.mjs`, Playwright UI journey (kept as `scripts/live-stack/ui-live.cjs`).
- **Updated to the new contracts:** `groups-rbac-test` (anon gets 42501), `verify-private-channel-phase-c.sql`, `test-supabase-repos`, `test-repair-verification`, `migration-guard-test` (applies the post-036 chain).
- **Tooling:** `scripts/live-stack/` contains the gateway, key generator and rebuild script used for the local Supabase-compatible stack (Linux/WSL; see its README).

## 2. Mock and fake elimination (Phase 3)

| Finding | Classification | Action |
| --- | --- | --- |
| Demo statuses in StatusRow (live) | Fake data in production path | **Removed** |
| Demo comments in FeedPanels (live) | Fake data in production path | **Restricted to mock mode** |
| Live chat stubs (reactions, tone, media) returning success | Fake success | Reactions **implemented**; the others **now return an honest error** |
| `setMessageState` (receipts) | Not persisted live | Returns `persisted:false`; receipts are **not real in live mode** |
| `setRelayDailyLimit` returning `ok:true` on failure | Fake success | **Fixed** |
| Client-written notifications | Spoofable | **Replaced** by server-validated RPC |
| `src/data/mock.js`, mock repositories | Legitimate mock mode | Kept; only loaded when `VITE_SUPABASE_MODE=mock` |
| Delivery receipts simulated in mock | Legitimate mock behaviour | Kept (mock only) |
| Internet Relay and mesh UI, `transportInterfaces.js` | Interfaces without implementation (Core Engine) | Kept and labelled; **not functional** |
| Bluetooth / Wi-Fi Direct | Not implemented | No claim made; needs native code and device tests |

## 3. End-to-end evidence (Phase 4)

Run on the local live stack (GoTrue + PostgREST + PostgreSQL 16, migrations 001–064). Three fresh accounts per run. Results are repeatable across runs.

**E2E live stack: 43/43** — auth 10, friends 5, chat 8, block 1, notifications 3, posts 2, spaces 4, security 10. Highlights:

- Signup creates the profile through the trigger; a wrong password is rejected.
- Friend request → accept → both sides list each other; a forged "accepted" row is refused.
- DM: created once (a second start returns the same conversation), message persisted, sent also through `chatService` (the UI path), received by the other account after login, heart reaction stored and visible after re-login.
- A non-participant cannot read or write the DM; a blocked user cannot open a new DM or send a friend request.
- Notification forgery is refused; a real friend request creates a notification; unread count and mark-all-read work in the database.
- Public post visible to others, private post hidden, and no comment or like on a post you cannot see.
- Community created, survives re-login, creator is owner, another user joins, a member cannot rename it.
- Anon reads no profiles or reactions.

**UI live journey (Playwright, real browser, live stack): 5/5** — login page shown without session; signup and login through the UI; session survives reload; token stored by supabase-js; no page errors.

**Regression:**

| Suite | Result |
| --- | --- |
| Build | PASS (entry 1,996 kB, gzip 544 kB) |
| Smoke | 785/785 |
| Migrations (fresh) | 63/63 files |
| behavior / contacts / groups / groups-rbac | 8/8 · 35/35 · 14/14 · 61/61 |
| messages-security / storage-rls / space-posts / block-friendship | 42/42 · 17/17 · 32/32 · 13/13 |
| migration-guard | 45/45 |
| Private-channel SQL checks | 0 errors |
| Script tests (`scripts/test-*.mjs`) | All pass except post-studio 34/36 (palette contrast, pre-existing); live-rest SKIP (no credentials) |

## 4. Security gate (Phase 5)

| ID | Item | Status |
| --- | --- | --- |
| S-01 | Forced friendship | **Closed** (055) — DB test + E2E |
| S-02 | Blocked user messaging | **Closed** (055, 059) — DB test + E2E |
| S-03 | Notification spoofing | **Closed** (057) — E2E + contract test |
| S-04 | Anon-executable SECURITY DEFINER functions | **Closed** (058, 060; four read-only predicates re-granted on purpose) |
| S-05 | Anon reading social and messaging tables | **Closed** (064) — E2E |
| S-06 | Member can alter a community | **Closed** (063) — E2E |
| S-07 | Comments/reactions bypassing post visibility | **Closed** (057) — E2E + SQL checks |
| S-08 | Offline data left after sign-out | **Closed** — wipe on sign-out (4/4). Per-user keying of the local database is not done |
| S-09 | Unsigned public Cloudinary upload preset | **OPEN — High.** Needs a server-side signer (Edge Function) and Cloudinary account access |
| S-10 | Owner cannot delete status media | **Closed** (056) |

**Gate result: NOT PASSED.** One high item (S-09) remains, and it needs external infrastructure. Also, none of these fixes is on the hosted database yet. Until migrations 055–064 are reviewed and applied there, the hosted project still has S-01…S-07.

## 5. Weighted readiness (Phase 6)

The method is the same as the baseline: evidence-based percentage × weight. A category is capped at 50% when its main journey has not run end to end, and at 70% when it depends on infrastructure that has not been tested.

| Category | Weight | Baseline | Current | Points | Evidence | Confidence |
| --- | --- | --- | --- | --- | --- | --- |
| Core system | 20 | 15% | 18% | 3.6 | Only offline improved (sign-out wipe, resilient cache). Orchestration, relay and device transport not built (out of scope) | High |
| Frontend | 10 | 65% | 75% | 7.5 | Build, 785 smoke, UI live 5/5, no fake data in live; still 2 MB bundle, no error boundary, 2 contrast failures | High |
| Backend | 15 | 30% | 65% | 9.75 | 43/43 live E2E across 3 accounts; atomic DM, server notifications; no Realtime, Storage API or Edge Functions | High |
| Database | 15 | 50% | 70% | 10.5 | 63 migrations fresh + upgrade idempotent; numbering unified locally; **hosted state unverified and not migrated** | Medium |
| Security | 15 | 25% | 65% | 9.75 | 9 of 10 items closed with tests; S-09 open; no independent review; hosted DB unpatched | Medium |
| Realtime / messaging / notifications | 10 | 15% | 45% | 4.5 | Messages, reactions, notifications persist and verify; no realtime push; receipts not real; attachments not live | High |
| Storage / media | 5 | 30% | 35% | 1.75 | Storage policies 17/17 on shim; Storage API and Cloudinary untested; unsigned uploads | Medium |
| Reliability / offline | 5 | 40% | 55% | 2.75 | Network-failure, outbox, sync, logout-wipe suites; feed survives missing IndexedDB | Medium |
| Performance / operations | 5 | 15% | 20% | 1.0 | Reproducible local live stack added; no CI; bundle unchanged | High |
| **Total** | **100** | **31.0** | | **51.1** | | |

**Verified readiness: 51 / 100** (baseline 31). The score was not adjusted to reach the target.

**What it would take to go higher (largest gains first):**
1. Apply 055–064 to the hosted database after a read-only schema check, then rerun E2E there. Raises Database and Security (owner authorization needed).
2. A Supabase Realtime adapter for chat and notifications (Realtime category, about +3–4 points).
3. Signed uploads through an Edge Function and a test against the Storage API (closes S-09; Storage and Security).
4. Port fix-branch 046 (chat attachments) and 047/048 (private accounts).
5. Lazy loading to bring the entry bundle down; a CI runner for the suites above.
6. Core Engine work (20% weight), which needs decisions D-2…D-7 and real devices.

## 6. Operational versus blocked

**Works now (verified against the local live stack):**
signup, login and session persistence; profile creation; friend request, accept and friends list; block (cuts DM, requests, friendship, follows); direct messages (atomic creation, send, receive after login); message reactions; notifications for real events, unread count, mark all read; public and private posts with correct visibility; comments and likes respecting visibility; community creation with owner, joining, owner-only settings; group RBAC (61 checks); private-channel access rules (SQL checks); sign-out wipe of local data; mock mode in full.

**Needs external infrastructure or access:**
- Realtime delivery of messages and notifications → Supabase Realtime.
- File uploads and media in chat → Storage API and/or a Cloudinary signer (Edge Function).
- Anything on the hosted project → owner review and application of 055–064.
- Push notifications → FCM and a server sender.

**Needs devices or product decisions (Core Engine, not built):**
Internet Relay policy and quotas (D-2, D-5), background caching (D-3), offline-pending scope (D-4), Bluetooth / Wi-Fi Direct transport (D-6, real-device tests), data-sharing model (D-7).

**Honest-error only in live mode:** chat tone, clear/resolve/attach media, delivery and read receipts.

## 7. Authorization requested before the next steps

1. **Hosted database:** may I prepare a read-only schema comparison script (reviewed by you before it runs), so that 055–064 can be checked against the real hosted schema? Nothing would be applied without a separate approval.
2. **Commit:** the work is on disk as uncommitted changes on `release/pasihai-ui-ux-20261123`. A commit to a new local branch (no push) needs your explicit approval.
3. **Cloudinary / Edge Function:** closing S-09 needs a decision on whether to keep Cloudinary or move to Supabase Storage, plus credentials that I should not handle.
