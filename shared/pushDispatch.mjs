/**
 * Shared Zero-Dependency Web Push (VAPID + RFC 8291 aes128gcm) & FCM Dispatcher
 * Runs identically in Node.js 20+, Netlify Functions, Vercel Functions, and Cloudflare Workers
 * using standard WebCrypto (`crypto.subtle`) and `fetch`.
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function toBase64Url(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function fromBase64Url(str) {
  const clean = String(str || '').trim().replace(/-/g, '+').replace(/_/g, '/');
  if (!clean) return new Uint8Array(0);
  const padLen = (4 - (clean.length % 4)) % 4;
  const padded = clean + '='.repeat(padLen);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function fromBase64Standard(str) {
  const clean = String(str || '').replace(/\s+/g, '');
  if (!clean) return new Uint8Array(0);
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function sha256Hex(value) {
  const data = textEncoder.encode(String(value || ''));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function parseServiceAccount(env = {}) {
  const rawJson = String(env.FCM_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      const projectId = String(parsed.project_id || env.FIREBASE_PROJECT_ID || '').trim();
      const clientEmail = String(parsed.client_email || env.FIREBASE_CLIENT_EMAIL || '').trim();
      const privateKey = String(parsed.private_key || env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
      if (projectId && clientEmail && privateKey) {
        return { projectId, clientEmail, privateKey };
      }
    } catch {
      return null;
    }
  }
  const projectId = String(env.FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = String(env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = String(env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }
  return null;
}

export function getPushCredentialStatus(env = {}) {
  const sourceEnv = env && typeof env === 'object' ? env : {};
  const vapidPublicKey = String(sourceEnv.VAPID_PUBLIC_KEY || '').trim();
  const vapidPrivateKey = String(sourceEnv.VAPID_PRIVATE_KEY || '').trim();
  const vapidSubject = String(sourceEnv.VAPID_SUBJECT || '').trim();
  const vapidConfigured = Boolean(vapidPublicKey && vapidPrivateKey);

  const serviceAccount = parseServiceAccount(sourceEnv);
  const legacyServerKey = String(sourceEnv.FCM_SERVER_KEY || '').trim();
  const fcmMode = serviceAccount ? 'v1' : legacyServerKey ? 'legacy' : 'none';
  const fcmConfigured = fcmMode !== 'none';

  return {
    vapidConfigured,
    vapidSubjectConfigured: Boolean(vapidSubject),
    fcmConfigured,
    fcmMode,
  };
}

function buildVapidJwkPair(publicKeyRaw, privateKeyRaw) {
  let x = '';
  let y = '';
  let d = '';
  let publicB64u = '';

  const pubTrimmed = String(publicKeyRaw || '').trim();
  const privTrimmed = String(privateKeyRaw || '').trim();

  if (pubTrimmed.startsWith('{')) {
    const pubJwk = JSON.parse(pubTrimmed);
    if (!pubJwk.x || !pubJwk.y) throw new Error('Invalid VAPID public JWK');
    x = pubJwk.x;
    y = pubJwk.y;
    const xBytes = fromBase64Url(x);
    const yBytes = fromBase64Url(y);
    if (xBytes.length !== 32 || yBytes.length !== 32) throw new Error('Invalid VAPID public JWK coordinates');
    const uncompressed = new Uint8Array(65);
    uncompressed[0] = 0x04;
    uncompressed.set(xBytes, 1);
    uncompressed.set(yBytes, 33);
    publicB64u = toBase64Url(uncompressed);
  } else {
    const pubBytes = fromBase64Url(pubTrimmed);
    if (pubBytes.length === 65 && pubBytes[0] === 0x04) {
      x = toBase64Url(pubBytes.slice(1, 33));
      y = toBase64Url(pubBytes.slice(33, 65));
      publicB64u = pubTrimmed;
    } else if (pubBytes.length === 64) {
      x = toBase64Url(pubBytes.slice(0, 32));
      y = toBase64Url(pubBytes.slice(32, 64));
      const uncompressed = new Uint8Array(65);
      uncompressed[0] = 0x04;
      uncompressed.set(pubBytes, 1);
      publicB64u = toBase64Url(uncompressed);
    } else {
      throw new Error('VAPID_PUBLIC_KEY must be a 65-byte uncompressed P-256 base64url key or JWK');
    }
  }

  if (privTrimmed.startsWith('{')) {
    const privJwk = JSON.parse(privTrimmed);
    if (!privJwk.d) throw new Error('Invalid VAPID private JWK');
    d = privJwk.d;
    if (privJwk.x && privJwk.y) {
      x = privJwk.x;
      y = privJwk.y;
    }
  } else {
    const privBytes = fromBase64Url(privTrimmed);
    if (privBytes.length !== 32) {
      throw new Error('VAPID_PRIVATE_KEY must be a 32-byte raw P-256 base64url scalar or JWK');
    }
    d = toBase64Url(privBytes);
  }

  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x,
    y,
    d,
    ext: true,
  };

  return { jwk, publicB64u };
}

async function importVapidPrivateKey(publicKeyRaw, privateKeyRaw) {
  const { jwk, publicB64u } = buildVapidJwkPair(publicKeyRaw, privateKeyRaw);
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  return { cryptoKey, publicB64u };
}

async function signVapidJwt(endpointUrl, subject, vapidKey) {
  const url = new URL(endpointUrl);
  const aud = `${url.protocol}//${url.host}`;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const headerB64 = toBase64Url(textEncoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payloadB64 = toBase64Url(textEncoder.encode(JSON.stringify({ aud, exp, sub: subject })));
  const signingInput = `${headerB64}.${payloadB64}`;
  const sigBuf = await globalThis.crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    vapidKey,
    textEncoder.encode(signingInput)
  );
  return `${signingInput}.${toBase64Url(new Uint8Array(sigBuf))}`;
}

async function hmacSha256(keyBytes, dataBytes) {
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await globalThis.crypto.subtle.sign('HMAC', key, dataBytes);
  return new Uint8Array(sig);
}

async function hkdfExpandSingle(prk, infoBytes, length) {
  const input = new Uint8Array(infoBytes.length + 1);
  input.set(infoBytes, 0);
  input[infoBytes.length] = 0x01;
  const okm = await hmacSha256(prk, input);
  return okm.slice(0, length);
}

function concatBytes(...arrays) {
  const total = arrays.reduce((sum, arr) => sum + arr.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

async function encryptWebPushPayload(sub, payloadText) {
  const uaPublicBytes = fromBase64Url(sub.keys.p256dh);
  const authSecretBytes = fromBase64Url(sub.keys.auth);

  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error('missing_or_invalid_push_keys');
  }
  if (authSecretBytes.length < 16) {
    throw new Error('missing_or_invalid_push_keys');
  }

  const uaPublicKey = await globalThis.crypto.subtle.importKey(
    'raw',
    uaPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const ephemeralPair = await globalThis.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );

  const asPublicBytes = new Uint8Array(
    await globalThis.crypto.subtle.exportKey('raw', ephemeralPair.publicKey)
  );
  const ecdhSecret = new Uint8Array(
    await globalThis.crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublicKey },
      ephemeralPair.privateKey,
      256
    )
  );

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));

  // RFC 8291 Section 3.3 / 3.4 key schedule
  const prkKey = await hmacSha256(authSecretBytes, ecdhSecret);
  const keyInfo = concatBytes(
    textEncoder.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes
  );
  const ikm = await hkdfExpandSingle(prkKey, keyInfo, 32);

  const prk = await hmacSha256(salt, ikm);
  const cek = await hkdfExpandSingle(prk, textEncoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdfExpandSingle(prk, textEncoder.encode('Content-Encoding: nonce\0'), 12);

  const aesKey = await globalThis.crypto.subtle.importKey(
    'raw',
    cek,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const plaintext = concatBytes(textEncoder.encode(payloadText), new Uint8Array([0x02]));
  const ciphertext = new Uint8Array(
    await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, plaintext)
  );

  // aes128gcm header: salt(16) || rs(4 BE) || idlen(1 = 65) || keyid(65)
  const header = new Uint8Array(16 + 4 + 1 + asPublicBytes.length);
  header.set(salt, 0);
  const view = new DataView(header.buffer);
  view.setUint32(16, 4096, false);
  header[20] = asPublicBytes.length;
  header.set(asPublicBytes, 21);

  return concatBytes(header, ciphertext);
}

export async function dispatchWebPushBatch(subscriptions = [], payload = {}, env = {}, { fetchImpl = fetch } = {}) {
  const status = getPushCredentialStatus(env);
  const subs = Array.isArray(subscriptions) ? subscriptions : [];

  if (!status.vapidConfigured) {
    return {
      configured: false,
      attempted: 0,
      sent: 0,
      failed: 0,
      reason: 'vapid_not_configured',
      results: [],
    };
  }
  if (subs.length === 0) {
    return {
      configured: true,
      attempted: 0,
      sent: 0,
      failed: 0,
      reason: 'no_subscriptions',
      results: [],
    };
  }

  let importedVapid;
  try {
    importedVapid = await importVapidPrivateKey(env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  } catch (err) {
    return {
      configured: true,
      attempted: subs.length,
      sent: 0,
      failed: subs.length,
      reason: 'invalid_vapid_keys',
      error: err?.message || 'Invalid VAPID key format',
      results: subs.map((s) => ({
        endpoint: String(s?.endpoint || ''),
        ok: false,
        error: 'invalid_vapid_keys',
      })),
    };
  }

  const subject = String(env.VAPID_SUBJECT || '').trim() || 'mailto:devtube@tubec.netlify.app';
  const payloadText = typeof payload === 'string' ? payload : JSON.stringify(payload || {});
  const results = [];
  let sent = 0;
  let failed = 0;

  for (const sub of subs) {
    const endpoint = String(sub?.endpoint || '').trim();
    if (!endpoint || !/^https?:\/\//i.test(endpoint) || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      failed += 1;
      results.push({ endpoint, ok: false, error: 'missing_or_invalid_push_keys' });
      continue;
    }

    let encryptedBody;
    try {
      encryptedBody = await encryptWebPushPayload(sub, payloadText);
    } catch {
      failed += 1;
      results.push({ endpoint, ok: false, error: 'missing_or_invalid_push_keys' });
      continue;
    }

    try {
      const jwt = await signVapidJwt(endpoint, subject, importedVapid.cryptoKey);
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `vapid t=${jwt}, k=${importedVapid.publicB64u}`,
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          TTL: '60',
        },
        body: encryptedBody,
      });
      if (res && res.ok) {
        sent += 1;
        results.push({ endpoint, ok: true, status: res.status });
      } else {
        failed += 1;
        results.push({ endpoint, ok: false, status: res?.status || 0, error: `http_${res?.status || 'error'}` });
      }
    } catch (err) {
      failed += 1;
      results.push({ endpoint, ok: false, error: err?.message || 'fetch_failed' });
    }
  }

  return {
    configured: true,
    attempted: subs.length,
    sent,
    failed,
    results,
  };
}

function pemToPkcs8Bytes(pem) {
  const normalized = String(pem || '').replace(/\\n/g, '\n');
  const b64 = normalized
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  if (!b64) throw new Error('Empty PKCS8 private key');
  return fromBase64Standard(b64);
}

async function getGoogleOAuthAccessToken(serviceAccount, fetchImpl) {
  const pkcs8Bytes = pemToPkcs8Bytes(serviceAccount.privateKey);
  const rsaKey = await globalThis.crypto.subtle.importKey(
    'pkcs8',
    pkcs8Bytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = toBase64Url(textEncoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claimB64 = toBase64Url(
    textEncoder.encode(
      JSON.stringify({
        iss: serviceAccount.clientEmail,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: 'https://oauth2.googleapis.com/token',
        iat: nowSec,
        exp: nowSec + 3600,
      })
    )
  );
  const signingInput = `${headerB64}.${claimB64}`;
  const sigBuf = await globalThis.crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    rsaKey,
    textEncoder.encode(signingInput)
  );
  const assertion = `${signingInput}.${toBase64Url(new Uint8Array(sigBuf))}`;

  const tokenRes = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });
  if (!tokenRes || !tokenRes.ok) {
    throw new Error(`oauth_token_http_${tokenRes?.status || 'error'}`);
  }
  const tokenJson = await tokenRes.json();
  if (!tokenJson?.access_token) {
    throw new Error('oauth_missing_access_token');
  }
  return tokenJson.access_token;
}

function normalizeFcmTokens(tokens) {
  if (!Array.isArray(tokens)) return [];
  const out = [];
  for (const item of tokens) {
    const token = typeof item === 'string' ? item.trim() : String(item?.token || '').trim();
    if (token) out.push(token);
  }
  return out;
}

export async function dispatchFcmBatch(tokens = [], payload = {}, env = {}, { fetchImpl = fetch } = {}) {
  const status = getPushCredentialStatus(env);
  const cleanTokens = normalizeFcmTokens(tokens);

  if (!status.fcmConfigured) {
    return {
      configured: false,
      mode: 'none',
      attempted: 0,
      sent: 0,
      failed: 0,
      reason: 'fcm_not_configured',
      results: [],
    };
  }
  if (cleanTokens.length === 0) {
    return {
      configured: true,
      mode: status.fcmMode,
      attempted: 0,
      sent: 0,
      failed: 0,
      reason: 'no_tokens',
      results: [],
    };
  }

  const title = String(payload?.title || 'DevTube Alert');
  const body = String(payload?.message || payload?.body || 'New update received');
  const url = String(payload?.url || '/');
  const type = String(payload?.type || 'info');
  const notifId = String(payload?.id || `notif_${Date.now()}`);

  if (status.fcmMode === 'v1') {
    const serviceAccount = parseServiceAccount(env);
    let accessToken;
    try {
      accessToken = await getGoogleOAuthAccessToken(serviceAccount, fetchImpl);
    } catch (err) {
      return {
        configured: true,
        mode: 'v1',
        attempted: cleanTokens.length,
        sent: 0,
        failed: cleanTokens.length,
        reason: 'fcm_auth_failed',
        error: err?.message || 'Failed to mint FCM OAuth2 token',
        results: cleanTokens.map((t) => ({ token: t, ok: false, error: err?.message || 'fcm_auth_failed' })),
      };
    }

    const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(serviceAccount.projectId)}/messages:send`;
    const results = [];
    let sent = 0;
    let failed = 0;

    for (const token of cleanTokens) {
      try {
        const res = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              token,
              notification: { title, body },
              data: {
                id: notifId,
                title,
                message: body,
                type,
                url,
                timestamp: String(payload?.timestamp || Date.now()),
              },
            },
          }),
        });
        if (res && res.ok) {
          sent += 1;
          results.push({ token, ok: true, status: res.status });
        } else {
          failed += 1;
          results.push({ token, ok: false, status: res?.status || 0, error: `http_${res?.status || 'error'}` });
        }
      } catch (err) {
        failed += 1;
        results.push({ token, ok: false, error: err?.message || 'fetch_failed' });
      }
    }

    return {
      configured: true,
      mode: 'v1',
      attempted: cleanTokens.length,
      sent,
      failed,
      results,
    };
  }

  // Legacy FCM server key mode
  const serverKey = String(env.FCM_SERVER_KEY || '').trim();
  const results = [];
  let sent = 0;
  let failed = 0;

  for (const token of cleanTokens) {
    try {
      const res = await fetchImpl('https://fcm.googleapis.com/fcm/send', {
        method: 'POST',
        headers: {
          Authorization: `key=${serverKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: token,
          notification: { title, body },
          data: {
            id: notifId,
            title,
            message: body,
            type,
            url,
            timestamp: payload?.timestamp || Date.now(),
          },
        }),
      });
      if (res && res.ok) {
        sent += 1;
        results.push({ token, ok: true, status: res.status });
      } else {
        failed += 1;
        results.push({ token, ok: false, status: res?.status || 0, error: `http_${res?.status || 'error'}` });
      }
    } catch (err) {
      failed += 1;
      results.push({ token, ok: false, error: err?.message || 'fetch_failed' });
    }
  }

  return {
    configured: true,
    mode: 'legacy',
    attempted: cleanTokens.length,
    sent,
    failed,
    results,
  };
}

export async function dispatchPushBroadcast({
  webPushSubs = [],
  fcmTokens = [],
  notification = {},
  env = {},
  fetchImpl = fetch,
} = {}) {
  const [webPushOutcome, fcmOutcome] = await Promise.allSettled([
    dispatchWebPushBatch(webPushSubs, notification, env, { fetchImpl }),
    dispatchFcmBatch(fcmTokens, notification, env, { fetchImpl }),
  ]);

  const webPush =
    webPushOutcome.status === 'fulfilled'
      ? webPushOutcome.value
      : {
          configured: false,
          attempted: 0,
          sent: 0,
          failed: 0,
          error: webPushOutcome.reason?.message || 'web_push_error',
          results: [],
        };

  const fcm =
    fcmOutcome.status === 'fulfilled'
      ? fcmOutcome.value
      : {
          configured: false,
          mode: 'none',
          attempted: 0,
          sent: 0,
          failed: 0,
          error: fcmOutcome.reason?.message || 'fcm_error',
          results: [],
        };

  return { webPush, fcm };
}
