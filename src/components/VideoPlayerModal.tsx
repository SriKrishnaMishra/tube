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
  Pause,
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
  Repeat,
  Pin,
  Radio,
  ChevronDown,
  Link2,
  ExternalLink,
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
import { rankVideoToVideoRecommendations } from '../recommendationEngine';
import { inferTaxonomyMatch } from '../taxonomy';
import { recordVideoView } from '../utils/recommendationSignals';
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
  getSocialProfile,
  VideoDiscussionComment,
} from '../utils/socialStore';
import {
  getStudyQueue,
  removeFromStudyQueue,
  setStudyQueueActiveVideo,
  STUDY_QUEUE_UPDATED_EVENT,
  StudyQueueState,
} from '../utils/studyQueue';
import {
  subscribeCoWatchSync,
  syncStudyRoomPlayback,
  CoWatchSyncEvent,
} from '../utils/communityFeedStore';
import { recordWatchActivity } from '../utils/habitTracker';
import {
  copyShareUrl,
  buildWhatsAppShareUrl,
  buildXShareUrl,
} from '../utils/shareLink';

interface VideoPlayerModalProps {
  record: ContentRecord | null;
  onClose: () => void;
  allRecords?: ContentRecord[];
  onSelectVideo?: (record: ContentRecord) => void;
}

interface AiFlashcard {
  front: string;
  back: string;
  timestamp?: number;
}

interface AiSummaryData {
  overview: string;
  prerequisites: string[];
  keyTakeaways: string[];
  codeSnippets: string[];
  flashcards?: AiFlashcard[];
  difficulty: string;
  engine?: string;
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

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
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const shareMenuRef = useRef<HTMLDivElement | null>(null);
  const [customInput, setCustomInput] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);

  // Community Q&A & Timestamp Discussions state
  const [discussions, setDiscussions] = useState<VideoDiscussionComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [commentCode, setCommentCode] = useState('');
  const [isCommunityNote, setIsCommunityNote] = useState(false);
  const [postingComment, setPostingComment] = useState(false);

  // Study Queue & Co-Watch Study Room state
  const [studyQueue, setStudyQueueState] = useState<StudyQueueState>(() => getStudyQueue());
  const suppressSyncRef = useRef<boolean>(false);
  const suppressSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevPlayerStateRef = useRef<number | null>(null);
  const activeRecordRef = useRef<ContentRecord | null>(activeRecord);
  const currentTimeRef = useRef<number>(0);

  // Watch Studio Power Controls: playback rate & A-B segment loop
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const playbackRateRef = useRef<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [loopStart, setLoopStart] = useState<number | null>(null);
  const [loopEnd, setLoopEnd] = useState<number | null>(null);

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
  const [savedBatchCount, setSavedBatchCount] = useState<number | null>(null);
  const [copiedSnippetIdx, setCopiedSnippetIdx] = useState<number | null>(null);
  const [liveRelatedVideos, setLiveRelatedVideos] = useState<ContentRecord[]>([]);
  const [loadingLiveRelated, setLoadingLiveRelated] = useState(false);
  const [savedAllRelatedDone, setSavedAllRelatedDone] = useState(false);

  useEffect(() => {
    activeRecordRef.current = activeRecord;
  }, [activeRecord]);

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    playbackRateRef.current = playbackRate;
  }, [playbackRate]);

  // Subscribe to Study Queue updates across DevTube
  useEffect(() => {
    const syncQueue = () => setStudyQueueState(getStudyQueue());
    window.addEventListener(STUDY_QUEUE_UPDATED_EVENT, syncQueue);
    return () => window.removeEventListener(STUDY_QUEUE_UPDATED_EVENT, syncQueue);
  }, []);

  // Keep Study Queue active video index synced with the currently playing video
  useEffect(() => {
    if (!activeRecord?.videoId) return;
    const current = getStudyQueue();
    const idx = current.items.findIndex((it) => it.videoId === activeRecord.videoId);
    if (idx !== -1 && idx !== current.currentIndex) {
      setStudyQueueActiveVideo(activeRecord.videoId);
    }
  }, [activeRecord?.videoId]);

  // Helper to post YouTube IFrame API commands without reloading the iframe
  const sendIframeCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
    } catch {}
  }, []);

  // Initialize playback & resume state for a record (explicit startTime overrides prior progress)
  const initializeRecordState = useCallback((nextRecord: ContentRecord) => {
    const vidId = nextRecord.videoId;
    const progress = getWatchProgress(vidId);
    const isShort =
      (nextRecord.url || '').includes('/shorts/') ||
      (nextRecord.title || '').toLowerCase().includes('#shorts');
    setAspectRatio(isShort ? '9:16' : '16:9');

    if (typeof nextRecord.startTime === 'number' && nextRecord.startTime >= 0) {
      setResumeTime(Math.floor(nextRecord.startTime));
      setCurrentTime(Math.floor(nextRecord.startTime));
      setHasResumedBanner(false);
    } else if (progress && progress.currentTime > 8 && !progress.completed) {
      setResumeTime(Math.floor(progress.currentTime));
      setCurrentTime(Math.floor(progress.currentTime));
      setHasResumedBanner(true);
    } else {
      setResumeTime(0);
      setCurrentTime(0);
      setHasResumedBanner(false);
    }

    setIsEnded(false);
    setIsPausedOverlayVisible(false);
    setIsPlaying(true);
    prevPlayerStateRef.current = null;
    setEmbedErrorCode(null);
    setAutoPlayCountdown(null);
    setLoopStart(null);
    setLoopEnd(null);
    setIsCommunityNote(false);
    setSavedBatchCount(null);
    setDuration(nextRecord.duration || progress?.duration || 600);
    setNotesDoc(getVideoNotes(vidId, nextRecord.title, nextRecord.channel));
    setAiSummary(null);
    setTranscriptSegments([]);
    setVideoChapters([]);
    setTranscriptQuery('');
    setTranscriptLoadedFor(null);
    setIframeKey((k) => k + 1);
    recordVideoView(nextRecord);
    void fetchVideoComments(vidId).then(setDiscussions);
  }, []);

  // Initialize playback & resume time on record change
  useEffect(() => {
    setActiveRecord(record);
    if (record) {
      initializeRecordState(record);
    }
  }, [record, initializeRecordState]);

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
      if (playbackRateRef.current !== 1) {
        win.postMessage(
          JSON.stringify({ event: 'command', func: 'setPlaybackRate', args: [playbackRateRef.current] }),
          '*'
        );
      }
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

  // YouTube IFrame postMessage listener for real-time playback position, pause, co-watch sync & error auto-failover
  useEffect(() => {
    const handlePlayerStateTransition = (st: number) => {
      if (st === 0) {
        setIsEnded(true);
        setIsPlaying(false);
        setIsPausedOverlayVisible(false);
        setAutoPlayCountdown(6);
      } else if (st === 1) {
        setIsPlaying(true);
        setIsPausedOverlayVisible(false);
        setEmbedErrorCode(null);
        if (
          prevPlayerStateRef.current !== 1 &&
          activeRecordRef.current?.studyRoomId &&
          !suppressSyncRef.current
        ) {
          const profile = getSocialProfile();
          syncStudyRoomPlayback(
            activeRecordRef.current.studyRoomId,
            activeRecordRef.current.videoId,
            'play',
            currentTimeRef.current,
            profile.displayName
          );
        }
      } else if (st === 2) {
        setIsPlaying(false);
        setIsPausedOverlayVisible(true);
        if (
          prevPlayerStateRef.current !== 2 &&
          activeRecordRef.current?.studyRoomId &&
          !suppressSyncRef.current
        ) {
          const profile = getSocialProfile();
          syncStudyRoomPlayback(
            activeRecordRef.current.studyRoomId,
            activeRecordRef.current.videoId,
            'pause',
            currentTimeRef.current,
            profile.displayName
          );
        }
      }
      prevPlayerStateRef.current = st;
    };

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
          if (typeof data.info.playerState === 'number') {
            handlePlayerStateTransition(data.info.playerState);
          }
        } else if (data && (data.event === 'onStateChange' || data.event === 'stateChange')) {
          const st = Number(data.info ?? data.data);
          if (!Number.isNaN(st)) {
            handlePlayerStateTransition(st);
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

  // Co-Watch Study Room live sync subscriber (guarded by suppressSyncRef to avoid feedback loops)
  useEffect(() => {
    const roomId = activeRecord?.studyRoomId;
    const videoId = activeRecord?.videoId;
    if (!roomId || !videoId) return;

    const unsubscribe = subscribeCoWatchSync((event: CoWatchSyncEvent) => {
      if (event.type !== 'room-playback' || event.roomId !== roomId || event.videoId !== videoId) {
        return;
      }
      suppressSyncRef.current = true;
      try {
        if (event.state === 'seek' && typeof event.currentTime === 'number') {
          const target = Math.max(0, Math.floor(event.currentTime));
          setCurrentTime(target);
          setIsEnded(false);
          setIsPlaying(true);
          sendIframeCommand('seekTo', [target, true]);
          sendIframeCommand('playVideo', []);
        } else if (event.state === 'play') {
          if (
            typeof event.currentTime === 'number' &&
            Math.abs(event.currentTime - currentTimeRef.current) > 2
          ) {
            const target = Math.max(0, Math.floor(event.currentTime));
            setCurrentTime(target);
            sendIframeCommand('seekTo', [target, true]);
          }
          setIsPlaying(true);
          setIsPausedOverlayVisible(false);
          sendIframeCommand('playVideo', []);
        } else if (event.state === 'pause') {
          setIsPlaying(false);
          setIsPausedOverlayVisible(true);
          sendIframeCommand('pauseVideo', []);
        }
      } finally {
        if (suppressSyncTimerRef.current) {
          clearTimeout(suppressSyncTimerRef.current);
        }
        suppressSyncTimerRef.current = setTimeout(() => {
          suppressSyncRef.current = false;
          suppressSyncTimerRef.current = null;
        }, 600);
      }
    });

    return () => {
      if (suppressSyncTimerRef.current) {
        clearTimeout(suppressSyncTimerRef.current);
        suppressSyncTimerRef.current = null;
      }
      suppressSyncRef.current = false;
      unsubscribe();
    };
  }, [activeRecord?.studyRoomId, activeRecord?.videoId, sendIframeCommand]);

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
        recordWatchActivity(6);
      }
    }, 6000);

    return () => clearInterval(interval);
  }, [activeRecord, currentTime, duration]);

  // Close Share dropdown on outside click
  useEffect(() => {
    if (!shareMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (shareMenuRef.current && !shareMenuRef.current.contains(e.target as Node)) {
        setShareMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [shareMenuOpen]);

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

  const handleClose = useCallback(() => {
    saveCurrentProgress();
    onClose();
  }, [saveCurrentProgress, onClose]);

  // Zero-reload seek via YouTube IFrame postMessage API (only reload when switching fallback proxy streams)
  const seekToTimestamp = useCallback(
    (seconds: number, broadcastSync = true) => {
      const targetSeconds = Math.max(0, Math.floor(seconds));
      setCurrentTime(targetSeconds);
      setIsEnded(false);
      setAutoPlayCountdown(null);
      setIsPlaying(true);
      setIsPausedOverlayVisible(false);
      sendIframeCommand('seekTo', [targetSeconds, true]);
      sendIframeCommand('playVideo', []);

      if (broadcastSync && activeRecordRef.current?.studyRoomId && !suppressSyncRef.current) {
        const profile = getSocialProfile();
        syncStudyRoomPlayback(
          activeRecordRef.current.studyRoomId,
          activeRecordRef.current.videoId,
          'seek',
          targetSeconds,
          profile.displayName
        );
      }
    },
    [sendIframeCommand]
  );

  // Apply playback speed via YouTube IFrame API
  const applyPlaybackRate = useCallback(
    (rate: number) => {
      setPlaybackRate(rate);
      sendIframeCommand('setPlaybackRate', [rate]);
    },
    [sendIframeCommand]
  );

  // A-B Segment Loop: auto-seek back to A whenever playback reaches B
  useEffect(() => {
    if (loopStart !== null && loopEnd !== null && loopEnd > loopStart && currentTime >= loopEnd) {
      seekToTimestamp(loopStart, false);
    }
  }, [currentTime, loopStart, loopEnd, seekToTimestamp]);

  // Restart video from 0:00 without reloading the iframe
  const handleRestartFromBeginning = () => {
    setIsEnded(false);
    setAutoPlayCountdown(null);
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
    if (onSelectVideo) {
      onSelectVideo(newRecord);
    } else {
      initializeRecordState(newRecord);
    }

    // Resolve real title & author asynchronously, infer accurate taxonomy, and save to persistent library
    fetchYouTubeOEmbed(extractedId)
      .then((meta) => {
        const title = meta?.title || newRecord.title;
        const channel = meta?.author || newRecord.channel;
        const tax = inferTaxonomyMatch(title, channel);
        const enriched: ContentRecord = {
          ...newRecord,
          title,
          channel,
          domain: tax.domainName,
          category: tax.categoryName,
          subcategoryId: tax.subcategoryId,
        };
        saveCustomVideo(enriched);
        setActiveRecord((prev) =>
          prev && prev.videoId === extractedId
            ? {
                ...prev,
                title: enriched.title,
                channel: enriched.channel,
                domain: enriched.domain,
                category: enriched.category,
                subcategoryId: enriched.subcategoryId,
              }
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

  // Fetch Groq AI Key Takeaways & Flashcards (auto-loads transcript & chapters if not yet loaded)
  const handleFetchAiSummary = async () => {
    if (!activeRecord) return;
    setLoadingAi(true);
    setAiError(null);
    setSavedBatchCount(null);

    let segments = transcriptSegments;
    let chapters = videoChapters;
    if (segments.length === 0 && transcriptLoadedFor !== activeRecord.videoId) {
      try {
        const transcriptResult = await fetchYouTubeTranscript(activeRecord.videoId);
        segments = transcriptResult.segments;
        chapters = transcriptResult.chapters;
        setTranscriptSegments(segments);
        setVideoChapters(chapters);
        setTranscriptLoadedFor(activeRecord.videoId);
      } catch {
        // Proceed with title/category metadata if captions are unavailable
      }
    }

    const transcriptExcerpt =
      segments.length > 0
        ? segments
            .slice(0, 110)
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
          chapters,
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
      const fallbackCards: AiFlashcard[] =
        chapters.length > 0
          ? chapters.slice(0, 3).map((ch) => ({
              front: `In "${activeRecord.title}", what is covered in '${ch.label}'?`,
              back: `Key engineering walkthrough for ${ch.label} in ${topic}.`,
              timestamp: ch.time,
            }))
          : [
              {
                front: `What core engineering problem does "${activeRecord.title}" solve?`,
                back: `Covers practical mental models, architecture, and developer workflows in ${topic} by ${creator}.`,
                timestamp: 0,
              },
            ];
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
        flashcards: fallbackCards,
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
      `### AI Study Notes`,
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

  // Topic-aware multi-stage ranker blending Live YouTube Up-Next + Catalog + Taxonomy Affinity + MMR Diversity
  const relatedVideos = useMemo(() => {
    if (!activeRecord) return [];
    return rankVideoToVideoRecommendations({
      anchor: activeRecord,
      candidates: [...liveRelatedVideos, ...(allRecords || [])],
      limit: 20,
    });
  }, [activeRecord, allRecords, liveRelatedVideos]);

  // Prioritize Study Queue's next video before general related recommendations
  const nextQueuedVideo = useMemo(() => {
    if (!activeRecord || studyQueue.items.length === 0) return null;
    const idx = studyQueue.items.findIndex((it) => it.videoId === activeRecord.videoId);
    if (idx !== -1) {
      return idx + 1 < studyQueue.items.length ? studyQueue.items[idx + 1] : null;
    }
    return studyQueue.items[0] || null;
  }, [activeRecord, studyQueue.items]);

  const nextUpCandidate = nextQueuedVideo || relatedVideos[0] || null;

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
      } else {
        initializeRecordState(newRec);
      }
    },
    [saveCurrentProgress, onSelectVideo, allRecords, initializeRecordState]
  );

  const handleNextVideo = useCallback(() => {
    if (nextUpCandidate) {
      handlePlayRelated(nextUpCandidate);
    }
  }, [nextUpCandidate, handlePlayRelated]);

  // Extended Watch Studio keyboard shortcuts (ignore when typing inside inputs/textareas/selects)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      ) {
        return;
      }

      const lower = e.key.toLowerCase();
      if (e.key === 'Escape') {
        if (viewMode === 'theater') setViewMode('modal');
        else handleClose();
      } else if (lower === 't') {
        setViewMode((prev) => (prev === 'theater' ? 'modal' : 'theater'));
      } else if (lower === 'm') {
        setViewMode((prev) => (prev === 'mini' ? 'modal' : 'mini'));
      } else if (lower === 'k' || e.key === ' ') {
        e.preventDefault();
        const nextPlay = !isPlaying;
        setIsPlaying(nextPlay);
        setIsPausedOverlayVisible(!nextPlay);
        sendIframeCommand(nextPlay ? 'playVideo' : 'pauseVideo', []);
      } else if (lower === 'j') {
        e.preventDefault();
        seekToTimestamp(currentTimeRef.current - 10);
      } else if (lower === 'l') {
        e.preventDefault();
        seekToTimestamp(currentTimeRef.current + 10);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekToTimestamp(currentTimeRef.current - 5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekToTimestamp(currentTimeRef.current + 5);
      } else if (e.key === '[') {
        const idx = PLAYBACK_RATES.indexOf(playbackRateRef.current as (typeof PLAYBACK_RATES)[number]);
        const nextIdx = Math.max(0, (idx === -1 ? 1 : idx) - 1);
        applyPlaybackRate(PLAYBACK_RATES[nextIdx]);
      } else if (e.key === ']') {
        const idx = PLAYBACK_RATES.indexOf(playbackRateRef.current as (typeof PLAYBACK_RATES)[number]);
        const nextIdx = Math.min(PLAYBACK_RATES.length - 1, (idx === -1 ? 1 : idx) + 1);
        applyPlaybackRate(PLAYBACK_RATES[nextIdx]);
      } else if (lower === 'b') {
        e.preventDefault();
        setShowAddBookmark(true);
        setActiveTab('notes');
      } else if (lower === 'n') {
        e.preventDefault();
        handleNextVideo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleClose, viewMode, isPlaying, sendIframeCommand, seekToTimestamp, applyPlaybackRate, handleNextVideo]);

  // Auto-play countdown timer when video reaches the end (declared BEFORE early return to obey Rules of Hooks)
  useEffect(() => {
    if (!activeRecord || !isEnded || autoPlayCountdown === null) return;
    if (autoPlayCountdown <= 0) {
      if (nextUpCandidate) {
        handlePlayRelated(nextUpCandidate);
      }
      return;
    }
    const timer = setTimeout(() => {
      setAutoPlayCountdown((prev) => (prev !== null && prev > 0 ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [activeRecord, isEnded, autoPlayCountdown, nextUpCandidate, handlePlayRelated]);

  // Active spoken transcript segment matching currentTime
  const activeTranscriptStart = useMemo(() => {
    if (transcriptSegments.length === 0) return null;
    let activeStart: number | null = null;
    for (let i = 0; i < transcriptSegments.length; i++) {
      if (transcriptSegments[i].start <= currentTime) {
        activeStart = transcriptSegments[i].start;
      } else {
        break;
      }
    }
    return activeStart;
  }, [transcriptSegments, currentTime]);

  const pinnedCommunityNotes = useMemo(
    () => discussions.filter((c) => c.isCommunityNote),
    [discussions]
  );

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
    setIframeKey((k) => k + 1);
  };

  // Mini-Player Dock
  if (viewMode === 'mini') {
    return (
      <div className="fixed bottom-5 right-5 z-[99999] w-80 sm:w-96 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] shadow-xl overflow-hidden text-zinc-900 dark:text-zinc-100 flex flex-col">
        <div className="flex items-center justify-between px-3 py-2 bg-zinc-50 dark:bg-[#141417] border-b border-zinc-200 dark:border-white/[0.08] gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" />
            <span className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">{activeRecord.title}</span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {nextUpCandidate && (
              <button
                onClick={handleNextVideo}
                className="p-1 rounded-md hover:bg-zinc-200 dark:hover:bg-[#202026] text-[#0D99FF] transition-colors cursor-pointer"
                title="Next Video (N)"
              >
                <SkipForward size={13} />
              </button>
            )}
            <button
              onClick={() => setViewMode('modal')}
              className="p-1 rounded-md hover:bg-zinc-200 dark:hover:bg-[#202026] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer"
              title="Expand to Standard Modal (M)"
            >
              <Maximize2 size={13} />
            </button>
            <button
              onClick={() => setViewMode('theater')}
              className="p-1 rounded-md hover:bg-zinc-200 dark:hover:bg-[#202026] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer"
              title="Expand to Theater View (T)"
            >
              <Tv size={13} />
            </button>
            <button
              onClick={handleClose}
              className="p-1 rounded-md hover:bg-zinc-200 dark:hover:bg-[#202026] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer"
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

        <div className="px-3 py-1.5 bg-zinc-50 dark:bg-[#141417] border-t border-zinc-200 dark:border-white/[0.08] text-[10px] flex items-center justify-between text-zinc-500 dark:text-zinc-400">
          <span className="truncate">{activeRecord.channel}</span>
          <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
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
      className={`fixed inset-0 z-[99999] flex items-center justify-center p-2 sm:p-4 backdrop-blur-sm overflow-y-auto ${
        viewMode === 'theater' ? 'bg-black/90' : 'bg-black/65 dark:bg-black/80'
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        className={`relative w-full my-auto rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] shadow-xl text-zinc-900 dark:text-zinc-100 flex flex-col transition-all duration-200 max-h-[96vh] overflow-hidden ${
          viewMode === 'theater' ? 'max-w-6xl w-[95vw]' : 'max-w-4xl'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between px-4 sm:px-5 py-2.5 border-b border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 shrink-0 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] inline-block" />
              Ad-Free Stream
            </span>
            {activeRecord.studyRoomId && (
              <span
                className="inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-md bg-[#0D99FF]/10 text-[#0D99FF] font-medium border border-[#0D99FF]/25 shrink-0"
                title={activeRecord.studyRoomTitle || 'Synced Study Room'}
              >
                <Radio size={11} />
                <span>Co-Watch Live</span>
              </span>
            )}
            {activeRecord.playlistTitle && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] text-zinc-700 dark:text-zinc-300 font-medium border border-zinc-200 dark:border-white/[0.08] truncate max-w-xs shrink-0">
                <ListVideo size={11} className="text-[#0D99FF]" />
                {activeRecord.playlistTitle}
              </span>
            )}
            <h3 className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {activeRecord.title}
            </h3>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Aspect Ratio Mode Switch (16:9 Standard vs 9:16 Dev Shorts Reel) */}
            <button
              onClick={() => setAspectRatio((prev) => (prev === '16:9' ? '9:16' : '16:9'))}
              className={`p-1.5 rounded-md border text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer ${
                aspectRatio === '9:16'
                  ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                  : 'bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-white/[0.08]'
              }`}
              title="Toggle 16:9 Standard vs 9:16 Dev Shorts Reel mode"
            >
              {aspectRatio === '9:16' ? <Smartphone size={13} /> : <Monitor size={13} />}
              <span className="hidden md:inline">{aspectRatio === '9:16' ? '9:16 Shorts' : '16:9 Cinema'}</span>
            </button>

            {/* Next Video Quick Button */}
            {nextUpCandidate && (
              <button
                onClick={handleNextVideo}
                className="hidden sm:flex px-2.5 py-1.5 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.08] text-[11px] font-medium transition-colors items-center gap-1 cursor-pointer"
                title={nextQueuedVideo ? `Next in Study Queue: ${nextQueuedVideo.title} (N)` : 'Play next related video (N)'}
              >
                <SkipForward size={12} className="text-[#0D99FF]" />
                <span className="hidden md:inline">{nextQueuedVideo ? 'Next Queue' : 'Next'}</span>
              </button>
            )}

            {/* Stream Mode Selector */}
            <div className="flex items-center rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] p-0.5 text-[11px]">
              <button
                onClick={() => setPlayerMode('standard-yt')}
                className={`px-2 sm:px-2.5 py-1 rounded-[5px] font-medium transition-colors flex items-center gap-1 cursor-pointer ${
                  playerMode === 'standard-yt'
                    ? 'bg-[#0D99FF] text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
                title="Universal YouTube Stream"
              >
                <Play size={11} />
                <span>HD</span>
              </button>
              <button
                onClick={() => setPlayerMode('clean-yt')}
                className={`px-2 sm:px-2.5 py-1 rounded-[5px] font-medium transition-colors flex items-center gap-1 cursor-pointer ${
                  playerMode === 'clean-yt'
                    ? 'bg-emerald-600 text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
                title="Privacy-Enhanced No-Cookie Stream"
              >
                <ShieldCheck size={11} />
                <span className="hidden sm:inline">No-Cookie</span>
              </button>
              <button
                onClick={() => {
                  setPlayerMode('adfree');
                  setIframeKey((k) => k + 1);
                }}
                className={`hidden sm:flex px-2.5 py-1 rounded-[5px] font-medium transition-colors items-center gap-1 cursor-pointer ${
                  playerMode === 'adfree'
                    ? 'bg-zinc-900 dark:bg-zinc-700 text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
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
                className="hidden sm:block p-1.5 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] text-zinc-700 dark:text-zinc-200 transition-colors border border-zinc-200 dark:border-white/[0.08] text-[11px] cursor-pointer"
                title="Rotate to Next Mirror"
              >
                <RefreshCw size={13} />
              </button>
            )}

            {/* View Mode Toggles (Desktop only) */}
            <button
              onClick={() => setViewMode(viewMode === 'theater' ? 'modal' : 'theater')}
              className={`hidden md:flex p-1.5 rounded-md transition-colors border text-[11px] font-medium items-center gap-1 cursor-pointer ${
                viewMode === 'theater'
                  ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                  : 'bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-white/[0.08]'
              }`}
              title="Toggle Theater Mode (T)"
            >
              <Tv size={13} />
              <span>Theater</span>
            </button>

            <button
              onClick={() => setViewMode('mini')}
              className="hidden sm:flex p-1.5 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.08] transition-colors text-[11px] font-medium items-center gap-1 cursor-pointer"
              title="Minimize to Corner Mini-Player (M)"
            >
              <Minimize2 size={13} />
              <span className="hidden lg:inline">Mini</span>
            </button>

            <div className="relative" ref={shareMenuRef}>
              <button
                type="button"
                onClick={() => setShareMenuOpen((v) => !v)}
                aria-expanded={shareMenuOpen}
                aria-haspopup="menu"
                className="p-1.5 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] text-zinc-700 dark:text-zinc-200 text-[11px] font-medium transition-colors border border-zinc-200 dark:border-white/[0.08] flex items-center gap-1 cursor-pointer"
                title="Share DevTube in-portal video link"
              >
                {copied ? <Check size={12} className="text-[#10B981]" /> : <Share2 size={12} />}
                <span className="hidden sm:inline">{copied ? shareFeedback || 'Copied' : 'Share'}</span>
                <ChevronDown size={11} className="opacity-70" />
              </button>

              {shareMenuOpen && (
                <div
                  role="menu"
                  aria-label="Share options"
                  className="absolute right-0 top-full mt-1.5 w-60 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] shadow-sm p-1 z-50 space-y-0.5"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={async () => {
                      const res = await copyShareUrl(activeRecord.videoId);
                      if (res) {
                        setCopied(true);
                        setShareFeedback('Copied');
                        setTimeout(() => {
                          setCopied(false);
                          setShareFeedback(null);
                        }, 2000);
                      }
                      setShareMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-md text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#202026] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Link2 size={13} className="text-[#0D99FF]" />
                      <span>Copy Link</span>
                    </span>
                    <span className="text-[10px] font-mono text-zinc-400">?v=</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={async () => {
                      const ts = Math.max(5, Math.floor(currentTime));
                      const res = await copyShareUrl(activeRecord.videoId, ts);
                      if (res) {
                        setCopied(true);
                        setShareFeedback(`Copied @ ${formatDuration(ts)}`);
                        setTimeout(() => {
                          setCopied(false);
                          setShareFeedback(null);
                        }, 2200);
                      }
                      setShareMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-md text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#202026] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Clock size={13} className="text-[#0D99FF]" />
                      <span>Copy at Timestamp</span>
                    </span>
                    <span className="text-[10px] font-mono text-zinc-400">
                      &amp;t={Math.max(5, Math.floor(currentTime))}
                    </span>
                  </button>

                  <div className="my-1 border-t border-zinc-200 dark:border-white/[0.08]" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const ts = currentTime >= 5 ? Math.floor(currentTime) : undefined;
                      window.open(
                        buildWhatsAppShareUrl(activeRecord, ts),
                        '_blank',
                        'noopener,noreferrer'
                      );
                      setShareMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-md text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#202026] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <ExternalLink size={13} className="text-[#10B981]" />
                      <span>Share to WhatsApp</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const ts = currentTime >= 5 ? Math.floor(currentTime) : undefined;
                      window.open(
                        buildXShareUrl(activeRecord, ts),
                        '_blank',
                        'noopener,noreferrer'
                      );
                      setShareMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-md text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#202026] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <ExternalLink size={13} className="text-zinc-500 dark:text-zinc-400" />
                      <span>Share to X</span>
                    </span>
                  </button>
                </div>
              )}
            </div>

            <button
              onClick={handleClose}
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] border border-zinc-200 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="Close Player (Esc)"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Watch Progress / Resume Playback Banner */}
        {hasResumedBanner && resumeTime > 0 && (
          <div className="px-4 py-2 bg-[#0D99FF]/10 border-b border-[#0D99FF]/25 flex items-center justify-between text-xs text-zinc-800 dark:text-zinc-100">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#0D99FF] shrink-0" />
              <span>
                Resumed playback at <strong className="font-mono">{formatDuration(resumeTime)}</strong>{' '}
                ({Math.round((resumeTime / (duration || 600)) * 100)}% completed)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleRestartFromBeginning}
                className="px-2 py-0.5 rounded-md bg-white dark:bg-[#202026] hover:bg-zinc-100 dark:hover:bg-[#2A2A32] border border-zinc-200 dark:border-white/[0.08] text-zinc-800 dark:text-zinc-100 text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RotateCcw size={11} />
                <span>Restart from 0:00</span>
              </button>
              <button
                onClick={() => setHasResumedBanner(false)}
                className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white p-0.5 cursor-pointer"
                aria-label="Dismiss resume notice"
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
              aspectRatio === '9:16' ? 'py-2 bg-zinc-950' : 'aspect-video'
            } ${viewMode === 'theater' && aspectRatio === '16:9' ? 'max-h-[72vh]' : ''}`}
          >
            <div
              className={`relative ${
                aspectRatio === '9:16'
                  ? 'w-[340px] max-w-full aspect-[9/16] rounded-lg overflow-hidden border border-white/[0.08]'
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
                <div className="absolute inset-0 z-30 bg-[#141417]/95 backdrop-blur-sm flex flex-col justify-between p-3 sm:p-5 text-zinc-100 overflow-y-auto">
                  {/* Top Header */}
                  <div className="flex items-center justify-between pb-2 border-b border-white/[0.08] shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" />
                      <h4 className="text-xs sm:text-sm font-semibold text-white truncate flex items-center gap-1.5">
                        <Sparkles size={14} className="text-[#0D99FF] shrink-0" />
                        <span>
                          {nextQueuedVideo
                            ? 'Next in Study Queue (In-Portal)'
                            : 'Next Up Masterclass (Stream In-Portal)'}
                        </span>
                      </h4>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {autoPlayCountdown !== null && nextUpCandidate && (
                        <div className="flex items-center gap-1.5 bg-[#0D99FF]/15 border border-[#0D99FF]/30 px-2.5 py-1 rounded-md text-[11px]">
                          <Clock size={11} className="text-[#0D99FF]" />
                          <span className="font-mono font-semibold text-white">
                            Auto-play in {autoPlayCountdown}s
                          </span>
                          <button
                            onClick={() => setAutoPlayCountdown(null)}
                            className="ml-1 text-[10px] text-zinc-300 hover:text-white underline cursor-pointer"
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
                        className="p-1 rounded-md bg-[#202026] hover:bg-[#2A2A32] text-zinc-300 hover:text-white transition-colors cursor-pointer"
                        title="Dismiss overlay"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Main Grid: Primary Next Video + Secondary Cards */}
                  <div className="my-auto py-2 grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-4 items-center">
                    {/* Featured #1 Next Up Masterclass */}
                    {nextUpCandidate && (
                      <div
                        onClick={() => handlePlayRelated(nextUpCandidate)}
                        className="md:col-span-7 rounded-lg border border-white/[0.08] bg-[#18181C] p-3 sm:p-4 hover:border-[#0D99FF] transition-colors cursor-pointer group flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 flex items-center gap-1">
                            <Sparkles size={10} /> {nextQueuedVideo ? 'Study Queue Next' : 'Up Next Recommended'}
                          </span>
                          {nextUpCandidate.duration && (
                            <span className="text-[10px] font-mono text-zinc-300 bg-[#202026] px-2 py-0.5 rounded-md">
                              {formatDuration(nextUpCandidate.duration)}
                            </span>
                          )}
                        </div>

                        <div className="relative w-full aspect-video rounded-md overflow-hidden mb-2.5 bg-black">
                          <img
                            src={getVideoThumbnail(nextUpCandidate)}
                            alt={nextUpCandidate.title}
                            className="w-full h-full object-cover"
                            onError={(e) => handleThumbnailError(e, nextUpCandidate.videoId)}
                          />
                          <div className="absolute inset-0 bg-black/30 group-hover:bg-black/15 transition-colors flex items-center justify-center">
                            <div className="w-12 h-12 rounded-full bg-[#0D99FF] text-white flex items-center justify-center">
                              <Play size={20} fill="white" className="ml-0.5" />
                            </div>
                          </div>
                        </div>

                        <h5 className="text-xs sm:text-sm font-semibold text-white line-clamp-2 group-hover:text-[#0D99FF] transition-colors mb-1">
                          {nextUpCandidate.title}
                        </h5>
                        <p className="text-[11px] text-zinc-400 truncate mb-3">{nextUpCandidate.channel}</p>

                        <button className="w-full py-2 px-3 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white font-medium text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
                          <Play size={13} fill="currentColor" />
                          <span>Stream Next on Website (Ad-Free)</span>
                        </button>
                      </div>
                    )}

                    {/* Secondary Related Grid (Up to 3 videos) */}
                    <div className="md:col-span-5 flex flex-col gap-2">
                      <div className="text-[11px] font-medium text-zinc-400 flex items-center gap-1.5">
                        <ListVideo size={12} className="text-[#0D99FF]" />
                        <span>More Masterclasses in Series</span>
                      </div>

                      {relatedVideos.slice(0, 3).map((rel) => (
                        <div
                          key={rel.id || rel.videoId}
                          onClick={() => handlePlayRelated(rel)}
                          className="p-2 rounded-lg border border-white/[0.08] bg-[#18181C] hover:bg-[#202026] hover:border-[#0D99FF]/60 transition-colors cursor-pointer flex items-center gap-2.5 group"
                        >
                          <div className="relative w-20 h-14 sm:w-24 sm:h-16 rounded-md overflow-hidden bg-black shrink-0">
                            <img
                              src={getVideoThumbnail(rel)}
                              alt={rel.title}
                              className="w-full h-full object-cover"
                              onError={(e) => handleThumbnailError(e, rel.videoId)}
                            />
                            {rel.duration && (
                              <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/85 text-[9px] font-mono text-white">
                                {formatDuration(rel.duration)}
                              </span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <h6 className="text-[11px] sm:text-xs font-medium text-zinc-100 line-clamp-2 leading-tight group-hover:text-[#0D99FF] transition-colors">
                              {rel.title}
                            </h6>
                            <span className="text-[10px] text-zinc-400 truncate block mt-0.5">{rel.channel}</span>
                            <span className="text-[10px] text-emerald-400 font-medium flex items-center gap-1 mt-0.5">
                              <Play size={8} fill="currentColor" /> Play on DevTube
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Bottom Action Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.08] shrink-0 text-xs">
                    <button
                      onClick={handleRestartFromBeginning}
                      className="px-3 py-1.5 rounded-md bg-[#202026] hover:bg-[#2A2A32] border border-white/[0.08] text-zinc-200 hover:text-white font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <RotateCcw size={12} />
                      <span>Replay Current Video</span>
                    </button>

                    <div className="flex items-center gap-2">
                      {relatedVideos.length > 0 && (
                        <button
                          onClick={handleSaveAllRelatedToSite}
                          className="px-3 py-1.5 rounded-md bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/30 font-medium transition-colors cursor-pointer flex items-center gap-1"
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
                        className="px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white font-medium transition-colors cursor-pointer flex items-center gap-1"
                      >
                        <ListVideo size={12} />
                        <span>View All {relatedVideos.length} Related</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* DevTube In-Portal Pause Shelf Overlay */}
              {isPausedOverlayVisible && !isEnded && relatedVideos.length > 0 && (
                <div className="absolute bottom-0 left-0 right-0 z-20 bg-[#141417]/95 border-t border-white/[0.08] pt-2.5 pb-2.5 px-3 sm:px-4 text-white">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                      <ShieldCheck size={13} className="shrink-0" />
                      <span>Related Masterclasses • Plays on DevTube</span>
                    </div>
                    <button
                      onClick={() => setIsPausedOverlayVisible(false)}
                      className="p-1 rounded-md bg-[#202026] hover:bg-[#2A2A32] text-zinc-300 hover:text-white cursor-pointer"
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
                        className="w-40 sm:w-44 shrink-0 rounded-lg border border-white/[0.08] bg-[#18181C] hover:border-[#0D99FF] p-1.5 cursor-pointer transition-colors group"
                      >
                        <div className="relative w-full aspect-video rounded-md overflow-hidden bg-black mb-1">
                          <img
                            src={getVideoThumbnail(rel)}
                            alt={rel.title}
                            className="w-full h-full object-cover"
                            onError={(e) => handleThumbnailError(e, rel.videoId)}
                          />
                          {rel.duration && (
                            <span className="absolute bottom-1 right-1 px-1 rounded bg-black/85 text-[9px] font-mono text-white">
                              {formatDuration(rel.duration)}
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] font-medium text-zinc-100 line-clamp-1 group-hover:text-[#0D99FF]">
                          {rel.title}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Embed Error Auto-Recovery Overlay (Error 100 / 101 / 150 / 153 - Zero YouTube Redirect) */}
              {embedErrorCode !== null && !isEnded && (
                <div className="absolute inset-0 z-30 bg-[#141417]/95 backdrop-blur-sm flex flex-col items-center justify-center p-5 text-center text-white space-y-3">
                  <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                    <AlertCircle size={20} />
                  </div>
                  <div className="max-w-md space-y-1">
                    <h4 className="text-sm font-semibold text-white">
                      YouTube Restricted Embed for This Video (Error {embedErrorCode})
                    </h4>
                    <p className="text-xs text-zinc-300">
                      This video’s uploader blocked direct embedding or the ID is unavailable. Switch to the open proxy player or jump straight to the next course video inside DevTube.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      onClick={() => {
                        setEmbedErrorCode(null);
                        setPlayerMode('adfree');
                        rotateMirror();
                      }}
                      className="px-3.5 py-2 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw size={13} />
                      <span>Try Proxy Mirror</span>
                    </button>
                    {nextUpCandidate && (
                      <button
                        onClick={() => {
                          setEmbedErrorCode(null);
                          handlePlayRelated(nextUpCandidate);
                        }}
                        className="px-3.5 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play size={13} fill="currentColor" />
                        <span>Play Related In-Portal</span>
                      </button>
                    )}
                    <button
                      onClick={() => setEmbedErrorCode(null)}
                      className="px-3 py-2 rounded-md bg-[#202026] hover:bg-[#2A2A32] border border-white/[0.08] text-zinc-300 text-xs font-medium cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Watch Studio Power Controls & Timestamp Action Bar */}
          <div className="px-4 py-2 bg-zinc-50 dark:bg-[#141417] border-t border-zinc-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2.5 text-zinc-600 dark:text-zinc-300">
              <button
                type="button"
                onClick={() => {
                  const nextPlay = !isPlaying;
                  setIsPlaying(nextPlay);
                  setIsPausedOverlayVisible(!nextPlay);
                  sendIframeCommand(nextPlay ? 'playVideo' : 'pauseVideo', []);
                }}
                className="px-2 py-1 rounded-md bg-white dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF] text-zinc-800 dark:text-zinc-100 font-medium flex items-center gap-1 cursor-pointer transition-colors"
                title="Play / Pause (K or Space)"
              >
                {isPlaying ? <Pause size={11} /> : <Play size={11} />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>

              <span className="font-mono text-zinc-600 dark:text-zinc-400 flex items-center gap-1">
                <Clock size={11} className="text-[#0D99FF]" />
                <span>{formatDuration(currentTime)} / {formatDuration(duration)}</span>
              </span>

              {/* Playback Speed Selector */}
              <div
                className="flex items-center rounded-md bg-white dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] p-0.5"
                title="Playback Speed ([ / ] shortcuts)"
              >
                {PLAYBACK_RATES.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => applyPlaybackRate(rate)}
                    className={`px-1.5 py-0.5 rounded-[4px] font-mono text-[10px] font-medium transition-colors cursor-pointer ${
                      playbackRate === rate
                        ? 'bg-[#0D99FF] text-white'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>

              {/* A-B Segment Loop Controls */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setLoopStart(currentTime);
                    if (loopEnd !== null && currentTime >= loopEnd) {
                      setLoopEnd(null);
                    }
                  }}
                  className={`px-2 py-1 rounded-md border text-[10px] font-mono font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                    loopStart !== null
                      ? 'bg-[#0D99FF]/15 text-[#0D99FF] border-[#0D99FF]/30'
                      : 'bg-white dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]'
                  }`}
                  title="Set A-B loop start at current timestamp"
                >
                  <Repeat size={10} />
                  <span>{loopStart !== null ? `A ${formatDuration(loopStart)}` : 'Set A'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const start = loopStart ?? 0;
                    if (loopStart === null) setLoopStart(0);
                    setLoopEnd(Math.max(start + 1, currentTime));
                  }}
                  className={`px-2 py-1 rounded-md border text-[10px] font-mono font-medium cursor-pointer transition-colors ${
                    loopEnd !== null
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                      : 'bg-white dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]'
                  }`}
                  title="Set A-B loop end at current timestamp"
                >
                  {loopEnd !== null ? `B ${formatDuration(loopEnd)}` : 'Set B'}
                </button>

                {(loopStart !== null || loopEnd !== null) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLoopStart(null);
                      setLoopEnd(null);
                    }}
                    className="px-1.5 py-1 rounded-md bg-white dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-[10px] text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                    title="Clear A-B Loop"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setIsEnded((prev) => !prev);
                  setAutoPlayCountdown(null);
                }}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer ${
                  isEnded
                    ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                    : 'bg-white dark:bg-[#202026] hover:bg-zinc-100 dark:hover:bg-[#2A2A32] text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-white/[0.08]'
                }`}
                title="Toggle in-portal next up recommendations overlay"
              >
                <Sparkles size={11} className={isEnded ? 'text-white' : 'text-[#0D99FF]'} />
                <span>{isEnded ? 'Hide Next Up' : 'Next Up'}</span>
              </button>

              <button
                onClick={() => {
                  setShowAddBookmark(true);
                  setActiveTab('notes');
                }}
                className="px-2.5 py-1 rounded-md bg-[#0D99FF]/10 hover:bg-[#0D99FF] text-[#0D99FF] hover:text-white border border-[#0D99FF]/25 text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer"
                title="Add developer note linked to current timestamp (B)"
              >
                <Bookmark size={11} />
                <span>+ Bookmark ({formatDuration(currentTime)})</span>
              </button>
            </div>
          </div>

          {/* Universal YouTube Player Input Bar */}
          <div className="px-4 py-2 bg-white dark:bg-[#141417] border-t border-zinc-200 dark:border-white/[0.08] flex items-center gap-2">
            <Search size={14} className="text-[#0D99FF] shrink-0" />
            <input
              type="text"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handlePlayCustomInput();
              }}
              placeholder="Paste ANY YouTube URL or 11-char Video ID to stream directly on this website..."
              className="flex-1 bg-transparent text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none font-mono"
            />
            {inputError && (
              <span className="text-[10px] text-rose-500 shrink-0">{inputError}</span>
            )}
            <button
              onClick={handlePlayCustomInput}
              className="px-3 py-1 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium transition-colors cursor-pointer shrink-0"
            >
              Stream Now
            </button>
          </div>

          {/* Video Metadata Row */}
          <div className="p-3.5 bg-zinc-50 dark:bg-[#141417] border-t border-zinc-200 dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <div className="font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5 flex-wrap">
              <span className="text-[#0D99FF] font-semibold">{activeRecord.channel}</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300">
                #{activeRecord.subcategoryId || 1} {activeRecord.category}
              </span>
              {activeRecord.domain && (
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-[#0D99FF]/10 text-[#0D99FF] font-medium border border-[#0D99FF]/25">
                  {activeRecord.domain}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 text-zinc-600 dark:text-zinc-400 flex-wrap">
              {activeRecord.viewCount && (
                <span className="flex items-center gap-1">
                  <Eye size={12} className="text-zinc-400" />
                  {activeRecord.viewCount.toLocaleString()} views
                </span>
              )}
              {activeRecord.likes && (
                <span className="flex items-center gap-1">
                  <ThumbsUp size={12} className="text-zinc-400" />
                  {activeRecord.likes.toLocaleString()} likes
                </span>
              )}
              {duration > 0 && (
                <span className="flex items-center gap-1 font-mono">
                  <Clock size={12} className="text-zinc-400" />
                  {formatDuration(duration)}
                </span>
              )}
            </div>
          </div>

          {/* IN-MODAL TABS: Next Up / Developer Notes / Transcript / Discussions / AI Takeaways */}
          <div className="bg-white dark:bg-[#18181C] border-t border-zinc-200 dark:border-white/[0.08]">
            <div className="flex items-center border-b border-zinc-200 dark:border-white/[0.08] px-4 gap-1 bg-zinc-50 dark:bg-[#141417] overflow-x-auto scrollbar-none">
              <button
                onClick={() => setActiveTab('related')}
                className={`py-2.5 px-3 text-xs font-medium border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'related'
                    ? 'border-[#0D99FF] text-[#0D99FF]'
                    : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <ListVideo size={14} />
                <span>
                  Next Up &amp; Related ({relatedVideos.length}
                  {studyQueue.items.length > 0 ? ` • Queue ${studyQueue.items.length}` : ''})
                </span>
              </button>

              <button
                onClick={() => setActiveTab('notes')}
                className={`py-2.5 px-3 text-xs font-medium border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'notes'
                    ? 'border-[#0D99FF] text-[#0D99FF]'
                    : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <FileText size={14} />
                <span>Developer Notes &amp; Timestamps {notesDoc?.bookmarks.length ? `(${notesDoc.bookmarks.length})` : ''}</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('transcript');
                  void handleLoadTranscript();
                }}
                className={`py-2.5 px-3 text-xs font-medium border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'transcript'
                    ? 'border-[#0D99FF] text-[#0D99FF]'
                    : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Search size={14} />
                <span>Transcript &amp; Chapters {transcriptSegments.length > 0 ? `(${transcriptSegments.length})` : ''}</span>
              </button>

              <button
                onClick={() => setActiveTab('discussions')}
                className={`py-2.5 px-3 text-xs font-medium border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'discussions'
                    ? 'border-[#0D99FF] text-[#0D99FF]'
                    : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <ThumbsUp size={13} />
                <span>Community Q&amp;A ({discussions.length})</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('ai-summary');
                  if (!aiSummary && !loadingAi) {
                    void handleFetchAiSummary();
                  }
                }}
                className={`py-2.5 px-3 text-xs font-medium border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'ai-summary'
                    ? 'border-[#0D99FF] text-[#0D99FF]'
                    : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Sparkles size={14} />
                <span>AI Key Takeaways</span>
              </button>
            </div>

            {/* TAB 1: Study Queue + Related Masterclasses Carousel */}
            {activeTab === 'related' && (
              <div className="p-4 sm:p-5 space-y-4">
                {studyQueue.items.length > 0 && (
                  <div className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <ListVideo size={14} className="text-[#0D99FF] shrink-0" />
                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {studyQueue.context?.title || 'Study Queue'} ({studyQueue.items.length})
                        </span>
                      </div>
                      {nextQueuedVideo && (
                        <button
                          type="button"
                          onClick={() => handlePlayRelated(nextQueuedVideo)}
                          className="px-2.5 py-1 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <SkipForward size={11} />
                          <span>Play Next in Queue</span>
                        </button>
                      )}
                    </div>
                    <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 scrollbar-thin">
                      {studyQueue.items.map((item, idx) => {
                        const isActiveQueueItem = item.videoId === activeRecord.videoId;
                        return (
                          <div
                            key={`queue-${item.videoId}`}
                            className={`w-52 shrink-0 p-2 rounded-lg border transition-colors flex flex-col justify-between gap-1.5 ${
                              isActiveQueueItem
                                ? 'border-[#0D99FF] bg-[#0D99FF]/10'
                                : 'border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] hover:border-[#0D99FF]/60'
                            }`}
                          >
                            <div
                              onClick={() => handlePlayRelated(item)}
                              className="cursor-pointer space-y-1.5"
                            >
                              <div className="flex items-center justify-between text-[10px]">
                                <span
                                  className={`font-mono font-semibold ${
                                    isActiveQueueItem ? 'text-[#0D99FF]' : 'text-zinc-500 dark:text-zinc-400'
                                  }`}
                                >
                                  #{idx + 1} {isActiveQueueItem ? '• Playing' : ''}
                                </span>
                                {item.duration && (
                                  <span className="font-mono text-zinc-500 dark:text-zinc-400">
                                    {formatDuration(item.duration)}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-snug">
                                {item.title}
                              </p>
                            </div>
                            <div className="flex items-center justify-between pt-1 border-t border-zinc-100 dark:border-white/[0.06] text-[10px]">
                              <span className="text-zinc-500 dark:text-zinc-400 truncate max-w-[120px]">
                                {item.channel}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeFromStudyQueue(item.videoId)}
                                className="text-zinc-400 hover:text-rose-500 p-0.5 cursor-pointer"
                                title="Remove from Study Queue"
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                    <h4 className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {liveRelatedVideos.length > 0
                        ? `Live YouTube Recommended & Next Up (${liveRelatedVideos.length})`
                        : `Curriculum Stream: Next Up from ${activeRecord.channel}`}
                    </h4>
                    {loadingLiveRelated && (
                      <span className="text-[11px] text-[#0D99FF] font-medium">Loading live recommendations...</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {relatedVideos.length > 0 && (
                      <button
                        onClick={handleSaveAllRelatedToSite}
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                          savedAllRelatedDone
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-[#0D99FF]/10 hover:bg-[#0D99FF] text-[#0D99FF] hover:text-white border-[#0D99FF]/25'
                        }`}
                        title="Save all recommended videos directly into your DevTube catalog & sync to mobile"
                      >
                        {savedAllRelatedDone ? <Check size={12} /> : <Plus size={12} />}
                        <span>
                          {savedAllRelatedDone
                            ? 'Saved & Synced to Website!'
                            : `Add All Recommended (${Math.min(12, liveRelatedVideos.length || relatedVideos.length)})`}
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
                        className="w-56 shrink-0 p-2.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] hover:bg-white dark:hover:bg-[#202026] hover:border-[#0D99FF] transition-colors cursor-pointer group flex flex-col justify-between"
                      >
                        <div>
                          <div className="relative w-full aspect-video rounded-md bg-black overflow-hidden mb-2">
                            <img
                              src={getVideoThumbnail(rel)}
                              alt={rel.title}
                              className="w-full h-full object-cover"
                              onError={(e) => handleThumbnailError(e, rel.videoId)}
                            />
                            <div className="absolute inset-0 bg-black/20 group-hover:bg-black/0 transition-colors" />
                            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                              <div className="w-9 h-9 rounded-full bg-[#0D99FF] text-white flex items-center justify-center">
                                <Play size={14} fill="white" className="ml-0.5" />
                              </div>
                            </div>
                            {rel.duration && (
                              <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-white">
                                {formatDuration(rel.duration)}
                              </span>
                            )}
                            {relProgress && relProgress.progressPercent > 0 && (
                              <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/50">
                                <div
                                  className="h-full bg-[#0D99FF]"
                                  style={{ width: `${relProgress.progressPercent}%` }}
                                />
                              </div>
                            )}
                          </div>
                          <h5 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-tight group-hover:text-[#0D99FF] transition-colors">
                            {rel.title}
                          </h5>
                          {rel.reason && (
                            <p className="mt-1 text-[10px] text-[#0D99FF] truncate" title={rel.reason}>
                              {rel.reason}
                            </p>
                          )}
                        </div>
                        <div className="mt-2 pt-2 border-t border-zinc-200 dark:border-white/[0.06] flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
                          <span className="truncate max-w-[120px]">{rel.channel}</span>
                          <span className="text-[#0D99FF] font-medium flex items-center gap-0.5">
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
                    <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                      <FileText size={15} className="text-[#0D99FF]" />
                      <span>Developer Scratchpad &amp; Timestamp Anchors</span>
                    </h4>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Notes are auto-saved locally. Click any timestamp to jump the video directly to that concept.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setShowAddBookmark((v) => !v)}
                      className="px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Plus size={13} />
                      <span>Bookmark ({formatDuration(currentTime)})</span>
                    </button>
                    <button
                      onClick={() => exportNotesAsMarkdown(notesDoc)}
                      className="px-3 py-1.5 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] text-zinc-700 dark:text-zinc-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors border border-zinc-200 dark:border-white/[0.08]"
                      title="Download as .md file"
                    >
                      <Download size={13} />
                      <span>Export .md</span>
                    </button>
                  </div>
                </div>

                {/* Add Bookmark Form */}
                {showAddBookmark && (
                  <div className="p-3.5 rounded-lg border border-[#0D99FF]/30 bg-[#0D99FF]/[0.06] space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#0D99FF]">
                      <span>Anchor Note at {formatDuration(currentTime)}</span>
                      <button
                        onClick={() => setShowAddBookmark(false)}
                        className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={newBookmarkText}
                      onChange={(e) => setNewBookmarkText(e.target.value)}
                      placeholder="Note takeaway (e.g. Setting up Docker compose & environment vars)..."
                      className="w-full px-3 py-1.5 rounded-md bg-white dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#0D99FF]"
                    />
                    <textarea
                      value={newBookmarkCode}
                      onChange={(e) => setNewBookmarkCode(e.target.value)}
                      placeholder="Optional code snippet or CLI command..."
                      rows={2}
                      className="w-full px-3 py-1.5 rounded-md bg-white dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-emerald-700 dark:text-emerald-400 font-mono placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#0D99FF]"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setShowAddBookmark(false)}
                        className="px-2.5 py-1 text-xs text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleAddBookmark}
                        className="px-3 py-1 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium cursor-pointer"
                      >
                        Save Anchor
                      </button>
                    </div>
                  </div>
                )}

                {/* List of Timestamp Bookmarks */}
                {notesDoc.bookmarks.length > 0 && (
                  <div className="space-y-2">
                    <h5 className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Timestamped Bookmarks</h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {notesDoc.bookmarks.map((bm) => (
                        <div
                          key={bm.id}
                          className="p-2.5 rounded-lg bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] flex items-start justify-between gap-2 group hover:border-[#0D99FF] transition-colors"
                        >
                          <div
                            onClick={() => seekToTimestamp(bm.timestamp)}
                            className="flex-1 min-w-0 cursor-pointer"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded-md bg-[#0D99FF]/10 text-[#0D99FF] border border-[#0D99FF]/25 text-[10px] font-mono font-semibold flex items-center gap-0.5">
                                <Play size={8} fill="currentColor" /> {bm.formattedTime}
                              </span>
                              <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">{bm.text}</span>
                            </div>
                            {bm.codeSnippet && (
                              <pre className="mt-1.5 text-[10px] font-mono text-emerald-400 bg-zinc-900 dark:bg-[#0D0D0F] p-1.5 rounded-md overflow-x-auto">
                                {bm.codeSnippet}
                              </pre>
                            )}
                          </div>
                          <button
                            onClick={() => handleDeleteBookmark(bm.id)}
                            className="text-zinc-400 hover:text-rose-500 p-1 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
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
                  <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                    <span>Personal Scratchpad (Markdown supported)</span>
                    <span className="text-[10px]">Saved to browser storage</span>
                  </div>
                  <textarea
                    value={notesDoc.content}
                    onChange={(e) => handleNotesChange(e.target.value)}
                    placeholder="Type personal takeaways, architecture notes, or code patterns here..."
                    rows={4}
                    className="w-full p-3 rounded-lg bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#0D99FF] font-mono transition-colors"
                  />
                </div>
              </div>
            )}

            {/* TAB 2.5: Interactive Transcript & Timed Chapter Jump */}
            {activeTab === 'transcript' && (
              <div className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                      <Search size={15} className="text-[#0D99FF]" />
                      <span>Searchable Video Transcript &amp; Timed Chapters</span>
                    </h4>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Click any spoken caption or chapter timestamp to jump directly inside DevTube.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={transcriptQuery}
                      onChange={(e) => setTranscriptQuery(e.target.value)}
                      placeholder="Filter spoken keywords..."
                      className="px-3 py-1.5 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#0D99FF]"
                    />
                    <button
                      onClick={() => void handleLoadTranscript(true)}
                      disabled={loadingTranscript}
                      className="px-2.5 py-1.5 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-700 dark:text-zinc-200 cursor-pointer flex items-center gap-1 disabled:opacity-50"
                    >
                      <RefreshCw size={12} className={loadingTranscript ? 'animate-spin' : ''} />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                {loadingTranscript && (
                  <div className="py-10 flex flex-col items-center justify-center text-center space-y-2">
                    <div className="w-7 h-7 border-2 border-[#0D99FF] border-t-transparent rounded-full animate-spin" />
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Extracting timed captions and chapter markers...</p>
                  </div>
                )}

                {!loadingTranscript && videoChapters.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      Chapters ({videoChapters.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {videoChapters.map((ch, i) => (
                        <button
                          key={`chap-${i}-${ch.time}`}
                          onClick={() => seekToTimestamp(ch.time)}
                          className="px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-[#0D99FF]/10 border border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF] text-xs text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <span className="font-mono text-[10px] font-semibold text-[#0D99FF]">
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
                      .map((seg, idx) => {
                        const isActiveSegment = activeTranscriptStart === seg.start;
                        return (
                          <button
                            key={`seg-${idx}-${seg.start}`}
                            onClick={() => seekToTimestamp(seg.start)}
                            className={`w-full text-left p-2 rounded-lg border flex items-start gap-2.5 cursor-pointer transition-colors group ${
                              isActiveSegment
                                ? 'bg-[#0D99FF]/10 border-[#0D99FF] text-zinc-900 dark:text-white'
                                : 'bg-zinc-50 dark:bg-[#141417] hover:bg-zinc-100 dark:hover:bg-[#202026] border-zinc-200 dark:border-white/[0.08]'
                            }`}
                          >
                            <span
                              className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold shrink-0 mt-0.5 ${
                                isActiveSegment
                                  ? 'bg-[#0D99FF] text-white'
                                  : 'bg-zinc-200 dark:bg-[#202026] text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              {formatDuration(seg.start)}
                            </span>
                            <span className="text-xs text-zinc-800 dark:text-zinc-200 leading-relaxed flex-1">
                              {seg.text}
                            </span>
                            {isActiveSegment && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-[#0D99FF]/15 text-[#0D99FF] shrink-0">
                                Now
                              </span>
                            )}
                          </button>
                        );
                      })}
                  </div>
                ) : (
                  !loadingTranscript && (
                    <div className="p-6 rounded-lg border border-dashed border-zinc-300 dark:border-white/[0.12] text-center text-xs text-zinc-500 dark:text-zinc-400">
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
                    <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                      <ThumbsUp size={14} className="text-[#0D99FF]" />
                      <span>Community Discussions &amp; Timestamp Q&amp;A</span>
                    </h4>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Include a timestamp like <code className="text-[#0D99FF] font-mono">02:15</code> to create a clickable video jump anchor for other developers.
                    </p>
                  </div>
                </div>

                {/* Pinned Top Community Correction Notes Strip */}
                {pinnedCommunityNotes.length > 0 && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/[0.08] p-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                      <Pin size={12} />
                      <span>Pinned Community Correction Notes ({pinnedCommunityNotes.length})</span>
                    </div>
                    <div className="space-y-1.5">
                      {pinnedCommunityNotes.slice(0, 3).map((note) => (
                        <div
                          key={`pin-${note.id}`}
                          className="p-2 rounded-md bg-white dark:bg-[#18181C] border border-amber-500/20 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-zinc-900 dark:text-zinc-100">
                              {note.authorName}{' '}
                              <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                                {note.authorHandle}
                              </span>
                            </span>
                            {note.timestampSeconds !== undefined && (
                              <button
                                type="button"
                                onClick={() => seekToTimestamp(note.timestampSeconds!)}
                                className="px-1.5 py-0.5 rounded-md bg-[#0D99FF]/10 text-[#0D99FF] text-[10px] font-mono font-medium flex items-center gap-1 cursor-pointer"
                              >
                                <Play size={8} fill="currentColor" />
                                {formatDuration(note.timestampSeconds)}
                              </button>
                            )}
                          </div>
                          <p className="text-zinc-700 dark:text-zinc-200 leading-relaxed">{note.text}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!commentText.trim() || !activeRecord) return;
                    setPostingComment(true);
                    try {
                      const updated = await postVideoComment(
                        activeRecord.videoId,
                        commentText,
                        commentCode,
                        isCommunityNote
                      );
                      setDiscussions(updated);
                      setCommentText('');
                      setCommentCode('');
                      setIsCommunityNote(false);
                    } finally {
                      setPostingComment(false);
                    }
                  }}
                  className="p-3 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] space-y-2"
                >
                  <textarea
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    rows={2}
                    placeholder="Ask a question, share an insight (e.g. 'At 02:15 why does n-gram sparsity happen?'), or help peers..."
                    className="w-full px-3 py-2 rounded-md bg-white dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#0D99FF]"
                  />
                  <div className="flex flex-wrap gap-2 items-center">
                    <input
                      type="text"
                      value={commentCode}
                      onChange={(e) => setCommentCode(e.target.value)}
                      placeholder="Optional snippet or terminal command..."
                      className="flex-1 min-w-[200px] px-3 py-1.5 rounded-md bg-white dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-[11px] font-mono text-emerald-700 dark:text-emerald-400 placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#0D99FF]"
                    />
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#202026] text-[11px] text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={isCommunityNote}
                        onChange={(e) => setIsCommunityNote(e.target.checked)}
                        className="accent-[#0D99FF] rounded"
                      />
                      <Pin size={11} className="text-amber-500" />
                      <span>Pin as Community Correction Note</span>
                    </label>
                    <button
                      type="submit"
                      disabled={!commentText.trim() || postingComment}
                      className="px-4 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] disabled:opacity-40 text-white text-xs font-medium cursor-pointer"
                    >
                      {postingComment ? 'Posting...' : 'Post to Community'}
                    </button>
                  </div>
                </form>

                {discussions.length === 0 ? (
                  <div className="p-6 rounded-lg border border-dashed border-zinc-300 dark:border-white/[0.12] text-center text-xs text-zinc-500 dark:text-zinc-400">
                    Start the discussion! Share a key timestamp or question about <strong>{activeRecord.title}</strong>.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1 scrollbar-thin">
                    {discussions.map((cmt) => (
                      <div
                        key={cmt.id}
                        className="p-3 rounded-lg bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {cmt.authorName}
                            </span>
                            <span className="text-[10px] font-mono text-[#0D99FF]">{cmt.authorHandle}</span>
                            {cmt.isCommunityNote && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/25 text-[10px] font-medium">
                                <Pin size={9} />
                                Community Note
                              </span>
                            )}
                            {cmt.authorRole && (
                              <span className="text-[10px] text-zinc-500 dark:text-zinc-400 hidden sm:inline">
                                • {cmt.authorRole}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setDiscussions(upvoteVideoComment(activeRecord.videoId, cmt.id))}
                            className="px-2 py-0.5 rounded-md bg-white dark:bg-[#202026] hover:border-[#0D99FF] border border-zinc-200 dark:border-white/[0.08] text-[11px] font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1 cursor-pointer"
                          >
                            <ThumbsUp size={10} />
                            <span>{cmt.upvotes}</span>
                          </button>
                        </div>
                        <p className="text-xs text-zinc-700 dark:text-zinc-200 leading-relaxed">{cmt.text}</p>
                        {cmt.timestampSeconds !== undefined && (
                          <button
                            type="button"
                            onClick={() => seekToTimestamp(cmt.timestampSeconds!)}
                            className="px-2 py-0.5 rounded-md bg-[#0D99FF]/10 hover:bg-[#0D99FF]/20 text-[#0D99FF] border border-[#0D99FF]/25 text-[10px] font-mono font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Play size={8} fill="currentColor" />
                            <span>Jump to {formatDuration(cmt.timestampSeconds)}</span>
                          </button>
                        )}
                        {cmt.codeSnippet && (
                          <pre className="p-2 rounded-md bg-zinc-900 dark:bg-[#0D0D0F] border border-zinc-200 dark:border-white/[0.08] text-[11px] font-mono text-emerald-400 overflow-x-auto">
                            {cmt.codeSnippet}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: Groq AI Video Takeaways, Transcript Grounding & Batch Flashcards */}
            {activeTab === 'ai-summary' && (
              <div className="p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-md bg-[#0D99FF]/10 text-[#0D99FF] flex items-center justify-center border border-[#0D99FF]/25">
                      <Sparkles size={15} />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                        <span>AI Video Takeaways &amp; Technical Summary</span>
                        {aiSummary?.difficulty && (
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] text-zinc-700 dark:text-zinc-300 font-medium border border-zinc-200 dark:border-white/[0.08]">
                            {aiSummary.difficulty}
                          </span>
                        )}
                      </h4>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Transcript-grounded prerequisites, architectural takeaways, and active-recall flashcards.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {aiSummary && (
                      <>
                        {aiSummary.flashcards && aiSummary.flashcards.length > 0 ? (
                          <button
                            onClick={() => {
                              aiSummary.flashcards?.forEach((fc) => {
                                addFlashcard({
                                  front: fc.front,
                                  back: fc.back,
                                  domain: activeRecord.domain || 'AI & Machine Learning',
                                  category: activeRecord.category,
                                  videoId: activeRecord.videoId,
                                  videoTitle: activeRecord.title,
                                });
                              });
                              setSavedBatchCount(aiSummary.flashcards?.length || 0);
                              setTimeout(() => setSavedBatchCount(null), 2600);
                            }}
                            className="px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            {savedBatchCount !== null ? <Check size={12} /> : <Bookmark size={12} />}
                            <span>
                              {savedBatchCount !== null
                                ? `Saved ${savedBatchCount} Flashcards`
                                : `Save All Flashcards (${aiSummary.flashcards.length})`}
                            </span>
                          </button>
                        ) : (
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
                            className="px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            {savedFlashcardDone ? <Check size={12} /> : <Bookmark size={12} />}
                            <span>{savedFlashcardDone ? 'Flashcard Saved!' : 'Save Flashcard'}</span>
                          </button>
                        )}
                        <button
                          onClick={handleCopyAiToNotes}
                          className="px-3 py-1.5 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.08] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <FileText size={12} />
                          <span>Save to My Notes</span>
                        </button>
                      </>
                    )}
                    <button
                      onClick={handleFetchAiSummary}
                      disabled={loadingAi}
                      className="px-3 py-1.5 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] text-zinc-700 dark:text-zinc-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors border border-zinc-200 dark:border-white/[0.08] disabled:opacity-50"
                    >
                      <RefreshCw size={12} className={loadingAi ? 'animate-spin text-[#0D99FF]' : ''} />
                      <span>{loadingAi ? 'Generating...' : 'Regenerate'}</span>
                    </button>
                  </div>
                </div>

                {loadingAi && (
                  <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
                    <div className="w-7 h-7 border-2 border-[#0D99FF] border-t-transparent rounded-full animate-spin" />
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Synthesizing transcript-grounded takeaways and flashcards...
                    </p>
                  </div>
                )}

                {aiError && !loadingAi && (
                  <div className="p-4 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-400 flex items-center justify-between">
                    <span>{aiError}</span>
                    <button
                      onClick={handleFetchAiSummary}
                      className="px-2.5 py-1 rounded-md bg-rose-600 text-white font-medium cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {aiSummary && !loadingAi && (
                  <div className="space-y-4">
                    {/* Overview */}
                    <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08]">
                      <h5 className="text-xs font-semibold text-[#0D99FF] mb-1">Architecture &amp; Tutorial Overview</h5>
                      <p className="text-xs text-zinc-700 dark:text-zinc-200 leading-relaxed">{aiSummary.overview}</p>
                    </div>

                    {/* Prerequisites */}
                    {aiSummary.prerequisites.length > 0 && (
                      <div>
                        <h5 className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">Prerequisites</h5>
                        <div className="flex flex-wrap gap-1.5">
                          {aiSummary.prerequisites.map((p, idx) => (
                            <span
                              key={idx}
                              className="px-2.5 py-1 rounded-md bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-700 dark:text-zinc-300 flex items-center gap-1"
                            >
                              <CheckCircle2 size={11} className="text-[#10B981] shrink-0" />
                              <span>{p}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Core Takeaways */}
                    {aiSummary.keyTakeaways.length > 0 && (
                      <div className="space-y-2">
                        <h5 className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Core Technical Takeaways</h5>
                        <div className="space-y-2">
                          {aiSummary.keyTakeaways.map((t, idx) => (
                            <div
                              key={idx}
                              className="p-3 rounded-lg bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] flex items-start gap-2.5"
                            >
                              <span className="w-5 h-5 rounded-full bg-[#0D99FF]/10 text-[#0D99FF] text-[10px] font-semibold flex items-center justify-center shrink-0 mt-0.5 border border-[#0D99FF]/25">
                                {idx + 1}
                              </span>
                              <span className="text-xs text-zinc-800 dark:text-zinc-200 leading-snug">{t}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Extracted Active-Recall Flashcards */}
                    {aiSummary.flashcards && aiSummary.flashcards.length > 0 && (
                      <div className="space-y-2">
                        <h5 className="text-xs font-medium text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                          <Bookmark size={13} className="text-[#0D99FF]" />
                          <span>Extracted Study Flashcards ({aiSummary.flashcards.length})</span>
                        </h5>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {aiSummary.flashcards.map((fc, idx) => (
                            <div
                              key={`ai-fc-${idx}`}
                              className="p-3 rounded-lg bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] space-y-1.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 leading-snug">
                                  {fc.front}
                                </span>
                                {typeof fc.timestamp === 'number' && fc.timestamp > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => seekToTimestamp(fc.timestamp!)}
                                    className="px-1.5 py-0.5 rounded-md bg-[#0D99FF]/10 text-[#0D99FF] text-[10px] font-mono font-medium shrink-0 cursor-pointer"
                                  >
                                    {formatDuration(fc.timestamp)}
                                  </button>
                                )}
                              </div>
                              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">{fc.back}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Code Snippets / Commands */}
                    {aiSummary.codeSnippets.length > 0 && (
                      <div className="space-y-2">
                        <h5 className="text-xs font-medium text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                          <Code2 size={13} className="text-[#10B981]" />
                          <span>Code &amp; Terminal Quickstart</span>
                        </h5>
                        <div className="space-y-1.5">
                          {aiSummary.codeSnippets.map((c, idx) => (
                            <div key={idx} className="relative group">
                              <pre className="p-3 rounded-lg bg-zinc-900 dark:bg-[#0D0D0F] border border-zinc-200 dark:border-white/[0.08] text-xs font-mono text-emerald-400 overflow-x-auto">
                                {c}
                              </pre>
                              <button
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(c);
                                    setCopiedSnippetIdx(idx);
                                    setTimeout(() => setCopiedSnippetIdx(null), 1800);
                                  } catch {}
                                }}
                                className="absolute right-2 top-2 px-2 py-0.5 rounded-md bg-[#202026] hover:bg-[#2A2A32] text-[10px] text-zinc-200 transition-colors cursor-pointer"
                              >
                                {copiedSnippetIdx === idx ? 'Copied' : 'Copy'}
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
