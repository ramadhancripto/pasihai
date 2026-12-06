# PasiHai — Repair round 3: functionality, security and readiness (2026-11-28)

**Readiness (same weighted method as rounds 1–2): 60 / 100.** Split as requested:

| Scope | Score | How |
| --- | --- | --- |
| **Existing product** (all categories except Core) | **70 / 100** | 56.35 of the 80 non-Core points |
| **Core Engine** (orchestration, relay, device transport, offline core) | **18 / 100** | Unchanged; not developed this round, as instructed |
| **Overall ecosystem** | **60 / 100** | Weighted total below |

Cross-check: the module classification in §6 (independent of the category weights) gives **69.7 %** for the existing product.

**Not 90 %.** The biggest remaining gaps in the existing product are, in order:
- the hosted database is unverified and unmigrated (caps DB and Security at 70 %);
- **47 repository methods have no live implementation**, 34 of them community management;
- instant Realtime push is blocked by infrastructure;
- several modules are verified through their repositories but not yet in a real browser.

**Boundaries kept:** nothing committed, pushed, merged or deployed; no hosted contact; no production migration. Originals of every overwritten file are in `_claude_backup_2026-11-28d/`.

---

## 1. Repair groups (files, problems, tests)

### Group 1 — Private accounts end to end
- **Files:**
  - `069_follow_request_notifications.sql`
  - `src/components/panels.jsx` (`FollowRequestsSection`, `PrivacySettingsSection`)
  - `src/services/gunduaService.js`, `socialService.js`
  - `src/data/repositories/{index,gunduaRepository,supabaseGunduaRepository,supabaseSpacesRepository}.js`
  - `src/components/feed/FeedList.jsx`
  - `scripts/live-stack/ui-privacy.cjs`, `scripts/test-live-method-coverage.mjs`
- **Built:**
  - Profile → Settings → Privacy (private account, read receipts);
  - Profile → Connections → Follow Requests (accept/reject);
  - server-generated `follow_request` / `follow_accept` notifications;
  - `notify_user('follow')` now requires an accepted follow.
- **Defects found and fixed:**
  1. Live Follow on the Gundua and channel screens always failed (methods not routed to the live repository).
  2. The live `listSpaces` always threw (`hubs is not defined`).
  3. Live "Jiunge" (join a community) from Gundua always failed.
  4. `followUser` always claimed "following" and sent a duplicate notification.
- **Tests:**
  - Browser journey `ui-privacy` **11/11**, every outcome checked in Postgres.
  - E2E: private account, request, forged "accepted" stored as pending, a third party can't see or approve, self-approval refused, reject, counts, both notifications, the app's follow path.

### Group 2 — Messaging
- **Files:** `070_read_receipts_privacy.sql`, `071_chat_message_idempotency.sql`, `supabaseChatRepository.js`, `chatService.js`, `syncEngine.js`.
- **Read receipts are enforced by the server:**
  - `last_read_at` is no longer readable directly (column privileges);
  - your own read positions come from `chat_my_read_states()`;
  - other people's come from `chat_read_receipts(conv)`, only when **both** users have receipts on;
  - the sender's ✓✓ "read" is derived from that.
- **Duplicates:** `client_id` with a unique index per sender; a second send returns the stored row.
- **Offline:** a failed text send goes to the existing outbox, shows as "waiting", and is sent **once** on reconnect.
- **Tests (E2E):**
  - read shown when both have receipts on; hidden when either turns them off (both directions); outsider gets nothing; raw column refused;
  - duplicate send gives one row; offline queue then exactly one row after a double replay;
  - logout deletes a private local record that existed before sign-out.

### Group 3 — Database security
- **Files:** `072_definer_oracle_guards.sql`, `supabase/verify/secdef-audit.mjs`, `definer-oracle-test.mjs`, `docs/PASIHAI_SECURITY_DEFINER_AUDIT.md`.
- **Inventory:** all **92** SECURITY DEFINER functions, generated from `pg_catalog`. Each row lists grants, trigger-only status, API reachability, caller check, validation, writes, `search_path` and risk.
- **Fixed:** the `ensure_profile` account-existence oracle and cross-user profile creation; the `is_blocked_by` / `is_blocked_pair` block oracles. Test: 3/8 checks pass before → 8/8 after.
- **068 verified independently:** applied alone to a database at 067, it changes exactly the 2 functions it names, out of 156 (`docs/evidence/round3/068-existing-function-privileges.diff`).
- **Not changed, because policies depend on them:** membership predicates. `is_space_member` stays **open MEDIUM** until a policy refactor.

### Group 4 — Media and Realtime
- **Files:**
  - `073_media_owner_guard.sql`
  - `scripts/test-realtime-subscription.mjs`, `scripts/live-stack/realtime.sh`
  - `gateway.mjs` (WebSocket route)
  - `docs/PASIHAI_REALTIME_INFRASTRUCTURE.md`
- **Media (server enforcement, app bypassed):**
  - the bucket refuses `text/html` and files over 50 MB;
  - only the uploader can delete an attachment;
  - a post/status can't point at another user's signed Cloudinary folder (073).
- **Realtime:**
  - **blocked, with evidence:** every image registry, GitHub and Hex are refused by the network proxy;
  - all other prerequisites verified (logical replication, publication with 3 tables);
  - real subscription test written: push within 3 s, nothing reaches outsiders, reconnect recovery. It returns **BLOCKED (exit 2)** here, which is not a pass.

### Group 5 — Workflow regression
- **Groups (repositories):** create with a member; member posts; a plain member can't add others; an outsider can't read; the owner adds, and the new member reads.
- **Private channels:**
  - **Defect fixed:** creating a private channel had **never worked against a real database**. `INSERT … RETURNING` failed the SELECT policy before the owner membership existed. The client now generates the id, inserts without returning, creates the owner, then reads the row.
  - Now verified: create, outsider denied, invite, accept, active membership, read.

## 2. Evidence (final run E)

`docs/evidence/run-E/SUMMARY.txt` — command: `STORAGE_API_DIR=… DENO=… bash scripts/verify-all.sh`.

| Suite | Result |
| --- | --- |
| Build · smoke | PASS · 785/785 |
| Migrations (fresh) | 72/72 |
| DB suites: behavior · contacts · groups · groups-rbac · messages-security · storage-rls · space-posts · block-friendship · migration-guard · default-privileges · definer-oracle | 8/8 · 35/35 · 14/14 · 61/61 · 42/42 · 17/17 · 32/32 · 13/13 · 45/45 · 5/5 · 8/8 |
| Private-channel SQL suites (phase-c, b2, member-read) | all exit 0 |
| **Live E2E (3 fresh accounts, real Storage API, Edge Function), twice** | **99/99 · 99/99** |
| Browser journeys: `ui-live` · `ui-privacy` | 5/5 · 11/11 |
| Edge Function (Deno) | 9/9 |
| Script tests | all pass, including Creator Studio 37/37 |
| `test-live-method-coverage` | **exit 1 (real defect):** 47 of 242 app calls have no live implementation |
| `test-realtime-subscription` | **exit 2 BLOCKED** (no Realtime server) — not a pass |
| `test-live-rest` | exit 2 SKIP (no hosted credentials) |

## 3. Deployment-order requirement (new)

The client in this round **requires** migrations 069–073 on the database. Removing 070 empties the chat list; removing 071 breaks sending (negative controls). **Apply the migrations before deploying the client**, and reload the PostgREST schema cache after applying them.

## 4. Negative controls (do the tests detect regressions?)

| Removed migration | E2E checks that fail |
| --- | --- |
| 055 · 057 · 063 · 064 · 066 (round 2) | 5 · 5 · 3 · 1 · 4 |
| 069 | 2 (follow_request / follow_accept notifications) |
| 070 | 4 (conversation list, unread, raw receipts, read state) |
| 071 | 9 (every message send) |
| 072 | definer-oracle-test 5 of 8 checks fail |

## 5. Readiness by category (same method and weights as rounds 1–2)

| Category | Weight | R2 | R3 | Points | Change and evidence | Confidence |
| --- | --- | --- | --- | --- | --- | --- |
| Core system | 20 | 18% | 18% | 3.6 | Not developed (as instructed) | High |
| Frontend | 10 | 80% | 80% | 8.0 | Privacy and Follow Requests UI built and browser-verified. Offset: 47 app calls with no live implementation are now measured | High |
| Backend | 15 | 72% | 78% | 11.7 | Private channel creation, follow/join routing, dedupe, offline chat, receipts | High |
| Database | 15 | 70% | 70% | 10.5 | 069–073 tested, negative controls. **Cap:** hosted state unverified | Medium |
| Security | 15 | 70% | 70% | 10.5 | 072 oracles closed, 92-function audit, media ownership. **Cap:** hosted unpatched; S-09 open until deployed; `is_space_member` MEDIUM | Medium |
| Realtime / messaging / notifications | 10 | 60% | 68% | 6.8 | Receipts enforced by the server, no duplicates, follow notifications. Instant push **blocked** | Medium |
| Storage / media | 5 | 65% | 72% | 3.6 | Bucket limits, delete rules, ownership guard verified. Real Cloudinary untested | Medium |
| Reliability / offline | 5 | 60% | 70% | 3.5 | Chat outbox and exactly-once replay; logout wipe proven | Medium |
| Performance / operations | 5 | 30% | 35% | 1.75 | Browser journeys and coverage test in the one-command runner. No CI; 2 MB bundle | High |
| **Total** | 100 | 57.15 | | **59.95** | | |

## 6. Module classification (for the existing product)

Credit: **1** fully implemented and independently verified = 100 % · **2** implemented, partially verified = 70 % · **3** backend complete, UI incomplete = 50 % · **4** mock or simulated, **5** not implemented, **6** blocked by external infrastructure = **0 %**.

| Module | Weight | Class | Evidence / what is missing |
| --- | --- | --- | --- |
| Registration, login, session, logout wipe | 8 | **1** | E2E + browser journeys |
| Profile → Privacy settings | 6 | **1** | Browser journey, checked in Postgres |
| Follow, private accounts, follow requests | 6 | **1** | Browser journey + E2E authorization |
| Friends and blocking | 8 | 2 | Repositories + DB suites; friend UI not browser-tested |
| Posts, feed, visibility | 10 | 2 | E2E; repost has no live implementation; UI not browser-tested |
| Comments and reactions | 5 | 2 | E2E + SQL; UI not browser-tested |
| Direct messaging (persist, receipts, dedupe, offline) | 10 | 2 | E2E through the service; UI not browser-tested |
| Live updates by polling | 3 | 2 | Unit + E2E |
| **Instant push (Realtime)** | 3 | **6** | Blocked (registries, GitHub, Hex refused) |
| Notifications | 6 | 2 | Server-generated, unread, mark-read E2E; UI not browser-tested |
| Chat attachments (private bucket) | 5 | 2 | Real Storage API E2E |
| Public media (signed Cloudinary) | 5 | 2 | Signer, Edge Function and app path local; provider untested |
| Communities: create, join, governance | 6 | 2 | E2E through the service |
| **Community management** (drafts, versions, disputes, join requests, featured, team roles, transfer) | 6 | **4** | 34 methods **mock-only**: honest error in live |
| Groups | 5 | 2 | Repositories E2E; joining a group from Gundua has no live implementation |
| Private channels | 5 | 2 | Create, invite, accept, read E2E + 3 SQL suites |
| Offline sync (outbox) | 4 | 2 | Unit + E2E |
| Database security and authorization | 10 | 2 | Extensive locally; hosted not applied |
| **Weighted result** | 111 | | **7,740 / 111 = 69.7 %** |

## 7. What would move the product score toward 90 %

| Work | Approx. gain (product) | Needs |
| --- | --- | --- |
| Apply 055–073 to hosted after the read-only comparison; rerun E2E against hosted | +8–10 | **Your approval** (packet: round 2 report §5, SQL unchanged) |
| Implement the 34 community-management + 13 other live methods | +6–8 | Local work (several rounds) |
| Realtime push verified | +2–3 | Allow a container registry, or the hosted project |
| Browser journeys for chat, feed, notifications, communities | +4–6 | Local work |
| Deploy signing function, delete unsigned preset, test one real upload | +2 | Your Cloudinary credentials |
| `is_space_member` policy refactor; bundle split; CI | +2–3 | Local work |

## 8. Read-only hosted comparison (item I)

Unchanged and **not executed**:
- SQL: `supabase/verify/HOSTED_READONLY_SCHEMA_COMPARE.sql` (sha256 prefix `6d6678bee0402947`)
- Proof: `supabase/verify/prove-readonly.sh`
- Comparison tool: `supabase/verify/hosted-schema-compare.mjs`, which now also checks the prerequisites of 069–073

**Waiting for your approval of the exact SQL.**
