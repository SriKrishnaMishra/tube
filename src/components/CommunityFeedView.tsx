import React, { useState, useEffect, useMemo } from 'react';
import {
  Users,
  Plus,
  Play,
  ThumbsUp,
  Code2,
  Share2,
  Check,
  Copy,
  Search,
  Globe,
  Radio,
  Sparkles,
  Terminal,
  Trophy,
  MessageSquare,
  Video,
  Layers,
  ShieldCheck,
  X,
  Send,
} from 'lucide-react';
import { ContentRecord } from '../types';
import { extractYouTubeVideoId } from '../universalYouTubeSearch';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';
import { getSocialProfile } from '../utils/socialStore';
import {
  CommunityPost,
  CommunityPostType,
  StudyRoom,
  CoWatchSyncEvent,
  COMMUNITY_FEED_UPDATED_EVENT,
  COWATCH_BROADCAST_CHANNEL,
  getCommunityPosts,
  createCommunityPost,
  upvoteCommunityPost,
  getStudyRooms,
  createStudyRoom,
  joinStudyRoom,
  leaveStudyRoom,
  syncStudyRoomPlayback,
  subscribeCoWatchSync,
  buildStudyRoomShareUrl,
} from '../utils/communityFeedStore';

interface CommunityFeedViewProps {
  records: ContentRecord[];
  onPlayInModal?: (record: ContentRecord) => void;
}

const COMMUNITY_UPVOTED_KEY = 'devtube_community_upvoted_v1';
const COMMUNITY_JOINED_ROOMS_KEY = 'devtube_community_joined_rooms_v1';

function readStoredIdSet(key: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []);
  } catch {
    return new Set();
  }
}

function writeStoredIdSet(key: string, ids: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(ids)));
  } catch {}
}

type FeedTab = 'all' | 'demos' | 'challenges' | 'rooms';
type RegionFilter = 'all' | 'india' | 'global';

const POST_TYPE_META: Record<
  CommunityPostType,
  { label: string; badgeClass: string; icon: React.ReactNode }
> = {
  demo: {
    label: 'Build-in-Public Demo',
    badgeClass:
      'bg-[#0D99FF]/10 text-[#0D99FF] border-[#0D99FF]/25',
    icon: <Video size={12} />,
  },
  architecture: {
    label: 'System Design',
    badgeClass:
      'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
    icon: <Layers size={12} />,
  },
  challenge: {
    label: 'DSA / LLM Challenge',
    badgeClass:
      'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
    icon: <Trophy size={12} />,
  },
  question: {
    label: 'Dev Q&A',
    badgeClass:
      'bg-zinc-100 dark:bg-[#202026] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08]',
    icon: <MessageSquare size={12} />,
  },
};

const INDIA_CITIES_HINT = [
  'bengaluru',
  'bangalore',
  'hyderabad',
  'pune',
  'mumbai',
  'chennai',
  'delhi',
  'noida',
  'gurugram',
  'kolkata',
  'india',
  ', in',
];

function isIndiaLocation(cityTag: string): boolean {
  const lower = cityTag.toLowerCase();
  return INDIA_CITIES_HINT.some((hint) => lower.includes(hint));
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

function resolveRecordForVideo(
  videoId: string,
  fallbackTitle: string,
  fallbackChannel: string,
  fallbackCategory: string,
  records: ContentRecord[]
): ContentRecord {
  const existing = records.find((r) => r.videoId === videoId);
  if (existing) return existing;

  return {
    id: `community-${videoId}`,
    videoId,
    title: fallbackTitle,
    channel: fallbackChannel,
    domain: 'AI & Machine Learning',
    category: fallbackCategory,
    timestamp: Date.now(),
    source: 'home',
    thumbnailUrl: getVideoThumbnail(videoId),
    tags: ['community', 'devtube'],
  };
}

export function CommunityFeedView({ records, onPlayInModal }: CommunityFeedViewProps) {
  const initialRoomParam = useMemo(() => {
    if (typeof window === 'undefined') return null;
    try {
      return new URLSearchParams(window.location.search).get('room');
    } catch {
      return null;
    }
  }, []);

  const [activeTab, setActiveTab] = useState<FeedTab>(initialRoomParam ? 'rooms' : 'all');
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [posts, setPosts] = useState<CommunityPost[]>(() => getCommunityPosts());
  const [rooms, setRooms] = useState<StudyRoom[]>(() => getStudyRooms());
  const [upvotedIds, setUpvotedIds] = useState<Set<string>>(() =>
    readStoredIdSet(COMMUNITY_UPVOTED_KEY)
  );
  const [joinedRoomIds, setJoinedRoomIds] = useState<Set<string>>(() =>
    readStoredIdSet(COMMUNITY_JOINED_ROOMS_KEY)
  );

  const [copiedPostId, setCopiedPostId] = useState<string | null>(null);
  const [copiedRoomId, setCopiedRoomId] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [highlightedRoomId, setHighlightedRoomId] = useState<string | null>(initialRoomParam);

  // Post Composer state
  const [showComposer, setShowComposer] = useState(false);
  const [postType, setPostType] = useState<CommunityPostType>('demo');
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [postCity, setPostCity] = useState(() => getSocialProfile().cityOrCountry || 'Bengaluru, IN');
  const [postLanguage, setPostLanguage] = useState('English');
  const [postVideoInput, setPostVideoInput] = useState('');
  const [postCodeSnippet, setPostCodeSnippet] = useState('');
  const [postError, setPostError] = useState<string | null>(null);

  // Study Room Composer state
  const [showRoomCreator, setShowRoomCreator] = useState(false);
  const [roomTitle, setRoomTitle] = useState('');
  const [roomTopic, setRoomTopic] = useState('System Design & LLMs');
  const [roomHost, setRoomHost] = useState(() => getSocialProfile().displayName);
  const [roomLanguage, setRoomLanguage] = useState('English / Hinglish');
  const [roomVideoInput, setRoomVideoInput] = useState('wjZofJX0v4M');
  const [roomError, setRoomError] = useState<string | null>(null);

  // Keep synced with local updates + BroadcastChannel co-watch events
  useEffect(() => {
    const refreshFromStore = () => {
      setPosts(getCommunityPosts());
      setRooms(getStudyRooms());
    };

    window.addEventListener(COMMUNITY_FEED_UPDATED_EVENT, refreshFromStore);

    const unsubscribe = subscribeCoWatchSync((event: CoWatchSyncEvent) => {
      refreshFromStore();
      if (event.type === 'room-presence') {
        const verb = event.action === 'join' ? 'joined' : 'left';
        setSyncNotice(
          `${event.participantName || 'A developer'} ${verb} room (${event.participantsCount} active)`
        );
      } else if (event.type === 'room-playback') {
        setSyncNotice(
          `Live co-watch sync: ${event.senderName || 'Host'} triggered "${event.state}" in room`
        );
      } else if (event.type === 'room-created') {
        setSyncNotice(`New Study Room opened: "${event.room.title}"`);
      } else if (event.type === 'post-created') {
        setSyncNotice(`New community post: "${event.post.title}"`);
      }
    });

    return () => {
      window.removeEventListener(COMMUNITY_FEED_UPDATED_EVENT, refreshFromStore);
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!syncNotice) return;
    const timer = setTimeout(() => setSyncNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [syncNotice]);

  const resolvedPostVideoId = useMemo(
    () => (postVideoInput.trim() ? extractYouTubeVideoId(postVideoInput.trim()) : null),
    [postVideoInput]
  );

  const resolvedRoomVideoId = useMemo(
    () => (roomVideoInput.trim() ? extractYouTubeVideoId(roomVideoInput.trim()) : null),
    [roomVideoInput]
  );

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts
      .filter((post) => {
        if (activeTab === 'demos' && post.type !== 'demo') return false;
        if (activeTab === 'challenges' && post.type !== 'architecture' && post.type !== 'challenge') {
          return false;
        }
        if (regionFilter === 'india' && !isIndiaLocation(post.cityTag)) return false;
        if (regionFilter === 'global' && isIndiaLocation(post.cityTag)) return false;
        if (!q) return true;
        return (
          post.title.toLowerCase().includes(q) ||
          post.body.toLowerCase().includes(q) ||
          post.authorName.toLowerCase().includes(q) ||
          post.authorHandle.toLowerCase().includes(q) ||
          post.cityTag.toLowerCase().includes(q) ||
          post.languageTag.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [posts, activeTab, regionFilter, searchQuery]);

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rooms.filter((room) => {
      if (!q) return true;
      return (
        room.title.toLowerCase().includes(q) ||
        room.topic.toLowerCase().includes(q) ||
        room.hostName.toLowerCase().includes(q) ||
        room.language.toLowerCase().includes(q)
      );
    });
  }, [rooms, searchQuery]);

  const totalUpvotes = useMemo(
    () => posts.reduce((acc, p) => acc + (p.upvotes || 0), 0),
    [posts]
  );

  const activeParticipants = useMemo(
    () => rooms.reduce((acc, r) => acc + (r.participantsCount || 0), 0),
    [rooms]
  );

  const markPostUpvoted = (postId: string) => {
    setUpvotedIds((prev) => {
      const next = new Set(prev);
      next.add(postId);
      writeStoredIdSet(COMMUNITY_UPVOTED_KEY, next);
      return next;
    });
  };

  const setRoomJoined = (roomId: string, joined: boolean) => {
    setJoinedRoomIds((prev) => {
      const next = new Set(prev);
      if (joined) next.add(roomId);
      else next.delete(roomId);
      writeStoredIdSet(COMMUNITY_JOINED_ROOMS_KEY, next);
      return next;
    });
  };

  const handleCreatePost = (e: React.FormEvent) => {
    e.preventDefault();
    setPostError(null);

    if (!postTitle.trim() || !postBody.trim()) {
      setPostError('Please enter both a title and technical summary for your post.');
      return;
    }

    if (postVideoInput.trim() && !resolvedPostVideoId) {
      setPostError('Video attachment must be a valid YouTube URL or 11-character video ID.');
      return;
    }

    const created = createCommunityPost({
      type: postType,
      title: postTitle,
      body: postBody,
      cityTag: postCity,
      languageTag: postLanguage,
      videoId: resolvedPostVideoId || undefined,
      codeSnippet: postCodeSnippet || undefined,
    });

    setPosts(getCommunityPosts());
    markPostUpvoted(created.id);
    setPostTitle('');
    setPostBody('');
    setPostVideoInput('');
    setPostCodeSnippet('');
    setShowComposer(false);
    if (created.type === 'demo') setActiveTab('demos');
    else if (created.type === 'architecture' || created.type === 'challenge') setActiveTab('challenges');
    else setActiveTab('all');
  };

  const handleUpvote = (postId: string) => {
    if (upvotedIds.has(postId)) return;
    const next = upvoteCommunityPost(postId);
    setPosts(next);
    markPostUpvoted(postId);
  };

  const handleCopySnippet = async (postId: string, snippet: string) => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedPostId(postId);
      setTimeout(() => setCopiedPostId(null), 1800);
    } catch {}
  };

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    setRoomError(null);

    if (!roomTitle.trim()) {
      setRoomError('Please give your co-watch study room a title.');
      return;
    }

    if (!resolvedRoomVideoId) {
      setRoomError('Please provide a valid YouTube URL or 11-character video ID.');
      return;
    }

    const created = createStudyRoom({
      title: roomTitle,
      topic: roomTopic,
      hostName: roomHost,
      videoId: resolvedRoomVideoId,
      language: roomLanguage,
    });

    setRooms(getStudyRooms());
    setRoomJoined(created.id, true);
    setHighlightedRoomId(created.id);
    setRoomTitle('');
    setShowRoomCreator(false);
    setActiveTab('rooms');
  };

  const handleCopyRoomLink = async (roomId: string) => {
    const shareUrl = buildStudyRoomShareUrl(roomId);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedRoomId(roomId);
      setTimeout(() => setCopiedRoomId(null), 2000);
    } catch {}
  };

  const handleWatchPostVideo = (post: CommunityPost) => {
    if (!post.videoId || !onPlayInModal) return;
    const record = resolveRecordForVideo(
      post.videoId,
      post.title,
      post.authorName,
      POST_TYPE_META[post.type].label,
      records
    );
    onPlayInModal(record);
  };

  const handleLaunchStudyRoom = (room: StudyRoom) => {
    const profile = getSocialProfile();
    if (!joinedRoomIds.has(room.id)) {
      joinStudyRoom(room.id, profile.displayName);
      setRoomJoined(room.id, true);
      setRooms(getStudyRooms());
    }
    syncStudyRoomPlayback(room.id, room.videoId, 'play', 0, profile.displayName);
    setHighlightedRoomId(room.id);

    if (onPlayInModal) {
      const record = resolveRecordForVideo(
        room.videoId,
        room.title,
        room.hostName,
        room.topic,
        records
      );
      onPlayInModal({
        ...record,
        studyRoomId: room.id,
        studyRoomTitle: room.title,
      });
    }
  };

  const handleToggleLeaveRoom = (room: StudyRoom) => {
    const profile = getSocialProfile();
    if (joinedRoomIds.has(room.id)) {
      leaveStudyRoom(room.id, profile.displayName);
      setRoomJoined(room.id, false);
      setRooms(getStudyRooms());
    } else {
      joinStudyRoom(room.id, profile.displayName);
      setRoomJoined(room.id, true);
      setRooms(getStudyRooms());
    }
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Studio Overview Header */}
      <div className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 text-[11px] font-medium">
                <Globe size={12} className="text-[#0D99FF]" />
                <span>India & Global Developer Community</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-emerald-600 dark:text-emerald-400 text-[11px] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                <span>Live Sync ({COWATCH_BROADCAST_CHANNEL})</span>
              </span>
            </div>
            <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Build-in-Public Feed & Co-Watch Study Rooms
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Share architecture breakdowns, Blind 75 & LLM engineering challenges, and video demos. Every video streams ad-free inside DevTube with cross-tab study room sync.
            </p>
          </div>

          <div className="grid grid-cols-4 gap-2 shrink-0">
            <div className="px-3 py-2 rounded-md bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] text-center">
              <div className="text-base font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{posts.length}</div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Posts</div>
            </div>
            <div className="px-3 py-2 rounded-md bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] text-center">
              <div className="text-base font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{rooms.length}</div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Rooms</div>
            </div>
            <div className="px-3 py-2 rounded-md bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] text-center">
              <div className="text-base font-semibold tabular-nums text-[#0D99FF]">{activeParticipants}</div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Watching</div>
            </div>
            <div className="px-3 py-2 rounded-md bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] text-center">
              <div className="text-base font-semibold tabular-nums text-amber-600 dark:text-amber-400">{totalUpvotes}</div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Upvotes</div>
            </div>
          </div>
        </div>

        <div className="mt-4 pt-3.5 border-t border-zinc-100 dark:border-white/[0.06] flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowComposer((v) => !v);
              setShowRoomCreator(false);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium transition-colors cursor-pointer"
          >
            <Plus size={14} />
            <span>{showComposer ? 'Close Post Composer' : 'New Community Post'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('rooms');
              setShowRoomCreator((v) => !v);
              setShowComposer(false);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] border border-zinc-200 dark:border-white/[0.08] text-zinc-800 dark:text-zinc-100 text-xs font-medium transition-colors cursor-pointer"
          >
            <Users size={14} className="text-emerald-600 dark:text-emerald-400" />
            <span>{showRoomCreator ? 'Close Room Builder' : 'Start Co-Watch Study Room'}</span>
          </button>
        </div>
      </div>

      {/* Live BroadcastChannel Toast Banner */}
      {syncNotice && (
        <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-700 dark:text-emerald-300 text-xs font-medium">
          <div className="flex items-center gap-2">
            <Radio size={14} className="shrink-0" />
            <span>{syncNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="p-1 hover:bg-emerald-500/15 rounded-md cursor-pointer"
            aria-label="Dismiss sync notice"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Interactive Post Composer */}
      {showComposer && (
        <form
          onSubmit={handleCreatePost}
          className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-4 space-y-3.5"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles size={15} className="text-[#0D99FF]" />
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Publish to Developer Feed
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowComposer(false)}
              className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              aria-label="Close composer"
            >
              <X size={15} />
            </button>
          </div>

          {/* Post Type Pills */}
          <div className="flex flex-wrap gap-1.5">
            {(['demo', 'architecture', 'challenge', 'question'] as CommunityPostType[]).map((t) => {
              const meta = POST_TYPE_META[t];
              const active = postType === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setPostType(t)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                      : 'bg-zinc-100 dark:bg-[#202026] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20'
                  }`}
                >
                  {meta.icon}
                  <span>{meta.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={postTitle}
              onChange={(e) => setPostTitle(e.target.value)}
              placeholder="Post title (e.g., Built an SSE fan-out gateway in FastAPI)"
              className="w-full px-3 py-2 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-[#0D99FF]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={postCity}
                onChange={(e) => setPostCity(e.target.value)}
                placeholder="City / Hub (e.g., Bengaluru, IN)"
                className="w-full px-3 py-2 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-[#0D99FF]"
              />
              <input
                type="text"
                value={postLanguage}
                onChange={(e) => setPostLanguage(e.target.value)}
                placeholder="Language (e.g., English)"
                className="w-full px-3 py-2 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-[#0D99FF]"
              />
            </div>
          </div>

          <textarea
            rows={3}
            value={postBody}
            onChange={(e) => setPostBody(e.target.value)}
            placeholder="Share architecture notes, benchmarks, Blind 75 intuition, or demo takeaways..."
            className="w-full px-3 py-2 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-[#0D99FF]"
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 flex items-center justify-between">
                <span>Attach Demo Video (YouTube URL or 11-char ID, optional)</span>
                {resolvedPostVideoId && (
                  <span className="text-emerald-600 dark:text-emerald-400 font-mono">ID: {resolvedPostVideoId}</span>
                )}
              </label>
              <input
                type="text"
                value={postVideoInput}
                onChange={(e) => setPostVideoInput(e.target.value)}
                placeholder="e.g., wjZofJX0v4M or https://youtu.be/fOvTtapxa9c"
                className="w-full px-3 py-2 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] text-xs font-mono text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-[#0D99FF]"
              />
              {records.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) setPostVideoInput(e.target.value);
                  }}
                  className="w-full px-3 py-1.5 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] text-xs text-zinc-700 dark:text-zinc-300 outline-none focus:border-[#0D99FF]"
                >
                  <option value="">Or pick a catalog masterclass...</option>
                  {records.slice(0, 25).map((r) => (
                    <option key={r.id} value={r.videoId}>
                      {r.title.slice(0, 68)} ({r.channel})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                <Code2 size={12} />
                <span>Code Snippet (optional)</span>
              </label>
              <textarea
                rows={3}
                value={postCodeSnippet}
                onChange={(e) => setPostCodeSnippet(e.target.value)}
                placeholder="const cache = new Map<string, number>();"
                className="w-full px-3 py-2 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-950 text-zinc-100 font-mono text-xs focus:outline-none focus:border-[#0D99FF]"
              />
            </div>
          </div>

          {postError && (
            <p className="text-xs font-medium text-rose-500">{postError}</p>
          )}

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
              <ShieldCheck size={13} className="text-[#10B981]" />
              Attached videos play ad-free inside DevTube
            </span>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium cursor-pointer"
            >
              <Send size={13} />
              <span>Publish Post</span>
            </button>
          </div>
        </form>
      )}

      {/* Study Room Creator */}
      {showRoomCreator && (
        <form
          onSubmit={handleCreateRoom}
          className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-4 space-y-3.5"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users size={15} className="text-[#10B981]" />
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Create Live Co-Watch Study Room
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowRoomCreator(false)}
              className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              aria-label="Close room creator"
            >
              <X size={15} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={roomTitle}
              onChange={(e) => setRoomTitle(e.target.value)}
              placeholder="Room Title (e.g., Sunday System Design Mock & Co-Watch)"
              className="w-full px-3 py-2 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-[#0D99FF]"
            />
            <input
              type="text"
              value={roomTopic}
              onChange={(e) => setRoomTopic(e.target.value)}
              placeholder="Topic (e.g., Generative AI & LLMs, Blind 75)"
              className="w-full px-3 py-2 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-[#0D99FF]"
            />
            <input
              type="text"
              value={roomHost}
              onChange={(e) => setRoomHost(e.target.value)}
              placeholder="Host Name"
              className="w-full px-3 py-2 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-[#0D99FF]"
            />
            <input
              type="text"
              value={roomLanguage}
              onChange={(e) => setRoomLanguage(e.target.value)}
              placeholder="Room Language (e.g., English / Hinglish)"
              className="w-full px-3 py-2 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-[#0D99FF]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 flex items-center justify-between">
              <span>Co-Watch Video (YouTube URL or 11-char ID)</span>
              {resolvedRoomVideoId && (
                <span className="text-emerald-600 dark:text-emerald-400 font-mono">Verified ID: {resolvedRoomVideoId}</span>
              )}
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <input
                type="text"
                value={roomVideoInput}
                onChange={(e) => setRoomVideoInput(e.target.value)}
                placeholder="wjZofJX0v4M or https://www.youtube.com/watch?v=..."
                className="w-full px-3 py-2 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#0D99FF]"
              />
              {records.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) setRoomVideoInput(e.target.value);
                  }}
                  className="w-full px-3 py-2 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] text-xs text-zinc-700 dark:text-zinc-300 outline-none focus:border-[#0D99FF]"
                >
                  <option value="">Or choose from DevTube catalog...</option>
                  {records.slice(0, 25).map((r) => (
                    <option key={r.id} value={r.videoId}>
                      {r.title.slice(0, 64)} ({r.channel})
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {roomError && (
            <p className="text-xs font-medium text-rose-500">{roomError}</p>
          )}

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Creates a shareable <code className="font-mono">?room=&lt;id&gt;</code> invite link synced via BroadcastChannel
            </span>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium cursor-pointer"
            >
              <Plus size={14} />
              <span>Create Study Room</span>
            </button>
          </div>
        </form>
      )}

      {/* Tabs + Search / Region Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All Posts', count: posts.length },
              {
                id: 'demos',
                label: 'Build-in-Public Demos',
                count: posts.filter((p) => p.type === 'demo').length,
              },
              {
                id: 'challenges',
                label: 'System Design & DSA Challenges',
                count: posts.filter((p) => p.type === 'architecture' || p.type === 'challenge').length,
              },
              { id: 'rooms', label: 'Live Co-Watch Study Rooms', count: rooms.length },
            ] as { id: FeedTab; label: string; count: number }[]
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                    : 'bg-white dark:bg-[#18181C] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums ${
                    isActive
                      ? 'bg-black/20 text-white'
                      : 'bg-zinc-100 dark:bg-[#202026] text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab !== 'rooms' && (
            <div className="inline-flex rounded-md border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-0.5">
              {(
                [
                  { id: 'all', label: 'All Hubs' },
                  { id: 'india', label: 'India Hubs' },
                  { id: 'global', label: 'Global' },
                ] as { id: RegionFilter; label: string }[]
              ).map((rf) => (
                <button
                  key={rf.id}
                  type="button"
                  onClick={() => setRegionFilter(rf.id)}
                  className={`px-2.5 py-1 rounded-[4px] text-[11px] font-medium transition-colors cursor-pointer ${
                    regionFilter === rf.id
                      ? 'bg-[#0D99FF] text-white'
                      : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {rf.label}
                </button>
              ))}
            </div>
          )}

          <div className="relative flex-1 sm:w-64">
            <Search
              size={13}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'rooms'
                  ? 'Filter study rooms...'
                  : 'Search posts, cities, stacks...'
              }
              className="w-full pl-8 pr-3 py-1.5 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-[#0D99FF]"
            />
          </div>
        </div>
      </div>

      {/* Content Grid */}
      {activeTab === 'rooms' ? (
        <div className="space-y-4">
          {filteredRooms.length === 0 ? (
            <div className="rounded-lg border border-dashed border-zinc-300 dark:border-white/15 bg-white dark:bg-[#18181C] p-10 text-center space-y-3">
              <Users size={24} className="mx-auto text-zinc-400" />
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                No study rooms match your filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setShowRoomCreator(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium cursor-pointer"
              >
                <Plus size={14} />
                <span>Create First Study Room</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredRooms.map((room) => {
                const isHighlighted = highlightedRoomId === room.id;
                const isJoined = joinedRoomIds.has(room.id);
                const isCopied = copiedRoomId === room.id;
                return (
                  <div
                    key={room.id}
                    className={`rounded-lg border overflow-hidden bg-white dark:bg-[#18181C] transition-colors flex flex-col ${
                      isHighlighted
                        ? 'border-[#0D99FF]'
                        : 'border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20'
                    }`}
                  >
                    <div className="relative aspect-video bg-zinc-950 overflow-hidden group">
                      <img
                        src={getVideoThumbnail(room.videoId)}
                        alt={room.title}
                        onError={(e) => handleThumbnailError(e, room.videoId)}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

                      <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-black/75 border border-white/10 text-white text-[11px] font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                          <span>{room.participantsCount} Watching</span>
                        </span>
                        {isHighlighted && (
                          <span className="px-2 py-0.5 rounded-md bg-[#0D99FF] text-white text-[10px] font-medium">
                            Invite Active
                          </span>
                        )}
                      </div>

                      <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
                        <div>
                          <span className="inline-block px-1.5 py-0.5 rounded bg-black/70 border border-white/10 text-zinc-200 text-[10px] font-medium mb-1">
                            {room.topic}
                          </span>
                          <h3 className="text-sm font-semibold text-white line-clamp-1">
                            {room.title}
                          </h3>
                        </div>
                      </div>
                    </div>

                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                        <span>
                          Hosted by <strong className="font-medium text-zinc-800 dark:text-zinc-200">{room.hostName}</strong>
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-[11px]">
                          {room.language}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleLaunchStudyRoom(room)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium transition-colors cursor-pointer"
                        >
                          <Play size={12} fill="currentColor" />
                          <span>Launch & Co-Watch In-Portal</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopyRoomLink(room.id)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] hover:border-zinc-300 dark:hover:border-white/20 text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
                          title={`Copy ?room=${room.id} share link`}
                        >
                          {isCopied ? (
                            <>
                              <Check size={12} className="text-[#10B981]" />
                              <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                            </>
                          ) : (
                            <>
                              <Share2 size={12} />
                              <span>Copy ?room= Link</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleLeaveRoom(room)}
                          className={`px-2.5 py-1.5 rounded-md text-xs font-medium border cursor-pointer transition-colors ${
                            isJoined
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'border-zinc-200 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#202026]'
                          }`}
                        >
                          {isJoined ? 'Joined' : 'Join'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPosts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-zinc-300 dark:border-white/15 bg-white dark:bg-[#18181C] p-10 text-center space-y-3">
              <Terminal size={24} className="mx-auto text-zinc-400" />
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                No developer posts match your current tab or filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setRegionFilter('all');
                  setActiveTab('all');
                }}
                className="px-3.5 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {filteredPosts.map((post) => {
                const meta = POST_TYPE_META[post.type];
                const hasUpvoted = upvotedIds.has(post.id);
                const isSnippetCopied = copiedPostId === post.id;

                return (
                  <article
                    key={post.id}
                    className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-4 space-y-3 hover:border-zinc-300 dark:hover:border-white/15 transition-colors"
                  >
                    {/* Post Meta Header */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-zinc-200 dark:bg-[#202026] border border-zinc-300 dark:border-white/10 flex items-center justify-center text-zinc-700 dark:text-zinc-200 font-semibold text-xs shrink-0">
                          {post.authorName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                              {post.authorName}
                            </span>
                            <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                              {post.authorHandle}
                            </span>
                            <span className="text-[11px] text-zinc-400">
                              · {formatRelativeTime(post.createdAt)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                            <span>{post.cityTag}</span>
                            <span>·</span>
                            <span>{post.languageTag}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border ${meta.badgeClass}`}
                        >
                          {meta.icon}
                          <span>{meta.label}</span>
                        </span>
                      </div>
                    </div>

                    {/* Title + Body */}
                    <div className="space-y-1.5">
                      <h3 className="text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-100 leading-snug">
                        {post.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                        {post.body}
                      </p>
                    </div>

                    {/* Optional Code Snippet Preview */}
                    {post.codeSnippet && (
                      <div className="rounded-md overflow-hidden border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417]">
                        <div className="flex items-center justify-between px-3 py-1.5 bg-zinc-100 dark:bg-[#202026] border-b border-zinc-200 dark:border-white/[0.08] text-[11px] text-zinc-500 dark:text-zinc-400">
                          <span className="inline-flex items-center gap-1.5 font-mono">
                            <Code2 size={12} className="text-[#0D99FF]" />
                            <span>Snippet</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopySnippet(post.id, post.codeSnippet!)}
                            className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                          >
                            {isSnippetCopied ? (
                              <>
                                <Check size={12} className="text-[#10B981]" />
                                <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy size={12} />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                        <pre className="p-3 overflow-x-auto text-xs font-mono text-zinc-800 dark:text-zinc-200 leading-relaxed">
                          <code>{post.codeSnippet}</code>
                        </pre>
                      </div>
                    )}

                    {/* Optional In-Portal Video Attachment */}
                    {post.videoId && (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 p-2.5 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417]">
                        <div
                          onClick={() => handleWatchPostVideo(post)}
                          className="relative w-full sm:w-44 aspect-video rounded-md overflow-hidden bg-zinc-950 shrink-0 cursor-pointer group"
                        >
                          <img
                            src={getVideoThumbnail(post.videoId)}
                            alt={post.title}
                            onError={(e) => handleThumbnailError(e, post.videoId)}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                          <div className="absolute inset-0 bg-black/25 group-hover:bg-black/40 transition-colors flex items-center justify-center">
                            <div className="w-8 h-8 rounded-full bg-[#0D99FF] text-white flex items-center justify-center">
                              <Play size={13} fill="currentColor" className="ml-0.5" />
                            </div>
                          </div>
                        </div>

                        <div className="flex-1 flex flex-col justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              <ShieldCheck size={12} />
                              <span>Ad-Free In-Portal Playback</span>
                            </div>
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono">
                              Video ID: {post.videoId}
                            </div>
                          </div>
                          <div>
                            <button
                              type="button"
                              onClick={() => handleWatchPostVideo(post)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium transition-colors cursor-pointer"
                            >
                              <Play size={12} fill="currentColor" />
                              <span>Watch Demo In-Portal</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Footer Actions */}
                    <div className="flex items-center justify-between pt-2.5 border-t border-zinc-100 dark:border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => handleUpvote(post.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                          hasUpvoted
                            ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                            : 'bg-zinc-50 dark:bg-[#202026] text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20'
                        }`}
                      >
                        <ThumbsUp size={12} />
                        <span className="tabular-nums">{post.upvotes}</span>
                        <span className="opacity-80">
                          {hasUpvoted ? 'Upvoted' : 'Upvote'}
                        </span>
                      </button>

                      {post.videoId && (
                        <button
                          type="button"
                          onClick={() => {
                            setRoomTitle(`Co-Watch: ${post.title.slice(0, 48)}`);
                            setRoomTopic(POST_TYPE_META[post.type].label);
                            setRoomVideoInput(post.videoId!);
                            setActiveTab('rooms');
                            setShowRoomCreator(true);
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0D99FF] hover:underline cursor-pointer"
                        >
                          <Users size={13} />
                          <span>Host Co-Watch Room</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default CommunityFeedView;
