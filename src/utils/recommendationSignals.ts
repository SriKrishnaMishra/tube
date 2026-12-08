import { ContentRecord, UserInteraction } from '../types';
import { getWatchHistory, WatchProgressItem } from './watchHistory';
import { getFollowedChannelIds, getSocialProfile } from './socialStore';
import { getFlashcards } from './flashcardStorage';
import { getAllNotes } from './devNotes';
import { getStoredCustomVideos } from './customVideoStorage';

const INTERACTIONS_STORAGE_KEY = 'devtube_user_interactions_v1';
const DELETED_VIDEO_IDS_KEY = 'deleted-video-ids';
export const SIGNALS_UPDATED_EVENT = 'devtube-recommendation-signals-updated';

const MAX_INTERACTIONS = 400;

export interface UnifiedSignalContext {
  interactions: UserInteraction[];
  watchHistory: WatchProgressItem[];
  completedVideoIds: Set<string>;
  followedChannelIds: Set<string>;
  likedVideoIds: Set<string>;
  savedVideoIds: Set<string>;
  dismissedVideoIds: Set<string>;
  deletedVideoIds: Set<string>;
  notedVideoIds: Set<string>;
  flashcardCategories: Map<string, number>;
  preferredRole: string;
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeInteractions(items: UserInteraction[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      INTERACTIONS_STORAGE_KEY,
      JSON.stringify(items.slice(-MAX_INTERACTIONS))
    );
  } catch {}
  window.dispatchEvent(new CustomEvent(SIGNALS_UPDATED_EVENT));
}

export function getStoredInteractions(): UserInteraction[] {
  const list = readJson<UserInteraction[]>(INTERACTIONS_STORAGE_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function getLikedVideoIdSet(interactions = getStoredInteractions()): Set<string> {
  const liked = new Set<string>();
  for (const item of interactions) {
    if (item.type === 'like') liked.add(item.videoId);
    else if (item.type === 'dismiss') liked.delete(item.videoId);
  }
  return liked;
}

export function getSavedVideoIdSet(interactions = getStoredInteractions()): Set<string> {
  const saved = new Set<string>();
  for (const item of interactions) {
    if (item.type === 'save') saved.add(item.videoId);
    else if (item.type === 'dismiss') saved.delete(item.videoId);
  }
  for (const cv of getStoredCustomVideos()) {
    if (cv?.videoId) saved.add(cv.videoId);
  }
  return saved;
}

export function getDismissedVideoIdSet(interactions = getStoredInteractions()): Set<string> {
  const dismissed = new Set<string>();
  for (const item of interactions) {
    if (item.type === 'dismiss') dismissed.add(item.videoId);
    else if (item.type === 'like' || item.type === 'save') dismissed.delete(item.videoId);
  }
  return dismissed;
}

export function recordVideoView(record: Pick<ContentRecord, 'videoId' | 'subcategoryId' | 'category'>): UserInteraction[] {
  if (!record?.videoId) return getStoredInteractions();
  const list = getStoredInteractions();
  // Deduplicate rapid repeated views within 2 minutes
  const recentSame = list.find(
    (x) => x.videoId === record.videoId && x.type === 'view' && Date.now() - x.timestamp < 120_000
  );
  if (recentSame) return list;
  const updated: UserInteraction[] = [
    ...list,
    {
      videoId: record.videoId,
      type: 'view',
      categoryId: record.subcategoryId,
      categoryName: record.category,
      timestamp: Date.now(),
    },
  ];
  writeInteractions(updated);
  return updated;
}

export function toggleLikeInteraction(record: Pick<ContentRecord, 'videoId' | 'subcategoryId' | 'category'>): {
  liked: boolean;
  interactions: UserInteraction[];
} {
  const list = getStoredInteractions();
  const likedSet = getLikedVideoIdSet(list);
  const currentlyLiked = likedSet.has(record.videoId);

  let updated: UserInteraction[];
  if (currentlyLiked) {
    // Cleanly remove 'like' entries instead of injecting a false 'dismiss' penalty
    updated = list.filter((x) => !(x.videoId === record.videoId && x.type === 'like'));
  } else {
    updated = [
      ...list.filter((x) => !(x.videoId === record.videoId && x.type === 'dismiss')),
      {
        videoId: record.videoId,
        type: 'like',
        categoryId: record.subcategoryId,
        categoryName: record.category,
        timestamp: Date.now(),
      },
    ];
  }
  writeInteractions(updated);
  return { liked: !currentlyLiked, interactions: updated };
}

export function toggleSaveInteraction(record: Pick<ContentRecord, 'videoId' | 'subcategoryId' | 'category'>): {
  saved: boolean;
  interactions: UserInteraction[];
} {
  const list = getStoredInteractions();
  const currentlySaved = list.some((x) => x.videoId === record.videoId && x.type === 'save');

  let updated: UserInteraction[];
  if (currentlySaved) {
    updated = list.filter((x) => !(x.videoId === record.videoId && x.type === 'save'));
  } else {
    updated = [
      ...list.filter((x) => !(x.videoId === record.videoId && x.type === 'dismiss')),
      {
        videoId: record.videoId,
        type: 'save',
        categoryId: record.subcategoryId,
        categoryName: record.category,
        timestamp: Date.now(),
      },
    ];
  }
  writeInteractions(updated);
  return { saved: !currentlySaved, interactions: updated };
}

export function dismissVideoInteraction(record: Pick<ContentRecord, 'videoId' | 'subcategoryId' | 'category'>): UserInteraction[] {
  const list = getStoredInteractions().filter(
    (x) => !(x.videoId === record.videoId && (x.type === 'like' || x.type === 'save'))
  );
  const updated: UserInteraction[] = [
    ...list,
    {
      videoId: record.videoId,
      type: 'dismiss',
      categoryId: record.subcategoryId,
      categoryName: record.category,
      timestamp: Date.now(),
    },
  ];
  writeInteractions(updated);
  return updated;
}

export function collectUnifiedSignalContext(
  explicitInteractions?: UserInteraction[]
): UnifiedSignalContext {
  const interactions = explicitInteractions ?? getStoredInteractions();
  const watchHistory = getWatchHistory();
  const completedVideoIds = new Set(watchHistory.filter((w) => w.completed).map((w) => w.videoId));

  const followedChannelIds = new Set(
    getFollowedChannelIds().map((id) => id.toLowerCase().trim())
  );

  const deletedRaw = readJson<string[]>(DELETED_VIDEO_IDS_KEY, []);
  const deletedVideoIds = new Set(Array.isArray(deletedRaw) ? deletedRaw : []);

  const allNotes = getAllNotes();
  const notedVideoIds = new Set(
    Object.values(allNotes)
      .filter((doc) => doc && ((doc.content && doc.content.trim().length > 0) || (doc.bookmarks && doc.bookmarks.length > 0)))
      .map((doc) => doc.videoId)
  );

  const flashcardCategories = new Map<string, number>();
  const now = Date.now();
  for (const card of getFlashcards()) {
    const key = (card.category || card.domain || '').toLowerCase().trim();
    if (!key) continue;
    const isDueOrLearning = card.status !== 'mastered' || card.nextReviewAt <= now;
    flashcardCategories.set(key, (flashcardCategories.get(key) || 0) + (isDueOrLearning ? 2 : 0.5));
  }

  const profile = getSocialProfile();
  return {
    interactions,
    watchHistory,
    completedVideoIds,
    followedChannelIds,
    likedVideoIds: getLikedVideoIdSet(interactions),
    savedVideoIds: getSavedVideoIdSet(interactions),
    dismissedVideoIds: getDismissedVideoIdSet(interactions),
    deletedVideoIds,
    notedVideoIds,
    flashcardCategories,
    preferredRole: profile?.role || 'Full-Stack & AI Engineer',
  };
}
