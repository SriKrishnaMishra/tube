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

type FeedTab = 'all' | 'demos' | 'challenges' | 'rooms';
type RegionFilter = 'all' | 'india' | 'global';

const POST_TYPE_META: Record<
  CommunityPostType,
  { label: string; badgeClass: string; icon: React.ReactNode }
> = {
  demo: {
    label: 'Build-in-Public Demo',
    badgeClass:
      'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
    icon: <Video size={12} />,
  },
  architecture: {
    label: 'System Design',
    badgeClass:
      'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
    icon: <Layers size={12} />,
  },
  challenge: {
    label: 'DSA / LLM Challenge',
    badgeClass:
      'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    icon: <Trophy size={12} />,
  },
  question: {
    label: 'Dev Q&A',
    badgeClass:
      'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30',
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
  const [upvotedIds, setUpvotedIds] = useState<Set<string>>(() => new Set());
  const [joinedRoomIds, setJoinedRoomIds] = useState<Set<string>>(() => new Set());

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
    setUpvotedIds((prev) => new Set(prev).add(created.id));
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
    setUpvotedIds((prev) => new Set(prev).add(postId));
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
    setJoinedRoomIds((prev) => new Set(prev).add(created.id));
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
      setJoinedRoomIds((prev) => new Set(prev).add(room.id));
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
      onPlayInModal(record);
    }
  };

  const handleToggleLeaveRoom = (room: StudyRoom) => {
    const profile = getSocialProfile();
    if (joinedRoomIds.has(room.id)) {
      leaveStudyRoom(room.id, profile.displayName);
      setJoinedRoomIds((prev) => {
        const next = new Set(prev);
        next.delete(room.id);
        return next;
      });
      setRooms(getStudyRooms());
    } else {
      joinStudyRoom(room.id, profile.displayName);
      setJoinedRoomIds((prev) => new Set(prev).add(room.id));
      setRooms(getStudyRooms());
    }
  };

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-indigo-500/25 bg-gradient-to-br from-indigo-950/80 via-slate-900/90 to-emerald-950/60 p-6 text-white shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-xs font-semibold">
              <Globe size={13} />
              <span>India & Global Developer Community</span>
              <span className="inline-flex items-center gap-1 text-emerald-300 ml-1">
                <Radio size={11} className="animate-pulse" />
                Live Sync ({COWATCH_BROADCAST_CHANNEL})
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Build-in-Public Feed & Co-Watch Study Rooms
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Share architecture breakdowns, Blind 75 & LLM engineering challenges, and video demos.
              Every video streams 100% ad-free inside DevTube with real-time cross-tab study room sync.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-center min-w-[92px]">
              <div className="text-lg font-bold text-white">{posts.length}</div>
              <div className="text-[11px] text-slate-300">Dev Posts</div>
            </div>
            <div className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-center min-w-[92px]">
              <div className="text-lg font-bold text-emerald-300">{rooms.length}</div>
              <div className="text-[11px] text-slate-300">Study Rooms</div>
            </div>
            <div className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-center min-w-[92px]">
              <div className="text-lg font-bold text-indigo-300">{activeParticipants}</div>
              <div className="text-[11px] text-slate-300">Co-Watching</div>
            </div>
            <div className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-center min-w-[92px]">
              <div className="text-lg font-bold text-amber-300">{totalUpvotes}</div>
              <div className="text-[11px] text-slate-300">Upvotes</div>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setShowComposer((v) => !v);
              setShowRoomCreator(false);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold shadow-lg shadow-indigo-500/25 transition-colors cursor-pointer"
          >
            <Plus size={15} />
            <span>{showComposer ? 'Close Post Composer' : 'New Community Post'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('rooms');
              setShowRoomCreator((v) => !v);
              setShowComposer(false);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-xs font-bold transition-colors cursor-pointer"
          >
            <Users size={15} />
            <span>{showRoomCreator ? 'Close Room Builder' : 'Start Co-Watch Study Room'}</span>
          </button>
        </div>
      </div>

      {/* Live BroadcastChannel Toast Banner */}
      {syncNotice && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
          <div className="flex items-center gap-2">
            <Radio size={14} className="animate-pulse shrink-0" />
            <span>{syncNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="p-1 hover:bg-emerald-500/20 rounded-lg cursor-pointer"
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
          className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111320] p-5 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-indigo-500" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Publish to Developer Feed
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowComposer(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              aria-label="Close composer"
            >
              <X size={16} />
            </button>
          </div>

          {/* Post Type Pills */}
          <div className="flex flex-wrap gap-2">
            {(['demo', 'architecture', 'challenge', 'question'] as CommunityPostType[]).map((t) => {
              const meta = POST_TYPE_META[t];
              const active = postType === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setPostType(t)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                      : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-indigo-400/50'
                  }`}
                >
                  {meta.icon}
                  <span>{meta.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={postTitle}
              onChange={(e) => setPostTitle(e.target.value)}
              placeholder="Post title (e.g., Built an SSE fan-out gateway in FastAPI)"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={postCity}
                onChange={(e) => setPostCity(e.target.value)}
                placeholder="City / Hub (e.g., Bengaluru, IN)"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
              <input
                type="text"
                value={postLanguage}
                onChange={(e) => setPostLanguage(e.target.value)}
                placeholder="Language (e.g., English)"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>
          </div>

          <textarea
            rows={3}
            value={postBody}
            onChange={(e) => setPostBody(e.target.value)}
            placeholder="Share architecture notes, benchmarks, Blind 75 intuition, or demo takeaways..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>Attach Demo Video (YouTube URL or 11-char ID, optional)</span>
                {resolvedPostVideoId && (
                  <span className="text-emerald-500 font-mono">ID: {resolvedPostVideoId}</span>
                )}
              </label>
              <input
                type="text"
                value={postVideoInput}
                onChange={(e) => setPostVideoInput(e.target.value)}
                placeholder="e.g., wjZofJX0v4M or https://youtu.be/fOvTtapxa9c"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
              {records.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) setPostVideoInput(e.target.value);
                  }}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs text-slate-700 dark:text-slate-300"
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
              <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Code2 size={12} />
                <span>Code Snippet (optional)</span>
              </label>
              <textarea
                rows={3}
                value={postCodeSnippet}
                onChange={(e) => setPostCodeSnippet(e.target.value)}
                placeholder="const cache = new Map<string, number>();"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-950 text-emerald-300 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>
          </div>

          {postError && (
            <p className="text-xs font-medium text-rose-500">{postError}</p>
          )}

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <ShieldCheck size={13} className="text-emerald-500" />
              Attached videos play 100% ad-free inside DevTube
            </span>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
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
          className="rounded-2xl border border-emerald-500/30 bg-white dark:bg-[#111320] p-5 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users size={16} className="text-emerald-500" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Create Live Co-Watch Study Room
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowRoomCreator(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              aria-label="Close room creator"
            >
              <X size={16} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={roomTitle}
              onChange={(e) => setRoomTitle(e.target.value)}
              placeholder="Room Title (e.g., Sunday System Design Mock & Co-Watch)"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
            <input
              type="text"
              value={roomTopic}
              onChange={(e) => setRoomTopic(e.target.value)}
              placeholder="Topic (e.g., Generative AI & LLMs, Blind 75)"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
            <input
              type="text"
              value={roomHost}
              onChange={(e) => setRoomHost(e.target.value)}
              placeholder="Host Name"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
            <input
              type="text"
              value={roomLanguage}
              onChange={(e) => setRoomLanguage(e.target.value)}
              placeholder="Room Language (e.g., English / Hinglish)"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-between">
              <span>Co-Watch Video (YouTube URL or 11-char ID)</span>
              {resolvedRoomVideoId && (
                <span className="text-emerald-500 font-mono">Verified ID: {resolvedRoomVideoId}</span>
              )}
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <input
                type="text"
                value={roomVideoInput}
                onChange={(e) => setRoomVideoInput(e.target.value)}
                placeholder="wjZofJX0v4M or https://www.youtube.com/watch?v=..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
              {records.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) setRoomVideoInput(e.target.value);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs text-slate-700 dark:text-slate-300"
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
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Creates a shareable <code className="font-mono">?room=&lt;id&gt;</code> invite link synced via BroadcastChannel
            </span>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
            >
              <Plus size={14} />
              <span>Create Study Room</span>
            </button>
          </div>
        </form>
      )}

      {/* Tabs + Search / Region Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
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
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  isActive
                    ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-500/20'
                    : 'bg-white dark:bg-white/5 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-indigo-400/40'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400'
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
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-0.5">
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
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    regionFilter === rf.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-indigo-500'
                  }`}
                >
                  {rf.label}
                </button>
              ))}
            </div>
          )}

          <div className="relative flex-1 sm:w-64">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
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
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
          </div>
        </div>
      </div>

      {/* Content Grid */}
      {activeTab === 'rooms' ? (
        <div className="space-y-4">
          {filteredRooms.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 p-10 text-center space-y-3">
              <Users size={28} className="mx-auto text-slate-400" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                No study rooms match your filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setShowRoomCreator(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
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
                    className={`rounded-2xl border overflow-hidden bg-white dark:bg-[#111320] transition-all flex flex-col ${
                      isHighlighted
                        ? 'border-emerald-500 ring-2 ring-emerald-500/25 shadow-lg shadow-emerald-500/10'
                        : 'border-slate-200 dark:border-white/10 hover:border-indigo-500/40'
                    }`}
                  >
                    <div className="relative aspect-video bg-slate-950 overflow-hidden group">
                      <img
                        src={getVideoThumbnail(room.videoId)}
                        alt={room.title}
                        onError={(e) => handleThumbnailError(e, room.videoId)}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />

                      <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/90 text-white text-[11px] font-bold shadow">
                          <Radio size={11} className="animate-pulse" />
                          <span>{room.participantsCount} Watching</span>
                        </span>
                        {isHighlighted && (
                          <span className="px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold uppercase tracking-wide">
                            Invite Active
                          </span>
                        )}
                      </div>

                      <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
                        <div>
                          <span className="inline-block px-2 py-0.5 rounded-md bg-white/15 backdrop-blur text-white text-[10px] font-semibold mb-1">
                            {room.topic}
                          </span>
                          <h3 className="text-sm sm:text-base font-bold text-white line-clamp-1">
                            {room.title}
                          </h3>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          Hosted by <strong className="text-slate-800 dark:text-slate-200">{room.hostName}</strong>
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-[11px]">
                          {room.language}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleLaunchStudyRoom(room)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-sm cursor-pointer"
                        >
                          <Play size={13} fill="currentColor" />
                          <span>Launch & Co-Watch In-Portal</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopyRoomLink(room.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 hover:border-indigo-400 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                          title={`Copy ?room=${room.id} share link`}
                        >
                          {isCopied ? (
                            <>
                              <Check size={13} className="text-emerald-500" />
                              <span className="text-emerald-500">Copied</span>
                            </>
                          ) : (
                            <>
                              <Share2 size={13} />
                              <span>Copy ?room= Link</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleLeaveRoom(room)}
                          className={`px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                            isJoined
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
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
        <div className="space-y-4">
          {filteredPosts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 p-10 text-center space-y-3">
              <Terminal size={28} className="mx-auto text-slate-400" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                No developer posts match your current tab or filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setRegionFilter('all');
                  setActiveTab('all');
                }}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {filteredPosts.map((post) => {
                const meta = POST_TYPE_META[post.type];
                const hasUpvoted = upvotedIds.has(post.id);
                const isSnippetCopied = copiedPostId === post.id;

                return (
                  <article
                    key={post.id}
                    className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111320] p-5 space-y-4 hover:border-indigo-500/35 transition-colors"
                  >
                    {/* Post Meta Header */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-emerald-500 flex items-center justify-center text-white font-bold text-sm shrink-0">
                          {post.authorName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 dark:text-white">
                              {post.authorName}
                            </span>
                            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                              {post.authorHandle}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              • {formatRelativeTime(post.createdAt)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>{post.cityTag}</span>
                            <span>•</span>
                            <span>{post.languageTag}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                        >
                          {meta.icon}
                          <span>{meta.label}</span>
                        </span>
                      </div>
                    </div>

                    {/* Title + Body */}
                    <div className="space-y-2">
                      <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                        {post.title}
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                        {post.body}
                      </p>
                    </div>

                    {/* Optional Code Snippet Preview */}
                    {post.codeSnippet && (
                      <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950">
                        <div className="flex items-center justify-between px-3.5 py-2 bg-slate-900/90 border-b border-slate-800 text-[11px] text-slate-400">
                          <span className="inline-flex items-center gap-1.5 font-mono">
                            <Code2 size={13} className="text-emerald-400" />
                            <span>Snippet</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopySnippet(post.id, post.codeSnippet!)}
                            className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
                          >
                            {isSnippetCopied ? (
                              <>
                                <Check size={12} className="text-emerald-400" />
                                <span className="text-emerald-400">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy size={12} />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                        <pre className="p-3.5 overflow-x-auto text-xs font-mono text-emerald-300 leading-relaxed">
                          <code>{post.codeSnippet}</code>
                        </pre>
                      </div>
                    )}

                    {/* Optional In-Portal Video Attachment */}
                    {post.videoId && (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 p-3 rounded-xl border border-indigo-500/20 bg-indigo-500/5">
                        <div className="relative w-full sm:w-48 aspect-video rounded-lg overflow-hidden bg-slate-950 shrink-0">
                          <img
                            src={getVideoThumbnail(post.videoId)}
                            alt={post.title}
                            onError={(e) => handleThumbnailError(e, post.videoId)}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                          <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                            <div className="w-9 h-9 rounded-full bg-indigo-600/90 text-white flex items-center justify-center shadow-lg">
                              <Play size={15} fill="currentColor" />
                            </div>
                          </div>
                        </div>

                        <div className="flex-1 flex flex-col justify-between gap-2">
                          <div className="space-y-1">
                            <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                              <ShieldCheck size={13} />
                              <span>100% Ad-Free In-Portal Playback</span>
                            </div>
                            <div className="text-xs text-slate-600 dark:text-slate-300 font-mono">
                              Video ID: {post.videoId}
                            </div>
                          </div>
                          <div>
                            <button
                              type="button"
                              onClick={() => handleWatchPostVideo(post)}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                            >
                              <Play size={13} fill="currentColor" />
                              <span>▶ Watch Demo In-Portal</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Footer Actions */}
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/5">
                      <button
                        type="button"
                        onClick={() => handleUpvote(post.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          hasUpvoted
                            ? 'bg-indigo-600 text-white border-indigo-500'
                            : 'bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10 hover:border-indigo-400/50'
                        }`}
                      >
                        <ThumbsUp size={13} />
                        <span>{post.upvotes}</span>
                        <span className="font-normal opacity-80">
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
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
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
