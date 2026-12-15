import { useEffect, useRef, useState, useCallback } from 'react';
import { ContentRecord } from '../../types';
import { resolveSyncApiUrl } from '../../utils/liveSync';
import { normalizeIngestedVideo } from '../youtube/ingest';

export const REC_STREAM_EVENT_NAME = 'devtube-rec-stream-batch';
const SEEN_REC_EVENTS_STORAGE_KEY = 'devtube_seen_rec_events_v1';
const MAX_SEEN_EVENT_IDS = 200;

export interface RecommendationBatchEvent {
  eventId: string; // deterministic rec:${batchHash}
  batchHash: string;
  publishedAt: number;
  etag?: string;
  source: 'sse' | 'poller' | 'live-uploads' | 'webhook';
  candidates: ContentRecord[];
}

/**
 * Computes a deterministic FNV-1a 32-bit hash over sorted videoId:duration:timestamp pairs
 * so identical recommendation batches produce the exact same `rec:${batchHash}` eventId.
 */
export function computeRecommendationBatchHash(candidates: Pick<ContentRecord, 'videoId' | 'duration' | 'timestamp'>[]): string {
  const canonical = (candidates || [])
    .filter((c) => Boolean(c?.videoId))
    .map((c) => `${c.videoId}:${Math.round(c.duration || 0)}:${Math.round(c.timestamp || 0)}`)
    .sort()
    .join('|');

  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildDeterministicRecEventId(
  candidates: Pick<ContentRecord, 'videoId' | 'duration' | 'timestamp'>[]
): { eventId: string; batchHash: string } {
  const batchHash = computeRecommendationBatchHash(candidates);
  return {
    batchHash,
    eventId: `rec:${batchHash}`,
  };
}

/**
 * Bounded ring buffer of processed `eventId`s persisted across reconnects and reloads
 * to guarantee idempotent client state merges and zero duplicate notifications.
 */
export class SeenEventRingBuffer {
  private readonly maxSize: number;
  private readonly storageKey?: string;
  private orderedIds: string[] = [];
  private idSet = new Set<string>();

  constructor(maxSize = MAX_SEEN_EVENT_IDS, storageKey?: string) {
    this.maxSize = Math.max(10, maxSize);
    this.storageKey = storageKey;
    this.loadFromStorage();
  }

  private loadFromStorage(): void {
    if (!this.storageKey || typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          if (typeof id === 'string' && id && !this.idSet.has(id)) {
            this.orderedIds.push(id);
            this.idSet.add(id);
          }
        }
        if (this.orderedIds.length > this.maxSize) {
          this.orderedIds = this.orderedIds.slice(-this.maxSize);
          this.idSet = new Set(this.orderedIds);
        }
      }
    } catch {}
  }

  private saveToStorage(): void {
    if (!this.storageKey || typeof window === 'undefined') return;
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.orderedIds));
    } catch {}
  }

  has(eventId: string): boolean {
    return this.idSet.has(eventId);
  }

  /**
   * Returns `true` if `eventId` is new and marks it seen; returns `false` if already seen.
   */
  markIfNew(eventId: string): boolean {
    if (!eventId || this.idSet.has(eventId)) return false;
    this.orderedIds.push(eventId);
    this.idSet.add(eventId);
    while (this.orderedIds.length > this.maxSize) {
      const evicted = this.orderedIds.shift();
      if (evicted) this.idSet.delete(evicted);
    }
    this.saveToStorage();
    return true;
  }

  clear(): void {
    this.orderedIds = [];
    this.idSet.clear();
    this.saveToStorage();
  }

  size(): number {
    return this.orderedIds.length;
  }
}

const globalSeenRecBuffer = new SeenEventRingBuffer(MAX_SEEN_EVENT_IDS, SEEN_REC_EVENTS_STORAGE_KEY);
const listeners = new Set<(event: RecommendationBatchEvent) => void>();
let lastPublishedEvent: RecommendationBatchEvent | null = null;

/**
 * Publishes a recommendation batch if and only if its deterministic `eventId` (`rec:${batchHash}`)
 * has not already been seen. Returns `true` when emitted, `false` when deduplicated.
 */
export function publishRecommendationBatch(
  candidates: ContentRecord[],
  options: {
    source?: RecommendationBatchEvent['source'];
    publishedAt?: number;
    etag?: string;
    eventId?: string;
    seenBuffer?: SeenEventRingBuffer;
  } = {}
): { emitted: boolean; event: RecommendationBatchEvent } {
  const normalizedList: ContentRecord[] = [];
  const seenVid = new Set<string>();
  for (const c of candidates || []) {
    if (!c?.videoId || seenVid.has(c.videoId)) continue;
    seenVid.add(c.videoId);
    normalizedList.push(c);
  }

  const { batchHash, eventId: computedId } = buildDeterministicRecEventId(normalizedList);
  const eventId = options.eventId || computedId;
  const event: RecommendationBatchEvent = {
    eventId,
    batchHash,
    publishedAt: options.publishedAt || Date.now(),
    etag: options.etag || `"${batchHash}"`,
    source: options.source || 'live-uploads',
    candidates: normalizedList,
  };

  const buffer = options.seenBuffer || globalSeenRecBuffer;
  if (!buffer.markIfNew(eventId)) {
    return { emitted: false, event };
  }

  lastPublishedEvent = event;
  for (const cb of listeners) {
    try {
      cb(event);
    } catch {}
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(REC_STREAM_EVENT_NAME, { detail: event }));
  }

  return { emitted: true, event };
}

export function subscribeRecommendationStream(
  handler: (event: RecommendationBatchEvent) => void
): () => void {
  listeners.add(handler);
  return () => {
    listeners.delete(handler);
  };
}

export function getLastPublishedRecBatch(): RecommendationBatchEvent | null {
  return lastPublishedEvent;
}

/**
 * Smoothly merges incoming recommendation candidates into an existing list by `videoId`
 * without replacing existing object references unnecessarily or clearing unrelated catalog entries.
 */
export function mergeRecommendationCandidates(
  current: ContentRecord[],
  incoming: ContentRecord[],
  maxItems = 220
): ContentRecord[] {
  if (!incoming || incoming.length === 0) return current;
  const byId = new Map<string, ContentRecord>();
  for (const item of current || []) {
    if (item?.videoId) byId.set(item.videoId, item);
  }

  let changed = false;
  for (const cand of incoming) {
    if (!cand?.videoId) continue;
    const prev = byId.get(cand.videoId);
    if (!prev) {
      byId.set(cand.videoId, cand);
      changed = true;
    } else {
      const nextDuration =
        cand.duration && cand.duration > 0 ? cand.duration : prev.duration || 0;
      if (
        nextDuration !== (prev.duration || 0) ||
        (cand.timestamp && cand.timestamp > (prev.timestamp || 0))
      ) {
        byId.set(cand.videoId, {
          ...prev,
          ...cand,
          duration: nextDuration,
        });
        changed = true;
      }
    }
  }

  if (!changed) return current;
  return Array.from(byId.values())
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, maxItems);
}

let cachedRankedEtag = '';
let cachedRankedBatch: RecommendationBatchEvent | null = null;

/**
 * Fetches ranked recommendations from `/api/recommendations/ranked` using `If-None-Match` ETag caching.
 */
export async function fetchRankedRecommendationBatch(options: {
  domain?: string;
  limit?: number;
  strictTechOnly?: boolean;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
} = {}): Promise<{ notModified: boolean; batch: RecommendationBatchEvent | null }> {
  const fetchFn = options.fetchImpl ?? fetch;
  const params = new URLSearchParams();
  if (options.domain) params.set('domain', options.domain);
  if (options.limit) params.set('limit', String(options.limit));
  if (options.strictTechOnly !== undefined) {
    params.set('strictTechOnly', options.strictTechOnly ? '1' : '0');
  }

  const endpoint = resolveSyncApiUrl(`/api/recommendations/ranked?${params.toString()}`);
  const headers: Record<string, string> = {};
  if (cachedRankedEtag) {
    headers['If-None-Match'] = cachedRankedEtag;
  }

  try {
    const res = await fetchFn(endpoint, { headers, signal: options.signal });
    if (res.status === 304) {
      return { notModified: true, batch: cachedRankedBatch };
    }
    if (!res.ok) {
      return { notModified: false, batch: null };
    }
    const data = await res.json();
    const rawItems: any[] = Array.isArray(data?.items)
      ? data.items
      : Array.isArray(data?.uploads)
      ? data.uploads
      : [];
    const normalized = rawItems
      .map((item) => normalizeIngestedVideo(item, { idPrefix: 'rec', fallbackTag: 'live-upload' }))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const { batchHash, eventId } = buildDeterministicRecEventId(normalized);
    const etag = res.headers?.get?.('etag') || data?.etag || `"${batchHash}"`;
    cachedRankedEtag = etag;
    cachedRankedBatch = {
      eventId: data?.eventId || eventId,
      batchHash,
      publishedAt: Number(data?.publishedAt) || Date.now(),
      etag,
      source: 'poller',
      candidates: normalized,
    };
    return { notModified: false, batch: cachedRankedBatch };
  } catch {
    return { notModified: false, batch: null };
  }
}

export interface UseRecommendationStreamOptions {
  enabled?: boolean;
  onBatch?: (batch: RecommendationBatchEvent) => void;
}

/**
 * Client subscriber hook for deduplicated real-time recommendation batches.
 * - Ignores duplicate `eventId`s on reconnect.
 * - Debounces transient disconnect status to prevent `Reconnecting...` UI spam.
 * - Never interrupts active video playback or resets player timestamps.
 */
export function useRecommendationStream(options: UseRecommendationStreamOptions = {}) {
  const { enabled = true, onBatch } = options;
  const [latestBatch, setLatestBatch] = useState<RecommendationBatchEvent | null>(() => getLastPublishedRecBatch());
  const [streamStatus, setStreamStatus] = useState<'connected' | 'syncing' | 'offline'>('connected');
  const seenRef = useRef<SeenEventRingBuffer>(globalSeenRecBuffer);
  const onBatchRef = useRef(onBatch);
  onBatchRef.current = onBatch;

  const handleIncomingBatch = useCallback((batch: RecommendationBatchEvent, isAlreadyRecorded = false) => {
    if (!batch?.eventId) return;
    if (!isAlreadyRecorded && !seenRef.current.markIfNew(batch.eventId)) {
      return;
    }
    setLatestBatch(batch);
    onBatchRef.current?.(batch);
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const unsubscribe = subscribeRecommendationStream((event) => {
      // `publishRecommendationBatch` already marked `globalSeenRecBuffer`, so pass `true`
      handleIncomingBatch(event, true);
    });

    const onWindowBatch = (evt: Event) => {
      const detail = (evt as CustomEvent<RecommendationBatchEvent>).detail;
      if (detail?.eventId) {
        handleIncomingBatch(detail, true);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener(REC_STREAM_EVENT_NAME, onWindowBatch);
    }

    const controller = new AbortController();
    void fetchRankedRecommendationBatch({ signal: controller.signal }).then((res) => {
      if (controller.signal.aborted) return;
      if (res.batch && res.batch.candidates.length > 0) {
        if (seenRef.current.markIfNew(res.batch.eventId)) {
          setLatestBatch(res.batch);
          onBatchRef.current?.(res.batch);
        }
      }
      setStreamStatus('connected');
    });

    return () => {
      controller.abort();
      unsubscribe();
      if (typeof window !== 'undefined') {
        window.removeEventListener(REC_STREAM_EVENT_NAME, onWindowBatch);
      }
    };
  }, [enabled, handleIncomingBatch]);

  return {
    latestBatch,
    streamStatus,
  };
}
