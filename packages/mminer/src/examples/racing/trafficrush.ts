/**
 * Traffic Rush: an endless highway at ever higher speed. Drag left and right anywhere on the screen
 * (or hold the arrow keys) to weave through the traffic. Pass a car close for a bonus (close passes in
 * a row build a combo); hit one and the run is over. One-way: four lanes all going your way. Two-way:
 * the left lanes come at you, and driving on the wrong side scores double. The camera can sit behind
 * the car or on its bonnet.
 *
 * Built the way a studio user would: the player's car and the traffic are library car models (hidden
 * templates for the traffic), the road slabs, lane dashes, verges, lamp posts and trees are spawned once
 * and recycled ahead by the "Traffic Rush" developer script; the menu picks the mode; HUD, pause and
 * results are screens; a rule saves the best scores.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { Asset, PostSettings, Project, SceneObject } from '../../core/schema';
import { act, el, rule, when, type ScreenColors } from '../arcadekit';
import { SAVE_JS, endlessPause, endlessResults, endlessVariables, saveTickRule } from './endless';
import { libModel, libSize, prim, roadScene } from './scene3d';

export const TRAFFIC_MODELS = ['veh-car-blue-3d', 'veh-taxi-3d', 'veh-police-3d', 'veh-car-red-3d', 'veh-truck-3d', 'veh-bus-3d'];
export const PLAYER_MODEL = 'veh-race-car-3d';
/** Lanes (centre x, m), lane width, speeds (m/s) and the score for medals. */
export const RUSH = {
  lanes: [-4.8, -1.6, 1.6, 4.8], lane: 3.2, v0: 22, vmax: 45, ramp: 100,
  same: 12, oncoming: 15, close: 1.6, gap: [22, 10], gapRamp: 300, medals: [1500, 4000, 8000],
};

export const RUSH_SOURCE = `// Traffic Rush: drives the car down an endless highway (forward = -z), steers it with the finger,
// spawns traffic ahead in the lanes (oncoming on the left in two-way mode), pays close passes and
// ends the run on a crash. The road, verges, lamp posts and trees are recycled ahead of the car.
const R = ${JSON.stringify(RUSH)};
const MODELS = ${JSON.stringify(TRAFFIC_MODELS.map((id, i) => ({ name: 'Traffic ' + (i + 1), size: libSize(id), heavy: /truck|bus/.test(id) })))};
const ME = ${JSON.stringify({ size: libSize(PLAYER_MODEL) })};
const TILE = 40, TILES = 7, HALF = 8;
${SAVE_JS}

behaviour("Traffic Rush", {
  settings: { mode: "" },
  start(me, game) {
    const st = this;
    st.two = String(st.mode || game.get("mode") || "one") === "two";
    st.bestKey = st.two ? "bestTwo" : "bestOne";
    st.best = Number(game.get(st.bestKey) || 0);
    st.s = 0; st.x = R.lanes[2]; st.tx = st.x; st.vx = 0; st.v = R.v0 * 0.6; st.dist = 0;
    st.score = 0; st.bonus = 0; st.combo = 0; st.comboT = 0; st.passes = 0; st.wrongT = 0;
    st.cars = []; st.spawnAt = 25; st.closing = 0; st.spawnNo = 0; st.over = false; st.crashT = 0; st.t = 0;
    st.drag = null; st.bestShown = st.best <= 0;
    st.player = game.find("Player car");
    st.cam = game.camera;
    // The road: slabs, lane lines, verges, lamp posts and trees, spawned once and moved ahead.
    st.tiles = [];
    for (let i = 0; i < TILES; i++) {
      const t = { s: i * TILE - TILE, art: [] };
      const put = (name, x, y, sx, sy, sz) => { const o = game.spawn(name, [x, y, 0]); if (o) { o.setScale(sx, sy, sz); t.art.push({ o, x, y }); } };
      put("Road", 0, -0.2, 2 * HALF - 1.6, 0.4, TILE + 0.05);
      put("Verge", -HALF - 6, -0.25, 12, 0.4, TILE + 0.05); put("Verge", HALF + 6, -0.25, 12, 0.4, TILE + 0.05);
      put("Edge line", -6.35, 0.012, 0.18, 0.02, TILE); put("Edge line", 6.35, 0.012, 0.18, 0.02, TILE);
      if (st.two) { put("Centre line", -0.14, 0.012, 0.14, 0.02, TILE); put("Centre line", 0.14, 0.012, 0.14, 0.02, TILE); }
      for (const lx of st.two ? [-3.2, 3.2] : [-3.2, 0, 3.2]) for (let k = 0; k < 4; k++) {
        const o = game.spawn("Lane dash", [lx, 0.012, 0]);
        if (o) { o.setScale(0.16, 0.02, 4); t.art.push({ o, x: lx, y: 0.012, dz: -TILE / 2 + 5 + k * 10 }); }
      }
      const lamp = game.spawn("Lamp", [i % 2 ? -7.6 : 7.6, 0, 0]);
      if (lamp) { lamp.setRotation(0, i % 2 ? 90 : -90, 0); t.art.push({ o: lamp, x: i % 2 ? -7.6 : 7.6, y: 0, dz: 0 }); }
      for (let k = 0; k < 2; k++) {
        const side = (i + k) % 2 ? 1 : -1, tx = side * (10 + game.random(0, 6));
        const tree = game.spawn("Roadside tree", [tx, -0.05, 0]);
        if (tree) { const sc = 0.8 + game.random(0, 0.6); tree.setScale(sc, sc, sc); t.art.push({ o: tree, x: tx, y: -0.05, dz: -TILE / 2 + game.random(0, TILE) }); }
      }
      placeTile(t);
      st.tiles.push(t);
    }
    game.set("score", 0); game.set("speedText", ""); game.set("comboText", ""); game.set("modeName", st.two ? "Two-way" : "One-way");
    game.set("bestText", st.best > 0 ? "Best " + st.best : "");
    game.set("won", false); game.set("newBest", false); game.set("hint", true);
    if (game.get("camView") !== "hood") game.set("camView", "chase");
    game.sound("whistle", 0.4);
    draw(st, game, 0);
  },
  update(me, game, dt) { tick(this, game, dt); },
  on: {
    pointerDown(me, game, p) { if (game.feed.mode !== "preview") this.drag = { px: p.x, x: this.tx }; },
    pointerMove(me, game, p) { if (this.drag) { const sc = game.screen || { width: 390 }; this.tx = this.drag.x + (p.x - this.drag.px) / sc.width * 15; } },
    pointerUp(me, game, p) { this.drag = null; },
  },
});

// The feed's preview card drives itself: it keeps to the lane whose next car is furthest ahead, moving
// one lane at a time and only into a lane that is clear alongside.
function demoSteer(st) {
  const ahead = (i) => { let d = 999; for (const c of st.cars) if (c.lane === i && c.s > st.s - 7) d = Math.min(d, c.s - st.s); return d; };
  const cur = laneOf(st.x);
  let best = cur, bestD = ahead(cur);
  for (let i = Math.max(0, cur - 1); i <= Math.min(R.lanes.length - 1, cur + 1); i++) {
    const d = ahead(i);
    if (i !== cur && d > 12 && d - 10 > bestD) { best = i; bestD = d - 10; }
  }
  st.tx = R.lanes[best];
}

function placeTile(t) { for (const a of t.art) a.o.setPosition(a.x, a.y, -(t.s + TILE / 2 + (a.dz || 0))); }
function laneOf(x) { let best = 0; R.lanes.forEach((l, i) => { if (Math.abs(l - x) < Math.abs(R.lanes[best] - x)) best = i; }); return best; }
function oncomingLane(st, i) { return st.two && R.lanes[i] < 0; }

/** A car in a lane ahead of the player, unless the lane is busy there. */
function spawnCar(st, game) {
  const n = st.spawnNo++;
  // Every third car takes the player's lane, so nobody can sit still.
  let lane = n % 3 === 2 ? laneOf(st.x) : Math.floor(game.random(0, R.lanes.length));
  const s = st.s + 115;
  const busy = (i) => st.cars.some((c) => c.lane === i && Math.abs(c.s - s) < 22);
  if (busy(lane)) { const free = [0, 1, 2, 3].filter((i) => !busy(i)); if (!free.length) return; lane = game.pick(free); }
  // Never wall the road off: keep two lanes clear around the spawn point (the traffic in a direction all
  // moves at one speed, so a gap stays a gap).
  const blocked = [0, 1, 2, 3].filter((i) => i !== lane && st.cars.some((c) => c.lane === i && Math.abs(c.s - s) < 16));
  if (blocked.length >= 2) return;
  const m = game.pick(MODELS.filter((x) => !x.heavy || game.chance(0.35)));
  const on = oncomingLane(st, lane);
  const v = on ? -R.oncoming : R.same;
  const o = game.spawn(m.name, [R.lanes[lane], 0, -s]);
  if (o) o.setRotation(0, on ? 0 : 180, 0);
  st.cars.push({ o, lane, x: R.lanes[lane], s, v, w: m.size[0], l: m.size[2], on, passed: false, side: 1 });
}

function crash(st, game, c) {
  if (st.over) return;
  st.over = true; st.crashT = 0;
  const at = [st.x, 0.8, -st.s];
  game.shake(0.7, 0.6); game.flash("#FF3B30", 0.2); game.vibrate(160);
  game.sound("smash", 1); game.wait(0.2, () => game.sound("fail", 0.7));
  game.burst(at, { color: "#FFB020", color2: "#FFFFFF", count: 60, speed: 9, shape: "star" });
  game.burst(at, { color: "#4A4A4A", color2: "#9A9A9A", count: 30, speed: 3 });
  if (c) { c.v = 0; c.spin = 260; }
  const score = Math.floor(st.score);
  const better = score > st.best;
  if (better) game.set(st.bestKey, score);
  saveNow(game);
  const medal = score >= R.medals[2] ? 3 : score >= R.medals[1] ? 2 : score >= R.medals[0] ? 1 : 0;
  game.set("won", medal > 0); game.set("newBest", better && score > 0);
  game.set("resultTitle", "Crashed!");
  game.set("resultStars", (st.two ? "Two-way · " : "One-way · ") + medalLine(medal));
  game.set("resultLine1", score + " points · " + Math.floor(st.dist) + " m · " + st.passes + " close passes");
  const next = R.medals.find((m) => m > score);
  game.set("resultLine2", "Best " + Math.max(score, st.best) + (next ? " · next medal at " + next : ""));
  game.wait(1.3, () => game.showScreen("Results"));
}

function tick(st, game, dt) {
  st.t += dt;
  if (!st.over) {
    if (game.feed.mode === "preview") demoSteer(st);
    // Keys steer too.
    const k = game.input && game.input.keys;
    if (k && k.has) { if (k.has("ArrowLeft") || k.has("a")) st.tx -= 12 * dt; if (k.has("ArrowRight") || k.has("d")) st.tx += 12 * dt; }
    st.tx = Math.max(-6.2, Math.min(6.2, st.tx));
    const want = Math.max(-16, Math.min(16, (st.tx - st.x) * 10));
    st.vx += (want - st.vx) * Math.min(1, dt * 12);
    st.x = Math.max(-6.2, Math.min(6.2, st.x + st.vx * dt));
    const vt = Math.min(R.vmax, R.v0 + st.dist / R.ramp);
    st.v += (vt - st.v) * Math.min(1, dt * 0.8);
    st.s += st.v * dt; st.dist += st.v * dt;
    if (st.t > 3.5) game.set("hint", false);
    // Wrong side of a two-way road: double points.
    const wrong = st.two && st.x < -0.5;
    st.score += st.v * dt * (wrong ? 2 : 1);
    if (wrong) { st.wrongT += dt; if (st.wrongT > 0 && st.wrongT - dt <= 0) game.popText("WRONG WAY ×2", [st.x, 2.2, -st.s - 6], { color: "#FF8A3C", size: 0.8 }); } else st.wrongT = 0;
    // Traffic.
    // A car every so many metres of road closing on the traffic: closer together the further you go.
    st.closing += dt * Math.max(4, st.v - 11);
    if (st.closing >= st.spawnAt) {
      spawnCar(st, game);
      const gap = Math.max(R.gap[1], R.gap[0] - st.dist / R.gapRamp);
      st.spawnAt = st.closing + gap * (0.7 + game.random(0, 0.6));
    }
  } else st.crashT += dt;
  for (const c of st.cars) {
    // Keep a gap to the car ahead in the same lane.
    if (!c.on && !st.over) for (const o of st.cars) if (o !== c && o.lane === c.lane && !o.on && o.s > c.s && o.s - c.s < 12) c.v = Math.min(c.v, o.v);
    c.s += c.v * dt;
    if (c.spin) { c.spinA = (c.spinA || 0) + c.spin * dt; c.spin *= Math.max(0, 1 - dt * 1.5); }
  }
  if (!st.over) {
    for (const c of st.cars) {
      const dx = Math.abs(c.x - st.x), ds = Math.abs(c.s - st.s);
      if (dx < (c.w + ME.size[0]) / 2 * 0.9 && ds < (c.l + ME.size[2]) / 2 * 0.92) { crash(st, game, c); break; }
      // Passing: the moment it goes by.
      const rel = c.s - st.s;
      if (!c.passed && rel < 0) {
        c.passed = true;
        const clear = dx - (c.w + ME.size[0]) / 2;
        if (clear < R.close) {
          st.combo = st.comboT > 0 ? Math.min(5, st.combo + 1) : 1; st.comboT = 2.5; st.passes++;
          const pts = 100 * st.combo * (c.on ? 2 : 1);
          st.score += pts;
          game.popText((st.combo > 1 ? "CLOSE ×" + st.combo : "CLOSE!") + " +" + pts, [st.x, 2.4, -st.s - 4], { color: c.on ? "#FF8A3C" : "#7CFF6B", size: 0.9 });
          game.sound(st.combo > 2 ? "combo" : "whoosh", 0.7); game.vibrate(15);
          game.burst([(st.x + c.x) / 2, 0.8, -st.s], { color: "#FFFFFF", color2: "#9BE7FF", count: 12, speed: 3, shape: "star" });
        } else game.sound("whoosh", 0.2);
      }
    }
    st.comboT -= dt;
    if (st.comboT <= 0 && st.combo) { st.combo = 0; }
    game.set("comboText", st.combo > 1 ? "COMBO ×" + st.combo : "");
    if (!st.bestShown && st.score > st.best) { st.bestShown = true; game.popText("NEW BEST!", [st.x, 3, -st.s - 8], { color: "#FFD23C", size: 1.1 }); game.sound("cheer", 0.6); }
    game.set("score", Math.floor(st.score));
    game.set("speedText", Math.round(st.v * 3.6) + " km/h");
  }
  // Recycle: cars behind, road tiles behind.
  st.cars = st.cars.filter((c) => { if (c.s < st.s - 20 || c.s > st.s + 200) { if (c.o) c.o.destroy(); return false; } return true; });
  for (const t of st.tiles) if (t.s + TILE < st.s - 12) { t.s += TILES * TILE; placeTile(t); }
  draw(st, game, dt);
}

function draw(st, game, dt) {
  const lean = Math.max(-10, Math.min(10, -st.vx * 1.2));
  if (st.player) {
    st.player.setPosition(st.x, 0, -st.s);
    st.player.setRotation(0, 180 - st.vx * 1.4 + (st.over ? st.crashT * 300 : 0), lean * 0.4);
  }
  for (const c of st.cars) if (c.o) { c.o.setPosition(c.x, 0, -c.s); c.o.setRotation(0, (c.on ? 0 : 180) + (c.spinA || 0), 0); }
  if (!st.cam) return;
  const hood = game.get("camView") === "hood";
  if (st.player) { if (hood && !st.over) st.player.hide(); else st.player.show(); }
  const shake = st.over ? 0 : Math.sin(st.t * 40) * 0.02 * st.v / R.vmax;
  if (hood && !st.over) {
    st.cam.setPosition(st.x, 1.15 + shake, -st.s - 0.6);
    st.cam.faceTowards([st.x + st.vx * 0.3, 0.9, -st.s - 25]);
  } else {
    const back = 7.5 + st.v * 0.05;
    st.cam.setPosition(st.x * 0.85, 3.4 + shake, -st.s + back);
    st.cam.faceTowards([st.x * 0.9, 0.6, -st.s - 12]);
  }
}
`;

const LOOK = { sky: '#7FC6F2', horizon: '#F4E6C8', fog: true, fogColor: '#E9E2D0', fogStart: 45, fogEnd: 135, ambient: '#A7B4C6', sun: '#FFF1D6', sunIntensity: 1.7, shadows: true, exposure: 1.05 };
const POST: PostSettings = { enabled: true, bloom: 0.18, bloomThreshold: 0.85, vignette: 0.2, saturation: 1.1, contrast: 1.05, brightness: 1.0, fringing: 0, sharpen: 0.15 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#E2E8F0', panel: 'rgba(24,28,38,0.88)', gold: '#FFD23C' };

function templates(assets: Asset[]): SceneObject[] {
  const T = (o: SceneObject, about: string) => { o.visible = false; o.position = [0, -200, 0]; o.about = `Template: ${about}`; return o; };
  return [
    T(prim('Road', 'box', [0, 0, 0], [1, 1, 1], '#4A4F5C', { shadows: false }), 'a stretch of tarmac (recycled ahead of the car).'),
    T(prim('Verge', 'box', [0, 0, 0], [1, 1, 1], '#6DB35A', { shadows: false }), 'grass beside the road.'),
    T(prim('Lane dash', 'box', [0, 0, 0], [1, 1, 1], '#F4F1E6'), 'a white lane dash.'),
    T(prim('Edge line', 'box', [0, 0, 0], [1, 1, 1], '#F4F1E6'), 'the solid line at the road edge.'),
    T(prim('Centre line', 'box', [0, 0, 0], [1, 1, 1], '#FFC21A'), 'the double yellow line of a two-way road.'),
    T(libModel(assets, 'city-lamp-post-3d', 'Lamp', [0, 0, 0], { height: 5.2 }), 'a lamp post beside the road.'),
    T(libModel(assets, 'tree', 'Roadside tree', [0, 0, 0], { height: 4.2 }), 'a tree beside the road.'),
    ...TRAFFIC_MODELS.map((id, i) => T(libModel(assets, id, `Traffic ${i + 1}`, [0, 0, 0]), 'a car in the traffic (a library model).')),
  ];
}

export function trafficRushProject(): Project {
  const p = newProject('Traffic Rush', '3d');
  p.example = 'trafficrush';
  p.settings.ui = { theme: 'arcade', primary: '#FF8A1F', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(24,28,38,0.9)' };
  const assets: Asset[] = [];
  p.variables = [
    ...endlessVariables(),
    newVariable('bestOne', 0, true), newVariable('bestTwo', 0, true), newVariable('mode', 'one', true), newVariable('camView', 'chase', true),
    newVariable('score', 0), newVariable('speedText', ''), newVariable('comboText', ''), newVariable('modeName', ''), newVariable('bestText', ''), newVariable('hint', true),
  ];

  const script = newScript('Traffic Rush', 'developer', RUSH_SOURCE);
  script.steps = [
    'Drive down an endless four-lane highway, faster and faster; drag left and right (or the arrow keys) to change lanes.',
    'Traffic appears ahead in the lanes (in two-way mode the left lanes come towards you), more and more of it.',
    'Pass a car close for a bonus, several in a row for a combo; on the wrong side of a two-way road points count double.',
    'Hit a car and the run is over: keep the best score for the mode.',
  ];
  script.settings = [{ key: 'mode', label: 'Mode ("one" or "two"; empty = the one picked in the menu)', value: '' }];
  p.scripts = [script];

  // ---- screens ----
  const hud = newScreen('Rush HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{modeName}', anchor: 'top', align: 'left', size: 'small', color: '#FFFFFF' }),
    el({ type: 'text', text: '{score}', anchor: 'top', align: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '{bestText}', anchor: 'top', align: 'center', size: 'small', color: '#FFE9A8' }),
    el({ type: 'text', text: '{comboText}', anchor: 'top', align: 'center', size: 'big', color: '#7CFF6B' }),
    el({ type: 'text', text: 'Drag left and right to change lanes · pass close for points!', anchor: 'bottom', size: 'normal', color: '#FFFFFF', showWhen: { name: 'hint', op: 'eq', value: true } }),
    el({ type: 'text', text: '{speedText}', anchor: 'bottom', align: 'left', size: 'big', color: '#FFFFFF' }),
    el({ type: 'button', text: '👁 Bonnet', anchor: 'bottom', align: 'right', style: 'ghost', size: 'small', showWhen: { name: 'camView', op: 'ne', value: 'hood' }, actions: [act('setVar', { name: 'camView', value: 'hood' }), act('playSound', { preset: 'click' })] }),
    el({ type: 'button', text: '👁 Chase', anchor: 'bottom', align: 'right', style: 'ghost', size: 'small', showWhen: { name: 'camView', op: 'eq', value: 'hood' }, actions: [act('setVar', { name: 'camView', value: 'chase' }), act('playSound', { preset: 'click' })] }),
  ];
  const pause = endlessPause(COLORS, { scene: 'Menu', label: 'Menu' }, [el({ type: 'text', text: '{modeName} · {bestText}', anchor: 'center', color: '#E2E8F0' })]);
  const results = endlessResults(COLORS, { scene: 'Menu', label: 'Menu' });
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'TRAFFIC RUSH', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Weave. Pass close. Don’t touch.', anchor: 'top', color: '#FFE9A8' }),
    el({ type: 'text', text: 'Drag left and right to change lanes. Close passes score, a crash ends the run.', anchor: 'bottom', size: 'small', color: '#FFFFFF' }),
    el({ type: 'button', text: 'One-way · best {bestOne}', anchor: 'bottom', size: 'big', actions: [act('setVar', { name: 'mode', value: 'one' }), act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Play' })] }),
    el({ type: 'button', text: 'Two-way · best {bestTwo}', anchor: 'bottom', size: 'big', actions: [act('setVar', { name: 'mode', value: 'two' }), act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Play' })] }),
  ];
  p.screens = [hud, pause, results, menuScreen];

  // ---- play ----
  const play = roadScene('Play', LOOK, POST, { pos: [1.4, 3.4, 7.5], fov: 62, far: 220 });
  play.about = 'The highway. The Traffic Rush script drives the car, recycles the road and runs the traffic.';
  const runner = newObject('group', 'Highway', [0, 0, 0]);
  runner.about = 'Runs the drive: the Traffic Rush script.';
  runner.behaviours = [newBehaviour('script', script.id, script.name, { mode: '' })];
  const car = libModel(assets, PLAYER_MODEL, 'Player car', [1.6, 0, 0], { yaw: 180, about: 'Your car (a library race car): the Traffic Rush script steers it.' });
  play.objects.push(...templates(assets), car, runner);
  play.hud = [hud.id];
  play.rules = [saveTickRule()];

  // ---- menu: the race car on the highway with traffic around it ----
  const menu = roadScene('Menu', LOOK, POST, { pos: [5.5, 3.2, 6.5], fov: 55, far: 160 });
  menu.about = 'The title: your car on the highway at dusk-ish light, traffic around it.';
  const mcam = menu.objects.find((o) => o.kind === 'camera')!;
  mcam.rotation = [-14, 32, 0];
  const deco: SceneObject[] = [
    prim('Menu road', 'box', [0, -0.2, -20], [12.8, 0.4, 80], '#4A4F5C'),
    prim('Menu verge left', 'box', [-14, -0.25, -20], [16, 0.4, 80], '#6DB35A'), prim('Menu verge right', 'box', [14, -0.25, -20], [16, 0.4, 80], '#6DB35A'),
  ];
  for (let k = 0; k < 8; k++) for (const lx of [-3.2, 0, 3.2]) deco.push(prim(`Menu dash ${lx}/${k}`, 'box', [lx, 0.012, 10 - k * 10], [0.16, 0.02, 4], '#F4F1E6'));
  const hero = libModel(assets, PLAYER_MODEL, 'Title car', [1.6, 0, 0], { yaw: 180 });
  hero.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.03, speed: 6 })];
  const traffic = [
    libModel(assets, 'veh-taxi-3d', 'Title taxi', [-1.6, 0, -9], { yaw: 180 }),
    libModel(assets, 'veh-truck-3d', 'Title truck', [4.8, 0, -16], { yaw: 180 }),
    libModel(assets, 'veh-car-blue-3d', 'Title blue car', [-4.8, 0, -26], { yaw: 180 }),
    libModel(assets, 'city-lamp-post-3d', 'Title lamp', [7.6, 0, -6], { height: 5.2, yaw: -90 }),
    libModel(assets, 'tree', 'Title tree', [11, 0, -14], { height: 4.6 }),
    libModel(assets, 'tree', 'Title tree 2', [-11, 0, -8], { height: 4 }),
  ];
  menu.objects.push(...deco, hero, ...traffic);
  menu.hud = [menuScreen.id];
  menu.rules = [
    saveTickRule(),
    rule('Exhaust', 'menu', [when('every', { seconds: 0.4 })], [act('burst', { at: 'Title car', color: '#D9D9D9', color2: '#FFFFFF', count: 4, speed: 0.8, lift: 0 })]),
  ];

  p.assets = assets;
  p.scenes = [menu, play];
  p.start = menu.id;
  return p;
}
