/**
 * Shared Persistent Store for Netlify & Vercel Serverless Functions
 * Resolution priority:
 * 1. Upstash Redis REST (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`)
 * 2. Module-level in-memory store + optional cross-platform temp disk cache (`os.tmpdir()`)
 *    (Disk I/O is automatically disabled under `node --test`, `NODE_ENV === 'test'`, or `DEVTUBE_DISABLE_DISK_STORE === '1'`)
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sha256Hex } from './pushDispatch.mjs';

const STATE_FILE_PATH = path.join(os.tmpdir(), 'devtube-serverless-state.json');
const MAX_PUSH_TARGETS = 500;
const TTL_30_DAYS_SEC = 30 * 24 * 3600;
const TTL_1_DAY_SEC = 24 * 3600;

function createEmptyState() {
  return {
    custom_videos: [],
    events: [],
    notifications: [],
    sync: new Map(),
    rooms: new Map(),
    comments: new Map(),
    push_fcm: new Map(),
    push_web: new Map(),
  };
}

let memoryState = createEmptyState();
let diskHydrated = false;

export function isDiskStoreDisabled(env = process.env) {
  if (env?.NODE_ENV === 'test') return true;
  if (env?.DEVTUBE_DISABLE_DISK_STORE === '1') return true;
  if (env?.NODE_TEST_CONTEXT) return true;
  if (Array.isArray(process.execArgv) && process.execArgv.some((arg) => arg === '--test' || arg.startsWith('--test-'))) {
    return true;
  }
  return false;
}

function hydrateFromDiskIfEnabled() {
  if (diskHydrated || isDiskStoreDisabled()) {
    diskHydrated = true;
    return;
  }
  diskHydrated = true;
  try {
    if (!fs.existsSync(STATE_FILE_PATH)) return;
    const raw = fs.readFileSync(STATE_FILE_PATH, 'utf8');
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.custom_videos)) memoryState.custom_videos = parsed.custom_videos.slice(0, 200);
    if (Array.isArray(parsed.events)) memoryState.events = parsed.events.slice(0, 50);
    if (Array.isArray(parsed.notifications)) memoryState.notifications = parsed.notifications.slice(0, 50);
    if (parsed.sync && typeof parsed.sync === 'object') {
      memoryState.sync = new Map(Object.entries(parsed.sync));
    }
    if (parsed.rooms && typeof parsed.rooms === 'object') {
      memoryState.rooms = new Map(Object.entries(parsed.rooms));
    }
    if (parsed.comments && typeof parsed.comments === 'object') {
      memoryState.comments = new Map(Object.entries(parsed.comments));
    }
    if (parsed.push_fcm && typeof parsed.push_fcm === 'object') {
      memoryState.push_fcm = new Map(Object.entries(parsed.push_fcm).slice(0, MAX_PUSH_TARGETS));
    }
    if (parsed.push_web && typeof parsed.push_web === 'object') {
      memoryState.push_web = new Map(Object.entries(parsed.push_web).slice(0, MAX_PUSH_TARGETS));
    }
  } catch {
    // Graceful fallback to fresh in-memory store
  }
}

function flushToDiskIfEnabled() {
  if (isDiskStoreDisabled()) return;
  try {
    const serializable = {
      custom_videos: memoryState.custom_videos,
      events: memoryState.events,
      notifications: memoryState.notifications,
      sync: Object.fromEntries(memoryState.sync.entries()),
      rooms: Object.fromEntries(memoryState.rooms.entries()),
      comments: Object.fromEntries(memoryState.comments.entries()),
      push_fcm: Object.fromEntries(memoryState.push_fcm.entries()),
      push_web: Object.fromEntries(memoryState.push_web.entries()),
    };
    fs.writeFileSync(STATE_FILE_PATH, JSON.stringify(serializable), 'utf8');
  } catch {
    // Ignore read-only or ephemeral filesystem failures
  }
}

export function resetServerlessStoreForTests() {
  memoryState = createEmptyState();
  diskHydrated = true;
}

function getUpstashConfig(env = process.env) {
  const url = String(env?.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = String(env?.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token) return null;
  return { url, token };
}

export function getStoreBackendInfo(env = process.env) {
  const upstash = getUpstashConfig(env);
  if (upstash) {
    return { externalStoreConfigured: true, backend: 'upstash' };
  }
  return {
    externalStoreConfigured: false,
    backend: isDiskStoreDisabled(env) ? 'memory' : 'memory+tmpdir',
  };
}

async function runUpstashPipeline(commands, env = process.env) {
  const cfg = getUpstashConfig(env);
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

async function upstashGetJson(key, env = process.env) {
  const out = await runUpstashPipeline([['GET', key]], env);
  const raw = out?.[0]?.result;
  if (!raw || typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function upstashSetJson(key, value, ttlSec = 0, env = process.env) {
  const serialized = JSON.stringify(value);
  const cmd = ttlSec > 0 ? ['SET', key, serialized, 'EX', String(ttlSec)] : ['SET', key, serialized];
  const out = await runUpstashPipeline([cmd], env);
  return Boolean(out?.[0] && !out[0].error);
}

function setBoundedMapEntry(map, key, value, maxEntries = MAX_PUSH_TARGETS) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

// 1. Custom Videos
export async function getCustomVideos(env = process.env) {
  hydrateFromDiskIfEnabled();
  const remote = await upstashGetJson('devtube:custom_videos', env);
  if (Array.isArray(remote)) {
    memoryState.custom_videos = remote;
    return remote;
  }
  return memoryState.custom_videos;
}

export async function saveCustomVideo(video, maxItems = 100, env = process.env) {
  hydrateFromDiskIfEnabled();
  const current = await getCustomVideos(env);
  const updated = [video, ...current.filter((v) => v.videoId !== video.videoId)].slice(0, maxItems);
  memoryState.custom_videos = updated;
  await upstashSetJson('devtube:custom_videos', updated, 0, env);
  flushToDiskIfEnabled();
  return updated;
}

export async function deleteCustomVideo(targetId, env = process.env) {
  hydrateFromDiskIfEnabled();
  const current = await getCustomVideos(env);
  const updated = current.filter((v) => v.videoId !== targetId && v.id !== targetId);
  memoryState.custom_videos = updated;
  await upstashSetJson('devtube:custom_videos', updated, 0, env);
  flushToDiskIfEnabled();
  return updated;
}

export async function setCustomVideosList(videos, env = process.env) {
  hydrateFromDiskIfEnabled();
  memoryState.custom_videos = Array.isArray(videos) ? videos.slice(0, 200) : [];
  await upstashSetJson('devtube:custom_videos', memoryState.custom_videos, 0, env);
  flushToDiskIfEnabled();
  return memoryState.custom_videos;
}

// 2. Events Ring Buffer
export async function getRecentEvents(env = process.env) {
  hydrateFromDiskIfEnabled();
  const remote = await upstashGetJson('devtube:events', env);
  if (Array.isArray(remote)) {
    memoryState.events = remote;
    return remote;
  }
  return memoryState.events;
}

export async function appendEvent(evt, env = process.env) {
  hydrateFromDiskIfEnabled();
  const current = await getRecentEvents(env);
  const updated = [evt, ...current].slice(0, 50);
  memoryState.events = updated;
  await upstashSetJson('devtube:events', updated, 0, env);
  flushToDiskIfEnabled();
  return updated;
}

// 3. Notifications Ring Buffer (max 50)
export async function getRecentNotifications(env = process.env) {
  hydrateFromDiskIfEnabled();
  const remote = await upstashGetJson('devtube:notifications', env);
  if (Array.isArray(remote)) {
    memoryState.notifications = remote;
    return remote;
  }
  return memoryState.notifications;
}

export async function appendNotification(notification, env = process.env) {
  hydrateFromDiskIfEnabled();
  const current = await getRecentNotifications(env);
  const updated = [
    notification,
    ...current.filter((n) => n.id !== notification.id),
  ].slice(0, 50);
  memoryState.notifications = updated;
  await upstashSetJson('devtube:notifications', updated, 0, env);
  flushToDiskIfEnabled();
  return updated;
}

// 4. Cross-Device Sync Profiles (sync:<code>)
export async function setSyncProfile(code, snapshot, env = process.env) {
  hydrateFromDiskIfEnabled();
  const normalized = String(code || '').trim().toUpperCase();
  memoryState.sync.set(normalized, snapshot);
  const storedUpstash = await upstashSetJson(`devtube:sync:${normalized}`, snapshot, TTL_30_DAYS_SEC, env);
  flushToDiskIfEnabled();
  return {
    storage: storedUpstash ? 'upstash' : isDiskStoreDisabled(env) ? 'memory' : 'memory+tmpdir',
  };
}

export async function getSyncProfile(code, env = process.env) {
  hydrateFromDiskIfEnabled();
  const normalized = String(code || '').trim().toUpperCase();
  if (!normalized) return null;
  const remote = await upstashGetJson(`devtube:sync:${normalized}`, env);
  if (remote !== null) {
    memoryState.sync.set(normalized, remote);
    return remote;
  }
  return memoryState.sync.has(normalized) ? memoryState.sync.get(normalized) : null;
}

// 5. Co-Watch Rooms (room:<roomId>)
export async function getRoomState(roomId, env = process.env) {
  hydrateFromDiskIfEnabled();
  const id = String(roomId || '').trim();
  if (!id) return null;
  const remote = await upstashGetJson(`devtube:room:${id}`, env);
  if (remote !== null) {
    memoryState.rooms.set(id, remote);
    return remote;
  }
  return memoryState.rooms.get(id) || null;
}

export async function setRoomState(roomId, state, env = process.env) {
  hydrateFromDiskIfEnabled();
  const id = String(roomId || '').trim();
  memoryState.rooms.set(id, state);
  await upstashSetJson(`devtube:room:${id}`, state, TTL_1_DAY_SEC, env);
  flushToDiskIfEnabled();
  return state;
}

// 6. Social Q&A Comments (comments:<videoId>)
export async function getVideoComments(videoId, env = process.env) {
  hydrateFromDiskIfEnabled();
  const vid = String(videoId || '').trim();
  if (!vid) return [];
  const remote = await upstashGetJson(`devtube:comments:${vid}`, env);
  if (Array.isArray(remote)) {
    memoryState.comments.set(vid, remote);
    return remote;
  }
  return memoryState.comments.get(vid) || [];
}

export async function addVideoComment(videoId, comment, env = process.env) {
  hydrateFromDiskIfEnabled();
  const vid = String(videoId || '').trim();
  const cur = await getVideoComments(vid, env);
  const updated = [comment, ...cur.filter((c) => c.id !== comment.id)].slice(0, 80);
  memoryState.comments.set(vid, updated);
  await upstashSetJson(`devtube:comments:${vid}`, updated, 0, env);
  flushToDiskIfEnabled();
  return updated;
}

// 7. Push Targets: FCM Tokens (`fcm_<sha256Hex>`) & Web Push Subscriptions (`sub_<sha256Hex>`)
export async function registerFcmToken({ token, deviceId = '', platform = 'android' }, env = process.env) {
  hydrateFromDiskIfEnabled();
  const digest = await sha256Hex(token);
  const storageKey = `fcm_${digest}`;
  const entry = {
    key: storageKey,
    token,
    deviceId: String(deviceId || ''),
    platform: String(platform || 'android'),
    updatedAt: Date.now(),
  };

  setBoundedMapEntry(memoryState.push_fcm, storageKey, entry, MAX_PUSH_TARGETS);
  const upstashRes = await runUpstashPipeline(
    [
      ['HSET', 'devtube:push_fcm', storageKey, JSON.stringify(entry)],
      ['SET', `devtube:${storageKey}`, JSON.stringify(entry), 'EX', String(TTL_30_DAYS_SEC)],
    ],
    env
  );

  let totalTokens = memoryState.push_fcm.size;
  if (upstashRes) {
    const countRes = await runUpstashPipeline([['HLEN', 'devtube:push_fcm']], env);
    if (typeof countRes?.[0]?.result === 'number') {
      totalTokens = countRes[0].result;
    }
  }

  flushToDiskIfEnabled();
  return {
    key: storageKey,
    storedBackend: upstashRes ? 'upstash' : 'memory',
    totalTokens,
  };
}

export async function saveWebPushSub(subscription, env = process.env) {
  hydrateFromDiskIfEnabled();
  const endpoint = String(subscription?.endpoint || '').trim();
  const digest = await sha256Hex(endpoint);
  const storageKey = `sub_${digest}`;
  const entry = {
    ...subscription,
    endpoint,
    key: storageKey,
    updatedAt: Date.now(),
  };

  setBoundedMapEntry(memoryState.push_web, storageKey, entry, MAX_PUSH_TARGETS);
  const upstashRes = await runUpstashPipeline(
    [
      ['HSET', 'devtube:push_web', storageKey, JSON.stringify(entry)],
      ['SET', `devtube:${storageKey}`, JSON.stringify(entry), 'EX', String(TTL_30_DAYS_SEC)],
    ],
    env
  );

  let totalSubscriptions = memoryState.push_web.size;
  if (upstashRes) {
    const countRes = await runUpstashPipeline([['HLEN', 'devtube:push_web']], env);
    if (typeof countRes?.[0]?.result === 'number') {
      totalSubscriptions = countRes[0].result;
    }
  }

  flushToDiskIfEnabled();
  return {
    key: storageKey,
    storedBackend: upstashRes ? 'upstash' : 'memory',
    totalSubscriptions,
  };
}

function parseHashGetAllResult(result) {
  const items = [];
  if (Array.isArray(result)) {
    for (let i = 1; i < result.length; i += 2) {
      try {
        items.push(JSON.parse(result[i]));
      } catch {}
    }
  } else if (result && typeof result === 'object') {
    for (const val of Object.values(result)) {
      try {
        items.push(typeof val === 'string' ? JSON.parse(val) : val);
      } catch {}
    }
  }
  return items;
}

export async function listPushTargets(env = process.env) {
  hydrateFromDiskIfEnabled();
  const cfg = getUpstashConfig(env);
  if (cfg) {
    const out = await runUpstashPipeline(
      [
        ['HGETALL', 'devtube:push_fcm'],
        ['HGETALL', 'devtube:push_web'],
      ],
      env
    );
    if (out) {
      const fcmTokens = parseHashGetAllResult(out[0]?.result).slice(0, MAX_PUSH_TARGETS);
      const webPushSubs = parseHashGetAllResult(out[1]?.result).slice(0, MAX_PUSH_TARGETS);
      return { fcmTokens, webPushSubs };
    }
  }

  return {
    fcmTokens: Array.from(memoryState.push_fcm.values()).slice(0, MAX_PUSH_TARGETS),
    webPushSubs: Array.from(memoryState.push_web.values()).slice(0, MAX_PUSH_TARGETS),
  };
}
