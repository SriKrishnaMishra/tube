import { useEffect, useMemo, useState } from 'react';
import {
  Play,
  SlidersHorizontal,
  ChevronUp,
  ChevronDown,
  Clock,
  Globe2,
  Sparkles,
  Check,
} from 'lucide-react';
import { ContentRecord } from '../types';
import {
  GLOBAL_LANGUAGES,
  LEARNING_GOALS,
  LearnerLevel,
  UserPreferences,
  USER_PREFS_UPDATED_EVENT,
  getUserPreferences,
  updateUserPreferences,
} from '../utils/userPreferences';
import { INDIAN_REGIONAL_VIDEOS } from '../data/indianTechHubs';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';
import { formatDuration } from '../utils/watchHistory';
import { isDeveloperContent } from '../taxonomy';

export interface QuickStartOnboardingBarProps {
  records: ContentRecord[];
  onPlayInModal?: (record: ContentRecord) => void;
  onSelectLanguageHub?: (language: string) => void;
  compactTopBar?: boolean;
}

const LEVEL_OPTIONS: { id: LearnerLevel; label: string; shortLabel: string; hint: string }[] = [
  { id: 'beginner', label: 'Start from Zero', shortLabel: 'Zero', hint: 'basics tutorial beginner crash course fundamentals dsa' },
  { id: 'intermediate', label: 'Builder', shortLabel: 'Builder', hint: 'build project fullstack api react python docker' },
  { id: 'advanced', label: 'Senior', shortLabel: 'Senior', hint: 'system design architecture internals distributed llm rag' },
];

const LANG_SHORT_MAP: Record<string, string> = {
  English: 'EN',
  Hindi: 'HI',
  Tamil: 'TA',
  Telugu: 'TE',
  Bengali: 'BN',
  Marathi: 'MR',
  Spanish: 'ES',
  Portuguese: 'PT',
  French: 'FR',
  Japanese: 'JA',
};

const GOAL_SHORT_MAP: Record<string, string> = {
  all: 'All Goals',
  'first-job': 'DSA & Job',
  'ai-llms': 'AI & Agents',
  'web-apps': 'Web Apps',
  'cloud-sys': 'Cloud & Sys',
};

const FRESH_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

function isFreshUpload(record: ContentRecord, now: number): boolean {
  if (record.tags?.some((t) => t.toLowerCase().includes('live') || t.toLowerCase().includes('fresh'))) {
    return true;
  }
  return typeof record.timestamp === 'number' && now - record.timestamp <= FRESH_WINDOW_MS;
}

export function QuickStartOnboardingBar({
  records,
  onPlayInModal,
  onSelectLanguageHub,
  compactTopBar = false,
}: QuickStartOnboardingBarProps) {
  const [prefs, setPrefs] = useState<UserPreferences>(() => getUserPreferences());
  const [isExpanded, setIsExpanded] = useState<boolean>(() => {
    const p = getUserPreferences();
    return !(p.onboardingCompleted || p.onboardingDismissed);
  });

  useEffect(() => {
    const sync = (evt?: Event) => {
      const custom = evt as CustomEvent<UserPreferences> | undefined;
      setPrefs(custom?.detail || getUserPreferences());
    };
    window.addEventListener(USER_PREFS_UPDATED_EVENT, sync);
    return () => window.removeEventListener(USER_PREFS_UPDATED_EVENT, sync);
  }, []);

  const activeGoal = useMemo(
    () => LEARNING_GOALS.find((g) => g.id === prefs.goal) || LEARNING_GOALS[0],
    [prefs.goal]
  );

  const activeLevel = useMemo(
    () => LEVEL_OPTIONS.find((l) => l.id === prefs.level) || LEVEL_OPTIONS[0],
    [prefs.level]
  );

  const shortLang = LANG_SHORT_MAP[prefs.language] || prefs.language.slice(0, 2).toUpperCase();
  const shortGoal = GOAL_SHORT_MAP[activeGoal.id] || activeGoal.label;
  const compactSummary = `${activeLevel.shortLabel} · ${shortLang} · ${shortGoal}`;

  const pickedRecords = useMemo(() => {
    const now = Date.now();
    const seen = new Set<string>();
    const combined: ContentRecord[] = [];

    for (const r of [...records, ...INDIAN_REGIONAL_VIDEOS]) {
      if (!r?.videoId || seen.has(r.videoId)) continue;
      if (!isDeveloperContent(r.title, r.channel, r.tags)) continue;
      seen.add(r.videoId);
      combined.push(r);
    }

    const goalTerms = activeGoal.queryHint
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const levelTerms = activeLevel.hint.split(/\s+/).filter(Boolean);
    const langLower = prefs.language.toLowerCase();
    const isNonEnglish = langLower !== 'english';

    const scored = combined.map((rec) => {
      let score = 0;
      const haystack = `${rec.title} ${rec.category} ${rec.domain || ''} ${rec.channel} ${(rec.tags || []).join(' ')}`.toLowerCase();

      if (activeGoal.domainFilter && rec.domain === activeGoal.domainFilter) {
        score += 6;
      }
      for (const term of goalTerms) {
        if (haystack.includes(term)) score += 2;
      }
      for (const term of levelTerms) {
        if (haystack.includes(term)) score += 1.5;
      }
      if (isNonEnglish) {
        const recLang = ((rec as ContentRecord & { language?: string }).language || '').toLowerCase();
        if (
          (recLang && (recLang.includes(langLower) || langLower.includes(recLang.split('/')[0].trim()))) ||
          haystack.includes(langLower)
        ) {
          score += 8;
        }
      }
      if (isFreshUpload(rec, now)) {
        score += 3;
      }
      score += Math.min(2, (rec.likes || 0) / 50000);

      return { rec, score, fresh: isFreshUpload(rec, now) };
    });

    scored.sort((a, b) => b.score - a.score || (b.rec.timestamp || 0) - (a.rec.timestamp || 0));
    return scored.slice(0, 3);
  }, [records, activeGoal, activeLevel, prefs.language]);

  const handlePatch = (patch: Partial<UserPreferences>) => {
    const next = updateUserPreferences(patch);
    setPrefs(next);
  };

  if (compactTopBar && !isExpanded) {
    return (
      <button
        type="button"
        onClick={() => setIsExpanded(true)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50 text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer shrink-0"
        title="Expand 10-Second Learning Setup"
      >
        <SlidersHorizontal size={12} strokeWidth={1.75} className="text-[#0D99FF]" />
        <span>{compactSummary}</span>
        <ChevronDown size={12} className="text-zinc-400" />
      </button>
    );
  }

  if (!isExpanded || prefs.onboardingDismissed) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C]">
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
          <span className="inline-flex items-center gap-1.5 font-medium text-zinc-900 dark:text-zinc-100">
            <SlidersHorizontal size={13} strokeWidth={1.75} className="text-[#0D99FF]" />
            <span>Learning Setup</span>
          </span>
          <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-[11px] font-mono font-medium">
            {compactSummary}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            handlePatch({ onboardingDismissed: false });
            setIsExpanded(true);
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-zinc-100 dark:bg-[#202026] hover:border-[#0D99FF]/50 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.08] transition-colors cursor-pointer"
        >
          <span>Edit Setup</span>
          <ChevronDown size={12} />
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="10-second learning setup and picked videos"
      className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] overflow-hidden"
    >
      {/* Top Setup Bar */}
      <div className="px-3.5 py-2.5 border-b border-zinc-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <Sparkles size={14} strokeWidth={1.75} className="text-[#0D99FF]" />
          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            10-Second Learning Setup
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-[10px] font-medium text-zinc-600 dark:text-zinc-400">
            Tailored 100% Ad-Free
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            handlePatch({ onboardingDismissed: true, onboardingCompleted: true });
            setIsExpanded(false);
          }}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] border border-zinc-200 dark:border-white/[0.08] transition-colors cursor-pointer"
          title="Collapse into compact filter pill"
        >
          <Check size={11} className="text-[#10B981]" />
          <span>Done</span>
          <ChevronUp size={12} />
        </button>
      </div>

      {/* Controls Row: Level, Language, Goal */}
      <div className="px-3.5 py-2.5 bg-zinc-50/70 dark:bg-[#141417] border-b border-zinc-200 dark:border-white/[0.08] flex flex-wrap items-center gap-3">
        {/* Level Selector */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mr-0.5">
            Level:
          </span>
          {LEVEL_OPTIONS.map((opt) => {
            const active = prefs.level === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => handlePatch({ level: opt.id, onboardingCompleted: true })}
                className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                    : 'bg-white dark:bg-[#18181C] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Language Selector */}
        <div className="flex items-center gap-1.5">
          <Globe2 size={12} className="text-zinc-500 dark:text-zinc-400 shrink-0" />
          <label htmlFor="quickstart-language-select" className="sr-only">
            Preferred Language
          </label>
          <select
            id="quickstart-language-select"
            value={prefs.language}
            onChange={(e) => {
              const lang = e.target.value;
              handlePatch({ language: lang, onboardingCompleted: true });
              onSelectLanguageHub?.(lang);
            }}
            className="px-2 py-1 rounded-md text-[11px] font-medium bg-white dark:bg-[#18181C] text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.08] outline-none focus:border-[#0D99FF] cursor-pointer"
          >
            {GLOBAL_LANGUAGES.map((lang) => (
              <option key={lang.id} value={lang.id}>
                {lang.label} ({lang.nativeLabel})
              </option>
            ))}
          </select>
        </div>

        {/* Goal Selector */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mr-0.5">
            Goal:
          </span>
          {LEARNING_GOALS.map((g) => {
            const active = prefs.goal === g.id;
            return (
              <button
                key={g.id}
                type="button"
                aria-pressed={active}
                onClick={() => handlePatch({ goal: g.id, onboardingCompleted: true })}
                className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                    : 'bg-white dark:bg-[#18181C] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20'
                }`}
              >
                {g.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Picked for You / Fresh Today 3-Card Row */}
      <div className="p-3.5 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">
              Picked for You / Fresh Today
            </span>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {activeLevel.label} · {prefs.language} · {activeGoal.label}
            </span>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-[#10B981]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
            In-Portal Stream
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {pickedRecords.map(({ rec, fresh }) => (
            <div
              key={`pick-${rec.videoId}`}
              role="button"
              tabIndex={0}
              onClick={() => onPlayInModal?.(rec)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onPlayInModal?.(rec);
                }
              }}
              aria-label={`Play ${rec.title} on DevTube`}
              className="group rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50/60 dark:bg-[#141417] hover:border-[#0D99FF]/60 transition-colors overflow-hidden flex flex-col justify-between cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
            >
              <div>
                <div className="relative aspect-video bg-zinc-950 overflow-hidden">
                  <img
                    src={getVideoThumbnail(rec)}
                    alt={rec.title}
                    loading="lazy"
                    onError={(e) => handleThumbnailError(e, rec.videoId)}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors" />

                  <span
                    className={`absolute top-2 left-2 px-1.5 py-0.5 rounded text-[10px] font-medium text-white ${
                      fresh ? 'bg-[#10B981]' : 'bg-[#0D99FF]'
                    }`}
                  >
                    {fresh ? 'Fresh Today' : 'Picked for You'}
                  </span>

                  {rec.duration && rec.duration > 0 ? (
                    <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-white">
                      <Clock size={10} />
                      {formatDuration(rec.duration)}
                    </span>
                  ) : null}

                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="w-9 h-9 rounded-full bg-[#0D99FF] text-white flex items-center justify-center">
                      <Play size={15} fill="currentColor" className="ml-0.5" />
                    </div>
                  </div>
                </div>

                <div className="p-2.5 space-y-1">
                  <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[#0D99FF] line-clamp-2 leading-snug transition-colors">
                    {rec.title}
                  </h4>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span className="truncate font-medium">{rec.channel}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.06] truncate max-w-[120px]">
                      {rec.category}
                    </span>
                  </div>
                </div>
              </div>

              <div className="px-2.5 py-1.5 border-t border-zinc-200/80 dark:border-white/[0.06] flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#10B981]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                  Ad-Free
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0D99FF] group-hover:underline">
                  <Play size={10} fill="currentColor" />
                  <span>Play on Website</span>
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default QuickStartOnboardingBar;
