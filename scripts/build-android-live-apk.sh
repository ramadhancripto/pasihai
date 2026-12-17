#!/usr/bin/env bash
# =============================================================================
# PasiHai — Reproducible Android LIVE APK Build Script
# Run on an authorized workstation/CI runner with JDK 21 and Android SDK.
# Uses ONLY public VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.
# Rejects service_role / sb_secret_ keys before building.
# =============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

BUILD_TYPE="${PASIHAI_BUILD_TYPE:-debug}" # debug | release
if [[ "$BUILD_TYPE" != "debug" && "$BUILD_TYPE" != "release" ]]; then
  echo "FAIL: PASIHAI_BUILD_TYPE must be 'debug' or 'release' (got '$BUILD_TYPE')." >&2
  exit 1
fi

# 1. Verify JDK 21+ (javac required — JRE-only cannot compile Android Gradle builds)
if ! command -v javac >/dev/null 2>&1; then
  echo "BLOCKED: javac not found. Install JDK 21 (Temurin/OpenJDK 21) and set JAVA_HOME." >&2
  exit 2
fi
JAVA_VER="$(java -version 2>&1 | head -n 1)"
echo "INFO: Java runtime: $JAVA_VER"

# 2. Verify Android SDK
SDK_DIR="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [[ -z "$SDK_DIR" || ! -d "$SDK_DIR" ]]; then
  echo "BLOCKED: ANDROID_HOME / ANDROID_SDK_ROOT is not set to a valid Android SDK directory." >&2
  exit 2
fi
echo "INFO: Android SDK: $SDK_DIR"

# 3. Verify Node & dependencies
if [[ ! -d node_modules ]]; then
  echo "INFO: Installing Node dependencies via npm ci..."
  npm ci
fi

# 4. Verify public Supabase LIVE configuration (never accept secret/service_role keys)
SUPA_URL="${VITE_SUPABASE_URL:-}"
SUPA_KEY="${VITE_SUPABASE_PUBLISHABLE_KEY:-}"
if [[ -z "$SUPA_URL" || -z "$SUPA_KEY" ]]; then
  echo "BLOCKED: Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your shell environment." >&2
  exit 2
fi
if [[ ! "$SUPA_URL" =~ ^https:// ]]; then
  echo "FAIL: VITE_SUPABASE_URL must use https:// for LIVE APK builds." >&2
  exit 1
fi
if [[ "$SUPA_KEY" == sb_secret_* ]]; then
  echo "FAIL: Refusing to embed an sb_secret_ key in the Android client bundle." >&2
  exit 1
fi
node -e '
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
if (key.split(".").length === 3) {
  try {
    const payload = JSON.parse(Buffer.from(key.split(".")[1].replace(/-/g,"+").replace(/_/g,"/"), "base64").toString("utf8"));
    if (payload.role && payload.role !== "anon") {
      console.error(`FAIL: Refusing to embed JWT with role="${payload.role}" (only anon/publishable allowed).`);
      process.exit(1);
    }
  } catch {}
}
'

# 5. Build LIVE web bundle and verify no prototype banner string leaked
echo "INFO: Building Vite LIVE bundle (dist/)..."
VITE_SUPABASE_MODE=live \
VITE_SUPABASE_URL="$SUPA_URL" \
VITE_SUPABASE_PUBLISHABLE_KEY="$SUPA_KEY" \
npm run build

if grep -rq "Preview ya prototype" dist/assets 2>/dev/null; then
  echo "FAIL: Prototype fallback string detected inside dist/assets for LIVE build." >&2
  exit 1
fi
echo "PASS: LIVE web bundle built and verified clean of prototype fallback strings."

# 6. Sync Capacitor web assets & native plugins
echo "INFO: Running npx cap sync android..."
npx cap sync android

# 7. Check signing vars if release build requested
GRADLE_TASK="assembleDebug"
if [[ "$BUILD_TYPE" == "release" ]]; then
  if [[ -z "${PASIHAI_KEYSTORE_PATH:-}" || -z "${PASIHAI_KEYSTORE_PASSWORD:-}" || -z "${PASIHAI_KEY_ALIAS:-}" || -z "${PASIHAI_KEY_PASSWORD:-}" ]]; then
    echo "WARN: Release signing env vars not all set; Gradle will output an UNSIGNED APK (not installable without apksigner)."
  fi
  GRADLE_TASK="assembleRelease"
fi

# 8. Build APK via Gradle wrapper
chmod +x android/gradlew
echo "INFO: Running ./gradlew --no-daemon $GRADLE_TASK..."
(cd android && ./gradlew --no-daemon "$GRADLE_TASK")

# 9. Verify APK exists and print checksum
APK_PATH="$(find android/app/build/outputs/apk -type f -name '*.apk' | sort | head -n 1 || true)"
if [[ -z "$APK_PATH" || ! -f "$APK_PATH" ]]; then
  echo "FAIL: Expected APK file not found under android/app/build/outputs/apk." >&2
  exit 1
fi
echo "PASS: APK built at $APK_PATH"
ls -lh "$APK_PATH"
if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "$APK_PATH"
elif command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "$APK_PATH"
fi

cat <<'EOF'

Next — Physical Device Verification Checklist:
  1. Install: adb install -r <APK_PATH>
  2. Confirm launch & zero crash in logcat (adb logcat -d | grep -iE 'AndroidRuntime|Pasihai').
  3. Confirm Capacitor plugin registration: PasihaiBluetooth, PasihaiWifiDirect, PasihaiSecurity.
  4. Verify Android 12+ nearby permissions (no location prompt on BT/Wi-Fi scan) & Android 14+ selective media picker.
  5. Test 2-account auth, posts/comments/likes, direct chat persistence after restart, Realtime, Spaces, and Business storefront/order.
  6. Test Bluetooth & Wi-Fi Direct discovery, pairing, encrypted messaging, and disconnect/reconnect between two physical Android devices.
EOF
