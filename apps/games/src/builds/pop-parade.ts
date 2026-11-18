import { GameBridge, type HostMessage, type Mode } from '@sap/engine/bridge';
import { DEV_ORIGINS } from '@sap/shared';

// Pop Parade: the third-party fixture of step 21, a "submitted" HTML5 build. It is NOT an engine game:
// its own page on the game origin (`/builds/pop-parade/`), framed by the feed with
// `sandbox="allow-scripts"` alone (an opaque origin), and it speaks the platform bridge through the
// game-side `GameBridge` (the SDK until step 40's `@sap/sdk`), exactly like the engine player does:
//
// - `sap:ready {needsVerticalInput: false}` once it can start (tap only: it follows the input rule);
// - waits for `sap:mode`: `preview` plays a self-running demo that never scores, never ends and loops;
//   `play` starts a real run; a later `sap:mode` restarts in that mode;
// - `sap:event first-frame {mode}` on the first frame drawn after each start;
// - `sap:score {score}` on every pop, `sap:over {score, seconds}` when the third balloon escapes
//   (seconds of play, pauses excluded): the run ends on its own without input, in about five seconds;
// - `sap:pause` / `sap:resume` hold and continue the run (no frame runs while paused), `sap:restart`
//   starts the current mode again.
//
// The game: balloons rise from the bottom; a tap pops the balloon nearest to escaping once it is in
// the pop zone (the upper 60% of the screen). Three escapes and it is over. Taps are pointer taps
// (down and up within 12 px and 600 ms, passive listeners, nothing prevented); a vertical swipe is
// the browser's (`touch-action: pan-y` on the canvas) and pops nothing. `body[data-state]` shows
// loading | ready | playing | paused | over, like the engine player page.

type State = 'loading' | 'ready' | 'playing' | 'paused' | 'over';

interface Balloon {
  x: number; // 0..1 of the width
  y: number; // 0..1 of the height, the balloon's centre; it escapes below 0
  hue: number;
  wobble: number;
}

interface Burst {
  x: number;
  y: number;
  age: number;
  hue: number;
}

const PALETTE = { sky: '#3b1d6e', sky2: '#ff8fb8', zone: 'rgba(255, 230, 109, 0.5)', ink: '#1a0f33', text: '#fff7e0', balloons: ['#ff4fa3', '#43e0ff', '#ffe66d'] } as const;
/** The pop zone: a balloon above this line (fraction of the height) can be popped. */
const ZONE = 0.6;
/** Rise speed in heights per second, and how much faster it gets with every pop. */
const RISE = 0.25;
const RISE_RAMP = 1.04;
/** Seconds between new balloons, and its floor. */
const SPAWN = 0.8;
const SPAWN_MIN = 0.25;
/** The preview's demo deals balloons faster, so the sky stays full. */
const PREVIEW_SPAWN = 0.5;
const LIVES = 3;
const TAP_SLOP_PX = 12;
/** A press longer than this is not a tap (the game has no hold; a slow tap still pops). */
const TAP_MAX_MS = 600;
/** Taps closer together than this are ignored: a player cannot pop faster than four a second. */
const TAP_COOLDOWN_MS = 250;
const RADIUS = 0.075; // of the shorter side

const canvas = document.querySelector<HTMLCanvasElement>('#stage');
const ctx = canvas?.getContext('2d') ?? null;
const query = new URLSearchParams(location.search);
const envOrigins = (import.meta.env.VITE_HOST_ORIGINS as string | undefined)?.split(',').map((s) => s.trim()).filter(Boolean) ?? [];
const bridge = new GameBridge({ hostOrigins: [...envOrigins, DEV_ORIGINS.web, location.origin] });

/** A small seeded PRNG (mulberry32): the same run deals the same balloons. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

let state: State = 'loading';
let mode: Mode = 'preview';
let random = seeded(1);
let balloons: Balloon[] = [];
let bursts: Burst[] = [];
let score = 0;
let lives = LIVES;
let rise = RISE;
let spawnEvery = SPAWN;
let untilSpawn = SPAWN;
let played = 0; // seconds of play, pauses excluded
let frame = 0;
let last = 0;
let firstFrameSent = false;
let lastTap = -Infinity;
let made = 0; // balloons made this run: the colours take turns

function setState(next: State): void {
  state = next;
  document.body.dataset.state = next;
}

function newBalloon(y: number): Balloon {
  made += 1;
  return { x: 0.15 + random() * 0.7, y, hue: made % PALETTE.balloons.length, wobble: random() * Math.PI * 2 };
}

function start(next: Mode): void {
  mode = next;
  random = seeded(next === 'play' ? 2101 : 2102);
  made = 0;
  // A balloon already in the zone and one on its way: something can always be popped. The preview
  // starts with the sky full and keeps it so (balloons come faster), so the card looks alive at once.
  balloons = next === 'play' ? [newBalloon(0.45), newBalloon(1.05)] : [0.2, 0.45, 0.7, 0.95].map(newBalloon);
  bursts = [];
  score = 0;
  lives = LIVES;
  rise = RISE;
  spawnEvery = next === 'play' ? SPAWN : PREVIEW_SPAWN;
  untilSpawn = spawnEvery;
  played = 0;
  firstFrameSent = false;
  setState('playing');
  run();
}

function run(): void {
  cancelAnimationFrame(frame);
  last = performance.now();
  frame = requestAnimationFrame(tick);
}

function stop(): void {
  cancelAnimationFrame(frame);
  frame = 0;
}

function pop(balloon: Balloon): void {
  balloons = balloons.filter((b) => b !== balloon);
  bursts.push({ x: balloon.x, y: balloon.y, age: 0, hue: balloon.hue });
}

function step(dt: number): void {
  played += dt;
  untilSpawn -= dt;
  if (untilSpawn <= 0) {
    balloons.push(newBalloon(1.05));
    untilSpawn += spawnEvery;
  }
  for (const b of balloons) {
    b.y -= rise * dt;
    b.wobble += dt * 3;
  }
  for (const burst of bursts) burst.age += dt;
  bursts = bursts.filter((burst) => burst.age < 0.4);
  if (mode === 'preview') {
    // The demo player: pops the leading balloon high in the zone, so the preview is lively and never ends.
    const leader = leading();
    if (leader && leader.y < 0.25) pop(leader);
    return;
  }
  const escaped = balloons.filter((b) => b.y < -RADIUS);
  if (escaped.length) {
    balloons = balloons.filter((b) => b.y >= -RADIUS);
    lives = Math.max(0, lives - escaped.length);
    if (lives === 0) {
      setState('over');
      stop();
      bridge.send({ type: 'sap:over', score, seconds: Math.round(played * 10) / 10 });
    }
  }
}

/** The balloon nearest to escaping. */
function leading(): Balloon | undefined {
  let best: Balloon | undefined;
  for (const b of balloons) if (!best || b.y < best.y) best = b;
  return best;
}

function tap(now: number): void {
  if (state !== 'playing' || mode !== 'play' || now - lastTap < TAP_COOLDOWN_MS) return;
  lastTap = now;
  const leader = leading();
  if (!leader || leader.y > ZONE) return;
  pop(leader);
  score += 1;
  rise *= RISE_RAMP;
  spawnEvery = Math.max(SPAWN_MIN, spawnEvery * 0.95);
  bridge.send({ type: 'sap:score', score });
}

function resize(): { w: number; h: number } {
  if (!canvas || !ctx) return { w: 0, h: 0 };
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h };
}

function draw(): void {
  if (!ctx) return;
  const { w, h } = resize();
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, PALETTE.sky);
  sky.addColorStop(1, PALETTE.sky2);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // The pop zone's edge.
  ctx.strokeStyle = PALETTE.zone;
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 12]);
  ctx.beginPath();
  ctx.moveTo(0, h * ZONE);
  ctx.lineTo(w, h * ZONE);
  ctx.stroke();
  ctx.setLineDash([]);
  const r = Math.min(w, h) * RADIUS;
  for (const b of balloons) {
    const x = b.x * w + Math.sin(b.wobble) * r * 0.15;
    const y = b.y * h;
    ctx.strokeStyle = 'rgba(26, 15, 51, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y + r * 1.2);
    ctx.quadraticCurveTo(x - r * 0.4, y + r * 2, x, y + r * 2.8);
    ctx.stroke();
    ctx.fillStyle = PALETTE.balloons[b.hue] ?? PALETTE.balloons[0];
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 1.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.beginPath();
    ctx.ellipse(x - r * 0.35, y - r * 0.45, r * 0.2, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const burst of bursts) {
    const k = burst.age / 0.4;
    ctx.strokeStyle = PALETTE.balloons[burst.hue] ?? PALETTE.balloons[0];
    ctx.globalAlpha = 1 - k;
    ctx.lineWidth = 4;
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const x = burst.x * w;
      const y = burst.y * h;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r * (0.6 + k), y + Math.sin(a) * r * (0.6 + k));
      ctx.lineTo(x + Math.cos(a) * r * (1.2 + k * 1.5), y + Math.sin(a) * r * (1.2 + k * 1.5));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  if (mode === 'play') {
    // The HUD: the score top centre, the lives top left (one dot each).
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold ${Math.round(Math.min(w, h) * 0.09)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(String(score), w / 2, h * 0.04);
    for (let i = 0; i < LIVES; i += 1) {
      ctx.fillStyle = i < lives ? PALETTE.balloons[0] : 'rgba(255, 255, 255, 0.25)';
      ctx.beginPath();
      ctx.arc(24 + i * 26, h * 0.04 + 12, 9, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function tick(now: number): void {
  if (state !== 'playing') return;
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  step(dt);
  draw();
  if (!firstFrameSent) {
    firstFrameSent = true;
    bridge.send({ type: 'sap:event', name: 'first-frame', data: { mode } });
  }
  if (state === 'playing') frame = requestAnimationFrame(tick);
}

function onHost(message: HostMessage): void {
  switch (message.type) {
    case 'sap:mode':
      start(message.mode);
      break;
    case 'sap:pause':
      if (state === 'playing') {
        stop();
        setState('paused');
      }
      break;
    case 'sap:resume':
      if (state === 'paused') {
        setState('playing');
        run();
      }
      break;
    case 'sap:restart':
      if (state !== 'loading') start(mode);
      break;
  }
}

// Taps: down and up close together in place and time. Passive, nothing prevented: a vertical swipe
// becomes a browser pan (pointercancel) and pops nothing.
let down: { id: number; x: number; y: number; at: number } | null = null;
canvas?.addEventListener('pointerdown', (e) => void (down = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp }), { passive: true });
canvas?.addEventListener(
  'pointerup',
  (e) => {
    const from = down;
    down = null;
    if (!from || from.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > TAP_SLOP_PX || e.timeStamp - from.at > TAP_MAX_MS) return;
    tap(e.timeStamp);
  },
  { passive: true },
);
canvas?.addEventListener('pointercancel', () => void (down = null), { passive: true });
window.addEventListener('resize', () => void (state !== 'playing' && draw()));
window.addEventListener('pagehide', () => stop(), { once: true });

bridge.on(onHost);
setState('ready');
draw();
bridge.send({ type: 'sap:ready', needsVerticalInput: false });
// Like the engine player page: `?mode=play|preview` starts at once (a page opened on its own, for development and tests).
const auto = query.get('mode');
if (auto === 'play' || auto === 'preview') start(auto);
