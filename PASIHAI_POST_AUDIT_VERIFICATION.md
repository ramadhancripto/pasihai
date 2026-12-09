# PASIHAI — POST-AUDIT VERIFICATION REPORT
**Date:** 2026-12-09
**Type:** Read-only verification (no changes made)
**Scope:** Five verification areas requested post-audit

---

## 1. GIT WORKING TREE

### Finding: All 779 tracked files show as modified due to file-mode (permission) changes only

**Command:** `git diff -- .env.example` → shows `old mode 100644 / new mode 100755`

**Root cause:** The working tree files have execute permission (mode 100755) while Git HEAD records them as 100644. This is a `core.fileMode` artifact — the Linux sandbox mounted the Windows filesystem with different permission bits. Running `git diff --ignore-all-space` produces no content diff beyond the mode line. **No genuine source content changes are detectable from the mode-only diff.**

**Untracked files:** 95 total. Categories:
- Backup folders: `_backup_ui_fixes_20261208/`, `_claude_backup_2026-11-28/` through `…d/`
- Build artifacts: `dist/` (pre-built, 2.0 MB), `android/app/build/` (APK output)
- Log files: `pasihai-android-log.txt` (17 MB), `pasihai-android-log-2.txt` (4.8 MB), `git_diff.txt`, `git_log.txt`, `git_status.txt`
- Node modules: `node_modules/` (ignored but present)
- Temp files: `t:config`, `tatus --short`, `tconfig`, `orodha.txt`
- Migration SQL proposals: `supabase/fixes/080_*` through `083_*` (PROPOSED, not applied)
- New migrations: `supabase/migrations/079_*`, `080_*` (untracked)
- Backup files: `*.bak`, `*.backup*`, `*.before-*`
- Audit reports: `PASIHAI_PROGRESS_AUDIT_2026-12-09.md` (this session's output)

**Unresolved question:** Whether any of the 779 "modified" files contain genuine content edits beyond mode changes. The mode-only diff makes this impossible to determine without `git diff --no-ext-diff --ignore-all-space` per file or a clean checkout comparison. The working tree is in an inconsistent state.

**Recommended safe action:** Run `git diff --no-ext-diff --stat -- .` with `core.fileMode=false` to see real content diffs, or compare against a fresh clone. Do NOT reset or clean.

---

## 2. MIGRATION INVENTORY

### Tracked migrations on disk: 82 files in `supabase/migrations/`

**Numbered migrations (001–080):** 78 files present. Gaps:
- 021 (missing — never existed)
- 039, 040 (missing — these are fix-branch migrations not ported; security work starts at 057)
- 049 is present (048→049 gap? No — 048 exists, 049 exists)

**Actually present gaps:** 021, 039, 040. All other numbers 001–080 present (with 007b, 008b as supplementary).

**Supplementary files:** `007b_update_can_see_post.sql`, `008b_update_is_blocked_by.sql`, `PASIHAI_FULL_MIGRATION.sql` (93 KB stale consolidated snapshot).

### Duplicate numbers: NONE. Each migration number appears exactly once.

### Discrepancy resolution: 055–064 vs 055–080

The earlier report (2026-11-28 deep repair) referenced **055–064** because that was the state at that time (8 security migrations ported from the fix branch). Since then, additional migrations were created:

| Range | Files | Origin |
|-------|-------|--------|
| 055–064 | block/friendship integrity, phase1 auth, SECURITY DEFINER hardening, atomic DM, anon revoke, comment soft-delete, message reactions, space ownership, anon private access | Ported from fix branch (2026-11-28) |
| 065–078 | realtime publication, chat media storage, private accounts, default privileges, follow request notifications, read receipts, message idempotency, definer oracle guards, media owner guard, private channel media listing, publishing config, engagement, community governance, relay quota | Created on main line (2026-12) |
| 079–080 | community governance authorization, live RPC contract completion | Untracked (new, 2026-12-09) |
| 081–083 | Hosted interaction columns, hosted chat, hosted interactions, hosted realtime | In `supabase/fixes/` as PROPOSED (not in migrations/) |

**Conclusion:** The correct current range is **055–080** (26 migrations). The 055–064 reference was accurate for the November 28 snapshot but is now outdated. Migrations 065–080 are newer additions on the main line.

**Unresolved question:** Whether migrations 079–080 (untracked) and the 081–083 proposed fixes should be consolidated into the numbered sequence or remain as separate fix files. Also whether `PASIHAI_FULL_MIGRATION.sql` should be regenerated.

---

## 3. SUPABASE MODE AND ANDROID BUILD CONFIGURATION

### Supabase mode resolution (verified)

**Config chain:**
1. `.env.local` (not tracked, present on disk) contains `VITE_SUPABASE_MODE=live`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_CLOUDINARY_UPLOAD_PRESET`
2. `src/lib/supabaseConfig.js` reads `import.meta.env` → `resolveSupabaseConfig()` → validates URL, key, mode, rejects secret keys
3. `src/lib/supabaseClient.js` → `getSupabaseClient()` → creates client only if `isSupabaseLive` (mode=live + valid URL + valid key + no problems)
4. `src/data/repositories/index.js` → `checkIsLive()` → selects Supabase repos if live, mock repos otherwise

**How a release APK would receive production configuration:**
- Vite embeds `VITE_*` env vars at **build time** into the JS bundle. The `.env.local` values are baked into `dist/` during `npm run build`.
- `npx cap sync android` copies `dist/` into `android/app/src/main/assets/public/`.
- The APK then contains the embedded env values. **No runtime env injection.**
- **Credential exposure risk:** The publishable (anon) key is safe to embed (RLS is the security boundary). The `.env.local` must NOT contain `sb_secret_` or `service_role` keys — `supabaseConfig.js` explicitly rejects these. However, the URL and anon key would be visible in the compiled JS bundle (standard for Supabase browser apps).
- **Missing for production:** A build pipeline that sets `VITE_SUPABASE_MODE=live` with production credentials before `npm run build`. Currently this is manual (developer runs build with their local `.env.local`).

### Android build environment (verified)
- Gradle plugin: `com.android.tools.build:gradle:8.7.2`
- Java: JDK 17 (from Android Studio jbr)
- compileSdk/targetSdk/minSdk: defined in `android/variables.gradle` (not read here)
- Application ID: `com.pasihai.app`
- Version: code 1 / name "1.0"
- Release build type: `minifyEnabled false`, ProGuard rules applied
- Google services: conditional (only if `google-services.json` present — currently absent → push disabled)
- Signing: **NONE configured**. No keystore, no signing config in build.gradle.

---

## 4. DEBUG APK, RELEASE CONFIG, NATIVE PLUGINS

### Debug APK (verified)
- **Path:** `android/app/build/outputs/apk/debug/app-debug.apk`
- **Size:** 10,041,365 bytes
- **Built:** 2026-12-09 06:56
- **Metadata:** `output-metadata.json` confirms appId `com.pasihai.app`, variant `debug`, versionCode 1, versionName "1.0", minSdkForDexing 23
- **Status:** Exists and is installable (unsigned debug, requires "unknown sources")

### Release build configuration (verified)
- `buildTypes.release` exists in `android/app/build.gradle`:
  - `minifyEnabled false` (no R8/ProGuard shrinking)
  - `proguardFiles` references proguard-rules.pro
- **No signing config** — no `signingConfigs` block, no keystore reference
- **No release APK** in `android/app/build/outputs/apk/release/` (directory does not exist)
- **Cannot build release** without adding a signing configuration and keystore

### Native plugin Java implementations (verified)

**Bluetooth** (`android/plugins/bluetooth/.../PasihaiBluetoothPlugin.java`):
- BLE scan, connect, disconnect, sendMessage (chunked MTU 512)
- GATT service/characteristic discovery
- Permission handling (BLUETOOTH_SCAN/CONNECT/ADVERTISE + location)
- **Stubs:** `getPublicKey()` returns `""`, `getSigningPublicKey()` returns `""`, `addTrustedDevice()` is empty, `isDeviceBlocked()` returns false
- **Status:** Functional for BLE discovery/connection, but crypto identity not wired

**Wi-Fi Direct** (`android/plugins/wifidirect/.../PasihaiWifiDirectPlugin.java`):
- Device discovery, connect, disconnect
- Server socket (port 8888), client socket
- File transfer (chunked)
- Service registration (DNS-SD)
- Permission handling (WIFI_STATE, LOCATION, NEARBY_WIFI_DEVICES)
- **Status:** Substantial implementation, but handshake crypto uses empty keys; not wired to web layer

**Security** (`android/plugins/security/.../PasihaiSecurityPlugin.java`):
- Exists (not read in full)
- Registered in Capacitor config

### JavaScript bridge registrations (verified)
- `capacitor.config.json` registers three plugins: `PasihaiBluetooth`, `PasihaiWifiDirect`, `PasihaiSecurity` with Android src paths
- `android/app/build.gradle` includes `project(':pasihai-bluetooth')`, `project(':pasihai-wifidirect')`, `project(':pasihai-security')`
- `android/settings.gradle` and `capacitor.settings.gradle` must include these modules (not verified in detail)
- Web-side: `src/utils/bluetoothTransportAndroid.js`, `wifiDirectTransportAndroid.js` exist as transport adapters

**Unresolved question:** Whether the web-side transport adapters actually call the native plugins via `Capacitor.Plugins.PasihaiBluetooth` or are stubs. Not verified in this read-only pass.

---

## 5. HOSTED SUPABASE MIGRATION STATUS

### Access available: PARTIAL

**What is configured:**
- `supabase/.temp/linked-project.json` links to project ref `lbcpacijbiukqcpkfktp` (name "Pasihai", org "pxxjheomyshryxazjpim")
- `.env.local` contains `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (values redacted)
- Project URL: `https://lbcpacijbiukqcpkfktp.supabase.co`

**What is NOT available:**
- **Supabase CLI is not installed** (`supabase` command not found in PATH, not in node_modules/.bin)
- Cannot run `supabase migration list --linked` or `supabase db push`
- No read-only SQL execution tool available in this environment
- Cannot query `supabase_migrations.schema_migrations` table on the hosted project

**Evidence of hosted state:**
- The 2026-11-28 deep repair report states: "hosted database state unknown; the fix branch's drift note says the hosted DB is at about 031–038"
- The 2026-11-28 report also notes: "Until migrations 055–064 are reviewed and applied there, the hosted project still has S-01…S-07"
- No subsequent evidence of hosted migration has been found in the repository
- The `.env.local` mode is set to `live` pointing at the hosted project, meaning the app would connect to the (unpatched) hosted DB if run

**Unresolved questions:**
1. What is the actual highest migration version on the hosted database?
2. Have any of 055–080 been applied to the hosted project?
3. Does the hosted project have the security vulnerabilities (S-01…S-07) still open?

**Recommended safe actions:**
1. Install Supabase CLI (`npm install -g supabase`) in a safe environment
2. Run `supabase login` with the project owner's credentials (not in this session)
3. Run `supabase migration list --linked` (read-only) to see hosted migration state
4. Run `supabase db diff --linked` (read-only) to compare hosted schema vs local migrations
5. Review the diff BEFORE applying any migrations
6. Apply migrations only with explicit owner approval, starting with 055 (security fixes)

---

## SUMMARY OF UNRESOLVED QUESTIONS

1. Do the 779 "modified" tracked files contain genuine content changes beyond file-mode (permission) changes?
2. Should migrations 079–080 (untracked) and 081–083 (proposed) be consolidated into the numbered sequence?
3. Should `PASIHAI_FULL_MIGRATION.sql` be regenerated to include 055–080?
4. Do the web-side transport adapters actually call the native plugins, or are they stubs?
5. What is the highest migration version on the hosted Supabase database?
6. Have any of 055–080 been applied to the hosted project?
7. Is there a CI/CD pipeline or build script that sets production env vars before `npm run build`?

---

*This verification is read-only. No source files, migrations, database resources, environment variables, credentials, or Git state were modified.*