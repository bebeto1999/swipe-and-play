/**
 * Stack Tower: build the tallest tower you can, one tap at a time. A slab slides in over the top
 * of the tower, from the left, then from the right; tap to drop it. Whatever hangs over the edge is
 * sliced off and tumbles away, so the slabs get smaller unless you are precise. A perfect drop
 * snaps into place with a ripple, and three perfect drops in a row start to grow the slab back. The
 * colours shift with every layer, the camera rises with the tower and the slabs speed up. Miss the
 * tower completely and it is over: score, best, a medal (bronze 15, silver 30, gold 50).
 *
 * Built like the other examples: the tower group runs the "Stack builder" developer script, which
 * spawns slabs, slices and ripples from hidden templates; the backdrop rides on the camera; the
 * title, HUD, pause and results are screens; a rule saves the best score.
 */
import { newBehaviour, newProject, newScene, newScreen, newScript } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject } from '../../core/schema';
import { act, el, rule, when, type ScreenColors } from '../arcadekit';
import { ENDLESS_JS, HSL_JS, child, endlessPause, endlessResults, endlessVariables, group, hidden, hsl, menuScreen, pauseButton, prim, saveBestRule } from './kit';

export const STACK = {
  slabH: 0.45, start: 3.2, range: 3.9, perfect: 0.08, grow: 0.14,
  speed0: 2.4, speedUp: 0.055, speedCap: 60,
  hue0: 200, hueStep: 7,
  marks: [15, 30, 50],
};

export const STACK_SOURCE = `// Stack builder: slides a slab over the tower, drops it on a tap, slices off the overhang, keeps
// the perfect-drop combo, colours each layer, raises the camera and ends the run on a miss.
const S = ${JSON.stringify(STACK)};
${HSL_JS}${ENDLESS_JS}
function speedAt(n) { return S.speed0 + Math.min(n, S.speedCap) * S.speedUp; }
function colorAt(n) { return hsl(S.hue0 + n * S.hueStep, 0.62, 0.58); }
function skyAt(n) { return hsl(S.hue0 + n * S.hueStep + 40, 0.42, 0.8); }
function yOf(n) { return n * S.slabH + S.slabH / 2; }

function place(a, x, y, z, w, d) { if (!a) return; a.setPosition(x, y, z); a.setScale(w, S.slabH, d); }

/** A new slab slides in over the top one, along x on odd layers and along z on even ones. */
function newMover(st, game) {
  const top = st.slabs[st.slabs.length - 1];
  const n = st.slabs.length;
  const axis = n % 2 ? "x" : "z";
  const from = st.side = -st.side;                    // alternate sides
  const c = { axis, n, x: top.x, z: top.z, w: top.w, d: top.d, off: from * S.range, dir: -from, a: game.spawn("Slab", [top.x, yOf(n), top.z]) };
  if (c.a) { c.a.setColor(colorAt(n)); }
  st.cur = c;
  moveMover(st, 0);
}

function moveMover(st, dt) {
  const c = st.cur, top = st.slabs[st.slabs.length - 1];
  if (!c) return;
  c.off += c.dir * speedAt(st.score) * dt;
  if (c.off > S.range) { c.off = 2 * S.range - c.off; c.dir = -1; }
  if (c.off < -S.range) { c.off = -2 * S.range - c.off; c.dir = 1; }
  if (c.axis === "x") { c.x = top.x + c.off; c.z = top.z; } else { c.z = top.z + c.off; c.x = top.x; }
  place(c.a, c.x, yOf(c.n), c.z, c.w, c.d);
}

/** Drops the moving slab: perfect, sliced or missed. Returns "perfect" | "cut" | "miss". */
function drop(st, me, game) {
  const c = st.cur, top = st.slabs[st.slabs.length - 1];
  if (!c || st.over) return null;
  st.cur = null;
  const off = c.off, size = c.axis === "x" ? c.w : c.d;
  const y = yOf(c.n);
  if (Math.abs(off) <= S.perfect) {
    // Perfect: it snaps onto the slab below. From the third in a row the slab grows back a little.
    c.x = top.x; c.z = top.z;
    st.combo++;
    if (st.combo >= 3) { c.w = Math.min(S.start, c.w + S.grow); c.d = Math.min(S.start, c.d + S.grow); }
    place(c.a, c.x, y, c.z, c.w, c.d);
    st.slabs.push({ x: c.x, z: c.z, w: c.w, d: c.d, a: c.a });
    st.perfects++;
    landed(st, me, game, true);
    return "perfect";
  }
  const overlap = size - Math.abs(off);
  if (overlap <= 0) {
    // Missed the tower: the slab falls and the run is over.
    st.combo = 0;
    if (c.a) game.tween(c.a, { position: [c.x + Math.sign(off) * 2, y - 14, c.z], rotation: [60, 30, 40] }, 1.1, { ease: "in" });
    gameOver(st, me, game);
    return "miss";
  }
  st.combo = 0;
  const sgn = Math.sign(off);
  const centre = (c.axis === "x" ? top.x : top.z) + off / 2;
  const chunkC = centre + sgn * (overlap / 2 + Math.abs(off) / 2);
  if (c.axis === "x") { c.x = centre; c.w = overlap; } else { c.z = centre; c.d = overlap; }
  place(c.a, c.x, y, c.z, c.w, c.d);
  st.slabs.push({ x: c.x, z: c.z, w: c.w, d: c.d, a: c.a });
  // The overhang is sliced off and tumbles down.
  const cx = c.axis === "x" ? chunkC : c.x, cz = c.axis === "z" ? chunkC : c.z;
  const cw = c.axis === "x" ? Math.abs(off) : c.w, cd = c.axis === "z" ? Math.abs(off) : c.d;
  const chunk = game.spawn("Slice", [cx, y, cz]);
  if (chunk) {
    chunk.setScale(cw, S.slabH, cd); chunk.setColor(colorAt(c.n));
    game.tween(chunk, { position: [cx + (c.axis === "x" ? sgn * 1.5 : 0), y - 12, cz + (c.axis === "z" ? sgn * 1.5 : 0)], rotation: [c.axis === "z" ? sgn * 70 : 10, 20, c.axis === "x" ? -sgn * 70 : 10] }, 1.2, { ease: "in" });
    game.wait(1.3, () => chunk.destroy());
  }
  st.slices++;
  landed(st, me, game, false);
  return "cut";
}

function landed(st, me, game, perfect) {
  st.score = st.slabs.length - 1;
  game.set("score", st.score);
  const top = st.slabs[st.slabs.length - 1], y = yOf(st.slabs.length - 1);
  if (perfect) {
    game.sound("combo", 0.5 + Math.min(0.4, st.combo * 0.08));
    const r = game.spawn("Ripple", [top.x, y + S.slabH / 2 + 0.02, top.z]);
    if (r) { r.setScale(top.w + 0.2, 1, top.d + 0.2); st.ripples.push({ a: r, t: 0, w: top.w, d: top.d }); }
    game.popText(st.combo >= 2 ? "Perfect ×" + st.combo : "Perfect!", [top.x, y + 1.2, top.z], { color: "#FFFFFF", size: 0.7 });
    game.burst([top.x, y + 0.3, top.z], { color: "#FFFFFF", color2: colorAt(st.score + 2), count: 14 + st.combo * 4, speed: 2.5, shape: "star", gravity: 2 });
    if (st.combo >= 3) game.postPulse({ bloom: 0.5 }, 0.4);
    game.vibrate(15);
  } else {
    game.sound("place", 0.7);
    game.vibrate(8);
  }
  if (st.score % 10 === 0) { game.popText(st.score + "!", [top.x, y + 2, top.z], { color: "#FFF4C2", size: 1 }); game.sound("point", 0.6); }
  // Old slabs far below the camera stop drawing.
  const old = st.slabs[st.slabs.length - 22];
  if (old && old.a && old.a.visible) old.a.hide();
  if (st.sky) st.sky.setColor(skyAt(st.score));
  newMover(st, game);
}

// The feed's preview card plays itself: it drops near the centre, now and then a little off so slices fly.
function demoStep(st, me, game) {
  const c = st.cur;
  if (!c || st.over) return;
  if (st.botAim === null || st.botAim === undefined) {
    const off = 0.12 + Math.random() * Math.min(0.5, (c.axis === "x" ? c.w : c.d) * 0.25);
    st.botAim = Math.random() < 0.6 ? 0 : (Math.random() < 0.5 ? -off : off);
    st.botPrev = c.off;
  }
  // Drop as the slab passes the aim (or touches it).
  const crossed = (st.botPrev - st.botAim) * (c.off - st.botAim) <= 0;
  st.botPrev = c.off;
  if (crossed) { drop(st, me, game); st.botAim = null; }
}

function gameOver(st, me, game) {
  st.over = true;
  game.shake(0.3, 0.4); game.vibrate(120); game.sound("over", 0.8); game.flash("#FFFFFF", 0.15);
  const res = finishRun(game, st.score, S.marks, "The tower is done", st.perfects + " perfect drops · " + st.slices + " slices");
  if (res.isBest && st.score > 0) game.wait(0.5, () => { game.sound("cheer", 0.8); game.burst([0, yOf(st.slabs.length) + 1, 0], { color: "#FFD23C", color2: "#FFFFFF", count: 40, speed: 5, shape: "star" }); });
  // Pull the camera back so the whole tower shows.
  st.zoomOut = true;
  game.wait(1.2, () => game.showScreen("Results"));
}

behaviour("Stack builder", {
  settings: {},
  start(me, game) {
    const st = this;
    st.slabs = [{ x: 0, z: 0, w: S.start, d: S.start, a: game.find("Base slab") }];
    st.cur = null; st.over = false; st.score = 0; st.combo = 0; st.perfects = 0; st.slices = 0; st.side = 1;
    st.ripples = []; st.camY = 0; st.t = 0;
    st.cam = game.camera; st.sky = game.find("Backdrop");
    if (st.slabs[0].a) st.slabs[0].a.setColor(colorAt(0));
    if (st.sky) st.sky.setColor(skyAt(0));
    game.set("score", 0); game.set("playing", true); game.set("newBest", false);
    newMover(st, game);
  },
  update(me, game, dt) {
    const st = this;
    st.t += dt;
    if (!st.over) moveMover(st, dt);
    if (game.feed.mode === "preview") demoStep(st, me, game);
    // Ripples spread out and fade.
    for (const r of st.ripples) {
      r.t += dt;
      const k = Math.min(1, r.t / 0.45);
      if (r.a) { r.a.setScale(r.w + 0.2 + k * 1.1, 1, r.d + 0.2 + k * 1.1); r.a.setOpacity(1 - k); }
      if (k >= 1 && r.a) { r.a.destroy(); r.a = null; }
    }
    st.ripples = st.ripples.filter((r) => r.a);
    // The camera rises with the tower (and backs off to show it all at the end).
    const want = st.zoomOut ? Math.max(0, yOf(st.slabs.length) * 0.5 - 1) : Math.max(0, yOf(st.slabs.length) - 1.2);
    st.camY += (want - st.camY) * Math.min(1, dt * (st.zoomOut ? 1.5 : 4));
    if (st.cam) st.cam.setPosition(16, st.camY + 12.5, 16);
  },
  on: {
    pointerDown(me, game) { if (game.feed.mode !== "preview") drop(this, me, game); },
  },
});
`;

// ---------- the project ----------

const POST: PostSettings = { enabled: true, bloom: 0.25, bloomThreshold: 0.85, vignette: 0.35, saturation: 1.1, contrast: 1.05, brightness: 1.02, fringing: 0, sharpen: 0.1 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE27A', dim: '#E3ECF7', panel: 'rgba(24,32,58,0.82)', gold: '#FFD23C' };

/** An orthographic camera looking down at the tower from the corner, with the backdrop riding on it. */
function towerScene(name: string, camY: number, orthoHeight: number): { s: Scene; backdrop: SceneObject } {
  const s = newScene(name, '3d');
  s.post = { ...POST };
  s.look = 'studio';
  s.lookOverrides = { sky: '#B9D8F2', horizon: '#DCEBF7', ambient: '#C9CFDB', sun: '#FFF7E8', sunIntensity: 1.7, shadows: true, fog: false, exposure: 1.0, toneMapping: 'aces' };
  s.floorY = null;
  s.gravity = 0;
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [16, camY + 12.5, 16];
  cam.rotation = [-30, 45, 0];
  cam.camera = { fov: 50, ortho: true, orthoHeight, near: 0.1, far: 200, main: true, clearColor: '#B9D8F2' };
  cam.about = 'Looks down at the tower from a corner (orthographic). The Stack builder raises it with the tower.';
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.light = { type: 'directional', color: '#FFF7E8', intensity: 1.8, shadows: true };
  sun.rotation = [50, 35, 0];
  const backdrop = child(prim('Backdrop', 'plane', [0, 0, -80], [60, 1, 90], '#BFD9F0', { unlit: true, receive: false }), cam);
  backdrop.rotation = [90, 0, 0];
  backdrop.ignoreTaps = true;
  backdrop.about = 'A soft colour behind everything; it rides on the camera and the script shifts its colour as the tower grows.';
  s.objects.push(backdrop);
  return { s, backdrop };
}

export function stackTowerProject(): Project {
  const p = newProject('Stack Tower', '3d');
  p.example = 'stacktower';
  p.settings.ui = { theme: 'candy', primary: '#FF6FA8', accent: '#FFE27A', text: '#FFFFFF', panel: 'rgba(24,32,58,0.86)', font: 'rounded' };
  p.variables = [...endlessVariables()];

  const script = newScript('Stack builder', 'developer', STACK_SOURCE);
  script.steps = [
    'A slab slides in over the tower, from one side and then the other, a little faster every layer.',
    'Tap anywhere to drop it. The part hanging over the edge is sliced off and falls.',
    'A perfect drop snaps into place with a ripple; three in a row grow the slab back a bit.',
    'Every layer shifts colour and the camera rises with the tower.',
    'Miss the tower and the run ends: score, best and a medal (bronze 15, silver 30, gold 50).',
  ];
  p.scripts = [script];

  // ---- screens ----
  const hud = newScreen('Stack HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Best {best}', anchor: 'top', align: 'left', size: 'small', color: '#FFFFFF' }),
    el({ type: 'text', text: '{score}', anchor: 'top', align: 'center', size: 'huge', color: '#FFFFFF' }),
    pauseButton(),
    el({ type: 'text', text: 'Tap anywhere to drop the slab', anchor: 'bottom', color: '#FFFFFF', showWhen: { name: 'score', op: 'lt', value: 3 } }),
  ];
  const pause = endlessPause(COLORS, [el({ type: 'text', text: 'Height {score} · best {best}', anchor: 'center', color: COLORS.dim })]);
  const results = endlessResults(COLORS, 'slabs high');
  const menuHud = menuScreen({
    title: ['STACK', 'TOWER'], tagline: 'How high can you go?',
    how: ['Tap to drop each sliding slab', 'Overhangs get sliced off · perfect drops grow it back'],
    play: 'Play', playScene: 'Play', footer: 'Best {best}',
  }, COLORS);
  p.screens = [hud, pause, results, menuHud];

  // ---- play ----
  const { s: play } = towerScene('Play', 0, 8.4);
  play.about = 'The tower. The Tower object runs the Stack builder: it spawns slabs, slices and ripples from the hidden templates.';
  const base = prim('Base', 'box', [0, -4.0, 0], [STACK.start, 8, STACK.start], '#3B4A6B', { gloss: 0.3, shadows: true });
  base.about = 'The pillar the tower stands on.';
  const baseSlab = prim('Base slab', 'box', [0, STACK.slabH / 2, 0], [STACK.start, STACK.slabH, STACK.start], hsl(STACK.hue0, 0.62, 0.58), { gloss: 0.45, shadows: true });
  baseSlab.about = 'The first slab; the builder colours it.';
  const tower = group('Tower', [0, 0, 0], 'Runs the Stack builder script.');
  tower.behaviours = [newBehaviour('script', script.id, script.name, {})];
  const slab = hidden(prim('Slab', 'box', [0, 0, 0], [STACK.start, STACK.slabH, STACK.start], '#7FB5FF', { gloss: 0.45, shadows: true }), 'a slab of the tower (the builder sizes and colours each one).');
  const slice = hidden(prim('Slice', 'box', [0, 0, 0], [1, STACK.slabH, 1], '#7FB5FF', { gloss: 0.45, shadows: true }), 'an overhang sliced off a slab; it tumbles away.');
  const ripple = hidden(prim('Ripple', 'plane', [0, 0, 0], [3, 1, 3], '#FFFFFF', { unlit: true, receive: false }), 'the white flash that spreads out under a perfect drop.');
  play.objects.push(base, baseSlab, slab, slice, ripple, tower);
  play.hud = [hud.id];
  play.rules = [
    ...saveBestRule(),
    rule('Hello', 'juice', [when('sceneStart')], [act('playSound', { preset: 'whoosh', volume: 0.4 })]),
  ];

  // ---- menu: a finished tower turning slowly ----
  const { s: menu } = towerScene('Menu', 2.2, 7.2);
  menu.about = 'The title: a tower of colour slowly turning.';
  const showcase = group('Showcase tower', [0, 0, 0], 'A finished tower that turns slowly (Spin built-in).');
  showcase.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 18, axis: 'y' })];
  const shown: SceneObject[] = [child(prim('Showcase base', 'box', [0, -4, 0], [3.2, 8, 3.2], '#3B4A6B', { shadows: true }), showcase)];
  let w = 3.2, d = 3.2, x = 0, z = 0;
  for (let i = 0; i < 14; i++) {
    if (i > 0 && i % 3 === 0) { if (i % 2) { w -= 0.25; x += 0.12; } else { d -= 0.25; z -= 0.12; } }
    shown.push(child(prim(`Showcase slab ${i + 1}`, 'box', [x, i * STACK.slabH + STACK.slabH / 2, z], [w, STACK.slabH, d], hsl(STACK.hue0 + i * STACK.hueStep, 0.62, 0.58), { gloss: 0.45, shadows: true }), showcase));
  }
  const floater = prim('Floating slab', 'box', [0.6, 14 * STACK.slabH + 1.2, -0.2], [w, STACK.slabH, d], hsl(STACK.hue0 + 14 * STACK.hueStep, 0.62, 0.58), { gloss: 0.45, shadows: true });
  floater.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.25, speed: 1.2 })];
  floater.about = 'The next slab, hovering.';
  menu.objects.push(showcase, ...shown, floater);
  menu.hud = [menuHud.id];
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, play];
  p.start = menu.id;
  return p;
}
