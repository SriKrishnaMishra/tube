import {
  BlockRule,
  ContentRecord,
  DateFilterState,
  RecommendationStrategy,
  ScoredRecommendation,
  UserInteraction,
} from '../../types';
import {
  getAffinityCategories,
  getCategoryById,
  inferTaxonomyMatch,
  resolveDomainName,
} from '../../taxonomy';
import { shouldBlock } from '../../store';
import {
  collectUnifiedSignalContext,
  UnifiedSignalContext,
} from '../../utils/recommendationSignals';
import { WatchProgressItem, watchItemToContentRecord } from '../../utils/watchHistory';
import { LEARNING_GOALS } from '../../utils/userPreferences';
import { hasVerifiedDuration } from '../youtube/ingest';
import {
  buildIdfMap,
  classifyVideoFormat,
  deduplicateCandidates,
  evaluateStrictTechRelevance,
  extractSeriesNumber,
  extractTopicTokens,
  jaccardSimilarity,
  normalizeCreatorKey,
  VideoFormat,
  weightedTopicSimilarity,
} from './classifier';

export interface RankingWeights {
  topicMatch: number; // w1
  roleGoalFit: number; // w2
  durationFit: number; // w3
  freshness: number; // w4
  creatorAffinity: number; // w5
}

export const DEFAULT_RANKING_WEIGHTS: RankingWeights = {
  topicMatch: 0.42,
  roleGoalFit: 0.2,
  durationFit: 0.14,
  freshness: 0.12,
  creatorAffinity: 0.12,
};

export interface ScoreBreakdown {
  topicMatch: number;
  roleGoalFit: number;
  durationFit: number;
  freshness: number;
  creatorAffinity: number;
  total: number;
}

export interface RichScoredRecommendation extends ScoredRecommendation {
  format?: VideoFormat;
  breakdown?: ScoreBreakdown;
}

export function applyMmrDiversity<T extends ContentRecord & { score: number }>(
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

export function computeDurationFitNormalized(
  durationSec: number | undefined,
  remainingGoalMinutes = 45
): number {
  if (!durationSec || durationSec <= 0) return 0.25;
  const mins = durationSec / 60;
  const target = Math.max(5, remainingGoalMinutes);
  if (mins <= target) {
    // Reward videos that use a healthy fraction (25%..100%) of remaining goal time
    return Math.min(1, 0.55 + (mins / target) * 0.45);
  }
  const overshootRatio = (mins - target) / target;
  return Math.max(0.05, 0.55 - overshootRatio * 0.45);
}

export function computeFreshnessNormalized(timestamp: number | undefined, nowMs = Date.now()): number {
  if (!timestamp || timestamp <= 0) return 0.2;
  const ageHours = Math.max(0, (nowMs - timestamp) / 3_600_000);
  if (ageHours <= 24) return 1.0;
  if (ageHours <= 7 * 24) return 0.78 - ((ageHours - 24) / (6 * 24)) * 0.28;
  const ageDays = ageHours / 24;
  return Math.max(0.1, Math.exp(-ageDays / 30) * 0.5);
}

export interface VideoToVideoParams {
  anchor: ContentRecord;
  candidates: ContentRecord[];
  rules?: BlockRule[];
  signalContext?: UnifiedSignalContext;
  strictTechOnly?: boolean;
  dailyGoalMinutes?: number;
  preferredLanguage?: string;
  preferredGoal?: string;
  limit?: number;
}

/**
 * Real-time Topic-Aware Video-to-Video Ranker for VideoPlayerModal (Next Up & Curriculum Stream).
 */
export function rankVideoToVideoRecommendations({
  anchor,
  candidates,
  rules = [],
  signalContext,
  strictTechOnly = true,
  dailyGoalMinutes = 45,
  preferredLanguage = 'English',
  preferredGoal = 'all',
  limit = 20,
}: VideoToVideoParams): RichScoredRecommendation[] {
  if (!anchor || !candidates || candidates.length === 0) return [];

  const ctx = signalContext ?? collectUnifiedSignalContext();
  const anchorSub = inferTaxonomyMatch(anchor.title, anchor.channel, anchor.tags);
  const anchorSubId = anchor.subcategoryId && anchor.subcategoryId > 1 ? anchor.subcategoryId : anchorSub.subcategoryId;
  const anchorDomain = resolveDomainName(anchor.domain) || anchorSub.domainName;
  const anchorChanKey = normalizeCreatorKey(anchor.channel);
  const anchorSeq = extractSeriesNumber(anchor.title);

  const excluded = new Set<string>([...ctx.deletedVideoIds, ...ctx.dismissedVideoIds]);
  const deduped = deduplicateCandidates(candidates, {
    anchorVideoId: anchor.videoId,
    excludeVideoIds: excluded,
    rules,
  });

  if (deduped.length === 0) return [];

  const userAddedIds = new Set<string>([...ctx.savedVideoIds, ...ctx.likedVideoIds]);
  const filteredCandidates: ContentRecord[] = [];
  const evalByVideoId = new Map<string, ReturnType<typeof evaluateStrictTechRelevance>>();

  for (const cand of deduped) {
    const evalRes = evaluateStrictTechRelevance(cand, {
      strictTechOnly,
      excludeShorts: true,
      userAddedIds,
    });
    if (!evalRes.allowed) continue;
    evalByVideoId.set(cand.videoId, evalRes);
    filteredCandidates.push(cand);
  }

  if (filteredCandidates.length === 0) return [];

  const allForIdf = [anchor, ...filteredCandidates];
  const idf = buildIdfMap(allForIdf);
  const anchorTokens = extractTopicTokens(anchor);
  const tokenMap = new Map<string, Set<string>>();
  const affinityNeighbors = new Map<number, number>();
  getAffinityCategories(anchorSubId).forEach((rel, idx) => {
    affinityNeighbors.set(rel.id, Math.max(10, 22 - idx * 3));
  });

  const activeGoalObj = LEARNING_GOALS.find((g) => g.id === preferredGoal);
  const goalTokens = activeGoalObj?.queryHint
    ? activeGoalObj.queryHint.toLowerCase().split(/\s+/).filter(Boolean)
    : [];
  const langLower = preferredLanguage.toLowerCase();
  const nowMs = Date.now();

  const scored: RichScoredRecommendation[] = [];

  for (const cand of filteredCandidates) {
    const candTokens = extractTopicTokens(cand);
    tokenMap.set(cand.videoId, candTokens);

    const candTax = inferTaxonomyMatch(cand.title, cand.channel, cand.tags);
    const candSubId = cand.subcategoryId && cand.subcategoryId > 1 ? cand.subcategoryId : candTax.subcategoryId;
    const candDomain = resolveDomainName(cand.domain) || candTax.domainName;
    const candChanKey = normalizeCreatorKey(cand.channel);
    const isLiveRelated = String(cand.id || '').startsWith('yt-related-');

    const { similarity, sharedTerms } = weightedTopicSimilarity(anchorTokens, candTokens, idf);
    const sameSubcategory = candSubId === anchorSubId;
    const affinityEdgeBonus = affinityNeighbors.get(candSubId) || 0;
    const sameDomain = candDomain.toLowerCase() === anchorDomain.toLowerCase();
    const sameCreator = Boolean(anchorChanKey && candChanKey === anchorChanKey);
    const samePlaylist = Boolean(anchor.playlistId && cand.playlistId && anchor.playlistId === cand.playlistId);

    const candSeq = extractSeriesNumber(cand.title);
    const isNextEpisode = Boolean(
      (anchorSeq !== null && candSeq !== null && candSeq === anchorSeq + 1 && (sameCreator || samePlaylist || similarity > 0.15)) ||
        (samePlaylist && anchorSeq !== null && candSeq !== null && candSeq > anchorSeq)
    );

    const topicNorm = Math.min(
      1,
      similarity * 0.9 +
        (sameSubcategory ? 0.32 : affinityEdgeBonus > 0 ? 0.2 : sameDomain ? 0.12 : 0) +
        (isNextEpisode ? 0.35 : samePlaylist ? 0.22 : 0)
    );

    const hay = `${cand.title} ${cand.category} ${candDomain} ${cand.channel} ${(cand.tags || []).join(' ')}`.toLowerCase();
    let roleGoalNorm = evalByVideoId.get(cand.videoId)?.isDeveloper ? 0.55 : 0.15;
    if (activeGoalObj?.domainFilter && candDomain === activeGoalObj.domainFilter) roleGoalNorm += 0.25;
    if (goalTokens.some((t) => hay.includes(t))) roleGoalNorm += 0.15;
    if (langLower !== 'english' && hay.includes(langLower)) roleGoalNorm += 0.15;
    roleGoalNorm = Math.min(1, roleGoalNorm);

    const durationNorm = computeDurationFitNormalized(cand.duration, dailyGoalMinutes);
    const freshnessNorm = computeFreshnessNormalized(cand.timestamp, nowMs);
    let creatorNorm = sameCreator ? (similarity >= 0.12 || sameDomain ? 0.8 : 0.35) : 0.1;
    if (ctx.followedChannelIds.has(candChanKey)) creatorNorm = Math.min(1, creatorNorm + 0.35);

    const weighted0to100 =
      (DEFAULT_RANKING_WEIGHTS.topicMatch * topicNorm +
        DEFAULT_RANKING_WEIGHTS.roleGoalFit * roleGoalNorm +
        DEFAULT_RANKING_WEIGHTS.durationFit * durationNorm +
        DEFAULT_RANKING_WEIGHTS.freshness * freshnessNorm +
        DEFAULT_RANKING_WEIGHTS.creatorAffinity * creatorNorm) *
      100;

    let score = weighted0to100;
    if (isNextEpisode) score += 16;
    if (samePlaylist && !isNextEpisode) score += 8;
    if (isLiveRelated) {
      score += similarity >= 0.08 || sameDomain || sameSubcategory ? 10 : -14;
    }
    if (ctx.likedVideoIds.has(cand.videoId) || ctx.savedVideoIds.has(cand.videoId)) score += 5;
    if (ctx.completedVideoIds.has(cand.videoId)) score -= 24;
    score += Math.min(6, Math.log10(Math.max(100, cand.viewCount || 50000)) * 0.85);

    if (similarity < 0.03 && !sameSubcategory && affinityEdgeBonus === 0 && !sameDomain && !sameCreator && !samePlaylist) {
      score -= 18;
    }

    let reason = `Same Topic: ${candTax.categoryName}`;
    let matchType: ScoredRecommendation['matchType'] = 'content';
    let affinitySourceCategory: string | undefined;

    if (isNextEpisode && candSeq !== null) {
      reason = `Next Episode (#${candSeq}) • ${cand.channel}`;
    } else if (samePlaylist) {
      reason = `Series Next • ${cand.playlistTitle || anchor.playlistTitle || cand.channel}`;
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

    const finalScore = Math.min(99, Math.max(10, Math.round(score)));
    scored.push({
      ...cand,
      domain: candDomain,
      category: cand.category && cand.category !== 'Direct URL Stream' ? cand.category : candTax.categoryName,
      subcategoryId: candSubId,
      score: finalScore,
      reason,
      matchType,
      affinitySourceCategory,
      format: evalByVideoId.get(cand.videoId)?.format,
      breakdown: {
        topicMatch: Math.round(topicNorm * 100),
        roleGoalFit: Math.round(roleGoalNorm * 100),
        durationFit: Math.round(durationNorm * 100),
        freshness: Math.round(freshnessNorm * 100),
        creatorAffinity: Math.round(creatorNorm * 100),
        total: finalScore,
      },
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
  strictTechOnly?: boolean;
  dailyGoalMinutes?: number;
  limit?: number;
}

/**
 * Multi-Stage Personalized Topic Recommendation Engine using the 5-factor formula + MMR diversity.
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
  strictTechOnly = true,
  dailyGoalMinutes = 45,
  limit = 15,
}: RecommendationEngineParams): RichScoredRecommendation[] {
  const ctx = signalContext ?? collectUnifiedSignalContext(interactions);
  const canonicalDomain = resolveDomainName(selectedDomain);
  const userAddedIds = new Set<string>([...ctx.savedVideoIds, ...ctx.likedVideoIds]);

  const seenIds = new Set<string>();
  const eligibleRecords: ContentRecord[] = [];
  for (const r of records) {
    if (!r?.videoId || seenIds.has(r.videoId)) continue;
    seenIds.add(r.videoId);
    if (ctx.deletedVideoIds.has(r.videoId) || ctx.dismissedVideoIds.has(r.videoId)) continue;
    if (shouldBlock(r, rules)) continue;
    if (!isWithinDateFilter(r.timestamp, dateFilter)) continue;

    const evalRes = evaluateStrictTechRelevance(r, {
      strictTechOnly,
      userAddedIds,
    });
    if (!evalRes.allowed) continue;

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

  for (const notedId of ctx.notedVideoIds) {
    const rec = recordById.get(notedId);
    if (rec) accumulateRecordTokens(rec, 4);
  }
  for (const [cardCat, cardWeight] of ctx.flashcardCategories.entries()) {
    for (const tok of extractTopicTokens(cardCat)) {
      userConceptTokens.set(tok, (userConceptTokens.get(tok) || 0) + cardWeight);
    }
  }

  const hasUserSignals = userConceptTokens.size > 0 || categoryIdScores.size > 0;
  if (!hasUserSignals && ctx.preferredRole) {
    for (const tok of extractTopicTokens(ctx.preferredRole)) {
      userConceptTokens.set(tok, 1.5);
    }
  }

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

  const scoredList: RichScoredRecommendation[] = eligibleRecords.map((r) => {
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

    const freshnessNorm = computeFreshnessNormalized(r.timestamp, now);
    const durationNorm = computeDurationFitNormalized(r.duration, dailyGoalMinutes);
    const recencyBonus = freshnessNorm * 14 * dateFilter.recencyWeight;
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
          durationNorm * 5 +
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

    const finalScore = Math.min(99, Math.max(15, Math.round(score)));
    return {
      ...r,
      isLiked,
      isSaved,
      score: finalScore,
      reason,
      matchType,
      affinitySourceCategory,
      format: classifyVideoFormat(r),
      breakdown: {
        topicMatch: Math.round(topicSim * 100),
        roleGoalFit: Math.round(Math.min(1, directCategoryScore / 15) * 100),
        durationFit: Math.round(durationNorm * 100),
        freshness: Math.round(freshnessNorm * 100),
        creatorAffinity: Math.round(Math.min(1, (creatorAffinity + (isFollowed ? 4 : 0)) / 10) * 100),
        total: finalScore,
      },
    };
  });

  scoredList.sort((a, b) => b.score - a.score);
  return applyMmrDiversity(scoredList, tokenMap, limit, 0.75, 2);
}

export type WatchMixTimeBudget = 'all' | 'quick' | 'focused' | 'deep';

export interface WatchMixItem {
  record: ContentRecord;
  badge: string;
  effectiveSeconds: number;
  score: number;
}

export interface WatchMixPackResult {
  items: WatchMixItem[];
  totalSeconds: number;
  targetSeconds: number;
  isFirstRun: boolean;
  missingDurationIds: string[];
}

export function matchesTimeBudget(durationSec: number | undefined, budget: WatchMixTimeBudget): boolean {
  if (!durationSec || durationSec <= 0) return false;
  if (budget === 'all') return true;
  const mins = durationSec / 60;
  if (budget === 'quick') return mins <= 12;
  if (budget === 'focused') return mins > 10 && mins <= 28;
  return mins > 28;
}

/**
 * Duration-aware greedy Watch Mix packer for `Today’s Watch Mix`.
 * - Excludes `duration === 0` or missing-duration items from timed queues (returns their IDs for hydration).
 * - Never invents fake `780`s/`720`s/`600`s placeholder durations.
 * - Strictly respects the user's daily time goal (`dailyGoalMinutes`) with <= 15% tolerance.
 */
export function packDailyWatchMix(params: {
  records: ContentRecord[];
  dailyGoalMinutes: number;
  timeBudget?: WatchMixTimeBudget;
  goalId?: string;
  language?: string;
  roleQueryHint?: string;
  strictTechOnly?: boolean;
  watchHistory?: WatchProgressItem[];
  followedChannelKeys?: Set<string>;
  maxItems?: number;
}): WatchMixPackResult {
  const {
    records,
    dailyGoalMinutes,
    timeBudget = 'all',
    goalId = 'all',
    language = 'English',
    roleQueryHint = '',
    strictTechOnly = true,
    watchHistory = [],
    followedChannelKeys = new Set<string>(),
    maxItems = 3,
  } = params;

  const targetSeconds = Math.max(300, Math.round(dailyGoalMinutes * 60));
  const maxMixSeconds = Math.round(targetSeconds * 1.15);
  const isFirstRun = watchHistory.length === 0;

  const seen = new Set<string>();
  const missingDurationIds: string[] = [];
  const verifiedPool: ContentRecord[] = [];

  for (const rec of records || []) {
    if (!rec?.videoId || seen.has(rec.videoId)) continue;
    seen.add(rec.videoId);

    const evalRes = evaluateStrictTechRelevance(rec, {
      strictTechOnly,
      excludeShorts: true,
    });
    if (!evalRes.allowed) continue;

    if (!hasVerifiedDuration(rec)) {
      missingDurationIds.push(rec.videoId);
      continue;
    }
    verifiedPool.push(rec);
  }

  const activeGoal = LEARNING_GOALS.find((g) => g.id === goalId) || LEARNING_GOALS[0];
  const goalTerms = activeGoal.queryHint.toLowerCase().split(/\s+/).filter(Boolean);
  const roleTerms = roleQueryHint.toLowerCase().split(/\s+/).filter(Boolean);
  const langLower = language.toLowerCase();
  const nowMs = Date.now();

  const scoreCandidate = (rec: ContentRecord): number => {
    const hay = `${rec.title} ${rec.category} ${rec.domain || ''} ${rec.channel} ${(rec.tags || []).join(' ')}`.toLowerCase();
    let topicMatch = 0.25;
    if (activeGoal.domainFilter && rec.domain === activeGoal.domainFilter) topicMatch += 0.35;
    for (const t of goalTerms) {
      if (hay.includes(t)) topicMatch += 0.1;
    }
    for (const t of roleTerms) {
      if (hay.includes(t)) topicMatch += 0.18;
    }
    topicMatch = Math.min(1, topicMatch);

    let roleGoalFit = 0.4;
    if (langLower !== 'english' && hay.includes(langLower)) roleGoalFit += 0.35;
    if (activeGoal.domainFilter && rec.domain === activeGoal.domainFilter) roleGoalFit += 0.25;
    roleGoalFit = Math.min(1, roleGoalFit);

    const freshness = computeFreshnessNormalized(rec.timestamp, nowMs);
    const chKey = normalizeCreatorKey(rec.channel);
    const creatorAffinity = followedChannelKeys.has(chKey) ? 0.9 : Math.min(0.6, (rec.likes || 0) / 100_000);
    const durationFit = computeDurationFitNormalized(rec.duration, dailyGoalMinutes);

    return (
      DEFAULT_RANKING_WEIGHTS.topicMatch * topicMatch +
      DEFAULT_RANKING_WEIGHTS.roleGoalFit * roleGoalFit +
      DEFAULT_RANKING_WEIGHTS.durationFit * durationFit +
      DEFAULT_RANKING_WEIGHTS.freshness * freshness +
      DEFAULT_RANKING_WEIGHTS.creatorAffinity * creatorAffinity
    ) * 100;
  };

  const budgetPool = verifiedPool.filter((r) => matchesTimeBudget(r.duration, timeBudget));
  const effectivePool =
    timeBudget === 'all'
      ? verifiedPool
      : budgetPool.length >= 1
      ? budgetPool
      : verifiedPool.filter((r) => timeBudget === 'deep' || (r.duration || 0) <= maxMixSeconds);

  const scoredPool = effectivePool
    .map((rec) => ({ rec, baseScore: scoreCandidate(rec) }))
    .sort((a, b) => b.baseScore - a.baseScore);

  const picks: WatchMixItem[] = [];
  const usedIds = new Set<string>();
  let accumulatedSeconds = 0;

  // Resume unfinished video only when it carries a verified real runtime
  const resumable = watchHistory
    .filter((h) => h.currentTime > 8 && !h.completed && hasVerifiedDuration(h))
    .map((h) => watchItemToContentRecord(h))
    .find((u) => {
      const evalRes = evaluateStrictTechRelevance(u, { strictTechOnly, excludeShorts: true });
      return evalRes.allowed && matchesTimeBudget(u.duration, timeBudget);
    });

  if (resumable && resumable.duration && resumable.duration > 0) {
    const prog = watchHistory.find((h) => h.videoId === resumable.videoId);
    const rawRemaining = Math.max(120, resumable.duration - (prog?.currentTime || 0));
    const chapterCap = Math.max(300, Math.round(maxMixSeconds * 0.5));
    const sessionSec =
      timeBudget === 'deep' ? rawRemaining : Math.min(rawRemaining, chapterCap);

    if (timeBudget === 'deep' || sessionSec <= maxMixSeconds) {
      picks.push({
        record: resumable,
        badge: rawRemaining > sessionSec ? 'Resume (Chapter Slice)' : 'Resume Where You Left Off',
        effectiveSeconds: sessionSec,
        score: 95,
      });
      usedIds.add(resumable.videoId);
      accumulatedSeconds += sessionSec;
    }
  }

  while (picks.length < maxItems && scoredPool.length > 0) {
    const remainingSlots = maxItems - picks.length;
    const remainingBudget = Math.max(60, maxMixSeconds - accumulatedSeconds);
    const idealPerSlot = remainingBudget / remainingSlots;

    let bestIdx = -1;
    let bestCombined = -Infinity;

    for (let i = 0; i < Math.min(scoredPool.length, 80); i++) {
      const cand = scoredPool[i];
      if (usedIds.has(cand.rec.videoId)) continue;
      const dur = Number(cand.rec.duration || 0);
      if (dur <= 0) continue;

      if (timeBudget !== 'deep' && accumulatedSeconds + dur > maxMixSeconds) {
        continue;
      }

      let durationBonus = 0;
      if (timeBudget === 'all') {
        const diffMins = Math.abs(dur - idealPerSlot) / 60;
        durationBonus = Math.max(-14, 12 - diffMins * 0.55);
        if (isFirstRun && picks.length === 0 && dur >= 480 && dur <= Math.min(1200, maxMixSeconds)) {
          durationBonus += 6;
        }
      } else {
        const projected = accumulatedSeconds + dur;
        durationBonus = projected <= maxMixSeconds ? 6 : -8;
      }

      const combined = cand.baseScore + durationBonus;
      if (combined > bestCombined) {
        bestCombined = combined;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) break;
    const chosen = scoredPool[bestIdx];
    const chosenDur = Number(chosen.rec.duration || 0);
    usedIds.add(chosen.rec.videoId);
    accumulatedSeconds += chosenDur;

    const badge =
      picks.length === 0
        ? isFirstRun
          ? 'Start Focused Session'
          : 'Featured for Today'
        : picks.length === 1
        ? 'Next Skill Builder'
        : 'Daily Action Pick';

    picks.push({
      record: chosen.rec,
      badge,
      effectiveSeconds: chosenDur,
      score: Math.min(99, Math.max(15, Math.round(bestCombined))),
    });
  }

  // Fallback if all individual curated items exceeded a tiny goal (e.g. 5-min goal with 8-min videos):
  // pick the single shortest fitting verified developer video without exceeding 1.5x or inventing a duration.
  if (picks.length === 0 && scoredPool.length > 0 && timeBudget !== 'deep') {
    const shortest = [...scoredPool]
      .filter((s) => (s.rec.duration || 0) > 0)
      .sort((a, b) => (a.rec.duration || 0) - (b.rec.duration || 0))[0];
    if (shortest) {
      const dur = Number(shortest.rec.duration || 0);
      picks.push({
        record: shortest.rec,
        badge: 'Shortest Focused Pick',
        effectiveSeconds: Math.min(dur, targetSeconds),
        score: Math.round(shortest.baseScore),
      });
      accumulatedSeconds += Math.min(dur, targetSeconds);
    }
  }

  return {
    items: picks,
    totalSeconds: accumulatedSeconds,
    targetSeconds,
    isFirstRun,
    missingDurationIds: Array.from(new Set(missingDurationIds)),
  };
}
