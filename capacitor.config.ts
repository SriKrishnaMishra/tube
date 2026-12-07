/**
 * Capacitor 6 runtime configuration for the DevTube Android APK (`com.devtube.app`).
 *
 * Production Scheme & Navigation Safety:
 * - `server.androidScheme: 'https'` serves the local `dist/` bundle from `https://localhost`
 *   (no port), ensuring a secure WebView origin for Service Workers, Web Crypto, and
 *   YouTube iframe embed referrers while matching `isCapacitorNative()` in `src/utils/liveSync.ts`.
 * - `server.url` is intentionally omitted so the APK boots offline-first from `dist/`
 *   and works 24/7 even when offline or when a local dev server is stopped.
 * - `server.allowNavigation` restricts in-WebView navigation to verified YouTube embed
 *   origins and DevTube cloud/edge sync hosts, preventing arbitrary external redirects.
 *
 * Live Sync Boot Compatibility:
 * - `resolveSyncApiUrl()` in `src/utils/liveSync.ts` rewrites `/api/*` calls to the user's
 *   saved live sync origin (Netlify, Cloudflare Workers/Pages, TryCloudflare, or LAN FastAPI).
 * - `server.cleartext: true` preserves optional LAN HTTP FastAPI pairing (`http://192.168.x.x`)
 *   via QR code alongside HTTPS edge backends.
 */
const config = {
  appId: 'com.devtube.app',
  appName: 'DevTube',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: true,
    allowNavigation: [
      'youtube.com',
      '*.youtube.com',
      '*.youtube-nocookie.com',
      'youtu.be',
      'tubec.netlify.app',
      '*.netlify.app',
      '*.workers.dev',
      '*.pages.dev',
      '*.trycloudflare.com',
      '*.github.io',
    ],
  },
};

export default config;
