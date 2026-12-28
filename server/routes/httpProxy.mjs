import dns from 'node:dns/promises';
import net from 'node:net';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { PROJECT_LIMITS } from '../../shared/projectSchema.mjs';

const PROXY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE']);
const PROXY_STRIP_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'origin',
  'referer',
  'cookie',
  'transfer-encoding',
  'keep-alive',
  'upgrade',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
]);

function isPrivateIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIp(ip) {
  const clean = String(ip || '').replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  const kind = net.isIP(clean);
  if (kind === 4) return isPrivateIpv4(clean);
  if (kind !== 6) return true;

  const v4Dot = clean.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4Dot) return isPrivateIpv4(v4Dot[1]);

  const v4Hex = clean.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (v4Hex) {
    const hi = parseInt(v4Hex[1], 16);
    const lo = parseInt(v4Hex[2], 16);
    return isPrivateIpv4(`${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`);
  }

  if (clean === '::' || clean === '::1' || clean === '0:0:0:0:0:0:0:0' || clean === '0:0:0:0:0:0:0:1') return true;
  if (clean.startsWith('::')) return false;

  const first = parseInt(clean.split(':')[0], 16);
  if (!Number.isFinite(first)) return true;
  if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
  if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((first & 0xffc0) === 0xfec0) return true; // fec0::/10 site-local
  if ((first & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  return false;
}

async function assertSafeProxyTarget(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim() || rawUrl.length > 4096) {
    throw new Error('Invalid proxy URL');
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid proxy URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Invalid proxy URL scheme');
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Blocked local/internal target host');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Blocked private/internal target IP');
    return parsed;
  }

  const addrs = await dns.lookup(host, { all: true });
  if (!addrs || addrs.length === 0) throw new Error('Could not resolve target host');
  if (addrs.some((entry) => isPrivateIp(entry.address))) {
    throw new Error('Blocked private/internal target address');
  }
  return parsed;
}

function sanitizeProxyHeaders(rawHeaders) {
  const clean = {};
  if (!rawHeaders || typeof rawHeaders !== 'object' || Array.isArray(rawHeaders)) return clean;
  for (const [k, v] of Object.entries(rawHeaders)) {
    const key = String(k || '').trim();
    if (!key || /[\r\n:]/.test(key)) continue;
    if (PROXY_STRIP_HEADERS.has(key.toLowerCase())) continue;
    const val = String(v ?? '');
    if (/[\r\n]/.test(val)) continue;
    clean[key] = val;
  }
  return clean;
}

async function forwardHttpProxy(reqBody) {
  if (!reqBody || typeof reqBody !== 'object' || Array.isArray(reqBody)) {
    throw new Error('Invalid proxy payload');
  }
  let method = String(reqBody.method || 'GET').toUpperCase();
  if (!PROXY_METHODS.has(method)) {
    throw new Error('Invalid HTTP method');
  }

  const timeoutMs = Math.min(Math.max(Number(reqBody.timeout) || 5000, 100), 30000);
  const followRedirects = reqBody.followRedirects !== false;
  const headers = sanitizeProxyHeaders(reqBody.headers);

  let body;
  if (method !== 'GET' && method !== 'HEAD' && reqBody.body !== undefined && reqBody.body !== null) {
    body = reqBody.bodyEncoding === 'base64'
      ? Buffer.from(String(reqBody.body), 'base64')
      : String(reqBody.body);
  }

  let currentUrl = (await assertSafeProxyTarget(reqBody.url)).toString();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    let res;
    for (let hop = 0; hop <= 5; hop++) {
      const fetchOpts = {
        method,
        headers: { ...headers },
        redirect: 'manual',
        signal: ctrl.signal,
      };
      if (method !== 'GET' && method !== 'HEAD' && body !== undefined) {
        fetchOpts.body = body;
      }
      res = await fetch(currentUrl, fetchOpts);
      const isRedirect = res.status >= 300 && res.status < 400 && res.headers.get('location');
      if (!followRedirects || !isRedirect || hop === 5) break;

      const nextUrl = new URL(res.headers.get('location'), currentUrl).toString();
      currentUrl = (await assertSafeProxyTarget(nextUrl)).toString();
      if (res.status === 301 || res.status === 302 || res.status === 303) {
        method = 'GET';
        body = undefined;
      }
    }

    const respHeaders = [];
    res.headers.forEach((value, name) => respHeaders.push([name, value]));
    let text = '';
    if (method !== 'HEAD' && res.status !== 204 && res.status !== 304) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > PROJECT_LIMITS.maxBodyBytes) {
        throw new Error('Upstream response too large');
      }
      text = buf.toString('utf8');
    }
    return { status: res.status, headers: respHeaders, body: text };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Express router for POST /api/http-proxy (CORS fallback for simulated HTTPClient).
 */
export function createHttpProxyRouter(options = {}) {
  const router = Router();
  const proxyLimiter = rateLimit({
    windowMs: 60_000,
    max: options.proxyRateLimitMax ?? 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Rate limit exceeded. Try again later.' },
  });

  router.post('/', proxyLimiter, async (req, res) => {
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('application/json')) {
      return res.status(415).json({ error: 'Unsupported Media Type: expected application/json' });
    }
    try {
      const result = await forwardHttpProxy(req.body);
      res.set('Cache-Control', 'no-store');
      return res.json(result);
    } catch (err) {
      const msg = err && err.message ? err.message : 'Proxy request failed';
      const status = msg.includes('Blocked')
        ? 403
        : err && err.name === 'AbortError'
          ? 504
          : msg.startsWith('Invalid')
            ? 400
            : 502;
      res.set('Cache-Control', 'no-store');
      return res.status(status).json({ error: msg });
    }
  });

  return router;
}
