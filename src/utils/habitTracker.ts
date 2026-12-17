const HABIT_KEY = 'devtube_daily_habit_v1';
const WATCH_LATER_KEY = 'devtube_watch_later_ids_v1';
const DAILY_ACTIONS_KEY = 'devtube_daily_actions_v1';
export const HABIT_UPDATED_EVENT = 'devtube-habit-updated';

export interface DailyHabitState {
  dailyGoalMinutes: number;
  todayDate: string;
  todaySeconds: number;
  currentStreak: number;
  bestStreak: number;
  lastActiveDate: string;
  totalMinutesWatched: number;
  totalSecondsWatched?: number;
  /** Map of YYYY-MM-DD -> seconds watched (pruned to recent 14 days) */
  dailyHistory: Record<string, number>;
}

export interface DailyActionItem {
  id: string;
  text: string;
  videoId?: string;
  videoTitle?: string;
  done: boolean;
  dateKey: string;
  createdAt: number;
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayKey(date = new Date()): string {
  const prev = new Date(date.getTime() - 86_400_000);
  return getLocalDateKey(prev);
}

const DEFAULT_HABIT: DailyHabitState = {
  dailyGoalMinutes: 15,
  todayDate: getLocalDateKey(),
  todaySeconds: 0,
  currentStreak: 0,
  bestStreak: 0,
  lastActiveDate: '',
  totalMinutesWatched: 0,
  totalSecondsWatched: 0,
  dailyHistory: {},
};

function pruneHistory(history: Record<string, number>): Record<string, number> {
  const cutoff = new Date(Date.now() - 14 * 86_400_000);
  const cutoffKey = getLocalDateKey(cutoff);
  const cleaned: Record<string, number> = {};
  for (const [k, v] of Object.entries(history)) {
    if (k >= cutoffKey && typeof v === 'number' && Number.isFinite(v) && v > 0) {
      cleaned[k] = v;
    }
  }
  return cleaned;
}

export function getDailyHabitState(): DailyHabitState {
  if (typeof window === 'undefined') return DEFAULT_HABIT;
  const today = getLocalDateKey();
  const yesterday = getYesterdayKey();
  try {
    const raw = localStorage.getItem(HABIT_KEY);
    if (!raw) return { ...DEFAULT_HABIT, todayDate: today };
    const parsed = JSON.parse(raw);
    const isSameDay = parsed?.todayDate === today;
    const streakBroken =
      parsed?.lastActiveDate &&
      parsed.lastActiveDate !== today &&
      parsed.lastActiveDate !== yesterday;

    const rawHistory =
      parsed?.dailyHistory && typeof parsed.dailyHistory === 'object'
        ? (parsed.dailyHistory as Record<string, number>)
        : {};
    const rawToday = isSameDay ? Number(parsed?.todaySeconds) : 0;
    const todaySeconds = Number.isFinite(rawToday) && rawToday > 0 ? Math.round(rawToday) : 0;
    const rawHistoryToday = Number(rawHistory[today]);
    const mergedHistory = pruneHistory({
      ...rawHistory,
      ...(todaySeconds > 0
        ? {
            [today]: Math.max(
              todaySeconds,
              Number.isFinite(rawHistoryToday) && rawHistoryToday > 0 ? Math.round(rawHistoryToday) : 0
            ),
          }
        : {}),
    });

    const rawGoal = Number(parsed?.dailyGoalMinutes);
    const rawStreak = Number(parsed?.currentStreak);
    const rawBest = Number(parsed?.bestStreak);
    const rawTotalMins = Number(parsed?.totalMinutesWatched);
    const safeTotalMins = Number.isFinite(rawTotalMins) && rawTotalMins >= 0 ? rawTotalMins : 0;
    const rawTotalSecs = Number(parsed?.totalSecondsWatched);
    const safeTotalSecs =
      Number.isFinite(rawTotalSecs) && rawTotalSecs >= 0
        ? Math.round(rawTotalSecs)
        : Math.round(safeTotalMins * 60);

    return {
      dailyGoalMinutes: Math.max(5, Math.min(180, Number.isFinite(rawGoal) ? Math.round(rawGoal) : 15)),
      todayDate: today,
      todaySeconds,
      currentStreak: streakBroken
        ? 0
        : Number.isFinite(rawStreak) && rawStreak >= 0
        ? Math.floor(rawStreak)
        : 0,
      bestStreak: Number.isFinite(rawBest) && rawBest >= 0 ? Math.floor(rawBest) : 0,
      lastActiveDate: typeof parsed?.lastActiveDate === 'string' ? parsed.lastActiveDate : '',
      totalMinutesWatched: safeTotalMins,
      totalSecondsWatched: safeTotalSecs,
      dailyHistory: mergedHistory,
    };
  } catch {
    return { ...DEFAULT_HABIT, todayDate: today };
  }
}

export function setDailyGoalMinutes(minutes: number): DailyHabitState {
  const cur = getDailyHabitState();
  const safeMinutes = Number.isFinite(minutes) ? minutes : cur.dailyGoalMinutes;
  const clamped = Math.max(5, Math.min(180, Math.round(safeMinutes)));
  const next: DailyHabitState = {
    ...cur,
    dailyGoalMinutes: clamped,
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(HABIT_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(HABIT_UPDATED_EVENT, { detail: next }));
    } catch {}
  }
  return next;
}

export function recordWatchActivity(deltaSeconds = 6): DailyHabitState {
  const cur = getDailyHabitState();
  const parsedDelta = Number(deltaSeconds);
  if (!Number.isFinite(parsedDelta) || parsedDelta <= 0) {
    return cur;
  }
  const safeDelta = Math.max(1, Math.min(Math.round(parsedDelta), 120));
  const today = getLocalDateKey();
  const yesterday = getYesterdayKey();

  const nextTodaySeconds = cur.todaySeconds + safeDelta;
  const baseTotalSeconds =
    typeof cur.totalSecondsWatched === 'number' && Number.isFinite(cur.totalSecondsWatched)
      ? cur.totalSecondsWatched
      : Math.round(cur.totalMinutesWatched * 60);
  const nextTotalSeconds = baseTotalSeconds + safeDelta;

  let nextStreak = cur.currentStreak;
  if (cur.lastActiveDate !== today) {
    nextStreak = cur.lastActiveDate === yesterday || cur.currentStreak > 0 ? cur.currentStreak + 1 : 1;
  } else if (nextStreak === 0) {
    nextStreak = 1;
  }

  const nextHistory = pruneHistory({
    ...cur.dailyHistory,
    [today]: nextTodaySeconds,
  });

  const next: DailyHabitState = {
    dailyGoalMinutes: cur.dailyGoalMinutes,
    todayDate: today,
    todaySeconds: nextTodaySeconds,
    currentStreak: nextStreak,
    bestStreak: Math.max(cur.bestStreak, nextStreak),
    lastActiveDate: today,
    totalMinutesWatched: Math.round((nextTotalSeconds / 60) * 10) / 10,
    totalSecondsWatched: nextTotalSeconds,
    dailyHistory: nextHistory,
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(HABIT_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(HABIT_UPDATED_EVENT, { detail: next }));
    } catch {}
  }
  return next;
}

export function getWeeklyHabitDays(habit: DailyHabitState): {
  dateKey: string;
  label: string;
  minutes: number;
  metGoal: boolean;
  isToday: boolean;
}[] {
  const dayNames = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const today = new Date();
  const todayKey = getLocalDateKey(today);
  const result = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(today.getTime() - offset * 86_400_000);
    const key = getLocalDateKey(d);
    const secs = key === todayKey ? habit.todaySeconds : habit.dailyHistory[key] || 0;
    const mins = Math.floor(secs / 60);
    result.push({
      dateKey: key,
      label: dayNames[d.getDay()],
      minutes: mins,
      metGoal: secs >= habit.dailyGoalMinutes * 60,
      isToday: key === todayKey,
    });
  }
  return result;
}

export function getWatchLaterIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(WATCH_LATER_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleWatchLaterId(videoId: string): { saved: boolean; ids: string[] } {
  if (!videoId) return { saved: false, ids: getWatchLaterIds() };
  const current = getWatchLaterIds();
  const exists = current.includes(videoId);
  const ids = exists ? current.filter((id) => id !== videoId) : [videoId, ...current].slice(0, 120);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(WATCH_LATER_KEY, JSON.stringify(ids));
      window.dispatchEvent(new CustomEvent(HABIT_UPDATED_EVENT));
    } catch {}
  }
  return { saved: !exists, ids };
}

export function getDailyActions(): DailyActionItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(DAILY_ACTIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x.text === 'string') : [];
  } catch {
    return [];
  }
}

function saveDailyActions(items: DailyActionItem[]): DailyActionItem[] {
  const trimmed = items.slice(0, 60);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(DAILY_ACTIONS_KEY, JSON.stringify(trimmed));
      window.dispatchEvent(new CustomEvent(HABIT_UPDATED_EVENT));
    } catch {}
  }
  return trimmed;
}

export function addDailyAction(
  text: string,
  video?: { videoId?: string; title?: string }
): DailyActionItem[] {
  const clean = text.trim();
  if (!clean) return getDailyActions();
  const current = getDailyActions();
  const item: DailyActionItem = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: clean,
    videoId: video?.videoId,
    videoTitle: video?.title,
    done: false,
    dateKey: getLocalDateKey(),
    createdAt: Date.now(),
  };
  return saveDailyActions([item, ...current]);
}

export function toggleDailyAction(id: string): DailyActionItem[] {
  const current = getDailyActions();
  return saveDailyActions(
    current.map((item) => (item.id === id ? { ...item, done: !item.done } : item))
  );
}

export function deleteDailyAction(id: string): DailyActionItem[] {
  const current = getDailyActions();
  return saveDailyActions(current.filter((item) => item.id !== id));
}
