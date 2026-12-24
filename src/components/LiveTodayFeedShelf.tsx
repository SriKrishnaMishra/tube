import { useMemo, useState, useEffect, useRef } from 'react';
import { Play, Radio, RotateCcw, Clock, ChevronDown, ChevronUp, SlidersHorizontal, Check } from 'lucide-react';
import { ContentRecord } from '../types';
import {
  DEVELOPER_ROLE_TRACKS,
  DeveloperRoleTrack,
  formatRelativeUploadAge,
  isLiveYouTubeUpload,
  isShortVideo,
  isStrictTechEligible,
  matchesDeveloperRoleTrack,
} from '../utils/roleTracks';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';
import { formatDuration } from '../utils/watchHistory';
import { isDeveloperContent } from '../taxonomy';
import {
  getUserPreferences,
  updateUserPreferences,
  USER_PREFS_UPDATED_EVENT,
  UserPreferences,
} from '../utils/userPreferences';
import { DEFAULT_CURATED_CHANNELS } from './curatedChannels';

export interface LiveTodayFeedShelfProps {
  records: ContentRecord[];
  onPlayInModal?: (record: ContentRecord) => void;
  isSyncingLiveChannels?: boolean;
  channelsTrackedCount?: number;
  lastLiveSyncAt?: number | null;
  onRefreshLiveChannels?: () => void;
}

export function LiveTodayFeedShelf({
  records,
  onPlayInModal,
  isSyncingLiveChannels = false,
  channelsTrackedCount = DEFAULT_CURATED_CHANNELS.length,
  lastLiveSyncAt = null,
  onRefreshLiveChannels,
}: LiveTodayFeedShelfProps) {
  const [windowMode, setWindowMode] = useState<'today' | 'all-live'>('today');
  const [roleTrack, setRoleTrack] = useState<DeveloperRoleTrack>('all');
  const [strictTechOnly, setStrictTechOnly] = useState<boolean>(() => getUserPreferences().strictTechOnly);
  const [expanded, setExpanded] = useState(true);
  const [controlsOpen, setControlsOpen] = useState(false);
  const controlsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const syncPrefs = (evt?: Event) => {
      const detail = (evt as CustomEvent<UserPreferences> | undefined)?.detail;
      setStrictTechOnly(detail?.strictTechOnly ?? getUserPreferences().strictTechOnly);
    };
    window.addEventListener(USER_PREFS_UPDATED_EVENT, syncPrefs);
    return () => window.removeEventListener(USER_PREFS_UPDATED_EVENT, syncPrefs);
  }, []);

  useEffect(() => {
    if (!controlsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (controlsRef.current && !controlsRef.current.contains(e.target as Node)) {
        setControlsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setControlsOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [controlsOpen]);

  const { allLiveRecords, todayLiveRecords } = useMemo(() => {
    const nowMs = Date.now();
    const seen = new Set<string>();
    const live: ContentRecord[] = [];
    for (const r of records) {
      if (!r?.videoId || seen.has(r.videoId)) continue;
      if (!isLiveYouTubeUpload(r)) continue;
      // Exclude <=60s vertical Shorts from 16:9 Live row (routed to [Shorts])
      if (isShortVideo(r)) continue;
      if (strictTechOnly) {
        if (!isStrictTechEligible(r)) continue;
      } else if (!isDeveloperContent(r.title, r.channel, r.tags, r.description || '', false)) {
        continue;
      }
      seen.add(r.videoId);
      live.push(r);
    }
    live.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    const today = live.filter(
      (r) => typeof r.timestamp === 'number' && nowMs - r.timestamp <= 24 * 3600 * 1000
    );
    return { allLiveRecords: live, todayLiveRecords: today };
  }, [records, strictTechOnly]);

  const displayedVideos = useMemo(() => {
    const base =
      windowMode === 'today' && todayLiveRecords.length > 0 ? todayLiveRecords : allLiveRecords;
    return base.filter((r) => matchesDeveloperRoleTrack(r, roleTrack)).slice(0, 18);
  }, [windowMode, todayLiveRecords, allLiveRecords, roleTrack]);

  return (
    <section
      aria-label="Real-time YouTube channel uploads"
      className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] overflow-visible"
    >
      <div className="px-3.5 py-2 border-b border-zinc-200 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#141417] flex flex-wrap items-center justify-between gap-2 rounded-t-lg">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" />
            <Radio size={13} className="text-[#10B981]" />
            <span>Live from YouTube</span>
          </span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setWindowMode('today')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                windowMode === 'today'
                  ? 'bg-[#10B981] text-white border-[#10B981]'
                  : 'bg-white dark:bg-[#18181C] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-[#10B981]/50'
              }`}
            >
              Today (&lt;24h): {todayLiveRecords.length}
            </button>
            <button
              type="button"
              onClick={() => setWindowMode('all-live')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                windowMode === 'all-live'
                  ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                  : 'bg-white dark:bg-[#18181C] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
              }`}
            >
              Latest Synced: {allLiveRecords.length}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Compact Feed Filter & Sync Popover (declutters Strict Tech Only + Sync status) */}
          <div className="relative" ref={controlsRef}>
            <button
              type="button"
              onClick={() => setControlsOpen((v) => !v)}
              aria-expanded={controlsOpen}
              aria-haspopup="dialog"
              className={`px-2.5 py-1 rounded-md border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                controlsOpen || strictTechOnly
                  ? 'bg-[#0D99FF]/10 text-[#0D99FF] border-[#0D99FF]/30'
                  : 'bg-white dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
              }`}
              title="Feed filters and channel sync controls"
            >
              <SlidersHorizontal size={11} className={isSyncingLiveChannels ? 'animate-spin' : ''} />
              <span>Feed Controls</span>
              {strictTechOnly && <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />}
              <ChevronDown size={11} />
            </button>

            {controlsOpen && (
              <div
                role="dialog"
                aria-label="Live feed filters and sync controls"
                className="absolute right-0 mt-1.5 w-64 rounded-lg border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-[#18181C] shadow-sm p-3 z-40 space-y-2.5"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">Stream Filters &amp; Sync</span>
                  {lastLiveSyncAt && (
                    <span className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                      Synced {formatRelativeUploadAge(lastLiveSyncAt)}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const next = !strictTechOnly;
                    setStrictTechOnly(next);
                    updateUserPreferences({ strictTechOnly: next });
                  }}
                  aria-pressed={strictTechOnly}
                  className="w-full px-2.5 py-2 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] hover:border-[#0D99FF]/50 text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Strict Tech Only
                    </div>
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                      Filter out non-coding streams, vlogs &amp; fluff
                    </div>
                  </div>
                  <span
                    className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                      strictTechOnly
                        ? 'bg-[#0D99FF] border-[#0D99FF] text-white'
                        : 'border-zinc-300 dark:border-white/20 bg-white dark:bg-[#202026]'
                    }`}
                  >
                    {strictTechOnly && <Check size={10} />}
                  </span>
                </button>

                {onRefreshLiveChannels && (
                  <button
                    type="button"
                    onClick={() => {
                      onRefreshLiveChannels();
                      setControlsOpen(false);
                    }}
                    disabled={isSyncingLiveChannels}
                    className="w-full px-2.5 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] disabled:opacity-60 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw size={12} className={isSyncingLiveChannels ? 'animate-spin' : ''} />
                    <span>
                      {isSyncingLiveChannels
                        ? `Syncing ${channelsTrackedCount}+ Channels...`
                        : `Sync ${channelsTrackedCount}+ Channels Now`}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="p-1 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 cursor-pointer"
            title={expanded ? 'Collapse live feed' : 'Expand live feed'}
          >
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-3 space-y-2.5">
          {/* Role Track Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {DEVELOPER_ROLE_TRACKS.map((track) => {
              const active = roleTrack === track.id;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => setRoleTrack(track.id)}
                  title={track.description}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                      : 'bg-zinc-50 dark:bg-[#141417] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
                  }`}
                >
                  {track.label}
                </button>
              );
            })}
          </div>

          {displayedVideos.length === 0 ? (
            <div className="py-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
              {isSyncingLiveChannels
                ? `Fetching real-time uploads across ${channelsTrackedCount}+ YouTube channels...`
                : 'No real-time uploads matched this role filter yet. Open Feed Controls to sync or switch to Latest Synced.'}
            </div>
          ) : (
            <div className="flex items-stretch gap-3 overflow-x-auto pb-1 scrollbar-thin">
              {displayedVideos.map((vid) => (
                <div
                  key={`live-shelf-${vid.videoId}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => onPlayInModal?.(vid)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onPlayInModal?.(vid);
                    }
                  }}
                  className="w-56 shrink-0 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] hover:border-[#0D99FF]/60 p-2 cursor-pointer transition-colors group flex flex-col justify-between"
                >
                  <div>
                    <div className="relative w-full aspect-video rounded-md bg-zinc-950 overflow-hidden mb-2">
                      <img
                        src={getVideoThumbnail(vid)}
                        alt={vid.title}
                        loading="lazy"
                        onError={(e) => handleThumbnailError(e, vid.videoId)}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                        <div className="w-8 h-8 rounded-full bg-[#0D99FF] text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <Play size={13} fill="white" className="ml-0.5" />
                        </div>
                      </div>
                      {vid.duration && vid.duration > 0 ? (
                        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-zinc-950/90 border border-white/15 text-[10px] font-mono text-white inline-flex items-center gap-1">
                          <Clock size={9} />
                          {formatDuration(vid.duration)}
                        </span>
                      ) : null}
                    </div>
                    <h4
                      className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[#0D99FF] line-clamp-2 min-h-[2.25rem] leading-snug"
                      title={vid.title}
                    >
                      {vid.title}
                    </h4>
                  </div>

                  <div className="mt-2 pt-1.5 border-t border-zinc-200/70 dark:border-white/[0.06] flex items-center justify-between gap-2 text-[10px] text-zinc-500 dark:text-zinc-400">
                    <span className="truncate max-w-[115px] font-medium">{vid.channel}</span>
                    <span className="inline-flex items-center gap-1 text-[#10B981] font-medium shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                      {formatRelativeUploadAge(vid.timestamp)}
                    </span>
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

export default LiveTodayFeedShelf;
