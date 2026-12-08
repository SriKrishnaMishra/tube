// Ultra-Fast In-Memory Search Engine with Instant YouTube Redirection & Alias Expansion
import { ContentRecord } from './types';
import { extractYouTubeVideoId } from './universalYouTubeSearch';

export interface SearchResult {
  record: ContentRecord;
  relevanceScore: number;
  highlightField: 'title' | 'category' | 'channel' | 'domain' | 'tag' | 'direct';
  directYouTubeUrl: string;
}

const COMMON_ALIASES: Record<string, string[]> = {
  '100s': ['100', 'seconds', '100s', '100 seconds'],
  '100seconds': ['100', 'seconds', '100s', '100 seconds'],
  'k8s': ['kubernetes', 'k8s', 'containers'],
  'k8': ['kubernetes', 'k8s'],
  'docker': ['docker', 'containers', 'containerization'],
  'py': ['python', 'py'],
  'python': ['python', 'py'],
  'js': ['javascript', 'js'],
  'javascript': ['javascript', 'js'],
  'ts': ['typescript', 'ts'],
  'typescript': ['typescript', 'ts'],
  'cpp': ['c++', 'cpp'],
  'c++': ['c++', 'cpp'],
  'csharp': ['c#', 'csharp'],
  'c#': ['c#', 'csharp'],
  'go': ['go', 'golang'],
  'golang': ['golang', 'go'],
  'ml': ['machine learning', 'ml', 'deep learning'],
  'ai': ['artificial intelligence', 'generative ai', 'llm', 'ai', 'karpathy'],
  'llm': ['llm', 'large language model', 'generative ai', 'gpt'],
  'react': ['react', 'react 19', 'reactjs'],
  'nextjs': ['next.js', 'nextjs', 'next'],
  'next.js': ['next.js', 'nextjs'],
  'node': ['node.js', 'nodejs', 'node'],
  'nodejs': ['node.js', 'nodejs', 'node'],
  'db': ['database', 'sql', 'postgres', 'mongodb'],
  'dsa': ['dsa', 'algorithms', 'data structures', 'leetcode', 'blind 75'],
  'tf': ['terraform', 'iac'],
};

const SHORT_TECH_TOKENS = new Set(['c', 'r', 'go', 'ai', 'ml', 'db', 'ui', 'ux', 'os', 'io', 'qa', 'js', 'ts', 'py', 'ci', 'cd']);

function normalizeCompact(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Lightweight bounded Levenshtein check for minor search typos (distance <= 1 for len>=4, <=2 for len>=7).
 */
function isBoundedEditMatch(a: string, b: string, maxDist: number): boolean {
  const lenDiff = Math.abs(a.length - b.length);
  if (lenDiff > maxDist) return false;
  if (a === b) return true;

  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > maxDist) return false;
    [prev, curr] = [curr, prev];
  }
  return prev[b.length] <= maxDist;
}

function isFuzzyTokenMatch(queryTok: string, targetWords: string[]): boolean {
  if (queryTok.length < 3) return false;
  const maxDist = queryTok.length >= 7 ? 2 : queryTok.length >= 4 ? 1 : 0;
  for (const w of targetWords) {
    if (w.startsWith(queryTok)) return true;
    if (maxDist > 0 && w.length >= 3 && isBoundedEditMatch(queryTok, w, maxDist)) {
      return true;
    }
  }
  return false;
}

function getMetadataRichness(record: ContentRecord): number {
  let richness = 0;
  if (record.viewCount) richness += Math.log10(Math.max(1, record.viewCount));
  if (record.duration) richness += 2;
  if (record.tags && record.tags.length > 0) richness += record.tags.length * 0.5;
  if (record.domain) richness += 2;
  if (record.category && record.category !== 'Curated Stream') richness += 1;
  return richness;
}

export class RealtimeSearchEngine {
  private records: ContentRecord[] = [];
  private recordMap: Map<string, ContentRecord> = new Map();

  constructor(initialRecords: ContentRecord[] = []) {
    this.indexRecords(initialRecords);
  }

  public indexRecords(records: ContentRecord[]) {
    this.records = records;
    this.recordMap.clear();
    for (const r of records) {
      this.recordMap.set(r.id, r);
    }
  }

  private extractTokens(text: string): string[] {
    const rawTokens = text
      .toLowerCase()
      .replace(/[^\w\s#+-]/g, ' ')
      .split(/\s+/)
      .map((w) => w.replace(/^-+|-+$/g, ''))
      .filter((w) => w.length >= 2 || SHORT_TECH_TOKENS.has(w));

    const expanded = new Set<string>(rawTokens);
    for (const tok of rawTokens) {
      if (COMMON_ALIASES[tok]) {
        for (const alias of COMMON_ALIASES[tok]) {
          expanded.add(alias);
        }
      }
    }
    return Array.from(expanded);
  }

  // Real-time search returning ranked, videoId-deduplicated matches in < 2ms
  public search(query: string, limit: number = 8): SearchResult[] {
    if (limit <= 0) return [];

    if (!query || !query.trim()) {
      const seenVideoIds = new Set<string>();
      const unique: SearchResult[] = [];
      for (const r of this.records) {
        const dedupKey = r.videoId || r.id;
        if (seenVideoIds.has(dedupKey)) continue;
        seenVideoIds.add(dedupKey);
        unique.push({
          record: r,
          relevanceScore: 10,
          highlightField: 'title',
          directYouTubeUrl: r.url || `https://www.youtube.com/watch?v=${r.videoId}`,
        });
        if (unique.length >= limit) break;
      }
      return unique;
    }

    const cleanQ = query.trim().toLowerCase();
    const cleanQCompact = normalizeCompact(cleanQ);
    const directId = extractYouTubeVideoId(query);

    // Direct YouTube URL or Video ID match
    if (directId) {
      const directMatch =
        this.records.find((r) => r.videoId === directId) ||
        this.records.find((r) => r.videoId.toLowerCase() === directId.toLowerCase());
      if (directMatch) {
        return [
          {
            record: directMatch,
            relevanceScore: 99999,
            highlightField: 'direct',
            directYouTubeUrl: directMatch.url || `https://www.youtube.com/watch?v=${directMatch.videoId}`,
          },
          ...this.search('', Math.max(0, limit - 1)).filter(
            (r) => r.record.videoId !== directMatch.videoId
          ),
        ];
      }
    }

    const queryTerms = cleanQ
      .replace(/[^\w\s#+-]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 0);
    const queryTokens = this.extractTokens(cleanQ);

    const bestByVideoId = new Map<
      string,
      {
        record: ContentRecord;
        score: number;
        richness: number;
        field: 'title' | 'category' | 'channel' | 'domain' | 'tag' | 'direct';
      }
    >();

    for (const r of this.records) {
      let score = 0;
      let bestFieldScore = 0;
      let field: 'title' | 'category' | 'channel' | 'domain' | 'tag' | 'direct' = 'title';

      const setFieldIfStronger = (
        candidate: 'title' | 'category' | 'channel' | 'domain' | 'tag' | 'direct',
        weight: number
      ) => {
        if (weight > bestFieldScore) {
          bestFieldScore = weight;
          field = candidate;
        }
      };

      const titleLower = r.title.toLowerCase();
      const catLower = (r.category || '').toLowerCase();
      const chanLower = (r.channel || '').toLowerCase();
      const domLower = (r.domain || '').toLowerCase();
      const tagsJoined = (r.tags || []).join(' ').toLowerCase();
      const chanCompact = normalizeCompact(chanLower);
      const titleCompact = normalizeCompact(titleLower);
      const chanTitleText = `${titleLower} ${chanLower}`;
      const allText = `${titleLower} ${chanLower} ${catLower} ${domLower} ${tagsJoined} ${r.videoId.toLowerCase()}`;

      // 1. Direct Video ID match
      if (directId && r.videoId.toLowerCase() === directId.toLowerCase()) {
        const boost = r.videoId === directId ? 5500 : 5000;
        score += boost;
        setFieldIfStronger('direct', boost);
      }

      // 2. Independent exact / phrase matches across fields (not mutually exclusive)
      if (titleLower === cleanQ || (cleanQCompact.length >= 3 && titleCompact === cleanQCompact)) {
        score += 320;
        setFieldIfStronger('title', 320);
      } else if (titleLower.startsWith(cleanQ)) {
        score += 220;
        setFieldIfStronger('title', 220);
      } else if (titleLower.includes(cleanQ)) {
        score += 160;
        setFieldIfStronger('title', 160);
      }

      if (chanLower === cleanQ || (cleanQCompact.length >= 3 && chanCompact === cleanQCompact)) {
        score += 260;
        setFieldIfStronger('channel', 260);
      } else if (chanLower.startsWith(cleanQ) || (cleanQCompact.length >= 3 && chanCompact.startsWith(cleanQCompact))) {
        score += 170;
        setFieldIfStronger('channel', 170);
      } else if (chanLower.includes(cleanQ) || (cleanQCompact.length >= 4 && chanCompact.includes(cleanQCompact))) {
        score += 120;
        setFieldIfStronger('channel', 120);
      }

      if (catLower === cleanQ) {
        score += 180;
        setFieldIfStronger('category', 180);
      } else if (catLower.includes(cleanQ)) {
        score += 120;
        setFieldIfStronger('category', 120);
      }

      if (domLower.includes(cleanQ)) {
        score += 85;
        setFieldIfStronger('domain', 85);
      }

      if (tagsJoined.includes(cleanQ)) {
        score += 95;
        setFieldIfStronger('tag', 95);
      }

      // 3. Multi-word phrase matching with alias coverage & cross-field (channel + title) synergy
      let matchedTermsCount = 0;
      let matchedChanTitleCount = 0;
      let matchedInChannel = 0;
      let matchedInTitle = 0;
      const titleWords = titleLower.split(/[^a-z0-9+#]+/).filter(Boolean);
      const chanWords = chanLower.split(/[^a-z0-9+#]+/).filter(Boolean);
      const allWords = [...titleWords, ...chanWords, ...catLower.split(/[^a-z0-9+#]+/).filter(Boolean)];

      for (const term of queryTerms) {
        const termAliases = COMMON_ALIASES[term] || [term];
        const inTitle = termAliases.some((alias) => titleLower.includes(alias)) || isFuzzyTokenMatch(term, titleWords);
        const inChannel =
          termAliases.some((alias) => chanLower.includes(alias) || (alias.length >= 3 && chanCompact.includes(normalizeCompact(alias)))) ||
          isFuzzyTokenMatch(term, chanWords);
        const inAll = inTitle || inChannel || termAliases.some((alias) => allText.includes(alias)) || isFuzzyTokenMatch(term, allWords);

        if (inTitle) matchedInTitle++;
        if (inChannel) matchedInChannel++;
        if (inTitle || inChannel || termAliases.some((alias) => chanTitleText.includes(alias))) {
          matchedChanTitleCount++;
        }
        if (inAll) {
          matchedTermsCount++;
        }
      }

      if (queryTerms.length > 1 && matchedTermsCount === queryTerms.length) {
        score += 180;
        // Cross-field synergy when query spans channel + title (e.g. "fireship docker", "karpathy gpt")
        if (matchedChanTitleCount === queryTerms.length) {
          score += 120;
          if (matchedInChannel > 0 && matchedInTitle > 0) {
            score += 40;
            setFieldIfStronger('title', 190);
          }
        }
      } else if (matchedTermsCount > 0) {
        score += matchedTermsCount * 28;
        if (matchedInChannel > 0 && matchedInTitle === 0) {
          setFieldIfStronger('channel', matchedInChannel * 45);
        }
      }

      // 4. Token overlap + fuzzy fallback matches
      for (const qt of queryTokens) {
        if (titleLower.includes(qt)) score += 20;
        else if (isFuzzyTokenMatch(qt, titleWords)) score += 12;

        if (chanLower.includes(qt)) score += 16;
        else if (isFuzzyTokenMatch(qt, chanWords)) score += 10;

        if (catLower.includes(qt)) score += 15;
        if (tagsJoined.includes(qt)) score += 18;
      }

      // 5. Popularity boost (logarithmic views)
      if (score > 0 && r.viewCount && r.viewCount > 0) {
        score += Math.min(20, Math.log10(r.viewCount) * 2.5);
      }

      if (score > 0) {
        const dedupKey = r.videoId || r.id;
        const richness = getMetadataRichness(r);
        const prev = bestByVideoId.get(dedupKey);
        if (!prev || score > prev.score || (score === prev.score && richness > prev.richness)) {
          bestByVideoId.set(dedupKey, { record: r, score, richness, field });
        }
      }
    }

    const sorted = Array.from(bestByVideoId.values())
      .sort((a, b) => b.score - a.score || b.richness - a.richness)
      .slice(0, limit)
      .map((item) => {
        const directYouTubeUrl =
          item.record.url || `https://www.youtube.com/watch?v=${item.record.videoId}`;
        return {
          record: item.record,
          relevanceScore: Math.round(item.score),
          highlightField: item.field,
          directYouTubeUrl,
        };
      });

    return sorted;
  }

  // Find single best match for instant 1-click redirect
  public getTopMatch(query: string): SearchResult | null {
    const results = this.search(query, 1);
    return results.length > 0 ? results[0] : null;
  }
}
