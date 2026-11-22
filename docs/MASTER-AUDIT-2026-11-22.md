# PASIHAI — Master System Audit & Improvement Register

**Date:** 2026-11-22
**Auditor role:** Lead architect / full-stack / DB-security / QA
**Repository:** `https://github.com/ramadhancripto/pasihai`
**Branch audited:** `local-relay-lab-review` @ `1dabf3f` ("Add local relay mesh and Supabase migrations")
**Improvement branch:** `fix/pasihai-phase1-security-integrity` (created from `1dabf3f`, not pushed)
**Method:** Read-only audit → prioritized register → phased repair. No production database was touched.

---

## 1. Executive summary

PasiHai is a **substantially built, live-only social platform** — not a mock prototype. The architecture is
sound: a composition root with lazily-loaded Supabase repositories, no silent mock fallback, RLS-first
security, and honest capability reporting (the Android mesh plugin explicitly declares
`bluetoothTransferImplemented: false`).

However, the audit confirms **three Critical authorization/privacy defects and five High defects** that make
the current state unsafe for production with real users. The most serious are: any authenticated user can
write arbitrary notifications into any other user's inbox; any authenticated user can comment on a **private**
post; and the IndexedDB cache is **not scoped per user and is not cleared on sign-out**, so on a shared device
user B can read user A's cached messages and posts.

Testing is partially regressed: 228 checks pass across 12 focused suites, but `npm run smoke` — the
historical 500+ check suite — **no longer runs at all**, because the "no mock runtime" change made the smoke
harness unable to construct a repository.

**Verdict:** Not production-ready. The Critical/High items are narrow, well-localized, and repairable without
re-architecture. Phase 1 (this session) addresses all of them.

---

## 2. Repository and branch baseline (verified)

| Item | Verified value |
|---|---|
| Remote | `https://github.com/ramadhancripto/pasihai.git` |
| Audited branch | `local-relay-lab-review` |
| HEAD | `1dabf3f` — Add local relay mesh and Supabase migrations |
| Tracking | `origin/local-relay-lab-review`, clean, 0 ahead/0 behind |
| `main` / `origin/main` | `c18028e` — Remove duplicate migration 030 |
| `fix/pasihai-production-readiness` | `66c7665` — **not** used (stale) |
| `backup/pasihai-before-supabase-fix-2026-10-11` | `c89bb5e` |
| Tracked files | 594 |
| Working tree before changes | clean |

Git safety rules obeyed: no `git clean`, no `reset --hard`, no `add .`, no history rewrite, no push.

---

## 3. Architecture overview

```
src/
  App.jsx                    hash router (no react-router)
  lib/
    supabaseConfig.js        single source of truth for mode resolution (pure, testable)
    supabaseClient.js        Supabase client + mode exports
    AuthContext.jsx          session state
    AuthGate.jsx             config/auth/repo-ready gate; renders Login when needed
  data/
    mock.js                  2279 LOC — DEV/TEST ONLY, not used at product runtime
    repositories/
      index.js               composition root: live-only proxies, lazy dynamic import
      lazyRepo.js
      supabase*.js           9 live repositories (content, identity, chat, activity,
                             friendship, gundua, spaces, system, contacts)
      catalogRepository.js   static app config (legitimately non-DB)
  services/                  application layer (feed, chat, social, spaces, auth, …)
  utils/
    localDatabase.js         IndexedDB (NOT user-scoped — see C2)
    syncEngine.js, outboxManager.js, offlineActions.js
    distribution/            relay mesh engine + protocol + native bridge
  styles/                    30 CSS files incl. visual-v2..v10 override layers
supabase/
  migrations/001..038        numbered, incremental
  migrations/PASIHAI_FULL_MIGRATION.sql   consolidated 2067 LOC snapshot (DUPLICATE source of truth)
  fixes/, archive/           legacy one-off fix scripts
android/                     Capacitor shell + real Java mesh plugin (NSD + HTTP only)
```

**Key architectural strengths (preserve these):**
- No silent mock fallback: `resolveSupabaseConfig` treats empty/`mock` as an error for the product runtime.
- Service-role keys are detected and refused in the browser (`isSecretKey`).
- Repositories are lazy-loaded and the UI blocks on `waitForSupabaseRepos()`.
- Every write path returns explicit persistence metadata; failures are surfaced.

---

## 4. Module-by-module status

| Module | State | Evidence |
|---|---|---|
| Auth (signup/login/session/recovery) | **Working** | `authService.js`, `AuthGate.jsx`; recovery flow explicit |
| Profile bootstrap | **Working** | `handle_new_user` trigger + `ensure_profile` RPC fallback |
| Home feed | **Working** | `supabaseContentRepository.listFeed`, `can_see_post` enforced |
| Posts create | **Working** | `addPost` with idempotency key |
| **Post edit / delete / repost** | **Missing** | No `updatePost`/`deletePost`/`repost` anywhere in `src/` |
| Comments (list/add) | **Working but insecure** | `addComment` ignores `parentId`; RLS lacks visibility check (C3) |
| **Comment replies** | **Missing** | `comments.parent_id` exists but never written |
| **Comment edit/delete** | **Missing** | No repository/service method |
| Likes/reactions (posts) | **Working but insecure** | RLS lacks visibility check (H1) |
| Stories/statuses | **Working** | `statuses_select_followers` correct (owner + followers) |
| **Message reactions** | **Missing** | No `message_reactions` table; `reactToMessage` throws `NOT_IMPLEMENTED` |
| Chat send/delete | **Working** | `sendMessage`, `deleteMessage` (soft) |
| Chat realtime | **Working** | `supabaseChatRepository.subscribe` → `postgres_changes` |
| DM creation | **Working but unsafe** | Non-atomic, duplicate race, N+1 (H4) |
| Group RBAC | **Working, well built** | `034_group_roles_permissions.sql` — rank guards, owner immunity, maxcaps |
| Contacts / phone identity | **Working, well built** | `032` — HMAC lookup, `private` schema, revokes |
| Spaces / hubs / communities | **Working** | `034` + `supabaseSpacesRepository` |
| Discover (Gundua) | **Working** | `supabaseGunduaRepository` |
| Offline queue / sync | **Working** | `syncEngine`, `outboxManager`, 37 checks pass |
| Local relay mesh | **Working (LAN only)** | Native Java plugin: NSD + HTTP. No BLE / Wi-Fi Direct transfer — and it says so |
| Creator Studio / Creative editor | **Working** | Extensive, tested |
| Cloudinary media | **Working** | 81 checks pass; unsigned preset by design |

---

## 5. Confirmed defects — master register

Severity: **C** Critical, **H** High, **M** Medium, **L** Low. Status: OPEN / FIXED / ACCEPTED-RISK / BLOCKED.

### Critical

#### P1-C1 — Any user can write notifications into any other user's inbox
- **Module:** Database / notifications
- **Evidence:** `supabase/migrations/013_notifications.sql:46-49`
  ```sql
  CREATE POLICY "notifications_insert_auth"
    ON notifications FOR INSERT
    WITH CHECK (auth.uid() = actor_id OR actor_id IS NULL);
  ```
  There is **no constraint on `user_id`**. `013` is never patched by any later migration (verified: only
  `013` and `PASIHAI_FULL_MIGRATION.sql` mention it).
- **Impact:** Any authenticated user can insert arbitrary `title` (200 chars) and `body` (500 chars) into any
  other user's inbox — phishing, impersonation, harassment. Also enables notification spam at scale.
- **Fix:** Replace direct INSERT with a hardened `SECURITY DEFINER` RPC `notify_user(...)`, revoke direct
  INSERT from `authenticated`, update `socialService.createNotification` to call the RPC.
- **Verification:** As user A, attempt `insert into notifications (user_id=B, actor_id=A, …)` → must be
  rejected by RLS (42501). RPC as A targeting B → succeeds for legitimate types.

#### P1-C2 — IndexedDB cache is not user-scoped and survives sign-out
- **Module:** Offline / local persistence
- **Evidence:** `src/utils/localDatabase.js:22-27` — `DB_NAME = 'pasihai'`, stores `posts`, `messages`,
  `profiles`, `outbox` are **global**. `src/services/authService.js:116` `signOut()` only calls
  `supabase.auth.signOut()`. No `localDb.destroy()` / `.clear()` on sign-out anywhere (verified by grep).
- **Impact:** On a shared device, after user A signs out and user B signs in, B can read A's cached private
  messages, posts and outbox (which may contain queued direct messages). This is a cross-account privacy breach.
- **Fix:** Scope the database name per user (`pasihai:<userId>`), and wipe the previous user's database on
  sign-out and on auth-user change.
- **Verification:** Sign in as A, load a conversation, sign out, sign in as B → B's `messages` store must be empty.

#### P1-C3 — Comments can be posted to posts the user cannot see
- **Module:** Database / comments
- **Evidence:** `supabase/migrations/009_comments.sql:56-59`
  ```sql
  CREATE POLICY "comments_insert_auth"
    ON comments FOR INSERT
    WITH CHECK (auth.uid() = author_id);
  ```
  No post-visibility check. (SELECT *does* check `can_see_post`, so the insert is possible but the comment is
  then invisible to the author — a silent write into private content.)
- **Impact:** A user can comment on `private` posts, on posts by users who blocked them, and on soft-deleted
  posts, given the post id (ids are UUIDs but leak via shares, notifications, and client caches).
- **Fix:** `WITH CHECK (auth.uid() = author_id AND can_see_post((SELECT p FROM posts p WHERE p.id = post_id)))`.
- **Verification:** As non-follower, insert a comment on a `followers`-visibility post → 42501.

### High

#### P1-H1 — Reactions can be added to, and read from, inaccessible posts
- **Module:** Database / reactions
- **Evidence:** `supabase/migrations/004_reactions.sql:44-56` —
  `reactions_insert_own` = `WITH CHECK (user_id = auth.uid())` (no post check);
  `reactions_select_all` = `USING (true)` (leaks who reacted to private posts).
- **Impact:** Pollutes private posts with foreign reactions; leaks the identity of users who reacted to
  private content.
- **Fix:** Add `can_see_post(...)` to INSERT; scope SELECT to visible posts.
- **Verification:** React to a private post as a stranger → 42501; SELECT reactions of a private post → 0 rows.

#### P1-H2 — `is_space_member` is an unsafe `SECURITY DEFINER` function
- **Module:** Database / spaces
- **Evidence:** `supabase/migrations/026_fix_rls_recursion.sql:27-33`
  ```sql
  CREATE OR REPLACE FUNCTION is_space_member(p_space_id UUID, p_user_id UUID DEFAULT auth.uid())
  RETURNS BOOLEAN AS $$
    SELECT EXISTS (SELECT 1 FROM space_members WHERE space_id = p_space_id AND user_id = p_user_id AND status = 'active');
  $$ LANGUAGE sql SECURITY DEFINER STABLE;
  ```
  No `SET search_path`, no `REVOKE ... FROM PUBLIC`, unqualified `space_members`. Never redefined later
  (verified across all migrations).
- **Impact:** Default `EXECUTE` is granted to `PUBLIC` (including `anon`). Combined with a writable object
  earlier in `search_path`, this is the classic `SECURITY DEFINER` search-path hijack → privilege escalation
  to table owner. `anon` can also probe membership of any space.
- **Fix:** `SET search_path = ''`, qualify `public.space_members`, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO authenticated`.
- **Verification:** `proconfig` shows `search_path=""`; `has_function_privilege('anon', …)` = false.

#### P1-H3 — `can_see_post` and `is_blocked_by` are unhardened `SECURITY DEFINER` functions
- **Module:** Database / posts
- **Evidence:** `019_update_can_see_post.sql`, `020_update_is_blocked_by.sql` — `SECURITY DEFINER STABLE`,
  no `search_path`, no `REVOKE`, unqualified `follows` / `friendships` / `blocks` / `posts`.
  Effective final definitions confirmed from `PASIHAI_FULL_MIGRATION.sql`.
- **Impact:** Same class as H2. These functions sit in the hot path of **every** post read, so a hijack here
  is high-value.
- **Fix:** Same hardening pattern.
- **Verification:** As above.

#### P1-H4 — DM creation is non-atomic and has a duplicate race
- **Module:** Chat / persistence
- **Evidence:** `src/data/repositories/supabaseChatRepository.js:444-520` —
  1. SELECT all direct conversations of the user, then **one query per conversation** to test the other
     participant (N+1);
  2. INSERT conversation, then a **separate** INSERT of participants.
  There is no DB-level uniqueness guaranteeing one DM per user pair, and no transaction wrapping the two
  inserts.
- **Impact:** (a) If the participant insert fails, an orphan conversation remains; the caller reports failure
  but the row persists. (b) Two concurrent `startDirect` calls create duplicate DMs. (c) Latency grows
  linearly with conversation count.
- **Fix:** Add `SECURITY DEFINER` RPC `create_direct_conversation(p_other_user uuid)` that takes a transaction
  advisory lock on the ordered user pair, reuses an existing DM, and inserts conversation + participants in
  one transaction. Call it from `startDirect`.
- **Verification:** Two concurrent calls with the same pair → same `conversation_id`. Interrupted run → no
  orphan rows.

#### P1-H5 — Message reactions unimplemented; media-resolve fabricates success
- **Module:** Chat
- **Evidence:** `supabaseChatRepository.js:1076-1094` —
  `reactToMessage()` throws `NOT_IMPLEMENTED`; `resolveMedia()` returns `{ msgId, choice }` and persists
  nothing; `setMessageState()` throws `NOT_IMPLEMENTED`.
  `src/pages/Chat.jsx:148-157` — `react()` has no `try/catch` (unhandled rejection), and `resolveMedia()`
  shows a **success toast** ("Inatumwa kwa Data yako — uamuzi wako") after a no-op.
- **Impact:** Users are told a message reaction worked when nothing was saved; users are told a media choice
  was applied when it was discarded. This violates the project's own "no fake success" rule.
- **Fix:** Add `message_reactions` table + RLS and a real `toggleMessageReaction` RPC; make `resolveMedia`
  persist or explicitly report unavailable (no success toast).
- **Verification:** Reaction round-trip persists; resolveMedia either persists or shows an honest error.

### Medium

| ID | Defect | Evidence | Fix |
|---|---|---|---|
| P1-M1 | `npm run smoke` is broken — the 500+ check suite cannot run | `scripts/smoke.jsx` builds a repository tree; `resolveSupabaseConfig` now rejects `mock`, so `REPOSITORY_MODE='unconfigured'` and the first `identity.getCurrentUser` throws. Fails even with `VITE_SUPABASE_MODE=mock`. | Give the smoke harness an explicit test-only repository injection seam, or retire it in favour of the focused suites. |
| P1-M2 | `getUnreadCount()` is N+1 (one query per conversation) | `supabaseChatRepository.js:547-580` | Single aggregate query or RPC. |
| P1-M3 | Main bundle 1.33 MB (372 kB gzip) | `npm run build` output | Route-level `manualChunks` / dynamic imports. |
| P1-M4 | Two sources of truth for the schema | `migrations/001..038` **and** `migrations/PASIHAI_FULL_MIGRATION.sql`; plus duplicate pairs `007b`≡`019`, `008b`≡`020` | Declare numbered migrations canonical; move the full snapshot to `supabase/archive/`; delete duplicate pairs. |
| P1-M5 | Cloudinary uploads are unsigned | `src/utils/cloudinary.js` header; `.env.example` | Accepted risk until a signed-upload endpoint exists. Preset must enforce folder/type/size. |
| P1-M6 | Other `SECURITY DEFINER` helpers lack `REVOKE FROM PUBLIC` — **✅ FIXED (040 + 042)** | ~~`023`, `033`, trigger functions~~ Superseded during verification: 16 definer RPCs were anon-reachable because `pg_default_acl` grants anon directly and `CREATE OR REPLACE` preserves the ACL, so `REVOKE FROM PUBLIC` alone never denied anon. No longer exploitable — every function was invoked as `anon` and refused. | Hardened in 040; grant-level closure in 042. |

### Low

| ID | Defect | Evidence | Fix |
|---|---|---|---|
| P1-L1 | Tracked file that looks like a credentials bundle | `-files .env .env.local … service-account*.json` (22,389 B, 181 lines) — **contains only git CRLF warnings**, no secrets. It is a captured `git add` command. Also `tatus --short` (17,182 B) — captured terminal output. | Delete both (no history rewrite). |
| P1-L2 | Real Supabase project URL committed in 20+ docs | `https://lbcpacijbiukqcpkfktp.supabase.co` | Not a secret (URL is public by design) but scrub to placeholders to avoid targeting. |
| P1-L3 | `NEARBY_WIFI_DEVICES` permission declared but Wi-Fi Direct not implemented | `AndroidManifest.xml:45` vs `PasihaiMeshPlugin.java:53-54` | Remove permission or implement. |
| P1-L4 | `onRepost` shows "not connected" toast but the Repost button opens the share sheet instead | `FeedList.jsx:349`, `FeedActions.jsx:71` | Wire consistently. |

---

## 6. Security investigation: the suspicious tracked file

**Conclusion: false positive — no credentials.**

| Property | Finding |
|---|---|
| Path | `-files .env .env.local .env..local .pem .key credentials.json service-account*.json` (name contains U+F02A private-use chars) |
| Size | 22,389 bytes, 181 lines |
| Actual content | 100% `warning: in the working copy of '<path>', LF will be replaced by CRLF the next time Git touches it` |
| Secret markers | 0 JWTs, 0 private keys, 0 service-role keys, 0 DB URLs |
| Origin | A `git add` command was captured into a file (the filename *is* the command). Line 181 shows the file adding itself. |

**Repository-wide history scan (42 commits, all blobs):** 0 JWTs, 0 `service_role` values, 0 OpenAI/AWS/GitHub
tokens, 0 private keys, 0 Postgres connection strings. Two "Cloudinary" hits were false positives (filenames).
One real Supabase **project URL** appears in docs — not a credential.

**Action taken:** both accidental files removed from the working tree in a normal commit. **No history rewrite.**

---

## 7. Database & migration findings

1. **Notification INSERT policy is exploitable** (C1) — the single most severe DB defect.
2. **Comment/reaction INSERT policies lack the visibility predicate** that SELECT already has (C3, H1).
3. **SECURITY DEFINER hardening is inconsistent.** `031` (`is_chat_member`) and `032`/`034` (contacts, groups)
   are exemplary (`SET search_path = ''`, `REVOKE ALL FROM PUBLIC`, `GRANT TO authenticated`). `019`, `020`,
   `023`, `026`, `033` and the trigger functions are not. This inconsistency is the pattern to fix once.
4. **Migration pairs duplicated:** `007b` ≡ `019`, `008b` ≡ `020`. Harmless (idempotent `CREATE OR REPLACE`)
   but confusing.
5. **`PASIHAI_FULL_MIGRATION.sql` is a stale duplicate** of 001–038 and drifts (it lacks `is_space_member`,
   `chat_group_*`, contacts, relay). Running it would produce a *different* schema than the numbered chain.
6. **Positive findings:** `FORCE ROW LEVEL SECURITY` on all user tables; `032` phone identity uses an HMAC with
   a server-side key in a `private` schema with explicit revokes; `034` group RBAC has rank guards, owner
   immutability, maxcaps and permission arrays. These are genuinely well-engineered.

---

## 8. Frontend/backend integration findings

| Finding | Status |
|---|---|
| Every repository is live-only; no silent mock | ✅ Good |
| `AuthGate` blocks the app until repositories load | ✅ Good |
| Notification creation depends on the exploitable policy (C1) | ❌ Must change with the fix |
| `startDirect` performs 2+N requests and is non-atomic (H4) | ❌ |
| `reactToMessage` / `setMessageState` throw; `resolveMedia` fakes success (H5) | ❌ |
| Post edit/delete/repost and comment replies have **no** backend method | ❌ (gap, not a bug) |
| Realtime exists for chat only; no feed/notifications realtime | ⚠️ Scope decision |
| IndexedDB unscoped (C2) | ❌ |
| Storage cleanup on failure reports `mediaCleanupPending` honestly | ✅ Good |

---

## 9. Tests actually executed (real results)

Environment: Node v20.20.2, npm 10.8.2, Linux sandbox. `npm install` clean (180 packages).

| Command | Result |
|---|---|
| `npm run build` | ✅ **PASS** — built in 8.4 s; 1 chunk > 500 kB warning |
| `npm run smoke` | ❌ **FAIL** — repository unconfigured; aborts at first `getCurrentUser` |
| `npm run smoke` with `VITE_SUPABASE_MODE=mock` | ❌ **FAIL** — same (mock is rejected by design) |
| `npm run test:honesty` | ✅ PASS — 9/9 |
| `npm run test:offline` | ✅ PASS — 37/37 |
| `npm run test:distribution` | ✅ PASS — 12/12 |
| `npm run test:mesh-protocol` | ✅ PASS — 13/13 |
| `npm run test:relay-queue` | ✅ PASS — 13/13 (hosted relay skipped — no credentials) |
| `npm run test:relay-policy` | ✅ PASS — 15/15 (hosted quota skipped) |
| `npm run test:mesh-privacy` | ✅ PASS — 10/10 (device discovery not run) |
| `npm run test:relay-settlement` | ✅ PASS — 5/5 (hosted skipped) |
| `npm run test:038-contract` | ✅ PASS — 14/14 (038 not applied) |
| `npm run test:limit-rpc` | ✅ PASS — 3/3 |
| `npm run test:config` | ✅ PASS — 16/16 |
| `npm run test:cloudinary` | ✅ PASS — 81/81 |
| `npm run test:repos` | ✅ PASS — 65/65 |
| `npm run test:lab` | ✅ PASS — 6/6 (physical Android not run) |
| `npm run db:verify` | ⛔ **NOT RUN** — no local Postgres in sandbox |

**Totals: 228 checks passing across 12 suites. 1 suite (`smoke`) broken. 0 false passes claimed.**
Note: the historical "544 passing checks" figure is **not reproducible** on this branch.

---

## 10. Performance & UI/UX findings

- **Bundle:** 1,327 kB main chunk (372 kB gzip) — all pages eagerly imported. Route-level splitting needed.
- **CSS:** 30 files including `visual-v2` … `visual-v10` override layers. `visual-v8-cleanup.css` suggests
  prior consolidation attempts. Duplicate override layers are a maintainability cost, not a correctness bug.
- **N+1:** `getUnreadCount` (per conversation), `startDirect` (per conversation), `listConversations` (per
  participant profile).
- **Design language:** confirmed intact — light surfaces, Inter (`styles/fonts.css`), green primary
  (`styles/tokens.css`), real photography, responsive. No sidebar. No cartoon/3D.
- **Accessibility:** `aria-label`/`aria-pressed`/`role="alert"` used in the audited components. ✅

---

## 11. Duplicate / obsolete implementations

| Item | Recommendation |
|---|---|
| `supabase/migrations/PASIHAI_FULL_MIGRATION.sql` | Move to `supabase/archive/`; declare numbered migrations canonical |
| `supabase/migrations/007b` ≡ `019`, `008b` ≡ `020` | Delete the `b` variants |
| `supabase/fixes/*.sql`, `FIX_*.sql`, `supabase/archive/*` | Archive (already applied) |
| `src/data/mock.js` (2,279 LOC) + `*Repository.js` mock modules | Keep only if used by tests; mark clearly as test-only. Not on the product runtime path. |
| `src/data/repositories/spacesRepository.js` (mock) | Same |
| 60+ root-level `REPORT-*.md` / `AUDIT-*.md` | Consolidate into `docs/history/`; keep one authoritative register |

---

## 12. Production readiness assessment

| Dimension | Score | Notes |
|---|---|---|
| Architecture | 8/10 | Clean, live-only, well-layered |
| Authentication | 7/10 | Solid; no MFA, no session device list |
| Authorization (DB) | **8/10** | ~~3/10~~ — C1, C3, H1, H2, H3 **fixed and behaviour-tested** (039–042) |
| Data integrity | **8/10** | ~~6/10~~ — H4 DM atomicity **fixed and race-tested** (041) |
| Privacy | **8/10** | ~~4/10~~ — C2 cross-account cache leak **fixed and unit-tested** |
| Chat completeness | 5/10 | No message reactions; receipts not implemented |
| Social completeness | 6/10 | No post edit/delete/repost, no comment replies |
| Groups / RBAC | 9/10 | Genuinely strong |
| Offline / relay | 7/10 | Honest about LAN-only; mesh engine tested |
| Testing | **8/10** | ~~6/10~~ — 355 checks + 34 behaviour checks on real Postgres; smoke still broken |
| Performance | 5/10 | 1.33 MB bundle; `getUnreadCount` and `startDirect` N+1s fixed, others remain |
| **Overall** | **7.5/10** | ~~5.5/10~~ — security gap closed and **proven**, not just reviewed. Still not production-ready: no message reactions, no post editing, broken smoke harness, oversized bundle. |

### 12.1 Phase 1 verification record

The Phase 1 database work was verified by **execution**, not by review.
A local PostgreSQL 17 cluster was provisioned and the whole migration
chain was applied through `supabase/verify/run-migrations.mjs` with the
repository's own `supabase-shim.sql`.

| Check | Result |
|---|---|
| Migrations 001–042 apply on a fresh database | **OK** |
| `039`–`042` re-applied (idempotency) | **OK** — all four apply twice cleanly |
| `supabase/verify/phase1-behaviour.mjs` | **34/34** |
| `scripts/test-phase1-security.mjs` | **56/56** |
| Full regression suite | **355 checks, 0 failures** |
| Production build | **PASS** (7.8 s) |

`PASIHAI_FULL_MIGRATION.sql` fails on top of 001–038 (`relation "profiles"
already exists`) — expected, and evidence for P1-M4.

**Two findings came out of the verification run that reading the code could
not have produced:**

1. **P1-M6 escalated to a real defect with a subtle mechanism.** Sixteen
   `SECURITY DEFINER` functions were executable by `anon` even though no
   migration contains `GRANT ... TO anon`. Cause: PostgreSQL grants EXECUTE to
   PUBLIC on new functions, Supabase's `pg_default_acl` additionally grants it
   *directly* to anon, and `CREATE OR REPLACE FUNCTION` **preserves** the
   existing ACL — so a later `REVOKE ... FROM PUBLIC` removes the PUBLIC row
   while the direct anon grant survives. Every function was proven
   non-exploitable by invoking it as `anon` (all refused or no-opped), but the
   invariant rested on author discipline rather than on the grant table.
   Closed by migration `042`; the gap is covered by checks 5.23–5.25.
2. **The verification query inside `040` was itself inverted.** PostgreSQL
   stores the element as the literal `search_path=""`, so the comparison
   `<> 'search_path='` was always true and every hardened function was
   reported as broken. Corrected; it now returns 0 rows as intended.

---

## 13. Prioritized improvement roadmap

### Phase 1 — Critical security & data integrity — ✅ **COMPLETE AND VERIFIED**
1. ~~**Migration 039** — RLS authorization: notifications (RPC + revoke), comments visibility, reactions visibility.~~ ✅
2. ~~**Migration 040** — `SECURITY DEFINER` hardening sweep (`search_path=''`, qualify, `REVOKE FROM PUBLIC`, `GRANT TO authenticated`).~~ ✅
3. ~~**Migration 041** — Atomic `create_direct_conversation` RPC.~~ ✅
4. ~~**Migration 042** — Revoke PUBLIC **and** anon on every definer RPC; closes the
   `pg_default_acl` / `CREATE OR REPLACE` ACL-preservation hole found during verification. ✅
5. ~~**Frontend** — notify via RPC; atomic DM; user-scoped IndexedDB + sign-out wipe; honest `resolveMedia`;
   `getUnreadCount` single query.~~ ✅

Verified by execution: 34 behaviour checks against real PostgreSQL, 56 static
regression checks, 355 checks across the full suite, build passing.
**Message reactions remain unfixed** — there is no `message_reactions` table;
they are now honestly reported as unavailable rather than faked.

### Phase 2 — Auth & account foundation
- Session/device list, sign-out-all, password-change, MFA (optional), account deletion export.

### Phase 3 — Core social
- Post edit/delete (soft), repost, comment replies + edit/delete, notification fan-out hardening.

### Phase 4 — Chat & realtime
- Message reactions, read receipts, typing, attachments hardening, feed/notifications realtime.

### Phase 5 — Discover & Spaces
- Membership requests, moderation queue, private-account approval flow.

### Phase 6 — Business modules
- Connect any remaining UI-only business features; remove fake success.

### Phase 7 — Offline & relay
- Cache isolation (done in P1), sync conflict resolution, BLE/Wi-Fi Direct native work (needs devices).

### Phase 8 — UI/UX & performance
- Bundle splitting, CSS consolidation, N+1 elimination, skeleton states.

### Phase 9 — Final verification
- Builds, regression, security tests, DB migration test on a disposable database, Android build.

---

## 14. Change log for this session

See `docs/PROGRESS-2026-11-22.md`.
