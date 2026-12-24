import { ContentRecord } from '../types';
import { isDeveloperContent } from '../taxonomy';

export type DeveloperRoleTrack = 'all' | 'software' | 'backend' | 'frontend' | 'agents';

export const DEVELOPER_ROLE_TRACKS: {
  id: DeveloperRoleTrack;
  label: string;
  description: string;
}[] = [
  { id: 'all', label: 'All Roles', description: 'Every developer channel & video' },
  { id: 'software', label: 'Software Dev', description: 'DSA, full courses, clean code & engineering' },
  { id: 'backend', label: 'Backend Dev', description: 'APIs, distributed systems, databases & cloud' },
  { id: 'frontend', label: 'Frontend Dev', description: 'React, Next.js, TypeScript, CSS & UI' },
  { id: 'agents', label: 'AI & Agent Builders', description: 'LLMs, LangGraph, RAG & autonomous agents' },
];

export function isLiveYouTubeUpload(record: Pick<ContentRecord, 'id' | 'tags'>): boolean {
  if (String(record.id || '').startsWith('live-')) return true;
  return Array.isArray(record.tags) && (
    record.tags.includes('live-upload') || record.tags.includes('youtube-realtime')
  );
}

/**
 * Identifies vertical YouTube Shorts (duration <= 60s, /shorts/ URL, or #shorts tag)
 * so 16:9 shelves can filter them out and route them into dedicated 9:16 Shorts views.
 */
export function isShortVideo(record: {
  duration?: number;
  url?: string;
  title?: string;
  tags?: string[];
}): boolean {
  const dur = Number(record.duration || 0);
  const url = String(record.url || '').toLowerCase();
  const title = String(record.title || '').toLowerCase();
  const tags = Array.isArray(record.tags) ? record.tags.join(' ').toLowerCase() : '';
  return (
    (dur > 0 && dur <= 60) ||
    url.includes('/shorts/') ||
    title.includes('#shorts') ||
    /\bshorts?\b/.test(tags)
  );
}

const CASUAL_STREAM_RE =
  /\b(lets\s+catch\s+up|let'?s\s+catch\s+up|live\s+streaming|i\s+am\s+game\s+dev|we\s+make\s+unreal\s+game|chill\s+stream|gaming\s+stream|q\s*&\s*a\s+stream|unboxing|vlog)\b/i;

/**
 * Flags casual chat streams or non-engineering livestreams so developers can filter them out of curated feeds.
 */
export function isCasualLivestream(record: { title?: string }): boolean {
  return CASUAL_STREAM_RE.test(String(record.title || ''));
}

/**
 * Evaluates whether a video meets Strict Tech Only rules (blocking casual streams, consumer scam
 * explainers, lifestyle vlogs, and fluff roadmaps lacking technical stack signals).
 */
export function isStrictTechEligible(record: {
  title?: string;
  channel?: string;
  tags?: string[];
  description?: string;
}): boolean {
  if (isCasualLivestream(record)) return false;
  return isDeveloperContent(
    String(record.title || ''),
    String(record.channel || ''),
    Array.isArray(record.tags) ? record.tags : [],
    String(record.description || ''),
    true
  );
}

/**
 * Normalizes a creator name or handle for strict equality matching without substring collisions.
 */
export function normalizeCreatorToken(value?: string | null): string {
  return String(value || '')
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Matches a video record accurately against a curated/tracked channel via canonical channelId,
 * normalized handle, or normalized creator name (preventing short-token substring false positives).
 */
export function doesRecordMatchChannel(
  record: { channel?: string; channelId?: string; handle?: string },
  targetChannel: { name?: string; handle?: string; youtubeChannelId?: string }
): boolean {
  const recCid = String(record.channelId || '').trim();
  const chanCid = String(targetChannel.youtubeChannelId || '').trim();
  if (recCid && chanCid) {
    return recCid === chanCid;
  }

  const recHandle = String(record.handle || '').toLowerCase().replace(/^@+/, '').trim();
  const chanHandle = String(targetChannel.handle || '').toLowerCase().replace(/^@+/, '').trim();
  if (recHandle && chanHandle && recHandle === chanHandle) {
    return true;
  }

  const recName = normalizeCreatorToken(record.channel);
  const chanName = normalizeCreatorToken(targetChannel.name);
  if (!recName || !chanName) return false;
  if (recName === chanName) return true;

  // Compact handle-without-spaces match (e.g. "CodeWithHarry" vs "codewithharry")
  const recCompact = recName.replace(/\s+/g, '');
  const chanCompact = chanName.replace(/\s+/g, '');
  if (recCompact === chanCompact || (chanHandle && recCompact === chanHandle.replace(/[^a-z0-9]/g, ''))) {
    return true;
  }

  // Only allow safe multi-word prefix/phrase containment when channel name is sufficiently specific
  if (chanName.length >= 6) {
    const escaped = chanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`).test(recName);
  }
  return false;
}

export function formatRelativeUploadAge(timestamp?: number): string {
  if (!timestamp || timestamp <= 0) return 'Recent';
  const diffMs = Math.max(0, Date.now() - timestamp);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return '1d ago';
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

export function matchesDeveloperRoleTrack(
  item: {
    title?: string;
    name?: string;
    channel?: string;
    domain?: string;
    category?: string;
    description?: string;
    tags?: string[];
  },
  track: DeveloperRoleTrack
): boolean {
  if (track === 'all') return true;
  const hay = [
    item.title,
    item.name,
    item.channel,
    item.domain,
    item.category,
    item.description,
    ...(item.tags || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (track === 'agents') {
    return /(agent|agentic|langchain|langgraph|autogen|crewai|mcp|rag|llm|gpt|openai|anthropic|claude|gemini|ollama|hugging|prompt|ai engineering|neural|transformer|deep learning|machine learning|krish naik|karpathy|ebbelaar|witteveen|cole medin)/.test(
      hay
    );
  }
  if (track === 'backend') {
    return /(backend|back-end|api|microservice|distributed|system design|database|sql|postgres|redis|kafka|docker|kubernetes|k8s|aws|cloud|devops|node\.?js|fastapi|django|golang|rust|java|spring|auth|sso|nginx|server|piyush garg|hussein nasser|bytebytego|primeagen|nana|networkchuck)/.test(
      hay
    );
  }
  if (track === 'frontend') {
    return /(frontend|front-end|react|next\.?js|vue|svelte|angular|tailwind|css|html|ui|ux|design|browser|dom|vite|typescript|javascript|kevin powell|web dev simplified|chai aur code|net ninja|traversy|javascript mastery|designcourse|codevolution|theo|t3\.gg)/.test(
      hay
    );
  }
  // software
  return /(software|dsa|leetcode|algorithm|data structure|clean code|testing|git|python|c\+\+|java|programming|crashcourse|neetcode|freecodecamp|fireship|codewithharry|mosh|brocode|kunal)/.test(
    hay
  );
}
