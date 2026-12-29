/**
 * Car Jam: a 3D parking-lot puzzle in portrait. A packed car park seen from above at an angle; every
 * car faces one way. Tap a car: if nothing stands in front of it, it drives straight out of its bay
 * onto the ring road and round to the exit; if something is in the way it lurches forward, bumps
 * into it and rolls back (a bump costs stars). Empty the lot before the clock runs out.
 *
 * Ten lots of growing size (4 × 5 with four cars up to 7 × 10 with two dozen cars, buses, lorries
 * and traffic cones). Every lot is generated so it can be cleared: each car is parked with a clear
 * way out past the cars parked before it, so taking them in the reverse order always works, and the
 * generator keeps the layout whose cars are stacked deepest. Stars: no bumps, at most two, cleared.
 *
 * Built from library car models (hidden templates the script copies), a level select, the Car park
 * developer script and the HUD / pause / results screens.
 */
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { Asset, PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad, resultsScreen, rule,
  saveProgressRule, when, type ScreenColors,
} from '../arcadekit';
import { ART, libraryArt } from '../library-art';
import { makeRng, packModel, shape } from './common';

/** One cell of the lot, metres. Cars take two cells, buses and lorries three. */
export const CELL = 1.6;
/** Distance from the lot's edge to the middle of the ring road. */
export const ROAD_OFF = 1.6;
/** Directions: x step, z step, yaw (yaw 0 faces +z, towards the camera). */
export const DIRS: Array<[number, number, number]> = [[1, 0, 90], [-1, 0, -90], [0, 1, 0], [0, -1, 180]];
export const SHORT_CARS = ['Red car', 'Blue car', 'Taxi', 'Police car', 'Race car'];
export const LONG_CARS = ['Lorry', 'Bus'];

export interface JamCar { c: number; r: number; d: number; len: number; m: string }
export interface JamLevel { name: string; cols: number; rows: number; time: number; cars: JamCar[]; cones: Array<[number, number]>; depth: number }
interface JamSpec { name: string; cols: number; rows: number; cars: number; long: number; cones: number; time: number; seed: number }

const SPECS: JamSpec[] = [
  { name: 'First spaces', cols: 4, rows: 5, cars: 4, long: 0, cones: 0, time: 60, seed: 11 },
  { name: 'Corner shop', cols: 4, rows: 6, cars: 6, long: 0, cones: 0, time: 70, seed: 23 },
  { name: 'Bus stop', cols: 5, rows: 6, cars: 8, long: 1, cones: 0, time: 80, seed: 37 },
  { name: 'Cones out', cols: 5, rows: 7, cars: 10, long: 1, cones: 1, time: 90, seed: 41 },
  { name: 'Market day', cols: 6, rows: 7, cars: 12, long: 1, cones: 2, time: 100, seed: 53 },
  { name: 'Stadium', cols: 6, rows: 8, cars: 14, long: 2, cones: 2, time: 110, seed: 67 },
  { name: 'Mall rush', cols: 6, rows: 9, cars: 16, long: 2, cones: 3, time: 120, seed: 71 },
  { name: 'Station', cols: 7, rows: 9, cars: 18, long: 3, cones: 3, time: 135, seed: 89 },
  { name: 'Airport', cols: 7, rows: 10, cars: 20, long: 3, cones: 4, time: 150, seed: 97 },
  { name: 'Gridlock', cols: 7, rows: 10, cars: 23, long: 4, cones: 3, time: 165, seed: 103 },
];

export function carCells(car: { c: number; r: number; d: number; len: number }): Array<[number, number]> {
  const [dx, dz] = DIRS[car.d];
  return Array.from({ length: car.len }, (_, k) => [car.c + dx * k, car.r + dz * k] as [number, number]);
}

/** The cells in front of a car up to the lot's edge. */
export function pathCells(car: JamCar, cols: number, rows: number): Array<[number, number]> {
  const [dx, dz] = DIRS[car.d];
  const out: Array<[number, number]> = [];
  let c = car.c + dx * car.len, r = car.r + dz * car.len;
  while (c >= 0 && r >= 0 && c < cols && r < rows) { out.push([c, r]); c += dx; r += dz; }
  return out;
}

/** Which cars could drive out right now, in removal rounds (each round: every car free at that moment). Empty if stuck. */
export function clearRounds(L: { cols: number; rows: number; cars: JamCar[]; cones: Array<[number, number]> }): number[][] | null {
  const left = new Set(L.cars.map((_, i) => i));
  const rounds: number[][] = [];
  while (left.size) {
    const occ = new Map<string, number>();
    for (const i of left) for (const [c, r] of carCells(L.cars[i])) occ.set(`${c},${r}`, i);
    for (const [c, r] of L.cones) occ.set(`${c},${r}`, -1);
    const free = [...left].filter((i) => pathCells(L.cars[i], L.cols, L.rows).every(([c, r]) => !occ.has(`${c},${r}`)));
    if (!free.length) return null;
    rounds.push(free);
    for (const i of free) left.delete(i);
  }
  return rounds;
}

/**
 * Parks cars one at a time, each with a clear way out past the cars and cones already there (so the
 * reverse order clears the lot); of several tries keeps the fullest lot whose cars are stacked deepest.
 */
export function buildJam(spec: JamSpec): JamLevel {
  const rnd = makeRng(spec.seed);
  let best: JamLevel | null = null, bestScore = -1;
  for (let attempt = 0; attempt < 60; attempt++) {
    const occ = new Map<string, number>();
    const cones: Array<[number, number]> = [];
    while (cones.length < spec.cones) {
      const c = 1 + Math.floor(rnd() * (spec.cols - 2)), r = 1 + Math.floor(rnd() * (spec.rows - 2));
      if (occ.has(`${c},${r}`)) continue;
      occ.set(`${c},${r}`, -1); cones.push([c, r]);
    }
    const cars: JamCar[] = [];
    let longs = 0;
    for (let tries = 0; tries < 3000 && cars.length < spec.cars; tries++) {
      const len = longs < spec.long ? 3 : 2;
      const car: JamCar = { c: Math.floor(rnd() * spec.cols), r: Math.floor(rnd() * spec.rows), d: Math.floor(rnd() * 4), len, m: '' };
      const cells = carCells(car);
      if (!cells.every(([c, r]) => c >= 0 && r >= 0 && c < spec.cols && r < spec.rows && !occ.has(`${c},${r}`))) continue;
      if (!pathCells(car, spec.cols, spec.rows).every(([c, r]) => !occ.has(`${c},${r}`))) continue;
      car.m = len === 3 ? LONG_CARS[Math.floor(rnd() * LONG_CARS.length)] : SHORT_CARS[Math.floor(rnd() * SHORT_CARS.length)];
      cells.forEach(([c, r]) => occ.set(`${c},${r}`, cars.length));
      cars.push(car);
      if (len === 3) longs++;
    }
    const L: JamLevel = { name: spec.name, cols: spec.cols, rows: spec.rows, time: spec.time, cars, cones, depth: 0 };
    const rounds = clearRounds(L);
    if (!rounds) continue;
    L.depth = rounds.length;
    const blockedAtStart = cars.length - rounds[0].length;
    const score = cars.length * 1000 + L.depth * 20 + blockedAtStart * 3;
    if (score > bestScore) { best = L; bestScore = score; }
  }
  return best!;
}

export const JAM_LEVELS: JamLevel[] = SPECS.map(buildJam);

export const CAR_JAM_SOURCE = `// Car park: tap a car to drive it out. Clear way ahead: it leaves along the ring road to the exit.
// Something in the way: it bumps into it and rolls back (a bump costs stars). Empty the lot in time.
const LEVELS = ${JSON.stringify(JAM_LEVELS.map(({ name, cols, rows, time, cars, cones }) => ({ name, cols, rows, time, cars, cones })))};
const CELL = ${CELL}, ROAD_OFF = ${ROAD_OFF};
const DIRS = ${JSON.stringify(DIRS)};
${PROGRESS_JS}
const deg = (r) => r * 180 / Math.PI;
function cellX(st, c) { return (c - (st.L.cols - 1) / 2) * CELL; }
function cellZ(st, r) { return (r - (st.L.rows - 1) / 2) * CELL; }
function cells(car) { const d = DIRS[car.d]; const out = []; for (let k = 0; k < car.len; k++) out.push([car.c + d[0] * k, car.r + d[1] * k]); return out; }
function centre(st, car) { const d = DIRS[car.d], k = (car.len - 1) / 2; return [cellX(st, car.c + d[0] * k), cellZ(st, car.r + d[1] * k)]; }
function key(c, r) { return c + "," + r; }

/** What a car meets driving straight ahead: { free: empty cells before it, hit: a car, a cone (-1) or null }. */
function lookAhead(st, car) {
  const d = DIRS[car.d];
  let c = car.c + d[0] * car.len, r = car.r + d[1] * car.len, free = 0;
  while (c >= 0 && r >= 0 && c < st.L.cols && r < st.L.rows) {
    const o = st.occ.get(key(c, r));
    if (o !== undefined) return { free, hit: o === -1 ? -1 : o, at: [c, r] };
    free++; c += d[0]; r += d[1];
  }
  return { free, hit: null, at: null };
}

// ---------- the lot ----------
function spawnBox(st, game, name, x, z, w, d, y) {
  const a = game.spawn(name, [x, y || 0, z]);
  if (a) { a.setScale(w, a.scale ? a.scale[1] : 0.05, d); st.decor.push(a); }
  return a;
}
function buildLot(st, game) {
  const L = st.L, W = L.cols * CELL, D = L.rows * CELL;
  st.RX = W / 2 + ROAD_OFF; st.RZ = D / 2 + ROAD_OFF;
  spawnBox(st, game, "Asphalt", 0, 0, W + 0.5, D + 0.5, -0.025);
  // The ring road around the lot and the exit road going north.
  const RW = 2.4;
  spawnBox(st, game, "Road", 0, -st.RZ, 2 * st.RX + RW, RW, -0.04);
  spawnBox(st, game, "Road", 0, st.RZ, 2 * st.RX + RW, RW, -0.04);
  spawnBox(st, game, "Road", -st.RX, 0, RW, 2 * st.RZ + RW, -0.034);
  spawnBox(st, game, "Road", st.RX, 0, RW, 2 * st.RZ + RW, -0.034);
  spawnBox(st, game, "Road", 0, -st.RZ - 20, RW, 40, -0.046);
  // Bay lines along the grid.
  for (let c = 1; c < L.cols; c++) spawnBox(st, game, "Bay line", (c - L.cols / 2) * CELL, 0, 0.07, D, 0.0);
  for (let r = 1; r < L.rows; r++) spawnBox(st, game, "Bay line", 0, (r - L.rows / 2) * CELL, W, 0.07, 0.001);
  // The kerb around the lot.
  spawnBox(st, game, "Kerb", 0, -D / 2 - 0.3, W + 0.8, 0.16, 0.06);
  spawnBox(st, game, "Kerb", 0, D / 2 + 0.3, W + 0.8, 0.16, 0.06);
  spawnBox(st, game, "Kerb", -W / 2 - 0.3, 0, 0.16, D + 0.8, 0.06);
  spawnBox(st, game, "Kerb", W / 2 + 0.3, 0, 0.16, D + 0.8, 0.06);
  const gate = game.spawn("Exit gate", [0, 0, -st.RZ - 2.2]);
  if (gate) st.decor.push(gate);
  st.gate = gate;
  for (const [c, r] of L.cones) {
    const cone = game.spawn("Cone", [cellX(st, c), 0, cellZ(st, r)]);
    if (cone) st.decor.push(cone);
    st.occ.set(key(c, r), -1);
    st.coneActors.set(key(c, r), cone);
  }
}
function parkCars(st, game) {
  st.cars = st.L.cars.map((d, i) => {
    const car = { i, c: d.c, r: d.r, d: d.d, len: d.len, m: d.m, state: "parked", a: null, pos: null, yaw: DIRS[d.d][2], t: 0, wp: [], speed: 0, bump: 0 };
    const [x, z] = centre(st, car);
    car.pos = [x, 0, z];
    car.a = game.spawn(d.m, [x, 0, z]);
    if (car.a) car.a.yaw = car.yaw;
    for (const [c, r] of cells(car)) st.occ.set(key(c, r), i);
    if (car.a) st.byActor.set(car.a, car);
    return car;
  });
}

// ---------- driving out ----------
/** The way round the ring road to the exit (north middle), the shorter way round. */
function routeOut(st, car) {
  const d = DIRS[car.d], [x0, z0] = centre(st, car);
  const RX = st.RX, RZ = st.RZ;
  // Straight out onto the ring road.
  const j = d[0] > 0 ? [RX, z0] : d[0] < 0 ? [-RX, z0] : d[1] > 0 ? [x0, RZ] : [x0, -RZ];
  const ring = [[0, -RZ], [RX, -RZ], [RX, RZ], [-RX, RZ], [-RX, -RZ], [0, -RZ]];
  // Where on the ring the car joins: the segment and the distance along the loop.
  let seg = 0, s = 0, total = 0;
  const lens = [];
  for (let k = 0; k < ring.length - 1; k++) lens.push(Math.hypot(ring[k + 1][0] - ring[k][0], ring[k + 1][1] - ring[k][1]));
  let best = 1e9;
  for (let k = 0, acc = 0; k < ring.length - 1; acc += lens[k], k++) {
    const a = ring[k], b = ring[k + 1];
    const t = Math.max(0, Math.min(1, ((j[0] - a[0]) * (b[0] - a[0]) + (j[1] - a[1]) * (b[1] - a[1])) / (lens[k] * lens[k])));
    const px = a[0] + (b[0] - a[0]) * t, pz = a[1] + (b[1] - a[1]) * t, dd = Math.hypot(px - j[0], pz - j[1]);
    if (dd < best) { best = dd; seg = k; s = acc + t * lens[k]; }
  }
  for (const l of lens) total += l;
  const wp = [j];
  if (total - s < s) { for (let k = seg + 1; k < ring.length; k++) wp.push(ring[k]); }
  else { for (let k = seg; k >= 0; k--) wp.push(ring[k]); }
  wp.push([0, -RZ - 4], [0, -RZ - 34]);
  // Drop points that repeat (joining right at a corner).
  return wp.filter((p, i) => i === 0 || Math.hypot(p[0] - wp[i - 1][0], p[1] - wp[i - 1][1]) > 0.01);
}

function driveOut(st, game, car) {
  for (const [c, r] of cells(car)) st.occ.delete(key(c, r));
  car.state = "leaving"; car.wp = routeOut(st, car); car.speed = 3;
  st.left--;
  game.set("carsLeft", st.left);
  if (!st.view && feedMode(game)) game.set("carsOut", st.L.cars.length - st.left);
  // Quick taps in a row: a flow combo.
  st.combo = st.clock - st.lastOut < 1.4 ? st.combo + 1 : 1;
  st.lastOut = st.clock;
  game.sound(st.combo > 1 ? "combo" : "whoosh", 0.5);
  game.vibrate(10);
  const [x, z] = centre(st, car);
  game.burst([x, 0.3, z], { color: "#D9DEE6", color2: "#FFFFFF", count: 10, speed: 1.5, gravity: -1, life: 0.6 });
  if (st.combo > 1) game.popText("Flow x" + st.combo, [x, 2.2, z], { color: "#FFE066", size: 0.7 });
  if (car.a && car.a.flash) car.a.flash("#FFFFFF", 0.1);
  if (st.left === 0) st.doneAt = st.clock;
}

function bump(st, game, car, ahead) {
  car.state = "bump"; car.t = 0;
  car.bump = ahead.free * CELL + 0.2;
  st.bumps++;
  game.set("bumps", st.bumps);
  game.set("starsNow", starsFor(st.bumps));
  game.sound("hit", 0.6); game.vibrate(25);
  const d = DIRS[car.d];
  const [x, z] = centre(st, car);
  const hx = x + d[0] * (car.len * CELL / 2 + car.bump), hz = z + d[1] * (car.len * CELL / 2 + car.bump);
  game.wait(Math.max(0.05, car.bump / 14), () => {
    game.shake(0.12, 0.2);
    game.burst([hx, 0.6, hz], { color: "#FFD166", color2: "#FFFFFF", count: 14, speed: 3, shape: "star" });
    game.popText(ahead.hit === -1 ? "Cone!" : "Honk!", [hx, 2, hz], { color: "#FFFFFF", size: 0.6 });
    const other = ahead.hit === -1 ? st.coneActors.get(key(ahead.at[0], ahead.at[1])) : st.cars[ahead.hit] && st.cars[ahead.hit].a;
    if (other) {
      if (other.flash) other.flash("#FF6B6B", 0.18);
      const p = other.position;
      game.tween(other, { position: [p[0] + d[0] * 0.12, p[1] + 0.12, p[2] + d[1] * 0.12] }, 0.08, { then: () => game.tween(other, { position: p }, 0.15, { ease: "out" }) });
    }
  });
}

function starsFor(bumps) { return bumps === 0 ? "★★★" : bumps <= 2 ? "★★☆" : "★☆☆"; }

function tapCar(st, game, car) {
  if (!car || st.over || car.state !== "parked") return "none";
  const ahead = lookAhead(st, car);
  if (ahead.hit === null) { driveOut(st, game, car); return "out"; }
  bump(st, game, car, ahead);
  return "bump";
}

function moveCars(st, game, dt) {
  for (const car of st.cars) {
    if (car.state === "bump") {
      // Forward fast to the blocker, then roll back to the bay.
      car.t += dt;
      const go = car.bump / 14, back = car.bump / 4 + 0.1;
      const k = car.t < go ? car.t / go : Math.max(0, 1 - (car.t - go) / back);
      const d = DIRS[car.d], [x, z] = centre(st, car);
      const off = car.bump * (car.t < go ? k * k : k);
      if (car.a) car.a.setPosition(x + d[0] * off, 0, z + d[1] * off);
      if (car.t >= go + back) { car.state = "parked"; if (car.a) car.a.setPosition(x, 0, z); }
    } else if (car.state === "leaving") {
      car.speed = Math.min(18, car.speed + 32 * dt);
      let step = car.speed * dt;
      while (step > 0 && car.wp.length) {
        const [tx, tz] = car.wp[0];
        const dx = tx - car.pos[0], dz = tz - car.pos[2], dist = Math.hypot(dx, dz);
        const want = deg(Math.atan2(dx, dz));
        let diff = ((want - car.yaw) % 360 + 540) % 360 - 180;
        car.yaw += Math.max(-720 * dt, Math.min(720 * dt, diff));
        if (dist <= step) { car.pos = [tx, 0, tz]; step -= dist; car.wp.shift(); }
        else { car.pos = [car.pos[0] + dx / dist * step, 0, car.pos[2] + dz / dist * step]; step = 0; }
      }
      if (car.a) { car.a.setPosition(car.pos[0], 0, car.pos[2]); car.a.yaw = car.yaw; }
      if (!car.passedGate && car.pos[2] < -st.RZ - 2.2) {
        car.passedGate = true;
        game.sound("coin", 0.35);
        if (st.gate && st.gate.flash) st.gate.flash("#7CFF8A", 0.15);
      }
      if (!car.wp.length) { car.state = "gone"; if (car.a) car.a.destroy(); }
    }
  }
}

// ---------- the camera ----------
function fitCamera(st, game) {
  const cam = game.camera;
  if (!cam) return;
  const pitch = st.view ? 50 : 58, dist = 40;
  const zc = st.view ? -1.5 : 0.6;
  const rad = pitch * Math.PI / 180;
  cam.setPosition(0, Math.sin(rad) * dist, zc + Math.cos(rad) * dist);
  cam.setRotation(-pitch, 0, 0);
  const width = 2 * (st.RX + 1.6);
  if (game.fitWidth) game.fitWidth(width * (st.view ? 1.0 : 1.12), dist);
}

function finish(st, game, won) {
  if (st.over) return;
  st.over = true;
  const n = st.levelNo, used = Math.round(st.clock);
  const stars = won ? (st.bumps === 0 ? 3 : st.bumps <= 2 ? 2 : 1) : 0;
  game.set("won", won);
  game.set("resultStars", starLine(stars));
  if (won) {
    const better = recordLevel(game, n, stars, used, Math.floor(used / 60) + ":" + String(used % 60).padStart(2, "0"), true);
    game.set("resultTitle", stars === 3 ? "Perfect parking!" : "Lot cleared!");
    game.set("resultLine1", st.L.cars.length + " cars out in " + used + " s");
    game.set("resultLine2", (st.bumps === 0 ? "No bumps at all" : st.bumps + (st.bumps === 1 ? " bump" : " bumps")) + (better ? "  ·  New best time!" : ""));
    // A run in a game feed is the first FEED_LEVELS lots (the Results screen chains them there).
    game.set("canNext", n < (feedMode(game) ? FEED_LEVELS : LEVELS.length));
    game.sound("clear", 0.9);
    game.flash("#FFFFFF", 0.2);
    game.burst([0, 2, 0], { color: "#FFD166", color2: "#7CFF8A", count: 80, speed: 7, shape: "star" });
  } else {
    game.set("resultTitle", "Out of time!");
    game.set("resultLine1", (st.L.cars.length - st.left) + " of " + st.L.cars.length + " cars out");
    game.set("resultLine2", "Tip: find the cars with a clear road first");
    game.set("canNext", false);
    game.sound("over", 0.8);
  }
  game.wait(won ? 1.0 : 0.8, () => game.showScreen("Results"));
}

/** The game feed (game.feed.mode: 'play', 'preview' or null outside a feed). */
function feedMode(game) { return (game.feed && game.feed.mode) || null; }
const FEED_LEVELS = 5;

// The feed's preview card plays itself: a car with a clear road every second or so, now and then
// a blocked one that bumps.
function demoStep(st, game, dt) {
  st.botWait = (st.botWait === undefined ? 1.4 : st.botWait) - dt;
  if (st.botWait > 0 || st.doneAt >= 0) return;
  st.botWait = 0.75 + Math.random() * 0.5;
  const parked = st.cars.filter((c) => c.state === "parked");
  const free = parked.filter((c) => lookAhead(st, c).hit === null);
  const blocked = parked.filter((c) => free.indexOf(c) < 0);
  const list = blocked.length && Math.random() < 0.12 ? blocked : free;
  if (list.length) tapCar(st, game, list[Math.floor(Math.random() * list.length)]);
}

behaviour("Car park", {
  settings: { level: 0, view: 0 },
  start(me, game) {
    const st = this;
    st.view = Math.round(Number(st.view) || 0);
    let n = Math.round(Number(st.level) || 0) || Math.round(Number(game.get("level") || 1));
    if (!(n >= 1 && n <= LEVELS.length)) n = 1;
    st.levelNo = n; st.L = LEVELS[n - 1];
    st.occ = new Map(); st.byActor = new Map(); st.coneActors = new Map(); st.decor = [];
    st.clock = 0; st.over = false; st.bumps = 0; st.combo = 0; st.lastOut = -9; st.doneAt = -1; st.left = st.L.cars.length;
    buildLot(st, game);
    parkCars(st, game);
    fitCamera(st, game);
    if (!st.view) {
      game.set("level", n); game.set("levelName", st.L.name); game.set("carsLeft", st.left); game.set("bumps", 0);
      game.set("timeLeft", st.L.time); game.set("starsNow", "★★★"); game.set("won", false); game.set("canNext", false);
      if (feedMode(game)) game.set("carsOut", 0);
      game.wait(0.3, () => game.popText(st.L.name, [0, 3, 0], { color: "#FFFFFF", size: 1.1, life: 1.4 }));
      // Cars roll into their bays at the start.
      st.cars.forEach((car, i) => {
        if (!car.a) return;
        const p = car.a.position;
        car.a.setPosition(p[0], 3 + (i % 3) * 0.5, p[2]);
        game.tween(car.a, { position: p }, 0.3 + (i % 5) * 0.05, { ease: "back" });
      });
    }
    st.core = { tapCar: (car) => tapCar(st, game, car), lookAhead: (car) => lookAhead(st, car), centre: (car) => centre(st, car), cellX: (c) => cellX(st, c), cellZ: (r) => cellZ(st, r) };
  },
  update(me, game, dt) {
    const st = this;
    dt = Math.min(dt, 1 / 20);
    st.clock += dt;
    moveCars(st, game, dt);
    if (st.view) {
      // The menu's lot empties itself, one free car after another, and fills up again.
      st.auto = (st.auto || 0) + dt;
      if (st.auto > 1.1) {
        st.auto = 0;
        const free = st.cars.filter((c) => c.state === "parked" && lookAhead(st, c).hit === null);
        if (free.length) driveOut(st, game, free[Math.floor(Math.random() * free.length)]);
        else if (st.cars.every((c) => c.state === "gone")) { st.occ = new Map(); for (const [c, r] of st.L.cones) st.occ.set(key(c, r), -1); st.left = st.L.cars.length; parkCars(st, game); }
      }
      return;
    }
    if (st.over) return;
    if (feedMode(game) === "preview") demoStep(st, game, dt);
    if (st.doneAt >= 0) { if (st.clock - st.doneAt > 0.9) finish(st, game, true); return; }
    const left = Math.max(0, st.L.time - st.clock), shown = Math.ceil(left);
    if (shown !== game.get("timeLeft")) game.set("timeLeft", shown);
    if (left <= 0) finish(st, game, false);
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (st.view || st.over || !p || feedMode(game) === "preview") return;
      // A car under the finger: the model hit, or the bay under the point on the car-roof plane.
      const hit = game.pickAt ? game.pickAt(p.x, p.y) : null;
      let car = hit && hit.actor ? (st.byActor.get(hit.actor) || (hit.actor.parent && st.byActor.get(hit.actor.parent))) : null;
      if (!car) {
        const w = (game.toPlane && game.toPlane(p.x, p.y, [0, 0.8, 0], [0, 1, 0])) || p.world;
        if (!w) return;
        const c = Math.round(w[0] / CELL + (st.L.cols - 1) / 2), r = Math.round(w[2] / CELL + (st.L.rows - 1) / 2);
        const o = st.occ.get(key(c, r));
        car = o !== undefined && o >= 0 ? st.cars[o] : null;
        if (!car) {
          // Near a car is enough (fingers are fat): the closest parked car within a cell.
          let bd = CELL * 0.9;
          for (const k of st.cars) {
            if (k.state !== "parked") continue;
            const [x, z] = centre(st, k), dd = Math.hypot(x - w[0], z - w[2]) - (k.len - 1) * CELL / 2;
            if (dd < bd) { bd = dd; car = k; }
          }
        }
      }
      if (car) tapCar(st, game, car);
    },
  },
});
`;

// ---------- the project ----------

const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#D7E3EE', panel: 'rgba(20,32,48,0.88)', gold: '#FFD23C' };
const POST: PostSettings = { enabled: true, bloom: 0.15, bloomThreshold: 0.85, vignette: 0.3, saturation: 1.12, contrast: 1.05, brightness: 1.02, fringing: 0, sharpen: 0.2, tonemap: 'aces' };

/** The project's library assets, made once each so every object shares them. */
type Art = { model: (id: string) => ReturnType<typeof packModel>; tree: Asset };
function makeArt(): Art & { all: () => Asset[] } {
  const models = new Map<string, ReturnType<typeof packModel>>();
  const tree = libraryArt(ART.tree);
  const model =(id: string) => { let m = models.get(id); if (!m) { m = packModel(id); models.set(id, m); } return m; };
  return { model, tree, all: () => [tree, ...[...models.values()].map((m) => m.asset)] };
}

function model(art: Art, name: string, id: string, length: number | null, o: { scale?: number; about?: string; pos?: Vec3; yaw?: number } = {}): SceneObject {
  const m = art.model(id);
  const s = o.scale ?? (length ? length / m.size[2] : 1);
  const obj = newObject('model', name, o.pos ?? [0, 0, 0]);
  obj.scale = [s, s, s];
  if (o.yaw) obj.rotation = [0, o.yaw, 0];
  obj.render = { asset: m.asset.id, castShadows: true, receiveShadows: true };
  obj.physics = defaultPhysics('none', 'box');
  if (o.about) obj.about = o.about;
  return obj;
}

function lotScene(art: Art, name: string, view: number, script: { id: string; name: string }, hudId: string | null): Scene {
  const s = newScene(name, '3d');
  s.look = 'sunny';
  s.lookOverrides = { sky: '#8FD3FF', horizon: '#DFF3FF', sun: '#FFF1D6', sunIntensity: 2.1, ambient: '#9DB3C8', shadows: true, fog: false, exposure: 1.05, toneMapping: 'aces' };
  s.post = { ...POST };
  s.gravity = 9.81;
  s.floorY = null;
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 31, 22];
  cam.rotation = [-58, 0, 0];
  cam.camera = { fov: 30, ortho: false, orthoHeight: 8, near: 0.5, far: 200, clearColor: '#8FD3FF', main: true };
  cam.about = 'Looks down at the car park at an angle; the Car park script places it and widens it to fit the lot on the phone.';
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.rotation = [-60, 30, 0];

  const objs: SceneObject[] = [
    shape('Grass', 'box', [0, -0.16, 0], [120, 0.2, 120], '#7CC26B', { gloss: 0.05, shadows: true, about: 'The grass around the car park.', ignoreTaps: true }),
  ];
  // Town around the lot: buildings north, trees and lamps around.
  const buildings = ['city-building-red-3d', 'city-building-blue-3d', 'city-building-yellow-3d', 'city-building-green-3d'];
  [-15, -9.5, 9.5, 15].forEach((x, i) => objs.push((model(art, `Building ${i + 1}`, buildings[i], null, { pos: [x, 0, -16 - (i % 2) * 2], about: 'A town building behind the car park. Decoration.' }))));
  const treeSpots: Vec3[] = [[-9, 0, 13], [-5.5, 0, 15], [5.5, 0, 14.5], [9.5, 0, 12.5], [-10.5, 0, 4], [10.5, 0, -2], [-10.8, 0, -7], [10.6, 0, 7], [2.5, 0, 17], [-2, 0, 18]];
  treeSpots.forEach((p, i) => {
    const t = newObject('model', `Tree ${i + 1}`, p);
    const sc = 0.9 + (i % 3) * 0.15;
    t.scale = [sc, sc, sc];
    t.rotation = [0, i * 47, 0];
    t.render = { asset: art.tree.id, castShadows: true, receiveShadows: true };
    t.physics = defaultPhysics('none', 'box');
    t.ignoreTaps = true;
    objs.push(t);
  });
  [[-7.6, -12.5], [7.6, -12.5], [-8, 11], [8, 11]].forEach(([x, z], i) => objs.push((model(art, `Lamp ${i + 1}`, 'city-lamp-post-3d', null, { pos: [x, 0, z], yaw: x < 0 ? 90 : -90, about: 'A street lamp. Decoration.' }))));
  objs.push((model(art, 'Bench', 'city-bench-3d', null, { pos: [-4, 0, 12.6], scale: 1.2 })));

  // Templates the script copies: the lot's surface pieces, cones, the exit gate and the cars.
  const tpl = (o: SceneObject, about: string) => { o.visible = false; o.position = [0, -30, 0]; o.about = about; o.ignoreTaps = true; return o; };
  objs.push(
    tpl(shape('Asphalt', 'box', [0, 0, 0], [1, 0.05, 1], '#4B5160', { gloss: 0.15, shadows: true }), 'Template: the lot\'s surface (the script sizes it).'),
    tpl(shape('Road', 'box', [0, 0, 0], [1, 0.04, 1], '#3B404C', { gloss: 0.12, shadows: true }), 'Template: a stretch of the ring road.'),
    tpl(shape('Bay line', 'box', [0, 0, 0], [1, 0.02, 1], '#E9EDF2', { gloss: 0.1, batch: true }), 'Template: a white bay line.'),
    tpl(shape('Kerb', 'box', [0, 0, 0], [1, 0.14, 1], '#C9CED6', { gloss: 0.2, shadows: true }), 'Template: the kerb around the lot.'),
  );
  const cone = tpl(model(art, 'Cone', 'sport-cone-3d', null, { scale: 2.2 }), 'Template: a traffic cone in a bay; it blocks cars.');
  objs.push(cone);
  const gate = tpl(newObject('group', 'Exit gate', [0, 0, 0]), 'Template: the exit gate where cars leave the car park.');
  objs.push(gate,
    Object.assign(shape('Gate post L', 'box', [-1.6, 0.7, 0], [0.3, 1.4, 0.3], '#F2F4F7', { shadows: true }), { parent: gate.id }),
    Object.assign(shape('Gate post R', 'box', [1.6, 0.7, 0], [0.3, 1.4, 0.3], '#F2F4F7', { shadows: true }), { parent: gate.id }),
    // The sign leans back so the camera, high above, sees the word.
    Object.assign(shape('Gate sign', 'box', [0, 1.75, 0], [3.6, 1.0, 0.15], '#1FA34A', { shadows: true }), { parent: gate.id, rotation: [-40, 0, 0] }),
  );
  const label = newObject('text', 'Gate label', [0, 1.83, 0.09]);
  label.rotation = [-40, 0, 0];
  label.text = { text: 'EXIT', size: 0.95, color: '#FFFFFF', align: 'center' };
  label.parent = gate.id;
  objs.push(label);
  const cars: Array<[string, string, number]> = [['Red car', 'veh-car-red-3d', 2.9], ['Blue car', 'veh-car-blue-3d', 2.9], ['Taxi', 'veh-taxi-3d', 2.85], ['Police car', 'veh-police-3d', 2.9], ['Race car', 'veh-race-car-3d', 2.95], ['Lorry', 'veh-truck-3d', 4.45], ['Bus', 'veh-bus-3d', 4.45]];
  for (const [n, id, len] of cars) objs.push(Object.assign(tpl(model(art, n, id, len), `Template: a ${n.toLowerCase()} (${len > 4 ? 'three' : 'two'} bays long); tap a copy to drive it.`), { ignoreTaps: false }));

  const ctrl = newObject('group', 'Car park', [0, 0, 0]);
  ctrl.about = view ? 'Runs the menu\'s car park, which empties and refills itself.' : 'Runs the level: the Car park script.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { level: view ? 3 : 0, view })];
  objs.push(ctrl);
  s.objects.push(...objs);
  if (hudId) s.hud = [hudId];
  s.about = view ? 'The title: a busy car park that empties itself.' : 'The car park: the Car park script lays out the level from the templates and drives the cars.';
  return s;
}

export function carJamProject(): Project {
  const p = newProject('Car Jam', '3d');
  p.example = 'carjam';
  p.settings.ui = { theme: 'sport', primary: '#FF7A1A', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(20,32,48,0.9)', radius: 16 };
  const lockArt = packArt('lock');
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('carsLeft', 0), newVariable('bumps', 0), newVariable('timeLeft', 0), newVariable('starsNow', '★★★'),
    // The game feed's score: cars out of this lot (the feed adds the lots of a run up).
    newVariable('carsOut', 0),
  ];

  const script = newScript('Car park', 'developer', CAR_JAM_SOURCE);
  script.steps = [
    'Lay out the level: asphalt, bay lines, kerb, ring road, the exit gate and cones; park the cars (copies of the car templates) facing their way.',
    'Tap a car: if its way ahead is clear to the lot\'s edge it drives out, round the ring road and through the exit.',
    'If a car or a cone is in the way, it lurches forward, bumps into it and rolls back: one bump.',
    'Empty the lot before the clock runs out: three stars without bumps, two with up to two.',
    'The camera looks down at an angle and widens to fit the lot on the phone.',
  ];
  script.settings = [
    { key: 'level', label: 'Play this level (0 = the chosen one)', value: 0, min: 0, max: JAM_LEVELS.length, step: 1 },
    { key: 'view', label: 'Menu showcase (1) or play (0)', value: 0, min: 0, max: 1, step: 1 },
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each level tile from the saved progress.', 'Tap an open level to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: JAM_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Jam HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Level {level}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: '{levelName}', anchor: 'top', align: 'left', size: 'small', color: '#FFD23C' }),
    // At the right: the way out is in the middle.
    el({ type: 'text', text: '🚗 {carsLeft}', anchor: 'top', align: 'right', size: 'big', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '⏱ {timeLeft}', anchor: 'bottom', align: 'left', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: '{starsNow}', anchor: 'bottom', align: 'center', size: 'big', color: '#FFD23C' }),
    el({ type: 'text', text: 'Bumps {bumps}', anchor: 'bottom', align: 'right', size: 'normal', color: '#FFFFFF' }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'Level {level} · {levelName}', anchor: 'center', color: '#FFD23C' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Car Jam', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'CAR JAM', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Clear the car park!', anchor: 'top', color: '#FFD23C' }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
    el({ type: 'text', text: 'Tap a car to drive it straight ahead', anchor: 'bottom', size: 'small', color: '#EAF2FA' }),
    el({ type: 'text', text: 'Blocked cars bump and roll back: plan the order', anchor: 'bottom', size: 'small', color: '#EAF2FA' }),
    el({ type: 'text', text: 'Empty the lot before time runs out', anchor: 'bottom', size: 'small', color: '#EAF2FA' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- scenes ----
  const art = makeArt();
  const play = lotScene(art, 'Play', 0, script, hud.id);
  play.rules = [
    saveProgressRule(),
    rule('Last seconds', 'level', [when('varCompare', { name: 'timeLeft', op: 'lte', value: 10 }), when('varCompare', { name: 'timeLeft', op: 'gt', value: 0 })], [act('postPulse', { vignette: 0.45, seconds: 0.8 }), act('vibrate', { ms: 30 })], 'Ten seconds left: the edges of the screen darken.'),
  ];
  const menu = lotScene(art, 'Menu', 1, script, menuScreen.id);
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: JAM_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  const tiles = levelTiles(JAM_LEVELS.map((_, i) => String(i + 1)), {
    w: 1.95, h: 1.95, gap: 0.3, cols: 3, center: [0, -0.9], edge: '#F2F4F7', label: '#FFFFFF', stars: '#FFE27A', info: '#E3ECF5',
    labelSize: 0.75, starsSize: 0.38, infoSize: 0.26, labelY: 0.2, starsY: -0.42, infoY: -0.72,
  }, lockArt.id);
  const decor = [
    quad('Road band', [0, 5.4, -1], 12, 1.6, '#3B404C', { ignoreTaps: true }),
    ...[-3, -1, 1, 3].map((x, i) => quad(`Road dash ${i + 1}`, [x, 5.4, -0.9], 1.0, 0.16, '#F2F4F7', { ignoreTaps: true, batch: true })),
  ];
  const levels = levelsScene('#2B3A4F', 8.4, undefined, tiles, picker, { count: JAM_LEVELS.length, playScene: 'Play', tileColor: '#FF7A1A', doneColor: '#2B9BFF', lockedColor: '#3B4A60', perfectColor: '#E0A100' }, levelsHudScreen.id, decor);

  p.assets = [lockArt, ...art.all()];
  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
