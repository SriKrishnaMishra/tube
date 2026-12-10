import {
  ArrowRight,
  ShieldCheck,
  Brain,
  BarChart3,
  Tv,
  Layers,
  Clock,
  Play,
  Bookmark,
  Flame,
} from 'lucide-react';

interface LandingHeroProps {
  onGetStarted: () => void;
}

export function LandingHero({ onGetStarted }: LandingHeroProps) {
  return (
    <div className="max-w-6xl mx-auto py-8 sm:py-12 px-4 sm:px-6 space-y-10">
      {/* Flat Stitch Studio Welcome Header */}
      <section className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-6 sm:p-10">
        <div className="max-w-3xl space-y-5">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs font-medium text-zinc-700 dark:text-zinc-300">
            <span className="w-2 h-2 rounded-full bg-[#10B981]" />
            <span>100% Ad-Free · Zero YouTube Redirections · PWA Ready</span>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 leading-tight">
            DevTube — Ad-Free Learning &amp; Watch Studio
          </h1>

          <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-2xl">
            Stream curated software engineering masterclasses, paste any YouTube video or playlist URL
            for distraction-free playback, track daily study streaks, and build structured learning
            roadmaps across 8 tech domains and 57 categories.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onGetStarted}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
            >
              <Play size={15} fill="currentColor" />
              <span>Start Watching Free</span>
              <ArrowRight size={15} />
            </button>

            <div className="inline-flex items-center gap-4 px-3.5 py-2 rounded-md bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-600 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <Layers size={13} strokeWidth={1.75} className="text-[#0D99FF]" />
                8 Domains · 57 Categories
              </span>
              <span className="h-3.5 w-px bg-zinc-200 dark:bg-white/[0.08]" aria-hidden="true" />
              <span className="inline-flex items-center gap-1.5">
                <Flame size={13} strokeWidth={1.75} className="text-[#F59E0B]" />
                Daily Streaks &amp; Notes
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Studio Capabilities Grid */}
      <section aria-label="Core studio capabilities" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Built for Focused Technical Mastery
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Every tool needed to turn raw video tutorials into retained engineering skill.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <FeatureCard
            icon={<ShieldCheck size={17} strokeWidth={1.75} className="text-[#10B981]" />}
            title="100% In-Portal Ad-Free Player"
            description="All videos stream inside the sandboxed modal player with zero external YouTube redirects, Theater mode, Mini-player, and resume-from-timestamp."
          />
          <FeatureCard
            icon={<Tv size={17} strokeWidth={1.75} className="text-[#0D99FF]" />}
            title="Creator Studios & Regional Hubs"
            description="Follow top engineers and stream playlists in English, Hindi, Tamil, Telugu, Bengali, Marathi, Spanish, Portuguese, French, and Japanese."
          />
          <FeatureCard
            icon={<Brain size={17} strokeWidth={1.75} className="text-[#0D99FF]" />}
            title="Groq AI Curations & Flashcards"
            description="Generate role-specific study curricula via Groq AI and capture timestamped markdown notes and spaced-repetition flashcards while watching."
          />
          <FeatureCard
            icon={<Clock size={17} strokeWidth={1.75} className="text-[#F59E0B]" />}
            title="Study Queue & Watch Later"
            description="Queue multi-episode playlists, save videos to your Watch Later shelf, and auto-advance sequentially through full courses."
          />
          <FeatureCard
            icon={<Bookmark size={17} strokeWidth={1.75} className="text-zinc-700 dark:text-zinc-300" />}
            title="Structured Curriculum Roadmaps"
            description="Organize videos into milestone checklists for DSA, System Design, Full-Stack Web, or GenAI with JSON import/export."
          />
          <FeatureCard
            icon={<BarChart3 size={17} strokeWidth={1.75} className="text-[#10B981]" />}
            title="Developer Telemetry & Streaks"
            description="Monitor daily study minutes, streak continuity, and domain coverage radar directly in your local-first Developer Command Center."
          />
        </div>
      </section>

      {/* Architecture Summary */}
      <section className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-white/[0.08]">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Local-First Studio Architecture
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Fast universal search proxy, offline-capable PWA shell, and private browser storage.
            </p>
          </div>
          <button
            type="button"
            onClick={onGetStarted}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-100 dark:bg-[#202026] hover:border-[#0D99FF]/50 border border-zinc-200 dark:border-white/[0.08] text-xs font-medium text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer self-start sm:self-auto"
          >
            <span>Open Studio</span>
            <ArrowRight size={13} />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            'React 19 + TypeScript',
            'Tailwind CSS Studio UI',
            'FastAPI + SSE Stream',
            'Groq LLM Curations',
            'Universal Search Proxy',
            'Sandboxed Modal Player',
            'PWA Offline Support',
            'Local Habit & Notes DB',
          ].map((label) => (
            <div
              key={label}
              className="px-3 py-2 rounded-md bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] text-xs font-medium text-zinc-700 dark:text-zinc-300 text-center"
            >
              {label}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="p-4 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] hover:border-[#0D99FF]/40 transition-colors space-y-2">
      <div className="w-8 h-8 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] flex items-center justify-center">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</h3>
      <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">{description}</p>
    </div>
  );
}
