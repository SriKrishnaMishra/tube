import { useMemo, useState, useEffect } from 'react';
import { Play, Radio, RotateCcw, Clock, ChevronDown, ChevronUp } from 'lucide-react';
import { ContentRecord } from '../types';
import {
  DEVELOPER_ROLE_TRACKS,
  DeveloperRoleTrack,
  formatRelativeUploadAge,
  isCasualLivestream,
  isLiveYouTubeUpload,
  isShortVideo,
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

  useEffect(() => {
    const syncPrefs = (evt?: Event) => {
      const detail = (evt as CustomEvent<UserPreferences> | undefined)?.detail;
      setStrictTechOnly(detail?.strictTechOnly ?? getUserPreferences().strictTechOnly);
    };
    window.addEventListener(USER_PREFS_UPDATED_EVENT, syncPrefs);
    return () => window.removeEventListener(USER_PREFS_UPDATED_EVENT, syncPrefs);
  }, []);

  const { allLiveRecords, todayLiveRecords } = useMemo(() => {
    const nowMs = Date.now();
    const seen = new Set<string>();
    const live: ContentRecord[] = [];
    for (const r of records) {
      if (!r?.videoId || seen.has(r.videoId)) continue;
      if (!isLiveYouTubeUpload(r)) continue;
      if (!isDeveloperContent(r.title, r.channel, r.tags)) continue;
      // Exclude <=60s vertical Shorts from 16:9 Live row (routed to [Shorts])
      if (isShortVideo(r)) continue;
      if (strictTechOnly && isCasualLivestream(r)) continue;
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
      className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] overflow-hidden"
    >
      <div className="px-3.5 py-2.5 border-b border-zinc-200 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#141417] flex flex-wrap items-center justify-between gap-2.5">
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

          {lastLiveSyncAt && (
            <span className="hidden md:inline-block text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
              Synced {formatRelativeUploadAge(lastLiveSyncAt)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              const next = !strictTechOnly;
              setStrictTechOnly(next);
              updateUserPreferences({ strictTechOnly: next });
            }}
            aria-pressed={strictTechOnly}
            className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
              strictTechOnly
                ? 'bg-[#0D99FF]/10 text-[#0D99FF] border-[#0D99FF]/30'
                : 'bg-white dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08]'
            }`}
            title="Hide casual livestreams and non-technical chat streams"
          >
            {strictTechOnly ? 'Strict Tech Only' : 'Show Streams'}
          </button>
          {onRefreshLiveChannels && (
            <button
              type="button"
              onClick={onRefreshLiveChannels}
              disabled={isSyncingLiveChannels}
              className="px-2.5 py-1 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#202026] hover:border-[#0D99FF]/50 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              title="Fetch latest uploads across all tracked developer channels right now"
            >
              <RotateCcw
                size={11}
                className={isSyncingLiveChannels ? 'animate-spin text-[#0D99FF]' : 'text-[#0D99FF]'}
              />
              <span>
                {isSyncingLiveChannels
                  ? `Syncing ${channelsTrackedCount}+ Channels...`
                  : `Sync ${channelsTrackedCount}+ Channels`}
              </span>
            </button>
          )}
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
                : 'No real-time uploads matched this role filter yet. Click Sync or switch to Latest Synced.'}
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
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#18181C]/90 border border-white/15 text-[9px] font-medium text-[#10B981] inline-flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                        {formatRelativeUploadAge(vid.timestamp)}
                      </span>
                      {vid.duration && vid.duration > 0 ? (
                        <span className="absolute bottom-1.5 right-1.5 px-1 py-0.5 rounded bg-black/80 text-[9px] font-mono text-white inline-flex items-center gap-0.5">
                          <Clock size={8} />
                          {formatDuration(vid.duration)}
                        </span>
                      ) : null}
                    </div>
                    <h4
                      className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[#0D99FF] line-clamp-2 leading-snug"
                      title={vid.title}
                    >
                      {vid.title}
                    </h4>
                  </div>

                  <div className="mt-2 pt-1.5 border-t border-zinc-200/70 dark:border-white/[0.06] flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
                    <span className="truncate max-w-[130px] font-medium">{vid.channel}</span>
                    <span className="text-[#0D99FF] font-medium inline-flex items-center gap-0.5">
                      <Play size={8} fill="currentColor" /> Play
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
