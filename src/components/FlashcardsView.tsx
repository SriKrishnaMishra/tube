import { useState, useEffect, useMemo } from 'react';
import {
  Brain,
  Flame,
  Plus,
  RotateCw,
  CheckCircle2,
  Trash2,
  Award,
  Sparkles,
  BookOpen,
  Play,
} from 'lucide-react';
import { ContentRecord } from '../types';
import {
  getFlashcards,
  addFlashcard,
  reviewFlashcard,
  deleteFlashcard,
  getStudyStreak,
  StudyFlashcard,
  FLASHCARDS_UPDATED_EVENT,
  FLASHCARD_DOMAINS,
} from '../utils/flashcardStorage';
import { getWatchHistory, formatDuration } from '../utils/watchHistory';
import { getCustomRoadmaps } from '../utils/roadmapStorage';

interface FlashcardsViewProps {
  records: ContentRecord[];
  onPlayInModal?: (record: ContentRecord) => void;
}

export function FlashcardsView({ records, onPlayInModal }: FlashcardsViewProps) {
  const [cards, setCards] = useState<StudyFlashcard[]>(() => getFlashcards());
  const [streak, setStreak] = useState(() => getStudyStreak());
  const [selectedDomain, setSelectedDomain] = useState<string>('All');
  const [activeIndex, setActiveIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);

  // New card form
  const [showAddForm, setShowAddForm] = useState(false);
  const [frontInput, setFrontInput] = useState('');
  const [backInput, setBackInput] = useState('');
  const [domainInput, setDomainInput] = useState<string>(FLASHCARD_DOMAINS[0]);

  useEffect(() => {
    const sync = () => {
      setCards(getFlashcards());
      setStreak(getStudyStreak());
    };
    window.addEventListener(FLASHCARDS_UPDATED_EVENT, sync);
    return () => window.removeEventListener(FLASHCARDS_UPDATED_EVENT, sync);
  }, []);

  const filteredCards = useMemo(() => {
    if (selectedDomain === 'All') return cards;
    return cards.filter((c) => c.domain === selectedDomain);
  }, [cards, selectedDomain]);

  const currentCard = filteredCards[activeIndex % Math.max(1, filteredCards.length)] || null;

  const masteredCount = useMemo(
    () => cards.filter((c) => c.status === 'mastered').length,
    [cards]
  );

  // Interview readiness breakdown across all 8 Tech Domains
  const domainReadiness = useMemo(() => {
    const history = getWatchHistory();
    const roadmaps = getCustomRoadmaps();

    return FLASHCARD_DOMAINS.map((domain) => {
      const domainCards = cards.filter((c) => c.domain === domain);
      const mastered = domainCards.filter((c) => c.status === 'mastered').length;
      const watched = history.filter((h) => h.domain === domain).length;
      const completedSteps = roadmaps
        .filter((r) => r.domain === domain)
        .reduce((acc, r) => acc + r.steps.filter((s) => s.completed).length, 0);

      // Score out of 100 based on active practice + mastered flashcards + watched modules
      const score = Math.min(
        100,
        Math.round(mastered * 22 + domainCards.length * 6 + watched * 10 + completedSteps * 18)
      );
      return {
        domain,
        cardCount: domainCards.length,
        mastered,
        watched,
        score,
      };
    });
  }, [cards]);

  const overallReadiness = useMemo(() => {
    if (domainReadiness.length === 0) return 0;
    const sum = domainReadiness.reduce((a, b) => a + b.score, 0);
    return Math.round(sum / domainReadiness.length);
  }, [domainReadiness]);

  const handleReview = (rating: 'again' | 'good' | 'mastered') => {
    if (!currentCard) return;
    const updated = reviewFlashcard(currentCard.id, rating);
    setCards(updated);
    setStreak(getStudyStreak());
    setIsFlipped(false);
    if (filteredCards.length > 1) {
      setActiveIndex((prev) => (prev + 1) % filteredCards.length);
    }
  };

  const handleCreateCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!frontInput.trim() || !backInput.trim()) return;
    addFlashcard({
      front: frontInput,
      back: backInput,
      domain: domainInput,
      category: domainInput,
    });
    setCards(getFlashcards());
    setFrontInput('');
    setBackInput('');
    setShowAddForm(false);
    setSelectedDomain('All');
    setActiveIndex(0);
    setIsFlipped(false);
  };

  const handlePlayRelatedVideo = (videoId?: string, timestamp?: number) => {
    if (!videoId || !onPlayInModal) return;
    const startTime = typeof timestamp === 'number' && timestamp >= 0 ? Math.floor(timestamp) : undefined;
    const match = records.find((r) => r.videoId === videoId);
    if (match) {
      onPlayInModal(startTime !== undefined ? { ...match, startTime } : match);
    } else {
      onPlayInModal({
        id: `fc-vid-${videoId}`,
        videoId,
        title: currentCard?.videoTitle || 'Study Concept Video',
        channel: 'DevTube Study',
        domain: currentCard?.domain || FLASHCARD_DOMAINS[0],
        category: currentCard?.category || 'Study',
        duration: 600,
        timestamp: Date.now(),
        startTime,
        source: 'search',
      });
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Header Metrics */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-zinc-200 dark:border-white/[0.08]">
        <div>
          <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Brain className="text-[#0D99FF]" size={20} strokeWidth={1.75} />
            <span>Developer Flashcards & Interview Readiness</span>
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Reinforce system design, AI, and engineering concepts with spaced-repetition flashcards across all 8 domains.
          </p>
        </div>

        <button
          onClick={() => setShowAddForm((v) => !v)}
          className="px-3.5 py-2 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Plus size={14} />
          <span>New Flashcard</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C]">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>Study Streak</span>
            <Flame size={14} strokeWidth={1.75} className="text-amber-500" />
          </div>
          <div className="text-xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100 mt-1">
            {streak.streakDays || 0} days
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
            {streak.totalReviews || 0} total reviews
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C]">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>Mastered Cards</span>
            <CheckCircle2 size={14} strokeWidth={1.75} className="text-[#10B981]" />
          </div>
          <div className="text-xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100 mt-1">
            {masteredCount} / {cards.length}
          </div>
          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-0.5">
            {cards.length > 0 ? Math.round((masteredCount / cards.length) * 100) : 0}% deck mastery
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C]">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>Interview Readiness</span>
            <Award size={14} strokeWidth={1.75} className="text-[#0D99FF]" />
          </div>
          <div className="text-xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100 mt-1">
            {overallReadiness}%
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
            Across 8 Tech Domains
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C]">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>Active Deck</span>
            <BookOpen size={14} strokeWidth={1.75} className="text-zinc-500 dark:text-zinc-400" />
          </div>
          <div className="text-xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100 mt-1">
            {filteredCards.length} cards
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
            {selectedDomain}
          </div>
        </div>
      </div>

      {/* New Flashcard Creator */}
      {showAddForm && (
        <form
          onSubmit={handleCreateCard}
          className="p-4 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] space-y-3"
        >
          <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            Create Concept Flashcard
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={frontInput}
              onChange={(e) => setFrontInput(e.target.value)}
              placeholder="Question / Prompt (e.g. How does KV caching speed up LLM decoding?)"
              className="px-3 py-2 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#0D99FF]"
            />
            <select
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              className="px-3 py-2 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-[#0D99FF]"
            >
              {FLASHCARD_DOMAINS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <textarea
            value={backInput}
            onChange={(e) => setBackInput(e.target.value)}
            rows={2}
            placeholder="Answer / Engineering Explanation..."
            className="w-full px-3 py-2 rounded-md bg-zinc-50 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#0D99FF]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3 py-1.5 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] border border-zinc-200 dark:border-white/[0.08] text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!frontInput.trim() || !backInput.trim()}
              className="px-3.5 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] disabled:opacity-40 text-white text-xs font-medium cursor-pointer"
            >
              Save Flashcard
            </button>
          </div>
        </form>
      )}

      {/* Domain Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {['All', ...FLASHCARD_DOMAINS].map((dom) => (
          <button
            key={dom}
            onClick={() => {
              setSelectedDomain(dom);
              setActiveIndex(0);
              setIsFlipped(false);
            }}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium shrink-0 border cursor-pointer transition-colors ${
              selectedDomain === dom
                ? 'bg-[#0D99FF] text-white border-[#0D99FF]'
                : 'bg-white dark:bg-[#18181C] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20'
            }`}
          >
            {dom}
          </button>
        ))}
      </div>

      {/* Main Layout: Interactive Flip Card + 8-Domain Interview Readiness Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Interactive Study Card Arena */}
        <div className="lg:col-span-7 space-y-4">
          {currentCard ? (
            <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#18181C] p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#202026] border border-zinc-200 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-200 font-medium text-[11px]">
                    {currentCard.domain}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium capitalize border ${
                      currentCard.status === 'mastered'
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                        : currentCard.status === 'learning'
                        ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                        : 'bg-zinc-100 dark:bg-[#202026] text-zinc-500 dark:text-zinc-400 border-zinc-200 dark:border-white/[0.08]'
                    }`}
                  >
                    {currentCard.status}
                  </span>
                </div>
                <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                  Card {(activeIndex % filteredCards.length) + 1} of {filteredCards.length}
                </span>
              </div>

              <div
                onClick={() => setIsFlipped((f) => !f)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setIsFlipped((f) => !f);
                  }
                }}
                className="min-h-[210px] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#141417] hover:border-[#0D99FF]/50 p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-colors"
              >
                <span className="text-xs font-medium text-[#0D99FF] mb-2.5 flex items-center gap-1.5">
                  <Sparkles size={12} />
                  <span>{isFlipped ? 'Answer & Engineering Rationale' : 'Concept Prompt (Click to Flip)'}</span>
                </span>
                <p className="text-sm sm:text-base font-medium text-zinc-900 dark:text-zinc-100 leading-relaxed max-w-xl">
                  {isFlipped ? currentCard.back : currentCard.front}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setIsFlipped((f) => !f)}
                    className="px-3 py-1.5 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] border border-zinc-200 dark:border-white/[0.08] text-xs font-medium text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCw size={13} />
                    <span>{isFlipped ? 'Show Question' : 'Reveal Answer'}</span>
                  </button>
                  {currentCard.videoId && (
                    <button
                      onClick={() => handlePlayRelatedVideo(currentCard.videoId, currentCard.timestamp)}
                      className="px-3 py-1.5 rounded-md bg-zinc-100 dark:bg-[#202026] hover:bg-zinc-200 dark:hover:bg-[#2A2A32] border border-zinc-200 dark:border-white/[0.08] text-emerald-600 dark:text-emerald-400 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play size={12} fill="currentColor" />
                      <span>
                        {typeof currentCard.timestamp === 'number' && currentCard.timestamp > 0
                          ? `Watch @ ${formatDuration(currentCard.timestamp)}`
                          : 'Watch Video'}
                      </span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleReview('again')}
                    className="px-2.5 py-1.5 rounded-md bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-medium cursor-pointer"
                  >
                    Again
                  </button>
                  <button
                    onClick={() => handleReview('good')}
                    className="px-2.5 py-1.5 rounded-md bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-medium cursor-pointer"
                  >
                    Good
                  </button>
                  <button
                    onClick={() => handleReview('mastered')}
                    className="px-3 py-1.5 rounded-md bg-[#0D99FF] hover:bg-[#0B87E0] text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 size={12} />
                    <span>Mastered</span>
                  </button>
                  <button
                    onClick={() => setCards(deleteFlashcard(currentCard.id))}
                    className="p-1.5 rounded-md text-zinc-400 hover:text-rose-500 hover:bg-zinc-100 dark:hover:bg-[#202026] cursor-pointer"
                    title="Delete card"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-10 rounded-xl border border-dashed border-zinc-300 dark:border-white/15 bg-white dark:bg-[#18181C] text-center space-y-2">
              <Brain size={24} className="text-zinc-400 mx-auto" />
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                No flashcards in this domain yet
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Click &ldquo;New Flashcard&rdquo; above or click &ldquo;Make Flashcard&rdquo; inside any video&rsquo;s AI Takeaways.
              </p>
            </div>
          )}
        </div>

        {/* 8-Domain Interview Readiness Breakdown */}
        <div className="lg:col-span-5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181C] p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between pb-2 border-b border-zinc-100 dark:border-white/[0.06]">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Award size={15} strokeWidth={1.75} className="text-[#10B981]" />
              <span>8-Domain Readiness Score</span>
            </h3>
            <span className="text-xs font-semibold tabular-nums text-[#0D99FF]">
              {overallReadiness}% Avg
            </span>
          </div>

          <div className="space-y-3">
            {domainReadiness.map((item) => (
              <div key={item.domain} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate pr-2">
                    {item.domain}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
                    {item.score}% · {item.mastered}/{item.cardCount} cards
                  </span>
                </div>
                <div className="w-full h-2 rounded-md bg-zinc-100 dark:bg-[#202026] overflow-hidden">
                  <div
                    className={`h-full rounded-md transition-all duration-300 ${
                      item.score >= 70 ? 'bg-[#10B981]' : 'bg-[#0D99FF]'
                    }`}
                    style={{ width: `${Math.max(4, item.score)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
