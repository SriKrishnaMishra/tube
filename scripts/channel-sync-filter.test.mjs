import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { createRequire } from 'node:module';

import {
  collectLiveChannelUploads,
  fetchSingleChannelLiveUploads,
  isDeveloperFeedItem,
  parseYouTubeAtomXml,
} from '../shared/youtubeLiveFeed.mjs';

const ROOT = path.resolve(process.cwd());
const require = createRequire(import.meta.url);

function loadTsModule(relPath) {
  const fullPath = path.join(ROOT, relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;

  const mod = { exports: {} };
  const localRequire = (spec) => {
    if (spec.startsWith('./') || spec.startsWith('../')) {
      const baseDir = path.dirname(relPath);
      const resolvedRel = path.posix.join(baseDir.replace(/\\/g, '/'), spec);
      const tsCandidate = `${resolvedRel}.ts`;
      if (fs.existsSync(path.join(ROOT, tsCandidate))) {
        return loadTsModule(tsCandidate);
      }
      if (fs.existsSync(path.join(ROOT, resolvedRel, 'index.ts'))) {
        return loadTsModule(path.posix.join(resolvedRel, 'index.ts'));
      }
    }
    return require(spec);
  };

  const fn = new Function('exports', 'require', 'module', transpiled);
  fn(mod.exports, localRequire, mod);
  return mod.exports;
}

const taxonomyMod = loadTsModule('src/taxonomy.ts');
const roleTracksMod = loadTsModule('src/utils/roleTracks.ts');

test('collectLiveChannelUploads syncs >18 handles cleanly without dropping later batches', async () => {
  const handles = Array.from({ length: 26 }, (_, idx) => `@devchannel${idx + 1}`);
  const fetchedHandles = [];

  const mockFetch = async (url) => {
    const strUrl = String(url);
    const handleMatch = strUrl.match(/\/@([a-z0-9]+)/i);
    if (handleMatch && strUrl.includes('/videos')) {
      const h = handleMatch[1];
      fetchedHandles.push(h);
      const num = h.replace(/\D+/g, '');
      const cid = `UC${String(num).padStart(22, '0')}`;
      const vid = `Vid${String(num).padStart(8, 'A')}`;
      const html = `
        <html>
          <head><link rel="canonical" href="https://www.youtube.com/channel/${cid}"></head>
          <body>
            <script>var ytInitialData = ${JSON.stringify({
              metadata: {
                channelMetadataRenderer: {
                  title: `Creator ${num}`,
                  externalId: cid,
                },
              },
              contents: {
                twoColumnBrowseResultsRenderer: {
                  tabs: [
                    {
                      tabRenderer: {
                        title: 'Videos',
                        selected: true,
                        content: {
                          videoRenderer: {
                            videoId: vid,
                            title: { simpleText: `Build Python & FastAPI Service #${num}` },
                            lengthText: { simpleText: '14:20' },
                            publishedTimeText: { simpleText: '2 hours ago' },
                            ownerText: {
                              runs: [
                                {
                                  text: `Creator ${num}`,
                                  navigationEndpoint: { browseEndpoint: { browseId: cid } },
                                },
                              ],
                            },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            })};</script>
          </body>
        </html>`;
      return new Response(html, { status: 200 });
    }
    return new Response('', { status: 404 });
  };

  const result = await collectLiveChannelUploads({
    handlesParam: handles.join(','),
    limit: 60,
    force: true,
    fetchImpl: mockFetch,
  });

  assert.equal(result.channelsChecked, 26);
  assert.ok(fetchedHandles.includes('devchannel26'), 'Expected handle #26 not to be truncated');
  assert.equal(result.uploads.length, 26);
  const lastUpload = result.uploads.find((u) => u.channel === 'Creator 26');
  assert.ok(lastUpload, 'Expected video from Creator 26');
  assert.equal(lastUpload.handle, '@devchannel26');
  assert.equal(lastUpload.channelId, 'UC0000000000000000000026');
});

test('fetchSingleChannelLiveUploads preserves canonical channel ID and prevents collaborator misattribution', async () => {
  const ownerCid = 'UCOwnerChannelCanonical12';
  const featuredCid = 'UCFeaturedOtherChannel999';
  const ownerVid = 'OwnerVid123';
  const otherVid = 'OtherVid789';

  const html = `
    <html>
      <head>
        <script>window.__sidebar={"channelId":"${featuredCid}"};</script>
        <link rel="canonical" href="https://www.youtube.com/channel/${ownerCid}">
      </head>
      <body>
        <script>var ytInitialData = ${JSON.stringify({
          metadata: {
            channelMetadataRenderer: {
              title: 'Owner Dev Studio',
              externalId: ownerCid,
            },
          },
          contents: {
            twoColumnBrowseResultsRenderer: {
              tabs: [
                {
                  tabRenderer: {
                    title: 'Home',
                    selected: false,
                    content: {
                      videoRenderer: {
                        videoId: otherVid,
                        title: { simpleText: 'Docker Architecture Overview' },
                        ownerText: {
                          runs: [
                            {
                              text: 'Other Guest Creator',
                              navigationEndpoint: { browseEndpoint: { browseId: featuredCid } },
                            },
                          ],
                        },
                      },
                    },
                  },
                },
                {
                  tabRenderer: {
                    title: 'Videos',
                    selected: true,
                    content: {
                      videoRenderer: {
                        videoId: ownerVid,
                        title: { simpleText: 'Kubernetes Autoscaling Deep Dive' },
                        lengthText: { simpleText: '18:05' },
                        publishedTimeText: { simpleText: '1 hour ago' },
                        ownerText: {
                          runs: [
                            {
                              text: 'Owner Dev Studio',
                              navigationEndpoint: { browseEndpoint: { browseId: ownerCid } },
                            },
                          ],
                        },
                      },
                    },
                  },
                },
              ],
            },
          },
        })};</script>
      </body>
    </html>`;

  const cache = new Map();
  const mockFetch = async (url) => {
    if (String(url).includes('/@ownerdev/videos')) {
      return new Response(html, { status: 200 });
    }
    return new Response('', { status: 404 });
  };

  const uploads = await fetchSingleChannelLiveUploads('@ownerdev', {
    perChannelLimit: 4,
    channelIdCache: cache,
    fetchImpl: mockFetch,
  });

  assert.equal(cache.get('@ownerdev'), ownerCid, 'Canonical UC ID must win over inline sidebar channelId');
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].videoId, ownerVid);
  assert.equal(uploads[0].channel, 'Owner Dev Studio');
  assert.equal(uploads[0].channelId, ownerCid);
  assert.equal(uploads[0].handle, '@ownerdev');
});

test('parseYouTubeAtomXml normalizes 22-char feed channelId and isolates mismatched collaborator entries', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
    <yt:channelId>NQ6FEtztATuaVhZKCY28Yw</yt:channelId>
    <author><name>Chai aur Code</name></author>
    <entry>
      <yt:videoId>eoTs_C30aPc</yt:videoId>
      <yt:channelId>UCNQ6FEtztATuaVhZKCY28Yw</yt:channelId>
      <title>How Stripe Tests Database Changes Using Real Production Traffic</title>
      <author><name>Chai aur Code</name></author>
      <published>2026-12-24T14:21:40+00:00</published>
    </entry>
    <entry>
      <yt:videoId>ZyXwVuTsRq9</yt:videoId>
      <yt:channelId>UCCollabChan987654321098</yt:channelId>
      <title>React 19 Compiler Internals Walkthrough</title>
      <author><name>Guest Collaborator</name></author>
      <published>2026-12-24T11:00:00+00:00</published>
    </entry>
  </feed>`;

  const channelIdCache = new Map();
  const items = parseYouTubeAtomXml(xml, { fallbackHandle: '@chaiaurcode', channelIdCache });
  assert.equal(channelIdCache.get('@chaiaurcode'), 'UCNQ6FEtztATuaVhZKCY28Yw');
  assert.equal(items.length, 2);
  assert.equal(items[0].channel, 'Chai aur Code');
  assert.equal(items[0].channelId, 'UCNQ6FEtztATuaVhZKCY28Yw');
  assert.equal(items[0].handle, '@chaiaurcode');
  assert.equal(items[1].channel, 'Guest Collaborator');
  assert.equal(items[1].channelId, 'UCCollabChan987654321098');
  assert.equal(items[1].handle, '');
});

test('Strict Tech Only filters block off-topic podcasts, macro finance, scam explainers, and casual streams across dev channels', () => {
  const scamTitle = 'Biggest Tech Job Scam Exposed! Watch Before Joining';
  const gtaTitle = 'GTA 6 and the Biggest Jewelry Thief in US History';
  const stocksTitle = 'Why Stocks and Bonds Fell Together in 2022 (Python)';
  const bondTitle = 'Bond Duration: How the Safest Investment Lost 31% (Python)';
  const juliaNameNoiseTitle = "Breaking down language barriers | Deutsche Telekom's Julia Blankenheim";
  const parcelTitle = 'Parcel Fraud & Paytm Scam Explained';
  const chillStreamTitle = 'Chai pe charcha | Live Stream';
  const deskTitle = 'My Minimalist 2026 Desk Setup & Room Tour';
  const fluffRoadmapTitle = 'Honest Coding Roadmap - Reality Check for 2026 Jobs';
  const stripeTitle = 'How Stripe Tests Database Changes Using Real Production Traffic';
  const legitSecTitle = 'Preventing Phishing & XSS Scams in Node.js APIs';
  const legitRoadmapTitle = 'Backend Engineering Roadmap: Go, Postgres, Redis & Kafka';
  const legitAgentTitle = 'Build a Multi-Agent Workflow with LangGraph & Python';

  assert.equal(isDeveloperFeedItem(scamTitle, 'NetworkChuck', '', { strictTechOnly: true }), false);
  assert.equal(isDeveloperFeedItem(gtaTitle, 'Lex Fridman', '', { strictTechOnly: true }), false);
  assert.equal(isDeveloperFeedItem(stocksTitle, 'DataInterview', '', { strictTechOnly: true }), false);
  assert.equal(isDeveloperFeedItem(bondTitle, 'DataInterview', '', { strictTechOnly: true }), false);
  assert.equal(isDeveloperFeedItem(juliaNameNoiseTitle, 'OpenAI', '', { strictTechOnly: true }), false);
  assert.equal(isDeveloperFeedItem(parcelTitle, 'NetworkChuck', '', { strictTechOnly: true }), false);
  assert.equal(isDeveloperFeedItem(chillStreamTitle, 'Chai aur Code', '', { strictTechOnly: true }), false);
  assert.equal(isDeveloperFeedItem(deskTitle, 'CodeWithHarry', '', { strictTechOnly: true }), false);
  assert.equal(isDeveloperFeedItem(fluffRoadmapTitle, 'Fireship', '', { strictTechOnly: true }), false);

  assert.equal(isDeveloperFeedItem(stripeTitle, 'Chai aur Code', '', { strictTechOnly: true }), true);
  assert.equal(isDeveloperFeedItem(legitSecTitle, 'NetworkChuck', '', { strictTechOnly: true }), true);
  assert.equal(isDeveloperFeedItem(legitRoadmapTitle, 'Piyush Garg', '', { strictTechOnly: true }), true);
  assert.equal(isDeveloperFeedItem(legitAgentTitle, 'Krish Naik', '', { strictTechOnly: true }), true);

  assert.equal(roleTracksMod.isStrictTechVideo({ title: gtaTitle, channel: 'Lex Fridman' }, true), false);
  assert.equal(roleTracksMod.isStrictTechVideo({ title: stocksTitle, channel: 'DataInterview' }, true), false);
  assert.equal(roleTracksMod.isStrictTechVideo({ title: parcelTitle, channel: 'Fireship' }, true), false);
  assert.equal(roleTracksMod.isStrictTechVideo({ title: stripeTitle, channel: 'Chai aur Code' }, true), true);
  assert.equal(roleTracksMod.isStrictTechVideo({ title: gtaTitle, channel: 'Lex Fridman' }, false), true);
  assert.equal(taxonomyMod.isDeveloperContent(gtaTitle, 'Lex Fridman', [], '', true), false);
  assert.equal(taxonomyMod.isDeveloperContent(stocksTitle, 'DataInterview', [], '', true), false);
  assert.equal(taxonomyMod.isDeveloperContent(stripeTitle, 'Chai aur Code', [], '', true), true);
});

test('assertChannelMapping & doesRecordMatchChannel preserve valid creator attribution without collisions', () => {
  const checked = roleTracksMod.assertChannelMapping([
    { id: '1', videoId: 'eoTs_C30aPc', title: 'Stripe DB Mirroring', channel: 'Chai aur Code', channelId: 'UCNQ6FEtztATuaVhZKCY28Yw' },
    { id: '2', videoId: 'eoTs_C30aPc', title: 'Duplicate entry', channel: 'Chai aur Code', channelId: 'UCNQ6FEtztATuaVhZKCY28Yw' },
    { id: '3', videoId: 'NoChan12345', title: 'Missing Channel', channel: '' },
    { id: '4', videoId: 'NoTitle1234', title: '', channel: 'Unknown' },
  ]);
  assert.equal(checked.length, 1);
  assert.equal(checked[0].channelId, 'UCNQ6FEtztATuaVhZKCY28Yw');

  const goChan = { name: 'Go', handle: '@golang', youtubeChannelId: 'UCGoOfficial123456789012' };
  const unrelatedVideo = {
    channel: 'Google Cloud Tech',
    channelId: 'UCGoogleCloud12345678901',
    handle: '@googlecloudtech',
  };
  const matchingVideo = {
    channel: 'Go',
    channelId: 'UCGoOfficial123456789012',
    handle: '@golang',
  };
  const matchingByHandle = {
    channel: 'Golang Official',
    handle: '@golang',
  };

  assert.equal(roleTracksMod.doesRecordMatchChannel(unrelatedVideo, goChan), false);
  assert.equal(roleTracksMod.doesRecordMatchChannel(matchingVideo, goChan), true);
  assert.equal(roleTracksMod.doesRecordMatchChannel(matchingByHandle, goChan), true);
});

test('UI audit v2 regressions: collapsed Studio Tools, inline Spotlight track select, readable pills & card scrims', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  const hubSrc = fs.readFileSync(path.join(ROOT, 'src/components/ChannelHub.tsx'), 'utf8');
  const liveShelfSrc = fs.readFileSync(path.join(ROOT, 'src/components/LiveTodayFeedShelf.tsx'), 'utf8');
  const spotlightSrc = fs.readFileSync(path.join(ROOT, 'src/components/DailyWatchSpotlight.tsx'), 'utf8');
  const regionalSrc = fs.readFileSync(path.join(ROOT, 'src/components/RegionalHubBanner.tsx'), 'utf8');
  const habitSrc = fs.readFileSync(path.join(ROOT, 'src/components/DailyHabitStrip.tsx'), 'utf8');

  assert.match(appSrc, /aria-label="Mobile quick navigation"\s+className="md:hidden fixed bottom-0/);
  assert.match(appSrc, /className="md:hidden p-1\.5 rounded-md/);
  assert.match(hubSrc, /const \[studioToolsOpen, setStudioToolsOpen\] = useState<boolean>\(false\)/);
  assert.match(hubSrc, /Studio Tools/);
  assert.match(hubSrc, /useState\(false\);[\s\S]*setShowAddCreatorForm/);
  assert.doesNotMatch(hubSrc, /:\s*'Zero'/);
  assert.match(hubSrc, /Beginner/);
  assert.match(liveShelfSrc, /Feed Controls/);
  assert.match(liveShelfSrc, /line-clamp-2 min-h-\[2\.25rem\]/);
  assert.match(spotlightSrc, /aria-label="Starting track"/);
  assert.doesNotMatch(spotlightSrc, /Pick your starting track to tailor today/);
  assert.match(regionalSrc, /aria-label="More programming languages"/);
  assert.match(habitSrc, /md:flex-nowrap/);
});
