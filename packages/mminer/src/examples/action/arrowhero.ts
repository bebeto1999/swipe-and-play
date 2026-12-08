/**
 * Arrow Hero: a top-down 3D archer in portrait. Drag anywhere to walk (a floating joystick under
 * your thumb); let go and the hero plants their feet and shoots the nearest enemy on their own. Each
 * room is a closed arena with crates, pillars and pools: clear it, pick one of three skills
 * (multishot, ricochet, piercing, fire, quick draw, heal…), walk through the gate. Slimes wind up
 * and charge, hooded mages throw orbs, blobs split in two, bats fly over the pools; every fifth room
 * a boss. Three chapters of ten rooms; your best room and stars are saved.
 *
 * Built the way a studio user would: the hero is a character with the Animator built-in, the room
 * shell (floor tiles, walls, gate) is scene objects tinted per chapter, enemies, arrows, orbs and
 * blocks are hidden templates the "Arrow run" developer script spawns and pools. The run itself is a
 * plain simulation (ARROW_CORE) that the tests play with a bot. Chapter select is the shared level
 * picker; HUD, pause, the skill choice and the results are screens.
 */
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject } from '../../core/schema';
import { LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, resultsScreen, rule, saveProgressRule, when, type ScreenColors } from '../arcadekit';
import { ACTION_JS, child, group, hidden, prim } from './kit';

// ---------- the run (no engine calls; the tests play it too) ----------

export const ROOM = { hw: 3.8, top: -8.4, bottom: 4.0, doorHalf: 1.0, startZ: 2.8 };
export const HERO = { r: 0.36, speed: 4.4, hp: 100, fire: 0.6, arrowSpeed: 15, dmg: 10, arrowR: 0.16, inv: 0.8 };
export const ROOMS_PER_CHAPTER = 10;

/** Obstacle layouts: [x, z, half x, half z, low (a pool: walkers stop, arrows and bats pass)]. */
export const LAYOUTS: Array<Array<[number, number, number, number, number?]>> = [
  [],
  [[-2.0, -4.2, 0.45, 0.45], [2.0, -4.2, 0.45, 0.45]],
  [[0, -4.4, 1.5, 0.35]],
  [[-2.1, -6.2, 0.4, 0.4], [2.1, -6.2, 0.4, 0.4], [-2.1, -1.6, 0.4, 0.4], [2.1, -1.6, 0.4, 0.4]],
  [[-2.0, -5.8, 1.4, 0.33], [2.0, -2.4, 1.4, 0.33]],
  [[-2.2, -6.6, 0.45, 0.45], [0, -4.2, 0.45, 0.45], [2.2, -1.8, 0.45, 0.45]],
  [[-2.4, -4.2, 0.9, 1.3, 1], [2.4, -4.2, 0.9, 1.3, 1]],
  [[0, -4.2, 0.55, 0.55], [-2.6, -7.0, 0.5, 0.5], [2.6, -7.0, 0.5, 0.5]],
  [[0, -5.0, 2.2, 0.6, 1], [-2.9, -1.6, 0.45, 0.45], [2.9, -1.6, 0.45, 0.45]],
];

export interface ChapterSpec { name: string; seed: number; hpK: number; dmgK: number; speedK: number; arrow: number; mix: string[]; floor: [string, string]; wall: string; block: string; pool: string; bg: string }
export const CHAPTERS: ChapterSpec[] = [
  { name: 'Mossy Glade', seed: 11, hpK: 1, dmgK: 1, speedK: 1, arrow: 10, mix: ['slime', 'slime', 'mage', 'blob'], floor: ['#79B465', '#6CA65A'], wall: '#6B5640', block: '#8E9478', pool: '#3BA4D9', bg: '#24361F' },
  { name: 'Ember Crypt', seed: 23, hpK: 1.5, dmgK: 1.2, speedK: 1.06, arrow: 12.5, mix: ['slime', 'mage', 'blob', 'bat', 'mage'], floor: ['#7A5546', '#6E4B3E'], wall: '#3C2B30', block: '#86624F', pool: '#FF7A2A', bg: '#1E1216' },
  { name: 'Frost Keep', seed: 37, hpK: 2.0, dmgK: 1.4, speedK: 1.12, arrow: 15, mix: ['slime', 'mage', 'blob', 'bat', 'bat', 'mage'], floor: ['#D3E6F0', '#C3D9E6'], wall: '#5F7F99', block: '#9DC2D8', pool: '#4FC3F0', bg: '#16222E' },
];

export const ARROW_CORE = `// ---- Arrow Hero core: rooms, the hero, enemies, arrows, orbs and skills ----
// The room is x -hw..hw, z top..bottom on the ground (y up); the gate is in the top wall (-z).
const ROOM = ${JSON.stringify(ROOM)};
const HERO = ${JSON.stringify(HERO)};
const ROOMS = ${ROOMS_PER_CHAPTER};
const LAYOUTS = ${JSON.stringify(LAYOUTS)};
const CHAPTERS = ${JSON.stringify(CHAPTERS.map(({ name, seed, hpK, dmgK, speedK, arrow, mix }) => ({ name, seed, hpK, dmgK, speedK, arrow, mix })))};
const KINDS = {
  slime:    { hp: 26,  r: 0.42, speed: 1.3, touch: 12 },
  mage:     { hp: 22,  r: 0.4,  speed: 1.7, touch: 8 },
  blob:     { hp: 42,  r: 0.56, speed: 1.0, touch: 10 },
  blobling: { hp: 12,  r: 0.32, speed: 2.2, touch: 6 },
  bat:      { hp: 16,  r: 0.34, speed: 2.5, touch: 8, fly: true },
  golem:    { hp: 360, r: 1.05, speed: 0.9, touch: 18, boss: true },
  king:     { hp: 600, r: 1.1,  speed: 1.1, touch: 20, boss: true },
};
const SKILLS = {
  multishot: { max: 2,  name: "Multishot",   about: "+1 arrow side by side" },
  ricochet:  { max: 2,  name: "Ricochet",    about: "arrows bounce on" },
  piercing:  { max: 1,  name: "Piercing",    about: "arrows fly through" },
  fire:      { max: 2,  name: "Fire arrows", about: "enemies burn" },
  speed:     { max: 3,  name: "Quick draw",  about: "shoot 25% faster" },
  heal:      { max: 99, name: "Heal",        about: "+35 HP" },
  power:     { max: 99, name: "Sharp tips",  about: "+25% damage" },
  vitality:  { max: 99, name: "Big heart",   about: "+20 max HP" },
};
const MAIN_SKILLS = ["multishot", "ricochet", "piercing", "fire", "speed", "heal"];

/** The obstacles and enemies of room n (1..10) of chapter ci. */
function makeRoom(ci, n) {
  const C = CHAPTERS[ci], R = rng(C.seed * 100 + n * 7 + 1);
  const boss = n % 5 === 0;
  const li = boss ? (n === ROOMS ? 3 : 0) : n === 1 ? 1 : 1 + Math.floor(R() * (LAYOUTS.length - 1));
  const boxes = LAYOUTS[li].map((b) => ({ x: b[0], z: b[1], hx: b[2], hz: b[3], low: !!b[4] }));
  const foes = [];
  if (boss) foes.push({ kind: n === ROOMS ? "king" : "golem", x: 0, z: -5.6 });
  else {
    const count = Math.min(7, 2 + Math.floor(n * 0.5) + (ci > 0 ? 1 : 0));
    for (let i = 0; i < count; i++) {
      const kind = n === 1 ? "slime" : C.mix[Math.floor(R() * C.mix.length)];
      const r = KINDS[kind].r;
      for (let k = 0; k < 40; k++) {
        const x = (R() * 2 - 1) * (ROOM.hw - 0.7), z = -7.6 + R() * 5.6;
        if (boxes.some((b) => Math.abs(x - b.x) < b.hx + r + 0.25 && Math.abs(z - b.z) < b.hz + r + 0.25)) continue;
        if (foes.some((f) => Math.hypot(f.x - x, f.z - z) < 1.3)) continue;
        foes.push({ kind, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 });
        break;
      }
    }
  }
  return { boxes, foes, boss, layout: li };
}

function newRun(ci) {
  const st = {
    ci, C: CHAPTERS[ci], room: 0, state: "enter", stateT: 0, t: 0, rand: rng(CHAPTERS[ci].seed + 999),
    hero: { x: 0, z: ROOM.startZ, hp: HERO.hp, maxHp: HERO.hp, face: 180, inv: 0, cd: 0.5, moving: false, target: null },
    skills: { multishot: 0, ricochet: 0, piercing: 0, fire: 0, speed: 0, heal: 0, power: 0, vitality: 0 },
    foes: [], arrows: [], orbs: [], boxes: [], events: [], gone: [], choices: null,
    kills: 0, hurtTotal: 0, shots: 0, over: false, won: false, nextId: 1, doorOpen: false, boss: null, rooms: ROOMS,
  };
  enterRoom(st, 1);
  return st;
}

function enterRoom(st, n) {
  for (const list of [st.arrows, st.orbs, st.foes]) for (const o of list) st.gone.push(o);
  st.arrows = []; st.orbs = []; st.foes = [];
  const R = makeRoom(st.ci, n);
  st.room = n; st.boxes = R.boxes; st.boss = null; st.layout = R.layout;
  for (const f of R.foes) addFoe(st, f.kind, f.x, f.z);
  const h = st.hero;
  h.x = 0; h.z = ROOM.startZ; h.face = 180; h.cd = 0.5; h.target = null;
  st.state = "enter"; st.stateT = 0.9; st.doorOpen = false;
  st.events.push({ e: "room", n, boss: R.boss });
}

function addFoe(st, kind, x, z) {
  const K = KINDS[kind], C = st.C;
  const f = {
    id: st.nextId++, kind, x, z, r: K.r, hp: Math.round(K.hp * C.hpK), maxHp: Math.round(K.hp * C.hpK),
    speed: K.speed * C.speedK, touch: Math.round(K.touch * C.dmgK), fly: !!K.fly, boss: !!K.boss,
    mode: "walk", modeT: 0.8 + st.rand() * 1.6, dx: 0, dz: 1, t: st.rand() * 6, step: 0, burn: 0, burnDmg: 0, burnT: 0, gx: x, gz: z, act: null,
  };
  st.foes.push(f);
  if (f.boss) { st.boss = f; st.events.push({ e: "boss", kind, x, z }); }
  return f;
}

function fireInterval(st) { return HERO.fire * Math.pow(0.8, st.skills.speed); }

/** Keeps a walker (or flyer) inside the room and out of the blocks (pools stop walkers only). */
function collideWorld(st, o, r, fly) {
  o.x = clamp(o.x, -ROOM.hw + r, ROOM.hw - r);
  const inDoor = st.doorOpen && Math.abs(o.x) < ROOM.doorHalf - r * 0.5;
  o.z = clamp(o.z, inDoor ? ROOM.top - 3 : ROOM.top + r, ROOM.bottom - r);
  let hit = false;
  for (const b of st.boxes) { if (fly && b.low) continue; if (pushOut(o, r, b)) hit = true; }
  return hit;
}

function nearestFoe(st, x, z, skip) {
  let best = null, bd = 1e9;
  for (const f of st.foes) {
    if (skip && skip.indexOf(f.id) >= 0) continue;
    let d = Math.hypot(f.x - x, f.z - z);
    if (!skip && !clearLine(st.boxes, x, z, f.x, f.z, 0.12)) d += 30;      // prefer one we can hit
    if (d < bd) { bd = d; best = f; }
  }
  return best;
}

function shoot(st, target) {
  const h = st.hero;
  const n = 1 + st.skills.multishot;
  const base = Math.atan2(target.x - h.x, target.z - h.z);
  const dmg = st.C.arrow * (1 + 0.25 * st.skills.power);
  // Extra arrows fly side by side (0.3 m apart), all along the aim.
  const sx = Math.cos(base), sz = -Math.sin(base);
  for (let i = 0; i < n; i++) {
    const a = base, off = (i - (n - 1) / 2) * 0.3;
    st.arrows.push({ id: st.nextId++, x: h.x + Math.sin(a) * 0.4 + sx * off, z: h.z + Math.cos(a) * 0.4 + sz * off, vx: Math.sin(a) * HERO.arrowSpeed, vz: Math.cos(a) * HERO.arrowSpeed,
      dmg, pierce: st.skills.piercing, bounce: st.skills.ricochet, hit: [], life: 1.6, fire: st.skills.fire, act: null });
  }
  st.shots++;
  st.events.push({ e: "shoot", x: h.x, z: h.z, n });
}

function hurtFoe(st, f, d, fire) {
  f.hp -= d;
  st.events.push({ e: "hit", id: f.id, x: f.x, z: f.z, d: Math.round(d), fire: !!fire });
  if (fire) { f.burn = 2; f.burnDmg = 1 + 2 * fire; }
  if (f.hp <= 0) killFoe(st, f);
}

function killFoe(st, f) {
  const i = st.foes.indexOf(f);
  if (i < 0) return;
  st.foes.splice(i, 1);
  st.gone.push(f);
  st.kills++;
  st.events.push({ e: "kill", id: f.id, kind: f.kind, x: f.x, z: f.z, boss: f.boss });
  if (f.kind === "blob") for (const s of [-1, 1]) { const b = addFoe(st, "blobling", f.x + s * 0.45, f.z); collideWorld(st, b, b.r, false); b.mode = "walk"; b.modeT = 0.3; }
  if (f === st.boss) st.boss = null;
}

function hurtHero(st, d, x, z) {
  const h = st.hero;
  if (h.inv > 0 || st.over) return;
  h.hp = Math.max(0, h.hp - d); h.inv = HERO.inv; st.hurtTotal += d;
  st.events.push({ e: "hurt", d, x: h.x, z: h.z, hp: h.hp });
  if (h.hp <= 0) { st.over = true; st.won = false; st.events.push({ e: "dead", x: h.x, z: h.z }); }
}

function orb(st, x, z, a, speed) {
  st.orbs.push({ id: st.nextId++, x, z, vx: Math.sin(a) * speed, vz: Math.cos(a) * speed, life: 4, act: null });
}

/** One enemy's brain for one frame. */
function stepFoe(st, f, dt) {
  const h = st.hero, C = st.C;
  f.t += dt; f.modeT -= dt;
  const toH = Math.atan2(h.x - f.x, h.z - f.z), dist = Math.hypot(h.x - f.x, h.z - f.z);
  let mv = 0, a = toH;
  const orbSpeed = 4.4 * C.speedK;
  if (f.kind === "slime") {
    if (f.mode === "walk") { mv = f.speed; a = toH + Math.sin(f.t * 1.3 + f.id) * 0.9; if (f.modeT <= 0 && dist < 7.5) { f.mode = "aim"; f.modeT = 0.55; f.dx = Math.sin(toH); f.dz = Math.cos(toH); st.events.push({ e: "tell", id: f.id }); } }
    else if (f.mode === "aim") { if (f.modeT <= 0) { f.mode = "charge"; f.modeT = 0.42; } }
    else { mv = 7.2 * C.speedK; a = Math.atan2(f.dx, f.dz); if (f.modeT <= 0) { f.mode = "walk"; f.modeT = 1.6 + st.rand() * 1.4; } }
  } else if (f.kind === "mage") {
    if (f.mode === "walk") {
      if (Math.hypot(f.gx - f.x, f.gz - f.z) < 0.3 || f.t % 3 < dt) { const ga = st.rand() * Math.PI * 2, gd = 4 + st.rand() * 2.5; f.gx = clamp(h.x + Math.sin(ga) * gd, -ROOM.hw + 0.6, ROOM.hw - 0.6); f.gz = clamp(h.z + Math.cos(ga) * gd, ROOM.top + 0.8, -0.5); }
      mv = f.speed; a = Math.atan2(f.gx - f.x, f.gz - f.z);
      if (f.modeT <= 0) { f.mode = "cast"; f.modeT = 0.5; st.events.push({ e: "tell", id: f.id }); }
    } else if (f.modeT <= 0) {
      const n = st.ci === 0 ? 1 : 3;
      for (let i = 0; i < n; i++) orb(st, f.x, f.z, toH + (i - (n - 1) / 2) * 0.26, orbSpeed);
      st.events.push({ e: "cast", x: f.x, z: f.z });
      f.mode = "walk"; f.modeT = 2.2 + st.rand() * 0.8;
    }
  } else if (f.kind === "blob" || f.kind === "blobling") { mv = f.speed; a = toH + Math.sin(f.t * 2 + f.id) * 0.25; }
  else if (f.kind === "bat") { mv = f.speed; a = toH + Math.sin(f.t * 3.1 + f.id) * 0.9; }
  else if (f.kind === "golem") {
    if (f.mode === "walk") { mv = f.speed; if (f.modeT <= 0) { f.step++; f.mode = f.step % 2 ? "ringTell" : "aim"; f.modeT = f.step % 2 ? 0.7 : 0.8; f.dx = Math.sin(toH); f.dz = Math.cos(toH); st.events.push({ e: "tell", id: f.id, big: true }); } }
    else if (f.mode === "ringTell") { if (f.modeT <= 0) { for (let i = 0; i < 12; i++) orb(st, f.x, f.z, i / 12 * Math.PI * 2 + f.step * 0.13, orbSpeed * 0.9); st.events.push({ e: "slam", x: f.x, z: f.z }); f.mode = "walk"; f.modeT = 1.8; } }
    else if (f.mode === "aim") { if (f.modeT <= 0) { f.mode = "charge"; f.modeT = 0.6; } }
    else { mv = 7.5 * C.speedK; a = Math.atan2(f.dx, f.dz); if (f.modeT <= 0) { f.mode = "walk"; f.modeT = 1.8; } }
  } else if (f.kind === "king") {
    if (f.mode === "walk") { mv = f.speed; if (f.modeT <= 0) { f.step++; f.mode = "cast"; f.modeT = 0.6; f.burst = 0; st.events.push({ e: "tell", id: f.id, big: true }); } }
    else if (f.mode === "cast" && f.modeT <= 0) {
      const kind = f.step % 3;
      if (kind === 1) { for (let i = 0; i < 8; i++) orb(st, f.x, f.z, i / 8 * Math.PI * 2 + f.burst * 0.26, orbSpeed * 0.85); f.burst++; if (f.burst < 3) { f.modeT = 0.28; return finishFoeMove(st, f, 0, a, dt); } }
      else if (kind === 2) { for (let i = -2; i <= 2; i++) orb(st, f.x, f.z, toH + i * 0.2, orbSpeed); }
      else if (st.foes.length < 6) { for (const s of [-1, 1]) { const m = addFoe(st, "slime", clamp(f.x + s * 1.8, -ROOM.hw + 0.6, ROOM.hw - 0.6), f.z + 0.5); m.modeT = 1.2; } st.events.push({ e: "summon", x: f.x, z: f.z }); }
      st.events.push({ e: "slam", x: f.x, z: f.z });
      f.mode = "walk"; f.modeT = 1.9;
    }
  }
  finishFoeMove(st, f, mv, a, dt);
}

function finishFoeMove(st, f, mv, a, dt) {
  // Stuck on a block: slide round it for a moment.
  if (f.avoid > 0) { f.avoid -= dt; if (f.mode !== "charge") a += f.avoidDir * 1.35; }
  if (mv > 0) { f.x += Math.sin(a) * mv * dt; f.z += Math.cos(a) * mv * dt; f.face = a; }
  if (collideWorld(st, f, f.r, f.fly) && mv > 0 && !(f.avoid > 0)) {
    // Stuck again right after sliding one way: try the other way.
    if (f.avoidDir && st.t - (f.avoidEnd || 0) < 0.4) f.avoidDir = -f.avoidDir;
    f.avoid = 0.8; f.avoidDir = f.avoidDir || (st.rand() < 0.5 ? 1 : -1); f.avoidEnd = st.t + 0.8;
  }
  // Burning.
  if (f.burn > 0) { f.burn -= dt; f.burnT -= dt; if (f.burnT <= 0) { f.burnT = 0.5; hurtFoe(st, f, f.burnDmg, 0); st.events.push({ e: "burn", x: f.x, z: f.z }); } }
}

function offerSkills(st) {
  const s = st.skills, h = st.hero;
  const ok = (k) => s[k] < SKILLS[k].max && !(k === "heal" && h.hp >= h.maxHp * 0.85);
  const shuffle = (list) => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(st.rand() * (i + 1)); const t = list[i]; list[i] = list[j]; list[j] = t; } return list; };
  const out = shuffle(MAIN_SKILLS.filter(ok)).slice(0, 3);
  for (const k of shuffle(["power", "vitality"])) if (out.length < 3) out.push(k);
  if (out.length < 3) out.push("heal");
  return out;
}

function chooseSkill(st, i) {
  if (st.state !== "pick" || !st.choices) return;
  const k = st.choices[Math.max(0, Math.min(st.choices.length - 1, i))];
  const h = st.hero;
  st.skills[k]++;
  if (k === "heal") h.hp = Math.min(h.maxHp, h.hp + 35);
  if (k === "vitality") { h.maxHp += 20; h.hp += 20; }
  st.choices = null; st.state = "door"; st.doorOpen = true;
  st.events.push({ e: "skill", k, name: SKILLS[k].name });
}

/** One frame. inp = { x, z } walking direction on the ground (length 0..1), or null to stand. */
function stepRun(st, dt, inp) {
  if (st.over) return;
  st.t += dt;
  const h = st.hero;
  const m = inp ? Math.min(1, Math.hypot(inp.x, inp.z)) : 0;
  h.moving = m > 0.05 && st.state !== "pick";
  h.inv = Math.max(0, h.inv - dt);
  if (h.moving) {
    const k = m / Math.hypot(inp.x, inp.z);
    h.x += inp.x * k * HERO.speed * dt; h.z += inp.z * k * HERO.speed * dt;
    h.face = yawOf(inp.x, inp.z);
  }
  collideWorld(st, h, HERO.r, false);
  if (st.state === "enter") { st.stateT -= dt; if (st.stateT <= 0) st.state = "fight"; }
  const fighting = st.state === "fight";
  if (fighting) for (const f of st.foes.slice()) { if (st.foes.indexOf(f) >= 0) stepFoe(st, f, dt); }
  // Enemies keep a little apart.
  for (let i = 0; i < st.foes.length; i++) for (let j = i + 1; j < st.foes.length; j++) {
    const a = st.foes[i], b = st.foes[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), r = a.r + b.r;
    if (d > 1e-6 && d < r) { const k = (r - d) / d / 2; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; }
  }
  // Touching an enemy hurts.
  if (fighting) for (const f of st.foes) {
    const dx = f.x - h.x, dz = f.z - h.z, d = Math.hypot(dx, dz);
    if (d >= f.r + HERO.r) continue;
    hurtHero(st, f.touch, f.x, f.z);
    // Small enemies bounce off the hero (no standing on them), a charge ends.
    if (!f.boss && d > 1e-6) { f.x += dx / d * 0.9; f.z += dz / d * 0.9; collideWorld(st, f, f.r, f.fly); }
    if (f.mode === "charge") { f.mode = "walk"; f.modeT = 1.4; }
  }
  // Standing still: face the nearest enemy and shoot.
  h.cd -= dt;
  h.target = null;
  if (fighting && !h.moving && st.foes.length) {
    const t = nearestFoe(st, h.x, h.z, null);
    if (t) { h.target = t; h.face = yawOf(t.x - h.x, t.z - h.z); if (h.cd <= 0) { shoot(st, t); h.cd = fireInterval(st); } }
  } else if (h.moving) h.cd = Math.max(h.cd, 0.15);
  // Arrows.
  for (const ar of st.arrows.slice()) {
    ar.life -= dt;
    const x0 = ar.x, z0 = ar.z;
    ar.x += ar.vx * dt; ar.z += ar.vz * dt;
    let dead = ar.life <= 0 || Math.abs(ar.x) > ROOM.hw || ar.z < ROOM.top || ar.z > ROOM.bottom;
    if (!dead) for (const b of st.boxes) if (!b.low && segBox(x0, z0, ar.x, ar.z, b, 0.02) >= 0) { dead = true; break; }
    if (dead) { st.arrows.splice(st.arrows.indexOf(ar), 1); st.gone.push(ar); st.events.push({ e: "thunk", x: ar.x, z: ar.z }); continue; }
    for (const f of st.foes.slice()) {
      if (ar.hit.indexOf(f.id) >= 0) continue;
      if (segDist(f.x, f.z, x0, z0, ar.x, ar.z) > f.r + HERO.arrowR) continue;
      ar.hit.push(f.id);
      hurtFoe(st, f, ar.dmg, ar.fire);
      if (ar.bounce > 0) {
        const next = nearestFoe(st, ar.x, ar.z, ar.hit);
        if (next && Math.hypot(next.x - ar.x, next.z - ar.z) < 6) {
          ar.bounce--; const a = Math.atan2(next.x - ar.x, next.z - ar.z);
          ar.vx = Math.sin(a) * HERO.arrowSpeed; ar.vz = Math.cos(a) * HERO.arrowSpeed; ar.life = 1; ar.turned = true;
          st.events.push({ e: "bounce", x: ar.x, z: ar.z });
          break;
        }
      }
      if (ar.pierce > 0) { ar.pierce--; ar.dmg *= 0.8; continue; }
      st.arrows.splice(st.arrows.indexOf(ar), 1); st.gone.push(ar);
      break;
    }
  }
  // Orbs.
  for (const o of st.orbs.slice()) {
    o.life -= dt; o.x += o.vx * dt; o.z += o.vz * dt;
    let dead = o.life <= 0 || Math.abs(o.x) > ROOM.hw + 0.2 || o.z < ROOM.top - 0.2 || o.z > ROOM.bottom + 0.2;
    if (!dead) for (const b of st.boxes) if (!b.low && Math.abs(o.x - b.x) < b.hx + 0.1 && Math.abs(o.z - b.z) < b.hz + 0.1) { dead = true; break; }
    if (!dead && Math.hypot(o.x - h.x, o.z - h.z) < HERO.r + 0.2) { hurtHero(st, Math.round(10 * st.C.dmgK), o.x, o.z); dead = true; }
    if (dead) { st.orbs.splice(st.orbs.indexOf(o), 1); st.gone.push(o); }
  }
  // Room flow.
  if (fighting && st.foes.length === 0 && !st.over) {
    st.state = "cleared"; st.stateT = 0.9;
    for (const o of st.orbs) st.gone.push(o);
    st.orbs = [];
    st.events.push({ e: "cleared", n: st.room });
  } else if (st.state === "cleared") {
    st.stateT -= dt;
    if (st.stateT <= 0) {
      if (st.room >= st.rooms) { st.over = true; st.won = true; st.events.push({ e: "won" }); }
      else { st.state = "pick"; st.choices = offerSkills(st); st.events.push({ e: "pick", choices: st.choices }); }
    }
  } else if (st.state === "door" && h.z < ROOM.top + 0.2 && Math.abs(h.x) < ROOM.doorHalf) enterRoom(st, st.room + 1);
}
`;

// ---------- drawing the run ----------

export const ARROW_RUN_SOURCE = `// Arrow run: plays one chapter. Drag anywhere to walk (a floating joystick); let go and the hero
// shoots the nearest enemy. Clear a room, pick a skill, walk through the gate.
${ACTION_JS}
${ARROW_CORE}
${PROGRESS_JS}
const LOOK = { slime: "Slime", mage: "Mage", blob: "Blob", blobling: "Blobling", bat: "Bat", golem: "Golem", king: "Ember King" };
const PALETTES = ${JSON.stringify(CHAPTERS.map(({ floor, wall, block, pool }) => ({ floor, wall, block, pool })))};
const SKILL_ICONS = { multishot: "➶", ricochet: "↺", piercing: "⇶", fire: "🔥", speed: "⚡", power: "✦", vitality: "❤" };

function grab(self, game, name) {
  const pool = self.pool[name] || (self.pool[name] = []);
  const a = pool.pop() || game.spawn(name, [0, -40, 0]);
  if (a) a.show();
  return a;
}
function release(self, name, a) { if (!a) return; a.hide(); a.setPosition(0, -40, 0); (self.pool[name] || (self.pool[name] = [])).push(a); }

function skillsText(st) {
  const out = [];
  for (const k in SKILL_ICONS) { const n = st.skills[k]; if (n > 0) out.push(SKILL_ICONS[k] + (n > 1 ? n : "")); }
  return out.length ? out.join("  ") : "No skills yet";
}

// ---- in a game feed (game.feed.mode: "play" or "preview"; null outside a feed) ----
// A feed run is the first five rooms of chapter 1 (the golem is the last). A vertical drag belongs
// to the feed (it moves on to the next game), so a tap walks the hero to that spot; sideways drags
// still steer. The preview card plays itself: dodge what comes close, stand still to shoot, walk
// round blocks to the gate.
const FEED_ROOMS = 5;
const BOT_TASTE = ["multishot", "speed", "ricochet", "piercing", "fire", "power", "heal", "vitality"];

/** Whether the hero fits at (x, z): in the room (or the open gateway), off every block and pool. */
function heroFits(st, x, z) {
  const r = HERO.r + 0.04;
  if (Math.abs(x) > ROOM.hw - r || z > ROOM.bottom - r) return false;
  if (z < ROOM.top + r && !(st.doorOpen && Math.abs(x) < ROOM.doorHalf - r)) return false;
  for (const b of st.boxes) if (Math.abs(x - b.x) < b.hx + r && Math.abs(z - b.z) < b.hz + r) return false;
  return true;
}
/** A walking direction towards (tx, tz) that turns round the blocks in the way; null once there. */
function steerTo(self, st, tx, tz, dt) {
  const h = st.hero, d = Math.hypot(tx - h.x, tz - h.z);
  if (d < 0.2) return null;
  // Not getting anywhere along a block: go round it the other way.
  const moved = Math.hypot(h.x - (self.lastX === undefined ? h.x : self.lastX), h.z - (self.lastZ === undefined ? h.z : self.lastZ));
  self.lastX = h.x; self.lastZ = h.z;
  self.stuckT = moved < HERO.speed * dt * 0.25 ? (self.stuckT || 0) + dt : 0;
  if (self.stuckT > 0.35) { self.side = -(self.side || 1); self.stuckT = 0; }
  const a0 = Math.atan2(tx - h.x, tz - h.z), step = Math.min(0.6, d), side = self.side || 1;
  for (const k of [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4]) for (const s of k ? [side, -side] : [1]) {
    const a = a0 + k * s;
    if (heroFits(st, h.x + Math.sin(a) * step, h.z + Math.cos(a) * step)) { if (k) self.side = s; return { x: Math.sin(a), z: Math.cos(a) }; }
  }
  return { x: Math.sin(a0), z: Math.cos(a0) };
}
/** The preview's archer: steps out of the way of what comes close, else stands still and shoots. */
function demoStep(self, st, dt) {
  const h = st.hero;
  if (st.state === "door") return steerTo(self, st, 0, ROOM.top - 0.6, dt);
  if (st.state !== "fight") return null;
  let ax = 0, az = 0;
  for (const f of st.foes) {
    const dx = h.x - f.x, dz = h.z - f.z, d = Math.hypot(dx, dz) || 1e-3;
    const winding = f.mode === "aim" || f.mode === "charge";
    const reach = f.r + HERO.r + (winding ? 1.8 : f.boss ? 1.6 : 0.9);
    if (d < reach) { const k = (reach - d) / reach * 2; ax += dx / d * k; az += dz / d * k; }
    // On a charge line: step off it sideways.
    if (winding) {
      const ahead = dx * f.dx + dz * f.dz, off = dx * f.dz - dz * f.dx;
      if (ahead > 0 && ahead < 6 && Math.abs(off) < f.r + HERO.r + 0.5) { const s = off >= 0 ? 1 : -1; ax += f.dz * s * 1.5; az -= f.dx * s * 1.5; }
    }
  }
  for (const o of st.orbs) {
    const dx = h.x - o.x, dz = h.z - o.z, sp = Math.hypot(o.vx, o.vz) || 1;
    const ahead = (dx * o.vx + dz * o.vz) / sp, off = (dx * o.vz - dz * o.vx) / sp;
    if (ahead < -0.3 || ahead > 3 || Math.abs(off) > HERO.r + 0.45) continue;
    const s = off >= 0 ? 1 : -1;
    ax += o.vz / sp * s * 1.2; az -= o.vx / sp * s * 1.2;
  }
  if (Math.hypot(ax, az) > 0.3) {
    // Away from the walls too, so the archer does not get cornered.
    ax -= clamp(h.x / ROOM.hw, -1, 1) * 0.4; az -= clamp((h.z - (ROOM.top + ROOM.bottom) / 2) / 6, -1, 1) * 0.4;
    const m = Math.hypot(ax, az) || 1;
    return steerTo(self, st, h.x + ax / m * 1.5, h.z + az / m * 1.5, dt);
  }
  const t = nearestFoe(st, h.x, h.z, null);
  if (t && !clearLine(st.boxes, h.x, h.z, t.x, t.z, 0.12)) return steerTo(self, st, t.x, t.z, dt);
  return null;
}
/** The skill the preview's archer takes: heal when hurt, else the first one it likes. */
function botChoice(st) {
  const c = st.choices || [], h = st.hero;
  if (h.hp < h.maxHp * 0.5 && c.indexOf("heal") >= 0) return c.indexOf("heal");
  let best = 0;
  c.forEach((k, i) => { if (BOT_TASTE.indexOf(k) < BOT_TASTE.indexOf(c[best])) best = i; });
  return best;
}
/** Feed play: a tap sets where to walk (the gateway once the gate is open); the stick takes over when used. */
function feedWalk(self, st, stick, inp, dt) {
  if (stick.tapped && self.tapAt) {
    let x = clamp(self.tapAt[0], -ROOM.hw + 0.4, ROOM.hw - 0.4), z = clamp(self.tapAt[2], ROOM.top + 0.4, ROOM.bottom - 0.4);
    if (st.doorOpen && self.tapAt[2] < ROOM.top + 1.2 && Math.abs(self.tapAt[0]) < ROOM.doorHalf + 1.2) { x = 0; z = ROOM.top - 0.6; }
    self.goal = { x, z, t: 4 };
    self.tapAt = null;
  }
  if (inp || stick.held) { self.goal = null; return inp; }
  if (!self.goal) return null;
  self.goal.t -= dt;
  const way = self.goal.t > 0 ? steerTo(self, st, self.goal.x, self.goal.z, dt) : null;
  if (!way) self.goal = null;
  return way;
}

/** Lays out the room's blocks and pools and closes the gate. */
function buildRoom(self, game) {
  const st = self.run;
  for (const b of self.blocks) release(self, b.name, b.a);
  self.blocks = [];
  const pal = PALETTES[st.ci];
  for (const b of st.boxes) {
    const name = b.low ? "Pool" : "Block";
    const a = grab(self, game, name);
    if (!a) continue;
    a.setPosition(b.x, b.low ? 0.02 : 0.55, b.z);
    a.setScale(b.hx * 2, b.low ? 0.06 : 1.1, b.hz * 2);
    a.setColor(b.low ? pal.pool : pal.block);
    self.blocks.push({ name, a });
  }
  if (self.gate) { self.gate.show(); self.gate.setPosition(0, 0, ROOM.top - 0.3); }
  if (self.doorGlow) self.doorGlow.hide();
}

function react(self, me, game, ev) {
  const st = self.run;
  const P = (x, z, y) => [x, y === undefined ? 0.8 : y, z];
  switch (ev.e) {
    case "room":
      buildRoom(self, game);
      game.set("room", ev.n);
      game.flash("#000000", 0.35);
      game.popText(ev.boss ? "BOSS ROOM" : "ROOM " + ev.n, P(0, -3, 2), { color: ev.boss ? "#FF5A4F" : "#FFFFFF", size: 1.2, life: 1.2 });
      if (ev.boss) { game.sound("over", 0.6); game.shake(0.2, 0.5); } else game.sound("whoosh", 0.5);
      break;
    case "boss": game.set("bossOn", true); game.set("bossMax", st.boss ? st.boss.maxHp : 1); game.set("bossHp", st.boss ? st.boss.hp : 1); break;
    case "shoot": game.sound("whoosh", 0.25); if (self.heroA) self.heroA.play("swing", { layer: "upper", speed: 2 }); break;
    case "hit": {
      const f = st.foes.find((x) => x.id === ev.id) || null;
      if (f && f.act) f.act.flash(ev.fire ? "#FFB347" : "#FFFFFF", 0.07);
      game.popText(String(ev.d), P(ev.x, ev.z, 1.6), { color: ev.fire ? "#FF9A3C" : "#FFFFFF", size: 0.45, rise: 0.8, life: 0.5 });
      game.sound("hit", 0.25);
      break;
    }
    case "burn": game.burst(P(ev.x, ev.z, 0.6), { color: "#FF7A1A", color2: "#FFD23C", count: 4, speed: 1, size: 0.12, life: 0.4, gravity: -3 }); break;
    case "kill":
      game.burst(P(ev.x, ev.z, 0.5), { color: ev.kind === "slime" ? "#7BD35A" : ev.kind === "mage" ? "#9A6BFF" : ev.kind === "bat" ? "#5A3A7A" : "#FF9A3C", color2: "#FFFFFF", count: ev.boss ? 60 : 18, speed: ev.boss ? 7 : 4, size: 0.16, shape: "square" });
      game.sound(ev.boss ? "smash" : "pop", ev.boss ? 0.9 : 0.5);
      if (ev.boss) { game.shake(0.5, 0.6); game.flash("#FFFFFF", 0.3); game.slowMotion(0.3, 1); game.set("bossOn", false); game.vibrate(120); }
      else game.vibrate(15);
      game.set("kills", st.kills);
      break;
    case "tell": { const f = st.foes.find((x) => x.id === ev.id); if (f && f.act) f.act.flash("#FF3B30", ev.big ? 0.5 : 0.3); if (ev.big) game.sound("whistle", 0.4); break; }
    case "cast": game.burst(P(ev.x, ev.z, 1.2), { color: "#FF4FD8", count: 8, speed: 2, size: 0.12, life: 0.3 }); game.sound("pop", 0.3); break;
    case "slam": game.shake(0.25, 0.3); game.burst(P(ev.x, ev.z, 0.2), { color: "#FFD9A0", color2: "#FFFFFF", count: 24, speed: 5, size: 0.14 }); game.sound("smash", 0.5); break;
    case "summon": game.popText("Rise!", P(ev.x, ev.z, 2.6), { color: "#FF6A4F", size: 0.7 }); break;
    case "bounce": game.burst(P(ev.x, ev.z, 1), { color: "#7FF6FF", count: 6, speed: 2, size: 0.1, life: 0.25 }); break;
    case "thunk": if (Math.random() < 0.5) game.burst(P(ev.x, ev.z, 0.9), { color: "#E0C9A0", count: 3, speed: 1.2, size: 0.08, life: 0.25 }); break;
    case "hurt":
      game.set("hp", ev.hp);
      if (self.heroA) { self.heroA.flash("#FF3B30", 0.2); self.heroA.play("hit"); }
      game.flash("#FF2A2A", 0.18); game.shake(0.25, 0.25); game.vibrate(60); game.sound("hit", 0.8);
      game.popText("-" + ev.d, P(ev.x, ev.z, 2), { color: "#FF5A4F", size: 0.6 });
      game.postPulse({ vignette: 0.5, saturation: -0.3 }, 0.4);
      break;
    case "cleared":
      game.popText(ev.n % 5 === 0 ? "BOSS DOWN!" : "CLEAR!", P(0, -3, 2.5), { color: "#FFD23C", size: 1.3, life: 1.2 });
      game.sound("clear", 0.8); game.postPulse({ bloom: 0.8 }, 0.6);
      for (let i = 0; i < 5; i++) game.wait(i * 0.1, () => game.burst([game.random(-3, 3), 1.5, game.random(-7, -1)], { color: game.pick(["#FFD23C", "#7CFF6B", "#3DB8FF"]), color2: "#FFFFFF", count: 20, speed: 4, shape: "star" }));
      break;
    case "pick": {
      const names = ev.choices.map((k) => SKILLS[k].name + " · " + SKILLS[k].about);
      game.set("choice1", names[0]); game.set("choice2", names[1]); game.set("choice3", names[2]);
      game.set("pick", 0);
      // The preview's archer picks on its own (the Skills screen would hold the demo).
      if (game.feed.mode === "preview") { self.autoPick = 0.8; break; }
      game.wait(0.05, () => game.showScreen("Skills"));
      break;
    }
    case "skill":
      game.set("skillsText", skillsText(st)); game.set("hp", st.hero.hp); game.set("maxHp", st.hero.maxHp);
      game.popText(ev.name + "!", P(st.hero.x, st.hero.z, 2.4), { color: "#7FF6FF", size: 0.8 });
      game.sound("combo", 0.8); game.burst(P(st.hero.x, st.hero.z, 1), { color: "#7FF6FF", color2: "#FFFFFF", count: 30, speed: 4, shape: "star" });
      if (self.gate) game.tween(self.gate, { position: [0, -2.6, ROOM.top - 0.3] }, 0.6, { ease: "in" });
      if (self.doorGlow) self.doorGlow.show();
      game.popText("Go through the gate ▲", P(0, ROOM.top + 1.5, 1.5), { color: "#7CFF6B", size: 0.55, life: 2 });
      break;
    case "dead":
      if (self.heroA) self.heroA.play("dive");
      game.slowMotion(0.3, 1.2); game.flash("#FF0000", 0.4); game.shake(0.5, 0.6); game.sound("over", 0.9);
      break;
  }
}

function finish(self, game) {
  self.ended = true;
  const st = self.run, h = st.hero;
  game.showControls(false);
  const chapter = st.ci + 1;
  game.set("won", st.won);
  if (st.won) {
    const pct = h.hp / h.maxHp;
    const stars = pct >= 0.7 ? 3 : pct >= 0.35 ? 2 : 1;
    const best = recordLevel(game, chapter, stars, ROOMS * 1000 + Math.round(h.hp), "Cleared · " + Math.round(pct * 100) + "% HP", false);
    game.set("resultTitle", stars === 3 ? "Flawless!" : "Chapter clear!");
    game.set("resultStars", starLine(stars));
    game.set("resultLine1", st.kills + " enemies · " + Math.round(pct * 100) + "% HP" + (best ? " · new best!" : ""));
    game.set("resultLine2", "Stars: 70% HP ★★★ · 35% ★★ · skills " + skillsText(st));
    game.set("canNext", chapter < CHAPTERS.length);
    game.sound("cheer", 0.9); game.postPulse({ bloom: 1.2 }, 1.2);
  } else {
    // A lost run still keeps the furthest room reached, as long as the chapter has no stars yet.
    const d = readProgress(game);
    while (d.s.length < chapter) { d.s.push(0); d.b.push(""); d.v.push(null); }
    const old = Number(d.v[chapter - 1] || 0);
    if (!(Number(d.s[chapter - 1]) > 0) && st.room * 1000 > old) { d.v[chapter - 1] = st.room * 1000; d.b[chapter - 1] = "Best: room " + st.room; game.set("progress", JSON.stringify(d)); }
    game.set("resultTitle", "Fallen in room " + st.room);
    game.set("resultStars", starLine(0));
    game.set("resultLine1", st.kills + " enemies · room " + st.room + " of " + ROOMS);
    game.set("resultLine2", "Stand still to shoot, move to dodge · charging slimes flash red first");
    game.set("canNext", false);
  }
  game.wait(st.won ? 1.8 : 1.4, () => game.showScreen("Results"));
}

behaviour("Arrow run", {
  settings: {},
  start(me, game) {
    const ci = Math.max(0, Math.min(CHAPTERS.length - 1, Math.floor(Number(game.get("level") || 1)) - 1));
    this.run = newRun(ci);
    if (game.feed.mode) this.run.rooms = FEED_ROOMS;
    this.pool = {}; this.blocks = []; this.ended = false; this.picking = false; this.goal = null; this.tapAt = null; this.autoPick = 0;
    this.heroA = game.find("Hero"); this.gate = game.find("Gate"); this.doorGlow = game.find("Door glow"); this.ring = game.find("Target ring");
    const pal = PALETTES[ci];
    for (let i = 1; i <= 28; i++) { const t = game.find("Floor tile " + i); if (t) t.setColor(pal.floor[(Math.floor((i - 1) / 4) + (i - 1) % 4) % 2]); }
    for (const n of ["Wall left", "Wall right", "Wall bottom", "Wall top left", "Wall top right"]) { const w = game.find(n); if (w) w.setColor(pal.wall); }
    game.set("chapterName", (ci + 1) + " · " + CHAPTERS[ci].name);
    game.set("hp", HERO.hp); game.set("maxHp", HERO.hp); game.set("room", 1); game.set("roomCount", this.run.rooms); game.set("kills", 0);
    game.set("bossOn", false); game.set("bossHp", 1); game.set("bossMax", 1); game.set("skillsText", "No skills yet"); game.set("pick", 0);
    game.set("won", false); game.set("canNext", false);
    for (const ev of this.run.events) react(this, me, game, ev);
    this.run.events.length = 0;
    if (game.feed.mode === "preview") game.showControls(false);
    else if (game.feed.mode === "play") game.popText("Tap to walk there · stand still to shoot", [0, 0.8, 0.5], { color: "#FFD23C", size: 0.5, life: 3 });
  },
  update(me, game, dt) {
    const st = this.run;
    if (this.ended) return;
    // A picked skill (the Skills screen sets "pick" to 1, 2 or 3).
    if (st.state === "pick") { const p = Number(game.get("pick") || 0); if (p >= 1) { game.set("pick", 0); chooseSkill(st, p - 1); } }
    if (st.state === "pick" && this.autoPick > 0) { this.autoPick -= dt; if (this.autoPick <= 0) chooseSkill(st, botChoice(st)); }
    const stick = game.joystick("move", { side: "full", radius: 56, color: "#FFFFFF" });
    // The stick's up is the top of the screen: the camera looks towards -z.
    let inp = stick.power > 0 ? { x: stick.x, z: -stick.y } : null;
    if (game.feed.mode === "preview") inp = demoStep(this, st, dt);
    else if (game.feed.mode === "play") inp = feedWalk(this, st, stick, inp, dt);
    stepRun(st, dt, inp);
    const h = st.hero;
    if (this.heroA) { this.heroA.setPosition(h.x, 0, h.z); this.heroA.setRotation(0, h.face, 0); this.heroA.setOpacity(h.inv > 0 && Math.floor(st.t * 12) % 2 ? 0.45 : 1); }
    if (this.ring) { if (h.target) { this.ring.show(); this.ring.setPosition(h.target.x, 0.04, h.target.z); const s = h.target.r * 2.6; this.ring.setScale(s, 0.05, s); } else this.ring.hide(); }
    // Enemies, arrows and orbs: give new ones a look, move them, recycle the gone.
    for (const f of st.foes) {
      if (!f.act) { f.look = LOOK[f.kind]; f.act = grab(this, game, f.look); }
      if (!f.act) continue;
      const hop = f.kind === "slime" || f.kind === "blob" || f.kind === "blobling" ? Math.abs(Math.sin(f.t * 5)) * 0.18 : 0;
      const fly = f.kind === "bat" ? 1.2 + Math.sin(f.t * 6) * 0.15 : 0;
      f.act.setPosition(f.x, hop + fly, f.z);
      f.act.setRotation(0, yawOf(h.x - f.x, h.z - f.z), 0);
      const sq = f.mode === "aim" || f.mode === "cast" || f.mode === "ringTell" ? 0.85 : f.mode === "charge" ? 1.15 : 1 + Math.sin(f.t * 10) * 0.04;
      f.act.setScale(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    }
    for (const a of st.arrows) {
      if (!a.act) { a.look = "Arrow"; a.act = grab(this, game, "Arrow"); }
      if (a.act) { a.act.setPosition(a.x, 0.85, a.z); a.act.setRotation(0, yawOf(a.vx, a.vz), 0); }
    }
    for (const o of st.orbs) {
      if (!o.act) { o.look = "Orb"; o.act = grab(this, game, "Orb"); }
      if (o.act) o.act.setPosition(o.x, 0.75, o.z);
    }
    for (const g of st.gone) if (g.act) { release(this, g.look, g.act); g.act = null; }
    st.gone.length = 0;
    for (const ev of st.events) react(this, me, game, ev);
    st.events.length = 0;
    if (st.boss && st.boss.hp !== this.shownBoss) { this.shownBoss = st.boss.hp; game.set("bossHp", Math.max(0, st.boss.hp)); }
    if (st.over) finish(this, game);
  },
  on: {
    // Feed play: where a short touch landed (a tap walks there); a touch the feed took walks nowhere.
    pointerDown(me, game, p) { this.tapAt = game.feed.mode === "play" && p && p.world ? p.world : null; },
    pointerUp(me, game, p) { if (p && p.cancelled) this.tapAt = null; },
  },
});
`;

// ---------- the project ----------

const POST: PostSettings = { enabled: true, bloom: 0.35, bloomThreshold: 0.75, vignette: 0.35, saturation: 1.12, contrast: 1.06, brightness: 1.0, fringing: 0, sharpen: 0.15 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#D4E4CF', panel: 'rgba(16,28,18,0.86)', gold: '#FFD23C' };
/** The camera that frames the whole room in portrait (tests check nothing falls outside it). */
export const ROOM_CAMERA = { position: [0, 23, 0.9] as [number, number, number], target: [0, 0, -2.3] as [number, number, number], fov: 46 };

function eyes(prefix: string, parent: SceneObject, y: number, z: number, spread: number, size: number): SceneObject[] {
  const out: SceneObject[] = [];
  for (const s of [-1, 1]) {
    out.push(child(prim(`${prefix} eye ${s < 0 ? 'L' : 'R'}`, 'sphere', [s * spread, y, z], [size, size, size * 0.6], '#FFFFFF', { gloss: 0.9 }), parent));
    out.push(child(prim(`${prefix} pupil ${s < 0 ? 'L' : 'R'}`, 'sphere', [s * spread, y, z + size * 0.28], [size * 0.5, size * 0.5, size * 0.3], '#14161B'), parent));
  }
  return out;
}

function enemyTemplates(): SceneObject[] {
  const out: SceneObject[] = [];
  const g = (name: string, about: string) => hidden(newObject('group', name, [0, 0, 0]), about, ['enemy']);
  // Slime: a green jelly that winds up (flashes red) and charges.
  const slime = g('Slime', 'a slime: wanders, flashes red, then charges in a straight line.');
  out.push(slime,
    child(prim('Slime body', 'sphere', [0, 0.36, 0], [0.92, 0.72, 0.92], '#7BD35A', { gloss: 0.85, shadows: true }), slime),
    child(prim('Slime shine', 'sphere', [-0.18, 0.55, 0.12], [0.2, 0.12, 0.2], '#E6FFD9', { unlit: true }), slime),
    ...eyes('Slime', slime, 0.46, 0.33, 0.17, 0.2));
  // Mage: a hooded caster with a glowing staff.
  const mage = g('Mage', 'a hooded mage: keeps its distance and throws orbs.');
  out.push(mage,
    child(prim('Mage robe', 'cone', [0, 0.55, 0], [0.8, 1.1, 0.8], '#6C46E0', { shadows: true }), mage),
    child(prim('Mage head', 'sphere', [0, 1.15, 0], [0.42, 0.42, 0.42], '#2A1E4A'), mage),
    child(prim('Mage hat', 'cone', [0, 1.5, 0], [0.5, 0.6, 0.5], '#4A2FA8'), mage),
    child(prim('Mage eyes', 'box', [0, 1.17, 0.18], [0.24, 0.06, 0.06], '#FF4FD8', { emissive: '#FF4FD8', unlit: true }), mage),
    child(prim('Mage staff', 'cylinder', [0.42, 0.75, 0.1], [0.07, 1.5, 0.07], '#7A5230'), mage),
    child(prim('Mage gem', 'sphere', [0.42, 1.55, 0.1], [0.2, 0.2, 0.2], '#FF4FD8', { emissive: '#FF4FD8', unlit: true }), mage));
  // Blob and its small halves.
  const blob = g('Blob', 'a big blob: splits in two when it pops.');
  out.push(blob,
    child(prim('Blob body', 'sphere', [0, 0.5, 0], [1.15, 1.0, 1.15], '#FF9A3C', { gloss: 0.8, shadows: true }), blob),
    ...eyes('Blob', blob, 0.66, 0.42, 0.22, 0.24));
  const bling = g('Blobling', 'a blobling: half a blob, quick.');
  out.push(bling,
    child(prim('Blobling body', 'sphere', [0, 0.3, 0], [0.66, 0.58, 0.66], '#FFB25C', { gloss: 0.8, shadows: true }), bling),
    ...eyes('Blobling', bling, 0.38, 0.24, 0.12, 0.14));
  // Bat: flies over pools.
  const bat = g('Bat', 'a bat: zig-zags in and flies over the pools.');
  out.push(bat,
    child(prim('Bat body', 'sphere', [0, 0, 0], [0.5, 0.45, 0.5], '#4A2E66', { shadows: true }), bat),
    child(prim('Bat wing L', 'box', [-0.45, 0.05, 0], [0.55, 0.05, 0.35], '#2E1A44', { rot: [0, 0, 18] }), bat),
    child(prim('Bat wing R', 'box', [0.45, 0.05, 0], [0.55, 0.05, 0.35], '#2E1A44', { rot: [0, 0, -18] }), bat),
    child(prim('Bat eyes', 'box', [0, 0.06, 0.22], [0.22, 0.06, 0.05], '#FFD23C', { emissive: '#FFD23C', unlit: true }), bat));
  // Golem boss.
  const golem = g('Golem', 'the golem boss: rings of orbs and a charge.');
  out.push(golem,
    child(prim('Golem body', 'box', [0, 1.0, 0], [1.8, 1.5, 1.3], '#8A8F99', { shadows: true, gloss: 0.15 }), golem),
    child(prim('Golem head', 'box', [0, 2.0, 0.1], [1.0, 0.7, 0.9], '#9AA0AA', { shadows: true }), golem),
    child(prim('Golem eyes', 'box', [0, 2.05, 0.56], [0.6, 0.12, 0.05], '#FF6A2A', { emissive: '#FF6A2A', unlit: true }), golem),
    child(prim('Golem arm L', 'box', [-1.15, 0.9, 0.1], [0.5, 1.4, 0.55], '#7A7F89', { shadows: true }), golem),
    child(prim('Golem arm R', 'box', [1.15, 0.9, 0.1], [0.5, 1.4, 0.55], '#7A7F89', { shadows: true }), golem),
    child(prim('Golem moss', 'box', [0, 1.78, -0.1], [1.7, 0.12, 1.2], '#6DAA5C'), golem));
  // Ember King boss.
  const king = g('Ember King', 'the Ember King: orb spirals, fans and summoned slimes.');
  out.push(king,
    child(prim('King body', 'sphere', [0, 0.95, 0], [2.1, 1.8, 2.1], '#E5383B', { gloss: 0.7, shadows: true }), king),
    child(prim('King crown', 'cylinder', [0, 1.95, 0], [1.0, 0.35, 1.0], '#FFC93C', { emissive: '#7A5A00', gloss: 0.9 }), king),
    ...[0, 72, 144, 216, 288].map((d, i) => child(prim(`King crown spike ${i + 1}`, 'cone', [Math.sin(d * Math.PI / 180) * 0.42, 2.3, Math.cos(d * Math.PI / 180) * 0.42], [0.22, 0.4, 0.22], '#FFC93C', { emissive: '#7A5A00' }), king)),
    ...eyes('King', king, 1.2, 0.88, 0.4, 0.36));
  return out;
}

function arrowTemplate(): SceneObject[] {
  const a = hidden(newObject('group', 'Arrow', [0, 0, 0]), 'an arrow (pooled; flies along its +Z).', ['arrow']);
  return [a,
    child(prim('Arrow shaft', 'box', [0, 0, 0], [0.06, 0.06, 0.85], '#C9A46A', { batch: true }), a),
    child(prim('Arrow tip', 'cone', [0, 0, 0.48], [0.14, 0.2, 0.14], '#E8ECF2', { batch: true, rot: [90, 0, 0], gloss: 0.9 }), a),
    child(prim('Arrow feathers', 'box', [0, 0, -0.38], [0.18, 0.03, 0.18], '#FF5A4F', { batch: true }), a),
  ];
}

function hero(name: string, pos: [number, number, number]): SceneObject[] {
  const h = newObject('character', name, pos);
  h.character = { preset: 'runner', colors: { skin: '#F0C8A0', shirt: '#2F9E5A', pants: '#6B4A2E', hair: '#E8B04A', accent: '#FFD23C' }, height: 1.5, prop: 'none' };
  h.physics = undefined;
  h.behaviours = [newBehaviour('builtin', 'animator', 'Animator', {})];
  h.tags = ['player'];
  h.about = 'The archer. The Arrow run script walks them with the joystick; standing still they shoot.';
  const bow = prim(`${name} bow`, 'torus', [0.28, 0.85, 0.28], [0.75, 0.75, 0.75], '#8A5A2B', { rot: [0, 90, 0] });
  bow.scale = [0.62, 0.62, 0.62];
  bow.parent = h.id;
  const quiver = child(prim(`${name} quiver`, 'cylinder', [-0.12, 0.95, -0.22], [0.18, 0.5, 0.18], '#7A4A22', { rot: [20, 0, 0] }), h);
  return [h, bow, quiver];
}

function playScene(script: { id: string; name: string }, hudId: string): Scene {
  const s = newScene('Play', '3d');
  s.look = 'sunny';
  s.lookOverrides = { sky: '#1A2A1A', horizon: '#2A3A2A', ambient: '#C8D2C0', sun: '#FFF3DA', sunIntensity: 2.0, shadows: true, fog: false, exposure: 1.35, toneMapping: 'aces' };
  s.post = { ...POST };
  s.floorY = null; s.gravity = 0; s.transition = 'fade';
  s.about = 'One room of the chapter. The Arrow run script tints it for the chapter, lays out blocks and pools, and spawns the enemies, arrows and orbs from the hidden templates.';
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = ROOM_CAMERA.position;
  const dz = ROOM_CAMERA.target[2] - ROOM_CAMERA.position[2], dy = ROOM_CAMERA.target[1] - ROOM_CAMERA.position[1];
  cam.rotation = [Math.round(Math.atan2(dy, -dz) * 180 / Math.PI * 100) / 100, 0, 0];
  cam.camera = { fov: ROOM_CAMERA.fov, ortho: false, orthoHeight: 8, near: 0.5, far: 80, main: true, clearColor: '#1A2A1A' };
  cam.about = 'Looks almost straight down on the room; the whole room fits the portrait screen.';
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.light = { type: 'directional', color: '#FFF3DA', intensity: 2.0, shadows: true };
  sun.rotation = [-62, 25, 0];
  const { hw, top, bottom, doorHalf } = ROOM;
  const W = hw * 2, L = bottom - top, cz = (top + bottom) / 2;
  // The floor: 4 × 7 tiles, tinted per chapter by the script.
  const tiles: SceneObject[] = [];
  const tw = W / 4, tl = L / 7;
  let n = 0;
  for (let r = 0; r < 7; r++) for (let c = 0; c < 4; c++) {
    n++;
    tiles.push(prim(`Floor tile ${n}`, 'box', [-hw + tw * (c + 0.5), -0.1, top + tl * (r + 0.5)], [tw, 0.2, tl], (r + c) % 2 ? '#79B465' : '#6CA65A', { gloss: 0.1, batch: false }));
  }
  const under = prim('Under floor', 'box', [0, -0.5, cz], [W + 30, 0.4, L + 40], '#0F1A0F', { gloss: 0.05 });
  under.about = 'The dark ground around the room.';
  const wallH = 1.3, T = 0.6;
  const walls = [
    prim('Wall left', 'box', [-hw - T / 2, wallH / 2, cz], [T, wallH, L + T * 2], '#6B5640', { shadows: true }),
    prim('Wall right', 'box', [hw + T / 2, wallH / 2, cz], [T, wallH, L + T * 2], '#6B5640', { shadows: true }),
    prim('Wall bottom', 'box', [0, wallH / 2, bottom + T / 2], [W, wallH, T], '#6B5640', { shadows: true }),
    prim('Wall top left', 'box', [-(hw + doorHalf) / 2, wallH / 2, top - T / 2], [hw - doorHalf, wallH, T], '#6B5640', { shadows: true }),
    prim('Wall top right', 'box', [(hw + doorHalf) / 2, wallH / 2, top - T / 2], [hw - doorHalf, wallH, T], '#6B5640', { shadows: true }),
  ];
  for (const w of walls) w.about = 'A wall of the room (tinted per chapter).';
  const posts = [-1, 1].map((sx) => prim(`Gate post ${sx < 0 ? 'L' : 'R'}`, 'box', [sx * (doorHalf + 0.15), 1.0, top - 0.3], [0.4, 2.0, 0.8], '#C9B48A', { shadows: true }));
  const gateParts: SceneObject[] = [];
  for (let i = 0; i < 5; i++) gateParts.push(prim(`Gate bar ${i + 1}`, 'box', [-0.8 + i * 0.4, 0.75, 0], [0.12, 1.5, 0.12], '#3A3F4A', { metal: 0.6, gloss: 0.6 }));
  gateParts.push(prim('Gate rail', 'box', [0, 1.3, 0], [2.0, 0.14, 0.14], '#3A3F4A', { metal: 0.6, gloss: 0.6 }));
  const gate = group('Gate', [0, 0, top - 0.3], gateParts, 'The gate: closed while enemies are left; it sinks once you pick a skill.');
  const glow = prim('Door glow', 'box', [0, 0.02, top - 0.4], [doorHalf * 2, 0.04, 1.0], '#7CFF6B', { emissive: '#3FCF3A', unlit: true });
  glow.visible = true; glow.about = 'Glows on the open gateway.';
  const ring = prim('Target ring', 'torus', [0, -40, 0], [1, 0.05, 1], '#FF3B30', { emissive: '#FF3B30', unlit: true });
  ring.about = 'The red ring under the enemy you are aiming at.';
  const torches = [-1, 1].flatMap((sx) => [
    prim(`Torch ${sx < 0 ? 'L' : 'R'}`, 'cylinder', [sx * (doorHalf + 0.15), 2.2, top - 0.1], [0.12, 0.4, 0.12], '#5A3A1E'),
    prim(`Torch flame ${sx < 0 ? 'L' : 'R'}`, 'sphere', [sx * (doorHalf + 0.15), 2.5, top - 0.1], [0.26, 0.36, 0.26], '#FFB347', { emissive: '#FF7A1A', unlit: true }),
  ]);
  const templates: SceneObject[] = [
    ...enemyTemplates(), ...arrowTemplate(),
    hidden(prim('Orb', 'sphere', [0, 0, 0], [0.42, 0.42, 0.42], '#FF4FD8', { emissive: '#FF4FD8', unlit: true, batch: true }), 'an enemy orb (pooled).', ['orb']),
    hidden(prim('Block', 'box', [0, 0, 0], [1, 1, 1], '#8E9478', { shadows: true, gloss: 0.15 }), 'a stone block (scaled to size per room).'),
    hidden(prim('Pool', 'box', [0, 0, 0], [1, 0.06, 1], '#3BA4D9', { gloss: 0.95 }), 'a pool: you walk round it, arrows and bats pass over.'),
  ];
  const run = newObject('group', 'Run', [0, 0, 0]);
  run.about = 'Runs the chapter: the Arrow run script.';
  run.behaviours = [newBehaviour('script', script.id, script.name, {})];
  s.objects.push(under, ...tiles, ...walls, ...posts, ...gate, glow, ...torches, ring, ...hero('Hero', [0, 0, ROOM.startZ]), ...templates, run);
  s.hud = [hudId];
  s.rules = [
    saveProgressRule(),
    rule('Low health', 'run', [when('varCompare', { name: 'hp', op: 'lte', value: 25 }), when('varCompare', { name: 'hp', op: 'gt', value: 0 })], [act('postPulse', { vignette: 0.5, saturation: -0.3, seconds: 0.8 }), act('vibrate', { ms: 25 })], 'Low on health: the screen darkens at the edges.'),
  ];
  return s;
}

export function arrowHeroProject(): Project {
  const p = newProject('Arrow Hero', '3d');
  p.example = 'arrowhero';
  p.settings.ui = { theme: 'arcade', primary: '#2F9E5A', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(16,28,18,0.9)', radius: 14 };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('chapterName', ''), newVariable('room', 1), newVariable('roomCount', ROOMS_PER_CHAPTER), newVariable('kills', 0), newVariable('hp', HERO.hp), newVariable('maxHp', HERO.hp),
    newVariable('bossOn', false), newVariable('bossHp', 1), newVariable('bossMax', 1), newVariable('skillsText', ''),
    newVariable('pick', 0), newVariable('choice1', ''), newVariable('choice2', ''), newVariable('choice3', ''),
  ];
  const script = newScript('Arrow run', 'developer', ARROW_RUN_SOURCE);
  script.steps = [
    'Tint the room for the chapter, lay out its blocks and pools, spawn its enemies (a boss every fifth room).',
    'Drag anywhere: a floating joystick walks the archer. Let go and they face the nearest enemy and shoot on their own.',
    'Slimes flash red and charge, mages throw orbs, blobs split, bats fly over pools; touching an enemy or an orb costs health.',
    'A cleared room offers three skills: multishot, ricochet, piercing, fire arrows, quick draw, heal (and more once those are full).',
    'The gate sinks: walk through it to the next room. Ten rooms clear the chapter; stars by health left; the furthest room is saved.',
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each chapter tile from the saved progress: stars, best line, lock.', 'Tap an open chapter to play it.'];
  picker.settings = [{ key: 'count', label: 'Chapters', value: CHAPTERS.length, min: 1, max: 12, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Run HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{chapterName}', anchor: 'top', align: 'left', size: 'small', color: '#D4E4CF' }),
    el({ type: 'text', text: 'Room {room}/{roomCount}', anchor: 'top', align: 'left', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '♥ {hp}', anchor: 'top', align: 'center', color: '#FF7A7A' }),
    el({ type: 'bar', bind: 'hp', maxVar: 'maxHp', anchor: 'top', align: 'center', color: '#5BE06A' }),
    el({ type: 'text', text: 'BOSS', anchor: 'top', align: 'center', size: 'small', color: '#FF5A4F', showWhen: { name: 'bossOn', op: 'eq', value: true } }),
    el({ type: 'bar', bind: 'bossHp', maxVar: 'bossMax', anchor: 'top', align: 'center', color: '#FF3B30', showWhen: { name: 'bossOn', op: 'eq', value: true } }),
    el({ type: 'text', text: '{skillsText}', anchor: 'bottom', align: 'center', size: 'small', color: '#FFD23C' }),
    el({ type: 'text', text: 'Drag to move · let go to shoot', anchor: 'bottom', align: 'center', size: 'small', color: '#D4E4CF', showWhen: { name: 'room', op: 'lte', value: 1 } }),
  ];
  const skills = newScreen('Skills', 'overlay');
  skills.pausesGame = true;
  skills.background = 'rgba(10,20,12,0.82)';
  const pickBtn = (n: number) => el({ type: 'button', text: `{choice${n}}`, anchor: 'center', size: 'big', actions: [act('setVar', { name: 'pick', value: n }), act('playSound', { preset: 'select' }), act('hideScreen', { screen: 'Skills' })] });
  skills.elements = [
    el({ type: 'text', text: 'Room cleared!', anchor: 'center', size: 'huge', color: '#FFD23C' }),
    el({ type: 'text', text: 'Choose a skill', anchor: 'center', color: '#D4E4CF' }),
    pickBtn(1), pickBtn(2), pickBtn(3),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{chapterName} · room {room}', anchor: 'center', color: '#D4E4CF' }), el({ type: 'text', text: '{skillsText}', anchor: 'center', size: 'small', color: '#FFD23C' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Chapters', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'ARROW HERO', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Move to dodge · stand still to shoot', anchor: 'top', color: '#FFD23C' }),
    el({ type: 'text', text: 'Clear rooms, pick skills, beat the bosses', anchor: 'bottom', size: 'small', color: '#D4E4CF' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
  ];
  p.screens = [hud, skills, pause, results, levelsHudScreen, menuScreen];

  const play = playScene(script, hud.id);

  // ---- chapters: a 2D level select ----
  const tiles = levelTiles(CHAPTERS.map((c) => c.name), {
    w: 5.6, h: 2.5, gap: 0.45, cols: 1, center: [0, -0.6], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFD23C', info: '#E6F2E0',
    labelSize: 0.5, starsSize: 0.5, infoSize: 0.32, labelY: 0.55, starsY: -0.3, infoY: -0.85, sub: { color: '#D4E4CF', size: 0.26, y: 0.12 },
  }, lockArt.id, CHAPTERS.map((_, i) => `Chapter ${i + 1} · 10 rooms · 2 bosses`));
  const levels = levelsScene('#16261A', 8.2, { ...POST, bloom: 0.3 }, tiles, picker, { count: CHAPTERS.length, playScene: 'Play', tileColor: '#2F9E5A', doneColor: '#3B7A4A', lockedColor: '#2A3A2E', perfectColor: '#C99A1A' }, levelsHudScreen.id);

  // ---- menu: the archer in a sunny clearing with slimes bobbing about ----
  const menu = newScene('Menu', '3d');
  menu.look = 'sunny';
  menu.lookOverrides = { sky: '#7CC8F2', horizon: '#D8F0FF', ambient: '#C8E0C0', sun: '#FFF3DA', sunIntensity: 2.1, shadows: true, fog: true, fogColor: '#BFE3D0', fogStart: 25, fogEnd: 70, exposure: 1.0, toneMapping: 'aces' };
  menu.post = { ...POST, bloom: 0.4, vignette: 0.4 };
  menu.floorY = null; menu.gravity = 0;
  const mcam = menu.objects.find((o) => o.kind === 'camera')!;
  mcam.position = [0, 3.0, 7.5];
  mcam.rotation = [-14, 0, 0];
  mcam.camera = { fov: 55, ortho: false, orthoHeight: 8, near: 0.1, far: 120, main: true, clearColor: '#7CC8F2' };
  const mground = menu.objects.find((o) => o.name === 'Ground')!;
  mground.render!.material = { color: '#6CA65A' };
  mground.scale = [80, 0.1, 80];
  mground.physics = undefined;
  const mh = hero('Hero', [0, 0, 1.6]);
  mh[0].rotation = [0, 20, 0];
  const mslimes: SceneObject[] = [];
  [[-1.8, -0.5, 0.6], [1.9, -1.2, 0.9], [-0.6, -3.2, 1.2]].forEach(([x, z, sp], i) => {
    const sg = newObject('group', `Menu slime ${i + 1}`, [x, 0, z]);
    sg.rotation = [0, -x * 12, 0];
    sg.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.25, speed: sp })];
    mslimes.push(sg, child(prim(`Menu slime ${i + 1} body`, 'sphere', [0, 0.36, 0], [0.92, 0.72, 0.92], i === 2 ? '#FF9A3C' : '#7BD35A', { gloss: 0.85, shadows: true }), sg), ...eyes(`Menu slime ${i + 1}`, sg, 0.46, 0.33, 0.17, 0.2));
  });
  const trees: SceneObject[] = [];
  [[-4.2, -5], [4.5, -6.5], [-6, -10], [2.2, -11], [6.5, -2.5], [-5.5, -1]].forEach(([x, z], i) => {
    const tg = newObject('group', `Tree ${i + 1}`, [x, 0, z]);
    trees.push(tg,
      child(prim(`Tree ${i + 1} trunk`, 'cylinder', [0, 1.0, 0], [0.4, 2.0, 0.4], '#7A5230', { shadows: true }), tg),
      child(prim(`Tree ${i + 1} crown`, 'sphere', [0, 2.6, 0], [2.4, 2.2, 2.4], i % 2 ? '#3E8E5A' : '#4FA868', { shadows: true }), tg));
  });
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: CHAPTERS.length, playScene: 'Play' })];
  menu.objects.push(...mh, ...mslimes, ...trees, counter);
  menu.hud = [menuScreen.id];
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'whoosh', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
