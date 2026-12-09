import { useState, useMemo, useEffect } from 'react';
import {
  Sparkles,
  Brain,
  Star,
  Heart,
  Bookmark,
  Play,
  Clock,
  Eye,
  Layers,
  Compass,
  Zap,
  Link as LinkIcon,
  Users,
  Flame,
  Bot,
  GraduationCap,
  Loader2,
  RotateCcw,
  Check,
  ShieldCheck,
  Code2,
  Cloud,
  Terminal,
  Lock,
  AlertCircle,
  Box,
} from 'lucide-react';
import {
  DashboardStats,
  ContentRecord,
  BlockRule,
  DateFilterState,
  RecommendationStrategy,
  UserInteraction,
  ThemeMode,
} from '../types';
import { rankRecommendations, extractTopicTokens } from '../recommendationEngine';
import { TaxonomyBar } from './TaxonomyBar';
import { DateFilterBar } from './DateFilterBar';
import { resolveDomainName } from '../taxonomy';
import { formatDuration } from '../utils/watchHistory';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';
import { searchUniversalYouTube } from '../universalYouTubeSearch';
import {
  getStoredInteractions,
  getLikedVideoIdSet,
  getSavedVideoIdSet,
  toggleLikeInteraction,
  toggleSaveInteraction,
  recordVideoView,
  collectUnifiedSignalContext,
  SIGNALS_UPDATED_EVENT,
} from '../utils/recommendationSignals';

interface AIRecommendationsProps {
  stats: DashboardStats | null;
  records: ContentRecord[];
  rules: BlockRule[];
  theme?: ThemeMode;
  onSelectTheme?: (theme: ThemeMode) => void;
  onPlayInModal?: (record: ContentRecord) => void;
}

interface GroqCurateResult {
  personaSummary: string;
  topRoleSkills: string[];
  recommendations: Array<{
    videoId: string;
    rank: number;
    relevanceScore: number;
    badge: string;
    reason: string;
    curriculumStep: string;
  }>;
}

// 5 Curated Developer Role Roadmaps
interface RoleRoadmap {
  id: string;
  title: string;
  role: string;
  icon: React.ReactNode;
  badge: string;
  description: string;
  steps: Array<{
    stepNumber: number;
    title: string;
    desc: string;
    searchQuery: string;
    suggestedVideoId: string;
    creator: string;
  }>;
}

const ROLE_ROADMAPS: RoleRoadmap[] = [
  {
    id: 'ai-agent-engineer',
    title: 'AI / ML & Agentic Engineer Path',
    role: 'AI & Machine Learning',
    icon: <Bot size={16} strokeWidth={1.75} />,
    badge: 'Highest Demand 2026',
    description: 'Master Machine Learning foundations, Deep Learning, LLMs, LangGraph, and Autonomous Agentic AI.',
    steps: [
      {
        stepNumber: 1,
        title: 'Step 1: Python & Statistics Foundations',
        desc: 'Core Python data structures, probability, and exploratory data analysis.',
        searchQuery: 'Python for Beginners Programming with Mosh',
        suggestedVideoId: 'kqtD5dpn9C8',
        creator: 'Programming with Mosh',
      },
      {
        stepNumber: 2,
        title: 'Step 2: Machine Learning Masterclass',
        desc: 'Linear regression, classification, random forests, and gradient boosting.',
        searchQuery: 'Detailed Roadmap for Machine Learning Apna College',
        suggestedVideoId: '1vsmaEfbnoE',
        creator: 'Apna College',
      },
      {
        stepNumber: 3,
        title: 'Step 3: Deep Learning & Neural Networks',
        desc: 'ANN, CNN, RNN, and backpropagation from scratch with micrograd.',
        searchQuery: 'micrograd Andrej Karpathy',
        suggestedVideoId: 'VMj-3S1tku0',
        creator: 'Andrej Karpathy',
      },
      {
        stepNumber: 4,
        title: 'Step 4: LLMs, LangChain & Gemini Pro',
        desc: 'Building production RAG apps, vector embeddings, and LangChain tools.',
        searchQuery: 'Complete Langchain GEN AI Crash Course Krish Naik',
        suggestedVideoId: 'aWKrL4z5H6w',
        creator: 'Krish Naik',
      },
      {
        stepNumber: 5,
        title: 'Step 5: Agentic AI, WorkIQ & LangGraph',
        desc: 'Multi-agent workflows, LangGraph, CrewAI, and autonomous reasoning.',
        searchQuery: 'Complete Agentic AI Course In 10 Hours Krish Naik',
        suggestedVideoId: 'rV3HJ4LEZ7k',
        creator: 'Krish Naik',
      },
      {
        stepNumber: 6,
        title: 'Step 6: End-to-End MLOps & Deployment',
        desc: 'Packaging models with Docker, MLflow, CI/CD pipelines, and cloud APIs.',
        searchQuery: 'Complete End to End Deep Learning Project With MLFLOW DVC Krish Naik',
        suggestedVideoId: '86BKEv0X2xU',
        creator: 'Krish Naik',
      },
    ],
  },
  {
    id: 'fullstack-dev',
    title: 'Full-Stack Software Engineer Path',
    role: 'Full-Stack Developer',
    icon: <Code2 size={16} strokeWidth={1.75} />,
    badge: 'Production Ready',
    description: 'From modern JavaScript and React 19 to high-throughput backend APIs, databases, and microservices.',
    steps: [
      {
        stepNumber: 1,
        title: 'Step 1: Modern JavaScript & TypeScript In-Depth',
        desc: 'Closures, prototypes, async/await, and TypeScript type safety.',
        searchQuery: 'Javascript for beginners chai aur javascript',
        suggestedVideoId: 'Hr5iLG7sUa0',
        creator: 'Chai aur Code',
      },
      {
        stepNumber: 2,
        title: 'Step 2: React 19 & Frontend Frameworks',
        desc: 'Server components, hooks, state management, and responsive layouts.',
        searchQuery: 'React JS roadmap chai aur react series',
        suggestedVideoId: 'vz1RlUyrc3w',
        creator: 'Chai aur Code',
      },
      {
        stepNumber: 3,
        title: 'Step 3: Backend APIs with FastAPI & Redis',
        desc: 'REST APIs, asynchronous request handling, Celery, and Redis.',
        searchQuery: 'Celery with FastAPI Redis Background Tasks',
        suggestedVideoId: 'MJpFwAJsI2g',
        creator: 'Programming Guide',
      },
      {
        stepNumber: 4,
        title: 'Step 4: Full Stack Next.js with Server Actions',
        desc: 'End-to-end full stack web applications with auth, caching, and database mutations.',
        searchQuery: 'Next.js 16 Full Stack Course Server Actions Jan Marshal',
        suggestedVideoId: 'MZbwu3-uz3Y',
        creator: 'Jan Marshal',
      },
      {
        stepNumber: 5,
        title: 'Step 5: System Design & Distributed Architecture',
        desc: 'Designing Twitter, rate limiting, caching, and database sharding.',
        searchQuery: 'Design Twitter System Design Interview NeetCode',
        suggestedVideoId: 'o5n85GRKuzk',
        creator: 'NeetCode',
      },
    ],
  },
  {
    id: 'devops-cloud',
    title: 'DevOps, Cloud & SRE Architect Path',
    role: 'Cloud & DevOps',
    icon: <Cloud size={16} strokeWidth={1.75} />,
    badge: 'Enterprise Cloud',
    description: 'Master containerization with Docker, orchestration with Kubernetes, CI/CD, and Terraform IaC.',
    steps: [
      {
        stepNumber: 1,
        title: 'Step 1: Docker Containerization from Scratch',
        desc: 'Dockerfile optimization, multi-stage builds, and volume networking.',
        searchQuery: 'Docker In One Shot Piyush Garg',
        suggestedVideoId: '31k6AtW-b3Y',
        creator: 'Piyush Garg',
      },
      {
        stepNumber: 2,
        title: 'Step 2: Kubernetes Orchestration for Production',
        desc: 'Pods, deployments, ingress controllers, config maps, and clusters.',
        searchQuery: 'Kubernetes Crash Course for Absolute Beginners TechWorld with Nana',
        suggestedVideoId: 's_o8dwzRlu4',
        creator: 'TechWorld with Nana',
      },
      {
        stepNumber: 3,
        title: 'Step 3: Git Workflows & CI/CD Automation',
        desc: 'Building automated test, build, and deploy pipelines with Git & GitHub.',
        searchQuery: 'Complete Git and GitHub Tutorial Kunal Kushwaha',
        suggestedVideoId: 'apGV9Kg7ics',
        creator: 'Kunal Kushwaha',
      },
      {
        stepNumber: 4,
        title: 'Step 4: Infrastructure as Code with Terraform',
        desc: 'Provisioning cloud infrastructure on AWS/GCP declaratively.',
        searchQuery: 'Terraform Course Automate AWS cloud infrastructure freeCodeCamp',
        suggestedVideoId: 'SLB_c_ayRMo',
        creator: 'freeCodeCamp.org',
      },
    ],
  },
  {
    id: 'dsa-faang',
    title: 'Data Structures, Algorithms & FAANG Prep',
    role: 'Software Engineering',
    icon: <Terminal size={16} strokeWidth={1.75} />,
    badge: 'Top Tech Interview',
    description: 'Master the Blind 75, dynamic programming patterns, graphs, trees, and FAANG technical interviews.',
    steps: [
      {
        stepNumber: 1,
        title: 'Step 1: Programming Language Fundamentals',
        desc: 'C++ object-oriented programming, pointers, and foundational data structures.',
        searchQuery: 'Object Oriented Programming in C++ CodeWithHarry',
        suggestedVideoId: 'nGJTWaaFdjc',
        creator: 'CodeWithHarry',
      },
      {
        stepNumber: 2,
        title: 'Step 2: Blind 75 LeetCode Questions Solved',
        desc: 'HashMaps, two pointers, sliding window, binary search, and linked lists.',
        searchQuery: 'Two Sum Leetcode 1 HashMap Python NeetCode',
        suggestedVideoId: 'KLlXCFG5TnA',
        creator: 'NeetCode',
      },
      {
        stepNumber: 3,
        title: 'Step 3: Dynamic Programming Patterns',
        desc: 'Memoization, tabulation, knapsack, and longest common subsequence.',
        searchQuery: 'Top 5 Dynamic Programming Patterns for Coding Interviews NeetCode',
        suggestedVideoId: 'mBNrRy2_hVs',
        creator: 'NeetCode',
      },
      {
        stepNumber: 4,
        title: 'Step 4: Large Scale System Design Interview',
        desc: 'Load balancers, CDN, message queues, and database replication.',
        searchQuery: 'Design Twitter System Design Interview NeetCode',
        suggestedVideoId: 'o5n85GRKuzk',
        creator: 'NeetCode',
      },
    ],
  },
  {
    id: 'security-appsec',
    title: 'Cybersecurity, SSO & Application Security',
    role: 'Security & Data',
    icon: <Lock size={16} strokeWidth={1.75} />,
    badge: 'Zero Trust',
    description: 'Build your own SSO, authentication with JWT, OAuth2, and understand modern cryptographic primitives.',
    steps: [
      {
        stepNumber: 1,
        title: 'Step 1: Build Your Own SSO & Auth Architecture',
        desc: 'Single Sign-On protocols, identity providers, and tokens.',
        searchQuery: 'Build Your Own SSO What is SSO Piyush Garg',
        suggestedVideoId: 'JuyaVlK-kGQ',
        creator: 'Piyush Garg',
      },
      {
        stepNumber: 2,
        title: 'Step 2: How Passwords, Hashing & SHA256 Work',
        desc: 'Salting, bcrypt, rainbow tables, and cryptographic hashing.',
        searchQuery: 'Hashing Algorithms and Security Computerphile',
        suggestedVideoId: 'b4b8ktEV4Bg',
        creator: 'Computerphile',
      },
      {
        stepNumber: 3,
        title: 'Step 3: Public Key Encryption & RSA Basics',
        desc: 'Asymmetric encryption, prime numbers, and PKI infrastructure.',
        searchQuery: 'Public Key Cryptography RSA Encryption Art of the Problem',
        suggestedVideoId: 'wXB-V_Keiu8',
        creator: 'Art of the Problem',
      },
    ],
  },
];

export function AIRecommendations({
  stats,
  records,
  rules,
  theme = 'dark',
  onSelectTheme,
  onPlayInModal,
}: AIRecommendationsProps) {
  const [activeMainTab, setActiveMainTab] = useState<'roadmaps' | 'groq' | 'feed'>('roadmaps');
  const [selectedRoadmapId, setSelectedRoadmapId] = useState<string>('ai-agent-engineer');
  const [selectedTopicChip, setSelectedTopicChip] = useState<string>('all');
  const [strategy, setStrategy] = useState<RecommendationStrategy>('hybrid');
  const [selectedDomain, setSelectedDomain] = useState<string>('all');
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState<number | undefined>(undefined);
  const [dateFilter, setDateFilter] = useState<DateFilterState>({
    preset: 'all',
    recencyWeight: 0.6,
  });

  // Groq Live Assistant State
  const [groqGoal, setGroqGoal] = useState<string>('I want to master Agentic AI, LangGraph, and RAG with Krish Naik');
  const [groqLoading, setGroqLoading] = useState<boolean>(false);
  const [groqError, setGroqError] = useState<string | null>(null);
  const [lastGroqPrompt, setLastGroqPrompt] = useState<string>('');
  const [groqResult, setGroqResult] = useState<GroqCurateResult | null>(null);

  // Roadmap Step Dynamic Resolution State (avoids blind fallback to records[0])
  const [resolvedStepVideos, setResolvedStepVideos] = useState<Record<string, ContentRecord>>({});
  const [resolvingStepKey, setResolvingStepKey] = useState<string | null>(null);
  const [roadmapStepError, setRoadmapStepError] = useState<string | null>(null);

  const [interactions, setInteractions] = useState<UserInteraction[]>(() => getStoredInteractions());
  const [likedVideoIds, setLikedVideoIds] = useState<Set<string>>(() => getLikedVideoIdSet());
  const [savedVideoIds, setSavedVideoIds] = useState<Set<string>>(() => getSavedVideoIdSet());
  const [signalVersion, setSignalVersion] = useState(0);

  useEffect(() => {
    const syncSignals = () => {
      const next = getStoredInteractions();
      setInteractions(next);
      setLikedVideoIds(getLikedVideoIdSet(next));
      setSavedVideoIds(getSavedVideoIdSet(next));
      setSignalVersion((v) => v + 1);
    };
    window.addEventListener(SIGNALS_UPDATED_EVENT, syncSignals);
    window.addEventListener('devtube-watch-history-updated', syncSignals);
    return () => {
      window.removeEventListener(SIGNALS_UPDATED_EVENT, syncSignals);
      window.removeEventListener('devtube-watch-history-updated', syncSignals);
    };
  }, []);

  // Topic Quick Filter Chips with live video counts
  const topicChips = useMemo(() => {
    return [
      {
        id: 'all',
        label: 'All Topics',
        count: records.length,
        icon: <Zap size={13} strokeWidth={1.75} />,
      },
      {
        id: 'agentic-ai',
        label: 'Agentic AI & LLMs',
        filter: (r: ContentRecord) =>
          r.category.toLowerCase().includes('generative ai') ||
          (r.tags || []).some((t) => ['agentic ai', 'langchain', 'langgraph', 'llm', 'rag'].includes(t.toLowerCase())),
        icon: <Bot size={13} strokeWidth={1.75} />,
      },
      {
        id: 'machine-learning',
        label: 'Machine Learning',
        filter: (r: ContentRecord) =>
          r.category.toLowerCase().includes('machine learning') ||
          (r.domain || '').toLowerCase().includes('machine learning'),
        icon: <Brain size={13} strokeWidth={1.75} />,
      },
      {
        id: 'fullstack-web',
        label: 'Full-Stack & React',
        filter: (r: ContentRecord) =>
          (r.domain || '').toLowerCase().includes('web') ||
          r.category.toLowerCase().includes('frontend') ||
          r.category.toLowerCase().includes('full-stack'),
        icon: <Code2 size={13} strokeWidth={1.75} />,
      },
      {
        id: 'devops-docker',
        label: 'Docker & Kubernetes',
        filter: (r: ContentRecord) =>
          r.category.toLowerCase().includes('kubernetes') ||
          (r.tags || []).some((t) => ['docker', 'kubernetes', 'k8s', 'devops', 'cicd'].includes(t.toLowerCase())),
        icon: <Box size={13} strokeWidth={1.75} />,
      },
      {
        id: 'system-design',
        label: 'System Design',
        filter: (r: ContentRecord) =>
          r.category.toLowerCase().includes('distributed') ||
          (r.tags || []).some((t) => ['system design', 'distributed systems', 'architecture'].includes(t.toLowerCase())),
        icon: <Layers size={13} strokeWidth={1.75} />,
      },
      {
        id: 'python',
        label: 'Python Mastery',
        filter: (r: ContentRecord) =>
          (r.tags || []).some((t) => t.toLowerCase() === 'python') ||
          r.category.toLowerCase().includes('python') ||
          r.title.toLowerCase().includes('python'),
        icon: <Terminal size={13} strokeWidth={1.75} />,
      },
      {
        id: 'dsa-leetcode',
        label: 'DSA & LeetCode',
        filter: (r: ContentRecord) =>
          (r.tags || []).some((t) => ['dsa', 'leetcode', 'algorithms', 'blind 75'].includes(t.toLowerCase())),
        icon: <Star size={13} strokeWidth={1.75} />,
      },
    ];
  }, [records]);

  // Compute live count for each chip
  const chipsWithCounts = useMemo(() => {
    return topicChips.map((chip) => {
      if (chip.id === 'all') return chip;
      const count = records.filter(chip.filter!).length;
      return { ...chip, count };
    });
  }, [topicChips, records]);

  // Handle Groq AI Curation Trigger
  const handleTriggerGroqCurate = async (customPrompt?: string) => {
    const goalText = customPrompt || groqGoal;
    if (!goalText.trim()) return;
    setGroqLoading(true);
    setGroqError(null);
    setLastGroqPrompt(goalText);

    try {
      const signalCtx = collectUnifiedSignalContext(interactions);
      const canonicalDomain = resolveDomainName(selectedDomain);

      // Stage 1: Topic + domain candidate retrieval
      let candidatePool = topicFilteredRecords;
      if (canonicalDomain) {
        const domainMatches = candidatePool.filter(
          (r) => (resolveDomainName(r.domain) || '').toLowerCase() === canonicalDomain.toLowerCase()
        );
        if (domainMatches.length > 0) {
          candidatePool = domainMatches;
        }
      }
      if (selectedSubcategoryId !== undefined) {
        const subMatches = candidatePool.filter((r) => r.subcategoryId === selectedSubcategoryId);
        if (subMatches.length > 0) {
          candidatePool = subMatches;
        }
      }
      if (candidatePool.length === 0) {
        candidatePool = records;
      }

      // Stage 2: Score against goal tokens + user engagement before selecting top 30 for Groq LLM re-ranking
      const goalTokens = extractTopicTokens(goalText);
      const preRanked = rankRecommendations({
        records: candidatePool,
        rules,
        interactions,
        selectedDomain: 'all',
        dateFilter: { preset: 'all', recencyWeight: 0.6 },
        strategy: 'hybrid',
        signalContext: signalCtx,
        limit: candidatePool.length,
      });

      const prioritizedPool =
        goalTokens.size > 0
          ? [...preRanked].sort((a, b) => {
              const goalScore = (rec: ContentRecord & { score: number }) => {
                const rTokens = extractTopicTokens(rec);
                let overlap = 0;
                for (const t of goalTokens) {
                  if (rTokens.has(t)) overlap += 18;
                }
                return overlap + rec.score * 0.35;
              };
              return goalScore(b) - goalScore(a);
            })
          : preRanked;

      const candidates = prioritizedPool.slice(0, 30).map((r) => ({
        id: r.id,
        videoId: r.videoId,
        title: r.title,
        channel: r.channel,
        category: r.category,
        domain: r.domain,
        subcategoryId: r.subcategoryId,
        duration: r.duration,
        tags: r.tags,
      }));

      const res = await fetch('/api/recommendations/groq-curate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: selectedRoadmap?.title || signalCtx.preferredRole || 'Software Developer & AI/ML Engineer',
          level: 'All Levels',
          goal: goalText,
          videos: candidates,
          likedVideoIds: Array.from(likedVideoIds),
          limit: 6,
        }),
      });

      if (!res.ok) {
        let errorMessage = `Groq AI curation failed (HTTP ${res.status}).`;
        try {
          const errPayload = await res.json();
          if (errPayload?.error || errPayload?.detail || errPayload?.message) {
            errorMessage = errPayload.error || errPayload.detail || errPayload.message;
          }
        } catch {
          // Non-JSON error response
        }
        setGroqError(errorMessage);
        return;
      }

      const data = await res.json();
      if (!data || !Array.isArray(data.recommendations)) {
        setGroqError('Received an invalid response format from Groq AI curation.');
        return;
      }
      setGroqResult(data);
    } catch (err) {
      console.warn('Groq curate fetch error:', err);
      setGroqError(
        err instanceof Error
          ? err.message
          : 'Unable to reach Groq AI curation service. Please check your connection and retry.'
      );
    } finally {
      setGroqLoading(false);
    }
  };

  const handleToggleLike = (record: ContentRecord) => {
    const { interactions: updated } = toggleLikeInteraction(record);
    setInteractions(updated);
    setLikedVideoIds(getLikedVideoIdSet(updated));
  };

  const handleToggleSave = (record: ContentRecord) => {
    const { interactions: updated } = toggleSaveInteraction(record);
    setInteractions(updated);
    setSavedVideoIds(getSavedVideoIdSet(updated));
  };

  const handleRecordView = (record: ContentRecord) => {
    const updated = recordVideoView(record);
    setInteractions(updated);
  };

  const interestProfile = useMemo(() => {
    const ctx = collectUnifiedSignalContext(interactions);
    const topicTotals = new Map<string, number>();
    for (const w of ctx.watchHistory) {
      const k = w.category || w.domain;
      if (k) topicTotals.set(k, (topicTotals.get(k) || 0) + Math.max(1, (w.progressPercent || 20) / 20));
    }
    for (const i of ctx.interactions) {
      if (i.type !== 'dismiss' && i.categoryName) {
        topicTotals.set(i.categoryName, (topicTotals.get(i.categoryName) || 0) + (i.type === 'like' ? 4 : 2));
      }
    }
    if (topicTotals.size > 0) {
      const top = Array.from(topicTotals.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
      const maxVal = top[0][1] || 1;
      return top.map(([name, val]) => ({
        name,
        score: Math.min(100, Math.round((val / maxVal) * 100)),
        count: Math.round(val),
      }));
    }
    if (!stats) return [];
    return stats.topCategories.slice(0, 5).map((c) => ({
      name: c.category,
      score: Math.min(100, Math.round((c.count / (stats.total || 1)) * 100 * 3)),
      count: c.count,
    }));
  }, [stats, interactions, signalVersion]);

  const selectedRoadmap = useMemo(() => {
    return ROLE_ROADMAPS.find((r) => r.id === selectedRoadmapId) || ROLE_ROADMAPS[0];
  }, [selectedRoadmapId]);

  const findRoadmapStepMatch = (step: RoleRoadmap['steps'][number], stepKey: string): ContentRecord | undefined => {
    if (resolvedStepVideos[stepKey]) return resolvedStepVideos[stepKey];
    const exactMatch = records.find((r) => r.videoId === step.suggestedVideoId);
    if (exactMatch) return exactMatch;
    const queryWords = step.searchQuery
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 3);
    return records.find(
      (r) =>
        r.channel.toLowerCase() === step.creator.toLowerCase() &&
        queryWords.some((w) => r.title.toLowerCase().includes(w))
    );
  };

  // Proactively resolve missing roadmap step video IDs via searchUniversalYouTube
  useEffect(() => {
    if (activeMainTab !== 'roadmaps') return;
    let cancelled = false;

    const missingSteps = selectedRoadmap.steps.filter((st) => {
      const stepKey = `${selectedRoadmap.id}-${st.stepNumber}`;
      return !findRoadmapStepMatch(st, stepKey);
    });

    if (missingSteps.length === 0) return;

    (async () => {
      for (const st of missingSteps) {
        if (cancelled) break;
        const stepKey = `${selectedRoadmap.id}-${st.stepNumber}`;
        try {
          let results = await searchUniversalYouTube(st.searchQuery);
          if ((!results || results.length === 0) && st.suggestedVideoId) {
            results = await searchUniversalYouTube(st.suggestedVideoId);
          }
          if (!cancelled && results && results.length > 0) {
            setResolvedStepVideos((prev) => (prev[stepKey] ? prev : { ...prev, [stepKey]: results[0] }));
          }
        } catch {
          // On-click resolver will retry if needed
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeMainTab, selectedRoadmap, records]);

  const handlePlayRoadmapStep = async (
    step: RoleRoadmap['steps'][number],
    stepKey: string,
    existingMatch?: ContentRecord
  ) => {
    if (!onPlayInModal) return;
    setRoadmapStepError(null);
    if (existingMatch) {
      handleRecordView(existingMatch);
      onPlayInModal(existingMatch);
      return;
    }

    setResolvingStepKey(stepKey);
    try {
      let results = await searchUniversalYouTube(step.searchQuery);
      if ((!results || results.length === 0) && step.suggestedVideoId) {
        results = await searchUniversalYouTube(step.suggestedVideoId);
      }
      if (results && results.length > 0) {
        const resolved = results[0];
        setResolvedStepVideos((prev) => ({ ...prev, [stepKey]: resolved }));
        handleRecordView(resolved);
        onPlayInModal(resolved);
      } else {
        setRoadmapStepError(`Could not resolve a playable video for "${step.title}".`);
      }
    } catch {
      setRoadmapStepError(`Failed to resolve "${step.title}". Please try again.`);
    } finally {
      setResolvingStepKey(null);
    }
  };

  // Topic-filtered records for current view
  const topicFilteredRecords = useMemo(() => {
    if (selectedTopicChip === 'all') return records;
    const chip = topicChips.find((c) => c.id === selectedTopicChip);
    if (!chip || !chip.filter) return records;
    return records.filter(chip.filter);
  }, [records, selectedTopicChip, topicChips]);

  const recommendations = useMemo(() => {
    return rankRecommendations({
      records: topicFilteredRecords,
      rules,
      interactions,
      selectedDomain,
      selectedSubcategoryId,
      dateFilter,
      strategy,
      limit: 15,
    });
  }, [topicFilteredRecords, rules, interactions, selectedDomain, selectedSubcategoryId, dateFilter, strategy]);

  const strategies: {
    id: RecommendationStrategy;
    label: string;
    desc: string;
    icon: React.ReactNode;
    tag: string;
  }[] = [
    {
      id: 'hybrid',
      label: 'Hybrid AI Engine',
      desc: 'Content + Affinity + Recency',
      icon: <Zap size={16} strokeWidth={1.75} />,
      tag: '4-Layer Blend',
    },
    {
      id: 'affinity',
      label: 'Category Affinity',
      desc: 'Discovers related tech graph',
      icon: <LinkIcon size={16} strokeWidth={1.75} />,
      tag: 'Knowledge Graph',
    },
    {
      id: 'collaborative',
      label: 'User Interactions',
      desc: 'Favors liked & saved topics',
      icon: <Users size={16} strokeWidth={1.75} />,
      tag: 'Personalized',
    },
    {
      id: 'trending',
      label: 'Trending & Views',
      desc: 'High views & momentum',
      icon: <Flame size={16} strokeWidth={1.75} />,
      tag: 'High Velocity',
    },
  ];

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Header & Controls Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 sm:p-5 rounded-lg bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] flex items-center justify-center text-[#0D99FF] shrink-0">
              <Sparkles size={18} strokeWidth={1.75} />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Topic-Wise Custom Recommendations
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Curated Software Developer &amp; AI/ML Masterclasses · 100% Ad-Free In-Portal Stream · Zero Redirection
              </p>
            </div>
          </div>
        </div>

        {/* View Mode Switcher Pills */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] shrink-0 self-start md:self-auto flex-wrap">
          <button
            onClick={() => setActiveMainTab('roadmaps')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeMainTab === 'roadmaps'
                ? 'bg-[#0D99FF] text-white'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-white dark:hover:bg-[#202026]'
            }`}
          >
            <GraduationCap size={14} strokeWidth={1.75} />
            <span>Role Roadmaps</span>
          </button>

          <button
            onClick={() => setActiveMainTab('groq')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeMainTab === 'groq'
                ? 'bg-[#0D99FF] text-white'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-white dark:hover:bg-[#202026]'
            }`}
          >
            <Bot size={14} strokeWidth={1.75} />
            <span>Groq AI Live Curation</span>
          </button>

          <button
            onClick={() => setActiveMainTab('feed')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeMainTab === 'feed'
                ? 'bg-[#0D99FF] text-white'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-white dark:hover:bg-[#202026]'
            }`}
          >
            <Zap size={14} strokeWidth={1.75} />
            <span>Algorithmic Feed</span>
          </button>
        </div>
      </div>

      {/* Quick Topic Filter Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {chipsWithCounts.map((chip) => {
          const isSelected = selectedTopicChip === chip.id;
          return (
            <button
              key={chip.id}
              onClick={() => setSelectedTopicChip(chip.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 border cursor-pointer ${
                isSelected
                  ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                  : 'bg-white dark:bg-[#18181C] hover:bg-zinc-50 dark:hover:bg-[#202026] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.08] hover:border-[#0D99FF]/50'
              }`}
            >
              <span className={isSelected ? 'text-white' : 'text-zinc-500 dark:text-zinc-400'}>{chip.icon}</span>
              <span>{chip.label}</span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                  isSelected ? 'bg-black/20 text-white' : 'bg-zinc-100 dark:bg-[#202026] text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {chip.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* VIEW 1: Role Roadmaps */}
      {activeMainTab === 'roadmaps' && (
        <div className="space-y-4">
          {/* Roadmap Selector Tabs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {ROLE_ROADMAPS.map((rm) => {
              const isSelected = selectedRoadmapId === rm.id;
              return (
                <button
                  key={rm.id}
                  onClick={() => setSelectedRoadmapId(rm.id)}
                  className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer flex flex-col justify-between ${
                    isSelected
                      ? 'bg-[#0D99FF] border-[#0D99FF] text-white'
                      : 'bg-white dark:bg-[#18181C] border-zinc-200 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 hover:border-[#0D99FF]/50 hover:bg-zinc-50 dark:hover:bg-[#202026]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div
                        className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-black/20 text-white'
                            : 'bg-zinc-100 dark:bg-[#202026] text-[#0D99FF] border border-zinc-200 dark:border-white/[0.08]'
                        }`}
                      >
                        {rm.icon}
                      </div>
                      <span
                        className={`text-[10px] font-medium px-1.5 py-0.5 rounded truncate ${
                          isSelected
                            ? 'bg-black/20 text-white'
                            : 'bg-zinc-100 dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08]'
                        }`}
                      >
                        {rm.badge}
                      </span>
                    </div>
                    <div className={`text-xs font-semibold leading-snug ${isSelected ? 'text-white' : 'text-zinc-900 dark:text-zinc-100'}`}>
                      {rm.title}
                    </div>
                  </div>
                  <div className={`text-[11px] mt-2 font-medium ${isSelected ? 'text-white/90' : 'text-zinc-500 dark:text-zinc-400'}`}>
                    {rm.steps.length} Sequential Steps
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Roadmap Detailed Curriculum Shelf */}
          <div className="p-5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-4 border-b border-zinc-200 dark:border-white/[0.08]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] text-[#0D99FF] border border-zinc-200 dark:border-white/[0.08] text-[11px] font-medium">
                    Step-by-Step Curriculum
                  </span>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400 font-medium">Curated for 100% In-Portal Streaming</span>
                </div>
                <h3 className="text-base sm:text-lg font-semibold text-zinc-900 dark:text-zinc-100 mt-1.5">{selectedRoadmap.title}</h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 max-w-2xl">{selectedRoadmap.description}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => {
                    setActiveMainTab('groq');
                    setGroqGoal(`I want to master ${selectedRoadmap.title} with step-by-step masterclasses`);
                    handleTriggerGroqCurate(`I want to master ${selectedRoadmap.title} with step-by-step masterclasses`);
                  }}
                  className="px-3.5 py-2 rounded-md bg-zinc-900 dark:bg-[#202026] hover:bg-zinc-800 dark:hover:bg-[#2A2A32] border border-zinc-900 dark:border-white/[0.08] text-white text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Bot size={13} strokeWidth={1.75} />
                  <span>Ask Groq to Personalize</span>
                </button>
              </div>
            </div>

            {roadmapStepError && (
              <div className="mb-4 p-3 rounded-md bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-400 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{roadmapStepError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setRoadmapStepError(null)}
                  className="font-medium hover:underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Curriculum Step Cards */}
            <div className="space-y-3">
              {selectedRoadmap.steps.map((st) => {
                const stepKey = `${selectedRoadmap.id}-${st.stepNumber}`;
                const matchedRecord = findRoadmapStepMatch(st, stepKey);
                const isResolving = resolvingStepKey === stepKey;

                return (
                  <div
                    key={st.stepNumber}
                    className="p-3.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] hover:border-[#0D99FF]/50 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3 group"
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="w-9 h-9 rounded-md bg-white dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-[#0D99FF] font-semibold font-mono flex items-center justify-center shrink-0 text-xs">
                        #{st.stepNumber}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[#0D99FF] transition-colors">
                            {st.title}
                          </h4>
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300">
                            {matchedRecord ? matchedRecord.channel : st.creator}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">{st.desc}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end md:self-auto">
                      <button
                        onClick={() => handlePlayRoadmapStep(st, stepKey, matchedRecord)}
                        disabled={isResolving}
                        className="px-3.5 py-2 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] disabled:opacity-60 text-white font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                        title="Stream masterclass ad-free inside website"
                      >
                        {isResolving ? (
                          <>
                            <Loader2 size={12} className="animate-spin" />
                            <span>Resolving...</span>
                          </>
                        ) : (
                          <>
                            <Play size={12} fill="white" />
                            <span>Play on Website</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: Groq AI Live Curation */}
      {activeMainTab === 'groq' && (
        <div className="space-y-4">
          <div className="p-5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C]">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] flex items-center justify-center text-[#0D99FF]">
                  <Bot size={18} strokeWidth={1.75} />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2 flex-wrap">
                    <span>Groq AI Real-Time Assistant</span>
                    <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] text-[#0D99FF] border border-zinc-200 dark:border-white/[0.08]">
                      qwen/qwen3.8-27b
                    </span>
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Type your specific career goal, role, or topic to generate an exact curriculum from the catalog.
                  </p>
                </div>
              </div>
            </div>

            {/* Quick Prompt Preset Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-3 scrollbar-none text-xs">
              <span className="text-zinc-500 dark:text-zinc-400 font-medium shrink-0">Quick Goals:</span>
              {[
                'Krish Naik Agentic AI, WorkIQ & RAG Masterclass',
                'Full-Stack Software Engineer with React 19 & FastAPI',
                'Docker, Kubernetes & Production DevOps SRE',
                'FAANG System Design & Blind 75 LeetCode DSA',
              ].map((preset) => (
                <button
                  key={preset}
                  onClick={() => {
                    setGroqGoal(preset);
                    handleTriggerGroqCurate(preset);
                  }}
                  className="px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-[#202026] hover:border-[#0D99FF]/50 border border-zinc-200 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors shrink-0 cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>

            {/* Input Form */}
            <div className="flex flex-col sm:flex-row items-stretch gap-2">
              <input
                type="text"
                value={groqGoal}
                onChange={(e) => setGroqGoal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleTriggerGroqCurate();
                }}
                placeholder="E.g., I want to master AI Agents and LangChain with Krish Naik..."
                className="flex-1 px-3.5 py-2.5 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-[#0D99FF]"
              />
              <button
                onClick={() => handleTriggerGroqCurate()}
                disabled={groqLoading}
                className="px-5 py-2.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white font-medium text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                {groqLoading ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Curating with Groq...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={15} />
                    <span>Generate AI Path</span>
                  </>
                )}
              </button>
            </div>

            {/* Inline Error & Retry Banner */}
            {groqError && (
              <div
                role="alert"
                className="mt-4 p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle size={15} className="text-[#EF4444] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100">Groq Curation Unavailable</p>
                    <p className="mt-0.5">{groqError}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                  <button
                    type="button"
                    onClick={() => handleTriggerGroqCurate(lastGroqPrompt || groqGoal)}
                    disabled={groqLoading}
                    className="px-3 py-1.5 rounded-md bg-[#EF4444] hover:bg-rose-600 disabled:opacity-50 text-white font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={12} />
                    <span>Retry</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroqError(null)}
                    className="px-2.5 py-1.5 rounded-md bg-zinc-200 dark:bg-[#202026] text-zinc-800 dark:text-zinc-200 font-medium text-xs transition-colors cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {/* Groq Result Display */}
            {groqResult && (
              <div className="mt-5 pt-5 border-t border-zinc-200 dark:border-white/[0.08] space-y-4">
                {/* Persona Summary Banner */}
                <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed flex items-start gap-2.5">
                  <Sparkles size={16} className="text-[#0D99FF] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">AI Curriculum Rationale: </span>
                    {groqResult.personaSummary}
                  </div>
                </div>

                {/* Key Skills */}
                {groqResult.topRoleSkills && groqResult.topRoleSkills.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap text-xs">
                    <span className="text-zinc-500 dark:text-zinc-400 font-medium">Key Competencies:</span>
                    {groqResult.topRoleSkills.map((sk) => (
                      <span
                        key={sk}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/25 font-medium text-[11px]"
                      >
                        <Check size={11} />
                        {sk}
                      </span>
                    ))}
                  </div>
                )}

                {/* Recommendations Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {groqResult.recommendations.map((gr) => {
                    const matched =
                      records.find((r) => r.videoId === gr.videoId) ||
                      records.find((r) => r.id === gr.videoId) ||
                      ({
                        id: `groq-${gr.videoId}`,
                        videoId: gr.videoId,
                        title: gr.curriculumStep || `Recommended Video (${gr.videoId})`,
                        channel: 'DevTube Curated',
                        domain: selectedDomain !== 'all' ? selectedDomain : 'Software Engineering',
                        category: 'AI Curation',
                        subcategoryId: 1,
                        timestamp: Date.now(),
                        source: 'search',
                        url: `https://www.youtube.com/watch?v=${gr.videoId}`,
                        thumbnailUrl: `https://i.ytimg.com/vi/${gr.videoId}/hqdefault.jpg`,
                      } as ContentRecord);
                    const playGroqMatch = () => {
                      if (onPlayInModal) {
                        handleRecordView(matched);
                        onPlayInModal(matched);
                      }
                    };
                    return (
                      <div
                        key={gr.videoId + gr.rank}
                        className="p-3.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#141417] hover:border-[#0D99FF]/50 transition-colors flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08]">
                              {gr.curriculumStep || `Step ${gr.rank}`}
                            </span>
                            <span className="text-[10px] font-mono font-medium text-[#10B981]">
                              {gr.relevanceScore}% Match
                            </span>
                          </div>

                          <div
                            role="button"
                            tabIndex={0}
                            aria-label={`Play ${matched.title}`}
                            onClick={playGroqMatch}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                playGroqMatch();
                              }
                            }}
                            className="relative w-full h-32 rounded-md bg-black overflow-hidden mb-2.5 cursor-pointer group/thumb focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF]"
                          >
                            <img
                              src={getVideoThumbnail(matched)}
                              alt={matched.title}
                              onError={(e) => handleThumbnailError(e, matched.videoId)}
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-black/0 group-hover/thumb:bg-black/25 transition-colors" />
                            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 transition-opacity">
                              <div className="w-9 h-9 rounded-full bg-[#0D99FF] text-white flex items-center justify-center">
                                <Play size={15} fill="white" className="ml-0.5" />
                              </div>
                            </div>
                          </div>

                          <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 mb-1">{matched.title}</h4>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-2">{matched.channel}</p>
                          <p className="text-[11px] text-zinc-600 dark:text-zinc-300 italic line-clamp-2">{gr.reason}</p>
                        </div>

                        <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-white/[0.06] flex items-center justify-between">
                          <span className="text-[10px] text-[#10B981] font-medium flex items-center gap-1">
                            <ShieldCheck size={12} />
                            Ad-Free
                          </span>
                          <button
                            onClick={playGroqMatch}
                            className="px-3 py-1 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white font-medium text-xs flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Play size={11} fill="white" />
                            <span>Play on Website</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 3: Algorithmic Feed */}
      {activeMainTab === 'feed' && (
        <div className="space-y-4">
          {/* Strategy Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {strategies.map((strat) => {
              const isActive = strategy === strat.id;
              return (
                <button
                  key={strat.id}
                  onClick={() => setStrategy(strat.id)}
                  className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#0D99FF] border-[#0D99FF] text-white'
                      : 'bg-white dark:bg-[#18181C] border-zinc-200 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 hover:border-[#0D99FF]/50 hover:bg-zinc-50 dark:hover:bg-[#202026]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div
                      className={`w-8 h-8 rounded-md flex items-center justify-center ${
                        isActive
                          ? 'bg-black/20 text-white'
                          : 'bg-zinc-100 dark:bg-[#202026] text-[#0D99FF] border border-zinc-200 dark:border-white/[0.08]'
                      }`}
                    >
                      {strat.icon}
                    </div>
                    <span
                      className={`text-[10px] font-medium px-2 py-0.5 rounded-md ${
                        isActive
                          ? 'bg-black/20 text-white'
                          : 'bg-zinc-100 dark:bg-[#202026] text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08]'
                      }`}
                    >
                      {strat.tag}
                    </span>
                  </div>
                  <div className={`text-sm font-semibold tracking-tight ${isActive ? 'text-white' : 'text-zinc-900 dark:text-zinc-100'}`}>
                    {strat.label}
                  </div>
                  <div className={`text-xs mt-1 ${isActive ? 'text-white/90' : 'text-zinc-500 dark:text-zinc-400'}`}>
                    {strat.desc}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Date & Recency Filter */}
          <DateFilterBar filter={dateFilter} onChange={setDateFilter} />

          {/* 57-Category Taxonomy Bar */}
          <TaxonomyBar
            selectedDomain={selectedDomain}
            selectedSubcategoryId={selectedSubcategoryId}
            onSelectDomain={setSelectedDomain}
            onSelectSubcategory={setSelectedSubcategoryId}
          />
        </div>
      )}

      {/* Recommendations Feed List (Visible across all tabs for fast discovery) */}
      <div className="pt-2">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Star size={16} className="text-[#F59E0B] fill-[#F59E0B]" />
            <h3 className="text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {selectedTopicChip === 'all'
                ? `Curated Masterclasses (${recommendations.length} results)`
                : `${chipsWithCounts.find((c) => c.id === selectedTopicChip)?.label} (${recommendations.length} results)`}
            </h3>
          </div>
          <span className="text-xs font-medium text-[#10B981] flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-[#18181C] border border-zinc-200 dark:border-white/[0.08]">
            <ShieldCheck size={13} />
            Plays Ad-Free Inside Website
          </span>
        </div>

        {recommendations.length === 0 ? (
          <div className="text-center py-14 border border-dashed border-zinc-300 dark:border-white/[0.12] rounded-lg bg-white dark:bg-[#18181C] space-y-3">
            <Compass size={32} className="mx-auto text-[#0D99FF]" />
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Showing latest available masterclasses for this filter</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
              Reset your date filter to view the entire authentic catalog across all 57 categories.
            </p>
            <button
              onClick={() => {
                setSelectedTopicChip('all');
                setSelectedDomain('all');
                setSelectedSubcategoryId(undefined);
                setDateFilter({ preset: 'all', recencyWeight: 0.6 });
              }}
              className="px-4 py-2 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium transition-colors cursor-pointer"
            >
              Reset Filters &amp; Show All {records.length} Videos
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {recommendations.map((rec) => {
              const isLiked = likedVideoIds.has(rec.videoId);
              const isSaved = savedVideoIds.has(rec.videoId);
              const triggerPlay = () => {
                handleRecordView(rec);
                if (onPlayInModal) onPlayInModal(rec);
              };

              return (
                <div
                  key={rec.id}
                  className="group rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] hover:border-[#0D99FF]/50 transition-colors p-3.5 flex flex-col justify-between"
                >
                  <div>
                    {/* Top Badges */}
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08] truncate">
                        {rec.domain || 'Software Dev'}
                      </span>
                      <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-md bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/25 shrink-0">
                        {rec.score}% Match
                      </span>
                    </div>

                    {/* Thumbnail & Title (Plays 100% on Website in Modal) */}
                    <div
                      role="button"
                      tabIndex={0}
                      aria-label={`Play ${rec.title}`}
                      onClick={triggerPlay}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          triggerPlay();
                        }
                      }}
                      className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D99FF] rounded-md"
                      title="Play video ad-free on website"
                    >
                      <div className="block relative w-full h-44 rounded-md bg-black overflow-hidden mb-3 group/thumb">
                        <img
                          src={getVideoThumbnail(rec)}
                          alt={rec.title}
                          loading="lazy"
                          decoding="async"
                          onError={(e) => handleThumbnailError(e, rec.videoId)}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-black/0 group-hover/thumb:bg-black/25 transition-colors" />
                        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 transition-opacity">
                          <div className="w-10 h-10 rounded-full bg-[#0D99FF] text-white flex items-center justify-center">
                            <Play size={16} fill="white" className="ml-0.5" />
                          </div>
                        </div>

                        {/* Duration Tag */}
                        {rec.duration && (
                          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/85 text-[10px] font-mono text-white">
                            {formatDuration(rec.duration)}
                          </span>
                        )}
                      </div>

                      <div className="block group/title">
                        <h4 className="text-sm font-semibold line-clamp-2 text-zinc-900 dark:text-zinc-100 group-hover/title:text-[#0D99FF] transition-colors mb-1 leading-snug">
                          {rec.title}
                        </h4>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-2.5 truncate font-medium">{rec.channel}</p>
                      </div>
                    </div>

                    {/* Subcategory & Stats */}
                    <div className="flex items-center gap-2 flex-wrap mb-3 text-[10px] text-zinc-500 dark:text-zinc-400">
                      <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-[#202026] text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08] font-mono font-medium">
                        #{rec.subcategoryId || 1} {rec.category}
                      </span>
                      {rec.viewCount && (
                        <span className="flex items-center gap-1 font-medium text-zinc-600 dark:text-zinc-300">
                          <Eye size={11} className="text-[#0D99FF]" />
                          {rec.viewCount.toLocaleString()}
                        </span>
                      )}
                      <span className="flex items-center gap-1 font-medium text-zinc-600 dark:text-zinc-300">
                        <Clock size={11} className="text-[#F59E0B]" />
                        {new Date(rec.timestamp).toLocaleDateString()}
                      </span>
                    </div>

                    {/* Explainability Reason Tag */}
                    <div className="p-2.5 rounded-md bg-zinc-50 dark:bg-[#141417] border border-zinc-200 dark:border-white/[0.08] text-[11px] text-zinc-700 dark:text-zinc-300 leading-snug mb-3">
                      <span className="text-[#0D99FF] font-semibold">Why:</span> {rec.reason}
                    </div>
                  </div>

                  {/* Interactive Action Bar */}
                  <div className="pt-3 border-t border-zinc-100 dark:border-white/[0.06] flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleToggleLike(rec)}
                        className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                          isLiked
                            ? 'bg-rose-500/15 border-rose-500/40 text-[#EF4444]'
                            : 'border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] hover:border-rose-500/40 text-zinc-500 dark:text-zinc-400 hover:text-[#EF4444]'
                        }`}
                        title={isLiked ? 'Unlike' : 'Like video topic'}
                      >
                        <Heart size={13} fill={isLiked ? 'currentColor' : 'none'} />
                      </button>

                      <button
                        onClick={() => handleToggleSave(rec)}
                        className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                          isSaved
                            ? 'bg-amber-500/15 border-amber-500/40 text-[#F59E0B]'
                            : 'border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#202026] hover:border-amber-500/40 text-zinc-500 dark:text-zinc-400 hover:text-[#F59E0B]'
                        }`}
                        title={isSaved ? 'Remove Bookmark' : 'Save Bookmark'}
                      >
                        <Bookmark size={13} fill={isSaved ? 'currentColor' : 'none'} />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={triggerPlay}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium transition-colors cursor-pointer"
                        title="Stream ad-free directly inside website"
                      >
                        <Play size={11} fill="currentColor" />
                        <span>Play on Website</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
