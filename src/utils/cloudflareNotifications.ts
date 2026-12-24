/**
 * Cloudflare Real-Time Notification Client
 *
 * Connects to Cloudflare Global Edge Notification Worker (or local fallback SSE stream)
 * and delivers real-time notifications to the UI and mobile OS.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { AppNotification } from '../types';
import {
  resolveSyncApiUrl,
  MOBILE_ALERT_DISPATCHED_EVENT,
  MobileAlertPayload,
} from './liveSync';
import { SeenEventRingBuffer } from '../services/realtime/recStream';

const SEEN_NOTIF_BUFFER = new SeenEventRingBuffer(200, 'devtube_seen_notif_events_v1');

function isInternalTelemetryNotification(notif: Partial<AppNotification>): boolean {
  const hay = `${notif.title || ''} ${notif.message || ''}`;
  return (
    /\b(POST|GET|PUT|DELETE|PATCH)\s+\/api\//i.test(hay) ||
    /Workspace files changed/i.test(hay) ||
    /Live API Activity/i.test(hay) ||
    /Live API Change Synced/i.test(hay) ||
    /Live Website Code Changed/i.test(hay) ||
    /Catalog Synced via Cloudflare/i.test(hay)
  );
}

function buildNotificationEventKey(notif: Partial<AppNotification>): string {
  if (notif.eventKey) return notif.eventKey;
  const titleNorm = String(notif.title || '').replace(/^[^a-zA-Z0-9]+/, '').trim().toLowerCase();
  const msgNorm = String(notif.message || '').trim().toLowerCase().slice(0, 100);
  return `${titleNorm}::${msgNorm}`;
}

export interface PolledEventsResponse {
  notifications?: Array<
    Partial<AppNotification> & {
      id?: string;
      timestamp?: number;
      url?: string | null;
      metadata?: Record<string, unknown>;
    }
  >;
  serverTime?: number;
  buildId?: string;
  liveSig?: string;
}

export interface ExtractPolledNotificationsResult {
  notifications: AppNotification[];
  nextSinceMs: number;
}

export function extractNewPolledNotifications(
  data: PolledEventsResponse | null | undefined,
  sinceMs = 0,
  seenIds?: { has(id: string): boolean } | null
): ExtractPolledNotificationsResult {
  const safeSinceMs =
    typeof sinceMs === 'number' && Number.isFinite(sinceMs) && sinceMs > 0 ? sinceMs : 0;
  const nextSinceMs =
    typeof data?.serverTime === 'number' && Number.isFinite(data.serverTime) && data.serverTime > 0
      ? Math.max(safeSinceMs, data.serverTime)
      : safeSinceMs;

  const rawList = Array.isArray(data?.notifications) ? data!.notifications : [];
  const batchSeen = new Set<string>();
  const notifications: AppNotification[] = [];

  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object') continue;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const ts =
      typeof raw.timestamp === 'number' && Number.isFinite(raw.timestamp)
        ? raw.timestamp
        : nextSinceMs || 0;

    if (!id && safeSinceMs > 0 && ts <= safeSinceMs) continue;
    if (id && (batchSeen.has(id) || (seenIds && typeof seenIds.has === 'function' && seenIds.has(id)))) {
      continue;
    }

    const normalized: AppNotification = {
      id: id || `notif_${ts}_${notifications.length}`,
      title: typeof raw.title === 'string' && raw.title.trim() ? raw.title : 'DevTube Alert',
      message: typeof raw.message === 'string' ? raw.message : '',
      type:
        raw.type === 'success' ||
        raw.type === 'warning' ||
        raw.type === 'alert' ||
        raw.type === 'video' ||
        raw.type === 'info'
          ? raw.type
          : 'info',
      timestamp: ts,
      url: typeof raw.url === 'string' && raw.url.trim() ? raw.url : undefined,
      read: Boolean(raw.read),
      eventKey: raw.eventKey,
      repeatCount: raw.repeatCount,
    };

    if (isInternalTelemetryNotification(normalized)) continue;
    if (id) batchSeen.add(id);
    notifications.push(normalized);
  }

  notifications.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

  return {
    notifications,
    nextSinceMs,
  };
}

export function useCloudflareNotifications() {
  const [notifications, setNotifications] = useState<AppNotification[]>(() => {
    try {
      const saved = localStorage.getItem('rectracker_notifications');
      const parsed: AppNotification[] = saved ? JSON.parse(saved) : [];
      if (!Array.isArray(parsed)) return [];
      // Filter stale internal telemetry logs & deduplicate stored items on boot
      const byKey = new Map<string, AppNotification>();
      for (const item of parsed) {
        if (!item || isInternalTelemetryNotification(item)) continue;
        const key = buildNotificationEventKey(item);
        const existing = byKey.get(key);
        if (!existing) {
          byKey.set(key, { ...item, eventKey: key, repeatCount: item.repeatCount || 1 });
        } else {
          existing.repeatCount = (existing.repeatCount || 1) + (item.repeatCount || 1);
          if (item.timestamp > existing.timestamp) {
            existing.timestamp = item.timestamp;
          }
        }
      }
      return Array.from(byKey.values()).slice(0, 50);
    } catch {
      return [];
    }
  });

  const [activeToast, setActiveToast] = useState<AppNotification | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [pushPermission, setPushPermission] = useState<NotificationPermission>(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission;
    }
    return 'default';
  });

  const eventSourceRef = useRef<EventSource | null>(null);
  const toastTimeoutRef = useRef<any>(null);

  // Persist notifications
  useEffect(() => {
    try {
      localStorage.setItem('rectracker_notifications', JSON.stringify(notifications.slice(0, 50)));
    } catch (e) {
      console.warn('Could not save notifications to storage', e);
    }
  }, [notifications]);

  // Request native OS/Browser notification permission (Works on Android, iOS Safari PWA, Mac, Windows)
  const requestPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      alert('Push Notifications are not supported in this browser environment.');
      return 'denied';
    }

    try {
      const perm = await Notification.requestPermission();
      setPushPermission(perm);

      // Register Push Subscription if Service Worker is active
      if (perm === 'granted' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        if (reg) {
          showNativeNotification({
            id: 'welcome_push',
            title: '🔔 Notifications Enabled',
            message: 'You will receive real-time updates directly on your device!',
            type: 'success',
            timestamp: Date.now(),
          });
        }
      }
      return perm;
    } catch (err) {
      console.warn('Permission request error:', err);
      return 'denied';
    }
  }, []);

  // Show native system/mobile lock screen notification
  const showNativeNotification = (notif: AppNotification) => {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          navigator.serviceWorker.ready.then((reg) => {
            (reg as any).showNotification(notif.title, {
              body: notif.message,
              icon: '/icon-192.png',
              badge: '/icon-192.png',
              data: { url: notif.url || '/' },
              vibrate: [100, 50, 100],
            });
          });
        } else {
          new Notification(notif.title, {
            body: notif.message,
            icon: '/icon-192.png',
          });
        }
      } catch (e) {
        console.warn('Could not dispatch native notification', e);
      }
    }
  };

  // Dispatch an incoming notification to state, deduplicated by persistent eventId & semantic eventKey
  const handleIncomingNotification = useCallback((notif: AppNotification) => {
    if (isInternalTelemetryNotification(notif)) return;
    const key = buildNotificationEventKey(notif);
    const dedupeToken = notif.id ? `${notif.id}::${key}` : key;
    const isFreshEvent = SEEN_NOTIF_BUFFER.markIfNew(dedupeToken);
    let wasDuplicateUpdate = !isFreshEvent;

    setNotifications((prev) => {
      const idx = prev.findIndex((n) => n.id === notif.id || buildNotificationEventKey(n) === key);
      if (idx >= 0) {
        wasDuplicateUpdate = true;
        const existing = prev[idx];
        const updated: AppNotification = {
          ...existing,
          ...notif,
          eventKey: key,
          repeatCount: isFreshEvent ? (existing.repeatCount || 1) + 1 : existing.repeatCount || 1,
          timestamp: Math.max(existing.timestamp || 0, notif.timestamp || Date.now()),
        };
        return [updated, ...prev.filter((_, i) => i !== idx)].slice(0, 50);
      }
      return [{ ...notif, eventKey: key, repeatCount: 1 }, ...prev].slice(0, 50);
    });

    if (wasDuplicateUpdate) return;
    setActiveToast(notif);

    // Show native OS notification if allowed
    showNativeNotification(notif);

    // Auto-hide toast after 5 seconds
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = setTimeout(() => {
      setActiveToast(null);
    }, 5000);
  }, []);

  // Mirror mobile/release alerts from liveSync into the Notification Bell inbox
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onMobileAlert = (evt: Event) => {
      const payload = (evt as CustomEvent<MobileAlertPayload>).detail;
      if (!payload?.id) return;
      handleIncomingNotification({
        id: payload.id,
        title: payload.title,
        message: payload.message,
        type: payload.type || 'info',
        url: payload.url,
        timestamp: payload.timestamp || Date.now(),
        read: false,
      });
    };
    window.addEventListener(MOBILE_ALERT_DISPATCHED_EVENT, onMobileAlert);
    return () => window.removeEventListener(MOBILE_ALERT_DISPATCHED_EVENT, onMobileAlert);
  }, [handleIncomingNotification]);

  // Connect to Cloudflare/Local SSE Stream or APK/Netlify polling fallback
  useEffect(() => {
    const cloudflareUrl =
      (import.meta as any).env?.VITE_CLOUDFLARE_NOTIFY_URL ||
      resolveSyncApiUrl('/api/notifications/stream');

    let retryTimeout: any = null;
    let pollInterval: any = null;
    let retryCount = 0;
    let isDisposed = false;
    let lastPollServerTimeMs = 0;
    const polledSeenIds = new Set<string>();

    const checkPollHealthNow = async () => {
      try {
        const res = await fetch(
          resolveSyncApiUrl(`/api/events/recent?limit=12&since=${lastPollServerTimeMs}`),
          { cache: 'no-store' }
        );
        if (!res.ok || isDisposed) return;
        setIsConnected(true);
        const data: PolledEventsResponse = await res.json();
        const { notifications: newNotifs, nextSinceMs } = extractNewPolledNotifications(
          data,
          lastPollServerTimeMs,
          polledSeenIds
        );
        lastPollServerTimeMs = nextSinceMs;
        for (const notif of newNotifs) {
          if (notif.id) {
            polledSeenIds.add(notif.id);
            if (polledSeenIds.size > 200) {
              const oldest = polledSeenIds.values().next().value;
              if (oldest) polledSeenIds.delete(oldest);
            }
          }
          handleIncomingNotification(notif);
        }
      } catch {}
    };

    const startServerlessPolling = () => {
      if (isDisposed) return;
      void checkPollHealthNow();
      if (pollInterval) return;
      pollInterval = setInterval(async () => {
        if (isDisposed || (typeof document !== 'undefined' && document.visibilityState !== 'visible')) return;
        await checkPollHealthNow();
      }, 15000);
    };

    const onVisibilityOrFocus = () => {
      if (
        !isDisposed &&
        pollInterval &&
        (typeof document === 'undefined' || document.visibilityState === 'visible')
      ) {
        void checkPollHealthNow();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onVisibilityOrFocus);
      document.addEventListener('visibilitychange', onVisibilityOrFocus);
    }

    const connect = async () => {
      if (isDisposed) return;

      // On serverless Netlify / Vercel (sseSupported === false), keep Notification Center connected with lightweight polling
      if (!((import.meta as any).env?.VITE_CLOUDFLARE_NOTIFY_URL)) {
        try {
          const hRes = await fetch(resolveSyncApiUrl('/api/health'), { cache: 'no-store' });
          if (hRes.ok) {
            const hData = await hRes.json();
            if (hData && hData.sseSupported === false) {
              setIsConnected(true);
              startServerlessPolling();
              return;
            }
          }
        } catch {}
      }

      try {
        const es = new EventSource(cloudflareUrl);
        eventSourceRef.current = es;

        es.onopen = () => {
          retryCount = 0;
          setIsConnected(true);
        };

        es.addEventListener('connected', (e: MessageEvent) => {
          retryCount = 0;
          setIsConnected(true);
          try {
            const payload = JSON.parse(e.data);
            if (
              payload?.serverless === true ||
              payload?.mode === 'snapshot' ||
              payload?.mode === 'lightweight-sse'
            ) {
              es.close();
              if (eventSourceRef.current === es) {
                eventSourceRef.current = null;
              }
              startServerlessPolling();
            }
          } catch {}
        });

        es.addEventListener('ping', () => {
          setIsConnected(true);
        });

        es.addEventListener('notification', (e: MessageEvent) => {
          setIsConnected(true);
          try {
            const data: AppNotification = JSON.parse(e.data);
            handleIncomingNotification(data);
          } catch (err) {
            console.warn('Failed to parse notification payload:', err);
          }
        });

        es.onerror = () => {
          es.close();
          if (isDisposed) return;
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setIsConnected(false);
            return;
          }
          void checkPollHealthNow();
          if (retryCount < 3) {
            retryCount += 1;
            const jitter = Math.floor(Math.random() * 1200);
            const delay = (retryCount === 1 ? 4000 : retryCount === 2 ? 12000 : 28000) + jitter;
            retryTimeout = setTimeout(connect, delay);
          } else {
            startServerlessPolling();
          }
        };
      } catch {
        startServerlessPolling();
        if (!isDisposed && retryCount < 3) {
          retryCount += 1;
          retryTimeout = setTimeout(connect, 10000);
        }
      }
    };

    connect();

    return () => {
      isDisposed = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', onVisibilityOrFocus);
        document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      }
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
      if (retryTimeout) clearTimeout(retryTimeout);
      if (pollInterval) clearInterval(pollInterval);
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    };
  }, [handleIncomingNotification]);

  const markAllAsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const clearAll = useCallback(() => {
    setNotifications([]);
    try {
      localStorage.removeItem('rectracker_notifications');
    } catch (_) {}
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return {
    notifications,
    activeToast,
    dismissToast: () => setActiveToast(null),
    unreadCount,
    markAllAsRead,
    clearAll,
    isConnected,
    pushPermission,
    requestPermission,
    sendTestNotification: (title?: string, message?: string) => {
      handleIncomingNotification({
        id: `test_${Date.now()}`,
        title: title || '⚡ Cloudflare Real-Time Notification',
        message: message || 'Real-time edge notification is active and working!',
        type: 'success',
        timestamp: Date.now(),
      });
    },
    broadcastNotification: async (
      title: string,
      message: string,
      type: 'info' | 'success' | 'warning' | 'alert' | 'video' = 'info',
      url?: string
    ) => {
      const payload = {
        title: title.trim(),
        message: message.trim(),
        type,
        url: url?.trim() || undefined,
        metadata: { clientTime: Date.now() },
      };
      try {
        const res = await fetch(resolveSyncApiUrl('/api/notifications/broadcast'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.notification) {
            handleIncomingNotification(data.notification);
          }
          return true;
        }
      } catch (err) {
        console.warn('Could not broadcast notification over network, dispatching locally:', err);
      }
      // Local fallback dispatch
      handleIncomingNotification({
        id: `local_${Date.now()}`,
        ...payload,
        timestamp: Date.now(),
      });
      return false;
    },
  };
}
