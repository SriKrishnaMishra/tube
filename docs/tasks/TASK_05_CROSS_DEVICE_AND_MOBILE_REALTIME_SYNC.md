# Task 05: Cross-Device Study Sync & Real-Time Mobile Phone Updates

## Goal
Ensure real-time website/API updates, synced videos, watch progress, roadmaps, and flashcards reliably reach users on mobile browsers, PWAs, and the Capacitor Android APK (`DevTube.apk`) across FastAPI, Cloudflare Edge, and Netlify.

## What Was Built
1. **Cross-Device Learning Profile Sync (`src/utils/cloudSync.ts`, `src/components/LiveSyncModal.tsx`)**:
   - Syncs custom videos, tracked playlists, watch history, roadmaps, flashcards, and study streak.
   - Supports short server-backed Sync Codes (`POST /api/sync/push`, `GET /api/sync/pull` in FastAPI `data/sync_profiles.json`, Cloudflare KV, and Netlify memory) plus serverless Base64URL **Portable Sync Links** (`?profileSync=...`) auto-hydrated on load in `src/App.tsx`.
2. **Mobile Foreground Recovery & Adaptive Polling (`src/utils/liveSync.ts`)**:
   - Listens to `visibilitychange`, `focus`, `pageshow`, `online`, `offline`, `resume`, Service Worker `SYNC_NOW`/`PUSH_RECEIVED`, and Capacitor `App.appStateChange` for instant sync when unlocking or foregrounding a phone.
   - Resolves absolute API URLs (`resolveSyncApiUrl()`) for offline APK shells using `savedLiveUrl`.
   - Runs adaptive polling (`7s–30s`) against `/api/events/recent`, `/api/custom-videos`, and `/api/version` whenever persistent SSE is unavailable (such as Netlify serverless).
3. **Phone & Browser Live Alerts (`src/components/NotificationCenter.tsx`, `src/components/LiveSyncModal.tsx`)**:
   - Shared opt-in toggle (`MOBILE_ALERTS_KEY`) + **Test Phone Alert** button dispatches deduplicated alerts to Service Worker (`MOBILE_NOTIFICATION`) and OS/browser notifications (`dispatchMobileAlert`).
4. **Serverless SSE Snapshot Endpoints & Bounded SW Caching**:
   - `netlify/functions/api.mjs` serves lightweight `200 text/event-stream` responses with `retry: 45000` on `/api/live-sync/stream`, `/api/events/stream`, and `/api/notifications/stream`, plus `buildId` & `serverTime` in `/api/health` and `/api/events/recent`.
   - `public/sw.js` upgraded to `devtube-cache-v4` with bounded cache eviction (`MAX_CACHE_ENTRIES = 90`).
