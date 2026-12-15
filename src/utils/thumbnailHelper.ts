import React from 'react';

/**
 * Universal Thumbnail Resolver and Multi-tier Fallback Engine for DevTube.
 * Ensures every video card across the platform renders a high-quality, non-broken thumbnail.
 */

// Elegant, high-tech SVG fallback poster in case YouTube CDN fails completely
export const DEFAULT_DEV_POSTER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="100%" height="100%">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0a0c16"/>
      <stop offset="50%" stop-color="#111528"/>
      <stop offset="100%" stop-color="#07080e"/>
    </linearGradient>
    <linearGradient id="glow" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#6366f1"/>
      <stop offset="100%" stop-color="#10b981"/>
    </linearGradient>
  </defs>
  <rect width="640" height="360" fill="url(#bg)"/>
  <circle cx="320" cy="180" r="140" fill="#6366f1" opacity="0.08"/>
  <circle cx="320" cy="180" r="42" fill="url(#glow)" opacity="0.25"/>
  <circle cx="320" cy="180" r="32" fill="#13172c" stroke="rgba(255,255,255,0.15)" stroke-width="2"/>
  <polygon points="314,168 334,180 314,192" fill="#ffffff"/>
  <text x="320" y="246" text-anchor="middle" fill="#94a3b8" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif" font-size="14" font-weight="600" letter-spacing="1">DEVTUBE MASTERCLASS</text>
  <rect x="230" y="266" width="180" height="2" rx="1" fill="url(#glow)" opacity="0.7"/>
</svg>
`);

/**
 * Get the best canonical widescreen 16:9 thumbnail URL for any video.
 * Uses mqdefault.jpg (320x180) by default to eliminate YouTube's legacy 4:3 black letterbox bars.
 */
export function getVideoThumbnail(
  item?: { videoId?: string; thumbnailUrl?: string; url?: string } | string | null
): string {
  if (!item) return DEFAULT_DEV_POSTER;

  let vidId: string | null = null;

  if (typeof item === 'string') {
    const trimmed = item.trim();
    if (!trimmed) return DEFAULT_DEV_POSTER;

    // Direct 11-character video ID
    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
      vidId = trimmed;
    } else {
      vidId = extractIdFromUrl(trimmed);
      if (!vidId && trimmed.startsWith('http')) return trimmed;
    }
  } else {
    vidId = item.videoId && /^[a-zA-Z0-9_-]{11}$/.test(item.videoId) ? item.videoId : null;
    if (!vidId && item.url) {
      vidId = extractIdFromUrl(item.url);
    }

    // If item has a custom non-YouTube thumbnail URL (e.g. self-hosted/CDN), preserve it
    if (
      item.thumbnailUrl &&
      item.thumbnailUrl.startsWith('http') &&
      !item.thumbnailUrl.includes('ytimg.com') &&
      !item.thumbnailUrl.includes('youtube.com')
    ) {
      return item.thumbnailUrl;
    }
  }

  if (vidId) {
    // mqdefault is guaranteed to exist and is true 16:9 widescreen (320x180) with zero black bars
    return `https://i.ytimg.com/vi/${vidId}/mqdefault.jpg`;
  }

  return DEFAULT_DEV_POSTER;
}

/**
 * High-resolution 16:9 thumbnail resolver for Hero / Featured Watch Spotlight stages.
 * Uses maxresdefault.jpg (1280x720) with automatic progressive fallback via handleThumbnailError.
 */
export function getHighResThumbnail(
  item?: { videoId?: string; thumbnailUrl?: string; url?: string } | string | null
): string {
  const base = getVideoThumbnail(item);
  if (base.includes('i.ytimg.com/vi/') && base.endsWith('/mqdefault.jpg')) {
    return base.replace('/mqdefault.jpg', '/sddefault.jpg');
  }
  return base;
}

function extractIdFromUrl(url: string): string | null {
  const match = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

/**
 * Robust, 4-tier progressive fallback error handler for <img> elements.
 * Prevents broken image icons anywhere across the platform.
 */
export function handleThumbnailError(
  event: React.SyntheticEvent<HTMLImageElement>,
  videoId?: string
): void {
  const img = event.currentTarget;
  const stage = parseInt(img.dataset.fallbackStage || '0', 10);
  const cleanId = videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId) ? videoId : null;

  if (stage === 0 && cleanId) {
    // Tier 1: Try hqdefault.jpg
    img.dataset.fallbackStage = '1';
    img.src = `https://i.ytimg.com/vi/${cleanId}/hqdefault.jpg`;
  } else if (stage === 1 && cleanId) {
    // Tier 2: Try alternate YouTube CDN domain (img.youtube.com / 0.jpg)
    img.dataset.fallbackStage = '2';
    img.src = `https://img.youtube.com/vi/${cleanId}/0.jpg`;
  } else if (stage === 2 && cleanId) {
    // Tier 3: Try standard default (default.jpg)
    img.dataset.fallbackStage = '3';
    img.src = `https://i.ytimg.com/vi/${cleanId}/default.jpg`;
  } else {
    // Final Tier: Beautiful built-in SVG placeholder
    img.dataset.fallbackStage = '4';
    img.src = DEFAULT_DEV_POSTER;
  }
}
