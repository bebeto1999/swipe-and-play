import { cpSync, mkdtempSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, devices } from '@playwright/test';
import { startServers } from '../../tools/sap-check/src/server';

// `npx --no-install vite-node unity-games/tools/loops.ts -- <public folder> <game id> [git revision of the shell to compare with]`
// Are the running sounds of a game (wind, motor, crowd) heard in every run, also after the card went back to its preview? It listens
// behind each loop's own volume, in Microsoft Edge, and not at the calls. With a revision it plays the build with that shell.js.
const [folder, id, old] = process.argv.slice(2).filter((a) => a !== '--');
if (!folder || !id) throw new Error('loops.ts -- <public folder> <game id> [git revision]');
let build = resolve(folder, 'builds', id);
if (old) { const copy = join(mkdtempSync(join(tmpdir(), 'loops-')), id); cpSync(build, copy, { recursive: true }); build = copy; writeFileSync(join(copy, 'shell.js'), spawnSync('git', ['show', `${old}:apps/games/public/builds/${id}/shell.js`]).stdout); }
type Ear = { which: number; secs: number; live: boolean; an: AnalyserNode }; type Host = { __sapCheck: { send(m: unknown): void } };
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio', '--disable-site-isolation-trials', '--disable-features=IsolateSandboxedIframes,IsolateOrigins,site-per-process'] });
const servers = await startServers(build, id, resolve(folder, 'assets')), context = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 412, height: 892 }, deviceScaleFactor: 1 });
await context.addInitScript(() => {
  const ears: Ear[] = ((window as never as { ears: Ear[] }).ears = []), start = AudioBufferSourceNode.prototype.start, stop = AudioBufferSourceNode.prototype.stop, connect = AudioNode.prototype.connect, sounds: (AudioBuffer | null)[] = [], next = new WeakMap<AudioNode, AudioNode>(), mine = new WeakMap<AudioNode, Ear>();
  AudioNode.prototype.connect = function (this: AudioNode, to: never) { if (this instanceof AudioBufferSourceNode) next.set(this, to); return connect.call(this, to); } as never;
  AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...a: number[]) { const g = next.get(this); if (this.loop && g) { const an = (this.context as AudioContext).createAnalyser(); an.fftSize = 8192; connect.call(g, an); if (!sounds.includes(this.buffer)) sounds.push(this.buffer); const e = { which: sounds.indexOf(this.buffer), secs: this.buffer!.duration, live: true, an }; mine.set(this, e); ears.push(e); } return start.apply(this, a as []); };
  AudioBufferSourceNode.prototype.stop = function (this: AudioBufferSourceNode, ...a: number[]) { const e = mine.get(this); if (e) e.live = false; return stop.apply(this, a as []); };
});
const page = await context.newPage(); await page.goto(servers.hostUrl()); const cdp = await context.newCDPSession(page), send = (m: unknown) => page.evaluate((x) => (window as never as Host).__sapCheck.send(x), m);
/** The loudest each running loop gets within three seconds, by its samples; the music (longer than six seconds) apart from the others. A game that has only music is judged by that. */
const listen = async () => {
  const top = new Map<string, { loud: number; many: number }>(); let state = 'none';
  for (let i = 0; i < 20; i++, await wait(150)) for (const f of page.frames()) for (const e of await f.evaluate(() => ((window as never as { ears?: Ear[] }).ears ?? []).filter((q) => q.live).map((q) => { const b = new Float32Array(q.an.fftSize); q.an.getFloatTimeDomainData(b); return { which: q.which, secs: q.secs, loud: Math.sqrt(b.reduce((s, x) => s + x * x, 0) / b.length), state: q.an.context.state }; })).catch(() => [])) { state = e.state; const k = `${e.which}: ${e.secs.toFixed(2)}`, t = top.get(k) ?? { loud: 0, many: 0 }; t.loud = Math.max(t.loud, e.loud); top.set(k, t); }
  for (const f of page.frames()) for (const s of await f.evaluate(() => ((window as never as { ears?: Ear[] }).ears ?? []).filter((q) => q.live).map((q) => `${q.which}: ${q.secs.toFixed(2)}`)).catch(() => [])) { const t = top.get(s); if (t) t.many++; }
  let master = 1; for (const f of page.frames()) master = Math.min(master, await f.evaluate(() => (window as never as { mminer?: { game: { audio: { master?: GainNode } } } }).mminer?.game.audio.master?.gain.value ?? 1).catch(() => 1));
  const music = [...top].filter(([k]) => Number(k.split(': ')[1]) >= 6).map(([k, t]) => ({ secs: k, ...t }));
  return { state, master, music, loops: [...top].filter(([k]) => Number(k.split(': ')[1]) < 6).map(([k, t]) => ({ secs: k, ...t })) };
};
let bad = 0; const say = (ok: boolean, name: string, r: Awaited<ReturnType<typeof listen>>) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${id}${old ? ` (shell of ${old})` : ''} ${name}: sound ${r.state}, ${r.loops.map((l) => `loop ${l.secs} s ${l.many}x, loudness ${l.loud.toFixed(4)}`).join('; ') || 'no loop'}${r.music.map((l) => `, music ${l.secs} s ${l.many}x, loudness ${l.loud.toFixed(4)}`).join('')}`); };
const heard = (r: Awaited<ReturnType<typeof listen>>) => r.state === 'running' && r.master > 0.9 && (r.loops.length ? r.loops : r.music).some((l) => l.loud > 0.002) && [...r.loops, ...r.music].every((l) => l.many === 1);
const thumb = async (on: boolean) => { await cdp.send('Input.dispatchTouchEvent', on ? { type: 'touchStart', touchPoints: [{ x: 206, y: 700, id: 1 }] } : { type: 'touchEnd', touchPoints: [] }); }, play = async () => { await send({ type: 'sap:mode', mode: 'play' }); await wait(700); await thumb(true); };
await wait(4000); let r = await listen(); say(r.loops.length === 0, 'preview, before any play', r);
await play(); r = await listen(); say(heard(r), 'first run', r);
await send({ type: 'sap:pause' }); await wait(500); r = await listen(); say(r.state === 'suspended', 'paused', r); await send({ type: 'sap:resume' }); await wait(300); await thumb(false); await thumb(true); r = await listen(); say(heard(r), 'after the pause', r);
await thumb(false); await send({ type: 'sap:mode', mode: 'preview' }); await wait(400); r = await listen(); say(r.loops.length === 0, 'back to the preview', r);
await play(); r = await listen(); say(heard(r), 'second run', r);
await thumb(false); await send({ type: 'sap:mode', mode: 'preview' }); await send({ type: 'sap:sound', on: false }); await wait(300); await play(); r = await listen(); say(r.loops.length === 0 || r.master < 0.001, `third run, sound off, master volume ${r.master.toFixed(3)}`, r);
await thumb(false); await browser.close(); await servers.close(); process.exit(bad ? 1 : 0);
