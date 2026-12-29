// The music of the maker's games, all parts together, in Edge: node scripts/songs/check.mjs [part ...]        (no part: all of them, about nine minutes)
//   feed      no song in the preview or before the first picture, sound off and on, pauses, levels, song changes, the three endings, Play again
//   start     the first picture comes as fast with a song as without one, also when the song is 20 s late or never comes
//   long      the beat that is heard and the beat of the rules, for three minutes
//   record    "Share my run" and "Record my play" have the song in them
//   file      a downloaded file plays its song with no network, and goes quiet when its tab is hidden
//   old       a game of an older engine: untouched, and its build plays the same on the engine of today
//   memory    ten runs in a row
//   playtest  the maker's play test, with the phone's data saver on
//   safari    in Safari's engine: a run starts and the song's file may be loaded (it has no sound there, so it cannot be listened to; see scripts/safari-games.mjs)
// It makes a small game as a creator would, builds it as the maker does and serves it as the game site does (its own function, headers and policies). Then it
// listens where the engine hands its sound to the browser: it finds the place in the song file that is heard, so it says what plays, where and how loud. It
// cannot say whether it sounds good. The engine is packages/mminer/dist-runtime (npm run dist -w @sap/mminer first). Nothing is heard on this PC.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, devices, webkit } from '@playwright/test';
import { build } from 'esbuild';
import ffmpeg from 'ffmpeg-static';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENGINE = path.join(ROOT, 'packages/mminer'), ASSETS = path.join(ROOT, 'apps/games/public/assets'), OLD = path.join(ROOT, 'apps/games/public/builds');
const PARTS = ['feed', 'start', 'long', 'record', 'file', 'old', 'memory', 'playtest', 'safari'];
const asked = process.argv.slice(2), parts = asked.length ? asked : PARTS;
if (parts.some((p) => !PARTS.includes(p))) { console.error(`parts: ${PARTS.join(' ')}`); process.exit(2); }
const temp = mkdtempSync(path.join(tmpdir(), 'songs-check-'));

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
let bad = 0;
/** One line of the report. */
function check(name, ok, detail = '') {
  if (!ok) bad++;
  console.log(`  ${ok ? 'ok   ' : 'WRONG'} ${name}${detail === '' ? '' : `: ${detail}`}`);
}

// ---------- the project's own code ----------

/** The maker's export, the game site's function and headers: bundled for Node, as they are. */
async function project() {
  const out = path.join(temp, 'lib.mjs');
  await build({
    stdin: {
      contents: `export * from './packages/mminer/src/core/defaults';
        export { assembleSapFiles } from './packages/mminer/src/export/swipeandplay';
        export { buildHtml } from './packages/mminer/src/export/bundle';
        export { songById, songBpm, songPath } from './packages/mminer/src/library/songs';
        export { headersFor } from './apps/games/src/headers';
        export { serveStudioGame } from './apps/games/src/studioGames';`,
      resolveDir: ROOT, loader: 'ts',
    },
    bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error',
    define: { 'import.meta.env': JSON.stringify({ BASE_URL: '/', VITE_STUDIO_PLAY_URL: 'https://songs.test/' }) },
    banner: { js: "import { createRequire as requireFor } from 'node:module'; const require = requireFor(import.meta.url);" },
  });
  return import(pathToFileURL(out).href);
}

const SONG = 'gecko-grand-prix', OTHER = 'muddy-thunder';

/** A small game with all the music blocks: something that bounces, an enemy every four beats, points for a tap on the beat, a pause screen, two levels, results. */
function beatGame(lib, song) {
  const p = lib.newProject('Beat check', '2d'), play = p.scenes[0], results = lib.newScene('Results', '2d');
  const act = (type, params = {}) => ({ type, params }), rule = (name, when, then) => ({ id: name.toLowerCase().replace(/ /g, '-'), name, on: true, when, then });
  const button = (text, ...actions) => ({ id: `b-${text.toLowerCase().replace(/ /g, '-')}`, type: 'button', text, anchor: 'bottom', size: 'small', actions });
  const screen = (name, kind, elements, more = {}) => { const s = { ...lib.newScreen(name, kind), elements, ...more }; p.screens.push(s); return s; };
  play.name = 'Play';
  play.transition = results.transition = 'cut';
  p.scenes.push(results);
  p.variables.push(lib.newVariable('score', 0), lib.newVariable('level', 1), lib.newVariable('won', false), lib.newVariable('beats', 0), lib.newVariable('fours', 0), lib.newVariable('open', ''));

  const hero = lib.newObject('sprite', 'Hero', [0, -1, 0]), enemy = lib.newObject('sprite', 'Enemy', [0, 4, 0]);
  hero.behaviours.push(lib.newBehaviour('builtin', 'beatPulse', 'Bounce to the beat', { amount: 0.4, every: 'Every beat' }));
  enemy.sprite.color = '#E05A5A';
  enemy.visible = false;
  enemy.physics.body = 'dynamic';
  enemy.behaviours.push(lib.newBehaviour('builtin', 'lifetime', 'Lifetime', { seconds: 1.5 }));
  play.objects.push(hero, enemy);

  play.rules.push(
    rule('Start', [act('sceneStart')], [act('setVar', { name: 'won', value: false })]),
    rule('Count beats', [act('beat', { every: 1 })], [act('addVar', { name: 'beats', value: 1 })]),
    rule('Enemy', [act('beat', { every: 4 })], [act('spawn', { template: 'Enemy' }), act('addVar', { name: 'fours', value: 1 })]),
    rule('Perfect', [act('tap', { target: '*' }), act('onBeat', { window: 'normal' })], [act('addVar', { name: 'score', value: 2 }), act('popText', { text: 'Perfect', at: 'Hero' }), act('playSound', { preset: 'point', volume: 0.2 })]),
  );
  // In a feed the engine leaves out a button that opens a pausing screen (the feed has its own pause), so here rules open them.
  for (const name of ['Pause', 'Time up']) play.rules.push(rule(`Open ${name}`, [act('varCompare', { name: 'open', op: 'eq', value: name })], [act('setVar', { name: 'open', value: '' }), act('showScreen', { screen: name })]));
  screen('Pause', 'overlay', [button('Go on', act('hideScreen', { screen: 'Pause' }))]);
  screen('Level done', 'overlay', [button('Next', act('hideScreen', { screen: 'Level done' }), act('addVar', { name: 'level', value: 1 }), act('restartScene'))], { pausesGame: false });
  screen('Time up', 'overlay', [button('Once more', act('hideScreen', { screen: 'Time up' }), act('restartScene'))]);
  const hud = screen('Buttons', 'hud', [
    button('Halt', act('setVar', { name: 'open', value: 'Pause' })), button('Boss', act('playMusic', { song: OTHER })), button('Hush', act('stopMusic', { seconds: 0.5 })), button('Again', act('restartScene')),
    button('Win', act('setVar', { name: 'won', value: true }), act('showScreen', { screen: 'Level done' })), button('Late', act('setVar', { name: 'open', value: 'Time up' })), button('Lose', act('goToScene', { scene: 'Results' })), button('Stop', act('endRun', { score: 'score' })),
  ]);
  play.hud = [hud.id];
  results.hud = [screen('Card', 'hud', [button('Play again', act('goToScene', { scene: 'Play' }))]).id];
  p.settings.splash = false;
  p.settings.feed = { score: 'score', results: { screens: ['Level done', 'Time up'], scenes: ['Results'], next: 'won', level: 'level' } };
  if (song) p.settings.music = { song };
  return p;
}

// ---------- the sites ----------

const site = { songs: 'ok', log: [] };
const asks = () => site.log.filter((r) => /^\/assets\/song-/.test(r.path));

/** The feed's page around a game: its frame as the real one makes it (GameHost), and a Play button of its own, so the tap that starts a run is not in the game. */
const HOST = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100%;display:block}button{position:fixed;left:30%;width:40%;top:12%;height:60px;z-index:2}</style>
<button id="play">Play</button><script src="/host.js"></script>`;
const HOST_JS = `const q = new URLSearchParams(location.search), frame = document.createElement('iframe'), got = [];
frame.setAttribute('sandbox', q.get('sandbox') || 'allow-scripts'); frame.allow = q.get('allow') || 'accelerometer; gyroscope; autoplay'; frame.referrerPolicy = 'no-referrer'; frame.src = q.get('src');
window.got = got; window.takes = [];
window.send = (m) => { got.push({ sent: m.type, mode: m.mode, at: Date.now() }); frame.contentWindow.postMessage(m, '*'); };
addEventListener('message', (e) => { if (e.source !== frame.contentWindow || !e.data) return; const m = e.data, blob = m.clip || m.blob; if (blob) takes.push(m); got.push({ ...JSON.parse(JSON.stringify({ ...m, clip: undefined, blob: undefined })), at: Date.now() }); });
let runs = 0; play.onclick = () => { play.hidden = true; send(runs++ ? { type: 'sap:restart' } : { type: 'sap:mode', mode: 'play' }); };
document.body.append(frame);`;

/** Local copies of the feed's site and the game site (two sites, as in the world); the second one's answers come from the project's own code. */
async function sites(lib, games) {
  const listen = (server, host) => new Promise((ok) => server.listen(0, host, () => ok(server.address().port)));
  const host = createServer((q, r) => { const js = q.url === '/host.js'; r.setHeader('Content-Type', js ? 'text/javascript' : 'text/html'); r.end(js ? HOST_JS : HOST); });
  const feedOrigin = `http://localhost:${await listen(host, 'localhost')}`, production = { feedOrigins: [feedOrigin], dev: false, supabaseOrigin: null, mediaOrigin: null };
  const bucket = { get: async (key) => { const [, id, ...rest] = key.split('/'), bytes = games[id]?.[rest.join('/')]; return bytes ? { size: bytes.length, httpEtag: '"x"', httpMetadata: {}, body: new Response(bytes).body } : null; }, head: (key) => bucket.get(key) };
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mp3': 'audio/mpeg', '.woff': 'font/woff', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.glb': 'model/gltf-binary' };
  const game = createServer(async (q, r) => {
    const url = new URL(q.url, `http://${q.headers.host}`);
    site.log.push({ path: url.pathname, at: Date.now() });
    if (url.pathname.startsWith('/u/')) {
      const a = await lib.serveStudioGame(new Request(url), { MEDIA: bucket, HOST_ORIGINS: feedOrigin });
      r.writeHead(a.status, Object.fromEntries(a.headers));
      return r.end(Buffer.from(await a.arrayBuffer()));
    }
    for (const [name, value] of Object.entries(lib.headersFor(url.pathname, production))) r.setHeader(name, value);
    const song = /^\/assets\/song-/.test(url.pathname);
    if (song && site.songs === 'blocked') return q.socket.destroy();
    if (song && site.songs === 'late') await wait(20_000);
    const file = url.pathname === `/assets/${runtime.name}` ? runtime.file
      : url.pathname.startsWith('/assets/') ? path.join(ASSETS, path.basename(url.pathname))
        : url.pathname.startsWith('/studio-play/') ? path.join(ENGINE, 'dist-play', url.pathname.slice(13) || 'index.html')
          : url.pathname.startsWith('/builds/') ? path.join(OLD, decodeURIComponent(url.pathname.slice(8)).replace(/\/$/, '/index.html')) : '';
    if (!file || !existsSync(file) || !statSync(file).isFile()) { r.statusCode = 404; return r.end(); }
    r.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream');
    // "old": the same build once more, on the engine of today.
    const swap = url.pathname.endsWith('/') && url.searchParams.get('engine') === 'new';
    r.end(swap ? readFileSync(file, 'utf8').replace(/mminer-runtime-[0-9a-f]{8}\.js/, runtime.name) : readFileSync(file));
  });
  const gameOrigin = `http://127.0.0.1:${await listen(game, '127.0.0.1')}`;
  return { feedOrigin, gameOrigin, close: () => { for (const s of [host, game]) { s.closeAllConnections(); s.close(); } } };
}

// ---------- listening ----------

/** In every page before its own scripts: a copy of all that goes to the loudspeaker, how loud it was when, and what was started and decoded. */
function ear({ saves, seed }) {
  if (saves) Object.defineProperty(Object.getPrototypeOf(navigator.connection), 'saveData', { get: () => true });
  if (seed) { let s = seed; window.__seed = () => { s = seed; }; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }
  const e = window.__ear = { ctx: null, tap: null, loud: [], songs: 0, sounds: [], kept: [], errors: [] };
  addEventListener('error', (x) => e.errors.push(String(x.message)));
  addEventListener('unhandledrejection', (x) => e.errors.push(String(x.reason)));
  addEventListener('securitypolicyviolation', (x) => e.errors.push(`${x.violatedDirective} ${x.blockedURI}`));
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode && this.context !== e.ctx && !(this.context instanceof OfflineAudioContext)) {
      const ctx = e.ctx = this.context, level = ctx.createScriptProcessor(1024, 1, 1);
      e.tap = ctx.createAnalyser();
      e.tap.fftSize = 32768;
      level.onaudioprocess = ({ inputBuffer }) => { const d = inputBuffer.getChannelData(0); let s = 0; for (const v of d) s += v * v; e.loud.push([performance.now(), Math.sqrt(s / d.length)]); };
      connect.call(this, e.tap); connect.call(this, level); connect.call(level, to);
    }
    return connect.call(this, to, ...rest);
  };
  for (const kind of [AudioBufferSourceNode, OscillatorNode]) {
    const start = kind.prototype.start;
    kind.prototype.start = function (...a) { if (this.buffer?.duration > 10) e.songs++; e.sounds.push(`${kind.name} ${this.type ?? this.buffer?.duration.toFixed(3)} ${this.frequency?.value.toFixed(1) ?? ''}`); return start.apply(this, a); };
  }
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = function (bytes, ok, no) { return decode.call(this, bytes, (b) => { e.kept.push(new WeakRef(b)); ok?.(b); }, no); };
}

/**
 * One moment of a game, all of it read in one go right after a picture, once ten pictures came evenly: when this PC is busy the pictures stand still for a
 * moment and the clock with them, and it catches up with the next ones. A game that makes no pictures is read as it stands. `uneven`: how long that took.
 */
const look = (frame) => frame.evaluate(() => new Promise((ok) => {
  const g = window.mminer.game, e = window.__ear;
  let done = false, even = 0, last = performance.now();
  const from = last;
  const read = () => {
    if (done) return;
    done = true;
    g.app.off('update', next);
    const m = g.music, x = new Float32Array(16384), ctx = e.ctx, l = ctx?.outputLatency;
    if (e.tap) { const all = new Float32Array(e.tap.fftSize); e.tap.getFloatTimeDomainData(all); x.set(all.subarray(all.length - x.length)); }
    let text = '';
    for (const b of new Uint8Array(x.buffer)) text += String.fromCharCode(b);
    ok({ uneven: Math.round(performance.now() - from), state: ctx?.state ?? 'none', rate: ctx?.sampleRate, way: l > 0 && l < 1 ? l : (ctx?.baseLatency ?? 0) + 0.02, beat: m.beat, bpm: m.bpm, song: m.song, sources: e.songs, vars: Object.fromEntries(g.vars), scene: g.scene?.name, sound: btoa(text), errors: e.errors });
  };
  const next = () => { const t = performance.now(); even = t - last < 50 ? even + 1 : 0; last = t; if (even >= 10) read(); };
  g.app.on('update', next);
  setTimeout(() => { if (last === from) read(); }, 400);
  setTimeout(read, 5000);
}));

const loops = new Map();
/** The loop of a song as ffmpeg reads the file, at the browser's rate. */
function loopOf(lib, id, rate) {
  const key = `${id}@${rate}`, song = lib.songById(id);
  if (!loops.has(key)) {
    const r = spawnSync(ffmpeg, ['-v', 'error', '-i', path.join(ASSETS, song.file), '-f', 'f32le', '-ac', '1', '-ar', String(rate), '-'], { maxBuffer: 1 << 28 }), x = new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.length));
    loops.set(key, x.subarray(Math.round(song.from * rate), Math.round(song.to * rate)));
  }
  return loops.get(key);
}

const STEP = 12;
/** Every STEPth sample of the sound without its treble, for a first quick search. */
const coarse = (x) => Float32Array.from({ length: Math.floor(x.length / STEP) }, (_, i) => { let s = 0; for (let k = 0; k < STEP; k++) s += x[i * STEP + k]; return s / STEP; });
/** How alike `x` and the loop are when `x` begins at sample `at` of it: 1 is the same. */
function alike(x, loop, at, by = 1) {
  let xy = 0, xx = 0, yy = 0;
  for (let i = 0; i < x.length; i += by) { const y = loop[(((at + i) % loop.length) + loop.length) % loop.length]; xy += x[i] * y; xx += x[i] * x[i]; yy += y * y; }
  return xy / Math.sqrt(xx * yy || 1);
}

/** Where in the loop a piece of sound comes from: the second at which it ends, how sure that is (1: the same sound) and how loud it is. */
function place(lib, x, id, rate) {
  const loud = Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
  if (loud < 1e-5) return { loud: 0, match: 0, at: null };
  const loop = loopOf(lib, id, rate), small = coarse(loop), piece = coarse(x), c = Float32Array.from(small, (_, at) => alike(piece, small, at));
  // The peaks only: without its treble a song is much like itself one swing of the bass further on, and the right one of them is found with it.
  const tops = [...c.keys()].filter((at) => c[at] >= (c[at - 1] ?? -1) && c[at] >= (c[at + 1] ?? -1)).sort((a, b) => c[b] - c[a]).slice(0, 30);
  let best = [-2, 0];
  for (const top of tops) for (let at = (top - 2) * STEP; at <= (top + 2) * STEP; at++) { const same = alike(x, loop, at, 3); if (same > best[0]) best = [same, at]; }
  return { loud, match: best[0], at: ((best[1] + x.length) % loop.length) / rate };
}

/** What is heard at a moment beside what the rules count: `off` in ms, more than 0 when the sound is ahead. */
function heard(lib, m, entry, id = SONG) {
  const bytes = Buffer.from(m.sound, 'base64'), x = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)), song = lib.songById(id), length = song.to - song.from;
  const p = place(lib, x.subarray(x.length - 8192), id, m.rate);
  if (p.at === null) return { ...p, off: null };
  const due = (entry * length) / song.bars + (m.beat * 60) / m.bpm + m.way, off = (((p.at - due + length / 2) % length) + length) % length - length / 2;
  return { ...p, off: Math.round(off * 1000) };
}
const NEAR = 30;
const plays = (h) => h.match > 0.8 && Math.abs(h.off) <= NEAR;
const words = (h) => (h.at === null ? 'silent' : `${h.off} ms off, ${(h.match * 100).toFixed(0)} % the same sound, level ${h.loud.toFixed(3)}`);

// ---------- a game in the feed ----------

/** A sleeping loudspeaker until somebody touches the page, as on a phone. */
const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio', '--autoplay-policy=document-user-activation-required'] });
const phone = { ...devices['Pixel 7'], viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, serviceWorkers: 'block' };

async function open(url, { saves = false, seed = 0, host = true, clock = false, ...more } = {}) {
  const context = await browser.newContext({ ...phone, ...more });
  await context.addInitScript(ear, { saves, seed });
  if (clock) await context.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  const page = await context.newPage(), problems = [];
  page.on('pageerror', (x) => problems.push(x.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${m.text()} ${m.location().url}`); });
  await page.goto(url);
  const messages = () => page.evaluate(() => window.got);
  const until = async (test, ms = 15_000, from = 0) => { for (const end = Date.now() + ms; Date.now() < end; await wait(20)) { const m = (await messages()).slice(from).find(test); if (m) return m; } return null; };
  const frame = host ? await (async () => { for (;;) { const f = page.frames().find((x) => x !== page.mainFrame() && x.url().startsWith('http://127')); if (f) return f; await wait(30); } })() : page.mainFrame();
  return { context, page, frame, problems, messages, until, send: (m) => page.evaluate((x) => window.send(x), m), press: (text) => frame.getByRole('button', { name: text, exact: true }).tap(), look: () => look(frame), close: () => context.close() };
}
const feedUrl = (s, id, more = {}) => `${s.feedOrigin}/?${new URLSearchParams({ src: `${s.gameOrigin}/u/${id}/`, ...more })}`;

/** Opens the game as the feed does: ready, the preview, and nothing more. */
async function card(s, id, options = {}) {
  const v = await open(feedUrl(s, id), options);
  if (!(await v.until((m) => m.type === 'sap:ready'))) throw new Error('the game never said ready');
  if (options.keep) await v.send({ type: 'sap:keep', on: true });
  if (options.mute) await v.send({ type: 'sap:sound', on: false });
  await v.send({ type: 'sap:mode', mode: 'preview' });
  if (!(await v.until((m) => m.name === 'first-frame' && m.data?.mode === 'preview'))) throw new Error('the preview made no picture');
  return v;
}

/** The tap on Play (or Play again); answers when the run's first picture is there, with how long that took. */
async function run(v) {
  const before = (await v.messages()).length;
  await v.page.evaluate(() => { document.getElementById('play').hidden = false; });
  await v.page.locator('#play').tap();
  const sent = await v.until((m) => m.sent, 5000, before), first = await v.until((m) => m.name === 'first-frame' && m.data?.mode === 'play', 15_000, before);
  if (!first) throw new Error('the run made no picture');
  return { at: first.at, ms: first.at - sent.at };
}
/** Waits until the song is heard at its full level. */
async function sounding(v, sources = 1, ms = 10_000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if ((await v.look()).sources >= sources) { await wait(900); return true; }
  return false;
}
/** How loud it was in a stretch of time, as [ms after `from`, level]. */
const levels = (v, from) => v.frame.evaluate((t) => window.__ear.loud.filter((l) => l[0] >= t).map(([at, l]) => [Math.round(at - t), l]), from);
const now = (v) => v.frame.evaluate(() => performance.now());

// ---------- the parts ----------

/** iPhones: a frame without an origin may load nothing that is only named 'self' (29 December 2026: no game started there). */
async function safariPart(lib, s) {
  const executablePath = process.env.SAP_SAFARI ?? 'C:/Dev/SwipeAndPlay-unity/test-safari/webkit/Playwright.exe';
  if (!existsSync(executablePath)) return check("Safari's engine is on this PC", false, executablePath);
  const safari = await webkit.launch({ headless: true, executablePath });
  try {
    const page = await (await safari.newContext({ ...devices['iPhone 14'] })).newPage(), problems = [];
    page.on('pageerror', (x) => problems.push(x.message));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    await page.goto(feedUrl(s, SOUNDING));
    const until = async (test, ms = 20_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if ((await page.evaluate(() => window.got)).some(test)) return true; return false; };
    check('the game is ready', await until((m) => m.type === 'sap:ready'));
    await page.evaluate(() => window.send({ type: 'sap:mode', mode: 'preview' }));
    check('the preview makes a picture', await until((m) => m.name === 'first-frame' && m.data?.mode === 'preview'));
    await page.locator('#play').tap();
    check('a run makes a picture', await until((m) => m.name === 'first-frame' && m.data?.mode === 'play'));
    await wait(2500);
    const frame = page.frames().find((x) => x !== page.mainFrame()), beat = await frame.evaluate(() => window.mminer.game.music.beat);
    check('the beats come', beat > 2, `beat ${beat.toFixed(1)}`);
    const file = lib.songById(SONG).file, size = statSync(path.join(ASSETS, file)).size;
    const came = await frame.evaluate((at) => fetch(at).then(async (r) => (await r.arrayBuffer()).byteLength, (x) => String(x)), `/assets/${file}`);
    check('the frame may load the song', came === size, `${came} of ${size} bytes`);
    check('no errors in the page', problems.length === 0, problems.join(' | ').slice(0, 300));
    const other = await frame.evaluate((at) => fetch(at).then(() => 'loaded', () => 'refused'), `${s.feedOrigin}/host.js`);
    check("and still nothing from the feed's site", other === 'refused', other);
  } finally { await safari.close(); }
}

async function feedPart(lib, s) {
  const song = lib.songById(SONG);
  const entry = (n) => song.entries[(n - 1) % song.entries.length];
  site.log.length = 0;
  const v = await card(s, SOUNDING);
  await wait(4000);
  let m = await v.look();
  check('the preview asks for no song and is silent', asks().length === 0 && m.sources === 0, `${asks().length} requests in 4 s`);
  check('beats come in the preview', m.beat > 4 && m.vars.beats >= 4, `${m.beat.toFixed(1)} beats, the rule counted ${m.vars.beats}`);

  let first = await run(v);
  check('the song is heard after the tap on Play', await sounding(v));
  check('it is asked for once, after the first picture of the run, and so is the song a button changes to', asks().length === 2 && asks()[0].path.includes(SONG) && asks()[1].path.includes(OTHER) && asks()[0].at >= first.at, `${asks().map((q) => q.at - first.at).join(' and ')} ms after it`);
  m = await v.look();
  let h = heard(lib, m, entry(1));
  check('it is the song, where the rules count', plays(h) && m.song === SONG, words(h));

  // The rules on the beat, and a tap on it.
  await wait(3000);
  m = await v.look();
  check('the rules count the beats', Math.abs(m.vars.beats - Math.floor(m.beat)) <= 1 && Math.abs(m.vars.fours - Math.floor(m.beat / 4)) <= 1, `beat ${m.beat.toFixed(2)}, ${m.vars.beats} beats and ${m.vars.fours} enemies`);
  // The finger comes down at a chosen place in the beat, from inside the page: this side is too far away to hit a tenth of a second.
  const taps = (share) => v.frame.evaluate((want) => new Promise((ok) => {
    const g = window.mminer.game, before = g.vars.get('score'), box = g.canvas.getBoundingClientRect(), at = { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: box.width / 2, clientY: box.height * 0.45, button: 0 };
    const start = Math.ceil(g.music.beat) + 1 + want;
    const step = () => { if (g.music.beat < start) return; g.app.off('update', step); const { beat } = g.music; g.canvas.dispatchEvent(new PointerEvent('pointerdown', { ...at, buttons: 1 })); setTimeout(() => { g.canvas.dispatchEvent(new PointerEvent('pointerup', at)); setTimeout(() => ok({ gained: g.vars.get('score') - before, beat }), 150); }, 90); };
    g.app.on('update', step);
  }), share);
  const on = await taps(0), beside = await taps(0.5);
  check('a tap on the beat counts, one between two beats does not', on.gained === 2 && beside.gained === 0, `${on.gained} points at beat ${on.beat.toFixed(2)}, ${beside.gained} at ${beside.beat.toFixed(2)}`);
  const swell = await v.frame.evaluate(() => new Promise((ok) => { const g = window.mminer.game, hero = g.actors.find((a) => a.name === 'Hero').entity, seen = [[], []]; let n = 0; const f = () => { const p = g.music.beat % 1; if (p < 0.08) seen[0].push(hero.getLocalScale().x); if (p > 0.6 && p < 0.85) seen[1].push(hero.getLocalScale().x); if (++n > 90) { g.app.off('update', f); ok(seen.map((l) => l.reduce((a, b) => a + b, 0) / l.length)); } }; g.app.on('update', f); }));
  check('"Bounce to the beat" is largest on the beat', swell[0] > swell[1] * 1.15, `${swell[0].toFixed(2)} on it, ${swell[1].toFixed(2)} between`);

  // Sound off and on.
  let t = await now(v);
  await v.send({ type: 'sap:sound', on: false });
  await wait(1500);
  let l = await levels(v, t);
  check('sound off: silent within 0.2 s', l.filter(([at]) => at > 200).every(([, x]) => x < 1e-4), `loudest after that ${Math.max(0, ...l.filter(([at]) => at > 200).map(([, x]) => x)).toFixed(5)}`);
  const quiet = await v.look();
  await v.send({ type: 'sap:sound', on: true });
  await wait(900);
  m = await v.look(); h = heard(lib, m, entry(1));
  check('sound on: back where the rules count, which went on', plays(h) && m.beat > quiet.beat + 1, words(h));

  // The feed's pause.
  await v.send({ type: 'sap:pause' });
  await wait(200);
  const held = await v.look();
  await wait(1500);
  const still = await v.look();
  await v.send({ type: 'sap:resume' });
  await wait(900);
  m = await v.look(); h = heard(lib, m, entry(1));
  check('the feed\'s pause: the beat stands still and the song comes back at its place', still.beat === held.beat && plays(h), `moved ${(still.beat - held.beat).toFixed(3)} beats; ${words(h)}`);

  // The game's own pause screen.
  await v.press('Halt');
  await wait(300);
  t = await now(v);
  const stop = await v.look();
  await wait(1500);
  const stood = await v.look();
  l = await levels(v, t);
  await v.press('Go on');
  await wait(900);
  m = await v.look(); h = heard(lib, m, entry(1));
  check('its own pause screen: silent, the beat stands still, and back at its place', stood.beat === stop.beat && l.length > 0 && l.every(([, x]) => x < 1e-4) && plays(h), `moved ${(stood.beat - stop.beat).toFixed(3)} beats; ${words(h)}`);

  // The next level, and the scene again: the song goes on.
  for (const [name, text, after] of [['the next level', 'Win', 1600], ['the scene again', 'Again', 800]]) {
    const was = await v.look(), asked = asks().length;
    await v.press(text);
    await wait(after);
    m = await v.look(); h = heard(lib, m, entry(1));
    check(`${name}: the song goes on without a new start`, plays(h) && m.sources === was.sources && m.beat > was.beat && asks().filter((r) => r.path.includes(SONG)).length === 1 && (text !== 'Win' || m.vars.level === was.vars.level + 1), `${words(h)}, level ${m.vars.level}, ${asks().length - asked} new requests`);
  }

  // Another song, and none.
  await v.press('Boss');
  await wait(1800);
  m = await v.look(); h = heard(lib, m, 0, OTHER);
  const own = heard(lib, m, 0, SONG);
  check('"Change the music": the other song from its beat 0', m.song === OTHER && m.beat < 8 && plays(h), `beat ${m.beat.toFixed(1)}, ${words(h)}; the first song ${(own.match * 100).toFixed(0)} %`);
  t = await now(v);
  await v.press('Hush');
  await wait(1600);
  l = await levels(v, t);
  const hushed = await v.look();
  check('"Stop the music": it fades out and the beats go on', l.filter(([at]) => at > 1000).every(([, x]) => x < 1e-4) && hushed.song === '' && hushed.beat > m.beat, `silent after ${lastLoud(l)} ms`);

  // The three endings, each followed by a pause and a resume, then Play again.
  let n = 1;
  for (const [name, text] of [['results scene', 'Lose'], ['results screen', 'Late'], ['End the run', 'Stop']]) {
    first = await run(v);
    n++;
    await wait(1500);
    m = await v.look(); h = heard(lib, m, entry(n));
    check(`Play again (run ${n}): the game's song, entered at bar ${entry(n)}`, plays(h) && m.song === SONG && m.beat < 12, words(h));
    const before = (await v.messages()).length, was = middle((await levels(v, (await now(v)) - 900)).map(([, x]) => x));
    t = await now(v);
    await v.press(text);
    const over = await v.until((x) => x.type === 'sap:over', 3000, before);
    await wait(1700);
    l = await levels(v, t);
    const ends = lastLoud(l), half = l.filter(([at]) => at > ends - 550 && at < ends - 350).map(([, x]) => x / was);
    check(`${name}: over once, the song fades over about 0.9 s`, !!over && (await v.messages()).slice(before).filter((x) => x.type === 'sap:over').length === 1 && ends > 700 && ends < 1400 && middle(half) > 0.15 && middle(half) < 0.9, `silent ${ends} ms after the tap; half a second before that at ${((middle(half) ?? 0) * 100).toFixed(0)} % of its level`);
    t = await now(v);
    await v.send({ type: 'sap:pause' });
    await wait(300);
    await v.send({ type: 'sap:resume' });
    await wait(1200);
    l = await levels(v, t);
    check(`${name}: nothing more is heard after a pause`, l.every(([, x]) => x < 1e-4), `loudest ${Math.max(0, ...l.map(([, x]) => x)).toFixed(5)}`);
  }
  check('the first song was fetched once in all these runs', asks().filter((r) => r.path.includes(SONG)).length === 1 && asks().length === 2, `${asks().length} requests for two songs`);
  m = await v.look();
  check('no errors in the page', v.problems.length === 0 && m.errors.length === 0, [...v.problems, ...m.errors].slice(0, 3).join(' | '));
  await v.close();

  // Sound off from the start, then on. And the phone's data saver.
  site.log.length = 0;
  const w = await card(s, SOUNDING, { mute: true });
  await run(w);
  await wait(2500);
  const none = asks().length;
  await w.send({ type: 'sap:sound', on: true });
  const came = await sounding(w);
  h = heard(lib, await w.look(), entry(1));
  check('sound off from the start: no request; with sound on it joins at the right beat', none === 0 && came && plays(h), words(h));
  await w.close();
  site.log.length = 0;
  const d = await card(s, SOUNDING, { saves: true });
  await run(d);
  await wait(3500);
  m = await d.look();
  check('data saver in the feed: no request, no song, and the beats of its tempo', asks().length === 0 && m.sources === 0 && m.beat > 5 && Math.round(m.bpm) === 152, `beat ${m.beat.toFixed(1)} at ${m.bpm.toFixed(1)} a minute`);
  await d.close();
}
/** The last moment at which anything was heard. */
const lastLoud = (l) => l.filter(([, x]) => x > 1e-4).at(-1)?.[0] ?? 0;

async function startPart(lib, s) {
  const kinds = [['no song', SILENT, 'ok'], ['with a song', SOUNDING, 'ok'], ['the song 20 s late', SOUNDING, 'late'], ['the song never comes', SOUNDING, 'blocked']], times = kinds.map(() => []);
  // One after the other in turn, so a busy moment of this PC hits all of them.
  for (let i = 0; i < 6; i++) for (const [k, [, id, mode]] of kinds.entries()) {
    site.songs = mode;
    const v = await card(s, id);
    await wait(300);
    const first = await run(v);
    // The first round warms the browser's own caches up.
    if (i) times[k].push(first.ms);
    await v.close();
  }
  const mid = times.map(middle);
  check('the first picture of a run is there as fast with a song', mid.every((t) => t <= mid[0] + 40), kinds.map(([name], k) => `${name} ${mid[k]} ms (${times[k].join(' ')})`).join('; '));

  site.songs = 'blocked';
  let v = await card(s, SOUNDING);
  await run(v);
  await wait(1000);
  const a = await v.look(), from = Date.now();
  await wait(6000);
  const b = await v.look(), pace = ((b.beat - a.beat) * 60_000) / (Date.now() - from);
  check('a song that never comes: silence, and beats at its tempo', b.sources === 0 && Math.abs(pace / b.bpm - 1) < 0.03 && Math.abs(b.vars.beats - Math.floor(b.beat)) <= 1, `${pace.toFixed(1)} beats a minute, the song has ${b.bpm.toFixed(1)}`);
  await v.close();
  site.songs = 'late';
  v = await card(s, SOUNDING);
  await run(v);
  const came = await sounding(v, 1, 30_000);
  const m = await v.look(), h = heard(lib, m, 0);
  check('a song 20 s late joins at the right beat', came && m.beat * 60 / m.bpm > 19 && plays(h), `${(m.beat * 60 / m.bpm).toFixed(1)} s into the run, ${words(h)}`);
  await v.close();
  site.songs = 'ok';
}

async function longPart(lib, s) {
  const v = await card(s, SOUNDING);
  await run(v);
  await sounding(v);
  // A hole in the sound, as a busy phone or PC makes them: the sound is late then, and the clock is drawn back to it.
  await v.frame.evaluate(() => new Promise((ok) => { const { ctx } = window.__ear; void ctx.suspend().then(() => setTimeout(() => ctx.resume().then(ok), 120)); }));
  const hole = heard(lib, await v.look(), 0);
  await wait(1500);
  const mended = heard(lib, await v.look(), 0);
  check('a hole in the sound: the beat is with it again after 1.5 s', plays(mended) && (await v.look()).sources === 1, `${hole.off} ms off right after it, then ${mended.off} ms`);
  const from = Date.now(), seen = [], late = [];
  let counted = true;
  while (Date.now() - from < 182_000) {
    let m = await v.look(), h = heard(lib, m, 0);
    // This PC makes such holes itself when other programs keep it busy: then the look a moment later counts, and the report names the first.
    if (!plays(h)) { late.push(h.off); await wait(1500); m = await v.look(); h = heard(lib, m, 0); }
    seen.push(h);
    counted &&= Math.abs(m.vars.beats - Math.floor(m.beat)) <= 1;
    await wait(9400);
  }
  const m = await v.look(), last = heard(lib, m, 0), worst = Math.max(...seen.map((h) => Math.abs(h.off ?? 999)));
  check(`after ${Math.round((Date.now() - from) / 1000)} s the heard beat and the beat of the rules lie together`, plays(last), words(last));
  check('all the way there', worst <= NEAR && seen.every((h) => h.match > 0.8), `${seen.length} looks, ${seen.map((h) => h.off).join(' ')} ms, at least ${(Math.min(...seen.map((h) => h.match)) * 100).toFixed(0)} % the same sound${late.length ? `; ${late.join(' ')} ms at first, right after a hole` : ''}`);
  check('the rules missed no beat and counted none twice', counted, `${m.vars.beats} counted at beat ${m.beat.toFixed(2)}, ${m.sources} start of the song`);
  await v.close();
}

/** The sound of a recording, as the host page's browser reads it. */
const soundOf = (page, rate) => page.evaluate(async (sampleRate) => {
  const m = window.takes.at(-1), ctx = new OfflineAudioContext(1, 1, sampleRate), b = await ctx.decodeAudioData(await (m.clip ?? m.blob).arrayBuffer()), d = b.getChannelData(0);
  let text = '';
  for (const x of new Uint8Array(d.buffer, d.byteOffset, d.byteLength)) text += String.fromCharCode(x);
  return { seconds: b.duration, size: (m.clip ?? m.blob).size, sound: m.sound, data: btoa(text) };
}, rate);
/** Looks at a recording in three places: is it the song, and does it run on evenly? */
function inside(lib, r, rate) {
  const bytes = Buffer.from(r.data, 'base64'), x = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)), song = lib.songById(SONG), length = song.to - song.from;
  const at = [0.4, 0.6, 0.8].map((share) => Math.round(share * x.length)), seen = at.map((i) => place(lib, x.subarray(i - 8192, i), SONG, rate));
  const slip = [1, 2].map((k) => { const d = (seen[k].at ?? 0) - (seen[0].at ?? 0) - (at[k] - at[0]) / rate; return Math.round(((((d + length / 2) % length) + length) % length - length / 2) * 1000); });
  return { ok: seen.every((p) => p.match > 0.7) && slip.every((d) => Math.abs(d) < 60), text: `${r.seconds.toFixed(1)} s, ${Math.round(r.size / 1024)} KB, ${seen.map((p) => `${(p.match * 100).toFixed(0)} %`).join(' ')} the same sound, ${slip.join(' and ')} ms of slip` };
}

async function recordPart(lib, s) {
  const v = await card(s, SOUNDING, { keep: true });
  await run(v);
  await sounding(v);
  await wait(6000);
  await v.press('Lose');
  await v.until((m) => m.type === 'sap:over');
  await v.send({ type: 'sap:clip', id: 1 });
  const clip = await v.until((m) => m.type === 'sap:clip' && !m.sent);
  if (clip && !clip.problem) { const r = inside(lib, await soundOf(v.page, 48000), 48000); check('"Share my run" has the song in it', r.ok && clip.sound === true, r.text); } else check('"Share my run" has the song in it', false, clip?.problem ?? 'no answer');
  await v.close();

  const p = await playFrame(lib, s, beatGame(lib, SONG));
  await sounding(p);
  await p.send({ type: 'record', on: true });
  await wait(6500);
  await p.send({ type: 'record', on: false });
  const take = await p.until((m) => m.type === 'take');
  if (take) { const r = inside(lib, await soundOf(p.page, 48000), 48000); check('"Record my play" has the song in it', r.ok && take.sound === true, r.text); } else check('"Record my play" has the song in it', false, 'no take');
  await p.close();
}

/** The maker's play test: its frame as Play.tsx makes it, and the message it sends. */
async function playFrame(lib, s, game, options = {}) {
  const v = await open(`${s.feedOrigin}/?${new URLSearchParams({ src: `${s.gameOrigin}/studio-play/`, sandbox: 'allow-scripts allow-pointer-lock', allow: 'autoplay' })}`, options);
  await v.until((m) => m.type === 'ready');
  // The way to the play test is a tap in the maker's page.
  await v.page.evaluate(() => { document.getElementById('play').onclick = () => { document.getElementById('play').hidden = true; }; });
  await v.page.locator('#play').tap();
  await v.page.evaluate(({ project }) => window.send({ type: 'load', project, options: { sceneId: project.start, blobs: {}, studio: true, splash: false, insetTop: 64 } }), { project: game });
  if (!(await v.until((m) => m.type === 'loaded'))) throw new Error('the play test did not load');
  return v;
}

async function playtestPart(lib, s) {
  site.log.length = 0;
  const game = beatGame(lib, SONG), v = await playFrame(lib, s, game, { saves: true });
  check('the play test plays with data saver on', await sounding(v) && asks()[0]?.path.includes(SONG), `${asks().length} requests`);
  let m = await v.look(), h = heard(lib, m, 0);
  check('it is the song, where the rules count', plays(h), words(h));
  // Not "from the start": a scene chosen by the game itself goes on with the song. "Play from the start" begins it anew.
  await v.send({ type: 'goToScene', sceneId: game.start });
  await wait(900);
  const on = await v.look();
  await v.send({ type: 'goToScene', sceneId: game.start, fresh: true });
  await wait(1500);
  m = await v.look(); h = heard(lib, m, lib.songById(SONG).entries[1]);
  check('"Play from the start" begins the song anew at its next entry, another scene does not', on.beat > 3 && on.sources === 1 && m.beat < 6 && m.sources === 2 && plays(h), words(h));
  // Pause in the maker's bar.
  await v.send({ type: 'pause' });
  await wait(300);
  const a = await v.look();
  await wait(1200);
  const b = await v.look();
  await v.send({ type: 'resume' });
  await wait(900);
  m = await v.look(); h = heard(lib, m, lib.songById(SONG).entries[1]);
  check('the maker\'s pause: the beat stands still and the song comes back at its place', a.beat === b.beat && plays(h), words(h));
  // Outside a feed a results scene shows, and Play again is a new run.
  const t = await now(v);
  await v.press('Lose');
  await wait(1900);
  const ends = lastLoud(await levels(v, t)), card2 = await v.look();
  await v.press('Play again');
  await wait(1600);
  m = await v.look(); h = heard(lib, m, lib.songById(SONG).entries[2]);
  check('the results scene fades it out, Play again starts it at the third entry', card2.scene === 'Results' && ends > 700 && ends < 1500 && plays(h), `silent after ${ends} ms, then ${words(h)}`);
  check('no errors in the page', v.problems.length === 0 && m.errors.length === 0, [...v.problems, ...m.errors].slice(0, 3).join(' | '));
  await v.close();
}

async function filePart(lib) {
  // The maker's own export, reading its files from this folder instead of the net.
  const net = globalThis.fetch;
  globalThis.fetch = async (url) => { const name = String(url); return new Response(name.includes('runtime/mminer-runtime.js') ? readFileSync(runtime.file) : name.startsWith('https://songs.test/assets/') ? readFileSync(path.join(ASSETS, path.basename(name))) : null, name.includes('runtime') || name.includes('/assets/song-') ? {} : { status: 404 }); };
  const files = {};
  try { for (const inside of [true, false]) { const html = await lib.buildHtml(beatGame(lib, SONG), inside); files[inside] = path.join(temp, `game-${inside}.html`); writeFileSync(files[inside], html.html); check(`the file ${inside ? 'with' : 'without'} its songs is built`, html.warnings.length === 0, `${(html.bytes / 1e6).toFixed(2)} MB`); } } finally { globalThis.fetch = net; }

  const asked = [];
  const from = async (file) => {
    const v = await open(pathToFileURL(file).href, { host: false, offline: true });
    v.context.on('request', (q) => { if (!q.url().startsWith('data:')) asked.push(q.url()); });
    await v.page.waitForFunction(() => window.mminer?.game);
    await v.page.locator('canvas').first().tap({ position: { x: 200, y: 300 } });
    return v;
  };
  let v = await from(files.true);
  check('it plays from the disk with no network', await sounding(v) && asked.length === 0, `${asked.length} requests`);
  let m = await v.look(), h = heard(lib, m, 0);
  check('it is the song, where the rules count', plays(h), words(h));

  // A hidden tab. The browser without a window never hides one, so the page is told; whether the sound stops is the engine's own doing.
  const hide = (hidden) => v.page.evaluate((x) => { for (const [k, y] of [['hidden', x], ['visibilityState', x ? 'hidden' : 'visible']]) Object.defineProperty(document, k, { configurable: true, get: () => y }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
  const t = await now(v);
  await hide(true);
  await wait(1500);
  const quiet = lastLoud(await levels(v, t));
  await hide(false);
  await wait(1000);
  m = await v.look(); h = heard(lib, m, 0);
  check('hidden tab: silent at once, and back at its place', quiet < 250 && plays(h), `silent after ${quiet} ms, then ${words(h)}`);
  await v.press('Lose');
  await wait(1700);
  await v.press('Play again');
  await wait(1700);
  m = await v.look(); h = heard(lib, m, lib.songById(SONG).entries[1]);
  check('its results scene and Play again: a new run at the next entry', plays(h) && asked.length === 0, words(h));
  await v.close();

  v = await from(files.false);
  await wait(3000);
  m = await v.look();
  check('without its songs it plays on in silence and asks for nothing', m.sources === 0 && asked.length === 0 && m.beat > 4, `beat ${m.beat.toFixed(1)}, ${asked.length} requests`);
  await v.close();
}

async function oldPart(lib, s) {
  const git = spawnSync('git', ['status', '--porcelain', '--', 'apps/games/public/assets', 'apps/games/public/builds'], { cwd: ROOT, encoding: 'utf8' }).stdout.split('\n').filter((l) => l && !l.startsWith('??') && !l.startsWith('A '));
  check('git shows no change and no loss among the hosted engines, songs and builds', git.length === 0, git.join(' '));
  for (const id of ['poolbreak', 'beatsteps', 'minigolf']) {
    const page = readFileSync(path.join(OLD, id, 'index.html'), 'utf8'), old = /mminer-runtime-[0-9a-f]{8}/.exec(page)?.[0];
    const seen = [];
    for (const engine of ['old', 'old', 'new']) {
      const v = await open(`${s.feedOrigin}/?${new URLSearchParams({ src: `${s.gameOrigin}/builds/${id}/${engine === 'new' ? '?engine=new' : ''}` })}`, { seed: 7, clock: true });
      await v.until((m) => m.type === 'sap:ready');
      const start = new Date('2026-01-01T00:00:00Z').getTime(), at = await v.page.evaluate(() => Date.now());
      await v.context.clock.pauseAt(start + Math.ceil((at - start + 50) / 4000) * 4000);
      // Its files come in real time, its own clock stands: every run meets them at the same picture. How much chance it used while it loaded does not count.
      await wait(1000);
      await v.frame.evaluate(() => { window.__seed(); window.__ear.sounds = []; });
      await v.send({ type: 'sap:mode', mode: 'play' });
      await wait(1000);
      const shots = [];
      for (let i = 0; i < 100; i++) {
        await v.context.clock.runFor(40);
        if (i === 40 || i === 70) await v.page.touchscreen.tap(206, 500);
        if (i % 33 !== 32) continue;
        // Fades of the page run on the browser's own clock: they are let through first.
        await wait(700);
        shots.push(createHash('sha256').update(await v.page.screenshot({ animations: 'disabled' })).digest('hex').slice(0, 12));
      }
      const sounds = await v.frame.evaluate(() => window.__ear.sounds);
      seen.push({ pictures: shots.join(' '), sounds: sounds.join(','), count: sounds.length, errors: v.problems.length });
      await v.close();
    }
    const [a, b, c] = seen, steady = a.pictures === b.pictures && a.sounds === b.sounds;
    check(`${id} (${old?.slice(-8)}): the same pictures and sounds on the engine of today`, steady && a.pictures === c.pictures && a.sounds === c.sounds && c.errors === 0, steady ? `3 pictures ${a.pictures === c.pictures ? 'the same' : 'NOT the same'}, ${a.count} and ${c.count} sounds` : 'two runs on its own engine differ already, so this says nothing');
  }
}

async function memoryPart(lib, s) {
  const v = await card(s, SOUNDING), cdp = await v.context.newCDPSession(v.frame).catch(() => v.context.newCDPSession(v.page));
  await cdp.send('Performance.enable');
  const size = async () => {
    // What this check itself keeps is not the game's.
    await v.frame.evaluate(() => { window.__ear.loud.length = window.__ear.sounds.length = 0; });
    for (let i = 0; i < 3; i++) { await cdp.send('HeapProfiler.collectGarbage'); await wait(100); }
    const { metrics } = await cdp.send('Performance.getMetrics'), of = (name) => metrics.find((x) => x.name === name)?.value ?? 0;
    return { mb: of('JSHeapUsedSize') / 1e6, nodes: of('Nodes'), listeners: of('JSEventListeners'), audio: of('AudioHandlers'), songs: await v.frame.evaluate(() => window.__ear.kept.filter((r) => r.deref()?.duration > 10).length) };
  };
  const seen = [];
  for (let i = 0; i < 12; i++) {
    await run(v);
    await wait(1700);
    await v.press('Boss');
    await wait(900);
    await v.press('Lose');
    await wait(1300);
    if (i === 1 || i === 6 || i === 11) seen.push(await size());
  }
  const [a, , b] = seen, line = (x) => `${x.mb.toFixed(1)} MB, ${x.songs} songs decoded, ${x.audio} sound nodes, ${x.nodes} page nodes, ${x.listeners} listeners`;
  check('memory after 2, 7 and 12 runs stays flat', b.mb < a.mb + 1 && b.songs <= 2 && b.audio <= a.audio + 2 && b.nodes <= a.nodes + 20 && b.listeners <= a.listeners + 5, seen.map(line).join(' | '));
  await v.close();
}

// ---------- all together ----------

const SOUNDING = 'u-0000000000aa', SILENT = 'u-0000000000bb';
const built = path.join(ENGINE, 'dist-runtime', 'mminer-runtime.js');
if (!existsSync(built)) { console.error('the engine is not built: npm run dist -w @sap/mminer'); process.exit(2); }
const runtime = { file: built, name: `mminer-runtime-${createHash('sha256').update(readFileSync(built)).digest('hex').slice(0, 8)}.js` };
let s;
try {
  const lib = await project();
  const files = (song) => lib.assembleSapFiles(beatGame(lib, song), { runtime: '', runtimeUrl: `/assets/${runtime.name}`, sdk: readFileSync(path.join(ENGINE, 'media/sdk/sap-sdk.js'), 'utf8'), assets: {} });
  s = await sites(lib, { [SOUNDING]: files(SONG), [SILENT]: files(null) });
  console.log(`engine ${runtime.name}${readdirSync(ASSETS).includes(runtime.name) ? '' : ' (not hosted yet)'}, Edge ${browser.version()}`);
  const all = { feed: feedPart, start: startPart, long: longPart, record: recordPart, file: filePart, old: oldPart, memory: memoryPart, playtest: playtestPart, safari: safariPart };
  for (const name of parts) {
    const from = Date.now();
    console.log(name);
    site.songs = 'ok';
    try { await all[name](lib, s); } catch (x) { check(name, false, x.stack.split('\n').slice(0, 3).join(' ')); }
    console.log(`  ${Math.round((Date.now() - from) / 1000)} s`);
  }
} finally {
  await browser.close();
  s?.close();
  rmSync(temp, { recursive: true, force: true });
}
console.log(bad ? `${bad} WRONG` : 'all well');
process.exitCode = bad ? 1 : 0;
