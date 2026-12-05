# Task 06: Bharat/Global Social Community Layer, Bundle Optimization & Quality Hardening

## Goal
Introduce a developer social community layer (India-first + global creator studios and video Q&A), optimize mobile bundle load performance, harden crash recovery/SEO, and establish automated API smoke testing.

## What Was Built
1. **Developer Social Community Layer (`src/utils/socialStore.ts`)**:
   - **Follow Creators & Regional Filters (`src/components/ChannelHub.tsx`)**: Follow/unfollow toggles persisted in `devtube_followed_channels_v1`, synced with filter pills (**`🇮🇳 Bharat Hubs`**, **`⭐ Following`**, **`🌍 Global Masters`**), and accessible card markup (no nested interactive elements).
   - **In-Player Community Q&A (`src/components/VideoPlayerModal.tsx`)**: New **Community Q&A** tab synced via `GET`/`POST /api/social/comments` (FastAPI `data/social_comments.json`, Netlify, Cloudflare) with upvotes, code snippet blocks, and automatic `MM:SS` clickable seek timestamps.
2. **Performance & Chunk Splitting (`vite.config.js`, `src/App.tsx`, `src/components/InstallAppButton.tsx`, `src/utils/watchHistory.ts`)**:
   - Converted `manualChunks` in `vite.config.js` to a function placing React/ReactDOM/scheduler into `vendor-react`, eliminating eager preloads of `vendor-charts` (`414.10 kB`) and `vendor-motion` (`111.39 kB`) on initial load.
   - Applied `React.lazy()` + `Suspense` route splitting in `src/App.tsx` and dynamic `import('qrcode')` inside `InstallAppButton.tsx`, shrinking the entry JS chunk to `406.30 kB` (`92.76 kB` gzip).
   - Added memoized in-memory `cachedHistory` + `cachedProgressMap` in `src/utils/watchHistory.ts` for O(1) progress lookups during large grid renders.
3. **Stability, SEO, PWA & Portability**:
   - Added `src/components/ErrorBoundary.tsx` wrapping `App.tsx`.
   - Added canonical/absolute OpenGraph tags in `index.html`, `Sitemap: https://tubec.netlify.app/sitemap.xml` in `public/robots.txt`, and Android `share_target` + separated icon purposes in `public/manifest.json`.
   - Replaced machine-specific hardcoded paths and fallback IP literals in `scripts/realtime_server.py` and `src/components/InstallAppButton.tsx`.
4. **Automated Smoke Tests (`scripts/smoke-test.mjs`)**:
   - Wired `"test": "node --test scripts/smoke-test.mjs"` in `package.json`, covering `/api/health`, `/sitemap.xml`, `/api/sync/push`+`pull`, `/api/playlist/resolve`, Netlify SSE streams, Cloudflare `/api/events/recent`, and `/api/social/comments`.
