/**
 * Fruit Drop: a 2D drop-and-merge game in portrait. A fruit hangs over a glass jar; drag to aim it
 * and let go to drop it. Fruits fall, roll and stack (the engine's circle pile keeps a tall heap of
 * very different sizes calm and stable); two of the same fruit that touch merge into the next one up
 * the chain, from a cherry to a watermelon (two watermelons pop for a big bonus). Merges in quick
 * succession build a combo. When the heap stays above the line at the top for a few seconds the jar
 * is full and the round ends. Endless, with a best score and a medal for the biggest fruit made.
 *
 * Built like the other examples: hidden fruit templates (a picture with a coloured disc behind it),
 * one developer script ("Fruit jar") for the core loop on top of game.circlePile, screens for the
 * HUD, pause and results, rules for saving the best.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import { act, el, flatScene, quad, rule, when, type ScreenColors } from '../arcadekit';
import { RNG_JS, disc, endlessPause, endlessResults, fitPicture, packImage, startScreen, template } from './common';

/** The chain, smallest first: library picture, disc colour, rim colour, radius (m). */
export const FRUITS = [
  { name: 'Cherry', art: 'fruit-cherries', color: '#F25C6E', rim: '#B3203A', r: 0.27 },
  { name: 'Strawberry', art: 'fruit-strawberry', color: '#FF8C9A', rim: '#D6344E', r: 0.36 },
  { name: 'Grapes', art: 'fruit-grapes', color: '#B48CF0', rim: '#6A3FB8', r: 0.47 },
  { name: 'Kiwi', art: 'fruit-kiwi', color: '#B7DB6A', rim: '#6E9A2A', r: 0.57 },
  { name: 'Lemon', art: 'fruit-lemon', color: '#FFE577', rim: '#D9A800', r: 0.7 },
  { name: 'Orange', art: 'fruit-orange', color: '#FFB65C', rim: '#E07400', r: 0.84 },
  { name: 'Apple', art: 'fruit-apple', color: '#FF9E8A', rim: '#C9302C', r: 0.98 },
  { name: 'Pear', art: 'fruit-pear', color: '#DDEB8C', rim: '#9AAE2E', r: 1.13 },
  { name: 'Pineapple', art: 'fruit-pineapple', color: '#FFD36B', rim: '#C98A00', r: 1.3 },
  { name: 'Melon slice', art: 'fruit-watermelon-half', color: '#FFB3B3', rim: '#3D9A4A', r: 1.48 },
  { name: 'Watermelon', art: 'fruit-watermelon', color: '#9BE07A', rim: '#2E7D32', r: 1.7 },
];
/** Points for making each fruit (index = level, 1-based); two watermelons popping give MELON_BONUS. */
export const POINTS = [0, 0, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66];
export const MELON_BONUS = 120;
/** The jar (inside), the danger line and where the fruit hangs before it drops. */
export const JAR = { left: -3.3, right: 3.3, floor: -6.85, line: 2.45, hold: 4.05 };
/** Seconds the heap may stay over the line before the jar is full. */
export const OVERFLOW = 2.6;
/** Seconds after a drop before the next fruit is ready. */
export const COOLDOWN = 0.42;
/** Spawn chances of the first five fruits. */
export const SPAWN_WEIGHTS = [0.3, 0.27, 0.2, 0.13, 0.1];

export const FRUIT_DROP_SOURCE = `// Fruit jar: drag to aim the hanging fruit, let go to drop it. Two of the same fruit that touch
// merge into the next one up the chain. The heap must not stay over the line at the top.
const FRUITS = ${JSON.stringify(FRUITS.map((f) => ({ name: f.name, color: f.color, rim: f.rim, r: f.r })))};
const POINTS = ${JSON.stringify(POINTS)};
const JAR = ${JSON.stringify(JAR)};
const OVERFLOW = ${OVERFLOW}, COOLDOWN = ${COOLDOWN}, MELON_BONUS = ${MELON_BONUS};
const WEIGHTS = ${JSON.stringify(SPAWN_WEIGHTS)};
const MAX = FRUITS.length;
${RNG_JS}
function rollLevel(st) {
  if (st.forced && st.forced.length) return st.forced.shift();
  // The first drops are small; bigger starters come in after a few merges.
  const cap = st.drops < 4 ? 3 : st.drops < 12 ? 4 : 5;
  let sum = 0; for (let i = 0; i < cap; i++) sum += WEIGHTS[i];
  let u = st.rnd() * sum;
  for (let i = 0; i < cap; i++) { u -= WEIGHTS[i]; if (u <= 0) return i + 1; }
  return 1;
}
function R(lvl) { return FRUITS[lvl - 1].r; }
function clampX(x, r) { return Math.max(JAR.left + r + 0.01, Math.min(JAR.right - r - 0.01, x)); }

function addFruit(st, game, lvl, x, y, opts) {
  const a = game.spawn("Fruit " + lvl, [x, y, 0]);
  const f = { lvl, a, born: st.t, landed: false, dead: false, r0: opts && opts.r0 ? opts.r0 : R(lvl), grow: opts && opts.r0 ? 0 : 1 };
  f.body = st.pile.add(x, y, f.r0, { vx: opts && opts.vx || 0, vy: opts && opts.vy || 0, data: f, mass: R(lvl) * R(lvl) });
  if (a && f.grow < 1) a.setScale(f.r0 / R(lvl));
  st.fruits.push(f);
  return f;
}
function removeFruit(st, f) {
  f.dead = true;
  st.pile.remove(f.body);
  if (f.a) f.a.destroy();
  const i = st.fruits.indexOf(f); if (i >= 0) st.fruits.splice(i, 1);
}

/** Where a fruit dropped at x would first meet the heap (top of the highest fruit under it). */
function heapTopAt(st, x, r) {
  let top = JAR.floor;
  for (const f of st.fruits) {
    const b = f.body, dx = Math.abs(b.x - x), reach = b.r + r;
    if (dx >= reach) continue;
    const y = b.y + Math.sqrt(reach * reach - dx * dx) - r;
    if (y > top) top = y;
  }
  return top;
}

function makeHeld(st, game) {
  const lvl = st.next;
  st.next = rollLevel(st);
  st.held = { lvl, a: game.spawn("Fruit " + lvl, [clampX(st.aim, R(lvl)), JAR.hold, 0.2]) };
  if (st.held.a) { st.held.a.setScale(0.2); game.tween(st.held.a, { scale: 1 }, 0.22, { ease: "back" }); }
  if (st.preview) st.preview.destroy();
  st.preview = game.spawn("Fruit " + st.next, [JAR.right - 0.75, JAR.hold + 1.45, 0.2]);
  if (st.preview) { const s = Math.min(1, 0.48 / R(st.next)); st.preview.setScale(s * 0.2); game.tween(st.preview, { scale: s }, 0.25, { ease: "back" }); }
  game.set("nextName", FRUITS[st.next - 1].name);
}

function drop(st, game) {
  const h = st.held;
  if (!h || st.over) return;
  st.held = null;
  const r = R(h.lvl), x = clampX(st.aim, r);
  if (h.a) h.a.destroy();
  addFruit(st, game, h.lvl, x, JAR.hold, { vy: -3 });
  st.drops++; st.cool = COOLDOWN;
  game.sound("whoosh", 0.35);
  game.vibrate(8);
}

function merge(st, game, A, B) {
  const L = A.lvl, a = A.body, b = B.body;
  const x = (a.x * a.mass + b.x * b.mass) / (a.mass + b.mass), y = Math.min(a.y, b.y) + Math.abs(a.y - b.y) * 0.35;
  const c = FRUITS[L - 1];
  removeFruit(st, A); removeFruit(st, B);
  // Combo: merges close together.
  st.combo = st.t - st.lastMerge < 0.9 ? st.combo + 1 : 1;
  st.lastMerge = st.t;
  let pts;
  if (L < MAX) {
    const f = addFruit(st, game, L + 1, x, y, { r0: R(L) });
    pts = POINTS[L + 1];
    if (L + 1 > st.biggest) {
      st.biggest = L + 1;
      game.set("biggest", FRUITS[L].name);
      if (L + 1 >= 6) { game.popText("New: " + FRUITS[L].name + "!", [x, y + R(L + 1) + 0.6, 1], { color: "#B0286A", size: 0.55 }); game.sound("cheer", 0.5); }
    }
    game.burst([x, y, 0.5], { color: c.color, color2: FRUITS[L].color, count: 10 + L * 3, speed: 2 + L * 0.35, shape: L >= 5 ? "star" : "dot" });
    if (f.a) f.a.flash("#FFFFFF", 0.14);
    game.sound(L >= 6 ? "combo" : "pop", Math.min(1, 0.45 + L * 0.06));
    if (L >= 7) { game.shake(0.05 + L * 0.015, 0.25); game.postPulse({ bloom: 0.5 + L * 0.06 }, 0.4); }
  } else {
    pts = MELON_BONUS;
    game.burst([x, y, 0.5], { color: "#9BE07A", color2: "#FF6B6B", count: 90, speed: 7, shape: "star" });
    game.flash("#FFFFFF", 0.3); game.shake(0.3, 0.45); game.vibrate(80);
    game.sound("cheer", 0.9);
    game.popText("Melon party!", [x, y + 1.2, 1], { color: "#1F7A3A", size: 0.8, life: 1.4 });
  }
  if (st.combo >= 2) {
    const bonus = Math.round(pts * 0.25 * (st.combo - 1));
    pts += bonus;
    game.popText("Combo x" + st.combo, [x, y + 0.9, 1], { color: "#B0286A", size: 0.5 + Math.min(0.3, st.combo * 0.05) });
    if (st.combo >= 3) game.sound("combo", 0.6);
  }
  st.score += pts;
  game.set("score", st.score);
  game.popText("+" + pts, [x, y, 1], { color: "#7A3412", size: 0.46 });
  game.vibrate(Math.min(40, 6 + L * 3));
}

// The feed's preview card plays itself: drop on a twin near the top of the heap, else on the lowest spot.
function demoStep(st, game, dt) {
  if (!st.held) { st.botX = null; return; }
  const r = R(st.held.lvl);
  if (st.botX === null || st.botX === undefined) {
    let twin = null;
    for (const f of st.fruits) if (!f.dead && f.lvl === st.held.lvl && (!twin || f.body.y > twin.body.y)) twin = f;
    if (twin) st.botX = twin.body.x;
    else {
      let low = Infinity;
      for (let i = 0; i <= 8; i++) {
        const x = JAR.left + r + ((JAR.right - JAR.left - 2 * r) * i) / 8, top = heapTopAt(st, x, r) + st.rnd() * 0.4;
        if (top < low) { low = top; st.botX = x; }
      }
    }
    st.botX = clampX(st.botX + (st.rnd() - 0.5) * 0.3, r);
    st.botWait = 0.5 + st.rnd() * 0.4;
  }
  st.aim += (st.botX - st.aim) * Math.min(1, dt * 7);
  st.botWait -= dt;
  if (st.botWait <= 0) { drop(st, game); st.botX = null; }
}

function finish(st, game) {
  if (st.over) return;
  st.over = true;
  if (st.held && st.held.a) st.held.a.destroy();
  st.held = null;
  const best = Math.max(Number(game.get("best") || 0), st.score);
  const isBest = st.score > Number(game.get("best") || 0) && st.score > 0;
  game.set("best", best);
  const bf = Math.max(Number(game.get("bestFruit") || 0), st.biggest);
  game.set("bestFruit", bf);
  const stars = st.biggest >= 11 ? 3 : st.biggest >= 9 ? 2 : st.biggest >= 6 ? 1 : 0;
  game.set("medal", stars);
  game.set("resultTitle", "Jar full!");
  game.set("resultStars", ["☆☆☆", "★☆☆", "★★☆", "★★★"][stars]);
  game.set("resultLine1", "Score " + st.score + (isBest ? "  · new best!" : ""));
  game.set("resultLine2", "Biggest fruit: " + FRUITS[Math.max(1, st.biggest) - 1].name + "   ·   Best " + best);
  game.sound("over", 0.8);
  game.shake(0.25, 0.4);
  game.flash("#FF6B6B", 0.2);
  // The fruits pop one by one, top first.
  const list = st.fruits.slice().sort((p, q) => q.body.y - p.body.y);
  list.forEach((f, i) => game.wait(0.5 + i * 0.05, () => {
    if (f.dead) return;
    game.burst([f.body.x, f.body.y, 0.5], { color: FRUITS[f.lvl - 1].color, color2: "#FFFFFF", count: 10, speed: 2.5 });
    if (i % 3 === 0) game.sound("pop", 0.3);
    removeFruit(st, f);
  }));
  // In a game feed the Results screen is the feed's end of the run (settings.feed.results).
  game.wait(0.9 + list.length * 0.05, () => game.showScreen("Results"));
}

behaviour("Fruit jar", {
  settings: { seed: 0 },
  start(me, game) {
    const st = this;
    st.rnd = makeRng(st.seed);
    st.pile = game.circlePile({ left: JAR.left, right: JAR.right, floor: JAR.floor, gravity: 22, friction: 0.3, bounce: 0.12 });
    st.fruits = []; st.t = 0; st.score = 0; st.drops = 0; st.cool = 0.6; st.aim = 0; st.over = false;
    st.combo = 0; st.lastMerge = -9; st.biggest = 1; st.danger = 0; st.warned = false; st.held = null; st.preview = null;
    st.next = rollLevel(st);
    game.set("score", 0); game.set("biggest", FRUITS[0].name); game.set("danger", false);
    st.line = game.find("Danger line");
    st.guide = game.find("Aim guide");
    game.wait(0.4, () => game.popText("Drag to aim · let go to drop", [0, JAR.hold - 1.4, 1], { color: "#6B3A17", size: 0.46, life: 2.2 }));
    // Hooks for tests.
    st.core = { addFruit: (lvl, x, y) => addFruit(st, game, lvl, x, y), heapTopAt: (x, r) => heapTopAt(st, x, r), drop: () => drop(st, game) };
  },
  update(me, game, dt) {
    const st = this;
    st.t += dt;
    const pairs = st.pile.step(dt);
    // Merges: same fruit touching (each fruit merges once per frame).
    if (!st.over) for (const [p, q] of pairs) {
      const A = p.data, B = q.data;
      if (!A || !B || A.dead || B.dead || A.lvl !== B.lvl) continue;
      merge(st, game, A, B);
    }
    for (const f of st.fruits) {
      const b = f.body;
      if (f.grow < 1) { f.grow = Math.min(1, f.grow + dt / 0.16); b.r = f.r0 + (R(f.lvl) - f.r0) * f.grow; if (f.a) f.a.setScale(b.r / R(f.lvl)); }
      if (f.a) { f.a.setPosition(b.x, b.y, 0); f.a.setRotation(0, 0, b.angle); }
      if (!f.landed && b.supported) { f.landed = true; if (st.t - f.born > 0.15) game.sound("place", 0.18 + Math.min(0.3, f.lvl * 0.03)); }
    }
    if (st.over) return;
    if (game.feed.mode === "preview") demoStep(st, game, dt);
    // The fruit in hand glides after the finger; the guide shows where it will land.
    if (st.held && st.held.a) {
      const r = R(st.held.lvl), x = clampX(st.aim, r), p = st.held.a.position;
      st.held.a.setPosition(p[0] + (x - p[0]) * Math.min(1, dt * 18), JAR.hold, 0.2);
      if (st.guide) {
        const top = heapTopAt(st, x, r), len = Math.max(0.1, JAR.hold - top);
        st.guide.setPosition(p[0], top + len / 2, -0.05); st.guide.setScale(1, len, 1); st.guide.show();
      }
    } else if (st.guide) st.guide.hide();
    if (!st.held) { st.cool -= dt; if (st.cool <= 0) makeHeld(st, game); }
    // Over the line for too long: the jar is full.
    let over = false;
    for (const f of st.fruits) if (st.t - f.born > 1.1 && f.body.y + f.body.r > JAR.line) { over = true; break; }
    st.danger = over ? st.danger + dt : Math.max(0, st.danger - dt * 2);
    game.set("danger", st.danger > 0);
    if (st.line) st.line.setColor(st.danger > 0 ? (Math.sin(st.t * 14) > 0 ? "#FF3B3B" : "#FFFFFF") : "#F0823C");
    if (st.danger > 0.4 && !st.warned) { st.warned = true; game.popText("Too full!", [0, JAR.line + 0.6, 1], { color: "#FF3B3B", size: 0.55 }); game.sound("fail", 0.5); game.vibrate(30); }
    if (st.danger === 0) st.warned = false;
    if (st.danger >= OVERFLOW) finish(st, game);
  },
  on: {
    pointerDown(me, game, p) { if (game.feed.mode !== "preview" && p && p.world) this.aim = p.world[0]; },
    pointerMove(me, game, p) { if (game.feed.mode !== "preview" && p && p.world) this.aim = p.world[0]; },
    // A cancelled release is a vertical swipe the feed took (to the next game): no drop.
    pointerUp(me, game, p) { if (game.feed.mode === "preview" || (p && p.cancelled)) return; if (p && p.world) this.aim = p.world[0]; drop(this, game); },
  },
});
`;

// ---------- the project ----------

const C = { bg: '#FFE9CF', wall: '#FFD9AE', dots: '#FFCF99', table: '#B9784A', tableTop: '#D3925D', glass: '#FFFFFF', line: '#F0823C', ink: '#6B3A17' };
const POST: PostSettings = { enabled: true, bloom: 0.2, bloomThreshold: 0.85, vignette: 0.22, saturation: 1.12, contrast: 1.04, brightness: 1.02, fringing: 0, sharpen: 0.15 };
const ORTHO = 8.4;
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE066', dim: '#FFE9CF', panel: 'rgba(122,62,28,0.86)', gold: '#FFD23C' };

/** A fruit template: the picture, a coloured disc behind it and a darker rim (all turn together when it rolls). */
function fruitTemplate(i: number, art: ReturnType<typeof packImage>): SceneObject[] {
  const f = FRUITS[i];
  const pic = template(fitPicture(`Fruit ${i + 1}`, art, [0, 0, 0], f.r * 1.55), `Template: ${f.name.toLowerCase()} (fruit ${i + 1} of ${FRUITS.length}). The Fruit jar script copies it.`);
  const fill = disc(`Fruit ${i + 1} disc`, [0, 0, -0.03], f.r * 2 - 0.08, f.color, { parent: pic.id });
  const rim = disc(`Fruit ${i + 1} rim`, [0, 0, -0.06], f.r * 2, f.rim, { parent: pic.id });
  const shine = disc(`Fruit ${i + 1} shine`, [-f.r * 0.42, f.r * 0.42, -0.02], f.r * 0.42, '#FFFFFF', { parent: pic.id, opacity: 0.45 });
  return [pic, fill, rim, shine];
}

/** The glass jar: back pane, two walls, a floor lip and the danger line. */
function jar(): SceneObject[] {
  const w = JAR.right - JAR.left, h = JAR.line + 0.9 - JAR.floor, cy = (JAR.line + 0.9 + JAR.floor) / 2;
  return [
    quad('Jar back', [0, cy, -0.4], w, h, '#FFF7EC', { about: 'The inside of the glass jar.' }),
    quad('Jar left wall', [JAR.left - 0.12, cy, 0.3], 0.24, h + 0.2, '#E8F4FF', { about: 'The left wall of the jar.' }),
    quad('Jar right wall', [JAR.right + 0.12, cy, 0.3], 0.24, h + 0.2, '#E8F4FF', { about: 'The right wall of the jar.' }),
    quad('Jar left shine', [JAR.left + 0.25, cy + 0.6, -0.35], 0.16, h - 2, '#FFFFFF', {}),
    quad('Jar bottom', [0, JAR.floor - 0.14, 0.3], w + 0.48, 0.28, '#E8F4FF', { about: 'The bottom of the jar.' }),
    quad('Jar lip left', [JAR.left - 0.12, JAR.line + 1.0, 0.31], 0.5, 0.22, '#CFE6FA', {}),
    quad('Jar lip right', [JAR.right + 0.12, JAR.line + 1.0, 0.31], 0.5, 0.22, '#CFE6FA', {}),
    quad('Danger line', [0, JAR.line, 0.25], w, 0.07, C.line, { about: 'The line: if the heap stays above it for a few seconds, the jar is full. It blinks red while the heap is too high.' }),
  ];
}

export function fruitDropProject(): Project {
  const p = newProject('Fruit Drop', '2d');
  p.example = 'fruitdrop';
  p.settings.ui = { theme: 'candy', primary: '#FF7A45', accent: '#FFE066', text: '#FFFFFF', panel: 'rgba(122,62,28,0.9)', radius: 20 };
  const arts = FRUITS.map((f) => packImage(f.art));
  p.assets = arts.map((a) => a.asset);
  p.variables = [
    newVariable('score', 0), newVariable('best', 0, true), newVariable('bestFruit', 0, true), newVariable('biggest', 'Cherry'),
    newVariable('nextName', ''), newVariable('danger', false), newVariable('medal', 0),
    newVariable('resultTitle', ''), newVariable('resultStars', ''), newVariable('resultLine1', ''), newVariable('resultLine2', ''),
  ];

  const script = newScript('Fruit jar', 'developer', FRUIT_DROP_SOURCE);
  script.steps = [
    'A fruit hangs over the jar; the next one waits in the bubble on the right. Drag to aim, let go to drop.',
    'The fruits fall, roll and stack in a circle pile (game.circlePile): a stable heap even with big and small fruits.',
    'Two of the same fruit that touch merge into the next one up the chain (cherry → … → watermelon); two watermelons pop for a bonus. Quick merges build a combo.',
    'If the heap stays above the line for a few seconds the jar is full: the round ends, the best score is saved and the biggest fruit gives the medal.',
  ];
  script.settings = [{ key: 'seed', label: 'Random seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 }];
  p.scripts = [script];

  // ---- screens ----
  const hud = newScreen('Jar HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Score {score}', anchor: 'top', align: 'left', size: 'big', color: '#FFFFFF' }),
    // The feed shows the best score itself.
    el({ type: 'text', text: 'Best {best}', anchor: 'top', align: 'left', size: 'small', color: '#FFE066', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
    // Under the score, so a long score and the next fruit both have room.
    el({ type: 'text', text: 'Top: {biggest}', anchor: 'top', align: 'left', size: 'small', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
  ];
  const pause = endlessPause(COLORS, [el({ type: 'text', text: 'Score {score} · best {best}', anchor: 'center', color: '#FFE9CF' })]);
  const results = endlessResults(COLORS);
  const menuScreen = startScreen({
    title: 'FRUIT DROP', tagline: 'Drop, roll, merge!', c: COLORS,
    howTo: ['Drag to aim the fruit, let go to drop it', 'Two of the same fruit merge into a bigger one', 'Keep the pile under the line: make a watermelon!'],
    play: { label: 'Play', scene: 'Play' }, best: 'Best {best}',
  });
  p.screens = [hud, pause, results, menuScreen];

  // ---- play ----
  const play = flatScene('Play', C.bg, ORTHO, POST);
  play.about = 'The jar on a kitchen table. The Fruit jar script drops, stacks and merges the fruits (hidden templates Fruit 1-11).';
  play.hud = [hud.id];
  const decor: SceneObject[] = [
    quad('Wallpaper', [0, 0, -3], 12, 18, C.wall, { ignoreTaps: true }),
    quad('Table', [0, -7.9, -1], 12, 1.9, C.table, { ignoreTaps: true, about: 'The kitchen table the jar stands on.' }),
    quad('Table top', [0, -7.02, -0.9], 12, 0.22, C.tableTop, { ignoreTaps: true }),
  ];
  for (let i = 0; i < 14; i++) decor.push(quad(`Wall dot ${i + 1}`, [-3.6 + (i % 5) * 1.8 + (Math.floor(i / 5) % 2) * 0.9, 7.6 - Math.floor(i / 5) * 2.6, -2.9], 0.34, 0.34, C.dots, { rot: 45, ignoreTaps: true }));
  // The chain: every fruit in order on the table edge, so you know what comes next.
  const chain: SceneObject[] = [];
  FRUITS.forEach((f, i) => {
    const x = -3.4 + i * 0.68;
    chain.push(fitPicture(`Chain ${i + 1}`, arts[i], [x, -7.85, -0.5], 0.5, { ignoreTaps: true }));
    if (i < FRUITS.length - 1) chain.push(quad(`Chain arrow ${i + 1}`, [x + 0.34, -7.85, -0.55], 0.1, 0.1, '#FFE0B8', { rot: 45, ignoreTaps: true }));
  });
  const nextBubble = disc('Next bubble', [JAR.right - 0.75, JAR.hold + 1.45, -0.1], 1.25, '#FFFFFF', { opacity: 0.85, ignoreTaps: true, about: 'Shows the next fruit.' });
  const nextLabel = newObject('text', 'Next label', [JAR.right - 2.05, JAR.hold + 1.45, 0.1]);
  nextLabel.text = { text: 'Next', size: 0.5, color: C.ink, align: 'center' };
  const guide = quad('Aim guide', [0, 0, -0.05], 0.05, 1, '#EBD3B8', { ignoreTaps: true, about: 'A thin line under the hanging fruit down to where it will land.' });
  const templates = FRUITS.flatMap((_, i) => fruitTemplate(i, arts[i]));
  const ctrl = newObject('group', 'Jar', [0, 0, 0]);
  ctrl.about = 'Runs the game: the Fruit jar script.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { seed: 0 })];
  play.objects.push(...decor, ...chain, ...jar(), nextBubble, nextLabel, guide, ...templates, ctrl);
  play.rules = [
    rule('Save the best', 'score', [when('varChanged', { name: 'best' })], [act('save')], 'A new best score (and the biggest fruit) is saved on the device.'),
    rule('Too full', 'score', [when('varChanged', { name: 'danger' }), when('varCompare', { name: 'danger', op: 'eq', value: true })], [act('postPulse', { vignette: 0.5, saturation: -0.2, seconds: 0.6 })], 'The edges darken while the heap is over the line.'),
  ];

  // ---- menu: a big watermelon over a jar of fruit, a few fruits bobbing ----
  const menu = flatScene('Menu', C.bg, ORTHO, POST);
  menu.about = 'The title: fruits bobbing over a jar.';
  menu.hud = [menuScreen.id];
  const mdecor: SceneObject[] = [quad('Wallpaper', [0, 0, -3], 12, 18, C.wall, { ignoreTaps: true }), quad('Table', [0, -7.9, -1], 12, 1.9, C.table, { ignoreTaps: true }), quad('Table top', [0, -7.02, -0.9], 12, 0.22, C.tableTop, { ignoreTaps: true })];
  const showcase: Array<[number, number, number]> = [[10, 0.2, 1.1], [8, -2.3, -1.5], [6, 2.4, -1.4], [4, -2.6, 3.3], [2, 2.6, 3.5], [0, 0.1, -1.9], [3, 0.4, 4.4]];
  showcase.forEach(([i, x, y], k) => {
    const f = FRUITS[i];
    const pic = fitPicture(`Menu fruit ${k + 1}`, arts[i], [x, y, 0.1 + k * 0.01], f.r * 1.55, { ignoreTaps: true });
    pic.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.18, speed: 0.6 + k * 0.08 })];
    mdecor.push(pic, disc(`Menu fruit ${k + 1} disc`, [0, 0, -0.03], f.r * 2 - 0.08, f.color, { parent: pic.id }), disc(`Menu fruit ${k + 1} rim`, [0, 0, -0.06], f.r * 2, f.rim, { parent: pic.id }));
  });
  menu.objects.push(...mdecor);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, play];
  p.start = menu.id;
  return p;
}
