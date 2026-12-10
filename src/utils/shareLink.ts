import { ContentRecord } from '../types';

export function buildDevTubeShareUrl(
  videoId: string,
  startSeconds?: number,
  origin?: string
): string {
  const baseOrigin =
    origin ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://tubec.netlify.app');
  const url = new URL('/', baseOrigin);
  url.searchParams.set('v', videoId);
  if (typeof startSeconds === 'number' && Number.isFinite(startSeconds) && startSeconds >= 5) {
    url.searchParams.set('t', String(Math.floor(startSeconds)));
  }
  return url.toString();
}

export function buildWhatsAppShareUrl(record: ContentRecord, startSeconds?: number): string {
  const link = buildDevTubeShareUrl(record.videoId, startSeconds);
  const timeNote =
    typeof startSeconds === 'number' && startSeconds >= 5
      ? ` (starts at ${Math.floor(startSeconds / 60)}:${String(Math.floor(startSeconds % 60)).padStart(2, '0')})`
      : '';
  const text = `Watch "${record.title}" by ${record.channel} ad-free on DevTube${timeNote}: ${link}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildXShareUrl(record: ContentRecord, startSeconds?: number): string {
  const link = buildDevTubeShareUrl(record.videoId, startSeconds);
  const text = `Watching "${record.title}" (${record.channel}) ad-free with AI notes & chapters on DevTube:`;
  return `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(link)}`;
}

export async function copyShareUrl(videoId: string, startSeconds?: number): Promise<string | null> {
  const shareUrl = buildDevTubeShareUrl(videoId, startSeconds);
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(shareUrl);
      return shareUrl;
    } catch {}
  }
  return null;
}

export async function shareVideoWithNativeOrCopy(
  record: ContentRecord,
  startSeconds?: number
): Promise<'shared' | 'copied' | 'failed'> {
  const shareUrl = buildDevTubeShareUrl(record.videoId, startSeconds);
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: `${record.title} — DevTube Ad-Free`,
        text: `Watch "${record.title}" by ${record.channel} completely ad-free on DevTube.`,
        url: shareUrl,
      });
      return 'shared';
    } catch {
      // User cancelled native sheet or Share API unavailable in desktop webview; fall back cleanly to copy
    }
  }
  const copied = await copyShareUrl(record.videoId, startSeconds);
  return copied ? 'copied' : 'failed';
}
