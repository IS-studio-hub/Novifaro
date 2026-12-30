import http from 'node:http';
import { fileURLToPath } from 'node:url';
import OpenAI from 'openai';
import { handle as handleAdmin } from './admin.mjs';
import { BadRequest, parseBody, reply } from './chat.mjs';

const PORT = Number(process.env.PORT || 8787);
const ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://novifaro.ca,https://www.novifaro.ca,https://novifaro.studio,https://www.novifaro.studio').split(',').map((s) => s.trim());
const ALLOW_LOCAL = process.env.NODE_ENV !== 'production';
const LIMITS = { minute: Number(process.env.LIMIT_PER_MINUTE || 12), day: Number(process.env.LIMIT_PER_DAY || 150), total: Number(process.env.LIMIT_TOTAL_PER_DAY || 1500) };
const MAX_BODY = 200_000;

const allowed = (origin) => ORIGINS.includes(origin) || (ALLOW_LOCAL && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));

// In-memory is enough for one small instance. The daily total caps the API bill.
const visitors = new Map(); let total = 0, day = '';
export function limited(ip) {
  const now = Date.now(), today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; total = 0; visitors.clear(); }
  const v = visitors.get(ip) || { recent: [], count: 0 };
  v.recent = v.recent.filter((t) => now - t < 60_000);
  if (total >= LIMITS.total || v.count >= LIMITS.day || v.recent.length >= LIMITS.minute) return true;
  v.recent.push(now); v.count++; total++; visitors.set(ip, v);
  return false;
}
// Railway's edge sets X-Real-IP; it is only trusted when TRUST_PROXY is on.
const ipOf = (req) => (process.env.TRUST_PROXY === '1' && req.headers['x-real-ip']) || req.socket.remoteAddress || 'unknown';

async function readJson(req, max = MAX_BODY) {
  let size = 0; const parts = [];
  for await (const part of req) { size += part.length; if (size > max) throw new BadRequest('too large'); parts.push(part); }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw new BadRequest('invalid JSON'); }
}

export const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  const json = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  res.setHeader('Vary', 'Origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (allowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  const { pathname } = new URL(req.url, 'http://x');
  if (pathname === '/health') return json(200, { ok: true });
  if (req.method === 'OPTIONS') { res.writeHead(allowed(origin) ? 204 : 403); return res.end(); }
  if (pathname !== '/api/chat') {
    if (req.method !== 'GET' && !allowed(origin)) return json(403, { error: 'forbidden' });
    try {
      if (await handleAdmin(req, res, { pathname, json, readJson, ip: ipOf(req) })) return;
    } catch (err) {
      if (err instanceof BadRequest) return json(400, { error: err.message === 'too large' ? 'That file is too large.' : 'bad_request' });
      console.error('Admin request failed:', err?.name, err?.message);
      return json(500, { error: 'The server could not save that. Please try again.' });
    }
  }
  if (pathname !== '/api/chat' || req.method !== 'POST') return json(404, { error: 'not_found' });
  if (!allowed(origin)) return json(403, { error: 'forbidden' });

  let request;
  try {
    request = parseBody(await readJson(req));
  } catch (err) {
    if (err instanceof BadRequest) return json(400, { error: 'bad_request' });
    throw err;
  }
  if (limited(ipOf(req))) return json(429, { error: 'rate_limited' });

  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const abort = new AbortController();
  res.on('close', () => abort.abort());
  const emit = (event, data) => { if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
  try {
    await reply(request, emit, abort.signal);
  } catch (err) {
    if (abort.signal.aborted) return;
    // Log the kind of failure only: conversations can hold personal details.
    if (err instanceof OpenAI.AuthenticationError) console.error('OpenAI API: credentials missing or rejected');
    else if (err instanceof OpenAI.RateLimitError) console.error('OpenAI API: rate limited');
    else if (err instanceof OpenAI.APIError) console.error('OpenAI API error', err.status ?? 'connection', err.code ?? err.name);
    else console.error('Reply failed:', err?.name, err?.message);
    emit('error', { code: err instanceof OpenAI.RateLimitError ? 'busy' : 'unavailable' });
  }
  res.end();
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, () => console.log(`Novi is listening on ${PORT}`));
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); });
}
