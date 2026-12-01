# DevTube (RecTracker) — Ad-Free Developer Video Platform & AI Learning Hub

> A distraction-free, ad-free developer video streaming portal, Universal YouTube / YouTube Premium client, and AI-powered curriculum engine spanning **8 Tech Domains and 57 Granular Categories** across Web, PWA, Cloudflare Edge, and Android APK.

---

## Key Features

* **100% In-Portal Ad-Free Streaming**: Every video plays directly inside `VideoPlayerModal.tsx` with sandboxed iframes, `16:9 Cinema` and `9:16 Shorts` aspect toggles, Corner Mini-Player, Theater mode, and an in-modal **"Up Next"** end-screen carousel (zero YouTube redirections).
* **Universal Paste Link & YouTube Premium Support**: Click **Paste Link** in the header (or use the in-player / search bar) to paste links from **YouTube (`youtube.com`, `youtu.be`, `m.youtube.com`)**, **YouTube Music / Premium (`music.youtube.com`, `?si=`)**, **Shorts**, **Live**, timestamped links (`?t=2m30s`), or 11-character IDs — automatically fetching title, creator, and widescreen thumbnail.
* **Real-Time APK + Cloudflare Auto-Sync**: Built-in `/api/live-sync/stream` SSE + `/version.json` live polling + Service Worker cache busting so website changes, pasted videos, and Cloudflare updates reload across browsers and your installed Android APK automatically.
* **4-Layer Dynamic Recommendation Engine**:
  * Category Affinity Knowledge Graph (`src/taxonomy.ts`)
  * User Interaction Signals (Likes, Bookmarks, Watch Progress & Resume)
  * Temporal Recency & Freshness Decay
  * Real-Time Groq AI Curation (`qwen/qwen3.8-27b`) & AI Key Takeaways
* **8 Tech Domains & 57 Developer Categories**: AI & ML, Programming Languages, Web Dev, Mobile Dev, Cloud & DevOps, Security & Data, Emerging Tech, and Software Engineering Practice.
* **Cross-Device QR Code Scanner ("Mobile Stream")**: Built-in QR generator for 1-scan Android APK download, Cloudflare HTTPS streaming, or Local Wi-Fi access.

---

## Download Android APK & Use the QR Scanner

### Option A: Scan Straight From GitHub
Open your **Phone Camera** (or any QR scanner app) and point it at the QR code below to download **`DevTube.apk`**:

<p align="center">
  <img src="./docs/devtube-apk-qr.png" alt="Scan QR Code to Download DevTube.apk" width="220" />
</p>

* **Direct APK Download**: [`DevTube.apk` (Latest GitHub Release)](https://github.com/SriKrishnaMishra/tube/releases/latest/download/DevTube.apk)
* **Android Installation**: Download `DevTube.apk` → tap **Open** → enable *"Install unknown apps"* if prompted → **Install**.

### Option B: How Users Use the Built-In QR Scanner Inside the Website
Inside DevTube (left sidebar or mobile menu), click **Mobile Stream (PWA)** to open the interactive QR Code modal with **3 instant modes**:

| Tab | What Scanning Does | When to Use |
| :--- | :--- | :--- |
| **APK** | Downloads standalone `DevTube.apk` from GitHub Releases | Users who want a native Android app that works even offline |
| **Tunnel / Web** | Opens your live Cloudflare HTTPS URL (`*.workers.dev` or `*.trycloudflare.com`) | Streaming over mobile data or anywhere outside your home Wi-Fi |
| **Wi-Fi** | Opens `http://<your-local-ip>:3000` | Fastest streaming when phone and laptop share the same Wi-Fi |

**3-Step Phone Guide:**
1. **Scan QR** with your phone camera.
2. **Open Link** in Chrome / Safari (or download & install `DevTube.apk`).
3. **Add to Home Screen** (for PWA full-screen mode with zero browser bars).

You can also click **Edit Link**, **Copy**, **Open**, or **Download QR PNG** directly inside the Mobile Stream modal.

---

## How to Get Website Updates Immediately on Your Android APK

By default, an older static APK only carries the `dist/` files from when it was compiled. DevTube now includes a **Live Website Boot Bridge** (`index.html` + `src/utils/liveSync.ts` + `LiveSyncModal.tsx`):

1. **One-time APK update**: After a `git push` to `main` completes the [GitHub Actions APK workflow](./.github/workflows/build-apk.yml), install the latest `DevTube.apk` once on your phone.
2. **Link your live website URL once**:
   * Open **Live Sync** (green pulsing button in the top header).
   * Enter your live Cloudflare Workers URL (e.g., `https://tube.<your-subdomain>.workers.dev`), custom domain, or Cloudflare Quick Tunnel URL, and click **Save URL** (or **Save & Open Live** inside the APK).
3. **Automatic real-time updates from then on**:
   * Every time the APK opens, it verifies `/version.json` and loads your live website inside the native APK container (with automatic fallback to the offline bundle if there is no internet).
   * When **Auto-Reload** is `ON`, any push/Cloudflare reload or **"Reload Website & APK"** click immediately clears caches and refreshes both browsers and the APK.
   * Any YouTube or YouTube Premium link added via **Paste Link** syncs to connected devices in real time via `/api/custom-videos` and SSE.

---

## Real-Time REST & SSE API Reference

DevTube provides two synchronized API layers:
1. **Local FastAPI Backend** (`scripts/realtime_server.py` on `http://127.0.0.1:8000`, proxied at `/api/*` by Vite)
2. **Cloudflare Edge Worker** (`cloudflare/worker.js`, configured via `wrangler.toml`)

### Live Sync, Cloudflare & Custom Video Endpoints

| Method | Endpoint | Backend | Edge Worker | Description |
| :--- | :--- | :---: | :---: | :--- |
| `GET` | `/api/health` | Yes | Yes | Service status, active SSE/WebSocket client counts, and available endpoints |
| `GET` | `/api/version` | Yes | Yes | Uncached live build & source signature (`buildId`, `liveSig`, `buildTime`) for instant reload checks |
| `GET` | `/api/live-sync/stream` | Yes | Yes | Server-Sent Events (SSE) stream delivering `reload`, `video_added`, `video_removed`, and `cloudflare` events |
| `POST` | `/api/live-sync/reload` | Yes | Yes | Broadcasts an instant reload signal to all connected browsers, Cloudflare tabs, and APKs |
| `GET` | `/api/custom-videos` | Yes | Yes | Returns user-pasted YouTube & YouTube Premium videos (`data/custom_videos.json` on backend) |
| `POST` | `/api/custom-videos` | Yes | Yes | Saves a custom video and broadcasts `video_added` in real time to all connected clients |
| `DELETE` | `/api/custom-videos/{video_id}` | Yes | — | Deletes a custom video by ID / `videoId` and broadcasts `video_removed` |
| `GET` | `/api/youtube/resolve?v={id}` | Yes | Yes | Resolves YouTube / YouTube Premium / Music metadata (`title`, `author`, `thumbnailUrl`) |
| `GET` | `/api/cloudflare/status` | Yes | — | Returns detected `tunnelUrl`, saved `productionUrl`, and `cloudflared.exe` availability |
| `POST` | `/api/cloudflare/config` | Yes | — | Persists your permanent Cloudflare / custom domain URL to `public/live-config.json` |
| `POST` | `/api/cloudflare/reload` | Yes | Yes | Restarts local `cloudflared` quick tunnel (on Windows backend) and broadcasts reload to clients |
| `GET` | `/api/network-info` | Yes | — | Returns host LAN IPv4 addresses, local Wi-Fi URL, and active Cloudflare URLs for the QR scanner |

### AI, Search, Taxonomy & Notification Endpoints

| Method | Endpoint | Backend | Edge Worker | Description |
| :--- | :--- | :---: | :---: | :--- |
| `GET` | `/api/taxonomy` | Yes | — | Full 8-domain, 57-category developer taxonomy and affinity graph |
| `GET` | `/api/search?q={query}&limit=12` | Yes | — | Ranked fuzzy search across server catalog and Apify items |
| `POST` | `/api/recommendations/groq-curate` | Yes | — | Personalized learning path curation powered by Groq (`qwen/qwen3.8-27b`) with deterministic fallback |
| `POST` | `/api/video/summarize` | Yes | — | Generates technical overview, prerequisites, takeaways, and code snippets via Groq |
| `GET` | `/api/notifications/stream` | Yes | Yes | Live SSE notification stream (`/sse` and `/events` aliases supported on Cloudflare) |
| `POST` | `/api/notifications/broadcast` | Yes | Yes | Sends cross-device real-time alerts (`/notify` and `/broadcast` on Cloudflare) |
| `GET` | `/api/events/stream` | Yes | Yes | Unified SSE stream broadcasting real-time change events from **all** APIs & file watcher |
| `GET` | `/api/events/recent` | Yes | Yes | Returns the latest recorded API activity, mutations, and change events (`limit=30`) |
| `GET` | `/ws` | — | Yes | Full-duplex WebSocket live sync & notification channel on Cloudflare Worker |
| `POST` | `/push/subscribe` | — | Yes | Stores Web Push subscriptions in Cloudflare KV (`env.PUSH_SUBSCRIPTIONS`) |
| `GET` | `/api/apify/items` | Yes | — | Fetches scraped YouTube dataset items (plus `/run`, `/log`, `/abort`, `/resurrect`) |
| `GET` | `/sitemap.xml` | — | Yes | Dynamic SEO XML sitemap reflecting the active deployment domain |

#### Quick API Examples

**Resolve a YouTube / YouTube Premium Video ID:**
```bash
curl "http://127.0.0.1:8000/api/youtube/resolve?v=wjZofJX0v4M"
```

**Add a Video Link & Sync to All Devices + APK:**
```bash
curl -X POST "http://127.0.0.1:8000/api/custom-videos" \
  -H "Content-Type: application/json" \
  -d '{"videoId":"LPZh9BOjkQs","title":"Large Language Models explained briefly","channel":"3Blue1Brown"}'
```

**Trigger Instant Reload Across Website, Cloudflare & APK:**
```bash
curl -X POST "http://127.0.0.1:8000/api/live-sync/reload" \
  -H "Content-Type: application/json" \
  -d '{"reason":"Deployed new UI update","hardReload":true}'
```

---

## Quick Start (Local Development)

### 1. Install & Run Frontend
```bash
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### 2. Run Real-Time AI & Sync Backend
```bash
pip install -r scripts/requirements.txt
python scripts/realtime_server.py
```
Backend runs on [http://127.0.0.1:8000](http://127.0.0.1:8000). Configure `GROQ_API_KEY` in `.env` for live LLM curation.

### 3. Launch All Services + Cloudflare Tunnel (Windows)
Double-click `Launch_App.bat`, or start the tunnel manually:
```powershell
.\cloudflared.exe tunnel --url http://127.0.0.1:3000 --http-host-header localhost:3000
```

---

## Deploy 24/7 on Cloudflare & Index on Google Search

1. **Deploy on Cloudflare Workers Static Assets** (configured in `wrangler.toml` & `cloudflare/worker.js`):
   ```bash
   npx wrangler login
   npm run build
   npx wrangler deploy
   ```
   Or import `SriKrishnaMishra/tube` in **Cloudflare Dashboard → Workers & Pages** (Build command: `npm run build`, Deploy command: `npx wrangler deploy`).
2. **Custom Domain (Optional)**: Point your purchased domain's nameservers to Cloudflare and add it under **Workers & Pages → `tube` → Settings → Domains & Routes → Add Custom Domain**.
3. **Google Search Indexing**:
   * `index.html` includes OpenGraph tags, structured JSON-LD schema, and verification meta support, alongside `public/robots.txt` and dynamic `/sitemap.xml`.
   * Add your live URL (`https://...`) in **Google Search Console**, verify ownership, submit `sitemap.xml`, and click **Request Indexing**.

---

## Project Documentation

* [Project Goal & Master Vision](./PROJECT_GOAL.md)
* [Technical Architecture](./ARCHITECTURE.md)
* [57-Category Developer Taxonomy](./TAXONOMY_57_DOMAINS.md)
* [Recommendation Engine Specification](./RECOMMENDATION_SYSTEM.md)
* [Agent Core Rules](./GEMINI.md)
