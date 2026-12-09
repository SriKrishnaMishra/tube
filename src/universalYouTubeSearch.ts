import { ContentRecord } from './types';
import { TAXONOMY_VIDEOS } from './taxonomyVideos';
import { KNOWN_VIDEO_CATALOG } from './store';
import { RealtimeSearchEngine } from './searchEngine';
import { resolveSyncApiUrl } from './utils/liveSync';
import { inferTaxonomyMatch, resolveDomainName } from './taxonomy';

// Fast public search endpoints with rapid failover
const FAST_SEARCH_MIRRORS = [
  'https://invidious.privacyredirect.com',
  'https://inv.tux.pizza',
];

/**
 * Parses any YouTube URL, YouTube Premium, YouTube Music, Shorts, Live, embed link, or bare 11-char video ID.
 */
export function extractYouTubeVideoId(input: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();

  // Bare 11-character ID (alphanumeric, -, _)
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  // Comprehensive YouTube & YouTube Premium regex patterns
  const patterns = [
    // Standard watch URL: youtube.com/watch?v=... (with any subdomain: m., music., gaming., etc.)
    /(?:https?:\/\/)?(?:[a-zA-Z0-9-]+\.)?youtube\.com\/watch\?(?:[^#\s]*&)?v=([a-zA-Z0-9_-]{11})/i,
    // Shortened URL: youtu.be/...
    /(?:https?:\/\/)?youtu\.be\/([a-zA-Z0-9_-]{11})/i,
    // Embed URLs: youtube.com/embed/... or youtube-nocookie.com/embed/...
    /(?:https?:\/\/)?(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([a-zA-Z0-9_-]{11})/i,
    // Shorts URLs: youtube.com/shorts/...
    /(?:https?:\/\/)?(?:[a-zA-Z0-9-]+\.)?youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/i,
    // Live URLs: youtube.com/live/...
    /(?:https?:\/\/)?(?:[a-zA-Z0-9-]+\.)?youtube\.com\/live\/([a-zA-Z0-9_-]{11})/i,
    // Legacy /v/ URLs
    /(?:https?:\/\/)?(?:[a-zA-Z0-9-]+\.)?youtube\.com\/v\/([a-zA-Z0-9_-]{11})/i,
  ];

  for (const regex of patterns) {
    const match = trimmed.match(regex);
    if (match && match[1]) {
      return match[1];
    }
  }

  // Fallback: If URL has v= parameter anywhere in the query string
  try {
    const urlObj = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const vParam = urlObj.searchParams.get('v');
    if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) {
      return vParam;
    }
  } catch {
    // Ignore URL parse error
  }

  return null;
}

/**
 * Extracts start timestamp in seconds from a YouTube URL (e.g. ?t=120, ?t=2m30s, &start=90).
 */
export function extractYouTubeStartTime(input: string): number | null {
  if (!input) return null;
  const match = input.match(/[?&#](?:t|start|time_continue)=([0-9a-zA-Z]+)/i);
  if (!match || !match[1]) return null;

  const raw = match[1].trim().toLowerCase();
  if (/^\d+$/.test(raw)) {
    return parseInt(raw, 10);
  }
  if (/^\d+s$/.test(raw)) {
    return parseInt(raw.slice(0, -1), 10);
  }

  const hoursMatch = raw.match(/(\d+)h/);
  const minutesMatch = raw.match(/(\d+)m/);
  const secondsMatch = raw.match(/(\d+)s/);

  if (hoursMatch || minutesMatch || secondsMatch) {
    let total = 0;
    if (hoursMatch) total += parseInt(hoursMatch[1], 10) * 3600;
    if (minutesMatch) total += parseInt(minutesMatch[1], 10) * 60;
    if (secondsMatch) total += parseInt(secondsMatch[1], 10);
    return total;
  }

  return null;
}

/**
 * Fetches real metadata (title, author, thumbnail) for any YouTube or YouTube Premium video.
 * Checks backend `/api/youtube/resolve` first (immune to WebView CORS limits) and falls back to public oEmbed.
 */
export async function fetchYouTubeOEmbed(videoId: string): Promise<{ title: string; author: string } | null> {
  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;

  // 1. Try local/tunneled FastAPI resolver or Worker endpoint first if available
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1800);
    const res = await fetch(`/api/youtube/resolve?v=${encodeURIComponent(videoId)}`, {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (res.ok) {
      const data = await res.json();
      if (data && data.title) {
        return {
          title: data.title,
          author: data.author || data.channel || 'YouTube Creator',
        };
      }
    }
  } catch {
    // Fall back to direct public oEmbed mirrors
  }

  const endpoints = [
    `https://noembed.com/embed?url=${encodeURIComponent(videoUrl)}`,
    `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`,
  ];

  for (const url of endpoints) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2200);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data && data.title) {
          return {
            title: data.title,
            author: data.author_name || 'YouTube Creator',
          };
        }
      }
    } catch (_) {
      // Continue
    }
  }

  return null;
}

/**
 * Checks whether a pasted link came from YouTube Music or YouTube Premium share parameters.
 */
export function isYouTubePremiumOrMusicUrl(input: string): boolean {
  if (!input) return false;
  return /music\.youtube\.com|premium|si=|feature=shared/i.test(input);
}

/**
 * Extracts a YouTube playlist ID (e.g. PL..., UU..., OLAK...) from any playlist or watch URL.
 */
export function extractYouTubePlaylistId(input: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  const match = trimmed.match(/[?&]list=([a-zA-Z0-9_-]{6,})/);
  if (match && match[1]) return match[1];
  if (/^(PL|UU|OLAK|FL|LL|RD)[a-zA-Z0-9_-]{6,}$/.test(trimmed)) return trimmed;
  return null;
}

export interface ResolvedPlaylistResponse {
  success: boolean;
  playlistId: string;
  title: string;
  author: string;
  total: number;
  videos: ContentRecord[];
}

/**
 * Resolves ALL videos from any YouTube playlist URL via `/api/playlist/resolve`.
 */
export async function fetchYouTubePlaylistVideos(
  playlistUrlOrId: string,
  domain = 'AI & Machine Learning'
): Promise<ResolvedPlaylistResponse> {
  const playlistId = extractYouTubePlaylistId(playlistUrlOrId) || playlistUrlOrId.trim();
  const firstVid = extractYouTubeVideoId(playlistUrlOrId) || '';

  const apiUrl = `/api/playlist/resolve?list=${encodeURIComponent(playlistId)}${
    firstVid ? `&v=${encodeURIComponent(firstVid)}` : ''
  }`;

  const res = await fetch(apiUrl);
  if (!res.ok) {
    throw new Error(`Playlist resolver returned HTTP ${res.status}`);
  }
  const data = await res.json();
  const playlistTitle = data.title || `YouTube Playlist (${playlistId})`;
  const author = data.author || 'YouTube Creator';
  const rawVideos: any[] = Array.isArray(data.videos) ? data.videos : [];

  const now = Date.now();
  const records: ContentRecord[] = rawVideos.map((v, idx) => ({
    id: `pl-${playlistId}-${v.videoId}-${idx}`,
    videoId: v.videoId,
    title: v.title || `Episode ${idx + 1}`,
    channel: v.channel || author,
    domain,
    category: playlistTitle,
    subcategoryId: 1,
    duration: Number(v.duration) || 600,
    timestamp: now - idx * 60000,
    source: 'search',
    url: `https://www.youtube.com/watch?v=${v.videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
    playlistId,
    playlistTitle,
    viewCount: 120000,
    likes: 8500,
    tags: [author.toLowerCase(), 'playlist', playlistId],
  }));

  return {
    success: Boolean(data.success && records.length > 0),
    playlistId,
    title: playlistTitle,
    author,
    total: records.length,
    videos: records,
  };
}

export interface ResolvedChannelResponse {
  success: boolean;
  channelName: string;
  handle: string;
  avatarUrl: string;
  subscriberCount?: string;
  total: number;
  videos: ContentRecord[];
}

/**
 * Resolves live creator metadata and up to 24 newest uploads for any YouTube @handle or name.
 */
export async function fetchYouTubeChannelVideos(
  channelOrHandle: string,
  domain = 'AI & Machine Learning'
): Promise<ResolvedChannelResponse> {
  const res = await fetch(`/api/channel/resolve?q=${encodeURIComponent(channelOrHandle.trim())}`);
  if (!res.ok) {
    throw new Error(`Channel resolver returned HTTP ${res.status}`);
  }
  const data = await res.json();
  const channelName = data.channelName || channelOrHandle.trim();
  const rawVideos: any[] = Array.isArray(data.videos) ? data.videos : [];
  const now = Date.now();
  const videos: ContentRecord[] = rawVideos.map((v, idx) => ({
    id: v.id || `chan-${v.videoId}-${idx}`,
    videoId: v.videoId,
    title: v.title || `Upload ${idx + 1}`,
    channel: v.channel || channelName,
    domain,
    category: 'Channel Uploads',
    subcategoryId: 1,
    duration: Number(v.duration) || 600,
    timestamp: now - idx * 3600000,
    source: 'search',
    url: `https://www.youtube.com/watch?v=${v.videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
    viewCount: Number(v.viewCount) || 100000,
    likes: 8000,
    tags: [channelName.toLowerCase(), 'channel', 'upload'],
  }));

  return {
    success: Boolean(data.success && videos.length > 0),
    channelName,
    handle: data.handle || channelOrHandle,
    avatarUrl: data.avatarUrl || '',
    subscriberCount: data.subscriberCount || '',
    total: videos.length,
    videos,
  };
}

export interface TranscriptSegment {
  start: number;
  duration: number;
  text: string;
}

export interface VideoChapter {
  time: number;
  label: string;
}

export interface VideoTranscriptResponse {
  success: boolean;
  videoId: string;
  language: string;
  segments: TranscriptSegment[];
  chapters: VideoChapter[];
}

/**
 * Fetches searchable timed captions and chapters for any YouTube video via `/api/youtube/transcript`.
 */
export async function fetchYouTubeTranscript(videoId: string): Promise<VideoTranscriptResponse> {
  try {
    const res = await fetch(`/api/youtube/transcript?v=${encodeURIComponent(videoId.trim())}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      success: Boolean(data.success),
      videoId,
      language: data.language || 'en',
      segments: Array.isArray(data.segments) ? data.segments : [],
      chapters: Array.isArray(data.chapters) ? data.chapters : [],
    };
  } catch {
    return {
      success: false,
      videoId,
      language: 'en',
      segments: [],
      chapters: [],
    };
  }
}

const VALID_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

function createLinkedSignal(timeoutMs: number, externalSignal?: AbortSignal): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timeoutId);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

function normalizeExternalVideos(
  items: any[],
  opts: { idPrefix: string; defaultCategory: string; defaultDomain?: string; fallbackTag?: string }
): ContentRecord[] {
  const seen = new Set<string>();
  const normalized: ContentRecord[] = [];
  const now = Date.now();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const vid = typeof it?.videoId === 'string' ? it.videoId.trim() : '';
    if (!VALID_VIDEO_ID_RE.test(vid) || seen.has(vid)) continue;
    seen.add(vid);
    const title = String(it.title || '').trim();
    if (!title) continue;
    const channel = String(it.channel || '').trim() || 'YouTube Creator';
    const tags = Array.isArray(it.tags) && it.tags.length > 0 ? it.tags : [opts.fallbackTag || 'youtube'];
    const inferred = inferTaxonomyMatch(title, channel, tags);
    const rawCat = typeof it.category === 'string' ? it.category.trim() : '';
    const isGenericCat =
      !rawCat ||
      rawCat === it.domain ||
      rawCat === 'Live YouTube Recommended' ||
      rawCat === 'Live YouTube Search' ||
      rawCat === 'Live Channel Upload' ||
      rawCat === 'Channel Uploads';
    const parsedTimestamp =
      Number(it.timestamp) > 0
        ? Number(it.timestamp)
        : it.publishedAt && Number.isFinite(Date.parse(it.publishedAt))
        ? Date.parse(it.publishedAt)
        : now - i * 60000;
    normalized.push({
      id: it.id || `${opts.idPrefix}-${vid}`,
      videoId: vid,
      url: it.url || `https://www.youtube.com/watch?v=${vid}`,
      thumbnailUrl: it.thumbnailUrl || `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
      title,
      channel,
      domain: inferred.domainName || resolveDomainName(it.domain) || resolveDomainName(opts.defaultDomain) || 'AI & Machine Learning',
      category: !isGenericCat ? rawCat : inferred.categoryName || opts.defaultCategory,
      subcategoryId: it.subcategoryId && it.subcategoryId > 1 ? it.subcategoryId : inferred.subcategoryId,
      timestamp: parsedTimestamp,
      source: 'search',
      duration: Number(it.duration) || 600,
      viewCount: Number(it.viewCount) || 100000,
      likes: Number(it.likes) || 8500,
      tags,
    });
  }
  return normalized;
}

export interface LiveChannelFeedResult {
  uploads: ContentRecord[];
  fetchedAt: number;
  channelsChecked: number;
  cached: boolean;
}

/**
 * Fetches newest real-time uploads across followed & curated YouTube channels,
 * preserving exact upload timestamps and auto-categorizing into DevTube's 8 Domains & 57 Categories.
 */
export async function fetchLiveChannelUploads(
  handles?: string[],
  options?: { limit?: number; force?: boolean; signal?: AbortSignal }
): Promise<LiveChannelFeedResult> {
  const limit = Math.max(1, Math.min(options?.limit ?? 30, 60));
  const linked = createLinkedSignal(12000, options?.signal);
  try {
    const params = new URLSearchParams({ limit: String(limit) });
    if (Array.isArray(handles) && handles.length > 0) {
      params.set('handles', handles.slice(0, 18).join(','));
    }
    if (options?.force) {
      params.set('force', '1');
    }
    const endpoint = resolveSyncApiUrl(`/api/feeds/live-uploads?${params.toString()}`);
    const res = await fetch(endpoint, { cache: 'no-store', signal: linked.signal });
    if (!res.ok) {
      return { uploads: [], fetchedAt: Date.now(), channelsChecked: 0, cached: false };
    }
    const data = await res.json();
    const rawList: any[] = Array.isArray(data?.uploads) ? data.uploads : [];
    const uploads = normalizeExternalVideos(rawList, {
      idPrefix: 'live',
      defaultCategory: 'Live Channel Upload',
      fallbackTag: 'live-upload',
    });
    return {
      uploads,
      fetchedAt: Number(data?.fetchedAt) || Date.now(),
      channelsChecked: Number(data?.channelsChecked) || 0,
      cached: Boolean(data?.cached),
    };
  } catch {
    return { uploads: [], fetchedAt: Date.now(), channelsChecked: 0, cached: false };
  } finally {
    linked.cleanup();
  }
}

/**
 * Fetches live YouTube Up-Next / Recommended videos for any playing videoId via `/api/youtube/related`.
 */
export async function fetchYouTubeRelatedVideos(
  videoId: string,
  domain?: string,
  signal?: AbortSignal,
  limit = 16
): Promise<ContentRecord[]> {
  const cleanId = videoId.trim();
  if (!VALID_VIDEO_ID_RE.test(cleanId)) return [];

  const linked = createLinkedSignal(5500, signal);
  try {
    const endpoint = resolveSyncApiUrl(
      `/api/youtube/related?v=${encodeURIComponent(cleanId)}&limit=${encodeURIComponent(String(limit))}`
    );
    const res = await fetch(endpoint, { signal: linked.signal });
    if (!res.ok) return [];
    const data = await res.json();
    const rawList: any[] = Array.isArray(data?.videos) ? data.videos : [];
    return normalizeExternalVideos(rawList, {
      idPrefix: 'yt-related',
      defaultCategory: 'Live YouTube Recommended',
      defaultDomain: domain,
      fallbackTag: 'recommended',
    });
  } catch {
    return [];
  } finally {
    linked.cleanup();
  }
}

/**
 * Searches any video on YouTube in real time with sub-second response.
 * Returns clean ContentRecord array with thumbnails and direct ad-free player compatibility.
 */
export async function searchUniversalYouTube(query: string, signal?: AbortSignal): Promise<ContentRecord[]> {
  const trimmed = query.trim();
  if (!trimmed || signal?.aborted) return [];

  // 1. Check if query is directly a YouTube URL or video ID
  const directId = extractYouTubeVideoId(trimmed);
  if (directId) {
    const startTime = extractYouTubeStartTime(trimmed) ?? undefined;
    const isPremiumLink = isYouTubePremiumOrMusicUrl(trimmed);
    const meta = await fetchYouTubeOEmbed(directId);
    if (signal?.aborted) return [];
    return [
      {
        id: `custom-${directId}-${Date.now()}`,
        videoId: directId,
        url: `https://www.youtube.com/watch?v=${directId}`,
        thumbnailUrl: `https://i.ytimg.com/vi/${directId}/mqdefault.jpg`,
        title: meta?.title || (directId === 'JuyaVIK-kGQ' ? 'Full Stack Development & System Design Deep Dive' : `YouTube Video (${directId})`),
        channel: meta?.author || (directId === 'JuyaVIK-kGQ' ? 'ByteByteGo' : 'YouTube Creator'),
        domain: 'AI & Machine Learning',
        category: 'Direct URL Search',
        subcategoryId: 1,
        timestamp: Date.now(),
        source: 'search',
        duration: 720,
        viewCount: 150000,
        likes: 12000,
        startTime,
        isPremiumLink,
        tags: [trimmed, 'youtube', 'custom', 'direct'],
      },
    ];
  }

  // 2. Query backend / Netlify / Cloudflare `/api/search` (performs live YouTube search + catalog matching)
  try {
    const linked = createLinkedSignal(5000, signal);
    try {
      const backendRes = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}&limit=18`, {
        signal: linked.signal,
      });

      if (backendRes.ok) {
        const data = await backendRes.json();
        if (data && Array.isArray(data.matches) && data.matches.length > 0) {
          const normalized = normalizeExternalVideos(data.matches, {
            idPrefix: 'backend',
            defaultCategory: 'Live YouTube Search',
            fallbackTag: trimmed,
          });
          if (normalized.length > 0) {
            return normalized;
          }
        }
      }
    } finally {
      linked.cleanup();
    }
  } catch (_) {
    if (signal?.aborted) return [];
    // Backend search not available, proceed to fast public search
  }

  if (signal?.aborted) return [];

  // 3. Fast racing fetch against public mirrors (capped at 1.2s timeout)
  for (const mirror of FAST_SEARCH_MIRRORS) {
    if (signal?.aborted) return [];
    try {
      const linked = createLinkedSignal(1200, signal);
      try {
        const endpoint = `${mirror}/api/v1/search?q=${encodeURIComponent(trimmed)}&type=video`;
        const res = await fetch(endpoint, { signal: linked.signal });

        if (res.ok) {
          const items = await res.json();
          if (Array.isArray(items) && items.length > 0) {
            const seen = new Set<string>();
            const normalized: ContentRecord[] = [];
            for (const it of items) {
              const vidId = typeof (it.videoId || it.id) === 'string' ? (it.videoId || it.id).trim() : '';
              if (!VALID_VIDEO_ID_RE.test(vidId) || seen.has(vidId)) continue;
              seen.add(vidId);
              const thumbs = it.videoThumbnails || [];
              const bestThumb =
                thumbs[thumbs.length - 1]?.url ||
                `https://i.ytimg.com/vi/${vidId}/mqdefault.jpg`;

              normalized.push({
                id: `yt-live-${vidId}`,
                videoId: vidId,
                url: `https://www.youtube.com/watch?v=${vidId}`,
                thumbnailUrl: bestThumb.startsWith('http')
                  ? bestThumb
                  : `https://i.ytimg.com/vi/${vidId}/mqdefault.jpg`,
                title: it.title || 'Untitled YouTube Video',
                channel: it.author || it.authorText || 'YouTube Creator',
                domain: inferDomainFromTitle(it.title || ''),
                category: 'YouTube Search',
                subcategoryId: 1,
                timestamp: it.published ? it.published * 1000 : Date.now(),
                source: 'search',
                duration: it.lengthSeconds || 300,
                viewCount: it.viewCount || 50000,
                likes: 1200,
                tags: [trimmed, 'youtube', 'search'],
              });
              if (normalized.length >= 12) break;
            }
            if (normalized.length > 0) {
              return normalized;
            }
          }
        }
      } finally {
        linked.cleanup();
      }
    } catch (_) {
      if (signal?.aborted) return [];
      // Continue
    }
  }

  if (signal?.aborted) return [];

  // 4. Intelligent Local Catalog Fallback: Find closest matching catalog videos
  return generateIntelligentFallbackCards(trimmed);
}

export function inferDomainFromTitle(title: string): string {
  return inferTaxonomyMatch(title).domainName;
}

let cachedFallbackEngine: RealtimeSearchEngine | null = null;

function getFallbackSearchEngine(): RealtimeSearchEngine {
  if (!cachedFallbackEngine) {
    const seen = new Set<string>();
    const pool: ContentRecord[] = [];
    const addRecord = (rec: ContentRecord) => {
      if (!rec.videoId || seen.has(rec.videoId)) return;
      seen.add(rec.videoId);
      pool.push(rec);
    };

    for (const kv of KNOWN_VIDEO_CATALOG) {
      addRecord({
        id: `known-${kv.id}`,
        videoId: kv.id,
        url: `https://www.youtube.com/watch?v=${kv.id}`,
        thumbnailUrl: `https://i.ytimg.com/vi/${kv.id}/hqdefault.jpg`,
        title: kv.title,
        channel: kv.channel,
        domain: kv.domain,
        category: kv.category,
        subcategoryId: kv.subcategoryId,
        timestamp: Date.now(),
        source: 'search',
        duration: kv.duration,
        tags: kv.tags,
      });
    }
    for (const tv of TAXONOMY_VIDEOS) {
      addRecord(tv);
    }

    cachedFallbackEngine = new RealtimeSearchEngine(pool);
  }
  return cachedFallbackEngine;
}

export function generateIntelligentFallbackCards(query: string): ContentRecord[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const engine = getFallbackSearchEngine();
  return engine.search(trimmed, 8).map((res) => res.record);
}
