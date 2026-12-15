export interface DevTubeSyncSnapshot {
  version: number;
  deviceId?: string;
  exportedAt: number;
  customVideos: any[];
  trackedPlaylists: Record<string, any>;
  watchHistory: any[];
  roadmaps: any[];
  flashcards: any[];
  studyStreak: any;
  theme?: string;
}

const SYNC_CODE_STORAGE_KEY = 'devtube_cloud_sync_code';
const DEVICE_ID_STORAGE_KEY = 'devtube_device_id';

export function getDeviceId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    let id = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (!id) {
      id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
    }
    return id;
  } catch {
    return 'web-client';
  }
}

export function getSavedSyncCode(): string {
  try {
    return localStorage.getItem(SYNC_CODE_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveSyncCode(code: string): void {
  try {
    localStorage.setItem(SYNC_CODE_STORAGE_KEY, code.trim().toUpperCase());
  } catch {}
}

function readJsonKey<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function buildSyncSnapshot(): DevTubeSyncSnapshot {
  return {
    version: 2,
    deviceId: getDeviceId(),
    exportedAt: Date.now(),
    customVideos: readJsonKey('devtube-custom-videos', []).slice(0, 60),
    trackedPlaylists: readJsonKey('tracked-channel-playlists', {}),
    watchHistory: readJsonKey('devtube_watch_history_v1', []).slice(0, 40),
    roadmaps: readJsonKey('devtube_custom_roadmaps_v1', []),
    flashcards: readJsonKey('devtube_flashcards_v1', []),
    studyStreak: readJsonKey('devtube_study_streak_v1', { streakDays: 0, totalReviews: 0 }),
    theme: localStorage.getItem('app-theme') || 'dark',
  };
}

export function applySyncSnapshot(snapshot: DevTubeSyncSnapshot): {
  videosMerged: number;
  cardsMerged: number;
  roadmapsMerged: number;
} {
  if (!snapshot || typeof snapshot !== 'object') {
    throw new Error('Invalid sync snapshot payload.');
  }

  let videosMerged = 0;
  let cardsMerged = 0;
  let roadmapsMerged = 0;

  if (Array.isArray(snapshot.customVideos) && snapshot.customVideos.length > 0) {
    const existing = readJsonKey<any[]>('devtube-custom-videos', []);
    const seen = new Set(existing.map((v) => v.videoId));
    const added = snapshot.customVideos.filter((v) => v?.videoId && !seen.has(v.videoId));
    videosMerged = added.length;
    localStorage.setItem('devtube-custom-videos', JSON.stringify([...added, ...existing].slice(0, 120)));
  }

  if (snapshot.trackedPlaylists && typeof snapshot.trackedPlaylists === 'object') {
    const existingPl = readJsonKey<Record<string, any[]>>('tracked-channel-playlists', {});
    const mergedPl: Record<string, any[]> = { ...existingPl };
    for (const [chId, lists] of Object.entries(snapshot.trackedPlaylists)) {
      if (!Array.isArray(lists)) continue;
      const cur = mergedPl[chId] || [];
      const seenPl = new Set(cur.map((p) => p.id));
      mergedPl[chId] = [...lists.filter((p) => p?.id && !seenPl.has(p.id)), ...cur];
    }
    localStorage.setItem('tracked-channel-playlists', JSON.stringify(mergedPl));
  }

  // Monotonic Conflict Resolution: keep max(local.currentTime, remote.currentTime) & latest lastWatchedAt
  if (Array.isArray(snapshot.watchHistory) && snapshot.watchHistory.length > 0) {
    const existingWh = readJsonKey<any[]>('devtube_watch_history_v1', []);
    const byVid = new Map<string, any>();
    for (const w of existingWh) {
      if (w?.videoId) byVid.set(w.videoId, w);
    }
    for (const remote of snapshot.watchHistory) {
      if (!remote?.videoId) continue;
      const local = byVid.get(remote.videoId);
      if (!local) {
        byVid.set(remote.videoId, remote);
      } else {
        const bestTime = Math.max(Number(local.currentTime || 0), Number(remote.currentTime || 0));
        const bestDuration = Math.max(Number(local.duration || 0), Number(remote.duration || 0));
        const bestPct =
          bestDuration > 0
            ? Math.min(100, Math.round((bestTime / bestDuration) * 100))
            : Math.max(Number(local.progressPercent || 0), Number(remote.progressPercent || 0));
        byVid.set(remote.videoId, {
          ...(Number(remote.lastWatchedAt || 0) > Number(local.lastWatchedAt || 0) ? remote : local),
          duration: bestDuration,
          currentTime: bestTime,
          progressPercent: bestPct,
          completed: Boolean(local.completed || remote.completed || bestPct >= 90),
          lastWatchedAt: Math.max(Number(local.lastWatchedAt || 0), Number(remote.lastWatchedAt || 0)),
        });
      }
    }
    const mergedHistory = Array.from(byVid.values())
      .sort((a, b) => Number(b.lastWatchedAt || 0) - Number(a.lastWatchedAt || 0))
      .slice(0, 100);
    localStorage.setItem('devtube_watch_history_v1', JSON.stringify(mergedHistory));
    window.dispatchEvent(new CustomEvent('devtube-watch-history-updated'));
  }

  if (Array.isArray(snapshot.roadmaps) && snapshot.roadmaps.length > 0) {
    const existingRm = readJsonKey<any[]>('devtube_custom_roadmaps_v1', []);
    const seenRm = new Set(existingRm.map((r) => r.id));
    const addedRm = snapshot.roadmaps.filter((r) => r?.id && !seenRm.has(r.id));
    roadmapsMerged = addedRm.length;
    localStorage.setItem('devtube_custom_roadmaps_v1', JSON.stringify([...addedRm, ...existingRm]));
  }

  // Union completed flashcard review logs monotonically by higher reviews & latest lastReviewedAt
  if (Array.isArray(snapshot.flashcards) && snapshot.flashcards.length > 0) {
    const existingFc = readJsonKey<any[]>('devtube_flashcards_v1', []);
    const byId = new Map<string, any>();
    for (const f of existingFc) {
      if (f?.id) byId.set(f.id, f);
    }
    for (const remoteFc of snapshot.flashcards) {
      if (!remoteFc?.id) continue;
      const localFc = byId.get(remoteFc.id);
      if (!localFc) {
        byId.set(remoteFc.id, remoteFc);
        cardsMerged += 1;
      } else if (
        Number(remoteFc.reviews || 0) > Number(localFc.reviews || 0) ||
        Number(remoteFc.lastReviewedAt || 0) > Number(localFc.lastReviewedAt || 0)
      ) {
        byId.set(remoteFc.id, {
          ...localFc,
          ...remoteFc,
          reviews: Math.max(Number(localFc.reviews || 0), Number(remoteFc.reviews || 0)),
          lastReviewedAt: Math.max(Number(localFc.lastReviewedAt || 0), Number(remoteFc.lastReviewedAt || 0)),
        });
      }
    }
    localStorage.setItem('devtube_flashcards_v1', JSON.stringify(Array.from(byId.values())));
  }

  if (snapshot.studyStreak && typeof snapshot.studyStreak === 'object') {
    const curStreak = readJsonKey<any>('devtube_study_streak_v1', { streakDays: 0, totalReviews: 0 });
    if ((snapshot.studyStreak.totalReviews || 0) > (curStreak.totalReviews || 0)) {
      localStorage.setItem('devtube_study_streak_v1', JSON.stringify(snapshot.studyStreak));
    }
  }

  window.dispatchEvent(new CustomEvent('devtube-custom-videos-updated'));
  window.dispatchEvent(new CustomEvent('devtube-flashcards-updated'));
  window.dispatchEvent(new CustomEvent('devtube-roadmaps-updated'));

  return { videosMerged, cardsMerged, roadmapsMerged };
}

export function exportPortableSyncToken(): string {
  const snapshot = buildSyncSnapshot();
  const json = JSON.stringify(snapshot);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function importPortableSyncToken(tokenOrUrl: string): {
  videosMerged: number;
  cardsMerged: number;
  roadmapsMerged: number;
} {
  let token = tokenOrUrl.trim();
  const urlMatch = token.match(/[?&]profileSync=([a-zA-Z0-9_-]+)/);
  if (urlMatch) token = urlMatch[1];

  const base64 = token.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const json = new TextDecoder().decode(bytes);
  return applySyncSnapshot(JSON.parse(json));
}

export async function pushCloudSyncCode(customCode?: string): Promise<{ success: boolean; code: string; backendStored: boolean }> {
  const code = (customCode || getSavedSyncCode() || `DEV-${Math.random().toString(36).slice(2, 6).toUpperCase()}`).toUpperCase();
  saveSyncCode(code);
  const snapshot = buildSyncSnapshot();
  try {
    const res = await fetch('/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, snapshot }),
    });
    if (res.ok) {
      const data = await res.json();
      return { success: true, code: data.code || code, backendStored: true };
    }
  } catch {}
  return { success: true, code, backendStored: false };
}

export async function pullCloudSyncCode(code: string): Promise<{
  success: boolean;
  code: string;
  merged?: { videosMerged: number; cardsMerged: number; roadmapsMerged: number };
  error?: string;
}> {
  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) return { success: false, code: '', error: 'Enter a sync code.' };
  saveSyncCode(cleanCode);
  try {
    const res = await fetch(`/api/sync/pull?code=${encodeURIComponent(cleanCode)}`);
    if (!res.ok) {
      return { success: false, code: cleanCode, error: 'Sync code not found on this server. Try pasting the Portable Sync Link.' };
    }
    const data = await res.json();
    if (!data?.success || !data?.snapshot) {
      return { success: false, code: cleanCode, error: data?.error || 'Sync code expired or not found.' };
    }
    const merged = applySyncSnapshot(data.snapshot);
    return { success: true, code: cleanCode, merged };
  } catch {
    return { success: false, code: cleanCode, error: 'Could not reach sync API.' };
  }
}
