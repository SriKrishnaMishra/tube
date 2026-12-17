import { useState, useEffect } from 'react';
import { ContentRecord } from '../types';
import { inferTaxonomyMatch } from '../taxonomy';

export interface WatchProgressItem {
  videoId: string;
  id?: string;
  title: string;
  channel: string;
  thumbnailUrl?: string;
  category?: string;
  domain?: string;
  duration: number; // total duration in seconds
  currentTime: number; // playback position in seconds
  progressPercent: number; // 0 to 100
  lastWatchedAt: number; // Unix timestamp
  completed: boolean;
}

const STORAGE_KEY = 'devtube_watch_history_v1';
const HISTORY_UPDATE_EVENT = 'devtube-watch-history-updated';

// In-memory cache avoids re-parsing localStorage + sorting O(N log N) inside 200+ card .map() renders
let cachedHistory: WatchProgressItem[] | null = null;
let cachedProgressMap: Map<string, WatchProgressItem> | null = null;

function invalidateWatchCache(): void {
  cachedHistory = null;
  cachedProgressMap = null;
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!e.key || e.key === STORAGE_KEY) invalidateWatchCache();
  });
}

/**
 * Retrieve all saved watch history items ordered by most recently watched.
 */
export function getWatchHistory(): WatchProgressItem[] {
  if (typeof window === 'undefined') return [];
  if (cachedHistory !== null) return cachedHistory;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cachedHistory = [];
      cachedProgressMap = new Map();
      return cachedHistory;
    }
    const parsed: WatchProgressItem[] = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      cachedHistory = [];
      cachedProgressMap = new Map();
      return cachedHistory;
    }
    let didReclassify = false;
    const normalized = parsed.map((item) => {
      if (!item || !item.title) return item;
      const staleCat =
        !item.category ||
        item.category === 'General' ||
        item.category === '5G & real-time applications' ||
        item.category === 'Direct URL Stream' ||
        item.category === 'Live Channel Upload';
      if (staleCat) {
        const tax = inferTaxonomyMatch(item.title, item.channel || '');
        if (tax.confidence >= 9 && (tax.categoryName !== item.category || tax.domainName !== item.domain)) {
          didReclassify = true;
          return {
            ...item,
            domain: tax.domainName,
            category: tax.categoryName,
          };
        }
      }
      return item;
    });
    if (didReclassify) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      } catch {}
    }
    cachedHistory = normalized
      .filter((item) => item && typeof item.videoId === 'string' && item.videoId.length > 0)
      .map((item) => {
        const safeDur =
          typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration > 0
            ? item.duration
            : 600;
        const safeCur =
          typeof item.currentTime === 'number' && Number.isFinite(item.currentTime) && item.currentTime >= 0
            ? item.currentTime
            : 0;
        const safePct =
          typeof item.progressPercent === 'number' && Number.isFinite(item.progressPercent)
            ? Math.max(0, Math.min(100, item.progressPercent))
            : Math.min(100, Math.round((safeCur / safeDur) * 100));
        return {
          ...item,
          duration: safeDur,
          currentTime: safeCur,
          progressPercent: safePct,
          completed: typeof item.completed === 'boolean' ? item.completed : safePct >= 90,
          lastWatchedAt:
            typeof item.lastWatchedAt === 'number' && Number.isFinite(item.lastWatchedAt)
              ? item.lastWatchedAt
              : 0,
        };
      })
      .sort((a, b) => b.lastWatchedAt - a.lastWatchedAt);
    cachedProgressMap = new Map(cachedHistory.map((item) => [item.videoId, item]));
    return cachedHistory;
  } catch (err) {
    console.warn('[watchHistory] Failed to read watch history:', err);
    return [];
  }
}

/**
 * Get watch progress for a single video in O(1) from memoized cache.
 */
export function getWatchProgress(videoId: string): WatchProgressItem | null {
  if (!videoId) return null;
  if (!cachedProgressMap) {
    getWatchHistory();
  }
  return cachedProgressMap?.get(videoId) || null;
}

/**
 * Save or update watch progress for a video.
 */
export function saveWatchProgress(params: {
  videoId: string;
  title: string;
  channel: string;
  thumbnailUrl?: string;
  category?: string;
  domain?: string;
  duration?: number;
  currentTime: number;
}): void {
  if (typeof window === 'undefined' || !params.videoId) return;

  try {
    const currentList = [...getWatchHistory()];
    const existingIndex = currentList.findIndex((item) => item.videoId === params.videoId);
    const existingItem = existingIndex >= 0 ? currentList[existingIndex] : null;

    const rawDuration = Number(params.duration);
    const duration =
      Number.isFinite(rawDuration) && rawDuration > 0
        ? Math.round(rawDuration)
        : existingItem && Number.isFinite(existingItem.duration) && existingItem.duration > 0
        ? existingItem.duration
        : 600;

    const rawTime = Number(params.currentTime);
    const currentTime = Number.isFinite(rawTime) ? Math.max(0, rawTime) : 0;
    const progressPercent = Math.min(100, Math.max(0, Math.round((currentTime / duration) * 100)));
    const completed = progressPercent >= 90;

    const newItem: WatchProgressItem = {
      videoId: params.videoId,
      id: params.videoId,
      title: params.title,
      channel: params.channel,
      thumbnailUrl: params.thumbnailUrl || `https://i.ytimg.com/vi/${params.videoId}/hqdefault.jpg`,
      category: params.category || 'General',
      domain: params.domain || 'Software Development',
      duration,
      currentTime,
      progressPercent,
      lastWatchedAt: Date.now(),
      completed,
    };

    if (existingIndex >= 0) {
      currentList.splice(existingIndex, 1);
    }
    currentList.unshift(newItem);

    // Keep up to 60 most recent watched videos
    const trimmed = currentList.slice(0, 60);
    invalidateWatchCache();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));

    window.dispatchEvent(new CustomEvent(HISTORY_UPDATE_EVENT, { detail: { videoId: params.videoId } }));
  } catch (err) {
    console.warn('[watchHistory] Failed to save progress:', err);
  }
}

/**
 * Backfill verified video durations into saved watch history records.
 */
export function patchWatchHistoryDurations(durationMap: Record<string, number>): boolean {
  if (typeof window === 'undefined' || !durationMap) return false;
  const list = getWatchHistory();
  let changed = false;
  const updated = list.map((item) => {
    const resolved = durationMap[item.videoId];
    if (
      typeof resolved === 'number' &&
      Number.isFinite(resolved) &&
      resolved > 0 &&
      item.duration !== resolved
    ) {
      changed = true;
      const safeCurrentTime =
        typeof item.currentTime === 'number' && Number.isFinite(item.currentTime) && item.currentTime >= 0
          ? item.currentTime
          : 0;
      const progressPercent = Math.min(100, Math.max(0, Math.round((safeCurrentTime / resolved) * 100)));
      return {
        ...item,
        duration: resolved,
        currentTime: safeCurrentTime,
        progressPercent,
        completed: progressPercent >= 90,
      };
    }
    return item;
  });
  if (changed) {
    try {
      invalidateWatchCache();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent(HISTORY_UPDATE_EVENT, { detail: null }));
    } catch {}
  }
  return changed;
}

/**
 * Remove a single video from watch history.
 */
export function removeWatchProgress(videoId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const history = getWatchHistory().filter((item) => item.videoId !== videoId);
    invalidateWatchCache();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    window.dispatchEvent(new CustomEvent(HISTORY_UPDATE_EVENT, { detail: { videoId } }));
  } catch (err) {
    console.warn('[watchHistory] Failed to remove watch progress:', err);
  }
}

/**
 * Clear the entire watch history.
 */
export function clearWatchHistory(): void {
  if (typeof window === 'undefined') return;
  try {
    invalidateWatchCache();
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(HISTORY_UPDATE_EVENT, { detail: null }));
  } catch (err) {
    console.warn('[watchHistory] Failed to clear watch history:', err);
  }
}

/**
 * Format seconds, numeric string, or ISO-8601 duration into standard H:MM:SS or M:SS string.
 * Correctly displays multi-hour masterclasses (e.g. 21600s -> 6:00:00, 13900s -> 3:51:40).
 */
export function formatDuration(input?: number | string | null): string {
  if (input === undefined || input === null || input === '') return '0:00';

  let totalSeconds = 0;

  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) return '0:00';
    totalSeconds = Math.round(input);
  } else if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return '0:00';

    // If it's already a formatted time like "1:23:45" or "14:20"
    if (trimmed.includes(':')) {
      const parts = trimmed.split(':').map((p) => parseInt(p, 10));
      if (parts.every((p) => !isNaN(p))) {
        if (parts.length === 3) {
          totalSeconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
        } else if (parts.length === 2) {
          totalSeconds = parts[0] * 60 + parts[1];
        } else {
          return trimmed;
        }
      } else {
        return trimmed;
      }
    }
    // ISO 8601 duration (e.g. PT1H30M15S)
    else if (trimmed.startsWith('P') || trimmed.startsWith('p')) {
      const match = trimmed.toUpperCase().match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
      if (match) {
        const hrs = parseInt(match[1] || '0', 10);
        const mins = parseInt(match[2] || '0', 10);
        const secs = parseInt(match[3] || '0', 10);
        totalSeconds = hrs * 3600 + mins * 60 + secs;
      } else {
        const parsed = Number(trimmed);
        if (!isNaN(parsed)) totalSeconds = Math.round(parsed);
      }
    } else {
      const parsed = Number(trimmed);
      if (!isNaN(parsed) && parsed >= 0) {
        totalSeconds = Math.round(parsed);
      } else {
        return '0:00';
      }
    }
  }

  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);

  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Convert a WatchProgressItem to a standard ContentRecord for seamless playback in modal.
 */
export function watchItemToContentRecord(item: WatchProgressItem): ContentRecord {
  return {
    id: item.videoId,
    videoId: item.videoId,
    title: item.title,
    channel: item.channel,
    category: item.category || 'General',
    domain: item.domain || 'Software Development',
    duration: item.duration,
    thumbnailUrl: item.thumbnailUrl,
    timestamp: item.lastWatchedAt,
    source: 'home',
    url: `https://www.youtube.com/watch?v=${item.videoId}`,
  };
}

/**
 * React hook to access and subscribe to watch history updates in real-time.
 */
export function useWatchHistory(): {
  history: WatchProgressItem[];
  remove: (videoId: string) => void;
  clear: () => void;
} {
  const [history, setHistory] = useState<WatchProgressItem[]>(() => getWatchHistory());

  useEffect(() => {
    const handleUpdate = () => {
      setHistory(getWatchHistory());
    };
    window.addEventListener(HISTORY_UPDATE_EVENT, handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener(HISTORY_UPDATE_EVENT, handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  return {
    history,
    remove: removeWatchProgress,
    clear: clearWatchHistory,
  };
}

