import { DOMAINS } from '../taxonomy';

export const FLASHCARD_DOMAINS: string[] = DOMAINS.map((d) => d.name);

export interface StudyFlashcard {
  id: string;
  front: string;
  back: string;
  domain: string;
  category: string;
  videoId?: string;
  videoTitle?: string;
  timestamp?: number;
  status: 'new' | 'learning' | 'mastered';
  reviews: number;
  lastReviewedAt?: number;
  nextReviewAt: number;
  createdAt: number;
}

export interface StudyStreakState {
  streakDays: number;
  lastStudyDate: string; // YYYY-MM-DD
  totalReviews: number;
}

const CARDS_KEY = 'devtube_flashcards_v1';
const STREAK_KEY = 'devtube_study_streak_v1';
export const FLASHCARDS_UPDATED_EVENT = 'devtube-flashcards-updated';

const SEED_FLASHCARDS: StudyFlashcard[] = [
  {
    id: 'fc-seed-1',
    front: 'In Transformers, why do we scale dot-product attention scores by 1 / √d_k?',
    back: 'Large key dimensions push dot products into extreme regions where softmax gradients vanish. Dividing by √d_k keeps variance at ~1 for stable backpropagation.',
    domain: 'AI & Machine Learning',
    category: 'Generative AI, LLMs & Foundation Models',
    videoId: 'wjZofJX0v4M',
    videoTitle: 'Transformers (how LLMs work) explained visually',
    status: 'learning',
    reviews: 2,
    nextReviewAt: Date.now(),
    createdAt: Date.now() - 86400000 * 3,
  },
  {
    id: 'fc-seed-2',
    front: 'When should a React component isolate side-effects above conditional early returns?',
    back: 'Always. Calling useEffect/useState below an early return violates React Rules of Hooks (Error #310) when conditional branches change hook call order between renders.',
    domain: 'Web Development',
    category: 'Frontend frameworks (React, Vue, Svelte)',
    status: 'mastered',
    reviews: 4,
    nextReviewAt: Date.now() + 86400000 * 5,
    createdAt: Date.now() - 86400000 * 4,
  },
  {
    id: 'fc-seed-3',
    front: 'What problem does Consistent Hashing solve in distributed caches (Redis/CDN)?',
    back: 'When adding or removing a cache node, regular modulo hashing remaps almost every key. Consistent hashing only remaps ~(K / N) keys.',
    domain: 'Software Engineering Practice',
    category: 'System Design Interview (HLD & LLD)',
    status: 'new',
    reviews: 0,
    nextReviewAt: Date.now(),
    createdAt: Date.now() - 86400000 * 2,
  },
  {
    id: 'fc-seed-4',
    front: 'What is the difference between a Docker ENTRYPOINT and CMD?',
    back: 'ENTRYPOINT defines the executable always run by the container; CMD provides default arguments that can be overridden cleanly via `docker run <image> <args>`.',
    domain: 'Cloud & DevOps',
    category: 'Docker & Containerization',
    status: 'new',
    reviews: 0,
    nextReviewAt: Date.now(),
    createdAt: Date.now() - 86400000,
  },
  {
    id: 'fc-seed-5',
    front: 'Why does Rust reject two simultaneous mutable references (&mut T) at compile time?',
    back: 'To eliminate data races and dangling pointer aliasing at compile time without needing a garbage collector.',
    domain: 'Programming Languages',
    category: 'Rust Systems Programming',
    status: 'new',
    reviews: 0,
    nextReviewAt: Date.now(),
    createdAt: Date.now() - 86400000,
  },
  {
    id: 'fc-seed-6',
    front: 'How does B-Tree indexing speed up PostgreSQL WHERE range queries?',
    back: 'Keys are stored sorted across balanced logarithmic-height pages (`O(log N)` lookups) with doubly-linked leaf siblings for fast ordered scans.',
    domain: 'Security & Data',
    category: 'SQL Databases (PostgreSQL, MySQL)',
    status: 'learning',
    reviews: 1,
    nextReviewAt: Date.now(),
    createdAt: Date.now() - 86400000,
  },
];

export function getFlashcards(): StudyFlashcard[] {
  if (typeof window === 'undefined') return SEED_FLASHCARDS;
  try {
    const raw = localStorage.getItem(CARDS_KEY);
    if (!raw) {
      localStorage.setItem(CARDS_KEY, JSON.stringify(SEED_FLASHCARDS));
      return SEED_FLASHCARDS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : SEED_FLASHCARDS;
  } catch {
    return SEED_FLASHCARDS;
  }
}

export function saveFlashcards(cards: StudyFlashcard[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CARDS_KEY, JSON.stringify(cards));
    window.dispatchEvent(new CustomEvent(FLASHCARDS_UPDATED_EVENT));
  } catch {}
}

export function addFlashcard(input: {
  front: string;
  back: string;
  domain?: string;
  category?: string;
  videoId?: string;
  videoTitle?: string;
  timestamp?: number;
}): StudyFlashcard {
  const cards = getFlashcards();
  const card: StudyFlashcard = {
    id: `fc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    front: input.front.trim(),
    back: input.back.trim(),
    domain: input.domain || FLASHCARD_DOMAINS[0],
    category: input.category || 'Core Engineering',
    videoId: input.videoId,
    videoTitle: input.videoTitle,
    timestamp: typeof input.timestamp === 'number' && input.timestamp >= 0 ? Math.floor(input.timestamp) : undefined,
    status: 'new',
    reviews: 0,
    nextReviewAt: Date.now(),
    createdAt: Date.now(),
  };
  saveFlashcards([card, ...cards]);
  return card;
}

export function addTranscriptFlashcardsBatch(
  items: Array<{ front: string; back: string; timestamp?: number }>,
  meta: { videoId: string; videoTitle: string; domain?: string; category?: string }
): { addedCount: number; cards: StudyFlashcard[] } {
  const existing = getFlashcards();
  const seenKeys = new Set(
    existing
      .filter((c) => c.videoId === meta.videoId)
      .map((c) => c.front.trim().toLowerCase())
  );

  const created: StudyFlashcard[] = [];
  const now = Date.now();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const front = (it.front || '').trim();
    const back = (it.back || '').trim();
    if (!front || !back || seenKeys.has(front.toLowerCase())) continue;
    seenKeys.add(front.toLowerCase());
    created.push({
      id: `fc-${now}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      front,
      back,
      domain: meta.domain || FLASHCARD_DOMAINS[0],
      category: meta.category || 'Core Engineering',
      videoId: meta.videoId,
      videoTitle: meta.videoTitle,
      timestamp: typeof it.timestamp === 'number' && it.timestamp >= 0 ? Math.floor(it.timestamp) : 0,
      status: 'new',
      reviews: 0,
      nextReviewAt: now,
      createdAt: now,
    });
  }

  if (created.length > 0) {
    saveFlashcards([...created, ...existing]);
  }
  return { addedCount: created.length, cards: created };
}

export function getStudyStreak(): StudyStreakState {
  if (typeof window === 'undefined') {
    return { streakDays: 1, lastStudyDate: new Date().toISOString().slice(0, 10), totalReviews: 0 };
  }
  try {
    const raw = localStorage.getItem(STREAK_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { streakDays: 0, lastStudyDate: '', totalReviews: 0 };
}

function recordStudyReview(): StudyStreakState {
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const cur = getStudyStreak();
  let streakDays = cur.streakDays || 0;
  if (cur.lastStudyDate === today) {
    streakDays = Math.max(1, streakDays);
  } else if (cur.lastStudyDate === yesterday) {
    streakDays += 1;
  } else {
    streakDays = 1;
  }
  const updated: StudyStreakState = {
    streakDays,
    lastStudyDate: today,
    totalReviews: (cur.totalReviews || 0) + 1,
  };
  try {
    localStorage.setItem(STREAK_KEY, JSON.stringify(updated));
  } catch {}
  return updated;
}

export function reviewFlashcard(id: string, rating: 'again' | 'good' | 'mastered'): StudyFlashcard[] {
  const cards = getFlashcards();
  const dayMs = 86400000;
  const updated = cards.map((c) => {
    if (c.id !== id) return c;
    const status: StudyFlashcard['status'] =
      rating === 'again'
        ? 'learning'
        : rating === 'mastered'
        ? 'mastered'
        : c.reviews >= 2
        ? 'mastered'
        : 'learning';
    const interval = rating === 'again' ? 0.25 * dayMs : rating === 'good' ? 2 * dayMs : 7 * dayMs;
    return {
      ...c,
      status,
      reviews: (c.reviews || 0) + 1,
      lastReviewedAt: Date.now(),
      nextReviewAt: Date.now() + interval,
    };
  });
  recordStudyReview();
  saveFlashcards(updated);
  return updated;
}

export function deleteFlashcard(id: string): StudyFlashcard[] {
  const updated = getFlashcards().filter((c) => c.id !== id);
  saveFlashcards(updated);
  return updated;
}
