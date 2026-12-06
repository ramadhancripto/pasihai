# PasiHai — Repair round 2: verification, audit, repairs and readiness (2026-11-28)

**Verified readiness: 57 / 100** (baseline 31, round 1: 51). Still well below 90%. See §8 for what blocks the rest.

**Boundaries kept:** nothing committed, pushed, merged or deployed. No contact with the hosted Supabase project. No production migration. Originals of every overwritten file are in `_claude_backup_2026-11-28c/`.

**Disclosure.** At the start of this round, the sandbox copy contained work from an earlier, interrupted attempt at this request (timestamps 13:28–13:50). It included migrations 065–067, live updates, chat attachments, Cloudinary signing, a read-only comparison and an evidence folder. None of it had reached the local project. All of it was re-tested in this round, defects in it were fixed (§3), and only verified results are reported here.

---

## 1. Independent verification (task 2)

**One command** (Linux/WSL, local only): `STORAGE_API_DIR=… DENO=… bash scripts/verify-all.sh`. Logs and `SUMMARY.txt` go to `docs/evidence/<stamp>/`. Stack setup: `scripts/live-stack/README.md`.

| Evidence | Result |
| --- | --- |
| Run B (state as found at the start of this round) | Build OK; smoke 785/785; 66/66 migrations; all DB suites pass; live E2E **56/56 twice** (real Storage API) |
| Run C (after the repairs) | E2E 69/69 ×2, Edge 9/9; **found a regression**: 068 blocked the private-channel SQL harness (temporary helper lost PUBLIC EXECUTE). Fixed (068 restores PUBLIC on `extensions`; harness grants its helper) |
| **Run D (final)** | Build OK · smoke 785/785 · 67/67 migrations · all 10 DB suites + private-channel SQL pass · live E2E **69/69 twice** · Edge Function 9/9 · all script tests pass (live-rest = SKIP, no hosted credentials). `docs/evidence/run-D/` |
| Negative controls (stack rebuilt **without** one migration; same E2E) | without 055 → 5 fail · without 057 → 5 fail · without 063 → 3 fail · without 064 → 1 fail · without 066 → 4 fail. The checks detect the regressions they claim to |
| Unit regressions (live updates, default privileges) | Each new test **fails on the old code** and passes on the new one |

The E2E uses three fresh accounts per run and the app's real repositories/services against GoTrue v2.177.0, PostgREST v12.2.3, Supabase Storage API (file backend) and the Edge Function under Deno. It now has **69 checks** across auth, friends, chat, block, notifications, posts, spaces, live updates, media, private accounts and security.

## 2. Issue → source map (task 3)

| Issue (report ID) | Status | Where |
| --- | --- | --- |
| S-09 unsigned Cloudinary uploads | Fix implemented and verified locally; **open until deployed** | `supabase/functions/cloudinary-sign/index.ts`, `supabase/functions/_shared/cloudinarySign.js`, `src/utils/cloudinary.js` (mode `signed`), callers in `supabaseContentRepository.js`, `spacesService.js` |
| G-08 no realtime | Polling fallback verified; Realtime push **unverified** (no Realtime server obtainable here) | `src/lib/liveUpdates.js`, `src/services/notificationService.js`, `chatService.subscribeAll`, `supabase/migrations/065_realtime_publication.sql` |
| Chat attachments (fix-branch 046) | Verified on real Storage API | `066_chat_media_storage.sql`, `src/utils/chatMedia.js`, `chatService.sendAttachment`, `supabaseChatRepository.js` |
| Private accounts (fix 047/048) | Data layer verified; **UI not wired** (product decision) | `067_private_accounts.sql`, `supabaseGunduaRepository.js` (`followChannel`, `listFollowRequests`, `respondFollowRequest`, `setAccountPrivate`) |
| Follow result shown wrongly in live mode (new) | Fixed + E2E | `supabaseIdentityRepository.toggleFollow`, `src/utils/followResult.js`, `panels.jsx`, `FeedList.jsx`, `FeedPanels.jsx`, `Gundua.jsx` |
| Offline follow failure dropped silently (new) | Fixed | `src/utils/syncEngine.js` (`toggleFollow` handler) |
| M-3 future functions executable by anon | Fixed + test | `068_default_function_privileges.sql`, `supabase/verify/default-privileges-test.mjs` |
| Creator Studio contrast (2 failures) | Fixed — genuine defect (§6) | `src/utils/postContent.js`, `src/components/studio/FormatControls.jsx`, `PostStudio.jsx`, `CreateArea.jsx` |
| Chat tone, media clear, media route choice | Honest `LIVE_NOT_IMPLEMENTED` error (unchanged) | `supabaseChatRepository.js` `setConversationTone`, `clearMedia`, `resolveMedia` |
| Read receipts (sender sees "read") | **Not implemented — needs product/privacy decision**: the recipient's read-receipt setting is not stored on the server | `supabaseChatRepository.setMessageState`, `ChatBits.jsx` |
| Unread counts / mark read | Verified by E2E (2 → 0 after opening) | `supabaseChatRepository.getConversation`, `listConversations` |
| Public-channel user block | Honest error in live mode (unchanged) | `supabaseSpacesRepository.blockChannelUser`, `unblockChannelUser` |
| 2 MB entry bundle; no error boundary; no CI | Open | `vite.config.js`, `src/main.jsx` |
| Hosted DB state unknown | Read-only packet ready (§5) | `supabase/verify/HOSTED_READONLY_SCHEMA_COMPARE.sql` |

## 3. Defects found in this round and corrected

| # | Problem | Fix | Test |
| --- | --- | --- | --- |
| 1 | 066 storage policies cast the folder name with `::uuid` inside the policy. Postgres does not guarantee `AND` order, so a non-UUID folder in **any** bucket could make reads fail ("invalid input syntax for type uuid") | `public.chat_media_can_access(bucket, name)` returns false instead of throwing | E2E media + security (7 checks) |
| 2 | 066 let any participant delete any attachment | DELETE requires `owner_id = auth.uid()` | E2E rebuilt with real Storage API |
| 3 | `liveUpdates.js`: unsubscribing during start, or the `CLOSED` event fired by `removeChannel()`, restarted polling on a stopped topic, leaving a timer forever | `active` flag | `test-live-updates.mjs` 19/19 (17/19 on the old file) |
| 4 | Live `toggleFollow` returned a boolean while the UI read `res.following`, so following showed "Umekoma kufuata" | Same shape as mock: `{ id, following, state }`, status read back from the DB | E2E private-account checks; `test-supabase-repos` 66/66; `test-idempotency` 41/41 |
| 5 | A failed follow replayed from the outbox was removed as "sent" | Handler throws on `state: 'error'` so it is retried | `test-sync` 38/38 |
| 6 | `storage.sh` left a subshell holding stdout; `rebuild.sh | …` never finished | Background group redirected and `exec`'d | Rebuild completes in pipes |
| 7 | `verify-all.sh` never started the Edge Function, so its test always failed | `scripts/live-stack/edge.sh`, started before E2E; SKIP (not pass) without Deno | Edge 9/9; E2E §7e 2/2 |
| 8 | Edge Function relied on header forwarding for `getUser()` | Token passed explicitly | Edge 9/9 |
| 9 | Compare tool labelled the **earliest** migration as "local latest" | Uses the latest; prerequisites for 066/067 added | Simulation on 036 |
| 10 | Evidence README claimed 45/45 while the log said 43/43 | Corrected | — |

## 4. Migrations 055–068: audit addendum (task 4)

The per-migration review in `docs/PASIHAI_MIGRATION_AUDIT_055-064.md` was re-checked. Its §2 was **reproduced independently**: applied one at a time to a database built from 001–036, 057, 058 and 063 fail (they need local 045–054); the others apply.

| # | Purpose | Depends on | On a 036 database | Notes |
| --- | --- | --- | --- | --- |
| 065 | Add chat_messages, message_reactions, notifications to `supabase_realtime` | publication (skips if absent) | OK | Realtime respects RLS; no data change |
| 066 | Private bucket `pasihai-chat-media`, participant policies, `media_url` CHECK allows own-conversation paths | 034 (`chat_group_is_active`), storage schema with `owner_id` | OK | Fixed in this round (§3 #1–2). Bucket insert is a configuration row |
| 067 | `profiles.is_private`, `follows.status`, server-decided status trigger, accepted-only counts, `can_see_post` honours private accounts | 055 (`is_blocked_pair`) | OK alone; needs 055 for the block check at runtime | Keeps existing follows as `accepted`. Keeps trigger name `trg_follow_counts`, so no double counting. Gap: a *pending* follow can still produce a "follow" notification (057 cannot see `status`) |
| 068 | Default privileges: new functions not executable by PUBLIC/anon; authenticated/service_role keep access; contact_* functions authenticated-only | — | OK | Run as role `postgres` (as Supabase migrations are) |

**Grants and functions on the full chain (checked in `pg_catalog`):** every SECURITY DEFINER function sets `search_path`; every public table has RLS. Only four non-trigger SECURITY DEFINER functions are executable by anon: the read-only predicates 064 grants on purpose. The 16 trigger functions still carrying the default grant cannot be called directly (PostgreSQL refuses: "trigger functions can only be called as triggers").

**Hosted compatibility:** the real order for the hosted project is still **016 → 033 → 034 (partial on hosted, rehearse first) → 035 → 036 → 037–054 → 055–068**. That conclusion relies on the fix branch's drift note and has to be confirmed by the read-only snapshot below.

## 5. Read-only hosted schema comparison — APPROVAL PACKET (task 5)

**Nothing has been run against the hosted project.**

- **SQL:** `supabase/verify/HOSTED_READONLY_SCHEMA_COMPARE.sql` (sha256 prefix `6d6678bee0402947`), 148 lines.
- **Statements:** exactly three: `BEGIN TRANSACTION READ ONLY` · one `SELECT jsonb_build_object(…)` · `ROLLBACK`.
- **What it reads:**
  - catalog only: `pg_class`, `pg_attribute`, `pg_constraint`, `pg_policies`, `pg_proc`, `pg_trigger`, `pg_indexes`, `pg_publication_tables`;
  - bucket configuration from `storage.buckets` (id, public flag, limits; no files);
  - whether `supabase_migrations.schema_migrations` exists (not its contents).
- **What it never reads:** user rows from `public.*`, `auth.*` or `storage.objects`. Function bodies come back as md5 hashes; row counts are planner estimates only.
- **Functions it calls:** only read-only built-ins: `now`, `current_setting`, `format_type`, `pg_get_constraintdef`, `md5`, `has_table_privilege`, `has_function_privilege`, `aclexplode`, `acldefault`.

**Proof** (`supabase/verify/prove-readonly.sh`; log `docs/evidence/readonly-proof-B/prove-readonly.log`):

1. Static scan of the statements with comments removed. No INSERT, UPDATE, DELETE, MERGE, ALTER, DROP, CREATE, TRUNCATE, GRANT, REVOKE, COPY, DO, CALL, EXECUTE, `set_config`, `nextval`/`setval`, `lo_*`, `dblink` or file functions. The only matches for INSERT/UPDATE/DELETE/EXECUTE are string arguments to `has_table_privilege` / `has_function_privilege`, which test a privilege without using it.
2. Runtime on a local database built from the same migrations:
   - the script's transaction **was never assigned a transaction ID** (PostgreSQL assigns one only on the first write);
   - a full schema fingerprint (relations, functions, policies, ACLs) is **identical** before and after.
3. The same `READ ONLY` wrapper refuses writes: `cannot execute CREATE TABLE / UPDATE in a read-only transaction`.

**Comparison tool** (local only; refuses non-local hosts): `node supabase/verify/hosted-schema-compare.mjs <snapshot.json>`. Validated on a simulated hosted database at 036 (`docs/evidence/readonly-proof-B/simulated-compare-036.md`). It reports missing tables, policies, functions and triggers with the creating migration, anon-executable SECURITY DEFINER functions, and the prerequisites of 055–068.

**To proceed I need your approval.** You (or an approved read-only connection) would run the SQL in the Supabase SQL editor and save the JSON cell as `supabase/verify/hosted-snapshot.json`; the comparison then runs locally.

## 6. Creator Studio failures (task 8): genuine defect, fixed

`scripts/test-post-studio.mjs` failed 2 of 36 checks. The test is pure arithmetic (WCAG contrast ratios), with no browser, network or device involved, so it is **not** an environment limitation. Both the palette and the test are unchanged since the committed HEAD `21a561f`, so the defect is in committed code.

- The test stopped at the first failure and hid others. Below 4.5:1 on a light background were coral (3.60 worst), orange (3.99), amber (3.18), sky (3.52) and teal (4.39). White text was offered on mint/sky/cream backgrounds (1.0–1.1).
- **Fix:** the five colours were darkened by the minimum needed with the same hue, for example coral `#e53e3e → #c83636` and orange `#c05621 → #b2501f`; every one now reaches ≥ 4.5 on every light background. `white` is kept, marked `onDark`, and the picker (`Swatches`) no longer offers it on a light background. Colour **keys** are unchanged, so saved posts keep working.
- **Test:** checks every colour the picker can offer on each background and reports all failures together. Result: 37/37; related studio/colour suites and smoke 785/785 still pass.
- **Design check for you:** the five colours are slightly darker. Dark-mode contrast of the whole palette was not in scope and is not tested.

## 7. Media upload security: comparison and recommendation (task 6)

Full comparison: `docs/PASIHAI_MEDIA_UPLOAD_SECURITY.md` (facts checked against current documentation; sources listed there). **Recommendation, with no provider change:**

- **Public post/status media:** keep Cloudinary, switch to **signed uploads** through the `cloudinary-sign` Edge Function. Cloudinary accepts a signature for one hour, and every upload parameter except `file`, `cloud_name`, `resource_type` and `api_key` is signed, so the user cannot change the folder (`pasihai/<purpose>/<own id>`) or formats.
  - **Verified locally:** the signer, the real function under Deno, and the **app's own** signing call end to end. A signed-out user gets no signature and no upload is sent.
  - **Not verified:** a real Cloudinary upload (no credentials).
  - **Limits:** a signature can be reused for more uploads to the user's own folder within its hour; there is no per-user rate limit.
- **Private media (chat):** Supabase Storage private bucket with signed URLs. Verified on the real Storage API.
- **Why not move everything to Supabase Storage:** it has no video processing, image transformations need Pro or above (with a quota), the Free plan caps files at 50 MB, and existing assets would need migrating.
- **Owner steps to close S-09:** set the three Cloudinary secrets, deploy `cloudinary-sign`, build with `VITE_CLOUDINARY_SIGNING=edge`, test one upload, then **delete the unsigned preset**.

## 8. Readiness recalculation (task 9)

Same method as before: evidence-based percentage × weight. A category is capped at 70% while it depends on infrastructure that has not been tested (hosted DB, Realtime server, real Cloudinary, devices).

| Category | Weight | Round 1 | Now | Points | Evidence for the change | Confidence |
| --- | --- | --- | --- | --- | --- | --- |
| Core system | 20 | 18% | 18% | 3.6 | No Core Engine work (as instructed) | High |
| Frontend | 10 | 75% | 80% | 8.0 | Contrast defect fixed; follow results truthful in 4 screens. Still: 2 MB bundle, no error boundary, private-account UI missing | High |
| Backend | 15 | 65% | 72% | 10.8 | Signed-upload function verified locally; follow requests; attachments. Still: receipts, tone, public-channel block | High |
| Database | 15 | 70% | 70% | 10.5 | 065–068 audited and tested; 066 fixed. Cap: hosted state unverified | Medium |
| Security | 15 | 65% | 70% | 10.5 | M-3 closed; storage policy defects fixed; S-09 fix ready but **open** until deployed. Cap: hosted DB unpatched | Medium |
| Realtime / messaging / notifications | 10 | 45% | 60% | 6.0 | Live updates (polling) E2E; unread verified; attachments real. Realtime push unverified; read receipts not implemented | Medium |
| Storage / media | 5 | 35% | 65% | 3.25 | Real Storage API E2E; signed Cloudinary path E2E; real Cloudinary untested | Medium |
| Reliability / offline | 5 | 55% | 60% | 3.0 | Outbox no longer drops failed follows; live-updates lifecycle fixed | Medium |
| Performance / operations | 5 | 20% | 30% | 1.5 | One-command verification, negative controls, read-only tooling. No CI; bundle unchanged | High |
| **Total** | **100** | **51.1** | | **57.15** | | |

**Verified readiness: 57 / 100.** What stands between this and 90%:

| Gap | Points available (approx.) | Needs |
| --- | --- | --- |
| Hosted DB migrated and re-tested | +6–8 (DB, Security) | Your approval of §5, then a reviewed migration plan |
| S-09 closed in production | +2–3 | Cloudinary credentials, function deploy, preset deletion |
| Realtime verified on hosted Supabase | +2–3 | Hosted project or a reachable Realtime image |
| Core Engine | up to +16 | Decisions D-2…D-7 and real devices (out of scope now) |
| Bundle splitting, error boundary, CI | +2–3 | Local work (next round) |
| Private-account UI, read receipts, chat tone, public-channel block | +2–3 | Product decisions on placement and privacy |

Without the Core Engine, the reachable ceiling is about **80/100**, so 90% is not possible without it.

## 9. Decisions and approvals needed from you

1. **Run the read-only schema SQL on the hosted project** (§5).
2. **Cloudinary:** confirm the hybrid recommendation; provide secrets through `supabase secrets set` yourself (I should not handle them).
3. **Private accounts UI:** where the "private account" switch and the follow-request list should live.
4. **Read receipts:** should the sender see "read"? If yes, the recipient's read-receipt setting must be stored on the server first.
5. **Palette:** accept the slightly darker coral/orange/amber/sky/teal.
6. **Pending follow notifications:** should a follow request to a private account notify the owner as "request" (new type) or not at all?
