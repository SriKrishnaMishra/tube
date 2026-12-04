/**
 * Cloudflare Worker: Real-Time DevTube Edge Platform, Live Sync & Notification Hub
 *
 * - Serves Vite React production assets via env.ASSETS with no-cache headers for HTML/version manifests
 *   so Cloudflare Workers/Pages immediately reflects new deployments on reload.
 * - Provides real-time SSE/WebSocket streams (/sse, /api/live-sync/stream, /api/notifications/stream, /ws)
 * - Broadcasts instant reload & pasted YouTube video links across Web, Cloudflare, and Android APK.
 */

const sseClients = new Set();
const wsClients = new Set();
let edgeCustomVideos = [];
let recentApiEvents = [];

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
};

const NO_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
  "Pragma": "no-cache",
  "Expires": "0",
};

function broadcastSseEvent(eventName, dataObj) {
  let delivered = 0;
  const msg = `event: ${eventName}\ndata: ${JSON.stringify(dataObj)}\n\n`;
  for (const client of sseClients) {
    try {
      client.writer.write(client.encoder.encode(msg));
      delivered++;
    } catch (_) {
      sseClients.delete(client);
    }
  }
  const wsMsg = JSON.stringify({ type: eventName, payload: dataObj, notification: eventName === "notification" ? dataObj : undefined });
  for (const ws of wsClients) {
    try {
      ws.send(wsMsg);
      delivered++;
    } catch (_) {
      wsClients.delete(ws);
    }
  }
  return delivered;
}

function emitEdgeApiEvent(method, path, status, summary, notifyTitle, notifyMessage, notifyType = "info") {
  const evt = {
    id: `edge_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    method,
    path,
    status,
    durationMs: 1,
    summary,
    timestamp: Date.now(),
    isMutation: method === "POST" || method === "DELETE",
  };
  recentApiEvents = [evt, ...recentApiEvents].slice(0, 50);
  broadcastSseEvent("api_event", evt);

  if (notifyTitle) {
    broadcastSseEvent("notification", {
      id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: notifyTitle,
      message: notifyMessage || summary,
      type: notifyType,
      timestamp: Date.now(),
      metadata: { apiPath: path, method },
    });
  }
  return evt;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Handle CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // 0. Dynamic SEO Sitemap for Google Search Console (/sitemap.xml)
    if (url.pathname === "/sitemap.xml") {
      const today = new Date().toISOString().split("T")[0];
      const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${url.origin}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`;
      return new Response(sitemapXml, {
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
        },
      });
    }

    // 1. Health & Info
    if (url.pathname === "/health" || url.pathname === "/api/health") {
      return new Response(
        JSON.stringify({
          status: "online",
          service: "DevTube Cloudflare Edge & Live Sync Engine",
          activeSseClients: sseClients.size,
          activeWsClients: wsClients.size,
          endpoints: {
            sse: "/sse",
            liveSyncStream: "/api/live-sync/stream",
            liveSyncReload: "/api/live-sync/reload",
            ws: "/ws",
            broadcast: "/notify",
            version: "/version.json",
          },
          timestamp: Date.now(),
        }),
        {
          headers: { ...CORS_HEADERS, ...NO_CACHE_HEADERS, "Content-Type": "application/json" },
        }
      );
    }

    // 2. Always return uncached version manifest if requested via /api/version
    if (url.pathname === "/api/version" && env.ASSETS) {
      try {
        const verReq = new Request(new URL("/version.json", url.origin), { method: "GET" });
        const assetRes = await env.ASSETS.fetch(verReq);
        if (assetRes.ok) {
          const text = await assetRes.text();
          return new Response(text, {
            headers: { ...CORS_HEADERS, ...NO_CACHE_HEADERS, "Content-Type": "application/json" },
          });
        }
      } catch (_) {}
    }

    // 3. Server-Sent Events (SSE) Stream (shared by notifications, live sync & all API events)
    if (
      url.pathname === "/sse" ||
      url.pathname === "/events" ||
      url.pathname === "/api/notifications/stream" ||
      url.pathname === "/api/live-sync/stream" ||
      url.pathname === "/api/events/stream"
    ) {
      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      const encoder = new TextEncoder();

      writer.write(
        encoder.encode(
          `event: connected\ndata: ${JSON.stringify({
            message: "Connected to Cloudflare Global Edge Live Sync & Notification Hub",
            timestamp: Date.now(),
          })}\n\n`
        )
      );

      const client = { writer, encoder };
      sseClients.add(client);

      const heartbeat = setInterval(() => {
        try {
          writer.write(encoder.encode(`event: ping\ndata: ${Date.now()}\n\n`));
        } catch (_) {
          clearInterval(heartbeat);
          sseClients.delete(client);
        }
      }, 20000);

      request.signal.addEventListener("abort", () => {
        clearInterval(heartbeat);
        sseClients.delete(client);
        try {
          writer.close();
        } catch (_) {}
      });

      return new Response(readable, {
        headers: {
          ...CORS_HEADERS,
          ...NO_CACHE_HEADERS,
          "Content-Type": "text/event-stream; charset=utf-8",
          "Connection": "keep-alive",
        },
      });
    }

    // 4. WebSocket Endpoint
    if (url.pathname === "/ws") {
      const upgradeHeader = request.headers.get("Upgrade");
      if (!upgradeHeader || upgradeHeader.toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket Upgrade", { status: 426 });
      }

      const webSocketPair = new WebSocketPair();
      const [client, server] = Object.values(webSocketPair);

      server.accept();
      wsClients.add(server);

      server.send(
        JSON.stringify({
          type: "welcome",
          message: "Connected to Cloudflare WebSocket Live Sync Edge",
          timestamp: Date.now(),
        })
      );

      server.addEventListener("message", (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === "ping") {
            server.send(JSON.stringify({ type: "pong", timestamp: Date.now() }));
          }
        } catch (_) {}
      });

      server.addEventListener("close", () => wsClients.delete(server));
      server.addEventListener("error", () => wsClients.delete(server));

      return new Response(null, { status: 101, webSocket: client, headers: CORS_HEADERS });
    }

    // 5. Instant Live Reload Endpoint (/api/live-sync/reload or /api/cloudflare/reload)
    if (
      (url.pathname === "/api/live-sync/reload" || url.pathname === "/api/cloudflare/reload") &&
      request.method === "POST"
    ) {
      let body = {};
      try {
        body = await request.json();
      } catch (_) {}

      const payload = {
        reason: body.reason || "Cloudflare edge & APK instant refresh",
        hardReload: true,
        timestamp: Date.now(),
      };
      const delivered = broadcastSseEvent("reload", payload);
      emitEdgeApiEvent("POST", url.pathname, 200, payload.reason, "⚡ Live Reload Synced", payload.reason, "success");
      return new Response(JSON.stringify({ success: true, delivered, ...payload }), {
        headers: { ...CORS_HEADERS, ...NO_CACHE_HEADERS, "Content-Type": "application/json" },
      });
    }

    // 5b. Recent Edge API Events (/api/events/recent)
    if (url.pathname === "/api/events/recent" && request.method === "GET") {
      return new Response(JSON.stringify({ total: recentApiEvents.length, events: recentApiEvents }), {
        headers: { ...CORS_HEADERS, ...NO_CACHE_HEADERS, "Content-Type": "application/json" },
      });
    }

    // 6. Broadcast Notification Endpoint (HTTP POST)
    if (
      (url.pathname === "/notify" ||
        url.pathname === "/broadcast" ||
        url.pathname === "/api/notifications/broadcast") &&
      request.method === "POST"
    ) {
      const auth = request.headers.get("Authorization");
      const expectedSecret = env.CF_NOTIFY_SECRET;
      if (url.pathname === "/notify" && expectedSecret && auth !== `Bearer ${expectedSecret}`) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }

      let payload = {};
      try {
        payload = await request.json();
      } catch (_) {
        return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }

      const notification = {
        id: payload.id || `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        title: payload.title || "Notification Alert",
        message: payload.message || payload.body || "New update received",
        type: payload.type || "info",
        timestamp: payload.timestamp || Date.now(),
        url: payload.url || null,
        metadata: payload.metadata || {},
      };

      const delivered = broadcastSseEvent("notification", notification);
      return new Response(
        JSON.stringify({ success: true, delivered: { total: delivered }, notification }),
        { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    // 7. Edge Custom Videos Sync (/api/custom-videos)
    if (url.pathname === "/api/custom-videos") {
      if (request.method === "GET") {
        return new Response(JSON.stringify({ total: edgeCustomVideos.length, items: edgeCustomVideos }), {
          headers: { ...CORS_HEADERS, ...NO_CACHE_HEADERS, "Content-Type": "application/json" },
        });
      }
      if (request.method === "POST") {
        try {
          const video = await request.json();
          if (video && video.videoId) {
            edgeCustomVideos = [video, ...edgeCustomVideos.filter((v) => v.videoId !== video.videoId)].slice(0, 100);
            broadcastSseEvent("video_added", video);
            emitEdgeApiEvent(
              "POST",
              "/api/custom-videos",
              200,
              `Added ${video.title || video.videoId}`,
              "🎬 Video Link Added & Synced",
              `${video.title || video.videoId} synced across devices & APK.`,
              "video"
            );
          }
          return new Response(JSON.stringify({ success: true, total: edgeCustomVideos.length }), {
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          });
        } catch (err) {
          return new Response(JSON.stringify({ error: err.message }), {
            status: 400,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          });
        }
      }
    }

    if (url.pathname.startsWith("/api/custom-videos/") && request.method === "DELETE") {
      const targetId = decodeURIComponent(url.pathname.replace("/api/custom-videos/", "")).trim();
      edgeCustomVideos = edgeCustomVideos.filter((v) => v.videoId !== targetId && v.id !== targetId);
      broadcastSseEvent("video_removed", { videoId: targetId });
      emitEdgeApiEvent("DELETE", url.pathname, 200, `Removed ${targetId}`, "🗑️ Custom Video Removed", `Removed ${targetId} from library.`);
      return new Response(JSON.stringify({ success: true, total: edgeCustomVideos.length }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    // 8. YouTube oEmbed Edge Resolver (/api/youtube/resolve)
    if (url.pathname === "/api/youtube/resolve") {
      const vid = (url.searchParams.get("v") || "").trim();
      if (!vid) {
        return new Response(JSON.stringify({ error: "Missing v param" }), {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      try {
        const ytUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${vid}`)}&format=json`;
        const res = await fetch(ytUrl, { headers: { "User-Agent": "DevTube-Edge/1.0" } });
        if (res.ok) {
          const data = await res.json();
          return new Response(
            JSON.stringify({
              videoId: vid,
              title: data.title,
              author: data.author_name || "YouTube Creator",
              thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
            }),
            { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
          );
        }
      } catch (_) {}
      return new Response(
        JSON.stringify({ videoId: vid, title: null, author: null }),
        { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    // 8b. YouTube Playlist Resolver (/api/playlist/resolve)
    if (url.pathname === "/api/playlist/resolve") {
      const rawList = (url.searchParams.get("list") || "").trim();
      const listMatch = rawList.match(/[?&]list=([a-zA-Z0-9_-]+)/);
      const playlistId = listMatch ? listMatch[1] : rawList;
      if (!playlistId || playlistId.length < 6) {
        return new Response(JSON.stringify({ success: false, error: "Invalid playlist ID", videos: [] }), {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }

      let firstVid = (url.searchParams.get("v") || "").trim();
      if (!firstVid) {
        const vm = rawList.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
        if (vm) firstVid = vm[1];
      }

      let playlistTitle = `YouTube Playlist (${playlistId})`;
      let playlistAuthor = "YouTube Creator";
      const rssVideos = [];

      try {
        const rssRes = await fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`, {
          headers: { "User-Agent": "Mozilla/5.0" },
        });
        if (rssRes.ok) {
          const xml = await rssRes.text();
          const ft = xml.match(/<feed[^>]*>[\s\S]*?<title>([^<]+)<\/title>/);
          if (ft) playlistTitle = ft[1].trim();
          const fa = xml.match(/<author>\s*<name>([^<]+)<\/name>/);
          if (fa) playlistAuthor = fa[1].trim();
          const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
          for (const entry of entries) {
            const vidM = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
            const titM = entry.match(/<title>([^<]+)<\/title>/);
            const authM = entry.match(/<name>([^<]+)<\/name>/);
            if (vidM) {
              const vidId = vidM[1].trim();
              if (!firstVid) firstVid = vidId;
              rssVideos.push({
                videoId: vidId,
                title: (titM ? titM[1] : `Video (${vidId})`).trim(),
                channel: (authM ? authM[1] : playlistAuthor).trim(),
                duration: 720,
                url: `https://www.youtube.com/watch?v=${vidId}`,
                thumbnailUrl: `https://i.ytimg.com/vi/${vidId}/mqdefault.jpg`,
              });
            }
          }
        }
      } catch (_) {}

      const fullVideos = [];
      const seen = new Set();
      if (firstVid) {
        try {
          const wRes = await fetch(`https://www.youtube.com/watch?v=${firstVid}&list=${encodeURIComponent(playlistId)}`, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
              Cookie: "SOCS=CAI",
            },
          });
          if (wRes.ok) {
            const html = await wRes.text();
            const start = html.indexOf("ytInitialData = ");
            if (start !== -1) {
              const jsStart = start + 16;
              const end = html.indexOf(";</script>", jsStart);
              if (end !== -1) {
                const data = JSON.parse(html.slice(jsStart, end));
                const parseDur = (s) => {
                  if (!s) return 600;
                  const p = String(s).split(":").map(Number).filter((n) => !Number.isNaN(n));
                  if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
                  if (p.length === 2) return p[0] * 60 + p[1];
                  return p[0] || 600;
                };
                const walk = (obj) => {
                  if (!obj || typeof obj !== "object") return;
                  if (Array.isArray(obj)) {
                    for (const it of obj) walk(it);
                    return;
                  }
                  if (obj.playlistPanelRenderer?.title && typeof obj.playlistPanelRenderer.title === "string") {
                    playlistTitle = obj.playlistPanelRenderer.title.trim();
                  }
                  if (obj.playlistPanelVideoRenderer) {
                    const vr = obj.playlistPanelVideoRenderer;
                    const vid = vr.videoId;
                    if (vid && vid.length === 11 && !seen.has(vid)) {
                      seen.add(vid);
                      const t = vr.title?.simpleText || (vr.title?.runs || []).map((r) => r.text || "").join("");
                      const ch = (vr.shortBylineText?.runs || []).map((r) => r.text || "").join("") || playlistAuthor;
                      fullVideos.push({
                        videoId: vid,
                        title: (t || `Video (${vid})`).trim(),
                        channel: ch.trim(),
                        duration: parseDur(vr.lengthText?.simpleText || ""),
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
        } catch (_) {}
      }

      const videos = fullVideos.length >= rssVideos.length && fullVideos.length > 0 ? fullVideos : rssVideos;
      return new Response(
        JSON.stringify({ success: videos.length > 0, playlistId, title: playlistTitle, author: playlistAuthor, total: videos.length, videos }),
        { headers: { ...CORS_HEADERS, ...NO_CACHE_HEADERS, "Content-Type": "application/json" } }
      );
    }

    // 8c. Live Universal YouTube Search (/api/search)
    if (url.pathname === "/api/search") {
      const q = (url.searchParams.get("q") || "").trim();
      const limit = Math.min(30, Math.max(1, Number(url.searchParams.get("limit")) || 18));
      if (!q) {
        return new Response(JSON.stringify({ query: "", total: 0, matches: [] }), {
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      const parseDur = (s) => {
        if (!s) return 600;
        const p = String(s).split(":").map(Number).filter((n) => !Number.isNaN(n));
        if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
        if (p.length === 2) return p[0] * 60 + p[1];
        return p[0] || 600;
      };
      const matches = [];
      const seen = new Set();
      try {
        const sRes = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIQAQ%253D%253D`, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
            "Accept-Language": "en-US,en;q=0.9",
            Cookie: "SOCS=CAI",
          },
        });
        if (sRes.ok) {
          const html = await sRes.text();
          const start = html.indexOf("ytInitialData = ");
          if (start !== -1) {
            const jsonStart = start + "ytInitialData = ".length;
            const end = html.indexOf(";</script>", jsonStart);
            if (end !== -1) {
              const data = JSON.parse(html.slice(jsonStart, end));
              const walk = (obj) => {
                if (!obj || typeof obj !== "object" || matches.length >= limit) return;
                if (Array.isArray(obj)) {
                  for (const it of obj) walk(it);
                  return;
                }
                if (obj.videoRenderer) {
                  const vr = obj.videoRenderer;
                  const vid = vr.videoId;
                  if (vid && vid.length === 11 && !seen.has(vid)) {
                    seen.add(vid);
                    const title = vr.title?.simpleText || (vr.title?.runs || []).map((r) => r.text || "").join("");
                    const channel = (vr.ownerText?.runs || []).map((r) => r.text || "").join("") || "YouTube Creator";
                    if (title) {
                      matches.push({
                        id: `yt-search-${vid}`,
                        videoId: vid,
                        title: title.trim(),
                        channel: channel.trim(),
                        duration: parseDur(vr.lengthText?.simpleText || ""),
                        viewCount: 100000,
                        url: `https://www.youtube.com/watch?v=${vid}`,
                        thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
                        source: "search",
                        category: "Live YouTube Search",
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
      } catch (_) {}
      return new Response(JSON.stringify({ query: q, total: matches.length, matches }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    // 9. Web Push Subscription Store
    if (url.pathname === "/push/subscribe" && request.method === "POST") {
      try {
        const sub = await request.json();
        if (env.PUSH_SUBSCRIPTIONS && sub.endpoint) {
          const key = `sub_${btoa(sub.endpoint).substring(0, 32)}`;
          await env.PUSH_SUBSCRIPTIONS.put(key, JSON.stringify(sub), { expirationTtl: 30 * 24 * 3600 });
        }
        return new Response(JSON.stringify({ success: true, message: "Subscription saved" }), {
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
    }

    // 10. Serve Static Assets (Vite React Frontend) with immediate cache invalidation on shell files
    if (env.ASSETS) {
      try {
        const assetRes = await env.ASSETS.fetch(request);
        const resHeaders = new Headers(assetRes.headers);
        Object.entries(CORS_HEADERS).forEach(([k, v]) => resHeaders.set(k, v));

        const isShellFile =
          url.pathname === "/" ||
          url.pathname.endsWith(".html") ||
          url.pathname === "/sw.js" ||
          url.pathname === "/version.json" ||
          url.pathname === "/live-config.json" ||
          url.pathname === "/manifest.json";

        if (isShellFile) {
          Object.entries(NO_CACHE_HEADERS).forEach(([k, v]) => resHeaders.set(k, v));
        }

        return new Response(assetRes.body, {
          status: assetRes.status,
          statusText: assetRes.statusText,
          headers: resHeaders,
        });
      } catch (_) {}
    }

    return new Response("Not Found", { status: 404, headers: CORS_HEADERS });
  },
};
