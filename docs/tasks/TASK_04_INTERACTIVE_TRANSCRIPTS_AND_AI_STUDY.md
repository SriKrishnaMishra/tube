# Task 04: Interactive Transcripts, Chapters, Transcript-Grounded AI & Flashcards

## Goal
Turn passive video watching into active study with searchable speech transcripts, timed chapter navigation, transcript-grounded AI takeaways, and spaced-repetition flashcards across 8 tech domains.

## What Was Built
1. **Speech Transcript & Chapter Extractor (`GET /api/youtube/transcript?v={id}`)**:
   - Queries YouTube InnerTube `/youtubei/v1/player` with multi-client fallback (`ANDROID`, `IOS`, `TVHTML5_SIMPLY_EMBEDDED_PLAYER` in `netlify/functions/api.mjs`, `cloudflare/worker.js`, and `scripts/realtime_server.py`).
   - Parses both TimedText v3 (`<p t="..." d="...">` in ms) and legacy `<text start="..." dur="...">` captions, plus description timestamp chapters.
2. **Transcript & Chapters Modal Tab (`src/components/VideoPlayerModal.tsx`)**:
   - `fetchYouTubeTranscript()` in `src/universalYouTubeSearch.ts`.
   - Interactive keyword search bar filters caption lines; clicking any chapter pill or transcript line seeks the in-portal video (`seekToTimestamp`).
3. **Transcript-Grounded AI Summary (`POST /api/video/summarize`)**:
   - Passes loaded caption excerpts (`transcript`) from `VideoPlayerModal.tsx` into `/api/video/summarize`.
   - `netlify/functions/api.mjs` attempts `qwen/qwen3.8-27b` then falls back cleanly to `llama-3.3-70b-versatile` before deterministic fallback.
4. **Developer Flashcards & 8-Domain Readiness (`src/utils/flashcardStorage.ts`, `src/components/FlashcardsView.tsx`)**:
   - Flip-card spaced-repetition study deck (`new` / `learning` / `mastered`), daily study streak tracking, custom card creation, 1-click **"Save Flashcard"** inside AI Takeaways, and 8-domain Interview Readiness bars.
