import { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Link2,
  X,
  Play,
  BookmarkPlus,
  Check,
  Clipboard,
  Sparkles,
  ShieldCheck,
  Tv,
  AlertCircle,
  RefreshCw,
  Trash2,
  Crown,
} from 'lucide-react';
import { ContentRecord } from '../types';
import {
  extractYouTubeVideoId,
  extractYouTubeStartTime,
  fetchYouTubeOEmbed,
  isYouTubePremiumOrMusicUrl,
} from '../universalYouTubeSearch';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';
import {
  saveCustomVideo,
  getStoredCustomVideos,
  deleteStoredCustomVideo,
  CUSTOM_VIDEOS_UPDATED_EVENT,
} from '../utils/customVideoStorage';
import { formatDuration } from '../utils/watchHistory';

interface PasteLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPlayInModal: (record: ContentRecord) => void;
  onVideoAdded?: (record: ContentRecord) => void;
}

const TECH_DOMAINS = [
  'AI & Machine Learning',
  'Web Development',
  'Cloud & DevOps',
  'Programming Languages',
  'Software Engineering Practice',
  'Security & Data',
  'Emerging Tech',
  'Mobile Development',
];

export function PasteLinkModal({
  isOpen,
  onClose,
  onPlayInModal,
  onVideoAdded,
}: PasteLinkModalProps) {
  const [urlInput, setUrlInput] = useState('');
  const [detectedId, setDetectedId] = useState<string | null>(null);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [isPremium, setIsPremium] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customAuthor, setCustomAuthor] = useState('');
  const [isLoadingMeta, setIsLoadingMeta] = useState(false);
  const [selectedDomain, setSelectedDomain] = useState<string>('AI & Machine Learning');
  const [isSaved, setIsSaved] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [recentLinks, setRecentLinks] = useState<ContentRecord[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const refreshRecentLinks = useCallback(() => {
    setRecentLinks(getStoredCustomVideos().slice(0, 6));
  }, []);

  // Auto-focus input & load recent links on open
  useEffect(() => {
    if (isOpen) {
      refreshRecentLinks();
      setTimeout(() => inputRef.current?.focus(), 100);
      setIsSaved(false);
      setErrorMessage(null);
    }
  }, [isOpen, refreshRecentLinks]);

  useEffect(() => {
    window.addEventListener(CUSTOM_VIDEOS_UPDATED_EVENT, refreshRecentLinks);
    return () => window.removeEventListener(CUSTOM_VIDEOS_UPDATED_EVENT, refreshRecentLinks);
  }, [refreshRecentLinks]);

  // Handle URL change & auto-detect video ID + metadata
  const handleInputChange = useCallback((value: string) => {
    setUrlInput(value);
    setErrorMessage(null);
    setIsSaved(false);

    const vidId = extractYouTubeVideoId(value);
    setDetectedId(vidId);
    setStartTime(extractYouTubeStartTime(value));
    setIsPremium(isYouTubePremiumOrMusicUrl(value));

    if (vidId) {
      setIsLoadingMeta(true);
      fetchYouTubeOEmbed(vidId)
        .then((meta) => {
          if (meta) {
            setCustomTitle(meta.title);
            setCustomAuthor(meta.author);
          } else {
            setCustomTitle(`YouTube Masterclass (${vidId})`);
            setCustomAuthor('YouTube Creator');
          }
        })
        .catch(() => {
          setCustomTitle(`YouTube Masterclass (${vidId})`);
          setCustomAuthor('YouTube Creator');
        })
        .finally(() => {
          setIsLoadingMeta(false);
        });
    } else {
      setCustomTitle('');
      setCustomAuthor('');
      setIsLoadingMeta(false);
    }
  }, []);

  // Quick Paste from Clipboard
  const handlePasteClipboard = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        const text = await navigator.clipboard.readText();
        if (text) {
          handleInputChange(text.trim());
        }
      }
    } catch (err) {
      console.warn('Clipboard read error:', err);
      setErrorMessage('Tap inside the URL box and paste manually (browser blocked auto-read).');
    }
  };

  // Build canonical ContentRecord
  const buildRecord = useCallback((): ContentRecord | null => {
    if (!detectedId) return null;

    return {
      id: `custom-${detectedId}-${Date.now()}`,
      videoId: detectedId,
      title: customTitle.trim() || `YouTube Video (${detectedId})`,
      channel: customAuthor.trim() || 'YouTube Creator',
      domain: selectedDomain,
      category: 'Custom Masterclasses',
      subcategoryId: 1,
      duration: 600,
      timestamp: Date.now(),
      source: 'search',
      thumbnailUrl: getVideoThumbnail(detectedId),
      url: `https://www.youtube.com/watch?v=${detectedId}`,
      startTime: startTime ?? undefined,
      isPremiumLink: isPremium,
      tags: ['custom-stream', selectedDomain.toLowerCase().split(' ')[0]],
    };
  }, [detectedId, customTitle, customAuthor, selectedDomain, startTime, isPremium]);

  // Action 1: Stream Ad-Free Now in Portal
  const handleStreamNow = () => {
    const record = buildRecord();
    if (!record) {
      setErrorMessage('Please enter a valid YouTube, YouTube Premium, Shorts, or Music video link.');
      return;
    }

    const saved = saveCustomVideo(record);
    if (onVideoAdded) onVideoAdded(saved);

    onPlayInModal(saved);
    onClose();
    setUrlInput('');
    setDetectedId(null);
  };

  // Action 2: Save to Website Library (syncs across APK & browsers too)
  const handleSaveToLibrary = () => {
    const record = buildRecord();
    if (!record) {
      setErrorMessage('Please enter a valid YouTube, YouTube Premium, Shorts, or Music video link.');
      return;
    }

    const saved = saveCustomVideo(record);
    if (onVideoAdded) onVideoAdded(saved);

    setIsSaved(true);
    setTimeout(() => {
      setUrlInput('');
      setDetectedId(null);
      setIsSaved(false);
      refreshRecentLinks();
    }, 900);
  };

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100000] overflow-y-auto p-3 sm:p-6 bg-black/85 backdrop-blur-md flex items-center justify-center animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="relative w-full max-w-lg mx-auto rounded-3xl border border-white/15 bg-gradient-to-b from-[#141724] via-[#0f111a] to-[#0a0b12] shadow-2xl text-gray-200 overflow-hidden flex flex-col animate-in zoom-in-95 duration-150 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#161a29]/95 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/25 shrink-0">
              <Link2 size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-bold text-white truncate">
                  Paste &amp; Stream Any Video
                </h3>
                <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                  Ad-Free
                </span>
              </div>
              <p className="text-[11px] text-gray-400 truncate">
                YouTube, YouTube Premium, YouTube Music, Shorts &amp; Live
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-gray-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            title="Close modal (Esc)"
          >
            <X size={15} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* Input Box with Clipboard Paste Button */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-gray-300">
                Paste YouTube or Premium Video Link / ID
              </label>
              <button
                type="button"
                onClick={handlePasteClipboard}
                className="px-2.5 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-[11px] text-indigo-300 hover:text-white flex items-center gap-1 font-semibold transition-colors cursor-pointer"
                title="Paste from clipboard"
              >
                <Clipboard size={12} />
                <span>Paste Clipboard</span>
              </button>
            </div>

            <div className="relative flex items-center">
              <input
                ref={inputRef}
                type="text"
                value={urlInput}
                onChange={(e) => handleInputChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleStreamNow();
                }}
                placeholder="https://youtube.com/watch?v=... or music.youtube.com/..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500 font-mono pr-9"
              />
              {urlInput && (
                <button
                  type="button"
                  onClick={() => handleInputChange('')}
                  className="absolute right-2.5 p-1 rounded-md text-gray-400 hover:text-white transition-colors cursor-pointer"
                  title="Clear input"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {errorMessage && (
              <p className="text-xs text-rose-400 flex items-center gap-1.5 mt-1 font-medium">
                <AlertCircle size={12} className="shrink-0" />
                <span>{errorMessage}</span>
              </p>
            )}
          </div>

          {/* Live Detected Preview Card */}
          {detectedId ? (
            <div className="p-3.5 rounded-2xl border border-indigo-500/30 bg-gradient-to-r from-indigo-950/40 via-purple-950/20 to-slate-900/60 space-y-3 animate-in fade-in duration-200">
              <div className="flex items-center gap-3.5">
                <div className="relative w-28 sm:w-32 aspect-video rounded-xl bg-black overflow-hidden shrink-0 border border-white/10 shadow-md">
                  <img
                    src={getVideoThumbnail(detectedId)}
                    alt="Video thumbnail"
                    className="w-full h-full object-cover"
                    onError={(e) => handleThumbnailError(e, detectedId)}
                  />
                  <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                    <div className="w-7 h-7 rounded-full bg-emerald-500 text-black flex items-center justify-center shadow">
                      <Play size={12} fill="black" className="ml-0.5" />
                    </div>
                  </div>
                  {startTime !== null && (
                    <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/85 text-[9px] font-mono text-white">
                      {formatDuration(startTime)}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  {isLoadingMeta ? (
                    <div className="flex items-center gap-2 text-xs text-indigo-300">
                      <RefreshCw size={12} className="animate-spin" />
                      <span>Fetching video details...</span>
                    </div>
                  ) : (
                    <>
                      <input
                        type="text"
                        value={customTitle}
                        onChange={(e) => setCustomTitle(e.target.value)}
                        placeholder="Video title"
                        className="w-full bg-black/40 border border-white/10 focus:border-indigo-500 rounded-lg px-2 py-1 text-xs font-bold text-white outline-none"
                      />
                      <input
                        type="text"
                        value={customAuthor}
                        onChange={(e) => setCustomAuthor(e.target.value)}
                        placeholder="Creator / Channel name"
                        className="w-full bg-black/40 border border-white/10 focus:border-indigo-500 rounded-lg px-2 py-1 text-[11px] text-gray-300 outline-none"
                      />
                    </>
                  )}
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-semibold">
                      ID: {detectedId}
                    </span>
                    {isPremium && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-semibold flex items-center gap-1">
                        <Crown size={9} /> Premium / Music Stream
                      </span>
                    )}
                    <span className="text-[9px] text-emerald-400 font-medium flex items-center gap-1">
                      <ShieldCheck size={10} /> Ad-Free In-Portal
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-2xl border border-dashed border-white/10 bg-white/[0.02] text-center space-y-1">
              <Tv size={20} className="text-gray-500 mx-auto" />
              <p className="text-xs text-gray-300 font-semibold">Ready for Any YouTube or Premium Video</p>
              <p className="text-[11px] text-gray-500 max-w-sm mx-auto">
                Copy any share link from YouTube, YouTube Premium, or YouTube Music and paste above. It plays inside DevTube with zero ads &amp; syncs across your phone APK.
              </p>
            </div>
          )}

          {/* Domain Category Selector */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-gray-300">
              Save to Tech Domain (Synced across Website &amp; APK)
            </label>
            <select
              value={selectedDomain}
              onChange={(e) => setSelectedDomain(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              {TECH_DOMAINS.map((domain) => (
                <option key={domain} value={domain} className="bg-slate-900 text-white">
                  {domain}
                </option>
              ))}
            </select>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleStreamNow}
              disabled={!detectedId}
              className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold transition-all shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play size={14} fill="currentColor" />
              <span>Stream Ad-Free Now</span>
            </button>

            <button
              type="button"
              onClick={handleSaveToLibrary}
              disabled={!detectedId || isSaved}
              className={`py-2.5 px-4 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                isSaved
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-white/10 hover:bg-white/15 border-white/15 text-white disabled:opacity-40 disabled:cursor-not-allowed'
              }`}
            >
              {isSaved ? (
                <>
                  <Check size={14} className="text-emerald-400" />
                  <span>Added &amp; Synced!</span>
                </>
              ) : (
                <>
                  <BookmarkPlus size={14} />
                  <span>Add to Website Library</span>
                </>
              )}
            </button>
          </div>

          {/* Recently Added Links Quick Shelf */}
          {recentLinks.length > 0 && (
            <div className="pt-3 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-gray-400">
                <span>Your Pasted Videos ({recentLinks.length})</span>
                <span className="text-emerald-400">Saved on Website</span>
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {recentLinks.map((vid) => (
                  <div
                    key={vid.videoId}
                    onClick={() => {
                      onPlayInModal(vid);
                      onClose();
                    }}
                    className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 hover:border-indigo-500/30 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <img
                        src={getVideoThumbnail(vid)}
                        alt={vid.title}
                        className="w-16 aspect-video rounded-lg object-cover bg-black shrink-0"
                        onError={(e) => handleThumbnailError(e, vid.videoId)}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate group-hover:text-emerald-300 transition-colors">
                          {vid.title}
                        </p>
                        <p className="text-[10px] text-gray-400 truncate">
                          {vid.channel} • {vid.domain}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 text-[10px] font-bold">
                        Play
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteStoredCustomVideo(vid.videoId);
                        }}
                        className="p-1.5 rounded-lg text-gray-500 hover:text-rose-400 hover:bg-white/5 transition-colors cursor-pointer"
                        title="Remove video"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Guarantee */}
        <div className="px-5 py-3 bg-[#11131f] border-t border-white/10 flex items-center justify-between text-[11px] text-gray-400">
          <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
            <Sparkles size={12} />
            <span>Zero Ads • Auto-Syncs to APK &amp; Web</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white font-medium transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
