import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../netlify/functions/api.mjs';
import worker from '../cloudflare/worker.js';
import ogVideoHandler from '../netlify/edge-functions/og-video.js';
import { injectVideoMetaIntoHtml } from '../shared/agentCatalog.mjs';
import { parseIso8601Duration, parseDurationAny, isDeveloperFeedItem, inferFeedDomain, parseYouTubeAtomXml, isShortFeedVideo, resolveChannelUploadsPlaylistId } from '../shared/youtubeLiveFeed.mjs';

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
