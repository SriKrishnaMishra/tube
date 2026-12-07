import React, { useMemo, useState } from 'react';
import {
  Play,
  ShieldCheck,
  Sparkles,
  Globe2,
  Clock,
  ChevronDown,
  ChevronUp,
  Languages,
} from 'lucide-react';
import { ContentRecord } from '../types';
import {
  INDIAN_LANGUAGES,
  INDIAN_LANGUAGE_META,
  INDIAN_REGIONAL_VIDEOS,
  IndianTechLanguage,
  SpecificIndianLanguage,
  RegionalHubVideo,
} from '../data/indianTechHubs';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';
import { formatDuration } from '../utils/watchHistory';

export interface RegionalHubBannerProps {
  onPlayInModal?: (record: ContentRecord) => void;
  selectedLanguage?: string;
  onSelectLanguage?: (lang: string) => void;
}

const DEFAULT_LANGUAGE: IndianTechLanguage = 'All';

function isSpecificLanguage(lang: string): lang is SpecificIndianLanguage {
  return lang !== 'All' && lang in INDIAN_LANGUAGE_META;
}

export function RegionalHubBanner({
  onPlayInModal,
  selectedLanguage,
  onSelectLanguage,
}: RegionalHubBannerProps) {
  const [internalLanguage, setInternalLanguage] = useState<string>(DEFAULT_LANGUAGE);
  const [selectedCreatorFilter, setSelectedCreatorFilter] = useState<string | null>(null);
  const [showAllInOverview, setShowAllInOverview] = useState(false);

  const activeLanguage = selectedLanguage ?? internalLanguage;

  const handleLanguageChange = (lang: IndianTechLanguage) => {
    setSelectedCreatorFilter(null);
    if (selectedLanguage === undefined) {
      setInternalLanguage(lang);
    }
    onSelectLanguage?.(lang);
  };

  const languageCounts = useMemo(() => {
    const counts: Record<string, number> = { All: INDIAN_REGIONAL_VIDEOS.length };
    for (const v of INDIAN_REGIONAL_VIDEOS) {
      counts[v.language] = (counts[v.language] || 0) + 1;
    }
    return counts;
  }, []);

  const filteredVideos = useMemo<RegionalHubVideo[]>(() => {
    const byLang =
      activeLanguage === 'All'
        ? INDIAN_REGIONAL_VIDEOS
        : INDIAN_REGIONAL_VIDEOS.filter((v) => v.language === activeLanguage);

    if (!selectedCreatorFilter) return byLang;
    const target = selectedCreatorFilter.toLowerCase();
    return byLang.filter((v) => v.channel.toLowerCase().includes(target));
  }, [activeLanguage, selectedCreatorFilter]);

  const visibleVideos = useMemo(() => {
    if (activeLanguage !== 'All' || showAllInOverview || selectedCreatorFilter) {
      return filteredVideos;
    }
    // In 'All' overview mode, show 1 curated flagship pick per language (5 cards) until expanded
    const seenLangs = new Set<string>();
    const flagship: RegionalHubVideo[] = [];
    for (const v of filteredVideos) {
      if (!seenLangs.has(v.language)) {
        seenLangs.add(v.language);
        flagship.push(v);
      }
    }
    // Add one extra Hindi/Tamil favorite to fill a clean 6-card 3x2 grid
    for (const v of filteredVideos) {
      if (flagship.length >= 6) break;
      if (!flagship.includes(v)) flagship.push(v);
    }
    return flagship;
  }, [activeLanguage, filteredVideos, showAllInOverview, selectedCreatorFilter]);

  const activeMeta = isSpecificLanguage(activeLanguage)
    ? INDIAN_LANGUAGE_META[activeLanguage]
    : null;

  const handlePlay = (video: RegionalHubVideo) => {
    onPlayInModal?.(video);
  };

  return (
    <section
      aria-label="Multi-Language Indian Tech Hubs"
      className={`rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111116] overflow-hidden shadow-sm transition-colors`}
    >
      {/* Top Banner Header with subtle gradient accent */}
      <div
        className={`p-4 sm:p-5 border-b border-slate-200/80 dark:border-white/[0.07] bg-gradient-to-r ${
          activeMeta
            ? activeMeta.accentGradient
            : 'from-amber-500/15 via-indigo-500/10 to-emerald-500/15'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25">
                <Languages size={12} />
                <span>🇮🇳 Bharat Tech Hubs</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                <ShieldCheck size={11} />
                <span>Ad-Free On-Site</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
                <Sparkles size={11} />
                <span>{INDIAN_REGIONAL_VIDEOS.length} Verified Streams</span>
              </span>
            </div>

            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
              Learn Software Engineering in Your Native Language
            </h3>
            <p className="text-xs text-slate-600 dark:text-zinc-400">
              Curated full-stack, AI, Python, Java &amp; DSA masterclasses across Hindi/Hinglish, Tamil, Telugu, Bengali, and Marathi.
            </p>
          </div>

          {activeLanguage === 'All' && filteredVideos.length > visibleVideos.length && (
            <button
              type="button"
              onClick={() => setShowAllInOverview((v) => !v)}
              className="self-start lg:self-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/80 dark:bg-white/[0.06] hover:bg-white dark:hover:bg-white/[0.1] text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer shrink-0"
            >
              <span>
                {showAllInOverview
                  ? 'Show Flagship Picks'
                  : `View All ${filteredVideos.length} Regional Videos`}
              </span>
              {showAllInOverview ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          )}

          {activeLanguage === 'All' && showAllInOverview && (
            <button
              type="button"
              onClick={() => setShowAllInOverview(false)}
              className="self-start lg:self-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/80 dark:bg-white/[0.06] hover:bg-white dark:hover:bg-white/[0.1] text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer shrink-0"
            >
              <span>Compact View</span>
              <ChevronUp size={14} />
            </button>
          )}
        </div>

        {/* Language Switcher Pills */}
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          {INDIAN_LANGUAGES.map((lang) => {
            const isActive = activeLanguage === lang;
            const meta = isSpecificLanguage(lang) ? INDIAN_LANGUAGE_META[lang] : null;
            const count = languageCounts[lang] || 0;

            return (
              <button
                key={lang}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleLanguageChange(lang)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  isActive
                    ? meta
                      ? meta.pillActiveClass
                      : 'bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-500 shadow-sm'
                    : 'bg-white/85 dark:bg-[#17171f] text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-white/10 hover:border-indigo-500/40'
                }`}
              >
                <span>{lang === 'Hindi / Hinglish' ? '🇮🇳 Hindi / Hinglish' : lang === 'All' ? '🇮🇳 All Languages' : lang}</span>
                {meta && (
                  <span
                    className={`text-[10px] font-medium px-1.5 py-0.2 rounded-md ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-zinc-400'
                    }`}
                  >
                    {meta.nativeName}
                  </span>
                )}
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                    isActive
                      ? 'bg-black/20 text-white'
                      : 'bg-slate-100 dark:bg-white/[0.08] text-slate-500 dark:text-zinc-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Creator Filter Chips when a specific language is selected */}
        {activeMeta && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 mr-1 inline-flex items-center gap-1">
              <Globe2 size={11} />
              Featured Creators:
            </span>
            {activeMeta.topCreators.map((creator) => {
              const isCreatorActive = selectedCreatorFilter === creator;
              return (
                <button
                  key={creator}
                  type="button"
                  aria-pressed={isCreatorActive}
                  onClick={() =>
                    setSelectedCreatorFilter((cur) => (cur === creator ? null : creator))
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                    isCreatorActive
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white/70 dark:bg-white/[0.04] text-slate-600 dark:text-zinc-300 border-slate-200/80 dark:border-white/10 hover:border-indigo-400/50'
                  }`}
                >
                  {creator}
                </button>
              );
            })}
            {selectedCreatorFilter && (
              <button
                type="button"
                onClick={() => setSelectedCreatorFilter(null)}
                className="px-2 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        )}
      </div>

      {/* Regional Curated Video Grid */}
      <div className="p-4 sm:p-5">
        {visibleVideos.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-zinc-400">
            No videos matched that creator filter.{' '}
            <button
              type="button"
              onClick={() => setSelectedCreatorFilter(null)}
              className="text-indigo-500 hover:underline font-semibold cursor-pointer"
            >
              Show all {activeLanguage} videos
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleVideos.map((video) => (
              <div
                key={video.id}
                className="group rounded-xl border border-slate-200/90 dark:border-white/[0.07] bg-slate-50/60 dark:bg-[#16161e] hover:border-indigo-500/40 dark:hover:border-indigo-500/40 transition-all overflow-hidden flex flex-col justify-between"
              >
                {/* Thumbnail & Play Trigger */}
                <div>
                  <div
                    onClick={() => handlePlay(video)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handlePlay(video);
                      }
                    }}
                    className="relative aspect-video bg-slate-900 overflow-hidden cursor-pointer"
                    aria-label={`Play ${video.title} on Website`}
                  >
                    <img
                      src={getVideoThumbnail(video)}
                      alt={video.title}
                      loading="lazy"
                      onError={(e) => handleThumbnailError(e, video.videoId)}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent opacity-80 group-hover:opacity-90 transition-opacity" />

                    {/* Top-left Language Badge */}
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold bg-black/70 backdrop-blur-sm text-white border border-white/15">
                      {video.language} • {video.nativeScriptLabel}
                    </span>

                    {/* Bottom-right Duration Badge */}
                    {video.duration ? (
                      <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-white">
                        <Clock size={10} />
                        {formatDuration(video.duration)}
                      </span>
                    ) : null}

                    {/* Center Play Overlay */}
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="w-11 h-11 rounded-full bg-indigo-600/90 group-hover:bg-indigo-500 text-white flex items-center justify-center shadow-lg shadow-indigo-600/30 group-hover:scale-110 transition-transform">
                        <Play size={18} fill="currentColor" className="ml-0.5" />
                      </div>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-indigo-600 dark:text-indigo-400 truncate">
                        {video.channel}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-white/[0.06] text-slate-600 dark:text-zinc-400 truncate max-w-[140px]">
                        {video.category}
                      </span>
                    </div>

                    <h4 className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                      {video.title}
                    </h4>
                  </div>
                </div>

                {/* Card Footer — 100% In-Portal Playback */}
                <div className="px-3.5 py-2.5 border-t border-slate-200/70 dark:border-white/[0.06] flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
                    Ad-Free Stream
                  </span>
                  <button
                    type="button"
                    onClick={() => handlePlay(video)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition-colors cursor-pointer"
                  >
                    <Play size={10} fill="currentColor" />
                    <span>Play on Website</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export default RegionalHubBanner;
