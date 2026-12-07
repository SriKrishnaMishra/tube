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
  AreaChart,
  Area,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
} from 'recharts';
import {
  TrendingUp,
  Video,
  Sparkles,
  Zap,
  RefreshCw,
  Play,
  Brain,
  Layers,
  Award,
  ChevronRight,
  Tv,
} from 'lucide-react';
import { useWatchHistory, watchItemToContentRecord, formatDuration } from '../utils/watchHistory';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';

interface DashboardProps {
  stats: DashboardStats | null;
  onSimulate: () => void;
  onPlayInModal?: (record: any) => void;
}

const COLORS = ['#6366f1', '#8b5cf6', '#a78bfa', '#c4b5fd', '#818cf8', '#4f46e5', '#06b6d4', '#10b981'];

export function Dashboard({ stats, onSimulate, onPlayInModal }: DashboardProps) {
  const { history: watchHistory, clear: clearHistory } = useWatchHistory();

  if (!stats) return <div className="text-center py-20 text-slate-600 dark:text-gray-400">Loading developer studio telemetry...</div>;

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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Developer Command Center</h2>
            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-indigo-500/10 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 border border-indigo-500/25">
              Live Studio
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-gray-400 mt-0.5">
            Real-time telemetry, learning trajectory & multi-domain mastery metrics
          </p>
        </div>
        <button
          onClick={onSimulate}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-all cursor-pointer shadow-md shadow-indigo-600/20 shrink-0 self-start sm:self-auto"
        >
          <RefreshCw size={13} />
          <span>Simulate Watch Event</span>
        </button>
      </div>

      {/* Continue Watching Shelf (Appears when user has watched videos) */}
      {watchHistory.length > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl border border-indigo-200 dark:border-indigo-500/25 bg-gradient-to-r from-indigo-50 via-purple-50/70 to-white dark:from-indigo-950/25 dark:via-purple-950/20 dark:to-black/30 backdrop-blur-sm space-y-3 shadow-sm dark:shadow-none">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Continue Watching</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-bold border border-indigo-200 dark:border-indigo-500/30">
                  {watchHistory.length} in progress
                </span>
              </h3>
            </div>
            <button
              onClick={clearHistory}
              className="text-xs text-slate-500 dark:text-gray-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
            >
              Clear
            </button>
          </div>

          <div className="flex items-stretch gap-3 overflow-x-auto pb-2 scrollbar-thin">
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
                className="w-56 shrink-0 p-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/60 hover:border-indigo-500/50 hover:bg-slate-50 dark:hover:bg-slate-900 transition-all cursor-pointer group flex flex-col justify-between shadow-sm dark:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <div>
                  <div className="relative w-full aspect-video rounded-lg bg-black overflow-hidden mb-2">
                    <img
                      src={getVideoThumbnail(item)}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      onError={(e) => handleThumbnailError(e, item.videoId)}
                    />
                    <div className="absolute inset-0 bg-black/30 group-hover:bg-black/0 transition-colors" />
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-lg">
                        <Play size={12} fill="white" className="ml-0.5" />
                      </div>
                    </div>
                    <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-white">
                      {formatDuration(item.currentTime)}
                    </span>
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/60">
                      <div
                        className="h-full bg-indigo-500"
                        style={{ width: `${item.progressPercent}%` }}
                      />
                    </div>
                  </div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2 leading-tight group-hover:text-indigo-600 dark:group-hover:text-indigo-300 transition-colors">
                    {item.title}
                  </h4>
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 dark:border-white/5 flex items-center justify-between text-[10px] text-slate-600 dark:text-gray-400">
                  <span className="truncate max-w-[110px]">{item.channel}</span>
                  <span className="text-indigo-600 dark:text-indigo-400 font-bold flex items-center gap-0.5">
                    <Play size={8} fill="currentColor" /> Resume
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Top 4 Key Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          icon={<Video size={18} className="text-indigo-600 dark:text-indigo-400" />}
          label="Tracked Masterclasses"
          value={stats.total}
          subtext="Ad-free developer catalog"
          color="indigo"
        />
        <StatCard
          icon={<Layers size={18} className="text-cyan-600 dark:text-cyan-400" />}
          label="Tech Domains"
          value="8 Domains"
          subtext="57 Granular Categories"
          color="cyan"
        />
        <StatCard
          icon={<TrendingUp size={18} className="text-emerald-600 dark:text-emerald-400" />}
          label="Dominant Category"
          value={stats.topCategories[0]?.category || 'Generative AI'}
          subtext={`${stats.topCategories[0]?.count || 0} active streams`}
          color="emerald"
        />
        <StatCard
          icon={<Zap size={18} className="text-purple-600 dark:text-purple-400" />}
          label="Top Studio"
          value={stats.topChannels[0]?.channel || 'Andrej Karpathy'}
          subtext={`${stats.topChannels[0]?.count || 0} episodes`}
          color="purple"
        />
      </div>

      {/* AI Developer Skill Mastery Profile (Merged from Analytics) */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 p-4 sm:p-5 shadow-sm dark:shadow-none">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-400 flex items-center justify-center">
              <Brain size={16} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">AI Topic Mastery & Skill Profile</h3>
              <p className="text-[11px] text-slate-600 dark:text-gray-400">Calculated across your watch patterns & category affinity</p>
            </div>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-500/20 font-bold">
            Affinity Graph Active
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {interestProfile.map((item) => (
            <div key={item.name} className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/5 text-center flex flex-col items-center justify-between">
              <div className="relative w-14 h-14 my-1">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                  <path
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    fill="none"
                    stroke="rgba(148,163,184,0.25)"
                    strokeWidth="3.5"
                  />
                  <path
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    fill="none"
                    stroke="#8b5cf6"
                    strokeWidth="3.5"
                    strokeDasharray={`${item.interest}, 100`}
                    strokeLinecap="round"
                  />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-xs font-extrabold text-slate-900 dark:text-white">
                  {item.interest}%
                </span>
              </div>
              <p className="text-[11px] font-semibold text-slate-700 dark:text-gray-300 truncate w-full mt-1" title={item.name}>
                {item.name}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Visual Telemetry Charts (Radar + BarChart + PieChart) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Category Affinity Radar */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 p-4 sm:p-5 flex flex-col justify-between shadow-sm dark:shadow-none">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-1">
              <Award size={15} className="text-amber-500 dark:text-amber-400" />
              <span>Category Knowledge Radar</span>
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-gray-400 mb-3">Multi-axis developer domain coverage</p>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="rgba(148,163,184,0.28)" />
                <PolarAngleAxis dataKey="category" tick={{ fontSize: 9, fill: '#64748b' }} />
                <PolarRadiusAxis tick={false} axisLine={false} />
                <Radar
                  name="Masterclasses"
                  dataKey="count"
                  stroke="#6366f1"
                  fill="#6366f1"
                  fillOpacity={0.3}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Daily Stream Activity BarChart */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 p-4 sm:p-5 flex flex-col justify-between shadow-sm dark:shadow-none">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-1">
              <TrendingUp size={15} className="text-emerald-600 dark:text-emerald-400" />
              <span>Consumption Velocity</span>
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-gray-400 mb-3">Videos streamed across recent days</p>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.dailyActivity}>
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value: any, name: any) => [
                    <span key="val" style={{ color: '#ffffff', fontWeight: 700 }}>{value}</span>,
                    <span key="name" style={{ color: '#c7d2fe', fontWeight: 600 }}>{name}</span>,
                  ]}
                  contentStyle={{
                    background: '#0f172a',
                    border: '1px solid rgba(255,255,255,0.2)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#ffffff',
                    boxShadow: '0 10px 25px rgba(0,0,0,0.6)',
                  }}
                  itemStyle={{ color: '#ffffff', fontWeight: 600 }}
                  labelStyle={{ color: '#818cf8', fontWeight: 700 }}
                />
                <Bar dataKey="count" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Channel Distribution PieChart */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 p-4 sm:p-5 flex flex-col justify-between shadow-sm dark:shadow-none">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-1">
              <Tv size={15} className="text-rose-500 dark:text-rose-400" />
              <span>Top Studio Share</span>
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-gray-400 mb-3">Creator representation in library</p>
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
                    <span key="val" style={{ color: '#ffffff', fontWeight: 700 }}>{value}</span>,
                    <span key="name" style={{ color: '#c7d2fe', fontWeight: 600 }}>{name}</span>,
                  ]}
                  contentStyle={{
                    background: '#0f172a',
                    border: '1px solid rgba(255,255,255,0.2)',
                    borderRadius: '10px',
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
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 p-4 sm:p-5 shadow-sm dark:shadow-none">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Top Creator Studios</h3>
          <div className="space-y-2">
            {stats.topChannels.slice(0, 6).map((ch, i) => (
              <div key={ch.channel} className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-xs font-mono text-slate-500 dark:text-gray-500 w-4">{i + 1}.</span>
                  <span className="text-xs sm:text-sm font-medium text-slate-800 dark:text-gray-200 truncate">{ch.channel}</span>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="w-16 sm:w-24 h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-indigo-500"
                      style={{ width: `${(ch.count / Math.max(stats.topChannels[0].count, 1)) * 100}%` }}
                    />
                  </div>
                  <span className="text-xs text-slate-600 dark:text-gray-400 w-8 text-right font-mono">{ch.count}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Masterclasses */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 p-4 sm:p-5 shadow-sm dark:shadow-none">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Latest Masterclasses</h3>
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
                className="flex items-center justify-between py-1.5 px-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors group cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                title="Play video on website"
              >
                <div className="flex-1 min-w-0 pr-2">
                  <p className="text-xs sm:text-sm font-semibold truncate text-slate-900 dark:text-gray-200 group-hover:text-emerald-600 dark:group-hover:text-emerald-300 transition-colors">
                    {r.title}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-gray-400 truncate">{r.channel} • {r.category}</p>
                </div>
                <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20 shrink-0 flex items-center gap-1 group-hover:bg-emerald-100 dark:group-hover:bg-emerald-500/20 transition-all">
                  <Play size={10} fill="currentColor" /> Play
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  subtext,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  subtext?: string;
  color: 'indigo' | 'emerald' | 'amber' | 'purple' | 'cyan';
}) {
  const bgMap: Record<string, string> = {
    indigo: 'bg-indigo-50 dark:bg-indigo-500/10 border-indigo-200 dark:border-indigo-500/20 text-indigo-700 dark:text-indigo-400',
    emerald: 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-400',
    amber: 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20 text-amber-700 dark:text-amber-400',
    purple: 'bg-purple-50 dark:bg-purple-500/10 border-purple-200 dark:border-purple-500/20 text-purple-700 dark:text-purple-400',
    cyan: 'bg-cyan-50 dark:bg-cyan-500/10 border-cyan-200 dark:border-cyan-500/20 text-cyan-700 dark:text-cyan-400',
  };

  return (
    <div className={`rounded-2xl border p-4 transition-all hover:border-slate-300 dark:hover:border-white/20 shadow-sm dark:shadow-none ${bgMap[color] || bgMap.indigo}`}>
      <div className="flex items-center gap-2 mb-2">
        {icon}
        <span className="text-xs text-slate-700 dark:text-gray-300 font-medium truncate">{label}</span>
      </div>
      <p className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white truncate">{value}</p>
      {subtext && <p className="text-[10px] text-slate-600 dark:text-gray-400 mt-1 truncate">{subtext}</p>}
    </div>
  );
}
