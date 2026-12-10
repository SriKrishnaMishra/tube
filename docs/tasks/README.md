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
| [TASK_07_SUPABASE_AUTH_AND_CLOUD_DB.md](./TASK_07_SUPABASE_AUTH_AND_CLOUD_DB.md) | Optional Supabase Google OAuth / Magic Link auth & Postgres RLS cloud persistence | `supabaseClient.ts`, `AuthSyncPanel.tsx`, `supabase/schema.sql`, `.env.example` |
| [TASK_08_PERFORMANCE_PAGINATION_AND_CONTRAST.md](./TASK_08_PERFORMANCE_PAGINATION_AND_CONTRAST.md) | Lazy catalog helper, 24-card pagination, keyboard accessibility & light-mode contrast fixes | `lazyCatalog.ts`, `ContentBrowser.tsx`, `AIRecommendations.tsx`, `Dashboard.tsx` |
| [TASK_09_COMMUNITY_FEED_AND_STUDY_ROOMS.md](./TASK_09_COMMUNITY_FEED_AND_STUDY_ROOMS.md) | Build-in-Public demos feed, System Design/DSA challenges & Co-Watch Study Rooms | `communityFeedStore.ts`, `CommunityFeedView.tsx` |
| [TASK_10_INDIA_REGIONAL_LANGUAGE_HUBS.md](./TASK_10_INDIA_REGIONAL_LANGUAGE_HUBS.md) | 31 verified regional tutorials across Hindi/Hinglish, Tamil, Telugu, Bengali & Marathi | `indianTechHubs.ts`, `RegionalHubBanner.tsx` |
| [TASK_11_SIGNED_APK_AND_DEEP_LINK_INTENTS.md](./TASK_11_SIGNED_APK_AND_DEEP_LINK_INTENTS.md) | Signed APK release workflow, Gradle caching, Android App Links & YouTube Share intents | `.github/workflows/build-apk.yml`, `capacitor.config.ts` |
| [TASK_12_STITCH_FIGMA_UI_REDESIGN.md](./TASK_12_STITCH_FIGMA_UI_REDESIGN.md) | Stitch + Figma Studio UI skill & precision workspace redesign | `.agents/skills/stitch-figma-ui/SKILL.md`, `App.tsx`, `Sidebar.tsx`, `ChannelHub.tsx` |
| [TASK_13_VIDEO_CHANNEL_METADATA_SYNC.md](./TASK_13_VIDEO_CHANNEL_METADATA_SYNC.md) | 453-entry catalog YouTube oEmbed title/channel sync & creator playlist verification | `sync_catalog_metadata.py`, `store.ts`, `taxonomyVideos.ts`, `curatedChannels.ts` |
| [TASK_14_UNIFIED_SEARCH_ENGINE.md](./TASK_14_UNIFIED_SEARCH_ENGINE.md) | Fuzzy multi-field ranking, auto-debounced live search & `/api/search` backend parity | `searchEngine.ts`, `GlobalSearch.tsx`, `realtime_server.py`, `api.mjs`, `worker.js` |
| [TASK_15_LIVE_YOUTUBE_RELATED_AND_PLAYER_SYNC.md](./TASK_15_LIVE_YOUTUBE_RELATED_AND_PLAYER_SYNC.md) | Live YouTube `/api/youtube/related` harvester, iframe handshake & auto-add recommendations | `VideoPlayerModal.tsx`, `PasteLinkModal.tsx`, `universalYouTubeSearch.ts`, `/api/youtube/related` |
| [TASK_16_MULTI_STAGE_TOPIC_RECOMMENDATIONS.md](./TASK_16_MULTI_STAGE_TOPIC_RECOMMENDATIONS.md) | TF-IDF topic matching, persistent signals, MMR diversity & Groq curation hardening | `recommendationEngine.ts`, `recommendationSignals.ts`, `taxonomy.ts`, `AIRecommendations.tsx` |
| [TASK_17_APK_AND_MOBILE_UPDATE_NOTIFICATIONS.md](./TASK_17_APK_AND_MOBILE_UPDATE_NOTIFICATIONS.md) | SW `MOBILE_NOTIFICATION`, cold-boot APK release alerts, `POST_NOTIFICATIONS` & polling | `sw.js`, `liveSync.ts`, `cloudflareNotifications.ts`, `vite.config.js`, `build-apk.yml` |
| [TASK_18_REALTIME_AUTO_CHANNEL_INGESTION.md](./TASK_18_REALTIME_AUTO_CHANNEL_INGESTION.md) | Auto real-time YouTube channel uploads, WebSub webhooks, 57-category auto-tagging & alerts | `youtubeLiveFeed.mjs`, `liveChannelWatcher.ts`, `/api/feeds/live-uploads`, `/api/webhooks/youtube` |
| [TASK_19_YOUTUBE_BEATER_STUDIO_AND_TEAM_PLAYBOOK.md](./TASK_19_YOUTUBE_BEATER_STUDIO_AND_TEAM_PLAYBOOK.md) | 4-agent YouTube-Beater build: Watch Studio 2.0, Search Vault, Dev Bytes, Co-Watch Sync & Team Playbook | `VideoPlayerModal.tsx`, `studyQueue.ts`, `GlobalSearch.tsx`, `ContentBrowser.tsx`, `ChannelHub.tsx`, `AIRecommendations.tsx` |
| [TASK_20_8B_GLOBAL_GROWTH_AND_AI_AGENT_GATEWAY.md](./TASK_20_8B_GLOBAL_GROWTH_AND_AI_AGENT_GATEWAY.md) | 8B global onboarding, daily habit streak, viral `&t=` share, `llms.txt`, `/api/agent/*` & dynamic OG/JSON-LD | `QuickStartOnboardingBar.tsx`, `DailyHabitStrip.tsx`, `shareLink.ts`, `agentCatalog.mjs`, `og-video.js`, `llms.txt` |

## Verification Commands
```bash
npm run typecheck
npm test
npm run build
python scripts/audit_youtube_ids.py --fail-on-error
python scripts/sync_catalog_metadata.py --fail-on-mismatch
```
