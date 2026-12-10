const HABIT_KEY = 'devtube_daily_habit_v1';
const WATCH_LATER_KEY = 'devtube_watch_later_ids_v1';
export const HABIT_UPDATED_EVENT = 'devtube-habit-updated';

export interface DailyHabitState {
  dailyGoalMinutes: number;
  todayDate: string;
  todaySeconds: number;
  currentStreak: number;
  bestStreak: number;
  lastActiveDate: string;
  totalMinutesWatched: number;
}

function getLocalDateKey(date = new Date()): string {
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
};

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

    return {
      dailyGoalMinutes: Math.max(5, Number(parsed?.dailyGoalMinutes) || 15),
      todayDate: today,
      todaySeconds: isSameDay ? Number(parsed?.todaySeconds) || 0 : 0,
      currentStreak: streakBroken ? 0 : Number(parsed?.currentStreak) || 0,
      bestStreak: Number(parsed?.bestStreak) || 0,
      lastActiveDate: typeof parsed?.lastActiveDate === 'string' ? parsed.lastActiveDate : '',
      totalMinutesWatched: Number(parsed?.totalMinutesWatched) || 0,
    };
  } catch {
    return { ...DEFAULT_HABIT, todayDate: today };
  }
}

export function recordWatchActivity(deltaSeconds = 6): DailyHabitState {
  const safeDelta = Math.max(1, Math.min(Number(deltaSeconds) || 6, 120));
  const today = getLocalDateKey();
  const yesterday = getYesterdayKey();
  const cur = getDailyHabitState();

  const nextTodaySeconds = cur.todaySeconds + safeDelta;
  let nextStreak = cur.currentStreak;
  if (cur.lastActiveDate !== today) {
    nextStreak = cur.lastActiveDate === yesterday || cur.currentStreak > 0 ? cur.currentStreak + 1 : 1;
  } else if (nextStreak === 0) {
    nextStreak = 1;
  }

  const next: DailyHabitState = {
    dailyGoalMinutes: cur.dailyGoalMinutes,
    todayDate: today,
    todaySeconds: nextTodaySeconds,
    currentStreak: nextStreak,
    bestStreak: Math.max(cur.bestStreak, nextStreak),
    lastActiveDate: today,
    totalMinutesWatched: Math.round((cur.totalMinutesWatched + safeDelta / 60) * 10) / 10,
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(HABIT_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(HABIT_UPDATED_EVENT, { detail: next }));
    } catch {}
  }
  return next;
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
