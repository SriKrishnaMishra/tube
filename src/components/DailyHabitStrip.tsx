import { useEffect, useMemo, useState } from 'react';
import {
  Flame,
  Bookmark,
  Play,
  ChevronDown,
  ChevronUp,
  Layers,
  Trash2,
  Target,
  ListChecks,
  Check,
  Plus,
} from 'lucide-react';
import { ContentRecord } from '../types';
import {
  DailyActionItem,
  DailyHabitState,
  HABIT_UPDATED_EVENT,
  addDailyAction,
  deleteDailyAction,
  getDailyActions,
  getDailyHabitState,
  getWatchLaterIds,
  getWeeklyHabitDays,
  setDailyGoalMinutes,
  toggleDailyAction,
  toggleWatchLaterId,
} from '../utils/habitTracker';
import {
  FLASHCARDS_UPDATED_EVENT,
  StudyFlashcard,
  getFlashcards,
  reviewFlashcard,
} from '../utils/flashcardStorage';
import { INDIAN_REGIONAL_VIDEOS } from '../data/indianTechHubs';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';
import { formatDuration, getWatchHistory } from '../utils/watchHistory';

export interface DailyHabitStripProps {
  records: ContentRecord[];
  onPlayInModal?: (record: ContentRecord) => void;
  onOpenFlashcards?: () => void;
}

const GOAL_PRESETS = [10, 15, 30, 45, 60] as const;

function getDueFlashcards(): StudyFlashcard[] {
  const now = Date.now();
  return getFlashcards().filter((c) => !c.nextReviewAt || c.nextReviewAt <= now);
}

export function DailyHabitStrip({
  records,
  onPlayInModal,
  onOpenFlashcards,
}: DailyHabitStripProps) {
  const [habit, setHabit] = useState<DailyHabitState>(() => getDailyHabitState());
  const [watchLaterIds, setWatchLaterIds] = useState<string[]>(() => getWatchLaterIds());
  const [dailyActions, setDailyActions] = useState<DailyActionItem[]>(() => getDailyActions());
  const [dueCards, setDueCards] = useState<StudyFlashcard[]>(() => getDueFlashcards());
  const [isStarterDeckOnly, setIsStarterDeckOnly] = useState<boolean>(() => {
    const cards = getFlashcards();
    return getWatchHistory().length === 0 && cards.every((c) => c.id.startsWith('fc-seed-'));
  });
  const [activeDrawer, setActiveDrawer] = useState<'none' | 'watch-later' | 'actions' | 'warmup'>('none');
  const [warmupFlipped, setWarmupFlipped] = useState(false);
  const [newActionText, setNewActionText] = useState('');

  useEffect(() => {
    const syncHabit = () => {
      setHabit(getDailyHabitState());
      setWatchLaterIds(getWatchLaterIds());
      setDailyActions(getDailyActions());
    };
    const syncCards = () => {
      const cards = getFlashcards();
      setDueCards(getDueFlashcards());
      setIsStarterDeckOnly(
        getWatchHistory().length === 0 && cards.every((c) => c.id.startsWith('fc-seed-'))
      );
    };
    window.addEventListener(HABIT_UPDATED_EVENT, syncHabit);
    window.addEventListener(FLASHCARDS_UPDATED_EVENT, syncCards);
    window.addEventListener('devtube-watch-history-updated', syncCards);
    return () => {
      window.removeEventListener(HABIT_UPDATED_EVENT, syncHabit);
      window.removeEventListener(FLASHCARDS_UPDATED_EVENT, syncCards);
      window.removeEventListener('devtube-watch-history-updated', syncCards);
    };
  }, []);

  const dueCount = dueCards.length;
  const activeWarmupCard = dueCards[0] || null;

  const watchLaterRecords = useMemo<ContentRecord[]>(() => {
    const lookup = new Map<string, ContentRecord>();
    for (const r of [...records, ...INDIAN_REGIONAL_VIDEOS]) {
      if (r?.videoId && !lookup.has(r.videoId)) {
        lookup.set(r.videoId, r);
      }
    }
    return watchLaterIds.map((id) => {
      const found = lookup.get(id);
      if (found) return found;
      return {
        id: `watch-later-${id}`,
        videoId: id,
        title: `Saved Masterclass (${id})`,
        channel: 'DevTube Saved',
        category: 'Watch Later',
        timestamp: Date.now(),
        source: 'sidebar',
        thumbnailUrl: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
      };
    });
  }, [watchLaterIds, records]);

  const weeklyDays = useMemo(() => getWeeklyHabitDays(habit), [habit]);
  const pendingActionsCount = useMemo(
    () => dailyActions.filter((a) => !a.done).length,
    [dailyActions]
  );

  const todayMins = Math.floor(habit.todaySeconds / 60);
  const goalPct = Math.min(
    100,
    Math.round((habit.todaySeconds / Math.max(1, habit.dailyGoalMinutes * 60)) * 100)
  );

  const handleAddAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newActionText.trim()) return;
    setDailyActions(addDailyAction(newActionText));
    setNewActionText('');
  };

  return (
    <section
      aria-label="Daily study habit tracker, actions, and Watch Later"
      className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] overflow-hidden"
    >
      <div className="min-h-[40px] px-3 py-1.5 flex flex-wrap md:flex-nowrap items-center justify-between gap-2">
        {/* Left Metrics: Streak + 7-Day Rhythm + Configurable Goal */}
        <div className="flex flex-wrap md:flex-nowrap items-center gap-2 sm:gap-3 text-xs min-w-0">
          <div
            className="inline-flex items-center gap-1.5 font-medium text-zinc-900 dark:text-zinc-100 whitespace-nowrap"
            title={`Best streak: ${habit.bestStreak} days`}
          >
            <Flame size={14} strokeWidth={1.75} className="text-[#F59E0B] shrink-0" />
            <span className="font-mono tabular-nums">{habit.currentStreak}d</span>
            <span className="text-zinc-500 dark:text-zinc-400">streak</span>
          </div>

          {/* 7-Day Consistency Dots */}
          <div
            className="hidden xl:flex items-center gap-1 shrink-0"
            title="7-day daily watch consistency"
            aria-label="7-day daily watch consistency"
          >
            {weeklyDays.map((day) => (
              <div
                key={day.dateKey}
                title={`${day.dateKey}: ${day.minutes}m watched`}
                className={`w-4 h-4 rounded-[4px] flex items-center justify-center text-[9px] font-mono font-medium border ${
                  day.metGoal
                    ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40'
                    : day.minutes > 0
                    ? 'bg-[#0D99FF]/15 text-[#0D99FF] border-[#0D99FF]/35'
                    : day.isToday
                    ? 'bg-zinc-100 dark:bg-[#202026] text-zinc-700 dark:text-zinc-200 border-zinc-300 dark:border-white/20'
                    : 'bg-zinc-50 dark:bg-[#141417] text-zinc-400 dark:text-zinc-500 border-zinc-200 dark:border-white/[0.06]'
                }`}
              >
                {day.label}
              </div>
            ))}
          </div>

          <span className="h-3.5 w-px bg-zinc-200 dark:bg-white/[0.08] shrink-0" aria-hidden="true" />

          <div className="flex items-center gap-1.5 min-w-0">
            <Target size={13} strokeWidth={1.75} className="text-[#0D99FF] shrink-0" />
            <span className="text-zinc-600 dark:text-zinc-300 font-medium whitespace-nowrap">
              Today:{' '}
              <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {todayMins}m
              </span>
              <span className="text-zinc-400 mx-0.5">/</span>
              <select
                aria-label="Daily watch goal in minutes"
                value={habit.dailyGoalMinutes}
                onChange={(e) => setHabit(setDailyGoalMinutes(Number(e.target.value)))}
                className="bg-transparent font-mono tabular-nums text-zinc-900 dark:text-zinc-100 cursor-pointer outline-none hover:text-[#0D99FF]"
                title="Adjust your daily watch goal"
              >
                {GOAL_PRESETS.map((m) => (
                  <option key={m} value={m}>
                    {m}m
                  </option>
                ))}
              </select>
            </span>
            <div
              className="w-12 sm:w-16 xl:w-20 h-1.5 rounded-full bg-zinc-200 dark:bg-[#202026] overflow-hidden shrink-0"
              role="progressbar"
              aria-valuenow={goalPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Daily study goal progress"
            >
              <div
                className={`h-full transition-all duration-300 ${
                  goalPct >= 100 ? 'bg-[#10B981]' : 'bg-[#0D99FF]'
                }`}
                style={{ width: `${goalPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Right: Unified Warmup + Today's Actions + Watch Later on same row */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setWarmupFlipped(false);
              setActiveDrawer((d) => (d === 'warmup' ? 'none' : 'warmup'));
            }}
            aria-expanded={activeDrawer === 'warmup'}
            className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
              activeDrawer === 'warmup'
                ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                : 'bg-zinc-100 dark:bg-[#202026] text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
            }`}
            title={
              isStarterDeckOnly
                ? 'Start inline 60-second recall warmup (starter deck)'
                : 'Start inline 60-second spaced-repetition warmup'
            }
          >
            <Layers size={12} strokeWidth={1.75} className={activeDrawer === 'warmup' ? 'text-white' : 'text-[#0D99FF]'} />
            <span>Warmup</span>
            <span
              className={`px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                activeDrawer === 'warmup'
                  ? 'bg-black/20 text-white'
                  : 'bg-white dark:bg-[#18181C] text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08]'
              }`}
            >
              {dueCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveDrawer((d) => (d === 'actions' ? 'none' : 'actions'))}
            aria-expanded={activeDrawer === 'actions'}
            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
              activeDrawer === 'actions'
                ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                : 'bg-zinc-100 dark:bg-[#202026] text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
            }`}
            title="Daily tasks and takeaways to apply from videos"
          >
            <ListChecks size={12} strokeWidth={1.75} />
            <span className="hidden lg:inline">Today&apos;s Actions</span>
            <span className="lg:hidden">Actions</span>
            <span
              className={`px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                activeDrawer === 'actions'
                  ? 'bg-black/20 text-white'
                  : 'bg-white dark:bg-[#18181C] text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08]'
              }`}
            >
              {pendingActionsCount}
            </span>
            {activeDrawer === 'actions' ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>

          <button
            type="button"
            onClick={() => setActiveDrawer((d) => (d === 'watch-later' ? 'none' : 'watch-later'))}
            aria-expanded={activeDrawer === 'watch-later'}
            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
              activeDrawer === 'watch-later'
                ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                : 'bg-zinc-100 dark:bg-[#202026] text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
            }`}
          >
            <Bookmark size={12} strokeWidth={1.75} />
            <span className="hidden sm:inline">Watch Later</span>
            <span
              className={`px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                activeDrawer === 'watch-later'
                  ? 'bg-black/20 text-white'
                  : 'bg-white dark:bg-[#18181C] text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08]'
              }`}
            >
              {watchLaterIds.length}
            </span>
            {activeDrawer === 'watch-later' ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        </div>
      </div>

      {/* Collapsible Inline 60-Second Recall Warmup Drawer */}
      {activeDrawer === 'warmup' && (
        <div className="border-t border-zinc-200 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#141417] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">60-Second Recall Warmup</span>
              <span className="px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-[#202026] text-[10px] font-mono text-zinc-600 dark:text-zinc-300">
                {dueCount} due{isStarterDeckOnly ? ' · Sample Deck' : ''}
              </span>
            </div>
            {onOpenFlashcards && (
              <button
                type="button"
                onClick={() => onOpenFlashcards()}
                className="text-[11px] font-medium text-[#0D99FF] hover:underline cursor-pointer"
              >
                Open Full Deck
              </button>
            )}
          </div>

          {!activeWarmupCard ? (
            <div className="py-2 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              All due cards cleared for now! Watch any tutorial to generate fresh recall cards automatically.
            </div>
          ) : (
            <div className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-500 dark:text-zinc-400">
                <span className="font-medium text-[#0D99FF]">{activeWarmupCard.domain} · {activeWarmupCard.category}</span>
                {activeWarmupCard.videoId && onPlayInModal && (
                  <button
                    type="button"
                    onClick={() => {
                      const matched = records.find((r) => r.videoId === activeWarmupCard.videoId);
                      onPlayInModal(
                        matched || {
                          id: `fc-src-${activeWarmupCard.videoId}`,
                          videoId: activeWarmupCard.videoId!,
                          title: activeWarmupCard.videoTitle || activeWarmupCard.front,
                          channel: 'DevTube Review',
                          domain: activeWarmupCard.domain,
                          category: activeWarmupCard.category,
                          timestamp: Date.now(),
                          source: 'home',
                          startTime: activeWarmupCard.timestamp || 0,
                          url: `https://www.youtube.com/watch?v=${activeWarmupCard.videoId}`,
                          thumbnailUrl: `https://i.ytimg.com/vi/${activeWarmupCard.videoId}/hqdefault.jpg`,
                        }
                      );
                    }}
                    className="text-[#0D99FF] hover:underline cursor-pointer font-mono"
                  >
                    Watch @ {formatDuration(activeWarmupCard.timestamp || 0)}
                  </button>
                )}
              </div>

              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 leading-snug">
                {activeWarmupCard.front}
              </p>

              {warmupFlipped ? (
                <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-white/[0.08]">
                  <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                    {activeWarmupCard.back}
                  </p>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        reviewFlashcard(activeWarmupCard.id, 'again');
                        setWarmupFlipped(false);
                      }}
                      className="px-2.5 py-1 rounded-md border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[11px] font-medium cursor-pointer"
                    >
                      Again (6h)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        reviewFlashcard(activeWarmupCard.id, 'good');
                        setWarmupFlipped(false);
                      }}
                      className="px-2.5 py-1 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-[11px] font-medium cursor-pointer"
                    >
                      Good (2d)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        reviewFlashcard(activeWarmupCard.id, 'mastered');
                        setWarmupFlipped(false);
                      }}
                      className="px-2.5 py-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px] font-medium cursor-pointer"
                    >
                      Mastered (7d)
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setWarmupFlipped(true)}
                  className="px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium cursor-pointer"
                >
                  Reveal Answer
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Today's Actions Drawer */}
      {activeDrawer === 'actions' && (
        <div className="border-t border-zinc-200 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#141417] p-3 space-y-2.5">
          <form onSubmit={handleAddAction} className="flex items-center gap-2">
            <input
              type="text"
              value={newActionText}
              onChange={(e) => setNewActionText(e.target.value)}
              placeholder="Add one daily action from what you watch (e.g. 'Build a Dockerfile for my API')..."
              className="flex-1 px-2.5 py-1.5 rounded-md bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#0D99FF]"
            />
            <button
              type="submit"
              disabled={!newActionText.trim()}
              className="px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Plus size={12} />
              <span>Add</span>
            </button>
          </form>

          {dailyActions.length === 0 ? (
            <div className="py-2 text-center text-xs text-zinc-500 dark:text-zinc-400">
              Turn passive watching into daily progress. Click <strong className="text-zinc-700 dark:text-zinc-200">Apply Today</strong> inside any video or add a quick task above.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {dailyActions.slice(0, 8).map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] px-2.5 py-2 flex items-start justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => setDailyActions(toggleDailyAction(item.id))}
                    className="flex items-start gap-2 text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
                        item.done
                          ? 'bg-[#10B981] border-[#10B981] text-white'
                          : 'border-zinc-300 dark:border-white/20 bg-zinc-50 dark:bg-[#202026]'
                      }`}
                    >
                      {item.done && <Check size={10} strokeWidth={2.5} />}
                    </span>
                    <div className="min-w-0">
                      <p
                        className={`text-xs leading-snug ${
                          item.done
                            ? 'line-through text-zinc-400 dark:text-zinc-500'
                            : 'text-zinc-800 dark:text-zinc-100'
                        }`}
                      >
                        {item.text}
                      </p>
                      {item.videoTitle && (
                        <p className="text-[10px] text-zinc-400 dark:text-zinc-500 truncate mt-0.5">
                          From: {item.videoTitle}
                        </p>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDailyActions(deleteDailyAction(item.id))}
                    className="p-1 rounded-md text-zinc-400 hover:text-[#EF4444] hover:bg-zinc-100 dark:hover:bg-[#202026] cursor-pointer shrink-0"
                    title="Delete action"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Watch Later Drawer */}
      {activeDrawer === 'watch-later' && (
        <div className="border-t border-zinc-200 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#141417] p-3">
          {watchLaterRecords.length === 0 ? (
            <div className="py-3 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No saved videos yet. Click <strong className="text-zinc-700 dark:text-zinc-200">Watch Later</strong> on any video card to build your study shelf.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {watchLaterRecords.map((vid) => (
                <div
                  key={`wl-${vid.videoId}`}
                  className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-2 flex items-center gap-2.5 hover:border-[#0D99FF]/50 transition-colors"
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
                    className="relative w-24 aspect-video rounded-md bg-zinc-950 overflow-hidden shrink-0 cursor-pointer group"
                    aria-label={`Play ${vid.title}`}
                  >
                    <img
                      src={getVideoThumbnail(vid)}
                      alt={vid.title}
                      loading="lazy"
                      onError={(e) => handleThumbnailError(e, vid.videoId)}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-black/20 group-hover:bg-black/40 flex items-center justify-center transition-colors">
                      <Play size={14} fill="white" className="text-white" />
                    </div>
                    {vid.duration ? (
                      <span className="absolute bottom-1 right-1 px-1 rounded bg-black/80 text-[9px] font-mono text-white">
                        {formatDuration(vid.duration)}
                      </span>
                    ) : null}
                  </div>

                  <div className="min-w-0 flex-1">
                    <h4
                      onClick={() => onPlayInModal?.(vid)}
                      className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#0D99FF] line-clamp-2 leading-snug cursor-pointer"
                      title={vid.title}
                    >
                      {vid.title}
                    </h4>
                    <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {vid.channel}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPlayInModal?.(vid)}
                      className="px-2 py-1 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Play size={9} fill="currentColor" />
                      <span>Play</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleWatchLaterId(vid.videoId)}
                      className="p-1 rounded-md text-zinc-400 hover:text-[#EF4444] hover:bg-zinc-100 dark:hover:bg-[#202026] transition-colors cursor-pointer"
                      title="Remove from Watch Later"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default DailyHabitStrip;
