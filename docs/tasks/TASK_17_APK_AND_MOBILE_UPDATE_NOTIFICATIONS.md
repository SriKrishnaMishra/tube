# TASK 17: APK & Mobile Release Notification Delivery Pipeline

## Overview
Fixed end-to-end delivery of update and live broadcast notifications to Android APK, mobile PWA, and web browsers across cold launches, foreground resumes, Service Worker messages, Netlify serverless deployments, and Cloudflare/FastAPI streams.

## Fixes Implemented
1. **Service Worker Notification & Periodic Sync Support ([public/sw.js](../../public/sw.js))**:
   - Bumped cache version to `devtube-cache-v5`.
   - Added handlers for `MOBILE_NOTIFICATION` messages (`self.registration.showNotification(...)`) and `periodicsync` (`devtube-update-check`) polling `/version.json`.
2. **Release Announcement Manifest ([vite.config.js](../../vite.config.js), [public/live-config.json](../../public/live-config.json))**:
   - Generated `version.json` with a structured `announcement` payload (`id`, `version`, `title`, `message`, `pushedAt`) on dev/build so any client opening after a deploy detects release notes automatically.
   - Updated `public/live-config.json` with the active Cloudflare tunnel URL alongside `https://tubec.netlify.app`.
3. **Cold-Boot & Resume Build Diff Detection ([src/utils/liveSync.ts](../../src/utils/liveSync.ts))**:
   - Enabled `getMobileAlertsEnabled()` by default (`!== 'false'`) for immediate mobile & APK release visibility.
   - Persists `devtube_last_seen_build_id` and `devtube_last_seen_announcement_id` in `localStorage` so opening the Android APK or PWA after a cloud deploy triggers the notification banner, Bell unread badge, and Service Worker OS alert instead of silently resetting baseline.
4. **APK API Routing & Bell Inbox Synchronization ([src/utils/cloudflareNotifications.ts](../../src/utils/cloudflareNotifications.ts))**:
   - Routes `/api/health`, `/api/notifications/stream`, `/api/notifications/broadcast`, and `/api/events/recent` through `resolveSyncApiUrl()`.
   - Replaces Netlify `sseSupported: false` early exit with `22s` polling fallback and mirrors `MOBILE_ALERT_DISPATCHED_EVENT` updates directly into the Notification Bell inbox.
5. **Android 13+ Notification Permission ([.github/workflows/build-apk.yml](../../.github/workflows/build-apk.yml))**:
   - Declares `<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />` in `AndroidManifest.xml` during Capacitor APK generation.

## Verification
- `npm run typecheck` — passed (`tsc --noEmit`).
- `npm test` — passed (`10/10` tests in `scripts/smoke-test.mjs`).
- `npm run build` — updated `dist/` + `public/version.json` cleanly.
- Live broadcast pushed to both `http://127.0.0.1:8000` (local/Cloudflare tunnel) and `https://tubec.netlify.app`.
