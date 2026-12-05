# Task 03: Broken Video Audit, CI Health Check, Live Search & Channel Catalog Sync

## Goal
Eliminate broken/embed-disabled YouTube IDs across the static catalog, prevent regressions with automated CI checks, and enable real-time YouTube search and `@handle` channel syncing across all APIs.

## What Was Fixed & Built
1. **Full Video ID Health Repair (`283 / 283` Healthy)**:
   - Audited all unique YouTube IDs in `src/` via oEmbed and replaced **56** broken/embed-disabled IDs in `src/taxonomyVideos.ts` and **3** in `src/utils/roadmapStorage.ts` with verified HTTP `200` embeddable developer videos.
2. **Automated CI Health Workflow**:
   - `scripts/audit_youtube_ids.py`: Concurrent Python oEmbed checker supporting `--fail-on-error`, `--json`, and retries.
   - `.github/workflows/youtube-health-check.yml`: Runs on pushes/PRs touching `src/`, weekly Mondays at `06:00 UTC`, and via `workflow_dispatch`.
3. **Live Universal YouTube Search (`GET /api/search?q={query}&limit=18`)**:
   - Implemented `ytInitialData` `videoRenderer` parsing in `netlify/functions/api.mjs`, `cloudflare/worker.js`, and `scripts/realtime_server.py`.
   - Raised `/api/search` client timeout in `src/universalYouTubeSearch.ts` from `800ms` to `5000ms` so serverless searches complete reliably.
4. **Live Channel & `@handle` Sync (`GET /api/channel/resolve?q={handle}`)**:
   - Resolves authentic creator names, avatars, and up to 24 newest uploads by parsing YouTube `lockupViewModel` and `videoRenderer` entries.
   - Wired `fetchYouTubeChannelVideos()` into `src/components/ChannelHub.tsx` (auto-sync on channel track + **"Sync Live"** button + preserved `c.avatarUrl` on mount).
