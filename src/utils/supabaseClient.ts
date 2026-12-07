/// <reference types="vite/client" />
import { createClient, type AuthChangeEvent, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { StudyFlashcard } from './flashcardStorage';
import {
  getFollowedChannelIds,
  getSocialProfile,
  SOCIAL_UPDATED_EVENT,
  type SocialProfile,
  type VideoDiscussionComment,
} from './socialStore';
import type { WatchProgressItem } from './watchHistory';

const PROFILE_KEY = 'devtube_social_profile_v1';
const FOLLOWING_KEY = 'devtube_followed_channels_v1';
const COMMENTS_KEY = 'devtube_video_discussions_v1';
const WATCH_HISTORY_KEY = 'devtube_watch_history_v1';
const FLASHCARDS_KEY = 'devtube_flashcards_v1';

export interface CloudAuthActionResult {
  ok: boolean;
  configured: boolean;
  message?: string;
  error?: string;
  url?: string;
}

export interface CloudFollowSyncResult {
  ok: boolean;
  configured: boolean;
  authenticated: boolean;
  source: 'supabase' | 'localStorage';
  channelId: string;
  following: boolean;
  ids: string[];
  error?: string;
}

export interface CloudCommentSyncResult {
  ok: boolean;
  configured: boolean;
  authenticated: boolean;
  source: 'supabase' | 'localStorage';
  commentId: string;
  error?: string;
}

export interface CloudProfileSnapshot {
  configured: boolean;
  authenticated: boolean;
  source: 'supabase' | 'localStorage';
  syncedAt: number;
  userId?: string;
  email?: string;
  profile: SocialProfile;
  followedChannelIds: string[];
  comments: VideoDiscussionComment[];
  watchProgress: WatchProgressItem[];
  flashcards: StudyFlashcard[];
  error?: string;
}

let cachedClient: SupabaseClient | null = null;
let cachedEnvSignature = '';

function readEnvVars(): { url: string; anonKey: string } {
  const rawUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const rawKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  return { url: rawUrl, anonKey: rawKey };
}

function isPlaceholderValue(val: string): boolean {
  const lower = val.toLowerCase();
  return (
    !lower ||
    lower.includes('your_supabase') ||
    lower.includes('your-project') ||
    lower.includes('example.supabase.co')
  );
}

/**
 * Returns true when both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
 * are set to non-placeholder values.
 */
export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = readEnvVars();
  if (isPlaceholderValue(url) || isPlaceholderValue(anonKey)) {
    return false;
  }
  return /^https?:\/\/.+/i.test(url);
}

/**
 * Lazily creates and returns a singleton Supabase browser client,
 * or null when Supabase env vars are not yet configured.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }
  const { url, anonKey } = readEnvVars();
  const signature = `${url}::${anonKey}`;
  if (cachedClient && cachedEnvSignature === signature) {
    return cachedClient;
  }
  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  cachedEnvSignature = signature;
  return cachedClient;
}

function readLocalJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJson(key: string, value: unknown, eventName?: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    if (eventName) {
      window.dispatchEvent(new CustomEvent(eventName));
    }
  } catch {}
}

function readAllLocalCommentsFlat(): VideoDiscussionComment[] {
  const map = readLocalJson<Record<string, VideoDiscussionComment[]>>(COMMENTS_KEY, {});
  if (!map || typeof map !== 'object') return [];
  return Object.values(map).flat().filter(Boolean);
}

/**
 * Sends a passwordless Magic Link OTP email via Supabase Auth.
 * Gracefully no-ops if Supabase is not configured.
 */
export async function signInWithMagicLink(email: string): Promise<CloudAuthActionResult> {
  const cleanEmail = email.trim();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return {
      ok: false,
      configured: isSupabaseConfigured(),
      error: 'Please enter a valid email address.',
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      configured: false,
      error: 'Supabase is not configured yet. Continuing in localStorage mode.',
    };
  }

  try {
    const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
    const { error } = await client.auth.signInWithOtp({
      email: cleanEmail,
      options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
    });
    if (error) {
      return { ok: false, configured: true, error: error.message };
    }
    return {
      ok: true,
      configured: true,
      message: `Magic link sent to ${cleanEmail}. Check your inbox to finish signing in.`,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Failed to send magic link.',
    };
  }
}

/**
 * Starts Google OAuth sign-in via Supabase Auth.
 * Gracefully no-ops if Supabase is not configured.
 */
export async function signInWithGoogleOAuth(): Promise<CloudAuthActionResult> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      configured: false,
      error: 'Supabase is not configured yet. Continuing in localStorage mode.',
    };
  }

  try {
    const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: redirectTo ? { redirectTo } : undefined,
    });
    if (error) {
      return { ok: false, configured: true, error: error.message };
    }
    return {
      ok: true,
      configured: true,
      url: data?.url,
      message: 'Redirecting to Google sign-in...',
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Google OAuth sign-in failed.',
    };
  }
}

/**
 * Signs out the active Supabase cloud session.
 * Gracefully no-ops when unconfigured.
 */
export async function signOutCloudUser(): Promise<CloudAuthActionResult> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: true,
      configured: false,
      message: 'Signed out (local-only mode).',
    };
  }

  try {
    const { error } = await client.auth.signOut();
    if (error) {
      return { ok: false, configured: true, error: error.message };
    }
    return { ok: true, configured: true, message: 'Signed out of DevTube Cloud.' };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Sign-out failed.',
    };
  }
}

/**
 * Returns the currently authenticated Supabase User, or null if unconfigured / signed out.
 */
export async function getCloudUser(): Promise<User | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  try {
    const { data, error } = await client.auth.getUser();
    if (error) return null;
    return data.user ?? null;
  } catch {
    return null;
  }
}

/**
 * Subscribes to Supabase auth state changes; returns an unsubscribe function.
 */
export function onCloudAuthStateChange(
  callback: (event: AuthChangeEvent, session: Session | null) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};
  const {
    data: { subscription },
  } = client.auth.onAuthStateChange(callback);
  return () => subscription.unsubscribe();
}

/**
 * Persists a channel follow/unfollow state to localStorage and, when configured
 * and signed in, syncs to the Supabase `channel_follows` table.
 */
export async function syncCloudFollow(
  channelId: string,
  following: boolean
): Promise<CloudFollowSyncResult> {
  const current = getFollowedChannelIds();
  const nextIds = following
    ? [channelId, ...current.filter((id) => id !== channelId)]
    : current.filter((id) => id !== channelId);

  writeLocalJson(FOLLOWING_KEY, nextIds, SOCIAL_UPDATED_EVENT);

  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: true,
      configured: false,
      authenticated: false,
      source: 'localStorage',
      channelId,
      following,
      ids: nextIds,
    };
  }

  const user = await getCloudUser();
  if (!user) {
    return {
      ok: true,
      configured: true,
      authenticated: false,
      source: 'localStorage',
      channelId,
      following,
      ids: nextIds,
    };
  }

  try {
    if (following) {
      const { error } = await client.from('channel_follows').upsert(
        {
          user_id: user.id,
          channel_id: channelId,
        },
        { onConflict: 'user_id,channel_id' }
      );
      if (error) throw error;
    } else {
      const { error } = await client
        .from('channel_follows')
        .delete()
        .eq('user_id', user.id)
        .eq('channel_id', channelId);
      if (error) throw error;
    }

    return {
      ok: true,
      configured: true,
      authenticated: true,
      source: 'supabase',
      channelId,
      following,
      ids: nextIds,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      authenticated: true,
      source: 'localStorage',
      channelId,
      following,
      ids: nextIds,
      error: err instanceof Error ? err.message : 'Failed to sync follow state to cloud.',
    };
  }
}

/**
 * Persists a video discussion comment to localStorage fallback and, when
 * configured and signed in, upserts it into the Supabase `video_comments` table.
 */
export async function syncCloudComment(
  comment: VideoDiscussionComment
): Promise<CloudCommentSyncResult> {
  const allMap = readLocalJson<Record<string, VideoDiscussionComment[]>>(COMMENTS_KEY, {});
  const existing = Array.isArray(allMap[comment.videoId]) ? allMap[comment.videoId] : [];
  const filtered = existing.filter((item) => item.id !== comment.id);
  allMap[comment.videoId] = [comment, ...filtered];
  writeLocalJson(COMMENTS_KEY, allMap, SOCIAL_UPDATED_EVENT);

  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: true,
      configured: false,
      authenticated: false,
      source: 'localStorage',
      commentId: comment.id,
    };
  }

  const user = await getCloudUser();
  if (!user) {
    return {
      ok: true,
      configured: true,
      authenticated: false,
      source: 'localStorage',
      commentId: comment.id,
    };
  }

  try {
    const { error } = await client.from('video_comments').upsert(
      {
        id: comment.id,
        user_id: user.id,
        video_id: comment.videoId,
        author_name: comment.authorName,
        author_handle: comment.authorHandle,
        author_role: comment.authorRole ?? null,
        body: comment.text,
        timestamp_seconds: comment.timestampSeconds ?? null,
        code_snippet: comment.codeSnippet ?? null,
        upvotes: comment.upvotes ?? 1,
        created_at: new Date(comment.createdAt || Date.now()).toISOString(),
      },
      { onConflict: 'id' }
    );
    if (error) throw error;

    return {
      ok: true,
      configured: true,
      authenticated: true,
      source: 'supabase',
      commentId: comment.id,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      authenticated: true,
      source: 'localStorage',
      commentId: comment.id,
      error: err instanceof Error ? err.message : 'Failed to sync comment to cloud.',
    };
  }
}

/**
 * Pulls the authenticated user's profile, channel follows, comments, watch progress,
 * and flashcards from Supabase and merges them non-destructively into localStorage.
 * Falls back cleanly to localStorage state if unconfigured or signed out.
 */
export async function pullCloudProfileSnapshot(): Promise<CloudProfileSnapshot> {
  const localProfile = getSocialProfile();
  const localFollows = getFollowedChannelIds();
  const localComments = readAllLocalCommentsFlat();
  const localWatch = readLocalJson<WatchProgressItem[]>(WATCH_HISTORY_KEY, []);
  const localFlashcards = readLocalJson<StudyFlashcard[]>(FLASHCARDS_KEY, []);

  const client = getSupabaseClient();
  if (!client) {
    return {
      configured: false,
      authenticated: false,
      source: 'localStorage',
      syncedAt: Date.now(),
      profile: localProfile,
      followedChannelIds: localFollows,
      comments: localComments,
      watchProgress: localWatch,
      flashcards: localFlashcards,
    };
  }

  const user = await getCloudUser();
  if (!user) {
    return {
      configured: true,
      authenticated: false,
      source: 'localStorage',
      syncedAt: Date.now(),
      profile: localProfile,
      followedChannelIds: localFollows,
      comments: localComments,
      watchProgress: localWatch,
      flashcards: localFlashcards,
    };
  }

  try {
    const [profileRes, followsRes, commentsRes, watchRes, flashcardsRes] = await Promise.all([
      client.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      client.from('channel_follows').select('channel_id').eq('user_id', user.id),
      client
        .from('video_comments')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(100),
      client
        .from('watch_progress')
        .select('*')
        .eq('user_id', user.id)
        .order('last_watched_at', { ascending: false })
        .limit(60),
      client
        .from('flashcards')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(200),
    ]);

    let mergedProfile = localProfile;
    if (profileRes.data) {
      mergedProfile = {
        handle: profileRes.data.handle || localProfile.handle,
        displayName: profileRes.data.display_name || localProfile.displayName,
        role: profileRes.data.role || localProfile.role,
        cityOrCountry: profileRes.data.city_or_country || localProfile.cityOrCountry,
      };
      writeLocalJson(PROFILE_KEY, mergedProfile);
    }

    const cloudFollowIds = Array.isArray(followsRes.data)
      ? followsRes.data.map((r) => String(r.channel_id)).filter(Boolean)
      : [];
    const mergedFollows = Array.from(new Set([...cloudFollowIds, ...localFollows]));
    writeLocalJson(FOLLOWING_KEY, mergedFollows, SOCIAL_UPDATED_EVENT);

    const cloudComments: VideoDiscussionComment[] = Array.isArray(commentsRes.data)
      ? commentsRes.data.map((row) => ({
          id: String(row.id),
          videoId: String(row.video_id),
          authorName: String(row.author_name || mergedProfile.displayName),
          authorHandle: String(row.author_handle || mergedProfile.handle),
          authorRole: row.author_role ? String(row.author_role) : undefined,
          text: String(row.body || ''),
          timestampSeconds:
            typeof row.timestamp_seconds === 'number' ? row.timestamp_seconds : undefined,
          codeSnippet: row.code_snippet ? String(row.code_snippet) : undefined,
          upvotes: typeof row.upvotes === 'number' ? row.upvotes : 1,
          createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
        }))
      : [];

    if (cloudComments.length > 0) {
      const existingMap = readLocalJson<Record<string, VideoDiscussionComment[]>>(COMMENTS_KEY, {});
      for (const cmt of cloudComments) {
        const list = Array.isArray(existingMap[cmt.videoId]) ? existingMap[cmt.videoId] : [];
        if (!list.some((item) => item.id === cmt.id)) {
          existingMap[cmt.videoId] = [cmt, ...list];
        }
      }
      writeLocalJson(COMMENTS_KEY, existingMap, SOCIAL_UPDATED_EVENT);
    }

    const cloudWatch: WatchProgressItem[] = Array.isArray(watchRes.data)
      ? watchRes.data.map((row) => ({
          videoId: String(row.video_id),
          id: String(row.video_id),
          title: String(row.title || 'Untitled Video'),
          channel: String(row.channel || 'DevTube'),
          thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : undefined,
          category: row.category ? String(row.category) : undefined,
          domain: row.domain ? String(row.domain) : undefined,
          duration: Number(row.duration_seconds || 600),
          currentTime: Number(row.current_time_seconds || 0),
          progressPercent: Number(row.progress_percent || 0),
          lastWatchedAt: row.last_watched_at ? new Date(row.last_watched_at).getTime() : Date.now(),
          completed: Boolean(row.completed),
        }))
      : [];

    const watchByVideo = new Map<string, WatchProgressItem>();
    for (const item of [...localWatch, ...cloudWatch]) {
      const prev = watchByVideo.get(item.videoId);
      if (!prev || item.lastWatchedAt > prev.lastWatchedAt) {
        watchByVideo.set(item.videoId, item);
      }
    }
    const mergedWatch = Array.from(watchByVideo.values())
      .sort((a, b) => b.lastWatchedAt - a.lastWatchedAt)
      .slice(0, 60);
    if (cloudWatch.length > 0) {
      writeLocalJson(WATCH_HISTORY_KEY, mergedWatch, 'devtube-watch-history-updated');
    }

    const cloudFlashcards: StudyFlashcard[] = Array.isArray(flashcardsRes.data)
      ? flashcardsRes.data.map((row) => ({
          id: String(row.id),
          front: String(row.front),
          back: String(row.back),
          domain: String(row.domain),
          category: String(row.category || 'Core Engineering'),
          videoId: row.video_id ? String(row.video_id) : undefined,
          videoTitle: row.video_title ? String(row.video_title) : undefined,
          status:
            row.status === 'learning' || row.status === 'mastered' ? row.status : 'new',
          reviews: Number(row.reviews || 0),
          lastReviewedAt: row.last_reviewed_at
            ? new Date(row.last_reviewed_at).getTime()
            : undefined,
          nextReviewAt: row.next_review_at ? new Date(row.next_review_at).getTime() : Date.now(),
          createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
        }))
      : [];

    const seenCards = new Set(localFlashcards.map((c) => c.id));
    const mergedFlashcards = [
      ...cloudFlashcards.filter((c) => !seenCards.has(c.id)),
      ...localFlashcards,
    ];
    if (cloudFlashcards.length > 0) {
      writeLocalJson(FLASHCARDS_KEY, mergedFlashcards, 'devtube-flashcards-updated');
    }

    const mergedComments = readAllLocalCommentsFlat();

    return {
      configured: true,
      authenticated: true,
      source: 'supabase',
      syncedAt: Date.now(),
      userId: user.id,
      email: user.email,
      profile: mergedProfile,
      followedChannelIds: mergedFollows,
      comments: mergedComments,
      watchProgress: mergedWatch,
      flashcards: mergedFlashcards,
    };
  } catch (err) {
    return {
      configured: true,
      authenticated: true,
      source: 'localStorage',
      syncedAt: Date.now(),
      userId: user.id,
      email: user.email,
      profile: localProfile,
      followedChannelIds: localFollows,
      comments: localComments,
      watchProgress: localWatch,
      flashcards: localFlashcards,
      error: err instanceof Error ? err.message : 'Failed to pull Supabase snapshot.',
    };
  }
}
