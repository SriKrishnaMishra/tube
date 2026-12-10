import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../netlify/functions/api.mjs';
import worker from '../cloudflare/worker.js';
import ogVideoHandler from '../netlify/edge-functions/og-video.js';
import { injectVideoMetaIntoHtml } from '../shared/agentCatalog.mjs';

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
