/**
 * mMiner's AI pass-through on this computer: what Swipe & Play's Pages Function does under /api/ai/*.
 * The studio builds every request itself (src/ai/claude.ts); this adds the key, checks the body's
 * fixed prefix (server/ai-pass.mjs) and streams it to Anthropic and the answer back without parsing
 * either. Reads ANTHROPIC_API_KEY from the environment (npm run dev loads .env); without a key it
 * answers 503 and the studio uses its offline writer. Nothing here is stored.
 *
 *   GET  /api/ai/health        -> { ok, mode: 'claude' | 'offline', model }
 *   POST /api/ai/v1/messages   -> Anthropic's streamed answer (server-sent events), untouched
 *
 * Refusals are { error: <code>, message: <words for the screen> }, as Swipe & Play's function answers:
 * 400 request, 404 not-found, 413 too-big, 502 unavailable, 503 no-key.
 */
import http from 'node:http';
import { Readable } from 'node:stream';
import { allowedBetas, checkMessagesBody, MAX_TOKENS } from './ai-pass.mjs';

const PORT = Number(process.env.MMINER_AI_PORT || 8787);
const MODEL = process.env.MMINER_AI_MODEL || 'claude-opus-5-5';
const KEY = process.env.ANTHROPIC_API_KEY || '';
const TOKEN = process.env.ANTHROPIC_AUTH_TOKEN || '';
const API = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '');
/** The API version the studio's requests and the events it reads are written for. */
const API_VERSION = '2026-10-21';
const MAX_BODY = 12_000_000;
const online = !!(KEY || TOKEN);

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type,anthropic-beta', 'access-control-allow-methods': 'GET,POST,OPTIONS' };

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', ...CORS });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(new Error('too large')); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (url.pathname === '/api/ai/health') return send(res, 200, { ok: online, mode: online ? 'claude' : 'offline', model: online ? MODEL : null });
  if (req.method !== 'POST' || url.pathname !== '/api/ai/v1/messages') return send(res, 404, { error: 'not-found', message: 'No such AI route.' });
  if (!online) return send(res, 503, { error: 'no-key', message: 'No ANTHROPIC_API_KEY set on this computer. The studio uses its offline writer.', mode: 'offline' });
  let body;
  try { body = await readBody(req); } catch { return send(res, 413, { error: 'too-big', message: 'The request is too large.' }); }
  const bad = checkMessagesBody(body, { model: MODEL, maxTokens: MAX_TOKENS });
  if (bad) return send(res, 400, { error: 'request', message: bad });
  const headers = { 'content-type': 'application/json', 'anthropic-version': API_VERSION, ...(KEY ? { 'x-api-key': KEY } : { authorization: `Bearer ${TOKEN}` }) };
  const beta = allowedBetas(req.headers['anthropic-beta']);
  if (beta) headers['anthropic-beta'] = beta;
  // The studio closing the page stops the request upstream too.
  const ac = new AbortController();
  res.on('close', () => { if (!res.writableEnded) ac.abort(); });
  const began = Date.now();
  let up;
  try {
    up = await fetch(`${API}/v1/messages`, { method: 'POST', headers, body, signal: ac.signal });
  } catch (e) {
    return send(res, 502, { error: 'unavailable', message: `Anthropic could not be reached (${e.message}). Try again in a moment.` });
  }
  res.writeHead(up.status, { 'content-type': up.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store', ...CORS });
  if (!up.body) return res.end();
  Readable.fromWeb(up.body)
    .on('error', () => res.end())
    .on('end', () => console.log(`[ai] ${up.status} ${Math.round(body.length / 1024)} KB in, ${Math.round((Date.now() - began) / 1000)} s`))
    .pipe(res);
});

server.listen(PORT, () => {
  console.log(`mMiner AI pass-through on http://localhost:${PORT}/api/ai · ${online ? `Claude (${MODEL})` : 'offline mode: set ANTHROPIC_API_KEY in .env for AI writing'}`);
});
