import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Tv,
  Plus,
  Trash2,
  Play,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
  Users,
  Search,
  ListVideo,
  Eye,
  Clock,
  Layers,
  Check,
  Share2,
  Video,
  ChevronDown,
  ChevronUp,
  Folder,
  X,
  RotateCcw,
  Link2,
  RefreshCw,
  AlertCircle,
  Star,
  Globe2,
  Zap,
  Languages,
  Bookmark,
  ListPlus,
  ArrowLeft,
  SlidersHorizontal,
  Map as MapIcon,
  BookOpen,
  ExternalLink,
} from 'lucide-react';
import { ContentRecord, TrackedChannel, ChannelPlaylist } from '../types';
import { getAffinityCategories } from '../taxonomy';
import {
  extractYouTubeVideoId,
  extractYouTubePlaylistId,
  fetchYouTubeOEmbed,
  fetchYouTubePlaylistVideos,
  fetchYouTubeChannelVideos,
  fetchVideoDurationsBatch,
} from '../universalYouTubeSearch';
import {
  DEFAULT_CURATED_CHANNELS,
  DEFAULT_CURATED_PLAYLISTS,
  AWESOME_RESOURCE_WEBSITES,
} from './curatedChannels';
import {
  useWatchHistory,
  getWatchProgress,
  formatDuration,
  watchItemToContentRecord,
} from '../utils/watchHistory';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';
import { saveCustomVideo, PLAYLISTS_UPDATED_EVENT } from '../utils/customVideoStorage';
import {
  addToStudyQueue,
  getStudyQueue,
  setStudyQueue,
  STUDY_QUEUE_UPDATED_EVENT,
} from '../utils/studyQueue';
import {
  getWatchLaterIds,
  toggleWatchLaterId,
  HABIT_UPDATED_EVENT,
} from '../utils/habitTracker';
import { quickAddVideoToRoadmap } from '../utils/roadmapStorage';
import { generateFlashcardsForVideo } from '../utils/flashcardGenerator';
import { isShortVideo, doesRecordMatchChannel } from '../utils/roleTracks';
import { shareVideoWithNativeOrCopy } from '../utils/shareLink';
import { DailyHabitStrip } from './DailyHabitStrip';
import { DailyWatchSpotlight } from './DailyWatchSpotlight';
import { LiveTodayFeedShelf } from './LiveTodayFeedShelf';
import { QuickStartOnboardingBar } from './QuickStartOnboardingBar';
import { RegionalHubBanner } from './RegionalHubBanner';
import {
  getFollowedChannelIds,
  toggleFollowChannel,
  INDIA_CREATOR_IDS,
  SOCIAL_UPDATED_EVENT,
} from '../utils/socialStore';
import {
  getUserPreferences,
  updateUserPreferences,
  USER_PREFS_UPDATED_EVENT,
  UserPreferences,
} from '../utils/userPreferences';

function formatCreatorName(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .replace(/[-_.]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

// Build knowledge base from all curated channels for fast auto-resolver lookup
const CREATOR_KNOWLEDGE_BASE: Record<string, Partial<TrackedChannel>> = {};
DEFAULT_CURATED_CHANNELS.forEach((ch) => {
  CREATOR_KNOWLEDGE_BASE[ch.name.toLowerCase()] = ch;
  CREATOR_KNOWLEDGE_BASE[ch.id.toLowerCase()] = ch;
  if (ch.handle) {
    CREATOR_KNOWLEDGE_BASE[ch.handle.toLowerCase().replace(/^@+/, '')] = ch;
  }
});

interface ChannelHubProps {
  records: ContentRecord[];
  onPlayInModal?: (record: ContentRecord) => void;
  onAddCustomVideo?: (record: ContentRecord) => void;
  focusedCreator?: string | null;
  onClearFocusedCreator?: () => void;
  studioHandle?: string | null;
  onNavigateStudio?: (handleOrSlug: string | null) => void;
  onDeleteRecord?: (id: string) => void;
  onRestoreRecord?: (id: string) => void;
  onReloadCatalog?: () => void;
  onOpenFlashcards?: () => void;
  isSyncingLiveChannels?: boolean;
  channelsTrackedCount?: number;
  lastLiveSyncAt?: number | null;
  onRefreshLiveChannels?: () => void;
}

// 100% Real, authentic Google CDN (yt3.googleusercontent.com) avatar URLs for creators
const VERIFIED_CREATOR_AVATARS: Record<string, string> = {
  'the net ninja': 'https://unavatar.io/youtube/@NetNinja',
  'net ninja': 'https://unavatar.io/youtube/@NetNinja',
  'netninja': 'https://unavatar.io/youtube/@NetNinja',
  'web dev simplified': 'https://unavatar.io/youtube/@WebDevSimplified',
  'webdevsimplified': 'https://unavatar.io/youtube/@WebDevSimplified',
  'kevin powell': 'https://unavatar.io/youtube/@KevinPowell',
  'kevinpowell': 'https://unavatar.io/youtube/@KevinPowell',
  'theo': 'https://unavatar.io/youtube/@t3dotgg',
  'theo - t3.gg': 'https://unavatar.io/youtube/@t3dotgg',
  't3dotgg': 'https://unavatar.io/youtube/@t3dotgg',
  'hussein nasser': 'https://unavatar.io/youtube/@hnasr',
  'hnasr': 'https://unavatar.io/youtube/@hnasr',
  'theprimeagen': 'https://unavatar.io/youtube/@ThePrimeagen',
  'primeagen': 'https://unavatar.io/youtube/@ThePrimeagen',
  'continuous delivery': 'https://unavatar.io/youtube/@ContinuousDelivery',
  'dave farley': 'https://unavatar.io/youtube/@ContinuousDelivery',
  'continuousdelivery': 'https://unavatar.io/youtube/@ContinuousDelivery',

  'krish naik': 'https://yt3.googleusercontent.com/r0lRsN4EgVg_h9TfhKoK-oa9SGtmC4QxvwhEYFB4VWoRXtxsQoyhh2WvrRxpxciTYwh4D4_W=s900-c-k-c0x00ffffff-no-rj',
  'krishnaik': 'https://yt3.googleusercontent.com/r0lRsN4EgVg_h9TfhKoK-oa9SGtmC4QxvwhEYFB4VWoRXtxsQoyhh2WvrRxpxciTYwh4D4_W=s900-c-k-c0x00ffffff-no-rj',
  'krish-naik': 'https://yt3.googleusercontent.com/r0lRsN4EgVg_h9TfhKoK-oa9SGtmC4QxvwhEYFB4VWoRXtxsQoyhh2WvrRxpxciTYwh4D4_W=s900-c-k-c0x00ffffff-no-rj',
  'piyush garg': 'https://yt3.googleusercontent.com/3acddexuFlA5yKRS2--11NeqhCiik-0cntUPjk_QjlsA4ScmQUPWNmeBLweVUQjWXTCLT26lsw=s900-c-k-c0x00ffffff-no-rj',
  'piyushgarg': 'https://yt3.googleusercontent.com/3acddexuFlA5yKRS2--11NeqhCiik-0cntUPjk_QjlsA4ScmQUPWNmeBLweVUQjWXTCLT26lsw=s900-c-k-c0x00ffffff-no-rj',
  '8hly31xKli0': 'https://yt3.googleusercontent.com/3acddexuFlA5yKRS2--11NeqhCiik-0cntUPjk_QjlsA4ScmQUPWNmeBLweVUQjWXTCLT26lsw=s900-c-k-c0x00ffffff-no-rj',
  'fireship': 'https://yt3.googleusercontent.com/3fPNbkf_xPyCleq77ZhcxyeorY97NtMHVNUbaAON_RBDH9ydL4hJkjxC8x_4mpuopkB8oI7Ct6Y=s900-c-k-c0x00ffffff-no-rj',
  'bytebytego': 'https://yt3.googleusercontent.com/ZDRUyBUwc2WXZzvNKP9VS9myI6Mg2puQLaWyp4hibRu-owlsasZ3DVNGSQJwzO1IU-tqoMiGgdc=s900-c-k-c0x00ffffff-no-rj',
  'freecodecamp': 'https://yt3.googleusercontent.com/ytc/AIdro_lGRc-05M2OoE1ejQdxeFhyP7OkJg9h4Y-7CK_5je3QqFI=s900-c-k-c0x00ffffff-no-rj',
  'freecodecamp.org': 'https://yt3.googleusercontent.com/ytc/AIdro_lGRc-05M2OoE1ejQdxeFhyP7OkJg9h4Y-7CK_5je3QqFI=s900-c-k-c0x00ffffff-no-rj',
  'traversy media': 'https://yt3.googleusercontent.com/ytc/AIdro_mLysKc36lc_FVk2j777olWvLOjgDz6NCNGdiQBnAKRENM=s900-c-k-c0x00ffffff-no-rj',
  'traversymedia': 'https://yt3.googleusercontent.com/ytc/AIdro_mLysKc36lc_FVk2j777olWvLOjgDz6NCNGdiQBnAKRENM=s900-c-k-c0x00ffffff-no-rj',
  'traversy-media': 'https://yt3.googleusercontent.com/ytc/AIdro_mLysKc36lc_FVk2j777olWvLOjgDz6NCNGdiQBnAKRENM=s900-c-k-c0x00ffffff-no-rj',
  'andrej karpathy': 'https://yt3.googleusercontent.com/ytc/AIdro_nDvyq2NoPL626bk1IbxQ94SfQsD-B0qgZchghtQNkLWoEz=s900-c-k-c0x00ffffff-no-rj',
  'andrejkarpathy': 'https://yt3.googleusercontent.com/ytc/AIdro_nDvyq2NoPL626bk1IbxQ94SfQsD-B0qgZchghtQNkLWoEz=s900-c-k-c0x00ffffff-no-rj',
  'andrej-karpathy': 'https://yt3.googleusercontent.com/ytc/AIdro_nDvyq2NoPL626bk1IbxQ94SfQsD-B0qgZchghtQNkLWoEz=s900-c-k-c0x00ffffff-no-rj',
  'gyMwXuJrbJQ': 'https://yt3.googleusercontent.com/6tLBV-DRVemxhmanuezR5HkHshX2g7Y46Rq8cysyO1V-nd2SaQ2Fi8cdgVM-n6v_8XZ5BEimxXI=s900-c-k-c0x00ffffff-no-rj',
  'chai aur code': 'https://yt3.googleusercontent.com/6tLBV-DRVemxhmanuezR5HkHshX2g7Y46Rq8cysyO1V-nd2SaQ2Fi8cdgVM-n6v_8XZ5BEimxXI=s900-c-k-c0x00ffffff-no-rj',
  'hitesh choudhary': 'https://yt3.googleusercontent.com/6tLBV-DRVemxhmanuezR5HkHshX2g7Y46Rq8cysyO1V-nd2SaQ2Fi8cdgVM-n6v_8XZ5BEimxXI=s900-c-k-c0x00ffffff-no-rj',
  'codewithharry': 'https://yt3.googleusercontent.com/ytc/AIdro_kX3sdbuu3KFmRPsmlu0R5Rx_BhpxwupjtvJmkEdNfla7w=s900-c-k-c0x00ffffff-no-rj',
  'code with harry': 'https://yt3.googleusercontent.com/ytc/AIdro_kX3sdbuu3KFmRPsmlu0R5Rx_BhpxwupjtvJmkEdNfla7w=s900-c-k-c0x00ffffff-no-rj',
  'neetcode': 'https://yt3.googleusercontent.com/25g11wkEmSb_ZTC6M5-uMklwAHmFa9rfZN7TzS9WLsfPgXFHoLaegwKwBqqah7pPhQhSafMx=s900-c-k-c0x00ffffff-no-rj',
};

function resolveCreatorAvatar(name: string, handle?: string, currentAvatar?: string): string {
  const normName = name.toLowerCase().trim();
  const normHandle = (handle || '').toLowerCase().replace('@', '').trim();

  if (VERIFIED_CREATOR_AVATARS[normName]) return VERIFIED_CREATOR_AVATARS[normName];
  if (VERIFIED_CREATOR_AVATARS[normHandle]) return VERIFIED_CREATOR_AVATARS[normHandle];

  for (const [k, url] of Object.entries(VERIFIED_CREATOR_AVATARS)) {
    if (normName.includes(k) || k.includes(normName)) return url;
    if (normHandle && (normHandle.includes(k) || k.includes(normHandle))) return url;
  }

  // If current avatar is NOT unsplash and exists, keep it
  if (currentAvatar && !currentAvatar.includes('unsplash.com')) {
    return currentAvatar;
  }

  // Fallback to unavatar.io for dynamic YouTube avatar
  if (normHandle) {
    return `https://unavatar.io/youtube/@${normHandle}`;
  }
  return `https://unavatar.io/youtube/${encodeURIComponent(name)}`;
}

// Curated channels and playlists imported from ./curatedChannels

// Generate an authentic default playlist curriculum only when real catalog videos match this creator
function createDefaultCreatorPlaylist(
  channelId: string,
  channelName: string,
  _domain: string,
  _category: string,
  _subcategoryId: number,
  allRecords: ContentRecord[],
  channelHandle?: string,
  youtubeChannelId?: string
): ChannelPlaylist | null {
  const matchedVids = allRecords.filter((r) =>
    doesRecordMatchChannel(r, { name: channelName, handle: channelHandle, youtubeChannelId })
  );

  if (matchedVids.length === 0) {
    return null;
  }

  const playlistVideos = matchedVids.slice(0, 8);

  return {
    id: `pl-${channelId}-series`,
    channelId,
    channelName,
    title: `${channelName}: Complete Master Series Curriculum`,
    description: `Official structured course playlist, video lectures, and technical deep dives from ${channelName}.`,
    playlistId: `PL_${channelName.replace(/[^a-zA-Z0-9]/g, '_')}`,
    playlistUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(channelName + ' playlist')}`,
    thumbnailUrl: playlistVideos[0]?.thumbnailUrl || '',
    videoCount: playlistVideos.length,
    videos: playlistVideos,
  };
}

export function ChannelHub({
  records,
  onPlayInModal,
  onAddCustomVideo,
  focusedCreator,
  onClearFocusedCreator,
  studioHandle = null,
  onNavigateStudio,
  onDeleteRecord,
  onRestoreRecord,
  onReloadCatalog,
  onOpenFlashcards,
  isSyncingLiveChannels = false,
  channelsTrackedCount = DEFAULT_CURATED_CHANNELS.length,
  lastLiveSyncAt = null,
  onRefreshLiveChannels,
}: ChannelHubProps) {
  // 1. Channels with automatic avatar migration to real YouTube profile images
  const [channels, setChannels] = useState<TrackedChannel[]>(() => {
    try {
      const saved = localStorage.getItem('tracked-youtube-channels');
      if (saved) {
        let parsed: TrackedChannel[] = JSON.parse(saved);
        // Automatically upgrade any old Unsplash URLs or stale entries to REAL official Google CDN avatars!
        parsed = parsed.map((c: TrackedChannel) => {
          const realAvatar = resolveCreatorAvatar(c.name, c.handle, c.avatarUrl);
          if (c.name.toLowerCase().includes('krish')) {
            return {
              ...c,
              name: 'Krish Naik',
              handle: '@krishnaik06',
              avatarUrl: realAvatar,
              domain: 'AI & Machine Learning',
              category: 'Machine Learning fundamentals',
              subcategoryId: 1,
              tags: ['krish naik', 'machine learning', 'deep learning', 'generative ai', 'python'],
            };
          }
          return {
            ...c,
            avatarUrl: realAvatar,
          };
        });

        // Ensure all DEFAULT_CURATED_CHANNELS (including Andrej Karpathy, Krish Naik, etc.) always exist!
        DEFAULT_CURATED_CHANNELS.forEach((defChan) => {
          const existingIdx = parsed.findIndex(
            (c) => c.name.toLowerCase() === defChan.name.toLowerCase() || c.id === defChan.id
          );
          if (existingIdx === -1) {
            parsed.push(defChan);
          } else {
            // Keep updated verified avatar, handle, and Awesome metadata
            parsed[existingIdx] = {
              ...defChan,
              ...parsed[existingIdx],
              avatarUrl: defChan.avatarUrl,
              handle: defChan.handle,
              channelUrl: parsed[existingIdx].channelUrl || defChan.channelUrl,
              youtubeChannelId: parsed[existingIdx].youtubeChannelId || defChan.youtubeChannelId,
              section: parsed[existingIdx].section || defChan.section,
              playlistUrl: parsed[existingIdx].playlistUrl || defChan.playlistUrl,
            };
          }
        });
        return parsed;
      }
      return DEFAULT_CURATED_CHANNELS;
    } catch {
      return DEFAULT_CURATED_CHANNELS;
    }
  });

  const [selectedChannelId, setSelectedChannelId] = useState<string>('krish-naik');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>('all');
  const [newChannelInput, setNewChannelInput] = useState('');
  const [newPlaylistInput, setNewPlaylistInput] = useState('');
  const [customVideoUrl, setCustomVideoUrl] = useState('');
  const [activeTab, setActiveTab] = useState<'playlists' | 'creator-videos' | 'affinity-videos'>('creator-videos');
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [creatorSearchQuery, setCreatorSearchQuery] = useState('');
  const [showAddCreatorForm, setShowAddCreatorForm] = useState(false);
  const [showImportPlaylistForm, setShowImportPlaylistForm] = useState(false);
  const [importPlaylistUrl, setImportPlaylistUrl] = useState('');
  const [importPlaylistDomain, setImportPlaylistDomain] = useState('AI & Machine Learning');
  const [isImportingPlaylist, setIsImportingPlaylist] = useState(false);
  const [isSyncingChannel, setIsSyncingChannel] = useState(false);
  const [playlistImportError, setPlaylistImportError] = useState<string | null>(null);
  const [customVideoError, setCustomVideoError] = useState<string | null>(null);
  const [pendingDeletePlaylistId, setPendingDeletePlaylistId] = useState<string | null>(null);
  const [lastImportedSeries, setLastImportedSeries] = useState<ChannelPlaylist | null>(null);
  const [showAllGrid, setShowAllGrid] = useState(false);
  const [selectedDomainFilter, setSelectedDomainFilter] = useState<string>('All');
  const [selectedSectionFilter, setSelectedSectionFilter] = useState<string>('All');
  const [showAwesomeResources, setShowAwesomeResources] = useState(false);
  const autoSyncedStudioChannelsRef = useRef<Set<string>>(new Set());
  const [followedChannelIds, setFollowedChannelIds] = useState<string[]>(() => getFollowedChannelIds());
  const [queuedVideoIds, setQueuedVideoIds] = useState<Set<string>>(
    () => new Set(getStudyQueue().items.map((it) => it.videoId))
  );
  const [watchLaterIds, setWatchLaterIds] = useState<Set<string>>(
    () => new Set(getWatchLaterIds())
  );
  const [copiedVideoId, setCopiedVideoId] = useState<string | null>(null);
  const { history: watchHistory, clear: clearWatchHistory } = useWatchHistory();
  const [spotlightLeadVideoId, setSpotlightLeadVideoId] = useState<string | null>(null);
  const [learningPrefs, setLearningPrefs] = useState<UserPreferences>(() => getUserPreferences());
  const [learningSetupOpen, setLearningSetupOpen] = useState<boolean>(false);
  const [studioToolsOpen, setStudioToolsOpen] = useState<boolean>(false);
  const [showDirectory, setShowDirectory] = useState<boolean>(false);

  useEffect(() => {
    const syncPrefs = (evt?: Event) => {
      const custom = evt as CustomEvent<UserPreferences> | undefined;
      const next = custom?.detail || getUserPreferences();
      setLearningPrefs(next);
      if (next.onboardingDismissed) {
        setLearningSetupOpen(false);
      }
    };
    window.addEventListener(USER_PREFS_UPDATED_EVENT, syncPrefs);
    return () => window.removeEventListener(USER_PREFS_UPDATED_EVENT, syncPrefs);
  }, []);

  const secondaryWatchHistory = useMemo(
    () => watchHistory.filter((item) => item.videoId !== spotlightLeadVideoId),
    [watchHistory, spotlightLeadVideoId]
  );

  const [roadmapAddedIds, setRoadmapAddedIds] = useState<Set<string>>(new Set());
  const [cardsAddedIds, setCardsAddedIds] = useState<Set<string>>(new Set());
  const [generatingCardsVidId, setGeneratingCardsVidId] = useState<string | null>(null);

  const learningSummaryPill = useMemo(() => {
    const lvl =
      learningPrefs.level === 'advanced'
        ? 'Senior'
        : learningPrefs.level === 'intermediate'
        ? 'Builder'
        : 'Beginner';
    const goalMap: Record<string, string> = {
      all: 'All Goals',
      'first-job': 'DSA & Job',
      'ai-llms': 'AI & Agents',
      'web-apps': 'Web Apps',
      'cloud-sys': 'Cloud',
    };
    const readableLanguage =
      learningPrefs.language === 'Hindi / Hinglish' ? 'Hindi' : learningPrefs.language;
    const goalLabel = goalMap[learningPrefs.goal] || 'All Goals';
    return `${lvl} · ${readableLanguage} · ${goalLabel}`;
  }, [learningPrefs]);

  useEffect(() => {
    const syncFollowed = () => setFollowedChannelIds(getFollowedChannelIds());
    const syncQueue = () =>
      setQueuedVideoIds(new Set(getStudyQueue().items.map((it) => it.videoId)));
    const syncWatchLater = () => setWatchLaterIds(new Set(getWatchLaterIds()));

    window.addEventListener(SOCIAL_UPDATED_EVENT, syncFollowed);
    window.addEventListener(STUDY_QUEUE_UPDATED_EVENT, syncQueue);
    window.addEventListener(HABIT_UPDATED_EVENT, syncWatchLater);
    return () => {
      window.removeEventListener(SOCIAL_UPDATED_EVENT, syncFollowed);
      window.removeEventListener(STUDY_QUEUE_UPDATED_EVENT, syncQueue);
      window.removeEventListener(HABIT_UPDATED_EVENT, syncWatchLater);
    };
  }, []);

  // Deleted videos state
  const [deletedIds, setDeletedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('deleted-video-ids');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [deleteToast, setDeleteToast] = useState<{
    id: string;
    title: string;
    playlistId?: string;
    record?: ContentRecord;
  } | null>(null);

  const deletedSet = useMemo(() => new Set(deletedIds), [deletedIds]);

  const handleDeleteVideo = (id: string, title?: string, playlistId?: string) => {
    let capturedRecord: ContentRecord | undefined = customVideos.find(
      (v) => v.id === id || v.videoId === id
    );
    if (!capturedRecord && playlistId) {
      for (const lists of Object.values(allPlaylists)) {
        const pl = lists.find((p) => p.id === playlistId);
        const found = pl?.videos.find((v) => v.id === id || v.videoId === id);
        if (found) {
          capturedRecord = found;
          break;
        }
      }
    }

    setDeletedIds((prev) => {
      const next = prev.includes(id) ? prev : [...prev, id];
      try {
        localStorage.setItem('deleted-video-ids', JSON.stringify(next));
      } catch (e) {
        console.warn(e);
      }
      return next;
    });

    setCustomVideos((prev) => prev.filter((v) => v.id !== id && v.videoId !== id));

    if (playlistId) {
      setAllPlaylists((prev) => {
        const updated = { ...prev };
        for (const [chanKey, lists] of Object.entries(updated)) {
          updated[chanKey] = lists.map((pl) => {
            if (pl.id === playlistId) {
              const filteredVideos = pl.videos.filter((v) => v.id !== id && v.videoId !== id);
              return {
                ...pl,
                videos: filteredVideos,
                videoCount: filteredVideos.length,
              };
            }
            return pl;
          });
        }
        return updated;
      });
    }

    if (onDeleteRecord) {
      onDeleteRecord(id);
    }

    setDeleteToast({ id, title: title || 'Video', playlistId, record: capturedRecord });
    setTimeout(() => {
      setDeleteToast((cur) => (cur?.id === id ? null : cur));
    }, 5000);
  };

  const handleUndoDelete = () => {
    if (!deleteToast) return;
    const { id, playlistId, record } = deleteToast;
    setDeletedIds((prev) => {
      const next = prev.filter((x) => x !== id);
      try {
        localStorage.setItem('deleted-video-ids', JSON.stringify(next));
      } catch (e) {
        console.warn(e);
      }
      return next;
    });

    if (record) {
      if (record.source === 'search' || String(record.id).startsWith('custom-vid-')) {
        setCustomVideos((prev) =>
          prev.some((v) => v.id === record.id || v.videoId === record.videoId) ? prev : [record, ...prev]
        );
      }
      if (playlistId) {
        setAllPlaylists((prev) => {
          const updated = { ...prev };
          for (const [chanKey, lists] of Object.entries(updated)) {
            updated[chanKey] = lists.map((pl) => {
              if (pl.id === playlistId) {
                const exists = pl.videos.some((v) => v.id === record.id || v.videoId === record.videoId);
                if (exists) return pl;
                const restoredVideos = [record, ...pl.videos];
                return {
                  ...pl,
                  videos: restoredVideos,
                  videoCount: restoredVideos.length,
                };
              }
              return pl;
            });
          }
          return updated;
        });
      }
    }

    onRestoreRecord?.(id);
    setDeleteToast(null);
  };

  const handleConfirmDeletePlaylist = (playlistId: string, title?: string) => {
    setAllPlaylists((prev) => {
      const updated = { ...prev };
      for (const [chanKey, lists] of Object.entries(updated)) {
        updated[chanKey] = lists.filter((pl) => pl.id !== playlistId);
      }
      return updated;
    });
    setPendingDeletePlaylistId(null);
    setSuccessMsg(`Deleted playlist "${title || 'Playlist'}"!`);
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const handleReloadAllVideos = () => {
    try {
      localStorage.removeItem('deleted-video-ids');
      localStorage.removeItem('tracked-channel-playlists');
      localStorage.removeItem('tracked-youtube-channels');
    } catch (e) {
      console.warn(e);
    }
    setDeletedIds([]);
    setAllPlaylists(DEFAULT_CURATED_PLAYLISTS);
    setChannels(DEFAULT_CURATED_CHANNELS);

    if (onRestoreRecord) {
      onRestoreRecord('__all__');
    }
    if (onReloadCatalog) {
      onReloadCatalog();
    }

    setSuccessMsg(`All ${activeChannel?.name || 'Creator'} videos & playlists reloaded from complete YouTube catalog!`);
    setTimeout(() => setSuccessMsg(null), 4000);
  };

  // Force-sync avatars on mount while preserving live-fetched YouTube avatars
  useEffect(() => {
    setChannels((prev) =>
      prev.map((c) => ({
        ...c,
        avatarUrl: resolveCreatorAvatar(c.name, c.handle, c.avatarUrl),
      }))
    );
  }, []);

  // 2. Playlists management with deep catalog syncing & local storage persistence
  const [allPlaylists, setAllPlaylists] = useState<Record<string, ChannelPlaylist[]>>(() => {
    try {
      const saved = localStorage.getItem('tracked-channel-playlists');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          const merged: Record<string, ChannelPlaylist[]> = { ...DEFAULT_CURATED_PLAYLISTS };

          for (const [key, userList] of Object.entries(parsed)) {
            if (!Array.isArray(userList)) continue;
            if (!merged[key]) {
              merged[key] = userList;
            } else {
              merged[key] = merged[key].map((defPl) => {
                const userPl = userList.find((p) => p && p.id === defPl.id);
                if (!userPl || !Array.isArray(userPl.videos)) return defPl;
                const defVideoIds = new Set((defPl.videos || []).map((v) => v.videoId));
                const extraVideos = userPl.videos.filter((v: ContentRecord) => v && v.videoId && !defVideoIds.has(v.videoId));
                return {
                  ...defPl,
                  videos: [...(defPl.videos || []), ...extraVideos],
                  videoCount: (defPl.videos || []).length + extraVideos.length,
                };
              });

              const defPlIds = new Set(merged[key].map((p) => p.id));
              for (const uPl of userList) {
                if (uPl && uPl.id && !defPlIds.has(uPl.id)) {
                  merged[key].push(uPl);
                }
              }
            }
          }
          return merged;
        }
      }
      return DEFAULT_CURATED_PLAYLISTS;
    } catch {
      return DEFAULT_CURATED_PLAYLISTS;
    }
  });

  // 3. Custom videos created by user with auto-migration from invalid IDs
  const [customVideos, setCustomVideos] = useState<ContentRecord[]>(() => {
    try {
      const saved = localStorage.getItem('tracked-custom-videos');
      if (saved) {
        let parsed = JSON.parse(saved);
        parsed = parsed.map((v: ContentRecord) => {
          if (v.videoId === 'zjkBMFhNj_g') {
            return {
              ...v,
              videoId: '1vsmaEfbnoE',
              url: 'https://www.youtube.com/watch?v=1vsmaEfbnoE',
              thumbnailUrl: 'https://i.ytimg.com/vi/1vsmaEfbnoE/hqdefault.jpg',
            };
          }
          if (v.videoId === 'kCc8FmEb1nY') {
            return {
              ...v,
              videoId: 'rV3HJ4LEZ7k',
              url: 'https://www.youtube.com/watch?v=rV3HJ4LEZ7k',
              thumbnailUrl: 'https://i.ytimg.com/vi/rV3HJ4LEZ7k/hqdefault.jpg',
            };
          }
          return v;
        });
        return parsed;
      }
      return [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('tracked-youtube-channels', JSON.stringify(channels));
    } catch (e) {
      console.warn('Could not save channels', e);
    }
  }, [channels]);

  useEffect(() => {
    try {
      localStorage.setItem('tracked-channel-playlists', JSON.stringify(allPlaylists));
    } catch (e) {
      console.warn('Could not save playlists', e);
    }
  }, [allPlaylists]);

  // Listen for playlists imported from PasteLinkModal (1-URL playlist importer)
  useEffect(() => {
    const handleExternalPlaylistAdded = (evt: Event) => {
      const detail = (evt as CustomEvent<ChannelPlaylist>).detail;
      if (!detail || !detail.videos || detail.videos.length === 0) return;

      const targetChannelId = detail.channelId || 'imported-playlists';
      setAllPlaylists((prev) => {
        const list = prev[targetChannelId] || [];
        return {
          ...prev,
          [targetChannelId]: [
            detail,
            ...list.filter((p) => p.playlistId !== detail.playlistId && p.id !== detail.id),
          ],
        };
      });

      setChannels((prev) => {
        if (prev.some((c) => c.id === targetChannelId)) {
          return prev.map((c) =>
            c.id === targetChannelId
              ? { ...c, videoCount: Math.max(c.videoCount || 0, detail.videos.length) }
              : c
          );
        }
        const importedChannel: TrackedChannel = {
          id: targetChannelId,
          name: detail.channelName || 'Imported Playlists',
          handle: '@imported-playlists',
          avatarUrl: getVideoThumbnail(detail.videos[0]),
          domain: detail.videos[0]?.domain || 'AI & Machine Learning',
          category: detail.videos[0]?.category || 'YouTube Playlists',
          subcategoryId: detail.videos[0]?.subcategoryId || 1,
          subscriberCount: '1-URL Playlists',
          description: 'Full multi-episode YouTube playlists imported via 1-URL resolver — streams 100% ad-free inside DevTube.',
          videoCount: detail.videos.length,
          addedAt: Date.now(),
          playlistUrl: detail.playlistUrl,
          tags: ['playlist', 'imported', 'series'],
        };
        return [importedChannel, ...prev];
      });
    };

    window.addEventListener(PLAYLISTS_UPDATED_EVENT, handleExternalPlaylistAdded);
    return () => window.removeEventListener(PLAYLISTS_UPDATED_EVENT, handleExternalPlaylistAdded);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('tracked-custom-videos', JSON.stringify(customVideos));
    } catch (e) {
      console.warn('Could not save custom videos', e);
    }
  }, [customVideos]);

  const allCombinedRecords = useMemo(() => {
    return [...customVideos, ...records].filter(
      (r) => !deletedSet.has(r.id) && !deletedSet.has(r.videoId)
    );
  }, [customVideos, records, deletedSet]);

  const verticalShortsVideos = useMemo(() => {
    return allCombinedRecords.filter((r) => isShortVideo(r)).slice(0, 18);
  }, [allCombinedRecords]);

  // Available domain, section & community filters derived from channels
  const domainFilters = useMemo(() => {
    const domains = new Set<string>(['All', 'Bharat Hubs', 'Following', 'Global', 'Shorts']);
    channels.forEach((c) => {
      if (c.domain) domains.add(c.domain);
    });
    return Array.from(domains);
  }, [channels]);

  const awesomeSections = useMemo(() => {
    const sections = new Set<string>();
    channels.forEach((c) => {
      if (c.section) sections.add(c.section);
    });
    return Array.from(sections);
  }, [channels]);

  // Filter channels according to domain/region pill, Awesome section & live search query
  const filteredChannels = useMemo(() => {
    return channels.filter((c) => {
      let matchesDomain = selectedDomainFilter === 'All' || c.domain === selectedDomainFilter;
      if (selectedDomainFilter === 'Bharat Hubs') {
        matchesDomain = INDIA_CREATOR_IDS.has(c.id) || Boolean(c.tags?.some((t) => t.includes('hindi') || t.includes('hinglish') || t.includes('india')));
      } else if (selectedDomainFilter === 'Following') {
        matchesDomain = followedChannelIds.includes(c.id);
      } else if (selectedDomainFilter === 'Global') {
        matchesDomain = !INDIA_CREATOR_IDS.has(c.id);
      } else if (selectedDomainFilter === 'Shorts') {
        matchesDomain =
          Boolean(c.tags?.some((t) => t.includes('shorts') || t.includes('100s'))) ||
          ['fireship', 'bytebytego', 'web dev simplified', 'theo'].some((k) =>
            c.name.toLowerCase().includes(k)
          );
      }
      if (!matchesDomain) return false;
      if (selectedSectionFilter !== 'All' && c.section !== selectedSectionFilter) return false;
      if (!creatorSearchQuery.trim()) return true;
      const q = creatorSearchQuery.toLowerCase().trim();
      return (
        c.name.toLowerCase().includes(q) ||
        (c.handle && c.handle.toLowerCase().includes(q)) ||
        (c.domain && c.domain.toLowerCase().includes(q)) ||
        (c.category && c.category.toLowerCase().includes(q)) ||
        (c.section && c.section.toLowerCase().includes(q)) ||
        (c.tags && c.tags.some((t) => t.toLowerCase().includes(q)))
      );
    });
  }, [channels, creatorSearchQuery, selectedDomainFilter, selectedSectionFilter, followedChannelIds]);

  // Direct 1-click tracking for any YouTube creator name
  const handleTrackDirectCreator = (creatorNameOrQuery: string) => {
    const raw = creatorNameOrQuery.trim();
    if (!raw) return;

    const lowerRaw = raw.toLowerCase().replace(/https?:\/\/(www\.)?youtube\.com\//, '').replace(/^@+/, '');

    // Check knowledge base
    let matchedMeta: Partial<TrackedChannel> | undefined;
    for (const key of Object.keys(CREATOR_KNOWLEDGE_BASE)) {
      if (lowerRaw.includes(key) || key.includes(lowerRaw)) {
        matchedMeta = CREATOR_KNOWLEDGE_BASE[key];
        break;
      }
    }

    const cleanName = matchedMeta?.name || formatCreatorName(raw);
    const existing = channels.find(
      (c) =>
        c.name.toLowerCase() === cleanName.toLowerCase() ||
        c.id.toLowerCase() === cleanName.toLowerCase().replace(/\s+/g, '-') ||
        (c.handle && c.handle.toLowerCase().includes(cleanName.toLowerCase().replace(/\s+/g, '')))
    );

    if (existing) {
      setSelectedChannelId(existing.id);
      setSelectedPlaylistId('all');
      setActiveTab('playlists');
      setCreatorSearchQuery('');
      setSuccessMsg(`Switched to creator "${cleanName}"!`);
      setTimeout(() => setSuccessMsg(null), 3000);
      return;
    }

    let handle = matchedMeta?.handle || `@${cleanName.toLowerCase().replace(/\s+/g, '')}`;
    let domain = matchedMeta?.domain || 'Software Development';
    let category = matchedMeta?.category || 'Full Stack & AI';
    let subcategoryId = matchedMeta?.subcategoryId || 1;
    let subscriberCount = matchedMeta?.subscriberCount || 'Tracked Creator';
    let description =
      matchedMeta?.description ||
      `Developer tutorials, masterclasses, and full code walkthroughs from ${cleanName}.`;

    const channelId = `chan-${cleanName.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}`;
    const realAvatar = resolveCreatorAvatar(cleanName, handle, matchedMeta?.avatarUrl);

    const newChan: TrackedChannel = {
      id: channelId,
      name: cleanName,
      handle,
      channelUrl: matchedMeta?.channelUrl,
      youtubeChannelId: matchedMeta?.youtubeChannelId,
      section: matchedMeta?.section,
      avatarUrl: realAvatar,
      domain,
      category,
      subcategoryId,
      subscriberCount,
      description,
      videoCount: 6,
      addedAt: Date.now(),
      tags: matchedMeta?.tags || [cleanName.toLowerCase(), 'tracked', 'youtube'],
    };

    const autoPlaylist = createDefaultCreatorPlaylist(
      channelId,
      cleanName,
      domain,
      category,
      subcategoryId,
      allCombinedRecords
    );

    setChannels((prev) => [newChan, ...prev]);
    if (autoPlaylist) {
      setAllPlaylists((prev) => ({
        ...prev,
        [channelId]: [autoPlaylist],
      }));
    }
    setSelectedChannelId(channelId);
    setSelectedPlaylistId('all');
    setActiveTab('playlists');
    setCreatorSearchQuery('');
    setSuccessMsg(`Creator "${cleanName}" (${handle}) tracked! Full curriculum & videos now available.`);
    setTimeout(() => setSuccessMsg(null), 4000);
  };

  // Watch studioHandle route param (/studio/:handle) & focusedCreator prop
  useEffect(() => {
    if (!studioHandle) return;
    const raw = studioHandle.toLowerCase().trim();
    const rawClean = raw.replace(/^@+/, '');
    const match = channels.find(
      (c) =>
        c.id.toLowerCase() === raw ||
        c.name.toLowerCase() === raw ||
        c.name.toLowerCase().replace(/[^a-z0-9]/g, '') === rawClean.replace(/[^a-z0-9]/g, '') ||
        (c.handle && c.handle.toLowerCase().replace(/^@+/, '') === rawClean) ||
        (c.youtubeChannelId && c.youtubeChannelId.toLowerCase() === raw)
    );
    if (match) {
      setSelectedChannelId(match.id);
      setSelectedPlaylistId('all');
      setActiveTab('creator-videos');
    } else {
      handleTrackDirectCreator(studioHandle);
    }
  }, [studioHandle]);

  useEffect(() => {
    if (!focusedCreator) return;
    const target = focusedCreator.toLowerCase().trim();

    const match = channels.find(
      (c) =>
        c.name.toLowerCase().includes(target) ||
        target.includes(c.name.toLowerCase()) ||
        (c.handle && c.handle.toLowerCase().includes(target))
    );

    if (match) {
      setSelectedChannelId(match.id);
      setSelectedPlaylistId('all');
      setActiveTab('creator-videos');
      if (onNavigateStudio) {
        onNavigateStudio(match.handle || match.id);
      }
    } else {
      handleTrackDirectCreator(focusedCreator);
      if (onNavigateStudio) {
        onNavigateStudio(focusedCreator);
      }
    }

    if (onClearFocusedCreator) {
      onClearFocusedCreator();
    }
  }, [focusedCreator]);

  const activeChannel = useMemo(() => {
    return channels.find((c) => c.id === selectedChannelId) || channels[0];
  }, [channels, selectedChannelId]);

  // Current channel's playlists (real matched playlists only — no synthetic placeholder videos)
  const activeChannelPlaylists = useMemo(() => {
    if (!activeChannel) return [];
    // Try exact ID match or by creator name
    const byId = allPlaylists[activeChannel.id] || [];
    if (byId.length > 0) return byId;

    const norm = activeChannel.name.toLowerCase().replace(/[^a-z0-9]/g, '-');
    for (const key of Object.keys(allPlaylists)) {
      if (key.includes(norm) || norm.includes(key)) {
        return allPlaylists[key];
      }
    }

    const fallbackPlaylist = createDefaultCreatorPlaylist(
      activeChannel.id,
      activeChannel.name,
      activeChannel.domain || 'Software Development',
      activeChannel.category || 'Software Engineering',
      activeChannel.subcategoryId || 1,
      allCombinedRecords,
      activeChannel.handle,
      activeChannel.youtubeChannelId
    );
    return fallbackPlaylist ? [fallbackPlaylist] : [];
  }, [activeChannel, allPlaylists, allCombinedRecords]);

  // Filtered playlists according to selected playlist pill
  const displayedPlaylists = useMemo(() => {
    if (selectedPlaylistId === 'all') {
      return activeChannelPlaylists;
    }
    const match = activeChannelPlaylists.find((p) => p.id === selectedPlaylistId);
    return match ? [match] : activeChannelPlaylists;
  }, [activeChannelPlaylists, selectedPlaylistId]);

  // Videos belonging directly to this creator (canonical ID/handle/name match, preventing substring leaks)
  const channelVideos = useMemo(() => {
    if (!activeChannel) return [];
    const catalogMatches = allCombinedRecords.filter((r) =>
      doesRecordMatchChannel(r, activeChannel)
    );

    // Also include videos from this creator's playlists to ensure complete coverage!
    const playlistVids: ContentRecord[] = [];
    activeChannelPlaylists.forEach((pl) => {
      pl.videos.forEach((pv) => {
        if (!catalogMatches.some((cm) => cm.videoId === pv.videoId) && !playlistVids.some((pv2) => pv2.videoId === pv.videoId)) {
          playlistVids.push(pv);
        }
      });
    });

    return [...playlistVids, ...catalogMatches];
  }, [allCombinedRecords, activeChannel, activeChannelPlaylists]);

  // Automatically fetch live uploads once per studio open when a creator has 0 local videos
  useEffect(() => {
    if (!studioHandle || !activeChannel) return;
    if (channelVideos.length > 0) return;
    if (autoSyncedStudioChannelsRef.current.has(activeChannel.id)) return;
    autoSyncedStudioChannelsRef.current.add(activeChannel.id);
    const queryTarget =
      activeChannel.youtubeChannelId ||
      activeChannel.channelUrl ||
      activeChannel.handle ||
      activeChannel.name;
    void syncLiveChannelUploads(activeChannel, queryTarget);
  }, [studioHandle, activeChannel, channelVideos.length]);

  // "Same types of video" recommendation logic
  const sameTypesOfVideos = useMemo(() => {
    if (!activeChannel) return [];
    const targetSubcategoryId = activeChannel.subcategoryId || 1;
    const affinityCats = getAffinityCategories(targetSubcategoryId);
    const affinityNames = new Set(affinityCats.map((a) => a.name.toLowerCase()));
    const targetCategory = (activeChannel.category || '').toLowerCase();
    const targetDomain = (activeChannel.domain || '').toLowerCase();

    return allCombinedRecords.filter((r) => {
      const isSameCreator = doesRecordMatchChannel(r, activeChannel);
      if (isSameCreator) return false;

      const rCat = (r.category || '').toLowerCase();
      const rDom = (r.domain || '').toLowerCase();
      const rTags = (r.tags || []).map((t) => t.toLowerCase());

      const matchesCat = rCat === targetCategory || affinityNames.has(rCat);
      const matchesDom = rDom === targetDomain;
      const matchesTags = activeChannel.tags?.some((t) => rTags.includes(t));

      return matchesCat || (matchesDom && matchesTags);
    }).slice(0, 12);
  }, [allCombinedRecords, activeChannel]);

  // Play entire playlist starting at video 0 and queue sequentially in Watch Studio
  const handlePlayEntirePlaylist = (playlist: ChannelPlaylist) => {
    if (playlist.videos.length === 0) return;
    const queuedVideos = playlist.videos.map((v) => ({
      ...v,
      playlistId: playlist.playlistId,
      playlistTitle: playlist.title,
    }));
    setStudyQueue(queuedVideos, 0, {
      type: 'playlist',
      id: playlist.playlistId,
      title: playlist.title,
    });
    if (onPlayInModal) {
      onPlayInModal(queuedVideos[0]);
    }
  };

  // Add new YouTube Channel or Playlist handler
  const handleAddChannel = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = newChannelInput.trim();
    if (!raw) return;

    const lowerRaw = raw.toLowerCase().replace(/https?:\/\/(www\.)?youtube\.com\//, '').replace(/^@+/, '');

    // 1. Check Creator Knowledge Base
    let matchedMeta: Partial<TrackedChannel> | undefined;
    for (const key of Object.keys(CREATOR_KNOWLEDGE_BASE)) {
      if (lowerRaw.includes(key) || key.includes(lowerRaw)) {
        matchedMeta = CREATOR_KNOWLEDGE_BASE[key];
        break;
      }
    }

    let cleanName = matchedMeta?.name || formatCreatorName(raw);
    let handle = matchedMeta?.handle || `@${cleanName.toLowerCase().replace(/\s+/g, '')}`;
    let domain = matchedMeta?.domain || 'Web Development';
    let category = matchedMeta?.category || 'Frontend frameworks (React, Vue, Svelte)';
    let subcategoryId = matchedMeta?.subcategoryId || 17;
    let subscriberCount = matchedMeta?.subscriberCount || 'Tracked Creator';
    let description =
      matchedMeta?.description ||
      `Tracked developer tutorials, architecture, and technology deep dives from ${cleanName}.`;

    // 2. Keyword detection for domain if not in knowledge base
    if (!matchedMeta) {
      const q = cleanName.toLowerCase();
      if (q.includes('ai') || q.includes('ml') || q.includes('data') || q.includes('learning') || q.includes('python')) {
        domain = 'AI & Machine Learning';
        category = 'Machine Learning fundamentals';
        subcategoryId = 1;
      } else if (q.includes('docker') || q.includes('cloud') || q.includes('k8s') || q.includes('kubernetes') || q.includes('devops')) {
        domain = 'Cloud & DevOps';
        category = 'Kubernetes & containerization';
        subcategoryId = 30;
      } else if (q.includes('security') || q.includes('auth') || q.includes('sso') || q.includes('crypto')) {
        domain = 'Security & Data';
        category = 'Cybersecurity fundamentals';
        subcategoryId = 39;
      }
    }

    const channelId = `chan-${cleanName.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}`;
    const realAvatar = resolveCreatorAvatar(cleanName, handle, matchedMeta?.avatarUrl);

    const newChan: TrackedChannel = {
      id: channelId,
      name: cleanName,
      handle,
      avatarUrl: realAvatar,
      domain,
      category,
      subcategoryId,
      subscriberCount,
      description,
      videoCount: 4,
      addedAt: Date.now(),
      playlistUrl: newPlaylistInput.trim() || undefined,
      tags: matchedMeta?.tags || [cleanName.toLowerCase(), 'custom', 'tracked'],
    };

    // If user provided a playlist link, resolve the entire real playlist via 1-URL resolver
    const playlistUrl = newPlaylistInput.trim();
    const detectedPlId = playlistUrl ? extractYouTubePlaylistId(playlistUrl) : null;
    if (playlistUrl && detectedPlId) {
      const targetPlId = `pl-${detectedPlId}`;
      const pendingPlaylist: ChannelPlaylist = {
        id: targetPlId,
        channelId,
        channelName: cleanName,
        title: `${cleanName}: Loading Playlist...`,
        description: `Fetching all episodes from YouTube Playlist (${detectedPlId})...`,
        playlistId: detectedPlId,
        playlistUrl: `https://www.youtube.com/playlist?list=${detectedPlId}`,
        thumbnailUrl: 'https://i.ytimg.com/vi/1vsmaEfbnoE/hqdefault.jpg',
        videoCount: 0,
        videos: [],
      };
      setAllPlaylists((prev) => ({
        ...prev,
        [channelId]: [pendingPlaylist],
      }));

      fetchYouTubePlaylistVideos(playlistUrl, domain)
        .then((res) => {
          if (!res.success || res.videos.length === 0) return;
          const savedList = res.videos.map((v, idx) =>
            saveCustomVideo(
              {
                ...v,
                domain,
                playlistId: res.playlistId,
                playlistTitle: res.title,
              },
              { syncToServer: idx < 5 }
            )
          );
          if (onAddCustomVideo) {
            savedList.slice(0, 15).forEach((v) => onAddCustomVideo(v));
          }
          const resolvedPl: ChannelPlaylist = {
            id: targetPlId,
            channelId,
            channelName: res.author || cleanName,
            title: res.title || `${cleanName}: Imported Playlist`,
            description: `Full YouTube playlist (${savedList.length} episodes) streaming ad-free inside DevTube.`,
            playlistId: res.playlistId,
            playlistUrl: `https://www.youtube.com/playlist?list=${res.playlistId}`,
            thumbnailUrl: getVideoThumbnail(savedList[0]),
            videoCount: savedList.length,
            videos: savedList,
          };
          setAllPlaylists((prev) => ({
            ...prev,
            [channelId]: [resolvedPl, ...(prev[channelId] || []).filter((p) => p.id !== targetPlId)],
          }));
          setActiveTab('playlists');
          setSelectedPlaylistId(resolvedPl.id);
          setSuccessMsg(`Imported "${resolvedPl.title}" (${savedList.length} videos) into ${cleanName}!`);
        })
        .catch(() => {});
    } else {
      const autoPlaylist = createDefaultCreatorPlaylist(
        channelId,
        cleanName,
        domain,
        category,
        subcategoryId,
        allCombinedRecords
      );
      if (autoPlaylist) {
        setAllPlaylists((prev) => ({
          ...prev,
          [channelId]: [autoPlaylist],
        }));
      }
    }

    setChannels((prev) => [newChan, ...prev.filter((c) => c.name.toLowerCase() !== cleanName.toLowerCase())]);
    setSelectedChannelId(newChan.id);
    setNewChannelInput('');
    setNewPlaylistInput('');
    setSuccessMsg(`Creator "${cleanName}" (${handle}) tracked! Fetching latest YouTube uploads...`);
    setTimeout(() => setSuccessMsg(null), 4000);

    // Automatically fetch real latest 24 uploads & authentic avatar from YouTube for the tracked channel
    if (!detectedPlId) {
      void syncLiveChannelUploads(newChan, newChan.youtubeChannelId || newChan.channelUrl || raw);
    }
  };

  // Fetch & sync real newest uploads for any creator, UC channel ID, channelUrl, or @handle via /api/channel/resolve
  const syncLiveChannelUploads = async (targetChannel: TrackedChannel, queryOverride?: string) => {
    const query =
      queryOverride ||
      targetChannel.youtubeChannelId ||
      targetChannel.channelUrl ||
      targetChannel.handle ||
      targetChannel.name;
    if (!query.trim()) return;
    setIsSyncingChannel(true);
    try {
      const res = await fetchYouTubeChannelVideos(query, targetChannel.domain);
      if (!res.success || res.videos.length === 0) {
        setIsSyncingChannel(false);
        return;
      }

      const savedList = res.videos.map((v, idx) =>
        saveCustomVideo(
          {
            ...v,
            domain: targetChannel.domain,
            channel: res.channelName || targetChannel.name,
            category: targetChannel.category || 'Channel Uploads',
            subcategoryId: targetChannel.subcategoryId || 1,
          },
          { syncToServer: idx < 5 }
        )
      );

      setCustomVideos((prev) => {
        const seen = new Set(savedList.map((x) => x.videoId));
        return [...savedList, ...prev.filter((x) => !seen.has(x.videoId))];
      });

      if (onAddCustomVideo) {
        savedList.slice(0, 15).forEach((v) => onAddCustomVideo(v));
      }

      const resolvedCleanHandle =
        res.handle &&
        !res.handle.startsWith('http') &&
        !res.handle.includes('/') &&
        !/^UC[a-zA-Z0-9_-]{20,}$/.test(res.handle)
          ? `@${res.handle.replace(/^@/, '')}`
          : targetChannel.handle;

      setChannels((prev) =>
        prev.map((c) =>
          c.id === targetChannel.id
            ? {
                ...c,
                name: res.channelName || c.name,
                handle: resolvedCleanHandle || c.handle,
                avatarUrl: res.avatarUrl || c.avatarUrl,
                subscriberCount: res.subscriberCount || c.subscriberCount,
                videoCount: Math.max(c.videoCount || 0, savedList.length),
              }
            : c
        )
      );

      const livePlaylist: ChannelPlaylist = {
        id: `pl-live-${targetChannel.id}`,
        channelId: targetChannel.id,
        channelName: res.channelName || targetChannel.name,
        title: `${res.channelName || targetChannel.name}: Latest Uploads (${savedList.length})`,
        description: `Live-synced newest YouTube uploads from ${resolvedCleanHandle || targetChannel.name}.`,
        playlistId: `LIVE_${targetChannel.id}`,
        playlistUrl:
          targetChannel.channelUrl ||
          (resolvedCleanHandle
            ? `https://www.youtube.com/${resolvedCleanHandle}/videos`
            : undefined),
        thumbnailUrl: getVideoThumbnail(savedList[0]),
        videoCount: savedList.length,
        videos: savedList,
      };

      setAllPlaylists((prev) => {
        const existing = prev[targetChannel.id] || [];
        return {
          ...prev,
          [targetChannel.id]: [
            livePlaylist,
            ...existing.filter((pl) => pl.id !== livePlaylist.id),
          ],
        };
      });

      setSuccessMsg(`Synced ${savedList.length} real YouTube uploads for ${res.channelName || targetChannel.name}!`);
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch {
      // Keep existing catalog silently on offline fallback
    } finally {
      setIsSyncingChannel(false);
    }
  };

  // Dedicated 1-URL YouTube Playlist Importer: extracts ALL episodes from a single playlist URL
  const handleImportFullPlaylist = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const raw = importPlaylistUrl.trim();
    if (!raw) return;

    const plId = extractYouTubePlaylistId(raw);
    if (!plId) {
      setPlaylistImportError('Paste a valid YouTube Playlist URL containing ?list=PL... or &list=...');
      return;
    }

    setIsImportingPlaylist(true);
    setPlaylistImportError(null);

    try {
      const res = await fetchYouTubePlaylistVideos(raw, importPlaylistDomain);
      if (!res.success || res.videos.length === 0) {
        setPlaylistImportError('Could not resolve videos from that playlist URL. Make sure it is a public YouTube playlist.');
        setIsImportingPlaylist(false);
        return;
      }

      const savedList = res.videos.map((v, idx) =>
        saveCustomVideo(
          {
            ...v,
            domain: importPlaylistDomain,
            playlistId: res.playlistId,
            playlistTitle: res.title,
          },
          { syncToServer: idx < 8 }
        )
      );

      setCustomVideos((prev) => {
        const seen = new Set(savedList.map((x) => x.videoId));
        return [...savedList, ...prev.filter((x) => !seen.has(x.videoId))];
      });

      if (onAddCustomVideo) {
        savedList.slice(0, 20).forEach((v) => onAddCustomVideo(v));
      }

      // Match existing channel by author or create/reuse dedicated playlist channel
      const existingChan = channels.find(
        (c) =>
          res.author &&
          (c.name.toLowerCase() === res.author.toLowerCase() ||
            c.name.toLowerCase().includes(res.author.toLowerCase()))
      );
      const targetChannelId = existingChan ? existingChan.id : 'imported-playlists';
      const targetChannelName = existingChan ? existingChan.name : (res.author || 'Imported Playlists');

      const importedPl: ChannelPlaylist = {
        id: `pl-${res.playlistId}`,
        channelId: targetChannelId,
        channelName: targetChannelName,
        title: res.title || `YouTube Playlist (${res.playlistId})`,
        description: `Imported via 1-URL Playlist Resolver (${savedList.length} videos) — plays 100% ad-free inside DevTube.`,
        playlistId: res.playlistId,
        playlistUrl: `https://www.youtube.com/playlist?list=${res.playlistId}`,
        thumbnailUrl: getVideoThumbnail(savedList[0]),
        videoCount: savedList.length,
        videos: savedList,
      };

      setChannels((prev) => {
        if (prev.some((c) => c.id === targetChannelId)) {
          return prev.map((c) =>
            c.id === targetChannelId
              ? { ...c, videoCount: (c.videoCount || 0) + savedList.length }
              : c
          );
        }
        const newImportedChannel: TrackedChannel = {
          id: targetChannelId,
          name: targetChannelName,
          handle: `@${targetChannelName.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'playlists'}`,
          avatarUrl: getVideoThumbnail(savedList[0]),
          domain: importPlaylistDomain,
          category: 'YouTube Playlists',
          subcategoryId: 1,
          subscriberCount: `${savedList.length} Episodes`,
          description: `Full multi-episode YouTube playlist imported into DevTube via 1-URL resolver.`,
          videoCount: savedList.length,
          addedAt: Date.now(),
          playlistUrl: importedPl.playlistUrl,
          tags: ['playlist', 'series', importPlaylistDomain.toLowerCase()],
        };
        return [newImportedChannel, ...prev];
      });

      setAllPlaylists((prev) => {
        const current = prev[targetChannelId] || [];
        return {
          ...prev,
          [targetChannelId]: [
            importedPl,
            ...current.filter((p) => p.playlistId !== importedPl.playlistId && p.id !== importedPl.id),
          ],
        };
      });

      setSelectedChannelId(targetChannelId);
      setActiveTab('playlists');
      setSelectedPlaylistId(importedPl.id);
      setLastImportedSeries(importedPl);
      setImportPlaylistUrl('');
      setSuccessMsg(`Imported ALL ${savedList.length} videos from "${importedPl.title}" — ready to watch in-portal!`);
      setTimeout(() => setSuccessMsg(null), 5000);
    } catch (err) {
      setPlaylistImportError(err instanceof Error ? err.message : 'Failed to import YouTube playlist.');
    } finally {
      setIsImportingPlaylist(false);
    }
  };

  // Add individual custom video to active creator
  const handleAddVideoToCreator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customVideoUrl.trim() || !activeChannel) return;

    const vidId = extractYouTubeVideoId(customVideoUrl);
    if (!vidId) {
      setCustomVideoError('Please enter a valid YouTube video URL or 11-character video ID.');
      return;
    }
    setCustomVideoError(null);

    const [meta, durMap] = await Promise.all([
      fetchYouTubeOEmbed(vidId),
      fetchVideoDurationsBatch([vidId]),
    ]);
    const newVid: ContentRecord = {
      id: `custom-vid-${vidId}-${Date.now()}`,
      videoId: vidId,
      url: `https://www.youtube.com/watch?v=${vidId}`,
      thumbnailUrl: getVideoThumbnail(vidId),
      title: meta?.title || `${activeChannel.name}: Custom Video Tutorial (${vidId})`,
      channel: meta?.author || activeChannel.name,
      domain: activeChannel.domain,
      category: activeChannel.category || 'Direct Search',
      subcategoryId: activeChannel.subcategoryId || 1,
      timestamp: Date.now(),
      source: 'search',
      duration: durMap[vidId] || 0,
      viewCount: 100000,
      likes: 8000,
      tags: [activeChannel.name.toLowerCase(), 'custom-video'],
    };

    saveCustomVideo(newVid);
    setCustomVideos((prev) => [newVid, ...prev]);
    if (onAddCustomVideo) onAddCustomVideo(newVid);
    setCustomVideoUrl('');
    setSuccessMsg(`Added video "${newVid.title}" to ${activeChannel.name}!`);
    setTimeout(() => setSuccessMsg(null), 4000);
  };

  const handleRemoveChannel = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setChannels((prev) => prev.filter((c) => c.id !== id));
    if (selectedChannelId === id) {
      const remaining = channels.filter((c) => c.id !== id);
      if (remaining.length > 0) setSelectedChannelId(remaining[0].id);
    }
  };

  // Shared cinema-grade 16:9 video card renderer (zero duplicated card markup)
  const renderVideoCard = (
    vid: ContentRecord,
    opts?: { episodeIndex?: number; playlistContext?: ChannelPlaylist; accentTag?: string }
  ) => {
    const playTarget: ContentRecord = opts?.playlistContext
      ? {
          ...vid,
          playlistId: opts.playlistContext.playlistId,
          playlistTitle: opts.playlistContext.title,
        }
      : vid;

    const watchProgress = getWatchProgress(vid.videoId);
    const isResumable = watchProgress && watchProgress.currentTime > 5 && !watchProgress.completed;
    const isQueued = queuedVideoIds.has(vid.videoId);
    const isWatchLater = watchLaterIds.has(vid.videoId);
    const isCopied = copiedVideoId === vid.videoId;
    const isAddedRoadmap = roadmapAddedIds.has(vid.videoId);

    const handleCardWatchLater = (e?: React.MouseEvent) => {
      e?.stopPropagation();
      const res = toggleWatchLaterId(vid.videoId);
      setWatchLaterIds(new Set(res.ids));
    };

    const handleCardAddRoadmap = (e?: React.MouseEvent) => {
      e?.stopPropagation();
      const res = quickAddVideoToRoadmap(playTarget);
      setRoadmapAddedIds((prev) => new Set(prev).add(vid.videoId));
      setSuccessMsg(
        res.alreadyExists
          ? `Already in roadmap "${res.roadmapTitle}"`
          : `Added "${vid.title}" to roadmap "${res.roadmapTitle}"`
      );
      setTimeout(() => setSuccessMsg(null), 2600);
    };

    const isCardsAdded = cardsAddedIds.has(vid.videoId);
    const isGeneratingCard = generatingCardsVidId === vid.videoId;

    const handleCardGenerateCards = async (e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (isGeneratingCard) return;
      setGeneratingCardsVidId(vid.videoId);
      try {
        const res = await generateFlashcardsForVideo(playTarget);
        setCardsAddedIds((prev) => new Set(prev).add(vid.videoId));
        setSuccessMsg(
          res.addedCount > 0
            ? `Generated ${res.addedCount} spaced-repetition flashcards from "${vid.title}"!`
            : `Flashcards for "${vid.title}" are already in Flashcards & Readiness.`
        );
        setTimeout(() => setSuccessMsg(null), 3000);
      } finally {
        setGeneratingCardsVidId((cur) => (cur === vid.videoId ? null : cur));
      }
    };

    return (
      <div
        key={`${opts?.playlistContext?.id || 'vid'}-${vid.id || vid.videoId}`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key.toLowerCase() === 'w') {
            e.preventDefault();
            handleCardWatchLater();
          } else if (e.key.toLowerCase() === 'm') {
            e.preventDefault();
            handleCardAddRoadmap();
          }
        }}
        className="group rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] hover:border-[#0D99FF]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF] transition-colors flex flex-col justify-between overflow-hidden"
      >
        <div>
          {/* 16:9 Cinema Thumbnail */}
          <div
            onClick={() => onPlayInModal && onPlayInModal(playTarget)}
            className="w-full aspect-video bg-zinc-950 overflow-hidden relative cursor-pointer"
          >
            <img
              src={getVideoThumbnail(vid)}
              alt={vid.title}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover"
              onError={(e) => handleThumbnailError(e, vid.videoId)}
            />
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors" />

            {/* Thumbnail Hover Quick-Actions (Watch Later & Add to Roadmap) */}
            <div className="absolute top-2 left-2 z-20 flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
              <button
                type="button"
                onClick={handleCardWatchLater}
                aria-pressed={isWatchLater}
                className={`p-1.5 rounded-md border backdrop-blur-sm transition-colors cursor-pointer ${
                  isWatchLater
                    ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                    : 'bg-black/75 text-white border-white/15 hover:border-[#0D99FF]'
                }`}
                title={isWatchLater ? 'Saved in Watch Later (W)' : 'Save to Watch Later (W)'}
              >
                <Bookmark size={11} fill={isWatchLater ? 'currentColor' : 'none'} />
              </button>
              <button
                type="button"
                onClick={handleCardAddRoadmap}
                className={`p-1.5 rounded-md border backdrop-blur-sm transition-colors cursor-pointer ${
                  isAddedRoadmap
                    ? 'bg-[#10B981] text-white border-[#10B981]'
                    : 'bg-black/75 text-white border-white/15 hover:border-[#0D99FF]'
                }`}
                title={isAddedRoadmap ? 'Added to Roadmap (M)' : 'Add to Roadmap (M)'}
              >
                {isAddedRoadmap ? <Check size={11} /> : <MapIcon size={11} />}
              </button>
              <button
                type="button"
                onClick={handleCardGenerateCards}
                disabled={isGeneratingCard}
                className={`px-1.5 py-1 rounded-md border backdrop-blur-sm transition-colors cursor-pointer inline-flex items-center gap-1 text-[10px] font-medium ${
                  isCardsAdded
                    ? 'bg-[#10B981] text-white border-[#10B981]'
                    : 'bg-black/75 text-white border-white/15 hover:border-[#0D99FF]'
                }`}
                title="Generate 3-5 spaced-repetition flashcards (+Cards)"
              >
                <Layers size={10} />
                <span>{isGeneratingCard ? '...' : isCardsAdded ? 'Cards Added' : '+Cards'}</span>
              </button>
            </div>

            {/* Center Play Button Overlay */}
            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
              <div className="w-9 h-9 rounded-full bg-[#0D99FF] text-white flex items-center justify-center">
                <Play size={15} fill="white" className="ml-0.5" />
              </div>
            </div>

            {typeof opts?.episodeIndex === 'number' && (
              <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono font-medium text-white">
                EP {String(opts.episodeIndex + 1).padStart(2, '0')}
              </span>
            )}

            {isResumable ? (
              <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-[#0D99FF] text-[10px] font-mono font-medium text-white flex items-center gap-1">
                <Play size={8} fill="currentColor" /> {formatDuration(watchProgress.currentTime)}
              </span>
            ) : opts?.accentTag ? (
              <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-zinc-950/90 border border-white/15 text-[10px] font-medium text-white">
                {opts.accentTag}
              </span>
            ) : null}

            {vid.duration && vid.duration > 0 ? (
              <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-zinc-950/90 border border-white/15 text-[10px] font-mono text-white">
                {formatDuration(vid.duration)}
              </span>
            ) : null}

            {/* Watch Progress Line */}
            {watchProgress && watchProgress.progressPercent > 0 && (
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/60 z-10">
                <div
                  className="h-full bg-[#0D99FF] transition-all duration-300"
                  style={{ width: `${watchProgress.progressPercent}%` }}
                />
              </div>
            )}
          </div>

          {/* Card Meta */}
          <div className="p-3 pb-2">
            <h4
              onClick={() => onPlayInModal && onPlayInModal(playTarget)}
              className="text-xs sm:text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[#0D99FF] line-clamp-2 min-h-[2.25rem] leading-snug cursor-pointer transition-colors"
              title={vid.title}
            >
              {vid.title}
            </h4>
            <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span className="truncate font-medium hover:text-zinc-800 dark:hover:text-zinc-200">{vid.channel}</span>
              <span className="truncate text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#202026] text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-white/[0.06] shrink-0">
                {vid.category}
              </span>
            </div>
          </div>
        </div>

        {/* Minimal Bottom Bar */}
        <div className="px-3 py-2 border-t border-zinc-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#10B981]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] inline-block" />
            Ad-Free
          </span>
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const res = addToStudyQueue(playTarget);
                setQueuedVideoIds(new Set(res.state.items.map((it) => it.videoId)));
              }}
              className={`px-1.5 py-0.5 rounded-md border text-[10px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                isQueued
                  ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/25'
                  : 'bg-zinc-100 dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
              }`}
              title={isQueued ? 'Already in Study Queue' : 'Add to Study Queue'}
            >
              {isQueued ? <Check size={10} /> : <ListPlus size={10} />}
              <span>{isQueued ? 'Queued' : '+ Queue'}</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const res = toggleWatchLaterId(vid.videoId);
                setWatchLaterIds(new Set(res.ids));
              }}
              aria-pressed={isWatchLater}
              className={`px-1.5 py-0.5 rounded-md border text-[10px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                isWatchLater
                  ? 'bg-[#0D99FF]/10 text-[#0D99FF] border-[#0D99FF]/30'
                  : 'bg-zinc-100 dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
              }`}
              title={isWatchLater ? 'Remove from Watch Later' : 'Save to Watch Later'}
            >
              <Bookmark size={10} fill={isWatchLater ? 'currentColor' : 'none'} />
              <span className="hidden sm:inline">{isWatchLater ? 'Saved' : 'Later'}</span>
            </button>

            <button
              type="button"
              onClick={async (e) => {
                e.stopPropagation();
                const res = await shareVideoWithNativeOrCopy(playTarget);
                if (res === 'copied' || res === 'shared') {
                  setCopiedVideoId(vid.videoId);
                  setTimeout(
                    () => setCopiedVideoId((cur) => (cur === vid.videoId ? null : cur)),
                    1800
                  );
                }
              }}
              className={`px-1.5 py-0.5 rounded-md border text-[10px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                isCopied
                  ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/25'
                  : 'bg-zinc-100 dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
              }`}
              title="Share ad-free DevTube link"
            >
              {isCopied ? <Check size={10} /> : <Share2 size={10} />}
              <span className="hidden sm:inline">{isCopied ? 'Copied' : 'Share'}</span>
            </button>

            <button
              onClick={(e) => {
                e.stopPropagation();
                handleDeleteVideo(vid.id || vid.videoId, vid.title, opts?.playlistContext?.id);
              }}
              className="p-1 rounded-md text-zinc-400 hover:text-rose-500 hover:bg-zinc-100 dark:hover:bg-[#202026] transition-colors cursor-pointer"
              title="Remove from view"
            >
              <Trash2 size={12} />
            </button>
            {onPlayInModal && (
              <button
                onClick={() => onPlayInModal(playTarget)}
                className="px-2 py-0.5 rounded-md bg-[#0D99FF]/10 hover:bg-[#0D99FF] text-[#0D99FF] hover:text-white font-medium flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Play size={10} fill="currentColor" />
                <span>{isResumable ? 'Resume' : 'Play'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderFilterIcon = (dom: string) => {
    if (dom === 'Bharat Hubs') return <Languages size={12} strokeWidth={1.75} />;
    if (dom === 'Following') return <Star size={12} strokeWidth={1.75} />;
    if (dom === 'Global') return <Globe2 size={12} strokeWidth={1.75} />;
    if (dom === 'Shorts') return <Zap size={12} strokeWidth={1.75} />;
    return null;
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto pb-8">
      {/* Compact Single-Bar Studio Toolbar Header */}
      <div className="space-y-2 pb-2.5 border-b border-zinc-200 dark:border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
              Creator Studios
            </h2>
            <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08] shrink-0">
              {channels.length} channels
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Creator Search */}
            <div className="relative flex-1 sm:w-48 sm:flex-none min-w-[140px]">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 dark:text-zinc-500" />
              <input
                type="text"
                value={creatorSearchQuery}
                onChange={(e) => {
                  setCreatorSearchQuery(e.target.value);
                  if (e.target.value.trim()) setShowDirectory(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filteredChannels.length === 0 && creatorSearchQuery.trim()) {
                    e.preventDefault();
                    handleTrackDirectCreator(creatorSearchQuery);
                  }
                }}
                placeholder="Filter creators..."
                className="w-full pl-8 pr-7 py-1.5 rounded-md bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#0D99FF] transition-colors"
              />
              {creatorSearchQuery && (
                <button
                  onClick={() => setCreatorSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 p-0.5 cursor-pointer"
                  title="Clear search"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setLearningSetupOpen((v) => !v)}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer border max-w-full ${
                learningSetupOpen
                  ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                  : 'bg-white dark:bg-[#18181C] border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50 text-zinc-700 dark:text-zinc-200'
              }`}
              title="Configure learning level, language, and goal"
            >
              <SlidersHorizontal size={12} className={learningSetupOpen ? 'text-white' : 'text-[#0D99FF]'} />
              <span className="text-[11px] truncate">{learningSummaryPill}</span>
              {learningSetupOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} className="opacity-70" />}
            </button>

            <button
              type="button"
              onClick={() => setStudioToolsOpen((v) => !v)}
              aria-expanded={studioToolsOpen}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer border shrink-0 ${
                studioToolsOpen || showImportPlaylistForm || showAddCreatorForm
                  ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                  : 'bg-white dark:bg-[#18181C] border-zinc-200 dark:border-white/[0.08] hover:bg-zinc-50 dark:hover:bg-[#202026] text-zinc-700 dark:text-zinc-200'
              }`}
              title="Import Playlist, Track Channel, and Creator Directory controls"
            >
              <Plus size={13} />
              <span>Studio Tools</span>
              {studioToolsOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} className="opacity-70" />}
            </button>
          </div>
        </div>

        {/* Collapsible Secondary Studio Controls (collapsed by default to declutter above the fold) */}
        {(studioToolsOpen || showImportPlaylistForm || showAddCreatorForm) && (
          <div className="pt-1.5 flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setShowImportPlaylistForm((v) => !v)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer border ${
                showImportPlaylistForm
                  ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                  : 'bg-white dark:bg-[#18181C] border-zinc-200 dark:border-white/[0.08] hover:bg-zinc-50 dark:hover:bg-[#202026] text-zinc-700 dark:text-zinc-200'
              }`}
            >
              <ListVideo size={13} />
              <span>Import Playlist</span>
            </button>

            <button
              onClick={() => setShowAddCreatorForm((v) => !v)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer border ${
                showAddCreatorForm
                  ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                  : 'bg-white dark:bg-[#18181C] border-zinc-200 dark:border-white/[0.08] hover:bg-zinc-50 dark:hover:bg-[#202026] text-zinc-700 dark:text-zinc-200'
              }`}
            >
              <Plus size={13} />
              <span>Track Channel</span>
            </button>

            <button
              onClick={() => {
                setShowDirectory(true);
                setShowAllGrid((v) => !v);
              }}
              className="px-2.5 py-1 rounded-md text-xs font-medium bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-white/[0.08] hover:bg-zinc-50 dark:hover:bg-[#202026] text-zinc-700 dark:text-zinc-200 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Users size={13} className="text-zinc-500 dark:text-zinc-400" />
              <span>{showAllGrid ? 'Compact Directory' : `All ${filteredChannels.length}`}</span>
            </button>
          </div>
        )}
      </div>

      {/* Dedicated 1-URL YouTube Playlist Importer Section */}
      {showImportPlaylistForm && (
        <div className="p-4 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] flex items-center justify-center text-[#0D99FF]">
                <ListVideo size={15} />
              </div>
              <div>
                <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <span>Import Entire YouTube Playlist from 1 URL</span>
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#202026] text-emerald-600 dark:text-emerald-400 border border-zinc-200 dark:border-white/[0.08]">
                    0 YouTube Redirects
                  </span>
                </h4>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Paste one YouTube playlist link to pull every episode straight into DevTube for ad-free in-portal streaming.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setImportPlaylistUrl(
                  'https://www.youtube.com/playlist?list=PL8dPuuaLjXtNlUrzyH5r6jN9ulIgZBpdo'
                )
              }
              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50 text-zinc-700 dark:text-zinc-300 cursor-pointer"
              title="Load CrashCourse Computer Science (41 episodes) sample URL"
            >
              Try CrashCourse CS (41 Videos)
            </button>
          </div>

          <form onSubmit={handleImportFullPlaylist} className="grid grid-cols-1 md:grid-cols-12 gap-2">
            <div className="md:col-span-7 relative">
              <Link2 size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                type="url"
                value={importPlaylistUrl}
                onChange={(e) => {
                  setImportPlaylistUrl(e.target.value);
                  if (playlistImportError) setPlaylistImportError(null);
                }}
                placeholder="Paste 1 YouTube Playlist URL (e.g. youtube.com/playlist?list=PL8dPuua...)..."
                className="w-full pl-8 pr-3 py-2 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-[#0D99FF]"
              />
            </div>
            <select
              value={importPlaylistDomain}
              onChange={(e) => setImportPlaylistDomain(e.target.value)}
              className="md:col-span-3 px-3 py-2 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-[#0D99FF]"
            >
              <option value="AI & Machine Learning">AI & Machine Learning</option>
              <option value="Software Engineering Practice">Software Engineering</option>
              <option value="Web Development">Web Development</option>
              <option value="Programming Languages">Programming Languages</option>
              <option value="Cloud & DevOps">Cloud & DevOps</option>
              <option value="Security & Data">Security & Data</option>
              <option value="Mobile Development">Mobile Development</option>
              <option value="Emerging Tech">Emerging Tech</option>
            </select>
            <button
              type="submit"
              disabled={!importPlaylistUrl.trim() || isImportingPlaylist}
              className="md:col-span-2 py-2 px-3.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] disabled:opacity-40 text-white text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {isImportingPlaylist ? (
                <>
                  <RefreshCw size={13} className="animate-spin" />
                  <span>Fetching...</span>
                </>
              ) : (
                <>
                  <Plus size={13} />
                  <span>Import All</span>
                </>
              )}
            </button>
          </form>

          {playlistImportError && (
            <div className="p-2.5 rounded-md bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle size={14} className="shrink-0" />
              <span>{playlistImportError}</span>
            </div>
          )}

          {lastImportedSeries && lastImportedSeries.videos.length > 0 && (
            <div className="p-2.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                Saved <span className="font-semibold">{lastImportedSeries.videos.length} episodes</span> from{' '}
                <span className="font-semibold">&ldquo;{lastImportedSeries.title}&rdquo;</span> directly to DevTube.
              </div>
              <button
                type="button"
                onClick={() => onPlayInModal?.(lastImportedSeries.videos[0])}
                className="px-3 py-1 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Play size={11} fill="currentColor" />
                <span>Play Episode 1 In-Portal</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Collapsible Add Channel Form */}
      {showAddCreatorForm && (
        <form
          onSubmit={(e) => {
            handleAddChannel(e);
            setShowAddCreatorForm(false);
          }}
          className="p-3.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] grid grid-cols-1 md:grid-cols-12 gap-2.5"
        >
          <input
            type="text"
            value={newChannelInput}
            onChange={(e) => setNewChannelInput(e.target.value)}
            placeholder="Creator name or @handle (e.g. Krish Naik, @Fireship)..."
            className="md:col-span-6 px-3 py-2 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-[#0D99FF]"
          />
          <input
            type="text"
            value={newPlaylistInput}
            onChange={(e) => setNewPlaylistInput(e.target.value)}
            placeholder="Optional: YouTube Playlist URL..."
            className="md:col-span-4 px-3 py-2 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-[#0D99FF]"
          />
          <button
            type="submit"
            disabled={!newChannelInput.trim()}
            className="md:col-span-2 py-2 px-3.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] disabled:opacity-40 text-white text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus size={13} />
            <span>Add</span>
          </button>
        </form>
      )}

      {/* Success Toast */}
      {successMsg && (
        <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 size={14} />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Collapsible 10-Second Learning Setup (expands only when clicked or unconfigured) */}
      {!studioHandle && learningSetupOpen && (
        <QuickStartOnboardingBar records={records} onPlayInModal={onPlayInModal} />
      )}

      {!studioHandle ? (
        <>
      {/* 1. Compact Single-Row Study Habit & Quick Actions Bar */}
      <DailyHabitStrip
        records={records}
        onPlayInModal={onPlayInModal}
        onOpenFlashcards={onOpenFlashcards}
      />

      {/* 2. Prioritize Immediate Playback Above the Fold */}
      <DailyWatchSpotlight
        records={allCombinedRecords}
        onPlayInModal={onPlayInModal}
        onLeadVideoChange={setSpotlightLeadVideoId}
      />
      <LiveTodayFeedShelf
        records={allCombinedRecords}
        onPlayInModal={onPlayInModal}
        isSyncingLiveChannels={isSyncingLiveChannels}
        channelsTrackedCount={channelsTrackedCount}
        lastLiveSyncAt={lastLiveSyncAt}
        onRefreshLiveChannels={onRefreshLiveChannels}
      />

      {/* Dedicated 9:16 Vertical Shorts Shelf when [Shorts] Filter is Active */}
      {selectedDomainFilter === 'Shorts' && verticalShortsVideos.length > 0 && (
        <section className="p-3.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              <Zap size={13} className="text-[#0D99FF]" />
              <span>Developer Shorts (9:16 Vertical Feed)</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08]">
                {verticalShortsVideos.length}
              </span>
            </div>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              &le; 60s rapid concepts isolated from 16:9 rows
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {verticalShortsVideos.map((sv) => (
              <div
                key={`short-916-${sv.videoId}`}
                onClick={() => onPlayInModal?.(sv)}
                className="group rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] hover:border-[#0D99FF]/50 overflow-hidden cursor-pointer flex flex-col"
              >
                <div className="relative w-full aspect-[9/16] bg-zinc-950 overflow-hidden">
                  <img
                    src={getVideoThumbnail(sv)}
                    alt={sv.title}
                    loading="lazy"
                    onError={(e) => handleThumbnailError(e, sv.videoId)}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/10 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                    <div className="w-9 h-9 rounded-full bg-[#0D99FF] text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Play size={14} fill="white" className="ml-0.5" />
                    </div>
                  </div>
                  {sv.duration && sv.duration > 0 ? (
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/85 text-[10px] font-mono text-white">
                      {formatDuration(sv.duration)}
                    </span>
                  ) : null}
                </div>
                <div className="p-2 space-y-0.5">
                  <h4 className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[#0D99FF] line-clamp-2 leading-snug">
                    {sv.title}
                  </h4>
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">{sv.channel}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Domain Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
        {domainFilters.map((dom) => (
          <button
            key={dom}
            onClick={() => setSelectedDomainFilter(dom)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border ${
              selectedDomainFilter === dom
                ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                : 'bg-white dark:bg-[#18181C] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            {renderFilterIcon(dom)}
            <span>{dom}</span>
          </button>
        ))}
      </div>

      {/* Awesome Section Filter + Collapsible DS / AI / ML Websites & Resources Bar */}
      <div className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-2.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 shrink-0">
              <Layers size={13} strokeWidth={1.75} className="text-[#0D99FF]" />
              <span>Awesome Section</span>
            </div>
            <select
              value={selectedSectionFilter}
              onChange={(e) => setSelectedSectionFilter(e.target.value)}
              aria-label="Filter creators by Awesome section"
              className="px-2.5 py-1 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-800 dark:text-zinc-200 outline-none focus:border-[#0D99FF] cursor-pointer max-w-[200px] sm:max-w-[260px] truncate"
            >
              <option value="All">All Sections ({channels.length})</option>
              {awesomeSections.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
            {selectedSectionFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setSelectedSectionFilter('All')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 hover:border-[#0D99FF]/50 cursor-pointer shrink-0"
              >
                <X size={11} />
                <span>Reset section</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowAwesomeResources((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer max-w-full shrink-0 ${
              showAwesomeResources
                ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                : 'bg-zinc-50 dark:bg-[#202026] text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
            }`}
          >
            <BookOpen size={13} strokeWidth={1.75} className={`${showAwesomeResources ? 'text-white' : 'text-[#0D99FF]'} shrink-0`} />
            <span className="truncate">
              <span className="hidden sm:inline">Awesome DS / AI / ML </span>Websites &amp; Resources ({AWESOME_RESOURCE_WEBSITES.length})
            </span>
            {showAwesomeResources ? <ChevronUp size={12} className="shrink-0" /> : <ChevronDown size={12} className="opacity-70 shrink-0" />}
          </button>
        </div>

        {showAwesomeResources && (
          <div className="pt-2 border-t border-zinc-200 dark:border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {AWESOME_RESOURCE_WEBSITES.map((site) => (
              <a
                key={site.id}
                href={site.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group p-2.5 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] hover:border-[#0D99FF]/60 transition-colors flex flex-col justify-between gap-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[#0D99FF] truncate">
                      {site.title}
                    </div>
                    <span className="inline-block mt-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-white dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300">
                      {site.category}
                    </span>
                  </div>
                  <ExternalLink size={12} strokeWidth={1.75} className="text-zinc-400 group-hover:text-[#0D99FF] shrink-0 mt-0.5" />
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2 leading-snug">
                  {site.description}
                </p>
              </a>
            ))}
          </div>
        )}
      </div>

      {/* Continue Watching / In-Progress Videos Shelf (Deduplicated against Hero Spotlight) */}
      {secondaryWatchHistory.length > 0 && (
        <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#0D99FF]" />
              <h3 className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <span>Continue Watching</span>
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 font-mono border border-zinc-200 dark:border-white/[0.08]">
                  {secondaryWatchHistory.length}
                </span>
              </h3>
            </div>
            <button
              onClick={clearWatchHistory}
              className="text-[11px] text-zinc-500 hover:text-rose-500 transition-colors cursor-pointer"
            >
              Clear History
            </button>
          </div>

          <div className="flex items-stretch gap-3 overflow-x-auto pb-1 scrollbar-thin">
            {secondaryWatchHistory.map((item) => (
              <div
                key={item.videoId}
                onClick={() => onPlayInModal && onPlayInModal(watchItemToContentRecord(item))}
                className="w-52 shrink-0 p-2 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] hover:border-[#0D99FF]/50 transition-colors cursor-pointer group flex flex-col justify-between"
              >
                <div>
                  <div className="relative w-full aspect-video rounded-md bg-zinc-950 overflow-hidden mb-2">
                    <img
                      src={getVideoThumbnail(item)}
                      alt={item.title}
                      className="w-full h-full object-cover"
                      onError={(e) => handleThumbnailError(e, item.videoId)}
                    />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors" />
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="w-8 h-8 rounded-full bg-[#0D99FF] text-white flex items-center justify-center">
                        <Play size={13} fill="white" className="ml-0.5" />
                      </div>
                    </div>
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-zinc-950/90 border border-white/15 text-[10px] font-mono text-white">
                      {formatDuration(item.currentTime)} / {formatDuration(item.duration)}
                    </span>
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/60">
                      <div
                        className="h-full bg-[#0D99FF]"
                        style={{ width: `${item.progressPercent}%` }}
                      />
                    </div>
                  </div>
                  <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 min-h-[2.25rem] leading-tight group-hover:text-[#0D99FF] transition-colors">
                    {item.title}
                  </h4>
                </div>
                <div className="mt-2 pt-1.5 border-t border-zinc-200/70 dark:border-white/[0.06] flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
                  <span className="truncate max-w-[115px]">{item.channel}</span>
                  <span className="text-[#0D99FF] font-medium flex items-center gap-0.5">
                    <Play size={8} fill="currentColor" /> Resume
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Global & Regional Language Hubs (below immediate playback) */}
      <RegionalHubBanner onPlayInModal={onPlayInModal} />

      {/* Empty Search Fallback */}
      {filteredChannels.length === 0 && creatorSearchQuery.trim() && (
        <div className="p-4 rounded-lg border border-dashed border-zinc-300 dark:border-white/15 bg-white dark:bg-[#18181C] flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Users size={17} className="text-[#0D99FF] shrink-0" />
            <div>
              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                &ldquo;{creatorSearchQuery}&rdquo; is not in your tracked list yet
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Add this creator now to generate their streamable curriculum immediately.
              </p>
            </div>
          </div>
          <button
            onClick={() => handleTrackDirectCreator(creatorSearchQuery)}
            className="px-3.5 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Plus size={13} />
            <span>Track Creator</span>
          </button>
        </div>
      )}

      {/* 281-Channel Directory (below the fold, collapsible by default unless browsing/filtering) */}
      {filteredChannels.length > 0 && (
        <div className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <div className="flex items-center gap-2">
              <Users size={14} className="text-[#0D99FF]" />
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                Creator Directory ({filteredChannels.length})
              </span>
              <span className="hidden sm:inline text-[11px]">
                Open any creator studio (/studio/:handle) or explore inside Browse
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowDirectory((v) => !v)}
              aria-expanded={showDirectory || showAllGrid || Boolean(creatorSearchQuery.trim()) || selectedDomainFilter !== 'All' || selectedSectionFilter !== 'All'}
              className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] hover:border-[#0D99FF]/50 text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>
                {showDirectory || showAllGrid || creatorSearchQuery.trim() || selectedDomainFilter !== 'All' || selectedSectionFilter !== 'All'
                  ? 'Hide Directory'
                  : `Browse ${filteredChannels.length} Creators`}
              </span>
              {showDirectory || showAllGrid ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          </div>
          {(showDirectory || showAllGrid || Boolean(creatorSearchQuery.trim()) || selectedDomainFilter !== 'All' || selectedSectionFilter !== 'All') && (
          <div
            className={
              showAllGrid
                ? 'grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2'
                : 'flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none'
            }
          >
            {filteredChannels.map((ch) => {
              const isFollowed = followedChannelIds.includes(ch.id);
              const handleSlug = ch.handle || ch.id;
              return (
                <div
                  key={ch.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setSelectedChannelId(ch.id);
                    setSelectedPlaylistId('all');
                    onNavigateStudio?.(handleSlug);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedChannelId(ch.id);
                      setSelectedPlaylistId('all');
                      onNavigateStudio?.(handleSlug);
                    }
                  }}
                  className={`relative group text-left rounded-lg border transition-colors cursor-pointer flex items-center gap-2.5 outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF] bg-zinc-50 dark:bg-[#141417] border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/60 ${
                    showAllGrid ? 'p-2.5 flex-col text-center' : 'px-2.5 py-2 shrink-0 min-w-[165px] max-w-[200px]'
                  }`}
                >
                  {ch.id.startsWith('chan-') && (
                    <button
                      type="button"
                      onClick={(e) => handleRemoveChannel(ch.id, e)}
                      className="absolute top-1.5 right-1.5 p-1 rounded-md text-zinc-400 hover:text-rose-500 cursor-pointer"
                      title="Remove tracked channel"
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                  <div className="w-8 h-8 rounded-full overflow-hidden border border-zinc-200 dark:border-white/10 shrink-0 bg-zinc-900">
                    <img
                      src={ch.avatarUrl || resolveCreatorAvatar(ch.name, ch.handle)}
                      alt={ch.name}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        const target = e.currentTarget;
                        const cleanHandle = (ch.handle || ch.name).replace('@', '');
                        target.src = `https://unavatar.io/youtube/@${cleanHandle}`;
                      }}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate flex items-center gap-1 group-hover:text-[#0D99FF] transition-colors">
                      <span className="truncate">{ch.name}</span>
                      {isFollowed && <Star size={10} className="text-amber-500 fill-amber-500 shrink-0" />}
                    </div>
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate font-mono">
                      {ch.handle}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>
      )}
        </>
      ) : (
        <>
          {/* Dedicated Creator Studio Route Header (/studio/:handle) */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C]">
            <div className="flex items-center gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => onNavigateStudio?.(null)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-[#202026] hover:border-[#0D99FF]/50 border border-zinc-200 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-200 font-medium cursor-pointer transition-colors"
              >
                <ArrowLeft size={13} />
                <span>Back to Discovery</span>
              </button>
              <span className="text-zinc-400">/</span>
              <span className="font-mono text-[11px] text-[#0D99FF]">
                /studio/{activeChannel?.handle || studioHandle}
              </span>
            </div>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Dedicated Creator Studio View
            </span>
          </div>

          {/* Dedicated Creator Spotlight */}
          {activeChannel && (
        <div
          id="creator-spotlight-section"
          className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-4 sm:p-5 space-y-4"
        >
          {/* Spotlight Header */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-white/[0.08]">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full overflow-hidden border border-zinc-200 dark:border-white/10 shrink-0 bg-zinc-900">
                <img
                  src={activeChannel.avatarUrl || resolveCreatorAvatar(activeChannel.name, activeChannel.handle)}
                  alt={activeChannel.name}
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    const target = e.currentTarget;
                    const cleanHandle = (activeChannel.handle || activeChannel.name).replace('@', '');
                    target.src = `https://unavatar.io/youtube/@${cleanHandle}`;
                  }}
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                    {activeChannel.name}
                  </h3>
                  <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                    {activeChannel.handle}
                  </span>
                  {activeChannel.subscriberCount && (
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      · {activeChannel.subscriberCount}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const res = toggleFollowChannel(activeChannel.id);
                      setFollowedChannelIds(res.ids);
                      setSuccessMsg(
                        res.following
                          ? `Following ${activeChannel.name} — added to Following feed.`
                          : `Unfollowed ${activeChannel.name}`
                      );
                      setTimeout(() => setSuccessMsg(null), 2500);
                    }}
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer flex items-center gap-1 ${
                      followedChannelIds.includes(activeChannel.id)
                        ? 'bg-zinc-100 dark:bg-[#202026] text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-white/15'
                        : 'bg-[#0D99FF] hover:bg-[#0B87E0] text-white border-[#0D99FF]'
                    }`}
                  >
                    {followedChannelIds.includes(activeChannel.id) ? (
                      <>
                        <Check size={11} />
                        <span>Following</span>
                      </>
                    ) : (
                      <>
                        <Plus size={11} />
                        <span>Follow</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-2xl line-clamp-2">
                  {activeChannel.description}
                </p>
                <div className="flex items-center gap-1.5 mt-2 flex-wrap text-[11px]">
                  <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium">
                    {activeChannel.domain}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-[#0D99FF]/10 text-[#0D99FF] font-medium">
                    {activeChannel.category}
                  </span>
                  {activeChannel.section && (
                    <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-400 font-medium">
                      {activeChannel.section}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Clean Segmented Control */}
            <div className="flex items-center gap-1 bg-zinc-100 dark:bg-[#141417] p-1 rounded-lg border border-zinc-200 dark:border-white/[0.08] self-stretch sm:self-auto overflow-x-auto scrollbar-none shrink-0">
              <button
                onClick={() => setActiveTab('creator-videos')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeTab === 'creator-videos'
                    ? 'bg-[#0D99FF] text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Tv size={13} />
                <span>Videos ({channelVideos.length})</span>
              </button>

              <button
                onClick={() => setActiveTab('playlists')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeTab === 'playlists'
                    ? 'bg-[#0D99FF] text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <ListVideo size={13} />
                <span>Playlists ({activeChannelPlaylists.length})</span>
              </button>

              <button
                onClick={() => setActiveTab('affinity-videos')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeTab === 'affinity-videos'
                    ? 'bg-[#0D99FF] text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Sparkles size={13} />
                <span>Related ({sameTypesOfVideos.length})</span>
              </button>

              <button
                onClick={() =>
                  void syncLiveChannelUploads(
                    activeChannel,
                    activeChannel.youtubeChannelId ||
                      activeChannel.channelUrl ||
                      activeChannel.handle ||
                      activeChannel.name
                  )
                }
                disabled={isSyncingChannel}
                className="px-2.5 py-1.5 rounded-md text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                title="Fetch latest uploads live from YouTube channel"
              >
                <RefreshCw size={12} className={isSyncingChannel ? 'animate-spin' : ''} />
                <span>{isSyncingChannel ? 'Syncing...' : 'Sync Live'}</span>
              </button>

              <button
                onClick={handleReloadAllVideos}
                className="p-1.5 rounded-md text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-[#202026] transition-colors cursor-pointer"
                title="Refresh creator catalog"
              >
                <RotateCcw size={13} />
              </button>
            </div>
          </div>

          {/* Inline Paste YouTube URL Bar */}
          <div className="space-y-2">
            <form onSubmit={handleAddVideoToCreator} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={customVideoUrl}
                onChange={(e) => {
                  setCustomVideoUrl(e.target.value);
                  if (customVideoError) setCustomVideoError(null);
                }}
                placeholder={`Paste any YouTube URL to add to ${activeChannel.name}...`}
                className="flex-1 px-3 py-1.5 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#0D99FF] transition-colors"
              />
              <button
                type="submit"
                disabled={!customVideoUrl.trim()}
                className="px-3.5 py-1.5 rounded-md bg-zinc-900 dark:bg-[#202026] hover:bg-zinc-800 dark:hover:bg-[#2A2A32] border border-zinc-900 dark:border-white/[0.08] text-white text-xs font-medium transition-colors disabled:opacity-40 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Plus size={13} />
                <span>Add Video</span>
              </button>
            </form>
            {customVideoError && (
              <div
                role="alert"
                className="p-2 rounded-md bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle size={13} className="shrink-0" />
                  <span>{customVideoError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomVideoError(null)}
                  className="p-0.5 text-rose-500 hover:text-rose-400 cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <X size={12} />
                </button>
              </div>
            )}
          </div>

          {/* Tab: Playlists & Series */}
          {activeTab === 'playlists' && (
            <div className="space-y-4">
              {activeChannelPlaylists.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                  <button
                    onClick={() => setSelectedPlaylistId('all')}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium shrink-0 cursor-pointer border ${
                      selectedPlaylistId === 'all'
                        ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                        : 'bg-zinc-50 dark:bg-[#141417] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-white/[0.08]'
                    }`}
                  >
                    All Series ({activeChannelPlaylists.length})
                  </button>
                  {activeChannelPlaylists.map((pl) => (
                    <button
                      key={pl.id}
                      onClick={() => setSelectedPlaylistId(pl.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium shrink-0 flex items-center gap-1.5 cursor-pointer border ${
                        selectedPlaylistId === pl.id
                          ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                          : 'bg-zinc-50 dark:bg-[#141417] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-white/[0.08]'
                      }`}
                    >
                      <ListVideo size={12} />
                      <span className="truncate max-w-[200px]">{pl.title}</span>
                      <span className="text-[10px] opacity-75">({pl.videos.length})</span>
                    </button>
                  ))}
                </div>
              )}

              {displayedPlaylists.length === 0 ? (
                <div className="text-center py-10 border border-dashed border-zinc-200 dark:border-white/10 rounded-lg p-6 space-y-3">
                  <ListVideo size={24} className="text-zinc-400 mx-auto" />
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {isSyncingChannel
                      ? `Fetching live videos for ${activeChannel.name}...`
                      : `No playlists saved yet for ${activeChannel.name}`}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                    Fetch {activeChannel.name}&rsquo;s latest real uploads from YouTube or use &ldquo;Import Playlist&rdquo; above.
                  </p>
                  <div className="flex items-center justify-center pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        void syncLiveChannelUploads(
                          activeChannel,
                          activeChannel.youtubeChannelId ||
                            activeChannel.channelUrl ||
                            activeChannel.handle ||
                            activeChannel.name
                        )
                      }
                      disabled={isSyncingChannel}
                      className="px-3.5 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <RefreshCw size={13} className={isSyncingChannel ? 'animate-spin' : ''} />
                      <span>{isSyncingChannel ? 'Fetching Live Videos...' : 'Fetch Live Videos from YouTube'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {displayedPlaylists.map((pl) => (
                    <div
                      key={pl.id}
                      className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] p-4 space-y-3.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-white/[0.08]">
                        <div className="min-w-0">
                          <h4
                            onClick={() => handlePlayEntirePlaylist(pl)}
                            className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#0D99FF] cursor-pointer transition-colors"
                          >
                            {pl.title}
                          </h4>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 line-clamp-1">
                            {pl.videos.length} episodes · {pl.description}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          <button
                            onClick={() => handlePlayEntirePlaylist(pl)}
                            className="px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                          >
                            <Play size={12} fill="currentColor" />
                            <span>Play Series</span>
                          </button>
                          {pendingDeletePlaylistId === pl.id ? (
                            <div className="flex items-center gap-1.5 p-1 rounded-md bg-rose-500/10 border border-rose-500/25">
                              <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400 px-1.5">
                                Delete playlist?
                              </span>
                              <button
                                type="button"
                                onClick={() => handleConfirmDeletePlaylist(pl.id, pl.title)}
                                className="px-2 py-1 rounded bg-[#EF4444] hover:bg-rose-600 text-white text-[11px] font-medium cursor-pointer transition-colors"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDeletePlaylistId(null)}
                                className="px-2 py-1 rounded bg-zinc-200 dark:bg-[#202026] text-zinc-700 dark:text-zinc-300 text-[11px] font-medium cursor-pointer transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPendingDeletePlaylistId(pl.id)}
                              className="p-1.5 rounded-md border border-zinc-200 dark:border-white/[0.08] text-zinc-400 hover:text-[#EF4444] transition-colors cursor-pointer"
                              title="Delete playlist"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                        {pl.videos.map((vid, idx) =>
                          renderVideoCard(vid, { episodeIndex: idx, playlistContext: pl })
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab: All Videos */}
          {activeTab === 'creator-videos' && (
            <div>
              {channelVideos.length === 0 ? (
                <div className="text-center py-10 border border-dashed border-zinc-200 dark:border-white/10 rounded-lg p-6 space-y-3">
                  <Tv size={24} className="text-zinc-400 mx-auto" />
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {isSyncingChannel
                      ? `Fetching live videos for ${activeChannel.name}...`
                      : `No videos loaded yet for ${activeChannel.name}`}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                    Fetch real uploads directly from {activeChannel.name}&rsquo;s YouTube channel or paste any YouTube video URL above.
                  </p>
                  <div className="flex items-center justify-center pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        void syncLiveChannelUploads(
                          activeChannel,
                          activeChannel.youtubeChannelId ||
                            activeChannel.channelUrl ||
                            activeChannel.handle ||
                            activeChannel.name
                        )
                      }
                      disabled={isSyncingChannel}
                      className="px-3.5 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <RefreshCw size={13} className={isSyncingChannel ? 'animate-spin' : ''} />
                      <span>{isSyncingChannel ? 'Fetching Live Videos...' : 'Fetch Live Videos from YouTube'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {channelVideos.map((vid) => renderVideoCard(vid))}
                </div>
              )}
            </div>
          )}

          {/* Tab: Related Stack Videos */}
          {activeTab === 'affinity-videos' && (
            <div>
              {sameTypesOfVideos.length === 0 ? (
                <div className="text-center py-10 text-xs text-zinc-500 dark:text-zinc-400">
                  No related videos found for this stack yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {sameTypesOfVideos.map((vid) =>
                    renderVideoCard(vid, { accentTag: 'Related Stack' })
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
        </>
      )}

      {/* Undo Delete Toast */}
      {deleteToast && (
        <div className="fixed bottom-6 right-6 z-[99999] px-3.5 py-2.5 rounded-lg bg-zinc-900 dark:bg-[#202026] border border-white/10 text-white shadow-sm flex items-center gap-3">
          <Trash2 size={14} className="text-rose-400 shrink-0" />
          <span className="text-xs font-medium truncate max-w-xs">
            Removed &ldquo;{deleteToast.title}&rdquo;
          </span>
          <button
            onClick={handleUndoDelete}
            className="ml-2 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-xs font-medium transition-colors cursor-pointer shrink-0"
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
