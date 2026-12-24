import { useEffect, useRef, useState, useCallback } from 'react';
import { ContentRecord } from '../types';
import { DEFAULT_CURATED_CHANNELS } from '../components/curatedChannels';
import { getFollowedChannelIds, SOCIAL_UPDATED_EVENT } from './socialStore';
import { fetchLiveChannelUploads } from '../universalYouTubeSearch';
import { hydrateVideoMetadataBatch } from '../services/youtube/ingest';
import { publishRecommendationBatch } from '../services/realtime/recStream';
import { dispatchMobileAlert } from './liveSync';
import { inferTaxonomyMatch, isDeveloperContent } from '../taxonomy';
import { assertChannelMapping, isStrictTechVideo } from './roleTracks';
import { getUserPreferences } from './userPreferences';
import { getStoredCustomVideos, patchStoredCustomVideoDurations } from './customVideoStorage';
import { getWatchHistory, patchWatchHistoryDurations } from './watchHistory';

const LIVE_UPLOADS_STORAGE_KEY = 'devtube_live_channel_uploads_v2';
const LEGACY_LIVE_UPLOADS_KEY = 'devtube_live_channel_uploads_v1';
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

const MAX_POLL_CHANNELS_PER_SYNC = 45;

export function getTrackedLiveChannelHandles(
  rotationIndex = 0,
  maxHandles = MAX_POLL_CHANNELS_PER_SYNC
): string[] {
  const followedIds = new Set(getFollowedChannelIds());
  const byId = new Map(DEFAULT_CURATED_CHANNELS.map((ch) => [ch.id, ch]));
  const seenKeys = new Set<string>();

  const registerChannel = (ch?: { handle?: string; youtubeChannelId?: string }) => {
    if (!ch) return;
    if (ch.youtubeChannelId?.trim()) seenKeys.add(ch.youtubeChannelId.trim().toLowerCase());
    if (ch.handle?.trim()) seenKeys.add(ch.handle.trim().toLowerCase().replace(/^@+/, ''));
  };

  const isExcluded = (val?: string) => !val || !val.trim() || val.trim().toLowerCase() === '@crashcourse';

  const byHandle = new Map(
    DEFAULT_CURATED_CHANNELS.filter((ch) => ch.handle).map((ch) => [
      ch.handle!.toLowerCase().replace(/^@+/, ''),
      ch,
    ])
  );

  const prioritized: string[] = [];

  const pushUnique = (rawKey?: string, ch?: { handle?: string; youtubeChannelId?: string }) => {
    if (isExcluded(rawKey)) return;
    const key = rawKey!.trim();
    const norm = key.toLowerCase().replace(/^@+/, '');
    if (seenKeys.has(norm)) return;
    if (ch?.youtubeChannelId && seenKeys.has(ch.youtubeChannelId.trim().toLowerCase())) return;
    if (ch?.handle && seenKeys.has(ch.handle.trim().toLowerCase().replace(/^@+/, ''))) return;
    seenKeys.add(norm);
    registerChannel(ch);
    prioritized.push(key);
  };

  for (const id of followedIds) {
    const ch = byId.get(id);
    if (ch) {
      pushUnique(ch.youtubeChannelId || ch.handle, ch);
    }
  }

  for (const pHandle of PRIORITY_HANDLES) {
    const matched = byHandle.get(pHandle.toLowerCase().replace(/^@+/, ''));
    pushUnique(matched?.youtubeChannelId || matched?.handle || pHandle, matched);
  }

  const remaining: string[] = [];
  for (const ch of DEFAULT_CURATED_CHANNELS) {
    const candidate = ch.youtubeChannelId || ch.handle;
    if (isExcluded(candidate)) continue;
    const normCand = candidate!.trim().toLowerCase().replace(/^@+/, '');
    const normHandle = (ch.handle || '').trim().toLowerCase().replace(/^@+/, '');
    const normYtId = (ch.youtubeChannelId || '').trim().toLowerCase();
    if (seenKeys.has(normCand) || (normHandle && seenKeys.has(normHandle)) || (normYtId && seenKeys.has(normYtId))) {
      continue;
    }
    seenKeys.add(normCand);
    registerChannel(ch);
    remaining.push(candidate!.trim());
  }

  const cap = Math.max(1, maxHandles);
  if (prioritized.length >= cap || remaining.length === 0) {
    return prioritized.slice(0, cap);
  }

  const remainingBudget = cap - prioritized.length;
  if (remaining.length <= remainingBudget) {
    return [...prioritized, ...remaining];
  }

  const startOffset = ((rotationIndex % remaining.length) * remainingBudget) % remaining.length;
  const rotatingSlice: string[] = [];
  for (let i = 0; i < remainingBudget; i++) {
    rotatingSlice.push(remaining[(startOffset + i) % remaining.length]);
  }

  return [...prioritized, ...rotatingSlice];
}

export function getCachedLiveChannelUploads(): ContentRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    try {
      if (localStorage.getItem(LEGACY_LIVE_UPLOADS_KEY)) {
        localStorage.removeItem(LEGACY_LIVE_UPLOADS_KEY);
      }
    } catch {}
    const raw = localStorage.getItem(LIVE_UPLOADS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const strictTech = getUserPreferences().strictTechOnly;
    const mapped = assertChannelMapping(parsed)
      .filter((r) =>
        strictTech
          ? isStrictTechVideo(r as ContentRecord, true)
          : isDeveloperContent(
              String(r?.title || ''),
              String(r?.channel || ''),
              Array.isArray(r?.tags) ? r.tags : [],
              String(r?.description || '')
            )
      )
      .map((r) => {
        const tax = inferTaxonomyMatch(String(r.title || ''), String(r.channel || ''), Array.isArray(r.tags) ? r.tags : []);
        const rawDur = Number(r?.duration || 0);
        return {
          ...r,
          duration: rawDur === 720 ? 0 : rawDur,
          domain: tax.domainName,
          category: tax.categoryName,
          subcategoryId: tax.subcategoryId,
        };
      });
    return mapped;
  } catch {
    return [];
  }
}

function saveCachedLiveChannelUploads(uploads: ContentRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getCachedLiveChannelUploads();
    const byVid = new Map<string, ContentRecord>();
    for (const item of existing) {
      if (item?.videoId) byVid.set(item.videoId, item);
    }
    for (const item of assertChannelMapping(uploads)) {
      if (!item?.videoId) continue;
      if (!isStrictTechVideo(item, true)) continue;
      const prev = byVid.get(item.videoId);
      const resolvedDuration =
        item.duration && item.duration > 0
          ? item.duration
          : prev?.duration && prev.duration !== 720 && prev.duration !== 600
          ? prev.duration
          : 0;
      byVid.set(item.videoId, {
        ...prev,
        ...item,
        duration: resolvedDuration,
      });
    }
    const sorted = Array.from(byVid.values())
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
      .slice(0, 160);
    localStorage.setItem(LIVE_UPLOADS_STORAGE_KEY, JSON.stringify(sorted));
  } catch {}
}

async function backfillCachedDurations(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const cachedLive = getCachedLiveChannelUploads();
  const customVids = getStoredCustomVideos();
  const history = getWatchHistory();

  const candidateIds = new Set<string>();
  const needsBackfill = (dur?: number) => !dur || dur <= 0 || dur === 720 || dur === 600;

  for (const r of cachedLive) {
    if (r.videoId && needsBackfill(r.duration)) candidateIds.add(r.videoId);
  }
  for (const r of customVids) {
    if (r.videoId && needsBackfill(r.duration)) candidateIds.add(r.videoId);
  }
  for (const h of history) {
    if (h.videoId && needsBackfill(h.duration)) candidateIds.add(h.videoId);
  }

  if (candidateIds.size === 0) return false;
  const allIds = Array.from(candidateIds).slice(0, 150);
  const metaMap = await hydrateVideoMetadataBatch(allIds);
  const durationMap: Record<string, number> = {};
  for (const [vid, meta] of Object.entries(metaMap)) {
    if (meta.durationSeconds > 0) {
      durationMap[vid] = meta.durationSeconds;
    }
  }
  if (Object.keys(durationMap).length === 0) return false;

  let liveChanged = false;
  const patchedLive = cachedLive.map((item) => {
    const resolved = durationMap[item.videoId];
    if (resolved && resolved > 0 && item.duration !== resolved) {
      liveChanged = true;
      return { ...item, duration: resolved };
    }
    return item;
  });
  if (liveChanged) {
    try {
      localStorage.setItem(LIVE_UPLOADS_STORAGE_KEY, JSON.stringify(patchedLive));
    } catch {}
  }

  const customChanged = patchStoredCustomVideoDurations(durationMap);
  const historyChanged = patchWatchHistoryDurations(durationMap);
  return liveChanged || customChanged || historyChanged;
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
        seenIds: state.seenIds.slice(-600),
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
  const unseen = assertChannelMapping(uploads).filter(
    (u) =>
      u.videoId &&
      !seenSet.has(u.videoId) &&
      isStrictTechVideo(u, true)
  );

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
  const pollBatchRef = useRef(0);

  const syncLiveChannels = useCallback(async (force = false) => {
    if (typeof window === 'undefined' || isRunningRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const now = Date.now();
    if (!force && now - lastSyncRef.current < 15_000) return;

    isRunningRef.current = true;
    lastSyncRef.current = now;
    setIsSyncingLiveChannels(true);

    try {
      const handles = getTrackedLiveChannelHandles(pollBatchRef.current);
      pollBatchRef.current += 1;
      const result = await fetchLiveChannelUploads(handles, { limit: 200, force });
      if (result.uploads.length > 0) {
        saveCachedLiveChannelUploads(result.uploads);
        await backfillCachedDurations();
        const merged = getCachedLiveChannelUploads();
        setLiveUploadsCount(merged.length);
        onUploadsReadyRef.current(merged);
        publishRecommendationBatch(merged, { source: 'live-uploads' });
        await notifyForNewUploads(result.uploads);
      } else if (force) {
        const backfilled = await backfillCachedDurations();
        if (backfilled) {
          const merged = getCachedLiveChannelUploads();
          setLiveUploadsCount(merged.length);
          onUploadsReadyRef.current(merged);
        }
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

    // Backfill any cached 720s/600s/0s durations automatically on mount even before full sync finishes
    void backfillCachedDurations().then((didPatch) => {
      if (didPatch) {
        const merged = getCachedLiveChannelUploads();
        setLiveUploadsCount(merged.length);
        onUploadsReadyRef.current(merged);
      }
    });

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
    channelsTrackedCount: DEFAULT_CURATED_CHANNELS.length,
    refreshLiveChannels: () => syncLiveChannels(true),
  };
}
