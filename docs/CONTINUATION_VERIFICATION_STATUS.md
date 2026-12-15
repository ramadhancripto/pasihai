# PasiHai continuation verification notes

This is an evidence log for the current continuation pass. It does not certify production readiness.

## Browser/UI and persistent preview

- Vite development server remains running on port `5173`, bound to `0.0.0.0` in the Arena sandbox. The local endpoint returned HTTP 200 and the expected PasiHai page title.
- Use the Arena Live Preview for the process named **PasiHai development server**. The sandbox's `169.254.x.x` interface is not a LAN address for a user's Windows computer; no public port or host was opened.
- Vite host checks are restricted to `localhost`, `127.0.0.1`, and `.e2b.app` (instead of accepting every Host header). Both dev and production preview returned 200 for an Arena-shaped host and 403 for an untrusted host.
- Chromium was installed for Playwright. A 390×844 browser check opened the login gate, verified email/password fields and signup navigation, and reported zero uncaught page or console errors. It did not submit credentials or perform an account mutation.
- `scripts/test-production-shell.mjs` passed against a temporary production preview: signup-screen navigation and offline-tab reopen, 36 precached assets. The temporary preview was stopped; the required dev server on 5173 remains running.
- No browser test logged into an account. Browser-side production actions remain unverified.

## UI journey and local navigation inspection (mock mode only)

- Launched a temporary Vite instance on port 5174 with `VITE_SUPABASE_MODE=mock` (explicitly marked fixture mode) so port 5173 stayed available. Playwright Chromium opened the 390×844 mobile view: HTTP 200, title `Pasihai`, no uncaught page errors.
- Exercised the five bottom-navigation destinations (`Home`, `Chat`, `Gundua`, `Spaces`, `Business`) and returned to Home. Each selected destination rendered, including the explicit Business preview copy stating that no Business backend/actions are available. Top toolbar buttons were clicked without page errors, but no logged-in user flows or backend actions were verified. Temporary 5174 process was stopped.
- This is mock navigation coverage, not account-backed validation and not a complete walkthrough of every nested screen.

## Migration review (source only; no deployment)

- Completed a source-level classification and staging runbook for every repository migration `043–080`: [`MIGRATION_REVIEW_043_080.md`](MIGRATION_REVIEW_043_080.md). It records additive/security-sensitive/data-affecting categories, per-file risks, dependencies, preflight/postflight checks and a staged rollout sequence.
- No direct `DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, `DELETE`, or `UPDATE` statement executes at top level in these migration files after removing comments and function bodies. This is not a claim of zero data impact: 055 installs a future block-trigger that deletes follows/friendships, 063 backfills/upserts owner roles, 066 upserts private bucket settings, and later migrations alter constraints, defaults and runtime semantics. The apparent 058 TRUNCATE is comment-only.
- No migration was applied. The only branch entry still resolves to production; no isolated staging DB was confirmed. Deployment remains blocked pending staging, drift reconciliation, review and separate authorization.

## Local Wi-Fi Direct safety correction

- Source review found the browser fallback in `src/utils/wifiDirectTransport.js` falsely returned success from `initialize()` on unsupported platforms and marked placeholder connections as connected. Changed it to fail closed with explicit unsupported/unimplemented errors; support now returns false until a real browser transport is implemented. Added `npm run test:wifi-direct-fail-closed` (8 assertions); it passes.
- The repository has Android Bluetooth/Wi-Fi Direct plugin source, but source inspection found the main/offline engine imports the browser fallback directly; the separate Android bridge modules do not export the factory methods expected by `transportInterfaces.js`. Thus the native plugins are not verified as wired into the user-facing engine. No Android device or APK test was performed; do not claim nearby delivery is working. The Windows build instructions remain below.

## Profile flow implementation (local source; live writes unverified)

- Traced the ProfilePanel edit form through `accountService` to the Supabase identity repository. The UI sent `name` while the repository only mapped `displayName`, omitted the edit form's `location`, swallowed update errors as `null`, and showed a success toast regardless. Fixed field mapping, added the additive local migration `081_profile_location.sql`, enforced profile patch allowlists/validation, and made update errors propagate so the UI reports failure instead of success.
- Removed the profile-less pseudo-user fallback and the direct client UPSERT fallback from `getCurrentUser`; the real profile is read by authenticated UID, with only the server-side `ensure_profile` RPC used for recovery. This does not bypass profiles RLS.
- Connected the avatar and cover controls to file inputs and Supabase Storage paths, limited uploads to the bucket's actual JPEG/PNG/WebP/GIF types and 5 MiB cap, and require a returned updated profile before success. Avatar image URLs now render in the shared Avatar component.
- Added profile mapping/validation regression tests (15 assertions) and an explicit-mock Playwright edit-form test at 390×844. These passed. Migration 081 was not applied; profile edits/media were not tested against a live authorized account.

## Notification read-state integrity (local source; hosted RLS/write unverified)

- Traced notification read/unread actions from `NotificationsPanel` through `notificationService` to the live activity repository. Single-item read, mark-all-read, and delete previously caught/ignored Supabase errors and could return `false` while the panel treated the awaited call as success.
- Changed live operations to require the current authenticated session, constrain writes to that user's rows, propagate mapped Supabase failures, and fail explicitly if single-item update/delete returns no row. Mark-all still treats a successful zero-row update as success (there may be no unread rows).
- Removed `listHidden`'s silent error-to-empty fallback; a failed hidden-item query now fails the feed load rather than potentially resurfacing content the user hid.
- Regression checks: notification contract 15/15, Supabase repository suite 66/66, auth contracts 23/23, profile contract 15/15, Wi-Fi Direct fail-closed 8/8. These are local/mock/in-process checks; no notification mutation or RLS behavior was verified against hosted Supabase.

## Space feed read errors (local source; live visibility unverified)

- `listSpacePosts` previously treated private-channel RPC failures, negative permission responses, schema errors, and unexpected exceptions as an empty feed. It also fell through to the public table query after RPC errors, which could mask a broken authorization path.
- The live repository now requires a successful private-channel RPC response (`not_private` is the only signal to use the public-space query), throws on denied/invalid responses, and propagates schema/network/RLS failures instead of returning `[]`.
- `npm run test:live-read-error-contract` checks this fail-closed contract from source only; it does not connect to Supabase. Live private/public visibility still needs authorized test accounts and an isolated environment.

## Content, identity, and poll flow implementation (local; live writes unverified)

- Hardened live identity lookups and follows: search/channel suggestion failures, including the follows pre-query, now propagate; the caller session is required. Follow mutations no longer return `{state:'error'}` as a normal result after a failed Supabase call.
- Notification creation RPC failures propagate rather than returning `null`. Hide/report/bookmark/list-reported operations now check auth/query errors and stop converting failed requests into false/empty responses. Entity bookmarks persist owner-supplied display metadata in the existing `bookmarks.meta` column and list it back; this is local implementation only pending authorized RLS checks.
- Poll flow was incomplete: the live post path omitted `poll_question`/`poll_options`, feed mapping generated fake `o1` IDs and zero counts, and vote replacement deleted an old vote before an unchecked insert. Added actual option persistence/read mapping, per-user vote retrieval, and `vote_on_poll` RPC call. New additive migration 082 makes vote replacement transactional using existing INSERT/DELETE RLS and vote-count triggers. It is source-reviewed only and must be installed in isolated staging before client voting can work; no migration was applied.
- Live actions were previously UI-only promises. The panel now calls the service, reports failures, and never pre-sets joined state. Because the schema has no participant table and there is no streaming transport, live join/list are explicitly unavailable; live start now fails closed without creating a metadata-only session. Ending an existing host-owned DB session remains a checked update.
- Space media/governance RPCs were traced to migrations 074–075; source comments reveal request/feature/publishing operations that merely return placeholder success without storing durable state. They must remain blocked until their RPC implementation is fixed; service/UI signature mismatches are in the next audit group.
- Checks: Supabase repo mapping 68/68; auth contract 23/23; network failure 18/18; notification contract 15/15; profile contract 15/15; Wi-Fi Direct 8/8; poll source contract 9/9; live error propagation source contract 11/11; production build succeeded (existing chunk/import warnings). No hosted account/test data used.

## Migration review and staging plan 081–082

`docs/MIGRATION_REVIEW_081_082.md` reviews the location check's existing-data/drift implications and the poll RPC's invoker/RLS/grant behavior, and gives a no-write staging sequence. 081/082 remain unapplied. The staging runbook does not authorize production rollout.

## Realtime investigation (read-only, refreshed 2026-12-09)

Read-only checks against the connected Supabase project (`lbcpacijbiukqcpkfktp`, the production project) found:

- Current management health reports DB and Realtime `ACTIVE_HEALTHY`; Realtime metadata says `db_connected=true` and `replication_connected=true`. Earlier checks in this workstream saw both flags false, so that earlier worker/DB connectivity failure is **not the current health snapshot** and appears transient or recovered. Health is not proof that this app receives events.
- `supabase_realtime` exists with `puballtables=false` and **zero published tables**. Catalog inspection confirms `chat_messages` and `notifications` are not in the publication. Both have RLS enabled; `notifications` has FORCE RLS, `chat_messages` does not. `message_reactions` is still absent.
- The migration history has numbered versions 001–038 recorded (with the known 021 gap), plus three timestamp-style versions; no numbered migration 039–080 is recorded. In particular, repository migrations 062 (message reactions) and 065 (publication membership) are absent from hosted migration history.
- `src/lib/liveUpdates.js` subscribes to `postgres_changes` for chat messages/reactions and notifications. It starts polling while channel state is not `SUBSCRIBED`, and stops polling when it is. It relies on the Supabase JS client's Auth integration for Realtime auth; the app does not manually call `realtime.setAuth`. Subscription lifecycle has local/in-process tests, but none prove hosted event delivery.
- **Confirmed current blocker:** there are no tables in the publication, so database-change push events for the app tables cannot be delivered regardless of the current healthy Realtime worker. 062/065 are local source only and require schema/security review before staging. Empty publication is a confirmed prerequisite gap; it is not proof of the only possible issue.

No authenticated event subscription was attempted because no authorized test account or isolated staging project is available. No production publication or migration was changed. Do not run 062/065 on production as a diagnostic. Required confirmation is an isolated staging schema + authorized two-account subscriber/publisher test that receives a real inserted row by push (and separately validates RLS filtering); until then, describe Realtime as unverified, with polling fallback available.

## Prepared two-account, read-only smoke test

`npm run test:two-account-live` uses separate Supabase clients for two existing accounts. It checks password sign-in, token identity, each account's own profile read, and a notifications query under the user's JWT/RLS. It performs no signup, database write, Storage operation, or Realtime claim, and prints no credential, token, email, user ID, or raw provider error.

Set these environment variables through a secure local environment/secret manager (never commit them):

- `PASIHAI_LIVE_TEST_URL`
- `PASIHAI_LIVE_TEST_PUBLISHABLE_KEY` (`sb_publishable_` prefix)
- `PASIHAI_TEST_ACCOUNT_A_EMAIL`, `PASIHAI_TEST_ACCOUNT_A_PASSWORD`
- `PASIHAI_TEST_ACCOUNT_B_EMAIL`, `PASIHAI_TEST_ACCOUNT_B_PASSWORD`

The test was not run because two authorized account credentials were not available. It requires Node 20's `--experimental-websocket` flag (included in the npm script). It is read-only with respect to application data; authentication requests themselves still reach the selected Auth service.

## Android / Windows build preparation

The project is configured for package `com.pasihai.app`, compile/target SDK 35, minimum SDK 23, Java source/target 21, Android Gradle Plugin 8.7.2 and Gradle wrapper 8.11.1. Local Capacitor Bluetooth, Wi-Fi Direct and security plugin modules are included in Gradle settings.

The current Linux workspace has Java 21 and the Gradle wrapper, but no Android SDK, `ANDROID_HOME`, `adb`, or detected SDK installation. The filesystem currently has ample free space (about 19 GiB at the time checked), so it is not currently full; the earlier SIGBUS cause remains undetermined. Debug Gradle attempts timed out during project configuration and no APK was produced. No keystore was generated.

For a Windows build, install Android Studio/SDK with Platform 35, Build Tools 35.x, Platform Tools and Command-line Tools; install JDK 21 and Node.js 20+; set `JAVA_HOME` and `ANDROID_HOME` (or `ANDROID_SDK_ROOT`) to the local SDK path; then, from the repository root, use `npm ci`, `npm run build`, `npx cap sync android`, and `cd android; .\\gradlew.bat assembleDebug`. Expected debug APK: `android\\app\\build\\outputs\\apk\\debug\\app-debug.apk`. Keep `.env.local` untracked and use only the publishable client key in the frontend. Verify the APK's embedded web assets/config before installing; a physical device and `adb` are required for device verification.

## Local test results (all mock/in-process unless specified)

- Auth static/contract tests: 23 passed.
- Supabase config: 19 passed; Cloudinary suite: 81 passed.
- Smoke render: 786 passed; production build succeeded (existing mixed-import and large-chunk warnings).
- Repository coverage: 243 app-invoked methods, zero missing live method implementations (static coverage only).
- Supabase repository mapping/contracts: 66 passed; notification contract: 11 passed.
- Live-update controller tests with injected doubles: 19 passed. These do **not** prove provider Realtime delivery.
- Chat retry/replay with an in-process transport double: passed.
- Offline comments and Home snapshot/reconnect tests with controlled transports: passed.
- Batch B/C/D: 31/31, 42/42 and 31/31 passed; failure/recovery/logout suites passed.
- Creative engine: 60 passed; Creator Studio: 27 passed; Post Studio: 37 passed; publishing/export, filters, color styles, image tools, panels and error-mapping suites passed.
- A few direct Node test invocations require `--experimental-websocket` on Node 20 and a browser shim for `navigator`; they pass when run with those harness prerequisites. No live account was used for those tests.

## Still blocked

- GitHub push: local `main` is ahead of `origin/main` at `5f96e25`. Push requires user GitHub authentication; this environment lacks `gh` and cannot prompt for HTTPS credentials. Never paste credentials into chat.
- Live two-account tests: need two authorized account credentials.
- Actual Realtime delivery: staged/authorized schema publication and a successful event test are required.
- Production writes, migrations, deployments and key retirement: not authorized or performed.
- APK/physical-device verification: Android SDK and device tooling are absent here; no APK exists.

## Continuation verification after `f7b3463` (2026-12-09)

- **Preview:** the required Vite server on `0.0.0.0:5173` remained up and returned HTTP 200. A second temporary server on 5174 was used only for browser checks, explicitly started with `VITE_SUPABASE_MODE=mock` and blank URL/key overrides because `.env.local` contains live-mode configuration; setting only mock mode correctly produced a visible configuration error rather than silently selecting mock. The temporary server is stopped after the current test batch.
- **Allowed browser coverage (mock layout/navigation only):** `test:ui-navigation` passed five main tabs at 390×844 and 1440×900 with no backend calls. `test:profile-ui` passed the explicitly mock-marked profile form at 390×844. The direct-chat UI check passed 20/20 at mobile and desktop; its text message was sent only to the in-memory/mock repository, and its assertion checks that the new bubble is not falsely marked recipient-delivered/read. None of these validate Supabase, RLS, persistence or cross-account behavior.
- **Stale Status browser script:** an exploratory run of `scripts/status-browser-test.mjs` stopped at its initial assumption that the app has an empty, demo-free Status list. The standard mock fixture seeds sample Status entries, so the harness premise does not match this configured mock app. It performed no Status mutation before stopping. This script is not part of the approved layout/navigation-only browser checks and is not counted as a product failure or a passing test.
- **Repository fixes:** the live system repository now throws parsed Supabase errors rather than returning success-shaped zero/default objects; its nearby-device API no longer treats mere Web Bluetooth API availability as a discovered peer. Gundua now propagates auth/query errors in friendship/profile/count helpers and checks mutation confirmations. Live group discovery maps the public-listing RPC; group membership uses `chat_group_join` / `chat_group_leave` rather than creating a second conversation or directly mutating participant rows. Pending requests do not open Chat. The mock-only `createGroup` behavior is explicitly separated from the live path. Community-group linkage remains unavailable because schema `spaces.type` has no group type or persisted parent link; UI reports that instead of showing an empty list.
- **Latest local checks:** `npm run build` succeeded (the existing mixed static/dynamic import and >500 kB chunk warnings remain); repository contract tests passed (36 source checks), poll contract 9, notification 15, profile 15, Wi-Fi Direct 8, auth 23, repository suite 68, network-failure 18, Supabase config 19. Build and first navigation attempt were run concurrently and browser startup exceeded its timeout; after build completed, all browser checks above passed sequentially. `git diff --check` was rerun after the follow-up code and contract additions and passed; run it once more alongside the final suite before commit.
- **Hosted verification — read-only only:** the connected Supabase account exposes only the Pasihai production project. Branch listing returned one branch flagged `is_default=true`; `get_branch` resolved to the production project ref, not an isolated database. There is no confirmed staging branch/project or authorized test-account access. No credentials were requested, logged or used, and no hosted writes were made.
- Hosted catalog check confirmed `supabase_realtime` has zero published tables. Current management metadata reports DB/Auth/REST healthy but Realtime metadata has `db_connected=false` and `replication_connected=false`; do not interpret service-level `ACTIVE_HEALTHY` as event delivery.
- Hosted schema capability check found `profiles.location` absent (081 not applied), both poll vote RPC names absent (082 not applied), `chat_group_join` present, and `chat_group_public_listings` plus `community_set_config` absent. The migration history still lacks numbered 043–080. Thus live profile location, atomic poll voting, community governance config, public group discovery and Realtime events cannot be verified/used on this hosted schema yet. No migration, publication, production setting or row was changed.
- **Two-account/Android blockers unchanged:** the read-only two-account test was not run because authorized account credentials are unavailable. Android SDK/adb remain absent; no APK or physical-device test exists. No signing key was created.
- **Latest local commit at start of this pass:** `f7b3463`; new work in this pass is not committed yet. Do not push without GitHub authentication. Accepted commits remain preserved.

### Additional checks in this pass

- A source-coverage scan initially found the new `gunduaRepository.getGroupMembership` call was missing from the explicit live-method allowlist; added the mock equivalent and registered the live method. The scan now reports **240 app-invoked repository methods, zero missing live implementations**.
- `npm run test:ui-navigation` was extended to open the first mock community and enter its nested **Vikundi** tab; the mobile + desktop run passed, still with no backend operations.
- Android preflight: `android/gradlew` lacks its executable bit in this Linux checkout, so the first direct invocation failed immediately; invoking via `bash ./gradlew --offline :app:tasks --all` then exceeded the 180-second sandbox timeout during Gradle configuration. Daemon logs show the client pipe was broken by the timeout and memory availability fell near 142 MiB; the daemon was stopped. This does not produce an APK. ADB/SDK remain absent.
- **Final mock browser rerun:** first attempts against a cold Vite dev server timed out before app hydration while its large static import graph was being transformed. To avoid counting startup latency as a UI defect, built an explicitly mock-configured bundle and tested it with Vite's static preview on 5174. The nested-community navigation/layout check passed on mobile and desktop; direct chat passed 20/20 on mobile and desktop, including that a mock-sent message does not show delivered/read ticks; profile UI passed at 390×844. All are mock-only UI evidence. Preview server was stopped after the run; the required app dev server at 5173 was not altered.
- The direct-chat test refreshed its tracked mobile/desktop screenshot files. These are browser UI artifacts, not backend evidence.
- Completed and locally committed this increment as `0e6fbae` (`fix: fail closed on live read and group join errors`). No remote push was attempted. The worktree was clean immediately after that commit; this verification-log append is being committed separately.

## Continued work after `4ae18af` (2026-12-10 UTC)

- `npm run smoke` initially revealed a stale test that expected a private-media distribution request to report success despite the repository intentionally rejecting an unpersisted request. Updated the assertion to require `LIVE_NOT_IMPLEMENTED`; the full mock/in-process smoke suite now passes **786/786**. No production behavior was weakened to make the test pass.
- Live Gundua offers had another explicit no-schema path returning `[]`, which made unavailable offers indistinguishable from a confirmed empty feed. The repository now returns an explicit unavailable capability result; the service normalizes mock/live results and the business-results UI states that server-side offer storage is unavailable. Added source-contract assertions. The live-read contract now passes 39 checks; repository method coverage remains 240/240. Production build passes with existing Vite mixed-import/large-chunk warnings.
- Local DB harness prerequisite check: neither Docker/Podman nor a listening local Postgres at 127.0.0.1:54329/5432 is available, so `npm run db:verify` cannot run here; the harness is explicitly destructive to its named local database and was not started.
- Fresh read-only Supabase review found one branch named `pasihai-staging-dec-2026`, but it is marked `is_default=true`, non-persistent/no-data, and `get_branch` resolves to the same production project ref/DB host. This is **not an isolated staging project**, so no migration or write test is safe. The migration catalog lists 001–038 (with gaps) plus three timestamped 2026-11-26 migrations; 081/082 and their required live RPCs remain absent. Realtime service still reports `ACTIVE_HEALTHY` while metadata says both DB and replication disconnected. No hosted writes were made.
- A read-only auth-configuration response unexpectedly included a populated provider credential field. Its value was not copied into any workspace file, used, or repeated here; no credential/config changes were made. Owner should review the provider credential and rotate it if it is active.
- `npm run test:two-account-live` remains blocked by missing authorized account credentials; physical-device and Android APK verification remain blocked by the missing SDK/ADB and timed-out Gradle configuration. No test account, signing key, staging resource, migration, or hosted data was created.
- Current uncommitted change set is limited to the smoke expectation and the live offers-availability handling/tests. Continue to run `git diff --check`, build, and focused tests, then commit locally; no remote push.
- The repository/UI audit also found `GroupGovernance` destructured `{data,error,loading,reload}` from `useAsyncData`, whose actual contract returns only `data`. Opening the group-governance panel therefore crashed at render. Replaced the mismatched hook use with explicit effect/state/error handling, added a visible retryable error state, and added an SSR smoke regression. The full smoke suite now passes **787/787**; the live-read contract passes **42** source checks, and production build succeeds.

## Continued work after `fbd033d` (2026-12-09 local)

- The initial uncommitted Gundua loading/error fix was verified. Added shared `useAsyncResult` hook and applied explicit loading/failure/retry states to Spaces listings, individual spaces, and channels; errors are no longer silently presented as empty results. Space/channel action failures now use the existing error toast instead of leaving unhandled promise rejections.
- Audited offline-resource save semantics before changing live behavior: mock `spacesRepository.saveResource()` delegates to `systemRepository.saveOffline()`, which only toggles an in-memory mock flag. The live `supabaseSystemRepository.getOfflineables()` and `.saveOffline()` are both stubs returning `[]`; no persisted device-side download/save implementation or live resource schema was found. Therefore there is no supported live save contract to invoke. `supabaseSpacesRepository.saveResource()` now fails explicitly with `FEATURE_UNAVAILABLE` rather than returning `[]` and allowing the UI to claim success. Live resource listing also now carries an explicit `unavailable` state, distinct from a confirmed empty list; Spaces and Channel screens show that distinction. No Supabase write or production change occurred.
- Verification after these changes: live-read source contract **55 checks passed**; smoke **788/788**; production build passed; repository coverage **240 called methods / 0 missing live implementations**; `git diff --check` passed. Additional contracts passed: Supabase configuration **19/19**, profile **15 assertions**, notifications **15/15**, poll persistence **9 checks**, and Wi-Fi Direct fail-closed **8 assertions**. The build continues to emit existing mixed-import and >500 kB chunk warnings.
- Mock browser-only checks against a built mock bundle: `test:ui-navigation` passed five main tabs at mobile and desktop (the initial cold-preview attempt timed out before hydration, then the rerun passed); direct chat passed **20/20** on mobile/desktop; profile UI passed at 390×844. These are layout/navigation/mock checks only, not hosted or cross-account evidence. The chat test refreshed tracked screenshots `docs/shots/chat-direct-d1280.png` and `docs/shots/chat-direct-m390.png`; preserve those files and do not include them in the implementation commit unless intentionally reviewed.
- Hosted, cross-account, Realtime, Android, and physical-device evidence remains unchanged and blocked as documented above. No production migration, account, or data was created or modified.

## Offline resource / Realtime continuation verification (2026-12-09)

- Added an IndexedDB-backed device-download repository and wired Save Offline, Spaces resources, download retrieval/removal, and storage status to it. Device copies carry `origin: 'device'` and explicitly do not create server bookmarks; existing server-save status is reported independently. Known browser quota insufficiency is now checked against `navigator.storage.estimate()` before persistence and surfaced as an error, while unavailable quota estimates remain best-effort and browser-managed.
- Persistence harness covers retry after HTTP failure, no false record on failure, content-type/source/size safety, known quota exhaustion, IndexedDB close/reopen with original Blob bytes, retrieval/removal, and no network request when IndexedDB is absent. It passed using fake-indexeddb and mocked fetch; this is **not** actual network/device durability evidence. Browser persistent-storage permission was not exercised in a real browser.
- Latest checks after the final code edits: offline persistence suite passed; live-read source contract **65 checks** (no hosted request); live-update controller **19/19** (injected doubles); mock/in-process smoke **790/790**; repository method coverage **241 called / 0 without live implementation**; `git diff --check` passed; production build succeeded.
- Production build still reports mixed static/dynamic imports for shared modules (including Supabase client, local DB, outbox, private-channel policy/runtime, repository registry, and sync engine) and a ~2,038 kB minified main JS chunk. The Spaces deep-link service import was made static; other warning-producing mixed imports remain. No route-splitting/manual-chunk changes were made because those require separate runtime regression validation.
- Two-account test syntax was checked and its no-credentials guard was exercised; it correctly stopped before any network request. No authorized credentials were provided. Cross-account RLS and hosted Realtime event delivery remain unverified.
- Realtime remediation SQL and runbook are review-only; no migration, publication membership, project setting, or production data was changed. Existing hosted finding: publication has no table memberships; the proposed additive SQL is not applied and cannot itself prove/restore worker replication health.
- Port 5173 remains listening on `0.0.0.0`. At that earlier checkpoint Android SDK/ADB were absent; they have since been installed, and the latest Gradle diagnosis/build attempt is recorded below. No APK/device test had yet succeeded. This work was committed locally as `37161a5` (offline persistence) and `363114a` (Realtime binding/remediation); no remote push was attempted.

## Continuous implementation phase (2026-12-09)

### Real-browser offline download

- Added repeatable `npm run test:offline-resource-browser` using Playwright Chromium with a fresh temporary persistent browser profile. It makes a real HTTPS GET for a public plain-text file from `raw.githubusercontent.com` (2,357 bytes), saves it through the actual offline repository into browser IndexedDB, closes Chromium, restarts Chromium using the same profile, retrieves exact bytes, disables Chromium networking, creates a Blob URL from the persisted file, and verifies the text document renders. Browser test: **7 checks passed**. This is actual desktop Chromium evidence, not Android/device evidence.
- Browser test also aborts a real browser request before a complete response, verifies no record remains, retries the real network fetch successfully, exercises repository deletion, and exercises the quota rejection with a deliberately overridden `navigator.storage.estimate()` value. The quota case is a deterministic browser-branch test, **not actual physical quota exhaustion**; the request-abort case fails before a complete response, not an observed mid-body transfer. Chromium's persistent-storage permission was reported **false**; ordinary IndexedDB survived the close/reopen test, but eviction protection is not demonstrated.

### Realtime refresh (read-only; no production change)

- Fresh checks: `supabase_realtime` exists, enables INSERT/UPDATE/DELETE/TRUNCATE but contains **zero tables**. PostgreSQL reports `wal_level=logical`, `max_replication_slots=5`, `max_wal_senders=5`, but 0 active replication connections and 0 replication slots. Service health says `ACTIVE_HEALTHY` while Realtime metadata still says `db_connected=false`, `replication_connected=false`. This proves missing publication membership and a separate connection-health issue; the available connector does not expose managed-worker logs/configuration, so the disconnect's root cause is unknown. Do not infer or alter credentials/managed settings.
- Hosted `chat_messages` has RLS and replica identity DEFAULT; `notifications` has RLS + FORCE RLS and replica identity DEFAULT; `message_reactions` is absent. Hosted migration history lacks local 062/065, so no sequence rollout is safe to improvise. Updated `docs/REALTIME_PUBLICATION_REMEDIATION.md` with dependencies and a staging-first reversible plan; still review-only. No SQL/write/migration/publication setting was executed.

### Android toolchain and build attempt

- Installed official Android command-line tools, Platform 35, Build Tools 35.0.1 and 34.0.0 (34 was automatically requested by Gradle), Platform Tools 37.0.3 (`adb` now exists), and a checksum-verified Temurin JDK 21.0.13.1 at `/home/user/tools/temurin-21`. Gradle wrapper is 8.11.1, AGP is 8.7.2. SDK XML v4 vs older AGP parser warning remains; the project also emits existing `flatDir` warnings. No signing key was created.
- First online assembly reached task dependency calculation but failed because the environment's Java 21 installation was JRE-only (`JAVA_COMPILER` missing). After obtaining a full JDK, offline Gradle correctly identified uncached Google Play Services/AndroidX AARs; online assembly fetched dependencies and progressed through manifest/resource tasks to `:capacitor-android:compileDebugJavaWithJavac`. That run then stalled for many minutes in Android Gradle's `JdkImageTransformDelegate`/`ZipWriter.transferFrom` processing and was stopped. A further retry using a local `/tmp` JDK reached the same task and was stopped after long no-progress intervals. **No APK was generated; this is an inconclusive filesystem/transform stall, not a source compile failure.** `adb` availability is not a device test; no physical device is attached or verified.

### Build splitting and UI checks

- Converted secondary route pages, wizards, and panel bundles to React lazy chunks with loading UI and a recoverable error boundary. Removed an unused entrypoint import and deferred sync-engine loading. Latest production build passed. Main JS changed from **2,037.86 kB minified / 556.96 kB gzip** to **1,105.40 kB / 320.07 kB gzip** (about 46% smaller minified). Route chunks observed: Chat 48.45 kB, Gundua 38.57 kB, Spaces 158.16 kB, CreatorStudio 223.28 kB; panels/wizards split into separate chunks. A >500 kB chunk warning and mixed static/dynamic warnings remain; static imports inside page/service graphs (Supabase client, local DB, outbox, repositories, policy, service modules) still share those modules. No manual chunking was applied.
- Updated the mock-only navigation test to check lazy chunk error/retry on both Vite source-module URLs and hashed production chunks; it blocks service workers so Playwright can deterministically intercept the failed request. Initial Vite-dev runs still timed out waiting for hydration. A later diagnostic logged many individual Vite source-module requests, with no browser console/page errors, while `.psh-nav__btn` never appeared within 45 seconds; `curl` for the same App and Gundua service modules returned HTTP 200 in 8–10 ms. Replacing Chromium with a local `/tmp` browser copy and using fresh `/tmp` profiles did not cure the dev-mode hydration delay. Therefore this is not attributed to a stale profile or a proven single Chromium filesystem defect. A production mock build served entirely from `/tmp` avoids the Vite source-module path and passes full navigation; dev-mode navigation remains an open issue. Smoke rerun passed **790/790**.
- Extended `scripts/test-two-account-live.mjs` with read-only own-post, conversation/group-role/permissions, and member-message RLS reads plus cross-account private-conversation and optional private-post visibility checks. `node --check` passed. Test did not run with authorized credentials; no account login or hosted row request was made.

- No Supabase production write, migration, project setting change, account creation, or test-data creation occurred. No remote Git push. Accepted commits remain intact; the two modified chat screenshots remain preserved. Current implementation edits are uncommitted pending focused test reruns. Vite on ports `5173` and `5174` remains required and was not stopped.

## Follow-up verification and blocker diagnosis (2026-12-09 local)

### Browser/UI results

- Built a mock-mode production bundle to `/tmp/pasihai-mock-dist` and served it from a temporary static server on port 5175. Tests used fresh Playwright contexts under `/tmp` (not a shared persistent user profile). Five main tabs and nested Community → Groups navigation passed at mobile 390×844 and desktop 1440×900; the one-shot Chat chunk failure and full-reload retry passed after service workers were blocked. This is mock-only UI evidence, not hosted/backend evidence. The temporary port-5175 server was stopped after testing.
- Existing direct-chat UI check passed **20/20** across mobile/desktop, including actual mock text send and no fabricated delivery/read indicators. Its screenshots were directed to `/tmp/pw-test`; neither tracked chat screenshot was overwritten. Profile UI passed after `scripts/test-profile-ui.mjs` was updated to wait for its lazily loaded mock provenance marker before starting the edit flow.
- Dev-mode navigation on 5174 remains unverified/failed: after the same 45-second selector timeout, Vite source endpoints themselves answered quickly via curl. A clean browser profile/local Chromium binary alone did not resolve it; static production assets from `/tmp` did. Keep distinguishing this harness/dev-server limitation from the passing production mock UI checks.

### Android stall diagnosis and retry

- On the Temurin JDK located on the shared workspace mount, a captured `SIGQUIT` dump of `GradleWrapperMain --version` showed the main thread inside Java security provider initialization (`sun.security.provider.Sun.<init>` → `ProviderConfig.getProvider` → `MessageDigest.getInstance` → `GradleWrapperMain.main`). A separate captured wrapper dump was in `SecureRandom.engineSetSeed`. `JAVA_TOOL_OPTIONS=-Djava.security.egd=file:/dev/urandom` alone did not remove the JDK-on-mount stall (kernel entropy_avail was 256/256). A full Temurin JDK copy at `/tmp/temurin-21-local` made `bash ./gradlew --version` return successfully in about 1.9 seconds; this isolates one contributor to Java file access on the shared mount.
- Repeated Gradle build with that local JDK and a `/tmp` Gradle home successfully launched the daemon, but the last client/daemon log stopped after `Using 1 worker leases`, Java metadata, and `File system watching is active`; no `> Task` line followed. `--no-watch-fs` retry did not produce task output either. At one observation the wrapper used ~105 MiB RSS, daemon ~172 MiB RSS, host had ~54 MiB available and no swap. These attempts did **not** reach the Java compile task, so they do not explain the earlier `:capacitor-android:compileDebugJavaWithJavac`/JdkImageTransform stall.
- A local-build isolation attempt copied the 14 MiB Android project and Capacitor Android module to `/tmp`; copying Android Platform 35 from the shared SDK blocked in kernel `folio_wait_bit_common` while reading `data/res/drawable-land-ldpi/jog_tab_right_normal.png` (2,816 bytes), after 59 MiB of the 112 MiB platform copy. The copy and a `sdkmanager --sdk_root=/tmp/android-sdk-fresh 'platforms;android-35'` attempt were stopped without a complete local platform; `/tmp/android-sdk/platforms/android-35` is partial and must not be used as a valid SDK. No APK is confirmed; `adb devices -l` lists no attached devices.
- Preserved diagnostic logs include `/tmp/pasihai-gradle-assemble.log`, `/tmp/pasihai-gradle-local.log`, `/tmp/pasihai-gradle-fixed.log`, `/tmp/pasihai-gradle-single-jvm.log`, `/tmp/pasihai-gradle-version.log`, `/tmp/pasihai-gradle-local-jdk.log`, and `/tmp/pasihai-gradle-no-watch.log`. These are sandbox-local diagnostics, not committed deliverables.

### Verified checklist at this checkpoint

- [x] Production mock build after lazy-splitting; smoke **790/790**.
- [x] Browser mock UI: five main tabs + nested Groups, mobile/desktop; direct chat **20/20**; profile flow passes.
- [x] Inspect uncommitted source/test diffs; JavaScript syntax and `git diff --check` pass.
- [ ] Fix/verify Vite-dev browser navigation; static production test is a workaround only.
- [ ] Generate and verify an APK; Gradle remains blocked before tasks in the local retry; no APK/physical-device evidence.
- [ ] Hosted two-account tests; no authorized existing account credentials supplied.
- [ ] Realtime remediation; review-only pending explicit production authorization.
- [ ] Commit safe changes; preserve existing accepted commits and both modified screenshots; no push/force-push.

No secrets were logged or exposed. Production Supabase configuration, migrations and data remain unchanged. Vite 5173 and mock Vite 5174 remain required and running.

## Read-only Supabase follow-up (2026-12-09)

- Requeried `supabase_realtime` using SELECT-only connector SQL: publication flags INSERT/UPDATE/DELETE/TRUNCATE are all enabled; publication membership is empty. PostgreSQL reports `wal_level=logical`, `max_replication_slots=5`, `max_wal_senders=5`, zero `pg_stat_replication` connections, zero logical slots and zero active logical slots.
- Supabase health reports DB and Realtime `ACTIVE_HEALTHY`, but Realtime details continue to report `db_connected=false` and `replication_connected=false` (cluster `us-east-1`). This is not evidence of working subscriptions. No credentials/secrets were queried and no project changes were made.
- Enriched `docs/REALTIME_PUBLICATION_REMEDIATION.md` with this second read-only snapshot and the pre-existing two-account test coverage description. Two-account checks are still blocked on authorized existing credentials.

## Local resource / verification status (2026-12-09)

- Confirmed Vite listeners remain up on `0.0.0.0:5173` (PID 6622) and `0.0.0.0:5174` (PID 57086). Did not stop or restart them.
- One repository `git status --short` completed and showed modified source/config/test scripts, the two required modified screenshots, the two verification documents, and an untracked offline browser test. A subsequent combined status/diff/log verification timed out while waiting on repository I/O; do not assume `git diff --check`, tests, or a commit completed. Git status itself was confirmed to hang in `request_wait_answer`; no write operation or commit was attempted after that. Host memory was critically constrained at the time (about 23 MiB available), with swap disabled.
- Recovery recheck: repository Git status now returns in under a second; the recorded stale `git status` PID 78419 is no longer present. Do not infer that the attempted signal fixed the underlying mount contention. Disk has 17 GiB free; load was 12–22.3 and memory availability varied from 23 MiB to 111 MiB during checks, with swap disabled. A JuiceFS mount process was observed using about 505 MiB RSS and high CPU; this is workspace infrastructure, not an identified orphan, and was left alone.
- Kept Vite listeners 5173 (PID 6622) and 5174 (PID 57086) running. JavaScript syntax checks on the four changed browser/live scripts pass; `git diff --check` passes. Fresh `npm run smoke` passed 790/790; offline resource persistence, notification (15/15), live read-error source contract (65), profile contract (15), poll-live contract (9), and Wi-Fi Direct fail-closed (8) all pass.
- Retried dev-mode navigation once in a single isolated Playwright Chromium run against mock Vite 5174: failed after 45 seconds waiting for the first visible `.psh-nav__btn` (test exit 1). A following single-browser diagnostic itself timed out at 45 seconds. Its orphaned Chromium process group was observed in `folio_wait_bit_common`; sent SIGTERM only to that confirmed orphan group, and subsequent process checks found no Chromium/Playwright or Gradle/sdkmanager process. Do not call this a Chromium root-cause finding; browser navigation remains unresolved and no additional browser run is safe while available memory is this low. Prior static-production mock checks and results remain a separate earlier checkpoint.
- Android metadata checks find nonempty Platform 35 `android.jar` (27,092,450 bytes), Build Tools 35.0.1 `aapt2` (6,299,424 bytes), `adb` (11,114,880 bytes), and Temurin `javac` (12,424 bytes). `adb devices -l` starts its daemon and lists no devices; expected debug APK path `/home/user/pasihai/android/app/build/outputs/apk/debug/app-debug.apk` is absent/empty. No build was retried because system memory remains constrained; the prior partial `/tmp` SDK copy is still not trusted. No new commit or remote push.

## Publish-preparation verification (2026-12-11, Windows)

- Git `main` and fetched `origin/main` both remained at `5f96e25` before local commits. The separately named verified backup path was not mounted in this Windows workspace; the baseline commit and intact worktree were used without reset/clean operations.
- Local checks passed: offline browser target safety (17 assertions), offline-resource persistence, live repository error-propagation contract (65 checks), live-updates controller (19/19), notification contract (11/11), and smoke suite (790/790).
- `npm run build` passed with 421 modules transformed. Lazy page chunks were emitted, but the actual entry bundle was **1,103.27 kB minified / 319.40 kB gzip** and Vite reported the >500 kB chunk warning plus mixed static/dynamic-import warnings. This Windows build did **not** reproduce the earlier 288.11 kB entry measurement recorded above; treat that earlier measurement as a separate checkpoint, not current build evidence.
- `test:profile-ui` was blocked before browser startup because `PASIHAI_UI_TEST_URL` was not configured to an explicitly mock-mode app. The real-network offline-browser test and authorized two-account test were not run. No hosted credentials, Supabase writes, migration applications, deployments, or Android device tests were used.

## Contract-hardening continuation (2026-12-12 → 2026-12-13, Windows)

Local/source work only. No hosted Supabase request, migration application, deployment, account creation, commit or push was performed. These are source contracts and local test runs, not proof of hosted behaviour.

### Service/UI ↔ live repository contract fixes

- Private-channel media/publishing (`supabaseContentRepository.js`): list reads (`getGlobalMedia`, `getMediaRequest`, `getPublishing`) now propagate RPC failures through a `rpcFailure` helper instead of returning empty/null defaults; `requestMediaDistribution` and `setGlobalMedia` fail closed with `LIVE_NOT_IMPLEMENTED` because migrations 074/075 persist no request/feature state; `setPublishing` propagates errors and requires `ok`. `CommunitySettings.jsx` now toasts real failures for publishing, media-approval and distribution-request actions.
- Community governance (`supabaseSpacesRepository.js`):
  - `reviewJoinRequest` resolves `'approved' | 'rejected'` explicitly. Previously `'rejected'` was truthy and **approved** the member.
  - `resolveDispute` maps `'resolved' | 'dismissed'` to the RPC's `'uphold' | 'dismiss'`, rejects invalid statuses and returns the mock-contract shape.
  - `logAudit` accepts the service/mock call `(spaceId, action, detail)`; it also reports `logged: false` because the 076 RPC stores no audit row.
  - `setEmergency` accepts the UI patch object, derives the single RPC boolean from `lockdown`/`postingPaused`, fails `announcement-unsupported` instead of pretending to save, and the service writes the same snapshot into the community config the Home/Manage UI reads.
  - List RPCs return `{ ok, <key>: [...] }`; `listAudit`, `listChannelBlocks`, `listChannelFollowers`, `listCommunityVersions`, `listDisputes` and `listFeaturedPosts` now extract the array (`rpcList`) instead of returning the wrapper (which crashed `.map/.length`).
  - Write RPCs returning `{ ok }` now map to the `{ changed, ... }` shapes the service/UI check: `setEngagement`, `setTeamPermissions`, `setTeamRole` (row-confirmed), `transferOwnership`, `updateCommunityIdentity` (purpose/tagline → description), `saveCommunityDraft` (`saved`), `publishCommunityConfig`/`restoreCommunityVersion` (`changed` + read-back version), `clearCommunityDraft` (`cleared`), `fileDispute` (`filed` + id). `setFeaturedPost` fails closed (placeholder RPC); `setSpaceRules`/`setFeaturedGroup` merge `private_config` instead of replacing it.
- Learning hub: `ChannelLearning` now receives the channel id from `ChannelPage`, `spacesService.getChannelLearning(spaceId)` passes it to live `getLearning`, which sends `p_space`, extracts `data.learning`, maps DB fields to the UI contract and fails explicitly without a channel id. The component uses `useAsyncResult` with an error state and retry.
- `getChannelLearning` still normalizes live `{ items }` and mock arrays before `.map`.

### Code-review triage (diff review, medium effort)

Fixed confirmed findings:

- Live poll voting called `vote_on_poll`, which exists only in `supabase/fixes/poll_vote_atomic_PROPOSED.sql` (not in `supabase/migrations`). A missing RPC is now reported as an explicit unavailable error; other failures still propagate.
- `addPost` poll+file guard was unreachable because the file branch overwrote `kind`; the conflict is now rejected before the media kind is applied.
- Mock `votePoll` now increments/decrements option counts and total, so a mock vote no longer visibly reverts after refresh.
- `Gundua` follow/unfollow errors are caught and toasted instead of producing an unhandled rejection.
- `multiPeerRelay`'s "no next hop" store now passes `fromNodeId`, so authenticated messages are not discarded as `untrusted_sender` on retry.
- `findUserByUsername` and `searchUsers` queried a non-existent `profiles.handle` column; both now use `username` and build `@username` handles. `updateProfile` no longer writes the undeployed `profiles.location` column (the UI already disables location in live mode); the review-only proposal remains in `supabase/fixes/`.
- Chat search tracks a request sequence so a slower earlier response cannot overwrite a newer query.
- `getFriends` keeps a placeholder entry when a counterpart profile is hidden/deleted instead of silently dropping the friendship.

### Tests added/extended (source contracts; no backend request)

- `test:private-media-contract` (17 checks) — new.
- `test:space-governance-contract` (53 checks) — new.
- `test:identity-search-contract` (17 checks) — extended: no `handle` column, mention search by username, no `location` write, friend fallback.
- `test:poll-live-contract` (25 checks) — extended: missing-RPC handling, no null success, poll+file rejection, mock count adjustment.
- `test:profile-live-contract` (16 checks) — updated: location is not written before the proposed column is deployed.

### Verification at this checkpoint

- Focused contract batch: 24 suites pass (config 18, auth 24, profile 16, poll 25, space-requests 10, space-audit 5, private-media 17, space-governance 53, live-session 10, home-search 13, content-action 7, identity-search 17, chat-search 9, feed-preferences 5, native-transport 25, offline-desired-state, sync-auth 4, sync-priority 3, offline-engine-status, notification 11/11, live-read-error 65, live-updates, offline-resource-persistence, offline-browser-target 17).
- Live-method coverage: 239 app-invoked methods, 0 without a live implementation (static).
- Smoke: 790/790. Production build: success (known >500 kB chunk warning).
- No APK/device run, no hosted two-account run, no Realtime delivery test was performed in this pass.
