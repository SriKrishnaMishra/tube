import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  Laptop,
  CheckCircle,
  X,
  QrCode,
  Smartphone,
  Copy,
  Check,
  ExternalLink,
  Wifi,
  Sparkles,
  ArrowRight,
  RefreshCw,
  Info,
  Apple,
  Radio,
  Share2,
} from 'lucide-react';
import { buildSyncSnapshot } from '../utils/cloudSync';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface NetworkInfoResponse {
  hostname?: string;
  primaryIp?: string;
  allIps?: string[];
  port?: number;
  mobileUrl?: string;
  localWifiUrl?: string;
  cloudflareUrl?: string;
  productionUrl?: string;
}

interface InstallAppButtonProps {
  initialTab?: 'mobile' | 'laptop';
  className?: string;
  variant?: 'header' | 'sidebar' | 'full';
}

export function InstallAppButton({ className = '', variant = 'sidebar' }: InstallAppButtonProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'mobile' | 'laptop'>('mobile');

  // Network and QR Code State
  const [detectedIp, setDetectedIp] = useState<string>(() =>
    typeof window !== 'undefined' && window.location.hostname !== 'localhost'
      ? window.location.hostname
      : '127.0.0.1'
  );
  const [allIps, setAllIps] = useState<string[]>(['127.0.0.1']);
  const [port, setPort] = useState<number>(3000);
  const [cloudflareUrl, setCloudflareUrl] = useState<string>('');
  const [productionUrl, setProductionUrl] = useState<string>('');
  const [urlMode, setUrlMode] = useState<'apk' | 'cloudflare' | 'local'>('apk');
  const [includeProgressSnapshot, setIncludeProgressSnapshot] = useState<boolean>(true);
  const [customUrl, setCustomUrl] = useState<string>('');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [isEditingUrl, setIsEditingUrl] = useState(false);

  // Fetch host's local network IP and active Cloudflare tunnel from backend
  const fetchNetworkInfo = useCallback(async () => {
    try {
      const res = await fetch('/api/network-info');
      if (res.ok) {
        const data: NetworkInfoResponse = await res.json();
        if (data.primaryIp) setDetectedIp(data.primaryIp);
        if (data.allIps && data.allIps.length > 0) setAllIps(data.allIps);
        if (data.port) setPort(data.port);
        if (data.cloudflareUrl) {
          setCloudflareUrl(data.cloudflareUrl);
        }
        if (data.productionUrl) {
          setProductionUrl(data.productionUrl);
        }
      }
    } catch (e) {
      console.warn('Could not fetch network info, using local Wi-Fi fallback:', e);
    }
  }, []);

  useEffect(() => {
    fetchNetworkInfo();
  }, [fetchNetworkInfo]);

  const APK_RELEASE_URL = 'https://github.com/SriKrishnaMishra/tube/releases/latest/download/DevTube.apk';

  // Determine active mobile URL (with optional compressed state snapshot for seamless QR phone sync)
  const activeBaseUrl =
    urlMode === 'apk'
      ? APK_RELEASE_URL
      : urlMode === 'cloudflare'
      ? productionUrl ||
        cloudflareUrl ||
        (typeof window !== 'undefined' && window.location.hostname !== 'localhost'
          ? window.location.origin
          : `http://${detectedIp}:${port}`)
      : `http://${detectedIp}:${port}`;

  const mobileSyncUrl = (() => {
    if (customUrl.trim()) return customUrl.trim();
    if (urlMode === 'apk' || !includeProgressSnapshot || typeof window === 'undefined') {
      return activeBaseUrl;
    }
    try {
      const snap = buildSyncSnapshot();
      const compact = {
        version: snap.version,
        exportedAt: snap.exportedAt,
        customVideos: snap.customVideos.slice(0, 6),
        trackedPlaylists: {},
        watchHistory: snap.watchHistory.slice(0, 12),
        roadmaps: snap.roadmaps.slice(0, 4),
        flashcards: snap.flashcards.slice(0, 16),
        studyStreak: snap.studyStreak,
        theme: snap.theme,
      };
      const bytes = new TextEncoder().encode(JSON.stringify(compact));
      let binary = '';
      bytes.forEach((b) => {
        binary += String.fromCharCode(b);
      });
      const token = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      if (token.length <= 2200) {
        const sep = activeBaseUrl.includes('?') ? '&' : '?';
        return `${activeBaseUrl}${sep}profileSync=${token}`;
      }
    } catch {}
    return activeBaseUrl;
  })();

  const mobileUrl = mobileSyncUrl;

  // Generate high-resolution, perfectly square QR code lazily only when modal is open
  useEffect(() => {
    if (!showModal) return;
    let isCurrent = true;
    import('qrcode')
      .then((mod) =>
        mod.default.toDataURL(mobileUrl, {
          width: 400,
          margin: 1,
          errorCorrectionLevel: 'M',
          color: {
            dark: '#000000',
            light: '#ffffff',
          },
        })
      )
      .then((url) => {
        if (isCurrent) setQrCodeDataUrl(url);
      })
      .catch((err) => {
        console.error('Failed to generate QR code:', err);
      });

    return () => {
      isCurrent = false;
    };
  }, [mobileUrl, showModal]);

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true);
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    });

    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
    };
  }, []);

  const openModal = (tab: 'mobile' | 'laptop') => {
    setActiveTab(tab);
    setShowModal(true);
  };

  const handleLaptopInstallClick = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setIsInstalled(true);
        }
        setDeferredPrompt(null);
      } catch (err) {
        openModal('laptop');
      }
    } else {
      openModal('laptop');
    }
  };

  const copyMobileLink = async () => {
    try {
      await navigator.clipboard.writeText(mobileUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      console.warn('Could not copy link to clipboard', e);
    }
  };

  useEffect(() => {
    if (!showModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showModal]);

  return (
    <>
      {/* Sleek, Non-Intrusive Sidebar Trigger Item */}
      {variant === 'sidebar' && (
        <button
          onClick={() => openModal('mobile')}
          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all text-left cursor-pointer border border-white/5 bg-white/[0.02] hover:bg-white/[0.06] hover:border-emerald-500/30 text-gray-300 hover:text-white group ${className}`}
          title="Open Mobile Stream QR Scanner"
        >
          <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0 group-hover:scale-105 group-hover:bg-emerald-500/25 transition-all">
            <Smartphone size={14} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-white flex items-center gap-1.5 truncate">
              <span>Mobile Stream</span>
              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                PWA
              </span>
            </div>
            <p className="text-[10px] text-gray-400 truncate">Scan QR for phone</p>
          </div>
          <QrCode size={14} className="text-gray-400 group-hover:text-emerald-400 shrink-0 transition-colors" />
        </button>
      )}

      {/* Header Variant */}
      {variant === 'header' && (
        <button
          onClick={() => openModal('mobile')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 hover:bg-white/5 text-gray-300 hover:text-white text-xs font-semibold transition-colors cursor-pointer shrink-0 ${className}`}
          title="Open mobile scanner"
        >
          <Smartphone size={13} className="text-emerald-400" />
          <span>Mobile Stream</span>
        </button>
      )}

      {/* Modern, Beautiful, Elegant Redesigned Mobile Scanner Modal (Portaled to document.body to avoid sidebar CSS transform trapping) */}
      {showModal && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[100000] overflow-y-auto p-3 sm:p-6 bg-black/85 backdrop-blur-md flex items-center justify-center animate-in fade-in duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowModal(false);
          }}
        >
          <div
            className="relative w-full max-w-[420px] mx-auto rounded-3xl border border-white/15 bg-gradient-to-b from-[#131622] via-[#0f111a] to-[#0a0b12] shadow-2xl text-gray-200 overflow-hidden flex flex-col animate-in zoom-in-95 duration-150 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header: Spacious, Un-truncated, Minimalist Circular Close */}
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#161a29]/95 border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20 shrink-0">
                  {activeTab === 'mobile' ? <Smartphone size={18} /> : <Laptop size={18} />}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <h3 className="text-sm sm:text-base font-bold text-white truncate">
                      {activeTab === 'mobile' ? 'Stream on Phone' : 'Install DevTube App'}
                    </h3>
                    <span className="text-[9px] sm:text-[10px] font-extrabold uppercase px-1.5 sm:px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                      PWA
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-400 truncate">
                    100% ad-free full-screen stream on your device
                  </p>
                </div>
              </div>

              {/* Minimalist, Circular Close Button */}
              <button
                onClick={() => setShowModal(false)}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/10 hover:bg-white/20 text-gray-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Close modal (Esc)"
              >
                <X size={15} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 space-y-4">
              {/* Segmented Tab Switcher */}
              <div className="flex items-center p-1 rounded-2xl bg-black/50 border border-white/10 text-xs font-bold">
                <button
                  onClick={() => setActiveTab('mobile')}
                  className={`flex-1 py-1.5 sm:py-2 px-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    activeTab === 'mobile'
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <Smartphone size={14} />
                  <span>Mobile Phone</span>
                </button>

                <button
                  onClick={() => setActiveTab('laptop')}
                  className={`flex-1 py-1.5 sm:py-2 px-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    activeTab === 'laptop'
                      ? 'bg-indigo-600 text-white shadow'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <Laptop size={14} />
                  <span>Desktop / Laptop</span>
                </button>
              </div>

              {/* TAB 1: Mobile Phone QR Scanner */}
              {activeTab === 'mobile' && (
                <div className="space-y-3.5 animate-in fade-in duration-150">
                  {/* Connection Selector (APK / Live Web / Local Wi-Fi) */}
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/40 border border-white/10 text-[11px]">
                    <button
                      onClick={() => {
                        setCustomUrl('');
                        setUrlMode('apk');
                      }}
                      className={`py-1.5 px-2 rounded-lg font-bold transition-all flex items-center justify-center gap-1 cursor-pointer truncate ${
                        urlMode === 'apk'
                          ? 'bg-indigo-600 text-white shadow'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      <Download size={12} className="shrink-0" />
                      <span className="truncate">APK</span>
                    </button>
                    <button
                      onClick={() => {
                        setCustomUrl('');
                        setUrlMode('cloudflare');
                      }}
                      className={`py-1.5 px-2 rounded-lg font-bold transition-all flex items-center justify-center gap-1 cursor-pointer truncate ${
                        urlMode === 'cloudflare'
                          ? 'bg-emerald-600 text-white shadow'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      <Sparkles size={12} className="text-emerald-300 shrink-0" />
                      <span className="truncate">{cloudflareUrl ? 'Tunnel' : 'Web'}</span>
                    </button>
                    <button
                      onClick={() => {
                        setCustomUrl('');
                        setUrlMode('local');
                      }}
                      className={`py-1.5 px-2 rounded-lg font-bold transition-all flex items-center justify-center gap-1 cursor-pointer truncate ${
                        urlMode === 'local'
                          ? 'bg-slate-700 text-white shadow'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      <Wifi size={12} className="shrink-0" />
                      <span className="truncate">Wi-Fi</span>
                    </button>
                  </div>

                  {/* Snapshot Transfer Toggle (Web / Local Wi-Fi) */}
                  {urlMode !== 'apk' && (
                    <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-white/10 bg-black/35 text-[11px] text-gray-300 cursor-pointer">
                      <span>Include Watch History, Streak &amp; Cards in QR</span>
                      <input
                        type="checkbox"
                        checked={includeProgressSnapshot}
                        onChange={(e) => setIncludeProgressSnapshot(e.target.checked)}
                        className="accent-[#0D99FF] cursor-pointer"
                      />
                    </label>
                  )}

                  {/* Clean, Non-Overflowing QR Code Card */}
                  <div className="p-3 sm:p-4 rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-black/40 flex flex-col items-center text-center w-full overflow-hidden">
                    <div className="w-36 h-36 sm:w-44 sm:h-44 max-w-[75%] aspect-square p-2 bg-white rounded-2xl shadow-xl flex items-center justify-center mx-auto my-1 border-2 border-emerald-400/30 overflow-hidden shrink-0">
                      {qrCodeDataUrl ? (
                        <img
                          src={qrCodeDataUrl}
                          alt="Scan QR Code to open on mobile"
                          className="w-full h-full object-contain block select-none"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-gray-100 text-gray-700">
                          <RefreshCw className="animate-spin text-emerald-600 mb-2" size={20} />
                          <span className="text-[11px] font-semibold">Generating QR...</span>
                        </div>
                      )}
                    </div>

                    <p className="text-[11px] sm:text-xs text-emerald-300 font-semibold mt-2.5 flex items-center justify-center gap-1.5 max-w-full px-2 text-center">
                      <QrCode size={13} className="shrink-0" />
                      <span className="truncate">
                        {urlMode === 'apk'
                          ? 'Scan with phone camera to download DevTube.apk'
                          : 'Point your camera to stream on phone'}
                      </span>
                    </p>

                    {/* URL Bar & Actions (Responsive & Stackable) */}
                    <div className="w-full mt-3 overflow-hidden">
                      {isEditingUrl ? (
                        <div className="flex items-center gap-1.5 mb-2 w-full">
                          <input
                            type="text"
                            value={customUrl || mobileUrl}
                            onChange={(e) => setCustomUrl(e.target.value)}
                            placeholder="https://..."
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/20 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                          />
                          <button
                            onClick={() => setIsEditingUrl(false)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer shrink-0"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <div className="p-2 sm:p-2.5 rounded-xl bg-black/60 border border-white/10 space-y-1.5 w-full overflow-hidden">
                          <div className="text-[11px] font-mono text-emerald-300 truncate select-all text-left px-1">
                            {mobileUrl}
                          </div>
                          <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-white/5">
                            <button
                              onClick={() => setIsEditingUrl(!isEditingUrl)}
                              className="text-[11px] text-indigo-400 hover:underline cursor-pointer shrink-0"
                            >
                              Edit Link
                            </button>
                            <div className="flex items-center gap-1.5 font-sans shrink-0">
                              <button
                                onClick={copyMobileLink}
                                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors flex items-center gap-1 text-[11px] font-semibold cursor-pointer shrink-0"
                              >
                                {copied ? (
                                  <>
                                    <Check size={11} className="text-emerald-400" />
                                    <span className="text-emerald-400">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy size={11} />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                              <a
                                href={mobileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors flex items-center gap-1 text-[11px] font-semibold cursor-pointer shrink-0"
                              >
                                <ExternalLink size={11} />
                                <span>Open</span>
                              </a>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-end text-[11px] text-gray-400 mt-2 px-1">
                        {qrCodeDataUrl && (
                          <a
                            href={qrCodeDataUrl}
                            download="DevTube-Mobile-QR.png"
                            className="text-gray-400 hover:text-emerald-300 transition-colors flex items-center gap-1 font-medium text-[11px]"
                          >
                            <Download size={11} />
                            <span>Download QR PNG</span>
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Clean Responsive 3-Step Guide */}
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-center">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col items-center">
                      <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-emerald-500/20 text-emerald-400 font-bold text-[10px] sm:text-xs flex items-center justify-center mb-1">
                        1
                      </div>
                      <span className="text-[11px] sm:text-xs font-bold text-white leading-tight">Scan QR</span>
                      <span className="text-[9px] sm:text-[10px] text-gray-400">Camera</span>
                    </div>

                    <div className="p-2 sm:p-2.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col items-center">
                      <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-cyan-500/20 text-cyan-400 font-bold text-[10px] sm:text-xs flex items-center justify-center mb-1">
                        2
                      </div>
                      <span className="text-[11px] sm:text-xs font-bold text-white leading-tight">Open Link</span>
                      <span className="text-[9px] sm:text-[10px] text-gray-400">Browser</span>
                    </div>

                    <div className="p-2 sm:p-2.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col items-center">
                      <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-purple-500/20 text-purple-400 font-bold text-[10px] sm:text-xs flex items-center justify-center mb-1">
                        3
                      </div>
                      <span className="text-[11px] sm:text-xs font-bold text-white leading-tight">Add Home</span>
                      <span className="text-[9px] sm:text-[10px] text-gray-400">Ad-Free</span>
                    </div>
                  </div>

                  {/* Standalone APK Info */}
                  <div className="p-3 rounded-2xl border border-indigo-500/30 bg-indigo-500/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white flex items-center gap-1.5 truncate">
                        <span>Android APK (Live Sync + Offline Ready)</span>
                      </div>
                      <p className="text-[11px] text-gray-300 mt-0.5 line-clamp-1">
                        Updates automatically with website changes &amp; works offline anytime.
                      </p>
                    </div>
                    <a
                      href="https://github.com/SriKrishnaMishra/tube/releases/latest/download/DevTube.apk"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full sm:w-auto text-center justify-center px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shrink-0 flex items-center gap-1 cursor-pointer shadow-sm"
                    >
                      <Download size={11} />
                      <span>Get APK</span>
                    </a>
                  </div>
                </div>
              )}

              {/* TAB 2: Laptop / Desktop Install */}
              {activeTab === 'laptop' && (
                <div className="space-y-3 animate-in fade-in duration-150">
                  <div className="p-4 rounded-2xl border border-indigo-500/30 bg-indigo-500/10">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <Laptop size={16} className="text-indigo-400" />
                        <h4 className="text-xs font-bold text-white">Browser App Install</h4>
                      </div>
                      {deferredPrompt && (
                        <button
                          onClick={handleLaptopInstallClick}
                          className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                        >
                          Install Now
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-gray-300 leading-relaxed">
                      Click the <strong>Install App icon (🖥️ ⬇️)</strong> in your browser address bar or menu ⋮ → <strong>&quot;Install DevTube as app&quot;</strong>.
                    </p>
                    <p className="text-[10px] text-emerald-400 mt-2 font-semibold">
                      ✓ Creates desktop shortcut & runs in distraction-free window without browser tabs.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-2xl border border-white/10 bg-white/[0.02]">
                    <h4 className="text-xs font-bold text-white mb-1">1-Click Desktop Launcher</h4>
                    <p className="text-xs text-gray-400">
                      Double-click <code className="px-1.5 py-0.5 rounded bg-white/10 text-indigo-300 font-mono">Launch_App.bat</code> in the project folder to start everything automatically.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 bg-[#121420] border-t border-white/10 flex items-center justify-between">
              <span className="text-[10px] text-gray-400 flex items-center gap-1.5">
                <Sparkles size={12} className="text-emerald-400" />
                <span>Zero Ads • PWA Full-Screen</span>
              </span>
              <button
                onClick={() => setShowModal(false)}
                className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs text-white font-bold transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
