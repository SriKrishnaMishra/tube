# TASK 15: Live YouTube Related Video Harvester & In-Portal Real-Time Playback

## Overview
Implemented end-to-end live YouTube recommendation extraction (`/api/youtube/related`), fixed the YouTube IFrame `listening` handshake so DevTube's in-portal Pause & Next Up overlays replace native YouTube endscreen redirects, and added one-click / auto-import of live recommended videos across the Player Modal and Paste Link Importer.

## Root Issues Fixed
1. **Missing YouTube IFrame API `listening` Handshake ([src/components/VideoPlayerModal.tsx](../../src/components/VideoPlayerModal.tsx))**:
   - The `<iframe>` now posts `{ event: 'listening' }` and `addEventListener('onStateChange')` on `load` (plus timed retries), enabling real-time `currentTime`, `duration`, pause, and video-end events so DevTube's Next Up overlay covers YouTube's dead `endscreen` links instead of trapping clicks inside the sandboxed embed.
2. **Backend `/api/youtube/related` Endpoint Parity**:
   - Added `/api/youtube/related?v=<videoId>&limit=16` across [scripts/realtime_server.py](../../scripts/realtime_server.py), [netlify/functions/api.mjs](../../netlify/functions/api.mjs), and [cloudflare/worker.js](../../cloudflare/worker.js), extracting shared YouTube HTML/JSON parsers supporting `lockupViewModel` (`LOCKUP_CONTENT_TYPE_VIDEO`), `compactVideoRenderer`, and `videoRenderer` from watch-page `secondaryResults`.
3. **Client Fetching, Auto-Import & Real-Time Device Sync**:
   - Added `fetchYouTubeRelatedVideos()` (and shared `normalizeExternalVideos()`) in [src/universalYouTubeSearch.ts](../../src/universalYouTubeSearch.ts).
   - Updated [src/components/VideoPlayerModal.tsx](../../src/components/VideoPlayerModal.tsx) to automatically load live YouTube Up-Next recommendations for any playing/pasted video, auto-save clicked recommendations via `saveCustomVideo()`, and expose **`+ Add All Recommended (N) to Website`** in both the **Next Up & Related** tab and **Next Up Overlay**.
   - Updated [src/components/PasteLinkModal.tsx](../../src/components/PasteLinkModal.tsx) to preview live YouTube recommended videos on pasted video links and include an **`Also add N live recommended videos to website & phone`** toggle (enabled by default) so one pasted URL adds both the video and its recommendations onto the site and syncs to connected phones.

## Verification
- `npm run typecheck` — passed (`tsc --noEmit`).
- `npm test` — passed (`9/9` tests in `scripts/smoke-test.mjs`, including `/api/youtube/related` Netlify & Cloudflare tests).
- `npm run build` — verified production Vite build.
- `python -m py_compile scripts/realtime_server.py` + live `/api/youtube/related?v=-Lt-ntUDj-g` probe against local backend.
