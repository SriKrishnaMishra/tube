/**
 * Shared AI-Agent Discovery Catalog, Taxonomy & Dynamic OG / VideoObject Metadata Builders
 * Runs across Cloudflare Worker, Netlify Functions, and Netlify Edge Functions.
 */

export const AGENT_DOMAINS = [
  { id: 'ai-ml', name: 'AI & Machine Learning', categoryCount: 8 },
  { id: 'programming-langs', name: 'Programming Languages', categoryCount: 8 },
  { id: 'web-dev', name: 'Web Development', categoryCount: 7 },
  { id: 'mobile-dev', name: 'Mobile Development', categoryCount: 5 },
  { id: 'cloud-devops', name: 'Cloud & DevOps', categoryCount: 8 },
  { id: 'security-data', name: 'Security & Data', categoryCount: 8 },
  { id: 'emerging-tech', name: 'Emerging Tech', categoryCount: 6 },
  { id: 'se-practice', name: 'Software Engineering Practice', categoryCount: 7 },
];

// All IDs verified playable in scripts/audit_youtube_ids.py (336/336 HTTP 200)
export const VERIFIED_AGENT_VIDEOS = [
  {
    videoId: 'VMj-3S1tku0',
    title: 'The spelled-out intro to neural networks and backpropagation: building micrograd',
    channel: 'Andrej Karpathy',
    domain: 'AI & Machine Learning',
    category: 'Deep Learning (CNN, RNN, Transformers)',
    level: 'beginner',
    language: 'English',
    duration: 8700,
    tags: ['neural-networks', 'backpropagation', 'python', 'karpathy'],
  },
  {
    videoId: 'zjkBMFhNj_g',
    title: 'Intro to Large Language Models',
    channel: 'Andrej Karpathy',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    level: 'beginner',
    language: 'English',
    duration: 3580,
    tags: ['llm', 'ai', 'generative-ai', 'transformers'],
  },
  {
    videoId: 'rV3HJ4LEZ7k',
    title: 'Complete Agentic AI Course With LangChain & LangGraph',
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    level: 'intermediate',
    language: 'English',
    duration: 36000,
    tags: ['langchain', 'langgraph', 'agents', 'rag'],
  },
  {
    videoId: '1vsmaEfbnoE',
    title: 'Complete RAG Pipeline Tutorial with Vector Databases',
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    level: 'intermediate',
    language: 'Hindi',
    duration: 3200,
    tags: ['rag', 'vector-db', 'hindi', 'ai'],
  },
  {
    videoId: 'Hr5iLG7sUa0',
    title: 'Chai aur Javascript Backend | Complete Roadmap & Setup',
    channel: 'Chai aur Code',
    domain: 'Web Development',
    category: 'Backend frameworks (Node.js, Django, FastAPI)',
    level: 'beginner',
    language: 'Hindi',
    duration: 1800,
    tags: ['javascript', 'nodejs', 'backend', 'hindi'],
  },
  {
    videoId: 'vz1RlUyrc3w',
    title: 'React JS Complete Course in Hindi | Modern React',
    channel: 'Chai aur Code',
    domain: 'Web Development',
    category: 'Frontend frameworks (React, Vue, Svelte)',
    level: 'beginner',
    language: 'Hindi',
    duration: 4200,
    tags: ['react', 'frontend', 'javascript', 'hindi'],
  },
  {
    videoId: 's_o8dwzRlu4',
    title: 'Kubernetes Tutorial for Beginners [Full Course]',
    channel: 'TechWorld with Nana',
    domain: 'Cloud & DevOps',
    category: 'Kubernetes orchestration',
    level: 'beginner',
    language: 'English',
    duration: 13800,
    tags: ['kubernetes', 'docker', 'devops', 'containers'],
  },
  {
    videoId: 'b4b8ktEV4Bg',
    title: 'System Design Concepts & Scalable Architecture Breakdown',
    channel: 'ByteByteGo',
    domain: 'Cloud & DevOps',
    category: 'System design & scalable architecture',
    level: 'intermediate',
    language: 'English',
    duration: 1500,
    tags: ['system-design', 'architecture', 'scaling', 'distributed-systems'],
  },
  {
    videoId: 'KLlXCFG5TnA',
    title: 'Two Sum - LeetCode 1 - HashMap Optimal Pattern',
    channel: 'NeetCode',
    domain: 'Software Engineering Practice',
    category: 'Interview preparation & coding challenges',
    level: 'beginner',
    language: 'English',
    duration: 620,
    tags: ['dsa', 'leetcode', 'algorithms', 'interview'],
  },
  {
    videoId: 'JuyaVlK-kGQ',
    title: 'Build Your Own SSO & Authentication Architecture',
    channel: 'Piyush Garg',
    domain: 'Security & Data',
    category: 'SSO & Identity Architecture',
    level: 'intermediate',
    language: 'English',
    duration: 2100,
    tags: ['auth', 'sso', 'oauth', 'security'],
  },
  {
    videoId: 'kqtD5dpn9C8',
    title: 'Python for Beginners - Learn Python in 1 Hour',
    channel: 'Programming with Mosh',
    domain: 'Programming Languages',
    category: 'Python',
    level: 'beginner',
    language: 'English',
    duration: 3600,
    tags: ['python', 'beginner', 'coding', 'fundamentals'],
  },
  {
    videoId: 'pTFZFxd4hOI',
    title: 'Docker Tutorial for Beginners',
    channel: 'Programming with Mosh',
    domain: 'Cloud & DevOps',
    category: 'Docker & Containerization',
    level: 'beginner',
    language: 'English',
    duration: 3360,
    tags: ['docker', 'containers', 'devops', 'beginner'],
  },
];

export function findVerifiedVideoById(videoId) {
  return VERIFIED_AGENT_VIDEOS.find((v) => v.videoId === videoId) || null;
}

export function buildAgentVideoItem(video, origin = 'https://tubec.netlify.app', startSeconds = 0) {
  const cleanOrigin = String(origin || 'https://tubec.netlify.app').replace(/\/$/, '');
  const vid = String(video.videoId || '').trim();
  const start = Math.max(0, Math.floor(Number(startSeconds) || 0));
  const watchUrl = `${cleanOrigin}/?v=${encodeURIComponent(vid)}${start > 0 ? `&t=${start}` : ''}`;
  const thumbUrl = video.thumbnailUrl || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;

  return {
    videoId: vid,
    title: video.title,
    channel: video.channel || 'YouTube Creator',
    domain: video.domain || 'Software Engineering Practice',
    category: video.category || video.domain || 'Developer Masterclass',
    level: video.level || 'all-levels',
    language: video.language || 'English',
    durationSeconds: Number(video.duration) || 600,
    watchUrl,
    adFreePortalUrl: watchUrl,
    embedUrl: `https://www.youtube-nocookie.com/embed/${vid}?autoplay=1&rel=0`,
    thumbnailUrl: thumbUrl,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: video.title,
      description: `Watch "${video.title}" by ${video.channel || 'Creator'} completely ad-free with speech transcripts, chapters, and study notes on DevTube.`,
      thumbnailUrl: [thumbUrl],
      embedUrl: `https://www.youtube-nocookie.com/embed/${vid}`,
      url: watchUrl,
      publisher: {
        '@type': 'Organization',
        name: 'DevTube',
        url: cleanOrigin,
      },
    },
  };
}

export function filterVerifiedAgentCatalog({ q = '', domain = '', level = '', lang = '', limit = 10 } = {}) {
  const terms = String(q || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const domLower = String(domain || '').trim().toLowerCase();
  const lvlLower = String(level || '').trim().toLowerCase();
  const langLower = String(lang || '').trim().toLowerCase();

  const scored = VERIFIED_AGENT_VIDEOS.map((item) => {
    const haystack = `${item.title} ${item.channel} ${item.domain} ${item.category} ${(item.tags || []).join(' ')}`.toLowerCase();
    let score = terms.length === 0 ? 10 : 0;
    for (const term of terms) {
      if (haystack.includes(term)) score += 30;
    }
    if (domLower && !item.domain.toLowerCase().includes(domLower)) score -= 25;
    if (lvlLower && lvlLower !== 'all' && item.level.toLowerCase() !== lvlLower) score -= 10;
    if (langLower && langLower !== 'all' && item.language.toLowerCase() !== langLower) score -= 10;
    return { item, score };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, Math.max(1, Math.min(Number(limit) || 10, 25))).map((e) => e.item);
}

export function buildSitemapXml(origin = 'https://tubec.netlify.app') {
  const cleanOrigin = String(origin || 'https://tubec.netlify.app').replace(/\/$/, '');
  const today = new Date().toISOString().split('T')[0];
  const entries = [
    { loc: `${cleanOrigin}/`, priority: '1.0', changefreq: 'daily' },
    { loc: `${cleanOrigin}/llms.txt`, priority: '0.8', changefreq: 'weekly' },
    ...VERIFIED_AGENT_VIDEOS.map((v) => ({
      loc: `${cleanOrigin}/?v=${encodeURIComponent(v.videoId)}`,
      priority: '0.7',
      changefreq: 'weekly',
    })),
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
  .map(
    (entry) => `  <url>
    <loc>${entry.loc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>`;
}

export function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function injectVideoMetaIntoHtml(html, { videoId, title, author, origin = 'https://tubec.netlify.app', startSeconds = 0 }) {
  const cleanOrigin = String(origin || 'https://tubec.netlify.app').replace(/\/$/, '');
  const safeTitle = escapeHtmlAttr(`${title} — DevTube Ad-Free`);
  const safeDesc = escapeHtmlAttr(
    `Watch "${title}" by ${author || 'YouTube Creator'} completely ad-free with speech transcripts, chapters, and study notes on DevTube.`
  );
  const watchUrl = `${cleanOrigin}/?v=${encodeURIComponent(videoId)}${startSeconds > 0 ? `&t=${Math.floor(startSeconds)}` : ''}`;
  const thumbUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  const jsonLd = JSON.stringify(
    buildAgentVideoItem({ videoId, title, channel: author }, cleanOrigin, startSeconds).jsonLd
  ).replace(/</g, '\\u003c');

  const metaTags = `<title>${safeTitle}</title>
    <meta name="description" content="${safeDesc}" />
    <link rel="canonical" href="${escapeHtmlAttr(watchUrl)}" />
    <meta property="og:type" content="video.other" />
    <meta property="og:url" content="${escapeHtmlAttr(watchUrl)}" />
    <meta property="og:title" content="${safeTitle}" />
    <meta property="og:description" content="${safeDesc}" />
    <meta property="og:image" content="${thumbUrl}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${safeTitle}" />
    <meta name="twitter:description" content="${safeDesc}" />
    <meta name="twitter:image" content="${thumbUrl}" />
    <script type="application/ld+json">${jsonLd}</script>`;

  let updated = String(html || '');
  updated = updated.replace(/<title>[\s\S]*?<\/title>/i, '');
  updated = updated.replace(/<meta[^>]+(?:name|property)=["'](?:description|og:type|og:url|og:title|og:description|og:image|twitter:card|twitter:title|twitter:description|twitter:image)["'][^>]*>/gi, '');
  updated = updated.replace(/<link[^>]+rel=["']canonical["'][^>]*>/gi, '');
  return updated.replace('</head>', `    ${metaTags}\n  </head>`);
}
