import { resolve } from 'node:path';
import { chromium, type Frame } from '@playwright/test';
import { startServers } from '../../tools/sap-check/src/server';
import WAYS from './songs-ways.json';

// `npx --no-install vite-node unity-games/tools/songs.ts -- <public folder> <game id>` (ONLY=full,missing,... for some parts)
// Does a game with a list of songs (`songs` in its Shell file) keep to them in the real page (Microsoft Edge, muted)? A known run is played by the songs' clock
// (songs-ways.json, from the game's `check=Script`). This listens to what the page plays, finds which second of which file that is and compares it with what the
// game believes: inside the songs, right after each change, after a pause. It looks for silence at the changes, and counts which files are fetched and when.
const [folder, id] = process.argv.slice(2).filter((a) => a !== '--');
if (!folder || !id || !(id in WAYS)) throw new Error('songs.ts -- <public folder> <game id>');
const { songs, road, again, skip, taps, tapsAgain, tapsSkip } = (WAYS as unknown as Record<string, { songs: [string, number, number, number?][] /* from, to, and how far inside the song it is joined */; road?: [number, number][]; again?: [number, number][]; skip?: [number, number][]; taps?: number[]; tapsAgain?: number[]; tapsSkip?: number[] }>)[id]!;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
type Any = Record<string, any>;
type Host = { __sapCheck: { log: { messages: { data: { type: string; score?: number } }[] }; send(m: unknown): void } };
type Act = [number, number, number, number]; // second of the run, 0 down 1 move 2 up, place
const actsOf = (road?: [number, number][], taps?: number[]) => { const acts: Act[] = []; if (road) { const x = (v: number) => 206 + 72 * v; acts.push([-1.5, 0, 206, 700]); road.forEach(([t, v], i) => { if (!i) return; const [t0, v0] = road[i - 1]!, n = Math.max(1, Math.round((t - t0) / .03)); for (let k = 1; k <= n; k++) acts.push([t0 + .02 + (t - t0 - .05 > .1 ? t - t0 - .08 : t - t0 - .02) * k / n, 1, x(v0 + (v - v0) * k / n), 700]); }); }
for (const t of taps ?? []) acts.push([t, 0, 200, 624], [t + .03, 2, 200, 624]); return acts.sort((a, b) => a[0] - b[0]); };
const WAY = { road: actsOf(road, taps), again: actsOf(again, tapsAgain), skip: actsOf(skip, tapsSkip) }; // all songs come; the second is late, so the first one's end comes once more; the second is left out
let bad = 0; const say = (ok: boolean, text: string) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', text); };
const servers = await startServers(resolve(folder, 'builds', id), id, resolve(folder, 'assets'));

interface Opt { way?: keyof typeof WAY; save?: boolean; song?: (name: string, nth: number) => number | 'missing' | 'broken' }
async function open(o: Opt) {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-site-isolation-trials', '--disable-features=IsolateSandboxedIframes,IsolateOrigins,site-per-process'] });
  const context = await browser.newContext({ viewport: { width: 412, height: 892 }, hasTouch: true, bypassCSP: true, timezoneId: 'UTC' }), page = await context.newPage(), errors: string[] = [], asked: { name: string; at: number }[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(String(e)));
  if (o.save) await context.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
  let mine = false;
  await page.route(/song[^/]*\.mp3/, async (r) => { const name = songs.map((s) => s[0]).concat('SKYLINE', 'WILDFIRE', 'GOLD', 'WOLF', 'ZERO', 'LAST', 'PARADE').find((s) => r.request().url().toUpperCase().includes(`-${s}-`)) ?? '?'; if (mine) return r.continue(); const nth = asked.filter((a) => a.name === name).length + 1, how = o.song?.(name, nth) ?? 0; asked.push({ name, at: Date.now() }); if (how === 'missing') return r.fulfill({ status: 404, body: '' }); if (how === 'broken') return r.fulfill({ status: 200, contentType: 'audio/mpeg', body: Buffer.alloc(4000, 7) }); if (how) await wait(how); await r.continue().catch(() => undefined); });
  await page.goto(servers.hostUrl()); let f: Frame | undefined; for (let i = 0; i < 600; i++) { f = page.frames().find((x) => x !== page.mainFrame()); if (f && (await f.evaluate(() => !!(window as never as Any).SapShell?.readyMs).catch(() => false))) break; await wait(50); }
  const frame = f!; await wait(1200); const send = (m: unknown) => page.evaluate((x) => (window as never as Host).__sapCheck.send(x), m);
  await frame.evaluate((js) => { const w = window as never as Any, S = w.SapShell; w.told = []; w.ends = []; w.synth = 0; const add = S.songAdd, end = S.songEnd, at = S.songAt, n = S.songNow; let last = 0, when = 0;
    S.songAdd = (i: number, a: number, from: number, v: number) => { w.told.push([i, a, from]); add(i, a, from, v); }; S.songEnd = (a: number, fade: number) => { w.ends.push([a, fade]); end(a, fade); }; S.songAt = (...x: unknown[]) => { w.synth++; at(...x); };
    S.songNow = () => { last = n(); when = performance.now(); return last; }; w.clock = () => last + Math.min(.15, (performance.now() - when) / 1000);
    w.start = null; let on = 0; Date.now = () => { if (!on && w.told.length) on = performance.now(); return 1800000000000 + Math.floor(on ? performance.now() - on : 0); };
    const el = document.getElementById('touch')!, put = (type: string, x: number, y: number) => el.dispatchEvent(new PointerEvent(type, { pointerId: 9, clientX: x, clientY: y, bubbles: true }));
    w.play = (run0: number) => { clearInterval(w.timer); w.start = run0; let k = 0, down = false; const s0 = w.clock() - run0; k = js.findIndex((x) => x[0]! > s0); w.timer = setInterval(() => { const s = w.clock() - w.start; while (k >= 0 && k < js.length && s >= js[k]![0]!) { const [, what, x, y] = js[k++]!; if (what === 1 && !down) { put('pointerdown', x!, y!); down = true; continue; } if (what === 0) { put('pointerdown', x!, y!); down = true; } else if (down) { put(what === 1 ? 'pointermove' : 'pointerup', x!, y!); if (what === 2) down = false; } } }, 4); w.lift = () => { if (down) put('pointerup', 206, 700); down = false; clearInterval(w.timer); }; };
  }, WAY[o.way ?? 'road']);
  return { browser, page, frame, send, errors, asked, own: (v: boolean) => { mine = v; }, messages: () => page.evaluate(() => (window as never as Host).__sapCheck.log.messages.map((m) => m.data)) };
}
type Run = Awaited<ReturnType<typeof open>>;
const ear = `registerProcessor('ear', class extends AudioWorkletProcessor { process(i) { const x = i[0]; if (x && x[0]) this.port.postMessage([currentFrame, x[0].slice(0)]); return true; } })`;
const finder = `onmessage = (e) => { const [x, y, mid] = e.data, n = x.length; let best = -2, lag = 0, level = 0; for (let i = 0; i < n; i += 3) level += x[i] * x[i]; for (let o = 0; o + n <= y.length; o++) { let s = 0, q = 0; for (let i = 0; i < n; i += 3) { const v = y[o + i]; s += x[i] * v; q += v * v; } const k = s / Math.sqrt(q * level + 1e-12); if (k > best) { best = k; lag = o - mid; } } postMessage({ best, lag }); }`;
async function listen(r: Run) {
  r.own(true); await r.frame.evaluate(async ([code, find]) => { const w = window as never as Any, g = w.mminer.game.audio, c = g.ctx as AudioContext; await c.audioWorklet.addModule(URL.createObjectURL(new Blob([code!], { type: 'text/javascript' }))); const n = new AudioWorkletNode(c, 'ear', { numberOfOutputs: 1 }); g.master.connect(n); n.connect(c.destination); w.heard = []; w.levels = [];
    n.port.onmessage = (e: MessageEvent) => { w.heard.push(e.data); let s = 0; for (const v of e.data[1] as Float32Array) s += v * v; w.levels.push([e.data[0] / c.sampleRate, Math.sqrt(s / 128)]); if (w.heard.length > 700) w.heard.splice(0, 100); };
    w.finder = new Worker(URL.createObjectURL(new Blob([find!], { type: 'text/javascript' }))); w.urls = document.getElementById('load')!.dataset.songs!.split(',').map((s) => s.slice(s.indexOf(':') + 1)); w.files = {}; w.file = async (i: number) => (w.files[i] ??= (await c.decodeAudioData(await (await fetch(w.urls[i])).arrayBuffer())).getChannelData(0)); for (let i = 0; i < 4; i++) await w.file(i); }, [ear, finder]); r.own(false);
}
/** The second of the last song handed over that comes out, against the second the game believes in, in milliseconds (+: the song is ahead). */
async function apart(r: Run) {
  const got = []; for (let k = 0; k < 5; k++) { got.push(await r.frame.evaluate(async () => { const w = window as never as Any, c = w.mminer.game.audio.ctx as AudioContext, R = c.sampleRate, parts = w.heard.slice(-400) as [number, Float32Array][]; if (parts.length < 400) return null; const n = 128 * 400, x = new Float32Array(n), f0 = parts[0]![0]; for (const [f, d] of parts) if (f - f0 + 128 <= n) x.set(d, f - f0);
    const way = c.outputLatency > 0 && c.outputLatency < 1 ? c.outputLatency : c.baseLatency + .02, now = w.clock(), told = w.told.filter((t: number[]) => t[1]! - t[2]! < now), [i, at, from] = told[told.length - 1]; const believed = from + now - at, guess = believed - (c.currentTime - way - f0 / R), y = (await w.file(i)) as Float32Array, m = Math.round(.3 * R), o = Math.round(guess * R) - m;
    const { best, lag } = await new Promise<{ best: number; lag: number }>((done) => { w.finder.onmessage = (e: MessageEvent) => done(e.data); w.finder.postMessage([x, y.slice(Math.max(0, o), o + n + 2 * m), m + Math.min(0, o)]); });
    return { i: i as number, ms: +((lag / R) * 1000).toFixed(1), like: +best.toFixed(2), second: +believed.toFixed(1) }; })); await wait(130); }
  const ok = got.filter((g) => g !== null); return { name: ok[0]?.i, second: ok[0]?.second, ms: ok.map((g) => g!.ms).sort((a, b) => a - b)[ok.length >> 1]!, all: ok.map((g) => g!.ms).join(' '), like: ok.map((g) => g!.like).sort((a, b) => a - b)[ok.length >> 1]! };
}
const FIRSTS = await import('node:fs').then(({ readFileSync }) => songs.map(([name]) => { const s = JSON.parse(readFileSync(resolve('unity-games/Shell/songs', id, `${name.toLowerCase()}.json`), 'utf8')) as { first: number }; return s.first; }));
/** Second 0 of the run on the songs' clock: the first song handed over lies known. */
const zero = (r: Run) => r.frame.evaluate((f) => { const w = window as never as Any; return w.told.length ? w.told[0][1] - w.told[0][2] + f : null; }, FIRSTS[0]!);
const begun = async (r: Run) => { const t0 = Date.now(); while (Date.now() - t0 < 12000) { if ((await zero(r)) !== null) return Date.now() - t0; await wait(20); } return -1; };
const until = async (r: Run, second: number) => { for (let i = 0; i < 9000; i++) { if (i % 30 === 0 && (await r.messages()).some((m) => m.type === 'sap:over')) { await r.page.screenshot({ path: resolve(folder, '..', '..', '..', 'ended.png') }); throw new Error(`the run ended before second ${second.toFixed(1)}, at ${(await r.frame.evaluate(() => { const w = window as never as Any; return w.clock() - w.start; })).toFixed(1)}`); }; if ((await r.frame.evaluate(() => { const w = window as never as Any; return w.clock() - w.start; })) >= second) return; await wait(30); } };
/** Longest stretch below a fiftieth of the usual loudness between two seconds of the run. */
const silence = (r: Run, a: number, b: number) => r.frame.evaluate(([from, to]) => { const w = window as never as Any, c = w.mminer.game.audio.ctx as AudioContext, shift = c.currentTime - (c.outputLatency || c.baseLatency) - (w.clock() - w.start), l = (w.levels as [number, number][]).filter(([t]) => t - shift >= from! && t - shift <= to!), usual = l.map((x) => x[1]).sort((x, y) => x - y)[l.length >> 1]!; let run = 0, most = 0, end = 0; for (const [t, v] of l) { run = v < usual / 50 ? run + 128 / c.sampleRate : 0; if (run > most) { most = run; end = t - shift; } } return { most, end, n: l.length }; }, [a, b]);
const want = process.env.ONLY?.split(','), part = async (name: string, f: () => Promise<void>) => { if (want && !want.includes(name)) return; try { await f(); } catch (e) { say(false, `${name}: ${String(e).slice(0, 300)}`); } };
const list = (r: Run) => { const t = r.asked[0]?.at ?? 0; return r.asked.map((a) => `${a.name} at ${((a.at - t) / 1000).toFixed(0)} s`).join(', '); };

await part('full', async () => {
  const r = await open({}); await r.send({ type: 'sap:mode', mode: 'preview' }); await wait(2500); say(r.asked.length === 0, `preview in the feed: songs fetched ${r.asked.length}`);
  await r.send({ type: 'sap:mode', mode: 'play' }); console.log(`     from Play to the first song: ${await begun(r)} ms`); const z = (await zero(r))!; await r.frame.evaluate((x) => (window as never as Any).play(x), z); await listen(r); const early = r.asked.length; say(early === 1, `fetched at the start of the run: ${list(r)}`);
  for (let k = 0; k < 3; k++) {
    const [name, from, to] = songs[k]!; for (const s of k ? [from + 4, (from + to) / 2] : [6, (from + to) / 2]) { await until(r, s); const g = await apart(r); say(Math.abs(g.ms) < 15 && g.like > .5, `${name}, second ${g.second} of file ${g.name}: ${g.ms} ms from the game's clock (${g.all}; likeness ${g.like})`); }
    if (process.env.UPTO) { for (const s of [48, 49, 50, 51, 52, 53, 54, 55, 56, 58]) { await until(r, s); await r.page.screenshot({ path: resolve(folder, '..', '..', '..', `at${s}.png`) }); } }
    if (k === 1) { await until(r, to - 2.5); await r.frame.evaluate(() => (window as never as Any).lift()); const s0 = await r.frame.evaluate(() => { const w = window as never as Any; return w.clock() - w.start; }); const n = await r.frame.evaluate(() => (window as never as Any).told.length); await r.send({ type: 'sap:pause' }); await wait(1500); const live = await r.frame.evaluate(() => (window as never as Any).SapShell.songWants().length); await r.send({ type: 'sap:resume' }); await wait(500); const early2 = await r.frame.evaluate(() => (window as never as Any).told.length);
      // the finger comes back and stays: the ball repeats its hops by itself up to where it was
      await r.frame.evaluate(() => { document.getElementById('touch')!.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 9, clientX: 206, clientY: 700, bubbles: true })); }); for (let i = 0; i < 60 && (await r.frame.evaluate(() => (window as never as Any).told.length)) <= early2; i++) await wait(15); const told = await r.frame.evaluate((q) => (window as never as Any).told.slice(q) as number[][], n); const again = told[0]![1]! - told[0]![2]! + FIRSTS[k]! - from; await r.frame.evaluate((x) => { const w = window as never as Any; w.start = x; document.getElementById('touch')!.dispatchEvent(new PointerEvent('pointerup', { pointerId: 9, clientX: 206, clientY: 700, bubbles: true })); w.play(x); }, again);
      say(live === 0 && early2 === n, `a pause 2.5 s before the change (${s0.toFixed(1)} s): silent ${live === 0}, nothing before the touch ${early2 === n}, then songs ${told.map((t) => t[0]).join(' and ')} planned anew`); }
    await until(r, to + 2.2); const q = await silence(r, to - 1, to + 2); const g = await apart(r); say(q.most < .06 && g.name === (await r.frame.evaluate(() => { const w = window as never as Any; return w.told[w.told.length - 1][0]; })) && Math.abs(g.ms) < 15, `change after ${name}: longest silence ${(q.most * 1000).toFixed(0)} ms (${q.n} blocks), then file ${g.name} at second ${g.second}, ${g.ms} ms from the clock (${g.all}; likeness ${g.like})`);
    const off = await r.frame.evaluate(([f, at]) => { const w = window as never as Any, t = w.told[w.told.length - 1]; return (t[1] - t[2] + f! - w.start - at!) * 1000; }, [FIRSTS[k + 1]!, songs[k + 1]![1] - (songs[k + 1]![3] ?? 0)]); say(Math.abs(off) < 2, `its first beat stands ${off.toFixed(1)} ms from where the road has it`);
  }
  console.log(`     files in all: ${list(r)}`); const kept = await r.frame.evaluate(() => [0, 1, 2, 3, 4, 5, 6].filter((i) => (window as never as Any).SapShell.songFile(i) === 2)); say(kept.length <= 2, `unpacked at the end: files ${kept.join(', ')}`);
  await r.send({ type: 'sap:mode', mode: 'preview' }); await wait(600); say((await r.frame.evaluate(() => (window as never as Any).SapShell.songWants().length)) === 0, 'back to the preview: silent'); say(r.errors.length === 0, `errors on the page: ${r.errors.length} ${r.errors[0] ?? ''}`); await r.browser.close();
});
/** The first song and the way over its end, the second file as told. */
const change = async (name: string, o: Opt, check: (told: number[][]) => boolean) => part(name, async () => {
  const r = await open(o); await r.send({ type: 'sap:mode', mode: 'play' }); await begun(r); await r.frame.evaluate((x) => (window as never as Any).play(x), (await zero(r))!); await listen(r); const to = songs[0]![2]; await until(r, to + 4); const g = await apart(r), q = await silence(r, to - 1, to + 4), told = await r.frame.evaluate(() => (window as never as Any).told as number[][]);
  if (g.like < .5) await r.page.screenshot({ path: resolve(folder, '..', '..', '..', `${name}.png`) }); say(q.most < .06 && Math.abs(g.ms) < 15 && g.like > .5 && check(told), `${name}: after the end of the first song file ${g.name} from second ${told[told.length - 1]![2]!.toFixed(1)}, longest silence ${(q.most * 1000).toFixed(0)} ms${q.most ? ` until ${(q.end - to).toFixed(2)} s after the change` : ''}, over ${(await r.messages()).some((m) => m.type === 'sap:over')}, ${g.ms} ms from the clock (${g.all}; likeness ${g.like}); asked: ${list(r)}`); await r.browser.close();
});
const second = songs[1]![0];
await change('slow3', { song: (n) => (n === second ? 3000 : 0) }, (t) => t[1]![0] === 1);
await change('slow40', { way: 'again', song: (n) => (n === second ? 40000 : 0) }, (t) => t[1]![0] === 0);
await change('missing', { way: 'skip', song: (n) => (n === second ? 'missing' : 0) }, (t) => t[1]![0] !== 1);
await change('broken', { way: 'skip', song: (n) => (n === second ? 'broken' : 0) }, (t) => t[1]![0] !== 1);
await change('gone', { way: 'again', song: (n) => (n === songs[0]![0] ? 0 : 'missing') }, (t) => t[1]![0] === 0);
await part('off', async () => { const r = await open({}); await r.send({ type: 'sap:sound', on: false }); await r.send({ type: 'sap:mode', mode: 'play' }); await wait(5000); const a = [r.asked.length, await r.frame.evaluate(() => (window as never as Any).told.length)]; await r.send({ type: 'sap:sound', on: true }); await wait(2500); await listen(r); await r.frame.evaluate(() => { const w = window as never as Any; w.start = 0; }); await wait(1300); const g = await apart(r); say(a[0] === 0 && a[1] === 0 && Math.abs(g.ms) < 15, `sound off: files ${a[0]}, songs ${a[1]}; switched on in the run: file ${g.name} from inside, second ${g.second}, ${g.ms} ms from the clock (likeness ${g.like})`); await r.browser.close(); });
await part('save', async () => { const r = await open({ save: true }); await r.send({ type: 'sap:mode', mode: 'play' }); await wait(6000); const n = await r.frame.evaluate(() => (window as never as Any).told.length); say(r.asked.length === 0 && n === 0 && r.errors.length === 0, `the phone's data saver on: files ${r.asked.length}, songs ${n}, errors ${r.errors.length}`); await r.browser.close(); });
await servers.close(); process.exit(bad ? 1 : 0);
