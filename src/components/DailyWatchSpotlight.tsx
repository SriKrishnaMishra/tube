import { useMemo, useState, useEffect } from 'react';
import {
  Play,
  Clock,
  ListVideo,
  Check,
  ListPlus,
  Sparkles,
  ChevronRight,
  GraduationCap,
} from 'lucide-react';
import { ContentRecord } from '../types';
import {
  formatDuration,
  getWatchHistory,
  getWatchProgress,
} from '../utils/watchHistory';
import { getHighResThumbnail, getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';
import {
  LEARNING_GOALS,
  USER_PREFS_UPDATED_EVENT,
  getUserPreferences,
  UserPreferences,
} from '../utils/userPreferences';
import { addToStudyQueue, setStudyQueue } from '../utils/studyQueue';
import { INDIAN_REGIONAL_VIDEOS } from '../data/indianTechHubs';
import { getDailyHabitState, HABIT_UPDATED_EVENT } from '../utils/habitTracker';
import { getFollowedChannelIds } from '../utils/socialStore';
import { packDailyWatchMix, WatchMixTimeBudget } from '../services/recommendations/ranker';
import { hydrateVideoMetadataBatch } from '../services/youtube/ingest';
import { normalizeCreatorKey } from '../services/recommendations/classifier';

type QuickStartRole = 'all' | 'frontend' | 'backend' | 'ai-ml' | 'dsa';

const QUICK_START_ROLES: { id: QuickStartRole; label: string; hint: string }[] = [
  { id: 'all', label: 'All Tracks', hint: '' },
  { id: 'frontend', label: 'Frontend', hint: 'react nextjs typescript tailwind css frontend' },
  { id: 'backend', label: 'Backend', hint: 'nodejs fastapi django api docker system design postgres' },
  { id: 'ai-ml', label: 'AI / ML', hint: 'ai llm rag langchain python neural deep learning' },
  { id: 'dsa', label: 'DSA', hint: 'dsa algorithm leetcode data structure dynamic programming' },
];

export type TimeBudget = WatchMixTimeBudget;

const TIME_BUDGET_OPTIONS: { id: TimeBudget; label: string; hint: string }[] = [
  { id: 'all', label: 'Daily Mix', hint: 'Balanced 3-video sequence matched to your daily goal' },
  { id: 'quick', label: '5–10 min', hint: 'Quick practical concepts (<= 12m)' },
  { id: 'focused', label: '15–25 min', hint: 'Hands-on walkthroughs (12–28m)' },
  { id: 'deep', label: '30+ min', hint: 'Deep-dive masterclasses (30m+)' },
];

export interface DailyWatchSpotlightProps {
  records: ContentRecord[];
  onPlayInModal?: (record: ContentRecord) => void;
  onLeadVideoChange?: (videoId: string | null) => void;
}

export function DailyWatchSpotlight({
  records,
  onPlayInModal,
  onLeadVideoChange,
}: DailyWatchSpotlightProps) {
  const [timeBudget, setTimeBudget] = useState<TimeBudget>('all');
  const [prefs, setPrefs] = useState<UserPreferences>(() => getUserPreferences());
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState<number>(
    () => getDailyHabitState().dailyGoalMinutes
  );
  const [quickStartRole, setQuickStartRole] = useState<QuickStartRole>('all');
  const [queuedFlash, setQueuedFlash] = useState<string | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [hydratedDurations, setHydratedDurations] = useState<Record<string, number>>({});

  useEffect(() => {
    const syncPrefs = (evt?: Event) => {
      const custom = evt as CustomEvent<UserPreferences> | undefined;
      setPrefs(custom?.detail || getUserPreferences());
    };
    const syncHistory = () => setHistoryVersion((v) => v + 1);
    const syncHabit = () => setDailyGoalMinutes(getDailyHabitState().dailyGoalMinutes);
    window.addEventListener(USER_PREFS_UPDATED_EVENT, syncPrefs);
    window.addEventListener('devtube-watch-history-updated', syncHistory);
    window.addEventListener(HABIT_UPDATED_EVENT, syncHabit);
    return () => {
      window.removeEventListener(USER_PREFS_UPDATED_EVENT, syncPrefs);
      window.removeEventListener('devtube-watch-history-updated', syncHistory);
      window.removeEventListener(HABIT_UPDATED_EVENT, syncHabit);
    };
  }, []);

  const activeGoal = useMemo(
    () => LEARNING_GOALS.find((g) => g.id === prefs.goal) || LEARNING_GOALS[0],
    [prefs.goal]
  );

  const { dailyMix, isFirstRunWorkspace, missingDurationIds } = useMemo(() => {
    const combined = [...records, ...INDIAN_REGIONAL_VIDEOS].map((r) => {
      const hydrated = hydratedDurations[r.videoId];
      return hydrated && hydrated > 0 && (!r.duration || r.duration <= 0)
        ? { ...r, duration: hydrated }
        : r;
    });
    const history = getWatchHistory();
    const roleHint = QUICK_START_ROLES.find((r) => r.id === quickStartRole)?.hint || '';
    const followedKeys = new Set(getFollowedChannelIds().map((id) => normalizeCreatorKey(id)));

    const packed = packDailyWatchMix({
      records: combined,
      dailyGoalMinutes,
      timeBudget,
      goalId: prefs.goal,
      language: prefs.language,
      roleQueryHint: roleHint,
      strictTechOnly: prefs.strictTechOnly,
      watchHistory: history,
      followedChannelKeys: followedKeys,
      maxItems: 3,
    });

    return {
      dailyMix: packed.items,
      isFirstRunWorkspace: packed.isFirstRun,
      missingDurationIds: packed.missingDurationIds,
    };
  }, [records, hydratedDurations, timeBudget, prefs.goal, prefs.language, prefs.strictTechOnly, historyVersion, dailyGoalMinutes, quickStartRole]);

  // Hydrate missing durations in background so timed Watch Mix never uses 0 or 12:00 fallbacks
  useEffect(() => {
    const unhydrated = missingDurationIds.filter((id) => !hydratedDurations[id]).slice(0, 30);
    if (unhydrated.length === 0) return;
    const controller = new AbortController();
    void hydrateVideoMetadataBatch(unhydrated, { signal: controller.signal }).then((metaMap) => {
      if (controller.signal.aborted) return;
      const nextPatch: Record<string, number> = {};
      for (const [vid, meta] of Object.entries(metaMap)) {
        if (meta.durationSeconds > 0) nextPatch[vid] = meta.durationSeconds;
      }
      if (Object.keys(nextPatch).length > 0) {
        setHydratedDurations((prev) => ({ ...prev, ...nextPatch }));
      }
    });
    return () => controller.abort();
  }, [missingDurationIds, hydratedDurations]);

  const leadVideoId = dailyMix[0]?.record.videoId || null;

  useEffect(() => {
    onLeadVideoChange?.(leadVideoId);
  }, [leadVideoId, onLeadVideoChange]);

  if (dailyMix.length === 0) return null;

  const lead = dailyMix[0];
  const secondary = dailyMix.slice(1, 3);
  const leadProgress = getWatchProgress(lead.record.videoId);
  const totalMixSeconds = dailyMix.reduce((acc, item) => acc + item.effectiveSeconds, 0);
  const totalMixMinutes = Math.max(5, Math.round(totalMixSeconds / 60));

  const handleStartDailyMix = () => {
    const videos = dailyMix.map((m) => m.record);
    setStudyQueue(videos, 0, {
      type: 'custom',
      id: `daily-mix-${timeBudget}`,
      title: `Today’s Watch Mix (${videos.length})`,
    });
    onPlayInModal?.(videos[0]);
  };

  return (
    <section
      aria-label="Today's Watch Spotlight"
      className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] overflow-hidden"
    >
      {/* Top Bar: Time Budget Picker + 1-Click Start Mix */}
      <div className="px-3.5 py-2.5 border-b border-zinc-200 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#141417] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            <Sparkles size={13} strokeWidth={1.75} className="text-[#0D99FF]" />
            <span>{isFirstRunWorkspace ? 'Start Your First 15-Min Session' : 'Start Watching Now'}</span>
            {isFirstRunWorkspace && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#202026] text-zinc-500 dark:text-zinc-400 border border-zinc-200 dark:border-white/[0.08]">
                Starter Workspace
              </span>
            )}
          </span>

          <div className="flex items-center gap-1 flex-wrap">
            {TIME_BUDGET_OPTIONS.map((opt) => {
              const active = timeBudget === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTimeBudget(opt.id)}
                  title={opt.hint}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                      : 'bg-white dark:bg-[#18181C] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={handleStartDailyMix}
          className="px-3 py-1 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          title={`Load ${dailyMix.length} videos into your Study Queue (${totalMixMinutes}m matched to your ${dailyGoalMinutes}m daily goal)`}
        >
          <ListVideo size={13} />
          <span>Play Today&apos;s {dailyMix.length}-Video Mix</span>
          <span className="text-[10px] font-mono opacity-90">
            ({totalMixMinutes}m / {dailyGoalMinutes}m goal)
          </span>
        </button>
      </div>

      {/* First-Run Onboarding Role Picker (when watch history is empty) */}
      {isFirstRunWorkspace && (
        <div className="px-3.5 py-2 border-b border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Pick your starting track to tailor today&apos;s session:
          </span>
          <div className="flex items-center gap-1 flex-wrap">
            {QUICK_START_ROLES.map((role) => (
              <button
                key={role.id}
                type="button"
                onClick={() => setQuickStartRole(role.id)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                  quickStartRole === role.id
                    ? 'bg-[#0D99FF]/12 text-[#0D99FF] border-[#0D99FF]/40'
                    : 'bg-zinc-50 dark:bg-[#141417] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/40'
                }`}
              >
                {role.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Stage: Featured HD Card + 2 Up-Next Cards */}
      <div className="p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        {/* Featured Lead Video */}
        <div className="lg:col-span-7 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] overflow-hidden flex flex-col sm:flex-row">
          <div
            role="button"
            tabIndex={0}
            onClick={() => onPlayInModal?.(lead.record)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onPlayInModal?.(lead.record);
              }
            }}
            aria-label={`Watch ${lead.record.title}`}
            className="relative sm:w-[54%] aspect-video sm:aspect-auto bg-zinc-950 overflow-hidden shrink-0 cursor-pointer group"
          >
            <img
              src={getHighResThumbnail(lead.record)}
              alt={lead.record.title}
              onError={(e) => handleThumbnailError(e, lead.record.videoId)}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-black/15 group-hover:bg-black/35 transition-colors flex items-center justify-center">
              <div className="w-11 h-11 rounded-full bg-[#0D99FF] group-hover:bg-[#0B87E0] text-white flex items-center justify-center transition-transform group-hover:scale-105">
                <Play size={18} fill="white" className="ml-0.5" />
              </div>
            </div>

            {lead.record.duration && lead.record.duration > 0 ? (
              <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-zinc-950/90 border border-white/15 text-[10px] font-mono text-white inline-flex items-center gap-1">
                <Clock size={9} />
                {formatDuration(lead.record.duration)}
              </span>
            ) : null}

            {leadProgress && leadProgress.progressPercent > 0 && (
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/60">
                <div
                  className="h-full bg-[#0D99FF]"
                  style={{ width: `${leadProgress.progressPercent}%` }}
                />
              </div>
            )}
          </div>

          <div className="p-3.5 flex flex-col justify-between gap-3 flex-1 min-w-0">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                <span className="px-1.5 py-0.5 rounded bg-[#0D99FF]/10 text-[#0D99FF] border border-[#0D99FF]/25 text-[10px] font-medium">
                  {lead.badge}
                </span>
                <span className="text-[#0D99FF] font-semibold truncate">
                  {lead.record.channel}
                </span>
                <span className="text-zinc-400">·</span>
                <span className="text-zinc-500 dark:text-zinc-400 truncate">
                  {lead.record.category}
                </span>
              </div>
              <h3
                onClick={() => onPlayInModal?.(lead.record)}
                className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#0D99FF] line-clamp-2 leading-snug cursor-pointer"
              >
                {lead.record.title}
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                {leadProgress && leadProgress.currentTime > 8 && !leadProgress.completed
                  ? `Resume from ${formatDuration(leadProgress.currentTime)} (${leadProgress.progressPercent}% done).`
                  : lead.record.duration && lead.record.duration >= 1800
                  ? `${Math.round(lead.record.duration / 60)}m course with clickable chapter milestones & end quiz.`
                  : `Ad-free HD stream matched to ${activeGoal.label}. Watch & log 1 daily action.`}
              </p>

              {/* Interactive 20m Chapter Slice Scrubber for Long Courses (>= 30m) */}
              {lead.record.duration && lead.record.duration >= 1800 ? (() => {
                const totalDur = lead.record.duration;
                const sliceSec = 1200; // 20-minute slice
                const sliceCount = Math.min(8, Math.max(2, Math.ceil(totalDur / sliceSec)));
                const curPos = leadProgress?.currentTime || 0;
                const activeSliceIdx = Math.min(sliceCount - 1, Math.floor(curPos / sliceSec));
                const sliceStart = activeSliceIdx * sliceSec;
                const sliceEnd = Math.min(totalDur, (activeSliceIdx + 1) * sliceSec);

                return (
                  <div className="pt-1.5 border-t border-zinc-200 dark:border-white/[0.06] space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="font-mono text-[#0D99FF] font-medium">
                        Slice {activeSliceIdx + 1} of {sliceCount} · {formatDuration(sliceStart)}–{formatDuration(sliceEnd)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onPlayInModal?.({
                            ...lead.record,
                            startTime: sliceStart,
                            startQuizOnOpen: true,
                          } as ContentRecord)
                        }
                        className="inline-flex items-center gap-1 text-[#10B981] hover:underline font-medium cursor-pointer"
                        title="Open 3-question slice recall quiz"
                      >
                        <GraduationCap size={11} />
                        <span>Test Slice Recall (3 Qs)</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
                      {Array.from({ length: sliceCount }).map((_, idx) => {
                        const sTime = idx * sliceSec;
                        const isDone = curPos >= Math.min(totalDur, (idx + 1) * sliceSec);
                        const isCurrent = idx === activeSliceIdx;
                        return (
                          <button
                            key={`slice-pill-${idx}`}
                            type="button"
                            onClick={() => onPlayInModal?.({ ...lead.record, startTime: sTime })}
                            title={`Jump to Slice ${idx + 1} (${formatDuration(sTime)})`}
                            className={`px-1.5 py-0.5 rounded text-[9px] font-mono border transition-colors cursor-pointer shrink-0 ${
                              isCurrent
                                ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                                : isDone
                                ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30'
                                : 'bg-white dark:bg-[#18181C] text-zinc-500 dark:text-zinc-400 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
                            }`}
                          >
                            {formatDuration(sTime)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })() : null}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onPlayInModal?.(lead.record)}
                className="flex-1 py-2 px-3 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Play size={13} fill="currentColor" />
                <span>
                  {leadProgress && leadProgress.currentTime > 8 && !leadProgress.completed
                    ? 'Resume Watching'
                    : 'Watch Now (Ad-Free)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  addToStudyQueue(lead.record);
                  setQueuedFlash(lead.record.videoId);
                  setTimeout(() => setQueuedFlash(null), 1800);
                }}
                className="p-2 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] hover:border-[#0D99FF]/50 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                title="Add to Study Queue"
              >
                {queuedFlash === lead.record.videoId ? (
                  <Check size={14} className="text-[#10B981]" />
                ) : (
                  <ListPlus size={14} />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* 2 Compact Up-Next Cards */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-2.5">
          {secondary.map(({ record: vid, badge }) => (
            <div
              key={`spot-${vid.videoId}`}
              className="flex-1 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] hover:border-[#0D99FF]/50 p-2.5 flex items-center gap-3 transition-colors group"
            >
              <div
                role="button"
                tabIndex={0}
                onClick={() => onPlayInModal?.(vid)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onPlayInModal?.(vid);
                  }
                }}
                className="relative w-28 sm:w-32 aspect-video rounded-md bg-zinc-950 overflow-hidden shrink-0 cursor-pointer"
                aria-label={`Play ${vid.title}`}
              >
                <img
                  src={getVideoThumbnail(vid)}
                  alt={vid.title}
                  loading="lazy"
                  onError={(e) => handleThumbnailError(e, vid.videoId)}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/15 group-hover:bg-black/40 flex items-center justify-center transition-colors">
                  <Play size={14} fill="white" className="text-white" />
                </div>
                {vid.duration && vid.duration > 0 ? (
                  <span className="absolute bottom-1 right-1 px-1 rounded bg-zinc-950/90 border border-white/15 text-[9px] font-mono text-white">
                    {formatDuration(vid.duration)}
                  </span>
                ) : null}
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <span className="text-[10px] font-medium text-[#0D99FF] block">{badge}</span>
                <h4
                  onClick={() => onPlayInModal?.(vid)}
                  className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#0D99FF] line-clamp-2 min-h-[2.25rem] leading-snug cursor-pointer"
                  title={vid.title}
                >
                  {vid.title}
                </h4>
                <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-500 dark:text-zinc-400">
                  <span className="truncate">{vid.channel}</span>
                  <button
                    type="button"
                    onClick={() => onPlayInModal?.(vid)}
                    className="inline-flex items-center gap-0.5 text-[#0D99FF] font-medium hover:underline cursor-pointer shrink-0"
                  >
                    <span>Watch</span>
                    <ChevronRight size={10} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default DailyWatchSpotlight;
