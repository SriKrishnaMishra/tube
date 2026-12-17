import { buildSync } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = process.cwd();
const outPath = path.join(root, 'mobile-android', 'app', 'src', 'main', 'assets', 'devtube_catalog_seed.json');

const entryCode = `
  import { DOMAINS, SUBCATEGORIES } from './src/taxonomy.ts';
  import { TAXONOMY_VIDEOS } from './src/taxonomyVideos.ts';
  import { DEFAULT_CURATED_CHANNELS, AWESOME_RESOURCE_WEBSITES } from './src/components/curatedChannels.ts';
  import { DEFAULT_ROADMAPS } from './src/utils/roadmapStorage.ts';
  import { getFlashcards } from './src/utils/flashcardStorage.ts';

  const domains = DOMAINS.map(d => ({
    id: d.id,
    name: d.name,
    color: d.color,
    description: d.description,
  }));

  const categories = SUBCATEGORIES.map(c => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    domainId: c.domainId,
    domainName: c.domainName,
    description: c.description,
    keywords: c.keywords || [],
    affinityCategoryIds: c.affinityCategoryIds || [],
  }));

  const channels = DEFAULT_CURATED_CHANNELS.map(ch => ({
    id: ch.id,
    name: ch.name,
    handle: ch.handle || '',
    channelUrl: ch.channelUrl || '',
    youtubeChannelId: ch.youtubeChannelId || '',
    section: ch.section || '',
    playlistUrl: ch.playlistUrl || '',
    avatarUrl: ch.avatarUrl || '',
    domain: ch.domain || 'Software Engineering Practice',
    category: ch.category || 'Core Engineering',
    subcategoryId: ch.subcategoryId || 0,
    subscriberCount: ch.subscriberCount || '',
    description: ch.description || '',
    videoCount: ch.videoCount || 0,
    tags: ch.tags || [],
  }));

  const websites = AWESOME_RESOURCE_WEBSITES.map(w => ({
    id: w.id,
    title: w.title,
    url: w.url,
    category: w.category || '',
    description: w.description || '',
  }));

  const seenVid = new Set();
  const videos = [];
  for (const v of TAXONOMY_VIDEOS) {
    if (!v?.videoId || seenVid.has(v.videoId)) continue;
    seenVid.add(v.videoId);
    videos.push({
      id: v.id || ('tax-' + v.videoId),
      videoId: v.videoId,
      title: v.title || 'Developer Tutorial',
      channel: v.channel || 'DevTube Creator',
      domain: v.domain || 'Software Engineering Practice',
      category: v.category || 'Core Engineering',
      subcategoryId: v.subcategoryId || 0,
      duration: Number(v.duration || 0),
      thumbnailUrl: v.thumbnailUrl || ('https://i.ytimg.com/vi/' + v.videoId + '/hqdefault.jpg'),
      viewCount: Number(v.viewCount || 0),
      likes: Number(v.likes || 0),
      timestamp: Number(v.timestamp || Date.now()),
      source: v.source || 'home',
      tags: Array.isArray(v.tags) ? v.tags.slice(0, 8) : [],
    });
  }

  const roadmaps = DEFAULT_ROADMAPS.map(r => ({
    id: r.id,
    title: r.title.replace(/^[\\u{1F300}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\s]+/u, '').trim(),
    description: r.description,
    domain: r.domain,
    targetRole: r.targetRole,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    steps: (r.steps || []).map(s => ({
      id: s.id,
      videoId: s.videoId,
      title: s.title,
      channel: s.channel,
      thumbnailUrl: s.thumbnailUrl || ('https://i.ytimg.com/vi/' + s.videoId + '/hqdefault.jpg'),
      category: s.category || 'Core Engineering',
      duration: Number(s.duration || 0),
      completed: Boolean(s.completed),
      notes: s.notes || '',
      addedAt: Number(s.addedAt || Date.now()),
    })),
  }));

  const flashcards = getFlashcards().map(f => ({
    id: f.id,
    front: f.front,
    back: f.back,
    domain: f.domain,
    category: f.category,
    videoId: f.videoId || '',
    videoTitle: f.videoTitle || '',
    timestamp: Number(f.timestamp || 0),
    status: f.status || 'new',
    reviews: Number(f.reviews || 0),
    lastReviewedAt: Number(f.lastReviewedAt || 0),
    nextReviewAt: Number(f.nextReviewAt || Date.now()),
    createdAt: Number(f.createdAt || Date.now()),
  }));

  export const SEED_PAYLOAD = {
    version: 2,
    generatedAt: Date.now(),
    domains,
    categories,
    channels,
    websites,
    videos,
    roadmaps,
    flashcards,
  };
`;

const result = buildSync({
  stdin: {
    contents: entryCode,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  target: 'node20',
});

const module = { exports: {} };
vm.runInNewContext(result.outputFiles[0].text, {
  module,
  exports: module.exports,
  Date,
  Math,
  Number,
  String,
  Array,
  Set,
  Map,
  JSON,
  console,
});

const payload = module.exports.SEED_PAYLOAD;
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(payload), 'utf8');
console.log(
  `Exported ${outPath}: ${payload.domains.length} domains, ${payload.categories.length} categories, ${payload.channels.length} channels, ${payload.videos.length} videos, ${payload.roadmaps.length} roadmaps, ${payload.flashcards.length} flashcards.`
);
