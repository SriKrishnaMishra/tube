import { findVerifiedVideoById, injectVideoMetaIntoHtml } from '../../shared/agentCatalog.mjs';

const VALID_YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export default async function handler(request, context) {
  const url = new URL(request.url);
  const vid = (url.searchParams.get('v') || '').trim();
  if (!VALID_YT_ID_RE.test(vid)) {
    return context.next();
  }

  const response = await context.next();
  const contentType = response.headers.get('content-type') || '';
  if (!response.ok || !contentType.includes('text/html')) {
    return response;
  }

  let title = '';
  let author = '';
  const verified = findVerifiedVideoById(vid);
  if (verified) {
    title = verified.title;
    author = verified.channel;
  } else {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const watchUrl = `https://www.youtube.com/watch?v=${vid}`;
      const oRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
        { signal: controller.signal, headers: { 'User-Agent': 'DevTube-Edge-OG/1.0' } }
      );
      if (oRes.ok) {
        const data = await oRes.json();
        if (data?.title) {
          title = data.title;
          author = data.author_name || 'YouTube Creator';
        }
      }
    } catch {
      // Bounded timeout fallback
    } finally {
      clearTimeout(timer);
    }
  }

  if (!title) {
    title = `Developer Video (${vid})`;
    author = 'DevTube';
  }

  const startSeconds = Math.max(0, Math.floor(Number(url.searchParams.get('t')) || 0));
  const html = await response.text();
  const updatedHtml = injectVideoMetaIntoHtml(html, {
    videoId: vid,
    title,
    author,
    origin: url.origin,
    startSeconds,
  });

  const headers = new Headers(response.headers);
  headers.delete('content-length');
  headers.set('cache-control', 'no-store, no-cache, must-revalidate');
  return new Response(updatedHtml, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
