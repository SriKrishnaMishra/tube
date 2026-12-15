import { ContentRecord } from '../types';
import { addTranscriptFlashcardsBatch, StudyFlashcard } from './flashcardStorage';
import { fetchYouTubeTranscript } from '../universalYouTubeSearch';
import { parseDescriptionChapters } from './chapterParser';
import { inferTaxonomyMatch } from '../taxonomy';

/**
 * 1-Click pipeline that extracts timed transcript/chapter concepts for any video
 * and saves 3–5 spaced-repetition flashcards into Flashcards & Readiness.
 */
export async function generateFlashcardsForVideo(
  record: ContentRecord
): Promise<{ addedCount: number; cards: StudyFlashcard[] }> {
  const tax = inferTaxonomyMatch(record.title, record.channel, record.tags || []);
  let transcriptText = '';
  let chapters = parseDescriptionChapters(
    (record as ContentRecord & { description?: string }).description,
    record.duration
  );

  try {
    const tr = await fetchYouTubeTranscript(record.videoId);
    if (tr.segments.length > 0) {
      transcriptText = tr.segments
        .slice(0, 120)
        .map((s) => s.text)
        .join(' ')
        .slice(0, 5000);
    }
    if (tr.chapters.length > 0) {
      chapters = tr.chapters;
    }
  } catch {}

  let candidates: Array<{ front: string; back: string; timestamp?: number }> = [];

  try {
    const res = await fetch('/api/video/summarize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        videoId: record.videoId,
        title: record.title,
        channel: record.channel,
        category: record.category || tax.categoryName,
        domain: record.domain || tax.domainName,
        transcript: transcriptText,
        chapters,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.flashcards) && data.flashcards.length > 0) {
        candidates = data.flashcards.slice(0, 5).map((fc: any, idx: number) => ({
          front: String(fc.front || '').trim(),
          back: String(fc.back || '').trim(),
          timestamp:
            typeof fc.timestamp === 'number'
              ? fc.timestamp
              : chapters[idx]?.time || 0,
        }));
      }
    }
  } catch {}

  if (candidates.length === 0) {
    if (chapters.length > 0) {
      candidates = chapters.slice(0, 4).map((ch) => ({
        front: `In "${record.title}", what key pattern is covered in "${ch.label}"?`,
        back: `${record.channel} demonstrates ${ch.label} within ${record.category || tax.categoryName} (${tax.domainName}). Review starting at this chapter marker.`,
        timestamp: ch.time,
      }));
    } else {
      candidates = [
        {
          front: `What core engineering problem does "${record.title}" address?`,
          back: `${record.channel} walks through practical workflows in ${record.category || tax.categoryName} (${tax.domainName}).`,
          timestamp: 0,
        },
        {
          front: `When applying techniques from ${record.category || tax.categoryName}, what trade-off matters most?`,
          back: `Validate edge cases, maintainability, and latency vs. complexity in real-world production setups.`,
          timestamp: Math.min(300, Math.floor((record.duration || 600) * 0.4)),
        },
        {
          front: `How can you verify mastery after completing "${record.title}"?`,
          back: `Implement the core workflow hands-on without copy-pasting and pass the 3-question recall check.`,
          timestamp: Math.min(600, Math.floor((record.duration || 600) * 0.75)),
        },
      ];
    }
  }

  return addTranscriptFlashcardsBatch(
    candidates.filter((c) => c.front && c.back),
    {
      videoId: record.videoId,
      videoTitle: record.title,
      domain: record.domain || tax.domainName,
      category: record.category || tax.categoryName,
    }
  );
}
