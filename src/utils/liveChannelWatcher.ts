import { useEffect, useRef, useState, useCallback } from 'react';
import { ContentRecord } from '../types';
import { DEFAULT_CURATED_CHANNELS } from '../components/curatedChannels';
import { getFollowedChannelIds, SOCIAL_UPDATED_EVENT } from './socialStore';
import { fetchLiveChannelUploads } from '../universalYouTubeSearch';
import { dispatchMobileAlert } from './liveSync';

const LIVE_UPLOADS_STORAGE_KEY = 'devtube_live_channel_uploads_v1';
const SEEN_UPLOADS_STORAGE_KEY = 'devtube_seen_channel_uploads_v1';
const LIVE_POLL_INTERVAL_MS = 90_000;
const RECENT_UPLOAD_WINDOW_MS = 48 * 3600 * 1000;

const PRIORITY_HANDLES = [
  '@krishnaik06',
  '@piyushgargdev',
  '@chaiaurcode',
  '@CodeWithHarry',
  '@AndrejKarpathy',
  '@Fireship',
  '@ByteByteGo',
  '@NeetCode',
  '@freecodecamp',
  '@t3dotgg',
  '@ThePrimeagen',
  '@statquest',
  '@TechWorldwithNana',
  '@NetworkChuck',
  '@hnasr',
];

interface SeenUploadsState {
  initialized: boolean;
  seenIds: string[];
  lastCheckedAt: number;
}

export function getTrackedLiveChannelHandles(): string[] {
  const followedIds = new Set(getFollowedChannelIds());
  const byId = new Map(DEFAULT_CURATED_CHANNELS.map((ch) => [ch.id, ch.handle]));
  const followedHandles: string[] = [];

  for (const id of followedIds) {
    const h = byId.get(id);
    if (h) followedHandles.push(h);
  }

  return Array.from(new Set([...followedHandles, ...PRIORITY_HANDLES])).slice(0, 16);
}

export function getCachedLiveChannelUploads(): ContentRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LIVE_UPLOADS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCachedLiveChannelUploads(uploads: ContentRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getCachedLiveChannelUploads();
    const byVid = new Map<string, ContentRecord>();
    for (const item of [...uploads, ...existing]) {
      if (item?.videoId && !byVid.has(item.videoId)) {
        byVid.set(item.videoId, item);
      }
    }
    const sorted = Array.from(byVid.values())
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
      .slice(0, 48);
    localStorage.setItem(LIVE_UPLOADS_STORAGE_KEY, JSON.stringify(sorted));
  } catch {}
}

function readSeenState(): SeenUploadsState {
  if (typeof window === 'undefined') {
    return { initialized: false, seenIds: [], lastCheckedAt: 0 };
  }
  try {
    const raw = localStorage.getItem(SEEN_UPLOADS_STORAGE_KEY);
    if (!raw) return { initialized: false, seenIds: [], lastCheckedAt: 0 };
    const parsed = JSON.parse(raw);
    return {
      initialized: Boolean(parsed?.initialized),
      seenIds: Array.isArray(parsed?.seenIds) ? parsed.seenIds : [],
      lastCheckedAt: Number(parsed?.lastCheckedAt) || 0,
    };
  } catch {
    return { initialized: false, seenIds: [], lastCheckedAt: 0 };
  }
}

function writeSeenState(state: SeenUploadsState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      SEEN_UPLOADS_STORAGE_KEY,
      JSON.stringify({
        initialized: true,
        seenIds: state.seenIds.slice(-300),
        lastCheckedAt: state.lastCheckedAt,
      })
    );
  } catch {}
}

async function notifyForNewUploads(uploads: ContentRecord[]): Promise<void> {
  if (!uploads.length) return;
  const now = Date.now();
  const state = readSeenState();
  const seenSet = new Set(state.seenIds);
  const unseen = uploads.filter((u) => u.videoId && !seenSet.has(u.videoId));

  if (unseen.length === 0) {
    writeSeenState({ initialized: true, seenIds: state.seenIds, lastCheckedAt: now });
    return;
  }

  // On very first baseline run, emit at most 1 recent alert (<48h) so the user isn't spammed.
  // On subsequent live checks, emit up to 3 newly arrived channel upload alerts.
  const toNotify = !state.initialized
    ? unseen.filter((u) => now - (u.timestamp || 0) <= RECENT_UPLOAD_WINDOW_MS).slice(0, 1)
    : unseen.slice(0, 3);

  for (const item of toNotify) {
    await dispatchMobileAlert({
      id: `live-upload-${item.videoId}`,
      title: `New Video from ${item.channel}`,
      message: `${item.title} • ${item.category}`,
      type: 'video',
      url: `/?v=${encodeURIComponent(item.videoId)}`,
      tag: `devtube-channel-${item.videoId}`,
    });
  }

  const nextSeen = Array.from(new Set([...state.seenIds, ...unseen.map((u) => u.videoId)]));
  writeSeenState({
    initialized: true,
    seenIds: nextSeen,
    lastCheckedAt: now,
  });
}

export function useLiveChannelWatcher(onUploadsReady: (uploads: ContentRecord[]) => void) {
  const [isSyncingLiveChannels, setIsSyncingLiveChannels] = useState(false);
  const [lastLiveSyncAt, setLastLiveSyncAt] = useState<number | null>(null);
  const [liveUploadsCount, setLiveUploadsCount] = useState<number>(() => getCachedLiveChannelUploads().length);
  const onUploadsReadyRef = useRef(onUploadsReady);
  onUploadsReadyRef.current = onUploadsReady;

  const isRunningRef = useRef(false);
  const lastSyncRef = useRef(0);

  const syncLiveChannels = useCallback(async (force = false) => {
    if (typeof window === 'undefined' || isRunningRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const now = Date.now();
    if (!force && now - lastSyncRef.current < 15_000) return;

    isRunningRef.current = true;
    lastSyncRef.current = now;
    setIsSyncingLiveChannels(true);

    try {
      const handles = getTrackedLiveChannelHandles();
      const result = await fetchLiveChannelUploads(handles, { limit: 30, force });
      if (result.uploads.length > 0) {
        saveCachedLiveChannelUploads(result.uploads);
        const merged = getCachedLiveChannelUploads();
        setLiveUploadsCount(merged.length);
        onUploadsReadyRef.current(merged);
        await notifyForNewUploads(result.uploads);
      }
      setLastLiveSyncAt(result.fetchedAt || Date.now());
    } finally {
      isRunningRef.current = false;
      setIsSyncingLiveChannels(false);
    }
  }, []);

  useEffect(() => {
    const cached = getCachedLiveChannelUploads();
    if (cached.length > 0) {
      setLiveUploadsCount(cached.length);
      onUploadsReadyRef.current(cached);
    }

    void syncLiveChannels(false);

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncLiveChannels(false);
      }
    }, LIVE_POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncLiveChannels(false);
      }
    };
    const onOnline = () => void syncLiveChannels(false);
    const onSocialUpdate = () => void syncLiveChannels(true);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener(SOCIAL_UPDATED_EVENT, onSocialUpdate);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener(SOCIAL_UPDATED_EVENT, onSocialUpdate);
    };
  }, [syncLiveChannels]);

  return {
    isSyncingLiveChannels,
    lastLiveSyncAt,
    liveUploadsCount,
    refreshLiveChannels: () => syncLiveChannels(true),
  };
}
