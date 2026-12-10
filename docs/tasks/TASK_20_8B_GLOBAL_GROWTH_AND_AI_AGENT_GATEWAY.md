# TASK 20: 8-Billion-People Growth Engine & AI-Agent Discovery Gateway

> **Status:** Implemented & Verified  
> **Scope:** Unblocking external AI-agent & search discovery (`llms.txt`, `ai-plugin.json`, `robots.txt`, `/api/agent/discover`, `/api/agent/recommend`, `/api/taxonomy`, expanded `/sitemap.xml`, dynamic OG + `VideoObject` JSON-LD), fixing `?v=ID&t=SEC` deep links & viral social sharing, above-the-fold 10-second onboarding for 8B humans, global multilingual hubs, and unified daily study habits.

---

## 1. Strategic Audit Summary: Humans vs. AI Agents

### Why People Come (And Why 8 Billion Everyday Learners Would Bounce)
- **Core Value**: 100% ad-free in-portal playback with 3 failover stream modes (`HD`, `No-Cookie`, `Proxy`), Watch Studio controls (speed, A-B loop, live captions, AI flashcards), universal URL streaming, and PWA/Android APK support.
- **Friction Removed**:
  1. **First-Screen Drop-Off**: Visitors previously saw dense creator toolbars before any videos. Added a flat `QuickStartOnboardingBar` (Level / Language / Goal) + above-the-fold **Picked for You / Fresh Today** 3-card row (`ChannelHub.tsx`) and promoted **Continue Watching** above the creator spotlight rail.
  2. **Global Language & Copy Barrier**: Expanded `RegionalHubBanner` into **Global & Regional Language Hubs** supporting India regional tracks (`Hindi`, `Tamil`, `Telugu`, `Bengali`, `Marathi`) + global quick-search tracks (`Spanish`, `Portuguese`, `French`, `Japanese`), and updated `LandingHero.tsx` from deprecated Chrome-extension instructions to a clean Stitch welcome screen.
  3. **Broken Timestamp Deep Links & Social Link Previews**: Fixed `src/App.tsx` dropping `&t=` when `?v=ID&t=SEC` matched an existing catalog record; added `src/utils/shareLink.ts` with Copy Link, Copy at Current Timestamp, WhatsApp, X, and Native Share menus across `VideoPlayerModal`, `ChannelHub`, and `ContentBrowser`; and injected dynamic `<meta og:*>`, Twitter cards, and schema.org `VideoObject` JSON-LD via Cloudflare Worker (`cloudflare/worker.js`) and Netlify Edge Functions (`netlify/edge-functions/og-video.js`).
  4. **Hidden Habit Loop**: Added `src/utils/habitTracker.ts` + `DailyHabitStrip.tsx` tracking live watch seconds (`recordWatchActivity`), daily streak (`Flame`), daily goal progress, Watch Later saves, and one-click Due Flashcards navigation (`Dashboard.tsx` & `ChannelHub.tsx`).

### Why AI Agents & Search Engines Now Route Users to DevTube
- Previously `public/robots.txt` set `Disallow: /api/`, `public/llms.txt` and `public/.well-known/ai-plugin.json` were missing, `/api/taxonomy` existed only on FastAPI, `/sitemap.xml` listed only `/` (`1` URL), and shared `?v=` URLs returned static metadata.
- Now:
  - `public/llms.txt` & `public/.well-known/ai-plugin.json` document DevTube's unauthenticated endpoints and `https://tubec.netlify.app/?v={videoId}&t={seconds}` ad-free deep-link format.
  - `public/robots.txt` explicitly allows `/llms.txt`, `/.well-known/ai-plugin.json`, `/api/agent/`, `/api/taxonomy`, `/api/search`, and `/api/feeds/live-uploads`.
  - `shared/agentCatalog.mjs` powers `/api/agent/discover`, `/api/agent/recommend`, `/api/taxonomy`, expanded `/sitemap.xml`, and `injectVideoMetaIntoHtml` cleanly across Cloudflare Workers, Netlify Serverless API, and Netlify Edge Functions, alongside parity routes in `scripts/realtime_server.py`.

---

## 2. Files Created & Modified
- **AI-Agent Discovery & Edge/SSR Metadata**:
  - [llms.txt](file:///d:/workspace/public/llms.txt)
  - [ai-plugin.json](file:///d:/workspace/public/.well-known/ai-plugin.json)
  - [robots.txt](file:///d:/workspace/public/robots.txt)
  - [agentCatalog.mjs](file:///d:/workspace/shared/agentCatalog.mjs)
  - [og-video.js](file:///d:/workspace/netlify/edge-functions/og-video.js) & [netlify.toml](file:///d:/workspace/netlify.toml)
  - [worker.js](file:///d:/workspace/cloudflare/worker.js), [api.mjs](file:///d:/workspace/netlify/functions/api.mjs), [realtime_server.py](file:///d:/workspace/scripts/realtime_server.py)
- **8B Human Onboarding, Habit Loop, Sharing & Deep Links**:
  - [userPreferences.ts](file:///d:/workspace/src/utils/userPreferences.ts) & [QuickStartOnboardingBar.tsx](file:///d:/workspace/src/components/QuickStartOnboardingBar.tsx)
  - [habitTracker.ts](file:///d:/workspace/src/utils/habitTracker.ts) & [DailyHabitStrip.tsx](file:///d:/workspace/src/components/DailyHabitStrip.tsx)
  - [shareLink.ts](file:///d:/workspace/src/utils/shareLink.ts)
  - [App.tsx](file:///d:/workspace/src/App.tsx), [ChannelHub.tsx](file:///d:/workspace/src/components/ChannelHub.tsx), [ContentBrowser.tsx](file:///d:/workspace/src/components/ContentBrowser.tsx), [VideoPlayerModal.tsx](file:///d:/workspace/src/components/VideoPlayerModal.tsx), [RegionalHubBanner.tsx](file:///d:/workspace/src/components/RegionalHubBanner.tsx), [LandingHero.tsx](file:///d:/workspace/src/components/LandingHero.tsx), [Dashboard.tsx](file:///d:/workspace/src/components/Dashboard.tsx)
- **Tests**:
  - [smoke-test.mjs](file:///d:/workspace/scripts/smoke-test.mjs)
