import { getSocialProfile } from './socialStore';

export type CommunityPostType = 'demo' | 'architecture' | 'challenge' | 'question';

export interface CommunityPost {
  id: string;
  type: CommunityPostType;
  title: string;
  body: string;
  authorName: string;
  authorHandle: string;
  cityTag: string;
  languageTag: string;
  videoId?: string;
  codeSnippet?: string;
  upvotes: number;
  createdAt: number;
}

export interface StudyRoom {
  id: string;
  title: string;
  topic: string;
  hostName: string;
  videoId: string;
  participantsCount: number;
  language: string;
  createdAt?: number;
  lastActiveAt?: number;
}

export interface CoWatchRoomState {
  roomId: string;
  videoId: string;
  hostId: string;
  playbackState: 'PLAYING' | 'PAUSED';
  anchorPositionSec: number;
  anchorServerTimestampMs: number;
  playbackRate: number;
  activeParticipants: number;
  sequence: number;
}

export type CoWatchSyncEvent =
  | {
      type: 'room-created';
      room: StudyRoom;
      senderId: string;
      timestamp: number;
    }
  | {
      type: 'room-presence';
      roomId: string;
      participantsCount: number;
      action: 'join' | 'leave';
      participantName?: string;
      senderId: string;
      timestamp: number;
    }
  | {
      type: 'room-playback';
      roomId: string;
      videoId: string;
      state: 'play' | 'pause' | 'seek';
      currentTime?: number;
      playbackRate?: number;
      sequence?: number;
      senderName?: string;
      senderId: string;
      timestamp: number;
    }
  | {
      type: 'post-created';
      post: CommunityPost;
      senderId: string;
      timestamp: number;
    }
  | {
      type: 'post-upvoted';
      postId: string;
      upvotes: number;
      senderId: string;
      timestamp: number;
    };

export const COMMUNITY_FEED_STORAGE_KEY = 'devtube_community_feed_v1';
export const STUDY_ROOMS_STORAGE_KEY = 'devtube_study_rooms_v1';
export const COWATCH_BROADCAST_CHANNEL = 'devtube-cowatch-room';
export const COMMUNITY_FEED_UPDATED_EVENT = 'devtube-community-feed-updated';

const TAB_SENDER_ID = `tab-${Math.random().toString(36).slice(2, 10)}`;

export const SEED_COMMUNITY_POSTS: CommunityPost[] = [
  {
    id: 'seed-post-arch-1',
    type: 'architecture',
    title: 'System Design Note: Multi-Tenant SSE Fan-out with Bounded Backpressure',
    body: 'When scaling live developer notifications beyond 50k concurrent tabs in India/APAC, avoid per-request DB polling. Use an in-memory bounded ring buffer per topic + Redis Pub/Sub shard keys and replay from Last-Event-ID on mobile reconnects.',
    authorName: 'Rohan Kulkarni',
    authorHandle: '@rohan_sys',
    cityTag: 'Bengaluru, IN',
    languageTag: 'English',
    codeSnippet: `// Bounded SSE ring-buffer replay on Last-Event-ID
export function replaySince(events: SseEvent[], lastId?: string) {
  if (!lastId) return events.slice(-15);
  const idx = events.findIndex((e) => e.id === lastId);
  return idx >= 0 ? events.slice(idx + 1) : events.slice(-15);
}`,
    upvotes: 42,
    createdAt: Date.now() - 1000 * 60 * 60 * 3,
  },
  {
    id: 'seed-post-demo-1',
    type: 'demo',
    title: 'Build-in-Public Demo: Visualising Transformer Self-Attention Heads & KV Cache',
    body: 'Walked through Chapter 5 (Transformers & LLMs) and built a lightweight TypeScript tensor shape inspector to verify Q·K^T scaling before softmax. Watch the deep-dive lecture right inside DevTube and compare notes!',
    authorName: 'Ananya Verma',
    authorHandle: '@ananya_llm',
    cityTag: 'Hyderabad, IN',
    languageTag: 'English / Hinglish',
    videoId: 'wjZofJX0v4M',
    codeSnippet: `// Scaled dot-product attention score check
const scale = 1 / Math.sqrt(headDim);
const logits = matmul(Q, transpose(K)).map((row) => row.map((v) => v * scale));
const weights = logits.map(softmax);`,
    upvotes: 58,
    createdAt: Date.now() - 1000 * 60 * 60 * 8,
  },
  {
    id: 'seed-post-challenge-1',
    type: 'challenge',
    title: 'Weekly Blind 75 + LLM Engineering Challenge: Sliding Window Token Bucket',
    body: 'Week #9 Challenge: Implement an O(1) amortized sliding-window rate limiter for a Groq/LLM inference proxy (100 req/min per API key) AND pass the classic Blind 75 Longest Substring Without Repeating Characters test suite.',
    authorName: 'Vikramaditya Rao',
    authorHandle: '@vikram_dsa',
    cityTag: 'Pune, IN',
    languageTag: 'English',
    codeSnippet: `export function lengthOfLongestSubstring(s: string): number {
  const lastSeen = new Map<string, number>();
  let left = 0, best = 0;
  for (let right = 0; right < s.length; right++) {
    const prev = lastSeen.get(s[right]);
    if (prev !== undefined && prev >= left) left = prev + 1;
    lastSeen.set(s[right], right);
    best = Math.max(best, right - left + 1);
  }
  return best;
}`,
    upvotes: 37,
    createdAt: Date.now() - 1000 * 60 * 60 * 16,
  },
  {
    id: 'seed-post-question-1',
    type: 'question',
    title: 'NLP Foundations: From N-gram Bag-of-Words to Subword BPE Tokenizers',
    body: 'Revisiting CrashCourse CS #36 on NLP before tuning multilingual Indic tokenizers (Hindi/Tamil/English code-mixed text). What vocabulary size gave your team the lowest fertility rate on Hinglish prompts?',
    authorName: 'Meera Krishnan',
    authorHandle: '@meera_nlp',
    cityTag: 'Chennai, IN',
    languageTag: 'English / Tamil',
    videoId: 'fOvTtapxa9c',
    upvotes: 29,
    createdAt: Date.now() - 1000 * 60 * 60 * 28,
  },
];

export const SEED_STUDY_ROOMS: StudyRoom[] = [
  {
    id: 'room-transformers-blr',
    title: 'LLM Internals & Attention Deep-Dive Co-Watch',
    topic: 'Generative AI & LLMs',
    hostName: 'Ananya Verma',
    videoId: 'wjZofJX0v4M',
    participantsCount: 14,
    language: 'English / Hinglish',
    createdAt: Date.now() - 1000 * 60 * 45,
    lastActiveAt: Date.now() - 1000 * 60 * 4,
  },
  {
    id: 'room-nlp-foundations',
    title: 'NLP & Tokenization Study Jam (India + Global)',
    topic: 'Natural Language Processing (NLP)',
    hostName: 'Meera Krishnan',
    videoId: 'fOvTtapxa9c',
    participantsCount: 9,
    language: 'English',
    createdAt: Date.now() - 1000 * 60 * 90,
    lastActiveAt: Date.now() - 1000 * 60 * 12,
  },
];

let sharedChannel: BroadcastChannel | null = null;

function getCoWatchChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!sharedChannel) {
    try {
      sharedChannel = new BroadcastChannel(COWATCH_BROADCAST_CHANNEL);
    } catch {
      return null;
    }
  }
  return sharedChannel;
}

export function broadcastCoWatchEvent(
  event:
    | Omit<Extract<CoWatchSyncEvent, { type: 'room-created' }>, 'senderId' | 'timestamp'>
    | Omit<Extract<CoWatchSyncEvent, { type: 'room-presence' }>, 'senderId' | 'timestamp'>
    | Omit<Extract<CoWatchSyncEvent, { type: 'room-playback' }>, 'senderId' | 'timestamp'>
    | Omit<Extract<CoWatchSyncEvent, { type: 'post-created' }>, 'senderId' | 'timestamp'>
    | Omit<Extract<CoWatchSyncEvent, { type: 'post-upvoted' }>, 'senderId' | 'timestamp'>
): void {
  const channel = getCoWatchChannel();
  if (!channel) return;
  try {
    channel.postMessage({
      ...event,
      senderId: TAB_SENDER_ID,
      timestamp: Date.now(),
    });
  } catch {
    // Ignore broadcast failures on closed/unsupported contexts
  }
}

export function computeExpectedRoomPosition(
  room: CoWatchRoomState,
  clockOffsetMs = 0,
  nowMs = Date.now()
): number {
  if (room.playbackState !== 'PLAYING') {
    return Math.max(0, room.anchorPositionSec);
  }
  const elapsedSec = Math.max(0, (nowMs + clockOffsetMs - room.anchorServerTimestampMs) / 1000);
  return Math.max(0, room.anchorPositionSec + elapsedSec * (room.playbackRate || 1));
}

export async function fetchAuthoritativeRoomState(
  roomId: string
): Promise<{ room: CoWatchRoomState; clockOffsetMs: number } | null> {
  if (!roomId || typeof fetch === 'undefined') return null;
  try {
    const reqSent = Date.now();
    const res = await fetch(`/api/rooms/sync?roomId=${encodeURIComponent(roomId)}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.success || !data?.room) return null;
    const resRecv = Date.now();
    const rttHalf = Math.round((resRecv - reqSent) / 2);
    const clockOffsetMs = Number(data.serverTime || resRecv) - (resRecv - rttHalf);
    return { room: data.room as CoWatchRoomState, clockOffsetMs };
  } catch {
    return null;
  }
}

export function subscribeCoWatchSync(
  onEvent: (event: CoWatchSyncEvent) => void,
  activeRoomId?: string
): () => void {
  if (typeof window === 'undefined') return () => {};

  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(COWATCH_BROADCAST_CHANNEL) : null;
  let lastSeq = 0;

  const handleMessage = (msg: MessageEvent<CoWatchSyncEvent>) => {
    const data = msg.data;
    if (!data || data.senderId === TAB_SENDER_ID) return;
    if (data.type === 'room-playback' && data.sequence && data.sequence > lastSeq) {
      lastSeq = data.sequence;
    }
    onEvent(data);
  };

  if (channel) {
    channel.addEventListener('message', handleMessage);
  }

  // Cross-device server sync poller when inside a live Co-Watch room
  let roomPollTimer: ReturnType<typeof setInterval> | null = null;
  if (activeRoomId) {
    roomPollTimer = setInterval(async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const syncData = await fetchAuthoritativeRoomState(activeRoomId);
      if (!syncData || syncData.room.sequence <= lastSeq || syncData.room.hostId === TAB_SENDER_ID) return;
      lastSeq = syncData.room.sequence;
      const expectedSec = computeExpectedRoomPosition(syncData.room, syncData.clockOffsetMs);
      onEvent({
        type: 'room-playback',
        roomId: syncData.room.roomId,
        videoId: syncData.room.videoId,
        state: syncData.room.playbackState === 'PAUSED' ? 'pause' : 'play',
        currentTime: expectedSec,
        playbackRate: syncData.room.playbackRate,
        sequence: syncData.room.sequence,
        senderName: syncData.room.hostId,
        senderId: syncData.room.hostId,
        timestamp: syncData.room.anchorServerTimestampMs,
      });
    }, 3000);
  }

  const handleStorage = (e: StorageEvent) => {
    if (e.key === COMMUNITY_FEED_STORAGE_KEY || e.key === STUDY_ROOMS_STORAGE_KEY) {
      window.dispatchEvent(new CustomEvent(COMMUNITY_FEED_UPDATED_EVENT));
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    if (roomPollTimer) clearInterval(roomPollTimer);
    if (channel) {
      channel.removeEventListener('message', handleMessage);
      try {
        channel.close();
      } catch {}
    }
    window.removeEventListener('storage', handleStorage);
  };
}

function emitFeedUpdate(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(COMMUNITY_FEED_UPDATED_EVENT));
}

export function getCommunityPosts(): CommunityPost[] {
  if (typeof window === 'undefined') return SEED_COMMUNITY_POSTS;
  try {
    const raw = localStorage.getItem(COMMUNITY_FEED_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(COMMUNITY_FEED_STORAGE_KEY, JSON.stringify(SEED_COMMUNITY_POSTS));
      return [...SEED_COMMUNITY_POSTS];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      localStorage.setItem(COMMUNITY_FEED_STORAGE_KEY, JSON.stringify(SEED_COMMUNITY_POSTS));
      return [...SEED_COMMUNITY_POSTS];
    }
    return parsed as CommunityPost[];
  } catch {
    return [...SEED_COMMUNITY_POSTS];
  }
}

function saveCommunityPosts(posts: CommunityPost[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(COMMUNITY_FEED_STORAGE_KEY, JSON.stringify(posts));
  } catch {}
  emitFeedUpdate();
}

export interface CreateCommunityPostInput {
  type: CommunityPostType;
  title: string;
  body: string;
  authorName?: string;
  authorHandle?: string;
  cityTag?: string;
  languageTag?: string;
  videoId?: string;
  codeSnippet?: string;
}

export function createCommunityPost(input: CreateCommunityPostInput): CommunityPost {
  const profile = getSocialProfile();
  const cleanVideoId =
    input.videoId && /^[a-zA-Z0-9_-]{11}$/.test(input.videoId.trim())
      ? input.videoId.trim()
      : undefined;

  const post: CommunityPost = {
    id: `post-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    type: input.type,
    title: input.title.trim(),
    body: input.body.trim(),
    authorName: input.authorName?.trim() || profile.displayName,
    authorHandle: input.authorHandle?.trim() || profile.handle,
    cityTag: input.cityTag?.trim() || profile.cityOrCountry || 'India / Global',
    languageTag: input.languageTag?.trim() || 'English',
    videoId: cleanVideoId,
    codeSnippet: input.codeSnippet?.trim() || undefined,
    upvotes: 1,
    createdAt: Date.now(),
  };

  const next = [post, ...getCommunityPosts()];
  saveCommunityPosts(next);
  broadcastCoWatchEvent({ type: 'post-created', post });
  return post;
}

export function upvoteCommunityPost(postId: string): CommunityPost[] {
  let updatedUpvotes = 1;
  const next = getCommunityPosts().map((post) => {
    if (post.id !== postId) return post;
    updatedUpvotes = (post.upvotes || 0) + 1;
    return { ...post, upvotes: updatedUpvotes };
  });
  saveCommunityPosts(next);
  broadcastCoWatchEvent({ type: 'post-upvoted', postId, upvotes: updatedUpvotes });
  return next;
}

export function getStudyRooms(): StudyRoom[] {
  if (typeof window === 'undefined') return SEED_STUDY_ROOMS;
  try {
    const raw = localStorage.getItem(STUDY_ROOMS_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STUDY_ROOMS_STORAGE_KEY, JSON.stringify(SEED_STUDY_ROOMS));
      return [...SEED_STUDY_ROOMS];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      localStorage.setItem(STUDY_ROOMS_STORAGE_KEY, JSON.stringify(SEED_STUDY_ROOMS));
      return [...SEED_STUDY_ROOMS];
    }
    return parsed as StudyRoom[];
  } catch {
    return [...SEED_STUDY_ROOMS];
  }
}

function saveStudyRooms(rooms: StudyRoom[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STUDY_ROOMS_STORAGE_KEY, JSON.stringify(rooms));
  } catch {}
  emitFeedUpdate();
}

export interface CreateStudyRoomInput {
  title: string;
  topic: string;
  hostName?: string;
  videoId: string;
  language?: string;
  participantsCount?: number;
}

export function createStudyRoom(input: CreateStudyRoomInput): StudyRoom {
  const profile = getSocialProfile();
  const room: StudyRoom = {
    id: `room-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: input.title.trim(),
    topic: input.topic.trim() || 'System Design & AI',
    hostName: input.hostName?.trim() || profile.displayName,
    videoId: input.videoId.trim(),
    participantsCount: Math.max(1, input.participantsCount ?? 1),
    language: input.language?.trim() || 'English',
    createdAt: Date.now(),
    lastActiveAt: Date.now(),
  };

  const next = [room, ...getStudyRooms()];
  saveStudyRooms(next);
  broadcastCoWatchEvent({ type: 'room-created', room });
  return room;
}

export function joinStudyRoom(roomId: string, participantName?: string): StudyRoom | null {
  let matched: StudyRoom | null = null;
  const next = getStudyRooms().map((room) => {
    if (room.id !== roomId) return room;
    matched = {
      ...room,
      participantsCount: (room.participantsCount || 1) + 1,
      lastActiveAt: Date.now(),
    };
    return matched;
  });
  if (!matched) return null;
  saveStudyRooms(next);
  broadcastCoWatchEvent({
    type: 'room-presence',
    roomId,
    participantsCount: (matched as StudyRoom).participantsCount,
    action: 'join',
    participantName,
  });
  return matched;
}

export function leaveStudyRoom(roomId: string, participantName?: string): StudyRoom | null {
  let matched: StudyRoom | null = null;
  const next = getStudyRooms().map((room) => {
    if (room.id !== roomId) return room;
    matched = {
      ...room,
      participantsCount: Math.max(1, (room.participantsCount || 1) - 1),
      lastActiveAt: Date.now(),
    };
    return matched;
  });
  if (!matched) return null;
  saveStudyRooms(next);
  broadcastCoWatchEvent({
    type: 'room-presence',
    roomId,
    participantsCount: (matched as StudyRoom).participantsCount,
    action: 'leave',
    participantName,
  });
  return matched;
}

let roomSequenceCounter = 1;

export function syncStudyRoomPlayback(
  roomId: string,
  videoId: string,
  state: 'play' | 'pause' | 'seek',
  currentTime?: number,
  senderName?: string,
  playbackRate = 1.0
): void {
  const sequence = ++roomSequenceCounter;
  broadcastCoWatchEvent({
    type: 'room-playback',
    roomId,
    videoId,
    state,
    currentTime,
    playbackRate,
    sequence,
    senderName,
  });
  if (typeof fetch !== 'undefined') {
    fetch('/api/rooms/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId,
        videoId,
        hostId: TAB_SENDER_ID,
        playbackState: state === 'pause' ? 'PAUSED' : 'PLAYING',
        anchorPositionSec: Math.max(0, Number(currentTime || 0)),
        playbackRate,
        sequence,
      }),
    }).catch(() => {});
  }
}

export function buildStudyRoomShareUrl(roomId: string): string {
  if (typeof window === 'undefined') return `?room=${encodeURIComponent(roomId)}`;
  const url = new URL(window.location.href);
  url.searchParams.set('room', roomId);
  return url.toString();
}
