import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  Search,
  Play,
  ExternalLink,
  X,
  ShieldCheck,
  Globe,
  Sparkles,
  ListVideo,
  Loader2,
  FileText,
  Code2,
  Layers,
  Clock,
} from 'lucide-react';
import { ContentRecord, TrackedChannel } from '../types';
import { RealtimeSearchEngine, SearchResult } from '../searchEngine';
import { extractYouTubeVideoId, fetchYouTubeOEmbed, searchUniversalYouTube } from '../universalYouTubeSearch';
import { formatDuration } from '../utils/watchHistory';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';
import { loadCuratedChannels } from '../utils/lazyCatalog';
import { getAllNotes, VideoNoteDoc } from '../utils/devNotes';
import { getFlashcards, StudyFlashcard, FLASHCARDS_UPDATED_EVENT } from '../utils/flashcardStorage';

interface GlobalSearchProps {
  records: ContentRecord[];
  onPlayInModal?: (record: ContentRecord) => void;
  onSelectVideo?: (record: ContentRecord) => void;
  onOpenCreator?: (creatorName: string) => void;
}

interface VaultSearchItem {
  id: string;
  kind: 'bookmark' | 'note' | 'flashcard';
  title: string;
  subtitle: string;
  codeSnippet?: string;
  formattedTime?: string;
  badge: string;
  record: ContentRecord;
}

interface CreatorEntry {
  name: string;
  handle: string;
  domain: string;
  avatarUrl?: string;
  tags?: string[];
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

const SEED_CREATORS: CreatorEntry[] = [
  { name: 'Andrej Karpathy', handle: '@AndrejKarpathy', domain: 'AI & Machine Learning', tags: ['karpathy', 'llm', 'gpt', 'neural networks'] },
  { name: 'Krish Naik', handle: '@krishnaik06', domain: 'AI & Machine Learning', tags: ['mlops', 'langchain', 'data science'] },
  { name: 'Piyush Garg', handle: '@piyushgargdev', domain: 'Cloud & DevOps', tags: ['docker', 'nodejs', 'system design'] },
  { name: 'Fireship', handle: '@fireship', domain: 'Web Development', tags: ['100 seconds', '100s', 'web'] },
  { name: 'ByteByteGo', handle: '@bytebytego', domain: 'Software Engineering Practice', tags: ['system design', 'architecture'] },
  { name: 'freeCodeCamp.org', handle: '@freecodecamp', domain: 'Programming Languages', tags: ['courses', 'full stack'] },
  { name: 'Traversy Media', handle: '@TraversyMedia', domain: 'Web Development', tags: ['html', 'css', 'javascript'] },
  { name: 'Hitesh Choudhary', handle: '@chaiaurcode', domain: 'Programming Languages', tags: ['chai', 'react', 'backend'] },
  { name: 'Chai aur Code', handle: '@chaiaurcode', domain: 'Programming Languages', tags: ['hitesh', 'javascript', 'python'] },
  { name: 'CodeWithHarry', handle: '@CodeWithHarry', domain: 'Web Development', tags: ['python', 'web dev', 'dsa'] },
  { name: 'NeetCode', handle: '@NeetCode', domain: 'Software Engineering Practice', tags: ['leetcode', 'blind 75', 'dsa'] },
  { name: '3Blue1Brown', handle: '@3blue1brown', domain: 'AI & Machine Learning', tags: ['math', 'linear algebra', 'neural networks'] },
  { name: 'The Coding Train', handle: '@thecodingtrain', domain: 'Programming Languages', tags: ['javascript', 'p5js', 'creative coding'] },
  { name: 'Linus Tech Tips', handle: '@LinusTechTips', domain: 'Emerging Tech', tags: ['hardware', 'linux', 'systems'] },
  { name: 'Computerphile', handle: '@Computerphile', domain: 'Security & Data', tags: ['security', 'cryptography', 'cs'] },
  { name: 'CrashCourse', handle: '@crashcourse', domain: 'Software Engineering Practice', tags: ['computer science', 'crash course'] },
  { name: 'StatQuest', handle: '@statquest', domain: 'AI & Machine Learning', tags: ['statistics', 'machine learning', 'josh starmer'] },
  { name: 'Take U Forward', handle: '@takeUforward', domain: 'Software Engineering Practice', tags: ['striver', 'tuf', 'dsa', 'a2z'] },
  { name: 'Apna College', handle: '@ApnaCollegeOfficial', domain: 'Programming Languages', tags: ['dsa', 'java', 'c++', 'shradha'] },
  { name: 'Telusko', handle: '@Telusko', domain: 'Programming Languages', tags: ['java', 'spring boot', 'navin reddy'] },
  { name: 'Web Dev Simplified', handle: '@WebDevSimplified', domain: 'Web Development', tags: ['react', 'css', 'javascript', 'kyle'] },
];

export function GlobalSearch({ records, onPlayInModal, onSelectVideo, onOpenCreator }: GlobalSearchProps) {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [fetchedMeta, setFetchedMeta] = useState<{ title: string; author: string } | null>(null);
  const [liveResults, setLiveResults] = useState<ContentRecord[]>([]);
  const [isSearchingLive, setIsSearchingLive] = useState(false);
  const [curatedChannels, setCuratedChannels] = useState<TrackedChannel[]>([]);
  const [notesMap, setNotesMap] = useState<Record<string, VideoNoteDoc>>({});
  const [flashcards, setFlashcards] = useState<StudyFlashcard[]>([]);

  const playVideoRecord = useCallback(
    (record: ContentRecord) => {
      const handler = onSelectVideo || onPlayInModal;
      if (handler) {
        handler(record);
      }
      setIsOpen(false);
    },
    [onSelectVideo, onPlayInModal]
  );

  const canPlay = Boolean(onSelectVideo || onPlayInModal);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const liveRequestSeqRef = useRef(0);
  const liveAbortControllerRef = useRef<AbortController | null>(null);

  // Initialize and memoize high-speed in-memory search engine
  const searchEngine = useMemo(() => {
    return new RealtimeSearchEngine(records);
  }, [records]);

  // Check if query is or contains a YouTube URL or direct 11-char ID
  const directVideoId = useMemo(() => {
    return extractYouTubeVideoId(query);
  }, [query]);

  // Refresh Notes & Flashcards Vault whenever search opens, query runs, or storage updates
  useEffect(() => {
    const syncVault = () => {
      setNotesMap(getAllNotes());
      setFlashcards(getFlashcards());
    };
    syncVault();
    window.addEventListener('devtube-notes-updated', syncVault);
    window.addEventListener(FLASHCARDS_UPDATED_EVENT, syncVault);
    return () => {
      window.removeEventListener('devtube-notes-updated', syncVault);
      window.removeEventListener(FLASHCARDS_UPDATED_EVENT, syncVault);
    };
  }, [isOpen, query]);

  // Lazy-load full curated channels list when search opens
  useEffect(() => {
    if (!isOpen || curatedChannels.length > 0) return;
    let active = true;
    loadCuratedChannels()
      .then((catalog) => {
        if (active && Array.isArray(catalog.channels)) {
          setCuratedChannels(catalog.channels);
        }
      })
      .catch(() => {
        // Keep seed creators if dynamic chunk fails
      });
    return () => {
      active = false;
    };
  }, [isOpen, curatedChannels.length]);

  const executeLiveSearch = useCallback(async (searchText: string) => {
    const trimmed = searchText.trim();
    if (!trimmed) return;

    liveAbortControllerRef.current?.abort();
    const controller = new AbortController();
    liveAbortControllerRef.current = controller;
    const seq = ++liveRequestSeqRef.current;

    setIsSearchingLive(true);
    try {
      const found = await searchUniversalYouTube(trimmed, controller.signal);
      if (controller.signal.aborted || seq !== liveRequestSeqRef.current) return;
      setLiveResults(found);
    } catch {
      if (controller.signal.aborted || seq !== liveRequestSeqRef.current) return;
      setLiveResults([]);
    } finally {
      if (seq === liveRequestSeqRef.current) {
        setIsSearchingLive(false);
      }
    }
  }, []);

  // Auto-debounced (350ms) live YouTube search when typing a non-URL query
  useEffect(() => {
    const trimmed = query.trim();
    liveAbortControllerRef.current?.abort();

    if (!trimmed || trimmed.length < 2 || directVideoId || !isOpen) {
      liveRequestSeqRef.current++;
      setLiveResults([]);
      setIsSearchingLive(false);
      return;
    }

    setLiveResults([]);
    const timer = setTimeout(() => {
      void executeLiveSearch(trimmed);
    }, 350);

    return () => {
      clearTimeout(timer);
      liveAbortControllerRef.current?.abort();
    };
  }, [query, directVideoId, isOpen, executeLiveSearch]);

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
        (directVideoId === 'JuyaVlK-kGQ'
          ? 'Build Your Own SSO & Auth Architecture'
          : `YouTube Video (${directVideoId})`),
      channel:
        fetchedMeta?.author ||
        knownMatch?.channel ||
        (directVideoId === 'JuyaVlK-kGQ' ? 'Piyush Garg' : 'YouTube Direct Video'),
      domain: knownMatch?.domain || 'Universal Video',
      category: knownMatch?.category || 'Direct Search',
      subcategoryId: knownMatch?.subcategoryId || 1,
      timestamp: knownMatch?.timestamp || Date.now(),
      source: 'search',
      duration: knownMatch?.duration || 0,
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

  // Search Notes & Code Vault (devNotes + flashcards)
  const vaultResults = useMemo<VaultSearchItem[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q || directVideoId) return [];

    const resolveRecordForVault = (
      videoId: string | undefined,
      fallbackTitle: string,
      fallbackChannel: string,
      fallbackDomain?: string,
      fallbackCategory?: string,
      startTime?: number
    ): ContentRecord | null => {
      let base: ContentRecord | undefined;
      if (videoId) {
        base = records.find((r) => r.videoId === videoId) || {
          id: `vault-${videoId}`,
          videoId,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          title: fallbackTitle || `YouTube Video (${videoId})`,
          channel: fallbackChannel || 'DevTube Notes',
          domain: fallbackDomain || 'Developer Notes',
          category: fallbackCategory || 'Notes & Flashcards Vault',
          subcategoryId: 1,
          timestamp: Date.now(),
          source: 'search',
        };
      } else {
        base =
          records.find(
            (r) => fallbackCategory && r.category.toLowerCase() === fallbackCategory.toLowerCase()
          ) ||
          records.find(
            (r) => fallbackDomain && (r.domain || '').toLowerCase() === fallbackDomain.toLowerCase()
          ) ||
          records[0];
      }
      if (!base) return null;
      return typeof startTime === 'number' && startTime >= 0
        ? { ...base, startTime: Math.floor(startTime) }
        : base;
    };

    const matches: VaultSearchItem[] = [];

    for (const doc of Object.values(notesMap)) {
      for (const bm of doc.bookmarks || []) {
        const textMatch = (bm.text || '').toLowerCase().includes(q);
        const codeMatch = (bm.codeSnippet || '').toLowerCase().includes(q);
        if (textMatch || codeMatch) {
          const rec = resolveRecordForVault(
            doc.videoId,
            doc.videoTitle,
            doc.channel,
            'Developer Notes',
            'Timestamp Bookmark',
            bm.timestamp
          );
          if (rec) {
            matches.push({
              id: `vault-bm-${doc.videoId}-${bm.id}`,
              kind: 'bookmark',
              title: bm.text || 'Timestamped note',
              subtitle: `${doc.videoTitle || doc.videoId} · ${doc.channel || 'Video Note'}`,
              codeSnippet: bm.codeSnippet,
              formattedTime: bm.formattedTime,
              badge: bm.codeSnippet ? 'Code Note' : 'Timestamp Note',
              record: rec,
            });
          }
        }
      }

      if (doc.content && doc.content.trim().toLowerCase().includes(q)) {
        const contentClean = doc.content.trim();
        const hitIdx = contentClean.toLowerCase().indexOf(q);
        const start = Math.max(0, hitIdx - 32);
        const snippet =
          (start > 0 ? '...' : '') +
          contentClean.slice(start, start + 110).replace(/\s+/g, ' ') +
          (start + 110 < contentClean.length ? '...' : '');
        const rec = resolveRecordForVault(
          doc.videoId,
          doc.videoTitle,
          doc.channel,
          'Developer Notes',
          'Scratchpad Note'
        );
        if (rec) {
          matches.push({
            id: `vault-note-${doc.videoId}`,
            kind: 'note',
            title: doc.videoTitle || `Notes (${doc.videoId})`,
            subtitle: snippet,
            badge: 'Study Note',
            record: rec,
          });
        }
      }
    }

    for (const fc of flashcards) {
      if (fc.front.toLowerCase().includes(q) || fc.back.toLowerCase().includes(q)) {
        const rec = resolveRecordForVault(
          fc.videoId,
          fc.videoTitle || fc.category,
          'Flashcards Vault',
          fc.domain,
          fc.category
        );
        if (rec) {
          matches.push({
            id: `vault-fc-${fc.id}`,
            kind: 'flashcard',
            title: fc.front,
            subtitle: fc.back,
            badge: `Flashcard · ${fc.domain}`,
            record: rec,
          });
        }
      }
    }

    return matches.slice(0, 6);
  }, [query, directVideoId, notesMap, flashcards, records]);

  // Deduplicate live YouTube results against local catalog results by videoId
  const dedupedLiveResults = useMemo(() => {
    if (liveResults.length === 0) return [];
    const localVideoIds = new Set(results.map((r) => r.record.videoId));
    const seen = new Set<string>();
    const unique: ContentRecord[] = [];
    for (const item of liveResults) {
      if (!item.videoId || localVideoIds.has(item.videoId) || seen.has(item.videoId)) continue;
      seen.add(item.videoId);
      unique.push(item);
      if (unique.length >= 6) break;
    }
    return unique;
  }, [liveResults, results]);

  // Unified list of playable records across local results, vault items, and live YouTube results
  const navItems = useMemo(() => {
    return [
      ...results.map((r) => r.record),
      ...vaultResults.map((v) => v.record),
      ...dedupedLiveResults,
    ];
  }, [results, vaultResults, dedupedLiveResults]);

  const activeIndex = navItems.length > 0 ? Math.min(selectedIndex, navItems.length - 1) : 0;

  useEffect(() => {
    const el = itemRefs.current[activeIndex];
    if (el && isOpen) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, isOpen]);

  // Merged creator directory (instant seed creators + lazy-loaded DEFAULT_CURATED_CHANNELS)
  const creatorDirectory = useMemo(() => {
    const byKey = new Map<string, CreatorEntry>();

    for (const ch of curatedChannels) {
      const handle = ch.handle
        ? ch.handle.startsWith('@')
          ? ch.handle
          : `@${ch.handle}`
        : `@${ch.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      const key = ch.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      byKey.set(key, {
        name: ch.name,
        handle,
        domain: ch.domain || 'Software Development',
        avatarUrl: ch.avatarUrl,
        tags: ch.tags,
      });
    }

    for (const seed of SEED_CREATORS) {
      const key = seed.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, seed);
      } else {
        byKey.set(key, {
          ...seed,
          ...existing,
          avatarUrl: existing.avatarUrl || KNOWN_CREATOR_AVATARS[seed.name.toLowerCase()],
          tags: Array.from(new Set([...(existing.tags || []), ...(seed.tags || [])])),
        });
      }
    }

    return Array.from(byKey.values());
  }, [curatedChannels]);

  // Check if query matches a known YouTube creator cleanly
  const matchedCreator = useMemo(() => {
    if (!query.trim() || query.trim().length < 2 || directVideoId) return null;
    const q = query.toLowerCase().trim();
    const qCompact = q.replace(/[^a-z0-9]/g, '');
    if (qCompact.length < 2) return null;

    let best: { creator: CreatorEntry; score: number } | null = null;

    for (const c of creatorDirectory) {
      const nameLower = c.name.toLowerCase();
      const nameCompact = nameLower.replace(/[^a-z0-9]/g, '');
      const handleClean = c.handle.toLowerCase().replace(/^@/, '');
      const nameWords = nameLower.split(/\s+/).filter(Boolean);
      const tagsLower = (c.tags || []).map((t) => t.toLowerCase());

      let score = 0;
      if (nameLower === q || nameCompact === qCompact || handleClean === qCompact) {
        score = 100;
      } else if (nameLower.startsWith(q) || nameCompact.startsWith(qCompact) || handleClean.startsWith(qCompact)) {
        score = 80;
      } else if (nameWords.some((w) => w.startsWith(q))) {
        score = 65;
      } else if (tagsLower.some((t) => t === q || (q.length >= 3 && t.startsWith(q)))) {
        score = 55;
      } else if (q.length >= 4 && (nameLower.includes(q) || nameCompact.includes(qCompact) || handleClean.includes(qCompact))) {
        score = 45;
      } else if (qCompact.length >= 5 && qCompact.includes(nameCompact) && nameCompact.length >= 4) {
        score = 40;
      }

      if (score > 0 && (!best || score > best.score)) {
        best = { creator: c, score };
      }
    }

    if (best) return best.creator;

    const inRecords = records.find((r) => {
      const ch = r.channel.toLowerCase();
      const words = ch.split(/\s+/).filter(Boolean);
      return ch === q || ch.startsWith(q) || words.some((w) => w.startsWith(q)) || (q.length >= 4 && ch.includes(q));
    });
    if (inRecords) {
      return {
        name: inRecords.channel,
        handle: `@${inRecords.channel.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
        domain: inRecords.domain || 'Software Development',
      };
    }
    return null;
  }, [query, directVideoId, creatorDirectory, records]);

  // Keyboard shortcut: Ctrl + K or / to focus search
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey && e.key === 'k') || (e.key === '/' && document.activeElement?.tagName !== 'INPUT')) {
        e.preventDefault();
        inputRef.current?.focus();
        setIsOpen(true);
      } else if (e.key === 'Escape') {
        setIsOpen(false);
        inputRef.current?.blur();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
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

  const handleLiveYouTubeSearch = (searchText: string) => {
    void executeLiveSearch(searchText);
  };

  // Unified keyboard navigation across local results + vault + live YouTube results
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (navItems.length > 0) {
        const target = navItems[activeIndex] || navItems[0];
        playVideoRecord(target);
      } else if (query.trim()) {
        handleLiveYouTubeSearch(query);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (navItems.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % navItems.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (navItems.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + navItems.length) % navItems.length);
      }
    }
  };

  const quickPills = ['Docker in 100s', 'Python', 'React 19', 'Kubernetes', 'Generative AI', 'Rust', 'Web Crawler'];

  const renderLiveResultRow = (item: ContentRecord, navIdx: number) => {
    const isSelected = navIdx === activeIndex;
    return (
      <div
        key={`live-${item.videoId}`}
        ref={(el) => {
          itemRefs.current[navIdx] = el;
        }}
        onClick={() => playVideoRecord(item)}
        onMouseEnter={() => setSelectedIndex(navIdx)}
        className={`flex items-center justify-between gap-2.5 p-2 rounded-md cursor-pointer transition-colors border ${
          isSelected
            ? 'bg-zinc-100 dark:bg-[#202026] border-zinc-200 dark:border-white/[0.08]'
            : 'border-transparent hover:bg-zinc-50 dark:hover:bg-[#202026]/70'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 pr-2">
          <div className="relative w-16 h-10 rounded-md overflow-hidden bg-black shrink-0 border border-zinc-200 dark:border-white/[0.08]">
            <img
              src={getVideoThumbnail(item)}
              alt={item.title}
              className="w-full h-full object-cover"
              onError={(e) => handleThumbnailError(e, item.videoId)}
            />
            {item.duration && item.duration > 0 ? (
              <span className="absolute bottom-0.5 right-0.5 px-1 py-0.2 rounded bg-black/80 text-[8px] font-mono text-white">
                {formatDuration(item.duration)}
              </span>
            ) : null}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 mb-0.5">
              <span className="text-[10px] font-medium px-1.5 py-0.2 rounded bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/25 shrink-0">
                Live
              </span>
              <span className="text-[10px] font-medium px-1.5 py-0.2 rounded bg-zinc-100 dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08] truncate">
                {item.domain || item.category}
              </span>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                {item.channel}
              </span>
            </div>
            <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate leading-snug">
              {item.title}
            </h4>
          </div>
        </div>
        {canPlay && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              playVideoRecord(item);
            }}
            className="px-2.5 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-[11px] font-medium shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
            title="Watch with zero ads in portal modal"
          >
            <Play size={10} fill="currentColor" />
            <span>Play</span>
          </button>
        )}
      </div>
    );
  };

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
                liveAbortControllerRef.current?.abort();
                setQuery('');
                setFetchedMeta(null);
                setLiveResults([]);
                setIsSearchingLive(false);
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              className="p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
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
                if (navItems.length > 0) {
                  playVideoRecord(navItems[activeIndex] || navItems[0]);
                } else {
                  handleLiveYouTubeSearch(query);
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
                  setSelectedIndex(0);
                  inputRef.current?.focus();
                }}
                className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-white dark:bg-[#202026] hover:border-[#0D99FF]/50 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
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
                      matchedCreator.avatarUrl ||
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
                    {matchedCreator.domain} — Browse masterclasses &amp; playlists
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
                className="px-2.5 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium shrink-0 transition-colors flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
              >
                <ListVideo size={13} strokeWidth={1.75} />
                <span>Open Studio</span>
              </button>
            </div>
          )}

          {/* Results List (Local Catalog + Notes & Flashcards Vault + Debounced Live YouTube Results) */}
          <div className="max-h-96 overflow-y-auto p-1.5 space-y-0.5 bg-white dark:bg-[#18181C]">
            {results.length === 0 && vaultResults.length === 0 && dedupedLiveResults.length === 0 ? (
              <div className="p-4 text-center text-zinc-500 dark:text-zinc-400">
                {isSearchingLive ? (
                  <div className="py-3 flex items-center justify-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                    <Loader2 size={14} className="animate-spin text-[#0D99FF]" />
                    <span>Searching live YouTube for &ldquo;{query.trim()}&rdquo;...</span>
                  </div>
                ) : (
                  <div className="py-3">
                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 mb-1">No exact local video match</p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-3">Search live YouTube directly inside DevTube.</p>
                    {query.trim() && (
                      <button
                        onClick={() => handleLiveYouTubeSearch(query)}
                        disabled={isSearchingLive}
                        className="px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
                      >
                        <Globe size={13} strokeWidth={1.75} />
                        <span>{`Search Live YouTube for "${query.trim()}"`}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <>
                {results.length > 0 && (dedupedLiveResults.length > 0 || isSearchingLive) && (
                  <div className="px-2 pt-1 pb-0.5 flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <span>Catalog Matches</span>
                    <span>{results.length}</span>
                  </div>
                )}

                {results.map((res, index) => {
                  const isSelected = index === activeIndex;
                  const isDirect = res.highlightField === 'direct' || res.record.videoId === directVideoId;

                  return (
                    <div
                      key={res.record.id}
                      ref={(el) => {
                        itemRefs.current[index] = el;
                      }}
                      onClick={() => playVideoRecord(res.record)}
                      onMouseEnter={() => setSelectedIndex(index)}
                      className={`flex items-center justify-between p-2 rounded-md transition-colors cursor-pointer ${
                        isDirect
                          ? isSelected
                            ? 'bg-emerald-500/15 border border-emerald-500/45'
                            : 'bg-emerald-500/10 border border-emerald-500/30'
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
                        {canPlay && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              playVideoRecord(res.record);
                            }}
                            className="px-2.5 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-[11px] font-medium transition-colors flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
                            title="Watch with zero ads in portal modal"
                          >
                            <Play size={10} fill="currentColor" />
                            <span>Watch Ad-Free</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {vaultResults.length > 0 && (
                  <div className={results.length > 0 ? 'pt-1.5 mt-1.5 border-t border-zinc-200 dark:border-white/[0.08] space-y-0.5' : 'space-y-0.5'}>
                    <div className="px-2 pb-0.5 flex items-center justify-between text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                      <span className="inline-flex items-center gap-1.5">
                        <FileText size={12} strokeWidth={1.75} className="text-[#0D99FF]" />
                        <span>Notes &amp; Flashcards Vault</span>
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">{vaultResults.length}</span>
                    </div>
                    {vaultResults.map((item, vaultIdx) => {
                      const navIdx = results.length + vaultIdx;
                      const isSelected = navIdx === activeIndex;
                      return (
                        <div
                          key={item.id}
                          ref={(el) => {
                            itemRefs.current[navIdx] = el;
                          }}
                          onClick={() => playVideoRecord(item.record)}
                          onMouseEnter={() => setSelectedIndex(navIdx)}
                          className={`flex items-center justify-between gap-2.5 p-2 rounded-md cursor-pointer transition-colors border ${
                            isSelected
                              ? 'bg-zinc-100 dark:bg-[#202026] border-zinc-200 dark:border-white/[0.08]'
                              : 'border-transparent hover:bg-zinc-50 dark:hover:bg-[#202026]/70'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0 pr-2">
                            <div className="w-8 h-8 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] flex items-center justify-center text-[#0D99FF] shrink-0 mt-0.5">
                              {item.codeSnippet ? (
                                <Code2 size={14} strokeWidth={1.75} />
                              ) : item.kind === 'flashcard' ? (
                                <Layers size={14} strokeWidth={1.75} />
                              ) : (
                                <FileText size={14} strokeWidth={1.75} />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                                <span className="text-[10px] font-medium px-1.5 py-0.2 rounded bg-zinc-100 dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08] shrink-0">
                                  {item.badge}
                                </span>
                                {item.formattedTime && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#0D99FF]/10 text-[#0D99FF] border border-[#0D99FF]/25 shrink-0">
                                    <Clock size={9} strokeWidth={1.75} />
                                    {item.formattedTime}
                                  </span>
                                )}
                              </div>
                              <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate leading-snug">
                                {item.title}
                              </h4>
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                                {item.subtitle}
                              </p>
                              {item.codeSnippet && (
                                <pre className="mt-1 px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] text-[10px] font-mono text-zinc-700 dark:text-zinc-300 truncate max-w-xs sm:max-w-sm">
                                  {item.codeSnippet}
                                </pre>
                              )}
                            </div>
                          </div>
                          {canPlay && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                playVideoRecord(item.record);
                              }}
                              className="px-2.5 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-[11px] font-medium shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
                              title={item.formattedTime ? `Jump to ${item.formattedTime} in modal` : 'Play related video in modal'}
                            >
                              <Play size={10} fill="currentColor" />
                              <span>{item.formattedTime ? `Jump ${item.formattedTime}` : 'Open'}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {isSearchingLive && dedupedLiveResults.length === 0 && (
                  <div className="px-2 py-2 flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 border-t border-zinc-200 dark:border-white/[0.08] mt-1">
                    <Loader2 size={12} className="animate-spin text-[#0D99FF]" />
                    <span>Fetching live YouTube results...</span>
                  </div>
                )}

                {dedupedLiveResults.length > 0 && (
                  <div className={results.length > 0 ? 'pt-1.5 mt-1.5 border-t border-zinc-200 dark:border-white/[0.08] space-y-0.5' : 'space-y-0.5'}>
                    <div className="px-2 pb-0.5 flex items-center justify-between text-[11px] font-medium text-[#10B981]">
                      <span className="inline-flex items-center gap-1.5">
                        <Globe size={12} strokeWidth={1.75} />
                        <span>Live YouTube Results</span>
                      </span>
                      {isSearchingLive && <Loader2 size={11} className="animate-spin text-[#0D99FF]" />}
                    </div>
                    {dedupedLiveResults.map((item, liveIdx) =>
                      renderLiveResultRow(item, results.length + vaultResults.length + liveIdx)
                    )}
                  </div>
                )}
              </>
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
                className="px-2.5 py-1 rounded-md bg-white dark:bg-[#202026] hover:border-[#0D99FF]/50 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.08] text-[11px] font-medium transition-colors shrink-0 flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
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
