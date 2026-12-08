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
  ListVideo,
  Video,
} from 'lucide-react';
import { ContentRecord } from '../types';
import {
  extractYouTubeVideoId,
  extractYouTubeStartTime,
  extractYouTubePlaylistId,
  fetchYouTubeOEmbed,
  fetchYouTubePlaylistVideos,
  fetchYouTubeRelatedVideos,
  isYouTubePremiumOrMusicUrl,
} from '../universalYouTubeSearch';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';
import {
  saveCustomVideo,
  getStoredCustomVideos,
  deleteStoredCustomVideo,
  CUSTOM_VIDEOS_UPDATED_EVENT,
  PLAYLISTS_UPDATED_EVENT,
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

export { PLAYLISTS_UPDATED_EVENT };

export function PasteLinkModal({
  isOpen,
  onClose,
  onPlayInModal,
  onVideoAdded,
}: PasteLinkModalProps) {
  const [mode, setMode] = useState<'single' | 'playlist'>('single');

  // Single video state
  const [urlInput, setUrlInput] = useState('');
  const [detectedId, setDetectedId] = useState<string | null>(null);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [isPremium, setIsPremium] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customAuthor, setCustomAuthor] = useState('');
  const [isLoadingMeta, setIsLoadingMeta] = useState(false);

  // Full Playlist 1-URL importer state
  const [playlistInput, setPlaylistInput] = useState('');
  const [playlistLoading, setPlaylistLoading] = useState(false);
  const [resolvedPlaylist, setResolvedPlaylist] = useState<{
    playlistId: string;
    title: string;
    author: string;
    videos: ContentRecord[];
  } | null>(null);

  const [selectedDomain, setSelectedDomain] = useState<string>('AI & Machine Learning');
  const [includeRelated, setIncludeRelated] = useState<boolean>(true);
  const [relatedPreview, setRelatedPreview] = useState<ContentRecord[]>([]);
  const [loadingRelatedPreview, setLoadingRelatedPreview] = useState<boolean>(false);
  const [isSaved, setIsSaved] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [recentLinks, setRecentLinks] = useState<ContentRecord[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const refreshRecentLinks = useCallback(() => {
    setRecentLinks(getStoredCustomVideos().slice(0, 6));
  }, []);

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

  // Handle single URL change (also auto-switches tab if pure playlist URL is pasted!)
  const handleInputChange = useCallback((value: string) => {
    setUrlInput(value);
    setErrorMessage(null);
    setIsSaved(false);

    const plId = extractYouTubePlaylistId(value);
    const vidId = extractYouTubeVideoId(value);

    // If user pasted a pure playlist URL (no single v= video), switch automatically to Playlist tab and fetch!
    if (plId && !vidId) {
      setMode('playlist');
      setPlaylistInput(value);
      return;
    }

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

  // Resolve full YouTube playlist from 1 URL
  const handleFetchPlaylist = useCallback(
    async (rawOverride?: string) => {
      const target = (rawOverride ?? playlistInput).trim();
      if (!target) return;

      const plId = extractYouTubePlaylistId(target);
      if (!plId) {
        setErrorMessage('Please paste a valid YouTube playlist URL (containing ?list=PL...) or Playlist ID.');
        return;
      }

      setErrorMessage(null);
      setIsSaved(false);
      setPlaylistLoading(true);
      try {
        const result = await fetchYouTubePlaylistVideos(target, selectedDomain);
        if (!result.videos || result.videos.length === 0) {
          setErrorMessage('No public videos were found in this playlist. Check that the playlist is Public or Unlisted.');
          setResolvedPlaylist(null);
        } else {
          setResolvedPlaylist({
            playlistId: result.playlistId,
            title: result.title,
            author: result.author,
            videos: result.videos,
          });
        }
      } catch (err: any) {
        setErrorMessage('Could not load playlist right now. Check the URL and try again.');
        setResolvedPlaylist(null);
      } finally {
        setPlaylistLoading(false);
      }
    },
    [playlistInput, selectedDomain]
  );

  // Auto-fetch live YouTube recommended videos whenever a single video ID is detected
  useEffect(() => {
    if (!detectedId) {
      setRelatedPreview([]);
      setLoadingRelatedPreview(false);
      return;
    }
    const controller = new AbortController();
    setLoadingRelatedPreview(true);
    fetchYouTubeRelatedVideos(detectedId, selectedDomain, controller.signal, 10)
      .then((items) => {
        if (!controller.signal.aborted) {
          setRelatedPreview(items);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingRelatedPreview(false);
        }
      });
    return () => controller.abort();
  }, [detectedId, selectedDomain]);

  // Auto-trigger fetch if switched via pure playlist URL
  useEffect(() => {
    if (mode === 'playlist' && playlistInput && extractYouTubePlaylistId(playlistInput) && !resolvedPlaylist && !playlistLoading) {
      handleFetchPlaylist(playlistInput);
    }
  }, [mode, playlistInput]);

  // Quick Paste from Clipboard
  const handlePasteClipboard = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        const text = (await navigator.clipboard.readText()).trim();
        if (text) {
          if (mode === 'playlist' || (extractYouTubePlaylistId(text) && !extractYouTubeVideoId(text))) {
            setMode('playlist');
            setPlaylistInput(text);
            handleFetchPlaylist(text);
          } else {
            handleInputChange(text);
          }
        }
      }
    } catch {
      setErrorMessage('Tap inside the URL box and paste manually (browser blocked auto-read).');
    }
  };

  // Persist imported full playlist into ChannelHub storage + customVideoStorage
  const persistResolvedPlaylist = useCallback(() => {
    if (!resolvedPlaylist || resolvedPlaylist.videos.length === 0) return [];
    const savedList = resolvedPlaylist.videos.map((v, idx) =>
      saveCustomVideo(
        {
          ...v,
          domain: selectedDomain,
          playlistId: resolvedPlaylist.playlistId,
          playlistTitle: resolvedPlaylist.title,
        },
        { syncToServer: idx < 5 }
      )
    );

    if (onVideoAdded) {
      savedList.slice(0, 15).forEach((v) => onVideoAdded(v));
    }

    // Also save as a tracked playlist inside ChannelHub localStorage
    try {
      const existingRaw = localStorage.getItem('tracked-channel-playlists');
      const existing: Record<string, any[]> = existingRaw ? JSON.parse(existingRaw) : {};
      const chId = 'imported-playlists';
      const newPl = {
        id: `pl-${resolvedPlaylist.playlistId}`,
        channelId: chId,
        channelName: resolvedPlaylist.author,
        title: resolvedPlaylist.title,
        description: `Imported 1-URL YouTube Playlist (${savedList.length} videos)`,
        playlistId: resolvedPlaylist.playlistId,
        playlistUrl: `https://www.youtube.com/playlist?list=${resolvedPlaylist.playlistId}`,
        thumbnailUrl: getVideoThumbnail(savedList[0]),
        videoCount: savedList.length,
        videos: savedList,
      };
      const prevForCh = Array.isArray(existing[chId]) ? existing[chId] : [];
      existing[chId] = [newPl, ...prevForCh.filter((p) => p.playlistId !== newPl.playlistId && p.id !== newPl.id)];
      localStorage.setItem('tracked-channel-playlists', JSON.stringify(existing));
      window.dispatchEvent(new CustomEvent(PLAYLISTS_UPDATED_EVENT, { detail: newPl }));
    } catch {}

    return savedList;
  }, [resolvedPlaylist, selectedDomain, onVideoAdded]);

  const handleImportAndPlayPlaylist = () => {
    const savedList = persistResolvedPlaylist();
    if (savedList.length === 0) return;
    onPlayInModal(savedList[0]);
    onClose();
  };

  const handleSavePlaylistOnly = () => {
    const savedList = persistResolvedPlaylist();
    if (savedList.length === 0) return;
    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
    }, 1800);
  };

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

  const persistSingleAndRelated = useCallback(
    (record: ContentRecord): ContentRecord => {
      const saved = saveCustomVideo(record);
      if (onVideoAdded) onVideoAdded(saved);

      if (includeRelated && relatedPreview.length > 0) {
        relatedPreview.forEach((rel, idx) => {
          const savedRel = saveCustomVideo(
            {
              ...rel,
              domain: selectedDomain,
            },
            { syncToServer: idx < 4 }
          );
          if (onVideoAdded) onVideoAdded(savedRel);
        });
      }
      return saved;
    },
    [includeRelated, relatedPreview, selectedDomain, onVideoAdded]
  );

  const handleStreamNow = () => {
    const record = buildRecord();
    if (!record) {
      setErrorMessage('Please enter a valid YouTube, YouTube Premium, Shorts, or Music video link.');
      return;
    }

    const saved = persistSingleAndRelated(record);

    onPlayInModal(saved);
    onClose();
    setUrlInput('');
    setDetectedId(null);
    setRelatedPreview([]);
  };

  const handleSaveToLibrary = () => {
    const record = buildRecord();
    if (!record) {
      setErrorMessage('Please enter a valid YouTube, YouTube Premium, Shorts, or Music video link.');
      return;
    }

    persistSingleAndRelated(record);

    setIsSaved(true);
    setTimeout(() => {
      setUrlInput('');
      setDetectedId(null);
      setRelatedPreview([]);
      setIsSaved(false);
      refreshRecentLinks();
    }, 900);
  };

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
        className="relative w-full max-w-xl mx-auto rounded-3xl border border-white/15 bg-gradient-to-b from-[#141724] via-[#0f111a] to-[#0a0b12] shadow-2xl text-gray-200 overflow-hidden flex flex-col animate-in zoom-in-95 duration-150 my-auto"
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
                  Paste Link or Full YouTube Playlist
                </h3>
                <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                  Ad-Free
                </span>
              </div>
              <p className="text-[11px] text-gray-400 truncate">
                Import 1 video, Premium link, or an entire YouTube playlist via 1 URL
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

        {/* Mode Switcher Tabs: Single Video vs Full Playlist */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-black/50 border border-white/10 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setMode('single');
                setErrorMessage(null);
              }}
              className={`py-2 px-3 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mode === 'single'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <Video size={14} />
              <span>Single Video / Premium</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('playlist');
                setErrorMessage(null);
              }}
              className={`py-2 px-3 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mode === 'playlist'
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <ListVideo size={14} />
              <span>Full Playlist (1 URL)</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {mode === 'single' ? (
            <>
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
              </div>

              {errorMessage && (
                <p className="text-xs text-rose-400 flex items-center gap-1.5 font-medium">
                  <AlertCircle size={12} className="shrink-0" />
                  <span>{errorMessage}</span>
                </p>
              )}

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

                  {/* Auto-Import Live YouTube Recommendations Toggle */}
                  <label className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] cursor-pointer select-none">
                    <span className="flex items-center gap-1.5 text-gray-300">
                      <Sparkles size={12} className="text-sky-400 shrink-0" />
                      <span>
                        {loadingRelatedPreview
                          ? 'Finding live YouTube recommended videos...'
                          : relatedPreview.length > 0
                          ? `Also add ${relatedPreview.length} live recommended videos to website & phone`
                          : 'Auto-add live recommended videos when available'}
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={includeRelated}
                      onChange={(e) => setIncludeRelated(e.target.checked)}
                      className="w-3.5 h-3.5 rounded accent-[#0D99FF] cursor-pointer"
                    />
                  </label>
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl border border-dashed border-white/10 bg-white/[0.02] text-center space-y-1">
                  <Tv size={20} className="text-gray-500 mx-auto" />
                  <p className="text-xs text-gray-300 font-semibold">Ready for Any YouTube or Premium Video</p>
                  <p className="text-[11px] text-gray-500 max-w-sm mx-auto">
                    Paste any single video URL — or paste a playlist URL to auto-switch to the Full Playlist Importer.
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
            </>
          ) : (
            /* TAB 2: FULL YOUTUBE PLAYLIST 1-URL IMPORTER */
            <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-gray-300">
                    Paste 1 YouTube Playlist URL (Imports All Videos)
                  </label>
                  <button
                    type="button"
                    onClick={handlePasteClipboard}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] text-emerald-300 hover:text-white flex items-center gap-1 font-semibold transition-colors cursor-pointer"
                  >
                    <Clipboard size={12} />
                    <span>Paste Clipboard</span>
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={playlistInput}
                    onChange={(e) => {
                      setPlaylistInput(e.target.value);
                      setErrorMessage(null);
                      setResolvedPlaylist(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleFetchPlaylist();
                    }}
                    placeholder="https://www.youtube.com/playlist?list=PL8dPuuaLjXtNlUrzyH5r6jN9ulIgZBpdo"
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-emerald-500 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => handleFetchPlaylist()}
                    disabled={playlistLoading || !playlistInput.trim()}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold shrink-0 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    {playlistLoading ? (
                      <>
                        <RefreshCw size={13} className="animate-spin" />
                        <span>Fetching...</span>
                      </>
                    ) : (
                      <>
                        <ListVideo size={13} />
                        <span>Fetch Playlist</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {errorMessage && (
                <p className="text-xs text-rose-400 flex items-center gap-1.5 font-medium">
                  <AlertCircle size={12} className="shrink-0" />
                  <span>{errorMessage}</span>
                </p>
              )}

              {resolvedPlaylist ? (
                <div className="p-3.5 rounded-2xl border border-emerald-500/30 bg-emerald-950/20 space-y-3 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                    <div className="min-w-0">
                      <h4 className="text-xs sm:text-sm font-bold text-white truncate">
                        {resolvedPlaylist.title}
                      </h4>
                      <p className="text-[11px] text-emerald-300 truncate">
                        {resolvedPlaylist.author} • {resolvedPlaylist.videos.length} Videos Ready for Website
                      </p>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                      {resolvedPlaylist.videos.length} EP
                    </span>
                  </div>

                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                    {resolvedPlaylist.videos.map((v, idx) => (
                      <div
                        key={v.videoId}
                        onClick={() => {
                          persistResolvedPlaylist();
                          onPlayInModal(v);
                          onClose();
                        }}
                        className="flex items-center gap-2.5 p-1.5 rounded-xl bg-black/40 hover:bg-white/10 border border-white/5 cursor-pointer group"
                      >
                        <span className="text-[10px] font-mono text-gray-500 w-5 text-center shrink-0">
                          {idx + 1}
                        </span>
                        <img
                          src={getVideoThumbnail(v)}
                          alt={v.title}
                          className="w-16 aspect-video rounded-lg object-cover bg-black shrink-0"
                          onError={(e) => handleThumbnailError(e, v.videoId)}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-semibold text-white truncate group-hover:text-emerald-300">
                            {v.title}
                          </p>
                          <p className="text-[10px] text-gray-400 font-mono">
                            {formatDuration(v.duration || 600)}
                          </p>
                        </div>
                        <Play size={12} className="text-emerald-400 shrink-0 mr-1" />
                      </div>
                    ))}
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <label className="text-[11px] font-semibold text-gray-300">Assign Tech Domain</label>
                    <select
                      value={selectedDomain}
                      onChange={(e) => setSelectedDomain(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white focus:outline-none focus:border-emerald-500 cursor-pointer"
                    >
                      {TECH_DOMAINS.map((domain) => (
                        <option key={domain} value={domain} className="bg-slate-900 text-white">
                          {domain}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={handleImportAndPlayPlaylist}
                      className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shadow"
                    >
                      <Play size={14} fill="currentColor" />
                      <span>Import All {resolvedPlaylist.videos.length} &amp; Play</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSavePlaylistOnly}
                      disabled={isSaved}
                      className={`py-2.5 px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer ${
                        isSaved
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
                      }`}
                    >
                      {isSaved ? <Check size={14} /> : <BookmarkPlus size={14} />}
                      <span>{isSaved ? 'Playlist Added!' : 'Save Playlist to Library'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-2xl border border-dashed border-white/10 bg-white/[0.02] text-center space-y-1.5">
                  <ListVideo size={22} className="text-emerald-400 mx-auto" />
                  <p className="text-xs text-gray-200 font-semibold">Import Any Entire YouTube Course Playlist</p>
                  <p className="text-[11px] text-gray-500 max-w-sm mx-auto">
                    Paste any playlist URL (<code className="text-emerald-300">?list=PL...</code>). Every episode will be extracted and added to your website so all videos stream ad-free without leaving DevTube.
                  </p>
                </div>
              )}
            </>
          )}

          {/* Recently Added Links Quick Shelf */}
          {recentLinks.length > 0 && (
            <div className="pt-3 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-gray-400">
                <span>Your Pasted Videos ({recentLinks.length})</span>
                <span className="text-emerald-400">Saved on Website</span>
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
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

        {/* Footer */}
        <div className="px-5 py-3 bg-[#11131f] border-t border-white/10 flex items-center justify-between text-[11px] text-gray-400">
          <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
            <Sparkles size={12} />
            <span>Zero Redirects • Full Playlist Support</span>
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
