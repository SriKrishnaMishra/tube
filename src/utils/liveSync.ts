import { useState, useEffect, useCallback, useRef } from 'react';
import {
  mergeSyncedCustomVideos,
  pullCustomVideosFromServer,
  CUSTOM_VIDEOS_UPDATED_EVENT,
  getStoredCustomVideos,
} from './customVideoStorage';
import { inferTaxonomyMatch } from '../taxonomy';
import {
  publishRecommendationBatch,
  SeenEventRingBuffer,
} from '../services/realtime/recStream';

const LIVE_SYNC_SEEN_VIDEOS = new SeenEventRingBuffer(200, 'devtube_seen_live_videos_v1');

declare const __APP_BUILD_ID__: string | undefined;
declare const __APP_BUILD_TIME__: number | undefined;

export const LIVE_SITE_STORAGE_KEY = 'devtube_live_site_url';
export const STAY_OFFLINE_KEY = 'devtube_stay_offline';
export const AUTO_RELOAD_KEY = 'devtube_auto_reload';
export const MOBILE_ALERTS_KEY = 'devtube_mobile_alerts_enabled';
export const LAST_SEEN_BUILD_KEY = 'devtube_last_seen_build_id';
export const LAST_SEEN_ANNOUNCEMENT_KEY = 'devtube_last_seen_announcement_id';
export const DISMISSED_BUILD_BANNER_KEY = 'devtube_dismissed_build_banner';
export const MOBILE_ALERTS_CHANGED_EVENT = 'devtube-mobile-alerts-changed';
export const MOBILE_ALERT_DISPATCHED_EVENT = 'devtube-mobile-alert-dispatched';
export const LIVE_SYNC_STATE_EVENT = 'devtube-live-sync-state';
export const GITHUB_RAW_CONFIG_URL =
  'https://raw.githubusercontent.com/SriKrishnaMishra/tube/main/public/live-config.json';

export type LiveSyncTransportMode = 'sse' | 'polling' | 'offline';

export interface MobileAlertPayload {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'alert' | 'video';
  timestamp: number;
  url?: string;
  tag?: string;
}

export interface ReleaseAnnouncement {
  id: string;
  version?: string;
  title: string;
  message: string;
  pushedAt?: number;
}

export interface LiveVersionInfo {
  buildId: string;
  liveSig?: string;
  buildTime: number;
  sourceModifiedAt?: number;
  announcement?: ReleaseAnnouncement;
}

export interface CloudflareStatusInfo {
  tunnelUrl?: string | null;
  productionUrl?: string | null;
  localWifiUrl?: string | null;
  active?: boolean;
  tunnelExeExists?: boolean;
}

export interface ApiLiveEvent {
  id: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  summary: string;
  timestamp: number;
  isMutation?: boolean;
}

export function getCurrentBuildId(): string {
  try {
    return typeof __APP_BUILD_ID__ !== 'undefined' && __APP_BUILD_ID__ ? __APP_BUILD_ID__ : 'dev';
  } catch {
    return 'dev';
  }
}

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function') {
    return Boolean(cap.isNativePlatform());
  }
  return (
    window.location.protocol === 'capacitor:' ||
    (window.location.hostname === 'localhost' &&
      !window.location.port &&
      /Android/i.test(navigator.userAgent))
  );
}

export function isHostedEdgeHostname(hostname: string): boolean {
  if (typeof hostname !== 'string') return false;
  const host = hostname.trim().toLowerCase();
  if (!host) return false;
  return (
    host.endsWith('.workers.dev') ||
    host.endsWith('.pages.dev') ||
    host.endsWith('.trycloudflare.com') ||
    host.endsWith('.netlify.app') ||
    host.endsWith('.vercel.app')
  );
}

export function isCloudflareEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  return isHostedEdgeHostname(window.location.hostname);
}

export function getSavedLiveSiteUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (localStorage.getItem(LIVE_SITE_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setSavedLiveSiteUrl(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = url.trim().replace(/\/+$/, '');
    if (clean) {
      localStorage.setItem(LIVE_SITE_STORAGE_KEY, clean);
      localStorage.removeItem(STAY_OFFLINE_KEY);
    } else {
      localStorage.removeItem(LIVE_SITE_STORAGE_KEY);
    }
  } catch (err) {
    console.warn('[liveSync] Failed to store live site URL:', err);
  }
}

export function getAutoReloadEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const val = localStorage.getItem(AUTO_RELOAD_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setAutoReloadEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(AUTO_RELOAD_KEY, enabled ? 'true' : 'false');
  } catch {}
}

let currentTransportMode: LiveSyncTransportMode = 'polling';

export function getLiveSyncTransportMode(): LiveSyncTransportMode {
  return currentTransportMode;
}

function publishTransportMode(mode: LiveSyncTransportMode): void {
  if (currentTransportMode === mode) return;
  currentTransportMode = mode;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LIVE_SYNC_STATE_EVENT, { detail: { transportMode: mode } }));
  }
}

export function resolveSyncApiUrl(path: string): string {
  if (typeof window === 'undefined') return path;
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (isCapacitorNative()) {
    const saved = getSavedLiveSiteUrl();
    let stayOffline = false;
    try {
      stayOffline = localStorage.getItem(STAY_OFFLINE_KEY) === '1';
    } catch {}
    if (saved && !stayOffline && /^https?:\/\//i.test(saved) && window.location.origin !== saved) {
      return `${saved}${normalized}`;
    }
  }
  return normalized;
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export function getMobileAlertsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = localStorage.getItem(MOBILE_ALERTS_KEY);
    // Default ON so mobile browser, PWA & Android APK receive release updates unless explicitly paused
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

async function postMessageToServiceWorker(
  message: Record<string, unknown>
): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    let reg = await navigator.serviceWorker.getRegistration();
    if (!reg) {
      reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 900)),
      ]);
    }
    const target = reg?.active || navigator.serviceWorker.controller;
    target?.postMessage(message);
    return reg || null;
  } catch {
    return null;
  }
}

export function setMobileAlertsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(MOBILE_ALERTS_KEY, enabled ? 'true' : 'false');
  } catch {}
  window.dispatchEvent(new CustomEvent(MOBILE_ALERTS_CHANGED_EVENT, { detail: { enabled } }));
  void postMessageToServiceWorker({
    type: 'MOBILE_ALERTS_PREF',
    enabled,
    timestamp: Date.now(),
  });
}

export async function requestMobileAlertPermission(): Promise<{
  enabled: boolean;
  permission: NotificationPermission | 'unsupported';
  note?: string;
}> {
  if (typeof window === 'undefined') {
    return { enabled: false, permission: 'unsupported' };
  }

  if (!('Notification' in window)) {
    setMobileAlertsEnabled(true);
    return {
      enabled: true,
      permission: 'unsupported',
      note: 'Foreground & Service Worker alerts enabled (OS push API unavailable in this WebView).',
    };
  }

  let perm: NotificationPermission = Notification.permission;
  if (perm === 'default') {
    try {
      perm = await Notification.requestPermission();
    } catch {
      perm = 'denied';
    }
  }

  if (perm === 'granted') {
    setMobileAlertsEnabled(true);
    return { enabled: true, permission: 'granted' };
  }

  setMobileAlertsEnabled(false);
  return {
    enabled: false,
    permission: perm,
    note: 'Notifications are blocked in browser settings.',
  };
}

const recentMobileAlertIds = new Map<string, number>();

export async function dispatchMobileAlert(input: {
  id?: string;
  title: string;
  message: string;
  type?: MobileAlertPayload['type'];
  url?: string;
  tag?: string;
  force?: boolean;
}): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!input.force && !getMobileAlertsEnabled()) return false;

  const now = Date.now();
  const alertId = input.id || input.tag || `${input.title}:${input.message}`;
  const prevAt = recentMobileAlertIds.get(alertId);
  if (!input.force && prevAt !== undefined && now - prevAt < 60_000) {
    return false;
  }

  recentMobileAlertIds.set(alertId, now);
  if (recentMobileAlertIds.size > 80) {
    for (const [k, ts] of recentMobileAlertIds.entries()) {
      if (now - ts > 300_000 || recentMobileAlertIds.size > 60) {
        recentMobileAlertIds.delete(k);
      }
    }
  }

  const payload: MobileAlertPayload = {
    id: alertId,
    title: input.title,
    message: input.message,
    type: input.type || 'info',
    timestamp: now,
    url: input.url,
    tag: input.tag,
  };

  window.dispatchEvent(new CustomEvent(MOBILE_ALERT_DISPATCHED_EVENT, { detail: payload }));

  const reg = await postMessageToServiceWorker({
    type: 'MOBILE_NOTIFICATION',
    payload,
  });

  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(payload.title, {
          body: payload.message,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: payload.tag || payload.id,
          data: { url: payload.url || '/', timestamp: now },
        });
        return true;
      }
      new Notification(payload.title, {
        body: payload.message,
        icon: '/icon-192.png',
        tag: payload.tag || payload.id,
      });
      return true;
    } catch (err) {
      console.warn('[liveSync] Mobile notification fallback note:', err);
    }
  }

  return true;
}

/**
 * Clears Service Worker & browser caches and reloads cleanly so Cloudflare/APK immediately shows latest UI.
 */
export async function performCleanReload(): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        reg.active?.postMessage({ type: 'CLEAR_CACHE' });
        await reg.update().catch(() => {});
      }
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch (err) {
    console.warn('[liveSync] Cache clear note:', err);
  }

  window.location.reload();
}

/**
 * Fetches latest live config (production Cloudflare URL / tunnel URL) from local endpoint or GitHub raw.
 */
export async function fetchLiveConfigRemote(): Promise<{
  productionUrl?: string | null;
  tunnelUrl?: string | null;
  updatedAt?: number;
} | null> {
  const candidates = [`/live-config.json?t=${Date.now()}`, `${GITHUB_RAW_CONFIG_URL}?t=${Date.now()}`];
  for (const url of candidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2200);
      const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        if (data && (data.productionUrl || data.tunnelUrl)) {
          return data;
        }
      }
    } catch {
      // Try next
    }
  }
  return null;
}

export function useLiveSync() {
  const [isConnected, setIsConnected] = useState(false);
  const [transportMode, setTransportModeState] = useState<LiveSyncTransportMode>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'polling'
  );
  const [autoReload, setAutoReloadState] = useState<boolean>(() => getAutoReloadEnabled());
  const [mobileAlertsEnabled, setMobileAlertsState] = useState<boolean>(() => getMobileAlertsEnabled());
  const [savedLiveUrl, setSavedLiveUrlState] = useState<string>(() => getSavedLiveSiteUrl());
  const [cloudflareStatus, setCloudflareStatus] = useState<CloudflareStatusInfo>({});
  const [updateBanner, setUpdateBanner] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<number>(Date.now());
  const [isReloadingCloudflare, setIsReloadingCloudflare] = useState(false);
  const [apiEvents, setApiEvents] = useState<ApiLiveEvent[]>([]);

  const initialSigRef = useRef<string | null>(null);
  const isReloadingRef = useRef(false);
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const eventsBaselineReadyRef = useRef(false);
  const lastEventsServerTimeRef = useRef<number>(0);
  const lastEventsBuildIdRef = useRef<string | null>(null);
  const videosBaselineReadyRef = useRef(false);
  const lastForegroundSyncRef = useRef(0);
  const lastActivityAtRef = useRef(Date.now());
  const sseOpenRef = useRef(false);
  const sseSupportedRef = useRef<boolean | null>(null);
  const sseConnectedAtRef = useRef(0);

  const setTransportMode = useCallback((mode: LiveSyncTransportMode) => {
    setTransportModeState(mode);
    publishTransportMode(mode);
  }, []);

  const toggleAutoReload = useCallback((val: boolean) => {
    setAutoReloadEnabled(val);
    setAutoReloadState(val);
  }, []);

  const toggleMobileAlerts = useCallback(async (val?: boolean): Promise<boolean> => {
    const next = typeof val === 'boolean' ? val : !getMobileAlertsEnabled();
    if (!next) {
      setMobileAlertsEnabled(false);
      setMobileAlertsState(false);
      return false;
    }
    const res = await requestMobileAlertPermission();
    setMobileAlertsState(res.enabled);
    if (res.enabled) {
      void dispatchMobileAlert({
        id: `mobile-alerts-on-${Date.now()}`,
        title: '📱 Mobile Alerts Enabled',
        message: 'Real-time API changes, synced videos, and site updates will alert this device.',
        type: 'success',
        tag: 'devtube-mobile-alerts',
        force: true,
      });
    }
    return res.enabled;
  }, []);

  const sendTestMobileAlert = useCallback(async (): Promise<boolean> => {
    return dispatchMobileAlert({
      id: `mobile-test-${Date.now()}`,
      title: '⚡ DevTube Live Mobile Alert',
      message: 'Real-time phone, PWA & Service Worker alert pipeline is active.',
      type: 'success',
      tag: 'devtube-mobile-test',
      force: true,
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onAlertsChanged = (evt: Event) => {
      const detail = (evt as CustomEvent<{ enabled?: boolean }>).detail;
      if (typeof detail?.enabled === 'boolean') {
        setMobileAlertsState(detail.enabled);
      } else {
        setMobileAlertsState(getMobileAlertsEnabled());
      }
    };
    window.addEventListener(MOBILE_ALERTS_CHANGED_EVENT, onAlertsChanged);
    return () => window.removeEventListener(MOBILE_ALERTS_CHANGED_EVENT, onAlertsChanged);
  }, []);

  const updateSavedLiveUrl = useCallback(async (url: string) => {
    const clean = url.trim().replace(/\/+$/, '');
    setSavedLiveSiteUrl(clean);
    setSavedLiveUrlState(clean);

    // Save on backend too so QR codes & new devices pick up the permanent Cloudflare URL
    try {
      await fetch(resolveSyncApiUrl('/api/cloudflare/config'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productionUrl: clean }),
      });
    } catch {
      // Ignore if running statically
    }
  }, []);

  // Fetch network + Cloudflare status on mount
  const refreshStatus = useCallback(async () => {
    let tunnelUrl: string | null = null;
    let productionUrl: string | null = null;
    let localWifiUrl: string | null = null;
    let tunnelExeExists = false;

    try {
      const res = await fetch(resolveSyncApiUrl('/api/network-info'), { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        tunnelUrl = data.cloudflareUrl || null;
        productionUrl = data.productionUrl || null;
        localWifiUrl = data.localWifiUrl || null;
      }
    } catch {}

    try {
      const res = await fetch(resolveSyncApiUrl('/api/cloudflare/status'), { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        tunnelUrl = data.tunnelUrl || tunnelUrl;
        productionUrl = data.productionUrl || productionUrl;
        tunnelExeExists = Boolean(data.tunnelExeExists);
      }
    } catch {}

    if (!productionUrl && !tunnelUrl) {
      const remoteCfg = await fetchLiveConfigRemote();
      if (remoteCfg) {
        productionUrl = remoteCfg.productionUrl || null;
        tunnelUrl = remoteCfg.tunnelUrl || null;
      }
    }

    const hostedEdge = isCloudflareEnvironment();
    if (hostedEdge && !productionUrl && typeof window !== 'undefined') {
      productionUrl = window.location.origin;
    }

    setCloudflareStatus({
      tunnelUrl,
      productionUrl,
      localWifiUrl,
      tunnelExeExists,
      active: Boolean(tunnelUrl || productionUrl || hostedEdge),
    });

    if (productionUrl && !getSavedLiveSiteUrl()) {
      setSavedLiveSiteUrl(productionUrl);
      setSavedLiveUrlState(productionUrl);
    }
  }, []);

  // Check for build/source updates & release announcements across cold-launch, resume, and live polling
  const checkForUpdates = useCallback(async (forceManual = false) => {
    const endpoints = [
      resolveSyncApiUrl(`/api/version?t=${Date.now()}`),
      resolveSyncApiUrl(`/version.json?t=${Date.now()}`),
    ];
    for (const ep of endpoints) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2200);
        const res = await fetch(ep, { cache: 'no-store', signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok) continue;

        const data: LiveVersionInfo = await res.json();
        const sig = data.liveSig || data.buildId;
        if (!sig) continue;

        const prevSeenBuild = (() => {
          try {
            return localStorage.getItem(LAST_SEEN_BUILD_KEY);
          } catch {
            return null;
          }
        })();
        const prevSeenAnnId = (() => {
          try {
            return localStorage.getItem(LAST_SEEN_ANNOUNCEMENT_KEY);
          } catch {
            return null;
          }
        })();

        try {
          localStorage.setItem(LAST_SEEN_BUILD_KEY, sig);
        } catch {}

        // Fire release announcement notification once per release ID unless user suppressed this build
        const ann = data.announcement;
        const dismissedBanner = (() => {
          try {
            return localStorage.getItem(DISMISSED_BUILD_BANNER_KEY);
          } catch {
            return null;
          }
        })();
        if (ann?.id && ann.id !== prevSeenAnnId && dismissedBanner !== ann.id && dismissedBanner !== sig) {
          try {
            localStorage.setItem(LAST_SEEN_ANNOUNCEMENT_KEY, ann.id);
          } catch {}
          setUpdateBanner(ann.title);
          void dispatchMobileAlert({
            id: ann.id,
            title: ann.title,
            message: ann.message,
            type: 'success',
            tag: `devtube-release-${ann.id}`,
            force: false,
          });
        } else if (
          prevSeenBuild &&
          prevSeenBuild !== sig &&
          initialSigRef.current === null &&
          dismissedBanner !== sig
        ) {
          setUpdateBanner('New DevTube build synced cleanly');
        }

        if (initialSigRef.current === null) {
          initialSigRef.current = sig;
          setLastSyncAt(Date.now());
          return false;
        }

        if (sig !== initialSigRef.current) {
          setUpdateBanner(ann?.title ? `⚡ ${ann.title} — reloading cleanly...` : '⚡ New website update detected — reloading cleanly...');
          void dispatchMobileAlert({
            id: `build-${sig}`,
            title: ann?.title || '⚡ New Website Update Ready',
            message: ann?.message || 'Detected a newer DevTube build — syncing cleanly now.',
            type: 'success',
            tag: 'devtube-site-update',
            force: true,
          });
          if ((getAutoReloadEnabled() || forceManual) && !isReloadingRef.current) {
            isReloadingRef.current = true;
            setTimeout(() => {
              performCleanReload();
            }, 900);
          }
          return true;
        }
        setLastSyncAt(Date.now());
        return false;
      } catch {
        // Try next endpoint
      }
    }
    return false;
  }, []);

  const syncCustomVideosWithAlert = useCallback(async () => {
    const beforeIds = new Set(getStoredCustomVideos().map((v) => v.videoId));
    await pullCustomVideosFromServer();
    const after = getStoredCustomVideos();

    if (!videosBaselineReadyRef.current) {
      videosBaselineReadyRef.current = true;
      return;
    }

    const newlySynced = after.filter((v) => v.videoId && !beforeIds.has(v.videoId));
    if (newlySynced.length > 0) {
      const latest = newlySynced[0];
      lastActivityAtRef.current = Date.now();
      setLastSyncAt(Date.now());
      void dispatchMobileAlert({
        id: `video-${latest.videoId}`,
        title: newlySynced.length > 1 ? `🎬 ${newlySynced.length} New Videos Synced` : '🎬 New Video Synced',
        message: latest.title
          ? `${latest.title}${latest.channel ? ` • ${latest.channel}` : ''}`
          : `Video ${latest.videoId} synced to this device.`,
        type: 'video',
        url: `/?v=${encodeURIComponent(latest.videoId)}`,
        tag: `devtube-video-${latest.videoId}`,
      });
    }
  }, []);

  const refreshApiEvents = useCallback(async () => {
    try {
      const since = lastEventsServerTimeRef.current;
      const res = await fetch(resolveSyncApiUrl(`/api/events/recent?limit=15&since=${since}`), {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json();

      const wasBaselineReady = eventsBaselineReadyRef.current;

      if (Array.isArray(data?.events)) {
        const incoming: ApiLiveEvent[] = data.events;
        if (since > 0) {
          setApiEvents((prev) => {
            const merged = new Map<string, ApiLiveEvent>();
            for (const evt of incoming) {
              if (evt?.id) merged.set(evt.id, evt);
            }
            for (const evt of prev) {
              if (evt?.id && !merged.has(evt.id)) merged.set(evt.id, evt);
            }
            return Array.from(merged.values())
              .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
              .slice(0, 30);
          });
        } else {
          setApiEvents(incoming);
        }

        if (!wasBaselineReady) {
          eventsBaselineReadyRef.current = true;
          for (const evt of incoming) {
            if (evt?.id) seenEventIdsRef.current.add(evt.id);
          }
        } else {
          const freshMutations = incoming.filter(
            (evt) =>
              evt?.id &&
              !seenEventIdsRef.current.has(evt.id) &&
              (evt.isMutation || evt.method === 'WATCH')
          );
          for (const evt of incoming) {
            if (evt?.id) seenEventIdsRef.current.add(evt.id);
          }
          if (seenEventIdsRef.current.size > 200) {
            const recentIds = incoming.map((e) => e.id).filter(Boolean);
            seenEventIdsRef.current = new Set(recentIds);
          }
          if (freshMutations.length > 0) {
            lastActivityAtRef.current = Date.now();
            setLastSyncAt(Date.now());
          }
        }
      }

      if (Array.isArray(data?.notifications)) {
        for (const notif of data.notifications) {
          const notifId = typeof notif?.id === 'string' ? notif.id.trim() : '';
          if (!notifId || seenNotificationIdsRef.current.has(notifId)) continue;
          seenNotificationIdsRef.current.add(notifId);
          if (seenNotificationIdsRef.current.size > 200) {
            const oldest = seenNotificationIdsRef.current.values().next().value;
            if (oldest) seenNotificationIdsRef.current.delete(oldest);
          }
          const isRecentOnColdStart =
            !notif.timestamp || Date.now() - Number(notif.timestamp) < 120_000;
          if (wasBaselineReady || isRecentOnColdStart) {
            lastActivityAtRef.current = Date.now();
            setLastSyncAt(Date.now());
            void dispatchMobileAlert({
              id: notifId,
              title: typeof notif.title === 'string' && notif.title ? notif.title : 'DevTube Alert',
              message: typeof notif.message === 'string' ? notif.message : '',
              type: notif.type || 'info',
              url: typeof notif.url === 'string' ? notif.url : undefined,
              tag: notifId,
            });
          }
        }
      }

      if (typeof data?.serverTime === 'number' && data.serverTime > lastEventsServerTimeRef.current) {
        lastEventsServerTimeRef.current = data.serverTime;
      }

      const remoteBuild =
        typeof data?.liveSig === 'string' && data.liveSig.trim()
          ? data.liveSig.trim()
          : typeof data?.buildId === 'string' && data.buildId.trim()
          ? data.buildId.trim()
          : null;
      if (remoteBuild) {
        if (lastEventsBuildIdRef.current !== null && lastEventsBuildIdRef.current !== remoteBuild) {
          void checkForUpdates(false);
        }
        lastEventsBuildIdRef.current = remoteBuild;
      }
    } catch {}
  }, [checkForUpdates]);

  // Handle ?sync_url= pairing query param automatically
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const pairUrl = params.get('sync_url');
    if (pairUrl && /^https?:\/\//i.test(pairUrl.trim())) {
      const clean = pairUrl.trim().replace(/\/+$/, '');
      setSavedLiveSiteUrl(clean);
      setSavedLiveUrlState(clean);
      params.delete('sync_url');
      const remaining = params.toString();
      const nextUrl = window.location.pathname + (remaining ? `?${remaining}` : '');
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  // Connect to SSE Live Sync Stream, adaptive polling fallback, foreground recovery & SW messages
  useEffect(() => {
    refreshStatus();
    refreshApiEvents();
    syncCustomVideosWithAlert();
    checkForUpdates(false);

    const streamUrl =
      (import.meta as any).env?.VITE_CLOUDFLARE_LIVE_SYNC_URL ||
      resolveSyncApiUrl('/api/live-sync/stream');
    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let coalesceTimer: ReturnType<typeof setTimeout> | null = null;
    let pendingApiEvents: ApiLiveEvent[] = [];
    let lastSeenEventId = '';
    let capHandle: { remove: () => Promise<void> } | null = null;
    let sseRetries = 0;
    let isDisposed = false;

    const flushCoalescedEvents = () => {
      coalesceTimer = null;
      if (pendingApiEvents.length === 0) return;
      const batch = pendingApiEvents;
      pendingApiEvents = [];
      setApiEvents((prev) => {
        const mergedMap = new Map<string, ApiLiveEvent>();
        for (const ev of batch) mergedMap.set(ev.id, ev);
        for (const ev of prev) {
          if (!mergedMap.has(ev.id)) mergedMap.set(ev.id, ev);
        }
        return Array.from(mergedMap.values())
          .sort((a, b) => b.timestamp - a.timestamp)
          .slice(0, 30);
      });
    };

    const enqueueCoalescedApiEvent = (apiEvt: ApiLiveEvent) => {
      if (!apiEvt?.id || seenEventIdsRef.current.has(apiEvt.id)) return;
      seenEventIdsRef.current.add(apiEvt.id);
      if (seenEventIdsRef.current.size > 500) {
        const firstKey = seenEventIdsRef.current.values().next().value;
        if (firstKey) seenEventIdsRef.current.delete(firstKey);
      }
      lastSeenEventId = apiEvt.id;
      pendingApiEvents.push(apiEvt);
      lastActivityAtRef.current = Date.now();
      setLastSyncAt(Date.now());
      if (!coalesceTimer) {
        coalesceTimer = setTimeout(flushCoalescedEvents, 150);
      }
    };

    const getAdaptivePollIntervalMs = (): number => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return 30000;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return 30000;
      }
      if (sseOpenRef.current) {
        return 20000;
      }
      const recentlyActive = Date.now() - lastActivityAtRef.current < 60_000;
      return recentlyActive ? 7000 : 14000;
    };

    const scheduleNextPoll = () => {
      if (isDisposed) return;
      if (pollTimer) clearTimeout(pollTimer);
      pollTimer = setTimeout(async () => {
        if (isDisposed) return;
        const isVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
        const isOnline = typeof navigator === 'undefined' || navigator.onLine;
        if (isVisible && isOnline) {
          await checkForUpdates(false);
          if (!sseOpenRef.current) {
            await Promise.all([refreshApiEvents(), syncCustomVideosWithAlert()]);
          }
        }
        scheduleNextPoll();
      }, getAdaptivePollIntervalMs());
    };

    const connectSse = async () => {
      if (isDisposed) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        sseOpenRef.current = false;
        setIsConnected(false);
        setTransportMode('offline');
        return;
      }

      // Check /api/health to detect serverless hosts (e.g. Netlify) cleanly without reconnect storms
      if (!((import.meta as any).env?.VITE_CLOUDFLARE_LIVE_SYNC_URL)) {
        try {
          const hRes = await fetch(resolveSyncApiUrl('/api/health'), { cache: 'no-store' });
          if (hRes.ok) {
            const hData = await hRes.json();
            const healthBuild =
              typeof hData?.liveSig === 'string' && hData.liveSig.trim()
                ? hData.liveSig.trim()
                : typeof hData?.buildId === 'string' && hData.buildId.trim()
                ? hData.buildId.trim()
                : null;
            if (healthBuild && lastEventsBuildIdRef.current && healthBuild !== lastEventsBuildIdRef.current) {
              void checkForUpdates(false);
            }
            if (healthBuild) {
              lastEventsBuildIdRef.current = healthBuild;
            }
            if (hData && hData.sseSupported === false) {
              sseSupportedRef.current = false;
              sseOpenRef.current = false;
              setTransportMode('polling');
              setIsConnected(true);
              return;
            }
            sseSupportedRef.current = true;
          }
        } catch {}
      }

      if (es) {
        es.close();
        es = null;
      }

      try {
        const sep = streamUrl.includes('?') ? '&' : '?';
        const effectiveStreamUrl = lastSeenEventId
          ? `${streamUrl}${sep}lastEventId=${encodeURIComponent(lastSeenEventId)}`
          : streamUrl;
        es = new EventSource(effectiveStreamUrl);

        es.onopen = () => {
          sseRetries = 0;
          sseOpenRef.current = true;
          sseConnectedAtRef.current = Date.now();
          setTransportMode('sse');
          setIsConnected(true);
        };

        es.addEventListener('connected', (evt: MessageEvent) => {
          sseOpenRef.current = true;
          sseConnectedAtRef.current = Date.now();
          setIsConnected(true);
          try {
            const payload = JSON.parse(evt.data);
            if (payload?.version?.liveSig && initialSigRef.current === null) {
              initialSigRef.current = payload.version.liveSig;
            }
            if (
              payload?.serverless === true ||
              payload?.mode === 'snapshot' ||
              payload?.mode === 'lightweight-sse'
            ) {
              sseSupportedRef.current = false;
              sseOpenRef.current = false;
              es?.close();
              es = null;
              setTransportMode('polling');
              setIsConnected(true);
              scheduleNextPoll();
            }
          } catch {}
        });

        es.addEventListener('notification', (evt: MessageEvent) => {
          try {
            const notif = JSON.parse(evt.data);
            const notifId = typeof notif?.id === 'string' ? notif.id.trim() : '';
            if (notifId && seenNotificationIdsRef.current.has(notifId)) return;
            if (notifId) {
              seenNotificationIdsRef.current.add(notifId);
              if (seenNotificationIdsRef.current.size > 200) {
                const oldest = seenNotificationIdsRef.current.values().next().value;
                if (oldest) seenNotificationIdsRef.current.delete(oldest);
              }
            }
            lastActivityAtRef.current = Date.now();
            setLastSyncAt(Date.now());
            void dispatchMobileAlert({
              id: notifId || `notif-${Date.now()}`,
              title: typeof notif?.title === 'string' && notif.title ? notif.title : 'DevTube Alert',
              message: typeof notif?.message === 'string' ? notif.message : '',
              type: notif?.type || 'info',
              url: typeof notif?.url === 'string' ? notif.url : undefined,
              tag: notifId || undefined,
            });
          } catch {}
        });

        es.addEventListener('room_sync', (evt: MessageEvent) => {
          try {
            const payload = JSON.parse(evt.data);
            lastActivityAtRef.current = Date.now();
            setLastSyncAt(Date.now());
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('devtube-room-sync', { detail: payload }));
            }
          } catch {}
        });

        es.addEventListener('reload', () => {
          setUpdateBanner('⚡ Live update pushed from host — reloading now...');
          void dispatchMobileAlert({
            id: `reload-${Date.now()}`,
            title: '⚡ Live Update Pushed',
            message: 'Host triggered a real-time website & APK refresh.',
            type: 'success',
            tag: 'devtube-site-update',
          });
          if (getAutoReloadEnabled() && !isReloadingRef.current) {
            isReloadingRef.current = true;
            setTimeout(() => {
              performCleanReload();
            }, 850);
          }
        });

        es.addEventListener('video_added', (evt: MessageEvent) => {
          try {
            const vid = JSON.parse(evt.data);
            if (vid?.videoId) {
              const inferred = inferTaxonomyMatch(
                String(vid.title || ''),
                String(vid.channel || ''),
                Array.isArray(vid.tags) ? vid.tags : []
              );
              const enriched = {
                ...vid,
                domain: vid.domain || inferred.domainName,
                category:
                  !vid.category || vid.category === vid.domain
                    ? inferred.categoryName
                    : vid.category,
                subcategoryId:
                  vid.subcategoryId && vid.subcategoryId > 1
                    ? vid.subcategoryId
                    : inferred.subcategoryId,
              };
              mergeSyncedCustomVideos([enriched]);
              publishRecommendationBatch([enriched], { source: 'sse' });
              lastActivityAtRef.current = Date.now();
              setLastSyncAt(Date.now());
              const dedupeKey = `video-${enriched.videoId}`;
              if (LIVE_SYNC_SEEN_VIDEOS.markIfNew(dedupeKey)) {
                void dispatchMobileAlert({
                  id: dedupeKey,
                  title: enriched.channel ? `New Video from ${enriched.channel}` : 'New Video Synced',
                  message: enriched.title
                    ? `${enriched.title} • ${enriched.category}`
                    : `Video ${enriched.videoId} added to your library.`,
                  type: 'video',
                  url: `/?v=${encodeURIComponent(enriched.videoId)}`,
                  tag: `devtube-video-${enriched.videoId}`,
                });
              }
            }
          } catch {}
        });

        es.addEventListener('recommendations_updated', (evt: MessageEvent) => {
          try {
            const payload = JSON.parse(evt.data);
            const candidates = Array.isArray(payload?.items)
              ? payload.items
              : Array.isArray(payload?.uploads)
              ? payload.uploads
              : [];
            if (candidates.length > 0) {
              publishRecommendationBatch(candidates, {
                source: 'sse',
                eventId: payload?.eventId,
                publishedAt: payload?.publishedAt,
                etag: payload?.etag,
              });
              lastActivityAtRef.current = Date.now();
              setLastSyncAt(Date.now());
            }
          } catch {}
        });

        es.addEventListener('video_removed', (evt: MessageEvent) => {
          try {
            const payload = JSON.parse(evt.data);
            if (payload?.videoId) {
              const filtered = getStoredCustomVideos().filter(
                (r) => r.videoId !== payload.videoId && r.id !== payload.videoId
              );
              localStorage.setItem('devtube-custom-videos', JSON.stringify(filtered));
              localStorage.setItem('tracked-custom-videos', JSON.stringify(filtered));
              window.dispatchEvent(new CustomEvent(CUSTOM_VIDEOS_UPDATED_EVENT));
            }
          } catch {}
        });

        es.addEventListener('cloudflare', (evt: MessageEvent) => {
          try {
            const payload = JSON.parse(evt.data);
            setCloudflareStatus((prev) => ({
              ...prev,
              tunnelUrl: payload.tunnelUrl ?? prev.tunnelUrl,
              productionUrl: payload.productionUrl ?? prev.productionUrl,
              active: true,
            }));
          } catch {}
        });

        es.addEventListener('api_event', (evt: MessageEvent) => {
          try {
            const apiEvt: ApiLiveEvent = JSON.parse(evt.data);
            if (apiEvt?.id) {
              enqueueCoalescedApiEvent(apiEvt);
            }
          } catch {}
        });

        es.addEventListener('ping', () => {
          sseOpenRef.current = true;
          setIsConnected(true);
        });

        es.onerror = () => {
          const wasShortLivedServerless =
            sseSupportedRef.current === false ||
            (sseConnectedAtRef.current > 0 && Date.now() - sseConnectedAtRef.current < 4500);
          sseOpenRef.current = false;
          es?.close();
          es = null;

          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setIsConnected(false);
            setTransportMode('offline');
            return;
          }

          if (wasShortLivedServerless) {
            sseSupportedRef.current = false;
            setTransportMode('polling');
            setIsConnected(true);
            scheduleNextPoll();
            return;
          }

          setTransportMode('polling');
          setIsConnected(true);
          scheduleNextPoll();

          if (!isDisposed && sseRetries < 3) {
            sseRetries += 1;
            const delay = sseRetries === 1 ? 5000 : sseRetries === 2 ? 15000 : 35000;
            if (retryTimer) clearTimeout(retryTimer);
            retryTimer = setTimeout(() => {
              if (!isDisposed && (typeof document === 'undefined' || document.visibilityState === 'visible')) {
                void connectSse();
              }
            }, delay);
          }
        };
      } catch {
        sseOpenRef.current = false;
        setTransportMode(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'polling');
        setIsConnected(typeof navigator === 'undefined' || navigator.onLine);
        if (!isDisposed && sseRetries < 3) {
          sseRetries += 1;
          if (retryTimer) clearTimeout(retryTimer);
          retryTimer = setTimeout(() => {
            void connectSse();
          }, 10000);
        }
      }
    };

    void connectSse();
    scheduleNextPoll();

    const triggerForegroundSync = (reason: string) => {
      if (isDisposed) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsConnected(false);
        setTransportMode('offline');
        return;
      }
      const now = Date.now();
      if (reason !== 'online' && now - lastForegroundSyncRef.current < 1200) {
        return;
      }
      lastForegroundSyncRef.current = now;
      lastActivityAtRef.current = now;

      if (sseSupportedRef.current === false) {
        setTransportMode('polling');
        setIsConnected(true);
      }

      void Promise.all([
        checkForUpdates(false),
        refreshApiEvents(),
        syncCustomVideosWithAlert(),
        refreshStatus(),
      ]);

      if (!sseOpenRef.current && sseSupportedRef.current !== false) {
        sseRetries = 0;
        if (retryTimer) {
          clearTimeout(retryTimer);
          retryTimer = null;
        }
        void connectSse();
      }
      scheduleNextPoll();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        // Free radio & battery immediately when backgrounded/locked (no background SSE reconnect storm)
        sseOpenRef.current = false;
        if (es) {
          es.close();
          es = null;
        }
        if (retryTimer) {
          clearTimeout(retryTimer);
          retryTimer = null;
        }
      } else if (document.visibilityState === 'visible') {
        triggerForegroundSync('visibilitychange');
      }
    };

    const onNativeDeltaEvent = (evt: Event) => {
      const detail = (evt as CustomEvent<{ type?: string; roomId?: string; eventId?: string }>).detail;
      if (!detail || (detail.eventId && seenEventIdsRef.current.has(detail.eventId))) return;
      if (detail.eventId) seenEventIdsRef.current.add(detail.eventId);
      if (detail.type === 'CATALOG_DELTA') {
        void Promise.all([syncCustomVideosWithAlert(), refreshApiEvents()]);
      }
    };
    window.addEventListener('devtube-native-delta', onNativeDeltaEvent);

    const onWindowFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        triggerForegroundSync('focus');
      }
    };

    const onPageShow = () => {
      triggerForegroundSync('pageshow');
    };

    const onOnline = () => {
      triggerForegroundSync('online');
    };

    const onOffline = () => {
      sseOpenRef.current = false;
      es?.close();
      es = null;
      setIsConnected(false);
      setTransportMode('offline');
    };

    const onCapacitorResume = () => {
      triggerForegroundSync('resume');
    };

    const onSwMessage = (evt: MessageEvent) => {
      if (evt.data?.type === 'SW_UPDATED') {
        void dispatchMobileAlert({
          id: `sw-${evt.data?.cache || 'updated'}`,
          title: '📦 PWA Update Ready',
          message: 'New DevTube offline & live cache is ready.',
          type: 'success',
          tag: 'devtube-sw-update',
        });
        if (getAutoReloadEnabled() && !isReloadingRef.current) {
          setUpdateBanner('⚡ New Cloudflare / PWA build ready — updating...');
          isReloadingRef.current = true;
          setTimeout(() => {
            window.location.reload();
          }, 800);
        }
      } else if (evt.data?.type === 'SYNC_NOW' || evt.data?.type === 'PUSH_RECEIVED') {
        triggerForegroundSync('sw');
      }
    };

    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('resume', onCapacitorResume);

    try {
      const capApp = (window as any).Capacitor?.Plugins?.App;
      if (capApp && typeof capApp.addListener === 'function') {
        Promise.resolve(
          capApp.addListener('appStateChange', (state: { isActive?: boolean }) => {
            if (state?.isActive) {
              triggerForegroundSync('capacitor-app-state');
            }
          })
        )
          .then((handle: { remove: () => Promise<void> }) => {
            if (isDisposed) {
              void handle?.remove?.();
            } else {
              capHandle = handle;
            }
          })
          .catch(() => {});
      }
    } catch {}

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    return () => {
      isDisposed = true;
      sseOpenRef.current = false;
      es?.close();
      if (retryTimer) clearTimeout(retryTimer);
      if (pollTimer) clearTimeout(pollTimer);
      if (coalesceTimer) clearTimeout(coalesceTimer);
      window.removeEventListener('devtube-native-delta', onNativeDeltaEvent);
      if (capHandle) {
        void capHandle.remove().catch(() => {});
      }
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('resume', onCapacitorResume);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [checkForUpdates, refreshStatus, refreshApiEvents, syncCustomVideosWithAlert, setTransportMode]);

  // Action: Broadcast reload to ALL devices (Web, Cloudflare, APK)
  const triggerGlobalReload = useCallback(async (reason = 'Synced latest website changes') => {
    setUpdateBanner('⚡ Syncing & reloading all connected devices...');
    try {
      await fetch(resolveSyncApiUrl('/api/live-sync/reload'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, hardReload: true }),
      });
    } catch {}
    await performCleanReload();
  }, []);

  // Action: Reload Cloudflare Tunnel & Edge
  const triggerCloudflareReload = useCallback(async (): Promise<{
    success: boolean;
    message?: string;
    cloudflareUrl?: string;
  }> => {
    setIsReloadingCloudflare(true);
    try {
      const res = await fetch(resolveSyncApiUrl('/api/cloudflare/reload'), { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        await refreshStatus();
        return {
          success: Boolean(data.success),
          message: data.message,
          cloudflareUrl: data.cloudflareUrl,
        };
      }
    } catch {
      // Fallback: clean browser/Cloudflare cache reload
    } finally {
      setIsReloadingCloudflare(false);
    }
    await performCleanReload();
    return { success: true, message: 'Reloaded Cloudflare session cleanly.' };
  }, [refreshStatus]);

  useEffect(() => {
    if (!updateBanner) return;
    const t = window.setTimeout(() => {
      setUpdateBanner(null);
    }, 5000);
    return () => window.clearTimeout(t);
  }, [updateBanner]);

  return {
    isConnected,
    transportMode,
    autoReload,
    toggleAutoReload,
    mobileAlertsEnabled,
    toggleMobileAlerts,
    sendTestMobileAlert,
    savedLiveUrl,
    updateSavedLiveUrl,
    cloudflareStatus,
    updateBanner,
    dismissUpdateBanner: (rememberForBuild = false) => {
      setUpdateBanner(null);
      if (rememberForBuild) {
        try {
          const curSig = initialSigRef.current || getCurrentBuildId();
          localStorage.setItem(DISMISSED_BUILD_BANNER_KEY, curSig);
        } catch {}
      }
    },
    lastSyncAt,
    isReloadingCloudflare,
    refreshStatus,
    refreshApiEvents,
    apiEvents,
    checkForUpdates,
    triggerGlobalReload,
    triggerCloudflareReload,
    buildId: getCurrentBuildId(),
    isNativeApk: isCapacitorNative(),
    isCloudflare: isCloudflareEnvironment(),
  };
}
