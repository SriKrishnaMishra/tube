/**
 * Vercel Serverless API Adapter (Node.js runtime -> Web Standard Request/Response)
 * Shares 100% of DevTube's /api/* and /sitemap.xml logic with netlify/functions/api.mjs.
 */
import netlifyApiHandler from '../netlify/functions/api.mjs';

function readNodeRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export default async function vercelHandler(req, res) {
  try {
    const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'devtube.vercel.app')
      .split(',')[0]
      .trim();
    const rawUrl = req.url || '/api/health';
    const parsed = new URL(rawUrl, `${proto}://${host}`);

    const overridePath = parsed.searchParams.get('__path');
    if (overridePath) {
      parsed.searchParams.delete('__path');
      parsed.pathname = overridePath.startsWith('/') ? overridePath : `/${overridePath}`;
    }

    const headers = new Headers();
    for (const [key, val] of Object.entries(req.headers || {})) {
      if (val === undefined) continue;
      if (Array.isArray(val)) {
        for (const item of val) headers.append(key, item);
      } else {
        headers.set(key, String(val));
      }
    }

    const method = (req.method || 'GET').toUpperCase();
    let body;
    if (method !== 'GET' && method !== 'HEAD') {
      if (req.body !== undefined && req.body !== null) {
        if (Buffer.isBuffer(req.body) || typeof req.body === 'string') {
          body = req.body;
        } else {
          body = JSON.stringify(req.body);
          if (!headers.has('content-type')) {
            headers.set('content-type', 'application/json');
          }
        }
      } else {
        const buf = await readNodeRequestBody(req);
        if (buf.length > 0) body = buf;
      }
    }

    const webReq = new Request(parsed.toString(), {
      method,
      headers,
      ...(body !== undefined ? { body } : {}),
    });

    const webRes = await netlifyApiHandler(webReq, {});
    res.statusCode = webRes.status;
    webRes.headers.forEach((value, key) => {
      res.setHeader(key, value);
    });
    const outBuf = Buffer.from(await webRes.arrayBuffer());
    res.end(outBuf);
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ success: false, error: err?.message || 'Vercel API handler error' }));
  }
}
