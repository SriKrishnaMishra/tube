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
import { getWatchHistory } from '../utils/watchHistory';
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

  const handlePlayRelatedVideo = (videoId?: string) => {
    if (!videoId || !onPlayInModal) return;
    const match = records.find((r) => r.videoId === videoId);
    if (match) {
      onPlayInModal(match);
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
        source: 'search',
      });
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header Metrics */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <Brain className="text-indigo-500" size={24} />
            <span>Developer Flashcards & Interview Readiness</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-1">
            Reinforce system design, AI, and engineering concepts with spaced-repetition flashcards across all 8 domains.
          </p>
        </div>

        <button
          onClick={() => setShowAddForm((v) => !v)}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-indigo-500/20 cursor-pointer"
        >
          <Plus size={15} />
          <span>New Flashcard</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111116]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
            <span>Study Streak</span>
            <Flame size={15} className="text-orange-500" />
          </div>
          <div className="text-2xl font-extrabold mt-1">{streak.streakDays || 0} days</div>
          <div className="text-[11px] text-slate-400 mt-0.5">{streak.totalReviews || 0} total reviews</div>
        </div>

        <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111116]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
            <span>Mastered Cards</span>
            <CheckCircle2 size={15} className="text-emerald-500" />
          </div>
          <div className="text-2xl font-extrabold mt-1">
            {masteredCount} / {cards.length}
          </div>
          <div className="text-[11px] text-emerald-500 font-medium mt-0.5">
            {cards.length > 0 ? Math.round((masteredCount / cards.length) * 100) : 0}% deck mastery
          </div>
        </div>

        <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111116]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
            <span>Interview Readiness</span>
            <Award size={15} className="text-indigo-500" />
          </div>
          <div className="text-2xl font-extrabold mt-1">{overallReadiness}%</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Across 8 Tech Domains</div>
        </div>

        <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111116]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
            <span>Active Deck</span>
            <BookOpen size={15} className="text-purple-500" />
          </div>
          <div className="text-2xl font-extrabold mt-1">{filteredCards.length} cards</div>
          <div className="text-[11px] text-slate-400 mt-0.5 truncate">{selectedDomain}</div>
        </div>
      </div>

      {/* New Flashcard Creator */}
      {showAddForm && (
        <form
          onSubmit={handleCreateCard}
          className="p-4 sm:p-5 rounded-2xl border border-indigo-500/30 bg-indigo-50/50 dark:bg-indigo-950/20 space-y-3"
        >
          <h3 className="text-xs font-bold text-indigo-700 dark:text-indigo-300 uppercase tracking-wider">
            Create Custom Concept Flashcard
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={frontInput}
              onChange={(e) => setFrontInput(e.target.value)}
              placeholder="Question / Prompt (e.g. How does KV caching speed up LLM decoding?)"
              className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#09090b] border border-slate-200 dark:border-white/10 text-xs outline-none focus:border-indigo-500"
            />
            <select
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#09090b] border border-slate-200 dark:border-white/10 text-xs outline-none focus:border-indigo-500"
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
            className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#09090b] border border-slate-200 dark:border-white/10 text-xs outline-none focus:border-indigo-500"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3.5 py-2 rounded-xl bg-white dark:bg-white/10 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!frontInput.trim() || !backInput.trim()}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
            >
              Save Flashcard
            </button>
          </div>
        </form>
      )}

      {/* Domain Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {['All', ...FLASHCARD_DOMAINS].map((dom) => (
          <button
            key={dom}
            onClick={() => {
              setSelectedDomain(dom);
              setActiveIndex(0);
              setIsFlipped(false);
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 border cursor-pointer transition-colors ${
              selectedDomain === dom
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white dark:bg-[#111116] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-white/10 hover:border-indigo-500/40'
            }`}
          >
            {dom}
          </button>
        ))}
      </div>

      {/* Main Layout: Interactive Flip Card + 8-Domain Interview Readiness Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Interactive Study Card Arena */}
        <div className="lg:col-span-7 space-y-4">
          {currentCard ? (
            <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111116] p-5 sm:p-7 shadow-xl space-y-5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-bold text-[10px]">
                    {currentCard.domain}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      currentCard.status === 'mastered'
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : currentCard.status === 'learning'
                        ? 'bg-amber-500/15 text-amber-500'
                        : 'bg-slate-500/15 text-slate-400'
                    }`}
                  >
                    {currentCard.status}
                  </span>
                </div>
                <span className="font-mono text-slate-400">
                  Card {(activeIndex % filteredCards.length) + 1} of {filteredCards.length}
                </span>
              </div>

              <div
                onClick={() => setIsFlipped((f) => !f)}
                className="min-h-[210px] rounded-2xl border border-indigo-500/25 bg-gradient-to-br from-slate-50 to-indigo-50/40 dark:from-[#0a0c14] dark:to-indigo-950/25 p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-all hover:border-indigo-500/50"
              >
                <span className="text-[10px] uppercase tracking-widest font-bold text-indigo-500 mb-3 flex items-center gap-1">
                  <Sparkles size={11} />
                  {isFlipped ? 'Answer & Engineering Rationale' : 'Concept Prompt (Tap to Flip)'}
                </span>
                <p className="text-sm sm:text-base font-semibold leading-relaxed max-w-xl">
                  {isFlipped ? currentCard.back : currentCard.front}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setIsFlipped((f) => !f)}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCw size={13} />
                    <span>{isFlipped ? 'Show Question' : 'Reveal Answer'}</span>
                  </button>
                  {currentCard.videoId && (
                    <button
                      onClick={() => handlePlayRelatedVideo(currentCard.videoId)}
                      className="px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Play size={12} fill="currentColor" />
                      <span>Watch Video</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleReview('again')}
                    className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 text-xs font-bold cursor-pointer"
                  >
                    Again
                  </button>
                  <button
                    onClick={() => handleReview('good')}
                    className="px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 text-xs font-bold cursor-pointer"
                  >
                    Good
                  </button>
                  <button
                    onClick={() => handleReview('mastered')}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                  >
                    Mastered ✓
                  </button>
                  <button
                    onClick={() => setCards(deleteFlashcard(currentCard.id))}
                    className="p-2 rounded-xl text-slate-400 hover:text-rose-500 cursor-pointer"
                    title="Delete card"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-10 rounded-3xl border border-dashed border-slate-300 dark:border-white/15 text-center space-y-2">
              <Brain size={28} className="text-slate-400 mx-auto" />
              <p className="text-sm font-semibold">No flashcards in this domain yet</p>
              <p className="text-xs text-slate-500">
                Click &ldquo;New Flashcard&rdquo; above or click &ldquo;Make Flashcard&rdquo; inside any video&rsquo;s AI Takeaways!
              </p>
            </div>
          )}
        </div>

        {/* 8-Domain Interview Readiness Breakdown */}
        <div className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111116] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Award size={16} className="text-emerald-500" />
              <span>8-Domain Readiness Score</span>
            </h3>
            <span className="text-xs font-bold text-indigo-500">{overallReadiness}% Avg</span>
          </div>

          <div className="space-y-3">
            {domainReadiness.map((item) => (
              <div key={item.domain} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium truncate pr-2">{item.domain}</span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 shrink-0">
                    {item.score}% • {item.mastered}/{item.cardCount} cards
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-500"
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
