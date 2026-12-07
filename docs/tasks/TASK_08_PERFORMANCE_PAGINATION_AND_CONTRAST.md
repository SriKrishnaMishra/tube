# Task 08: Performance Optimization, Light-Mode Contrast & Card Pagination

## Goal
Optimize initial load and large-catalog rendering performance on mobile and desktop devices, ensure crisp Light Mode and Dark Mode contrast across telemetry and recommendation views, improve keyboard accessibility for video cards, and harden Groq curation and Role Roadmap video resolution.

## What Was Built
1. **On-Demand Lazy Catalog Loaders (`src/utils/lazyCatalog.ts`)**:
   - Exported `loadTaxonomyVideos()` using dynamic `import('../taxonomyVideos')` with promise caching and failure recovery (clearing the cached promise on error so retries succeed).
   - Exported `loadCuratedChannels()` using dynamic `import('../components/curatedChannels')` with promise caching, returning `CuratedCatalogData` (`{ channels, playlists }`) on demand without blocking initial boot.

2. **Card Pagination & Keyboard Accessibility (`src/components/ContentBrowser.tsx`)**:
   - Added `PAGE_SIZE = 24` card pagination (`visibleCount` state, reset automatically on filter or search changes) rendering 24 cards initially with a **`Show More (+24)`** (or remaining batch size) button and visible-count summary.
   - Made clickable video card bodies keyboard-accessible with `role="button"`, `tabIndex={0}`, `aria-label`, focus-visible rings, and `Enter` / `Space` key handling without nesting interactive footer buttons inside the clickable region.
   - Updated the direct-match fallback banner for crisp Light Mode and Dark Mode readability.

3. **Light/Dark Contrast, Groq Filtering/Errors & Roadmap Resolution (`src/components/AIRecommendations.tsx`, `src/components/Dashboard.tsx`)**:
   - **Dual-Theme Contrast**: Replaced dark-only hardcoded classes (`text-white`, `text-gray-300`, `bg-slate-900`, `bg-black/40`) across `Dashboard.tsx` (`StatCard`, `Continue Watching`, `AI Topic Mastery`, chart cards, `Top Creator Studios`, `Latest Masterclasses`) and `AIRecommendations.tsx` (header bar, mode pills, topic chips, roadmap tabs/steps, Groq assistant panel, strategy cards, and recommendation feed cards) with dual-mode Tailwind classes (`text-slate-900 dark:text-white`, `bg-white dark:bg-slate-900/80`, `border-slate-200 dark:border-white/10`, etc.).
   - **Keyboard Accessibility**: Added `role="button"`, `tabIndex={0}`, and `Enter` / `Space` handling to clickable cards in `Dashboard.tsx` and `AIRecommendations.tsx`.
   - **Pre-Filtered Groq Candidates & Inline Error Banner**: Updated `handleTriggerGroqCurate` in `AIRecommendations.tsx` to pre-filter candidate videos by active topic chip, domain, and subcategory (and prioritize goal keyword matches) before slicing the top 35 candidates, and added an inline `role="alert"` error/retry banner (`groqError` state with Retry and Dismiss actions) when `/api/recommendations/groq-curate` fails.
   - **Clean Role Roadmap Video Resolution**: Replaced blind `|| records[0]` fallbacks on `RoleRoadmap` steps with `findRoadmapStepMatch` + `searchUniversalYouTube` resolution (proactive background resolution for missing `suggestedVideoId` steps plus on-click `handlePlayRoadmapStep` fallback with loading state).
