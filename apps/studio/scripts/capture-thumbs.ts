/**
 * Dev page (needs `npm run dev`): http://localhost:5273/scripts/capture-thumbs.html
 * For each example in src/examples/index.ts: build the project, save it under a temporary id,
 * run it in the play frame's page (/studio-play/) (780×1688 frame = 390×844 portrait at 2×) for a moment, grab the canvas
 * (render + toDataURL in the same task) and POST it to /__dev/thumb (scripts/capture-thumbs-server.mjs),
 * which writes public/examples/thumbs/<id>.webp; at the end POST /__dev/thumb-map regenerates
 * src/examples/images.ts (the page reloads then, that is expected).
 * Query: ?only=id1,id2 to redo some; ?keep to leave the temporary projects in IndexedDB; ?raw to also
 * save each whole frame as <OS temp>/mminer-thumb-<id>.png (to tune the crop focus in SHOTS).
 */
import { EXAMPLES } from '@sap/mminer/examples';
import { collectAssetDataUrls } from '@sap/mminer/export/assets';

interface Shot {
  /** Scene name or id (default: the scene with most objects). */
  scene?: string;
  /** Game seconds to run before the grab. */
  seconds?: number;
  /** Vertical centre of the 4:5 crop in the portrait frame, 0 = top, 1 = bottom. */
  focus?: number;
  /** Runs once the game has started (tap a start button, spawn things...). */
  setup?: (game: any, win: any) => void | Promise<void>;
}

/** The running state (`this` of a behaviour) that has `key`, e.g. a game's `core` test hooks. */
const stateWith = (game: any, key: string): any =>
  game.actors.flatMap((a: any) => a.behaviours ?? []).map((b: any) => b.settings).find((s: any) => s && s[key]);
const run = (game: any, seconds: number) => { for (let i = 0; i < Math.round(seconds * 60); i++) game.tick(1 / 60); };

/** Per-example framing. Anything not listed uses the defaults. */
const SHOTS: Record<string, Shot> = {
  neonwave: { scene: 'Title', seconds: 4.5, focus: 0.7 },
  unscrew: { focus: 0.46 },
  runner: { focus: 0.56 },
  collection: { scene: 'Title', seconds: 2.5 },
  tunnelglide: { scene: 'Flight', seconds: 3 },
  skysweep: { scene: 'Battle', seconds: 6, focus: 0.45 },
  followme: { scene: 'Play', seconds: 2.5 },
  heartmaze: { scene: 'Play', seconds: 1.5 },
  beatsteps: { scene: 'Play', seconds: 6 },
  wheelrush: { scene: 'Race', seconds: 3.5, focus: 0.55 },
  // A game in progress: a pile of fruit, a board after some moves.
  fruitdrop: {
    seconds: 3,
    focus: 0.72,
    setup: (game) => {
      const core = stateWith(game, 'core')?.core;
      if (!core?.addFruit) return;
      // Low enough that the heap stays under the line (a fuller jar ends the game).
      const pile: Array<[number, number]> = [[5, -1.9], [4, 1.9], [6, 0.2], [3, -2.6], [2, 2.6], [3, 0.9], [1, -0.9], [2, -1.6], [1, 1.6], [4, -0.3]]; // levels count from 1
      pile.forEach(([lvl, x], i) => { core.addFruit(lvl, x, -5.5 + i * 0.5); run(game, 0.25); });
    },
  },
  doubleup: {
    seconds: 1,
    setup: (game) => {
      const core = stateWith(game, 'core')?.core;
      if (!core?.move) return;
      for (const d of ['left', 'down', 'right', 'down', 'left', 'down', 'right', 'down', 'left', 'down', 'up', 'left', 'down', 'right', 'down', 'left']) { core.move(d); run(game, 0.35); }
    },
  },
  fiveletters: {
    seconds: 1,
    setup: (game) => {
      const core = stateWith(game, 'core')?.core;
      if (!core?.word) return;
      for (const w of ['house', 'train', 'plant']) { core.word(w); run(game, 1.8); }
    },
  },
  wordwheel: { scene: 'Play', seconds: 2 },
  cleanshine: { scene: 'Play', seconds: 1 },
  // Sim title screens run a demo day.
  pizzarush: { seconds: 6 },
  burgerstack: { seconds: 5 },
  idlemine: { seconds: 5 },
  sunnyfarm: { seconds: 4 },
  // Menus that play a showcase by themselves.
  blockdrop: { scene: 'Menu', seconds: 3 },
  paintgrab: { scene: 'Menu', seconds: 3 },
  beatcube: { scene: 'Menu', seconds: 3 },
  swinghook: { scene: 'Title', seconds: 3 },
  popdefence: { scene: 'Menu', seconds: 9 },
  yolkbattle: { scene: 'Menu', seconds: 3 },
  // Games whose biggest scene is a level picker: show the board in play instead.
  crownswap: { scene: 'Play', seconds: 2 },
  poursort: { scene: 'Play', seconds: 2 },
  pinpull: { scene: 'Play', seconds: 2 },
  tiletrio: { scene: 'Play', seconds: 2 },
  shelfsort: { scene: 'Play', seconds: 2 },
  carjam: { scene: 'Play', seconds: 2 },
  helixfall: { scene: 'Play', seconds: 2.5 },
  sneakylevel: { scene: 'Play', seconds: 2.5 },
  // More menus with a showcase.
  snakearena: { seconds: 3 },
  cardclash: { seconds: 6 },
  kingdomguard: { seconds: 6 },
  chessclub: { seconds: 4 },
  patience: { seconds: 4 },
  ludorace: { seconds: 5 },
  // Action games: let the fight get going.
  arrowhero: { seconds: 4 },
  nightswarm: { seconds: 5 },
  kartclash: { seconds: 4 },
  tankbrawl: { seconds: 4 },
  // Sports: the title demos once play is under way; Mini Golf on its last hole (mills, water, posts).
  poolbreak: { scene: 'Menu', seconds: 6 },
  hoopflick: { scene: 'Menu', seconds: 4 },
  gridiron: { scene: 'Menu', seconds: 5 },
  bigheadsoccer: { scene: 'Menu', seconds: 5, focus: 0.55 },
  minigolf: { scene: 'Play', seconds: 3, focus: 0.5, setup: (game) => { game.api.set('level', 18); game.api.restartScene(); } },
  // Pocket handhelds: cars, bulls, jumpers and eggs need a few beats to appear.
  roadsweeper: { seconds: 6, focus: 0.45 },
  bullrun: { seconds: 8, focus: 0.45 },
  firecatch: { seconds: 5, focus: 0.45 },
  eggbasket: { seconds: 5, focus: 0.45 },
  brickblitz: { seconds: 2.5, focus: 0.4 },
};

const DEFAULT: Required<Omit<Shot, 'scene' | 'setup'>> = { seconds: 1.6, focus: 0.5 };

const status = document.getElementById('status')!;
const log = document.getElementById('log')!;
const stage = document.getElementById('stage')!;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function capture(id: string): Promise<{ ok: boolean; bytes?: number; error?: string }> {
  const ex = EXAMPLES.find((e) => e.id === id)!;
  const shot = { ...DEFAULT, ...SHOTS[id] };
  const p = ex.make();
  p.id = `thumbcap_${id}`;
  p.name = `[capture] ${ex.name}`;
  const frame = document.createElement('iframe');
  const scene = shot.scene ? p.scenes.find((s) => s.name === shot.scene || s.id === shot.scene)?.id : undefined;
  // The play frame's page (same origin in dev, so its game can be driven from here), handed the project.
  const blobs = await collectAssetDataUrls(p);
  const onReady = (ev: MessageEvent<{ mminer?: boolean; type?: string }>) => {
    if (ev.source !== frame.contentWindow || !ev.data?.mminer || ev.data.type !== 'ready') return;
    window.removeEventListener('message', onReady);
    frame.contentWindow!.postMessage({ type: 'load', project: p, options: { sceneId: scene ?? [...p.scenes].sort((a, b) => b.objects.length - a.objects.length)[0]?.id, splash: false, blobs } }, '*');
  };
  window.addEventListener('message', onReady);
  frame.src = '/studio-play/index.html';
  stage.appendChild(frame);
  try {
    const t0 = performance.now();
    let game: any = null;
    while (performance.now() - t0 < 20_000) {
      game = (frame.contentWindow as any)?.mminer?.game;
      if (game?.started) break;
      await sleep(50);
    }
    if (!game?.started) throw new Error('game did not start');
    await shot.setup?.(game, frame.contentWindow);
    const ticks = Math.round(shot.seconds * 60);
    for (let i = 0; i < ticks; i++) {
      game.paused = false;
      game.tick(1 / 60);
      if (i % 6 === 0) await sleep(8);
    }
    // Give textures and models a moment, then draw and read in the same task.
    await sleep(250);
    game.tick(1 / 60);
    game.app.render();
    const png = (game.app.graphicsDevice.canvas as HTMLCanvasElement).toDataURL('image/png');
    const res = await fetch('/__dev/thumb', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, png, focus: shot.focus, raw: new URLSearchParams(location.search).has('raw') }) });
    return await res.json();
  } catch (e) {
    return { ok: false, error: String((e as Error).message ?? e) };
  } finally {
    window.removeEventListener('message', onReady);
    frame.remove();
  }
}

// Other edits to src/examples reload this page (Vite full reload): a reload resumes the run.
const RUN_KEY = 'mminer-capture-run';
interface Run { query: string; ids: string[]; results: Record<string, { ok: boolean; bytes?: number; error?: string }>; finished?: boolean; }
function loadRun(): Run | null { try { return JSON.parse(sessionStorage.getItem(RUN_KEY) ?? 'null'); } catch { return null; } }
function saveRun(r: Run) { try { sessionStorage.setItem(RUN_KEY, JSON.stringify(r)); } catch { /* ignore */ } }

function show(id: string, r: Run['results'][string]) {
  const fig = document.createElement('figure');
  fig.innerHTML = r.ok ? `<img src="/examples/thumbs/${id}.webp?t=${Date.now()}" alt=""><figcaption>${id} · ${Math.round((r.bytes ?? 0) / 1024)} KB</figcaption>` : `<figcaption>${id}: ${r.error}</figcaption>`;
  log.appendChild(fig);
}

async function main() {
  const params = new URLSearchParams(location.search);
  const only = params.get('only')?.split(',').map((s) => s.trim()).filter(Boolean);
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  const prev = loadRun();
  const run: Run = nav?.type === 'reload' && prev && prev.query === location.search
    ? prev
    : { query: location.search, ids: EXAMPLES.map((e) => e.id).filter((id) => !only || only.includes(id)), results: {} };
  // Examples added while the run was going are picked up too.
  for (const e of EXAMPLES) if (!run.ids.includes(e.id) && (!only || only.includes(e.id))) run.ids.push(e.id);
  saveRun(run);
  for (const [id, r] of Object.entries(run.results)) show(id, r);
  if (!run.finished) {
    for (const [i, id] of run.ids.entries()) {
      if (run.results[id] || !EXAMPLES.some((e) => e.id === id)) continue;
      status.textContent = `${i + 1} / ${run.ids.length}: ${id}…`;
      const r = await capture(id);
      run.results[id] = r; saveRun(run);
      show(id, r);
    }
    run.finished = true; saveRun(run);
    // Writing the map changes src/examples/images.ts, which reloads this page (then it shows the summary).
    await fetch('/__dev/thumb-map', { method: 'POST' });
  }
  const ok = Object.values(run.results).filter((r) => r.ok).length;
  status.textContent = `Done: ${ok} / ${run.ids.length} pictures. src/examples/images.ts is updated.`;
  (window as any).__captureDone = run.results;
}

void main();
