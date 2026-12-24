import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import { TabId, ThemeMode, ContentRecord, BlockRule, DashboardStats } from './types';
import { generateMockRecords, computeStats, shouldBlock } from './store';
import { THEMES } from './themeConfig';
import { Sidebar } from './components/Sidebar';
import { ChannelHub } from './components/ChannelHub';
import { ThemeSelector } from './components/ThemeSelector';
import { NotificationCenter } from './components/NotificationCenter';
import { GlobalSearch } from './components/GlobalSearch';
import { ErrorBoundary } from './components/ErrorBoundary';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { importPortableSyncToken } from './utils/cloudSync';

// Route & modal code splitting: cuts initial bundle size significantly for faster web & APK loads
const Dashboard = lazy(() => import('./components/Dashboard').then((m) => ({ default: m.Dashboard })));
const Settings = lazy(() => import('./components/Settings').then((m) => ({ default: m.Settings })));
const LandingHero = lazy(() => import('./components/LandingHero').then((m) => ({ default: m.LandingHero })));
const ContentBrowser = lazy(() => import('./components/ContentBrowser').then((m) => ({ default: m.ContentBrowser })));
const AIRecommendations = lazy(() => import('./components/AIRecommendations').then((m) => ({ default: m.AIRecommendations })));
const RoadmapBuilder = lazy(() => import('./components/RoadmapBuilder').then((m) => ({ default: m.RoadmapBuilder })));
const FlashcardsView = lazy(() => import('./components/FlashcardsView').then((m) => ({ default: m.FlashcardsView })));
const CommunityFeedView = lazy(() => import('./components/CommunityFeedView').then((m) => ({ default: m.CommunityFeedView })));
const PasteLinkModal = lazy(() => import('./components/PasteLinkModal').then((m) => ({ default: m.PasteLinkModal })));
const LiveSyncModal = lazy(() => import('./components/LiveSyncModal').then((m) => ({ default: m.LiveSyncModal })));

function PageLoader() {
  return (
    <div className="flex items-center justify-center py-20 text-xs text-zinc-500 dark:text-zinc-400 gap-2.5">
      <div className="w-4 h-4 border-2 border-[#0D99FF] border-t-transparent rounded-full animate-spin" />
      <span>Loading view...</span>
    </div>
  );
}
import {
  extractYouTubeVideoId,
  extractYouTubeStartTime,
  fetchYouTubeOEmbed,
  isYouTubePremiumOrMusicUrl,
} from './universalYouTubeSearch';
import { getStoredCustomVideos, CUSTOM_VIDEOS_UPDATED_EVENT } from './utils/customVideoStorage';
import { useLiveSync } from './utils/liveSync';
import { useLiveChannelWatcher, getCachedLiveChannelUploads } from './utils/liveChannelWatcher';
import { Menu, RotateCcw, Sun, Moon, Tv, Map, Search, Sparkles, Link2, Radio, Brain, Users } from 'lucide-react';

const VALID_TAB_IDS: ReadonlySet<TabId> = new Set<TabId>([
  'channels',
  'community',
  'roadmaps',
  'flashcards',
  'browser',
  'recommendations',
  'dashboard',
  'settings',
  'landing',
]);

export function resolveShortcutTabParam(rawTab: string | null): TabId | null {
  if (!rawTab) return null;
  const normalized = rawTab.trim().toLowerCase();
  if (!normalized) return null;
  if (normalized === 'study') return 'roadmaps';
  return VALID_TAB_IDS.has(normalized as TabId) ? (normalized as TabId) : null;
}

const mobileBottomNavItems: { id: TabId; label: string; icon: React.ReactNode }[] = [
  { id: 'channels', label: 'Studios', icon: <Tv size={16} strokeWidth={1.75} /> },
  { id: 'community', label: 'Community', icon: <Users size={16} strokeWidth={1.75} /> },
  { id: 'roadmaps', label: 'Roadmaps', icon: <Map size={16} strokeWidth={1.75} /> },
  { id: 'flashcards', label: 'Cards', icon: <Brain size={16} strokeWidth={1.75} /> },
  { id: 'recommendations', label: 'AI Curate', icon: <Sparkles size={16} strokeWidth={1.75} /> },
  { id: 'browser', label: 'Browse', icon: <Search size={16} strokeWidth={1.75} /> },
];

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('app-theme') as ThemeMode;
    return saved && THEMES[saved] ? saved : 'dark';
  });
  const [activeTab, setActiveTab] = useState<TabId>('channels');
  const [records, setRecords] = useState<ContentRecord[]>([]);
  const [rules, setRules] = useState<BlockRule[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeModalVideo, setActiveModalVideo] = useState<ContentRecord | null>(null);
  const [isPasteModalOpen, setIsPasteModalOpen] = useState(false);
  const [isLiveSyncModalOpen, setIsLiveSyncModalOpen] = useState(false);
  const [focusedCreator, setFocusedCreator] = useState<string | null>(null);
  const [studioHandle, setStudioHandle] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const match = window.location.pathname.match(/^\/studio\/([^/?#]+)/i);
    return match ? decodeURIComponent(match[1]) : null;
  });

  const navigateStudio = useCallback((handleOrSlug: string | null) => {
    if (typeof window === 'undefined') return;
    if (handleOrSlug && handleOrSlug.trim()) {
      const clean = handleOrSlug.trim();
      const targetPath = `/studio/${encodeURIComponent(clean).replace(/%40/g, '@')}`;
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ studioHandle: clean }, '', targetPath + window.location.search);
      }
      setStudioHandle(clean);
      setActiveTab('channels');
    } else {
      if (window.location.pathname.startsWith('/studio/')) {
        window.history.pushState({ studioHandle: null }, '', '/' + window.location.search);
      }
      setStudioHandle(null);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const match = window.location.pathname.match(/^\/studio\/([^/?#]+)/i);
      if (match) {
        setStudioHandle(decodeURIComponent(match[1]));
        setActiveTab('channels');
      } else {
        setStudioHandle(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const liveSync = useLiveSync();
  const [deletedVideoIds, setDeletedVideoIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('deleted-video-ids');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const handleDeleteRecord = useCallback((id: string) => {
    setDeletedVideoIds((prev) => {
      const updated = prev.includes(id) ? prev : [...prev, id];
      try {
        localStorage.setItem('deleted-video-ids', JSON.stringify(updated));
      } catch (e) {
        console.warn('Could not save deleted ids', e);
      }
      return updated;
    });
    setRecords((prev) => prev.filter((r) => r.id !== id && r.videoId !== id));
  }, []);

  const handleRestoreRecord = useCallback((id: string) => {
    if (id === '__all__') {
      try {
        localStorage.removeItem('deleted-video-ids');
      } catch (e) {
        console.warn(e);
      }
      setDeletedVideoIds([]);
      setRecords(generateMockRecords(35));
      return;
    }
    setDeletedVideoIds((prev) => {
      const updated = prev.filter((x) => x !== id);
      try {
        localStorage.setItem('deleted-video-ids', JSON.stringify(updated));
      } catch (e) {
        console.warn('Could not restore id', e);
      }
      return updated;
    });
  }, []);

  const loadAllCatalogRecords = useCallback(() => {
    try {
      localStorage.removeItem('deleted-video-ids');
    } catch (e) {
      console.warn(e);
    }
    setDeletedVideoIds([]);

    const catalog = generateMockRecords(35);
    const custom = getStoredCustomVideos();
    const cachedLive = getCachedLiveChannelUploads();
    const customIds = new Set(custom.map((c) => c.videoId));
    const uniqueLive = cachedLive.filter((l) => !customIds.has(l.videoId));
    const seenIds = new Set([...customIds, ...uniqueLive.map((l) => l.videoId)]);
    const combined = [...custom, ...uniqueLive, ...catalog.filter((c) => !seenIds.has(c.videoId))];
    setRecords(combined);

    fetch('/api/apify/items')
      .then((res) => res.json())
      .then((data) => {
        if (data && data.items && data.items.length > 0) {
          setRecords((prev) => {
            const existing = new Set(prev.map((r) => r.videoId));
            const newItems = data.items.filter((it: ContentRecord) => !existing.has(it.videoId));
            return [...newItems, ...prev];
          });
        }
      })
      .catch((err) => console.warn('Could not load Apify items:', err));
  }, []);

  useEffect(() => {
    loadAllCatalogRecords();
  }, [loadAllCatalogRecords]);

  const handleMergeLiveUploads = useCallback((uploads: ContentRecord[]) => {
    if (!uploads || uploads.length === 0) return;
    setRecords((prev) => {
      const uploadIds = new Set(uploads.map((u) => u.videoId));
      const rest = prev.filter((r) => !uploadIds.has(r.videoId));
      return [...uploads, ...rest];
    });
  }, []);

  const liveChannelSync = useLiveChannelWatcher(handleMergeLiveUploads);

  // Synchronize when custom videos are added or removed anywhere in the app
  useEffect(() => {
    const handleCustomVideosUpdated = () => {
      const custom = getStoredCustomVideos();
      setRecords((prev) => {
        const customIds = new Set(custom.map((c) => c.videoId));
        const filteredPrev = prev.filter((r) => !customIds.has(r.videoId));
        return [...custom, ...filteredPrev];
      });
    };
    window.addEventListener(CUSTOM_VIDEOS_UPDATED_EVENT, handleCustomVideosUpdated);
    return () => window.removeEventListener(CUSTOM_VIDEOS_UPDATED_EVENT, handleCustomVideosUpdated);
  }, []);

  // Auto-merge ?profileSync= cross-device token, ?room= / devtube://room/<id> Co-Watch deep link & devtube://watch
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('room') || window.location.pathname.startsWith('/room/')) {
      setActiveTab('community');
    }
    const syncToken = params.get('profileSync');
    if (syncToken) {
      try {
        importPortableSyncToken(syncToken);
        const u = new URL(window.location.href);
        u.searchParams.delete('profileSync');
        window.history.replaceState({}, '', u.pathname + (u.search || ''));
        loadAllCatalogRecords();
      } catch {}
    }

    const onNativeDeepLink = (evt: Event) => {
      const detail = (evt as CustomEvent<{ url?: string; roomId?: string; videoId?: string; t?: number }>).detail;
      if (!detail) return;
      if (detail.roomId) {
        setActiveTab('community');
      } else if (detail.videoId) {
        const match = records.find((r) => r.videoId === detail.videoId);
        if (match) {
          setActiveModalVideo(
            typeof detail.t === 'number' ? { ...match, startTime: detail.t } : match
          );
        }
      }
    };
    window.addEventListener('devtube-native-deeplink', onNativeDeepLink);
    return () => window.removeEventListener('devtube-native-deeplink', onNativeDeepLink);
  }, [loadAllCatalogRecords, records]);

  const shortcutParamsHandledRef = useRef(false);

  // One-shot mount handling for PWA shortcut query params (?tab= and ?action=paste)
  useEffect(() => {
    if (typeof window === 'undefined' || shortcutParamsHandledRef.current) return;
    shortcutParamsHandledRef.current = true;
    const url = new URL(window.location.href);
    const rawTab = url.searchParams.get('tab');
    const rawAction = url.searchParams.get('action');
    let modified = false;

    if (rawTab !== null) {
      const resolvedTab = resolveShortcutTabParam(rawTab);
      if (resolvedTab) {
        setActiveTab(resolvedTab);
        if (resolvedTab !== 'channels') {
          setStudioHandle(null);
        }
      }
      url.searchParams.delete('tab');
      modified = true;
    }

    if (rawAction !== null) {
      if (rawAction.trim().toLowerCase() === 'paste') {
        setIsPasteModalOpen(true);
      }
      url.searchParams.delete('action');
      modified = true;
    }

    if (modified) {
      const remaining = url.searchParams.toString();
      const nextUrl = url.pathname + (remaining ? `?${remaining}` : '') + url.hash;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  const deepLinkHandledRef = useRef(false);

  // Universal YouTube URL Interceptor & Deep Linking (?v=VIDEO_ID or ?url=URL)
  useEffect(() => {
    if (typeof window === 'undefined' || deepLinkHandledRef.current || records.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const targetQuery =
      params.get('v') ||
      params.get('url') ||
      params.get('video') ||
      params.get('play') ||
      (window.location.pathname.startsWith('/watch') ? params.get('v') : null);

    if (!targetQuery) {
      deepLinkHandledRef.current = true;
      return;
    }

    const extractedId = extractYouTubeVideoId(targetQuery);
    if (!extractedId) {
      deepLinkHandledRef.current = true;
      return;
    }

    deepLinkHandledRef.current = true;

    // Check if it's already in loaded catalog
    const resolvedStartTime =
      extractYouTubeStartTime(targetQuery) ??
      extractYouTubeStartTime(window.location.search) ??
      undefined;
    const existing = records.find((r) => r.videoId === extractedId);
    if (existing) {
      setActiveModalVideo(
        resolvedStartTime !== undefined ? { ...existing, startTime: resolvedStartTime } : existing
      );
      return;
    }

    // Direct Universal Stream record
    const universalRecord: ContentRecord = {
      id: `redirect-${extractedId}-${Date.now()}`,
      videoId: extractedId,
      title: `YouTube Video (${extractedId})`,
      channel: 'YouTube Creator',
      domain: 'AI & Machine Learning',
      category: 'Direct URL Stream',
      subcategoryId: 1,
      duration: 0,
      timestamp: Date.now(),
      source: 'search',
      startTime: resolvedStartTime,
      isPremiumLink: isYouTubePremiumOrMusicUrl(targetQuery),
      thumbnailUrl: `https://i.ytimg.com/vi/${extractedId}/mqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${extractedId}`,
    };
    setActiveModalVideo(universalRecord);

    fetchYouTubeOEmbed(extractedId)
      .then((meta) => {
        if (meta) {
          setActiveModalVideo((prev) =>
            prev && prev.videoId === extractedId
              ? { ...prev, title: meta.title, channel: meta.author }
              : prev
          );
        }
      })
      .catch(() => {});
  }, [records]);

  // Sync active modal video to browser URL query parameter without full-page reload
  useEffect(() => {
    if (typeof window === 'undefined' || !deepLinkHandledRef.current) return;
    const url = new URL(window.location.href);
    if (activeModalVideo) {
      url.searchParams.set('v', activeModalVideo.videoId);
      if (typeof activeModalVideo.startTime === 'number' && activeModalVideo.startTime > 0) {
        url.searchParams.set('t', String(Math.floor(activeModalVideo.startTime)));
      } else {
        url.searchParams.delete('t');
      }
      window.history.replaceState({}, '', url.toString());
    } else if (url.searchParams.has('v') || url.searchParams.has('url') || url.searchParams.has('t')) {
      url.searchParams.delete('v');
      url.searchParams.delete('t');
      url.searchParams.delete('url');
      url.searchParams.delete('video');
      url.searchParams.delete('play');
      const cleanPath = url.pathname + (url.search ? url.search : '');
      window.history.replaceState({}, '', cleanPath);
    }
  }, [activeModalVideo, records.length]);

  useEffect(() => {
    if (records.length > 0) {
      setStats(computeStats(records, rules));
    }
  }, [records, rules]);

  useEffect(() => {
    localStorage.setItem('app-theme', theme);
    const isLight = theme === 'light';
    document.documentElement.classList.remove('light', 'dark');
    document.documentElement.classList.add(isLight ? 'light' : 'dark');
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const toggleTheme = useCallback((newTheme?: ThemeMode) => {
    if (newTheme) {
      setTheme(newTheme);
    } else {
      setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
    }
  }, []);

  const addRule = useCallback((rule: Omit<BlockRule, 'id' | 'createdAt'>) => {
    const newRule: BlockRule = {
      ...rule,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    };
    setRules((prev) => [...prev, newRule]);
  }, []);

  const deleteRule = useCallback((id: string) => {
    setRules((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const clearAll = useCallback(() => {
    setRecords([]);
    setRules([]);
    setStats(null);
  }, []);

  const addMockRecords = useCallback(() => {
    const newRecords = generateMockRecords(20);
    setRecords((prev) => [...newRecords, ...prev]);
  }, []);

  const deletedSet = useMemo(() => new Set(deletedVideoIds), [deletedVideoIds]);
  const filteredRecords = records.filter(
    (r) => !shouldBlock(r, rules) && !deletedSet.has(r.id) && !deletedSet.has(r.videoId)
  );

  const renderContent = () => {
    switch (activeTab) {
      case 'channels':
        return (
          <ChannelHub
            records={filteredRecords}
            onPlayInModal={(rec) => setActiveModalVideo(rec)}
            focusedCreator={focusedCreator}
            onClearFocusedCreator={() => setFocusedCreator(null)}
            studioHandle={studioHandle}
            onNavigateStudio={navigateStudio}
            onDeleteRecord={handleDeleteRecord}
            onRestoreRecord={handleRestoreRecord}
            onReloadCatalog={loadAllCatalogRecords}
            onOpenFlashcards={() => setActiveTab('flashcards')}
            isSyncingLiveChannels={liveChannelSync.isSyncingLiveChannels}
            channelsTrackedCount={liveChannelSync.channelsTrackedCount}
            lastLiveSyncAt={liveChannelSync.lastLiveSyncAt}
            onRefreshLiveChannels={liveChannelSync.refreshLiveChannels}
          />
        );
      case 'landing':
        return <LandingHero onGetStarted={() => setActiveTab('dashboard')} />;
      case 'community':
        return (
          <CommunityFeedView
            records={filteredRecords}
            onPlayInModal={(rec) => setActiveModalVideo(rec)}
          />
        );
      case 'roadmaps':
        return (
          <RoadmapBuilder
            records={filteredRecords}
            onPlayInModal={(rec) => setActiveModalVideo(rec)}
          />
        );
      case 'flashcards':
        return (
          <FlashcardsView
            records={filteredRecords}
            onPlayInModal={(rec) => setActiveModalVideo(rec)}
          />
        );
      case 'browser':
        return (
          <ContentBrowser
            records={filteredRecords}
            onPlayInModal={(rec) => setActiveModalVideo(rec)}
            onDeleteRecord={handleDeleteRecord}
            onRestoreRecord={handleRestoreRecord}
            isSyncingLiveChannels={liveChannelSync.isSyncingLiveChannels}
            liveUploadsCount={liveChannelSync.liveUploadsCount}
            channelsTrackedCount={liveChannelSync.channelsTrackedCount}
            lastLiveSyncAt={liveChannelSync.lastLiveSyncAt}
            onRefreshLiveChannels={liveChannelSync.refreshLiveChannels}
          />
        );
      case 'recommendations':
        return (
          <AIRecommendations
            stats={stats}
            records={filteredRecords}
            rules={rules}
            theme={theme}
            onSelectTheme={setTheme}
            onPlayInModal={(rec) => setActiveModalVideo(rec)}
          />
        );
      case 'dashboard':
        return (
          <Dashboard
            stats={stats}
            onSimulate={addMockRecords}
            onPlayInModal={(rec) => setActiveModalVideo(rec)}
          />
        );
      case 'settings':
        return <Settings onClear={clearAll} theme={theme} onToggleTheme={(t) => t ? setTheme(t) : toggleTheme()} />;
      default:
        return null;
    }
  };

  const currentThemeDef = THEMES[theme] || THEMES.dark;

  return (
    <ErrorBoundary>
      <div className={`min-h-screen transition-colors duration-300 ${currentThemeDef.bgClass} ${currentThemeDef.textClass}`}>
      {activeTab === 'landing' ? (
        <div className="relative">
          <header className={`fixed top-0 left-0 right-0 z-50 border-b ${currentThemeDef.headerBgClass}`}>
            <div className="max-w-7xl mx-auto px-4 sm:px-6 h-12 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-6 h-6 rounded-md bg-[#0D99FF] flex items-center justify-center">
                  <span className="text-white text-xs font-semibold">D</span>
                </div>
                <span className="font-semibold text-sm tracking-tight">DevTube</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => toggleTheme()}
                  className="p-1.5 rounded-md border border-zinc-200 dark:border-white/[0.08] hover:bg-zinc-100 dark:hover:bg-[#202026] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
                >
                  {theme !== 'light' ? <Sun size={15} strokeWidth={1.75} /> : <Moon size={15} strokeWidth={1.75} />}
                </button>
                <button
                  onClick={() => setActiveTab('dashboard')}
                  className="px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
                >
                  Open Dashboard
                </button>
              </div>
            </div>
          </header>
          {renderContent()}
        </div>
      ) : (
        <div className="flex h-screen overflow-hidden">
          {/* Mobile overlay */}
          {sidebarOpen && (
            <div
              className="fixed inset-0 bg-black/50 z-40 md:hidden"
              onClick={() => setSidebarOpen(false)}
            />
          )}

          {/* Sidebar: persistent rail on tablet & desktop (md+), slide-over drawer on mobile only */}
          <div className={`fixed md:static inset-y-0 left-0 z-50 transform transition-transform duration-200 md:transform-none ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}>
              <Sidebar
              activeTab={activeTab}
              onTabChange={(tab: TabId) => {
                setActiveTab(tab);
                if (tab !== 'channels') {
                  navigateStudio(null);
                } else if (studioHandle) {
                  navigateStudio(null);
                }
                setSidebarOpen(false);
              }}
              theme={theme}
            />
          </div>

          {/* Main content */}
          <div className="flex-1 flex flex-col overflow-hidden">
            <header className={`relative z-[100] h-12 shrink-0 border-b flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-5 lg:px-6 ${currentThemeDef.headerBgClass}`}>
              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                <button
                  onClick={() => setSidebarOpen(true)}
                  className="md:hidden p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-[#202026] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
                  aria-label="Open navigation menu"
                >
                  <Menu size={18} strokeWidth={1.75} />
                </button>
                <h1 className="text-[13px] font-semibold hidden md:block tracking-tight">
                  {activeTab === 'channels'
                    ? 'Channels & Studios'
                    : activeTab === 'community'
                    ? 'Community & Study Rooms'
                    : activeTab === 'roadmaps'
                    ? 'Curriculum Roadmaps'
                    : activeTab === 'flashcards'
                    ? 'Flashcards & Readiness'
                    : activeTab === 'browser'
                    ? 'Content Browser'
                    : activeTab === 'recommendations'
                    ? 'AI Curations'
                    : activeTab === 'dashboard'
                    ? 'Dashboard & Stats'
                    : activeTab === 'settings'
                    ? 'Settings'
                    : activeTab}
                </h1>
              </div>

              {/* Real-time Global Search */}
              <div className="flex-1 min-w-0 max-w-xl mx-1 sm:mx-3">
                <GlobalSearch
                  records={records}
                  onPlayInModal={(rec) => setActiveModalVideo(rec)}
                  onOpenCreator={(creatorName) => {
                    setFocusedCreator(creatorName);
                    navigateStudio(creatorName);
                  }}
                />
              </div>

              {/* Right Action Bar */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Dedicated Universal YouTube / Premium Link Button */}
                <button
                  onClick={() => setIsPasteModalOpen(true)}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
                  title="Paste any YouTube or YouTube Premium video link to stream ad-free on website"
                >
                  <Link2 size={13} strokeWidth={1.75} className="shrink-0" />
                  <span className="hidden sm:inline">Paste Link</span>
                </button>

                {/* Live Sync & Cloudflare / APK Reload Pill */}
                <button
                  onClick={() => setIsLiveSyncModalOpen(true)}
                  className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#18181C] hover:bg-zinc-100 dark:hover:bg-[#202026] text-zinc-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
                  title="Real-time APK & Cloudflare live reload settings"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      liveSync.isConnected ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
                    }`}
                  />
                  <Radio size={12} strokeWidth={1.75} className="shrink-0 hidden sm:inline text-zinc-500 dark:text-zinc-400" />
                  <span className="hidden md:inline">Live Sync</span>
                </button>

                <button
                  onClick={loadAllCatalogRecords}
                  className="hidden sm:flex text-xs px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-white/[0.08] hover:bg-zinc-100 dark:hover:bg-[#202026] text-zinc-700 dark:text-zinc-300 transition-colors font-medium items-center gap-1.5 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
                  title="Sync and reload catalog"
                >
                  <RotateCcw size={13} strokeWidth={1.75} className="text-zinc-500 dark:text-zinc-400" />
                  <span className="hidden lg:inline">Sync</span>
                </button>
                <NotificationCenter />
                <ThemeSelector currentTheme={theme} onSelectTheme={setTheme} />
              </div>
            </header>
            <main className="relative z-10 isolate flex-1 overflow-y-auto p-3 sm:p-5 lg:p-6 pb-20 md:pb-6">
              <Suspense fallback={<PageLoader />}>
                {renderContent()}
              </Suspense>
            </main>

            {/* Mobile-only Bottom Navigation Bar (hidden on tablet/desktop rail viewports md+) */}
            <nav
              aria-label="Mobile quick navigation"
              className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white dark:bg-[#141417] border-t border-zinc-200 dark:border-white/[0.08] px-1 flex items-center justify-around"
            >
              {mobileBottomNavItems.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setSidebarOpen(false);
                    }}
                    className={`flex flex-col items-center justify-center flex-1 h-full py-1 text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF] ${
                      isActive
                        ? 'text-[#0D99FF] font-semibold'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 font-medium'
                    }`}
                  >
                    <div className={`px-2 py-0.5 rounded-md ${isActive ? 'bg-[#0D99FF]/10' : ''}`}>
                      {item.icon}
                    </div>
                    <span className="text-[10px] mt-0.5 tracking-tight truncate max-w-[64px]">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Embedded Real-time Video Player Modal with Related Videos shelf */}
      {activeModalVideo && (
        <VideoPlayerModal
          record={activeModalVideo}
          onClose={() => setActiveModalVideo(null)}
          allRecords={filteredRecords}
          onSelectVideo={(rec) => setActiveModalVideo(rec)}
        />
      )}

      {/* Universal YouTube & YouTube Premium Link Paster Modal */}
      {isPasteModalOpen && (
        <Suspense fallback={null}>
          <PasteLinkModal
            isOpen={isPasteModalOpen}
            onClose={() => setIsPasteModalOpen(false)}
            onPlayInModal={(rec) => setActiveModalVideo(rec)}
            onVideoAdded={(rec) => {
              setRecords((prev) => [rec, ...prev.filter((r) => r.videoId !== rec.videoId)]);
            }}
          />
        </Suspense>
      )}

      {/* Real-Time APK & Cloudflare Live Sync Control Modal */}
      {isLiveSyncModalOpen && (
        <Suspense fallback={null}>
          <LiveSyncModal
            isOpen={isLiveSyncModalOpen}
            onClose={() => setIsLiveSyncModalOpen(false)}
            isConnected={liveSync.isConnected}
            autoReload={liveSync.autoReload}
            onToggleAutoReload={liveSync.toggleAutoReload}
            savedLiveUrl={liveSync.savedLiveUrl}
            onSaveLiveUrl={liveSync.updateSavedLiveUrl}
            cloudflareStatus={liveSync.cloudflareStatus}
            isReloadingCloudflare={liveSync.isReloadingCloudflare}
            onTriggerGlobalReload={liveSync.triggerGlobalReload}
            onTriggerCloudflareReload={liveSync.triggerCloudflareReload}
            onCheckUpdates={liveSync.checkForUpdates}
            buildId={liveSync.buildId}
            isNativeApk={liveSync.isNativeApk}
            isCloudflare={liveSync.isCloudflare}
            apiEvents={liveSync.apiEvents}
            onRefreshApiEvents={liveSync.refreshApiEvents}
            transportMode={liveSync.transportMode}
            mobileAlertsEnabled={liveSync.mobileAlertsEnabled}
            onToggleMobileAlerts={liveSync.toggleMobileAlerts}
          />
        </Suspense>
      )}

      {/* Bottom-Right Release / Sync Toast with 5s auto-dismiss & permanent build ignore */}
      {liveSync.updateBanner && (
        <div className="fixed bottom-16 right-4 lg:bottom-5 z-[100001] max-w-sm px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-white/[0.12] text-zinc-900 dark:text-zinc-100 text-xs shadow-md flex items-center gap-2.5">
          <RotateCcw size={13} strokeWidth={1.75} className="text-[#0D99FF] shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-medium truncate">{liveSync.updateBanner}</p>
            <button
              type="button"
              onClick={() => liveSync.dismissUpdateBanner(true)}
              className="text-[10px] text-zinc-500 dark:text-zinc-400 hover:text-[#0D99FF] underline cursor-pointer mt-0.5"
            >
              Don&apos;t show again for this build
            </button>
          </div>
          <button
            type="button"
            onClick={() => liveSync.dismissUpdateBanner(false)}
            className="text-zinc-400 hover:text-zinc-700 dark:hover:text-white p-1 cursor-pointer shrink-0"
            aria-label="Dismiss notification"
          >
            ✕
          </button>
        </div>
      )}
      </div>
    </ErrorBoundary>
  );
}
