import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Bell,
  CheckCircle,
  AlertTriangle,
  Info,
  Play,
  X,
  Radio,
  ExternalLink,
  Trash2,
  Send,
  Sparkles,
  Smartphone,
} from 'lucide-react';
import { useCloudflareNotifications } from '../utils/cloudflareNotifications';
import { AppNotification } from '../types';
import {
  MOBILE_ALERTS_CHANGED_EVENT,
  MOBILE_ALERT_DISPATCHED_EVENT,
  MobileAlertPayload,
  dispatchMobileAlert,
  getMobileAlertsEnabled,
  getNotificationPermissionState,
  setMobileAlertsEnabled,
} from '../utils/liveSync';

interface NotificationCenterProps {
  onOpenVideo?: (url: string) => void;
}

export function NotificationCenter({ onOpenVideo }: NotificationCenterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [showComposer, setShowComposer] = useState(false);
  const [customTitle, setCustomTitle] = useState('💬 Cross-Device Ping');
  const [customMessage, setCustomMessage] = useState('');
  const [customType, setCustomType] = useState<AppNotification['type']>('info');
  const [isSending, setIsSending] = useState(false);
  const [sentSuccess, setSentSuccess] = useState(false);
  const [mobileAlertsEnabled, setMobileAlertsState] = useState<boolean>(() => getMobileAlertsEnabled());
  const [mobileAlertToast, setMobileAlertToast] = useState<MobileAlertPayload | null>(null);
  const [mobileLiveAlerts, setMobileLiveAlerts] = useState<MobileAlertPayload[]>([]);
  const [alertFeedback, setAlertFeedback] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const mobileToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    notifications,
    activeToast,
    dismissToast,
    unreadCount,
    markAllAsRead,
    clearAll,
    isConnected,
    pushPermission,
    requestPermission,
    sendTestNotification,
    broadcastNotification,
  } = useCloudflareNotifications();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onAlertsChanged = (evt: Event) => {
      const detail = (evt as CustomEvent<{ enabled?: boolean }>).detail;
      setMobileAlertsState(
        typeof detail?.enabled === 'boolean' ? detail.enabled : getMobileAlertsEnabled()
      );
    };
    const onMobileAlert = (evt: Event) => {
      const payload = (evt as CustomEvent<MobileAlertPayload>).detail;
      if (!payload?.id) return;
      setMobileLiveAlerts((prev) => [payload, ...prev.filter((item) => item.id !== payload.id)].slice(0, 15));
      setMobileAlertToast(payload);
      if (mobileToastTimerRef.current) clearTimeout(mobileToastTimerRef.current);
      mobileToastTimerRef.current = setTimeout(() => {
        setMobileAlertToast(null);
      }, 4500);
    };
    window.addEventListener(MOBILE_ALERTS_CHANGED_EVENT, onAlertsChanged);
    window.addEventListener(MOBILE_ALERT_DISPATCHED_EVENT, onMobileAlert);
    return () => {
      window.removeEventListener(MOBILE_ALERTS_CHANGED_EVENT, onAlertsChanged);
      window.removeEventListener(MOBILE_ALERT_DISPATCHED_EVENT, onMobileAlert);
      if (mobileToastTimerRef.current) clearTimeout(mobileToastTimerRef.current);
    };
  }, []);

  const handleToggleMobileAlerts = useCallback(async () => {
    setAlertFeedback(null);
    if (mobileAlertsEnabled) {
      setMobileAlertsEnabled(false);
      setMobileAlertsState(false);
      setAlertFeedback('Mobile sync alerts paused.');
      return;
    }

    const permState = getNotificationPermissionState();
    if (permState === 'unsupported') {
      setMobileAlertsEnabled(true);
      setMobileAlertsState(true);
      setAlertFeedback('In-app & Service Worker alerts enabled.');
      void dispatchMobileAlert({
        id: `alerts-enabled-${Date.now()}`,
        title: '📱 Mobile Alerts Enabled',
        message: 'Foreground & Service Worker sync alerts are active on this device.',
        type: 'success',
        tag: 'devtube-mobile-alerts',
        force: true,
      });
      return;
    }

    const perm = permState === 'granted' ? 'granted' : await requestPermission();
    if (perm === 'granted') {
      setMobileAlertsEnabled(true);
      setMobileAlertsState(true);
      setAlertFeedback('Phone push & SW alerts active!');
      void dispatchMobileAlert({
        id: `alerts-enabled-${Date.now()}`,
        title: '📱 Mobile Alerts Active',
        message: 'Real-time API changes, new videos & site updates will alert this phone.',
        type: 'success',
        tag: 'devtube-mobile-alerts',
        force: true,
      });
    } else {
      setMobileAlertsEnabled(false);
      setMobileAlertsState(false);
      setAlertFeedback('Notifications blocked in browser settings.');
    }
  }, [mobileAlertsEnabled, requestPermission]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isOpen]);

  const toggleOpen = () => {
    if (!isOpen && unreadCount > 0) {
      markAllAsRead();
    }
    setIsOpen(!isOpen);
  };

  const getNotificationIcon = (type: AppNotification['type']) => {
    switch (type) {
      case 'video':
        return <Play size={14} className="text-emerald-400" />;
      case 'success':
        return <CheckCircle size={14} className="text-emerald-400" />;
      case 'warning':
      case 'alert':
        return <AlertTriangle size={14} className="text-amber-400" />;
      default:
        return <Info size={14} className="text-cyan-400" />;
    }
  };

  return (
    <div className="relative" ref={panelRef}>
      {/* Header Notification Bell Trigger */}
      <button
        onClick={toggleOpen}
        className="relative p-2 rounded-xl border border-white/10 hover:bg-white/10 transition-colors text-gray-300 hover:text-white cursor-pointer"
        title="Real-Time Cloudflare Notifications"
      >
        <Bell size={16} />

        {/* Live SSE / Edge connection indicator dot */}
        <span
          className={`absolute bottom-1 right-1 w-2 h-2 rounded-full ${
            isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
          }`}
          title={isConnected ? 'Connected to Cloudflare Real-Time Edge' : 'Connecting to Notification Edge...'}
        />

        {/* Unread Counter Badge */}
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center animate-in zoom-in">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Notification Dropdown Panel */}
      {isOpen && (
        <div className="fixed sm:absolute left-2 sm:left-auto right-2 sm:right-0 mt-2 max-w-[calc(100vw-16px)] sm:w-96 rounded-lg border border-white/[0.12] bg-[#141417] shadow-lg z-[9999] overflow-hidden text-zinc-200">
          {/* Header */}
          <div className="p-3 border-b border-white/[0.08] bg-[#18181C] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-orange-500/20 text-orange-400 flex items-center justify-center border border-orange-500/30">
                <Radio size={14} />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <span>Cloudflare Real-Time Notifications</span>
                </h4>
                <div className="text-[10px] flex items-center gap-1 text-gray-400">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isConnected ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  <span>{isConnected ? 'Connected to Edge Stream' : 'Reconnecting...'}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {(notifications.length > 0 || mobileLiveAlerts.length > 0) && (
                <button
                  onClick={() => {
                    clearAll();
                    setMobileLiveAlerts([]);
                  }}
                  className="p-1 rounded-md hover:bg-white/10 text-gray-400 hover:text-rose-400 transition-colors"
                  title="Clear all notifications"
                >
                  <Trash2 size={13} />
                </button>
              )}
              <button
                onClick={() => setIsOpen(false)}
                className="p-1 rounded-md hover:bg-white/10 text-gray-400 hover:text-white"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {/* Mobile / Native Push & SW Alert Controls */}
          <div className="p-2.5 bg-[#18181C] border-b border-white/[0.08] space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] text-indigo-200 min-w-0">
                <Smartphone size={13} className="text-indigo-400 shrink-0" />
                <span className="truncate">
                  {mobileAlertsEnabled
                    ? pushPermission === 'granted'
                      ? 'Phone & SW alerts active'
                      : 'In-app & SW alerts active'
                    : 'Get alerts on your phone lock screen'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {mobileAlertsEnabled && (
                  <button
                    type="button"
                    onClick={() =>
                      void dispatchMobileAlert({
                        id: `nc-test-${Date.now()}`,
                        title: '📱 DevTube Mobile Alert',
                        message: 'Live API, video & build alerts are active on your device.',
                        type: 'success',
                        tag: 'devtube-mobile-test',
                        force: true,
                      })
                    }
                    className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-emerald-300 text-[10px] font-semibold transition-colors cursor-pointer"
                  >
                    Test
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleToggleMobileAlerts()}
                  className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                    mobileAlertsEnabled
                      ? 'bg-emerald-500 text-black hover:bg-emerald-400'
                      : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                  }`}
                >
                  {mobileAlertsEnabled ? 'ON' : pushPermission === 'granted' ? 'Enable' : 'Enable Push'}
                </button>
              </div>
            </div>
            {alertFeedback && (
              <div className="text-[10px] text-indigo-200/90 flex items-center gap-1">
                <Sparkles size={10} className="text-indigo-400 shrink-0" />
                <span>{alertFeedback}</span>
              </div>
            )}
          </div>

          {/* Quick Action Bar: Broadcast Message to All Connected Devices */}
          <div className="p-2.5 bg-slate-900/60 border-b border-white/10 flex items-center justify-between gap-2">
            <span className="text-[11px] text-gray-300 font-medium">Cross-Device Sync</span>
            <button
              onClick={() => setShowComposer(!showComposer)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                showComposer
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white/10 hover:bg-white/15 text-indigo-300 hover:text-white'
              }`}
            >
              <Send size={11} />
              <span>{showComposer ? 'Hide' : 'Send Message'}</span>
            </button>
          </div>

          {/* Interactive Message Composer */}
          {showComposer && (
            <div className="p-3 bg-black/50 border-b border-white/10 space-y-2.5 animate-in fade-in duration-150">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="Subject (e.g. 📱 Sync Phone, 🎬 Video Link)..."
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500"
                />
                <select
                  value={customType}
                  onChange={(e) => setCustomType(e.target.value as any)}
                  className="px-2 py-1.5 rounded-lg bg-slate-800 border border-white/10 text-xs text-gray-200 outline-none"
                >
                  <option value="info">Info</option>
                  <option value="success">Success</option>
                  <option value="video">Video</option>
                  <option value="warning">Alert</option>
                </select>
              </div>

              <textarea
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                placeholder="Type message to broadcast to phone & all devices..."
                rows={2}
                className="w-full px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500 resize-none"
              />

              {/* Quick Template Chips */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    setCustomTitle('📱 Resume on Phone');
                    setCustomMessage('Synced playback session to mobile PWA stream.');
                    setCustomType('video');
                  }}
                  className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-gray-300 whitespace-nowrap cursor-pointer"
                >
                  📱 Resume on Phone
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustomTitle('🚀 New Roadmap Started');
                    setCustomMessage('Began AI & LLM Systems Architect 2026 course track.');
                    setCustomType('success');
                  }}
                  className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-gray-300 whitespace-nowrap cursor-pointer"
                >
                  🚀 New Roadmap
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustomTitle('💡 Code Takeaway');
                    setCustomMessage('Bookmarked important timestamp & code snippet.');
                    setCustomType('info');
                  }}
                  className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-gray-300 whitespace-nowrap cursor-pointer"
                >
                  💡 Code Note
                </button>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] text-gray-400">
                  {sentSuccess ? <span className="text-emerald-400 font-bold">✓ Broadcast delivered!</span> : 'Delivers live to all open tabs & phones'}
                </span>
                <button
                  onClick={async () => {
                    if (!customMessage.trim()) return;
                    setIsSending(true);
                    await broadcastNotification(customTitle, customMessage, customType);
                    setIsSending(false);
                    setSentSuccess(true);
                    setCustomMessage('');
                    setTimeout(() => setSentSuccess(false), 2000);
                  }}
                  disabled={!customMessage.trim() || isSending}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
                >
                  <Send size={11} />
                  <span>{isSending ? 'Sending...' : 'Broadcast'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Notification List */}
          <div className="max-h-80 overflow-y-auto divide-y divide-white/5">
            {(() => {
              const combinedItems: AppNotification[] = [
                ...notifications,
                ...mobileLiveAlerts
                  .filter(
                    (m) =>
                      !notifications.some(
                        (n) =>
                          n.id === m.id ||
                          (n.title === m.title && Math.abs(n.timestamp - m.timestamp) < 3000)
                      )
                  )
                  .map((m) => ({
                    id: m.id,
                    title: m.title,
                    message: m.message,
                    type: m.type,
                    timestamp: m.timestamp,
                    url: m.url,
                    read: false,
                  })),
              ].sort((a, b) => b.timestamp - a.timestamp);

              if (combinedItems.length === 0) {
                return (
                  <div className="p-8 text-center text-gray-400">
                    <Bell size={24} className="mx-auto mb-2 text-gray-600" />
                    <p className="text-xs font-semibold">No notifications yet</p>
                    <p className="text-[10px] text-gray-500 mt-1">
                      Alerts from Cloudflare Worker, video updates, and verification tasks appear here in real-time.
                    </p>
                    <button
                      onClick={() => sendTestNotification()}
                      className="mt-3 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-emerald-300 font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Send size={11} />
                      <span>Send Test Notification</span>
                    </button>
                  </div>
                );
              }

              return combinedItems.map((item) => (
                <div
                  key={item.id}
                  className={`p-3 transition-colors hover:bg-white/[0.03] flex items-start gap-2.5 ${
                    !item.read ? 'bg-indigo-950/15' : ''
                  }`}
                >
                  <div className="p-1.5 rounded-lg bg-black/40 border border-white/10 shrink-0 mt-0.5">
                    {getNotificationIcon(item.type)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <span className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                        <span className="truncate">{item.title}</span>
                        {item.repeatCount && item.repeatCount > 1 && (
                          <span className="px-1 py-0.2 rounded bg-[#0D99FF]/20 text-[#0D99FF] text-[9px] font-mono shrink-0">
                            ×{item.repeatCount}
                          </span>
                        )}
                      </span>
                      <span className="text-[10px] text-gray-500 shrink-0">
                        {new Date(item.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-300 leading-snug">{item.message}</p>
                    {item.url && (
                      <button
                        onClick={() => {
                          if (onOpenVideo && item.url) onOpenVideo(item.url);
                          else if (item.url) window.open(item.url, '_blank');
                        }}
                        className="mt-1.5 text-[10px] text-indigo-400 hover:text-indigo-300 flex items-center gap-1 font-semibold"
                      >
                        <span>View details</span>
                        <ExternalLink size={10} />
                      </button>
                    )}
                  </div>
                </div>
              ));
            })()}
          </div>

          {/* Footer with Test Notification Trigger */}
          <div className="p-2.5 bg-black/40 border-t border-white/10 flex items-center justify-between text-[10px] text-gray-400">
            <span className="font-mono text-emerald-400 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Edge Active
            </span>
            <button
              onClick={() => sendTestNotification()}
              className="text-gray-400 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Send size={10} />
              <span>Trigger Test</span>
            </button>
          </div>
        </div>
      )}

      {/* Floating Real-Time Toast Alert (Pops up when a live notification or mobile sync alert arrives) */}
      {(activeToast || mobileAlertToast) && (() => {
        const toast = activeToast || mobileAlertToast!;
        return (
          <div className="fixed top-20 right-4 sm:right-6 z-[999999] max-w-sm w-full bg-[#10131f] border border-emerald-500/40 shadow-2xl rounded-2xl p-4 text-white flex items-start gap-3 animate-in slide-in-from-top-4 duration-200">
            <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
              {getNotificationIcon(toast.type)}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-xs font-bold text-white truncate">{toast.title}</span>
                <span className="text-[10px] text-emerald-400 font-mono font-bold">NOW</span>
              </div>
              <p className="text-xs text-gray-300 leading-snug">{toast.message}</p>
            </div>
            <button
              onClick={() => {
                if (activeToast) dismissToast();
                else setMobileAlertToast(null);
              }}
              className="p-1 rounded-md text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X size={14} />
            </button>
          </div>
        );
      })()}
    </div>
  );
}

