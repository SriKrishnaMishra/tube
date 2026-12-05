import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../netlify/functions/api.mjs';
import worker from '../cloudflare/worker.js';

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
