import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  X,
  ThumbsUp,
  Eye,
  Clock,
  ShieldCheck,
  Zap,
  RefreshCw,
  Maximize2,
  Minimize2,
  Tv,
  Share2,
  Check,
  ListVideo,
  Play,
  SkipForward,
  Sparkles,
  Search,
  FileText,
  Bookmark,
  Download,
  Plus,
  Trash2,
  Smartphone,
  Monitor,
  RotateCcw,
  Code2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { ContentRecord } from '../types';
import {
  extractYouTubeVideoId,
  extractYouTubeStartTime,
  fetchYouTubeOEmbed,
  fetchYouTubeRelatedVideos,
  fetchYouTubeTranscript,
  isYouTubePremiumOrMusicUrl,
  TranscriptSegment,
  VideoChapter,
} from '../universalYouTubeSearch';
import { saveCustomVideo } from '../utils/customVideoStorage';
import {
  saveWatchProgress,
  getWatchProgress,
  formatDuration,
} from '../utils/watchHistory';
import {
  getVideoNotes,
  saveVideoNotes,
  addTimestampBookmark,
  deleteTimestampBookmark,
  exportNotesAsMarkdown,
  VideoNoteDoc,
} from '../utils/devNotes';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';
import { addFlashcard } from '../utils/flashcardStorage';
import {
  fetchVideoComments,
  postVideoComment,
  upvoteVideoComment,
  VideoDiscussionComment,
} from '../utils/socialStore';

interface VideoPlayerModalProps {
  record: ContentRecord | null;
  onClose: () => void;
  allRecords?: ContentRecord[];
  onSelectVideo?: (record: ContentRecord) => void;
}

interface AiSummaryData {
  overview: string;
  prerequisites: string[];
  keyTakeaways: string[];
  codeSnippets: string[];
  difficulty: string;
  engine?: string;
}

export function VideoPlayerModal({
  record,
  onClose,
  allRecords = [],
  onSelectVideo,
}: VideoPlayerModalProps) {
  const [activeRecord, setActiveRecord] = useState<ContentRecord | null>(record);
  const [playerMode, setPlayerMode] = useState<'standard-yt' | 'clean-yt' | 'adfree'>('standard-yt');
  const [mirrorIndex, setMirrorIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'modal' | 'theater' | 'mini'>('modal');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [activeTab, setActiveTab] = useState<'related' | 'notes' | 'transcript' | 'discussions' | 'ai-summary'>('related');
  const [copied, setCopied] = useState(false);
  const [customInput, setCustomInput] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);

  // Community Q&A & Timestamp Discussions state
  const [discussions, setDiscussions] = useState<VideoDiscussionComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [commentCode, setCommentCode] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  // Transcript & Chapters state
  const [transcriptSegments, setTranscriptSegments] = useState<TranscriptSegment[]>([]);
  const [videoChapters, setVideoChapters] = useState<VideoChapter[]>([]);
  const [loadingTranscript, setLoadingTranscript] = useState(false);
  const [transcriptQuery, setTranscriptQuery] = useState('');
  const [transcriptLoadedFor, setTranscriptLoadedFor] = useState<string | null>(null);

  // Playback & Watch Progress tracking
  const [resumeTime, setResumeTime] = useState<number>(0);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(600);
  const [hasResumedBanner, setHasResumedBanner] = useState<boolean>(false);
  const [iframeKey, setIframeKey] = useState<number>(1);
  const [isEnded, setIsEnded] = useState<boolean>(false);
  const [isPausedOverlayVisible, setIsPausedOverlayVisible] = useState<boolean>(false);
  const [embedErrorCode, setEmbedErrorCode] = useState<number | null>(null);
  const [autoPlayCountdown, setAutoPlayCountdown] = useState<number | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  // Developer Notes & Scratchpad
  const [notesDoc, setNotesDoc] = useState<VideoNoteDoc | null>(null);
  const [newBookmarkText, setNewBookmarkText] = useState('');
  const [newBookmarkCode, setNewBookmarkCode] = useState('');
  const [showAddBookmark, setShowAddBookmark] = useState(false);

  // AI Summary & Live Related State
  const [aiSummary, setAiSummary] = useState<AiSummaryData | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [savedFlashcardDone, setSavedFlashcardDone] = useState(false);
  const [liveRelatedVideos, setLiveRelatedVideos] = useState<ContentRecord[]>([]);
  const [loadingLiveRelated, setLoadingLiveRelated] = useState(false);
  const [savedAllRelatedDone, setSavedAllRelatedDone] = useState(false);

  // Initialize playback & resume time on record change
  useEffect(() => {
    setActiveRecord(record);
    if (record) {
      const vidId = record.videoId;
      const progress = getWatchProgress(vidId);
      const isShort = (record.url || '').includes('/shorts/') || (record.title || '').toLowerCase().includes('#shorts');
      setAspectRatio(isShort ? '9:16' : '16:9');

      if (progress && progress.currentTime > 8 && !progress.completed) {
        setResumeTime(Math.floor(progress.currentTime));
        setCurrentTime(Math.floor(progress.currentTime));
        setHasResumedBanner(true);
      } else if (record.startTime && record.startTime > 0) {
        setResumeTime(Math.floor(record.startTime));
        setCurrentTime(Math.floor(record.startTime));
        setHasResumedBanner(false);
      } else {
        setResumeTime(0);
        setCurrentTime(0);
        setHasResumedBanner(false);
      }

      setIsEnded(false);
      setIsPausedOverlayVisible(false);
      setEmbedErrorCode(null);
      setAutoPlayCountdown(null);
      setDuration(record.duration || progress?.duration || 600);
      setNotesDoc(getVideoNotes(vidId, record.title, record.channel));
      setAiSummary(null);
      setTranscriptSegments([]);
      setVideoChapters([]);
      setTranscriptQuery('');
      setTranscriptLoadedFor(null);
      setIframeKey((k) => k + 1);
      void fetchVideoComments(vidId).then(setDiscussions);
    }
  }, [record]);

  // Send required YouTube IFrame API handshake so embed emits real-time state, currentTime, pause & end events
  const sendYoutubeHandshake = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({ event: 'listening', id: iframeKey, channel: 'widget' }),
        '*'
      );
      win.postMessage(
        JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }),
        '*'
      );
    } catch {}
  }, [iframeKey]);

  useEffect(() => {
    if (!activeRecord) return;
    const t1 = setTimeout(sendYoutubeHandshake, 450);
    const t2 = setTimeout(sendYoutubeHandshake, 1300);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [activeRecord?.videoId, iframeKey, sendYoutubeHandshake]);

  // Fetch live YouTube Up-Next / Recommended videos whenever the active video changes
  useEffect(() => {
    if (!activeRecord?.videoId) {
      setLiveRelatedVideos([]);
      return;
    }
    const controller = new AbortController();
    setLoadingLiveRelated(true);
    setSavedAllRelatedDone(false);
    fetchYouTubeRelatedVideos(activeRecord.videoId, activeRecord.domain, controller.signal, 16)
      .then((items) => {
        if (!controller.signal.aborted) {
          setLiveRelatedVideos(items);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingLiveRelated(false);
        }
      });
    return () => controller.abort();
  }, [activeRecord?.videoId, activeRecord?.domain]);

  // YouTube IFrame postMessage listener for real-time playback position, pause & error auto-failover
  useEffect(() => {
    const handleWindowMessage = (e: MessageEvent) => {
      try {
        const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (data && data.event === 'infoDelivery' && data.info) {
          if (typeof data.info.currentTime === 'number') {
            setCurrentTime(Math.floor(data.info.currentTime));
          }
          if (typeof data.info.duration === 'number' && data.info.duration > 0) {
            setDuration(Math.floor(data.info.duration));
          }
          // YouTube API sends playerState: 0 ended, 1 playing, 2 paused
          if (data.info.playerState === 0) {
            setIsEnded(true);
            setIsPausedOverlayVisible(false);
            setAutoPlayCountdown(6);
          } else if (data.info.playerState === 1) {
            setIsPausedOverlayVisible(false);
            setEmbedErrorCode(null);
          } else if (data.info.playerState === 2) {
            setIsPausedOverlayVisible(true);
          }
        } else if (data && (data.event === 'onStateChange' || data.event === 'stateChange')) {
          const st = data.info ?? data.data;
          if (st === 0) {
            setIsEnded(true);
            setIsPausedOverlayVisible(false);
            setAutoPlayCountdown(6);
          } else if (st === 1) {
            setIsPausedOverlayVisible(false);
            setEmbedErrorCode(null);
          } else if (st === 2) {
            setIsPausedOverlayVisible(true);
          }
        } else if (data && data.event === 'onError') {
          const errCode = Number(data.info ?? data.data ?? 150);
          setPlayerMode((prevMode) => {
            if (prevMode === 'standard-yt') {
              setIframeKey((k) => k + 1);
              return 'clean-yt';
            }
            setEmbedErrorCode(errCode);
            return prevMode;
          });
        }
      } catch {
        // Non-JSON postMessage from other origins
      }
    };

    window.addEventListener('message', handleWindowMessage);
    return () => window.removeEventListener('message', handleWindowMessage);
  }, []);

  // Time-based completion detection (triggers end-screen 2 seconds before end if player doesn't fire event)
  useEffect(() => {
    if (currentTime > 10 && duration > 0 && currentTime >= duration - 2) {
      if (!isEnded) {
        setIsEnded(true);
        setAutoPlayCountdown(6);
      }
    }
  }, [currentTime, duration, isEnded]);

  // Periodic watch progress auto-save (every 6 seconds while video is loaded)
  useEffect(() => {
    if (!activeRecord) return;
    const interval = setInterval(() => {
      if (currentTime > 0) {
        saveWatchProgress({
          videoId: activeRecord.videoId,
          title: activeRecord.title,
          channel: activeRecord.channel,
          thumbnailUrl: activeRecord.thumbnailUrl,
          category: activeRecord.category,
          domain: activeRecord.domain,
          duration,
          currentTime,
        });
      }
    }, 6000);

    return () => clearInterval(interval);
  }, [activeRecord, currentTime, duration]);

  // Save on modal close or unmount
  const saveCurrentProgress = useCallback(() => {
    if (activeRecord && currentTime > 3) {
      saveWatchProgress({
        videoId: activeRecord.videoId,
        title: activeRecord.title,
        channel: activeRecord.channel,
        thumbnailUrl: activeRecord.thumbnailUrl,
        category: activeRecord.category,
        domain: activeRecord.domain,
        duration,
        currentTime,
      });
    }
  }, [activeRecord, currentTime, duration]);

  const handleClose = () => {
    saveCurrentProgress();
    onClose();
  };

  // Seek video to specific timestamp
  const seekToTimestamp = (seconds: number) => {
    const targetSeconds = Math.max(0, Math.floor(seconds));
    setCurrentTime(targetSeconds);
    setResumeTime(targetSeconds);

    // Try posting message to YouTube iframe API
    if (iframeRef.current && iframeRef.current.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'seekTo', args: [targetSeconds, true] }),
        '*'
      );
    }
    // Force iframe reload at start timestamp if direct command doesn't apply
    setIframeKey((prev) => prev + 1);
  };

  // Restart video from 0:00
  const handleRestartFromBeginning = () => {
    setIsEnded(false);
    setAutoPlayCountdown(null);
    setResumeTime(0);
    setCurrentTime(0);
    setHasResumedBanner(false);
    seekToTimestamp(0);
  };

  // Custom YouTube / YouTube Premium URL/ID resolver
  const handlePlayCustomInput = async () => {
    const trimmed = customInput.trim();
    if (!trimmed) return;
    const extractedId = extractYouTubeVideoId(trimmed) || (trimmed.length === 11 && !trimmed.includes(' ') ? trimmed : null);
    if (!extractedId) {
      setInputError('Please enter a valid YouTube, YouTube Premium, or 11-character video ID.');
      return;
    }
    setInputError(null);
    const parsedStart = extractYouTubeStartTime(trimmed) ?? undefined;
    const isPrem = isYouTubePremiumOrMusicUrl(trimmed);

    const newRecord: ContentRecord = {
      id: `custom-${extractedId}-${Date.now()}`,
      videoId: extractedId,
      url: `https://www.youtube.com/watch?v=${extractedId}`,
      thumbnailUrl: getVideoThumbnail(extractedId),
      title: `YouTube Video (${extractedId})`,
      channel: 'YouTube Creator',
      domain: 'AI & Machine Learning',
      category: 'Direct URL Stream',
      subcategoryId: 1,
      duration: 600,
      timestamp: Date.now(),
      source: 'search',
      startTime: parsedStart,
      isPremiumLink: isPrem,
      tags: ['custom-stream'],
    };
    saveCurrentProgress();
    setActiveRecord(newRecord);
    setCustomInput('');
    if (onSelectVideo) onSelectVideo(newRecord);

    // Resolve real title & author asynchronously and save to persistent library
    fetchYouTubeOEmbed(extractedId)
      .then((meta) => {
        const enriched: ContentRecord = meta
          ? { ...newRecord, title: meta.title, channel: meta.author }
          : newRecord;
        saveCustomVideo(enriched);
        setActiveRecord((prev) =>
          prev && prev.videoId === extractedId
            ? { ...prev, title: enriched.title, channel: enriched.channel }
            : prev
        );
      })
      .catch(() => {
        saveCustomVideo(newRecord);
      });
  };

  // Fetch searchable speech captions & timed chapters
  const handleLoadTranscript = async (force = false) => {
    if (!activeRecord) return;
    if (!force && transcriptLoadedFor === activeRecord.videoId) return;
    setLoadingTranscript(true);
    try {
      const res = await fetchYouTubeTranscript(activeRecord.videoId);
      setTranscriptSegments(res.segments);
      setVideoChapters(res.chapters);
      setTranscriptLoadedFor(activeRecord.videoId);
    } finally {
      setLoadingTranscript(false);
    }
  };

  // Fetch Groq AI Key Takeaways (grounded with loaded transcript when available)
  const handleFetchAiSummary = async () => {
    if (!activeRecord) return;
    setLoadingAi(true);
    setAiError(null);
    const transcriptExcerpt =
      transcriptSegments.length > 0
        ? transcriptSegments
            .slice(0, 90)
            .map((s) => s.text)
            .join(' ')
            .slice(0, 4000)
        : '';
    try {
      const res = await fetch('/api/video/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoId: activeRecord.videoId,
          title: activeRecord.title,
          channel: activeRecord.channel,
          category: activeRecord.category,
          domain: activeRecord.domain,
          transcript: transcriptExcerpt,
        }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data && data.success) {
        setAiSummary(data);
      } else {
        throw new Error('Could not parse summary data');
      }
    } catch (err: any) {
      console.warn('AI Summary backend unavailable, using smart local synthesis:', err);
      const topic = activeRecord.category || activeRecord.domain || 'Software Engineering';
      const creator = activeRecord.channel || 'top engineering instructors';
      setAiSummary({
        engine: 'local-edge-fallback',
        overview: `Comprehensive ${topic} breakdown covering "${activeRecord.title}" by ${creator}. Focuses on practical mental models, architecture, and real-world developer workflows.`,
        prerequisites: [
          `Foundational understanding of ${topic}`,
          'Development terminal & code editor setup',
        ],
        keyTakeaways: [
          `Core concepts and engineering patterns demonstrated in ${topic}.`,
          `Implementation walkthrough following ${creator}'s recommended practices.`,
          'Production trade-offs, edge cases, and debugging techniques.',
        ],
        codeSnippets: [
          `# Quick study workflow for ${topic}\n# Bookmark key timestamps below to review code implementations`,
        ],
        difficulty: 'Intermediate',
      });
    } finally {
      setLoadingAi(false);
    }
  };

  // Save AI Takeaways directly into personal notes
  const handleCopyAiToNotes = () => {
    if (!aiSummary || !notesDoc) return;
    const bulletText = [
      `### 🤖 AI Study Notes`,
      `**Overview:** ${aiSummary.overview}`,
      `**Level:** ${aiSummary.difficulty}`,
      '',
      `**Key Takeaways:**`,
      ...aiSummary.keyTakeaways.map((t) => `- ${t}`),
      '',
      `**Code / Terminal:**`,
      ...aiSummary.codeSnippets.map((c) => `\`\`\`bash\n${c}\n\`\`\``),
    ].join('\n');

    const updatedContent = notesDoc.content ? `${notesDoc.content}\n\n${bulletText}` : bulletText;
    const updatedDoc: VideoNoteDoc = {
      ...notesDoc,
      content: updatedContent,
      updatedAt: Date.now(),
    };
    saveVideoNotes(updatedDoc);
    setNotesDoc(updatedDoc);
    setActiveTab('notes');
  };

  // Add Timestamp Bookmark
  const handleAddBookmark = () => {
    if (!activeRecord) return;
    const bookmark = addTimestampBookmark(
      activeRecord.videoId,
      activeRecord.title,
      activeRecord.channel,
      currentTime,
      newBookmarkText || `Note at ${formatDuration(currentTime)}`,
      newBookmarkCode
    );
    setNotesDoc(getVideoNotes(activeRecord.videoId, activeRecord.title, activeRecord.channel));
    setNewBookmarkText('');
    setNewBookmarkCode('');
    setShowAddBookmark(false);
  };

  // Delete Bookmark
  const handleDeleteBookmark = (bmId: string) => {
    if (!activeRecord) return;
    deleteTimestampBookmark(activeRecord.videoId, bmId);
    setNotesDoc(getVideoNotes(activeRecord.videoId, activeRecord.title, activeRecord.channel));
  };

  // Notes content change
  const handleNotesChange = (text: string) => {
    if (!notesDoc) return;
    const updated = { ...notesDoc, content: text, updatedAt: Date.now() };
    setNotesDoc(updated);
    saveVideoNotes(updated);
  };

  // Compute related videos by merging Live YouTube Up-Next recommendations + same creator & category catalog videos
  const relatedVideos = useMemo(() => {
    if (!activeRecord) return [];
    const curId = activeRecord.videoId;
    const curChannel = (activeRecord.channel || '').toLowerCase();
    const curCategory = (activeRecord.category || '').toLowerCase();

    const pool = allRecords || [];
    const sameChannel = pool.filter(
      (r) => r.videoId !== curId && (r.channel || '').toLowerCase() === curChannel
    );
    const sameCategory = pool.filter(
      (r) =>
        r.videoId !== curId &&
        (r.channel || '').toLowerCase() !== curChannel &&
        (r.category || '').toLowerCase() === curCategory
    );
    const others = pool.filter(
      (r) =>
        r.videoId !== curId &&
        (r.channel || '').toLowerCase() !== curChannel &&
        (r.category || '').toLowerCase() !== curCategory
    );

    const seenIds = new Set<string>([curId]);
    const combined: ContentRecord[] = [];
    for (const candidate of [...liveRelatedVideos, ...sameChannel, ...sameCategory, ...others]) {
      if (!candidate?.videoId || seenIds.has(candidate.videoId)) continue;
      seenIds.add(candidate.videoId);
      combined.push(candidate);
      if (combined.length >= 20) break;
    }
    return combined;
  }, [activeRecord, allRecords, liveRelatedVideos]);

  // Save all currently loaded recommended videos onto the website library & sync to connected devices
  const handleSaveAllRelatedToSite = useCallback(() => {
    const sourceList = liveRelatedVideos.length > 0 ? liveRelatedVideos : relatedVideos;
    if (!sourceList || sourceList.length === 0) return;
    const batch = sourceList.slice(0, 12);
    batch.forEach((item, idx) => {
      saveCustomVideo(
        {
          ...item,
          domain: item.domain || activeRecord?.domain || 'AI & Machine Learning',
        },
        { syncToServer: idx < 5 }
      );
    });
    setSavedAllRelatedDone(true);
    setTimeout(() => setSavedAllRelatedDone(false), 3000);
  }, [liveRelatedVideos, relatedVideos, activeRecord?.domain]);

  // Keyboard navigation shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'Escape') {
        if (viewMode === 'theater') setViewMode('modal');
        else handleClose();
      } else if (e.key.toLowerCase() === 't') {
        setViewMode((prev) => (prev === 'theater' ? 'modal' : 'theater'));
      } else if (e.key.toLowerCase() === 'm') {
        setViewMode((prev) => (prev === 'mini' ? 'modal' : 'mini'));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleClose, viewMode]);

  const handlePlayRelated = useCallback(
    (newRec: ContentRecord) => {
      saveCurrentProgress();
      // Persist & sync live YouTube recommended selections directly onto the website feed
      const inLocalCatalog = (allRecords || []).some((r) => r.videoId === newRec.videoId);
      if (!inLocalCatalog || String(newRec.id || '').startsWith('yt-related-')) {
        saveCustomVideo(newRec);
      }
      setIsEnded(false);
      setIsPausedOverlayVisible(false);
      setAutoPlayCountdown(null);
      setActiveRecord(newRec);
      if (onSelectVideo) {
        onSelectVideo(newRec);
      }
    },
    [saveCurrentProgress, onSelectVideo, allRecords]
  );

  const handleNextVideo = () => {
    if (relatedVideos.length > 0) {
      handlePlayRelated(relatedVideos[0]);
    }
  };

  // Auto-play countdown timer when video reaches the end (declared BEFORE early return to obey Rules of Hooks)
  useEffect(() => {
    if (!activeRecord || !isEnded || autoPlayCountdown === null) return;
    if (autoPlayCountdown <= 0) {
      if (relatedVideos.length > 0) {
        handlePlayRelated(relatedVideos[0]);
      }
      return;
    }
    const timer = setTimeout(() => {
      setAutoPlayCountdown((prev) => (prev !== null && prev > 0 ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [activeRecord, isEnded, autoPlayCountdown, relatedVideos, handlePlayRelated]);

  if (!activeRecord) return null;

  const PROXY_MIRRORS = [
    `https://piped.video/embed/${activeRecord.videoId}`,
    `https://inv.tux.pizza/embed/${activeRecord.videoId}?autoplay=1`,
    `https://invidious.privacyredirect.com/embed/${activeRecord.videoId}?autoplay=1&quality=dash`,
  ];

  const youtubeUrl = activeRecord.url || `https://www.youtube.com/watch?v=${activeRecord.videoId}`;
  const validHttpOrigin =
    typeof window !== 'undefined' &&
    window.location.origin &&
    window.location.origin.startsWith('http')
      ? window.location.origin
      : '';
  const originParam = validHttpOrigin ? `&origin=${encodeURIComponent(validHttpOrigin)}` : '';
  const startParam = resumeTime > 0 ? `&start=${resumeTime}` : '';

  // Standard YouTube Player
  const standardYtUrl = `https://www.youtube.com/embed/${activeRecord.videoId}?autoplay=1&modestbranding=1&rel=0&iv_load_policy=3&playsinline=1&controls=1&enablejsapi=1${startParam}${originParam}`;

  // Reliable YouTube No-Cookie Player
  const noCookieUrl = `https://www.youtube-nocookie.com/embed/${activeRecord.videoId}?autoplay=1&modestbranding=1&rel=0&iv_load_policy=3&playsinline=1&controls=1&enablejsapi=1${startParam}${originParam}`;

  // Alternative open source proxy stream
  const proxyUrl = PROXY_MIRRORS[mirrorIndex % PROXY_MIRRORS.length];

  const currentEmbedUrl =
    playerMode === 'standard-yt'
      ? standardYtUrl
      : playerMode === 'clean-yt'
      ? noCookieUrl
      : proxyUrl;

  const rotateMirror = () => {
    setMirrorIndex((prev) => (prev + 1) % PROXY_MIRRORS.length);
  };

  // Mini-Player Dock
  if (viewMode === 'mini') {
    return (
      <div className="fixed bottom-5 right-5 z-[99999] w-80 sm:w-96 rounded-2xl border border-indigo-500/50 bg-[#0c0d18] shadow-2xl shadow-indigo-500/20 overflow-hidden text-gray-100 flex flex-col animate-in slide-in-from-bottom-5 duration-200">
        <div className="flex items-center justify-between px-3 py-2 bg-slate-900/95 border-b border-white/10 gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="text-[11px] font-bold text-white truncate">{activeRecord.title}</span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {relatedVideos.length > 0 && (
              <button
                onClick={handleNextVideo}
                className="p-1 rounded-md hover:bg-white/10 text-emerald-400 hover:text-white transition-colors"
                title="Next Related Video"
              >
                <SkipForward size={13} />
              </button>
            )}
            <button
              onClick={() => setViewMode('modal')}
              className="p-1 rounded-md hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
              title="Expand to Standard Modal (M)"
            >
              <Maximize2 size={13} />
            </button>
            <button
              onClick={() => setViewMode('theater')}
              className="p-1 rounded-md hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
              title="Expand to Theater View (T)"
            >
              <Tv size={13} />
            </button>
            <button
              onClick={handleClose}
              className="p-1 rounded-md hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
              title="Close Video"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="relative w-full aspect-video bg-black">
          <iframe
            key={`${currentEmbedUrl}-${iframeKey}`}
            ref={iframeRef}
            src={currentEmbedUrl}
            title={activeRecord.title}
            onLoad={sendYoutubeHandshake}
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-forms allow-storage-access-by-user-activation"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            className="w-full h-full border-0"
          />
        </div>

        <div className="px-3 py-1.5 bg-slate-900/90 text-[10px] flex items-center justify-between text-gray-400">
          <span className="truncate">{activeRecord.channel}</span>
          <span className="text-emerald-400 font-semibold flex items-center gap-1">
            <ShieldCheck size={10} />
            Ad-Free On Website
          </span>
        </div>
      </div>
    );
  }

  // Standard Modal & Theater View
  return (
    <div
      className={`fixed inset-0 z-[99999] flex items-center justify-center p-2 sm:p-4 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto ${
        viewMode === 'theater' ? 'bg-black/95' : 'bg-black/85'
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        className={`relative w-full my-auto rounded-3xl border border-white/10 bg-[#0f111a] shadow-2xl text-gray-100 flex flex-col transition-all duration-300 max-h-[96vh] ${
          viewMode === 'theater' ? 'max-w-6xl w-[95vw]' : 'max-w-4xl'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between px-4 sm:px-5 py-3 border-b border-white/10 bg-[#131622]/95 backdrop-blur-md gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
              Ad-Free Stream
            </span>
            {activeRecord.playlistTitle && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-medium border border-indigo-500/30 truncate max-w-xs shrink-0">
                <ListVideo size={10} />
                {activeRecord.playlistTitle}
              </span>
            )}
            <h3 className="text-xs sm:text-sm font-semibold text-white truncate">{activeRecord.title}</h3>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Aspect Ratio Mode Switch (16:9 Standard vs 9:16 Dev Shorts Reel) */}
            <button
              onClick={() => setAspectRatio((prev) => (prev === '16:9' ? '9:16' : '16:9'))}
              className={`p-1.5 rounded-lg border text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer ${
                aspectRatio === '9:16'
                  ? 'bg-rose-600/30 text-rose-300 border-rose-500/50'
                  : 'bg-white/5 hover:bg-white/10 text-gray-300 border-white/10'
              }`}
              title="Toggle 16:9 Standard vs 9:16 Dev Shorts Reel mode"
            >
              {aspectRatio === '9:16' ? <Smartphone size={13} className="text-rose-400" /> : <Monitor size={13} />}
              <span className="hidden md:inline">{aspectRatio === '9:16' ? '9:16 Shorts' : '16:9 Cinema'}</span>
            </button>

            {/* Next Video Quick Button */}
            {relatedVideos.length > 0 && (
              <button
                onClick={handleNextVideo}
                className="hidden sm:flex px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white border border-white/10 text-xs font-medium transition-colors items-center gap-1 cursor-pointer"
                title="Play next related video on website"
              >
                <SkipForward size={12} />
                <span className="hidden md:inline">Next</span>
              </button>
            )}

            {/* Stream Mode Selector */}
            <div className="flex items-center rounded-xl bg-black/50 border border-white/10 p-0.5 text-[11px]">
              <button
                onClick={() => setPlayerMode('standard-yt')}
                className={`px-2 sm:px-2.5 py-1 rounded-lg font-semibold transition-all flex items-center gap-1 cursor-pointer ${
                  playerMode === 'standard-yt'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-gray-400 hover:text-white'
                }`}
                title="Universal YouTube Stream"
              >
                <Play size={11} />
                <span>HD</span>
              </button>
              <button
                onClick={() => setPlayerMode('clean-yt')}
                className={`px-2 sm:px-2.5 py-1 rounded-lg font-semibold transition-all flex items-center gap-1 cursor-pointer ${
                  playerMode === 'clean-yt'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-gray-400 hover:text-white'
                }`}
                title="Privacy-Enhanced No-Cookie Stream"
              >
                <ShieldCheck size={11} className="text-emerald-300" />
                <span className="hidden sm:inline">No-Cookie</span>
              </button>
              <button
                onClick={() => setPlayerMode('adfree')}
                className={`hidden sm:flex px-2.5 py-1 rounded-lg font-medium transition-all items-center gap-1 cursor-pointer ${
                  playerMode === 'adfree'
                    ? 'bg-purple-600 text-white shadow-sm font-semibold'
                    : 'text-gray-400 hover:text-white'
                }`}
                title="Alternative Proxy Stream (Piped / Invidious)"
              >
                <Zap size={11} />
                <span>Proxy</span>
              </button>
            </div>

            {playerMode === 'adfree' && (
              <button
                onClick={rotateMirror}
                className="hidden sm:block p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 hover:text-indigo-300 transition-colors border border-white/10 text-[11px] cursor-pointer"
                title="Rotate to Next Mirror"
              >
                <RefreshCw size={13} />
              </button>
            )}

            {/* View Mode Toggles (Desktop only) */}
            <button
              onClick={() => setViewMode(viewMode === 'theater' ? 'modal' : 'theater')}
              className={`hidden md:flex p-1.5 rounded-lg transition-colors border text-[11px] items-center gap-1 cursor-pointer ${
                viewMode === 'theater'
                  ? 'bg-indigo-600 text-white border-indigo-400'
                  : 'bg-white/5 hover:bg-white/10 text-gray-300 border-white/10'
              }`}
              title="Toggle Theater Mode (T)"
            >
              <Tv size={13} />
              <span>Theater</span>
            </button>

            <button
              onClick={() => setViewMode('mini')}
              className="hidden sm:flex p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 border border-white/10 transition-colors text-[11px] items-center gap-1 cursor-pointer"
              title="Minimize to Corner Mini-Player (M)"
            >
              <Minimize2 size={13} />
              <span className="hidden lg:inline">Mini</span>
            </button>

            <button
              onClick={() => {
                const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/?v=${activeRecord.videoId}` : youtubeUrl;
                navigator.clipboard.writeText(shareUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white text-[11px] font-semibold transition-colors border border-white/10 flex items-center gap-1 cursor-pointer"
              title="Copy DevTube in-portal video link"
            >
              {copied ? <Check size={12} className="text-emerald-400" /> : <Share2 size={12} />}
              <span className="hidden sm:inline">{copied ? 'Copied' : 'Share'}</span>
            </button>

            <button
              onClick={handleClose}
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="Close Player (Esc)"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Watch Progress / Resume Playback Banner */}
        {hasResumedBanner && resumeTime > 0 && (
          <div className="px-4 py-2 bg-gradient-to-r from-indigo-950/80 via-slate-900 to-indigo-950/80 border-b border-indigo-500/30 flex items-center justify-between text-xs text-indigo-200">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-indigo-400 animate-ping shrink-0" />
              <span>
                Resumed playback at <strong className="text-white font-mono">{formatDuration(resumeTime)}</strong>{' '}
                ({Math.round((resumeTime / (duration || 600)) * 100)}% completed)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleRestartFromBeginning}
                className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RotateCcw size={11} />
                <span>Restart from 0:00</span>
              </button>
              <button
                onClick={() => setHasResumedBanner(false)}
                className="text-gray-400 hover:text-white p-0.5 cursor-pointer"
              >
                <X size={12} />
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Container (Video + Details + Tabs) */}
        <div className="overflow-y-auto max-h-[calc(96vh-60px)]">
          {/* Video Player Frame with aspect ratio switch */}
          <div
            className={`relative w-full bg-black flex items-center justify-center ${
              aspectRatio === '9:16'
                ? 'py-2 bg-zinc-950'
                : 'aspect-video'
            } ${viewMode === 'theater' && aspectRatio === '16:9' ? 'max-h-[72vh]' : ''}`}
          >
            <div
              className={`relative ${
                aspectRatio === '9:16'
                  ? 'w-[340px] max-w-full aspect-[9/16] rounded-2xl overflow-hidden border border-white/10 shadow-2xl'
                  : 'w-full h-full'
              }`}
            >
              <iframe
                key={`${currentEmbedUrl}-${iframeKey}`}
                ref={iframeRef}
                src={currentEmbedUrl}
                title={activeRecord.title}
                onLoad={sendYoutubeHandshake}
                referrerPolicy="strict-origin-when-cross-origin"
                sandbox="allow-scripts allow-same-origin allow-presentation allow-forms allow-storage-access-by-user-activation"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                className="w-full h-full border-0"
              />

              {/* DevTube In-Portal Recommendations & Next Up Overlay (Zero YouTube Redirection) */}
              {isEnded && (
                <div className="absolute inset-0 z-30 bg-gradient-to-t from-black via-[#090b14]/95 to-black/90 backdrop-blur-md flex flex-col justify-between p-3 sm:p-5 text-white animate-in fade-in duration-200 overflow-y-auto">
                  {/* Top Header */}
                  <div className="flex items-center justify-between pb-2 border-b border-white/10 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                      <h4 className="text-xs sm:text-sm font-bold text-white truncate flex items-center gap-1.5">
                        <Sparkles size={14} className="text-emerald-400 shrink-0" />
                        <span>Next Up Masterclass • Stream In-Portal (Zero YouTube Redirection)</span>
                      </h4>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {autoPlayCountdown !== null && relatedVideos.length > 0 && (
                        <div className="flex items-center gap-1.5 bg-indigo-600/30 border border-indigo-500/40 px-2.5 py-1 rounded-xl text-[11px]">
                          <Clock size={11} className="text-indigo-400 animate-spin" />
                          <span className="font-mono font-bold text-indigo-300">
                            Auto-play in {autoPlayCountdown}s
                          </span>
                          <button
                            onClick={() => setAutoPlayCountdown(null)}
                            className="ml-1 text-[10px] text-gray-300 hover:text-white underline cursor-pointer"
                          >
                            Pause
                          </button>
                        </div>
                      )}

                      <button
                        onClick={() => {
                          setIsEnded(false);
                          setAutoPlayCountdown(null);
                        }}
                        className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white transition-colors cursor-pointer"
                        title="Dismiss overlay"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Main Grid: Primary Next Video + Secondary Cards */}
                  <div className="my-auto py-2 grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-4 items-center">
                    {/* Featured #1 Next Up Masterclass */}
                    {relatedVideos.length > 0 && (
                      <div
                        onClick={() => handlePlayRelated(relatedVideos[0])}
                        className="md:col-span-7 rounded-2xl border border-indigo-500/40 bg-gradient-to-br from-indigo-950/60 via-slate-900 to-black p-3 sm:p-4 hover:border-emerald-400/60 hover:shadow-2xl hover:shadow-emerald-500/10 transition-all cursor-pointer group flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                            <Sparkles size={10} /> Up Next Recommended
                          </span>
                          {relatedVideos[0].duration && (
                            <span className="text-[10px] font-mono text-gray-300 bg-black/60 px-2 py-0.5 rounded-md">
                              {formatDuration(relatedVideos[0].duration)}
                            </span>
                          )}
                        </div>

                        <div className="relative w-full aspect-video rounded-xl overflow-hidden mb-2.5 bg-black">
                          <img
                            src={getVideoThumbnail(relatedVideos[0])}
                            alt={relatedVideos[0].title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            onError={(e) => handleThumbnailError(e, relatedVideos[0].videoId)}
                          />
                          <div className="absolute inset-0 bg-black/30 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-emerald-500 text-black flex items-center justify-center shadow-xl group-hover:scale-110 transition-transform">
                              <Play size={22} fill="black" className="ml-0.5" />
                            </div>
                          </div>
                        </div>

                        <h5 className="text-xs sm:text-sm font-bold text-white line-clamp-2 group-hover:text-emerald-300 transition-colors mb-1">
                          {relatedVideos[0].title}
                        </h5>
                        <p className="text-[11px] text-gray-400 truncate mb-3">{relatedVideos[0].channel}</p>

                        <button className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow transition-colors cursor-pointer">
                          <Play size={13} fill="currentColor" />
                          <span>▶ Stream Next on Website (Zero YouTube Redirection)</span>
                        </button>
                      </div>
                    )}

                    {/* Secondary Related Grid (Up to 3 videos) */}
                    <div className="md:col-span-5 flex flex-col gap-2.5">
                      <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1">
                        <ListVideo size={12} className="text-indigo-400" />
                        <span>More Masterclasses in Series</span>
                      </div>

                      {relatedVideos.slice(1, 4).map((rel) => (
                        <div
                          key={rel.id || rel.videoId}
                          onClick={() => handlePlayRelated(rel)}
                          className="p-2 sm:p-2.5 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] hover:border-indigo-400/50 transition-all cursor-pointer flex items-center gap-2.5 group"
                        >
                          <div className="relative w-20 h-14 sm:w-24 sm:h-16 rounded-lg overflow-hidden bg-black shrink-0">
                            <img
                              src={getVideoThumbnail(rel)}
                              alt={rel.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                              onError={(e) => handleThumbnailError(e, rel.videoId)}
                            />
                            {rel.duration && (
                              <span className="absolute bottom-0.5 right-0.5 px-1 py-0.2 rounded bg-black/85 text-[8px] font-mono text-white">
                                {formatDuration(rel.duration)}
                              </span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <h6 className="text-[11px] sm:text-xs font-semibold text-gray-200 line-clamp-2 leading-tight group-hover:text-indigo-300 transition-colors">
                              {rel.title}
                            </h6>
                            <span className="text-[10px] text-gray-400 truncate block mt-0.5">{rel.channel}</span>
                            <span className="text-[9px] text-emerald-400 font-bold flex items-center gap-0.5 mt-0.5">
                              <Play size={7} fill="currentColor" /> Play on DevTube
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Bottom Action Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 shrink-0 text-xs">
                    <button
                      onClick={handleRestartFromBeginning}
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-gray-200 hover:text-white font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <RotateCcw size={12} />
                      <span>Replay Current Video</span>
                    </button>

                    <div className="flex items-center gap-2">
                      {relatedVideos.length > 0 && (
                        <button
                          onClick={handleSaveAllRelatedToSite}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600/30 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 font-semibold transition-colors cursor-pointer flex items-center gap-1"
                        >
                          {savedAllRelatedDone ? <Check size={12} /> : <Plus size={12} />}
                          <span>{savedAllRelatedDone ? 'Added to Website!' : 'Add All Related to Site'}</span>
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setIsEnded(false);
                          setActiveTab('related');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-indigo-600/30 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/40 font-semibold transition-colors cursor-pointer flex items-center gap-1"
                      >
                        <ListVideo size={12} />
                        <span>View All {relatedVideos.length} Related</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* DevTube In-Portal Pause Shelf Overlay (Replaces YouTube "More Videos" Pause Redirect Cards) */}
              {isPausedOverlayVisible && !isEnded && relatedVideos.length > 0 && (
                <div className="absolute bottom-0 left-0 right-0 z-20 bg-gradient-to-t from-black via-[#0b0e18]/95 to-transparent pt-6 pb-2.5 px-3 sm:px-4 text-white animate-in fade-in duration-150">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
                      <ShieldCheck size={13} className="shrink-0" />
                      <span>Related Masterclasses • Plays on DevTube (Zero YouTube Redirect)</span>
                    </div>
                    <button
                      onClick={() => setIsPausedOverlayVisible(false)}
                      className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white cursor-pointer"
                      title="Hide pause suggestions"
                    >
                      <X size={12} />
                    </button>
                  </div>
                  <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 scrollbar-thin">
                    {relatedVideos.slice(0, 6).map((rel) => (
                      <div
                        key={`pause-${rel.id || rel.videoId}`}
                        onClick={() => handlePlayRelated(rel)}
                        className="w-40 sm:w-44 shrink-0 rounded-xl border border-white/15 bg-black/80 hover:bg-indigo-950/70 hover:border-emerald-400/60 p-1.5 cursor-pointer transition-all group"
                      >
                        <div className="relative w-full aspect-video rounded-lg overflow-hidden bg-black mb-1">
                          <img
                            src={getVideoThumbnail(rel)}
                            alt={rel.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            onError={(e) => handleThumbnailError(e, rel.videoId)}
                          />
                          {rel.duration && (
                            <span className="absolute bottom-1 right-1 px-1 py-0.2 rounded bg-black/85 text-[9px] font-mono text-white">
                              {formatDuration(rel.duration)}
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] font-semibold text-white line-clamp-1 group-hover:text-emerald-300">
                          {rel.title}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Embed Error Auto-Recovery Overlay (Error 100 / 101 / 150 / 153 - Zero YouTube Redirect) */}
              {embedErrorCode !== null && !isEnded && (
                <div className="absolute inset-0 z-30 bg-[#0b0d17]/95 backdrop-blur-md flex flex-col items-center justify-center p-5 text-center text-white space-y-3">
                  <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                    <AlertCircle size={22} />
                  </div>
                  <div className="max-w-md space-y-1">
                    <h4 className="text-sm font-bold text-white">
                      YouTube Restricted Embed for This Video (Error {embedErrorCode})
                    </h4>
                    <p className="text-xs text-gray-300">
                      This video’s uploader blocked direct embedding or the ID is unavailable. Switch to the open proxy player or jump straight to the next course video inside DevTube.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      onClick={() => {
                        setEmbedErrorCode(null);
                        setPlayerMode('adfree');
                        rotateMirror();
                        setIframeKey((k) => k + 1);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw size={13} />
                      <span>Try Proxy Mirror</span>
                    </button>
                    {relatedVideos.length > 0 && (
                      <button
                        onClick={() => {
                          setEmbedErrorCode(null);
                          handlePlayRelated(relatedVideos[0]);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play size={13} fill="currentColor" />
                        <span>Play Related In-Portal</span>
                      </button>
                    )}
                    <button
                      onClick={() => setEmbedErrorCode(null)}
                      className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-gray-300 text-xs font-medium cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Quick Playback & Timestamp Action Bar */}
          <div className="px-4 py-2 bg-black/60 border-t border-white/5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-3 text-gray-300">
              <span className="flex items-center gap-1 text-emerald-400 font-medium">
                <ShieldCheck size={13} />
                <span>In-Portal Ad-Free</span>
              </span>
              {currentTime > 0 && (
                <span className="font-mono text-gray-400 flex items-center gap-1">
                  <Clock size={11} className="text-indigo-400" />
                  <span>{formatDuration(currentTime)} / {formatDuration(duration)}</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setIsEnded((prev) => !prev);
                  setAutoPlayCountdown(null);
                }}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors flex items-center gap-1 cursor-pointer ${
                  isEnded
                    ? 'bg-emerald-600 text-white border-emerald-500'
                    : 'bg-white/5 hover:bg-white/10 text-gray-300 border-white/10'
                }`}
                title="Toggle in-portal next up recommendations overlay"
              >
                <Sparkles size={11} className={isEnded ? 'text-white' : 'text-emerald-400'} />
                <span>{isEnded ? 'Hide Next Up' : 'Next Up Masterclasses'}</span>
              </button>

              <button
                onClick={() => {
                  setShowAddBookmark(true);
                  setActiveTab('notes');
                }}
                className="px-2.5 py-1 rounded-lg bg-indigo-600/30 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/40 text-[11px] font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                title="Add developer note linked to current timestamp"
              >
                <Bookmark size={11} />
                <span>+ Bookmark at {formatDuration(currentTime)}</span>
              </button>
            </div>
          </div>

          {/* Universal YouTube Player Input Bar */}
          <div className="px-4 py-2 bg-[#0c0d18] border-t border-white/10 flex items-center gap-2">
            <Search size={14} className="text-emerald-400 shrink-0" />
            <input
              type="text"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handlePlayCustomInput();
              }}
              placeholder="Paste ANY YouTube URL or 11-char Video ID to stream directly on this website..."
              className="flex-1 bg-transparent text-xs text-white placeholder-gray-500 focus:outline-none font-mono"
            />
            {inputError && (
              <span className="text-[10px] text-rose-400 shrink-0">{inputError}</span>
            )}
            <button
              onClick={handlePlayCustomInput}
              className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors cursor-pointer shrink-0 shadow"
            >
              Stream Now
            </button>
          </div>

          {/* Video Metadata Row */}
          <div className="p-3.5 bg-slate-900/90 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <div>
              <div className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                <span className="text-indigo-300 font-extrabold">{activeRecord.channel}</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/10 text-gray-300">
                  #{activeRecord.subcategoryId || 1} {activeRecord.category}
                </span>
                {activeRecord.domain && (
                  <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-medium border border-indigo-500/30">
                    {activeRecord.domain}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 text-gray-300 flex-wrap">
              {activeRecord.viewCount && (
                <span className="flex items-center gap-1">
                  <Eye size={12} className="text-cyan-400" />
                  {activeRecord.viewCount.toLocaleString()} views
                </span>
              )}
              {activeRecord.likes && (
                <span className="flex items-center gap-1">
                  <ThumbsUp size={12} className="text-rose-400" />
                  {activeRecord.likes.toLocaleString()} likes
                </span>
              )}
              {duration > 0 && (
                <span className="flex items-center gap-1">
                  <Clock size={12} className="text-amber-400" />
                  {formatDuration(duration)}
                </span>
              )}
            </div>
          </div>

          {/* IN-MODAL TABS: Next Up / Developer Notes / AI Takeaways */}
          <div className="bg-[#090a10] border-t border-white/10">
            <div className="flex items-center border-b border-white/10 px-4 gap-2 bg-slate-900/40 overflow-x-auto scrollbar-none">
              <button
                onClick={() => setActiveTab('related')}
                className={`py-3 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
                  activeTab === 'related'
                    ? 'border-indigo-500 text-indigo-400'
                    : 'border-transparent text-gray-400 hover:text-gray-200'
                }`}
              >
                <ListVideo size={14} />
                <span>Next Up & Related ({relatedVideos.length})</span>
              </button>

              <button
                onClick={() => setActiveTab('notes')}
                className={`py-3 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
                  activeTab === 'notes'
                    ? 'border-indigo-500 text-indigo-400'
                    : 'border-transparent text-gray-400 hover:text-gray-200'
                }`}
              >
                <FileText size={14} />
                <span>Developer Notes & Timestamps {notesDoc?.bookmarks.length ? `(${notesDoc.bookmarks.length})` : ''}</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('transcript');
                  void handleLoadTranscript();
                }}
                className={`py-3 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
                  activeTab === 'transcript'
                    ? 'border-emerald-500 text-emerald-400'
                    : 'border-transparent text-gray-400 hover:text-gray-200'
                }`}
              >
                <Search size={14} />
                <span>Transcript & Chapters {transcriptSegments.length > 0 ? `(${transcriptSegments.length})` : ''}</span>
              </button>

              <button
                onClick={() => setActiveTab('discussions')}
                className={`py-3 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'discussions'
                    ? 'border-purple-500 text-purple-400'
                    : 'border-transparent text-gray-400 hover:text-gray-200'
                }`}
              >
                <ThumbsUp size={13} />
                <span>Community Q&amp;A ({discussions.length})</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('ai-summary');
                  if (!aiSummary && !loadingAi) {
                    handleFetchAiSummary();
                  }
                }}
                className={`py-3 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
                  activeTab === 'ai-summary'
                    ? 'border-indigo-500 text-indigo-400'
                    : 'border-transparent text-gray-400 hover:text-gray-200'
                }`}
              >
                <Sparkles size={14} className="text-amber-400" />
                <span>AI Key Takeaways</span>
              </button>
            </div>

            {/* TAB 1: Related Masterclasses Carousel */}
            {activeTab === 'related' && (
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                    <h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                      <span>
                        {liveRelatedVideos.length > 0
                          ? `Live YouTube Recommended & Next Up (${liveRelatedVideos.length})`
                          : `Curriculum Stream: Next Up from ${activeRecord.channel}`}
                      </span>
                    </h4>
                    {loadingLiveRelated && (
                      <span className="text-[10px] text-sky-400 font-medium">Loading live recommendations...</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {relatedVideos.length > 0 && (
                      <button
                        onClick={handleSaveAllRelatedToSite}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                          savedAllRelatedDone
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : 'bg-[#0D99FF]/15 hover:bg-[#0D99FF] text-sky-300 hover:text-white border-[#0D99FF]/40'
                        }`}
                        title="Save all recommended videos directly into your DevTube catalog & sync to mobile"
                      >
                        {savedAllRelatedDone ? <Check size={12} /> : <Plus size={12} />}
                        <span>
                          {savedAllRelatedDone
                            ? 'Saved & Synced to Website!'
                            : `+ Add All Recommended (${Math.min(12, liveRelatedVideos.length || relatedVideos.length)}) to Website`}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-stretch gap-3 overflow-x-auto pb-2 scrollbar-thin">
                  {relatedVideos.map((rel) => {
                    const relProgress = getWatchProgress(rel.videoId);
                    return (
                      <div
                        key={rel.id || rel.videoId}
                        onClick={() => handlePlayRelated(rel)}
                        className="w-56 shrink-0 p-2.5 rounded-xl border border-white/10 bg-slate-900/80 hover:bg-slate-800 hover:border-indigo-500/50 transition-all cursor-pointer group flex flex-col justify-between shadow-md"
                      >
                        <div>
                          <div className="relative w-full aspect-video rounded-lg bg-black overflow-hidden mb-2">
                            <img
                              src={getVideoThumbnail(rel)}
                              alt={rel.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                              onError={(e) => handleThumbnailError(e, rel.videoId)}
                            />
                            <div className="absolute inset-0 bg-black/30 group-hover:bg-black/0 transition-colors" />
                            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                              <div className="w-9 h-9 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-lg">
                                <Play size={14} fill="white" className="ml-0.5" />
                              </div>
                            </div>
                            {rel.duration && (
                              <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-white">
                                {formatDuration(rel.duration)}
                              </span>
                            )}
                            {/* Watch Progress bar */}
                            {relProgress && relProgress.progressPercent > 0 && (
                              <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/50">
                                <div
                                  className="h-full bg-indigo-500"
                                  style={{ width: `${relProgress.progressPercent}%` }}
                                />
                              </div>
                            )}
                          </div>
                          <h5 className="text-xs font-bold text-white line-clamp-2 leading-tight group-hover:text-indigo-300 transition-colors">
                            {rel.title}
                          </h5>
                        </div>
                        <div className="mt-2 pt-2 border-t border-white/5 flex items-center justify-between text-[10px] text-gray-400">
                          <span className="truncate max-w-[120px]">{rel.channel}</span>
                          <span className="text-indigo-400 font-bold flex items-center gap-0.5">
                            <Play size={8} fill="currentColor" /> Play Here
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 2: Developer Notes & Timestamps */}
            {activeTab === 'notes' && notesDoc && (
              <div className="p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <FileText size={16} className="text-indigo-400" />
                      <span>Developer Scratchpad & Timestamp Anchors</span>
                    </h4>
                    <p className="text-[11px] text-gray-400 mt-0.5">
                      Notes are auto-saved locally. Click any timestamp to jump the video directly to that code concept.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setShowAddBookmark((v) => !v)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
                    >
                      <Plus size={13} />
                      <span>Bookmark ({formatDuration(currentTime)})</span>
                    </button>
                    <button
                      onClick={() => exportNotesAsMarkdown(notesDoc)}
                      className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-gray-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors border border-white/10"
                      title="Download as .md file"
                    >
                      <Download size={13} />
                      <span>Export .md</span>
                    </button>
                  </div>
                </div>

                {/* Add Bookmark Form */}
                {showAddBookmark && (
                  <div className="p-3.5 rounded-xl border border-indigo-500/30 bg-indigo-950/20 space-y-2.5 animate-in fade-in">
                    <div className="flex items-center justify-between text-xs font-bold text-indigo-300">
                      <span>Anchor Note at {formatDuration(currentTime)}</span>
                      <button onClick={() => setShowAddBookmark(false)} className="text-gray-400 hover:text-white">
                        <X size={14} />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={newBookmarkText}
                      onChange={(e) => setNewBookmarkText(e.target.value)}
                      placeholder="Note takeaway (e.g. Setting up Docker compose & environment vars)..."
                      className="w-full px-3 py-1.5 rounded-lg bg-black/60 border border-white/10 text-xs text-white placeholder-gray-500 outline-none focus:border-indigo-500"
                    />
                    <textarea
                      value={newBookmarkCode}
                      onChange={(e) => setNewBookmarkCode(e.target.value)}
                      placeholder="Optional code snippet or CLI command..."
                      rows={2}
                      className="w-full px-3 py-1.5 rounded-lg bg-black/60 border border-white/10 text-xs text-emerald-300 font-mono placeholder-gray-500 outline-none focus:border-indigo-500"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setShowAddBookmark(false)}
                        className="px-2.5 py-1 text-xs text-gray-400 hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleAddBookmark}
                        className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                      >
                        Save Anchor
                      </button>
                    </div>
                  </div>
                )}

                {/* List of Timestamp Bookmarks */}
                {notesDoc.bookmarks.length > 0 && (
                  <div className="space-y-2">
                    <h5 className="text-xs font-semibold text-gray-400">Timestamped Bookmarks</h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {notesDoc.bookmarks.map((bm) => (
                        <div
                          key={bm.id}
                          className="p-2.5 rounded-xl bg-slate-900/80 border border-white/10 flex items-start justify-between gap-2 group hover:border-indigo-500/40 transition-colors"
                        >
                          <div
                            onClick={() => seekToTimestamp(bm.timestamp)}
                            className="flex-1 min-w-0 cursor-pointer"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-[10px] font-mono font-bold flex items-center gap-0.5">
                                <Play size={8} fill="currentColor" /> {bm.formattedTime}
                              </span>
                              <span className="text-xs font-medium text-white truncate">{bm.text}</span>
                            </div>
                            {bm.codeSnippet && (
                              <pre className="mt-1 text-[10px] font-mono text-emerald-400 bg-black/60 p-1 rounded overflow-x-auto">
                                {bm.codeSnippet}
                              </pre>
                            )}
                          </div>
                          <button
                            onClick={() => handleDeleteBookmark(bm.id)}
                            className="text-gray-500 hover:text-rose-400 p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                            title="Delete anchor"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Freeform Markdown Notes Textarea */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-gray-400">
                    <span>Personal Scratchpad (Markdown supported)</span>
                    <span className="text-[10px]">Saved to browser storage</span>
                  </div>
                  <textarea
                    value={notesDoc.content}
                    onChange={(e) => handleNotesChange(e.target.value)}
                    placeholder="Type personal takeaways, architecture notes, or code patterns here..."
                    rows={4}
                    className="w-full p-3 rounded-xl bg-black/60 border border-white/10 text-xs text-gray-200 placeholder-gray-500 outline-none focus:border-indigo-500 font-mono transition-colors"
                  />
                </div>
              </div>
            )}

            {/* TAB 2.5: Interactive Transcript & Timed Chapter Jump */}
            {activeTab === 'transcript' && (
              <div className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <Search size={15} className="text-emerald-400" />
                      <span>Searchable Video Transcript & Timed Chapters</span>
                    </h4>
                    <p className="text-[11px] text-gray-400">
                      Click any spoken caption or chapter timestamp to jump directly inside DevTube.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={transcriptQuery}
                      onChange={(e) => setTranscriptQuery(e.target.value)}
                      placeholder="Filter spoken keywords..."
                      className="px-3 py-1.5 rounded-lg bg-black/70 border border-white/15 text-xs text-white placeholder-gray-500 outline-none focus:border-emerald-500"
                    />
                    <button
                      onClick={() => void handleLoadTranscript(true)}
                      disabled={loadingTranscript}
                      className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-gray-200 cursor-pointer flex items-center gap-1 disabled:opacity-50"
                    >
                      <RefreshCw size={12} className={loadingTranscript ? 'animate-spin' : ''} />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                {loadingTranscript && (
                  <div className="py-10 flex flex-col items-center justify-center text-center space-y-2">
                    <div className="w-7 h-7 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                    <p className="text-xs text-gray-400">Extracting timed captions and chapter markers...</p>
                  </div>
                )}

                {!loadingTranscript && videoChapters.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                      Chapters ({videoChapters.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {videoChapters.map((ch, i) => (
                        <button
                          key={`chap-${i}-${ch.time}`}
                          onClick={() => seekToTimestamp(ch.time)}
                          className="px-2.5 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/30 border border-indigo-500/30 text-xs text-indigo-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <span className="font-mono text-[10px] font-bold text-indigo-300">
                            {formatDuration(ch.time)}
                          </span>
                          <span className="truncate max-w-[200px]">{ch.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {!loadingTranscript && transcriptSegments.length > 0 ? (
                  <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1 scrollbar-thin">
                    {transcriptSegments
                      .filter(
                        (seg) =>
                          !transcriptQuery.trim() ||
                          seg.text.toLowerCase().includes(transcriptQuery.trim().toLowerCase())
                      )
                      .slice(0, 250)
                      .map((seg, idx) => (
                        <button
                          key={`seg-${idx}-${seg.start}`}
                          onClick={() => seekToTimestamp(seg.start)}
                          className="w-full text-left p-2 rounded-xl bg-slate-900/70 hover:bg-emerald-950/50 border border-white/10 hover:border-emerald-500/40 flex items-start gap-2.5 cursor-pointer transition-colors group"
                        >
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[10px] font-bold shrink-0 mt-0.5">
                            {formatDuration(seg.start)}
                          </span>
                          <span className="text-xs text-gray-200 group-hover:text-white leading-relaxed">
                            {seg.text}
                          </span>
                        </button>
                      ))}
                  </div>
                ) : (
                  !loadingTranscript && (
                    <div className="p-6 rounded-xl border border-dashed border-white/15 text-center text-xs text-gray-400">
                      No speech captions were exposed for this video. You can still add custom timestamped bookmarks under the <strong>Developer Notes</strong> tab.
                    </div>
                  )
                )}
              </div>
            )}

            {/* TAB 2.7: Developer Community Q&A & Timestamp Discussions */}
            {activeTab === 'discussions' && (
              <div className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <ThumbsUp size={14} className="text-purple-400" />
                      <span>Community Discussions &amp; Timestamp Q&amp;A</span>
                    </h4>
                    <p className="text-[11px] text-gray-400">
                      Include a timestamp like <code className="text-purple-300">02:15</code> to create a clickable video jump anchor for other developers.
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!commentText.trim() || !activeRecord) return;
                    setPostingComment(true);
                    try {
                      const updated = await postVideoComment(activeRecord.videoId, commentText, commentCode);
                      setDiscussions(updated);
                      setCommentText('');
                      setCommentCode('');
                    } finally {
                      setPostingComment(false);
                    }
                  }}
                  className="p-3 rounded-xl border border-purple-500/30 bg-purple-950/20 space-y-2"
                >
                  <textarea
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    rows={2}
                    placeholder="Ask a question, share an insight (e.g. 'At 02:15 why does n-gram sparsity happen?'), or help peers..."
                    className="w-full px-3 py-2 rounded-lg bg-black/70 border border-white/15 text-xs text-white placeholder-gray-500 outline-none focus:border-purple-500"
                  />
                  <div className="flex flex-wrap gap-2 items-center">
                    <input
                      type="text"
                      value={commentCode}
                      onChange={(e) => setCommentCode(e.target.value)}
                      placeholder="Optional snippet or terminal command..."
                      className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-black/70 border border-white/15 text-[11px] font-mono text-emerald-300 placeholder-gray-500 outline-none focus:border-purple-500"
                    />
                    <button
                      type="submit"
                      disabled={!commentText.trim() || postingComment}
                      className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                    >
                      {postingComment ? 'Posting...' : 'Post to Community'}
                    </button>
                  </div>
                </form>

                {discussions.length === 0 ? (
                  <div className="p-6 rounded-xl border border-dashed border-white/15 text-center text-xs text-gray-400">
                    Start the discussion! Share a key timestamp or question about <strong>{activeRecord.title}</strong>.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1 scrollbar-thin">
                    {discussions.map((cmt) => (
                      <div
                        key={cmt.id}
                        className="p-3 rounded-xl bg-slate-900/80 border border-white/10 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-bold text-white truncate">{cmt.authorName}</span>
                            <span className="text-[10px] font-mono text-indigo-400">{cmt.authorHandle}</span>
                            {cmt.authorRole && (
                              <span className="text-[10px] text-gray-400 hidden sm:inline">• {cmt.authorRole}</span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setDiscussions(upvoteVideoComment(activeRecord.videoId, cmt.id))}
                            className="px-2 py-0.5 rounded-lg bg-white/5 hover:bg-purple-500/20 border border-white/10 text-[11px] font-semibold text-gray-300 hover:text-purple-300 flex items-center gap-1 cursor-pointer"
                          >
                            <ThumbsUp size={10} />
                            <span>{cmt.upvotes}</span>
                          </button>
                        </div>
                        <p className="text-xs text-gray-200 leading-relaxed">{cmt.text}</p>
                        {cmt.timestampSeconds !== undefined && (
                          <button
                            type="button"
                            onClick={() => seekToTimestamp(cmt.timestampSeconds!)}
                            className="px-2 py-0.5 rounded bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-300 border border-indigo-500/30 text-[10px] font-mono font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Play size={8} fill="currentColor" />
                            <span>Jump to {formatDuration(cmt.timestampSeconds)}</span>
                          </button>
                        )}
                        {cmt.codeSnippet && (
                          <pre className="p-2 rounded-lg bg-black/80 border border-white/10 text-[11px] font-mono text-emerald-300 overflow-x-auto">
                            {cmt.codeSnippet}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: Groq AI Video Takeaways & Key Concepts */}
            {activeTab === 'ai-summary' && (
              <div className="p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center border border-amber-500/30">
                      <Sparkles size={16} />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center gap-2">
                        <span>AI Video Takeaways & Technical Summary</span>
                        {aiSummary?.difficulty && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-bold border border-indigo-500/30">
                            {aiSummary.difficulty}
                          </span>
                        )}
                      </h4>
                      <p className="text-[11px] text-gray-400">
                        Synthesized core prerequisites, architectural takeaways, and terminal commands.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {aiSummary && (
                      <>
                        <button
                          onClick={() => {
                            addFlashcard({
                              front: `Key takeaway from "${activeRecord.title}": What is the main architectural takeaway?`,
                              back: `${aiSummary.overview}\n\n• ${aiSummary.keyTakeaways.slice(0, 2).join('\n• ')}`,
                              domain: activeRecord.domain || 'AI & Machine Learning',
                              category: activeRecord.category,
                              videoId: activeRecord.videoId,
                              videoTitle: activeRecord.title,
                            });
                            setSavedFlashcardDone(true);
                            setTimeout(() => setSavedFlashcardDone(false), 2200);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600/30 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          {savedFlashcardDone ? <Check size={12} /> : <Bookmark size={12} />}
                          <span>{savedFlashcardDone ? 'Flashcard Saved!' : 'Save Flashcard'}</span>
                        </button>
                        <button
                          onClick={handleCopyAiToNotes}
                          className="px-3 py-1.5 rounded-lg bg-indigo-600/30 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/40 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <FileText size={12} />
                          <span>Save to My Notes</span>
                        </button>
                      </>
                    )}
                    <button
                      onClick={handleFetchAiSummary}
                      disabled={loadingAi}
                      className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-gray-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors border border-white/10 disabled:opacity-50"
                    >
                      <RefreshCw size={12} className={loadingAi ? 'animate-spin text-amber-400' : ''} />
                      <span>{loadingAi ? 'Generating...' : 'Regenerate'}</span>
                    </button>
                  </div>
                </div>

                {loadingAi && (
                  <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
                    <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                    <p className="text-xs text-gray-400">Synthesizing developer key takeaways with Groq LLM...</p>
                  </div>
                )}

                {aiError && !loadingAi && (
                  <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-950/20 text-xs text-rose-300 flex items-center justify-between">
                    <span>{aiError}</span>
                    <button
                      onClick={handleFetchAiSummary}
                      className="px-2.5 py-1 rounded bg-rose-600 text-white font-bold cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {aiSummary && !loadingAi && (
                  <div className="space-y-4 animate-in fade-in duration-200">
                    {/* Overview */}
                    <div className="p-3.5 rounded-xl bg-slate-900/90 border border-white/10">
                      <h5 className="text-xs font-bold text-indigo-300 mb-1">Architecture & Tutorial Overview</h5>
                      <p className="text-xs text-gray-200 leading-relaxed">{aiSummary.overview}</p>
                    </div>

                    {/* Prerequisites */}
                    {aiSummary.prerequisites.length > 0 && (
                      <div>
                        <h5 className="text-xs font-semibold text-gray-400 mb-2">Prerequisites</h5>
                        <div className="flex flex-wrap gap-1.5">
                          {aiSummary.prerequisites.map((p, idx) => (
                            <span
                              key={idx}
                              className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-gray-300 flex items-center gap-1"
                            >
                              <CheckCircle2 size={11} className="text-emerald-400 shrink-0" />
                              <span>{p}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Core Takeaways */}
                    {aiSummary.keyTakeaways.length > 0 && (
                      <div className="space-y-2">
                        <h5 className="text-xs font-semibold text-gray-400">Core Technical Takeaways</h5>
                        <div className="space-y-2">
                          {aiSummary.keyTakeaways.map((t, idx) => (
                            <div
                              key={idx}
                              className="p-3 rounded-xl bg-slate-900/60 border border-white/10 flex items-start gap-2.5"
                            >
                              <span className="w-5 h-5 rounded-full bg-indigo-500/20 text-indigo-400 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5 border border-indigo-500/30">
                                {idx + 1}
                              </span>
                              <span className="text-xs text-gray-200 leading-snug">{t}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Code Snippets / Commands */}
                    {aiSummary.codeSnippets.length > 0 && (
                      <div className="space-y-2">
                        <h5 className="text-xs font-semibold text-gray-400 flex items-center gap-1.5">
                          <Code2 size={13} className="text-emerald-400" />
                          <span>Code & Terminal Quickstart</span>
                        </h5>
                        <div className="space-y-1.5">
                          {aiSummary.codeSnippets.map((c, idx) => (
                            <div key={idx} className="relative group">
                              <pre className="p-3 rounded-xl bg-black/80 border border-white/10 text-xs font-mono text-emerald-300 overflow-x-auto">
                                {c}
                              </pre>
                              <button
                                onClick={() => navigator.clipboard.writeText(c)}
                                className="absolute right-2 top-2 px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] text-gray-300 transition-colors"
                              >
                                Copy
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
