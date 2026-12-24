import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

async function loadBundledWebSyncModules() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devtube-web-sync-test-'));
  const entryCode = `
    export { isHostedEdgeHostname, isCloudflareEnvironment } from ${JSON.stringify(path.resolve('src/utils/liveSync.ts'))};
    export { extractNewPolledNotifications } from ${JSON.stringify(path.resolve('src/utils/cloudflareNotifications.ts'))};
  `;
  const entryPath = path.join(tmpDir, 'entry.ts');
  const outPath = path.join(tmpDir, 'bundle.mjs');
  fs.writeFileSync(entryPath, entryCode, 'utf8');

  await esbuild.build({
    entryPoints: [entryPath],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    outfile: outPath,
    logLevel: 'silent',
  });

  const mod = await import(pathToFileURL(outPath).href);
  return {
    mod,
    cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true }),
  };
}

test('public/live-config.json is valid JSON with productionUrl and null tunnelUrl (no dead trycloudflare default)', () => {
  const raw = fs.readFileSync(path.resolve('public/live-config.json'), 'utf8');
  const config = JSON.parse(raw);

  assert.equal(config.productionUrl, 'https://tubec.netlify.app');
  assert.equal(config.tunnelUrl, null);
  assert.equal(typeof config.updatedAt, 'number');
  assert.ok(config.updatedAt > 0);
  assert.equal(/trycloudflare\.com/i.test(raw), false, 'public/live-config.json must not hardcode *.trycloudflare.com');
});

test('public/manifest.json is valid JSON and includes all 5 required PWA shortcuts', () => {
  const raw = fs.readFileSync(path.resolve('public/manifest.json'), 'utf8');
  const manifest = JSON.parse(raw);

  assert.equal(manifest.short_name, 'DevTube');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.share_target && manifest.share_target.action === '/');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);
  assert.ok(Array.isArray(manifest.shortcuts), 'manifest.shortcuts must be an array');

  const urls = manifest.shortcuts.map((s) => s?.url);
  assert.ok(urls.some((u) => typeof u === 'string' && u.startsWith('/?v=')), 'Missing quick stream /?v=... shortcut');
  assert.ok(urls.includes('/?tab=browser'), 'Missing Browse /?tab=browser shortcut');
  assert.ok(urls.includes('/?tab=recommendations'), 'Missing AI Curate /?tab=recommendations shortcut');
  assert.ok(urls.includes('/?tab=community'), 'Missing Community /?tab=community shortcut');
  assert.ok(urls.includes('/?action=paste'), 'Missing Paste URL /?action=paste shortcut');

  for (const shortcut of manifest.shortcuts) {
    assert.ok(typeof shortcut.name === 'string' && shortcut.name.trim().length > 0);
    assert.ok(typeof shortcut.short_name === 'string' && shortcut.short_name.trim().length > 0);
    assert.ok(typeof shortcut.url === 'string' && shortcut.url.startsWith('/'));
  }
});

test('public/.well-known/assetlinks.json is valid JSON array targeting com.devtube.app', () => {
  const assetLinksPath = path.resolve('public/.well-known/assetlinks.json');
  assert.equal(fs.existsSync(assetLinksPath), true, 'public/.well-known/assetlinks.json must exist');

  const data = JSON.parse(fs.readFileSync(assetLinksPath, 'utf8'));
  assert.ok(Array.isArray(data) && data.length >= 1, 'assetlinks.json must be a non-empty JSON array');

  const entry = data.find((item) => item?.target?.package_name === 'com.devtube.app');
  assert.ok(entry, 'assetlinks.json must contain an entry for com.devtube.app');
  assert.ok(Array.isArray(entry.relation));
  assert.ok(entry.relation.includes('delegate_permission/common.handle_all_urls'));
  assert.equal(entry.target.namespace, 'android_app');
  assert.ok(
    Array.isArray(entry.target.sha256_cert_fingerprints) && entry.target.sha256_cert_fingerprints.length >= 1,
    'sha256_cert_fingerprints must be a non-empty array'
  );
  for (const fp of entry.target.sha256_cert_fingerprints) {
    assert.match(fp, /^([0-9A-Fa-f]{2}:){31}[0-9A-Fa-f]{2}$/);
  }
});

test('isHostedEdgeHostname recognizes .vercel.app, .netlify.app, .workers.dev, .pages.dev, and .trycloudflare.com case-insensitively', async () => {
  const { mod, cleanup } = await loadBundledWebSyncModules();
  try {
    assert.equal(typeof mod.isHostedEdgeHostname, 'function');

    const hostedCases = [
      'devtube.vercel.app',
      'devtube-git-main.VERCEL.APP',
      'tubec.netlify.app',
      'preview--tubec.Netlify.App',
      'devtube.workers.dev',
      'devtube.pages.dev',
      'demo-tunnel.trycloudflare.com',
    ];
    for (const host of hostedCases) {
      assert.equal(mod.isHostedEdgeHostname(host), true, `Expected ${host} to be recognized as hosted edge hostname`);
    }

    const nonHostedCases = [
      'localhost',
      '127.0.0.1',
      'example.com',
      'netlify.app.evil.com',
      'vercel.app.attacker.org',
      '',
    ];
    for (const host of nonHostedCases) {
      assert.equal(mod.isHostedEdgeHostname(host), false, `Expected ${host} NOT to be recognized as hosted edge hostname`);
    }
  } finally {
    cleanup();
  }
});

test('extractNewPolledNotifications deduplicates seen IDs and advances nextSinceMs from data.serverTime', async () => {
  const { mod, cleanup } = await loadBundledWebSyncModules();
  try {
    assert.equal(typeof mod.extractNewPolledNotifications, 'function');

    const sinceMs = 1700000000000;
    const seenIds = new Set(['notif_seen_1']);
    const payload = {
      serverTime: 1700000045000,
      notifications: [
        {
          id: 'notif_seen_1',
          title: 'Already Seen Release',
          message: 'Should be filtered out by seenIds',
          type: 'info',
          timestamp: 1700000010000,
        },
        {
          id: 'notif_fresh_2',
          title: 'New LangGraph Masterclass',
          message: 'Added to AI & Machine Learning catalog',
          type: 'video',
          url: '/?v=fOvTtapxa9c',
          timestamp: 1700000020000,
        },
        {
          id: 'notif_fresh_2',
          title: 'New LangGraph Masterclass',
          message: 'Duplicate within same poll batch should be ignored',
          type: 'video',
          timestamp: 1700000020000,
        },
        {
          id: 'notif_fresh_3',
          title: 'System Design Live Q&A',
          message: 'Join the co-watch session',
          type: 'success',
          timestamp: 1700000030000,
        },
      ],
    };

    const res = mod.extractNewPolledNotifications(payload, sinceMs, seenIds);
    assert.equal(res.nextSinceMs, 1700000045000);
    assert.equal(res.notifications.length, 2);
    assert.deepEqual(
      res.notifications.map((n) => n.id),
      ['notif_fresh_2', 'notif_fresh_3']
    );

    // Fallback when serverTime is absent or payload is empty: preserves sinceMs (never client Date.now())
    const emptyRes = mod.extractNewPolledNotifications({}, sinceMs, seenIds);
    assert.deepEqual(emptyRes.notifications, []);
    assert.equal(emptyRes.nextSinceMs, sinceMs);

    const nullRes = mod.extractNewPolledNotifications(null, sinceMs, seenIds);
    assert.deepEqual(nullRes.notifications, []);
    assert.equal(nullRes.nextSinceMs, sinceMs);
  } finally {
    cleanup();
  }
});
