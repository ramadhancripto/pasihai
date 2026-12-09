# PasiHai — Full Real System Implementation Report

- **Branch:** `work/pasihai-real-system-completion`. It is pushed to `origin` and was never force-pushed.
- **Date:** 2026-12-09.
- **`main`:** not modified. No branches were deleted.
- **Scope:** this report says only what was verified. Every feature below has one of three statuses:
  - **Implemented + tested.** The test type is stated (mock, local, hosted or device).
  - **Implemented, not device-tested.**
  - **Blocked.** The blocker is stated.

---

## 1. Summary

| Area | Status |
|---|---|
| Git preservation | ✅ Done. All in-progress work was committed and pushed (8f139a8). |
| Web build (`npm run build`) | ✅ Passes. Warning: the main chunk is about 2.0 MB. |
| Smoke suite (`npm run smoke`) | ✅ 786/786. **Mock mode** (`.env.smoke`). |
| Fake-success removal in UI | ✅ Done for chat, contacts, repost and events (5be3d3a). |
| Offline engine and routing fixes | ✅ Implemented. Checked with a local Node run. **Not device-tested.** |
| Consented internet relay (client + edge function + migration 078) | ⚠️ Implemented. **Not deployed to hosted. No relay server exists.** |
| Wi-Fi Direct native plugin | ⚠️ Path traversal fixed. **Not device-tested.** |
| Bluetooth native plugin | ⛔ **Not functional for P2P messaging.** There is no GATT server (see §5). |
| Search filter injection | ✅ Fixed (1c8bcaf). |
| Debug APK | ✅ Built locally. **Not installed on any device.** |
| Signed release APK | ⛔ Blocked. No signing credentials exist. |
| Hosted Supabase schema | ⛔ Not changed. Migrations 055–080 are unapplied (see §4). |

Nothing in this branch has been tested on a physical Android device. These features are **not** reported as functional:
- Bluetooth
- Wi-Fi Direct
- multi-peer communication
- background delivery

---

## 2. Commits on this branch (oldest first)

| Commit | Description |
|---|---|
| `8f139a8` | chore: preserve in-progress PasiHai work before system completion |
| `ae9a328` | Merge origin/main (PR #2, Netlify build fixes) into the work branch |
| `5173b48` | test: run the smoke suite in deterministic mock mode via `.env.smoke` |
| `5be3d3a` | fix(ui): remove fake success paths; chat, contacts, repost and events now show real errors |
| `790fdad` | fix(relay): real consented internet relay transport and a hardened quota backend |
| `b571cd8` | fix(engine): routing availability, consent-only relay, Wi-Fi Direct path sanitization, manifest permissions |
| `1c8bcaf` | fix(security): sanitize PostgREST `.or()` search terms; add DO-NOT-RUN headers to unsafe RLS scripts; dedupe `utils/index.js` |

**Opening a PR:** `gh` is not installed on this machine, so no PR was opened. To open one:
1. Go to `https://github.com/ramadhancripto/pasihai/compare/main...work/pasihai-real-system-completion`.
2. Alternatively, install GitHub CLI and run `gh auth login` in your own terminal. Do not paste tokens into chat.

---

## 3. What was changed, and why

### 3.1 UI: real errors instead of fake success (5be3d3a)
- **Pattern used everywhere:**
  1. Perform the real repository write.
  2. Check `error`, and throw if it is set.
  3. Show a success toast only after the write really succeeded.
- **Missing backends:** where no backend exists, the code throws a `NOT_IMPLEMENTED` error instead of pretending to succeed.
- **`data || { ok: true }` patterns:**
  - They were audited in every repository.
  - Each one follows `if (error) throw error` and belongs to a void RPC, so they are legitimate. No change was needed.
- **Repository proxy (`src/data/repositories/index.js`):**
  - It selects mock or live mode explicitly and has **no silent fallback** to mock data.
  - `.env.local` means live. `.env.smoke` means mock, and it is used only by the smoke runner.

### 3.2 Offline engine and routing (b571cd8)
- **`routingEngine.js`:**
  - `selectRoute` always returned "No available transport". Two causes:
    - Nobody ever updated the `transportAvailability` flags.
    - The keys did not match (`wifiDirect` vs `wifi_direct`).
  - Availability now comes from each transport's own `isAvailable()` predicate. The flag is a fallback only. The keys are normalized.
- **`offlineEngine.js`:**
  - `sendMessage` used `this.routing`, which is undefined, so every send threw a TypeError. It now uses `this.components.routing`.
  - The internet route called `sendViaInternet`, which did not exist. That method now throws a clear `NOT_IMPLEMENTED` error. Online messages go through the Supabase chat repository.
- **`multiPeerRelay.js`:** `start()` no longer turns relaying on silently. Relaying now requires explicit consent through `setRelayEnabled(true)`.
- **Local verification:** a Node run confirmed three things.
  - With no transports available, it returns "No available transport".
  - With the Wi-Fi Direct predicate true, it selects `wifi_direct`.
  - With the relay flag set, relay appears as a fallback.
- **Known minor issue (not fixed):** `offlineEngine.initialize()` calls `relay.initialize()` twice.

### 3.3 Consented internet relay (790fdad)
- **`src/utils/internetRelayTransport.js`:**
  - It is a real WebSocket transport. It reads its URL from `VITE_RELAY_URL`.
  - If the URL is missing, it throws `NOT_CONFIGURED`. It never fakes delivery.
- **`supabase/functions/relay-quota/index.ts`:**
  - It is a Deno edge function that keeps quota accounting on the server.
  - It uses the service role only inside the function, never in the client.
- **`supabase/migrations/078_relay_quota_system.sql`:** adds the quota tables and `set_relay_consent`.
- **Status:**
  - ⚠️ 078 and `relay-quota` are **not deployed** to hosted Supabase.
  - ⛔ **No relay server exists.** No WebSocket relay service is deployed anywhere, so this transport cannot deliver until one is built and `VITE_RELAY_URL` is set.
- **There are two separate relay quota systems.** They should be merged in a later step:
  1. **UI path:** `mb_balances` plus the `relay_message` RPC, with consent stored in localStorage.
  2. **078 path:** the `relay-quota` edge function plus the `set_relay_consent` RPC, used by the WebSocket transport.

### 3.4 Android native plugins
- **Plugin registration:** `MainActivity.java` registers all three plugins: Bluetooth, Wi-Fi Direct and Security.
  - **Correction:** an earlier audit note said `registerPlugin` was missing. That was wrong.
- **`PasihaiWifiDirectPlugin.java` (b571cd8):**
  - Received file names are now sanitized.
  - Transfer IDs must match `[A-Za-z0-9_-]{1,128}`.
  - Output paths are canonicalized and confined to `filesDir`.
  - If `renameTo` fails, the plugin emits `wifiDirectFileError` instead of reporting success.
- **`AndroidManifest.xml`:**
  - Added permissions:
    - `ACCESS_NETWORK_STATE`
    - Bluetooth: legacy permissions up to API 30, plus `SCAN`, `CONNECT` and `ADVERTISE`
    - Wi-Fi state permissions and `NEARBY_WIFI_DEVICES`
    - Fine and coarse location
  - Added `uses-feature` entries, each `required="false"`, so the app still installs on devices without this hardware.

### 3.5 Search filter injection (1c8bcaf)
- **The problem:** three search functions put raw user text inside `.or(...ilike...)`:
  - `supabaseChatRepository.search`
  - `supabaseGunduaRepository.search`
  - `supabaseIdentityRepository.searchUsers`

  A comma or parenthesis in that text could add extra PostgREST filters.
- **The fix:**
  - The new `src/data/repositories/postgrestFilter.js` exports `sanitizeOrFilterTerm`.
  - It strips `, ( ) % * \ " :`, collapses whitespace and caps the length at 64.
  - Example: `x),(role.eq.admin` becomes `x role.eq.admin`.
- **Already safe:** the digits-only phone search (`supabaseChatRepository.js`, around line 1410) only ever receives digits.

### 3.6 Unsafe SQL scripts flagged (1c8bcaf)
- **Header added:** these scripts now start with a "USIENDESHE / DO NOT RUN — weakens RLS" header:
  - `FIX_ALL_RLS.sql`, `FIX_CHAT_CONVERSATIONS_RLS.sql` and `FIX-CHAT-RLS.sql`, both the root copies and the `supabase/fixes/` copies
  - `supabase/fixes/028_relay_system_original_review.sql`
- **Not deleted:** the files are kept for history.

---

## 4. Supabase backend audit (hosted project `lbcpacijbiukqcpkfktp`)

No migration was run against hosted. No production data was changed. RLS was not weakened anywhere.

### HIGH
1. **Schema drift:**
   - The hosted database appears to be at about migrations 031–038.
   - Repo migrations **055–080 are unapplied**. This includes 078 (relay quota), 079 (community governance authorization) and 080 (live RPC contract).
   - 079 and 080 are now committed to the repo.
   - Apply them only after reviewing them in order against a staging copy. Never replay blindly.
2. **Anon access to SECURITY DEFINER functions:**
   - The `anon` role can execute 41 SECURITY DEFINER functions.
   - Revoke `EXECUTE` from `anon` (and `PUBLIC`) where the function is not intentionally public.
3. **Notifications:** clients can insert notifications directly. Restrict inserts to server-side or definer RPCs.
4. **Unsafe RLS scripts:** these are the scripts in §3.6. Never run them.
5. **Proposed fix 082:**
   - The `private_channel_guard_member` trigger in `supabase/fixes/082_hosted_interactions_DEPLOYMENT_PROPOSED.sql` blocks the channel **owner's** own insert.
   - Fix this before deploying 082.

### MEDIUM
- **Proposed deployment fixes:** `supabase/fixes/081/082/083_*_DEPLOYMENT_PROPOSED.sql` exist but have not been applied.
- **`message_reactions`:** the table is missing on hosted.
- **Migration numbering:** the sequence has gaps.

### LOW
- **Realtime:** publication and subscription behavior is unverified against hosted.
- **Service-role key (verified):** no service-role key appears in `src/`, `dist/` or the APK.
  - The bundle contains only the public Supabase URL and anon key.
  - Strings like `service_role` and `sb_secret_` in the bundle come from the env validator. That code *rejects* such keys; they are not leaked keys.

---

## 5. Communication engine: feature status

The required priority order is: internet server → consented internet relay → Wi-Fi Direct → Bluetooth.

| Feature | Status | Notes |
|---|---|---|
| Internet (Supabase chat, Realtime) | Implemented. Tested in **mock** mode (smoke suite). | Live hosted behavior depends on the migrations in §4. |
| Routing engine (priority and availability) | Implemented. **Local** Node check. | Not device-tested. |
| Consented internet relay (WebSocket) | Implemented. **Blocked.** | No relay server exists. 078 and `relay-quota` are not deployed. |
| Wi-Fi Direct (Android plugin) | Implemented, **not device-tested**. | The plugin compiles and is registered. Path traversal is hardened. |
| Wi-Fi Direct (web build) | ⛔ **Not real.** | The web Wi-Fi Direct transport is a simulation. Browsers cannot do Wi-Fi Direct. |
| Bluetooth (Android plugin) | ⛔ **Incomplete.** | Scan and connect exist, but there is **no GATT server**, so one device cannot receive from another. |
| JS ↔ native event wiring | ⛔ **Mismatch.** | The event names the JS transports listen for do not match the names the plugins emit through `notifyListeners`. They must be aligned before any device test. |
| Multi-peer relay / mesh | Implemented, **not device-tested**. | Now requires consent (b571cd8). |
| Background delivery | ⛔ **Not implemented.** | There is no foreground service or WorkManager job. |
| End-to-end crypto | Not claimed. | Nothing here is reported as E2E encrypted. |

---

## 6. Android APK

| Item | Value |
|---|---|
| Type | **Debug** APK. A release build is blocked because no keystore or signing credentials exist. |
| Path | `android/app/build/outputs/apk/debug/app-debug.apk` (not committed) |
| Size | 10,041,365 bytes |
| Package | `com.pasihai.app` |
| Version | versionCode 1, versionName 1.0 |
| SDK | minSdk 23, targetSdk 35 |
| Permissions | All permissions from §3.4, plus `USE_BIOMETRIC` and `USE_FINGERPRINT` (security plugin) |
| Secrets in APK | None. Only the public Supabase URL and anon key are present. |
| Device testing | **None.** `adb` is not installed and no device was connected. |

**Rebuild in PowerShell:**
```powershell
$env:JAVA_HOME = 'C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot'
npm run build
npx cap sync android
cd android; .\gradlew.bat assembleDebug
```

**For a signed release build:**
1. Create a keystore **outside the repo**.
2. Reference it from `android/keystore.properties` or from environment variables. Both are already gitignored.
3. Run `gradlew assembleRelease`.
4. Never commit the keystore or its passwords.

---

## 7. Test classification

| Test | Type | Result |
|---|---|---|
| `npm run smoke` | **Mock** (`.env.smoke` forces mock repositories) | 786/786 passed |
| `npm run build` | **Local** | Passes, with a chunk-size warning |
| Routing engine check | **Local** (Node) | Passes |
| `sanitizeOrFilterTerm` check | **Local** (Node) | Passes |
| `gradlew assembleDebug` and `aapt` manifest dump | **Local** | Passes |
| Hosted Supabase E2E | **Not run** | The hosted schema is behind the repo (§4). Writing to production was not authorized. |
| Device tests (Bluetooth, Wi-Fi Direct, relay, background) | **Not run** | No device and no `adb` |
| Browser E2E (Playwright) | **Not run** | Playwright browsers are not installed |

---

## 8. Environment limits encountered

- **Missing tools:** `gh`, `psql`, `docker`, `adb` and the Playwright browsers. None was installed, because the mission rules require asking before major dependency installs.
- **No Android device** was available.
- **No signing credentials** were available.

---

## 9. Left untouched on purpose

- **Stray untracked files in the repo root and `android/`:**
  - `-files package-lock.json`
  - `android/connect(connectedPeer.deviceAddress)`
  - `android/reconnectToPeer(peerAddress)`
  - `tatus -sb`
  - `t\357\200\272config`
  - `{`

  They look like accidental output from mistyped shell commands. They were not deleted (no destructive changes without approval). Review them and remove them yourself.
- **Backups in `src/utils/`:**
  - `deviceIdentity.js.backup-before-duplicate-removal-2`
  - `deviceIdentity.js.backup-before-syntax-fix`
  - `deviceIdentity.js.bak`
  - `deviceIdentity.js.bak-20261208-133027`
- **Remote branch** `origin/agent-deviceidentity-named-export-4d5c` (merged through PR #2). It was not deleted.

---

## 10. Recommended next steps (in order)

1. **Hosted database:** take a backup, then apply migrations 055–080 to a **staging** copy and review each one in order.
   - Fix the owner-insert bug in 082 first.
   - Revoke `anon` EXECUTE on SECURITY DEFINER functions that should not be public.
   - Block client inserts into notifications.
2. **Relay:** deploy the `relay-quota` edge function and 078. Build and deploy a WebSocket relay server. Set `VITE_RELAY_URL`.
3. **Relay quota:** merge the two relay quota systems (§3.3) into the 078 server-side design. Move UI consent from localStorage to `set_relay_consent`.
4. **Native wiring:** align the JS and native event names. Implement the Bluetooth GATT server. Then test on two or more physical Android devices.
5. **Background delivery:** add a foreground service or WorkManager job.
6. **Bundle size:** code-split the 2 MB main chunk with dynamic `import()` and `manualChunks`.
7. **Small cleanup:** add `catch` handlers to `act()` in `ChannelPage`, `CommunityGroupsTab` and `CommunityManage`. Remove the duplicate `relay.initialize()` call.
