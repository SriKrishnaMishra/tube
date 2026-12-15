import { VideoChapter } from '../universalYouTubeSearch';

/**
 * Parses timestamped chapters from a YouTube video description (e.g. "00:00 Intro", "1:04:30 Deployment").
 * For long masterclasses (> 30 min) with no explicit chapter markers, generates clean 15-minute checkpoint slices.
 */
export function parseDescriptionChapters(
  description?: string,
  totalDurationSeconds?: number
): VideoChapter[] {
  const out: VideoChapter[] = [];
  const seenSec = new Set<number>();

  if (description && typeof description === 'string') {
    const lines = description.split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/(?:^|\s|[[(])(\d{1,2}:\d{2}(?::\d{2})?)(?:[\])\-–:\s]+)(.+)$/);
      if (!m) continue;
      const parts = m[1].split(':').map((n) => parseInt(n, 10));
      if (parts.some((n) => Number.isNaN(n))) continue;
      const time =
        parts.length === 3
          ? parts[0] * 3600 + parts[1] * 60 + parts[2]
          : parts[0] * 60 + parts[1];
      const title = m[2].replace(/^[\s\-–:|]+/, '').trim().slice(0, 80);
      if (!title || seenSec.has(time)) continue;
      seenSec.add(time);
      out.push({ time, label: title });
    }
  }

  out.sort((a, b) => a.time - b.time);
  if (out.length >= 2) return out;

  // Auto-generate 15-minute focus checkpoints for long courses (> 30 min) without description markers
  if (totalDurationSeconds && totalDurationSeconds >= 1800) {
    const stepSec = totalDurationSeconds >= 7200 ? 1800 : 900; // 30m chunks for 2h+ courses, 15m otherwise
    const count = Math.min(10, Math.max(2, Math.floor(totalDurationSeconds / stepSec)));
    const milestones: VideoChapter[] = [];
    for (let i = 0; i < count; i++) {
      const sec = i * stepSec;
      milestones.push({
        time: sec,
        label: i === 0 ? 'Part 1: Foundations' : `Checkpoint ${i + 1}`,
      });
    }
    return milestones;
  }

  return out;
}
