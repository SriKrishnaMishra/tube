import {
  ContentRecord,
  BlockRule,
  DateFilterState,
  RecommendationStrategy,
  ScoredRecommendation,
  UserInteraction,
} from './types';
import {
  getCategoryById,
  getAffinityCategories,
  resolveDomainName,
  inferTaxonomyMatch,
} from './taxonomy';
import { shouldBlock } from './store';
import {
  collectUnifiedSignalContext,
  UnifiedSignalContext,
} from './utils/recommendationSignals';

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
};

function normalizeCreatorKey(name?: string): string {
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
    .replace(/node\.js/g, ' nodejs ');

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

function buildIdfMap(records: ContentRecord[]): Map<string, number> {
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

function weightedTopicSimilarity(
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

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const tok of a) {
    if (b.has(tok)) inter++;
  }
  const union = a.size + b.size - inter;
  return union > 0 ? inter / union : 0;
}

function extractSeriesNumber(title: string): number | null {
  const m = title.match(/(?:#|part|chapter|ep\.?|episode|lecture|day|tut(?:orial)?)\s*0*(\d{1,3})\b/i);
  return m ? Number(m[1]) : null;
}

function applyMmrDiversity<T extends ContentRecord & { score: number }>(
  ranked: T[],
  tokenMap: Map<string, Set<string>>,
  limit: number,
  lambda = 0.74,
  maxPerChannel = 2
): T[] {
  if (ranked.length <= 1) return ranked.slice(0, limit);
  const maxScore = Math.max(1, ranked[0]?.score || 100);
  const remaining = [...ranked];
  const selected: T[] = [];
  const channelCounts = new Map<string, number>();

  while (remaining.length > 0 && selected.length < limit) {
    let bestIdx = 0;
    let bestMmr = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      const chKey = normalizeCreatorKey(cand.channel);
      const chCount = channelCounts.get(chKey) || 0;
      const candToks = tokenMap.get(cand.videoId) || new Set<string>();

      let maxSim = 0;
      for (const picked of selected) {
        const pickedToks = tokenMap.get(picked.videoId) || new Set<string>();
        const sim = jaccardSimilarity(candToks, pickedToks);
        if (sim > maxSim) maxSim = sim;
      }

      const normRel = cand.score / maxScore;
      const capPenalty = chCount >= maxPerChannel ? 0.38 : chCount > 0 ? 0.08 * chCount : 0;
      const mmr = lambda * normRel - (1 - lambda) * maxSim - capPenalty;

      if (mmr > bestMmr) {
        bestMmr = mmr;
        bestIdx = i;
      }
    }

    const [chosen] = remaining.splice(bestIdx, 1);
    const chKey = normalizeCreatorKey(chosen.channel);
    channelCounts.set(chKey, (channelCounts.get(chKey) || 0) + 1);
    selected.push(chosen);
  }

  return selected;
}

// Helper: Check if a timestamp falls within the date filter
export function isWithinDateFilter(timestamp: number, dateFilter: DateFilterState): boolean {
  const now = Date.now();
  switch (dateFilter.preset) {
    case 'today':
      return now - timestamp <= 24 * 60 * 60 * 1000;
    case 'week':
      return now - timestamp <= 7 * 24 * 60 * 60 * 1000;
    case 'month':
      return now - timestamp <= 30 * 24 * 60 * 60 * 1000;
    case 'quarter':
      return now - timestamp <= 90 * 24 * 60 * 60 * 1000;
    case 'custom': {
      let valid = true;
      if (dateFilter.startDate) {
        const start = new Date(dateFilter.startDate).setHours(0, 0, 0, 0);
        if (timestamp < start) valid = false;
      }
      if (dateFilter.endDate) {
        const end = new Date(dateFilter.endDate).setHours(23, 59, 59, 999);
        if (timestamp > end) valid = false;
      }
      return valid;
    }
    case 'all':
    default:
      return true;
  }
}

// Compute weighted Multi-Parent Category Affinity Map based on top user interest categories
export function computeAffinityScores(
  userTopCategoryIds: Array<number | { categoryId: number; weight: number }>
): Map<number, { affinityScore: number; sourceCategoryId: number; sourceName: string; strongestParentWeight: number }> {
  const affinityMap = new Map<
    number,
    { affinityScore: number; sourceCategoryId: number; sourceName: string; strongestParentWeight: number }
  >();

  const seedSet = new Set<number>();
  const seeds = userTopCategoryIds.map((item) =>
    typeof item === 'number' ? { categoryId: item, weight: 10 } : item
  );
  for (const s of seeds) seedSet.add(s.categoryId);

  for (const seed of seeds) {
    const parentCat = getCategoryById(seed.categoryId);
    if (!parentCat) continue;

    const related = getAffinityCategories(seed.categoryId);
    related.forEach((rel, edgeIdx) => {
      if (seedSet.has(rel.id)) return;
      // Earlier neighbors in affinityCategoryIds carry stronger semantic proximity
      const edgeWeight = Math.max(25, 75 - edgeIdx * 8) * Math.min(1.6, 0.7 + seed.weight * 0.05);
      const prev = affinityMap.get(rel.id);
      if (!prev) {
        affinityMap.set(rel.id, {
          affinityScore: Math.min(98, edgeWeight),
          sourceCategoryId: seed.categoryId,
          sourceName: parentCat.name,
          strongestParentWeight: seed.weight,
        });
      } else {
        const accumulated = Math.min(99, prev.affinityScore + edgeWeight * 0.35);
        const keepNewSource = seed.weight > prev.strongestParentWeight;
        affinityMap.set(rel.id, {
          affinityScore: accumulated,
          sourceCategoryId: keepNewSource ? seed.categoryId : prev.sourceCategoryId,
          sourceName: keepNewSource ? parentCat.name : prev.sourceName,
          strongestParentWeight: Math.max(prev.strongestParentWeight, seed.weight),
        });
      }
    });
  }

  return affinityMap;
}

export interface VideoToVideoParams {
  anchor: ContentRecord;
  candidates: ContentRecord[];
  rules?: BlockRule[];
  signalContext?: UnifiedSignalContext;
  limit?: number;
}

/**
 * Real-time Topic-Aware Video-to-Video Ranker for VideoPlayerModal (Pause Shelf, Endscreen Overlay, Next Up):
 * Ranks live YouTube Up-Next + Catalog candidates by concept cosine similarity, taxonomy affinity,
 * series episode progression, creator follow boosts, completion demotion, and MMR diversity.
 */
export function rankVideoToVideoRecommendations({
  anchor,
  candidates,
  rules = [],
  signalContext,
  limit = 20,
}: VideoToVideoParams): ScoredRecommendation[] {
  if (!anchor || !candidates || candidates.length === 0) return [];

  const ctx = signalContext ?? collectUnifiedSignalContext();
  const anchorSub = inferTaxonomyMatch(anchor.title, anchor.channel, anchor.tags);
  const anchorSubId = anchor.subcategoryId && anchor.subcategoryId > 1 ? anchor.subcategoryId : anchorSub.subcategoryId;
  const anchorDomain = resolveDomainName(anchor.domain) || anchorSub.domainName;
  const anchorChanKey = normalizeCreatorKey(anchor.channel);
  const anchorSeq = extractSeriesNumber(anchor.title);

  // Deduplicate candidates by videoId while excluding anchor, blocked, deleted & dismissed videos
  const deduped: ContentRecord[] = [];
  const seen = new Set<string>([anchor.videoId]);
  for (const cand of candidates) {
    if (!cand?.videoId || seen.has(cand.videoId)) continue;
    if (ctx.deletedVideoIds.has(cand.videoId) || ctx.dismissedVideoIds.has(cand.videoId)) continue;
    if (rules.length > 0 && shouldBlock(cand, rules)) continue;
    seen.add(cand.videoId);
    deduped.push(cand);
  }

  if (deduped.length === 0) return [];

  const allForIdf = [anchor, ...deduped];
  const idf = buildIdfMap(allForIdf);
  const anchorTokens = extractTopicTokens(anchor);
  const tokenMap = new Map<string, Set<string>>();
  const affinityNeighbors = new Map<number, number>();
  getAffinityCategories(anchorSubId).forEach((rel, idx) => {
    affinityNeighbors.set(rel.id, Math.max(10, 22 - idx * 3));
  });

  const scored: ScoredRecommendation[] = [];

  for (const cand of deduped) {
    const candTokens = extractTopicTokens(cand);
    tokenMap.set(cand.videoId, candTokens);

    const candTax = inferTaxonomyMatch(cand.title, cand.channel, cand.tags);
    const candSubId = cand.subcategoryId && cand.subcategoryId > 1 ? cand.subcategoryId : candTax.subcategoryId;
    const candDomain = resolveDomainName(cand.domain) || candTax.domainName;
    const candChanKey = normalizeCreatorKey(cand.channel);
    const isLiveRelated = String(cand.id || '').startsWith('yt-related-');

    const { similarity, sharedTerms } = weightedTopicSimilarity(anchorTokens, candTokens, idf);
    const topicScore = similarity * 62;
    const sameSubcategory = candSubId === anchorSubId;
    const affinityEdgeBonus = affinityNeighbors.get(candSubId) || 0;
    const sameDomain = candDomain.toLowerCase() === anchorDomain.toLowerCase();
    const sameCreator = Boolean(anchorChanKey && candChanKey === anchorChanKey);

    let score = 12 + topicScore;
    if (sameSubcategory) score += 24;
    else if (affinityEdgeBonus > 0) score += affinityEdgeBonus;
    else if (sameDomain) score += 9;

    // Creator boost only gets full weight when topic or domain aligns (prevents off-topic creator takeover)
    if (sameCreator) {
      score += similarity >= 0.12 || sameDomain ? 18 : 6;
    }

    // Series progression boost (#1 -> #2, Part 2 -> Part 3)
    const candSeq = extractSeriesNumber(cand.title);
    let isNextEpisode = false;
    if (anchorSeq !== null && candSeq !== null && candSeq === anchorSeq + 1 && (sameCreator || similarity > 0.15)) {
      score += 24;
      isNextEpisode = true;
    }

    // Live YouTube sidebar prior when relevant to tech topic or same domain
    if (isLiveRelated) {
      score += similarity >= 0.08 || sameDomain || sameSubcategory ? 16 : -14;
    }

    // Boost followed creator, liked/saved topics; demote already completed videos so 'Next' advances
    if (ctx.followedChannelIds.has(candChanKey)) score += 7;
    if (ctx.likedVideoIds.has(cand.videoId) || ctx.savedVideoIds.has(cand.videoId)) score += 5;
    if (ctx.completedVideoIds.has(cand.videoId)) score -= 24;

    // Small quality tie-breaker
    score += Math.min(8, Math.log10(Math.max(100, cand.viewCount || 50000)) * 1.1);

    // Filter out pure off-topic noise when topic is completely unrelated and not a live pick
    if (similarity < 0.03 && !sameSubcategory && affinityEdgeBonus === 0 && !sameDomain && !sameCreator) {
      score -= 18;
    }

    let reason = `Same Topic: ${candTax.categoryName}`;
    let matchType: ScoredRecommendation['matchType'] = 'content';
    let affinitySourceCategory: string | undefined;

    if (isNextEpisode) {
      reason = `Next Episode (#${candSeq}) • ${cand.channel}`;
    } else if (isLiveRelated && sharedTerms.length > 0) {
      reason = `Live Up Next • Matches: ${sharedTerms.slice(0, 2).join(', ')}`;
    } else if (sharedTerms.length > 0 && sameCreator) {
      reason = `Same Creator • ${sharedTerms.slice(0, 2).join(', ')}`;
    } else if (sharedTerms.length > 0) {
      reason = `Topic Match: ${sharedTerms.join(', ')}`;
    } else if (affinityEdgeBonus > 0) {
      reason = `Next Skill • Related to ${anchor.category || anchorDomain}`;
      matchType = 'affinity';
      affinitySourceCategory = anchor.category;
    } else if (sameCreator) {
      reason = `More from ${cand.channel}`;
    }

    scored.push({
      ...cand,
      domain: candDomain,
      category: cand.category && cand.category !== 'Direct URL Stream' ? cand.category : candTax.categoryName,
      subcategoryId: candSubId,
      score: Math.min(99, Math.max(10, Math.round(score))),
      reason,
      matchType,
      affinitySourceCategory,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return applyMmrDiversity(scored, tokenMap, limit, 0.72, 3);
}

export interface RecommendationEngineParams {
  records: ContentRecord[];
  rules: BlockRule[];
  interactions: UserInteraction[];
  selectedDomain?: string;
  selectedSubcategoryId?: number;
  dateFilter: DateFilterState;
  strategy: RecommendationStrategy;
  signalContext?: UnifiedSignalContext;
  limit?: number;
}

/**
 * Multi-Stage Personalized Topic Recommendation Engine:
 * Stage 1: Builds multi-signal User Topic Vector (watch history completion, likes, saves, notes, flashcards, followed creators).
 * Stage 2: Scores candidates with IDF concept cosine, weighted taxonomy affinity graph, satisfaction & freshness.
 * Stage 3: Applies MMR diversity re-ranking (lambda + per-channel diversity caps) to prevent feed repetition.
 */
export function rankRecommendations({
  records,
  rules,
  interactions,
  selectedDomain,
  selectedSubcategoryId,
  dateFilter,
  strategy = 'hybrid',
  signalContext,
  limit = 15,
}: RecommendationEngineParams): ScoredRecommendation[] {
  const ctx = signalContext ?? collectUnifiedSignalContext(interactions);
  const canonicalDomain = resolveDomainName(selectedDomain);

  // Deduplicate input records & exclude blocked / deleted / explicitly dismissed videos
  const seenIds = new Set<string>();
  const eligibleRecords: ContentRecord[] = [];
  for (const r of records) {
    if (!r?.videoId || seenIds.has(r.videoId)) continue;
    seenIds.add(r.videoId);
    if (ctx.deletedVideoIds.has(r.videoId) || ctx.dismissedVideoIds.has(r.videoId)) continue;
    if (shouldBlock(r, rules)) continue;
    if (!isWithinDateFilter(r.timestamp, dateFilter)) continue;

    const effDomain = resolveDomainName(r.domain);
    if (canonicalDomain && effDomain && effDomain.toLowerCase() !== canonicalDomain.toLowerCase()) {
      continue;
    }
    if (selectedSubcategoryId && selectedSubcategoryId !== 0 && r.subcategoryId !== selectedSubcategoryId) {
      continue;
    }
    eligibleRecords.push(r);
  }

  if (eligibleRecords.length === 0) return [];

  const recordById = new Map(records.map((r) => [r.videoId, r]));
  const idf = buildIdfMap(eligibleRecords);

  // Build real user interest weights (ZERO static catalog tally skew!)
  const interactionWeights = new Map<string, number>();
  const categoryNameScores = new Map<string, number>();
  const categoryIdScores = new Map<number, number>();
  const preferredCreatorScores = new Map<string, number>();
  const userConceptTokens = new Map<string, number>();

  const accumulateRecordTokens = (rec: ContentRecord, weight: number) => {
    for (const tok of extractTopicTokens(rec)) {
      userConceptTokens.set(tok, (userConceptTokens.get(tok) || 0) + weight);
    }
    const chKey = normalizeCreatorKey(rec.channel);
    if (chKey) {
      preferredCreatorScores.set(chKey, (preferredCreatorScores.get(chKey) || 0) + weight);
    }
    if (rec.category) {
      categoryNameScores.set(rec.category, (categoryNameScores.get(rec.category) || 0) + weight * 3);
    }
    if (rec.subcategoryId) {
      categoryIdScores.set(rec.subcategoryId, (categoryIdScores.get(rec.subcategoryId) || 0) + weight * 3);
    }
  };

  for (const inter of ctx.interactions) {
    let w = 0;
    if (inter.type === 'like') w = 5;
    else if (inter.type === 'save') w = 4;
    else if (inter.type === 'view') w = 2;
    else if (inter.type === 'dismiss') continue;

    interactionWeights.set(inter.videoId, (interactionWeights.get(inter.videoId) || 0) + w);
    const matchedRec = recordById.get(inter.videoId);
    if (matchedRec) {
      accumulateRecordTokens(matchedRec, w);
    } else {
      if (inter.categoryName) {
        categoryNameScores.set(inter.categoryName, (categoryNameScores.get(inter.categoryName) || 0) + w * 3);
      }
      if (inter.categoryId) {
        categoryIdScores.set(inter.categoryId, (categoryIdScores.get(inter.categoryId) || 0) + w * 3);
      }
    }
  }

  // Incorporate Watch History weighted by completion ratio (high completion = high satisfaction!)
  for (const item of ctx.watchHistory) {
    const pct = item.progressPercent || 0;
    const completionWeight = pct >= 75 ? 5 : pct >= 35 ? 3 : pct < 10 ? 0.5 : 1.5;
    const matchedRec = recordById.get(item.videoId);
    if (matchedRec) {
      accumulateRecordTokens(matchedRec, completionWeight);
    } else {
      for (const tok of extractTopicTokens(`${item.title} ${item.category || ''} ${item.domain || ''}`)) {
        userConceptTokens.set(tok, (userConceptTokens.get(tok) || 0) + completionWeight);
      }
    }
  }

  // Incorporate Developer Notes & Flashcards due for review
  for (const notedId of ctx.notedVideoIds) {
    const rec = recordById.get(notedId);
    if (rec) accumulateRecordTokens(rec, 4);
  }
  for (const [cardCat, cardWeight] of ctx.flashcardCategories.entries()) {
    for (const tok of extractTopicTokens(cardCat)) {
      userConceptTokens.set(tok, (userConceptTokens.get(tok) || 0) + cardWeight);
    }
  }

  // Cold-start fallback: infer mild prior from user's profile role if zero signals exist
  const hasUserSignals = userConceptTokens.size > 0 || categoryIdScores.size > 0;
  if (!hasUserSignals && ctx.preferredRole) {
    for (const tok of extractTopicTokens(ctx.preferredRole)) {
      userConceptTokens.set(tok, 1.5);
    }
  }

  // Top concept set for weighted similarity checks
  const topConceptSet = new Set(
    Array.from(userConceptTokens.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 18)
      .map(([tok]) => tok)
  );

  const sortedCatSeeds = Array.from(categoryIdScores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([categoryId, weight]) => ({ categoryId, weight }));

  const affinityMap = computeAffinityScores(sortedCatSeeds);
  const tokenMap = new Map<string, Set<string>>();
  const now = Date.now();

  const scoredList: ScoredRecommendation[] = eligibleRecords.map((r) => {
    const rTokens = extractTopicTokens(r);
    tokenMap.set(r.videoId, rTokens);

    const chKey = normalizeCreatorKey(r.channel);
    const directCategoryScore = categoryNameScores.get(r.category) || 0;
    const directCatIdScore = r.subcategoryId ? categoryIdScores.get(r.subcategoryId) || 0 : 0;
    const affinityData = r.subcategoryId ? affinityMap.get(r.subcategoryId) : undefined;
    const explicitWeight = interactionWeights.get(r.videoId) || 0;
    const creatorAffinity = preferredCreatorScores.get(chKey) || 0;
    const isFollowed = ctx.followedChannelIds.has(chKey);
    const isLiked = r.isLiked || ctx.likedVideoIds.has(r.videoId);
    const isSaved = r.isSaved || ctx.savedVideoIds.has(r.videoId);
    const isCompleted = ctx.completedVideoIds.has(r.videoId);
    const { similarity: topicSim, sharedTerms } = weightedTopicSimilarity(topConceptSet, rTokens, idf);

    const ageDays = Math.max(0, (now - r.timestamp) / (1000 * 60 * 60 * 24));
    const recencyBonus = Math.max(0, 14 * Math.exp(-ageDays / 14)) * dateFilter.recencyWeight;
    const popBonus = Math.min(14, Math.log10(Math.max(100, r.viewCount || 1000)) * 2.2);
    const followBoost = isFollowed ? 8 : 0;
    const completedPenalty = isCompleted ? 18 : 0;
    const dueCardBoost = ctx.flashcardCategories.get((r.category || '').toLowerCase()) ? 6 : 0;

    let score = 26;
    let reason = `Popular in ${r.domain || r.category}`;
    let matchType: ScoredRecommendation['matchType'] = 'content';
    let affinitySourceCategory: string | undefined;

    switch (strategy) {
      case 'trending': {
        score =
          popBonus * 3.1 +
          recencyBonus * 2 +
          (r.likes ? Math.log10(Math.max(10, r.likes)) * 3.2 : 0) +
          followBoost -
          completedPenalty * 0.5;
        reason = `Trending • ${(r.viewCount || 0).toLocaleString()} views in ${r.category}`;
        matchType = 'trending';
        break;
      }

      case 'affinity': {
        if (affinityData) {
          score = 44 + affinityData.affinityScore * 0.38 + topicSim * 22 + recencyBonus + followBoost - completedPenalty;
          reason = `Next Skill • Related to ${affinityData.sourceName}`;
          matchType = 'affinity';
          affinitySourceCategory = affinityData.sourceName;
        } else if (directCatIdScore > 0 || topicSim > 0.12) {
          score = 38 + Math.min(24, directCatIdScore * 1.8) + topicSim * 28 + recencyBonus - completedPenalty;
          reason = sharedTerms.length > 0 ? `Topic Match: ${sharedTerms.join(', ')}` : `Matches ${r.category}`;
          matchType = 'content';
        } else {
          score = 24 + popBonus + recencyBonus + followBoost;
          reason = `Explore ${r.domain || r.category}`;
          matchType = 'content';
        }
        break;
      }

      case 'collaborative': {
        if (isLiked || isSaved || explicitWeight > 0) {
          score = 54 + explicitWeight * 3.5 + topicSim * 18 + popBonus + followBoost;
          reason = isLiked
            ? 'Top Match from your Liked & Studied topics'
            : isSaved
            ? 'In your Saved Learning Library'
            : 'Aligned with your Watch & Study depth';
          matchType = 'interaction';
        } else if (topicSim > 0.1 || directCategoryScore > 0 || creatorAffinity > 0) {
          score =
            42 +
            topicSim * 34 +
            Math.min(20, directCategoryScore * 1.5) +
            Math.min(12, creatorAffinity * 1.4) +
            followBoost -
            completedPenalty;
          reason = sharedTerms.length > 0 ? `Topic Overlap: ${sharedTerms.join(', ')}` : `Matches your study focus: ${r.category}`;
          matchType = 'content';
        } else {
          score = 24 + popBonus + followBoost;
          reason = isFollowed ? `Followed Creator • ${r.channel}` : 'Popular across similar developers';
          matchType = 'trending';
        }
        break;
      }

      case 'groq':
      case 'hybrid':
      default: {
        score =
          28 +
          topicSim * 44 +
          Math.min(18, directCategoryScore * 1.4) +
          (affinityData ? affinityData.affinityScore * 0.24 : 0) +
          Math.min(12, creatorAffinity * 1.2) +
          followBoost +
          dueCardBoost +
          recencyBonus +
          popBonus * 0.65 -
          completedPenalty;

        if (isLiked || isSaved || ctx.notedVideoIds.has(r.videoId)) {
          score += 10;
          reason = isLiked
            ? 'Liked • Core Topic Match'
            : ctx.notedVideoIds.has(r.videoId)
            ? 'Has Developer Notes • Deep Study'
            : 'Saved in Library';
          matchType = 'interaction';
        } else if (sharedTerms.length >= 2 && hasUserSignals) {
          reason = `Topic Match: ${sharedTerms.slice(0, 3).join(', ')}`;
          matchType = 'content';
        } else if (affinityData && hasUserSignals) {
          reason = `Next Skill • Builds on ${affinityData.sourceName}`;
          matchType = 'affinity';
          affinitySourceCategory = affinityData.sourceName;
        } else if (isFollowed) {
          reason = `Followed Creator • ${r.channel}`;
          matchType = 'content';
        } else {
          reason = `Top Curated in ${r.category}`;
          matchType = 'trending';
        }
        break;
      }
    }

    return {
      ...r,
      isLiked,
      isSaved,
      score: Math.min(99, Math.max(15, Math.round(score))),
      reason,
      matchType,
      affinitySourceCategory,
    };
  });

  scoredList.sort((a, b) => b.score - a.score);
  return applyMmrDiversity(scoredList, tokenMap, limit, 0.75, 2);
}
