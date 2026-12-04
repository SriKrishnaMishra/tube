import { CurriculumRoadmap, RoadmapStep, ContentRecord } from '../types';

const STORAGE_KEY = 'devtube_custom_roadmaps_v1';
const ROADMAP_UPDATE_EVENT = 'devtube-roadmaps-updated';

export const DEFAULT_ROADMAPS: CurriculumRoadmap[] = [
  {
    id: 'roadmap-ai-architect-2026',
    title: '🤖 2026 Generative AI & LLM Systems Architect',
    description: 'Comprehensive roadmap to master neural networks, transformer architectures, vector databases, and production agentic pipelines.',
    domain: 'AI & Machine Learning',
    targetRole: 'AI/ML Systems Engineer',
    createdAt: Date.now() - 86400000 * 5,
    updatedAt: Date.now() - 86400000 * 1,
    steps: [
      {
        id: 'step-1',
        videoId: 'aircAruvnKk',
        title: 'Neural networks visualized - Deep Learning from Scratch',
        channel: '3Blue1Brown',
        thumbnailUrl: 'https://i.ytimg.com/vi/aircAruvnKk/hqdefault.jpg',
        category: 'Deep Learning (CNN, RNN, Transformers)',
        duration: 1140,
        completed: true,
        notes: 'Core backpropagation and gradient descent fundamentals.',
        addedAt: Date.now() - 86400000 * 5,
      },
      {
        id: 'step-2',
        videoId: 'kCc8FmEb1nY',
        title: 'Building GPT from scratch: Let’s reproduce GPT-2',
        channel: 'Andrej Karpathy',
        thumbnailUrl: 'https://i.ytimg.com/vi/kCc8FmEb1nY/hqdefault.jpg',
        category: 'Generative AI, LLMs & Foundation Models',
        duration: 7200,
        completed: false,
        notes: 'Full multi-head self-attention and transformer implementation.',
        addedAt: Date.now() - 86400000 * 4,
      },
      {
        id: 'step-3',
        videoId: 'fNk_zzaMoSs',
        title: 'Linear algebra for ML - Complete Masterclass',
        channel: '3Blue1Brown',
        thumbnailUrl: 'https://i.ytimg.com/vi/fNk_zzaMoSs/hqdefault.jpg',
        category: 'Machine Learning fundamentals',
        duration: 940,
        completed: false,
        notes: 'Matrix multiplications, dot products, and projections in vector spaces.',
        addedAt: Date.now() - 86400000 * 3,
      },
      {
        id: 'step-4',
        videoId: 'JxgmHe2NyeY',
        title: 'LangChain & Vector Databases for Production LLM Apps',
        channel: 'Krish Naik',
        thumbnailUrl: 'https://i.ytimg.com/vi/JxgmHe2NyeY/hqdefault.jpg',
        category: 'Generative AI, LLMs & Foundation Models',
        duration: 1820,
        completed: false,
        notes: 'ChromaDB, Pinecone, and RAG retrieval pipelines.',
        addedAt: Date.now() - 86400000 * 2,
      },
    ],
  },
  {
    id: 'roadmap-system-design-2026',
    title: '🏛️ System Design & Distributed Architecture Mastery',
    description: 'Master microservices, distributed caching, database indexing, and high-availability patterns for FAANG+ senior software engineers.',
    domain: 'Software Engineering Practice',
    targetRole: 'Staff Software Engineer / Solutions Architect',
    createdAt: Date.now() - 86400000 * 4,
    updatedAt: Date.now() - 86400000 * 1,
    steps: [
      {
        id: 'step-sd-1',
        videoId: 'i7twT3x5yv8',
        title: 'System Design Interview: An Insider’s Guide Architecture',
        channel: 'ByteByteGo',
        thumbnailUrl: 'https://i.ytimg.com/vi/i7twT3x5yv8/hqdefault.jpg',
        category: 'System Design Interview (HLD & LLD)',
        duration: 1250,
        completed: true,
        notes: 'Rate limiters, consistent hashing, and CDN edge caching.',
        addedAt: Date.now() - 86400000 * 4,
      },
      {
        id: 'step-sd-2',
        videoId: 'Jemuod4wKWo',
        title: 'Database Indexing & B-Trees Explained Simply',
        channel: 'Hussein Nasser',
        thumbnailUrl: 'https://i.ytimg.com/vi/Jemuod4wKWo/hqdefault.jpg',
        category: 'SQL Databases (PostgreSQL, MySQL)',
        duration: 1450,
        completed: false,
        notes: 'Why B-Trees power relational indexes and disk I/O bottlenecks.',
        addedAt: Date.now() - 86400000 * 3,
      },
      {
        id: 'step-sd-3',
        videoId: 'SvjdJoNPcHs',
        title: 'Microservices Design Patterns: Saga, CQRS & Event Sourcing',
        channel: 'ByteByteGo',
        thumbnailUrl: 'https://i.ytimg.com/vi/SvjdJoNPcHs/hqdefault.jpg',
        category: 'System Design Interview (HLD & LLD)',
        duration: 980,
        completed: false,
        notes: 'Distributed transactions and event-driven architectures with Kafka.',
        addedAt: Date.now() - 86400000 * 2,
      },
    ],
  },
];

/**
 * Get all user roadmaps from localStorage
 */
export function getCustomRoadmaps(): CurriculumRoadmap[] {
  if (typeof window === 'undefined') return DEFAULT_ROADMAPS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_ROADMAPS));
      return DEFAULT_ROADMAPS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_ROADMAPS;
  } catch (err) {
    console.warn('[roadmapStorage] Failed to read roadmaps:', err);
    return DEFAULT_ROADMAPS;
  }
}

/**
 * Save all roadmaps
 */
export function saveCustomRoadmaps(roadmaps: CurriculumRoadmap[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(roadmaps));
    window.dispatchEvent(new CustomEvent(ROADMAP_UPDATE_EVENT));
  } catch (err) {
    console.warn('[roadmapStorage] Failed to save roadmaps:', err);
  }
}

/**
 * Create a new roadmap
 */
export function createRoadmap(data: {
  title: string;
  description: string;
  domain: string;
  targetRole: string;
}): CurriculumRoadmap {
  const roadmaps = getCustomRoadmaps();
  const newRoadmap: CurriculumRoadmap = {
    id: `roadmap-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
    title: data.title.trim(),
    description: data.description.trim() || 'Custom developer learning curriculum',
    domain: data.domain || 'Software Development',
    targetRole: data.targetRole.trim() || 'Software Engineer',
    steps: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  const updated = [newRoadmap, ...roadmaps];
  saveCustomRoadmaps(updated);
  return newRoadmap;
}

/**
 * Add a video step to a roadmap
 */
export function addStepToRoadmap(
  roadmapId: string,
  record: ContentRecord,
  notes?: string
): void {
  const roadmaps = getCustomRoadmaps();
  const target = roadmaps.find((r) => r.id === roadmapId);
  if (!target) return;

  const newStep: RoadmapStep = {
    id: `step-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
    videoId: record.videoId,
    title: record.title,
    channel: record.channel,
    thumbnailUrl: record.thumbnailUrl || `https://i.ytimg.com/vi/${record.videoId}/hqdefault.jpg`,
    category: record.category,
    duration: record.duration,
    completed: false,
    notes: notes || '',
    addedAt: Date.now(),
  };

  target.steps.push(newStep);
  target.updatedAt = Date.now();
  saveCustomRoadmaps(roadmaps);
}

/**
 * Toggle completion of a step
 */
export function toggleStepCompletion(roadmapId: string, stepId: string): boolean {
  const roadmaps = getCustomRoadmaps();
  const target = roadmaps.find((r) => r.id === roadmapId);
  if (!target) return false;

  const step = target.steps.find((s) => s.id === stepId);
  if (!step) return false;

  step.completed = !step.completed;
  target.updatedAt = Date.now();
  saveCustomRoadmaps(roadmaps);
  return !!step.completed;
}

/**
 * Delete a step from a roadmap
 */
export function deleteStepFromRoadmap(roadmapId: string, stepId: string): void {
  const roadmaps = getCustomRoadmaps();
  const target = roadmaps.find((r) => r.id === roadmapId);
  if (!target) return;

  target.steps = target.steps.filter((s) => s.id !== stepId);
  target.updatedAt = Date.now();
  saveCustomRoadmaps(roadmaps);
}

/**
 * Delete an entire roadmap
 */
export function deleteRoadmap(roadmapId: string): void {
  const roadmaps = getCustomRoadmaps().filter((r) => r.id !== roadmapId);
  saveCustomRoadmaps(roadmaps);
}

/**
 * Convert a RoadmapStep to ContentRecord for VideoPlayerModal playback
 */
export function stepToContentRecord(step: RoadmapStep): ContentRecord {
  return {
    id: step.id,
    videoId: step.videoId,
    title: step.title,
    channel: step.channel,
    category: step.category || 'Curriculum Step',
    domain: 'Custom Roadmap',
    duration: step.duration,
    thumbnailUrl: step.thumbnailUrl,
    timestamp: step.addedAt,
    source: 'home',
    url: `https://www.youtube.com/watch?v=${step.videoId}`,
  };
}
