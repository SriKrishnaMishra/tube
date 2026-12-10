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
} from 'lucide-react';
import { ContentRecord } from '../types';
import {
  DailyHabitState,
  HABIT_UPDATED_EVENT,
  getDailyHabitState,
  getWatchLaterIds,
  toggleWatchLaterId,
} from '../utils/habitTracker';
import {
  FLASHCARDS_UPDATED_EVENT,
  getFlashcards,
} from '../utils/flashcardStorage';
import { INDIAN_REGIONAL_VIDEOS } from '../data/indianTechHubs';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';
import { formatDuration } from '../utils/watchHistory';

export interface DailyHabitStripProps {
  records: ContentRecord[];
  onPlayInModal?: (record: ContentRecord) => void;
  onOpenFlashcards?: () => void;
}

function getDueFlashcardsCount(): number {
  const now = Date.now();
  return getFlashcards().filter((c) => !c.nextReviewAt || c.nextReviewAt <= now).length;
}

export function DailyHabitStrip({
  records,
  onPlayInModal,
  onOpenFlashcards,
}: DailyHabitStripProps) {
  const [habit, setHabit] = useState<DailyHabitState>(() => getDailyHabitState());
  const [watchLaterIds, setWatchLaterIds] = useState<string[]>(() => getWatchLaterIds());
  const [dueCount, setDueCount] = useState<number>(() => getDueFlashcardsCount());
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const syncHabit = () => {
      setHabit(getDailyHabitState());
      setWatchLaterIds(getWatchLaterIds());
    };
    const syncCards = () => {
      setDueCount(getDueFlashcardsCount());
    };
    window.addEventListener(HABIT_UPDATED_EVENT, syncHabit);
    window.addEventListener(FLASHCARDS_UPDATED_EVENT, syncCards);
    return () => {
      window.removeEventListener(HABIT_UPDATED_EVENT, syncHabit);
      window.removeEventListener(FLASHCARDS_UPDATED_EVENT, syncCards);
    };
  }, []);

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

  const todayMins = Math.floor(habit.todaySeconds / 60);
  const goalPct = Math.min(
    100,
    Math.round((habit.todaySeconds / Math.max(1, habit.dailyGoalMinutes * 60)) * 100)
  );

  return (
    <section
      aria-label="Daily study habit tracker and Watch Later"
      className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] overflow-hidden"
    >
      <div className="min-h-[44px] px-3.5 py-2 flex flex-wrap items-center justify-between gap-3">
        {/* Left Metrics: Streak + Goal Progress + Flashcards Due */}
        <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs">
          <div
            className="inline-flex items-center gap-1.5 font-medium text-zinc-900 dark:text-zinc-100"
            title={`Best streak: ${habit.bestStreak} days`}
          >
            <Flame size={14} strokeWidth={1.75} className="text-[#F59E0B] shrink-0" />
            <span className="font-mono tabular-nums">{habit.currentStreak}d</span>
            <span className="text-zinc-500 dark:text-zinc-400">streak</span>
          </div>

          <span className="h-3.5 w-px bg-zinc-200 dark:bg-white/[0.08]" aria-hidden="true" />

          <div className="flex items-center gap-2">
            <Target size={13} strokeWidth={1.75} className="text-[#0D99FF] shrink-0" />
            <span className="text-zinc-600 dark:text-zinc-300 font-medium whitespace-nowrap">
              Today:{' '}
              <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {todayMins} / {habit.dailyGoalMinutes} min
              </span>
            </span>
            <div
              className="w-20 sm:w-28 h-1.5 rounded-full bg-zinc-200 dark:bg-[#202026] overflow-hidden"
              role="progressbar"
              aria-valuenow={goalPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Daily study goal progress"
            >
              <div
                className="h-full bg-[#0D99FF] transition-all duration-300"
                style={{ width: `${goalPct}%` }}
              />
            </div>
          </div>

          <span className="hidden md:inline-block h-3.5 w-px bg-zinc-200 dark:bg-white/[0.08]" aria-hidden="true" />

          <button
            type="button"
            onClick={() => onOpenFlashcards?.()}
            className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border border-zinc-200 dark:border-white/[0.08] bg-zinc-100 dark:bg-[#202026] text-zinc-700 dark:text-zinc-300 ${
              onOpenFlashcards ? 'hover:border-[#0D99FF]/50 cursor-pointer' : 'cursor-default'
            }`}
            title="Flashcards due for spaced-repetition review"
          >
            <Layers size={11} strokeWidth={1.75} className="text-[#0D99FF]" />
            <span className="font-mono tabular-nums">{dueCount}</span>
            <span>cards due</span>
          </button>
        </div>

        {/* Right: Watch Later Toggle */}
        <button
          type="button"
          onClick={() => setDrawerOpen((v) => !v)}
          aria-expanded={drawerOpen}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
            drawerOpen
              ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
              : 'bg-zinc-100 dark:bg-[#202026] text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
          }`}
        >
          <Bookmark size={12} strokeWidth={1.75} />
          <span>Watch Later</span>
          <span
            className={`px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
              drawerOpen
                ? 'bg-black/20 text-white'
                : 'bg-white dark:bg-[#18181C] text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08]'
            }`}
          >
            {watchLaterIds.length}
          </span>
          {drawerOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
      </div>

      {/* Collapsible Watch Later Drawer */}
      {drawerOpen && (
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
