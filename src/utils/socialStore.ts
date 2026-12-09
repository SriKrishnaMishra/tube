export interface SocialProfile {
  handle: string;
  displayName: string;
  role: string;
  cityOrCountry: string;
}

export interface VideoDiscussionComment {
  id: string;
  videoId: string;
  authorName: string;
  authorHandle: string;
  authorRole?: string;
  text: string;
  timestampSeconds?: number;
  codeSnippet?: string;
  isCommunityNote?: boolean;
  upvotes: number;
  createdAt: number;
}

const PROFILE_KEY = 'devtube_social_profile_v1';
const FOLLOWING_KEY = 'devtube_followed_channels_v1';
const COMMENTS_KEY = 'devtube_video_discussions_v1';
const UPVOTED_COMMENTS_KEY = 'devtube_upvoted_comments_v1';
export const SOCIAL_UPDATED_EVENT = 'devtube-social-updated';

export const INDIA_CREATOR_IDS = new Set([
  'krish-naik',
  'piyush-garg',
  'chai-aur-code',
  'code-with-harry',
  'codebasics',
  'techworld-nana',
]);

const DEFAULT_PROFILE: SocialProfile = {
  handle: '@dev_builder',
  displayName: 'DevTube Builder',
  role: 'Full-Stack & AI Engineer',
  cityOrCountry: 'India / Global',
};

const SEED_DISCUSSIONS: Record<string, VideoDiscussionComment[]> = {
  fOvTtapxa9c: [
    {
      id: 'seed-c1',
      videoId: 'fOvTtapxa9c',
      authorName: 'Aarav Sharma',
      authorHandle: '@aarav_ml',
      authorRole: 'NLP Engineer • Bengaluru',
      text: 'Great breakdown around 02:15 on why bag-of-words & n-grams struggled before modern attention & embeddings.',
      timestampSeconds: 135,
      upvotes: 24,
      createdAt: Date.now() - 86400000 * 2,
    },
    {
      id: 'seed-c2',
      videoId: 'fOvTtapxa9c',
      authorName: 'Priya Nair',
      authorHandle: '@priya_ai',
      authorRole: 'ML Researcher',
      text: 'Pair this lecture with CrashCourse AI #2 (Supervised Learning) in the Next Up carousel to see end-to-end training flow.',
      upvotes: 17,
      createdAt: Date.now() - 86400000,
    },
  ],
};

export function getSocialProfile(): SocialProfile {
  if (typeof window === 'undefined') return DEFAULT_PROFILE;
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    return raw ? { ...DEFAULT_PROFILE, ...JSON.parse(raw) } : DEFAULT_PROFILE;
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function saveSocialProfile(profile: Partial<SocialProfile>): SocialProfile {
  const next = { ...getSocialProfile(), ...profile };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(SOCIAL_UPDATED_EVENT));
    } catch {}
  }
  return next;
}

export function getFollowedChannelIds(): string[] {
  if (typeof window === 'undefined') return ['krish-naik', 'chai-aur-code'];
  try {
    const raw = localStorage.getItem(FOLLOWING_KEY);
    if (!raw) {
      const initial = ['krish-naik', 'chai-aur-code', 'crashcourse'];
      localStorage.setItem(FOLLOWING_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function toggleFollowChannel(channelId: string): { following: boolean; ids: string[] } {
  const cur = getFollowedChannelIds();
  const exists = cur.includes(channelId);
  const next = exists ? cur.filter((id) => id !== channelId) : [channelId, ...cur];
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(FOLLOWING_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(SOCIAL_UPDATED_EVENT));
    } catch {}
  }
  return { following: !exists, ids: next };
}

export function extractCommentTimestamp(text: string): number | undefined {
  const m = text.match(/(?:^|\s)(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s|$|[,.!?])/);
  if (!m) return undefined;
  if (m[3]) {
    return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
  }
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function readAllLocalComments(): Record<string, VideoDiscussionComment[]> {
  if (typeof window === 'undefined') return SEED_DISCUSSIONS;
  try {
    const raw = localStorage.getItem(COMMENTS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return { ...SEED_DISCUSSIONS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    return SEED_DISCUSSIONS;
  }
}

export function getLocalVideoComments(videoId: string): VideoDiscussionComment[] {
  const all = readAllLocalComments();
  return [...(all[videoId] || [])].sort((a, b) => b.upvotes - a.upvotes || b.createdAt - a.createdAt);
}

export async function fetchVideoComments(videoId: string): Promise<VideoDiscussionComment[]> {
  const local = getLocalVideoComments(videoId);
  try {
    const res = await fetch(`/api/social/comments?v=${encodeURIComponent(videoId)}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.comments) && data.comments.length > 0) {
        const seen = new Set(local.map((c) => c.id));
        const merged = [...local, ...data.comments.filter((c: VideoDiscussionComment) => !seen.has(c.id))];
        return merged.sort((a, b) => b.upvotes - a.upvotes || b.createdAt - a.createdAt);
      }
    }
  } catch {}
  return local;
}

export async function postVideoComment(
  videoId: string,
  text: string,
  codeSnippet?: string,
  isCommunityNote = false
): Promise<VideoDiscussionComment[]> {
  const cleanText = text.trim();
  if (!cleanText) return getLocalVideoComments(videoId);

  const profile = getSocialProfile();
  const comment: VideoDiscussionComment = {
    id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    videoId,
    authorName: profile.displayName,
    authorHandle: profile.handle,
    authorRole: profile.role,
    text: cleanText,
    timestampSeconds: extractCommentTimestamp(cleanText),
    codeSnippet: codeSnippet?.trim() || undefined,
    isCommunityNote: Boolean(isCommunityNote),
    upvotes: 1,
    createdAt: Date.now(),
  };

  const all = readAllLocalComments();
  const existing = all[videoId] || [];
  all[videoId] = [comment, ...existing];
  try {
    localStorage.setItem(COMMENTS_KEY, JSON.stringify(all));
    window.dispatchEvent(new CustomEvent(SOCIAL_UPDATED_EVENT));
  } catch {}

  try {
    await fetch('/api/social/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(comment),
    });
  } catch {}

  return getLocalVideoComments(videoId);
}

export function getUpvotedCommentIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(UPVOTED_COMMENTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

export function upvoteVideoComment(videoId: string, commentId: string): VideoDiscussionComment[] {
  const upvoted = getUpvotedCommentIds();
  const alreadyUpvoted = upvoted.has(commentId);
  if (alreadyUpvoted) {
    upvoted.delete(commentId);
  } else {
    upvoted.add(commentId);
  }

  const all = readAllLocalComments();
  const list = all[videoId] || [];
  all[videoId] = list.map((c) => {
    if (c.id !== commentId) return c;
    const delta = alreadyUpvoted ? -1 : 1;
    return { ...c, upvotes: Math.max(0, (c.upvotes || 0) + delta) };
  });
  try {
    localStorage.setItem(UPVOTED_COMMENTS_KEY, JSON.stringify(Array.from(upvoted)));
    localStorage.setItem(COMMENTS_KEY, JSON.stringify(all));
    window.dispatchEvent(new CustomEvent(SOCIAL_UPDATED_EVENT));
  } catch {}
  return getLocalVideoComments(videoId);
}
