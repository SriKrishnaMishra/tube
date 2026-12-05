import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  RefreshCw,
  Cloud,
  Smartphone,
  Check,
  Radio,
  Zap,
  Globe,
  Wifi,
  Copy,
  ExternalLink,
  ShieldCheck,
  Sparkles,
  Activity,
  Upload,
  Download,
  Bell,
} from 'lucide-react';
import {
  ApiLiveEvent,
  CloudflareStatusInfo,
  LiveSyncTransportMode,
  LIVE_SYNC_STATE_EVENT,
  MOBILE_ALERTS_CHANGED_EVENT,
  STAY_OFFLINE_KEY,
  dispatchMobileAlert,
  getLiveSyncTransportMode,
  getMobileAlertsEnabled,
  getNotificationPermissionState,
  performCleanReload,
  requestMobileAlertPermission,
  setMobileAlertsEnabled,
} from '../utils/liveSync';
import {
  exportPortableSyncToken,
  getSavedSyncCode,
  importPortableSyncToken,
  pullCloudSyncCode,
  pushCloudSyncCode,
} from '../utils/cloudSync';

interface LiveSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  isConnected: boolean;
  autoReload: boolean;
  onToggleAutoReload: (enabled: boolean) => void;
  savedLiveUrl: string;
  onSaveLiveUrl: (url: string) => Promise<void>;
  cloudflareStatus: CloudflareStatusInfo;
  isReloadingCloudflare: boolean;
  onTriggerGlobalReload: (reason?: string) => Promise<void>;
  onTriggerCloudflareReload: () => Promise<{ success: boolean; message?: string; cloudflareUrl?: string }>;
  onCheckUpdates: (forceManual?: boolean) => Promise<boolean>;
  buildId: string;
  isNativeApk: boolean;
  isCloudflare: boolean;
  apiEvents?: ApiLiveEvent[];
  onRefreshApiEvents?: () => Promise<void>;
  transportMode?: LiveSyncTransportMode;
  mobileAlertsEnabled?: boolean;
  onToggleMobileAlerts?: (enabled: boolean) => Promise<boolean>;
}

export function LiveSyncModal({
  isOpen,
  onClose,
  isConnected,
  autoReload,
  onToggleAutoReload,
  savedLiveUrl,
  onSaveLiveUrl,
  cloudflareStatus,
  isReloadingCloudflare,
  onTriggerGlobalReload,
  onTriggerCloudflareReload,
  onCheckUpdates,
  buildId,
  isNativeApk,
  isCloudflare,
  apiEvents = [],
  onRefreshApiEvents,
  transportMode,
  mobileAlertsEnabled,
  onToggleMobileAlerts,
}: LiveSyncModalProps) {
  const [urlInput, setUrlInput] = useState(savedLiveUrl || cloudflareStatus.productionUrl || '');
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [copiedPairLink, setCopiedPairLink] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [syncCodeInput, setSyncCodeInput] = useState(() => getSavedSyncCode() || '');
  const [syncTokenInput, setSyncTokenInput] = useState('');
  const [profileSyncFeedback, setProfileSyncFeedback] = useState<string | null>(null);
  const [isSyncingProfile, setIsSyncingProfile] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(
    () => mobileAlertsEnabled ?? getMobileAlertsEnabled()
  );
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(
    () => getNotificationPermissionState()
  );
  const [liveTransport, setLiveTransport] = useState<LiveSyncTransportMode>(
    () => transportMode ?? getLiveSyncTransportMode()
  );
  const [isTogglingAlerts, setIsTogglingAlerts] = useState(false);

  useEffect(() => {
    if (typeof mobileAlertsEnabled === 'boolean') {
      setAlertsEnabled(mobileAlertsEnabled);
    }
  }, [mobileAlertsEnabled]);

  useEffect(() => {
    if (transportMode) {
      setLiveTransport(transportMode);
    }
  }, [transportMode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onAlertsChanged = (evt: Event) => {
      const detail = (evt as CustomEvent<{ enabled?: boolean }>).detail;
      setAlertsEnabled(
        typeof detail?.enabled === 'boolean' ? detail.enabled : getMobileAlertsEnabled()
      );
      setNotifPermission(getNotificationPermissionState());
    };
    const onSyncState = (evt: Event) => {
      const detail = (evt as CustomEvent<{ transportMode?: LiveSyncTransportMode }>).detail;
      if (detail?.transportMode) {
        setLiveTransport(detail.transportMode);
      }
    };
    window.addEventListener(MOBILE_ALERTS_CHANGED_EVENT, onAlertsChanged);
    window.addEventListener(LIVE_SYNC_STATE_EVENT, onSyncState);
    return () => {
      window.removeEventListener(MOBILE_ALERTS_CHANGED_EVENT, onAlertsChanged);
      window.removeEventListener(LIVE_SYNC_STATE_EVENT, onSyncState);
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      setUrlInput(
        savedLiveUrl ||
          cloudflareStatus.productionUrl ||
          cloudflareStatus.tunnelUrl ||
          (isCloudflare && typeof window !== 'undefined' ? window.location.origin : '')
      );
      setStatusFeedback(null);
      setAlertsEnabled(mobileAlertsEnabled ?? getMobileAlertsEnabled());
      setNotifPermission(getNotificationPermissionState());
      setLiveTransport(transportMode ?? getLiveSyncTransportMode());
    }
  }, [
    isOpen,
    savedLiveUrl,
    cloudflareStatus.productionUrl,
    cloudflareStatus.tunnelUrl,
    isCloudflare,
    mobileAlertsEnabled,
    transportMode,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const activeModeLabel = isNativeApk
    ? 'Android APK (Offline Shell)'
    : isCloudflare
    ? 'Cloudflare Live Edge'
    : typeof window !== 'undefined' && /Android/i.test(navigator.userAgent)
    ? 'Mobile Live Web / APK'
    : 'Desktop Web Studio';

  const handleSaveAndConnect = async () => {
    const clean = urlInput.trim().replace(/\/+$/, '');
    if (clean && !/^https?:\/\//i.test(clean)) {
      setStatusFeedback('Please enter a valid URL starting with https:// or http://');
      return;
    }
    await onSaveLiveUrl(clean);
    if (clean) {
      setStatusFeedback('Saved live website URL! Your APK & devices will sync with this site automatically.');
      if (isNativeApk && typeof window !== 'undefined') {
        setTimeout(() => {
          window.location.href = clean;
        }, 700);
      }
    } else {
      setStatusFeedback('Cleared custom live URL.');
    }
  };

  const handleCheckUpdateNow = async () => {
    setIsChecking(true);
    setStatusFeedback(null);
    const updated = await onCheckUpdates(true);
    setIsChecking(false);
    if (!updated) {
      setStatusFeedback('You are already on the latest build (' + buildId + ').');
    }
  };

  const handleCloudflareReloadClick = async () => {
    setStatusFeedback(null);
    const res = await onTriggerCloudflareReload();
    setStatusFeedback(res.message || 'Cloudflare reloaded cleanly!');
  };

  const handleCopyPairUrl = async () => {
    const target = (urlInput || cloudflareStatus.productionUrl || cloudflareStatus.tunnelUrl || window.location.origin).trim();
    if (!target) return;
    const pairLink = `${target}?sync_url=${encodeURIComponent(target)}`;
    try {
      await navigator.clipboard.writeText(pairLink);
      setCopiedPairLink(true);
      setTimeout(() => setCopiedPairLink(false), 2000);
    } catch {}
  };

  const handleReturnOfflineApk = () => {
    try {
      localStorage.setItem(STAY_OFFLINE_KEY, '1');
    } catch {}
    if (typeof window !== 'undefined') {
      window.location.href = 'https://localhost/';
    }
  };

  const handlePushProfileSync = async () => {
    setIsSyncingProfile(true);
    try {
      const res = await pushCloudSyncCode(syncCodeInput || undefined);
      setSyncCodeInput(res.code);
      setProfileSyncFeedback(
        res.backendStored
          ? `Profile synced under code "${res.code}"! Use this code or Portable Sync Link on any device.`
          : `Generated code "${res.code}". Copy the Portable Sync Link below for serverless cross-device restore.`
      );
    } finally {
      setIsSyncingProfile(false);
    }
  };

  const handlePullProfileSync = async () => {
    if (!syncCodeInput.trim()) return;
    setIsSyncingProfile(true);
    try {
      const res = await pullCloudSyncCode(syncCodeInput);
      if (res.success && res.merged) {
        setProfileSyncFeedback(
          `Restored from "${res.code}": +${res.merged.videosMerged} videos, +${res.merged.cardsMerged} flashcards, +${res.merged.roadmapsMerged} roadmaps.`
        );
      } else {
        setProfileSyncFeedback(res.error || 'Could not restore sync code.');
      }
    } finally {
      setIsSyncingProfile(false);
    }
  };

  const handleCopyPortableSyncLink = async () => {
    try {
      const token = exportPortableSyncToken();
      const baseUrl = (urlInput || window.location.origin).split('?')[0];
      const syncUrl = `${baseUrl}?profileSync=${token}`;
      await navigator.clipboard.writeText(syncUrl);
      setProfileSyncFeedback('Copied Portable Sync Link (contains playlists, notes, roadmaps & flashcards)!');
    } catch {
      setProfileSyncFeedback('Failed to copy Portable Sync Link.');
    }
  };

  const handleImportPortableSync = () => {
    if (!syncTokenInput.trim()) return;
    try {
      const merged = importPortableSyncToken(syncTokenInput);
      setSyncTokenInput('');
      setProfileSyncFeedback(
        `Merged portable profile: +${merged.videosMerged} videos, +${merged.cardsMerged} flashcards, +${merged.roadmapsMerged} roadmaps!`
      );
    } catch {
      setProfileSyncFeedback('Invalid sync token or Portable Sync Link.');
    }
  };

  const handleTogglePhoneAlerts = async () => {
    setIsTogglingAlerts(true);
    try {
      if (onToggleMobileAlerts) {
        const next = await onToggleMobileAlerts(!alertsEnabled);
        setAlertsEnabled(next);
        setNotifPermission(getNotificationPermissionState());
        setStatusFeedback(
          next
            ? 'Phone & browser alerts enabled for API changes, new videos & site updates!'
            : 'Phone & browser alerts paused.'
        );
        return;
      }

      if (alertsEnabled) {
        setMobileAlertsEnabled(false);
        setAlertsEnabled(false);
        setStatusFeedback('Phone & browser alerts paused.');
        return;
      }

      const res = await requestMobileAlertPermission();
      setAlertsEnabled(res.enabled);
      setNotifPermission(res.permission);
      if (res.enabled) {
        await dispatchMobileAlert({
          id: `modal-alerts-on-${Date.now()}`,
          title: '📱 Mobile Alerts Enabled',
          message: 'Real-time API changes, new videos & site updates will alert this phone.',
          type: 'success',
          tag: 'devtube-mobile-alerts',
          force: true,
        });
        setStatusFeedback(res.note || 'Phone & browser alerts enabled!');
      } else {
        setStatusFeedback(res.note || 'Could not enable browser notifications.');
      }
    } finally {
      setIsTogglingAlerts(false);
    }
  };

  const handleTestPhoneAlert = async () => {
    const sent = await dispatchMobileAlert({
      id: `modal-test-${Date.now()}`,
      title: '⚡ DevTube Phone Sync Alert',
      message: 'Browser Notification & Service Worker alert pipeline is active!',
      type: 'success',
      tag: 'devtube-mobile-test',
      force: true,
    });
    setStatusFeedback(
      sent
        ? 'Dispatched test alert via Browser Notification & Service Worker!'
        : 'Could not dispatch mobile alert in this environment.'
    );
  };

  const transportBadge =
    liveTransport === 'offline'
      ? { label: 'Offline', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/30' }
      : liveTransport === 'sse' && isConnected
      ? { label: 'Live SSE', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' }
      : isConnected
      ? { label: 'Adaptive Poll', cls: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30' }
      : { label: 'Polling', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/30' };

  return createPortal(
    <div
      className="fixed inset-0 z-[100000] overflow-y-auto p-3 sm:p-6 bg-black/85 backdrop-blur-md flex items-center justify-center animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="relative w-full max-w-lg mx-auto rounded-3xl border border-white/15 bg-gradient-to-b from-[#131726] via-[#0f111a] to-[#090a10] shadow-2xl text-gray-200 overflow-hidden flex flex-col animate-in zoom-in-95 duration-150 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#161a2b]/95 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-cyan-600 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20 shrink-0">
              <Radio size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-bold text-white truncate">
                  Real-Time APK &amp; Cloudflare Sync
                </h3>
                <span
                  className={`text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full border shrink-0 ${transportBadge.cls}`}
                >
                  {transportBadge.label}
                </span>
              </div>
              <p className="text-[11px] text-gray-400 truncate">
                Running on: <strong className="text-gray-200">{activeModeLabel}</strong> • Build <span className="font-mono text-indigo-300">{buildId}</span>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-gray-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            title="Close (Esc)"
          >
            <X size={15} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* Quick Actions: Reload Everything & Reload Cloudflare */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onTriggerGlobalReload('Synced website, Cloudflare & APK')}
              className="py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold transition-all shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw size={14} />
              <span>Reload Website &amp; APK</span>
            </button>

            <button
              type="button"
              onClick={handleCloudflareReloadClick}
              disabled={isReloadingCloudflare}
              className="py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-orange-500/90 to-amber-600/90 hover:from-orange-500 hover:to-amber-500 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-lg shadow-orange-500/15 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Cloud size={14} className={isReloadingCloudflare ? 'animate-spin' : ''} />
              <span>{isReloadingCloudflare ? 'Reloading Cloudflare...' : 'Reload Cloudflare'}</span>
            </button>
          </div>

          {/* Feedback Alert */}
          {statusFeedback && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-2">
              <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
              <span>{statusFeedback}</span>
            </div>
          )}

          {/* Auto-Sync Toggle */}
          <div className="p-3.5 rounded-2xl border border-white/10 bg-white/[0.03] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <Zap size={13} className="text-emerald-400 shrink-0" />
                <span>Instant Auto-Reload on Changes</span>
              </div>
              <p className="text-[11px] text-gray-400 mt-0.5">
                Automatically reloads APK &amp; browsers whenever Cloudflare or website updates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onToggleAutoReload(!autoReload)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                autoReload
                  ? 'bg-emerald-500 text-black'
                  : 'bg-white/10 text-gray-300 hover:bg-white/20'
              }`}
            >
              {autoReload ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Mobile & Browser Push Alerts Toggle */}
          <div className="p-3.5 rounded-2xl border border-cyan-500/25 bg-cyan-950/15 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Bell size={13} className="text-cyan-400 shrink-0" />
                  <span>Phone &amp; Browser Live Alerts</span>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-cyan-200">
                    {notifPermission === 'granted'
                      ? 'Push + SW'
                      : notifPermission === 'denied'
                      ? 'Blocked'
                      : notifPermission === 'unsupported'
                      ? 'SW / In-App'
                      : 'Prompt'}
                  </span>
                </div>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Notifies your phone immediately on API changes, newly synced videos &amp; site updates.
                </p>
              </div>
              <button
                type="button"
                disabled={isTogglingAlerts}
                onClick={() => void handleTogglePhoneAlerts()}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 disabled:opacity-50 ${
                  alertsEnabled
                    ? 'bg-cyan-400 text-black hover:bg-cyan-300'
                    : 'bg-white/10 text-gray-300 hover:bg-white/20'
                }`}
              >
                {alertsEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            {alertsEnabled && (
              <div className="flex items-center justify-between pt-1 border-t border-white/5 text-[11px]">
                <span className="text-cyan-200/80">
                  Service Worker &amp; Notification alerts armed
                </span>
                <button
                  type="button"
                  onClick={() => void handleTestPhoneAlert()}
                  className="text-cyan-300 hover:text-white font-semibold cursor-pointer"
                >
                  Test Phone Alert
                </button>
              </div>
            )}
          </div>

          {/* Live Website URL Linking for APK */}
          <div className="p-4 rounded-2xl border border-indigo-500/30 bg-indigo-950/20 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone size={15} className="text-indigo-400" />
                <h4 className="text-xs font-bold text-white">Connect APK to Live Website</h4>
              </div>
              <button
                type="button"
                onClick={handleCheckUpdateNow}
                disabled={isChecking}
                className="text-[11px] text-indigo-300 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw size={11} className={isChecking ? 'animate-spin' : ''} />
                <span>{isChecking ? 'Checking...' : 'Check Version'}</span>
              </button>
            </div>

            <p className="text-[11px] text-gray-400 leading-relaxed">
              Enter your Cloudflare Workers / Tunnel URL below so the Android APK loads your latest website changes immediately without reinstalling the APK.
            </p>

            {/* Quick-Fill Detected URLs */}
            {(cloudflareStatus.productionUrl || cloudflareStatus.tunnelUrl || cloudflareStatus.localWifiUrl || isCloudflare) && (
              <div className="flex flex-wrap gap-1.5">
                {isCloudflare && typeof window !== 'undefined' && (
                  <button
                    type="button"
                    onClick={() => setUrlInput(window.location.origin)}
                    className="px-2.5 py-1 rounded-lg bg-orange-500/20 hover:bg-orange-500/30 border border-orange-500/30 text-[10px] font-semibold text-orange-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Globe size={10} /> Use Current Cloudflare Site
                  </button>
                )}
                {cloudflareStatus.tunnelUrl && (
                  <button
                    type="button"
                    onClick={() => setUrlInput(cloudflareStatus.tunnelUrl || '')}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-[10px] font-semibold text-emerald-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Cloud size={10} /> Tunnel: {cloudflareStatus.tunnelUrl.replace('https://', '')}
                  </button>
                )}
                {cloudflareStatus.localWifiUrl && (
                  <button
                    type="button"
                    onClick={() => setUrlInput(cloudflareStatus.localWifiUrl || '')}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-[10px] font-semibold text-gray-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Wifi size={10} /> Wi-Fi: {cloudflareStatus.localWifiUrl.replace('http://', '')}
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://tube.<your-name>.workers.dev or trycloudflare.com"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500 font-mono"
              />
              <button
                type="button"
                onClick={handleSaveAndConnect}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
              >
                {isNativeApk ? 'Save & Open Live' : 'Save URL'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyPairUrl}
                className="text-[11px] text-indigo-300 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                {copiedPairLink ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                <span>{copiedPairLink ? 'Copied Pairing Link!' : 'Copy Phone Pairing Link'}</span>
              </button>

              <div className="flex items-center gap-2">
                {!isNativeApk && savedLiveUrl && (
                  <a
                    href={savedLiveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-emerald-300 hover:underline flex items-center gap-1"
                  >
                    <ExternalLink size={11} />
                    <span>Open Live Site</span>
                  </a>
                )}
                {typeof window !== 'undefined' && window.location.hostname !== 'localhost' && /Android/i.test(navigator.userAgent) && (
                  <button
                    type="button"
                    onClick={handleReturnOfflineApk}
                    className="text-[11px] text-amber-300 hover:underline cursor-pointer"
                  >
                    Switch to Offline APK
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Cross-Device Learning Profile Sync (Watch Progress, Flashcards, Playlists & Roadmaps) */}
          <div className="p-4 rounded-2xl border border-purple-500/30 bg-purple-950/15 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles size={14} className="text-purple-400" />
                <h4 className="text-xs font-bold text-white">Cross-Device Study Profile Sync</h4>
              </div>
              <button
                type="button"
                onClick={handleCopyPortableSyncLink}
                className="text-[11px] font-semibold text-purple-300 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <Copy size={11} />
                <span>Copy Portable Sync Link</span>
              </button>
            </div>
            <p className="text-[11px] text-gray-400 leading-relaxed">
              Push your playlists, watch history, roadmaps, and flashcards under a Sync Code or open a Portable Sync Link on your phone/Netlify/APK.
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={syncCodeInput}
                onChange={(e) => setSyncCodeInput(e.target.value.toUpperCase())}
                placeholder="Sync Code (e.g. DEV-94A2)"
                className="flex-1 min-w-[130px] px-3 py-1.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white font-mono placeholder-gray-500 outline-none focus:border-purple-500"
              />
              <button
                type="button"
                onClick={handlePushProfileSync}
                disabled={isSyncingProfile}
                className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Upload size={12} />
                <span>Push</span>
              </button>
              <button
                type="button"
                onClick={handlePullProfileSync}
                disabled={isSyncingProfile || !syncCodeInput.trim()}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Download size={12} />
                <span>Pull</span>
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={syncTokenInput}
                onChange={(e) => setSyncTokenInput(e.target.value)}
                placeholder="Or paste ?profileSync= link / token from another device..."
                className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-black/60 border border-white/15 text-[11px] text-white placeholder-gray-500 outline-none focus:border-purple-500"
              />
              <button
                type="button"
                onClick={handleImportPortableSync}
                disabled={!syncTokenInput.trim()}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer shrink-0"
              >
                Merge
              </button>
            </div>
            {profileSyncFeedback && (
              <div className="text-[11px] text-purple-200 bg-purple-500/15 border border-purple-500/25 rounded-lg px-2.5 py-1.5">
                {profileSyncFeedback}
              </div>
            )}
          </div>

          {/* Unified Real-Time API Activity & Change Feed */}
          <div className="p-3.5 rounded-2xl border border-white/10 bg-black/40 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity size={14} className="text-emerald-400" />
                <h4 className="text-xs font-bold text-white">Live API Activity &amp; Changes</h4>
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-gray-300">
                  {apiEvents.length}
                </span>
              </div>
              {onRefreshApiEvents && (
                <button
                  type="button"
                  onClick={() => onRefreshApiEvents()}
                  className="text-[10px] text-indigo-300 hover:text-white cursor-pointer"
                >
                  Refresh
                </button>
              )}
            </div>

            {apiEvents.length === 0 ? (
              <p className="text-[11px] text-gray-500 py-2">
                Listening on <code className="text-gray-400">/api/events/stream</code> — any API update or website edit appears here in real time.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {apiEvents.slice(0, 12).map((evt) => (
                  <div
                    key={evt.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/5 text-[10px]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`font-mono font-bold px-1.5 py-0.5 rounded shrink-0 ${
                          evt.method === 'POST'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : evt.method === 'DELETE'
                            ? 'bg-rose-500/20 text-rose-300'
                            : evt.method === 'WATCH'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-indigo-500/20 text-indigo-300'
                        }`}
                      >
                        {evt.method}
                      </span>
                      <span className="text-gray-200 truncate font-mono">{evt.path}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-gray-400 shrink-0 font-mono">
                      <span className="text-emerald-400">{evt.status}</span>
                      <span>• {evt.durationMs}ms</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => performCleanReload()}
            className="w-full py-2 px-3 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] text-xs text-gray-300 hover:text-white font-semibold transition-colors cursor-pointer"
          >
            Force Clear Cache &amp; Hard Refresh This Device
          </button>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#11131f] border-t border-white/10 flex items-center justify-between text-[11px] text-gray-400">
          <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
            <Sparkles size={12} />
            <span>100% Real-Time Responsive Sync</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white font-medium cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
