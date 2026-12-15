import JSZip from 'jszip';
import { VideoNoteDoc } from './devNotes';
import { StudyFlashcard } from './flashcardStorage';
import { CurriculumRoadmap } from '../types';
import { WatchProgressItem, formatDuration } from './watchHistory';

export interface DevTubeVaultPayload {
  schemaVersion: number;
  exportedAt: string;
  watchHistory: WatchProgressItem[];
  notes: Record<string, VideoNoteDoc>;
  flashcards: StudyFlashcard[];
  studyStreak: Record<string, unknown>;
  roadmaps: CurriculumRoadmap[];
  habitTracker: Record<string, unknown> | null;
  dailyActions: unknown[];
  watchLaterIds: string[];
  userPreferences: Record<string, unknown> | null;
  customVideos: unknown[];
  trackedChannels: unknown[];
  trackedPlaylists: Record<string, unknown>;
  followedChannelIds: string[];
  theme: string;
}

function safeReadJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function slugifyFileName(name: string, fallback = 'item'): string {
  const clean = (name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || fallback;
}

function triggerDownload(blob: Blob, filename: string): void {
  if (typeof window === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildVaultPayload(): DevTubeVaultPayload {
  return {
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    watchHistory: safeReadJson<WatchProgressItem[]>('devtube_watch_history_v1', []),
    notes: safeReadJson<Record<string, VideoNoteDoc>>('devtube_developer_notes_v1', {}),
    flashcards: safeReadJson<StudyFlashcard[]>('devtube_flashcards_v1', []),
    studyStreak: safeReadJson<Record<string, unknown>>('devtube_study_streak_v1', {}),
    roadmaps: safeReadJson<CurriculumRoadmap[]>('devtube_custom_roadmaps_v1', []),
    habitTracker: safeReadJson<Record<string, unknown> | null>('devtube_daily_habit_v1', null),
    dailyActions: safeReadJson<unknown[]>('devtube_daily_actions_v1', []),
    watchLaterIds: safeReadJson<string[]>('devtube_watch_later_ids_v1', []),
    userPreferences: safeReadJson<Record<string, unknown> | null>('devtube_user_prefs_v1', null),
    customVideos: safeReadJson<unknown[]>('devtube-custom-videos', []),
    trackedChannels: safeReadJson<unknown[]>('tracked-youtube-channels', []),
    trackedPlaylists: safeReadJson<Record<string, unknown>>('tracked-channel-playlists', {}),
    followedChannelIds: safeReadJson<string[]>('devtube_followed_channel_ids_v1', []),
    theme: (typeof window !== 'undefined' && localStorage.getItem('app-theme')) || 'dark',
  };
}

export function getVaultStats(): {
  notesCount: number;
  flashcardsCount: number;
  watchHistoryCount: number;
  roadmapsCount: number;
  customVideosCount: number;
} {
  const payload = buildVaultPayload();
  return {
    notesCount: Object.keys(payload.notes || {}).length,
    flashcardsCount: Array.isArray(payload.flashcards) ? payload.flashcards.length : 0,
    watchHistoryCount: Array.isArray(payload.watchHistory) ? payload.watchHistory.length : 0,
    roadmapsCount: Array.isArray(payload.roadmaps) ? payload.roadmaps.length : 0,
    customVideosCount: Array.isArray(payload.customVideos) ? payload.customVideos.length : 0,
  };
}

export function exportVaultJson(): void {
  const payload = buildVaultPayload();
  const dateStamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, `devtube-vault-${dateStamp}.json`);
}

export async function exportVaultMarkdownZip(): Promise<void> {
  const payload = buildVaultPayload();
  const zip = new JSZip();
  const dateStamp = new Date().toISOString().slice(0, 10);

  const readmeLines = [
    '# DevTube Local-First Knowledge Vault',
    `Exported: ${payload.exportedAt}`,
    '',
    '## Summary',
    `- Watch History Sessions: ${payload.watchHistory.length}`,
    `- Video Note Documents: ${Object.keys(payload.notes).length}`,
    `- Spaced-Repetition Flashcards: ${payload.flashcards.length}`,
    `- Curriculum Roadmaps: ${payload.roadmaps.length}`,
    '',
    '## Watch History',
    ...payload.watchHistory.map(
      (h) =>
        `- [${h.completed ? 'x' : ' '}] **${h.title}** (${h.channel}) — ${formatDuration(h.currentTime)} / ${formatDuration(h.duration)} (${h.progressPercent}%)`
    ),
  ];
  zip.file('README.md', readmeLines.join('\n'));

  const notesFolder = zip.folder('notes');
  for (const doc of Object.values(payload.notes)) {
    const fileSlug = `${slugifyFileName(doc.videoTitle, doc.videoId)}-${doc.videoId}`;
    const lines = [
      `# ${doc.videoTitle}`,
      `- Channel: ${doc.channel}`,
      `- Video ID: \`${doc.videoId}\``,
      `- URL: https://www.youtube.com/watch?v=${doc.videoId}`,
      `- Updated: ${new Date(doc.updatedAt).toISOString()}`,
      '',
      '## Timestamp Bookmarks',
      ...(doc.bookmarks.length > 0
        ? doc.bookmarks.flatMap((bm) => [
            `### [${bm.formattedTime}](https://www.youtube.com/watch?v=${doc.videoId}&t=${bm.timestamp}s) — ${bm.text}`,
            ...(bm.codeSnippet ? ['```bash', bm.codeSnippet, '```'] : []),
            '',
          ])
        : ['_No timestamp bookmarks yet._']),
      '',
      '## Markdown Notes',
      doc.content || '_No notes written yet._',
      '',
    ];
    notesFolder?.file(`${fileSlug}.md`, lines.join('\n'));
  }

  const cardLines = [
    '# DevTube Spaced-Repetition Flashcards',
    '',
    ...payload.flashcards.flatMap((c) => [
      `### ${c.front}`,
      `- Domain: ${c.domain} | Status: \`${c.status}\` | Reviews: ${c.reviews}`,
      ...(c.videoId
        ? [
            `- Source: [${c.videoTitle || c.videoId}](https://www.youtube.com/watch?v=${c.videoId}${
              typeof c.timestamp === 'number' && c.timestamp > 0 ? `&t=${c.timestamp}s` : ''
            })`,
          ]
        : []),
      '',
      `**Answer:** ${c.back}`,
      '',
      '---',
      '',
    ]),
  ];
  zip.file('flashcards/all-flashcards.md', cardLines.join('\n'));

  const roadmapsFolder = zip.folder('roadmaps');
  for (const rm of payload.roadmaps) {
    const rmSlug = slugifyFileName(rm.title, rm.id);
    const lines = [
      `# ${rm.title}`,
      `> ${rm.description}`,
      `- Domain: ${rm.domain} | Target Role: ${rm.targetRole}`,
      '',
      '## Steps',
      ...rm.steps.map(
        (s) =>
          `- [${s.completed ? 'x' : ' '}] **${s.title}** (${s.channel}) — https://www.youtube.com/watch?v=${s.videoId}`
      ),
    ];
    roadmapsFolder?.file(`${rmSlug}.md`, lines.join('\n'));
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, `devtube-obsidian-vault-${dateStamp}.zip`);
}

export function importVaultJson(rawText: string): {
  notesCount: number;
  flashcardsCount: number;
  historyCount: number;
  roadmapsCount: number;
  videosCount: number;
} {
  const parsed = JSON.parse(rawText) as Partial<DevTubeVaultPayload>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid DevTube vault JSON file.');
  }

  let notesCount = 0;
  let flashcardsCount = 0;
  let historyCount = 0;
  let roadmapsCount = 0;
  let videosCount = 0;

  if (parsed.notes && typeof parsed.notes === 'object') {
    const existingNotes = safeReadJson<Record<string, VideoNoteDoc>>('devtube_developer_notes_v1', {});
    const mergedNotes = { ...existingNotes, ...parsed.notes };
    localStorage.setItem('devtube_developer_notes_v1', JSON.stringify(mergedNotes));
    notesCount = Object.keys(parsed.notes).length;
  }

  if (Array.isArray(parsed.flashcards)) {
    const existing = safeReadJson<StudyFlashcard[]>('devtube_flashcards_v1', []);
    const byId = new Map(existing.map((c) => [c.id, c]));
    for (const c of parsed.flashcards) {
      if (c?.id) byId.set(c.id, c);
    }
    localStorage.setItem('devtube_flashcards_v1', JSON.stringify(Array.from(byId.values())));
    flashcardsCount = parsed.flashcards.length;
  }

  if (Array.isArray(parsed.watchHistory)) {
    const existing = safeReadJson<WatchProgressItem[]>('devtube_watch_history_v1', []);
    const byVid = new Map(existing.map((w) => [w.videoId, w]));
    for (const w of parsed.watchHistory) {
      if (w?.videoId) {
        const cur = byVid.get(w.videoId);
        if (!cur || (w.lastWatchedAt || 0) >= (cur.lastWatchedAt || 0)) {
          byVid.set(w.videoId, w);
        }
      }
    }
    const mergedHistory = Array.from(byVid.values()).sort((a, b) => b.lastWatchedAt - a.lastWatchedAt).slice(0, 60);
    localStorage.setItem('devtube_watch_history_v1', JSON.stringify(mergedHistory));
    historyCount = parsed.watchHistory.length;
  }

  if (Array.isArray(parsed.roadmaps)) {
    const existing = safeReadJson<CurriculumRoadmap[]>('devtube_custom_roadmaps_v1', []);
    const byId = new Map(existing.map((r) => [r.id, r]));
    for (const r of parsed.roadmaps) {
      if (r?.id) byId.set(r.id, r);
    }
    localStorage.setItem('devtube_custom_roadmaps_v1', JSON.stringify(Array.from(byId.values())));
    roadmapsCount = parsed.roadmaps.length;
  }

  if (Array.isArray(parsed.customVideos)) {
    localStorage.setItem('devtube-custom-videos', JSON.stringify(parsed.customVideos));
    localStorage.setItem('tracked-custom-videos', JSON.stringify(parsed.customVideos));
    videosCount = parsed.customVideos.length;
  }

  if (parsed.studyStreak && typeof parsed.studyStreak === 'object') {
    localStorage.setItem('devtube_study_streak_v1', JSON.stringify(parsed.studyStreak));
  }
  if (parsed.habitTracker && typeof parsed.habitTracker === 'object') {
    localStorage.setItem('devtube_daily_habit_v1', JSON.stringify(parsed.habitTracker));
  }
  if (Array.isArray(parsed.dailyActions)) {
    localStorage.setItem('devtube_daily_actions_v1', JSON.stringify(parsed.dailyActions));
  }
  if (Array.isArray(parsed.watchLaterIds)) {
    localStorage.setItem('devtube_watch_later_ids_v1', JSON.stringify(parsed.watchLaterIds));
  }
  if (parsed.userPreferences && typeof parsed.userPreferences === 'object') {
    localStorage.setItem('devtube_user_prefs_v1', JSON.stringify(parsed.userPreferences));
  }
  if (Array.isArray(parsed.trackedChannels) && parsed.trackedChannels.length > 0) {
    localStorage.setItem('tracked-youtube-channels', JSON.stringify(parsed.trackedChannels));
  }
  if (parsed.trackedPlaylists && typeof parsed.trackedPlaylists === 'object') {
    localStorage.setItem('tracked-channel-playlists', JSON.stringify(parsed.trackedPlaylists));
  }
  if (Array.isArray(parsed.followedChannelIds)) {
    localStorage.setItem('devtube_followed_channel_ids_v1', JSON.stringify(parsed.followedChannelIds));
  }

  window.dispatchEvent(new CustomEvent('devtube-notes-updated'));
  window.dispatchEvent(new CustomEvent('devtube-flashcards-updated'));
  window.dispatchEvent(new CustomEvent('devtube-roadmaps-updated'));
  window.dispatchEvent(new CustomEvent('devtube-watch-history-updated'));
  window.dispatchEvent(new CustomEvent('devtube-habit-updated'));
  window.dispatchEvent(new CustomEvent('devtube-custom-videos-updated'));
  window.dispatchEvent(new CustomEvent('devtube-user-prefs-updated'));

  return { notesCount, flashcardsCount, historyCount, roadmapsCount, videosCount };
}

