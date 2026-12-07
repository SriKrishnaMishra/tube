import { useState, useRef, useEffect, useMemo } from 'react';
import { Search, Play, ExternalLink, X, ShieldCheck, Globe, Sparkles, ListVideo } from 'lucide-react';
import { ContentRecord } from '../types';
import { RealtimeSearchEngine, SearchResult } from '../searchEngine';
import { extractYouTubeVideoId, fetchYouTubeOEmbed, searchUniversalYouTube } from '../universalYouTubeSearch';
import { formatDuration } from '../utils/watchHistory';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';

interface GlobalSearchProps {
  records: ContentRecord[];
  onPlayInModal?: (record: ContentRecord) => void;
  onOpenCreator?: (creatorName: string) => void;
}

const KNOWN_CREATOR_AVATARS: Record<string, string> = {
  'krish naik': 'https://yt3.googleusercontent.com/r0lRsN4EgVg_h9TfhKoK-oa9SGtmC4QxvwhEYFB4VWoRXtxsQoyhh2WvrRxpxciTYwh4D4_W=s900-c-k-c0x00ffffff-no-rj',
  'piyush garg': 'https://yt3.googleusercontent.com/3acddexuFlA5yKRS2--11NeqhCiik-0cntUPjk_QjlsA4ScmQUPWNmeBLweVUQjWXTCLT26lsw=s900-c-k-c0x00ffffff-no-rj',
  'fireship': 'https://yt3.googleusercontent.com/3fPNbkf_xPyCleq77ZhcxyeorY97NtMHVNUbaAON_RBDH9ydL4hJkjxC8x_4mpuopkB8oI7Ct6Y=s900-c-k-c0x00ffffff-no-rj',
  'bytebytego': 'https://yt3.googleusercontent.com/ZDRUyBUwc2WXZzvNKP9VS9myI6Mg2puQLaWyp4hibRu-owlsasZ3DVNGSQJwzO1IU-tqoMiGgdc=s900-c-k-c0x00ffffff-no-rj',
  'freecodecamp.org': 'https://yt3.googleusercontent.com/ytc/AIdro_lGRc-05M2OoE1ejQdxeFhyP7OkJg9h4Y-7CK_5je3QqFI=s900-c-k-c0x00ffffff-no-rj',
  'freecodecamp': 'https://yt3.googleusercontent.com/ytc/AIdro_lGRc-05M2OoE1ejQdxeFhyP7OkJg9h4Y-7CK_5je3QqFI=s900-c-k-c0x00ffffff-no-rj',
  'traversy media': 'https://yt3.googleusercontent.com/ytc/AIdro_mLysKc36lc_FVk2j777olWvLOjgDz6NCNGdiQBnAKRENM=s900-c-k-c0x00ffffff-no-rj',
  'andrej karpathy': 'https://yt3.googleusercontent.com/ytc/AIdro_nDvyq2NoPL626bk1IbxQ94SfQsD-B0qgZchghtQNkLWoEz=s900-c-k-c0x00ffffff-no-rj',
  'andrejkarpathy': 'https://yt3.googleusercontent.com/ytc/AIdro_nDvyq2NoPL626bk1IbxQ94SfQsD-B0qgZchghtQNkLWoEz=s900-c-k-c0x00ffffff-no-rj',
  'chaiaurcode': 'https://yt3.googleusercontent.com/6tLBV-DRVemxhmanuezR5HkHshX2g7Y46Rq8cysyO1V-nd2SaQ2Fi8cdgVM-n6v_8XZ5BEimxXI=s900-c-k-c0x00ffffff-no-rj',
  'chai aur code': 'https://yt3.googleusercontent.com/6tLBV-DRVemxhmanuezR5HkHshX2g7Y46Rq8cysyO1V-nd2SaQ2Fi8cdgVM-n6v_8XZ5BEimxXI=s900-c-k-c0x00ffffff-no-rj',
  'hitesh choudhary': 'https://yt3.googleusercontent.com/6tLBV-DRVemxhmanuezR5HkHshX2g7Y46Rq8cysyO1V-nd2SaQ2Fi8cdgVM-n6v_8XZ5BEimxXI=s900-c-k-c0x00ffffff-no-rj',
  'codewithharry': 'https://yt3.googleusercontent.com/ytc/AIdro_kX3sdbuu3KFmRPsmlu0R5Rx_BhpxwupjtvJmkEdNfla7w=s900-c-k-c0x00ffffff-no-rj',
  'neetcode': 'https://yt3.googleusercontent.com/25g11wkEmSb_ZTC6M5-uMklwAHmFa9rfZN7TzS9WLsfPgXFHoLaegwKwBqqah7pPhQhSafMx=s900-c-k-c0x00ffffff-no-rj',
};

export function GlobalSearch({ records, onPlayInModal, onOpenCreator }: GlobalSearchProps) {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [fetchedMeta, setFetchedMeta] = useState<{ title: string; author: string } | null>(null);
  const [liveResults, setLiveResults] = useState<ContentRecord[]>([]);
  const [isSearchingLive, setIsSearchingLive] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Initialize and memoize high-speed in-memory search engine
  const searchEngine = useMemo(() => {
    return new RealtimeSearchEngine(records);
  }, [records]);

  // Check if query is or contains a YouTube URL or direct 11-char ID
  const directVideoId = useMemo(() => {
    return extractYouTubeVideoId(query);
  }, [query]);

  // Clear live results when query changes
  useEffect(() => {
    setLiveResults([]);
  }, [query]);

  // Fetch oEmbed title if direct video ID is pasted
  useEffect(() => {
    if (!directVideoId) {
      setFetchedMeta(null);
      return;
    }

    let isMounted = true;
    fetchYouTubeOEmbed(directVideoId).then((meta) => {
      if (isMounted && meta) {
        setFetchedMeta(meta);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [directVideoId]);

  // Real-time instant search matches with direct link prioritization
  const results = useMemo(() => {
    const rawMatches = searchEngine.search(query, 8);

    if (!directVideoId) {
      return rawMatches;
    }

    // Direct YouTube video matched or pasted
    const knownMatch = records.find((r) => r.videoId === directVideoId);

    const directRecord: ContentRecord = {
      id: knownMatch?.id || `direct-${directVideoId}`,
      videoId: directVideoId,
      url: `https://www.youtube.com/watch?v=${directVideoId}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${directVideoId}/hqdefault.jpg`,
      title:
        fetchedMeta?.title ||
        knownMatch?.title ||
        (directVideoId === 'JuyaVIK-kGQ'
          ? 'Full Stack Development & System Design Deep Dive'
          : `YouTube Video (${directVideoId})`),
      channel:
        fetchedMeta?.author ||
        knownMatch?.channel ||
        (directVideoId === 'JuyaVIK-kGQ' ? 'ByteByteGo / Tech' : 'YouTube Direct Video'),
      domain: knownMatch?.domain || 'Universal Video',
      category: knownMatch?.category || 'Direct Search',
      subcategoryId: knownMatch?.subcategoryId || 1,
      timestamp: knownMatch?.timestamp || Date.now(),
      source: 'search',
      duration: knownMatch?.duration || 720,
      tags: knownMatch?.tags || ['youtube', 'direct-stream'],
    };

    const directItem: SearchResult = {
      record: directRecord,
      relevanceScore: 999999,
      highlightField: 'direct',
      directYouTubeUrl: directRecord.url || `https://www.youtube.com/watch?v=${directVideoId}`,
    };

    // Filter out duplicate if it was already in raw matches and place directItem at #0
    const filteredRaw = rawMatches.filter((r) => r.record.videoId !== directVideoId);
    return [directItem, ...filteredRaw.slice(0, 6)];
  }, [searchEngine, query, directVideoId, records, fetchedMeta]);

  // Check if query matches a known YouTube creator
  const matchedCreator = useMemo(() => {
    if (!query.trim() || query.length < 2) return null;
    const q = query.toLowerCase().trim();

    const creators = [
      { name: 'Andrej Karpathy', handle: '@AndrejKarpathy', domain: 'AI & Machine Learning' },
      { name: 'Krish Naik', handle: '@krishnaik06', domain: 'AI & Machine Learning' },
      { name: 'Piyush Garg', handle: '@piyushgargdev', domain: 'Security & DevOps' },
      { name: 'Fireship', handle: '@fireship', domain: 'Cloud & DevOps' },
      { name: 'ByteByteGo', handle: '@bytebytego', domain: 'Web Development' },
      { name: 'freeCodeCamp.org', handle: '@freecodecamp', domain: 'Full Stack & AI' },
      { name: 'Traversy Media', handle: '@TraversyMedia', domain: 'Web Development' },
      { name: 'Hitesh Choudhary', handle: '@chaiaurcode', domain: 'Programming Languages' },
      { name: 'Chai aur Code', handle: '@chaiaurcode', domain: 'Programming Languages' },
      { name: 'CodeWithHarry', handle: '@CodeWithHarry', domain: 'Full Stack Development' },
      { name: 'NeetCode', handle: '@NeetCode', domain: 'Algorithms & LeetCode' },
      { name: '3Blue1Brown', handle: '@3blue1brown', domain: 'Mathematics & Neural Networks' },
      { name: 'The Coding Train', handle: '@thecodingtrain', domain: 'Creative Coding & JavaScript' },
      { name: 'Linus Tech Tips', handle: '@LinusTechTips', domain: 'Hardware & Systems' },
      { name: 'Computerphile', handle: '@Computerphile', domain: 'Cybersecurity & Math' },
    ];

    const match = creators.find(
      (c) => c.name.toLowerCase().includes(q) || c.handle.toLowerCase().includes(q) || q.includes(c.name.toLowerCase())
    );
    if (match) return match;

    const inRecords = records.find((r) => r.channel.toLowerCase().includes(q));
    if (inRecords) {
      return {
        name: inRecords.channel,
        handle: `@${inRecords.channel.toLowerCase().replace(/\s+/g, '')}`,
        domain: inRecords.domain || 'Software Development',
      };
    }
    return null;
  }, [query, records]);

  // Keyboard shortcut: Ctrl + K or / to focus search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey && e.key === 'k') || (e.key === '/' && document.activeElement?.tagName !== 'INPUT')) {
        e.preventDefault();
        inputRef.current?.focus();
        setIsOpen(true);
      } else if (e.key === 'Escape') {
        setIsOpen(false);
        inputRef.current?.blur();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLiveYouTubeSearch = async (searchText: string) => {
    if (!searchText.trim()) return;
    setIsSearchingLive(true);
    try {
      const found = await searchUniversalYouTube(searchText.trim());
      setLiveResults(found);
      if (found.length > 0 && onPlayInModal) {
        // Keep dropdown open if multiple results, or let user click
      }
    } finally {
      setIsSearchingLive(false);
    }
  };

  // Handle immediate play in modal on Enter
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (results.length > 0) {
        const target = results[selectedIndex] || results[0];
        if (onPlayInModal) {
          onPlayInModal(target.record);
        }
        setIsOpen(false);
      } else if (liveResults.length > 0) {
        if (onPlayInModal) {
          onPlayInModal(liveResults[0]);
        }
        setIsOpen(false);
      } else if (query.trim()) {
        handleLiveYouTubeSearch(query);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, results.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + results.length) % Math.max(1, results.length));
    }
  };

  const quickPills = ['Docker in 100s', 'Python', 'React 19', 'Kubernetes', 'Generative AI', 'Rust', 'Web Crawler'];

  return (
    <div className={`relative w-full max-w-md lg:max-w-lg ${isOpen ? 'z-[9999]' : 'z-20'}`} ref={containerRef}>
      {/* Search Input Bar */}
      <div className="relative flex items-center">
        <Search
          size={14}
          strokeWidth={1.75}
          className={`absolute left-3 transition-colors ${
            isOpen ? 'text-[#0D99FF]' : 'text-zinc-400 dark:text-zinc-500'
          }`}
        />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
            setSelectedIndex(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Search videos, creators, or paste any YouTube URL..."
          className="w-full h-8 pl-8 pr-20 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#0D99FF] dark:focus:border-[#0D99FF] transition-colors"
        />

        <div className="absolute right-1.5 flex items-center gap-1">
          {query ? (
            <button
              onClick={() => {
                setQuery('');
                setFetchedMeta(null);
                inputRef.current?.focus();
              }}
              className="p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              title="Clear search"
            >
              <X size={12} />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-white/[0.08] text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
              <span className="text-[9px]">Ctrl</span> K
            </kbd>
          )}

          {query && (
            <button
              onClick={() => {
                if (results.length > 0) {
                  if (onPlayInModal) onPlayInModal(results[0].record);
                  setIsOpen(false);
                } else if (liveResults.length > 0) {
                  if (onPlayInModal) onPlayInModal(liveResults[0]);
                  setIsOpen(false);
                } else {
                  void handleLiveYouTubeSearch(query);
                }
              }}
              className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-[11px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
              title="Play on website"
            >
              <Play size={10} fill="currentColor" />
              <span>Play</span>
            </button>
          )}
        </div>
      </div>

      {/* Autocomplete & Instant Search Results Dropdown */}
      {isOpen && (
        <div className="absolute left-0 right-0 mt-1.5 rounded-lg border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-[#18181C] text-zinc-900 dark:text-zinc-100 shadow-lg z-[9999] overflow-hidden divide-y divide-zinc-200 dark:divide-white/[0.08]">
          {/* Quick Filter Chips */}
          <div className="p-2 bg-zinc-50 dark:bg-[#141417] flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 shrink-0 px-1">
              Suggestions:
            </span>
            {quickPills.map((pill) => (
              <button
                key={pill}
                onClick={() => {
                  setQuery(pill);
                  inputRef.current?.focus();
                }}
                className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-white dark:bg-[#202026] hover:border-[#0D99FF]/50 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08] transition-colors whitespace-nowrap cursor-pointer"
              >
                {pill}
              </button>
            ))}
          </div>

          {/* Matching YouTube Creator Channel Banner */}
          {matchedCreator && (
            <div
              onClick={() => {
                if (onOpenCreator) {
                  onOpenCreator(matchedCreator.name);
                  setIsOpen(false);
                }
              }}
              className="m-2 p-2.5 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50 flex items-center justify-between gap-3 cursor-pointer transition-colors group"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full overflow-hidden border border-zinc-200 dark:border-white/[0.1] bg-black shrink-0">
                  <img
                    src={
                      KNOWN_CREATOR_AVATARS[matchedCreator.name.toLowerCase()] ||
                      `https://unavatar.io/youtube/@${matchedCreator.handle.replace('@', '')}`
                    }
                    alt={matchedCreator.name}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.currentTarget.src = `https://unavatar.io/youtube/@${matchedCreator.handle.replace('@', '')}`;
                    }}
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">{matchedCreator.name}</span>
                    <span className="text-[11px] text-[#0D99FF] font-mono">{matchedCreator.handle}</span>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                    Browse masterclasses & playlists
                  </p>
                </div>
              </div>

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (onOpenCreator) {
                    onOpenCreator(matchedCreator.name);
                    setIsOpen(false);
                  }
                }}
                className="px-2.5 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium shrink-0 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <ListVideo size={13} strokeWidth={1.75} />
                <span>Open Studio</span>
              </button>
            </div>
          )}

          {/* Results List */}
          <div className="max-h-84 overflow-y-auto p-1.5 space-y-0.5 bg-white dark:bg-[#18181C]">
            {results.length === 0 ? (
              <div className="p-4 text-center text-zinc-500 dark:text-zinc-400">
                {liveResults.length > 0 ? (
                  <div className="space-y-1 text-left">
                    <p className="text-[11px] font-medium text-[#10B981] px-2 pb-1">
                      Live YouTube Results (Click to Stream)
                    </p>
                    {liveResults.slice(0, 6).map((item) => (
                      <div
                        key={item.id}
                        onClick={() => {
                          if (onPlayInModal) onPlayInModal(item);
                          setIsOpen(false);
                        }}
                        className="flex items-center gap-3 p-2 rounded-md hover:bg-zinc-100 dark:hover:bg-[#202026] cursor-pointer transition-colors border border-transparent hover:border-zinc-200 dark:hover:border-white/[0.08]"
                      >
                        <img
                          src={getVideoThumbnail(item)}
                          alt={item.title}
                          className="w-16 h-10 rounded-md object-cover bg-black shrink-0 border border-zinc-200 dark:border-white/[0.08]"
                          onError={(e) => handleThumbnailError(e, item.videoId)}
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">{item.title}</p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">{item.channel} — Ad-free stream</p>
                        </div>
                        <span className="px-2 py-1 rounded-md bg-[#0D99FF] text-white text-[11px] font-medium shrink-0 inline-flex items-center gap-1">
                          <Play size={10} fill="currentColor" />
                          <span>Play</span>
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-3">
                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 mb-1">No exact local video match</p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-3">Search live YouTube directly inside DevTube.</p>
                    <button
                      onClick={() => handleLiveYouTubeSearch(query)}
                      disabled={isSearchingLive}
                      className="px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Globe size={13} strokeWidth={1.75} />
                      <span>{isSearchingLive ? 'Searching Live YouTube...' : `Search Live YouTube for "${query}"`}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              results.map((res, index) => {
                const isSelected = index === selectedIndex;
                const isDirect = res.highlightField === 'direct' || res.record.videoId === directVideoId;

                return (
                  <div
                    key={res.record.id}
                    onClick={() => {
                      if (onPlayInModal) {
                        onPlayInModal(res.record);
                      }
                      setIsOpen(false);
                    }}
                    onMouseEnter={() => setSelectedIndex(index)}
                    className={`flex items-center justify-between p-2 rounded-md transition-colors cursor-pointer ${
                      isDirect
                        ? 'bg-emerald-500/10 border border-emerald-500/30'
                        : isSelected
                        ? 'bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08]'
                        : 'hover:bg-zinc-50 dark:hover:bg-[#202026]/70 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                      {/* Video Thumbnail */}
                      <div className="relative w-16 h-10 rounded-md overflow-hidden bg-black shrink-0 border border-zinc-200 dark:border-white/[0.08]">
                        <img
                          src={getVideoThumbnail(res.record)}
                          alt={res.record.title}
                          className="w-full h-full object-cover"
                          onError={(e) => handleThumbnailError(e, res.record.videoId)}
                        />
                        {res.record.duration && (
                          <span className="absolute bottom-0.5 right-0.5 px-1 py-0.2 rounded bg-black/80 text-[8px] font-mono text-white">
                            {formatDuration(res.record.duration)}
                          </span>
                        )}
                      </div>

                      {/* Video Meta */}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          {isDirect ? (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 flex items-center gap-1">
                              <Sparkles size={9} />
                              Direct URL Match
                            </span>
                          ) : (
                            <span className="text-[10px] font-medium px-1.5 py-0.2 rounded bg-zinc-100 dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08] truncate">
                              {res.record.domain || res.record.category}
                            </span>
                          )}
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            {res.record.channel}
                          </span>
                        </div>
                        <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate leading-snug">
                          {res.record.title}
                        </h4>
                      </div>
                    </div>

                    {/* Action Button: 100% Ad-Free Modal Player */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onPlayInModal && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onPlayInModal(res.record);
                            setIsOpen(false);
                          }}
                          className="px-2.5 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-[11px] font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                          title="Watch with zero ads in portal modal"
                        >
                          <Play size={10} fill="currentColor" />
                          <span>Watch Ad-Free</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* 1-Click Creator Portal Quick Jump for any YouTube name */}
          {query.trim().length >= 2 && !directVideoId && (
            <div className="p-2.5 bg-zinc-50 dark:bg-[#141417] flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-300 truncate">
                <ListVideo size={14} strokeWidth={1.75} className="text-zinc-500 dark:text-zinc-400 shrink-0" />
                <span className="truncate">
                  View creator playlists, courses &amp; all videos for &ldquo;<span className="text-zinc-900 dark:text-zinc-100 font-semibold">{query}</span>&rdquo;
                </span>
              </div>
              <button
                onClick={() => {
                  if (onOpenCreator) {
                    onOpenCreator(query);
                    setIsOpen(false);
                  }
                }}
                className="px-2.5 py-1 rounded-md bg-white dark:bg-[#202026] hover:border-[#0D99FF]/50 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.08] text-[11px] font-medium transition-colors shrink-0 flex items-center gap-1 cursor-pointer"
              >
                <span>View Creator Page</span>
                <ExternalLink size={11} strokeWidth={1.75} />
              </button>
            </div>
          )}

          {/* Footer Guide */}
          <div className="px-3 py-2 bg-zinc-50 dark:bg-[#141417] flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1 text-[#10B981] font-medium">
                <ShieldCheck size={12} strokeWidth={1.75} />
                Ad-Free Real-Time Stream Enabled
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-[10px] font-mono text-zinc-700 dark:text-zinc-300">Enter</kbd>
              <span>to play Ad-Free</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
