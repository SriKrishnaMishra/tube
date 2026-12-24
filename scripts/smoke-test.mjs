import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import handler from '../netlify/functions/api.mjs';
import vercelHandler from '../api/index.mjs';
import worker from '../cloudflare/worker.js';
import ogVideoHandler from '../netlify/edge-functions/og-video.js';
import { injectVideoMetaIntoHtml } from '../shared/agentCatalog.mjs';
import { parseIso8601Duration, parseDurationAny, isDeveloperFeedItem, inferFeedDomain, parseYouTubeAtomXml, isShortFeedVideo, resolveChannelUploadsPlaylistId, parseYouTubeChannelInput, fetchSingleChannelLiveUploads } from '../shared/youtubeLiveFeed.mjs';

test('Netlify API health endpoint returns online', async () => {
  const res = await handler(new Request('https://tubec.netlify.app/api/health'));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.status, 'online');
  assert.equal(data.platform, 'netlify');
  assert.equal(typeof data.buildId, 'string');
  assert.ok(data.buildId.length > 0);
  assert.equal(typeof data.serverTime, 'number');
  assert.ok(data.serverTime > 0);
});

test('Netlify API dynamic sitemap returns valid XML for tubec.netlify.app', async () => {
  const res = await handler(new Request('https://tubec.netlify.app/sitemap.xml'));
  assert.equal(res.status, 200);
  const xml = await res.text();
  assert.match(xml, /<urlset/);
  assert.match(xml, /https:\/\/tubec\.netlify\.app\//);
});

test('Netlify API cross-device sync push and pull round-trip cleanly', async () => {
  const pushRes = await handler(
    new Request('https://tubec.netlify.app/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'SMOKE-1234',
        snapshot: { version: 1, flashcards: [{ id: 'f1', front: 'Q', back: 'A' }] },
      }),
    })
  );
  assert.equal(pushRes.status, 200);
  const pushJson = await pushRes.json();
  assert.equal(pushJson.success, true);

  const pullRes = await handler(new Request('https://tubec.netlify.app/api/sync/pull?code=SMOKE-1234'));
  assert.equal(pullRes.status, 200);
  const pullJson = await pullRes.json();
  assert.equal(pullJson.success, true);
  assert.equal(pullJson.snapshot.flashcards.length, 1);
});

test('Netlify API playlist/resolve rejects invalid IDs cleanly', async () => {
  const res = await handler(new Request('https://tubec.netlify.app/api/playlist/resolve?list=bad'));
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.success, false);
});

test('Netlify API social comments POST and GET round-trip cleanly', async () => {
  const postRes = await handler(
    new Request('https://tubec.netlify.app/api/social/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'cmt-smoke-1',
        videoId: 'fOvTtapxa9c',
        authorName: 'Smoke Tester',
        authorHandle: '@smoke',
        text: 'Great NLP explanation at 02:15!',
        upvotes: 1,
        createdAt: Date.now(),
      }),
    })
  );
  assert.equal(postRes.status, 200);
  const postData = await postRes.json();
  assert.equal(postData.success, true);

  const getRes = await handler(new Request('https://tubec.netlify.app/api/social/comments?v=fOvTtapxa9c'));
  assert.equal(getRes.status, 200);
  const getData = await getRes.json();
  assert.equal(getData.success, true);
  assert.ok(getData.comments.some((c) => c.id === 'cmt-smoke-1'));
});

test('Netlify API lightweight SSE streams and /api/events/recent return live metadata', async () => {
  const reloadRes = await handler(
    new Request('https://tubec.netlify.app/api/live-sync/reload', { method: 'POST' })
  );
  assert.equal(reloadRes.status, 200);

  const recentRes = await handler(new Request('https://tubec.netlify.app/api/events/recent?limit=10'));
  assert.equal(recentRes.status, 200);
  const recentData = await recentRes.json();
  assert.equal(recentData.platform, 'netlify');
  assert.equal(typeof recentData.buildId, 'string');
  assert.ok(recentData.buildId.length > 0);
  assert.equal(typeof recentData.serverTime, 'number');
  assert.ok(recentData.serverTime > 0);
  assert.ok(recentData.total >= 1);
  assert.ok(Array.isArray(recentData.events) && recentData.events.length >= 1);

  for (const streamPath of ['/api/live-sync/stream', '/api/events/stream', '/api/notifications/stream']) {
    const sseRes = await handler(new Request(`https://tubec.netlify.app${streamPath}`));
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get('content-type') || '', /text\/event-stream/i);
    const body = await sseRes.text();
    assert.match(body, /retry:\s*\d+/);
    assert.match(body, /event:\s*connected/);
    assert.match(body, /event:\s*api_event/);
    assert.match(body, /event:\s*ping/);
    assert.match(body, /"buildId":/);
    assert.match(body, /"serverTime":/);
  }
});

test('Cloudflare worker /api/events/recent exposes consistent live metadata', async () => {
  const res = await worker.fetch(new Request('https://devtube.workers.dev/api/events/recent?limit=10'), {});
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.platform, 'cloudflare');
  assert.equal(typeof data.buildId, 'string');
  assert.ok(data.buildId.length > 0);
  assert.equal(typeof data.liveSig, 'string');
  assert.equal(typeof data.serverTime, 'number');
  assert.ok(data.serverTime > 0);
  assert.ok(Array.isArray(data.events));
});

test('Netlify and Cloudflare /api/search normalize empty queries and parse both videoRenderer and lockupViewModel with deduplication', async () => {
  // 1. Empty query normalization
  const emptyNetlify = await handler(new Request('https://tubec.netlify.app/api/search?q='));
  assert.equal(emptyNetlify.status, 200);
  assert.deepEqual(await emptyNetlify.json(), { query: '', total: 0, matches: [] });

  const emptyCf = await worker.fetch(new Request('https://devtube.workers.dev/api/search?q='), {});
  assert.equal(emptyCf.status, 200);
  assert.deepEqual(await emptyCf.json(), { query: '', total: 0, matches: [] });

  // 2. Mock YouTube ytInitialData HTML containing videoRenderer, lockupViewModel, duplicate videoId, and non-video playlist lockup
  const fakeYtInitialData = {
    contents: {
      items: [
        {
          videoRenderer: {
            videoId: 'abc12345678',
            title: { runs: [{ text: 'Docker Containers in 100 Seconds' }] },
            ownerText: { runs: [{ text: 'Fireship' }] },
            lengthText: { simpleText: '2:15' },
            viewCountText: { simpleText: '1.5M views' },
          },
        },
        {
          lockupViewModel: {
            contentId: 'xyz98765432',
            contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
            metadata: {
              lockupMetadataViewModel: {
                title: { content: 'LLM Attention Mechanism Deep Dive' },
                metadata: {
                  contentMetadataViewModel: {
                    metadataRows: [
                      { metadataParts: [{ text: { content: 'Andrej Karpathy' } }] },
                      { metadataParts: [{ text: { content: '850K views' } }, { text: { content: '1 month ago' } }] },
                    ],
                  },
                },
              },
            },
            contentImage: {
              thumbnailViewModel: {
                overlays: [
                  {
                    thumbnailBottomOverlayViewModel: {
                      badges: [{ thumbnailBadgeViewModel: { text: '1:02:05' } }],
                    },
                  },
                ],
              },
            },
          },
        },
        {
          // Duplicate videoId should be deduplicated
          lockupViewModel: {
            contentId: 'abc12345678',
            contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
            metadata: {
              lockupMetadataViewModel: {
                title: { content: 'Duplicate Docker Video' },
              },
            },
          },
        },
        {
          // Non-video playlist lockup should be ignored
          lockupViewModel: {
            contentId: 'PL123456789',
            contentType: 'LOCKUP_CONTENT_TYPE_PLAYLIST',
            metadata: {
              lockupMetadataViewModel: {
                title: { content: 'Playlist Should Be Skipped' },
              },
            },
          },
        },
      ],
    },
  };

  const mockHtml = `<html><script>var ytInitialData = ${JSON.stringify(fakeYtInitialData)};</script></html>`;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(mockHtml, { status: 200, headers: { 'Content-Type': 'text/html' } });

  try {
    for (const runSearch of [
      () => handler(new Request('https://tubec.netlify.app/api/search?q=docker+llm&limit=10')),
      () => worker.fetch(new Request('https://devtube.workers.dev/api/search?q=docker+llm&limit=10'), {}),
    ]) {
      const res = await runSearch();
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.total, 2);
      assert.equal(data.matches.length, 2);

      const [first, second] = data.matches;
      assert.equal(first.videoId, 'abc12345678');
      assert.equal(first.channel, 'Fireship');
      assert.equal(first.duration, 135);
      assert.equal(first.viewCount, 1500000);
      assert.equal(first.domain, 'Cloud & DevOps');
      assert.equal(first.thumbnailUrl, 'https://i.ytimg.com/vi/abc12345678/mqdefault.jpg');

      assert.equal(second.videoId, 'xyz98765432');
      assert.equal(second.channel, 'Andrej Karpathy');
      assert.equal(second.duration, 3725);
      assert.equal(second.viewCount, 850000);
      assert.equal(second.domain, 'AI & Machine Learning');
      assert.equal(second.thumbnailUrl, 'https://i.ytimg.com/vi/xyz98765432/mqdefault.jpg');
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Netlify and Cloudflare /api/youtube/related extract Up-Next lockupViewModel recommendations cleanly', async () => {
  const mockWatchData = {
    contents: {
      twoColumnWatchNextResults: {
        secondaryResults: {
          secondaryResults: {
            results: [
              {
                itemSectionRenderer: {
                  contents: [
                    {
                      // Self video should be excluded
                      lockupViewModel: {
                        contentId: 'self1234567',
                        contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
                        metadata: { lockupMetadataViewModel: { title: { content: 'Self Video' } } },
                      },
                    },
                    {
                      lockupViewModel: {
                        contentId: 'lN5tLx2_7HQ',
                        contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
                        metadata: {
                          lockupMetadataViewModel: {
                            title: { content: 'Context Window Management in Claude Code | CampusX' },
                            metadata: {
                              contentMetadataViewModel: {
                                metadataRows: [
                                  { metadataParts: [{ text: { content: 'CampusX' } }] },
                                  { metadataParts: [{ text: { content: '61K' } }, { text: { content: '8mo ago' } }] },
                                ],
                              },
                            },
                          },
                        },
                        contentImage: {
                          thumbnailViewModel: {
                            overlays: [
                              {
                                thumbnailBottomOverlayViewModel: {
                                  badges: [{ thumbnailBadgeViewModel: { text: '35:07' } }],
                                },
                              },
                            ],
                          },
                        },
                      },
                    },
                    {
                      // Playlist lockup must be filtered out
                      lockupViewModel: {
                        contentId: 'PLKnIA16_RmvaYH3poI0oJvbDF4zEvpq8W',
                        contentType: 'LOCKUP_CONTENT_TYPE_PLAYLIST',
                        metadata: { lockupMetadataViewModel: { title: { content: 'Playlist' } } },
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  };
  const mockHtml = `<html><script>var ytInitialData = ${JSON.stringify(mockWatchData)};</script></html>`;

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const str = String(url);
    if (str.includes('youtube.com/watch?v=self1234567')) {
      return new Response(mockHtml, { status: 200, headers: { 'Content-Type': 'text/html' } });
    }
    return new Response('{}', { status: 404 });
  };

  try {
    const targets = [
      (req) => handler(req),
      (req) => worker.fetch(req, {}, {}),
    ];

    for (const invoke of targets) {
      const badRes = await invoke(new Request('https://tubec.netlify.app/api/youtube/related?v=short'));
      assert.equal(badRes.status, 400);

      const relRes = await invoke(new Request('https://tubec.netlify.app/api/youtube/related?v=self1234567'));
      assert.equal(relRes.status, 200);
      const data = await relRes.json();
      assert.equal(data.success, true);
      assert.equal(data.total, 1);
      assert.equal(data.videos[0].videoId, 'lN5tLx2_7HQ');
      assert.equal(data.videos[0].channel, 'CampusX');
      assert.equal(data.videos[0].duration, 2107);
      assert.equal(data.videos[0].viewCount, 61000);
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Netlify /api/recommendations/groq-curate validates IDs, strips <think>, and scores topic fallbacks accurately', async () => {
  const candidates = [
    { videoId: 'pTFZFxd4hOI', title: 'Docker Tutorial for Beginners', channel: 'Programming with Mosh', category: 'Kubernetes & containerization', domain: 'Cloud & DevOps', tags: ['docker', 'containers'] },
    { videoId: 'kqtD5dpn9C8', title: 'Python for Beginners', channel: 'Programming with Mosh', category: 'Python', domain: 'Programming Languages', tags: ['python'] },
    { videoId: 'rV3HJ4LEZ7k', title: 'Complete Agentic AI Course In 10 Hours', channel: 'Krish Naik', category: 'Generative AI & LLMs', domain: 'AI & Machine Learning', tags: ['langchain', 'langgraph', 'rag'] },
  ];

  const fallbackRes = await handler(
    new Request('https://tubec.netlify.app/api/recommendations/groq-curate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'AI Engineer',
        level: 'All Levels',
        goal: 'I want to master LangChain RAG Agentic AI',
        videos: candidates,
        likedVideoIds: [],
        limit: 2,
      }),
    })
  );
  assert.equal(fallbackRes.status, 200);
  const fb = await fallbackRes.json();
  assert.equal(fb.success, true);
  assert.equal(fb.recommendations.length, 2);
  assert.equal(fb.recommendations[0].videoId, 'rV3HJ4LEZ7k');
  assert.ok(fb.topRoleSkills.includes('Generative AI & LLMs'));
});

test('/api/feeds/live-uploads aggregates channel RSS XML uploads with publish timestamps and deduplication', async () => {
  const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
  <yt:channelId>UC_x5XG1OV2P6uZZ5FSM9Ttw</yt:channelId>
  <title>Krish Naik</title>
  <author><name>Krish Naik</name></author>
  <entry>
    <yt:videoId>newVid12345</yt:videoId>
    <yt:channelId>UC_x5XG1OV2P6uZZ5FSM9Ttw</yt:channelId>
    <title>LangGraph Multi-Agent RAG &amp; Production Evals</title>
    <published>2026-12-09T12:00:00+00:00</published>
    <media:group><media:community><media:statistics views="48500"/></media:community></media:group>
  </entry>
  <entry>
    <yt:videoId>olderVid999</yt:videoId>
    <yt:channelId>UC_x5XG1OV2P6uZZ5FSM9Ttw</yt:channelId>
    <title>Kubernetes Deployment Pipeline Tutorial</title>
    <published>2026-12-08T10:00:00+00:00</published>
    <media:group><media:community><media:statistics views="22000"/></media:community></media:group>
  </entry>
</feed>`;

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const str = String(url);
    if (str.includes('feeds/videos.xml')) {
      return new Response(sampleRss, { status: 200, headers: { 'Content-Type': 'application/xml' } });
    }
    return new Response('<html></html>', { status: 404 });
  };

  try {
    const targets = [
      (req) => handler(req),
      (req) => worker.fetch(req, {}, {}),
    ];
    for (const invoke of targets) {
      const res = await invoke(
        new Request('https://tubec.netlify.app/api/feeds/live-uploads?handles=UC_x5XG1OV2P6uZZ5FSM9Ttw&force=1')
      );
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.total, 2);
      assert.equal(data.uploads[0].videoId, 'newVid12345');
      assert.equal(data.uploads[0].title, 'LangGraph Multi-Agent RAG & Production Evals');
      assert.equal(data.uploads[0].domain, 'AI & Machine Learning');
      assert.equal(data.uploads[0].viewCount, 48500);
      assert.equal(data.uploads[1].videoId, 'olderVid999');
      assert.equal(data.uploads[1].domain, 'Cloud & DevOps');
      assert.ok(data.uploads[0].timestamp > data.uploads[1].timestamp);
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('/api/webhooks/youtube supports WebSub hub.challenge handshake and Atom XML push ingestion', async () => {
  const pushXml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <yt:videoId>pushVid1234</yt:videoId>
    <yt:channelId>UC_x5XG1OV2P6uZZ5FSM9Ttw</yt:channelId>
    <title>Docker &amp; FastAPI Real-Time Streaming</title>
    <author><name>Piyush Garg</name></author>
    <published>2026-12-09T17:30:00+00:00</published>
  </entry>
</feed>`;

  const targets = [
    (req) => handler(req),
    (req) => worker.fetch(req, {}, {}),
  ];
  for (const invoke of targets) {
    const verifyRes = await invoke(
      new Request('https://tubec.netlify.app/api/webhooks/youtube?hub.mode=subscribe&hub.challenge=CHALLENGE_OK_99')
    );
    assert.equal(verifyRes.status, 200);
    assert.equal(await verifyRes.text(), 'CHALLENGE_OK_99');

    const pushRes = await invoke(
      new Request('https://tubec.netlify.app/api/webhooks/youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/atom+xml' },
        body: pushXml,
      })
    );
    assert.equal(pushRes.status, 200);
    const body = await pushRes.json();
    assert.equal(body.success, true);
    assert.equal(body.ingested, 1);
    assert.equal(body.entries[0].videoId, 'pushVid1234');
    assert.equal(body.entries[0].channel, 'Piyush Garg');
  }
});

test('Netlify /api/video/summarize grounds fallback summary and flashcards in transcript & chapters', async () => {
  const res = await handler(
    new Request('https://tubec.netlify.app/api/video/summarize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        videoId: 'VMj-3S1tku0',
        title: 'Building micrograd from scratch',
        channel: 'Andrej Karpathy',
        category: 'Deep Learning',
        domain: 'AI & Machine Learning',
        transcript:
          'Backpropagation is an algorithm that allows us to efficiently evaluate the gradient of a loss function with respect to weights. We build a Value object that tracks children and local derivatives during the forward pass.',
        chapters: [
          { time: 0, label: 'Intro to Derivatives' },
          { time: 640, label: 'Building the Value Object' },
        ],
      }),
    })
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.videoId, 'VMj-3S1tku0');
  assert.match(data.overview, /Backpropagation is an algorithm/i);
  assert.ok(Array.isArray(data.keyTakeaways) && data.keyTakeaways.length >= 2);
  assert.ok(data.keyTakeaways.some((t) => /Value object/i.test(t)));
  assert.ok(Array.isArray(data.flashcards) && data.flashcards.length === 2);
  assert.equal(data.flashcards[0].timestamp, 0);
  assert.equal(data.flashcards[1].timestamp, 640);
  assert.match(data.flashcards[1].front, /Building the Value Object/);
});

test('Netlify & Cloudflare /api/taxonomy, /api/agent/discover, and /api/agent/recommend return VideoObject payloads', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('<html></html>', { status: 200 });
  try {
    const targets = [
      (req) => handler(req),
      (req) => worker.fetch(req, {}, {}),
    ];
    for (const invoke of targets) {
      const taxRes = await invoke(new Request('https://tubec.netlify.app/api/taxonomy'));
      assert.equal(taxRes.status, 200);
      const taxData = await taxRes.json();
      assert.equal(taxData.success, true);
      assert.equal(taxData.totalDomains, 8);
      assert.equal(taxData.totalCategories, 57);
      assert.ok(Array.isArray(taxData.domains) && taxData.domains.length === 8);

      const discRes = await invoke(
        new Request('https://tubec.netlify.app/api/agent/discover?q=langchain&t=90&limit=4')
      );
      assert.equal(discRes.status, 200);
      const discData = await discRes.json();
      assert.equal(discData.success, true);
      assert.equal(discData.engine, 'devtube-agent-discover');
      assert.ok(discData.total >= 1 && Array.isArray(discData.results));
      const firstDisc = discData.results[0];
      assert.ok(firstDisc.adFreePortalUrl.includes('?v='));
      assert.ok(firstDisc.watchUrl.includes('?v='));
      assert.ok(firstDisc.watchUrl.includes('&t=90'));
      assert.equal(firstDisc.jsonLd['@type'], 'VideoObject');

      const recRes = await invoke(
        new Request('https://tubec.netlify.app/api/agent/recommend?role=ai+engineer&goal=llm&level=beginner&limit=4')
      );
      assert.equal(recRes.status, 200);
      const recData = await recRes.json();
      assert.equal(recData.success, true);
      assert.equal(recData.engine, 'devtube-agent-recommender');
      assert.ok(recData.total >= 1 && Array.isArray(recData.recommendations));
      const firstRec = recData.recommendations[0];
      assert.ok(firstRec.adFreePortalUrl.includes('?v='));
      assert.ok(firstRec.watchUrl.includes('?v='));
      assert.equal(firstRec.jsonLd['@type'], 'VideoObject');
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Netlify & Cloudflare /sitemap.xml include /llms.txt and /?v= video entries', async () => {
  const targets = [
    (req) => handler(req),
    (req) => worker.fetch(req, {}, {}),
  ];
  for (const invoke of targets) {
    const res = await invoke(new Request('https://tubec.netlify.app/sitemap.xml'));
    assert.equal(res.status, 200);
    const xml = await res.text();
    assert.match(xml, /https:\/\/tubec\.netlify\.app\/llms\.txt/);
    assert.match(xml, /https:\/\/tubec\.netlify\.app\/\?v=/);
  }
});

test('Dynamic OG + VideoObject JSON-LD injection works via injectVideoMetaIntoHtml, Cloudflare Worker, and Netlify Edge Function', async () => {
  const baseHtml = '<!doctype html><html><head><title>DevTube</title></head><body><div id="root"></div></body></html>';
  const injected = injectVideoMetaIntoHtml(baseHtml, {
    videoId: 'VMj-3S1tku0',
    title: 'Building micrograd',
    author: 'Andrej Karpathy',
    origin: 'https://tubec.netlify.app',
    startSeconds: 45,
  });
  assert.match(injected, /<title>Building micrograd — DevTube Ad-Free<\/title>/);
  assert.match(injected, /property="og:image" content="https:\/\/i\.ytimg\.com\/vi\/VMj-3S1tku0\/hqdefault\.jpg"/);
  assert.match(injected, /<script type="application\/ld\+json">.*"@type":"VideoObject".*<\/script>/);

  // Cloudflare Worker section 10 HTML injection
  const mockEnv = {
    ASSETS: {
      fetch: async () =>
        new Response(baseHtml, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
    },
  };
  const cfRes = await worker.fetch(
    new Request('https://tubec.netlify.app/?v=VMj-3S1tku0&t=120'),
    mockEnv,
    {}
  );
  assert.equal(cfRes.status, 200);
  const cfHtml = await cfRes.text();
  assert.match(cfHtml, /<title>The spelled-out intro to neural networks and backpropagation: building micrograd — DevTube Ad-Free<\/title>/);
  assert.match(cfHtml, /og:image.*VMj-3S1tku0\/hqdefault\.jpg/);
  assert.match(cfHtml, /"@type":"VideoObject"/);

  // Netlify Edge Function og-video injection
  const edgeRes = await ogVideoHandler(
    new Request('https://tubec.netlify.app/watch?v=VMj-3S1tku0&t=30'),
    {
      next: async () =>
        new Response(baseHtml, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
    }
  );
  assert.equal(edgeRes.status, 200);
  const edgeHtml = await edgeRes.text();
  assert.match(edgeHtml, /<title>The spelled-out intro to neural networks and backpropagation: building micrograd — DevTube Ad-Free<\/title>/);
  assert.match(edgeHtml, /og:image.*VMj-3S1tku0\/hqdefault\.jpg/);
  assert.match(edgeHtml, /"@type":"VideoObject"/);
});

test('ISO 8601 duration parsing, developer topic gate, and weighted taxonomy inference stay accurate', () => {
  assert.equal(parseIso8601Duration('PT1H4M34S'), 3874);
  assert.equal(parseIso8601Duration('PT12M5S'), 725);
  assert.equal(parseIso8601Duration('PT45S'), 45);
  assert.equal(parseDurationAny('1:04:34'), 3874);
  assert.equal(parseDurationAny('14:32'), 872);

  // CrashCourse strictly gated to CS & AI
  assert.equal(isDeveloperFeedItem('CrashCourse US Government #11', 'CrashCourse'), false);
  assert.equal(isDeveloperFeedItem('Artificial Intelligence #1: What Is AI?', 'CrashCourse'), true);
  assert.equal(isDeveloperFeedItem('Early Computing: Crash Course Computer Science #1', 'CrashCourse'), true);

  // Weighted taxonomy avoids false substring matches
  assert.equal(inferFeedDomain('What is Harness Engineering?', 'Fireship'), 'Cloud & DevOps');
  assert.equal(inferFeedDomain('Open AI Skydive Demo', 'AI Explained'), 'AI & Machine Learning');
  assert.equal(inferFeedDomain('Power BI Full Course 2027 With AI', 'Simplilearn'), 'Security & Data');
  assert.equal(inferFeedDomain('MIS Analyst Roadmap 2027 | 7 Steps to Become an MIS Analyst', 'Simplilearn'), 'Security & Data');
  assert.equal(inferFeedDomain('AI Powered Business Analytics with Excel Full Course 2027', 'Simplilearn'), 'Security & Data');

  // Casual livestreams blocked and <=60s Shorts isolated
  assert.equal(isDeveloperFeedItem('Lets Catch Up | Live Streaming', 'Piyush Garg'), false);
  assert.equal(isDeveloperFeedItem('I AM GAME DEV - WE MAKE UNREAL GAME', 'The PrimeTime'), false);
  assert.equal(isShortFeedVideo({ duration: 24, title: 'JavaScript Promises in 24s' }), true);
  assert.equal(isShortFeedVideo({ duration: 920, title: 'Next.js Server Actions Deep Dive' }), false);
  assert.equal(resolveChannelUploadsPlaylistId('UC8butISFwT-Wl7EV0hUK0BQ'), 'UU8butISFwT-Wl7EV0hUK0BQ');

  // Atom XML parser no longer defaults missing durations to 720s
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">
  <title>Test Dev</title>
  <entry>
    <yt:videoId>abc123XYZ89</yt:videoId>
    <title>Production Kubernetes Deep Dive</title>
    <published>2026-12-01T10:00:00Z</published>
    <author><name>TechWorld with Nana</name></author>
  </entry>
</feed>`;
  const parsed = parseYouTubeAtomXml(xml);
  assert.equal(parsed.length, 1);
  assert.notEqual(parsed[0].duration, 720);
  assert.equal(parsed[0].duration, 0);
});

test('/api/recommendations/ranked returns deterministic rec:batchHash eventId and honors If-None-Match 304', async () => {
  const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
  <yt:channelId>UC_x5XG1OV2P6uZZ5FSM9Ttw</yt:channelId>
  <author><name>Krish Naik</name></author>
  <entry>
    <yt:videoId>etagVid1234</yt:videoId>
    <yt:channelId>UC_x5XG1OV2P6uZZ5FSM9Ttw</yt:channelId>
    <title>Transformers &amp; Attention Mechanism From Scratch</title>
    <published>2026-12-10T10:00:00+00:00</published>
  </entry>
</feed>`;

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('feeds/videos.xml')) {
      return new Response(sampleRss, { status: 200, headers: { 'Content-Type': 'application/xml' } });
    }
    return new Response('<html></html>', { status: 404 });
  };

  try {
    for (const invoke of [(req) => handler(req), (req) => worker.fetch(req, {}, {})]) {
      const res1 = await invoke(new Request('https://tubec.netlify.app/api/recommendations/ranked?limit=10'));
      assert.equal(res1.status, 200);
      const etag = res1.headers.get('etag');
      assert.ok(etag && etag.startsWith('"'));
      const data = await res1.json();
      assert.equal(data.success, true);
      assert.match(data.eventId, /^rec:[0-9a-f]{8}$/);
      assert.equal(typeof data.publishedAt, 'number');

      const res304 = await invoke(
        new Request('https://tubec.netlify.app/api/recommendations/ranked?limit=10', {
          headers: { 'If-None-Match': etag },
        })
      );
      assert.equal(res304.status, 304);
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Real-time YouTube ingest, strict-tech classifier, 5-factor ranker, Watch Mix packer & recStream deduplication', async () => {
  const esbuild = await import('esbuild');
  const os = await import('node:os');
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devtube-rec-test-'));
  const entryCode = `
    export * from ${JSON.stringify(path.resolve('src/services/youtube/ingest.ts'))};
    export * from ${JSON.stringify(path.resolve('src/services/recommendations/classifier.ts'))};
    export * from ${JSON.stringify(path.resolve('src/services/recommendations/ranker.ts'))};
    export * from ${JSON.stringify(path.resolve('src/services/realtime/recStream.ts'))};
  `;
  const entryPath = path.join(tmpDir, 'entry.ts');
  const outPath = path.join(tmpDir, 'bundle.mjs');
  fs.writeFileSync(entryPath, entryCode, 'utf8');

  try {
    await esbuild.build({
      entryPoints: [entryPath],
      bundle: true,
      format: 'esm',
      platform: 'browser',
      outfile: outPath,
      logLevel: 'silent',
    });
    const mod = await import(pathToFileURL(outPath).href);

    // 1. Ingest: UU... derivation, ISO-8601 parsing, clock formatting & missing-duration flagging
    assert.equal(mod.resolveUploadsPlaylistId('UC8butISFwT-Wl7EV0hUK0BQ'), 'UU8butISFwT-Wl7EV0hUK0BQ');
    assert.equal(mod.parseIsoDurationSeconds('PT11M50S'), 710);
    assert.equal(mod.parseIsoDurationSeconds('PT1H20M0S'), 4800);
    assert.equal(mod.parseIsoDurationSeconds('PT5H3M20S'), 18200);
    assert.equal(mod.formatClockDuration(710), '11:50');
    assert.equal(mod.formatClockDuration(4800), '1:20:00');
    assert.equal(mod.formatClockDuration(18200), '5:03:20');

    const normalizedZero = mod.normalizeIngestedVideo({
      id: 'live-zeroDur1234',
      videoId: 'zeroDur1234',
      title: 'LangChain & RAG Architecture',
      channel: 'Krish Naik',
      duration: 720, // legacy 12:00 placeholder on live- item must be scrubbed
    });
    assert.equal(normalizedZero.durationSeconds, 0);
    assert.equal(normalizedZero.needsDurationHydration, true);

    // ETag / If-None-Match caching on batch metadata hydration (up to 50 IDs)
    let callCount = 0;
    const mockFetch = async (_url, init = {}) => {
      callCount += 1;
      if (init.headers && init.headers['If-None-Match'] === '"etag-batch-1"') {
        return new Response(null, { status: 304 });
      }
      return new Response(
        JSON.stringify({
          etag: '"etag-batch-1"',
          items: [
            {
              id: 'zeroDur1234',
              snippet: { title: 'LangChain & RAG Architecture', channelTitle: 'Krish Naik', tags: ['rag', 'llm'] },
              contentDetails: { duration: 'PT18M45S' },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json', ETag: '"etag-batch-1"' } }
      );
    };
    const tracker = new mod.QuotaTracker(1000);
    const hydrated1 = await mod.hydrateVideoMetadataBatch(['zeroDur1234'], {
      youtubeApiKey: 'test-key',
      fetchImpl: mockFetch,
      quotaTracker: tracker,
    });
    assert.equal(hydrated1.zeroDur1234.durationSeconds, 1125);
    assert.equal(tracker.getSnapshot().usedUnits, 1);

    const hydrated2 = await mod.hydrateVideoMetadataBatch(['zeroDur1234'], {
      youtubeApiKey: 'test-key',
      fetchImpl: mockFetch,
      quotaTracker: tracker,
    });
    assert.equal(hydrated2.zeroDur1234.durationSeconds, 1125);
    assert.equal(callCount, 2);

    // 2. Next Up ranking: accurate topic/series reasons + Strict Tech Only gating
    const anchor = {
      id: 'c1',
      videoId: 'nlpLect0001',
      title: 'NLP & Transformers Lecture #1: Tokenization',
      channel: 'Andrej Karpathy',
      domain: 'AI & Machine Learning',
      category: 'NLP & Transformers',
      subcategoryId: 3,
      duration: 1500,
      timestamp: Date.now() - 3600_000,
      source: 'search',
      tags: ['nlp', 'transformers', 'llm'],
    };
    const candidates = [
      {
        id: 'c2',
        videoId: 'nlpLect0002',
        title: 'NLP & Transformers Lecture #2: Self-Attention & GPT',
        channel: 'Andrej Karpathy',
        domain: 'AI & Machine Learning',
        category: 'NLP & Transformers',
        subcategoryId: 3,
        duration: 1800,
        timestamp: Date.now() - 1800_000,
        source: 'search',
        tags: ['nlp', 'transformers', 'llm'],
      },
      {
        id: 'live-chat1',
        videoId: 'casualLiv01',
        title: 'Lets Catch Up | Live Streaming',
        channel: 'Piyush Garg',
        domain: 'Cloud & DevOps',
        category: 'DevOps',
        duration: 3600,
        timestamp: Date.now(),
        source: 'search',
        tags: ['live'],
      },
      {
        id: 'short-1',
        videoId: 'shortVid001',
        title: 'Python Tips #shorts',
        channel: 'Fireship',
        domain: 'Programming Languages',
        category: 'Python',
        duration: 45,
        timestamp: Date.now(),
        source: 'search',
        tags: ['shorts'],
      },
    ];
    const nextUpStrict = mod.rankVideoToVideoRecommendations({
      anchor,
      candidates,
      strictTechOnly: true,
      limit: 10,
    });
    assert.equal(nextUpStrict[0].videoId, 'nlpLect0002');
    assert.match(nextUpStrict[0].reason, /Next Episode \(#2\)/);
    assert.equal(nextUpStrict.some((r) => r.videoId === 'casualLiv01'), false);
    assert.equal(nextUpStrict.some((r) => r.videoId === 'shortVid001'), false);

    // 3. Today's Watch Mix: excludes 0-duration items, never invents 12:00 fallback, respects daily goal
    const mixPool = [
      ...candidates.filter((c) => c.videoId === 'nlpLect0002'),
      {
        id: 'live-nodur',
        videoId: 'missingDur1',
        title: 'RAG Evaluation Pipeline',
        channel: 'Krish Naik',
        domain: 'AI & Machine Learning',
        category: 'Generative AI & LLMs',
        duration: 0,
        timestamp: Date.now(),
        source: 'search',
        tags: ['rag', 'llm'],
      },
      {
        id: 'mix-a',
        videoId: 'mixVid00001',
        title: 'Building FastAPI Microservices with Docker',
        channel: 'Piyush Garg',
        domain: 'Cloud & DevOps',
        category: 'Docker Containerization',
        duration: 900, // 15m
        timestamp: Date.now() - 7200_000,
        source: 'search',
        tags: ['docker', 'fastapi'],
      },
      {
        id: 'mix-b',
        videoId: 'mixVid00002',
        title: 'PostgreSQL Indexing & Query Plans',
        channel: 'Hussein Nasser',
        domain: 'Security & Data',
        category: 'SQL',
        duration: 720, // curated non-live real 12m video
        timestamp: Date.now() - 14400_000,
        source: 'search',
        tags: ['postgres', 'sql'],
      },
    ];
    const mixResult = mod.packDailyWatchMix({
      records: mixPool,
      dailyGoalMinutes: 45,
      strictTechOnly: true,
      watchHistory: [],
    });
    assert.ok(mixResult.missingDurationIds.includes('missingDur1'));
    assert.equal(mixResult.items.some((i) => i.record.videoId === 'missingDur1'), false);
    assert.ok(mixResult.totalSeconds > 0);
    assert.ok(mixResult.totalSeconds <= Math.round(45 * 60 * 1.15));

    // 4. recStream: deterministic eventId + reconnect deduplication + smooth merge
    const buf = new mod.SeenEventRingBuffer(50);
    const pub1 = mod.publishRecommendationBatch([mixPool[0], mixPool[2]], {
      source: 'sse',
      seenBuffer: buf,
    });
    const pubDup = mod.publishRecommendationBatch([mixPool[2], mixPool[0]], {
      source: 'sse',
      seenBuffer: buf,
    });
    assert.equal(pub1.emitted, true);
    assert.match(pub1.event.eventId, /^rec:[0-9a-f]{8}$/);
    assert.equal(pubDup.emitted, false);
    assert.equal(pubDup.event.eventId, pub1.event.eventId);

    const merged = mod.mergeRecommendationCandidates([mixPool[0]], [mixPool[2]]);
    assert.equal(merged.length, 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Netlify & Cloudflare /api/rooms/sync enforces monotonic sequence and /api/push/register-token stores FCM tokens', async () => {
  const targets = [
    (req) => handler(req),
    (req) => worker.fetch(req, {}, {}),
  ];
  for (const invoke of targets) {
    const postRes = await invoke(
      new Request('https://tubec.netlify.app/api/rooms/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: 'room-transformers-blr',
          videoId: 'wjZofJX0v4M',
          hostId: 'host_ananya',
          playbackState: 'PLAYING',
          anchorPositionSec: 342.5,
          playbackRate: 1.25,
          activeParticipants: 14,
          sequence: 10,
        }),
      })
    );
    assert.equal(postRes.status, 200);
    const postData = await postRes.json();
    assert.equal(postData.success, true);
    assert.equal(postData.room.sequence, 10);
    assert.equal(postData.room.playbackRate, 1.25);

    const fcmRes = await invoke(
      new Request('https://tubec.netlify.app/api/push/register-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: 'fcm_test_token_123456',
          deviceId: 'dev_pixel8',
          platform: 'android',
        }),
      })
    );
    assert.equal(fcmRes.status, 200);
    const fcmData = await fcmRes.json();
    assert.equal(fcmData.success, true);
  }

  // Monotonic sequence guard on Netlify stateful memory map
  const staleRes = await handler(
    new Request('https://tubec.netlify.app/api/rooms/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId: 'room-transformers-blr',
        videoId: 'wjZofJX0v4M',
        anchorPositionSec: 12,
        sequence: 5,
      }),
    })
  );
  assert.equal(staleRes.status, 200);
  const staleData = await staleRes.json();
  assert.equal(staleData.ignoredStale, true);
  assert.equal(staleData.room.sequence, 10);
});

test('shared/youtubeLiveFeed.mjs, Netlify, and Cloudflare /api/channel/resolve handle /user/, /c/, /channel/UC..., and /@handle paths cleanly', async () => {
  const cases = [
    {
      label: '/user/<name>',
      inputs: ['https://www.youtube.com/user/krishnaik06', '/user/krishnaik06'],
      expectedPath: '/user/krishnaik06',
      expectedChannelId: '',
      expectedHandleLabel: '',
      channelTitle: 'Krish Naik',
      channelIdInHtml: 'UC_x5XG1OV2P6uZZ5FSM9Ttw',
      vanityUrl: 'https://www.youtube.com/@krishnaik06',
      videoId: 'usrVid12345',
      videoTitle: 'Agentic AI with LangGraph Masterclass',
    },
    {
      label: '/c/<name>',
      inputs: ['https://www.youtube.com/c/Freecodecamp/featured', '/c/Freecodecamp'],
      expectedPath: '/c/Freecodecamp',
      expectedChannelId: '',
      expectedHandleLabel: '',
      channelTitle: 'freeCodeCamp.org',
      channelIdInHtml: 'UC8butISFwT-Wl7EV0hUK0BQ',
      vanityUrl: 'https://www.youtube.com/@freecodecamp',
      videoId: 'cVid1234567',
      videoTitle: 'Full Stack TypeScript & React Course',
    },
    {
      label: '/channel/UC...',
      inputs: ['https://www.youtube.com/channel/UC8butISFwT-Wl7EV0hUK0BQ', '/channel/UC8butISFwT-Wl7EV0hUK0BQ'],
      expectedPath: '/channel/UC8butISFwT-Wl7EV0hUK0BQ',
      expectedChannelId: 'UC8butISFwT-Wl7EV0hUK0BQ',
      expectedHandleLabel: '',
      channelTitle: 'freeCodeCamp.org',
      channelIdInHtml: 'UC8butISFwT-Wl7EV0hUK0BQ',
      vanityUrl: 'https://www.youtube.com/@freecodecamp',
      videoId: 'chVid123456',
      videoTitle: 'PostgreSQL Database Internals Course',
    },
    {
      label: '/@<handle>',
      inputs: ['https://www.youtube.com/@AndrejKarpathy', '/@AndrejKarpathy'],
      expectedPath: '/@AndrejKarpathy',
      expectedChannelId: '',
      expectedHandleLabel: '@AndrejKarpathy',
      channelTitle: 'Andrej Karpathy',
      channelIdInHtml: 'UCXUPKJO5MZQN11PqgIvyuvQ',
      vanityUrl: 'https://www.youtube.com/@AndrejKarpathy',
      videoId: 'hdlVid12345',
      videoTitle: 'Let us build GPT from scratch in Python',
    },
  ];

  // 1. Unit assertions on parseYouTubeChannelInput
  for (const c of cases) {
    for (const rawInput of c.inputs) {
      const parsed = parseYouTubeChannelInput(rawInput);
      assert.equal(parsed.isPlaylist, false, `${c.label} (${rawInput}) should not be playlist`);
      assert.equal(parsed.channelPath, c.expectedPath, `${c.label} (${rawInput}) channelPath mismatch`);
      assert.equal(parsed.channelId, c.expectedChannelId, `${c.label} (${rawInput}) channelId mismatch`);
      assert.equal(parsed.handleLabel, c.expectedHandleLabel, `${c.label} (${rawInput}) handleLabel mismatch`);
    }
  }

  // 2. Mock fetch for fetchSingleChannelLiveUploads + Netlify /api/channel/resolve + Cloudflare /api/channel/resolve
  const buildChannelHtml = (c) => {
    const ytData = {
      metadata: {
        channelMetadataRenderer: {
          title: c.channelTitle,
          externalId: c.channelIdInHtml,
          vanityChannelUrl: c.vanityUrl,
          avatar: { thumbnails: [{ url: 'https://yt3.googleusercontent.com/avatar.jpg' }] },
        },
      },
      contents: {
        twoColumnBrowseResultsRenderer: {
          tabs: [
            {
              tabRenderer: {
                content: {
                  richGridRenderer: {
                    contents: [
                      {
                        richItemRenderer: {
                          content: {
                            videoRenderer: {
                              videoId: c.videoId,
                              title: { runs: [{ text: c.videoTitle }] },
                              lengthText: { simpleText: '18:30' },
                              publishedTimeText: { simpleText: '2 days ago' },
                              viewCountText: { simpleText: '42K views' },
                            },
                          },
                        },
                      },
                    ],
                  },
                },
              },
            },
          ],
        },
      },
    };
    return `<!doctype html><html><script>var ytInitialData = ${JSON.stringify(ytData)};</script></html>`;
  };

  const requestedUrls = [];
  const mockFetch = async (url) => {
    const str = String(url);
    requestedUrls.push(str);

    // For /channel/UC... RSS probe, return 404 here so we also exercise HTML /channel/UC.../videos resolution cleanly
    if (str.includes('/feeds/videos.xml')) {
      return new Response('', { status: 404 });
    }
    const matched = cases.find((c) => str === `https://www.youtube.com${c.expectedPath}/videos`);
    if (matched) {
      return new Response(buildChannelHtml(matched), {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
    return new Response('Not Found', { status: 404 });
  };

  const origFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;

  try {
    // Shared module: fetchSingleChannelLiveUploads
    for (const c of cases) {
      for (const rawInput of c.inputs) {
        requestedUrls.length = 0;
        const uploads = await fetchSingleChannelLiveUploads(rawInput, { fetchImpl: mockFetch });
        assert.ok(
          requestedUrls.includes(`https://www.youtube.com${c.expectedPath}/videos`),
          `fetchSingleChannelLiveUploads should request ${c.expectedPath}/videos for ${rawInput}`
        );
        assert.equal(uploads.length, 1, `Expected 1 upload for ${rawInput}`);
        assert.equal(uploads[0].videoId, c.videoId);
        assert.equal(uploads[0].title, c.videoTitle);
        assert.equal(uploads[0].channel, c.channelTitle);
        assert.equal(uploads[0].duration, 1110);
      }
    }

    // Netlify & Cloudflare /api/channel/resolve
    const endpoints = [
      { name: 'Netlify', invoke: (req) => handler(req) },
      { name: 'Cloudflare', invoke: (req) => worker.fetch(req, {}, {}) },
    ];

    for (const ep of endpoints) {
      const missingRes = await ep.invoke(new Request('https://tubec.netlify.app/api/channel/resolve'));
      assert.equal(missingRes.status, 400);
      const missingJson = await missingRes.json();
      assert.equal(missingJson.success, false);

      for (const c of cases) {
        for (const rawInput of c.inputs) {
          requestedUrls.length = 0;
          const res = await ep.invoke(
            new Request(`https://tubec.netlify.app/api/channel/resolve?q=${encodeURIComponent(rawInput)}`)
          );
          assert.equal(res.status, 200, `${ep.name} failed for ${rawInput}`);
          const data = await res.json();
          assert.ok(
            requestedUrls.includes(`https://www.youtube.com${c.expectedPath}/videos`),
            `${ep.name} should fetch https://www.youtube.com${c.expectedPath}/videos for ${rawInput}, got ${JSON.stringify(requestedUrls)}`
          );
          assert.equal(data.success, true, `${ep.name} success=false for ${rawInput}`);
          assert.equal(data.channelName, c.channelTitle);
          assert.equal(data.total, 1);
          assert.equal(data.videos[0].videoId, c.videoId);
          assert.equal(data.videos[0].title, c.videoTitle);
          assert.equal(data.videos[0].duration, 1110);
          if (ep.name === 'Netlify') {
            assert.equal(data.channelUrl, `https://www.youtube.com${c.expectedPath}`);
          }
        }
      }
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Awesome channels catalog (Part 1, Part 2, and merged curatedChannels) has >= 180 channels, zero duplicate IDs, and valid taxonomy domains/subcategoryIds', async () => {
  const esbuild = await import('esbuild');
  const os = await import('node:os');
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devtube-catalog-test-'));
  const entryCode = `
    export * from ${JSON.stringify(path.resolve('src/taxonomy.ts'))};
    export * from ${JSON.stringify(path.resolve('src/data/awesomeChannelsPart1.ts'))};
    export * from ${JSON.stringify(path.resolve('src/data/awesomeChannelsPart2.ts'))};
    export * from ${JSON.stringify(path.resolve('src/components/curatedChannels.ts'))};
  `;
  const entryPath = path.join(tmpDir, 'entry.ts');
  const outPath = path.join(tmpDir, 'bundle.mjs');
  fs.writeFileSync(entryPath, entryCode, 'utf8');

  try {
    await esbuild.build({
      entryPoints: [entryPath],
      bundle: true,
      format: 'esm',
      platform: 'browser',
      outfile: outPath,
      logLevel: 'silent',
    });
    const mod = await import(pathToFileURL(outPath).href);

    assert.equal(mod.DOMAINS.length, 8);
    assert.equal(mod.SUBCATEGORIES.length, 57);

    const validDomains = new Set(mod.DOMAINS.map((d) => d.name));
    const subById = new Map(mod.SUBCATEGORIES.map((s) => [s.id, s]));

    const combinedAwesomeCount = mod.AWESOME_CHANNELS_PART1.length + mod.AWESOME_CHANNELS_PART2.length;
    assert.ok(
      combinedAwesomeCount >= 180,
      `Expected combined awesome channel seeds >= 180, got ${combinedAwesomeCount}`
    );
    assert.ok(
      mod.DEFAULT_CURATED_CHANNELS.length >= 180,
      `Expected DEFAULT_CURATED_CHANNELS.length >= 180, got ${mod.DEFAULT_CURATED_CHANNELS.length}`
    );

    const validateList = (label, list) => {
      const seenIds = new Set();
      for (const ch of list) {
        assert.ok(ch.id && typeof ch.id === 'string', `${label}: channel missing string id`);
        assert.equal(seenIds.has(ch.id), false, `${label}: duplicate channel id "${ch.id}"`);
        seenIds.add(ch.id);

        assert.ok(
          validDomains.has(ch.domain),
          `${label}: channel "${ch.id}" has invalid domain "${ch.domain}"`
        );
        const sub = subById.get(ch.subcategoryId);
        assert.ok(
          sub,
          `${label}: channel "${ch.id}" has unknown subcategoryId ${ch.subcategoryId}`
        );
        assert.equal(
          sub.domainName,
          ch.domain,
          `${label}: channel "${ch.id}" domain "${ch.domain}" does not match subcategoryId ${ch.subcategoryId} domain "${sub.domainName}"`
        );
      }
    };

    validateList('AWESOME_CHANNELS_PART1', mod.AWESOME_CHANNELS_PART1);
    validateList('AWESOME_CHANNELS_PART2', mod.AWESOME_CHANNELS_PART2);
    validateList('DEFAULT_CURATED_CHANNELS', mod.DEFAULT_CURATED_CHANNELS);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Vercel serverless API adapter and vercel.json route /api/* and /sitemap.xml cleanly', async () => {
  const vercelJson = JSON.parse(fs.readFileSync(path.resolve('vercel.json'), 'utf8'));
  assert.equal(vercelJson.outputDirectory, 'dist');
  assert.ok(Array.isArray(vercelJson.rewrites) && vercelJson.rewrites.length >= 3);

  const invokeVercel = (urlPath, method = 'GET') =>
    new Promise((resolve) => {
      const headersOut = {};
      const res = {
        statusCode: 200,
        setHeader(k, v) {
          headersOut[k.toLowerCase()] = v;
        },
        end(buf) {
          resolve({
            status: res.statusCode,
            headers: headersOut,
            body: Buffer.isBuffer(buf) ? buf.toString('utf8') : String(buf || ''),
          });
        },
      };
      const req = {
        method,
        url: urlPath,
        headers: { host: 'devtube.vercel.app', 'x-forwarded-proto': 'https' },
        on() {},
      };
      void vercelHandler(req, res);
    });

  const health = await invokeVercel('/api/index?__path=/api/health');
  assert.equal(health.status, 200);
  const healthJson = JSON.parse(health.body);
  assert.equal(healthJson.status, 'online');

  const sitemap = await invokeVercel('/api/index?__path=/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.match(sitemap.body, /<urlset/);
  assert.match(sitemap.body, /https:\/\/devtube\.vercel\.app\//);
});

test('wrangler.toml, netlify.toml, and vercel.json declare valid bindings, /push/subscribe rewrites, and assetlinks headers', async () => {
  const { spawnSync } = await import('node:child_process');

  const pyRes = spawnSync(
    'python',
    [
      '-c',
      "import tomllib, json; print(json.dumps(tomllib.load(open('wrangler.toml', 'rb'))))",
    ],
    { encoding: 'utf8' }
  );
  assert.equal(pyRes.status, 0, `wrangler.toml must parse as valid TOML: ${pyRes.stderr}`);
  const wrangler = JSON.parse(pyRes.stdout);
  assert.ok(
    Array.isArray(wrangler.kv_namespaces) &&
      wrangler.kv_namespaces.some((ns) => ns.binding === 'PUSH_SUBSCRIPTIONS'),
    'wrangler.toml must bind PUSH_SUBSCRIPTIONS KV namespace'
  );
  assert.ok(
    wrangler.durable_objects &&
      Array.isArray(wrangler.durable_objects.bindings) &&
      wrangler.durable_objects.bindings.some(
        (b) => b.name === 'REALTIME_HUB' && b.class_name === 'DevTubeRealtimeHub'
      ),
    'wrangler.toml must bind REALTIME_HUB -> DevTubeRealtimeHub Durable Object'
  );
  assert.ok(
    Array.isArray(wrangler.migrations) &&
      wrangler.migrations.some(
        (m) =>
          (Array.isArray(m.new_sqlite_classes) && m.new_sqlite_classes.includes('DevTubeRealtimeHub')) ||
          (Array.isArray(m.new_classes) && m.new_classes.includes('DevTubeRealtimeHub'))
      ),
    'wrangler.toml must declare Durable Object migration for DevTubeRealtimeHub'
  );

  const vercelJson = JSON.parse(fs.readFileSync(path.resolve('vercel.json'), 'utf8'));
  const pushRewriteIdx = vercelJson.rewrites.findIndex(
    (r) => r.source === '/push/subscribe' && String(r.destination || '').includes('/api/index')
  );
  const spaFallbackIdx = vercelJson.rewrites.findIndex((r) => r.destination === '/index.html');
  assert.ok(pushRewriteIdx >= 0, 'vercel.json must rewrite /push/subscribe to /api/index');
  assert.ok(spaFallbackIdx > pushRewriteIdx, 'vercel.json /push/subscribe rewrite must precede SPA fallback');
  assert.match(vercelJson.rewrites[spaFallbackIdx].source, /push\\\/subscribe|push\/subscribe/);
  assert.ok(
    Array.isArray(vercelJson.headers) &&
      vercelJson.headers.some(
        (h) =>
          h.source === '/.well-known/assetlinks.json' &&
          Array.isArray(h.headers) &&
          h.headers.some((kv) => kv.key.toLowerCase() === 'content-type' && kv.value.includes('application/json'))
      ),
    'vercel.json must serve /.well-known/assetlinks.json with application/json Content-Type'
  );

  const netlifyToml = fs.readFileSync(path.resolve('netlify.toml'), 'utf8');
  const pushIdx = netlifyToml.indexOf('from = "/push/subscribe"');
  const catchAllIdx = netlifyToml.indexOf('from = "/*"');
  assert.ok(pushIdx >= 0, 'netlify.toml must declare /push/subscribe redirect');
  assert.ok(catchAllIdx > pushIdx, 'netlify.toml /push/subscribe redirect must precede /* SPA fallback');
  assert.match(netlifyToml, /for\s*=\s*"\/\.well-known\/assetlinks\.json"/);
  assert.match(netlifyToml, /Content-Type\s*=\s*"application\/json"/);
});

test('Netlify & Cloudflare /api/health, /api/live-feeds, and /api/notifications/broadcast -> /api/events/recent parity', async () => {
  const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">
  <yt:channelId>UC_x5XG1OV2P6uZZ5FSM9Ttw</yt:channelId>
  <author><name>Krish Naik</name></author>
  <entry>
    <yt:videoId>liveFeed123</yt:videoId>
    <yt:channelId>UC_x5XG1OV2P6uZZ5FSM9Ttw</yt:channelId>
    <title>Production Agentic AI Workflows</title>
    <published>2026-12-20T10:00:00+00:00</published>
  </entry>
</feed>`;

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('feeds/videos.xml')) {
      return new Response(sampleRss, { status: 200, headers: { 'Content-Type': 'application/xml' } });
    }
    return new Response('{}', { status: 404 });
  };

  try {
    // 1. /api/health capabilities & sseSupported flags
    const netlifyHealthRes = await handler(new Request('https://tubec.netlify.app/api/health'));
    assert.equal(netlifyHealthRes.status, 200);
    const netlifyHealth = await netlifyHealthRes.json();
    assert.equal(netlifyHealth.sseSupported, false);
    assert.ok(netlifyHealth.capabilities && typeof netlifyHealth.capabilities === 'object');
    assert.equal(netlifyHealth.capabilities.pushVapidConfigured, false);
    assert.equal(netlifyHealth.capabilities.pushFcmConfigured, false);

    const cfHealthRes = await worker.fetch(new Request('https://devtube.workers.dev/api/health'), {});
    assert.equal(cfHealthRes.status, 200);
    const cfHealth = await cfHealthRes.json();
    assert.equal(cfHealth.status, 'online');
    assert.equal(cfHealth.platform, 'cloudflare');
    assert.equal(typeof cfHealth.sseSupported, 'boolean');
    assert.ok(cfHealth.capabilities && typeof cfHealth.capabilities === 'object');

    // 2. /api/live-feeds alias + /api/notifications/broadcast persistence into /api/events/recent
    const targets = [
      { name: 'Netlify', invoke: (req) => handler(req) },
      { name: 'Cloudflare', invoke: (req) => worker.fetch(req, {}) },
    ];

    for (const target of targets) {
      const feedRes = await target.invoke(
        new Request('https://tubec.netlify.app/api/live-feeds?handles=UC_x5XG1OV2P6uZZ5FSM9Ttw&force=1')
      );
      assert.equal(feedRes.status, 200, `${target.name} /api/live-feeds failed`);
      const feedData = await feedRes.json();
      assert.equal(feedData.success, true);
      assert.ok(Array.isArray(feedData.uploads) && feedData.uploads.length >= 1);
      assert.equal(feedData.uploads[0].videoId, 'liveFeed123');

      const notifTitle = `${target.name} Release Alert`;
      const notifMsg = `Synced broadcast test for ${target.name}`;
      const bcastRes = await target.invoke(
        new Request('https://tubec.netlify.app/api/notifications/broadcast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: notifTitle,
            message: notifMsg,
            type: 'success',
            url: '/?tab=community',
          }),
        })
      );
      assert.equal(bcastRes.status, 200, `${target.name} broadcast failed`);
      const bcastData = await bcastRes.json();
      assert.equal(bcastData.success, true);
      assert.ok(bcastData.notification && bcastData.notification.id);
      assert.equal(bcastData.notification.title, notifTitle);
      assert.equal(bcastData.notification.message, notifMsg);
      assert.ok(bcastData.delivered && typeof bcastData.delivered === 'object');
      assert.equal(bcastData.delivered.webPush.configured, false);
      assert.equal(bcastData.delivered.fcm.configured, false);

      const recentRes = await target.invoke(new Request('https://tubec.netlify.app/api/events/recent?limit=20'));
      assert.equal(recentRes.status, 200);
      const recentData = await recentRes.json();
      assert.equal(typeof recentData.serverTime, 'number');
      assert.ok(Array.isArray(recentData.notifications));
      assert.ok(
        recentData.notifications.some((n) => n.id === bcastData.notification.id && n.title === notifTitle),
        `${target.name} /api/events/recent must return broadcast notification`
      );

      const futureSince = recentData.serverTime + 60_000;
      const filteredRes = await target.invoke(
        new Request(`https://tubec.netlify.app/api/events/recent?limit=20&since=${futureSince}`)
      );
      assert.equal(filteredRes.status, 200);
      const filteredData = await filteredRes.json();
      assert.equal(
        filteredData.notifications.some((n) => n.id === bcastData.notification.id),
        false,
        `${target.name} /api/events/recent?since= must exclude older notifications`
      );
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Multi-device SHA-256 non-collision on /push/subscribe and /api/push/register-token across Netlify and Cloudflare KV', async () => {
  const sharedEndpointPrefix = 'https://fcm.googleapis.com/fcm/send/shared-prefix-0123456789abcdef-';
  const ep1 = `${sharedEndpointPrefix}device-alpha-1111`;
  const ep2 = `${sharedEndpointPrefix}device-beta-2222`;

  const sharedTokenPrefix = 'd9xK8mQ2pL7vR4wN1zB6cJ3fH5tY0uA8sE2gM4nP7qR9vW1xZ_';
  const tok1 = `${sharedTokenPrefix}pixel8_alpha`;
  const tok2 = `${sharedTokenPrefix}nothing2_beta`;

  // Validation checks
  for (const invoke of [(req) => handler(req), (req) => worker.fetch(req, {})]) {
    const badSub = await invoke(
      new Request('https://tubec.netlify.app/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keys: { p256dh: 'abc', auth: 'def' } }),
      })
    );
    assert.equal(badSub.status, 400);

    const badTok = await invoke(
      new Request('https://tubec.netlify.app/api/push/register-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: 'dev_no_token' }),
      })
    );
    assert.equal(badTok.status, 400);
  }

  // 1. Netlify multi-device persistence check
  const netSub1 = await (
    await handler(
      new Request('https://tubec.netlify.app/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: ep1, keys: { p256dh: 'key1', auth: 'auth1' } }),
      })
    )
  ).json();
  const netSub2 = await (
    await handler(
      new Request('https://tubec.netlify.app/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: ep2, keys: { p256dh: 'key2', auth: 'auth2' } }),
      })
    )
  ).json();
  assert.equal(netSub1.success, true);
  assert.equal(netSub2.success, true);
  assert.ok(netSub2.totalSubscriptions >= 2, 'Two subscriptions sharing FCM prefix must not collide on Netlify');
  assert.ok(netSub2.totalSubscriptions > netSub1.totalSubscriptions);

  const netTok1 = await (
    await handler(
      new Request('https://tubec.netlify.app/api/push/register-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: tok1, deviceId: 'alpha', platform: 'android' }),
      })
    )
  ).json();
  const netTok2 = await (
    await handler(
      new Request('https://tubec.netlify.app/api/push/register-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: tok2, deviceId: 'beta', platform: 'android' }),
      })
    )
  ).json();
  assert.equal(netTok1.success, true);
  assert.equal(netTok2.success, true);
  assert.ok(netTok2.totalTokens > netTok1.totalTokens, 'Two FCM tokens sharing prefix must not collide on Netlify');

  // 2. Cloudflare Worker with mock PUSH_SUBSCRIPTIONS KV store
  const kvMap = new Map();
  const mockKv = {
    async get(key) {
      return kvMap.has(key) ? kvMap.get(key) : null;
    },
    async put(key, value) {
      kvMap.set(key, String(value));
    },
    async delete(key) {
      kvMap.delete(key);
    },
    async list({ prefix = '', limit = 100 } = {}) {
      const keys = Array.from(kvMap.keys())
        .filter((k) => k.startsWith(prefix))
        .slice(0, limit)
        .map((name) => ({ name }));
      return { keys, list_complete: true };
    },
  };
  const cfEnv = { PUSH_SUBSCRIPTIONS: mockKv };

  for (const [ep, suffix] of [
    [ep1, '1'],
    [ep2, '2'],
  ]) {
    const res = await worker.fetch(
      new Request('https://devtube.workers.dev/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: ep, keys: { p256dh: `p_${suffix}`, auth: `a_${suffix}` } }),
      }),
      cfEnv
    );
    assert.equal(res.status, 200);
    assert.equal((await res.json()).success, true);
  }

  for (const [tok, dev] of [
    [tok1, 'alpha'],
    [tok2, 'beta'],
  ]) {
    const res = await worker.fetch(
      new Request('https://devtube.workers.dev/api/push/register-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: tok, deviceId: dev, platform: 'android' }),
      }),
      cfEnv
    );
    assert.equal(res.status, 200);
    assert.equal((await res.json()).success, true);
  }

  const subKeys = Array.from(kvMap.keys()).filter((k) => k.startsWith('sub_'));
  const fcmKeys = Array.from(kvMap.keys()).filter((k) => k.startsWith('fcm_'));
  assert.equal(subKeys.length, 2, 'Cloudflare KV must store 2 distinct SHA-256 subscription keys');
  assert.equal(fcmKeys.length, 2, 'Cloudflare KV must store 2 distinct SHA-256 FCM token keys');
  for (const k of subKeys) assert.match(k, /^sub_[0-9a-f]{64}$/);
  for (const k of fcmKeys) assert.match(k, /^fcm_[0-9a-f]{64}$/);
});

test('shared/pushDispatch.mjs handles missing credentials, invalid subscription keys, VAPID Web Push, and FCM v1/legacy dispatch', async () => {
  const pushMod = await import('../shared/pushDispatch.mjs');
  const nodeCrypto = await import('node:crypto');

  // 1. Missing credentials -> graceful no-op diagnostics, never throws
  const emptyStatus = pushMod.getPushCredentialStatus({});
  assert.equal(emptyStatus.vapidConfigured, false);
  assert.equal(emptyStatus.fcmConfigured, false);
  assert.equal(emptyStatus.fcmMode, 'none');

  const noVapidRes = await pushMod.dispatchWebPushBatch(
    [{ endpoint: 'https://push.example/sub1', keys: { p256dh: 'abc', auth: 'def' } }],
    { title: 'Test', message: 'Hello' },
    {}
  );
  assert.equal(noVapidRes.configured, false);
  assert.equal(noVapidRes.sent, 0);
  assert.equal(noVapidRes.reason, 'vapid_not_configured');

  const noFcmRes = await pushMod.dispatchFcmBatch(['tok-1'], { title: 'Test', message: 'Hello' }, {});
  assert.equal(noFcmRes.configured, false);
  assert.equal(noFcmRes.sent, 0);
  assert.equal(noFcmRes.reason, 'fcm_not_configured');

  const bcastNoCreds = await pushMod.dispatchPushBroadcast({
    webPushSubs: [{ endpoint: 'https://push.example/sub1', keys: { p256dh: 'abc', auth: 'def' } }],
    fcmTokens: ['tok-1'],
    notification: { id: 'n1', title: 'Hi', message: 'Msg', type: 'info', timestamp: Date.now() },
    env: {},
  });
  assert.equal(bcastNoCreds.webPush.configured, false);
  assert.equal(bcastNoCreds.fcm.configured, false);

  // 2. VAPID Web Push with real generated P-256 JWK/raw base64url keys + malformed subscription guard
  const vapidKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const vapidJwk = await crypto.subtle.exportKey('jwk', vapidKeyPair.privateKey);
  const rawPubBytes = Buffer.concat([
    Buffer.from([0x04]),
    Buffer.from(vapidJwk.x, 'base64url'),
    Buffer.from(vapidJwk.y, 'base64url'),
  ]);
  const vapidPublicKey = rawPubBytes.toString('base64url');
  const vapidPrivateKey = vapidJwk.d;

  const clientEcdh = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const clientPubRaw = Buffer.from(await crypto.subtle.exportKey('raw', clientEcdh.publicKey)).toString('base64url');
  const clientAuth = nodeCrypto.randomBytes(16).toString('base64url');

  const pushCalls = [];
  const mockWebPushFetch = async (url, init = {}) => {
    pushCalls.push({ url: String(url), init });
    return new Response('', { status: 201 });
  };

  const webPushEnv = {
    VAPID_PUBLIC_KEY: vapidPublicKey,
    VAPID_PRIVATE_KEY: vapidPrivateKey,
    VAPID_SUBJECT: 'mailto:alerts@devtube.app',
  };
  assert.equal(pushMod.getPushCredentialStatus(webPushEnv).vapidConfigured, true);

  const webPushRes = await pushMod.dispatchWebPushBatch(
    [
      { endpoint: 'https://push.example/missing-keys' },
      { endpoint: 'https://push.example/valid-sub', keys: { p256dh: clientPubRaw, auth: clientAuth } },
    ],
    { id: 'n_vapid', title: 'VAPID Alert', message: 'Encrypted RFC 8291 payload', url: '/?v=fOvTtapxa9c' },
    webPushEnv,
    { fetchImpl: mockWebPushFetch }
  );
  assert.equal(webPushRes.configured, true);
  assert.equal(webPushRes.sent, 1);
  assert.equal(webPushRes.failed, 1);
  assert.equal(webPushRes.results.length, 2);
  assert.equal(webPushRes.results[0].ok, false);
  assert.equal(webPushRes.results[1].ok, true);
  assert.equal(pushCalls.length, 1);
  assert.equal(pushCalls[0].url, 'https://push.example/valid-sub');
  assert.equal(pushCalls[0].init.method, 'POST');
  const headers = new Headers(pushCalls[0].init.headers);
  assert.match(headers.get('authorization') || '', /^vapid t=[^,]+,\s*k=/i);
  assert.equal(headers.get('content-encoding'), 'aes128gcm');
  assert.equal(headers.get('ttl'), '60');
  assert.ok(pushCalls[0].init.body && pushCalls[0].init.body.byteLength > 0);

  // 3. FCM Legacy dispatch via mocked fetchImpl
  const legacyCalls = [];
  const legacyRes = await pushMod.dispatchFcmBatch(
    ['fcm_tok_legacy_1'],
    { id: 'n_leg', title: 'Legacy FCM', message: 'Legacy dispatch ok' },
    { FCM_SERVER_KEY: 'legacy-secret-key' },
    {
      fetchImpl: async (url, init = {}) => {
        legacyCalls.push({ url: String(url), init });
        return new Response(JSON.stringify({ success: 1 }), { status: 200 });
      },
    }
  );
  assert.equal(legacyRes.configured, true);
  assert.equal(legacyRes.mode, 'legacy');
  assert.equal(legacyRes.sent, 1);
  assert.equal(legacyCalls[0].url, 'https://fcm.googleapis.com/fcm/send');
  assert.equal(new Headers(legacyCalls[0].init.headers).get('authorization'), 'key=legacy-secret-key');

  // 4. FCM v1 dispatch with escaped \\n PEM normalization via mocked fetchImpl
  const { privateKey: rsaPem } = nodeCrypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  const escapedPem = rsaPem.replace(/\r?\n/g, '\\n');
  const v1Calls = [];
  const v1Res = await pushMod.dispatchFcmBatch(
    ['fcm_tok_v1_1'],
    { id: 'n_v1', title: 'FCM v1 Alert', message: 'OAuth2 + RS256 JWT dispatch' },
    {
      FIREBASE_PROJECT_ID: 'devtube-test-proj',
      FIREBASE_CLIENT_EMAIL: 'firebase-adminsdk@devtube-test-proj.iam.gserviceaccount.com',
      FIREBASE_PRIVATE_KEY: escapedPem,
    },
    {
      fetchImpl: async (url, init = {}) => {
        const u = String(url);
        v1Calls.push({ url: u, init });
        if (u.includes('oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'mock-google-token', expires_in: 3600 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ name: 'projects/devtube-test-proj/messages/1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    }
  );
  assert.equal(v1Res.configured, true);
  assert.equal(v1Res.mode, 'v1');
  assert.equal(v1Res.sent, 1);
  assert.equal(v1Res.failed, 0);
  assert.ok(v1Calls.some((c) => c.url.includes('oauth2.googleapis.com/token')));
  const fcmV1Call = v1Calls.find((c) =>
    c.url.includes('fcm.googleapis.com/v1/projects/devtube-test-proj/messages:send')
  );
  assert.ok(fcmV1Call, 'Expected FCM v1 messages:send request');
  assert.equal(new Headers(fcmV1Call.init.headers).get('authorization'), 'Bearer mock-google-token');
});
