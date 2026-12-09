/**
 * Shared Zero-Quota YouTube Live Channel Feed & WebSub Atom XML Parser
 * Runs identically in Cloudflare Workers, Netlify Functions, and Node.js ESM tests.
 */

export const DEFAULT_LIVE_CHANNEL_HANDLES = [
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

const VALID_YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const YT_BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  Cookie: 'SOCS=CAI',
};

export function decodeXmlText(raw) {
  return String(raw || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export function inferFeedDomain(title) {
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

function parseDurSec(durStr) {
  if (!durStr) return 720;
  const parts = String(durStr).trim().split(':').map(Number).filter((n) => !Number.isNaN(n));
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 720;
}

function parseViewNum(viewStr) {
  if (!viewStr) return 120000;
  const m = String(viewStr).replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([KMB])?/i);
  if (!m) return 120000;
  const num = parseFloat(m[1]);
  const unit = (m[2] || '').toUpperCase();
  if (unit === 'B') return Math.round(num * 1_000_000_000);
  if (unit === 'M') return Math.round(num * 1_000_000);
  if (unit === 'K') return Math.round(num * 1_000);
  return Math.round(num) || 120000;
}

export function parseRelativeTimeMs(text, nowMs = Date.now()) {
  if (!text) return null;
  const m = String(text).match(/(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago/i);
  if (!m) return null;
  const val = parseInt(m[1], 10);
  const unit = m[2].toLowerCase();
  const secMap = {
    second: 1,
    minute: 60,
    hour: 3600,
    day: 86400,
    week: 604800,
    month: 2592000,
    year: 31536000,
  };
  return nowMs - val * (secMap[unit] || 86400) * 1000;
}

export function parseYouTubeAtomXml(
  xmlText,
  { fallbackHandle = '', fallbackChannel = 'YouTube Creator', limit = 8, channelIdCache = null } = {}
) {
  if (!xmlText || !String(xmlText).includes('<entry')) return [];
  const headerChannelMatch = String(xmlText).match(/<feed[\s\S]*?<author>\s*<name>([\s\S]*?)<\/name>/i);
  const feedAuthor = headerChannelMatch ? decodeXmlText(headerChannelMatch[1]) : fallbackChannel;
  const feedChanIdMatch = String(xmlText).match(/<feed[\s\S]*?<yt:channelId>([^<]+)<\/yt:channelId>/i);
  const feedChannelId = feedChanIdMatch ? feedChanIdMatch[1].trim() : '';

  if (channelIdCache && fallbackHandle.startsWith('@') && /^UC[a-zA-Z0-9_-]{20,}$/.test(feedChannelId)) {
    channelIdCache.set(fallbackHandle.toLowerCase(), feedChannelId);
  }

  const out = [];
  const nowMs = Date.now();
  const entryRe = /<entry>([\s\S]*?)<\/entry>/gi;
  let match;
  let idx = 0;

  while ((match = entryRe.exec(String(xmlText))) !== null && out.length < limit) {
    const block = match[1];
    const vidMatch = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i);
    const vid = vidMatch ? vidMatch[1].trim() : '';
    if (!vid || !VALID_YT_ID_RE.test(vid)) continue;

    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const authorMatch = block.match(/<author>\s*<name>([\s\S]*?)<\/name>/i);
    const chanIdMatch = block.match(/<yt:channelId>([^<]+)<\/yt:channelId>/i);
    const pubMatch = block.match(/<published>([^<]+)<\/published>/i) || block.match(/<updated>([^<]+)<\/updated>/i);
    const viewsMatch = block.match(/<media:statistics[^>]+views=["'](\d+)["']/i);

    const title = titleMatch ? decodeXmlText(titleMatch[1]) : `Upload (${vid})`;
    const channel = authorMatch ? decodeXmlText(authorMatch[1]) : feedAuthor;
    const channelId = chanIdMatch ? chanIdMatch[1].trim() : feedChannelId;
    const publishedAt = pubMatch ? pubMatch[1].trim() : new Date(nowMs - idx * 60_000).toISOString();
    const parsedTs = Date.parse(publishedAt);
    const timestamp = Number.isFinite(parsedTs) ? parsedTs : nowMs - idx * 60_000;
    const viewCount = viewsMatch ? Math.max(1, parseInt(viewsMatch[1], 10)) : 120000;
    const inferredDomain = inferFeedDomain(title);

    out.push({
      id: `live-${vid}`,
      videoId: vid,
      title,
      channel: channel || 'YouTube Creator',
      channelId,
      handle: fallbackHandle,
      publishedAt,
      timestamp,
      duration: 720,
      url: `https://www.youtube.com/watch?v=${vid}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
      viewCount,
      domain: inferredDomain,
      category: inferredDomain,
      source: 'search',
    });
    idx++;
  }

  return out;
}

async function fetchWithTimeout(fetchImpl, url, options = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSingleChannelLiveUploads(
  handleOrId,
  { perChannelLimit = 4, channelIdCache = null, fetchImpl = fetch } = {}
) {
  const raw = String(handleOrId || '').trim();
  if (!raw) return [];
  const key = raw.toLowerCase();
  const handleLabel = raw.startsWith('@') ? raw : '';
  const directCid = /^UC[a-zA-Z0-9_-]{20,}$/.test(raw) ? raw : channelIdCache?.get(key) || '';

  if (directCid) {
    try {
      const rssRes = await fetchWithTimeout(
        fetchImpl,
        `https://www.youtube.com/feeds/videos.xml?channel_id=${directCid}`,
        { headers: { 'User-Agent': YT_BROWSER_HEADERS['User-Agent'] } },
        5000
      );
      if (rssRes.ok) {
        const xmlText = await rssRes.text();
        const rssItems = parseYouTubeAtomXml(xmlText, {
          fallbackHandle: handleLabel,
          limit: perChannelLimit,
          channelIdCache,
        });
        if (rssItems.length > 0) return rssItems;
      }
    } catch {}
  }

  const channelPath = directCid
    ? `/channel/${directCid}`
    : raw.startsWith('@')
    ? `/${raw.split(/[/?#]/)[0]}`
    : `/@${raw.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const items = [];
  const seen = new Set();
  const nowMs = Date.now();

  try {
    const res = await fetchWithTimeout(
      fetchImpl,
      `https://www.youtube.com${channelPath}/videos`,
      { headers: YT_BROWSER_HEADERS },
      6500
    );
    if (!res.ok) return items;
    const html = await res.text();
    const cidMatch = html.match(/"(?:externalId|channelId)":"(UC[a-zA-Z0-9_-]{20,})"/);
    const discoveredCid = cidMatch ? cidMatch[1] : directCid;
    if (discoveredCid && channelIdCache) {
      channelIdCache.set(key, discoveredCid);
      try {
        const rssRes = await fetchWithTimeout(
          fetchImpl,
          `https://www.youtube.com/feeds/videos.xml?channel_id=${discoveredCid}`,
          { headers: { 'User-Agent': YT_BROWSER_HEADERS['User-Agent'] } },
          4500
        );
        if (rssRes.ok) {
          const rssItems = parseYouTubeAtomXml(await rssRes.text(), {
            fallbackHandle: handleLabel,
            limit: perChannelLimit,
            channelIdCache,
          });
          if (rssItems.length > 0) return rssItems;
        }
      } catch {}
    }

    const start = html.indexOf('ytInitialData = ');
    if (start === -1) return items;
    const jsStart = start + 'ytInitialData = '.length;
    const end = html.indexOf(';</script>', jsStart);
    if (end === -1) return items;
    const data = JSON.parse(html.slice(jsStart, end));
    const channelName = String(
      data?.metadata?.channelMetadataRenderer?.title || handleLabel.replace(/^@/, '') || 'YouTube Creator'
    ).trim();

    const walk = (obj) => {
      if (!obj || typeof obj !== 'object' || items.length >= perChannelLimit) return;
      if (Array.isArray(obj)) {
        for (const it of obj) walk(it);
        return;
      }
      if (obj.videoRenderer) {
        const vr = obj.videoRenderer;
        const vid = vr.videoId;
        if (vid && VALID_YT_ID_RE.test(vid) && !seen.has(vid)) {
          seen.add(vid);
          const title = String(vr.title?.simpleText || (vr.title?.runs || []).map((r) => r.text || '').join('')).trim();
          const pubTxt = vr.publishedTimeText?.simpleText || '';
          const tsMs = parseRelativeTimeMs(pubTxt, nowMs) || nowMs - items.length * 300_000;
          if (title) {
            const domain = inferFeedDomain(title);
            items.push({
              id: `live-${vid}`,
              videoId: vid,
              title,
              channel: channelName,
              channelId: discoveredCid,
              handle: handleLabel,
              publishedAt: new Date(tsMs).toISOString(),
              publishedText: pubTxt,
              timestamp: tsMs,
              duration: parseDurSec(vr.lengthText?.simpleText || ''),
              url: `https://www.youtube.com/watch?v=${vid}`,
              thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
              viewCount: parseViewNum(vr.viewCountText?.simpleText || ''),
              domain,
              category: domain,
              source: 'search',
            });
          }
        }
      } else if (obj.lockupViewModel) {
        const lv = obj.lockupViewModel;
        const vid = lv.contentId;
        const title = String(lv.metadata?.lockupMetadataViewModel?.title?.content || '').trim();
        if (vid && VALID_YT_ID_RE.test(vid) && !seen.has(vid) && title) {
          seen.add(vid);
          const tsMs = nowMs - items.length * 300_000;
          const domain = inferFeedDomain(title);
          items.push({
            id: `live-${vid}`,
            videoId: vid,
            title,
            channel: channelName,
            channelId: discoveredCid,
            handle: handleLabel,
            publishedAt: new Date(tsMs).toISOString(),
            timestamp: tsMs,
            duration: 720,
            url: `https://www.youtube.com/watch?v=${vid}`,
            thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
            viewCount: 120000,
            domain,
            category: domain,
            source: 'search',
          });
        }
      }
      for (const val of Object.values(obj)) walk(val);
    };
    walk(data);
  } catch {}
  return items;
}

export async function collectLiveChannelUploads({
  handlesParam = '',
  limit = 24,
  force = false,
  cacheMap = null,
  channelIdCache = null,
  fetchImpl = fetch,
} = {}) {
  const rawHandles = String(handlesParam || '').trim()
    ? String(handlesParam)
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean)
    : DEFAULT_LIVE_CHANNEL_HANDLES;
  const dedupHandles = [...new Set(rawHandles)].slice(0, 18);
  const safeLimit = Math.max(1, Math.min(Number(limit) || 24, 60));
  const cacheKey = `${dedupHandles.join(',')}|${safeLimit}`;
  const nowMs = Date.now();

  if (!force && cacheMap?.has(cacheKey)) {
    const entry = cacheMap.get(cacheKey);
    if (nowMs - entry.ts < 180_000) {
      return { ...entry.payload, cached: true };
    }
  }

  const batches = await Promise.allSettled(
    dedupHandles.map((h) =>
      fetchSingleChannelLiveUploads(h, { perChannelLimit: 4, channelIdCache, fetchImpl })
    )
  );

  const seen = new Set();
  const uploads = [];
  for (const res of batches) {
    if (res.status !== 'fulfilled' || !Array.isArray(res.value)) continue;
    for (const item of res.value) {
      if (item?.videoId && !seen.has(item.videoId)) {
        seen.add(item.videoId);
        uploads.push(item);
      }
    }
  }

  uploads.sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
  const trimmed = uploads.slice(0, safeLimit);
  const payload = {
    success: trimmed.length > 0,
    cached: false,
    fetchedAt: nowMs,
    channelsChecked: dedupHandles.length,
    total: trimmed.length,
    uploads: trimmed,
  };
  cacheMap?.set(cacheKey, { ts: nowMs, payload });
  return payload;
}
