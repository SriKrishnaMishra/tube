export {
  extractTopicTokens,
  extractSeriesNumber,
  classifyVideoFormat,
  evaluateStrictTechRelevance,
  deduplicateCandidates,
} from './services/recommendations/classifier';
export type {
  VideoFormat,
  StrictTechEvaluation,
  RelevanceFilterOptions,
} from './services/recommendations/classifier';

export {
  DEFAULT_RANKING_WEIGHTS,
  isWithinDateFilter,
  computeAffinityScores,
  rankVideoToVideoRecommendations,
  rankRecommendations,
  packDailyWatchMix,
  matchesTimeBudget,
} from './services/recommendations/ranker';
export type {
  RankingWeights,
  ScoreBreakdown,
  RichScoredRecommendation,
  VideoToVideoParams,
  RecommendationEngineParams,
  WatchMixTimeBudget,
  WatchMixItem,
  WatchMixPackResult,
} from './services/recommendations/ranker';
