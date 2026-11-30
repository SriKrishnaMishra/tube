import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import confetti from 'canvas-confetti';
import {
  Map,
  Plus,
  Play,
  CheckCircle2,
  Circle,
  Trash2,
  Download,
  Upload,
  ArrowUp,
  ArrowDown,
  Sparkles,
  Clock,
  BookOpen,
  Target,
  Search,
  X,
  ShieldCheck,
} from 'lucide-react';
import { CurriculumRoadmap, RoadmapStep, ContentRecord } from '../types';
import {
  getCustomRoadmaps,
  saveCustomRoadmaps,
  createRoadmap,
  addStepToRoadmap,
  toggleStepCompletion,
  deleteStepFromRoadmap,
  deleteRoadmap,
  stepToContentRecord,
} from '../utils/roadmapStorage';
import { extractYouTubeVideoId, fetchYouTubeOEmbed } from '../universalYouTubeSearch';
import { formatDuration } from '../utils/watchHistory';
import { getVideoThumbnail, handleThumbnailError } from '../utils/thumbnailHelper';

interface RoadmapBuilderProps {
  records: ContentRecord[];
  onPlayInModal?: (record: ContentRecord) => void;
}

export function RoadmapBuilder({ records, onPlayInModal }: RoadmapBuilderProps) {
  const [roadmaps, setRoadmaps] = useState<CurriculumRoadmap[]>(() => getCustomRoadmaps());
  const [activeRoadmapId, setActiveRoadmapId] = useState<string>(() => {
    const list = getCustomRoadmaps();
    return list[0]?.id || '';
  });

  // Create Roadmap Modal/Form
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newRole, setNewRole] = useState('Full-Stack & AI Engineer');
  const [newDomain, setNewDomain] = useState('AI & Machine Learning');

  // Add Video to Roadmap
  const [showAddVideoModal, setShowAddVideoModal] = useState(false);
  const [videoInput, setVideoInput] = useState('');
  const [videoNotes, setVideoNotes] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  // Sync state with storage
  useEffect(() => {
    const handleUpdate = () => {
      const fresh = getCustomRoadmaps();
      setRoadmaps(fresh);
      if (!fresh.some((r) => r.id === activeRoadmapId) && fresh.length > 0) {
        setActiveRoadmapId(fresh[0].id);
      }
    };
    window.addEventListener('devtube-roadmaps-updated', handleUpdate);
    return () => window.removeEventListener('devtube-roadmaps-updated', handleUpdate);
  }, [activeRoadmapId]);

  const activeRoadmap = roadmaps.find((r) => r.id === activeRoadmapId) || roadmaps[0];

  const handleCreateNewRoadmap = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const created = createRoadmap({
      title: newTitle,
      description: newDesc,
      domain: newDomain,
      targetRole: newRole,
    });
    setRoadmaps(getCustomRoadmaps());
    setActiveRoadmapId(created.id);
    setNewTitle('');
    setNewDesc('');
    setShowCreateModal(false);
  };

  const handleToggleStep = (stepId: string) => {
    if (!activeRoadmap) return;
    const isNowCompleted = toggleStepCompletion(activeRoadmap.id, stepId);
    const updated = getCustomRoadmaps();
    setRoadmaps(updated);

    if (isNowCompleted) {
      confetti({
        particleCount: 50,
        spread: 60,
        origin: { y: 0.7 },
        colors: ['#6366f1', '#10b981', '#f59e0b', '#ec4899'],
      });
    }
  };

  const handleMoveStep = (stepIndex: number, direction: 'up' | 'down') => {
    if (!activeRoadmap) return;
    const steps = [...activeRoadmap.steps];
    const targetIndex = direction === 'up' ? stepIndex - 1 : stepIndex + 1;
    if (targetIndex < 0 || targetIndex >= steps.length) return;

    const temp = steps[stepIndex];
    steps[stepIndex] = steps[targetIndex];
    steps[targetIndex] = temp;

    const updatedRoadmaps = roadmaps.map((r) =>
      r.id === activeRoadmap.id ? { ...r, steps, updatedAt: Date.now() } : r
    );
    saveCustomRoadmaps(updatedRoadmaps);
    setRoadmaps(updatedRoadmaps);
  };

  const handleDeleteStep = (stepId: string) => {
    if (!activeRoadmap) return;
    deleteStepFromRoadmap(activeRoadmap.id, stepId);
    setRoadmaps(getCustomRoadmaps());
  };

  const handleDeleteActiveRoadmap = () => {
    if (!activeRoadmap) return;
    if (confirm(`Delete curriculum roadmap "${activeRoadmap.title}"?`)) {
      deleteRoadmap(activeRoadmap.id);
      const remaining = getCustomRoadmaps();
      setRoadmaps(remaining);
      setActiveRoadmapId(remaining[0]?.id || '');
    }
  };

  const handleAddVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoadmap || !videoInput.trim()) return;
    setAddError(null);

    const input = videoInput.trim();
    const vidId = extractYouTubeVideoId(input) || (input.length === 11 && !input.includes(' ') ? input : null);

    if (!vidId) {
      // Check catalog by title
      const found = records.find((r) => r.title.toLowerCase().includes(input.toLowerCase()));
      if (found) {
        addStepToRoadmap(activeRoadmap.id, found, videoNotes);
        setRoadmaps(getCustomRoadmaps());
        setVideoInput('');
        setVideoNotes('');
        setShowAddVideoModal(false);
        return;
      }
      setAddError('Please enter a valid YouTube URL, 11-char Video ID, or match a catalog title.');
      return;
    }

    // Try fetching YouTube title
    let title = `Custom Masterclass (${vidId})`;
    let channel = 'YouTube Instructor';
    try {
      const oembed = await fetchYouTubeOEmbed(vidId);
      if (oembed?.title) {
        title = oembed.title;
        channel = oembed.author || channel;
      }
    } catch {}

    const rec: ContentRecord = {
      id: `roadmap-vid-${vidId}-${Date.now()}`,
      videoId: vidId,
      title,
      channel,
      category: activeRoadmap.domain,
      domain: activeRoadmap.domain,
      thumbnailUrl: `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
      timestamp: Date.now(),
      source: 'search',
    };

    addStepToRoadmap(activeRoadmap.id, rec, videoNotes);
    setRoadmaps(getCustomRoadmaps());
    setVideoInput('');
    setVideoNotes('');
    setShowAddVideoModal(false);
  };

  const handleExportJSON = () => {
    if (!activeRoadmap) return;
    const blob = new Blob([JSON.stringify(activeRoadmap, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeRoadmap.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const parsed = JSON.parse(evt.target?.result as string);
        if (parsed && parsed.title && Array.isArray(parsed.steps)) {
          const freshId = `roadmap-imported-${Date.now()}`;
          const imported: CurriculumRoadmap = {
            ...parsed,
            id: freshId,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          const updated = [imported, ...roadmaps];
          saveCustomRoadmaps(updated);
          setRoadmaps(updated);
          setActiveRoadmapId(freshId);
        }
      } catch (err) {
        alert('Could not parse imported roadmap JSON file.');
      }
    };
    reader.readAsText(file);
  };

  // Metrics
  const totalSteps = activeRoadmap?.steps.length || 0;
  const completedSteps = activeRoadmap?.steps.filter((s) => s.completed).length || 0;
  const progressPercent = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;
  const totalDurationSecs = activeRoadmap?.steps.reduce((acc, s) => acc + (s.duration || 600), 0) || 0;

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-600 to-purple-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/20">
              <Map size={18} />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Curriculum Roadmaps</h2>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[11px] font-medium">
              <ShieldCheck size={12} />
              In-Portal Streaming
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-1">
            Build, track, and master custom sequential developer curricula with zero video ads.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <label className="px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-[#111116] border border-slate-200 dark:border-white/10 hover:border-indigo-500/40 text-slate-700 dark:text-gray-300 transition-colors flex items-center gap-1.5 cursor-pointer">
            <Upload size={13} />
            <span>Import JSON</span>
            <input type="file" accept=".json" onChange={handleImportJSON} className="hidden" />
          </label>

          <button
            onClick={() => setShowCreateModal(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm shadow-indigo-600/30"
          >
            <Plus size={14} />
            <span>New Roadmap</span>
          </button>
        </div>
      </div>

      {/* Roadmap Tabs Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {roadmaps.map((r) => {
          const isSelected = r.id === activeRoadmapId;
          const rTotal = r.steps.length;
          const rDone = r.steps.filter((s) => s.completed).length;
          const rPct = rTotal > 0 ? Math.round((rDone / rTotal) * 100) : 0;

          return (
            <button
              key={r.id}
              onClick={() => setActiveRoadmapId(r.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border flex items-center gap-2 ${
                isSelected
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-600/20'
                  : 'bg-white dark:bg-[#111116] text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-white/[0.08] hover:border-indigo-500/40'
              }`}
            >
              <span>{r.title}</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono ${
                  isSelected
                    ? 'bg-white/20 text-white'
                    : 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                }`}
              >
                {rDone}/{rTotal} ({rPct}%)
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Roadmap Hero Overview */}
      {activeRoadmap && (
        <div className="p-4 sm:p-6 rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white dark:bg-[#11131c] shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/25 text-xs font-medium flex items-center gap-1">
                  <Target size={12} />
                  <span>{activeRoadmap.targetRole}</span>
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-gray-300 text-xs font-mono">
                  {activeRoadmap.domain}
                </span>
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">{activeRoadmap.title}</h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-gray-300 max-w-2xl leading-relaxed">
                {activeRoadmap.description}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setShowAddVideoModal(true)}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Plus size={14} />
                <span>Add Step</span>
              </button>
              <button
                onClick={handleExportJSON}
                className="p-2 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-gray-200 transition-colors border border-slate-200 dark:border-white/10 cursor-pointer"
                title="Export this curriculum as JSON"
              >
                <Download size={14} />
              </button>
              <button
                onClick={handleDeleteActiveRoadmap}
                className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 transition-colors border border-rose-500/20 cursor-pointer"
                title="Delete this roadmap"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>

          {/* Progress Bar & Stats */}
          <div className="pt-2 border-t border-slate-100 dark:border-white/[0.06] grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
            <div className="sm:col-span-2 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-700 dark:text-gray-300 flex items-center gap-1.5">
                  <Sparkles size={13} className="text-amber-500" />
                  <span>Curriculum Mastery</span>
                </span>
                <span className="text-indigo-600 dark:text-indigo-400 font-mono">
                  {completedSteps} of {totalSteps} Steps Complete ({progressPercent}%)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-start sm:justify-end gap-3 text-xs text-slate-500 dark:text-gray-400 font-medium flex-wrap">
              <div className="flex items-center gap-1.5">
                <Clock size={14} className="text-amber-500" />
                <span>Est. {Math.round(totalDurationSecs / 3600)}h {Math.round((totalDurationSecs % 3600) / 60)}m</span>
              </div>
              <div className="flex items-center gap-1.5">
                <BookOpen size={14} className="text-indigo-500" />
                <span>{totalSteps} Masterclasses</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sequential Steps Timeline */}
      {activeRoadmap && activeRoadmap.steps.length === 0 ? (
        <div className="p-12 text-center rounded-3xl border border-dashed border-indigo-500/30 bg-indigo-50/20 dark:bg-white/[0.01] space-y-3">
          <BookOpen size={32} className="mx-auto text-indigo-400 opacity-60" />
          <h4 className="text-sm font-bold">No steps in this roadmap yet</h4>
          <p className="text-xs text-gray-500 max-w-sm mx-auto">
            Add YouTube courses or catalog videos to construct your step-by-step developer learning pathway.
          </p>
          <button
            onClick={() => setShowAddVideoModal(true)}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow"
          >
            <Plus size={14} />
            <span>Add First Video</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-gray-400 px-1">
            <span>Sequential Learning Journey</span>
            <span>Use arrows to re-order • Check circle to mark mastered</span>
          </div>

          {activeRoadmap?.steps.map((step, idx) => {
            const playRecord = stepToContentRecord(step);

            return (
              <div
                key={step.id}
                className={`p-3.5 sm:p-4 rounded-2xl border transition-all duration-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  step.completed
                    ? 'border-emerald-500/40 bg-emerald-950/15 dark:bg-emerald-950/10'
                    : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#111116] hover:border-indigo-500/40'
                }`}
              >
                <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                  {/* Mastery Toggle Checkbox */}
                  <button
                    onClick={() => handleToggleStep(step.id)}
                    className="mt-1 sm:mt-0 text-slate-400 hover:text-emerald-500 transition-colors cursor-pointer shrink-0"
                    title={step.completed ? 'Mark unmastered' : 'Mark mastered (celebrate!)'}
                  >
                    {step.completed ? (
                      <CheckCircle2 size={22} className="text-emerald-500" />
                    ) : (
                      <Circle size={22} />
                    )}
                  </button>

                  {/* Thumbnail with direct play trigger */}
                  <div
                    onClick={() => onPlayInModal && onPlayInModal(playRecord)}
                    className="relative w-28 sm:w-32 aspect-video rounded-xl bg-black overflow-hidden shrink-0 cursor-pointer group shadow"
                  >
                    <img
                      src={getVideoThumbnail(step)}
                      alt={step.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      onError={(e) => handleThumbnailError(e, step.videoId)}
                    />
                    <div className="absolute inset-0 bg-black/30 group-hover:bg-black/0 transition-colors" />
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-lg">
                        <Play size={12} fill="white" className="ml-0.5" />
                      </div>
                    </div>
                    {step.duration && (
                      <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-[9px] font-mono text-white">
                        {formatDuration(step.duration)}
                      </span>
                    )}
                  </div>

                  {/* Info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-400 font-bold border border-indigo-500/30">
                        Step {idx + 1}
                      </span>
                      <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400 truncate">
                        {step.channel}
                      </span>
                      {step.category && (
                        <span className="text-[10px] text-slate-400 dark:text-zinc-500 hidden md:inline">
                          • {step.category}
                        </span>
                      )}
                    </div>
                    <h4
                      onClick={() => onPlayInModal && onPlayInModal(playRecord)}
                      className={`text-sm font-bold line-clamp-2 cursor-pointer transition-colors ${
                        step.completed
                          ? 'line-through text-slate-500 dark:text-zinc-500'
                          : 'text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400'
                      }`}
                    >
                      {step.title}
                    </h4>
                    {step.notes && (
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 italic line-clamp-1">
                        &ldquo;{step.notes}&rdquo;
                      </p>
                    )}
                  </div>
                </div>

                {/* Step Actions: Move Up / Down, Play, Delete */}
                <div className="flex items-center justify-end gap-1.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-white/5">
                  <button
                    onClick={() => handleMoveStep(idx, 'up')}
                    disabled={idx === 0}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-20 cursor-pointer"
                    title="Move step up"
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    onClick={() => handleMoveStep(idx, 'down')}
                    disabled={idx === activeRoadmap.steps.length - 1}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-20 cursor-pointer"
                    title="Move step down"
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    onClick={() => handleDeleteStep(step.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer transition-colors"
                    title="Remove step"
                  >
                    <Trash2 size={14} />
                  </button>
                  {onPlayInModal && (
                    <button
                      onClick={() => onPlayInModal(playRecord)}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-sm ml-1"
                    >
                      <Play size={11} fill="currentColor" />
                      <span>Stream</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Create Roadmap */}
      {showCreateModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[99999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-3xl border border-indigo-500/30 bg-[#0c0d18] text-white p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold flex items-center gap-2">
                <Plus size={16} className="text-indigo-400" />
                <span>Create New Developer Roadmap</span>
              </h3>
              <button onClick={() => setShowCreateModal(false)} className="text-gray-400 hover:text-white">
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateNewRoadmap} className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-400 mb-1 font-medium">Roadmap Title</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. 2026 Microservices & Distributed Systems Mastery"
                  className="w-full p-2.5 rounded-xl bg-black/60 border border-white/10 text-white outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-gray-400 mb-1 font-medium">Target Role</label>
                <input
                  type="text"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="e.g. Senior Backend Engineer / AI Architect"
                  className="w-full p-2.5 rounded-xl bg-black/60 border border-white/10 text-white outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-gray-400 mb-1 font-medium">Domain</label>
                <select
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-black/60 border border-white/10 text-white outline-none focus:border-indigo-500"
                >
                  <option value="AI & Machine Learning">AI & Machine Learning</option>
                  <option value="Cloud & DevOps">Cloud & DevOps</option>
                  <option value="Web Development">Web Development</option>
                  <option value="Software Engineering Practice">Software Engineering Practice</option>
                  <option value="Programming Languages">Programming Languages</option>
                  <option value="Security & Data">Security & Data</option>
                  <option value="Mobile Development">Mobile Development</option>
                </select>
              </div>

              <div>
                <label className="block text-gray-400 mb-1 font-medium">Description & Learning Objectives</label>
                <textarea
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  rows={3}
                  placeholder="What will developers accomplish after completing this curriculum?"
                  className="w-full p-2.5 rounded-xl bg-black/60 border border-white/10 text-white outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-3 py-1.5 rounded-lg text-gray-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer"
                >
                  Create Roadmap
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: Add Video Step */}
      {showAddVideoModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[99999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-3xl border border-indigo-500/30 bg-[#0c0d18] text-white p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold flex items-center gap-2">
                <Plus size={16} className="text-indigo-400" />
                <span>Add Video to Curriculum</span>
              </h3>
              <button onClick={() => setShowAddVideoModal(false)} className="text-gray-400 hover:text-white">
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleAddVideo} className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-400 mb-1 font-medium">YouTube URL, 11-char ID, or Search Query</label>
                <input
                  type="text"
                  required
                  value={videoInput}
                  onChange={(e) => setVideoInput(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=... or title query"
                  className="w-full p-2.5 rounded-xl bg-black/60 border border-white/10 text-white font-mono outline-none focus:border-indigo-500"
                />
                {addError && <p className="text-[11px] text-rose-400 mt-1">{addError}</p>}
              </div>

              <div>
                <label className="block text-gray-400 mb-1 font-medium">Curriculum Notes / Takeaway Goal</label>
                <input
                  type="text"
                  value={videoNotes}
                  onChange={(e) => setVideoNotes(e.target.value)}
                  placeholder="e.g. Master transformer self-attention and positional embeddings"
                  className="w-full p-2.5 rounded-xl bg-black/60 border border-white/10 text-white outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddVideoModal(false)}
                  className="px-3 py-1.5 rounded-lg text-gray-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer"
                >
                  Add Step
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
