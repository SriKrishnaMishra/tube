import { ContentRecord } from '../types';
import { getVideoThumbnail } from './thumbnailHelper';

const STORAGE_KEY = 'devtube-custom-videos';
const LEGACY_STORAGE_KEY = 'tracked-custom-videos';
export const CUSTOM_VIDEOS_UPDATED_EVENT = 'devtube-custom-videos-updated';
export const PLAYLISTS_UPDATED_EVENT = 'devtube-playlists-updated';

/**
 * Retrieves all custom-added videos from persistent localStorage.
 * Automatically migrates any legacy videos from tracked-custom-videos.
 */
export function getStoredCustomVideos(): ContentRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    let items: ContentRecord[] = raw ? JSON.parse(raw) : [];

    // Migrate from legacy tracked-custom-videos if present
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      try {
        const legacyItems: ContentRecord[] = JSON.parse(legacyRaw);
        if (Array.isArray(legacyItems) && legacyItems.length > 0) {
          const existingIds = new Set(items.map((i) => i.videoId));
          for (const item of legacyItems) {
            if (!existingIds.has(item.videoId)) {
              items.push(item);
              existingIds.add(item.videoId);
            }
          }
        }
      } catch (err) {
        console.warn('[customVideoStorage] Failed to migrate legacy items:', err);
      }
    }

    if (!Array.isArray(items)) return [];
    // Scrub unverified 720s (12:00) placeholder durations cleanly so backfill replaces them
    return items.map((it) => (it?.duration === 720 ? { ...it, duration: 0 } : it));
  } catch (err) {
    console.warn('[customVideoStorage] Failed to read custom videos:', err);
    return [];
  }
}

/**
 * Merges incoming server-synced custom videos into localStorage without overwriting local additions.
 */
export function mergeSyncedCustomVideos(remoteVideos: ContentRecord[]): boolean {
  if (!Array.isArray(remoteVideos) || remoteVideos.length === 0) return false;
  const current = getStoredCustomVideos();
  const byVideoId = new Map<string, ContentRecord>();

  for (const item of current) {
    if (item?.videoId) byVideoId.set(item.videoId, item);
  }

  let changed = false;
  for (const r of remoteVideos) {
    if (!r?.videoId) continue;
    const existing = byVideoId.get(r.videoId);
    const hasBetterDuration =
      Boolean(r.duration && r.duration > 0) &&
      (!existing?.duration || existing.duration === 720 || existing.duration === 600) &&
      r.duration !== existing?.duration;
    if (!existing || (r.timestamp || 0) > (existing.timestamp || 0) || hasBetterDuration) {
      byVideoId.set(r.videoId, {
        ...existing,
        ...r,
        duration: r.duration && r.duration > 0 ? r.duration : existing?.duration,
        thumbnailUrl: r.thumbnailUrl || existing?.thumbnailUrl || getVideoThumbnail(r.videoId),
      });
      changed = true;
    }
  }

  if (changed) {
    const merged = Array.from(byVideoId.values()).sort(
      (a, b) => (b.timestamp || 0) - (a.timestamp || 0)
    );
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(merged));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(CUSTOM_VIDEOS_UPDATED_EVENT));
      }
    } catch (err) {
      console.warn('[customVideoStorage] Failed to merge synced videos:', err);
    }
  }
  return changed;
}

/**
 * Persists a new or updated custom video into localStorage AND syncs to connected devices/APK.
 * Ensures the thumbnail and URL are canonical and unletterboxed.
 */
export function saveCustomVideo(
  input: Partial<ContentRecord> & { videoId: string; title: string },
  options: { syncToServer?: boolean } = { syncToServer: true }
): ContentRecord {
  const current = getStoredCustomVideos();
  const cleanId = input.videoId.trim();

  const record: ContentRecord = {
    id: input.id || `custom-${cleanId}-${Date.now()}`,
    videoId: cleanId,
    title: input.title.trim() || `YouTube Video (${cleanId})`,
    channel: input.channel?.trim() || 'YouTube Creator',
    domain: input.domain || 'AI & Machine Learning',
    category: input.category || 'Custom Masterclasses',
    subcategoryId: input.subcategoryId || 1,
    url: input.url || `https://www.youtube.com/watch?v=${cleanId}`,
    thumbnailUrl: getVideoThumbnail(cleanId),
    duration: input.duration || 0,
    timestamp: input.timestamp || Date.now(),
    source: 'search',
    tags: input.tags || ['custom', 'youtube-link'],
    viewCount: input.viewCount || 10000,
    likes: input.likes || 1500,
    startTime: input.startTime,
    isPremiumLink: input.isPremiumLink,
  };

  // Deduplicate by videoId: move to front
  const filtered = current.filter((r) => r.videoId !== cleanId);
  const updated = [record, ...filtered];

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(updated));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CUSTOM_VIDEOS_UPDATED_EVENT, { detail: record }));
    }
  } catch (err) {
    console.warn('[customVideoStorage] Failed to save custom video:', err);
  }

  // Push asynchronously to backend / SSE sync stream so APK & other browsers receive immediately
  if (options.syncToServer !== false && typeof fetch !== 'undefined') {
    fetch('/api/custom-videos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    }).catch(() => {});
  }

  return record;
}

/**
 * Removes a custom video by ID or videoId.
 */
export function deleteStoredCustomVideo(idOrVideoId: string): void {
  const current = getStoredCustomVideos();
  const updated = current.filter((r) => r.id !== idOrVideoId && r.videoId !== idOrVideoId);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(updated));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CUSTOM_VIDEOS_UPDATED_EVENT));
    }
  } catch (err) {
    console.warn('[customVideoStorage] Failed to delete custom video:', err);
  }

  if (typeof fetch !== 'undefined') {
    fetch(`/api/custom-videos/${encodeURIComponent(idOrVideoId)}`, {
      method: 'DELETE',
    }).catch(() => {});
  }
}

/**
 * Backfills verified durations onto any locally cached custom videos (replacing 12:00 / 720s placeholders).
 */
export function patchStoredCustomVideoDurations(durationMap: Record<string, number>): boolean {
  if (typeof window === 'undefined' || !durationMap) return false;
  const current = getStoredCustomVideos();
  let changed = false;
  const updated = current.map((item) => {
    const resolved = durationMap[item.videoId];
    if (resolved && resolved > 0 && item.duration !== resolved) {
      changed = true;
      return { ...item, duration: resolved };
    }
    return item;
  });
  if (changed) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent(CUSTOM_VIDEOS_UPDATED_EVENT));
    } catch {}
  }
  return changed;
}

/**
 * Pulls latest shared custom videos from backend if available.
 */
export async function pullCustomVideosFromServer(): Promise<void> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch('/api/custom-videos', { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      if (data && Array.isArray(data.items)) {
        mergeSyncedCustomVideos(data.items);
      }
    }
  } catch {
    // Offline or pure static mode — ignore silently
  }
}
