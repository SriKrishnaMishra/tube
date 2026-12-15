import { useEffect, useState } from 'react';
import { DashboardStats } from '../types';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
} from 'recharts';
import {
  TrendingUp,
  Video,
  Zap,
  RefreshCw,
  Play,
  Brain,
  Layers,
  Award,
  Tv,
  Flame,
  Copy,
  Check,
  Download,
} from 'lucide-react';
import { useWatchHistory, watchItemToContentRecord, formatDuration } from '../utils/watchHistory';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';
import { DailyHabitState, HABIT_UPDATED_EVENT, getDailyHabitState } from '../utils/habitTracker';
import { getFlashcards } from '../utils/flashcardStorage';
import { getCustomRoadmaps } from '../utils/roadmapStorage';

interface DashboardProps {
  stats: DashboardStats | null;
  onSimulate: () => void;
  onPlayInModal?: (record: any) => void;
}

const COLORS = ['#0D99FF', '#10B981', '#F59E0B', '#3B82F6', '#06B6D4', '#71717A', '#22C55E', '#A1A1AA'];

export function Dashboard({ stats, onSimulate, onPlayInModal }: DashboardProps) {
  const { history: watchHistory, clear: clearHistory } = useWatchHistory();
  const [habit, setHabit] = useState<DailyHabitState>(() => getDailyHabitState());
  const [copiedReadme, setCopiedReadme] = useState(false);

  useEffect(() => {
    const syncHabit = () => setHabit(getDailyHabitState());
    window.addEventListener(HABIT_UPDATED_EVENT, syncHabit);
    return () => window.removeEventListener(HABIT_UPDATED_EVENT, syncHabit);
  }, []);

  if (!stats) return <div className="text-center py-20 text-zinc-500 dark:text-zinc-400">Loading developer studio telemetry...</div>;

  const todayStudyMinutes = Math.floor(habit.todaySeconds / 60);
  const allCards = getFlashcards();
  const masteredCards = allCards.filter((c) => c.status === 'mastered').length;
  const allRoadmaps = getCustomRoadmaps();
  const completedSteps = allRoadmaps.reduce(
    (sum, rm) => sum + rm.steps.filter((s) => s.completed).length,
    0
  );
  const totalSteps = allRoadmaps.reduce((sum, rm) => sum + rm.steps.length, 0);
  const readinessPct = Math.min(
    100,
    Math.round(
      ((masteredCards / Math.max(1, allCards.length)) * 0.5 +
        (completedSteps / Math.max(1, totalSteps)) * 0.5) *
        100
    )
  );

  const readmeSnippet = `### DevTube Engineering Readiness\n![DevTube Streak](https://img.shields.io/badge/DevTube_Streak-${habit.currentStreak}_days-0D99FF?style=flat-square) ![Readiness](https://img.shields.io/badge/Readiness-${readinessPct}%25-10B981?style=flat-square)\n- **Videos Studied:** ${watchHistory.length} | **Today:** ${todayStudyMinutes}m / ${habit.dailyGoalMinutes}m goal\n- **Flashcards Mastered:** ${masteredCards}/${allCards.length} | **Roadmap Steps Completed:** ${completedSteps}/${totalSteps}`;

  const handleCopyReadme = async () => {
    try {
      await navigator.clipboard.writeText(readmeSnippet);
      setCopiedReadme(true);
      setTimeout(() => setCopiedReadme(false), 2000);
    } catch {}
  };

  const handleDownloadReadinessSvg = () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="200" viewBox="0 0 640 200">
  <rect width="640" height="200" rx="10" fill="#141417" stroke="#2D2D34" stroke-width="1"/>
  <rect x="24" y="24" width="8" height="24" rx="2" fill="#0D99FF"/>
  <text x="44" y="42" fill="#F4F4F5" font-family="Inter, system-ui, sans-serif" font-size="18" font-weight="700">DevTube Proof-of-Work Readiness</text>
  <text x="44" y="66" fill="#A1A1AA" font-family="Inter, system-ui, sans-serif" font-size="12">Ad-Free Developer Curriculum · Local-First Verified Metrics</text>
  <rect x="24" y="92" width="136" height="78" rx="8" fill="#18181C" stroke="#2D2D34"/>
  <text x="38" y="116" fill="#A1A1AA" font-family="Inter, system-ui, sans-serif" font-size="11">Study Streak</text>
  <text x="38" y="148" fill="#F59E0B" font-family="monospace" font-size="22" font-weight="700">${habit.currentStreak}d</text>
  <rect x="176" y="92" width="136" height="78" rx="8" fill="#18181C" stroke="#2D2D34"/>
  <text x="190" y="116" fill="#A1A1AA" font-family="Inter, system-ui, sans-serif" font-size="11">Readiness</text>
  <text x="190" y="148" fill="#10B981" font-family="monospace" font-size="22" font-weight="700">${readinessPct}%</text>
  <rect x="328" y="92" width="136" height="78" rx="8" fill="#18181C" stroke="#2D2D34"/>
  <text x="342" y="116" fill="#A1A1AA" font-family="Inter, system-ui, sans-serif" font-size="11">Flashcards</text>
  <text x="342" y="148" fill="#0D99FF" font-family="monospace" font-size="22" font-weight="700">${masteredCards}/${allCards.length}</text>
  <rect x="480" y="92" width="136" height="78" rx="8" fill="#18181C" stroke="#2D2D34"/>
  <text x="494" y="116" fill="#A1A1AA" font-family="Inter, system-ui, sans-serif" font-size="11">Roadmap Steps</text>
  <text x="494" y="148" fill="#F4F4F5" font-family="monospace" font-size="22" font-weight="700">${completedSteps}/${totalSteps}</text>
</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `devtube-readiness-${new Date().toISOString().slice(0, 10)}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // Radar data for category distribution
  const radarData = (stats.topCategories || []).slice(0, 6).map((c) => ({
    category: c.category.length > 12 ? `${c.category.slice(0, 11)}..` : c.category,
    count: c.count,
    fullMark: Math.max(...(stats.topCategories || []).map((x) => x.count), 5),
  }));

  // AI Interest Profile
  const interestProfile = (stats.topCategories || []).slice(0, 6).map((c) => ({
    name: c.category,
    interest: Math.min(100, Math.max(15, Math.round((c.count / Math.max(stats.total, 1)) * 100 * 2.5))),
  }));

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Developer Command Center
            </h2>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] text-[#10B981] border border-zinc-200 dark:border-white/[0.08]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
              Live Studio
            </span>
          </div>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            Real-time telemetry, daily study streaks &amp; multi-domain mastery metrics
          </p>
        </div>
        <button
          onClick={onSimulate}
          className="flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <RefreshCw size={13} />
          <span>Simulate Watch Event</span>
        </button>
      </div>

      {/* Continue Watching Shelf (Flat Stitch Studio Card) */}
      {watchHistory.length > 0 && (
        <div className="p-4 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#0D99FF]" />
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <span>Continue Watching</span>
                <span className="text-[11px] px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] text-zinc-700 dark:text-zinc-300 font-mono border border-zinc-200 dark:border-white/[0.08]">
                  {watchHistory.length} in progress
                </span>
              </h3>
            </div>
            <button
              onClick={clearHistory}
              className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-[#EF4444] transition-colors cursor-pointer"
            >
              Clear
            </button>
          </div>

          <div className="flex items-stretch gap-3 overflow-x-auto pb-1.5 scrollbar-thin">
            {watchHistory.slice(0, 10).map((item) => (
              <div
                key={item.videoId}
                role="button"
                tabIndex={0}
                aria-label={`Resume ${item.title}`}
                onClick={() => onPlayInModal && onPlayInModal(watchItemToContentRecord(item))}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && onPlayInModal) {
                    e.preventDefault();
                    onPlayInModal(watchItemToContentRecord(item));
                  }
                }}
                className="w-56 shrink-0 p-2 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] hover:border-[#0D99FF]/50 transition-colors cursor-pointer group flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
              >
                <div>
                  <div className="relative w-full aspect-video rounded-md bg-zinc-950 overflow-hidden mb-2">
                    <img
                      src={getVideoThumbnail(item)}
                      alt={item.title}
                      className="w-full h-full object-cover"
                      onError={(e) => handleThumbnailError(e, item.videoId)}
                    />
                    <div className="absolute inset-0 bg-black/15 group-hover:bg-black/0 transition-colors" />
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="w-8 h-8 rounded-full bg-[#0D99FF] text-white flex items-center justify-center">
                        <Play size={12} fill="white" className="ml-0.5" />
                      </div>
                    </div>
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-white">
                      {formatDuration(item.currentTime)}
                    </span>
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/60">
                      <div
                        className="h-full bg-[#0D99FF]"
                        style={{ width: `${item.progressPercent}%` }}
                      />
                    </div>
                  </div>
                  <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-tight group-hover:text-[#0D99FF] transition-colors">
                    {item.title}
                  </h4>
                </div>
                <div className="mt-2 pt-2 border-t border-zinc-200/70 dark:border-white/[0.06] flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
                  <span className="truncate max-w-[110px]">{item.channel}</span>
                  <span className="text-[#0D99FF] font-medium flex items-center gap-0.5">
                    <Play size={8} fill="currentColor" /> Resume
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Top 5 Key Metrics (Includes Daily Study & Streak KPI) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <StatCard
          icon={<Flame size={16} strokeWidth={1.75} className="text-[#F59E0B]" />}
          label="Today's Study"
          value={`${todayStudyMinutes} / ${habit.dailyGoalMinutes} min`}
          subtext={`${habit.currentStreak}d streak · best ${habit.bestStreak}d`}
          accent="amber"
        />
        <StatCard
          icon={<Video size={16} strokeWidth={1.75} className="text-[#0D99FF]" />}
          label="Tracked Masterclasses"
          value={stats.total}
          subtext="Ad-free developer catalog"
          accent="blue"
        />
        <StatCard
          icon={<Layers size={16} strokeWidth={1.75} className="text-zinc-600 dark:text-zinc-300" />}
          label="Tech Domains"
          value="8 Domains"
          subtext="57 Granular Categories"
          accent="neutral"
        />
        <StatCard
          icon={<TrendingUp size={16} strokeWidth={1.75} className="text-[#10B981]" />}
          label="Dominant Category"
          value={stats.topCategories[0]?.category || 'Generative AI'}
          subtext={`${stats.topCategories[0]?.count || 0} active streams`}
          accent="emerald"
        />
        <StatCard
          icon={<Zap size={16} strokeWidth={1.75} className="text-[#0D99FF]" />}
          label="Top Studio"
          value={stats.topChannels[0]?.channel || 'Andrej Karpathy'}
          subtext={`${stats.topChannels[0]?.count || 0} episodes`}
          accent="blue"
        />
      </div>

      {/* AI Developer Skill Mastery Profile */}
      <div className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-4 sm:p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-[#0D99FF] flex items-center justify-center">
              <Brain size={15} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">AI Topic Mastery &amp; Skill Profile</h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Calculated across your watch patterns &amp; category affinity</p>
            </div>
          </div>
          <span className="text-[11px] px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] text-[#0D99FF] border border-zinc-200 dark:border-white/[0.08] font-medium">
            Affinity Graph Active
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {interestProfile.map((item) => (
            <div key={item.name} className="p-3 rounded-lg bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] text-center flex flex-col items-center justify-between">
              <div className="relative w-14 h-14 my-1">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                  <path
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    fill="none"
                    stroke="rgba(148,163,184,0.22)"
                    strokeWidth="3.5"
                  />
                  <path
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    fill="none"
                    stroke="#0D99FF"
                    strokeWidth="3.5"
                    strokeDasharray={`${item.interest}, 100`}
                    strokeLinecap="round"
                  />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {item.interest}%
                </span>
              </div>
              <p className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 truncate w-full mt-1" title={item.name}>
                {item.name}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Visual Telemetry Charts (Radar + BarChart + PieChart) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Category Affinity Radar */}
        <div className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2 mb-1">
              <Award size={15} className="text-[#F59E0B]" />
              <span>Category Knowledge Radar</span>
            </h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-3">Multi-axis developer domain coverage</p>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="rgba(148,163,184,0.28)" />
                <PolarAngleAxis dataKey="category" tick={{ fontSize: 9, fill: '#71717A' }} />
                <PolarRadiusAxis tick={false} axisLine={false} />
                <Radar
                  name="Masterclasses"
                  dataKey="count"
                  stroke="#0D99FF"
                  fill="#0D99FF"
                  fillOpacity={0.25}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Daily Stream Activity BarChart */}
        <div className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2 mb-1">
              <TrendingUp size={15} className="text-[#10B981]" />
              <span>Consumption Velocity</span>
            </h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-3">Videos streamed across recent days</p>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.dailyActivity}>
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#71717A' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#71717A' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value: any, name: any) => [
                    <span key="val" style={{ color: '#ffffff', fontWeight: 600 }}>{value}</span>,
                    <span key="name" style={{ color: '#93c5fd', fontWeight: 500 }}>{name}</span>,
                  ]}
                  contentStyle={{
                    background: '#141417',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#ffffff',
                  }}
                  itemStyle={{ color: '#ffffff', fontWeight: 600 }}
                  labelStyle={{ color: '#0D99FF', fontWeight: 600 }}
                />
                <Bar dataKey="count" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Channel Distribution PieChart */}
        <div className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2 mb-1">
              <Tv size={15} className="text-[#0D99FF]" />
              <span>Top Studio Share</span>
            </h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-3">Creator representation in library</p>
          </div>
          <div className="h-56 flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats.topChannels}
                  dataKey="count"
                  nameKey="channel"
                  cx="50%"
                  cy="50%"
                  outerRadius={65}
                  innerRadius={36}
                  paddingAngle={3}
                >
                  {stats.topChannels.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value: any, name: any) => [
                    <span key="val" style={{ color: '#ffffff', fontWeight: 600 }}>{value}</span>,
                    <span key="name" style={{ color: '#93c5fd', fontWeight: 500 }}>{name}</span>,
                  ]}
                  contentStyle={{
                    background: '#141417',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#ffffff',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top Studios & Recent Stream History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top Studios */}
        <div className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-4 sm:p-5">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-3">Top Creator Studios</h3>
          <div className="space-y-2">
            {stats.topChannels.slice(0, 6).map((ch, i) => (
              <div key={ch.channel} className="flex items-center justify-between py-1.5 px-2 rounded-md hover:bg-zinc-50 dark:hover:bg-[#202026] transition-colors">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400 w-4">{i + 1}.</span>
                  <span className="text-xs sm:text-sm font-medium text-zinc-800 dark:text-zinc-200 truncate">{ch.channel}</span>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="w-16 sm:w-24 h-1.5 rounded-full bg-zinc-200 dark:bg-[#202026] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0D99FF]"
                      style={{ width: `${(ch.count / Math.max(stats.topChannels[0].count, 1)) * 100}%` }}
                    />
                  </div>
                  <span className="text-xs text-zinc-600 dark:text-zinc-400 w-8 text-right font-mono">{ch.count}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Masterclasses */}
        <div className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-4 sm:p-5">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-3">Latest Masterclasses</h3>
          <div className="space-y-1.5 max-h-64 overflow-y-auto scrollbar-thin">
            {stats.recent.slice(0, 6).map((r) => (
              <div
                key={r.id}
                role="button"
                tabIndex={0}
                aria-label={`Play ${r.title}`}
                onClick={() => onPlayInModal && onPlayInModal(r)}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && onPlayInModal) {
                    e.preventDefault();
                    onPlayInModal(r);
                  }
                }}
                className="flex items-center justify-between py-1.5 px-2.5 rounded-md hover:bg-zinc-50 dark:hover:bg-[#202026] transition-colors group cursor-pointer border border-transparent hover:border-zinc-200 dark:hover:border-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
                title="Play video on website"
              >
                <div className="flex-1 min-w-0 pr-2">
                  <p className="text-xs sm:text-sm font-medium truncate text-zinc-900 dark:text-zinc-100 group-hover:text-[#0D99FF] transition-colors">
                    {r.title}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">{r.channel} · {r.category}</p>
                </div>
                <span className="text-[11px] font-medium px-2.5 py-1 rounded-md bg-[#0D99FF]/10 text-[#0D99FF] group-hover:bg-[#0D99FF] group-hover:text-white shrink-0 flex items-center gap-1 transition-colors">
                  <Play size={10} fill="currentColor" /> Play
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Shareable Proof-of-Work Readiness & GitHub README Card */}
      <section className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] flex items-center justify-center text-[#0D99FF]">
              <Award size={16} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Shareable Readiness &amp; GitHub README Card
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Export your verified study streak, roadmap progress, and spaced-repetition mastery.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleCopyReadme}
              className="px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {copiedReadme ? <Check size={13} /> : <Copy size={13} />}
              <span>{copiedReadme ? 'Copied README Markdown' : 'Copy GitHub README'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadReadinessSvg}
              className="px-3 py-1.5 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] hover:border-[#0D99FF]/50 text-zinc-800 dark:text-zinc-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download size={13} />
              <span>Export SVG Card</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] px-3 py-2">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Streak</div>
            <div className="text-sm font-mono font-semibold text-[#F59E0B]">{habit.currentStreak}d active</div>
          </div>
          <div className="rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] px-3 py-2">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Readiness Score</div>
            <div className="text-sm font-mono font-semibold text-[#10B981]">{readinessPct}%</div>
          </div>
          <div className="rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] px-3 py-2">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Flashcards Mastered</div>
            <div className="text-sm font-mono font-semibold text-[#0D99FF]">{masteredCards} / {allCards.length}</div>
          </div>
          <div className="rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] px-3 py-2">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Roadmap Steps</div>
            <div className="text-sm font-mono font-semibold text-zinc-900 dark:text-zinc-100">{completedSteps} / {totalSteps}</div>
          </div>
        </div>
      </section>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  subtext,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  subtext?: string;
  accent: 'blue' | 'emerald' | 'amber' | 'neutral';
}) {
  const accentBorder: Record<string, string> = {
    blue: 'hover:border-[#0D99FF]/40',
    emerald: 'hover:border-[#10B981]/40',
    amber: 'hover:border-[#F59E0B]/40',
    neutral: 'hover:border-zinc-300 dark:hover:border-white/20',
  };

  return (
    <div
      className={`rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-3.5 transition-colors ${accentBorder[accent]}`}
    >
      <div className="flex items-center gap-2 mb-1.5">
        {icon}
        <span className="text-xs text-zinc-500 dark:text-zinc-400 font-medium truncate">{label}</span>
      </div>
      <p className="text-base sm:text-lg font-semibold text-zinc-900 dark:text-zinc-100 truncate font-mono">
        {value}
      </p>
      {subtext && <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 truncate">{subtext}</p>}
    </div>
  );
}
