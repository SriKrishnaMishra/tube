import { ContentRecord } from '../../types';
import { inferTaxonomyMatch, resolveDomainName } from '../../taxonomy';
import { resolveSyncApiUrl } from '../../utils/liveSync';

export const VALID_YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
export const YOUTUBE_BATCH_LIMIT = 50;

export const YOUTUBE_QUOTA_COSTS = {
  playlistItemsList: 1,
  videosList: 1,
  searchList: 100,
} as const;

export interface EtagCacheEntry<T> {
  etag: string;
  data: T;
  fetchedAt: number;
}

export interface QuotaSnapshot {
  usedUnits: number;
  dailyLimit: number;
  remainingUnits: number;
  dateKey: string;
}

export interface IngestedVideoRecord extends ContentRecord {
  durationSeconds: number;
  durationLabel: string;
  needsDurationHydration: boolean;
  publishedAt?: string;
  isLiveBroadcast?: boolean;
  concurrentViewers?: number;
}

const DEFAULT_DAILY_QUOTA_LIMIT = 10_000;

function getUtcDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Tracks YouTube Data API v3 quota units per UTC day so background pollers
 * stay safely within quota limits (preferring 1-unit playlistItems/videos over 100-unit search.list).
 */
export class QuotaTracker {
  private usedUnits = 0;
  private dateKey = getUtcDateKey();
  private readonly dailyLimit: number;

  constructor(dailyLimit = DEFAULT_DAILY_QUOTA_LIMIT) {
    this.dailyLimit = Math.max(100, dailyLimit);
  }

  private rollDayIfNeeded(): void {
    const today = getUtcDateKey();
    if (today !== this.dateKey) {
      this.dateKey = today;
      this.usedUnits = 0;
    }
  }

  canSpend(units: number): boolean {
    this.rollDayIfNeeded();
    return this.usedUnits + units <= this.dailyLimit;
  }

  recordSpend(units: number): QuotaSnapshot {
    this.rollDayIfNeeded();
    this.usedUnits += Math.max(0, units);
    return this.getSnapshot();
  }

  getSnapshot(): QuotaSnapshot {
    this.rollDayIfNeeded();
    return {
      usedUnits: this.usedUnits,
      dailyLimit: this.dailyLimit,
      remainingUnits: Math.max(0, this.dailyLimit - this.usedUnits),
      dateKey: this.dateKey,
    };
  }
}

export const youtubeQuotaTracker = new QuotaTracker();
const etagResponseCache = new Map<string, EtagCacheEntry<unknown>>();

export function getEtagCacheEntry<T>(key: string): EtagCacheEntry<T> | undefined {
  return etagResponseCache.get(key) as EtagCacheEntry<T> | undefined;
}

export function setEtagCacheEntry<T>(key: string, etag: string, data: T): void {
  if (!key) return;
  etagResponseCache.set(key, { etag, data, fetchedAt: Date.now() });
}

export function clearEtagCache(): void {
  etagResponseCache.clear();
}

/**
 * Derives a channel's `UU...` uploads playlist ID from its `UC...` channel ID
 * so polling costs 1 quota unit (`playlistItems.list`) instead of 100 (`search.list`).
 */
export function resolveUploadsPlaylistId(channelId?: string | null): string {
  const cid = String(channelId || '').trim();
  if (/^UC[a-zA-Z0-9_-]{20,}$/.test(cid)) {
    return `UU${cid.slice(2)}`;
  }
  return '';
}

/**
 * Parses ISO-8601 duration strings (`PT11M50S`, `PT1H20M0S`, `PT5H3M20S`, `P1DT2H`) into seconds.
 */
export function parseIsoDurationSeconds(iso?: string | null): number {
  if (!iso || typeof iso !== 'string') return 0;
  const match = iso
    .trim()
    .toUpperCase()
    .match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return 0;
  const days = parseInt(match[1] || '0', 10);
  const hrs = parseInt(match[2] || '0', 10);
  const mins = parseInt(match[3] || '0', 10);
  const secs = parseInt(match[4] || '0', 10);
  return days * 86400 + hrs * 3600 + mins * 60 + secs;
}

/**
 * Parses numeric, ISO-8601, or clock-formatted durations (`11:50`, `1:20:00`) into whole seconds.
 */
export function parseAnyDurationSeconds(input?: number | string | null): number {
  if (typeof input === 'number') {
    return Number.isFinite(input) && input > 0 ? Math.round(input) : 0;
  }
  if (!input || typeof input !== 'string') return 0;
  const trimmed = input.trim();
  if (!trimmed) return 0;
  if (/^P/i.test(trimmed)) {
    return parseIsoDurationSeconds(trimmed);
  }
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':').map((p) => Number(p.trim()));
    if (parts.every((p) => Number.isFinite(p) && p >= 0)) {
      if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
      if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
    }
  }
  const num = Number(trimmed);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
}

/**
 * Formats seconds into human-readable clock strings (`11:50`, `1:20:00`, `5:03:20`).
 */
export function formatClockDuration(seconds?: number | null): string {
  const total = typeof seconds === 'number' && Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  if (total <= 0) return '0:00';
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Returns true only when a video carries a real, non-zero runtime (excluding legacy 720s placeholders on live items).
 */
export function hasVerifiedDuration(record: { duration?: number; durationSeconds?: number; id?: string }): boolean {
  const sec = Number(record.durationSeconds ?? record.duration ?? 0);
  if (!Number.isFinite(sec) || sec <= 0) return false;
  const isLiveOrDirect =
    String(record.id || '').startsWith('live-') ||
    String(record.id || '').startsWith('custom-') ||
    String(record.id || '').startsWith('yt-related-');
  if (isLiveOrDirect && sec === 720) return false;
  return true;
}

/**
 * Normalizes raw YouTube API, RSS, or catalog items into DevTube's canonical `IngestedVideoRecord`,
 * explicitly flagging `durationSeconds === 0` or missing durations for hydration.
 */
export function normalizeIngestedVideo(
  raw: Record<string, any>,
  options: { idPrefix?: string; defaultDomain?: string; defaultCategory?: string; fallbackTag?: string } = {}
): IngestedVideoRecord | null {
  const vid = String(raw?.videoId || raw?.contentDetails?.videoId || raw?.snippet?.resourceId?.videoId || raw?.id || '').trim();
  if (!VALID_YOUTUBE_ID_RE.test(vid)) return null;

  const snippet = raw?.snippet && typeof raw.snippet === 'object' ? raw.snippet : {};
  const title = String(raw?.title || snippet.title || '').trim();
  if (!title) return null;

  const channel = String(raw?.channel || snippet.channelTitle || 'YouTube Creator').trim() || 'YouTube Creator';
  const description = String(raw?.description || snippet.description || '');
  const tags: string[] = Array.isArray(raw?.tags)
    ? [...raw.tags]
    : Array.isArray(snippet.tags)
    ? [...snippet.tags]
    : [];
  if (options.fallbackTag && !tags.includes(options.fallbackTag)) {
    tags.push(options.fallbackTag);
  }

  const parsedDuration =
    parseIsoDurationSeconds(raw?.contentDetails?.duration) ||
    parseAnyDurationSeconds(raw?.durationSeconds ?? raw?.duration);

  const isLegacyPlaceholder =
    parsedDuration === 720 &&
    (String(raw?.id || '').startsWith('live-') || String(raw?.id || '').startsWith('pl-') || String(raw?.id || '').startsWith('chan-'));
  const cleanDuration = isLegacyPlaceholder ? 0 : parsedDuration;

  const inferred = inferTaxonomyMatch(title, channel, tags, description);
  const rawCat = typeof raw?.category === 'string' ? raw.category.trim() : '';
  const isGenericCat =
    !rawCat ||
    rawCat === raw?.domain ||
    rawCat === 'Live YouTube Recommended' ||
    rawCat === 'Live YouTube Search' ||
    rawCat === 'Live Channel Upload' ||
    rawCat === 'Channel Uploads' ||
    rawCat === 'Direct URL Stream';

  const publishedAt =
    typeof raw?.publishedAt === 'string' && raw.publishedAt
      ? raw.publishedAt
      : typeof snippet.publishedAt === 'string' && snippet.publishedAt
      ? snippet.publishedAt
      : undefined;

  const parsedTs =
    Number(raw?.timestamp) > 0
      ? Number(raw.timestamp)
      : publishedAt && Number.isFinite(Date.parse(publishedAt))
      ? Date.parse(publishedAt)
      : Date.now();

  const liveDetails = raw?.liveStreamingDetails;
  const isLiveBroadcast = Boolean(
    raw?.isLiveBroadcast ||
      snippet?.liveBroadcastContent === 'live' ||
      (liveDetails && (liveDetails.actualStartTime && !liveDetails.actualEndTime))
  );

  return {
    id: String(raw?.id && !VALID_YOUTUBE_ID_RE.test(String(raw.id)) ? raw.id : `${options.idPrefix || 'yt'}-${vid}`),
    videoId: vid,
    title,
    channel,
    domain: resolveDomainName(raw?.domain) || inferred.domainName || resolveDomainName(options.defaultDomain) || 'AI & Machine Learning',
    category: !isGenericCat ? rawCat : inferred.categoryName || options.defaultCategory || 'AI & Machine Learning',
    subcategoryId: Number(raw?.subcategoryId) > 1 ? Number(raw.subcategoryId) : inferred.subcategoryId,
    timestamp: parsedTs,
    publishedAt,
    source: raw?.source || 'search',
    duration: cleanDuration,
    durationSeconds: cleanDuration,
    durationLabel: cleanDuration > 0 ? formatClockDuration(cleanDuration) : '0:00',
    needsDurationHydration: cleanDuration <= 0,
    url: String(raw?.url || `https://www.youtube.com/watch?v=${vid}`),
    thumbnailUrl: String(raw?.thumbnailUrl || `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`),
    viewCount: Number(raw?.viewCount || raw?.statistics?.viewCount) || undefined,
    likes: Number(raw?.likes || raw?.statistics?.likeCount) || undefined,
    tags: tags.length > 0 ? tags : ['youtube'],
    playlistId: raw?.playlistId,
    playlistTitle: raw?.playlistTitle,
    startTime: typeof raw?.startTime === 'number' ? raw.startTime : undefined,
    isPremiumLink: Boolean(raw?.isPremiumLink),
    studyRoomId: raw?.studyRoomId,
    studyRoomTitle: raw?.studyRoomTitle,
    isLiveBroadcast,
    concurrentViewers: Number(liveDetails?.concurrentViewers) || undefined,
  };
}

export interface HydratedVideoMetadata {
  videoId: string;
  durationSeconds: number;
  title?: string;
  channel?: string;
  tags?: string[];
  publishedAt?: string;
  isLiveBroadcast?: boolean;
  concurrentViewers?: number;
}

/**
 * Hydrates video durations & metadata in batches of up to 50 IDs.
 * Uses YouTube Data API v3 `videos.list` (1 unit/call) with ETag caching when an API key is provided,
 * and falls back to DevTube's zero-quota `/api/videos/durations` batch endpoint.
 */
export async function hydrateVideoMetadataBatch(
  videoIds: string[],
  options: {
    youtubeApiKey?: string;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    quotaTracker?: QuotaTracker;
  } = {}
): Promise<Record<string, HydratedVideoMetadata>> {
  const cleanIds = Array.from(
    new Set(videoIds.map((id) => String(id || '').trim()).filter((id) => VALID_YOUTUBE_ID_RE.test(id)))
  );
  if (cleanIds.length === 0) return {};

  const fetchFn = options.fetchImpl ?? fetch;
  const tracker = options.quotaTracker ?? youtubeQuotaTracker;
  const results: Record<string, HydratedVideoMetadata> = {};

  for (let i = 0; i < cleanIds.length; i += YOUTUBE_BATCH_LIMIT) {
    const chunk = cleanIds.slice(i, i + YOUTUBE_BATCH_LIMIT);
    const chunkKey = `videos:${chunk.join(',')}`;
    const cached = getEtagCacheEntry<Record<string, HydratedVideoMetadata>>(chunkKey);

    if (options.youtubeApiKey && tracker.canSpend(YOUTUBE_QUOTA_COSTS.videosList)) {
      try {
        const apiUrl =
          `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,liveStreamingDetails` +
          `&id=${encodeURIComponent(chunk.join(','))}&key=${encodeURIComponent(options.youtubeApiKey)}`;
        const headers: Record<string, string> = {};
        if (cached?.etag) headers['If-None-Match'] = cached.etag;

        const res = await fetchFn(apiUrl, { headers, signal: options.signal });
        tracker.recordSpend(YOUTUBE_QUOTA_COSTS.videosList);

        if (res.status === 304 && cached?.data) {
          Object.assign(results, cached.data);
          continue;
        }
        if (res.ok) {
          const data = await res.json();
          const etag = res.headers?.get?.('etag') || data?.etag || '';
          const batchMap: Record<string, HydratedVideoMetadata> = {};
          for (const item of data?.items || []) {
            const vid = String(item?.id || '').trim();
            if (!VALID_YOUTUBE_ID_RE.test(vid)) continue;
            const durationSeconds = parseIsoDurationSeconds(item?.contentDetails?.duration);
            const liveDetails = item?.liveStreamingDetails;
            const isLiveBroadcast = Boolean(
              item?.snippet?.liveBroadcastContent === 'live' ||
                (liveDetails && liveDetails.actualStartTime && !liveDetails.actualEndTime)
            );
            batchMap[vid] = {
              videoId: vid,
              durationSeconds,
              title: item?.snippet?.title,
              channel: item?.snippet?.channelTitle,
              tags: Array.isArray(item?.snippet?.tags) ? item.snippet.tags : undefined,
              publishedAt: item?.snippet?.publishedAt,
              isLiveBroadcast,
              concurrentViewers: Number(liveDetails?.concurrentViewers) || undefined,
            };
          }
          if (etag) setEtagCacheEntry(chunkKey, etag, batchMap);
          Object.assign(results, batchMap);
          continue;
        }
      } catch {
        // Fall through to zero-quota backend batch resolver
      }
    }

    // Zero-quota backend batch hydration fallback
    try {
      const endpoint = resolveSyncApiUrl(`/api/videos/durations?ids=${encodeURIComponent(chunk.join(','))}`);
      const headers: Record<string, string> = {};
      if (cached?.etag) headers['If-None-Match'] = cached.etag;
      const res = await fetchFn(endpoint, { cache: 'no-store', headers, signal: options.signal });
      if (res.status === 304 && cached?.data) {
        Object.assign(results, cached.data);
        continue;
      }
      if (res.ok) {
        const data = await res.json();
        const durations = (data?.durations || {}) as Record<string, number>;
        const batchMap: Record<string, HydratedVideoMetadata> = {};
        for (const [vid, sec] of Object.entries(durations)) {
          const parsed = parseAnyDurationSeconds(sec);
          if (VALID_YOUTUBE_ID_RE.test(vid) && parsed > 0) {
            batchMap[vid] = { videoId: vid, durationSeconds: parsed };
          }
        }
        const etag = res.headers?.get?.('etag') || '';
        if (etag) setEtagCacheEntry(chunkKey, etag, batchMap);
        Object.assign(results, batchMap);
      }
    } catch {
      // Best-effort hydration
    }
  }

  return results;
}

/**
 * Fetches latest uploads from a channel's `UU...` playlist using `playlistItems.list` (1 unit)
 * with `ETag` / `If-None-Match` caching, then hydrates exact durations in batches of 50.
 */
export async function fetchChannelUploadsWithEtag(
  channelId: string,
  options: {
    youtubeApiKey?: string;
    maxResults?: number;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    quotaTracker?: QuotaTracker;
  } = {}
): Promise<{ items: IngestedVideoRecord[]; fromCache: boolean; etag?: string }> {
  const uploadsPlaylistId = resolveUploadsPlaylistId(channelId);
  if (!uploadsPlaylistId) {
    return { items: [], fromCache: false };
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const tracker = options.quotaTracker ?? youtubeQuotaTracker;
  const maxResults = Math.max(1, Math.min(options.maxResults ?? 15, YOUTUBE_BATCH_LIMIT));
  const cacheKey = `playlist:${uploadsPlaylistId}:${maxResults}`;
  const cached = getEtagCacheEntry<IngestedVideoRecord[]>(cacheKey);

  if (options.youtubeApiKey && tracker.canSpend(YOUTUBE_QUOTA_COSTS.playlistItemsList)) {
    const apiUrl =
      `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails` +
      `&playlistId=${encodeURIComponent(uploadsPlaylistId)}&maxResults=${maxResults}` +
      `&key=${encodeURIComponent(options.youtubeApiKey)}`;
    const headers: Record<string, string> = {};
    if (cached?.etag) headers['If-None-Match'] = cached.etag;

    const res = await fetchFn(apiUrl, { headers, signal: options.signal });
    tracker.recordSpend(YOUTUBE_QUOTA_COSTS.playlistItemsList);

    if (res.status === 304 && cached?.data) {
      return { items: cached.data, fromCache: true, etag: cached.etag };
    }
    if (res.ok) {
      const data = await res.json();
      const etag = res.headers?.get?.('etag') || data?.etag || '';
      const rawItems: IngestedVideoRecord[] = [];
      for (const it of data?.items || []) {
        const norm = normalizeIngestedVideo(
          {
            ...it,
            publishedAt: it?.contentDetails?.videoPublishedAt || it?.snippet?.publishedAt,
            playlistId: uploadsPlaylistId,
          },
          { idPrefix: 'live', fallbackTag: 'live-upload' }
        );
        if (norm) rawItems.push(norm);
      }

      const missingIds = rawItems.filter((r) => r.needsDurationHydration).map((r) => r.videoId);
      if (missingIds.length > 0) {
        const hydrated = await hydrateVideoMetadataBatch(missingIds, {
          youtubeApiKey: options.youtubeApiKey,
          fetchImpl: fetchFn,
          signal: options.signal,
          quotaTracker: tracker,
        });
        for (const item of rawItems) {
          const meta = hydrated[item.videoId];
          if (meta && meta.durationSeconds > 0) {
            item.duration = meta.durationSeconds;
            item.durationSeconds = meta.durationSeconds;
            item.durationLabel = formatClockDuration(meta.durationSeconds);
            item.needsDurationHydration = false;
            if (meta.isLiveBroadcast) item.isLiveBroadcast = true;
            if (meta.tags?.length && (!item.tags || item.tags.length <= 1)) {
              item.tags = meta.tags;
            }
          }
        }
      }

      if (etag) setEtagCacheEntry(cacheKey, etag, rawItems);
      return { items: rawItems, fromCache: false, etag };
    }
  }

  return { items: cached?.data || [], fromCache: Boolean(cached?.data), etag: cached?.etag };
}

/**
 * Context & Progression Graph builder: collects same-creator/playlist episodes,
 * topic-overlapping catalog videos, and user-imported records without duplicate IDs.
 */
export function collectProgressionCandidates(
  anchor: ContentRecord,
  pools: ContentRecord[][]
): ContentRecord[] {
  const seen = new Set<string>(anchor?.videoId ? [anchor.videoId] : []);
  const out: ContentRecord[] = [];
  for (const pool of pools) {
    for (const item of pool || []) {
      if (!item?.videoId || seen.has(item.videoId)) continue;
      seen.add(item.videoId);
      out.push(item);
    }
  }
  return out;
}
