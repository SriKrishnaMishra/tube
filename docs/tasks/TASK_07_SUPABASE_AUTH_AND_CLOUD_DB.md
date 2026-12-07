# Task 07: Supabase Auth & Persistent Cloud DB Layer (Milestone #1)

## Goal
Establish Milestone #1 for DevTube (`RecTracker`): a non-breaking Supabase Auth and PostgreSQL persistence layer with strict Row Level Security (RLS), zero-config `localStorage` fallback when environment variables are absent, and a self-contained Cloud Auth & Sync UI panel — while preserving DevTube's ad-free, zero-YouTube-redirect playback architecture.

## What Was Built

1. **Supabase Client & Graceful Local Fallback (`src/utils/supabaseClient.ts`)**
   - Reads `import.meta.env.VITE_SUPABASE_URL` and `import.meta.env.VITE_SUPABASE_ANON_KEY` (using `@supabase/supabase-js` `^2.98.0`).
   - Validates against blank or placeholder values via `isSupabaseConfigured()` and lazily instantiates a singleton browser client in `getSupabaseClient()`.
   - **Authentication Helpers**:
     - `signInWithMagicLink(email)`: Passwordless OTP email flow with `emailRedirectTo` set to `window.location.origin`.
     - `signInWithGoogleOAuth()`: Google OAuth login via `supabase.auth.signInWithOAuth`.
     - `signOutCloudUser()`: Signs out of the Supabase session (no-ops cleanly in local mode).
     - `getCloudUser()` & `onCloudAuthStateChange(callback)`: Inspects and subscribes to active Supabase user sessions.
   - **Cloud Sync Helpers (with `localStorage` Fallback)**:
     - `syncCloudFollow(channelId, following)`: Updates `devtube_followed_channels_v1` immediately and upserts/deletes in `channel_follows` when authenticated.
     - `syncCloudComment(comment)`: Updates `devtube_video_discussions_v1` and upserts into `video_comments` when authenticated.
     - `pullCloudProfileSnapshot()`: Fetches `profiles`, `channel_follows`, `video_comments`, `watch_progress`, and `flashcards`, merging non-destructively with local state and dispatching `devtube-social-updated`, `devtube-watch-history-updated`, and `devtube-flashcards-updated` events.

2. **PostgreSQL Schema & Row Level Security (`supabase/schema.sql`)**
   - Provisioned 5 tables with indexes, constraints, and `updated_at` triggers:
     - `public.profiles` (with `handle_new_user()` trigger on `auth.users` signup; public read, owner-only insert/update).
     - `public.channel_follows` (unique `(user_id, channel_id)`; strict `auth.uid() = user_id` CRUD).
     - `public.video_comments` (supports client-generated `cmt-...` IDs, timestamps, code snippets, and upvotes; public read, owner-only write/delete).
     - `public.watch_progress` (unique `(user_id, video_id)`; strict `auth.uid() = user_id` CRUD).
     - `public.flashcards` (supports `fc-...` IDs and `new` / `learning` / `mastered` states; strict `auth.uid() = user_id` CRUD).

3. **Environment Documentation (`.env.example`)**
   - Documented `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` with blank defaults (no fake secrets) so local development runs cleanly without requiring cloud credentials upfront.

4. **Cloud Auth & Sync UI Card (`src/components/AuthSyncPanel.tsx`)**
   - Renders three adaptive states:
     - **Setup Checklist (`localStorage` Fallback Mode)**: Displayed when env vars are unset, walking developers through applying `supabase/schema.sql`, enabling providers, setting `.env`, and restarting Vite, while showing live local snapshot counters.
     - **Sign-In Card**: One-click **Continue with Google** OAuth button and **Passwordless Magic Link** email form with inline validation and feedback banners.
     - **Authenticated Status Card**: Displays verified user details, auth provider, synced entity counts (`Followed Hubs`, `Watch History`, `Flashcards`, `Q&A Comments`), manual **Sync Cloud Snapshot** refresh, and **Sign Out**.

## Verification
- Verified TypeScript compilation across the workspace (`npm run typecheck` / `tsc --noEmit`).
- Confirmed all Supabase client calls gracefully fall back to `localStorage` when `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are unset.
