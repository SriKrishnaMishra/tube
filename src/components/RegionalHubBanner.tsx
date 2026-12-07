import { useMemo, useState } from 'react';
import {
  Play,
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
  const [isExpanded, setIsExpanded] = useState(false);
  const [showAllInOverview, setShowAllInOverview] = useState(false);

  const activeLanguage = selectedLanguage ?? internalLanguage;

  const handleLanguageChange = (lang: IndianTechLanguage) => {
    setSelectedCreatorFilter(null);
    if (selectedLanguage === undefined) {
      setInternalLanguage(lang);
    }
    onSelectLanguage?.(lang);
    setIsExpanded(true);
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
    const seenLangs = new Set<string>();
    const flagship: RegionalHubVideo[] = [];
    for (const v of filteredVideos) {
      if (!seenLangs.has(v.language)) {
        seenLangs.add(v.language);
        flagship.push(v);
      }
    }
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
      className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] overflow-hidden"
    >
      {/* Compact Single-Strip Regional Bar */}
      <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <Languages size={15} strokeWidth={1.75} className="text-[#0D99FF]" />
            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Regional Tech Hubs
            </span>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
            <span>{INDIAN_REGIONAL_VIDEOS.length} verified</span>
          </span>
        </div>

        {/* Language Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5 flex-1 lg:flex-initial">
          {INDIAN_LANGUAGES.map((lang) => {
            const isActive = activeLanguage === lang && isExpanded;
            const isSelected = activeLanguage === lang;
            const meta = isSpecificLanguage(lang) ? INDIAN_LANGUAGE_META[lang] : null;
            const count = languageCounts[lang] || 0;

            return (
              <button
                key={lang}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleLanguageChange(lang)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border whitespace-nowrap transition-colors cursor-pointer ${
                  isActive || (isSelected && lang !== 'All')
                    ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                    : isSelected
                    ? 'bg-zinc-900 dark:bg-[#202026] text-white border-zinc-900 dark:border-white/15'
                    : 'bg-zinc-100 dark:bg-[#202026] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20'
                }`}
              >
                <span>{lang}</span>
                {meta && (
                  <span
                    className={`text-[10px] ${
                      isActive || isSelected ? 'text-white/80' : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {meta.nativeName}
                  </span>
                )}
                <span
                  className={`text-[10px] font-mono tabular-nums px-1 rounded ${
                    isActive || isSelected
                      ? 'bg-black/20 text-white'
                      : 'bg-zinc-200/80 dark:bg-white/[0.08] text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Collapsible Drawer Toggle */}
        <button
          type="button"
          onClick={() => setIsExpanded((v) => !v)}
          aria-expanded={isExpanded}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-zinc-50 dark:bg-[#141417] hover:bg-zinc-100 dark:hover:bg-[#202026] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.08] transition-colors cursor-pointer shrink-0"
        >
          <span>{isExpanded ? 'Collapse' : `Browse (${filteredVideos.length})`}</span>
          {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      {/* Collapsible Drawer Content */}
      {isExpanded && (
        <div className="border-t border-zinc-200 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#141417] p-3.5 space-y-3">
          {/* Sub-bar: Creator Chips or Overview Expand Toggle */}
          {(activeMeta || activeLanguage === 'All') && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {activeMeta ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mr-1 inline-flex items-center gap-1">
                    <Globe2 size={12} />
                    Creators:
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
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                          isCreatorActive
                            ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                            : 'bg-white dark:bg-[#18181C] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20'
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
                      className="px-2 py-0.5 text-[11px] font-medium text-[#0D99FF] hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </div>
              ) : (
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  Native-language software engineering streams across Hindi, Tamil, Telugu, Bengali, and Marathi.
                </span>
              )}

              {activeLanguage === 'All' && filteredVideos.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllInOverview((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-white dark:bg-[#18181C] hover:bg-zinc-100 dark:hover:bg-[#202026] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.08] transition-colors cursor-pointer shrink-0"
                >
                  <span>
                    {showAllInOverview
                      ? 'Show Picks (6)'
                      : `View All ${filteredVideos.length}`}
                  </span>
                  {showAllInOverview ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
              )}
            </div>
          )}

          {/* Compact Thumbnail Grid */}
          {visibleVideos.length === 0 ? (
            <div className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No videos matched that creator filter.{' '}
              <button
                type="button"
                onClick={() => setSelectedCreatorFilter(null)}
                className="text-[#0D99FF] hover:underline font-medium cursor-pointer"
              >
                Show all {activeLanguage} videos
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleVideos.map((video) => (
                <div
                  key={video.id}
                  className="group rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] hover:border-[#0D99FF]/50 transition-colors overflow-hidden flex flex-col justify-between"
                >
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
                      className="relative aspect-video bg-zinc-950 overflow-hidden cursor-pointer"
                      aria-label={`Play ${video.title} on Website`}
                    >
                      <img
                        src={getVideoThumbnail(video)}
                        alt={video.title}
                        loading="lazy"
                        onError={(e) => handleThumbnailError(e, video.videoId)}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors" />

                      <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded text-[10px] font-medium bg-black/75 text-white border border-white/10">
                        {video.language} · {video.nativeScriptLabel}
                      </span>

                      {video.duration ? (
                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-white">
                          <Clock size={10} />
                          {formatDuration(video.duration)}
                        </span>
                      ) : null}

                      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <div className="w-9 h-9 rounded-full bg-[#0D99FF] text-white flex items-center justify-center">
                          <Play size={15} fill="currentColor" className="ml-0.5" />
                        </div>
                      </div>
                    </div>

                    <div className="p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-[#0D99FF] truncate">
                          {video.channel}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#202026] text-zinc-600 dark:text-zinc-400 truncate max-w-[130px]">
                          {video.category}
                        </span>
                      </div>

                      <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-snug">
                        {video.title}
                      </h4>
                    </div>
                  </div>

                  <div className="px-2.5 py-2 border-t border-zinc-100 dark:border-white/[0.06] flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] inline-block" />
                      Ad-Free
                    </span>
                    <button
                      type="button"
                      onClick={() => handlePlay(video)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-[11px] font-medium transition-colors cursor-pointer"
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
      )}
    </section>
  );
}

export default RegionalHubBanner;
