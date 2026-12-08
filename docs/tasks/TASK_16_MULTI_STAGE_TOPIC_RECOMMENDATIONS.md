# TASK 16: Multi-Stage Topic-Aware Video Recommendation Engine & Signal Fusion

## Overview
Upgraded DevTube's recommendation architecture to follow modern multi-stage industry design (Candidate Generation + TF-IDF Concept Matching + Weighted Taxonomy Affinity + Implicit Study Signals + Maximal Marginal Relevance Diversity Re-Ranking), connecting all previously siloed signals across Player, Search, Flashcards, Notes, Watch History, and Groq AI Curation.

## Key Engineering Improvements

### 1. Persistent Unified Signal Store ([src/utils/recommendationSignals.ts](../../src/utils/recommendationSignals.ts))
- Persists `view`, `like`, `save`, and `dismiss` interactions in `localStorage` (`devtube_user_interactions_v1`) instead of component-local ephemeral React state that reset when switching tabs.
- Fixes unlike/unsave behavior to cleanly remove `'like'`/`'save'` entries rather than emitting false `'dismiss'` penalties.
- Aggregates live signals across [watchHistory.ts](../../src/utils/watchHistory.ts) (completion ratio weighting & completed demotion), [socialStore.ts](../../src/utils/socialStore.ts) (followed creators & role), [flashcardStorage.ts](../../src/utils/flashcardStorage.ts) (due/learning review topics), [devNotes.ts](../../src/utils/devNotes.ts) (noted/bookmarked deep-study videos), and `deleted-video-ids`.

### 2. Multi-Stage Topic & MMR Diversity Engine ([src/recommendationEngine.ts](../../src/recommendationEngine.ts))
- **TF-IDF Topic Concept Matching**: Extracts normalized tech concepts (`extractTopicTokens`, `TOPIC_ALIASES`, IDF-weighted `weightedTopicSimilarity`) covering languages (`c++`, `c#`, `go`, `rust`, `python`) and AI/cloud stack terms (`rag`, `llm`, `langchain`, `claude`, `kubernetes`, `docker`, `nextjs`) while ignoring generic filler words.
- **Feed Engine (`rankRecommendations`)**:
  - Resolves `selectedDomain` slugs (`ai-ml`, `cloud-devops`) vs display names via `resolveDomainName()` so domain filtering never returns 0 items.
  - Eliminates catalog-skew cold-start pollution (`+1` per catalog entry removed), excludes blocked/deleted/dismissed items, accumulates multi-parent weights in `computeAffinityScores()`, and applies **MMR diversity re-ranking** (`lambda = 0.75`, `maxPerChannel = 2`).
- **Real-Time Video-to-Video Next-Up Engine (`rankVideoToVideoRecommendations`)**:
  - Powers [src/components/VideoPlayerModal.tsx](../../src/components/VideoPlayerModal.tsx) (`relatedVideos`), scoring live YouTube Up-Next + Catalog candidates by concept similarity, inferred `subcategoryId`, 1-hop taxonomy affinity edges, episode series progression (`#N+1` / `Part N+1`), followed creators, completed-video demotion, and **MMR diversity** (`lambda = 0.72`, `maxPerChannel = 3`) with explainable `reason` badges.

### 3. Taxonomy Inference & Alignment ([src/taxonomy.ts](../../src/taxonomy.ts), [src/store.ts](../../src/store.ts), [src/universalYouTubeSearch.ts](../../src/universalYouTubeSearch.ts))
- Added `resolveDomainName()` and `inferTaxonomyMatch()` in [src/taxonomy.ts](../../src/taxonomy.ts) using all 57 subcategories and weighted domain hint rules.
- Fixed mismatched `subcategoryId` values in `KNOWN_VIDEO_CATALOG` ([src/store.ts](../../src/store.ts)) and replaced hardcoded `subcategoryId: 1` across search/live-related normalization ([src/universalYouTubeSearch.ts](../../src/universalYouTubeSearch.ts)) and custom URL resolution ([src/components/VideoPlayerModal.tsx](../../src/components/VideoPlayerModal.tsx)).

### 4. Groq AI Curation Hardening ([src/components/AIRecommendations.tsx](../../src/components/AIRecommendations.tsx), [scripts/realtime_server.py](../../scripts/realtime_server.py), [netlify/functions/api.mjs](../../netlify/functions/api.mjs))
- Pre-ranks candidates with goal tokens + `rankRecommendations()` before slicing top 30 with `tags` & `duration` metadata for Groq `qwen/qwen3.8-27b`.
- Strips `<think>...</think>` blocks cleanly, filters out hallucinated `videoId`s not present in `candidates`, ignores stop-words in fallback scoring, and boosts categories related to `likedVideoIds`.

## Verification
- `python -m py_compile scripts/realtime_server.py` — passed.
- `npm run typecheck` — passed (`tsc --noEmit`).
- `npm test` — passed (`10/10` tests in `scripts/smoke-test.mjs`).
- `npm run build` — verified production Vite bundle build.
