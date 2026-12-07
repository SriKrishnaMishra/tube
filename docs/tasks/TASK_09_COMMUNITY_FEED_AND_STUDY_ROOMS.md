# Task 09: India & Global Developer Community Feed & Live Co-Watch Study Rooms

## Goal
Build Milestone #3 for **DevTube (`RecTracker`)**: an interactive **India & Global Developer Community Feed** and **Live Co-Watch Study Rooms** module where developers share build-in-public demos, system design architecture notes, weekly Blind 75 / LLM engineering challenges, and host synchronized co-watch rooms with 100% ad-free in-portal playback (`onPlayInModal`).

---

## What Was Built

### 1. Community Feed & Co-Watch Sync Store (`src/utils/communityFeedStore.ts`)
- **Data Models**:
  - `CommunityPost`: `id`, `type` (`'demo' | 'architecture' | 'challenge' | 'question'`), `title`, `body`, `authorName`, `authorHandle`, `cityTag`, `languageTag`, `videoId?`, `codeSnippet?`, `upvotes`, `createdAt`.
  - `StudyRoom`: `id`, `title`, `topic`, `hostName`, `videoId`, `participantsCount`, `language`, `createdAt?`, `lastActiveAt?`.
- **Seeded Starter Content**:
  - System Design Architecture note (`seed-post-arch-1`): Multi-tenant SSE fan-out with bounded ring-buffer replay and TypeScript snippet.
  - Build-in-Public Demo (`seed-post-demo-1`) with verified video ID `wjZofJX0v4M` (*Transformers, the tech behind LLMs | Deep Learning Chapter 5*).
  - Weekly Blind 75 + LLM Engineering Challenge (`seed-post-challenge-1`): Sliding window token bucket + Longest Substring Without Repeating Characters.
  - NLP Foundations Q&A (`seed-post-question-1`) with verified video ID `fOvTtapxa9c` (*Natural Language Processing: Crash Course Computer Science #36*).
  - Two seeded Study Rooms (`room-transformers-blr` and `room-nlp-foundations`).
- **Persistence (`localStorage`)**:
  - `COMMUNITY_FEED_STORAGE_KEY` (`devtube_community_feed_v1`)
  - `STUDY_ROOMS_STORAGE_KEY` (`devtube_study_rooms_v1`)
- **Store Actions & Cross-Tab Sync**:
  - `getCommunityPosts()`, `createCommunityPost()`, `upvoteCommunityPost()`
  - `getStudyRooms()`, `createStudyRoom()`, `joinStudyRoom()`, `leaveStudyRoom()`, `buildStudyRoomShareUrl()`
  - `BroadcastChannel` live co-watch sync via `COWATCH_BROADCAST_CHANNEL` (`devtube-cowatch-room`) with `broadcastCoWatchEvent()`, `syncStudyRoomPlayback()`, and `subscribeCoWatchSync()` (plus `storage` event fallback).

### 2. Community Feed & Co-Watch UI (`src/components/CommunityFeedView.tsx`)
- **Props**: `{ records: ContentRecord[]; onPlayInModal?: (record: ContentRecord) => void }`.
- **4 Core Navigation Tabs + Region & Keyword Filters**:
  - **All Posts**
  - **Build-in-Public Demos**
  - **System Design & DSA Challenges**
  - **Live Co-Watch Study Rooms**
  - Region filter chips (`All Hubs`, `India Hubs`, `Global`) and real-time search across titles, authors, cities, and tech stacks.
- **Interactive Post Composer & Feed Cards**:
  - Create posts across all 4 types (`demo`, `architecture`, `challenge`, `question`) with city/language tags, optional code snippet, and optional YouTube URL / 11-char ID attachment (resolved via `extractYouTubeVideoId` or catalog selector).
  - One-click upvoting, syntax-highlighted code snippet preview with copy button, and 1-click **"▶ Watch Demo In-Portal"** button that resolves a `ContentRecord` and opens inside `onPlayInModal` (zero external YouTube redirects).
- **Live Co-Watch Study Rooms**:
  - Create a room with topic, host, language, and verified video attachment.
  - Copy shareable `?room=<id>` invite link (`buildStudyRoomShareUrl`); opening a `?room=<id>` URL auto-selects the Study Rooms tab and highlights the invited room.
  - **"Launch & Co-Watch In-Portal"** joins the room, emits `BroadcastChannel` presence/playback sync events on `devtube-cowatch-room`, and launches the video directly inside `onPlayInModal`.
  - Uses `getVideoThumbnail()` and `handleThumbnailError()` from `src/utils/thumbnailHelper.ts` for resilient 16:9 thumbnail loading.

---

## Verification
- `npm run typecheck` (`tsc --noEmit`): Passed with zero errors.
- `npm run build` (`vite build`): Succeeded (`✓ built in 9.96s`).
- Confirmed zero `target="_blank"` external YouTube redirects in all new files.
- Confirmed only assigned files were created (`src/utils/communityFeedStore.ts`, `src/components/CommunityFeedView.tsx`, `docs/tasks/TASK_09_COMMUNITY_FEED_AND_STUDY_ROOMS.md`).
