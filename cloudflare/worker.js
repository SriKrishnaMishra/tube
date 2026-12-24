/**
 * Cloudflare Worker: Real-Time DevTube Edge Platform, Live Sync & Notification Hub
 *
 * - Serves Vite React production assets via env.ASSETS with no-cache headers for HTML/version manifests
 *   so Cloudflare Workers/Pages immediately reflects new deployments on reload.
 * - Provides real-time SSE/WebSocket streams (/sse, /api/live-sync/stream, /api/notifications/stream, /ws)
 * - Broadcasts instant reload & pasted YouTube video links across Web, Cloudflare, and Android APK.
 */

import { collectLiveChannelUploads, parseYouTubeAtomXml, fetchVideoDurationsMap, parseDurationAny, buildRankedRecommendationsBatch } from "../shared/youtubeLiveFeed.mjs";
import {
  AGENT_DOMAINS,
  VERIFIED_AGENT_VIDEOS,
  findVerifiedVideoById,
  buildAgentVideoItem,
  filterVerifiedAgentCatalog,
  buildSitemapXml,
  injectVideoMetaIntoHtml,
} from "../shared/agentCatalog.mjs";
import { dispatchPushBroadcast, getPushCredentialStatus, sha256Hex } from "../shared/pushDispatch.mjs";

const sseClients = new Set();
const wsClients = new Set();
const liveChannelIdCache = new Map();
const liveFeedCache = new Map();
let edgeCustomVideos = [];
let recentApiEvents = [];
let recentNotifications = [];
const inMemorySyncProfiles = new Map();
const inMemoryRooms = new Map();
const inMemoryFcmTokens = new Map();
const inMemoryWebPushSubs = new Map();

const MAX_PUSH_TARGETS = 500;
const KV_CUSTOM_VIDEOS_KEY = "state_custom_videos";
const KV_EVENTS_KEY = "state_events";
const KV_NOTIFICATIONS_KEY = "state_notifications";

function setBoundedMapEntry(map, key, value, maxEntries = MAX_PUSH_TARGETS) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > maxEntries) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

async function kvGetJson(env, key, fallback = null) {
  if (!env?.PUSH_SUBSCRIPTIONS) return fallback;
  try {
    const raw = await env.PUSH_SUBSCRIPTIONS.get(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

async function kvPutJson(env, key, value, options = {}) {
  if (!env?.PUSH_SUBSCRIPTIONS) return false;
  try {
    await env.PUSH_SUBSCRIPTIONS.put(key, JSON.stringify(value), options);
    return true;
  } catch (_) {
    return false;
  }
}

async function listKvByPrefix(env, prefix, cap = MAX_PUSH_TARGETS) {
  if (!env?.PUSH_SUBSCRIPTIONS) return [];
  const items = [];
  let cursor = undefined;
  try {
    while (items.length < cap) {
      const batchSize = Math.min(100, cap - items.length);
      const listRes = await env.PUSH_SUBSCRIPTIONS.list({
        prefix,
        limit: batchSize,
        ...(cursor ? { cursor } : {}),
      });
      const keys = Array.isArray(listRes?.keys) ? listRes.keys : [];
      for (const k of keys) {
        if (items.length >= cap) break;
        const val = await kvGetJson(env, k.name, null);
        if (val) items.push(val);
      }
      if (listRes?.list_complete !== false || !listRes?.cursor) break;
      cursor = listRes.cursor;
    }
  } catch (_) {}
  return items;
}

async function listEdgePushTargets(env) {
  if (env?.PUSH_SUBSCRIPTIONS) {
    const [fcmTokens, webPushSubs] = await Promise.all([
      listKvByPrefix(env, "fcm_", MAX_PUSH_TARGETS),
      listKvByPrefix(env, "sub_", MAX_PUSH_TARGETS),
    ]);
    return { fcmTokens, webPushSubs };
  }
  return {
    fcmTokens: Array.from(inMemoryFcmTokens.values()).slice(0, MAX_PUSH_TARGETS),
    webPushSubs: Array.from(inMemoryWebPushSubs.values()).slice(0, MAX_PUSH_TARGETS),
  };
}

function getRealtimeHubStub(env) {
  if (!env?.REALTIME_HUB || typeof env.REALTIME_HUB.idFromName !== "function") return null;
  try {
    const id = env.REALTIME_HUB.idFromName("global-hub");
    return env.REALTIME_HUB.get(id);
  } catch (_) {
    return null;
  }
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, If-None-Match",
  "Access-Control-Expose-Headers": "ETag",
};

const NO_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
  "Pragma": "no-cache",
  "Expires": "0",
};

function broadcastSseEvent(eventName, dataObj) {
  let sseCount = 0;
  let wsCount = 0;
  const msg = `event: ${eventName}\ndata: ${JSON.stringify(dataObj)}\n\n`;
  for (const client of sseClients) {
    try {
      client.writer.write(client.encoder.encode(msg));
      sseCount++;
    } catch (_) {
      sseClients.delete(client);
    }
  }
  const wsMsg = JSON.stringify({ type: eventName, payload: dataObj, notification: eventName === "notification" ? dataObj : undefined });
  for (const ws of wsClients) {
    try {
      ws.send(wsMsg);
      wsCount++;
    } catch (_) {
      wsClients.delete(ws);
    }
  }
  return { sse: sseCount, ws: wsCount, total: sseCount + wsCount };
}

async function persistEdgeEvent(env, evt) {
  recentApiEvents = [evt, ...recentApiEvents].slice(0, 50);
  await kvPutJson(env, KV_EVENTS_KEY, recentApiEvents);
}

async function persistEdgeNotification(env, notification) {
  recentNotifications = [
    notification,
    ...recentNotifications.filter((n) => n.id !== notification.id),
  ].slice(0, 50);
  await kvPutJson(env, KV_NOTIFICATIONS_KEY, recentNotifications);
}

async function emitEdgeApiEvent(env, method, path, status, summary, notifyTitle, notifyMessage, notifyType = "info") {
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
  await persistEdgeEvent(env, evt);
  broadcastSseEvent("api_event", evt);

  if (notifyTitle && path !== "/api/notifications/broadcast") {
    const notif = {
      id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: notifyTitle,
      message: notifyMessage || summary,
      type: notifyType,
      url: null,
      timestamp: Date.now(),
      metadata: { apiPath: path, method },
    };
    await persistEdgeNotification(env, notif);
    broadcastSseEvent("notification", notif);
  }
  return evt;
}

async function resolveEdgeVersion(env, origin) {
  const now = Date.now();
  if (env && env.ASSETS) {
    try {
      const verReq = new Request(new URL("/version.json", origin), { method: "GET" });
      const assetRes = await env.ASSETS.fetch(verReq);
      if (assetRes.ok) {
        const data = await assetRes.json();
        const buildId = data?.buildId || data?.liveSig || "cloudflare-edge";
        return {
          ...data,
          buildId,
          liveSig: data?.liveSig || buildId,
          buildTime: data?.buildTime || now,
        };
      }
    } catch (_) {}
  }
  return {
    buildId: "cloudflare-edge",
    liveSig: "cloudflare-edge",
    buildTime: now,
  };
}

const VALID_YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

function parseYtDuration(s) {
  return parseDurationAny(s);
}

function parseYtViews(s) {
  const str = String(s || "").replace(/,/g, "").trim();
  const m = str.match(/(\d+(?:\.\d+)?)\s*([KMB])?/i);
  if (!m) return 100000;
  const num = parseFloat(m[1]);
  const unit = (m[2] || "").toUpperCase();
  if (unit === "B") return Math.round(num * 1000000000);
  if (unit === "M") return Math.round(num * 1000000);
  if (unit === "K") return Math.round(num * 1000);
  return Math.round(num) || 100000;
}

function inferYtSearchDomain(title) {
  const lower = String(title || "").toLowerCase();
  if (/(^|\b)(ai|gpt|llm|rag|langchain|pytorch|tensorflow|neural|deep learning|machine learning|transformer|nlp|computer vision|mlops|karpathy)(\b|$)/.test(lower)) {
    return "AI & Machine Learning";
  }
  if (/(^|\b)(react native|flutter|ios|swiftui|android|jetpack compose|mobile app)(\b|$)/.test(lower)) {
    return "Mobile Development";
  }
  if (/(^|\b)(docker|kubernetes|k8s|devops|sre|aws|azure|gcp|terraform|ci\/cd|github actions|linux|nginx|cloudflare)(\b|$)/.test(lower)) {
    return "Cloud & DevOps";
  }
  if (/(^|\b)(security|cybersecurity|oauth|jwt|sso|cryptography|sql|postgres|mysql|nosql|mongodb|redis|vector db|pinecone|data engineering|kafka|spark)(\b|$)/.test(lower)) {
    return "Security & Data";
  }
  if (/(^|\b)(react|next\.?js|vue|angular|svelte|html|css|tailwind|frontend|backend|node\.?js|fastapi|django|graphql|rest api|wasm|webassembly|web dev)(\b|$)/.test(lower)) {
    return "Web Development";
  }
  if (/(^|\b)(python|javascript|typescript|rust|golang|java|c\+\+|cpp|c#|kotlin|swift)(\b|$)/.test(lower)) {
    return "Programming Languages";
  }
  if (/(^|\b)(web3|blockchain|solidity|quantum|iot|ar\/vr|edge computing)(\b|$)/.test(lower)) {
    return "Emerging Tech";
  }
  return "Software Engineering Practice";
}

function extractYouTubeVideosFromHtml(
  html,
  { limit = 18, excludeIds = [], idPrefix = "yt-search", defaultCategory = "Live YouTube Search", preferSecondary = false } = {}
) {
  const matches = [];
  const start = html.indexOf("ytInitialData = ");
  if (start === -1) return matches;
  const jsonStart = start + "ytInitialData = ".length;
  const end = html.indexOf(";</script>", jsonStart);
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
    const cleanTitle = String(title || "").trim();
    if (!cleanTitle) return;
    seen.add(vid);
    const cleanChannel = String(channel || "").trim() || "YouTube Creator";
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
      source: "search",
      category: defaultCategory,
    });
  };

  const walk = (obj) => {
    if (!obj || typeof obj !== "object" || matches.length >= limit) return;
    if (Array.isArray(obj)) {
      for (const it of obj) walk(it);
      return;
    }
    if (obj.lockupViewModel && matches.length < limit) {
      const lv = obj.lockupViewModel;
      const vid = lv.contentId;
      const isVideo = !lv.contentType || lv.contentType === "LOCKUP_CONTENT_TYPE_VIDEO";
      if (isVideo && vid && VALID_YT_ID_RE.test(vid) && !seen.has(vid)) {
        const title = lv.metadata?.lockupMetadataViewModel?.title?.content || "";
        const rows = lv.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
        let channel = "";
        let viewStr = "";
        for (const row of rows) {
          for (const part of row?.metadataParts || []) {
            const txt = String(part?.text?.content || "").trim();
            if (!txt) continue;
            if (/views?\b/i.test(txt) || /^\d+(?:\.\d+)?\s*[KMB]$/i.test(txt)) {
              if (!viewStr) viewStr = txt;
            } else if (!channel && !/\b(ago|watching|scheduled)\b/i.test(txt)) {
              channel = txt;
            }
          }
        }
        const overlays = lv.contentImage?.thumbnailViewModel?.overlays || [];
        let durStr = "";
        for (const ov of overlays) {
          const candidate =
            ov?.thumbnailOverlayBadgeViewModel?.thumbnailBadges?.[0]?.thumbnailBadgeViewModel?.text ||
            ov?.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text ||
            ov?.thumbnailBadgeViewModel?.text ||
            "";
          if (candidate && /\d/.test(candidate)) {
            durStr = candidate;
            break;
          }
        }
        pushVideo(vid, title, channel, durStr, viewStr);
      }
    }
    for (const rKey of ["videoRenderer", "compactVideoRenderer"]) {
      if (obj[rKey] && matches.length < limit) {
        const vr = obj[rKey];
        const vid = vr.videoId;
        const title = vr.title?.simpleText || (vr.title?.runs || []).map((r) => r.text || "").join("");
        const channel =
          (vr.ownerText?.runs || []).map((r) => r.text || "").join("") ||
          (vr.longBylineText?.runs || []).map((r) => r.text || "").join("") ||
          (vr.shortBylineText?.runs || []).map((r) => r.text || "").join("") ||
          "YouTube Creator";
        const overlayDur = (vr.thumbnailOverlays || [])
          .map((o) => o?.thumbnailOverlayTimeStatusRenderer?.text?.simpleText || "")
          .find((t) => /\d/.test(t)) || "";
        const durStr =
          vr.lengthText?.simpleText ||
          (vr.lengthText?.runs || []).map((r) => r.text || "").join("") ||
          overlayDur;
        const viewStr = vr.viewCountText?.simpleText || (vr.viewCountText?.runs || []).map((r) => r.text || "").join("");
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

async function buildHealthPayload(env, origin, sseCount, wsCount) {
  const now = Date.now();
  const version = await resolveEdgeVersion(env, origin);
  const pushCreds = getPushCredentialStatus(env);
  return {
    status: "online",
    platform: "cloudflare",
    sseSupported: true,
    lightweightSse: true,
    sseMode: "stream",
    service: "DevTube Cloudflare Edge & Live Sync Engine",
    buildId: version.buildId,
    liveSig: version.liveSig,
    buildTime: version.buildTime,
    serverTime: now,
    activeSseClients: sseCount,
    activeWsClients: wsCount,
    capabilities: {
      durableObject: Boolean(env?.REALTIME_HUB),
      kvPersistence: Boolean(env?.PUSH_SUBSCRIPTIONS),
      pushVapidConfigured: pushCreds.vapidConfigured,
      pushFcmConfigured: pushCreds.fcmConfigured,
      externalStoreConfigured: Boolean(env?.PUSH_SUBSCRIPTIONS),
    },
    endpoints: {
      sse: "/sse",
      liveSyncStream: "/api/live-sync/stream",
      liveSyncReload: "/api/live-sync/reload",
      ws: "/ws",
      broadcast: "/notify",
      version: "/version.json",
    },
    timestamp: now,
  };
}

export class DevTubeRealtimeHub {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env || {};
    this.sseClients = new Set();
    this.wsClients = new Set();
    this.customVideos = [];
    this.events = [];
    this.notifications = [];
    this.rooms = new Map();
    this.hydrated = false;
  }

  async ensureHydrated() {
    if (this.hydrated) return;
    this.hydrated = true;
    try {
      if (this.ctx?.storage) {
        const [videos, events, notifications] = await Promise.all([
          this.ctx.storage.get("custom_videos"),
          this.ctx.storage.get("events"),
          this.ctx.storage.get("notifications"),
        ]);
        if (Array.isArray(videos)) this.customVideos = videos;
        if (Array.isArray(events)) this.events = events;
        if (Array.isArray(notifications)) this.notifications = notifications;
      }
      if (this.customVideos.length === 0) {
        const kvVideos = await kvGetJson(this.env, KV_CUSTOM_VIDEOS_KEY, []);
        if (Array.isArray(kvVideos) && kvVideos.length > 0) this.customVideos = kvVideos;
      }
      if (this.events.length === 0) {
        const kvEvents = await kvGetJson(this.env, KV_EVENTS_KEY, []);
        if (Array.isArray(kvEvents) && kvEvents.length > 0) this.events = kvEvents;
      }
      if (this.notifications.length === 0) {
        const kvNotifs = await kvGetJson(this.env, KV_NOTIFICATIONS_KEY, []);
        if (Array.isArray(kvNotifs) && kvNotifs.length > 0) this.notifications = kvNotifs;
      }
    } catch (_) {}
  }

  getActiveWebSockets() {
    if (typeof this.ctx?.getWebSockets === "function") {
      try {
        return this.ctx.getWebSockets();
      } catch (_) {}
    }
    return Array.from(this.wsClients);
  }

  broadcast(eventName, dataObj) {
    let sseCount = 0;
    let wsCount = 0;
    const msg = `event: ${eventName}\ndata: ${JSON.stringify(dataObj)}\n\n`;
    for (const client of this.sseClients) {
      try {
        client.writer.write(client.encoder.encode(msg));
        sseCount++;
      } catch (_) {
        this.sseClients.delete(client);
      }
    }
    const wsMsg = JSON.stringify({
      type: eventName,
      payload: dataObj,
      notification: eventName === "notification" ? dataObj : undefined,
    });
    for (const ws of this.getActiveWebSockets()) {
      try {
        ws.send(wsMsg);
        wsCount++;
      } catch (_) {
        this.wsClients.delete(ws);
      }
    }
    return { sse: sseCount, ws: wsCount, total: sseCount + wsCount };
  }

  async saveEvents(events) {
    this.events = events.slice(0, 50);
    await Promise.all([
      this.ctx?.storage?.put?.("events", this.events).catch(() => {}),
      kvPutJson(this.env, KV_EVENTS_KEY, this.events),
    ]);
  }

  async saveNotifications(notifications) {
    this.notifications = notifications.slice(0, 50);
    await Promise.all([
      this.ctx?.storage?.put?.("notifications", this.notifications).catch(() => {}),
      kvPutJson(this.env, KV_NOTIFICATIONS_KEY, this.notifications),
    ]);
  }

  async saveCustomVideos(videos) {
    this.customVideos = videos.slice(0, 200);
    await Promise.all([
      this.ctx?.storage?.put?.("custom_videos", this.customVideos).catch(() => {}),
      kvPutJson(this.env, KV_CUSTOM_VIDEOS_KEY, this.customVideos),
    ]);
  }

  async emitEvent(method, path, status, summary, notifyTitle, notifyMessage, notifyType = "info") {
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
    await this.saveEvents([evt, ...this.events]);
    this.broadcast("api_event", evt);

    if (notifyTitle && path !== "/api/notifications/broadcast") {
      const notif = {
        id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: notifyTitle,
        message: notifyMessage || summary,
        type: notifyType,
        url: null,
        timestamp: Date.now(),
        metadata: { apiPath: path, method },
      };
      await this.saveNotifications([notif, ...this.notifications.filter((n) => n.id !== notif.id)]);
      this.broadcast("notification", notif);
    }
    return evt;
  }

  webSocketMessage(ws, message) {
    try {
      const data = JSON.parse(typeof message === "string" ? message : new TextDecoder().decode(message));
      if (data?.type === "ping") {
        ws.send(JSON.stringify({ type: "pong", timestamp: Date.now() }));
      }
    } catch (_) {}
  }

  webSocketClose(ws) {
    this.wsClients.delete(ws);
  }

  webSocketError(ws) {
    this.wsClients.delete(ws);
  }

  async fetch(request) {
    await this.ensureHydrated();
    const url = new URL(request.url);
    const activeWsCount = this.getActiveWebSockets().length;

    if (url.pathname === "/health" || url.pathname === "/api/health") {
      const payload = await buildHealthPayload(this.env, url.origin, this.sseClients.size, activeWsCount);
      return new Response(JSON.stringify(payload), {
        headers: { ...CORS_HEADERS, ...NO_CACHE_HEADERS, "Content-Type": "application/json" },
      });
    }

    if (
      url.pathname === "/sse" ||
      url.pathname === "/events" ||
      url.pathname === "/api/notifications/stream" ||
      url.pathname === "/api/live-sync/stream" ||
      url.pathname === "/api/events/stream"
    ) {
      const now = Date.now();
      const version = await resolveEdgeVersion(this.env, url.origin);
      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      const encoder = new TextEncoder();

      writer.write(
        encoder.encode(
          `event: connected\ndata: ${JSON.stringify({
            message: "Connected to Cloudflare Global Edge Live Sync & Notification Hub",
            platform: "cloudflare",
            mode: "stream",
            version,
            buildId: version.buildId,
            liveSig: version.liveSig,
            buildTime: version.buildTime,
            serverTime: now,
            recentCount: this.events.length,
            recentNotifications: this.notifications.slice(0, 10),
            timestamp: now,
          })}\n\n`
        )
      );

      const client = { writer, encoder };
      this.sseClients.add(client);

      const heartbeat = setInterval(() => {
        try {
          writer.write(encoder.encode(`event: ping\ndata: ${Date.now()}\n\n`));
        } catch (_) {
          clearInterval(heartbeat);
          this.sseClients.delete(client);
        }
      }, 20000);

      request.signal.addEventListener("abort", () => {
        clearInterval(heartbeat);
        this.sseClients.delete(client);
        try {
          writer.close();
        } catch (_) {}
      });

      return new Response(readable, {
        headers: {
          ...CORS_HEADERS,
          ...NO_CACHE_HEADERS,
          "Content-Type": "text/event-stream; charset=utf-8",
          Connection: "keep-alive",
        },
      });
    }

    if (url.pathname === "/ws") {
      const upgradeHeader = request.headers.get("Upgrade");
      if (!upgradeHeader || upgradeHeader.toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket Upgrade", { status: 426 });
      }
      const webSocketPair = new WebSocketPair();
      const [client, server] = Object.values(webSocketPair);

      if (typeof this.ctx?.acceptWebSocket === "function") {
        this.ctx.acceptWebSocket(server);
      } else {
        server.accept();
        this.wsClients.add(server);
        server.addEventListener("message", (event) => this.webSocketMessage(server, event.data));
        server.addEventListener("close", () => this.wsClients.delete(server));
        server.addEventListener("error", () => this.wsClients.delete(server));
      }

      server.send(
        JSON.stringify({
          type: "welcome",
          message: "Connected to Cloudflare WebSocket Live Sync Edge",
          timestamp: Date.now(),
        })
      );

      return new Response(null, { status: 101, webSocket: client, headers: CORS_HEADERS });
    }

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
      const delivered = this.broadcast("reload", payload);
      await this.emitEvent("POST", url.pathname, 200, payload.reason, "⚡ Live Reload Synced", payload.reason, "success");
      return new Response(JSON.stringify({ success: true, delivered, ...payload }), {
        headers: { ...CORS_HEADERS, ...NO_CACHE_HEADERS, "Content-Type": "application/json" },
      });
    }

    if (url.pathname === "/api/events/recent" && request.method === "GET") {
      const now = Date.now();
      const version = await resolveEdgeVersion(this.env, url.origin);
      const limit = Math.min(60, Math.max(1, Number(url.searchParams.get("limit")) || 30));
      const since = Math.max(0, Number(url.searchParams.get("since")) || 0);
      const events = (since > 0 ? this.events.filter((e) => Number(e.timestamp || 0) > since) : this.events).slice(0, limit);
      const notifications = (
        since > 0 ? this.notifications.filter((n) => Number(n.timestamp || 0) > since) : this.notifications
      ).slice(0, limit);

      return new Response(
        JSON.stringify({
          total: this.events.length,
          events,
          notifications,
          buildId: version.buildId,
          liveSig: version.liveSig,
          buildTime: version.buildTime,
          serverTime: now,
          platform: "cloudflare",
          sseSupported: true,
          activeSseClients: this.sseClients.size,
          activeWsClients: activeWsCount,
        }),
        { headers: { ...CORS_HEADERS, ...NO_CACHE_HEADERS, "Content-Type": "application/json" } }
      );
    }

    if (
      (url.pathname === "/notify" ||
        url.pathname === "/broadcast" ||
        url.pathname === "/api/notifications/broadcast") &&
      request.method === "POST"
    ) {
      const auth = request.headers.get("Authorization");
      const expectedSecret = this.env.CF_NOTIFY_SECRET;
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
        id: String(payload.id || `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`),
        title: String(payload.title || "Notification Alert"),
        message: String(payload.message || payload.body || "New update received"),
        type: String(payload.type || "info"),
        timestamp: Number(payload.timestamp) || Date.now(),
        url: payload.url || null,
        metadata: payload.metadata && typeof payload.metadata === "object" ? payload.metadata : {},
      };

      await this.saveNotifications([
        notification,
        ...this.notifications.filter((n) => n.id !== notification.id),
      ]);
      await this.emitEvent("POST", url.pathname, 200, notification.title);
      const fanout = this.broadcast("notification", notification);
      const { fcmTokens, webPushSubs } = await listEdgePushTargets(this.env);
      const { webPush, fcm } = await dispatchPushBroadcast({
        webPushSubs,
        fcmTokens,
        notification,
        env: this.env,
      });

      return new Response(
        JSON.stringify({
          success: true,
          delivered: {
            sse: fanout.sse,
            ws: fanout.ws,
            webPush,
            fcm,
            total: fanout.total + (webPush.sent || 0) + (fcm.sent || 0),
          },
          notification,
        }),
        { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    if (url.pathname === "/api/custom-videos") {
      if (request.method === "GET") {
        return new Response(JSON.stringify({ total: this.customVideos.length, items: this.customVideos }), {
          headers: { ...CORS_HEADERS, ...NO_CACHE_HEADERS, "Content-Type": "application/json" },
        });
      }
      if (request.method === "POST") {
        try {
          const video = await request.json();
          if (video && video.videoId) {
            await this.saveCustomVideos([video, ...this.customVideos.filter((v) => v.videoId !== video.videoId)].slice(0, 100));
            this.broadcast("video_added", video);
            await this.emitEvent(
              "POST",
              "/api/custom-videos",
              200,
              `Added ${video.title || video.videoId}`,
              "🎬 Video Link Added & Synced",
              `${video.title || video.videoId} synced across devices & APK.`,
              "video"
            );
          }
          return new Response(JSON.stringify({ success: true, total: this.customVideos.length }), {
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
      await this.saveCustomVideos(this.customVideos.filter((v) => v.videoId !== targetId && v.id !== targetId));
      this.broadcast("video_removed", { videoId: targetId });
      await this.emitEvent("DELETE", url.pathname, 200, `Removed ${targetId}`, "🗑️ Custom Video Removed", `Removed ${targetId} from library.`);
      return new Response(JSON.stringify({ success: true, total: this.customVideos.length }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    if (url.pathname === "/api/webhooks/youtube" && request.method === "POST") {
      const xmlText = await request.text();
      const entries = parseYouTubeAtomXml(xmlText, { limit: 10, channelIdCache: liveChannelIdCache });
      if (!entries.length) {
        return new Response(JSON.stringify({ success: false, ingested: 0, error: "No valid YouTube Atom entries found" }), {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      liveFeedCache.clear();
      const existingIds = new Set(this.customVideos.map((v) => v.videoId));
      const ingested = [];
      let nextVideos = [...this.customVideos];
      for (const entry of entries) {
        if (!existingIds.has(entry.videoId)) {
          existingIds.add(entry.videoId);
          nextVideos = [entry, ...nextVideos].slice(0, 200);
          ingested.push(entry);
          this.broadcast("video_added", entry);
          await this.emitEvent(
            "POST",
            "/api/webhooks/youtube",
            200,
            `New upload pushed: ${entry.channel}`,
            `New Video from ${entry.channel}`,
            `${entry.title} • ${entry.domain}`,
            "video"
          );
        }
      }
      if (ingested.length > 0) {
        await this.saveCustomVideos(nextVideos);
        const recBatch = buildRankedRecommendationsBatch(ingested, { strictTechOnly: true, limit: 24 });
        this.broadcast("recommendations_updated", recBatch);
      }
      return new Response(JSON.stringify({ success: true, ingested: ingested.length, entries }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    if (url.pathname === "/api/rooms/sync") {
      if (request.method === "GET") {
        const roomId = (url.searchParams.get("roomId") || "").trim();
        let state = roomId ? this.rooms.get(roomId) || null : null;
        if (!state && roomId) {
          state = await kvGetJson(this.env, `room_${roomId}`, null);
          if (state) this.rooms.set(roomId, state);
        }
        return new Response(JSON.stringify({ success: Boolean(state), serverTime: Date.now(), room: state }), {
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      if (request.method === "POST") {
        try {
          const body = await request.json();
          const roomId = String(body.roomId || "").trim();
          if (!roomId) {
            return new Response(JSON.stringify({ success: false, error: "Missing roomId" }), {
              status: 400,
              headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
            });
          }
          const nowMs = Date.now();
          let cur = this.rooms.get(roomId) || (await kvGetJson(this.env, `room_${roomId}`, null));
          const incomingSeq = Number(body.sequence || 0);
          if (cur && incomingSeq > 0 && incomingSeq < Number(cur.sequence || 0)) {
            return new Response(JSON.stringify({ success: true, ignoredStale: true, serverTime: nowMs, room: cur }), {
              headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
            });
          }
          const nextSeq = Math.max(incomingSeq, cur ? Number(cur.sequence || 0) + 1 : 1);
          const state = {
            roomId,
            videoId: String(body.videoId || "").trim(),
            hostId: String(body.hostId || "host").trim(),
            playbackState: String(body.playbackState || "PLAYING").toUpperCase() === "PAUSED" ? "PAUSED" : "PLAYING",
            anchorPositionSec: Math.max(0, Number(body.anchorPositionSec || 0)),
            anchorServerTimestampMs: nowMs,
            playbackRate: Math.max(0.5, Math.min(2.5, Number(body.playbackRate || 1.0))),
            activeParticipants: Math.max(1, Number(body.activeParticipants || 1)),
            sequence: nextSeq,
          };
          this.rooms.set(roomId, state);
          await kvPutJson(this.env, `room_${roomId}`, state, { expirationTtl: 86400 });
          this.broadcast("room_sync", state);
          return new Response(JSON.stringify({ success: true, serverTime: nowMs, room: state }), {
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          });
        } catch (err) {
          return new Response(JSON.stringify({ success: false, error: err.message }), {
            status: 400,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          });
        }
      }
    }

    return new Response("Not Found", { status: 404, headers: CORS_HEADERS });
  }
}

export default {
  async fetch(request, rawEnv = {}, ctx) {
    const env = rawEnv || {};
    const url = new URL(request.url);

    // Handle CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // 0. Dynamic SEO Sitemap for Google Search Console (/sitemap.xml)
    if (url.pathname === "/sitemap.xml") {
      const sitemapXml = buildSitemapXml(url.origin);
      return new Response(sitemapXml, {
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
        },
      });
    }

    // Route realtime streaming, cross-isolate fan-out, and shared state through Durable Object when bound
    const hubStub = getRealtimeHubStub(env);
    if (hubStub) {
      const isHubRoute =
        url.pathname === "/health" ||
        url.pathname === "/api/health" ||
        url.pathname === "/sse" ||
        url.pathname === "/events" ||
        url.pathname === "/api/notifications/stream" ||
        url.pathname === "/api/live-sync/stream" ||
        url.pathname === "/api/events/stream" ||
        url.pathname === "/ws" ||
        ((url.pathname === "/api/live-sync/reload" || url.pathname === "/api/cloudflare/reload") && request.method === "POST") ||
        (url.pathname === "/api/events/recent" && request.method === "GET") ||
        ((url.pathname === "/notify" || url.pathname === "/broadcast" || url.pathname === "/api/notifications/broadcast") && request.method === "POST") ||
        url.pathname === "/api/custom-videos" ||
        (url.pathname.startsWith("/api/custom-videos/") && request.method === "DELETE") ||
        (url.pathname === "/api/webhooks/youtube" && request.method === "POST") ||
        url.pathname === "/api/rooms/sync";

      if (isHubRoute) {
        return hubStub.fetch(request);
      }
    }

    // 1. Health & Info (fallback when DO is unbound)
    if (url.pathname === "/health" || url.pathname === "/api/health") {
      const payload = await buildHealthPayload(env, url.origin, sseClients.size, wsClients.size);
      return new Response(JSON.stringify(payload), {
        headers: { ...CORS_HEADERS, ...NO_CACHE_HEADERS, "Content-Type": "application/json" },
      });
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
      const now = Date.now();
      const version = await resolveEdgeVersion(env, url.origin);
      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      const encoder = new TextEncoder();

      writer.write(
        encoder.encode(
          `event: connected\ndata: ${JSON.stringify({
            message: "Connected to Cloudflare Global Edge Live Sync & Notification Hub",
            platform: "cloudflare",
            mode: "stream",
            version,
            buildId: version.buildId,
            liveSig: version.liveSig,
            buildTime: version.buildTime,
            serverTime: now,
            recentCount: recentApiEvents.length,
            recentNotifications: recentNotifications.slice(0, 10),
            timestamp: now,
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
      await emitEdgeApiEvent(env, "POST", url.pathname, 200, payload.reason, "⚡ Live Reload Synced", payload.reason, "success");
      return new Response(JSON.stringify({ success: true, delivered, ...payload }), {
        headers: { ...CORS_HEADERS, ...NO_CACHE_HEADERS, "Content-Type": "application/json" },
      });
    }

    // 5b. Recent Edge API Events (/api/events/recent)
    if (url.pathname === "/api/events/recent" && request.method === "GET") {
      const now = Date.now();
      const version = await resolveEdgeVersion(env, url.origin);
      const limit = Math.min(60, Math.max(1, Number(url.searchParams.get("limit")) || 30));
      const since = Math.max(0, Number(url.searchParams.get("since")) || 0);
      const kvEvents = recentApiEvents.length === 0 ? await kvGetJson(env, KV_EVENTS_KEY, []) : recentApiEvents;
      const kvNotifs = recentNotifications.length === 0 ? await kvGetJson(env, KV_NOTIFICATIONS_KEY, []) : recentNotifications;
      const allEvents = Array.isArray(kvEvents) ? kvEvents : recentApiEvents;
      const allNotifications = Array.isArray(kvNotifs) ? kvNotifs : recentNotifications;
      const events = (since > 0 ? allEvents.filter((e) => Number(e.timestamp || 0) > since) : allEvents).slice(0, limit);
      const notifications = (
        since > 0 ? allNotifications.filter((n) => Number(n.timestamp || 0) > since) : allNotifications
      ).slice(0, limit);
      return new Response(
        JSON.stringify({
          total: allEvents.length,
          events,
          notifications,
          buildId: version.buildId,
          liveSig: version.liveSig,
          buildTime: version.buildTime,
          serverTime: now,
          platform: "cloudflare",
          sseSupported: true,
          activeSseClients: sseClients.size,
          activeWsClients: wsClients.size,
        }),
        {
          headers: { ...CORS_HEADERS, ...NO_CACHE_HEADERS, "Content-Type": "application/json" },
        }
      );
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
        id: String(payload.id || `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`),
        title: String(payload.title || "Notification Alert"),
        message: String(payload.message || payload.body || "New update received"),
        type: String(payload.type || "info"),
        timestamp: Number(payload.timestamp) || Date.now(),
        url: payload.url || null,
        metadata: payload.metadata && typeof payload.metadata === "object" ? payload.metadata : {},
      };

      await persistEdgeNotification(env, notification);
      await emitEdgeApiEvent(env, "POST", url.pathname, 200, notification.title);
      const fanout = broadcastSseEvent("notification", notification);
      const { fcmTokens, webPushSubs } = await listEdgePushTargets(env);
      const { webPush, fcm } = await dispatchPushBroadcast({
        webPushSubs,
        fcmTokens,
        notification,
        env,
      });

      return new Response(
        JSON.stringify({
          success: true,
          delivered: {
            sse: fanout.sse,
            ws: fanout.ws,
            webPush,
            fcm,
            total: fanout.total + (webPush.sent || 0) + (fcm.sent || 0),
          },
          notification,
        }),
        { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    // 7. Edge Custom Videos Sync (/api/custom-videos)
    if (url.pathname === "/api/custom-videos") {
      if (request.method === "GET") {
        if (edgeCustomVideos.length === 0) {
          const kvVideos = await kvGetJson(env, KV_CUSTOM_VIDEOS_KEY, []);
          if (Array.isArray(kvVideos) && kvVideos.length > 0) edgeCustomVideos = kvVideos;
        }
        return new Response(JSON.stringify({ total: edgeCustomVideos.length, items: edgeCustomVideos }), {
          headers: { ...CORS_HEADERS, ...NO_CACHE_HEADERS, "Content-Type": "application/json" },
        });
      }
      if (request.method === "POST") {
        try {
          const video = await request.json();
          if (video && video.videoId) {
            edgeCustomVideos = [video, ...edgeCustomVideos.filter((v) => v.videoId !== video.videoId)].slice(0, 100);
            await kvPutJson(env, KV_CUSTOM_VIDEOS_KEY, edgeCustomVideos);
            broadcastSseEvent("video_added", video);
            await emitEdgeApiEvent(
              env,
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
      await kvPutJson(env, KV_CUSTOM_VIDEOS_KEY, edgeCustomVideos);
      broadcastSseEvent("video_removed", { videoId: targetId });
      await emitEdgeApiEvent(env, "DELETE", url.pathname, 200, `Removed ${targetId}`, "🗑️ Custom Video Removed", `Removed ${targetId} from library.`);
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
                duration: 0,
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

    // 8a. Live YouTube Related / Up-Next Recommendations (/api/youtube/related?v=VIDEO_ID)
    if (url.pathname === "/api/youtube/related") {
      const vid = (url.searchParams.get("v") || "").trim();
      const limit = Math.min(24, Math.max(1, Number(url.searchParams.get("limit")) || 16));
      if (!vid || !VALID_YT_ID_RE.test(vid)) {
        return new Response(JSON.stringify({ success: false, videoId: vid, total: 0, videos: [] }), {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      let videos = [];
      try {
        const watchRes = await fetch(`https://www.youtube.com/watch?v=${vid}`, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
            "Accept-Language": "en-US,en;q=0.9",
            Cookie: "SOCS=CAI",
          },
        });
        if (watchRes.ok) {
          const html = await watchRes.text();
          videos = extractYouTubeVideosFromHtml(html, {
            limit,
            excludeIds: [vid],
            idPrefix: "yt-related",
            defaultCategory: "Live YouTube Recommended",
            preferSecondary: true,
          });
        }
      } catch (_) {}
      return new Response(JSON.stringify({ success: videos.length > 0, videoId: vid, total: videos.length, videos }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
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
      let matches = [];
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
          matches = extractYouTubeVideosFromHtml(html, {
            limit,
            idPrefix: "yt-search",
            defaultCategory: "Live YouTube Search",
          });
        }
      } catch (_) {}
      return new Response(JSON.stringify({ query: q, total: matches.length, matches }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    // 8c2. Developer Taxonomy (8 Domains / 57 Categories) (/api/taxonomy)
    if (url.pathname === "/api/taxonomy" && request.method === "GET") {
      return new Response(
        JSON.stringify({
          success: true,
          totalDomains: 8,
          totalCategories: 57,
          catalogCount: VERIFIED_AGENT_VIDEOS.length,
          domains: AGENT_DOMAINS,
        }),
        { headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" } }
      );
    }

    // 8c3. AI-Agent Discovery Gateway (/api/agent/discover)
    if (url.pathname === "/api/agent/discover" && request.method === "GET") {
      const q = (url.searchParams.get("q") || "").trim();
      const domain = (url.searchParams.get("domain") || "").trim();
      const level = (url.searchParams.get("level") || "").trim();
      const lang = (url.searchParams.get("lang") || "").trim();
      const limit = Math.min(25, Math.max(1, Number(url.searchParams.get("limit")) || 8));
      const startSec = Math.max(0, Math.floor(Number(url.searchParams.get("t")) || 0));
      const includeTranscript =
        url.searchParams.get("includeTranscript") === "1" ||
        url.searchParams.get("includeTranscript") === "true";

      const combined = [...filterVerifiedAgentCatalog({ q, domain, level, lang, limit })];
      if (q && combined.length < limit) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2200);
        try {
          const sRes = await fetch(
            `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIQAQ%253D%253D`,
            {
              signal: controller.signal,
              headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
                "Accept-Language": "en-US,en;q=0.9",
                Cookie: "SOCS=CAI",
              },
            }
          );
          if (sRes.ok) {
            const html = await sRes.text();
            const liveMatches = extractYouTubeVideosFromHtml(html, {
              limit: limit - combined.length,
              excludeIds: combined.map((v) => v.videoId),
              idPrefix: "yt-agent",
              defaultCategory: "Live YouTube Search",
            });
            combined.push(...liveMatches);
          }
        } catch (_) {} finally {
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

      return new Response(
        JSON.stringify({
          success: true,
          engine: "devtube-agent-discover",
          query: q,
          domain,
          level,
          lang,
          startSeconds: startSec,
          total: results.length,
          results,
        }),
        { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    // 8c4. AI-Agent Curriculum Recommender (/api/agent/recommend)
    if (url.pathname === "/api/agent/recommend" && request.method === "GET") {
      const role = (url.searchParams.get("role") || "").trim();
      const goal = (url.searchParams.get("goal") || "").trim();
      const level = (url.searchParams.get("level") || "").trim();
      const limit = Math.min(12, Math.max(1, Number(url.searchParams.get("limit")) || 6));
      const combinedQuery = [role, goal].filter(Boolean).join(" ").trim();

      let matched = filterVerifiedAgentCatalog({ q: combinedQuery, level, limit });
      if (matched.length === 0 && combinedQuery) {
        matched = filterVerifiedAgentCatalog({ level, limit });
      }
      const recommendations = matched.map((item) => buildAgentVideoItem(item, url.origin, 0));

      return new Response(
        JSON.stringify({
          success: true,
          engine: "devtube-agent-recommender",
          role,
          goal,
          level,
          total: recommendations.length,
          recommendations,
        }),
        { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    // 8d. YouTube Channel & @handle Full Catalog Sync (/api/channel/resolve)
    if (url.pathname === "/api/channel/resolve") {
      const rawQ = (url.searchParams.get("q") || url.searchParams.get("handle") || "").trim();
      if (!rawQ) {
        return new Response(JSON.stringify({ success: false, error: "Missing q param", videos: [] }), {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      const ytHeaders = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
        Cookie: "SOCS=CAI",
      };
      const parseDur = (s) => {
        if (!s) return 600;
        const p = String(s).split(":").map(Number).filter((n) => !Number.isNaN(n));
        if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
        if (p.length === 2) return p[0] * 60 + p[1];
        return p[0] || 600;
      };
      let channelPath = "";
      const urlMatch = rawQ.match(
        /(?:youtube\.com\/|^\/?)((?:@[^/?#]+)|(?:channel\/[^/?#]+)|(?:c\/[^/?#]+)|(?:user\/[^/?#]+))/i
      );
      if (urlMatch) channelPath = `/${urlMatch[1].replace(/^(channel|c|user)\//i, (_, p) => `${p.toLowerCase()}/`)}`;
      else if (/^UC[a-zA-Z0-9_-]{20,}$/.test(rawQ)) channelPath = `/channel/${rawQ}`;
      else {
        try {
          const sr = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(rawQ)}&sp=EgIQAg%253D%253D`, { headers: ytHeaders });
          if (sr.ok) {
            const sh = await sr.text();
            const bm = sh.match(/"canonicalBaseUrl":"(\/@[^"\\]+|\/channel\/UC[^"\\]+|\/c\/[^"\\]+|\/user\/[^"\\]+)"/);
            if (bm) channelPath = bm[1];
          }
        } catch (_) {}
        if (!channelPath) channelPath = `/@${rawQ.replace(/[^a-zA-Z0-9_-]/g, "")}`;
      }
      let channelName = rawQ.replace(/^@/, "");
      let handle = channelPath.startsWith("/@") ? channelPath.slice(1) : rawQ;
      let avatarUrl = "";
      const videos = [];
      const seen = new Set();
      try {
        const cr = await fetch(`https://www.youtube.com${channelPath}/videos`, { headers: ytHeaders });
        if (cr.ok) {
          const html = await cr.text();
          const start = html.indexOf("ytInitialData = ");
          if (start !== -1) {
            const jsStart = start + "ytInitialData = ".length;
            const end = html.indexOf(";</script>", jsStart);
            if (end !== -1) {
              const data = JSON.parse(html.slice(jsStart, end));
              const meta = data.metadata?.channelMetadataRenderer;
              if (meta?.title) channelName = meta.title.trim();
              if (meta?.avatar?.thumbnails?.length) avatarUrl = meta.avatar.thumbnails[meta.avatar.thumbnails.length - 1].url || "";
              const walk = (obj) => {
                if (!obj || typeof obj !== "object" || videos.length >= 24) return;
                if (Array.isArray(obj)) { for (const it of obj) walk(it); return; }
                if (obj.lockupViewModel && videos.length < 24) {
                  const lv = obj.lockupViewModel;
                  const vid = lv.contentId;
                  const t = lv.metadata?.lockupMetadataViewModel?.title?.content;
                  const dBadge = lv.contentImage?.thumbnailViewModel?.overlays?.[0]?.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text || "";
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
                      source: "search",
                      category: "Channel Uploads",
                    });
                  }
                }
                if (obj.videoRenderer) {
                  const vr = obj.videoRenderer;
                  const vid = vr.videoId;
                  if (vid && vid.length === 11 && !seen.has(vid)) {
                    seen.add(vid);
                    const title = vr.title?.simpleText || (vr.title?.runs || []).map((r) => r.text || "").join("");
                    if (title) {
                      videos.push({
                        id: `chan-${vid}`,
                        videoId: vid,
                        title: title.trim(),
                        channel: channelName,
                        duration: parseDur(vr.lengthText?.simpleText || ""),
                        url: `https://www.youtube.com/watch?v=${vid}`,
                        thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
                        viewCount: 100000,
                        source: "search",
                        category: "Channel Uploads",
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
      return new Response(JSON.stringify({ success: videos.length > 0, channelName, handle, avatarUrl, total: videos.length, videos }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    // 8e. Interactive Transcript & Timed Chapters (/api/youtube/transcript?v={id})
    if (url.pathname === "/api/youtube/transcript") {
      const vid = (url.searchParams.get("v") || "").trim();
      if (!vid || vid.length !== 11) {
        return new Response(JSON.stringify({ success: false, error: "Invalid videoId", segments: [], chapters: [] }), {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      const decodeXml = (s) =>
        String(s || "")
          .replace(/&amp;/g, "&")
          .replace(/&quot;/g, '"')
          .replace(/&#39;|&apos;/g, "'")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/\n+/g, " ")
          .trim();
      let language = "en";
      const segments = [];
      const chapters = [];
      try {
        const pRes = await fetch("https://www.youtube.com/youtubei/v1/player", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "com.google.android.youtube/20.10.38 (Linux; U; Android 14)",
          },
          body: JSON.stringify({
            context: { client: { clientName: "ANDROID", clientVersion: "20.10.38" } },
            videoId: vid,
          }),
        });
        if (pRes.ok) {
          const pData = await pRes.json();
          const desc = pData?.videoDetails?.shortDescription || "";
          for (const line of desc.split("\n")) {
            const cm = line.trim().match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s+[-–—]?\s*(.+)$/);
            if (cm) {
              const hrs = cm[1] ? parseInt(cm[1], 10) : 0;
              const mins = parseInt(cm[2], 10);
              const secs = parseInt(cm[3], 10);
              const label = cm[4].trim();
              if (label && label.length <= 100) chapters.push({ time: hrs * 3600 + mins * 60 + secs, label });
            }
          }
          const tracks = pData?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
          const preferred =
            tracks.find((t) => t.languageCode === "en" && !t.kind) ||
            tracks.find((t) => String(t.languageCode || "").startsWith("en")) ||
            tracks[0];
          if (preferred?.baseUrl) {
            language = preferred.languageCode || "en";
            const cRes = await fetch(preferred.baseUrl, { headers: { "User-Agent": "Mozilla/5.0" } });
            if (cRes.ok) {
              const xml = await cRes.text();
              for (const m of xml.matchAll(/<p\b[^>]*t="(\d+)"(?:[^>]*d="(\d+)")?[^>]*>([\s\S]*?)<\/p>/g)) {
                const startSec = Math.floor(parseInt(m[1], 10) / 1000);
                const durSec = m[2] ? Math.max(1, Math.round(parseInt(m[2], 10) / 1000)) : 4;
                const text = decodeXml(m[3].replace(/<[^>]+>/g, ""));
                if (text) segments.push({ start: startSec, duration: durSec, text });
              }
              if (segments.length === 0) {
                for (const m of xml.matchAll(/<text\b[^>]*start="([\d.]+)"(?:[^>]*dur="([\d.]+)")?[^>]*>([\s\S]*?)<\/text>/g)) {
                  const startSec = Math.floor(parseFloat(m[1]));
                  const durSec = m[2] ? Math.max(1, Math.round(parseFloat(m[2]))) : 4;
                  const text = decodeXml(m[3].replace(/<[^>]+>/g, ""));
                  if (text) segments.push({ start: startSec, duration: durSec, text });
                }
              }
            }
          }
        }
      } catch (_) {}
      return new Response(JSON.stringify({ success: segments.length > 0 || chapters.length > 0, videoId: vid, language, segments, chapters }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    if (url.pathname === "/api/videos/durations") {
      const rawIds = (url.searchParams.get("ids") || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 60);
      const durations = await fetchVideoDurationsMap(rawIds, {
        youtubeApiKey: env.YOUTUBE_API_KEY || "",
      });
      return new Response(JSON.stringify({ success: true, total: Object.keys(durations).length, durations }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    // 8f. Real-Time Channel Live Uploads Feed (/api/feeds/live-uploads & /api/live-feeds)
    if (url.pathname === "/api/feeds/live-uploads" || url.pathname === "/api/live-feeds") {
      const handlesParam = url.searchParams.get("handles") || url.searchParams.get("channels") || "";
      const limit = parseInt(url.searchParams.get("limit") || "24", 10) || 24;
      const force = url.searchParams.get("force") === "1" || url.searchParams.get("force") === "true";
      const strictTechOnly = url.searchParams.get("strictTechOnly") !== "0";
      const feedData = await collectLiveChannelUploads({
        handlesParam,
        limit,
        force,
        strictTechOnly,
        cacheMap: liveFeedCache,
        channelIdCache: liveChannelIdCache,
        youtubeApiKey: env.YOUTUBE_API_KEY || "",
      });
      return new Response(JSON.stringify(feedData), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    // 8f-bis. Ranked Recommendations Feed with ETag / If-None-Match & deterministic rec:${batchHash}
    if (url.pathname === "/api/recommendations/ranked") {
      const domain = url.searchParams.get("domain") || "";
      const limit = parseInt(url.searchParams.get("limit") || "24", 10) || 24;
      const strictTechOnly = url.searchParams.get("strictTechOnly") !== "0";
      const feedData = await collectLiveChannelUploads({
        limit: Math.max(limit, 24),
        cacheMap: liveFeedCache,
        channelIdCache: liveChannelIdCache,
        youtubeApiKey: env.YOUTUBE_API_KEY || "",
      });
      const kvVideos = edgeCustomVideos.length === 0 ? await kvGetJson(env, KV_CUSTOM_VIDEOS_KEY, []) : edgeCustomVideos;
      const customPool = Array.isArray(kvVideos) ? kvVideos : edgeCustomVideos;
      const pool = [...customPool, ...(feedData.uploads || [])];
      const batch = buildRankedRecommendationsBatch(pool, { domain, strictTechOnly, limit });
      const ifNoneMatch = (request.headers.get("If-None-Match") || "").trim();
      if (ifNoneMatch && ifNoneMatch === batch.etag) {
        return new Response(null, {
          status: 304,
          headers: { ...CORS_HEADERS, ETag: batch.etag },
        });
      }
      return new Response(JSON.stringify(batch), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json", ETag: batch.etag },
      });
    }

    // 8g. YouTube PubSubHubbub / WebSub Real-Time Push Webhook (/api/webhooks/youtube)
    if (url.pathname === "/api/webhooks/youtube") {
      if (request.method === "GET") {
        const challenge = url.searchParams.get("hub.challenge") || "";
        if (challenge) {
          return new Response(challenge, { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "text/plain" } });
        }
        return new Response(JSON.stringify({ success: true, status: "DevTube Edge WebSub webhook ready" }), {
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      if (request.method === "POST") {
        const xmlText = await request.text();
        const entries = parseYouTubeAtomXml(xmlText, { limit: 10, channelIdCache: liveChannelIdCache });
        if (!entries.length) {
          return new Response(JSON.stringify({ success: false, ingested: 0, error: "No valid YouTube Atom entries found" }), {
            status: 400,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          });
        }
        liveFeedCache.clear();
        const existingIds = new Set(edgeCustomVideos.map((v) => v.videoId));
        const ingested = [];
        for (const entry of entries) {
          if (!existingIds.has(entry.videoId)) {
            existingIds.add(entry.videoId);
            edgeCustomVideos = [entry, ...edgeCustomVideos].slice(0, 200);
            ingested.push(entry);
            broadcastSseEvent("video_added", entry);
            await emitEdgeApiEvent(
              env,
              "POST",
              "/api/webhooks/youtube",
              200,
              `New upload pushed: ${entry.channel}`,
              `New Video from ${entry.channel}`,
              `${entry.title} • ${entry.domain}`,
              "video"
            );
          }
        }
        if (ingested.length > 0) {
          await kvPutJson(env, KV_CUSTOM_VIDEOS_KEY, edgeCustomVideos);
          const recBatch = buildRankedRecommendationsBatch(ingested, { strictTechOnly: true, limit: 24 });
          broadcastSseEvent("recommendations_updated", recBatch);
        }
        return new Response(JSON.stringify({ success: true, ingested: ingested.length, entries }), {
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
    }

    // 9. Web Push Subscription Store & Cross-Device Profile Sync
    if (url.pathname === "/api/sync/push" && request.method === "POST") {
      try {
        const body = await request.json();
        const code = String(body.code || "").trim().toUpperCase();
        if (!code || !body.snapshot) {
          return new Response(JSON.stringify({ success: false, error: "Missing sync code or snapshot" }), {
            status: 400,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          });
        }
        let storage = "memory";
        inMemorySyncProfiles.set(code, body.snapshot);
        if (env.PUSH_SUBSCRIPTIONS) {
          await env.PUSH_SUBSCRIPTIONS.put(`sync_${code}`, JSON.stringify(body.snapshot), { expirationTtl: 30 * 24 * 3600 });
          storage = "kv";
        }
        return new Response(JSON.stringify({ success: true, code, storage }), {
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      } catch (err) {
        return new Response(JSON.stringify({ success: false, error: err.message }), {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
    }
    if (url.pathname === "/api/sync/pull") {
      const code = (url.searchParams.get("code") || "").trim().toUpperCase();
      if (code && env.PUSH_SUBSCRIPTIONS) {
        const raw = await env.PUSH_SUBSCRIPTIONS.get(`sync_${code}`);
        if (raw) {
          return new Response(JSON.stringify({ success: true, code, snapshot: JSON.parse(raw) }), {
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          });
        }
      }
      if (code && inMemorySyncProfiles.has(code)) {
        return new Response(JSON.stringify({ success: true, code, snapshot: inMemorySyncProfiles.get(code) }), {
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ success: false, error: "Sync code not found" }), {
        status: 404,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    if (url.pathname === "/api/rooms/sync") {
      if (request.method === "GET") {
        const roomId = (url.searchParams.get("roomId") || "").trim();
        let state = roomId ? inMemoryRooms.get(roomId) || null : null;
        if (!state && roomId && env.PUSH_SUBSCRIPTIONS) {
          const raw = await env.PUSH_SUBSCRIPTIONS.get(`room_${roomId}`);
          if (raw) state = JSON.parse(raw);
        }
        return new Response(JSON.stringify({ success: Boolean(state), serverTime: Date.now(), room: state }), {
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      if (request.method === "POST") {
        try {
          const body = await request.json();
          const roomId = String(body.roomId || "").trim();
          if (!roomId) {
            return new Response(JSON.stringify({ success: false, error: "Missing roomId" }), {
              status: 400,
              headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
            });
          }
          const nowMs = Date.now();
          let cur = inMemoryRooms.get(roomId) || null;
          if (!cur && env.PUSH_SUBSCRIPTIONS) {
            const raw = await env.PUSH_SUBSCRIPTIONS.get(`room_${roomId}`);
            if (raw) cur = JSON.parse(raw);
          }
          const incomingSeq = Number(body.sequence || 0);
          if (cur && incomingSeq > 0 && incomingSeq < Number(cur.sequence || 0)) {
            return new Response(JSON.stringify({ success: true, ignoredStale: true, serverTime: nowMs, room: cur }), {
              headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
            });
          }
          const nextSeq = Math.max(incomingSeq, cur ? Number(cur.sequence || 0) + 1 : 1);
          const state = {
            roomId,
            videoId: String(body.videoId || "").trim(),
            hostId: String(body.hostId || "host").trim(),
            playbackState: String(body.playbackState || "PLAYING").toUpperCase() === "PAUSED" ? "PAUSED" : "PLAYING",
            anchorPositionSec: Math.max(0, Number(body.anchorPositionSec || 0)),
            anchorServerTimestampMs: nowMs,
            playbackRate: Math.max(0.5, Math.min(2.5, Number(body.playbackRate || 1.0))),
            activeParticipants: Math.max(1, Number(body.activeParticipants || 1)),
            sequence: nextSeq,
          };
          inMemoryRooms.set(roomId, state);
          if (env.PUSH_SUBSCRIPTIONS) {
            await env.PUSH_SUBSCRIPTIONS.put(`room_${roomId}`, JSON.stringify(state), { expirationTtl: 86400 });
          }
          broadcastSseEvent("room_sync", state);
          return new Response(JSON.stringify({ success: true, serverTime: nowMs, room: state }), {
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          });
        } catch (err) {
          return new Response(JSON.stringify({ success: false, error: err.message }), {
            status: 400,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          });
        }
      }
    }

    if (url.pathname === "/api/push/register-token" && request.method === "POST") {
      try {
        const body = await request.json();
        const token = String(body.token || "").trim();
        if (!token) {
          return new Response(JSON.stringify({ success: false, error: "Missing FCM token" }), {
            status: 400,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          });
        }
        const digest = await sha256Hex(token);
        const key = `fcm_${digest}`;
        const record = {
          key,
          token,
          deviceId: String(body.deviceId || ""),
          platform: String(body.platform || "android"),
          updatedAt: Date.now(),
        };
        setBoundedMapEntry(inMemoryFcmTokens, key, record, MAX_PUSH_TARGETS);
        let storedBackend = "memory";
        let totalTokens = inMemoryFcmTokens.size;
        if (env.PUSH_SUBSCRIPTIONS) {
          await env.PUSH_SUBSCRIPTIONS.put(key, JSON.stringify(record), { expirationTtl: 30 * 24 * 3600 });
          storedBackend = "kv";
          const listed = await listKvByPrefix(env, "fcm_", MAX_PUSH_TARGETS);
          totalTokens = listed.length;
        }
        return new Response(JSON.stringify({ success: true, registered: true, storedBackend, totalTokens }), {
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      } catch (err) {
        return new Response(JSON.stringify({ success: false, error: err.message }), {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
    }

    if ((url.pathname === "/push/subscribe" || url.pathname === "/api/push/subscribe") && request.method === "POST") {
      try {
        const sub = await request.json();
        const endpoint = String(sub?.endpoint || "").trim();
        if (!endpoint) {
          return new Response(JSON.stringify({ success: false, error: "Missing push subscription endpoint" }), {
            status: 400,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          });
        }
        const digest = await sha256Hex(endpoint);
        const key = `sub_${digest}`;
        const record = { ...sub, endpoint, key, updatedAt: Date.now() };
        setBoundedMapEntry(inMemoryWebPushSubs, key, record, MAX_PUSH_TARGETS);
        let storedBackend = "memory";
        let totalSubscriptions = inMemoryWebPushSubs.size;
        if (env.PUSH_SUBSCRIPTIONS) {
          await env.PUSH_SUBSCRIPTIONS.put(key, JSON.stringify(record), { expirationTtl: 30 * 24 * 3600 });
          storedBackend = "kv";
          const listed = await listKvByPrefix(env, "sub_", MAX_PUSH_TARGETS);
          totalSubscriptions = listed.length;
        }
        return new Response(
          JSON.stringify({
            success: true,
            subscribed: true,
            message: "Subscription saved",
            storedBackend,
            totalSubscriptions,
          }),
          {
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          }
        );
      } catch (err) {
        return new Response(JSON.stringify({ success: false, error: err.message }), {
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
          url.pathname === "/watch" ||
          url.pathname.endsWith(".html") ||
          url.pathname === "/sw.js" ||
          url.pathname === "/version.json" ||
          url.pathname === "/live-config.json" ||
          url.pathname === "/manifest.json";

        if (isShellFile) {
          Object.entries(NO_CACHE_HEADERS).forEach(([k, v]) => resHeaders.set(k, v));
        }

        const vid = (url.searchParams.get("v") || "").trim();
        const contentType = assetRes.headers.get("content-type") || "";
        if (
          assetRes.ok &&
          (url.pathname === "/" || url.pathname === "/watch") &&
          VALID_YT_ID_RE.test(vid) &&
          contentType.includes("text/html")
        ) {
          const startSeconds = Math.max(0, Math.floor(Number(url.searchParams.get("t")) || 0));
          let title = "";
          let author = "";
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
                { signal: controller.signal, headers: { "User-Agent": "DevTube-Cloudflare-OG/1.0" } }
              );
              if (oRes.ok) {
                const oData = await oRes.json();
                if (oData?.title) {
                  title = oData.title;
                  author = oData.author_name || "YouTube Creator";
                }
              }
            } catch (_) {} finally {
              clearTimeout(timer);
            }
          }
          if (!title) {
            title = `Developer Video (${vid})`;
            author = "DevTube";
          }
          const html = await assetRes.text();
          const updatedHtml = injectVideoMetaIntoHtml(html, {
            videoId: vid,
            title,
            author,
            origin: url.origin,
            startSeconds,
          });
          resHeaders.delete("content-length");
          return new Response(updatedHtml, {
            status: assetRes.status,
            statusText: assetRes.statusText,
            headers: resHeaders,
          });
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
