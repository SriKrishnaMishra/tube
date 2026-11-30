import { useState, useEffect } from 'react';
import { ContentRecord } from '../types';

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

/**
 * Retrieve all saved watch history items ordered by most recently watched.
 */
export function getWatchHistory(): WatchProgressItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: WatchProgressItem[] = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => b.lastWatchedAt - a.lastWatchedAt);
  } catch (err) {
    console.warn('[watchHistory] Failed to read watch history:', err);
    return [];
  }
}

/**
 * Get watch progress for a single video.
 */
export function getWatchProgress(videoId: string): WatchProgressItem | null {
  if (!videoId) return null;
  const history = getWatchHistory();
  return history.find((item) => item.videoId === videoId) || null;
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
    const currentList = getWatchHistory();
    const duration = params.duration && params.duration > 0 ? params.duration : 600;
    const currentTime = Math.max(0, params.currentTime);
    const progressPercent = Math.min(100, Math.round((currentTime / duration) * 100));
    const completed = progressPercent >= 90;

    const existingIndex = currentList.findIndex((item) => item.videoId === params.videoId);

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
      currentList[existingIndex] = newItem;
    } else {
      currentList.unshift(newItem);
    }

    // Keep up to 60 most recent watched videos
    const trimmed = currentList.slice(0, 60);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));

    window.dispatchEvent(new CustomEvent(HISTORY_UPDATE_EVENT, { detail: { videoId: params.videoId } }));
  } catch (err) {
    console.warn('[watchHistory] Failed to save progress:', err);
  }
}

/**
 * Remove a single video from watch history.
 */
export function removeWatchProgress(videoId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const history = getWatchHistory().filter((item) => item.videoId !== videoId);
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
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(HISTORY_UPDATE_EVENT, { detail: null }));
  } catch (err) {
    console.warn('[watchHistory] Failed to clear watch history:', err);
  }
}

/**
 * Format seconds into HH:MM:SS or MM:SS string.
 */
export function formatDuration(seconds: number): string {
  if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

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

