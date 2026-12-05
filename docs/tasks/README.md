# DevTube Per-Task Engineering Documentation

This directory maintains one dedicated Markdown specification for every completed feature and system upgrade in **DevTube (`https://tubec.netlify.app`)**.

| Task Doc | Scope | Key Modules |
| :--- | :--- | :--- |
| [TASK_01_IN_PORTAL_PLAYBACK_AND_CRASHCOURSE.md](./TASK_01_IN_PORTAL_PLAYBACK_AND_CRASHCOURSE.md) | 100% ad-free modal playback, pause shelf, embed failover & CrashCourse catalog | `VideoPlayerModal.tsx`, `curatedChannels.ts`, `taxonomyVideos.ts` |
| [TASK_02_ONE_URL_PLAYLIST_IMPORTER.md](./TASK_02_ONE_URL_PLAYLIST_IMPORTER.md) | Extract & import full YouTube series from 1 playlist URL | `ChannelHub.tsx`, `PasteLinkModal.tsx`, `/api/playlist/resolve` |
| [TASK_03_YOUTUBE_HEALTH_AND_LIVE_SEARCH.md](./TASK_03_YOUTUBE_HEALTH_AND_LIVE_SEARCH.md) | 283/283 verified IDs, CI health workflow, live YouTube search & `@handle` channel sync | `audit_youtube_ids.py`, `youtube-health-check.yml`, `/api/search`, `/api/channel/resolve` |
| [TASK_04_INTERACTIVE_TRANSCRIPTS_AND_AI_STUDY.md](./TASK_04_INTERACTIVE_TRANSCRIPTS_AND_AI_STUDY.md) | Searchable captions, chapters, transcript-grounded Groq AI summaries & Flashcards | `FlashcardsView.tsx`, `flashcardStorage.ts`, `/api/youtube/transcript` |
| [TASK_05_CROSS_DEVICE_AND_MOBILE_REALTIME_SYNC.md](./TASK_05_CROSS_DEVICE_AND_MOBILE_REALTIME_SYNC.md) | Cross-device sync codes/links, mobile foreground recovery, SSE/polling & phone notifications | `liveSync.ts`, `cloudSync.ts`, `LiveSyncModal.tsx`, `NotificationCenter.tsx` |
| [TASK_06_SOCIAL_COMMUNITY_AND_PERFORMANCE_V2.md](./TASK_06_SOCIAL_COMMUNITY_AND_PERFORMANCE_V2.md) | Creator Follow, Bharat/Global filters, Community Q&A, lazy chunking, SEO & smoke tests | `socialStore.ts`, `ErrorBoundary.tsx`, `vite.config.js`, `smoke-test.mjs` |

## Verification Commands
```bash
npm run typecheck
npm test
npm run build
python scripts/audit_youtube_ids.py --fail-on-error
```
