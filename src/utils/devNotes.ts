import { formatDuration } from './watchHistory';

export interface TimestampBookmark {
  id: string;
  timestamp: number; // in seconds
  formattedTime: string; // e.g. "04:15"
  text: string;
  codeSnippet?: string;
  createdAt: number;
}

export interface VideoNoteDoc {
  videoId: string;
  videoTitle: string;
  channel: string;
  content: string; // Free-form markdown notes
  bookmarks: TimestampBookmark[];
  updatedAt: number;
}

const STORAGE_KEY = 'devtube_developer_notes_v1';
const NOTES_UPDATE_EVENT = 'devtube-notes-updated';

/**
 * Get all notes from localStorage
 */
export function getAllNotes(): Record<string, VideoNoteDoc> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch (err) {
    console.warn('[devNotes] Failed to parse notes:', err);
    return {};
  }
}

/**
 * Get note document for a specific video
 */
export function getVideoNotes(videoId: string, title = 'Untitled', channel = 'Unknown'): VideoNoteDoc {
  const all = getAllNotes();
  if (all[videoId]) {
    return all[videoId];
  }
  return {
    videoId,
    videoTitle: title,
    channel,
    content: '',
    bookmarks: [],
    updatedAt: Date.now(),
  };
}

/**
 * Save notes for a specific video
 */
export function saveVideoNotes(doc: VideoNoteDoc): void {
  if (typeof window === 'undefined' || !doc.videoId) return;
  try {
    const all = getAllNotes();
    all[doc.videoId] = {
      ...doc,
      updatedAt: Date.now(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    window.dispatchEvent(new CustomEvent(NOTES_UPDATE_EVENT, { detail: { videoId: doc.videoId } }));
  } catch (err) {
    console.warn('[devNotes] Failed to save notes:', err);
  }
}

/**
 * Add a timestamp bookmark to a video
 */
export function addTimestampBookmark(
  videoId: string,
  videoTitle: string,
  channel: string,
  seconds: number,
  text: string,
  codeSnippet?: string
): TimestampBookmark {
  const doc = getVideoNotes(videoId, videoTitle, channel);
  const newBookmark: TimestampBookmark = {
    id: `bm-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
    timestamp: Math.max(0, Math.floor(seconds)),
    formattedTime: formatDuration(Math.max(0, Math.floor(seconds))),
    text: text.trim() || 'Key takeaway',
    codeSnippet: codeSnippet?.trim(),
    createdAt: Date.now(),
  };

  doc.bookmarks.push(newBookmark);
  // Sort bookmarks chronologically
  doc.bookmarks.sort((a, b) => a.timestamp - b.timestamp);
  saveVideoNotes(doc);
  return newBookmark;
}

/**
 * Delete a timestamp bookmark
 */
export function deleteTimestampBookmark(videoId: string, bookmarkId: string): void {
  const all = getAllNotes();
  const doc = all[videoId];
  if (!doc) return;
  doc.bookmarks = doc.bookmarks.filter((b) => b.id !== bookmarkId);
  saveVideoNotes(doc);
}

/**
 * Export notes document as a downloadable Markdown (.md) file
 */
export function exportNotesAsMarkdown(doc: VideoNoteDoc): void {
  if (typeof window === 'undefined') return;

  const lines: string[] = [
    `# 📝 Developer Notes: ${doc.videoTitle}`,
    `**Channel:** ${doc.channel}`,
    `**Video ID:** ${doc.videoId}`,
    `**URL:** https://www.youtube.com/watch?v=${doc.videoId}`,
    `**Saved At:** ${new Date(doc.updatedAt).toLocaleString()}`,
    '',
    '---',
    '',
    '## 📌 Timestamp Bookmarks & Highlights',
  ];

  if (doc.bookmarks.length === 0) {
    lines.push('_No timestamp bookmarks added yet._');
  } else {
    doc.bookmarks.forEach((bm) => {
      lines.push(`### ▶ [${bm.formattedTime}](https://www.youtube.com/watch?v=${doc.videoId}&t=${bm.timestamp}s) - ${bm.text}`);
      if (bm.codeSnippet) {
        lines.push('```bash');
        lines.push(bm.codeSnippet);
        lines.push('```');
      }
      lines.push('');
    });
  }

  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 💡 Scratchpad & Study Notes');
  lines.push(doc.content || '_No additional notes written._');
  lines.push('');
  lines.push('---');
  lines.push('_Exported from DevTube Developer Studio_');

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const cleanTitle = (doc.videoTitle || 'devtube-notes').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  a.download = `${cleanTitle}-notes.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
