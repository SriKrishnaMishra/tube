# Task 01: 100% In-Portal Ad-Free Playback & CrashCourse Catalog

## Goal
Guarantee that every video across DevTube plays directly inside the website modal player (`VideoPlayerModal.tsx`) without redirecting visitors to external `youtube.com` pages, while seeding verified CrashCourse Computer Science & AI masterclasses.

## What Was Built
1. **Strict Zero-Redirect Sandboxed Embed (`src/components/VideoPlayerModal.tsx`)**:
   - Uses `<iframe sandbox="allow-scripts allow-same-origin allow-presentation allow-forms allow-storage-access-by-user-activation">` (intentionally omitting `allow-top-navigation` and `allow-popups`) with `referrerPolicy="strict-origin-when-cross-origin"`.
   - Passes `&origin=` only when `window.location.origin.startsWith('http')` so Capacitor/APK WebView contexts avoid YouTube Error `153`.
   - Listens to YouTube IFrame `postMessage` events (`infoDelivery`, `onStateChange`, `onError`):
     - **Pause (`playerState === 2`)**: Shows DevTube's bottom **Related Masterclasses Pause Shelf** (`isPausedOverlayVisible`) so paused clicks stay inside the portal.
     - **Ended (`playerState === 0`)**: Shows the full **Next Up Recommended** carousel with a 6-second auto-advance countdown.
     - **Embed Errors (`100`, `101`, `150`, `153`)**: Automatically retries `youtube-nocookie.com` (`clean-yt`), or opens an inline **Embed Error Auto-Recovery Overlay** with **Try Proxy Mirror** and **Play Related In-Portal** buttons.
2. **CrashCourse Computer Science & AI Seeded Content**:
   - Added `CrashCourse` (`id: 'crashcourse'`) to `DEFAULT_CURATED_CHANNELS` and `pl-crashcourse-cs-ai` in `src/components/curatedChannels.ts`.
   - Fixed `tax-5-20` (`fOvTtapxa9c`) and added verified CrashCourse episodes (`26QPDBe-NB8`, `-4E2-0sxVUM`, `DEHsvQ3Ylwg`, `zTi3_l5h5PQ`, `4qVRBYAdLAo`, `O5nskjZ_GoI`, `5TNAz1HYg18`) in `src/taxonomyVideos.ts`.

## Key Files
- `src/components/VideoPlayerModal.tsx`
- `src/components/curatedChannels.ts`
- `src/taxonomyVideos.ts`
