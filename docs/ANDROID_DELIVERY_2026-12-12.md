# Android delivery — 2026-12-12

## Recovery checkpoint

- Base checkout: `c60c4a74703cb116449c46f3f814082976973a3c`. The delivery uses current working copies, including pending native and app changes, not `git archive HEAD`.
- Before editing, a private sibling ZIP captured 2,999 files and 1,537 directories, including `.git`, ignored configuration, prior APKs and backups. Every file was compared by SHA-256 against the workspace. Only root `node_modules/` was excluded. The private ZIP is not a distribution artifact.
- The older `files/` export remains untouched. Of 103 files, 45 have no mapped counterpart and 58 differ from the active versions. It contains no standalone Android project. Its pending items are listed below; none was merged by filename or run.

## What still needs review

| Area | Decision and remaining work |
| --- | --- |
| Android | Use the active Capacitor project and its Bluetooth, Wi-Fi Direct and security modules. The older device runbook is reference only. Debug signing is not a production release; physical-device testing of the app and its native transports is separate. |
| Migrations | Package the active migration tree and active `supabase/fixes/` proposals as source. Do not replay historical migrations against hosted databases or apply proposals automatically. The export includes reconciliation evidence and seven proposals not present at the same active paths. In particular, its Realtime proposal includes `message_reactions`; the active Realtime proposal targets chat messages and notifications only. Review the differing scope and reconcile against an authorized isolated target before selecting either. |
| Staging | The nested export includes an isolated-staging checklist, authorization requirements and `files/scripts/lib/staging-acceptance-gate.mjs` with a matching test. The guard is not wired into the active write harnesses. Review and port it before using those harnesses, and independently verify staging isolation and obtain authorization. No hosted checks or writes are required for this delivery. |
| Application | The nested-only `files/src/data/repositories/keysetCursor.js` belongs to a coordinated pagination change. The export's Realtime reconciliation watchdog is also worth reviewing as a separate application change. Retain the active routes, auth recovery, offline changes and tests; do not replace them with the older overlay. |

## Rebuild the debug APK

Use a clean copy of the source ZIP. Do not remove, recreate, or reinitialize the existing `android/` project. With Node.js supported by Vite and Capacitor, JDK 21, and Android SDK Platform 35 available, set `JAVA_HOME` and `ANDROID_HOME` for your environment. In a clean PowerShell session, use no hosted URL, keys, relay URL, or local dotenv files:

```powershell
npm ci
$env:VITE_SUPABASE_MODE = 'mock'
npm run build
npx --no-install cap sync android
Push-Location android
.\gradlew.bat :app:assembleDebug
Pop-Location
```

Output: `android/app/build/outputs/apk/debug/app-debug.apk`. If the Gradle distribution and dependencies are already cached, use `--offline`. Keep `Download-PasiHai-Android.html` from `scripts/templates/` beside the verified APK renamed to `PasiHai-Android-debug.apk`, `PasiHai-source.zip`, and `SHA256SUMS.txt`. Do not put the APK in Vite `public/` before syncing: that would bundle it inside the next APK.

## Verification and delivery boundaries

Vite build, Capacitor sync, and offline Gradle `:app:assembleDebug` succeeded. The APK is `com.pasihai.app`, version `1.0` (code `1`), with minimum SDK 23 and target SDK 35. Android build tools verified debug signing (v1 and v2), archive alignment, and the launcher manifest. As with standard v1 signing, the verifier reports warnings for metadata entries not covered by v1; it verified the APK-wide v2 signature. This is package verification, not evidence of installation or launch on a physical device.

Focused local tests passed: Supabase configuration, native transport contract, feed preferences, offline desired state, and sync priority. There was no hosted authentication, database access, SQL execution, release signing or public deployment.

The source ZIP contains the active application, assets, native source, dependency manifests, tests, migrations, proposal files and this runbook. It excludes local credentials, signing keys, caches, build outputs, prior delivery archives, audit evidence and the unmerged reference export.
