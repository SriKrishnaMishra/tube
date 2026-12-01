import { useState, useEffect, useCallback, useRef } from 'react';
import {
  mergeSyncedCustomVideos,
  pullCustomVideosFromServer,
  CUSTOM_VIDEOS_UPDATED_EVENT,
  getStoredCustomVideos,
} from './customVideoStorage';

declare const __APP_BUILD_ID__: string | undefined;
declare const __APP_BUILD_TIME__: number | undefined;

export const LIVE_SITE_STORAGE_KEY = 'devtube_live_site_url';
export const STAY_OFFLINE_KEY = 'devtube_stay_offline';
export const AUTO_RELOAD_KEY = 'devtube_auto_reload';
export const GITHUB_RAW_CONFIG_URL =
  'https://raw.githubusercontent.com/SriKrishnaMishra/tube/main/public/live-config.json';

export interface LiveVersionInfo {
  buildId: string;
  liveSig?: string;
  buildTime: number;
  sourceModifiedAt?: number;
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

export function isCloudflareEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.endsWith('.workers.dev') ||
    host.endsWith('.pages.dev') ||
    host.endsWith('.trycloudflare.com') ||
    host.endsWith('.netlify.app')
  );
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
  productionUrl?: string;
  tunnelUrl?: string;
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
  const [autoReload, setAutoReloadState] = useState<boolean>(() => getAutoReloadEnabled());
  const [savedLiveUrl, setSavedLiveUrlState] = useState<string>(() => getSavedLiveSiteUrl());
  const [cloudflareStatus, setCloudflareStatus] = useState<CloudflareStatusInfo>({});
  const [updateBanner, setUpdateBanner] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<number>(Date.now());
  const [isReloadingCloudflare, setIsReloadingCloudflare] = useState(false);
  const [apiEvents, setApiEvents] = useState<ApiLiveEvent[]>([]);

  const initialSigRef = useRef<string | null>(null);
  const isReloadingRef = useRef(false);

  const toggleAutoReload = useCallback((val: boolean) => {
    setAutoReloadEnabled(val);
    setAutoReloadState(val);
  }, []);

  const updateSavedLiveUrl = useCallback(async (url: string) => {
    const clean = url.trim().replace(/\/+$/, '');
    setSavedLiveSiteUrl(clean);
    setSavedLiveUrlState(clean);

    // Save on backend too so QR codes & new devices pick up the permanent Cloudflare URL
    try {
      await fetch('/api/cloudflare/config', {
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
      const res = await fetch('/api/network-info', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        tunnelUrl = data.cloudflareUrl || null;
        productionUrl = data.productionUrl || null;
        localWifiUrl = data.localWifiUrl || null;
      }
    } catch {}

    try {
      const res = await fetch('/api/cloudflare/status', { cache: 'no-store' });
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

    setCloudflareStatus({
      tunnelUrl,
      productionUrl,
      localWifiUrl,
      tunnelExeExists,
      active: Boolean(tunnelUrl || productionUrl || isCloudflareEnvironment()),
    });

    if (productionUrl && !getSavedLiveSiteUrl()) {
      setSavedLiveSiteUrl(productionUrl);
      setSavedLiveUrlState(productionUrl);
    }
  }, []);

  const refreshApiEvents = useCallback(async () => {
    try {
      const res = await fetch('/api/events/recent?limit=25', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.events)) {
          setApiEvents(data.events);
        }
      }
    } catch {}
  }, []);

  // Check for build/source updates (Cloudflare deployment OR local edit/build)
  const checkForUpdates = useCallback(async (forceManual = false) => {
    const endpoints = [`/api/version?t=${Date.now()}`, `/version.json?t=${Date.now()}`];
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

        if (initialSigRef.current === null) {
          initialSigRef.current = sig;
          setLastSyncAt(Date.now());
          return false;
        }

        if (sig !== initialSigRef.current) {
          setUpdateBanner('⚡ New website update detected — reloading cleanly...');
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

  // Connect to SSE Live Sync Stream & Service Worker update listener
  useEffect(() => {
    refreshStatus();
    refreshApiEvents();
    pullCustomVideosFromServer();
    checkForUpdates(false);

    const streamUrl =
      (import.meta as any).env?.VITE_CLOUDFLARE_LIVE_SYNC_URL || '/api/live-sync/stream';
    let es: EventSource | null = null;
    let retryTimer: any = null;
    let pollTimer: any = null;
    let sseRetries = 0;
    let isDisposed = false;

    const connectSse = async () => {
      if (isDisposed) return;

      // Skip EventSource on serverless hosts that explicitly report sseSupported: false (e.g. Netlify)
      if (!((import.meta as any).env?.VITE_CLOUDFLARE_LIVE_SYNC_URL)) {
        try {
          const hRes = await fetch('/api/health', { cache: 'no-store' });
          if (hRes.ok) {
            const hData = await hRes.json();
            if (hData && hData.sseSupported === false) {
              setIsConnected(true); // Live via /api/version & /version.json polling
              return;
            }
          }
        } catch {}
      }

      try {
        es = new EventSource(streamUrl);

        es.onopen = () => {
          sseRetries = 0;
          setIsConnected(true);
        };

        es.addEventListener('connected', (evt: MessageEvent) => {
          setIsConnected(true);
          try {
            const payload = JSON.parse(evt.data);
            if (payload?.version?.liveSig && initialSigRef.current === null) {
              initialSigRef.current = payload.version.liveSig;
            }
          } catch {}
        });

        es.addEventListener('reload', () => {
          setUpdateBanner('⚡ Live update pushed from host — reloading now...');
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
              mergeSyncedCustomVideos([vid]);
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
              setApiEvents((prev) => [apiEvt, ...prev.filter((e) => e.id !== apiEvt.id)].slice(0, 30));
              setLastSyncAt(Date.now());
            }
          } catch {}
        });

        es.onerror = () => {
          setIsConnected(false);
          es?.close();
          if (!isDisposed && sseRetries < 3) {
            sseRetries += 1;
            const delay = sseRetries === 1 ? 5000 : sseRetries === 2 ? 15000 : 45000;
            retryTimer = setTimeout(connectSse, delay);
          }
        };
      } catch {
        setIsConnected(false);
        if (!isDisposed && sseRetries < 3) {
          sseRetries += 1;
          retryTimer = setTimeout(connectSse, 10000);
        }
      }
    };

    connectSse();

    // Poll /version.json every 15s (works seamlessly on Cloudflare Workers too!)
    pollTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkForUpdates(false);
      }
    }, 15000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates(false);
        pullCustomVideosFromServer();
      }
    };

    const onSwMessage = (evt: MessageEvent) => {
      if (evt.data?.type === 'SW_UPDATED' && getAutoReloadEnabled() && !isReloadingRef.current) {
        setUpdateBanner('⚡ New Cloudflare / PWA build ready — updating...');
        isReloadingRef.current = true;
        setTimeout(() => {
          window.location.reload();
        }, 800);
      }
    };

    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    return () => {
      isDisposed = true;
      es?.close();
      if (retryTimer) clearTimeout(retryTimer);
      if (pollTimer) clearInterval(pollTimer);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [checkForUpdates, refreshStatus, refreshApiEvents]);

  // Action: Broadcast reload to ALL devices (Web, Cloudflare, APK)
  const triggerGlobalReload = useCallback(async (reason = 'Synced latest website changes') => {
    setUpdateBanner('⚡ Syncing & reloading all connected devices...');
    try {
      await fetch('/api/live-sync/reload', {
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
      const res = await fetch('/api/cloudflare/reload', { method: 'POST' });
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

  return {
    isConnected,
    autoReload,
    toggleAutoReload,
    savedLiveUrl,
    updateSavedLiveUrl,
    cloudflareStatus,
    updateBanner,
    dismissUpdateBanner: () => setUpdateBanner(null),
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
