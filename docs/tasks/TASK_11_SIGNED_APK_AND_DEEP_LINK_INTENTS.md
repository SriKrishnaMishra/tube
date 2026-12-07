# Task 11: Signed Android APK Release Pipeline & YouTube Share Deep-Link Intent Filters

## Goal
Upgrade the GitHub Actions Android build pipeline ([`.github/workflows/build-apk.yml`](file:///d:/workspace/.github/workflows/build-apk.yml)) and Capacitor configuration ([`capacitor.config.ts`](file:///d:/workspace/capacitor.config.ts)) to support fast Gradle-cached CI builds, native Android Share & deep-link intent filters for YouTube and DevTube URLs, and automated signed release APKs (`assembleRelease`) with a clean debug fallback (`assembleDebug`) when signing secrets are not yet configured.

---

## What Was Built

### 1. Fast CI Gradle Caching ([`.github/workflows/build-apk.yml`](file:///d:/workspace/.github/workflows/build-apk.yml))
- Added `actions/cache@v4` caching:
  - `~/.gradle/caches`
  - `~/.gradle/wrapper`
- Keyed on `${{ runner.os }}-gradle-${{ hashFiles('package-lock.json', '.github/workflows/build-apk.yml') }}` with `restore-keys: ${{ runner.os }}-gradle-` so Gradle dependencies and wrapper distributions are reused across builds even though `android/` is generated ephemerally by `npx cap add android`.

### 2. Android Deep-Link & YouTube Share Intent Filters ([`.github/workflows/build-apk.yml`](file:///d:/workspace/.github/workflows/build-apk.yml))
During the Capacitor Android project generation step (`npx cap add android && npx cap sync android`), `android/app/src/main/AndroidManifest.xml` is updated cleanly using Python `xml.etree.ElementTree` to inject three separate `<intent-filter>` blocks inside `MainActivity`:
1. **Verified DevTube Portal App Link (`ACTION_VIEW`)**:
   - `android:autoVerify="true"` for `https://tubec.netlify.app` (`DEFAULT` + `BROWSABLE`).
2. **YouTube URL Deep-Link (`ACTION_VIEW`)**:
   - `https` and `http` schemes for `youtube.com`, `www.youtube.com`, `m.youtube.com`, and `youtu.be` (`DEFAULT` + `BROWSABLE`).
3. **Android Share Sheet Target (`ACTION_SEND`)**:
   - Accepts `text/plain` shares so Android users can tap **Share → DevTube** directly from the YouTube app or mobile browser.

### 3. Signed Release APK (`assembleRelease`) with Debug Fallback (`assembleDebug`)
- The build step inspects the four GitHub Actions secrets via environment variables:
  - `ANDROID_KEYSTORE_BASE64`
  - `ANDROID_KEYSTORE_PASS`
  - `ANDROID_KEY_ALIAS`
  - `ANDROID_KEY_PASS`
- **When all four secrets are configured**:
  - Decodes `ANDROID_KEYSTORE_BASE64` to `android/app/release-keystore.jks` (`chmod 600`) with an `EXIT` trap ensuring the keystore file is deleted after the build.
  - Injects `signingConfigs.release` (reading credentials from `System.getenv(...)` so passwords are never written to disk or exposed on the Gradle CLI) and attaches `signingConfig signingConfigs.release` to `buildTypes.release` in `android/app/build.gradle`.
  - Runs `./gradlew assembleRelease --no-daemon --stacktrace` and outputs `android/app/build/outputs/apk/release/app-release.apk`.
- **When secrets are not configured yet**:
  - Falls back cleanly to `./gradlew assembleDebug --no-daemon --stacktrace` and outputs `android/app/build/outputs/apk/debug/app-debug.apk`.
- Both the `actions/upload-artifact@v4` step (`DevTube-Android-APK`) and the GitHub Releases publisher (`v1.0-apk` → `DevTube.apk`) automatically pick up whichever APK was produced and annotate the release notes accordingly.

### 4. Capacitor Production Scheme & Live Sync Review ([`capacitor.config.ts`](file:///d:/workspace/capacitor.config.ts))
- Documented `server.androidScheme: 'https'` (serves bundled `dist/` from `https://localhost` without a port, matching `isCapacitorNative()` in `src/utils/liveSync.ts` and satisfying YouTube iframe origin/referrer requirements).
- Documented why `server.url` is omitted (offline-first boot from `dist/`, paired with runtime API resolution via `resolveSyncApiUrl()`).
- Hardened and documented `server.allowNavigation` (`youtube.com`, `*.youtube.com`, `*.youtube-nocookie.com`, `youtu.be`, `tubec.netlify.app`, `*.netlify.app`, `*.workers.dev`, `*.pages.dev`, `*.trycloudflare.com`, `*.github.io`) and `server.cleartext: true` for optional QR-paired LAN FastAPI sync.

---

## Play Store & GitHub Release Signing Setup

### Step 1: Generate an Upload Keystore (`.jks`)
Run `keytool` locally (keep the `.jks` file backed up securely offline — never commit it to git):

```bash
keytool -genkey -v \
  -keystore devtube-release.jks \
  -alias devtube-release \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000
```

### Step 2: Base64-Encode the Keystore
- **Linux / macOS**:
  ```bash
  base64 -w 0 devtube-release.jks
  ```
- **Windows PowerShell**:
  ```powershell
  [Convert]::ToBase64String([IO.File]::ReadAllBytes("devtube-release.jks"))
  ```

### Step 3: Add Required GitHub Repository Secrets
In your GitHub repository go to **Settings → Secrets and variables → Actions → New repository secret** and create:

| Secret Name | Value |
| :--- | :--- |
| `ANDROID_KEYSTORE_BASE64` | Base64-encoded contents of `devtube-release.jks` |
| `ANDROID_KEYSTORE_PASS` | Keystore password (`-storepass`) |
| `ANDROID_KEY_ALIAS` | Key alias (e.g., `devtube-release`) |
| `ANDROID_KEY_PASS` | Key password (`-keypass`, often identical to keystore password) |

Once all four secrets are saved, any push to `main` or manual `workflow_dispatch` trigger will automatically produce a signed `app-release.apk` and publish it to the `v1.0-apk` GitHub Release.
