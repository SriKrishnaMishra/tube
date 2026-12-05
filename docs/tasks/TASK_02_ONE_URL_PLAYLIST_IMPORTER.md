# Task 02: 1-URL YouTube Playlist Importer

## Goal
Allow developers to paste a single YouTube playlist URL (`youtube.com/playlist?list=PL...` or `watch?v=...&list=PL...`) and automatically import every episode into DevTube for sequential in-portal playback.

## Architecture & Implementation
1. **Multi-Backend Playlist Resolver (`GET /api/playlist/resolve?list={playlistId}&v={optionalVideoId}`)**:
   - Implemented consistently across:
     - `scripts/realtime_server.py` (using FastAPI `list` query param with `builtins.list` type guard inside JSON tree traversal)
     - `netlify/functions/api.mjs` (edge serverless handler with `s-maxage=1800` cache headers)
     - `cloudflare/worker.js`
   - Combines YouTube playlist RSS feeds (`feeds/videos.xml?playlist_id=...`) with `ytInitialData` `playlistPanelVideoRenderer` extraction from `youtube.com/watch?v={firstVid}&list={playlistId}` to resolve full multi-episode series (40+ videos with durations).
2. **Client Helper & Shared Event Sync**:
   - `extractYouTubePlaylistId()` and `fetchYouTubePlaylistVideos()` in `src/universalYouTubeSearch.ts`.
   - `PLAYLISTS_UPDATED_EVENT` (`devtube-playlists-updated`) in `src/utils/customVideoStorage.ts` keeps `PasteLinkModal.tsx` and `ChannelHub.tsx` synchronized on `tracked-channel-playlists` in `localStorage`.
3. **Frontend UI Sections**:
   - **Creator Studios (`src/components/ChannelHub.tsx`)**: Dedicated **"Import Entire YouTube Playlist from 1 URL"** panel with domain selector, one-click **"Try CrashCourse CS (41 Videos)"** button, and instant **"Play Episode 1 In-Portal"** action.
   - **Paste Link Modal (`src/components/PasteLinkModal.tsx`)**: Two-tab flow (`Single Video / Premium` and `Full Playlist (1 URL)`) that auto-switches when a playlist URL is pasted.

## Verification
- Tested locally via Vite proxy (`/api/playlist/resolve?list=PL8dPuuaLjXtNlUrzyH5r6jN9ulIgZBpdo&v=fOvTtapxa9c` → `41` episodes).
- Tested on live Netlify (`https://tubec.netlify.app/api/playlist/resolve?list=PL8dPuuaLjXtNlUrzyH5r6jN9ulIgZBpdo&v=fOvTtapxa9c` → `total: 41`).
