import { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Filter,
  X,
  Play,
  Globe,
  Zap,
  Loader2,
  Sparkles,
  Trash2,
  RotateCcw,
  ListPlus,
  Check,
  FileText,
  Share2,
  Radio,
  Bookmark,
  Map as MapIcon,
  Layers,
} from 'lucide-react';
import { ContentRecord, DateFilterState } from '../types';
import { DOMAINS, getCategoriesByDomain } from '../taxonomy';
import { DateFilterBar } from './DateFilterBar';
import { isWithinDateFilter } from '../recommendationEngine';
import {
  DEVELOPER_ROLE_TRACKS,
  DeveloperRoleTrack,
  formatRelativeUploadAge,
  isLiveYouTubeUpload,
  matchesDeveloperRoleTrack,
} from '../utils/roleTracks';
import {
  extractYouTubeVideoId,
  searchUniversalYouTube,
  fetchYouTubeOEmbed,
  generateIntelligentFallbackCards,
} from '../universalYouTubeSearch';
import { getWatchProgress, formatDuration } from '../utils/watchHistory';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';
import { getAllNotes } from '../utils/devNotes';
import { addToStudyQueue, getStudyQueue, STUDY_QUEUE_UPDATED_EVENT } from '../utils/studyQueue';
import { shareVideoWithNativeOrCopy } from '../utils/shareLink';
import { getWatchLaterIds, toggleWatchLaterId, HABIT_UPDATED_EVENT } from '../utils/habitTracker';
import { quickAddVideoToRoadmap } from '../utils/roadmapStorage';
import { generateFlashcardsForVideo } from '../utils/flashcardGenerator';
import { DEFAULT_CURATED_CHANNELS } from './curatedChannels';

interface ContentBrowserProps {
  records: ContentRecord[];
  onPlayInModal?: (record: ContentRecord) => void;
  onDeleteRecord?: (id: string) => void;
  onRestoreRecord?: (id: string) => void;
  isSyncingLiveChannels?: boolean;
  liveUploadsCount?: number;
  channelsTrackedCount?: number;
  lastLiveSyncAt?: number | null;
  onRefreshLiveChannels?: () => void;
}

const PAGE_SIZE = 24;

const COMMON_ALIASES: Record<string, string[]> = {
  '100s': ['100', 'seconds', '100s', '100 seconds'],
  '100seconds': ['100', 'seconds', '100s', '100 seconds'],
  'k8s': ['kubernetes', 'k8s', 'containers'],
  'docker': ['docker', 'containers', 'containerization'],
  'py': ['python', 'py'],
  'python': ['python', 'py'],
  'js': ['javascript', 'js'],
  'ts': ['typescript', 'ts'],
  'ml': ['machine learning', 'ml', 'deep learning'],
  'ai': ['artificial intelligence', 'generative ai', 'llm', 'ai', 'karpathy'],
  'react': ['react', 'react 19', 'reactjs'],
  'db': ['database', 'sql', 'postgres', 'mongodb'],
};

export function ContentBrowser({
  records,
  onPlayInModal,
  onDeleteRecord,
  onRestoreRecord,
  isSyncingLiveChannels = false,
  liveUploadsCount = 0,
  channelsTrackedCount = DEFAULT_CURATED_CHANNELS.length,
  lastLiveSyncAt = null,
  onRefreshLiveChannels,
}: ContentBrowserProps) {
  const [search, setSearch] = useState('');
  const [selectedDomain, setSelectedDomain] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedChannel, setSelectedChannel] = useState<string>('');
  const [selectedDuration, setSelectedDuration] = useState<string>('');
  const [selectedStudyStatus, setSelectedStudyStatus] = useState<'all' | 'in_progress' | 'completed' | 'has_notes'>('all');
  const [liveFeedMode, setLiveFeedMode] = useState<'all' | 'youtube-live' | 'youtube-today'>('all');
  const [roleTrack, setRoleTrack] = useState<DeveloperRoleTrack>('all');
  const [showFilters, setShowFilters] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [dateFilter, setDateFilter] = useState<DateFilterState>({
    preset: 'all',
    recencyWeight: 0.5,
  });
  const [statusVersion, setStatusVersion] = useState(0);
  const [queuedVideoIds, setQueuedVideoIds] = useState<Set<string>>(
    () => new Set(getStudyQueue().items.map((it) => it.videoId))
  );
  const [copiedVideoId, setCopiedVideoId] = useState<string | null>(null);

  useEffect(() => {
    const bumpStatus = () => setStatusVersion((v) => v + 1);
    const syncQueue = () => setQueuedVideoIds(new Set(getStudyQueue().items.map((it) => it.videoId)));
    window.addEventListener('devtube-notes-updated', bumpStatus);
    window.addEventListener('devtube-watch-history-updated', bumpStatus);
    window.addEventListener(STUDY_QUEUE_UPDATED_EVENT, syncQueue);
    return () => {
      window.removeEventListener('devtube-notes-updated', bumpStatus);
      window.removeEventListener('devtube-watch-history-updated', bumpStatus);
      window.removeEventListener(STUDY_QUEUE_UPDATED_EVENT, syncQueue);
    };
  }, []);

  const notesMap = useMemo(() => getAllNotes(), [statusVersion]);

  // Deleted Videos State
  const [deletedIds, setDeletedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('deleted-video-ids');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [deleteToast, setDeleteToast] = useState<{ id: string; title: string } | null>(null);

  const deletedSet = useMemo(() => new Set(deletedIds), [deletedIds]);

  const handleDeleteVideo = (id: string, title: string) => {
    setDeletedIds((prev) => {
      const updated = prev.includes(id) ? prev : [...prev, id];
      try {
        localStorage.setItem('deleted-video-ids', JSON.stringify(updated));
      } catch (e) {
        console.warn('Could not save deleted ids', e);
      }
      return updated;
    });

    if (onDeleteRecord) {
      onDeleteRecord(id);
    }

    setDeleteToast({ id, title });
    setTimeout(() => {
      setDeleteToast((cur) => (cur?.id === id ? null : cur));
    }, 5000);
  };

  const handleUndoDelete = () => {
    if (!deleteToast) return;
    const targetId = deleteToast.id;
    setDeletedIds((prev) => {
      const updated = prev.filter((x) => x !== targetId);
      try {
        localStorage.setItem('deleted-video-ids', JSON.stringify(updated));
      } catch (e) {
        console.warn('Could not restore id', e);
      }
      return updated;
    });

    if (onRestoreRecord) {
      onRestoreRecord(targetId);
    }
    setDeleteToast(null);
  };

  // Live YouTube Universal Search State
  const [isSearchingLive, setIsSearchingLive] = useState(false);
  const [liveYouTubeRecords, setLiveYouTubeRecords] = useState<ContentRecord[]>([]);
  const [watchLaterIds, setWatchLaterIds] = useState<Set<string>>(() => new Set(getWatchLaterIds()));
  const [roadmapAddedIds, setRoadmapAddedIds] = useState<Set<string>>(new Set());
  const [cardsAddedMap, setCardsAddedMap] = useState<Record<string, number>>({});
  const [generatingCardsForId, setGeneratingCardsForId] = useState<string | null>(null);

  useEffect(() => {
    const syncHabit = () => setWatchLaterIds(new Set(getWatchLaterIds()));
    window.addEventListener(HABIT_UPDATED_EVENT, syncHabit);
    return () => window.removeEventListener(HABIT_UPDATED_EVENT, syncHabit);
  }, []);
  const [detectedDirectVideo, setDetectedDirectVideo] = useState<{
    id: string;
    title: string;
    channel: string;
  } | null>(null);

  // Combine local catalog records with any live fetched YouTube records, excluding deleted
  const allRecords = useMemo(() => {
    return [...liveYouTubeRecords, ...records].filter(
      (r) => !deletedSet.has(r.id) && !deletedSet.has(r.videoId)
    );
  }, [liveYouTubeRecords, records, deletedSet]);

  const channels = useMemo(() => {
    return Array.from(new Set(allRecords.map((r) => r.channel))).sort();
  }, [allRecords]);

  // Instant Direct YouTube URL / Video ID detector
  const handleSearchChange = async (val: string) => {
    setSearch(val);

    const directId = extractYouTubeVideoId(val);
    if (directId) {
      setDetectedDirectVideo({
        id: directId,
        title: directId === 'JuyaVlK-kGQ' ? 'Build Your Own SSO & Auth Architecture' : `YouTube Video (${directId})`,
        channel: directId === 'JuyaVlK-kGQ' ? 'Piyush Garg' : 'YouTube Creator',
      });

      const meta = await fetchYouTubeOEmbed(directId);
      if (meta) {
        setDetectedDirectVideo({
          id: directId,
          title: meta.title,
          channel: meta.author,
        });
      }
    } else {
      setDetectedDirectVideo(null);
    }
  };

  // Perform Live YouTube Search across all of YouTube
  const handleLiveYouTubeSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery || search).trim();
    if (!q) return;

    setIsSearchingLive(true);
    try {
      const results = await searchUniversalYouTube(q);
      if (results.length > 0) {
        setLiveYouTubeRecords((prev) => {
          const existingIds = new Set(prev.map((r) => r.videoId));
          const newItems = results.filter((r) => !existingIds.has(r.videoId));
          return [...newItems, ...prev];
        });
      }
    } catch (err) {
      console.warn('Live YouTube Search error:', err);
    } finally {
      setIsSearchingLive(false);
    }
  };

  const handlePlayDirectVideo = () => {
    if (!detectedDirectVideo) return;
    const directRecord: ContentRecord = {
      id: `direct-${detectedDirectVideo.id}-${Date.now()}`,
      videoId: detectedDirectVideo.id,
      url: `https://www.youtube.com/watch?v=${detectedDirectVideo.id}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${detectedDirectVideo.id}/hqdefault.jpg`,
      title: detectedDirectVideo.title,
      channel: detectedDirectVideo.channel,
      domain: 'Universal YouTube',
      category: 'Direct URL Search',
      subcategoryId: 1,
      timestamp: Date.now(),
      source: 'search',
      duration: 0,
      viewCount: 150000,
      likes: 8000,
      tags: ['youtube', 'custom-video'],
    };

    if (onPlayInModal) {
      onPlayInModal(directRecord);
    }
  };

  // Intelligent ranked fuzzy search across all 57 categories, channels, and domains
  const filtered = useMemo(() => {
    const cleanSearch = search.trim().toLowerCase();
    const searchTerms = cleanSearch ? cleanSearch.split(/\s+/).filter(Boolean) : [];
    const directSearchId = cleanSearch ? extractYouTubeVideoId(cleanSearch) : null;

    const matchesDurationFilter = (duration?: number): boolean => {
      if (!selectedDuration) return true;
      const dur = typeof duration === 'number' ? duration : 0;
      if (selectedDuration === 'short') return dur > 0 && dur <= 300;
      if (selectedDuration === 'medium') return dur > 300 && dur <= 1200;
      if (selectedDuration === 'long') return dur > 1200;
      return true;
    };

    const matchesStudyStatus = (videoId: string): boolean => {
      if (selectedStudyStatus === 'all') return true;
      if (selectedStudyStatus === 'has_notes') {
        const doc = notesMap[videoId];
        return Boolean(
          doc && ((doc.content && doc.content.trim().length > 0) || (doc.bookmarks && doc.bookmarks.length > 0))
        );
      }
      const wp = getWatchProgress(videoId);
      if (selectedStudyStatus === 'in_progress') {
        return Boolean(wp && !wp.completed && (wp.currentTime > 0 || wp.progressPercent > 0));
      }
      if (selectedStudyStatus === 'completed') {
        return Boolean(wp && wp.completed);
      }
      return true;
    };

    const nowMs = Date.now();
    const matchesLiveFeed = (r: ContentRecord): boolean => {
      if (liveFeedMode === 'all') return true;
      if (!isLiveYouTubeUpload(r)) return false;
      if (liveFeedMode === 'youtube-today') {
        return typeof r.timestamp === 'number' && nowMs - r.timestamp <= 24 * 3600 * 1000;
      }
      return true;
    };

    // Base pass: filter out deleted items
    const nonDeleted = allRecords.filter(
      (r) => !deletedSet.has(r.id) && !deletedSet.has(r.videoId)
    );

    // If no search query, apply standard filters
    if (!cleanSearch) {
      const matched = nonDeleted.filter((r) => {
        const matchesDomain = !selectedDomain || r.domain === selectedDomain;
        const matchesCategory = !selectedCategory || r.category === selectedCategory;
        const matchesChannel = !selectedChannel || r.channel === selectedChannel;
        const matchesDate = isWithinDateFilter(r.timestamp, dateFilter);
        return (
          matchesDomain &&
          matchesCategory &&
          matchesChannel &&
          matchesDurationFilter(r.duration) &&
          matchesStudyStatus(r.videoId) &&
          matchesLiveFeed(r) &&
          matchesDeveloperRoleTrack(r, roleTrack) &&
          matchesDate
        );
      });
      if (liveFeedMode !== 'all') {
        return [...matched].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      }
      return matched;
    }

    // Direct YouTube Video ID or URL
    if (directSearchId) {
      const match = nonDeleted.find(
        (r) => r.videoId.toLowerCase() === directSearchId.toLowerCase()
      );
      if (match) return [match];
    }

    // Ranked scoring for query search
    const scored: { record: ContentRecord; score: number }[] = [];

    for (const r of nonDeleted) {
      const titleLower = r.title.toLowerCase();
      const chanLower = r.channel.toLowerCase();
      const domLower = (r.domain || '').toLowerCase();
      const catLower = (r.category || '').toLowerCase();
      const tagsJoined = (r.tags || []).join(' ').toLowerCase();
      const fullText = `${titleLower} ${chanLower} ${domLower} ${catLower} ${tagsJoined} ${r.videoId.toLowerCase()}`;

      let score = 0;

      // 1. Full exact substring
      if (fullText.includes(cleanSearch)) {
        score += 200;
        if (titleLower.includes(cleanSearch)) score += 80;
        if (chanLower.includes(cleanSearch)) score += 60;
      }

      // 2. Multi-word phrase matching with alias coverage
      let matchedTermsCount = 0;
      for (const term of searchTerms) {
        const termAliases = COMMON_ALIASES[term] || [term];
        const termMatches = termAliases.some((alias) => fullText.includes(alias));
        if (termMatches) {
          matchedTermsCount++;
          if (termAliases.some((alias) => titleLower.includes(alias))) score += 30;
          if (termAliases.some((alias) => chanLower.includes(alias))) score += 30;
        }
      }

      if (searchTerms.length > 0) {
        const matchRatio = matchedTermsCount / searchTerms.length;
        if (matchedTermsCount === searchTerms.length) {
          // Every word matched!
          score += 160;
        } else if (matchRatio >= 0.5) {
          // At least half of terms matched
          score += matchRatio * 90;
        } else if (matchedTermsCount > 0) {
          score += matchedTermsCount * 25;
        }
      }

      // 3. Optional dropdown & pill filtering
      let passesDropdowns = true;
      if (selectedDomain && r.domain !== selectedDomain) passesDropdowns = false;
      if (selectedCategory && r.category !== selectedCategory) passesDropdowns = false;
      if (selectedChannel && r.channel !== selectedChannel) passesDropdowns = false;
      if (!matchesDurationFilter(r.duration)) passesDropdowns = false;
      if (!matchesStudyStatus(r.videoId)) passesDropdowns = false;
      if (!matchesLiveFeed(r)) passesDropdowns = false;
      if (!matchesDeveloperRoleTrack(r, roleTrack)) passesDropdowns = false;

      if (score > 0 && passesDropdowns) {
        scored.push({ record: r, score });
      }
    }

    // If dropdowns filtered out everything (and no explicit study status filter), fallback without dropdown restrictions
    if (
      scored.length === 0 &&
      selectedStudyStatus === 'all' &&
      (selectedDomain || selectedCategory || selectedChannel || selectedDuration)
    ) {
      for (const r of nonDeleted) {
        const titleLower = r.title.toLowerCase();
        const chanLower = r.channel.toLowerCase();
        const tagsJoined = (r.tags || []).join(' ').toLowerCase();
        const fullText = `${titleLower} ${chanLower} ${(r.domain || '').toLowerCase()} ${(r.category || '').toLowerCase()} ${tagsJoined}`;

        let score = 0;
        if (fullText.includes(cleanSearch)) score += 120;
        for (const term of searchTerms) {
          if (fullText.includes(term)) score += 30;
        }
        if (score > 0) {
          scored.push({ record: r, score });
        }
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.map((s) => s.record);
  }, [
    allRecords,
    search,
    selectedDomain,
    selectedCategory,
    selectedChannel,
    selectedDuration,
    selectedStudyStatus,
    notesMap,
    statusVersion,
    dateFilter,
    deletedSet,
    liveFeedMode,
    roleTrack,
  ]);

  // Fallback intelligent cards when local filtered list is empty
  const fallbackCards = useMemo(() => {
    if (filtered.length > 0 || !search.trim() || selectedStudyStatus !== 'all' || selectedDuration) return [];
    return generateIntelligentFallbackCards(search).filter(
      (r) => !deletedSet.has(r.id) && !deletedSet.has(r.videoId)
    );
  }, [filtered.length, search, deletedSet, selectedStudyStatus, selectedDuration]);

  const displayRecords = filtered.length > 0 ? filtered : fallbackCards;

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [search, selectedDomain, selectedCategory, selectedChannel, selectedDuration, selectedStudyStatus, dateFilter, liveFeedMode, roleTrack]);

  const liveCounts = useMemo(() => {
    const nowMs = Date.now();
    let totalLive = 0;
    let todayLive = 0;
    for (const r of allRecords) {
      if (isLiveYouTubeUpload(r)) {
        totalLive++;
        if (typeof r.timestamp === 'number' && nowMs - r.timestamp <= 24 * 3600 * 1000) {
          todayLive++;
        }
      }
    }
    return { totalLive, todayLive };
  }, [allRecords]);

  const visibleRecords = useMemo(
    () => displayRecords.slice(0, visibleCount),
    [displayRecords, visibleCount]
  );
  const remainingCount = Math.max(0, displayRecords.length - visibleRecords.length);
  const nextBatchCount = Math.min(PAGE_SIZE, remainingCount);

  const clearFilters = () => {
    setSearch('');
    setSelectedDomain('');
    setSelectedCategory('');
    setSelectedChannel('');
    setSelectedDuration('');
    setSelectedStudyStatus('all');
    setLiveFeedMode('all');
    setRoleTrack('all');
    setDetectedDirectVideo(null);
    setDateFilter({ preset: 'all', recencyWeight: 0.5 });
  };

  const hasActiveFilters =
    Boolean(search) ||
    Boolean(selectedDomain) ||
    Boolean(selectedCategory) ||
    Boolean(selectedChannel) ||
    Boolean(selectedDuration) ||
    selectedStudyStatus !== 'all' ||
    liveFeedMode !== 'all' ||
    roleTrack !== 'all' ||
    dateFilter.preset !== 'all';

  const quickSearchPills = [
    'Docker in 100s',
    'Python Full Course',
    'React 19',
    'Kubernetes Nana',
    'Rust Programming',
    'Andrej Karpathy LLM',
    'Linear Algebra 3Blue1Brown',
    'Quantum Computing',
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Title & Introduction */}
      <div>
        <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
          <span>Developer Content Browser</span>
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
          Browse and filter {allRecords.length} videos across 8 domains and 57 software development categories.
        </p>
      </div>

      {/* Date & Recency Filter Bar */}
      <DateFilterBar filter={dateFilter} onChange={setDateFilter} />

      {/* Real-Time YouTube Today & Developer Role Track Strip */}
      <div className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLiveFeedMode('all')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                liveFeedMode === 'all'
                  ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                  : 'bg-zinc-50 dark:bg-[#141417] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
              }`}
            >
              All Videos ({allRecords.length})
            </button>
            <button
              type="button"
              onClick={() => setLiveFeedMode('youtube-today')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                liveFeedMode === 'youtube-today'
                  ? 'bg-[#10B981] text-white border-[#10B981]'
                  : 'bg-zinc-50 dark:bg-[#141417] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-[#10B981]/60'
              }`}
              title="Only real-time YouTube uploads published in the last 24 hours"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${liveFeedMode === 'youtube-today' ? 'bg-white' : 'bg-[#10B981]'}`} />
              <span>Today from YouTube ({liveCounts.todayLive})</span>
            </button>
            <button
              type="button"
              onClick={() => setLiveFeedMode('youtube-live')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                liveFeedMode === 'youtube-live'
                  ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                  : 'bg-zinc-50 dark:bg-[#141417] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
              }`}
              title="All real-time videos fetched directly from YouTube RSS across tracked channels"
            >
              <Radio size={12} />
              <span>Real-Time YouTube Feed ({liveCounts.totalLive})</span>
            </button>
          </div>

          {onRefreshLiveChannels && (
            <button
              type="button"
              onClick={onRefreshLiveChannels}
              disabled={isSyncingLiveChannels}
              className="px-2.5 py-1 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] hover:border-[#0D99FF]/50 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RotateCcw size={12} className={isSyncingLiveChannels ? 'animate-spin text-[#0D99FF]' : 'text-[#0D99FF]'} />
              <span>
                {isSyncingLiveChannels
                  ? `Syncing ${channelsTrackedCount}+ Channels...`
                  : `Sync All ${channelsTrackedCount}+ Channels`}
              </span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-zinc-200/70 dark:border-white/[0.06]">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mr-1">
            Role Track:
          </span>
          {DEVELOPER_ROLE_TRACKS.map((track) => {
            const active = roleTrack === track.id;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => setRoleTrack(track.id)}
                title={track.description}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0D99FF]/15 text-[#0D99FF] border-[#0D99FF]/40'
                    : 'bg-zinc-50 dark:bg-[#141417] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20'
                }`}
              >
                {track.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Direct Video Detected Banner */}
      {detectedDirectVideo && (
        <div className="p-3.5 rounded-lg bg-white dark:bg-[#18181C] border border-[#10B981]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative w-20 h-14 rounded-md overflow-hidden bg-black shrink-0 border border-zinc-200 dark:border-white/[0.08]">
              <img
                src={getVideoThumbnail(detectedDirectVideo.id)}
                alt={detectedDirectVideo.title}
                className="w-full h-full object-cover"
                onError={(e) => handleThumbnailError(e, detectedDirectVideo.id)}
              />
              <span className="absolute top-1 left-1 px-1.5 py-0.2 rounded bg-[#10B981] text-[8px] font-medium text-white uppercase">
                Ad-Free
              </span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 mb-1">
                <span className="px-2 py-0.5 rounded-md bg-[#10B981]/10 text-[#10B981] text-[10px] font-medium border border-[#10B981]/25 flex items-center gap-1">
                  <Sparkles size={10} />
                  Direct YouTube Link Detected
                </span>
                <span className="text-[10px] text-zinc-500 dark:text-zinc-400 font-mono">ID: {detectedDirectVideo.id}</span>
              </div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">{detectedDirectVideo.title}</h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{detectedDirectVideo.channel}</p>
            </div>
          </div>

          <button
            onClick={handlePlayDirectVideo}
            className="px-4 py-2 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white font-medium text-xs flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
          >
            <Play size={13} fill="white" />
            <span>Play Ad-Free in Portal</span>
          </button>
        </div>
      )}

      {/* Universal Search Bar & Controls */}
      <div className="space-y-2.5">
        <div className="flex gap-2 sm:gap-2.5">
          <div className="flex-1 relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 dark:text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => handleSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (detectedDirectVideo) {
                    handlePlayDirectVideo();
                  } else {
                    handleLiveYouTubeSearch();
                  }
                }
              }}
              placeholder="Search across 57 categories, domains, titles, or paste YouTube link..."
              className="w-full h-9 pl-9 pr-32 sm:pr-44 rounded-md bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-white/[0.08] text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-[#0D99FF] transition-colors placeholder:text-zinc-400 dark:placeholder:text-zinc-500"
            />

            {/* Action buttons inside search input */}
            <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {search.trim() && (
                <button
                  onClick={() => {
                    setSearch('');
                    setDetectedDirectVideo(null);
                  }}
                  className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#202026] transition-colors cursor-pointer"
                  title="Clear search"
                >
                  <X size={13} />
                </button>
              )}

              {search.trim() && (
                <button
                  onClick={() => handleLiveYouTubeSearch()}
                  disabled={isSearchingLive}
                  className="px-2.5 py-1 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] disabled:opacity-50 text-white text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                  title="Search entire YouTube library for this query"
                >
                  {isSearchingLive ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <Globe size={12} />
                  )}
                  <span className="hidden sm:inline">Search YouTube</span>
                </button>
              )}
            </div>
          </div>

          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`h-9 px-3 rounded-md border flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
              showFilters || hasActiveFilters
                ? 'bg-[#0D99FF]/10 border-[#0D99FF]/50 text-[#0D99FF]'
                : 'bg-white dark:bg-[#18181C] border-zinc-200 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-[#202026]'
            }`}
          >
            <Filter size={14} />
            <span className="hidden sm:inline">Filters</span>
            {hasActiveFilters && <span className="w-1.5 h-1.5 rounded-full bg-[#0D99FF]" />}
          </button>
        </div>

        {/* Quick Search Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-xs">
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium shrink-0 flex items-center gap-1">
            <Zap size={11} className="text-[#F59E0B]" />
            Quick:
          </span>
          {quickSearchPills.map((pill) => (
            <button
              key={pill}
              onClick={() => {
                setSearch(pill);
                handleSearchChange(pill);
              }}
              className="px-2.5 py-1 rounded-md bg-zinc-100 hover:bg-zinc-200/70 dark:bg-[#18181C] dark:hover:bg-[#202026] text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50 shrink-0 text-[11px] transition-colors font-medium cursor-pointer"
            >
              {pill}
            </button>
          ))}
        </div>

        {/* Format Duration & Study Status Segmented Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          {/* Format Duration */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Format:</span>
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08]">
              {[
                { id: '', label: 'All' },
                { id: 'short', label: 'Dev Bytes (<=5m)' },
                { id: 'long', label: 'Deep Dives (>20m)' },
              ].map((opt) => {
                const active = selectedDuration === opt.id;
                return (
                  <button
                    key={opt.id || 'all-dur'}
                    type="button"
                    onClick={() => setSelectedDuration(opt.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0D99FF] text-white'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-white dark:hover:bg-[#202026]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Study Status */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Study Status:</span>
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08]">
              {[
                { id: 'all', label: 'All' },
                { id: 'in_progress', label: 'In Progress' },
                { id: 'completed', label: 'Completed' },
                { id: 'has_notes', label: 'Has Notes' },
              ].map((opt) => {
                const active = selectedStudyStatus === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setSelectedStudyStatus(opt.id as 'all' | 'in_progress' | 'completed' | 'has_notes')
                    }
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0D99FF] text-white'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-white dark:hover:bg-[#202026]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Filters Drawer */}
      {showFilters && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 p-4 rounded-lg bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-white/[0.08]">
          {/* Domain Filter */}
          <div>
            <label className="text-xs text-zinc-500 dark:text-zinc-400 mb-1.5 block font-medium">Domain (Level 1)</label>
            <select
              value={selectedDomain}
              onChange={(e) => {
                setSelectedDomain(e.target.value);
                setSelectedCategory('');
              }}
              className="w-full px-3 py-2 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-[#0D99FF]"
            >
              <option value="">All 8 Domains</option>
              {DOMAINS.map((dom) => (
                <option key={dom.id} value={dom.name}>
                  {dom.name}
                </option>
              ))}
            </select>
          </div>

          {/* Subcategory Filter */}
          <div>
            <label className="text-xs text-zinc-500 dark:text-zinc-400 mb-1.5 block font-medium">Category (Level 2)</label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-[#0D99FF]"
            >
              <option value="">All 57 Categories</option>
              {DOMAINS.map((dom) => {
                const subcats = getCategoriesByDomain(dom.id);
                return (
                  <optgroup key={dom.id} label={dom.name}>
                    {subcats.map((cat) => (
                      <option key={cat.id} value={cat.name}>
                        #{cat.id} {cat.name}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </div>

          {/* Channel Filter */}
          <div>
            <label className="text-xs text-zinc-500 dark:text-zinc-400 mb-1.5 block font-medium">Channel</label>
            <select
              value={selectedChannel}
              onChange={(e) => setSelectedChannel(e.target.value)}
              className="w-full px-3 py-2 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-[#0D99FF]"
            >
              <option value="">All Channels</option>
              {channels.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </div>

          {/* Duration Filter */}
          <div>
            <label className="text-xs text-zinc-500 dark:text-zinc-400 mb-1.5 block font-medium">Duration</label>
            <select
              value={selectedDuration}
              onChange={(e) => setSelectedDuration(e.target.value)}
              className="w-full px-3 py-2 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-[#0D99FF]"
            >
              <option value="">Any Duration</option>
              <option value="short">Dev Bytes (&lt;= 5 min)</option>
              <option value="medium">Medium (5-20 min)</option>
              <option value="long">Deep Dives (&gt; 20 min)</option>
            </select>
          </div>

          {hasActiveFilters && (
            <div className="sm:col-span-2 md:col-span-4 flex justify-end">
              <button
                onClick={clearFilters}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-white/[0.1] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-800 dark:text-zinc-200 transition-colors font-medium cursor-pointer"
              >
                <X size={12} />
                <span>Reset All Filters</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Results Count & Real-Time Channel Feed Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        <div className="flex flex-wrap items-center gap-2">
          <p>
            Showing <span className="font-semibold text-zinc-900 dark:text-zinc-100">{filtered.length}</span> of {allRecords.length} videos
            {liveYouTubeRecords.length > 0 && (
              <span className="ml-2 text-[#10B981] font-medium">
                (+{liveYouTubeRecords.length} live YouTube results)
              </span>
            )}
          </p>
          {liveUploadsCount > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#18181C] text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" />
              <span>{liveUploadsCount} Auto-Synced Channel Uploads</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {onRefreshLiveChannels && (
            <button
              onClick={onRefreshLiveChannels}
              disabled={isSyncingLiveChannels}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] hover:border-[#0D99FF]/50 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer disabled:opacity-60"
              title={
                lastLiveSyncAt
                  ? `Last synced at ${new Date(lastLiveSyncAt).toLocaleTimeString()}`
                  : 'Fetch latest uploads from tracked YouTube channels'
              }
            >
              <RotateCcw size={12} className={isSyncingLiveChannels ? 'animate-spin text-[#0D99FF]' : 'text-[#0D99FF]'} />
              <span>{isSyncingLiveChannels ? 'Syncing Channels...' : 'Sync Live Channels'}</span>
            </button>
          )}

          {search.trim() && (
            <button
              onClick={() => handleLiveYouTubeSearch()}
              disabled={isSearchingLive}
              className="text-xs text-[#0D99FF] hover:underline font-medium flex items-center gap-1.5 cursor-pointer"
            >
              {isSearchingLive ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <Globe size={12} />
              )}
              <span>Search live YouTube for &quot;{search}&quot;</span>
            </button>
          )}
        </div>
      </div>

      {/* Content Grid */}
      {displayRecords.length === 0 ? (
        <div className="text-center py-14 border border-dashed border-zinc-300 dark:border-white/[0.12] rounded-lg bg-white dark:bg-[#18181C] p-6 space-y-4">
          <div className="w-12 h-12 rounded-lg bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] flex items-center justify-center mx-auto text-[#0D99FF]">
            <Search size={22} />
          </div>
          <div>
            <p className="text-sm text-zinc-900 dark:text-zinc-100 font-semibold">
              {search ? (
                <>No catalog matches for &quot;{search}&quot;</>
              ) : (
                <>No videos match active filters</>
              )}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-md mx-auto">
              {search
                ? 'Search the entire live YouTube database directly or reset active format/study filters.'
                : 'Reset your filters or select "All" to view the complete catalog of masterclasses and videos.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {search ? (
              <button
                onClick={() => handleLiveYouTubeSearch()}
                disabled={isSearchingLive}
                className="px-4 py-2 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer"
              >
                {isSearchingLive ? <Loader2 size={13} className="animate-spin" /> : <Globe size={13} />}
                <span>Search All of YouTube for &quot;{search}&quot;</span>
              </button>
            ) : (
              <button
                onClick={() => setDateFilter((prev) => ({ ...prev, preset: 'all' }))}
                className="px-4 py-2 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Globe size={13} />
                <span>Show All Time Videos</span>
              </button>
            )}
            <button
              onClick={clearFilters}
              className="px-4 py-2 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-white/[0.1] border border-zinc-200 dark:border-white/[0.08] text-zinc-800 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
            >
              Clear Filters
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.length === 0 && fallbackCards.length > 0 && (
            <div className="p-3.5 rounded-lg bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-white/[0.08] text-zinc-900 dark:text-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Sparkles size={15} className="text-[#0D99FF] shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Direct YouTube Matches for &ldquo;{search}&rdquo; ({fallbackCards.length} curated masterclasses)
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Instantly matched curated high-relevance video courses from YouTube.
                  </p>
                </div>
              </div>
              <button
                onClick={() => handleLiveYouTubeSearch()}
                disabled={isSearchingLive}
                className="px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {isSearchingLive ? <Loader2 size={12} className="animate-spin" /> : <Globe size={12} />}
                <span>Search Live YouTube</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleRecords.map((record) => {
              const progress = getWatchProgress(record.videoId);
              const isResumable = progress && progress.currentTime > 5 && !progress.completed;
              const isCompleted = Boolean(progress && progress.completed);
              const isWatchLater = watchLaterIds.has(record.videoId);
              const isAddedRoadmap = roadmapAddedIds.has(record.videoId);
              const noteDoc = notesMap[record.videoId];
              const hasNotes = Boolean(
                noteDoc &&
                  ((noteDoc.content && noteDoc.content.trim().length > 0) ||
                    (noteDoc.bookmarks && noteDoc.bookmarks.length > 0))
              );
              const isQueued = queuedVideoIds.has(record.videoId);
              const triggerPlay = () => {
                if (onPlayInModal) onPlayInModal(record);
              };
              const handleToggleWatchLater = (e?: React.MouseEvent) => {
                e?.stopPropagation();
                const res = toggleWatchLaterId(record.videoId);
                setWatchLaterIds(new Set(res.ids));
              };
              const handleQuickAddRoadmap = (e?: React.MouseEvent) => {
                e?.stopPropagation();
                quickAddVideoToRoadmap(record);
                setRoadmapAddedIds((prev) => new Set(prev).add(record.videoId));
              };
              const handleQuickGenerateCards = async (e?: React.MouseEvent) => {
                e?.stopPropagation();
                if (generatingCardsForId === record.videoId) return;
                setGeneratingCardsForId(record.videoId);
                try {
                  const res = await generateFlashcardsForVideo(record);
                  setCardsAddedMap((prev) => ({
                    ...prev,
                    [record.videoId]: res.addedCount || res.cards.length || 3,
                  }));
                } finally {
                  setGeneratingCardsForId((cur) => (cur === record.videoId ? null : cur));
                }
              };
              const isCardDone = cardsAddedMap[record.videoId] !== undefined;
              const isGeneratingCard = generatingCardsForId === record.videoId;

              return (
                <div
                  key={record.id}
                  className="group rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] hover:border-[#0D99FF]/50 transition-colors flex flex-col justify-between overflow-hidden"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={`Play ${record.title}`}
                    onClick={triggerPlay}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        triggerPlay();
                      } else if (e.key.toLowerCase() === 'w') {
                        e.preventDefault();
                        handleToggleWatchLater();
                      } else if (e.key.toLowerCase() === 'm') {
                        e.preventDefault();
                        handleQuickAddRoadmap();
                      }
                    }}
                    className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF] focus-visible:ring-inset rounded-t-lg"
                  >
                    {/* 16:9 Cinema Thumbnail */}
                    <div className="w-full aspect-video bg-zinc-950 overflow-hidden relative">
                      <img
                        src={getVideoThumbnail(record)}
                        alt={record.title}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => handleThumbnailError(e, record.videoId)}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors" />

                      {/* Hover Quick-Actions (Watch Later & Add to Roadmap) */}
                      <div className="absolute top-2 right-2 z-20 flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={handleToggleWatchLater}
                          aria-pressed={isWatchLater}
                          className={`p-1.5 rounded-md border backdrop-blur-sm transition-colors cursor-pointer ${
                            isWatchLater
                              ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                              : 'bg-black/75 text-white border-white/15 hover:border-[#0D99FF]'
                          }`}
                          title={isWatchLater ? 'Saved in Watch Later (W)' : 'Watch Later (W)'}
                        >
                          <Bookmark size={11} fill={isWatchLater ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          type="button"
                          onClick={handleQuickAddRoadmap}
                          className={`p-1.5 rounded-md border backdrop-blur-sm transition-colors cursor-pointer ${
                            isAddedRoadmap
                              ? 'bg-[#10B981] text-white border-[#10B981]'
                              : 'bg-black/75 text-white border-white/15 hover:border-[#0D99FF]'
                          }`}
                          title={isAddedRoadmap ? 'Added to Roadmap' : 'Add to Roadmap (M)'}
                        >
                          {isAddedRoadmap ? <Check size={11} /> : <MapIcon size={11} />}
                        </button>
                        <button
                          type="button"
                          onClick={handleQuickGenerateCards}
                          disabled={isGeneratingCard}
                          className={`px-1.5 py-1 rounded-md border backdrop-blur-sm transition-colors cursor-pointer inline-flex items-center gap-1 text-[10px] font-medium ${
                            isCardDone
                              ? 'bg-[#10B981] text-white border-[#10B981]'
                              : 'bg-black/75 text-white border-white/15 hover:border-[#0D99FF]'
                          }`}
                          title="Generate 3-5 spaced-repetition flashcards from this video"
                        >
                          {isGeneratingCard ? <Loader2 size={10} className="animate-spin" /> : <Layers size={10} />}
                          <span>{isCardDone ? '+Cards' : '+Cards'}</span>
                        </button>
                      </div>

                      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none">
                        <div className="w-9 h-9 rounded-full bg-[#0D99FF] text-white flex items-center justify-center">
                          <Play size={15} fill="white" className="ml-0.5" />
                        </div>
                      </div>

                      {isResumable ? (
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-[#0D99FF] text-[10px] font-mono font-medium text-white flex items-center gap-1">
                          <Play size={8} fill="currentColor" /> {formatDuration(progress.currentTime)}
                        </span>
                      ) : isCompleted ? (
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-zinc-950/90 border border-white/15 text-[10px] font-medium text-[#10B981] flex items-center gap-1">
                          <Check size={10} /> Completed
                        </span>
                      ) : null}

                      {hasNotes && (
                        <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-zinc-950/90 border border-white/15 text-[10px] font-medium text-zinc-100 flex items-center gap-1">
                          <FileText size={9} className="text-[#0D99FF]" /> Notes
                        </span>
                      )}

                      {record.duration && record.duration > 0 ? (
                        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-zinc-950/90 border border-white/15 text-[10px] font-mono text-white">
                          {formatDuration(record.duration)}
                        </span>
                      ) : null}

                      {/* Progress bar */}
                      {progress && progress.progressPercent > 0 && (
                        <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/60 z-10">
                          <div
                            className="h-full bg-[#0D99FF]"
                            style={{ width: `${progress.progressPercent}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="p-3.5 pb-2">
                      {/* Title */}
                      <h3
                        className="text-xs sm:text-[13px] font-semibold line-clamp-2 min-h-[2.25rem] text-zinc-900 dark:text-zinc-100 group-hover:text-[#0D99FF] transition-colors leading-snug"
                        title={record.title}
                      >
                        {record.title}
                      </h3>

                      <div className="flex items-center justify-between gap-2 mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span className="truncate font-medium hover:text-zinc-800 dark:hover:text-zinc-200">{record.channel}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isLiveYouTubeUpload(record) && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#10B981]">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                              {formatRelativeUploadAge(record.timestamp)}
                            </span>
                          )}
                          <span className="truncate text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#202026] text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-white/[0.06] max-w-[130px]">
                            {record.category}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Studio Card Footer */}
                  <div className="px-3.5 py-2 border-t border-zinc-100 dark:border-white/[0.06] flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#10B981] shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] inline-block" />
                      Ad-Free
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const res = addToStudyQueue(record);
                          setQueuedVideoIds(new Set(res.state.items.map((it) => it.videoId)));
                        }}
                        className={`min-h-[28px] px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 border transition-colors cursor-pointer ${
                          isQueued
                            ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/25'
                            : 'bg-zinc-100 dark:bg-[#202026] hover:border-[#0D99FF]/50 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08]'
                        }`}
                        title={isQueued ? 'Already in Study Queue' : 'Add to Study Queue'}
                      >
                        {isQueued ? <Check size={11} /> : <ListPlus size={11} />}
                        <span>{isQueued ? 'Queued' : '+ Queue'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const res = await shareVideoWithNativeOrCopy(record);
                          if (res === 'copied' || res === 'shared') {
                            setCopiedVideoId(record.videoId);
                            setTimeout(
                              () => setCopiedVideoId((cur) => (cur === record.videoId ? null : cur)),
                              1800
                            );
                          }
                        }}
                        className={`min-h-[28px] px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 border transition-colors cursor-pointer ${
                          copiedVideoId === record.videoId
                            ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/25'
                            : 'bg-zinc-100 dark:bg-[#202026] hover:border-[#0D99FF]/50 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08]'
                        }`}
                        title="Share ad-free DevTube link"
                      >
                        {copiedVideoId === record.videoId ? <Check size={11} /> : <Share2 size={11} />}
                        <span>{copiedVideoId === record.videoId ? 'Copied' : 'Share'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteVideo(record.id || record.videoId, record.title);
                        }}
                        className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-md text-zinc-400 hover:text-[#EF4444] hover:bg-zinc-100 dark:hover:bg-[#202026] transition-colors cursor-pointer"
                        title="Remove video"
                      >
                        <Trash2 size={12} />
                      </button>

                      {onPlayInModal && (
                        <button
                          type="button"
                          onClick={() => onPlayInModal(record)}
                          className="min-h-[28px] px-2.5 py-1 rounded-md bg-[#0D99FF]/10 hover:bg-[#0D99FF] text-[#0D99FF] hover:text-white font-medium flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Play size={10} fill="currentColor" />
                          <span>{isResumable ? 'Resume' : 'Play'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {remainingCount > 0 && (
            <div className="flex flex-col items-center gap-2 pt-3 pb-2">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Showing <span className="font-semibold text-zinc-900 dark:text-zinc-100">{visibleRecords.length}</span> of{' '}
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">{displayRecords.length}</span> videos
              </p>
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="px-4 py-2 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
              >
                Show More (+{nextBatchCount})
              </button>
            </div>
          )}
        </div>
      )}

      {/* Floating Undo Delete Toast */}
      {deleteToast && (
        <div className="fixed bottom-6 right-6 z-[99999] px-3.5 py-2.5 rounded-lg bg-zinc-900 dark:bg-[#202026] border border-white/[0.1] text-white shadow-sm flex items-center gap-3">
          <Trash2 size={14} className="text-[#EF4444] shrink-0" />
          <span className="text-xs font-medium truncate max-w-xs">
            Deleted &ldquo;{deleteToast.title}&rdquo;
          </span>
          <button
            onClick={handleUndoDelete}
            className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ml-2"
          >
            <RotateCcw size={12} />
            <span>Undo</span>
          </button>
        </div>
      )}
    </div>
  );
}
