import { BlockRule, ContentRecord } from '../../types';
import {
  inferTaxonomyMatch,
  isDeveloperContent,
  resolveChannelDomainPrior,
} from '../../taxonomy';
import { shouldBlock } from '../../store';
import { isCasualLivestream, isShortVideo } from '../../utils/roleTracks';
import { hasVerifiedDuration } from '../youtube/ingest';

export type VideoFormat = 'long-form' | 'tutorial' | 'talk' | 'short' | 'live';

const STOP_WORDS = new Set([
  'for', 'with', 'and', 'the', 'in', 'to', 'of', 'from', 'full', 'course',
  'tutorial', 'beginners', 'complete', 'explained', 'guide', 'masterclass',
  'programming', 'basics', 'crash', 'zero', 'hero', 'part', 'how', 'you',
  'your', 'learn', 'build', 'using', 'hours', 'hour', 'minutes', 'seconds',
  'edition', 'project', 'projects', 'video', 'videos', 'series', 'one',
  'shot', 'hindi', 'english', 'free', 'new', 'what', 'why', 'best', 'top',
]);

const TOPIC_ALIASES: Record<string, string[]> = {
  js: ['javascript'],
  ts: ['typescript'],
  py: ['python'],
  cpp: ['c++'],
  csharp: ['c#'],
  golang: ['go'],
  k8s: ['kubernetes'],
  nextjs: ['next.js', 'next'],
  nodejs: ['node.js', 'node'],
  llm: ['llms', 'language', 'gpt'],
  genai: ['generative', 'llm'],
  ai: ['artificial', 'intelligence'],
  ml: ['machine', 'learning'],
  dl: ['deep', 'learning'],
  dsa: ['algorithms', 'leetcode', 'interview'],
  claude: ['anthropic', 'agentic'],
  rag: ['retrieval', 'vector', 'embeddings'],
  iac: ['terraform', 'opentofu'],
  nlp: ['transformers', 'tokenization', 'bert'],
  'system-design': ['distributed', 'architecture', 'scalability'],
};

export function normalizeCreatorKey(name?: string): string {
  return (name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Extracts normalized topical concepts from a video's title, category, domain, and tags.
 */
export function extractTopicTokens(
  input: Pick<ContentRecord, 'title' | 'category' | 'domain' | 'tags'> | string
): Set<string> {
  const raw =
    typeof input === 'string'
      ? input
      : `${input.title || ''} ${input.category || ''} ${input.domain || ''} ${(input.tags || []).join(' ')}`;

  const cleaned = raw
    .toLowerCase()
    .replace(/c\+\+/g, ' cpp ')
    .replace(/c#/g, ' csharp ')
    .replace(/next\.js/g, ' nextjs ')
    .replace(/node\.js/g, ' nodejs ')
    .replace(/system\s+design/g, ' system-design ');

  const words = cleaned.match(/[a-z0-9+#-]+/g) || [];
  const tokens = new Set<string>();

  for (const w of words) {
    const t = w.replace(/^-+|-+$/g, '');
    if (!t || STOP_WORDS.has(t)) continue;
    if (t.length === 1 && !['c', 'r'].includes(t)) continue;
    tokens.add(t);
    const aliases = TOPIC_ALIASES[t];
    if (aliases) {
      for (const a of aliases) tokens.add(a);
    }
  }
  return tokens;
}

export function buildIdfMap(records: ContentRecord[]): Map<string, number> {
  const df = new Map<string, number>();
  const total = Math.max(1, records.length);
  for (const rec of records) {
    const uniq = extractTopicTokens(rec);
    for (const tok of uniq) {
      df.set(tok, (df.get(tok) || 0) + 1);
    }
  }
  const idf = new Map<string, number>();
  for (const [tok, count] of df.entries()) {
    idf.set(tok, Math.log(1 + total / (1 + count)) + 0.5);
  }
  return idf;
}

export function weightedTopicSimilarity(
  a: Set<string>,
  b: Set<string>,
  idf: Map<string, number>
): { similarity: number; sharedTerms: string[] } {
  if (a.size === 0 || b.size === 0) return { similarity: 0, sharedTerms: [] };
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const shared: Array<{ tok: string; weight: number }> = [];

  for (const tok of a) {
    const w = idf.get(tok) ?? 1.5;
    normA += w * w;
    if (b.has(tok)) {
      dot += w * w;
      shared.push({ tok, weight: w });
    }
  }
  for (const tok of b) {
    const w = idf.get(tok) ?? 1.5;
    normB += w * w;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  const similarity = denom > 0 ? dot / denom : 0;
  shared.sort((x, y) => y.weight - x.weight);
  return {
    similarity,
    sharedTerms: shared.slice(0, 3).map((s) => s.tok),
  };
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const tok of a) {
    if (b.has(tok)) inter++;
  }
  const union = a.size + b.size - inter;
  return union > 0 ? inter / union : 0;
}

export function extractSeriesNumber(title: string): number | null {
  const m = title.match(/(?:#|part|chapter|ep\.?|episode|lecture|day|tut(?:orial)?)\s*0*(\d{1,3})\b/i);
  return m ? Number(m[1]) : null;
}

/**
 * Classifies a video's format so cards, Shorts rows, and Watch Mix queues
 * route each entry appropriately and prevent aspect-ratio clipping.
 */
export function classifyVideoFormat(
  record: Pick<ContentRecord, 'title' | 'duration' | 'url' | 'tags'> & {
    isLiveBroadcast?: boolean;
  }
): VideoFormat {
  if (isShortVideo(record)) return 'short';
  if (
    record.isLiveBroadcast ||
    isCasualLivestream(record) ||
    /\b(livestream|live\s+stream|live\s+coding|premiere)\b/i.test(String(record.title || ''))
  ) {
    return 'live';
  }
  const titleLower = String(record.title || '').toLowerCase();
  const tagsLower = Array.isArray(record.tags) ? record.tags.join(' ').toLowerCase() : '';
  const hay = `${titleLower} ${tagsLower}`;
  if (/\b(conference|keynote|talk|podcast|interview|panel|summit|fireside)\b/.test(hay)) {
    return 'talk';
  }
  const dur = Number(record.duration || 0);
  if (dur >= 1800 || /\b(full\s+course|bootcamp|masterclass|hours?)\b/.test(titleLower)) {
    return 'long-form';
  }
  return 'tutorial';
}

export interface StrictTechEvaluation {
  allowed: boolean;
  topicMatchScore: number;
  isDeveloper: boolean;
  isCasualStream: boolean;
  isShort: boolean;
  format: VideoFormat;
  hasVerifiedRuntime: boolean;
  domainPrior?: string;
  rejectionReason?: string;
}

export interface RelevanceFilterOptions {
  strictTechOnly?: boolean;
  excludeShorts?: boolean;
  requireVerifiedDuration?: boolean;
  userAddedIds?: Set<string>;
  preferredKeywords?: Set<string>;
}

/**
 * Evaluates a candidate video for developer relevance, Strict Tech Only compliance,
 * format classification, and duration verification.
 */
export function evaluateStrictTechRelevance(
  record: ContentRecord & { isLiveBroadcast?: boolean },
  options: RelevanceFilterOptions = {}
): StrictTechEvaluation {
  const strictTechOnly = options.strictTechOnly !== false;
  const format = classifyVideoFormat(record);
  const isShort = format === 'short';
  const isCasualStream = isCasualLivestream(record);
  const isDev = isDeveloperContent(record.title, record.channel, record.tags);
  const domainPrior = resolveChannelDomainPrior(record.channel);
  const hasVerifiedRuntime = hasVerifiedDuration(record);
  const userExplicitlyAdded = Boolean(
    record.isSaved ||
      record.isLiked ||
      options.userAddedIds?.has(record.videoId) ||
      String(record.id || '').startsWith('custom-') ||
      String(record.id || '').startsWith('redirect-')
  );

  const tokens = extractTopicTokens(record);
  const tax = inferTaxonomyMatch(record.title, record.channel, record.tags);
  let topicMatchScore = Math.min(1, tax.confidence / 20);
  if (domainPrior) topicMatchScore = Math.min(1, topicMatchScore + 0.15);
  if (options.preferredKeywords && options.preferredKeywords.size > 0) {
    let overlap = 0;
    for (const kw of options.preferredKeywords) {
      if (tokens.has(kw)) overlap++;
    }
    topicMatchScore = Math.min(1, topicMatchScore + overlap * 0.15);
  }

  let allowed = true;
  let rejectionReason: string | undefined;

  if (options.excludeShorts && isShort) {
    allowed = false;
    rejectionReason = 'short-format-excluded';
  } else if (options.requireVerifiedDuration && !hasVerifiedRuntime) {
    allowed = false;
    rejectionReason = 'missing-verified-duration';
  } else if (!userExplicitlyAdded) {
    if (!isDev) {
      allowed = false;
      rejectionReason = 'non-developer-content';
    } else if (strictTechOnly && isCasualStream) {
      allowed = false;
      rejectionReason = 'casual-livestream-blocked';
    }
  }

  return {
    allowed,
    topicMatchScore,
    isDeveloper: isDev,
    isCasualStream,
    isShort,
    format,
    hasVerifiedRuntime,
    domainPrior: domainPrior?.domainName,
    rejectionReason,
  };
}

export interface DeduplicateOptions {
  anchorVideoId?: string;
  excludeVideoIds?: Set<string>;
  rules?: BlockRule[];
}

/**
 * Deduplicates candidate records by `videoId` while excluding anchor, watched/queued exclusions,
 * and active user block rules.
 */
export function deduplicateCandidates<T extends ContentRecord>(
  candidates: T[],
  options: DeduplicateOptions = {}
): T[] {
  const seen = new Set<string>();
  if (options.anchorVideoId) seen.add(options.anchorVideoId);
  const out: T[] = [];

  for (const cand of candidates || []) {
    const vid = String(cand?.videoId || '').trim();
    if (!vid || seen.has(vid)) continue;
    if (options.excludeVideoIds?.has(vid)) continue;
    if (options.rules && options.rules.length > 0 && shouldBlock(cand, options.rules)) continue;
    seen.add(vid);
    out.push(cand);
  }
  return out;
}
