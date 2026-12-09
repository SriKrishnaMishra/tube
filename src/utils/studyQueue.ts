import { ContentRecord } from '../types';

const STUDY_QUEUE_KEY = 'devtube_study_queue_v1';
export const STUDY_QUEUE_UPDATED_EVENT = 'devtube-study-queue-updated';

export interface StudyQueueContext {
  type: 'playlist' | 'roadmap' | 'custom';
  id?: string;
  title: string;
}

export interface StudyQueueState {
  items: ContentRecord[];
  currentIndex: number;
  context?: StudyQueueContext;
  updatedAt: number;
}

const EMPTY_STATE: StudyQueueState = {
  items: [],
  currentIndex: 0,
  updatedAt: 0,
};

export function getStudyQueue(): StudyQueueState {
  if (typeof window === 'undefined') return EMPTY_STATE;
  try {
    const raw = localStorage.getItem(STUDY_QUEUE_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw);
    const items = Array.isArray(parsed?.items) ? parsed.items.filter((it: any) => it?.videoId) : [];
    const currentIndex = Math.max(
      0,
      Math.min(Number(parsed?.currentIndex) || 0, Math.max(0, items.length - 1))
    );
    return {
      items,
      currentIndex,
      context: parsed?.context,
      updatedAt: Number(parsed?.updatedAt) || 0,
    };
  } catch {
    return EMPTY_STATE;
  }
}

function saveStudyQueue(next: StudyQueueState): StudyQueueState {
  if (typeof window === 'undefined') return next;
  const clamped: StudyQueueState = {
    items: next.items.slice(0, 60),
    currentIndex: Math.max(0, Math.min(next.currentIndex, Math.max(0, next.items.length - 1))),
    context: next.context,
    updatedAt: Date.now(),
  };
  try {
    localStorage.setItem(STUDY_QUEUE_KEY, JSON.stringify(clamped));
    window.dispatchEvent(new CustomEvent(STUDY_QUEUE_UPDATED_EVENT, { detail: clamped }));
  } catch {}
  return clamped;
}

export function setStudyQueue(
  items: ContentRecord[],
  startIndex = 0,
  context?: StudyQueueContext
): StudyQueueState {
  const seen = new Set<string>();
  const unique = items.filter((it) => {
    if (!it?.videoId || seen.has(it.videoId)) return false;
    seen.add(it.videoId);
    return true;
  });
  return saveStudyQueue({
    items: unique,
    currentIndex: startIndex,
    context,
    updatedAt: Date.now(),
  });
}

export function addToStudyQueue(
  record: ContentRecord,
  position: 'end' | 'next' = 'end'
): { added: boolean; state: StudyQueueState } {
  if (!record?.videoId) return { added: false, state: getStudyQueue() };
  const current = getStudyQueue();
  const existingIdx = current.items.findIndex((it) => it.videoId === record.videoId);
  if (existingIdx !== -1) {
    return { added: false, state: current };
  }
  const items = [...current.items];
  if (position === 'next' && items.length > 0) {
    items.splice(Math.min(current.currentIndex + 1, items.length), 0, record);
  } else {
    items.push(record);
  }
  const state = saveStudyQueue({ ...current, items });
  return { added: true, state };
}

export function removeFromStudyQueue(videoId: string): StudyQueueState {
  const current = getStudyQueue();
  const removeIdx = current.items.findIndex((it) => it.videoId === videoId);
  if (removeIdx === -1) return current;
  const items = current.items.filter((it) => it.videoId !== videoId);
  let nextIdx = current.currentIndex;
  if (removeIdx < nextIdx) {
    nextIdx = Math.max(0, nextIdx - 1);
  } else if (nextIdx >= items.length) {
    nextIdx = Math.max(0, items.length - 1);
  }
  return saveStudyQueue({ ...current, items, currentIndex: nextIdx });
}

export function setStudyQueueActiveVideo(videoId: string): StudyQueueState {
  const current = getStudyQueue();
  const idx = current.items.findIndex((it) => it.videoId === videoId);
  if (idx === -1) return current;
  return saveStudyQueue({ ...current, currentIndex: idx });
}

export function clearStudyQueue(): StudyQueueState {
  return saveStudyQueue(EMPTY_STATE);
}
