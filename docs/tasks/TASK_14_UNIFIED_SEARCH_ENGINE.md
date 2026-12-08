# TASK 14: Unified Search Engine & Backend `/api/search` Parity

## Overview
Audited and upgraded DevTube's end-to-end search pipeline across the in-memory fuzzy ranking engine, universal YouTube search client, `GlobalSearch` command bar UI, and all three backend `/api/search` implementations (FastAPI, Netlify Functions, Cloudflare Worker).

## Key Improvements

### 1. Accurate Fuzzy, Alias & Cross-Field Ranking (`src/searchEngine.ts`, `src/universalYouTubeSearch.ts`)
- **Video-ID Deduplication**: `RealtimeSearchEngine.search()` deduplicates results by `videoId` across both empty-query defaults and scored searches, retaining the highest-scoring record (and richer metadata on tie).
- **Token & Alias Preservation**: `extractTokens()` preserves `+` and `#` (fixing `c++`, `c#`) and retains short developer tokens (`c`, `r`, `go`, `ai`, `ml`, `db`, `ui`, `os`, `js`, `ts`, `py`). Expanded `COMMON_ALIASES` with `cpp`, `csharp`, `golang`, `llm`, `nextjs`, `nodejs`, `dsa`, and `tf`.
- **Independent Multi-Field & Cross-Field Scoring**: Replaced mutually exclusive `else if` phrase checks with independent scoring across `title`, `channel`, `category`, `domain`, and `tags`, plus space-normalized compact matching (`codewithharry` / `CodeWithHarry`, `takeuforward` / `Take U Forward`), bounded Levenshtein fuzzy tolerance for minor typos, and cross-field `channel + title` synergy boosts for queries like `"fireship docker"` or `"karpathy gpt"`.
- **Clean Fallback Delegation**: `generateIntelligentFallbackCards()` delegates to a cached `RealtimeSearchEngine` over the deduplicated `KNOWN_VIDEO_CATALOG + TAXONOMY_VIDEOS` pool and returns `[]` when zero catalog cards match (removing the legacy bogus `Gjnup-PuquQ` fake search card).
- **Abortable Universal Search**: `searchUniversalYouTube(query, signal?)` propagates `AbortSignal` into both `/api/search` and Invidious mirror fetches, validates 11-character `videoId`s, deduplicates results, and infers domains across all 8 DevTube domains.

### 2. Debounced Live Search & Unified Keyboard Navigation (`src/components/GlobalSearch.tsx`)
- **Auto-Debounced Live Search (`350ms`)**: Automatically queries `searchUniversalYouTube` when `isOpen && query.trim().length >= 2 && !directVideoId`, guarded by `AbortController` and a monotonic request sequence counter (`liveRequestSeqRef`) to drop stale responses.
- **Deduplicated Combined Results**: Filters `liveResults` against local `results` by `videoId` (`dedupedLiveResults`) and displays both **Catalog Matches** and **Live YouTube Results** together.
- **Unified Keyboard Navigation**: `ArrowDown`, `ArrowUp`, `Enter`, and mouse hover operate seamlessly across the combined `navItems` array (`results` + `dedupedLiveResults`) with `scrollIntoView({ block: 'nearest' })`.
- **Dynamic Curated Creator Lookup**: Lazily hydrates `DEFAULT_CURATED_CHANNELS` via `loadCuratedChannels()` merged with seed creators (including `CrashCourse`, `StatQuest`, `Take U Forward`, `Apna College`, `Telusko`, `Web Dev Simplified`, etc.), using boundary-aware scoring so short queries like `"ai"` do not false-match unrelated creator names.
- **Figma Studio UI Parity**: Uses flat `#18181C`/`#202026` dark and white/zinc light surfaces, `1px` hairline borders, `#0D99FF` primary accents, `#10B981` live indicators, and crisp Lucide icons.

### 3. Backend `/api/search` Parity (`scripts/realtime_server.py`, `netlify/functions/api.mjs`, `cloudflare/worker.js`)
- **Dual Renderer Parsing**: Supports both `videoRenderer` and `lockupViewModel` (filtering for `LOCKUP_CONTENT_TYPE_VIDEO`) in YouTube `ytInitialData` HTML parsing so A/B-tested search layouts are captured reliably.
- **Normalized Metadata & Deduplication**: Validates 11-character `videoId`s, deduplicates by `videoId`, parses compact view counts (`K`/`M`/`B`), parses durations (`HH:MM:SS` / `MM:SS` / `SS` and thumbnail overlays), and populates `domain` via lightweight keyword inference across the 8 DevTube domains.
- **Smoke Test Coverage (`scripts/smoke-test.mjs`)**: Added automated verification for Netlify and Cloudflare `/api/search` empty-query handling, dual `videoRenderer` + `lockupViewModel` parsing, playlist filtering, and `videoId` deduplication.

## Verification
- `npm run typecheck` — passed (`tsc --noEmit`).
- `npm test` — passed (8/8 tests in `scripts/smoke-test.mjs`).
- `npm run build` — verified production bundle build.
- Python syntax & parser check (`python -m py_compile scripts/realtime_server.py` + `_extract_yt_search_matches_from_html`) — passed.
