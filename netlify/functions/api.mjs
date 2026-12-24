/**
 * Netlify Serverless API Function (Web Standard Request/Response)
 * Handles /api/* routes seamlessly on Netlify deployments so zero 404 errors occur.
 */

import { collectLiveChannelUploads, parseYouTubeAtomXml, fetchVideoDurationsMap, parseDurationAny, buildRankedRecommendationsBatch } from '../../shared/youtubeLiveFeed.mjs';
import {
  AGENT_DOMAINS,
  filterVerifiedAgentCatalog,
  buildAgentVideoItem,
  buildSitemapXml,
} from '../../shared/agentCatalog.mjs';
import { dispatchPushBroadcast, getPushCredentialStatus } from '../../shared/pushDispatch.mjs';
import {
  getCustomVideos,
  saveCustomVideo,
  deleteCustomVideo,
  setCustomVideosList,
  getRecentEvents,
  appendEvent,
  getRecentNotifications,
  appendNotification,
  setSyncProfile,
  getSyncProfile,
  getRoomState,
  setRoomState,
  getVideoComments,
  addVideoComment,
  registerFcmToken,
  saveWebPushSub,
  listPushTargets,
  getStoreBackendInfo,
} from '../../shared/serverlessStore.mjs';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, If-None-Match',
  'Access-Control-Expose-Headers': 'ETag',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

const liveChannelIdCache = new Map();
const liveFeedCache = new Map();

function jsonResponse(data, status = 200, cacheControl) {
  const headers = cacheControl ? { ...CORS_HEADERS, 'Cache-Control': cacheControl } : CORS_HEADERS;
  return new Response(JSON.stringify(data), { status, headers });
}

async function recordEvent(method, path, status, summary) {
  await appendEvent({
    id: `${RUNTIME_PLATFORM}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    method,
    path,
    status,
    durationMs: 1,
    summary,
    timestamp: Date.now(),
    isMutation: method === 'POST' || method === 'DELETE',
  });
}

const RUNTIME_PLATFORM = process.env.VERCEL ? 'vercel' : 'netlify';
const RUNTIME_SERVICE_LABEL = process.env.VERCEL ? 'Vercel' : 'Netlify';

async function resolveLiveVersion(origin) {
  const fallbackId =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.DEPLOY_ID ||
    process.env.COMMIT_REF ||
    `${RUNTIME_PLATFORM}-live`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const verRes = await fetch(new URL('/version.json', origin), {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (verRes.ok) {
      const verJson = await verRes.json();
      const buildId = verJson?.buildId || verJson?.liveSig || fallbackId;
      return {
        ...verJson,
        buildId,
        liveSig: verJson?.liveSig || buildId,
        buildTime: verJson?.buildTime || Date.now(),
      };
    }
  } catch {} finally {
    clearTimeout(timer);
  }
  return { buildId: fallbackId, liveSig: fallbackId, buildTime: Date.now() };
}

async function sseSnapshotResponse(streamPath, origin) {
  const now = Date.now();
  const version = await resolveLiveVersion(origin);
  const allEvents = await getRecentEvents();
  const recent = allEvents.slice(0, 10);
  const recentNotifications = (await getRecentNotifications()).slice(0, 10);
  const isNotifications = streamPath === '/api/notifications/stream';
  const isEvents = streamPath === '/api/events/stream';
  const message = isNotifications
    ? `Connected to DevTube ${RUNTIME_SERVICE_LABEL} Serverless Notification Stream`
    : isEvents
    ? `Subscribed to DevTube ${RUNTIME_SERVICE_LABEL} Serverless API Events`
    : `Connected to DevTube ${RUNTIME_SERVICE_LABEL} Serverless Live Sync`;

  const chunks = [
    'retry: 45000\n\n',
    `event: connected\ndata: ${JSON.stringify({
      message,
      platform: RUNTIME_PLATFORM,
      mode: 'lightweight-sse',
      stream: streamPath,
      version,
      buildId: version.buildId,
      liveSig: version.liveSig,
      buildTime: version.buildTime,
      serverTime: now,
      productionUrl: origin,
      recentCount: allEvents.length,
      recentEvents: recent,
      recentNotifications,
    })}\n\n`,
  ];

  for (const evt of [...recent].reverse()) {
    chunks.push(`event: api_event\ndata: ${JSON.stringify(evt)}\n\n`);
  }
  if (isNotifications) {
    for (const notif of [...recentNotifications].reverse()) {
      chunks.push(`event: notification\ndata: ${JSON.stringify(notif)}\n\n`);
    }
  }

  chunks.push(
    `event: ping\ndata: ${JSON.stringify({
      ts: now,
      serverTime: now,
      buildId: version.buildId,
      liveSig: version.liveSig,
      version,
    })}\n\n`
  );

  return new Response(chunks.join(''), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

const VALID_YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

function parseYtDuration(s) {
  return parseDurationAny(s);
}

function parseYtViews(s) {
  const str = String(s || '').replace(/,/g, '').trim();
  const m = str.match(/(\d+(?:\.\d+)?)\s*([KMB])?/i);
  if (!m) return 100000;
  const num = parseFloat(m[1]);
  const unit = (m[2] || '').toUpperCase();
  if (unit === 'B') return Math.round(num * 1_000_000_000);
  if (unit === 'M') return Math.round(num * 1_000_000);
  if (unit === 'K') return Math.round(num * 1_000);
  return Math.round(num) || 100000;
}

function inferYtSearchDomain(title) {
  const lower = String(title || '').toLowerCase();
  if (/(^|\b)(ai|gpt|llm|rag|langchain|pytorch|tensorflow|neural|deep learning|machine learning|transformer|nlp|computer vision|mlops|karpathy)(\b|$)/.test(lower)) {
    return 'AI & Machine Learning';
  }
  if (/(^|\b)(react native|flutter|ios|swiftui|android|jetpack compose|mobile app)(\b|$)/.test(lower)) {
    return 'Mobile Development';
  }
  if (/(^|\b)(docker|kubernetes|k8s|devops|sre|aws|azure|gcp|terraform|ci\/cd|github actions|linux|nginx|cloudflare)(\b|$)/.test(lower)) {
    return 'Cloud & DevOps';
  }
  if (/(^|\b)(security|cybersecurity|oauth|jwt|sso|cryptography|sql|postgres|mysql|nosql|mongodb|redis|vector db|pinecone|data engineering|kafka|spark)(\b|$)/.test(lower)) {
    return 'Security & Data';
  }
  if (/(^|\b)(react|next\.?js|vue|angular|svelte|html|css|tailwind|frontend|backend|node\.?js|fastapi|django|graphql|rest api|wasm|webassembly|web dev)(\b|$)/.test(lower)) {
    return 'Web Development';
  }
  if (/(^|\b)(python|javascript|typescript|rust|golang|java|c\+\+|cpp|c#|kotlin|swift)(\b|$)/.test(lower)) {
    return 'Programming Languages';
  }
  if (/(^|\b)(web3|blockchain|solidity|quantum|iot|ar\/vr|edge computing)(\b|$)/.test(lower)) {
    return 'Emerging Tech';
  }
  return 'Software Engineering Practice';
}

function extractYouTubeVideosFromHtml(
  html,
  { limit = 18, excludeIds = [], idPrefix = 'yt-search', defaultCategory = 'Live YouTube Search', preferSecondary = false } = {}
) {
  const matches = [];
  const start = html.indexOf('ytInitialData = ');
  if (start === -1) return matches;
  const jsonStart = start + 'ytInitialData = '.length;
  const end = html.indexOf(';</script>', jsonStart);
  if (end === -1) return matches;

  let data;
  try {
    data = JSON.parse(html.slice(jsonStart, end));
  } catch {
    return matches;
  }

  const seen = new Set(excludeIds);
  const pushVideo = (vid, title, channel, durStr, viewStr) => {
    if (matches.length >= limit || !vid || !VALID_YT_ID_RE.test(vid) || seen.has(vid)) return;
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) return;
    seen.add(vid);
    const cleanChannel = String(channel || '').trim() || 'YouTube Creator';
    matches.push({
      id: `${idPrefix}-${vid}`,
      videoId: vid,
      title: cleanTitle,
      channel: cleanChannel,
      domain: inferYtSearchDomain(cleanTitle),
      duration: parseYtDuration(durStr),
      viewCount: parseYtViews(viewStr),
      url: `https://www.youtube.com/watch?v=${vid}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
      source: 'search',
      category: defaultCategory,
    });
  };

  const walk = (obj) => {
    if (!obj || typeof obj !== 'object' || matches.length >= limit) return;
    if (Array.isArray(obj)) {
      for (const it of obj) walk(it);
      return;
    }
    if (obj.lockupViewModel && matches.length < limit) {
      const lv = obj.lockupViewModel;
      const vid = lv.contentId;
      const isVideo = !lv.contentType || lv.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO';
      if (isVideo && vid && VALID_YT_ID_RE.test(vid) && !seen.has(vid)) {
        const title = lv.metadata?.lockupMetadataViewModel?.title?.content || '';
        const rows = lv.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
        let channel = '';
        let viewStr = '';
        for (const row of rows) {
          for (const part of row?.metadataParts || []) {
            const txt = String(part?.text?.content || '').trim();
            if (!txt) continue;
            if (/views?\b/i.test(txt) || /^\d+(?:\.\d+)?\s*[KMB]$/i.test(txt)) {
              if (!viewStr) viewStr = txt;
            } else if (!channel && !/\b(ago|watching|scheduled)\b/i.test(txt)) {
              channel = txt;
            }
          }
        }
        const overlays = lv.contentImage?.thumbnailViewModel?.overlays || [];
        let durStr = '';
        for (const ov of overlays) {
          const candidate =
            ov?.thumbnailOverlayBadgeViewModel?.thumbnailBadges?.[0]?.thumbnailBadgeViewModel?.text ||
            ov?.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text ||
            ov?.thumbnailBadgeViewModel?.text ||
            '';
          if (candidate && /\d/.test(candidate)) {
            durStr = candidate;
            break;
          }
        }
        pushVideo(vid, title, channel, durStr, viewStr);
      }
    }
    for (const rKey of ['videoRenderer', 'compactVideoRenderer']) {
      if (obj[rKey] && matches.length < limit) {
        const vr = obj[rKey];
        const vid = vr.videoId;
        const title = vr.title?.simpleText || (vr.title?.runs || []).map((r) => r.text || '').join('');
        const channel =
          (vr.ownerText?.runs || []).map((r) => r.text || '').join('') ||
          (vr.longBylineText?.runs || []).map((r) => r.text || '').join('') ||
          (vr.shortBylineText?.runs || []).map((r) => r.text || '').join('') ||
          'YouTube Creator';
        const overlayDur = (vr.thumbnailOverlays || [])
          .map((o) => o?.thumbnailOverlayTimeStatusRenderer?.text?.simpleText || '')
          .find((t) => /\d/.test(t)) || '';
        const durStr =
          vr.lengthText?.simpleText ||
          (vr.lengthText?.runs || []).map((r) => r.text || '').join('') ||
          overlayDur;
        const viewStr = vr.viewCountText?.simpleText || (vr.viewCountText?.runs || []).map((r) => r.text || '').join('');
        pushVideo(vid, title, channel, durStr, viewStr);
      }
    }
    for (const val of Object.values(obj)) walk(val);
  };

  const root =
    (preferSecondary && data?.contents?.twoColumnWatchNextResults?.secondaryResults) || data;
  walk(root);
  return matches;
}

export default async function handler(request) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(request.url);
  // Dynamic SEO Sitemap for Netlify
  if (url.pathname === '/sitemap.xml' || url.pathname.endsWith('/sitemap.xml')) {
    const xml = buildSitemapXml(url.origin);
    return new Response(xml, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'application/xml; charset=utf-8',
      },
    });
  }

  // Normalize /.netlify/functions/api/xyz -> /api/xyz
  let apiPath = url.pathname.replace(/^\/\.netlify\/functions\/api/, '/api');
  if (!apiPath.startsWith('/api')) {
    apiPath = `/api${apiPath.startsWith('/') ? '' : '/'}${apiPath}`;
  }

  // 1. Health & capabilities
  if (apiPath === '/api/health') {
    const now = Date.now();
    const version = await resolveLiveVersion(url.origin);
    const pushCreds = getPushCredentialStatus(process.env);
    const storeInfo = getStoreBackendInfo(process.env);
    return jsonResponse({
      status: 'online',
      platform: RUNTIME_PLATFORM,
      sseSupported: false,
      lightweightSse: true,
      sseMode: 'snapshot',
      service: `DevTube ${RUNTIME_SERVICE_LABEL} Serverless API`,
      buildId: version.buildId,
      liveSig: version.liveSig,
      buildTime: version.buildTime,
      serverTime: now,
      timestamp: now,
      capabilities: {
        durableObject: false,
        kvPersistence: false,
        pushVapidConfigured: pushCreds.vapidConfigured,
        pushFcmConfigured: pushCreds.fcmConfigured,
        externalStoreConfigured: storeInfo.externalStoreConfigured,
      },
    });
  }

  // 2. Uncached Version Manifest
  if (apiPath === '/api/version') {
    return jsonResponse(await resolveLiveVersion(url.origin));
  }

  // 3. YouTube & YouTube Premium oEmbed Resolver
  if (apiPath === '/api/youtube/resolve') {
    const vid = (url.searchParams.get('v') || '').trim();
    if (!vid) return jsonResponse({ error: 'Missing v param' }, 400);

    const watchUrl = `https://www.youtube.com/watch?v=${vid}`;
    const endpoints = [
      `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
      `https://noembed.com/embed?url=${encodeURIComponent(watchUrl)}`,
    ];

    for (const ep of endpoints) {
      try {
        const r = await fetch(ep, { headers: { 'User-Agent': 'DevTube-Netlify/1.0' } });
        if (r.ok) {
          const data = await r.json();
          if (data?.title) {
            await recordEvent('GET', apiPath, 200, `Resolved ${vid}`);
            return jsonResponse({
              videoId: vid,
              title: data.title,
              author: data.author_name || 'YouTube Creator',
              thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
            });
          }
        }
      } catch {}
    }

    return jsonResponse({
      videoId: vid,
      title: null,
      author: null,
      thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
    });
  }

  // 3b. YouTube Playlist Resolver (/api/playlist/resolve?list=PL...)
  if (apiPath === '/api/playlist/resolve') {
    const rawList = (url.searchParams.get('list') || '').trim();
    const listMatch = rawList.match(/[?&]list=([a-zA-Z0-9_-]+)/);
    const playlistId = listMatch ? listMatch[1] : rawList;
    if (!playlistId || playlistId.length < 6) {
      return jsonResponse({ success: false, error: 'Invalid playlist ID', videos: [] }, 400);
    }

    let firstVid = (url.searchParams.get('v') || '').trim();
    if (!firstVid) {
      const vm = rawList.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
      if (vm) firstVid = vm[1];
    }

    let playlistTitle = `YouTube Playlist (${playlistId})`;
    let playlistAuthor = 'YouTube Creator';
    const rssVideos = [];

    try {
      const rssRes = await fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      if (rssRes.ok) {
        const xml = await rssRes.text();
        const feedTitleMatch = xml.match(/<feed[^>]*>[\s\S]*?<title>([^<]+)<\/title>/);
        if (feedTitleMatch) playlistTitle = feedTitleMatch[1].trim();
        const feedAuthorMatch = xml.match(/<author>\s*<name>([^<]+)<\/name>/);
        if (feedAuthorMatch) playlistAuthor = feedAuthorMatch[1].trim();

        const entryMatches = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
        for (const entry of entryMatches) {
          const vidM = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
          const titM = entry.match(/<title>([^<]+)<\/title>/);
          const authM = entry.match(/<name>([^<]+)<\/name>/);
          if (vidM) {
            const vidId = vidM[1].trim();
            if (!firstVid) firstVid = vidId;
            rssVideos.push({
              videoId: vidId,
              title: (titM ? titM[1] : `Video (${vidId})`).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim(),
              channel: (authM ? authM[1] : playlistAuthor).trim(),
              duration: 0,
              url: `https://www.youtube.com/watch?v=${vidId}`,
              thumbnailUrl: `https://i.ytimg.com/vi/${vidId}/mqdefault.jpg`,
            });
          }
        }
      }
    } catch {}

    const fullVideos = [];
    const seen = new Set();
    if (firstVid) {
      try {
        const wRes = await fetch(`https://www.youtube.com/watch?v=${firstVid}&list=${encodeURIComponent(playlistId)}`, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
            Cookie: 'SOCS=CAI',
          },
        });
        if (wRes.ok) {
          const html = await wRes.text();
          const start = html.indexOf('ytInitialData = ');
          if (start !== -1) {
            const jsonStart = start + 'ytInitialData = '.length;
            const end = html.indexOf(';</script>', jsonStart);
            if (end !== -1) {
              const data = JSON.parse(html.slice(jsonStart, end));
              const parseDur = (s) => {
                if (!s) return 600;
                const p = String(s).split(':').map(Number).filter((n) => !Number.isNaN(n));
                if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
                if (p.length === 2) return p[0] * 60 + p[1];
                return p[0] || 600;
              };
              const walk = (obj) => {
                if (!obj || typeof obj !== 'object') return;
                if (Array.isArray(obj)) {
                  for (const it of obj) walk(it);
                  return;
                }
                if (obj.playlistPanelRenderer?.title && typeof obj.playlistPanelRenderer.title === 'string') {
                  playlistTitle = obj.playlistPanelRenderer.title.trim();
                }
                if (obj.playlistPanelVideoRenderer) {
                  const vr = obj.playlistPanelVideoRenderer;
                  const vid = vr.videoId;
                  if (vid && vid.length === 11 && !seen.has(vid)) {
                    seen.add(vid);
                    const t = vr.title?.simpleText || (vr.title?.runs || []).map((r) => r.text || '').join('');
                    const ch = (vr.shortBylineText?.runs || []).map((r) => r.text || '').join('') || playlistAuthor;
                    const d = vr.lengthText?.simpleText || '';
                    fullVideos.push({
                      videoId: vid,
                      title: (t || `Video (${vid})`).trim(),
                      channel: ch.trim(),
                      duration: parseDur(d),
                      url: `https://www.youtube.com/watch?v=${vid}`,
                      thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
                    });
                  }
                }
                for (const val of Object.values(obj)) walk(val);
              };
              walk(data);
            }
          }
        }
      } catch {}
    }

    const videos = fullVideos.length >= rssVideos.length && fullVideos.length > 0 ? fullVideos : rssVideos;
    await recordEvent('GET', apiPath, 200, `Resolved playlist ${playlistId} (${videos.length} videos)`);
    return jsonResponse(
      {
        success: videos.length > 0,
        playlistId,
        title: playlistTitle,
        author: playlistAuthor,
        total: videos.length,
        videos,
      },
      200,
      videos.length > 0 ? 'public, s-maxage=1800, stale-while-revalidate=3600' : undefined
    );
  }

  // 3a. Live YouTube Related / Up-Next Recommendations (/api/youtube/related?v=VIDEO_ID)
  if (apiPath === '/api/youtube/related') {
    const vid = (url.searchParams.get('v') || '').trim();
    const limit = Math.min(24, Math.max(1, Number(url.searchParams.get('limit')) || 16));
    if (!vid || !VALID_YT_ID_RE.test(vid)) {
      return jsonResponse({ success: false, videoId: vid, total: 0, videos: [] }, 400);
    }
    let videos = [];
    try {
      const watchRes = await fetch(`https://www.youtube.com/watch?v=${vid}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
          Cookie: 'SOCS=CAI',
        },
      });
      if (watchRes.ok) {
        const html = await watchRes.text();
        videos = extractYouTubeVideosFromHtml(html, {
          limit,
          excludeIds: [vid],
          idPrefix: 'yt-related',
          defaultCategory: 'Live YouTube Recommended',
          preferSecondary: true,
        });
      }
    } catch {}
    await recordEvent('GET', apiPath, 200, `Fetched ${videos.length} related videos for ${vid}`);
    return jsonResponse(
      { success: videos.length > 0, videoId: vid, total: videos.length, videos },
      200,
      videos.length > 0 ? 'public, s-maxage=900, stale-while-revalidate=1800' : undefined
    );
  }

  // 3c. Live Universal YouTube Search (/api/search?q=...&limit=18)
  if (apiPath === '/api/search') {
    const q = (url.searchParams.get('q') || '').trim();
    const limit = Math.min(30, Math.max(1, Number(url.searchParams.get('limit')) || 18));
    if (!q) {
      return jsonResponse({ query: '', total: 0, matches: [] });
    }

    let matches = [];
    try {
      const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIQAQ%253D%253D`;
      const sRes = await fetch(searchUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
          Cookie: 'SOCS=CAI',
        },
      });
      if (sRes.ok) {
        const html = await sRes.text();
        matches = extractYouTubeVideosFromHtml(html, {
          limit,
          idPrefix: 'yt-search',
          defaultCategory: 'Live YouTube Search',
        });
      }
    } catch {}

    await recordEvent('GET', apiPath, 200, `Searched YouTube for "${q}" (${matches.length} videos)`);
    return jsonResponse(
      { query: q, total: matches.length, matches },
      200,
      matches.length > 0 ? 'public, s-maxage=900, stale-while-revalidate=1800' : undefined
    );
  }

  // 3c2. Developer Taxonomy (8 Domains / 57 Categories) (/api/taxonomy)
  if (apiPath === '/api/taxonomy' && request.method === 'GET') {
    return jsonResponse(
      {
        success: true,
        totalDomains: 8,
        totalCategories: 57,
        domains: AGENT_DOMAINS,
      },
      200,
      'public, s-maxage=3600, stale-while-revalidate=7200'
    );
  }

  // 3c3. AI-Agent Discovery Gateway (/api/agent/discover)
  if (apiPath === '/api/agent/discover' && request.method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim();
    const domain = (url.searchParams.get('domain') || '').trim();
    const level = (url.searchParams.get('level') || '').trim();
    const lang = (url.searchParams.get('lang') || '').trim();
    const limit = Math.min(25, Math.max(1, Number(url.searchParams.get('limit')) || 8));
    const startSec = Math.max(0, Math.floor(Number(url.searchParams.get('t')) || 0));
    const includeTranscript =
      url.searchParams.get('includeTranscript') === '1' ||
      url.searchParams.get('includeTranscript') === 'true';

    const combined = [...filterVerifiedAgentCatalog({ q, domain, level, lang, limit })];
    if (q && combined.length < limit) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2200);
      try {
        const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIQAQ%253D%253D`;
        const sRes = await fetch(searchUrl, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
            Cookie: 'SOCS=CAI',
          },
        });
        if (sRes.ok) {
          const html = await sRes.text();
          const liveMatches = extractYouTubeVideosFromHtml(html, {
            limit: limit - combined.length,
            excludeIds: combined.map((v) => v.videoId),
            idPrefix: 'yt-agent',
            defaultCategory: 'Live YouTube Search',
          });
          combined.push(...liveMatches);
        }
      } catch {} finally {
        clearTimeout(timer);
      }
    }

    const results = combined.slice(0, limit).map((item) => {
      const mapped = buildAgentVideoItem(item, url.origin, startSec);
      if (includeTranscript) {
        mapped.transcriptUrl = `${url.origin}/api/youtube/transcript?v=${encodeURIComponent(mapped.videoId)}`;
      }
      return mapped;
    });

    return jsonResponse({
      success: true,
      engine: 'devtube-agent-discover',
      query: q,
      domain,
      level,
      lang,
      startSeconds: startSec,
      total: results.length,
      results,
    });
  }

  // 3c4. AI-Agent Curriculum Recommender (/api/agent/recommend)
  if (apiPath === '/api/agent/recommend' && request.method === 'GET') {
    const role = (url.searchParams.get('role') || '').trim();
    const goal = (url.searchParams.get('goal') || '').trim();
    const level = (url.searchParams.get('level') || '').trim();
    const limit = Math.min(12, Math.max(1, Number(url.searchParams.get('limit')) || 6));
    const combinedQuery = [role, goal].filter(Boolean).join(' ').trim();

    let matched = filterVerifiedAgentCatalog({ q: combinedQuery, level, limit });
    if (matched.length === 0 && combinedQuery) {
      matched = filterVerifiedAgentCatalog({ level, limit });
    }
    const recommendations = matched.map((item) => buildAgentVideoItem(item, url.origin, 0));

    return jsonResponse({
      success: true,
      engine: 'devtube-agent-recommender',
      role,
      goal,
      level,
      total: recommendations.length,
      recommendations,
    });
  }

  // 3d. YouTube Channel & @handle Full Catalog Sync (/api/channel/resolve?q=@handle)
  if (apiPath === '/api/channel/resolve') {
    const rawQ = (url.searchParams.get('q') || url.searchParams.get('handle') || '').trim();
    if (!rawQ) return jsonResponse({ success: false, error: 'Missing q or handle param', videos: [] }, 400);

    const ytHeaders = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
      Cookie: 'SOCS=CAI',
    };
    const parseDur = (s) => {
      if (!s) return 600;
      const p = String(s).split(':').map(Number).filter((n) => !Number.isNaN(n));
      if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
      if (p.length === 2) return p[0] * 60 + p[1];
      return p[0] || 600;
    };

    let channelPath = '';
    const urlHandleMatch = rawQ.match(
      /(?:youtube\.com\/|^\/?)((?:@[^/?#]+)|(?:channel\/[^/?#]+)|(?:c\/[^/?#]+)|(?:user\/[^/?#]+))/i
    );
    if (urlHandleMatch) {
      channelPath = `/${urlHandleMatch[1].replace(/^(channel|c|user)\//i, (_, p) => `${p.toLowerCase()}/`)}`;
    } else if (/^UC[a-zA-Z0-9_-]{20,}$/.test(rawQ)) {
      channelPath = `/channel/${rawQ}`;
    } else {
      // Discover channel handle via YouTube channel search filter sp=EgIQAg%3D%3D
      try {
        const sRes = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(rawQ)}&sp=EgIQAg%253D%253D`, {
          headers: ytHeaders,
        });
        if (sRes.ok) {
          const sHtml = await sRes.text();
          const baseMatch = sHtml.match(/"canonicalBaseUrl":"(\/@[^"\\]+|\/channel\/UC[^"\\]+|\/c\/[^"\\]+|\/user\/[^"\\]+)"/);
          if (baseMatch) channelPath = baseMatch[1];
        }
      } catch {}
      if (!channelPath) {
        channelPath = `/@${rawQ.replace(/[^a-zA-Z0-9_-]/g, '')}`;
      }
    }

    let channelName = rawQ.replace(/^@/, '');
    let handle = channelPath.startsWith('/@') ? channelPath.slice(1) : rawQ;
    let avatarUrl = '';
    let subscriberCount = '';
    const videos = [];
    const seen = new Set();

    try {
      const chRes = await fetch(`https://www.youtube.com${channelPath}/videos`, { headers: ytHeaders });
      if (chRes.ok) {
        const html = await chRes.text();
        const start = html.indexOf('ytInitialData = ');
        if (start !== -1) {
          const jsonStart = start + 'ytInitialData = '.length;
          const end = html.indexOf(';</script>', jsonStart);
          if (end !== -1) {
            const data = JSON.parse(html.slice(jsonStart, end));
            const meta = data.metadata?.channelMetadataRenderer;
            if (meta?.title) channelName = meta.title.trim();
            if (meta?.avatar?.thumbnails?.length) {
              avatarUrl = meta.avatar.thumbnails[meta.avatar.thumbnails.length - 1].url || '';
            }
            if (meta?.vanityChannelUrl) {
              const hm = meta.vanityChannelUrl.match(/(@[^/?#]+)/);
              if (hm) handle = hm[1];
            }

            const walk = (obj) => {
              if (!obj || typeof obj !== 'object') return;
              if (Array.isArray(obj)) {
                for (const it of obj) walk(it);
                return;
              }
              if (!subscriberCount && obj.subscriberCountText?.simpleText) {
                subscriberCount = obj.subscriberCountText.simpleText;
              }
              if (obj.lockupViewModel && videos.length < 24) {
                const lv = obj.lockupViewModel;
                const vid = lv.contentId;
                const t = lv.metadata?.lockupMetadataViewModel?.title?.content;
                const dBadge = lv.contentImage?.thumbnailViewModel?.overlays?.[0]?.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text || '';
                if (vid && vid.length === 11 && !seen.has(vid) && t) {
                  seen.add(vid);
                  videos.push({
                    id: `chan-${vid}`,
                    videoId: vid,
                    title: String(t).trim(),
                    channel: channelName,
                    duration: parseDur(dBadge),
                    url: `https://www.youtube.com/watch?v=${vid}`,
                    thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
                    viewCount: 100000,
                    source: 'search',
                    category: 'Channel Uploads',
                  });
                }
              }
              if (obj.videoRenderer && videos.length < 24) {
                const vr = obj.videoRenderer;
                const vid = vr.videoId;
                if (vid && vid.length === 11 && !seen.has(vid)) {
                  seen.add(vid);
                  const title = vr.title?.simpleText || (vr.title?.runs || []).map((r) => r.text || '').join('');
                  const durStr = vr.lengthText?.simpleText || '';
                  if (title) {
                    videos.push({
                      id: `chan-${vid}`,
                      videoId: vid,
                      title: title.trim(),
                      channel: channelName,
                      duration: parseDur(durStr),
                      url: `https://www.youtube.com/watch?v=${vid}`,
                      thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
                      viewCount: 100000,
                      source: 'search',
                      category: 'Channel Uploads',
                    });
                  }
                }
              }
              for (const val of Object.values(obj)) walk(val);
            };
            walk(data);
          }
        }
      }
    } catch {}

    await recordEvent('GET', apiPath, 200, `Synced channel ${channelName} (${videos.length} uploads)`);
    return jsonResponse(
      {
        success: videos.length > 0,
        channelName,
        handle,
        avatarUrl,
        subscriberCount,
        channelUrl: `https://www.youtube.com${channelPath}`,
        total: videos.length,
        videos,
      },
      200,
      videos.length > 0 ? 'public, s-maxage=1800, stale-while-revalidate=3600' : undefined
    );
  }

  // 3e. Interactive Transcript & Timed Chapters (/api/youtube/transcript?v={id})
  if (apiPath === '/api/youtube/transcript') {
    const vid = (url.searchParams.get('v') || '').trim();
    if (!vid || vid.length !== 11) {
      return jsonResponse({ success: false, error: 'Invalid videoId', segments: [], chapters: [] }, 400);
    }

    const decodeXmlEntities = (s) =>
      String(s || '')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\n+/g, ' ')
        .trim();

    let language = 'en';
    const segments = [];
    const chapters = [];

    const ytClients = [
      {
        clientName: 'ANDROID',
        clientVersion: '20.10.38',
        userAgent: 'com.google.android.youtube/20.10.38 (Linux; U; Android 14)',
      },
      {
        clientName: 'IOS',
        clientVersion: '19.45.4',
        userAgent: 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)',
      },
      {
        clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER',
        clientVersion: '2.0',
        userAgent: 'Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/537.36 Chrome/124.0.0.0',
      },
    ];

    for (const cli of ytClients) {
      if (segments.length > 0) break;
      try {
        const pRes = await fetch('https://www.youtube.com/youtubei/v1/player', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': cli.userAgent,
          },
          body: JSON.stringify({
            context: { client: { clientName: cli.clientName, clientVersion: cli.clientVersion, hl: 'en', gl: 'US' } },
            videoId: vid,
          }),
        });
        if (pRes.ok) {
          const pData = await pRes.json();
          if (chapters.length === 0) {
            const desc = pData?.videoDetails?.shortDescription || '';
            for (const line of desc.split('\n')) {
              const cm = line.trim().match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s+[-–—]?\s*(.+)$/);
              if (cm) {
                const hrs = cm[1] ? parseInt(cm[1], 10) : 0;
                const mins = parseInt(cm[2], 10);
                const secs = parseInt(cm[3], 10);
                const label = cm[4].trim();
                if (label && label.length <= 100) {
                  chapters.push({ time: hrs * 3600 + mins * 60 + secs, label });
                }
              }
            }
          }

          const tracks = pData?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
          const preferred =
            tracks.find((t) => t.languageCode === 'en' && !t.kind) ||
            tracks.find((t) => String(t.languageCode || '').startsWith('en')) ||
            tracks[0];
          if (preferred?.baseUrl) {
            language = preferred.languageCode || 'en';
            const cRes = await fetch(preferred.baseUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
            if (cRes.ok) {
              const xml = await cRes.text();
              const pMatches = xml.matchAll(/<p\b[^>]*t="(\d+)"(?:[^>]*d="(\d+)")?[^>]*>([\s\S]*?)<\/p>/g);
              for (const m of pMatches) {
                const startSec = Math.floor(parseInt(m[1], 10) / 1000);
                const durSec = m[2] ? Math.max(1, Math.round(parseInt(m[2], 10) / 1000)) : 4;
                const text = decodeXmlEntities(m[3].replace(/<[^>]+>/g, ''));
                if (text) segments.push({ start: startSec, duration: durSec, text });
              }
              if (segments.length === 0) {
                const tMatches = xml.matchAll(/<text\b[^>]*start="([\d.]+)"(?:[^>]*dur="([\d.]+)")?[^>]*>([\s\S]*?)<\/text>/g);
                for (const m of tMatches) {
                  const startSec = Math.floor(parseFloat(m[1]));
                  const durSec = m[2] ? Math.max(1, Math.round(parseFloat(m[2]))) : 4;
                  const text = decodeXmlEntities(m[3].replace(/<[^>]+>/g, ''));
                  if (text) segments.push({ start: startSec, duration: durSec, text });
                }
              }
            }
          }
        }
      } catch {}
    }

    await recordEvent('GET', apiPath, 200, `Loaded transcript for ${vid} (${segments.length} lines, ${chapters.length} chapters)`);
    return jsonResponse({
      success: segments.length > 0 || chapters.length > 0,
      videoId: vid,
      language,
      totalSegments: segments.length,
      segments,
      chapters,
    });
  }

  // 4. Custom Videos Sync API
  if (apiPath === '/api/custom-videos') {
    if (request.method === 'GET') {
      const items = await getCustomVideos();
      return jsonResponse({ total: items.length, items });
    }
    if (request.method === 'POST') {
      try {
        const video = await request.json();
        let items = await getCustomVideos();
        if (video?.videoId) {
          items = await saveCustomVideo(video, 100);
          await recordEvent('POST', apiPath, 200, `Saved ${video.title || video.videoId}`);
        }
        return jsonResponse({ success: true, item: video, total: items.length });
      } catch (e) {
        return jsonResponse({ error: e.message }, 400);
      }
    }
  }

  if (apiPath.startsWith('/api/custom-videos/') && request.method === 'DELETE') {
    const id = decodeURIComponent(apiPath.replace('/api/custom-videos/', '')).trim();
    const items = await deleteCustomVideo(id);
    await recordEvent('DELETE', apiPath, 200, `Deleted ${id}`);
    return jsonResponse({ success: true, total: items.length });
  }

  // 5. Apify Dataset (optional env vars)
  if (apiPath === '/api/apify/items') {
    const datasetId = process.env.APIFY_DATASET_ID;
    const token = process.env.APIFY_API_TOKEN;
    if (datasetId && token) {
      try {
        const res = await fetch(
          `https://api.apify.com/v2/datasets/${datasetId}/items?token=${token}&limit=50`
        );
        if (res.ok) {
          const items = await res.json();
          if (Array.isArray(items)) {
            return jsonResponse({ total: items.length, items });
          }
        }
      } catch {}
    }
    return jsonResponse({ total: 0, items: [] });
  }

  // 6. Groq AI Career Recommendation Curation
  if (apiPath === '/api/recommendations/groq-curate' && request.method === 'POST') {
    try {
      const req = await request.json();
      const candidates = Array.isArray(req.videos) ? req.videos.slice(0, 30) : [];
      const limit = Number(req.limit) || 6;
      const groqKey = process.env.GROQ_API_KEY;

      if (groqKey && candidates.length > 0) {
        try {
          const summaries = candidates.map((v) => ({
            videoId: v.videoId || v.id,
            title: v.title,
            channel: v.channel,
            category: v.category,
            domain: v.domain || '',
            duration: v.duration || 600,
            tags: Array.isArray(v.tags) ? v.tags.slice(0, 6) : [],
          }));

          const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${groqKey}`,
            },
            body: JSON.stringify({
              model: 'qwen/qwen3.8-27b',
              temperature: 0.2,
              max_tokens: 900,
              messages: [
                {
                  role: 'system',
                  content: 'Return ONLY valid raw JSON matching the requested schema.',
                },
                {
                  role: 'user',
                  content: `Curate ${limit} top videos for Role: ${req.role}, Level: ${req.level}, Goal: ${req.goal}. Catalog: ${JSON.stringify(summaries)}. Output JSON: {"personaSummary":"...","topRoleSkills":["..."],"recommendations":[{"videoId":"...","rank":1,"relevanceScore":95,"badge":"Must-Watch","reason":"...","curriculumStep":"Step 1"}]}`,
                },
              ],
            }),
          });

          if (groqRes.ok) {
            const payload = await groqRes.json();
            let raw = (payload?.choices?.[0]?.message?.content || '')
              .replace(/<think>[\s\S]*?<\/think>/gi, '')
              .trim();
            if (raw.startsWith('```')) {
              raw = raw.replace(/^```(?:json)?\n?/i, '').replace(/```$/, '').trim();
            }
            const parsed = JSON.parse(raw);
            const validIds = new Set(candidates.map((v) => String(v.videoId || v.id)));
            const cleanRecs = (Array.isArray(parsed.recommendations) ? parsed.recommendations : []).filter(
              (r) => validIds.has(String(r?.videoId || ''))
            );
            if (cleanRecs.length > 0) {
              await recordEvent('POST', apiPath, 200, `Groq curated ${cleanRecs.length} items`);
              return jsonResponse({
                success: true,
                engine: 'netlify-groq-qwen3.8-27b',
                personaSummary: parsed.personaSummary || '',
                topRoleSkills: parsed.topRoleSkills || [],
                recommendations: cleanRecs.slice(0, limit),
                cached: false,
              });
            }
          }
        } catch {}
      }

      // Deterministic topic fallback ranking
      const stopWords = new Set(['the', 'and', 'for', 'with', 'want', 'master', 'learn', 'from', 'this', 'that', 'your', 'into']);
      const keywords = (`${req.role || ''} ${req.goal || ''}`.toLowerCase().match(/[a-z0-9+#-]+/g) || []).filter(
        (k) => k.length > 1 && !stopWords.has(k)
      );
      const liked = new Set(req.likedVideoIds || []);
      const likedCategories = new Set(
        candidates
          .filter((v) => liked.has(v.videoId || v.id) && v.category)
          .map((v) => String(v.category).toLowerCase())
      );
      const scored = candidates.map((v) => {
        const title = String(v.title || '').toLowerCase();
        const cat = String(v.category || '').toLowerCase();
        const dom = String(v.domain || '').toLowerCase();
        const tags = Array.isArray(v.tags) ? v.tags.join(' ').toLowerCase() : '';
        let score = 45;
        for (const kw of keywords) {
          if (title.includes(kw)) score += 14;
          if (cat.includes(kw) || tags.includes(kw)) score += 10;
          if (dom.includes(kw)) score += 6;
        }
        if (cat && likedCategories.has(cat)) score += 14;
        if (liked.has(v.videoId || v.id)) score += 6;
        return { score, v };
      });
      scored.sort((a, b) => b.score - a.score);

      const topSelected = scored.slice(0, limit);
      const derivedSkills = Array.from(
        new Set(topSelected.map(({ v }) => v.category).filter(Boolean))
      ).slice(0, 4);
      const recommendations = topSelected.map(({ score, v }, idx) => ({
        videoId: v.videoId || v.id,
        rank: idx + 1,
        relevanceScore: Math.min(98, score),
        badge: idx === 0 ? 'Top Recommended' : 'Topic Match',
        reason: `Aligned with ${req.role || 'Developer'} focus on ${v.category || 'engineering'}.`,
        curriculumStep: `Step ${idx + 1}: ${v.category || 'Core Mastery'}`,
      }));

      await recordEvent('POST', apiPath, 200, 'Curated via Netlify fallback');
      return jsonResponse({
        success: true,
        engine: 'netlify-edge-curate',
        personaSummary: `Curated high-impact developer curriculum for ${req.role || 'Software Engineer'}.`,
        topRoleSkills: derivedSkills.length > 0 ? derivedSkills : ['System Design', 'AI & LLMs', 'Full-Stack Architecture', 'Production Engineering'],
        recommendations,
        cached: false,
      });
    } catch (e) {
      return jsonResponse({ error: e.message }, 400);
    }
  }

  // 7. Groq AI Video Takeaways (with transcript grounding + llama-3.3-70b-versatile fallback)
  if (apiPath === '/api/video/summarize' && request.method === 'POST') {
    try {
      const req = await request.json();
      const groqKey = process.env.GROQ_API_KEY;
      const transcriptExcerpt = String(req.transcript || '').trim().slice(0, 4000);
      const rawChapters = Array.isArray(req.chapters) ? req.chapters.slice(0, 25) : [];
      const chapterPairs = rawChapters
        .map((ch) => {
          if (!ch || typeof ch !== 'object') return null;
          const label = String(ch.label || ch.title || '').trim();
          if (!label) return null;
          const rawTime = ch.time !== undefined && ch.time !== null ? ch.time : ch.start || 0;
          const tSec = Math.max(0, Math.floor(Number(rawTime) || 0));
          return { time: tSec, label };
        })
        .filter(Boolean);

      const cleanedTranscript = transcriptExcerpt.replace(/\s+/g, ' ').trim();
      let sentences = [];
      if (cleanedTranscript) {
        const splitParts = cleanedTranscript
          .split(/(?<=[.!?])\s+/)
          .map((s) => s.trim())
          .filter((s) => s.length >= 32);
        if (splitParts.length >= 3) {
          sentences = splitParts.slice(0, 8);
        } else {
          const words = cleanedTranscript.split(' ');
          for (let i = 0; i < Math.min(words.length, 144); i += 18) {
            const chunk = words.slice(i, i + 18).join(' ').trim();
            if (chunk.length >= 32) sentences.push(`${chunk}.`);
          }
          sentences = sentences.slice(0, 6);
        }
      }

      const topic = req.category || req.domain || 'Software Engineering';
      const creator = req.channel || 'top educators';
      const fallbackOverview =
        sentences.length >= 2
          ? `${sentences[0]} ${sentences[1]}`.slice(0, 420)
          : sentences.length === 1
          ? `${sentences[0]} Presented by ${creator} in ${topic}.`.slice(0, 420)
          : `Comprehensive ${topic} masterclass covering "${req.title}" by ${creator}.`;

      const fallbackTakeaways = [];
      for (const s of sentences.slice(0, 4)) {
        if (!fallbackTakeaways.includes(s)) fallbackTakeaways.push(s);
      }
      for (const ch of chapterPairs) {
        if (fallbackTakeaways.length >= 4) break;
        fallbackTakeaways.push(`Walkthrough section: ${ch.label}.`);
      }
      if (fallbackTakeaways.length === 0) {
        fallbackTakeaways.push(
          `Core conceptual model and architecture in ${topic}.`,
          `Practical implementation techniques from ${req.channel || 'the instructor'}.`,
          'Real-world debugging, scaling, and edge-case considerations.'
        );
      }

      let fallbackFlashcards = chapterPairs.slice(0, 3).map((ch, idx) => ({
        front: `In "${req.title}", what is taught in the '${ch.label}' section?`,
        back: sentences[idx] || `Covered in the '${ch.label}' segment of ${req.title}.`,
        timestamp: ch.time,
      }));
      if (fallbackFlashcards.length === 0 && sentences.length > 0) {
        fallbackFlashcards = sentences.slice(0, 3).map((s, idx) => ({
          front: `Key concept #${idx + 1} from "${req.title}" (${topic})`,
          back: s,
          timestamp: 0,
        }));
      }
      if (fallbackFlashcards.length === 0) {
        fallbackFlashcards = [
          {
            front: `What core engineering problem does "${req.title}" address?`,
            back: fallbackOverview,
            timestamp: 0,
          },
          {
            front: `What are the primary implementation takeaways in ${topic}?`,
            back: fallbackTakeaways.slice(0, 2).join(' '),
            timestamp: 0,
          },
        ];
      }

      const transcriptHint = transcriptExcerpt ? `\nSpoken Transcript Excerpt:\n${transcriptExcerpt}` : '';
      const chaptersHint =
        chapterPairs.length > 0
          ? `\nChapters:\n${chapterPairs.map((ch) => `- ${ch.time}s: ${ch.label}`).join('\n')}`
          : '';
      if (groqKey) {
        for (const modelId of ['qwen/qwen3.8-27b', 'llama-3.3-70b-versatile']) {
          try {
            const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${groqKey}`,
              },
              body: JSON.stringify({
                model: modelId,
                temperature: 0.2,
                max_tokens: 900,
                messages: [
                  { role: 'system', content: 'Respond ONLY with raw valid JSON.' },
                  {
                    role: 'user',
                    content: `Summarize tutorial "${req.title}" by ${req.channel} (${topic}).${chaptersHint}${transcriptHint}\nJSON keys: overview (string), prerequisites (string[]), keyTakeaways (string[]), codeSnippets (string[]), flashcards (array of {front: string, back: string, timestamp: number}), difficulty (string).`,
                  },
                ],
              }),
            });
            if (groqRes.ok) {
              const payload = await groqRes.json();
              let raw = payload?.choices?.[0]?.message?.content?.trim() || '';
              if (raw.startsWith('```')) {
                raw = raw.replace(/^```(?:json)?\n?/i, '').replace(/```$/, '').trim();
              }
              const parsed = JSON.parse(raw);
              const normalizedCards = Array.isArray(parsed.flashcards)
                ? parsed.flashcards
                    .slice(0, 8)
                    .filter((c) => c && c.front && c.back)
                    .map((c) => ({
                      front: String(c.front).trim(),
                      back: String(c.back).trim(),
                      timestamp: Math.max(0, Math.floor(Number(c.timestamp) || 0)),
                    }))
                : [];
              return jsonResponse({
                success: true,
                engine: `netlify-${modelId}`,
                videoId: req.videoId,
                overview: parsed.overview || fallbackOverview,
                prerequisites: parsed.prerequisites || [`Working familiarity with ${topic}`],
                keyTakeaways: parsed.keyTakeaways || fallbackTakeaways,
                codeSnippets: parsed.codeSnippets || [`# Practice workspace for ${topic}`],
                flashcards: normalizedCards.length > 0 ? normalizedCards : fallbackFlashcards,
                difficulty: parsed.difficulty || 'Intermediate',
              });
            }
          } catch {}
        }
      }

      return jsonResponse({
        success: true,
        engine: 'netlify-edge-summary',
        videoId: req.videoId,
        overview: fallbackOverview,
        prerequisites: [`Working familiarity with ${topic}`, 'Modern development environment'],
        keyTakeaways: fallbackTakeaways,
        codeSnippets: [`# Practice workspace for ${topic}\n# Use Timestamp Bookmarks below to capture code notes`],
        flashcards: fallbackFlashcards,
        difficulty: 'Intermediate',
      });
    } catch (e) {
      return jsonResponse({ error: e.message }, 400);
    }
  }

  // 8. Live Sync, Network, Events & Notifications graceful responses on Netlify
  if (
    apiPath === '/api/live-sync/stream' ||
    apiPath === '/api/events/stream' ||
    apiPath === '/api/notifications/stream'
  ) {
    return sseSnapshotResponse(apiPath, url.origin);
  }
  if (apiPath === '/api/events/recent') {
    const now = Date.now();
    const version = await resolveLiveVersion(url.origin);
    const limit = Math.min(60, Math.max(1, Number(url.searchParams.get('limit')) || 30));
    const since = Math.max(0, Number(url.searchParams.get('since')) || 0);
    const allEvents = await getRecentEvents();
    const allNotifications = await getRecentNotifications();
    const filteredEvents = (since > 0 ? allEvents.filter((e) => Number(e.timestamp || 0) > since) : allEvents).slice(0, limit);
    const filteredNotifications = (since > 0 ? allNotifications.filter((n) => Number(n.timestamp || 0) > since) : allNotifications).slice(0, limit);
    return jsonResponse({
      total: allEvents.length,
      events: filteredEvents,
      notifications: filteredNotifications,
      buildId: version.buildId,
      liveSig: version.liveSig,
      buildTime: version.buildTime,
      serverTime: now,
      platform: RUNTIME_PLATFORM,
      sseSupported: false,
    });
  }
  if (apiPath === '/api/cloudflare/status') {
    return jsonResponse({
      tunnelUrl: null,
      productionUrl: url.origin,
      active: true,
      tunnelExeExists: false,
      platform: RUNTIME_PLATFORM,
    });
  }
  if (apiPath === '/api/network-info') {
    return jsonResponse({
      hostname: url.hostname,
      primaryIp: url.hostname,
      allIps: [url.hostname],
      port: 443,
      mobileUrl: url.origin,
      localWifiUrl: url.origin,
      cloudflareUrl: url.origin,
      productionUrl: url.origin,
    });
  }
  if (apiPath === '/api/live-sync/reload' && request.method === 'POST') {
    await recordEvent('POST', apiPath, 200, 'Triggered clean reload');
    return jsonResponse({ success: true, reason: `${RUNTIME_SERVICE_LABEL} clean cache refresh`, timestamp: Date.now() });
  }
  if (apiPath === '/api/notifications/broadcast' && request.method === 'POST') {
    let payload = {};
    try {
      payload = await request.json();
    } catch {}
    const notification = {
      id: String(payload.id || `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
      title: String(payload.title || 'DevTube Alert'),
      message: String(payload.message || payload.body || 'Update dispatched cleanly'),
      type: String(payload.type || 'info'),
      url: payload.url || null,
      metadata: payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {},
      timestamp: Number(payload.timestamp) || Date.now(),
    };
    await appendNotification(notification);
    await recordEvent('POST', apiPath, 200, notification.title || 'Broadcast sent');
    const { fcmTokens, webPushSubs } = await listPushTargets(process.env);
    const { webPush, fcm } = await dispatchPushBroadcast({
      webPushSubs,
      fcmTokens,
      notification,
      env: process.env,
    });
    const totalDelivered = 1 + (webPush.sent || 0) + (fcm.sent || 0);
    return jsonResponse({
      success: true,
      delivered: {
        sse: 0,
        ws: 0,
        webPush,
        fcm,
        total: totalDelivered,
      },
      notification,
    });
  }

  // 8b. Cross-Device Learning Profile Sync (/api/sync/push & /api/sync/pull)
  if (apiPath === '/api/sync/push' && request.method === 'POST') {
    try {
      const body = await request.json();
      const code = String(body.code || '').trim().toUpperCase();
      if (!code || !body.snapshot) {
        return jsonResponse({ success: false, error: 'Missing sync code or snapshot' }, 400);
      }
      const { storage } = await setSyncProfile(code, body.snapshot);
      await recordEvent('POST', apiPath, 200, `Synced profile ${code}`);
      return jsonResponse({ success: true, code, storage });
    } catch (e) {
      return jsonResponse({ success: false, error: e.message }, 400);
    }
  }
  if (apiPath === '/api/sync/pull') {
    const code = (url.searchParams.get('code') || '').trim().toUpperCase();
    const snapshot = code ? await getSyncProfile(code) : null;
    if (code && snapshot !== null) {
      return jsonResponse({ success: true, code, snapshot });
    }
    return jsonResponse({ success: false, error: 'Sync code not found in serverless store; use Portable Sync Link instead.' }, 404);
  }

  // 8c. Community Discussions & Timestamp Q&A (/api/social/comments)
  if (apiPath === '/api/social/comments') {
    if (request.method === 'GET') {
      const vid = (url.searchParams.get('v') || '').trim();
      const list = vid ? await getVideoComments(vid) : [];
      return jsonResponse({ success: true, videoId: vid, comments: list });
    }
    if (request.method === 'POST') {
      try {
        const body = await request.json();
        const vid = String(body.videoId || '').trim();
        if (!vid || !body.text) {
          return jsonResponse({ success: false, error: 'Missing videoId or comment text' }, 400);
        }
        const updated = await addVideoComment(vid, body);
        await recordEvent('POST', apiPath, 200, `Posted Q&A note on ${vid}`);
        return jsonResponse({ success: true, videoId: vid, comments: updated });
      } catch (e) {
        return jsonResponse({ success: false, error: e.message }, 400);
      }
    }
  }

  if (apiPath === '/api/rooms/sync') {
    if (request.method === 'GET') {
      const roomId = (url.searchParams.get('roomId') || '').trim();
      const state = roomId ? await getRoomState(roomId) : null;
      return jsonResponse({ success: Boolean(state), serverTime: Date.now(), room: state });
    }
    if (request.method === 'POST') {
      try {
        const body = await request.json();
        const roomId = String(body.roomId || '').trim();
        if (!roomId) return jsonResponse({ success: false, error: 'Missing roomId' }, 400);
        const nowMs = Date.now();
        const cur = await getRoomState(roomId);
        const incomingSeq = Number(body.sequence || 0);
        if (cur && incomingSeq > 0 && incomingSeq < Number(cur.sequence || 0)) {
          return jsonResponse({ success: true, ignoredStale: true, serverTime: nowMs, room: cur });
        }
        const nextSeq = Math.max(incomingSeq, cur ? Number(cur.sequence || 0) + 1 : 1);
        const state = {
          roomId,
          videoId: String(body.videoId || '').trim(),
          hostId: String(body.hostId || 'host').trim(),
          playbackState: String(body.playbackState || 'PLAYING').toUpperCase() === 'PAUSED' ? 'PAUSED' : 'PLAYING',
          anchorPositionSec: Math.max(0, Number(body.anchorPositionSec || 0)),
          anchorServerTimestampMs: nowMs,
          playbackRate: Math.max(0.5, Math.min(2.5, Number(body.playbackRate || 1.0))),
          activeParticipants: Math.max(1, Number(body.activeParticipants || 1)),
          sequence: nextSeq,
        };
        await setRoomState(roomId, state);
        return jsonResponse({ success: true, serverTime: nowMs, room: state });
      } catch (e) {
        return jsonResponse({ success: false, error: e.message }, 400);
      }
    }
  }

  if (apiPath === '/api/push/register-token' && request.method === 'POST') {
    try {
      const body = await request.json();
      const token = String(body.token || '').trim();
      if (!token) return jsonResponse({ success: false, error: 'Missing FCM token' }, 400);
      const result = await registerFcmToken(
        {
          token,
          deviceId: String(body.deviceId || ''),
          platform: String(body.platform || 'android'),
        },
        process.env
      );
      return jsonResponse({
        success: true,
        registered: true,
        storedBackend: result.storedBackend,
        totalTokens: result.totalTokens,
      });
    } catch (e) {
      return jsonResponse({ success: false, error: e.message }, 400);
    }
  }

  if ((apiPath === '/api/push/subscribe' || url.pathname === '/push/subscribe') && request.method === 'POST') {
    try {
      const sub = await request.json();
      const endpoint = String(sub?.endpoint || '').trim();
      if (!endpoint) {
        return jsonResponse({ success: false, error: 'Missing push subscription endpoint' }, 400);
      }
      const result = await saveWebPushSub({ ...sub, endpoint }, process.env);
      return jsonResponse({
        success: true,
        subscribed: true,
        message: 'Subscription saved',
        storedBackend: result.storedBackend,
        totalSubscriptions: result.totalSubscriptions,
      });
    } catch (e) {
      return jsonResponse({ success: false, error: e.message }, 400);
    }
  }

  if (apiPath === '/api/videos/durations') {
    const rawIds = (url.searchParams.get('ids') || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 60);
    const durations = await fetchVideoDurationsMap(rawIds, {
      youtubeApiKey: process.env.YOUTUBE_API_KEY || '',
    });
    return jsonResponse({ success: true, total: Object.keys(durations).length, durations });
  }

  // 8d. Real-Time Channel Live Uploads Feed & WebSub Webhook
  if (apiPath === '/api/feeds/live-uploads' || apiPath === '/api/live-feeds') {
    const handlesParam = url.searchParams.get('handles') || url.searchParams.get('channels') || '';
    const limit = parseInt(url.searchParams.get('limit') || '24', 10) || 24;
    const force = url.searchParams.get('force') === '1' || url.searchParams.get('force') === 'true';
    const strictTechOnly = url.searchParams.get('strictTechOnly') !== '0';
    const feedData = await collectLiveChannelUploads({
      handlesParam,
      limit,
      force,
      strictTechOnly,
      cacheMap: liveFeedCache,
      channelIdCache: liveChannelIdCache,
      youtubeApiKey: process.env.YOUTUBE_API_KEY || '',
    });
    return jsonResponse(feedData);
  }
  if (apiPath === '/api/recommendations/ranked') {
    const domain = url.searchParams.get('domain') || '';
    const limit = parseInt(url.searchParams.get('limit') || '24', 10) || 24;
    const strictTechOnly = url.searchParams.get('strictTechOnly') !== '0';
    const feedData = await collectLiveChannelUploads({
      limit: Math.max(limit, 24),
      cacheMap: liveFeedCache,
      channelIdCache: liveChannelIdCache,
      youtubeApiKey: process.env.YOUTUBE_API_KEY || '',
    });
    const storedVideos = await getCustomVideos();
    const pool = [...storedVideos, ...(feedData.uploads || [])];
    const batch = buildRankedRecommendationsBatch(pool, { domain, strictTechOnly, limit });
    const ifNoneMatch = (request.headers.get('If-None-Match') || '').trim();
    if (ifNoneMatch && ifNoneMatch === batch.etag) {
      return new Response(null, { status: 304, headers: { ...CORS_HEADERS, ETag: batch.etag } });
    }
    return new Response(JSON.stringify(batch), {
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', ETag: batch.etag },
    });
  }
  if (apiPath === '/api/webhooks/youtube') {
    if (request.method === 'GET') {
      const challenge = url.searchParams.get('hub.challenge') || '';
      if (challenge) {
        return new Response(challenge, { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'text/plain' } });
      }
      return jsonResponse({ success: true, status: 'DevTube Netlify WebSub webhook ready' });
    }
    if (request.method === 'POST') {
      const xmlText = await request.text();
      const entries = parseYouTubeAtomXml(xmlText, { limit: 10, channelIdCache: liveChannelIdCache });
      if (!entries.length) {
        return jsonResponse({ success: false, ingested: 0, error: 'No valid YouTube Atom entries found' }, 400);
      }
      liveFeedCache.clear();
      let storedVideos = await getCustomVideos();
      const existingIds = new Set(storedVideos.map((v) => v.videoId));
      const ingested = [];
      for (const entry of entries) {
        if (!existingIds.has(entry.videoId)) {
          existingIds.add(entry.videoId);
          storedVideos = [entry, ...storedVideos].slice(0, 200);
          ingested.push(entry);
          await recordEvent('POST', apiPath, 200, `New Video from ${entry.channel}: ${entry.title}`);
        }
      }
      if (ingested.length > 0) {
        await setCustomVideosList(storedVideos);
      }
      return jsonResponse({ success: true, ingested: ingested.length, entries });
    }
  }

  return jsonResponse({ status: 'ok', path: apiPath, platform: RUNTIME_PLATFORM });
}
