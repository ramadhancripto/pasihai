PASIHAI ANDROID COMPILE REPAIR BUNDLE
Prepared from the two user-supplied ZIP bundles.

PURPOSE
This is a first repair pass for Android Gradle configuration, Capacitor 8 plugin
registration, and statically identified Java compile blockers. It is NOT a
certification that BLE, Wi-Fi Direct, file transfer, or cryptographic flows are
production-ready.

CONTENTS
- android/app/build.gradle: adds the three local native plugin modules.
- android/app/src/main/java/com/pasihai/app/MainActivity.java: registers the
  three Capacitor plugins explicitly.
- android/app/src/main/AndroidManifest.xml: declares network, Bluetooth,
  location, and nearby Wi-Fi permissions used by the plugin annotations.
- android/plugins/*/build.gradle: removes the unavailable
  com.capacitor.plugin Gradle plugin, removes unused kotlinOptions blocks,
  sets compileSdk/targetSdk 35 and minSdk 23, and compiles native modules with
  Java 21.
- Bluetooth Java: fixes invalid Java safe-call syntax, scan callback constant,
  scan result map scope, and Capacitor 8 permission alias requests.
- Wi-Fi Direct Java: removes duplicate imports and duplicate checkPermissions
  method, adds PackageManager import, uses Capacitor 8 permission alias APIs,
  separates outgoing InputStream from incoming OutputStream, handles
  Android 13+ receiver registration flags, and persists device ID.
- Security Java: removes duplicate imports/constants and Base64 ambiguity,
  fixes AES encrypt/decrypt compile errors and makes those methods read session
  keys from the same EncryptedSharedPreferences helper that stores them.
- package.json: aligns @capacitor/cli to ^8.5.3 to match core/android 8.5.3.

APPLY
Extract this ZIP into the project root:
C:\Users\user\Desktop\PYTHON\pasihai\pasihai

The ZIP paths begin with android/ and package.json, so the project root is the
correct destination. Keep the existing backup. Do not extract into the
android/ subfolder.

After extraction, from CMD run:
  cd /d "C:\Users\user\Desktop\PYTHON\pasihai\pasihai"
  npm.cmd install

Then:
  cd /d "C:\Users\user\Desktop\PYTHON\pasihai\pasihai\android"
  gradlew.bat projects

Do not proceed to APK build until `projects` succeeds. Send the complete output.

IMPORTANT LIMITATIONS FOUND IN THE SOURCE
- Wi-Fi Direct file-start handling is currently a stub and the sender's
  chunk packets do not carry all metadata expected by the receiver. The
  stream-field compile correction does not complete file transfer.
- Wi-Fi Direct peer trust helpers return empty/no-op values; handshake
  authentication is not complete.
- Bluetooth message chunking/ACK serialization and device trust/public-key
  helpers need a separate functional repair.
- Security keypair persistence has unresolved gaps: storeECPrivateKey is a
  stub, and the JavaScript security layer currently falls back to localStorage
  if native secure storage is unavailable. Do not treat this as production
  end-to-end security yet.
- The Android build and device behavior must be verified on the user's local
  Windows/Android SDK environment. This bundle has only received static
  inspection here; it has not been run against that local SDK.

SAFETY
This bundle does not touch hosted Supabase, production services, Git history,
or the user's existing backup.
