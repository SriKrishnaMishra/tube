import { useState } from 'react';
import { Calendar, Clock, Sliders, Sparkles, Globe, Zap, Moon, Trophy, Settings } from 'lucide-react';
import { DateFilterState, DatePreset } from '../types';

interface DateFilterBarProps {
  filter: DateFilterState;
  onChange: (filter: DateFilterState) => void;
  accentColor?: string;
}

export function DateFilterBar({ filter, onChange }: DateFilterBarProps) {
  const [showCustom, setShowCustom] = useState(filter.preset === 'custom');
  const [showRecencyTuner, setShowRecencyTuner] = useState(false);

  const presets: {
    id: DatePreset;
    label: string;
    sub: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'all',
      label: 'All Time',
      sub: 'Full catalog',
      icon: <Globe size={14} />,
    },
    {
      id: 'today',
      label: 'Today',
      sub: '< 24 hours',
      icon: <Zap size={14} />,
    },
    {
      id: 'week',
      label: 'Past 7 Days',
      sub: 'This week',
      icon: <Calendar size={14} />,
    },
    {
      id: 'month',
      label: 'Past 30 Days',
      sub: 'This month',
      icon: <Moon size={14} />,
    },
    {
      id: 'quarter',
      label: 'This Quarter',
      sub: '90 days',
      icon: <Trophy size={14} />,
    },
    {
      id: 'custom',
      label: 'Custom Date',
      sub: 'Pick range',
      icon: <Settings size={14} />,
    },
  ];

  const handlePresetSelect = (preset: DatePreset) => {
    if (preset === 'custom') {
      setShowCustom(true);
      const now = new Date();
      const twoWeeksAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
      onChange({
        ...filter,
        preset: 'custom',
        startDate: filter.startDate || twoWeeksAgo.toISOString().split('T')[0],
        endDate: filter.endDate || now.toISOString().split('T')[0],
      });
    } else {
      setShowCustom(false);
      onChange({
        ...filter,
        preset,
      });
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-white/[0.07] bg-white dark:bg-[#11131c] p-4 sm:p-5 shadow-sm space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
            <Calendar size={16} />
          </div>
          <div>
            <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              Freshness & Recency Filter
            </span>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              Tune temporal decay weights and stream recent engineering masterclasses
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowRecencyTuner(!showRecencyTuner)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
            showRecencyTuner
              ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
              : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-zinc-300 hover:border-indigo-500/40'
          }`}
        >
          <Sliders size={13} />
          <span>Decay Weight: {Math.round(filter.recencyWeight * 100)}%</span>
        </button>
      </div>

      {/* Preset pills */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
        {presets.map((p) => {
          const isActive = filter.preset === p.id;
          return (
            <button
              key={p.id}
              onClick={() => handlePresetSelect(p.id)}
              className={`p-2.5 rounded-xl text-left transition-all border cursor-pointer ${
                isActive
                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                  : 'bg-slate-50 dark:bg-white/[0.03] border-slate-200 dark:border-white/[0.06] text-slate-700 dark:text-zinc-300 hover:border-indigo-500/40'
              }`}
            >
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-xs font-semibold">{p.label}</span>
                <span className={isActive ? 'text-white' : 'text-slate-400 dark:text-zinc-500'}>
                  {p.icon}
                </span>
              </div>
              <div className={`text-[10px] ${isActive ? 'text-indigo-100' : 'text-slate-500 dark:text-zinc-400'} truncate font-medium`}>
                {p.sub}
              </div>
            </button>
          );
        })}
      </div>

      {/* Custom Date Range Inputs */}
      {showCustom && (
        <div className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-3 animate-in fade-in">
          <div className="p-3 rounded-xl bg-slate-900/80 border border-rose-500/30">
            <label className="block text-xs font-semibold text-rose-300 mb-1.5 flex items-center gap-1.5">
              <Clock size={13} className="text-rose-400" />
              Start Date (From)
            </label>
            <input
              type="date"
              value={filter.startDate || ''}
              onChange={(e) =>
                onChange({
                  ...filter,
                  preset: 'custom',
                  startDate: e.target.value,
                })
              }
              className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/15 text-xs text-white outline-none focus:border-rose-400 focus:ring-1 focus:ring-rose-400/50"
            />
          </div>
          <div className="p-3 rounded-xl bg-slate-900/80 border border-rose-500/30">
            <label className="block text-xs font-semibold text-rose-300 mb-1.5 flex items-center gap-1.5">
              <Clock size={13} className="text-rose-400" />
              End Date (To)
            </label>
            <input
              type="date"
              value={filter.endDate || ''}
              onChange={(e) =>
                onChange({
                  ...filter,
                  preset: 'custom',
                  endDate: e.target.value,
                })
              }
              className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/15 text-xs text-white outline-none focus:border-rose-400 focus:ring-1 focus:ring-rose-400/50"
            />
          </div>
        </div>
      )}

      {/* Recency Tuning Slider */}
      {showRecencyTuner && (
        <div className="pt-3 border-t border-slate-200 dark:border-white/10 p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center gap-4 animate-in fade-in">
          <div className="flex-1">
            <div className="flex justify-between text-xs font-medium text-slate-700 dark:text-gray-300 mb-2">
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Classics</span>
              <span className="text-indigo-600 dark:text-indigo-400 font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/20 border border-indigo-200 dark:border-indigo-500/30">
                {Math.round(filter.recencyWeight * 100)}% Freshness Bias
              </span>
              <span className="text-amber-600 dark:text-amber-400 font-semibold">Latest Uploads</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={filter.recencyWeight}
              onChange={(e) =>
                onChange({
                  ...filter,
                  recencyWeight: parseFloat(e.target.value),
                })
              }
              className="w-full accent-indigo-500 h-2 bg-slate-200 dark:bg-slate-800 rounded-lg cursor-pointer"
            />
          </div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-400 max-w-xs leading-relaxed font-medium">
            Higher weight elevates masterclasses released within the past 72 hours.
          </div>
        </div>
      )}
    </div>
  );
}
