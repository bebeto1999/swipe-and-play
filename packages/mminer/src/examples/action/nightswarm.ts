/**
 * Night Swarm: a top-down 2D survival night in portrait. Drag anywhere to walk (a floating
 * joystick); your weapons fire on their own: magic bolts at the nearest foe, a whip across your
 * sides, knives orbiting you, a holy aura, zaps from the sky. Bats, slimes, bee swarms, wraiths and
 * brutes pour in from the dark, more every minute. Fallen foes drop gems; enough gems and you level
 * up and choose an upgrade (a new weapon, a weapon level or a passive item). A weapon at level 5
 * with its matching item evolves (Blood Lash, Star Volley, Blade Storm, Sanctum, Thunder Crown).
 * Elites at 3, 6 and 9 minutes drop chests; at 10:00 the Night Lord comes. Beat it to see dawn.
 * Three nights (stages); stars and your longest survival are saved.
 *
 * Built the studio way: the field, border, decor, hero and HP bar are scene objects; every enemy,
 * bolt, knife, slash, zap, gem and chest is a hidden template the "Night run" developer script
 * pools (grab / release, never destroyed); the night itself is a plain simulation (NIGHT_CORE) the
 * tests play with a bot. HUD, pause, level-up choice and results are screens.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject } from '../../core/schema';
import { LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad, resultsScreen, rule, saveProgressRule, when, type ScreenColors } from '../arcadekit';
import { animSprite, packImage, sprite } from '../levelkit';
import { ACTION_JS, prim } from './kit';

// ---------- the night (no engine calls; the tests play it too) ----------

export const ARENA = { hw: 15, hh: 22 };
export const HERO = { r: 0.32, speed: 3.4, hp: 100, pickup: 1.6 };
/** Length of a night in seconds (the Night Lord comes at the end). */
export const NIGHT = 600;
/** What the camera shows (ortho half height 9 on a 390 × 844 screen). */
export const VIEW = { halfW: 4.16, halfH: 9 };

export interface StageSpec { name: string; seed: number; hpK: number; dmgK: number; rateK: number; capK: number; speedK: number; ground: string; patch: string; border: string; bg: string }
export const STAGES: StageSpec[] = [
  { name: 'Moonlit Meadow', seed: 4111, hpK: 1.0, dmgK: 1.0, rateK: 1.0, capK: 1.0, speedK: 1.0, ground: '#1F3B2C', patch: '#2A5038', border: '#9AA89A', bg: '#0C1611' },
  { name: 'Bone Crypt', seed: 5227, hpK: 1.5, dmgK: 1.2, rateK: 1.3, capK: 1.2, speedK: 1.12, ground: '#2A2540', patch: '#383258', border: '#B8B0D0', bg: '#100D1C' },
  { name: 'Ash Wastes', seed: 6343, hpK: 2.1, dmgK: 1.4, rateK: 1.6, capK: 1.35, speedK: 1.22, ground: '#3A2621', patch: '#4E322A', border: '#C8A898', bg: '#190E0B' },
];

export const FOES = {
  bat: { hp: 5, speed: 2.2, r: 0.28, dmg: 5, xp: 1 },
  slime: { hp: 12, speed: 1.3, r: 0.3, dmg: 7, xp: 1 },
  bee: { hp: 7, speed: 3.4, r: 0.24, dmg: 4, xp: 1 },
  wraith: { hp: 26, speed: 1.9, r: 0.36, dmg: 9, xp: 2 },
  brute: { hp: 80, speed: 1.05, r: 0.55, dmg: 14, xp: 5 },
  elite: { hp: 420, speed: 1.35, r: 0.75, dmg: 18, xp: 20 },
  lord: { hp: 3200, speed: 1.45, r: 1.2, dmg: 22, xp: 0 },
};

export const WEAPONS: Record<string, { name: string; about: string; up: string; item: string; evo: string; evoAbout: string }> = {
  bolt: { name: 'Magic Bolt', about: 'shoots the nearest foe', up: 'more bolts, more damage', item: 'hourglass', evo: 'Star Volley', evoAbout: 'a stream of piercing stars' },
  whip: { name: 'Night Whip', about: 'lashes left and right', up: 'wider, harder lash', item: 'heart', evo: 'Blood Lash', evoAbout: 'huge lash that heals you' },
  knives: { name: 'Orbit Knives', about: 'knives circle you', up: 'more knives, more damage', item: 'wings', evo: 'Blade Storm', evoAbout: 'six fast blades' },
  aura: { name: 'Holy Aura', about: 'burns foes close to you', up: 'bigger, stronger aura', item: 'armor', evo: 'Sanctum', evoAbout: 'wide aura that slows foes' },
  zap: { name: 'Sky Zap', about: 'lightning on random foes', up: 'more zaps, more damage', item: 'candle', evo: 'Thunder Crown', evoAbout: 'four big strikes a second' },
};
export const ITEMS: Record<string, { name: string; about: string }> = {
  heart: { name: 'Big Heart', about: '+20 max health' },
  hourglass: { name: 'Hourglass', about: 'weapons fire 8% faster' },
  wings: { name: 'Swift Wings', about: '+10% move speed' },
  armor: { name: 'Iron Skin', about: 'take 1 less damage' },
  candle: { name: 'Candle', about: '+12% weapon area' },
  magnet: { name: 'Magnet', about: 'pick gems up from further' },
};

export const NIGHT_CORE = `// ---- Night Swarm core: the hero, the swarm, weapons, gems, level-ups ----
const ARENA = ${JSON.stringify(ARENA)};
const HERO = ${JSON.stringify(HERO)};
const NIGHT = ${NIGHT};
const VIEW = ${JSON.stringify(VIEW)};
const STAGES = ${JSON.stringify(STAGES.map(({ name, seed, hpK, dmgK, rateK, capK, speedK }) => ({ name, seed, hpK, dmgK, rateK, capK, speedK })))};
const FOES = ${JSON.stringify(FOES)};
const WEAPONS = ${JSON.stringify(WEAPONS)};
const ITEMS = ${JSON.stringify(ITEMS)};
const MAX_WEAPONS = 4, MAX_ITEMS = 4, WEAPON_MAX = 5, ITEM_MAX = 3;

function needFor(lv) { return Math.round(4 + (lv - 1) * 2.6 + (lv - 1) * (lv - 1) * 0.1); }
function newRun(si) {
  const S = STAGES[si];
  return {
    si, S, rnd: rng(S.seed), t: 0, over: false, won: false, state: "play",
    hero: { x: 0, y: 0, hp: HERO.hp, maxHp: HERO.hp, face: 1, moving: false },
    foes: [], shots: [], gems: [], drops: [], events: [], gone: [], slashes: [], zaps: [],
    weapons: { bolt: 1 }, evolved: {}, items: {}, cds: { bolt: 0.6, whip: 0.3, zap: 1.0, aura: 0 },
    knifeA: 0, xp: 0, lv: 1, need: needFor(1), pending: 0, choices: null, kills: 0, nextId: 1, spawnT: 0,
    elites: [180, 360, 540], swarms: [80, 170, 260, 350, 440, 530], rings: [125, 305, 485],
    boss: null, bossSpawned: false, might: 0, hurtAcc: 0, hurtT: 0, grid: new Map(), night: NIGHT, lordK: 1,
  };
}
function minute(st) { return st.t / 60; }
function addFoe(st, kind, x, y, vx, vy) {
  const K = FOES[kind];
  const grow = kind === "lord" ? 1 : 1 + minute(st) * 0.13;
  const hp = Math.round(K.hp * grow * st.S.hpK * (kind === "lord" ? st.lordK : 1));
  const f = { id: st.nextId++, kind, x, y, r: K.r, hp, maxHp: hp, speed: K.speed * st.S.speedK * (0.9 + st.rnd() * 0.2), dmg: Math.round(K.dmg * st.S.dmgK),
    hitCd: 0, knifeCd: 0, kx: 0, ky: 0, t: st.rnd() * 6, vx: vx || 0, vy: vy || 0, mode: "walk", modeT: 2 + st.rnd() * 2, dx: 0, dy: 0, act: null, look: null };
  st.foes.push(f);
  return f;
}
/** A point just outside the camera view, inside the arena. */
function spawnSpot(st) {
  const h = st.hero;
  let x = 0, y = 0;
  for (let i = 0; i < 8; i++) {
    const side = Math.floor(st.rnd() * 4), ex = VIEW.halfW + 1.2, ey = VIEW.halfH + 1.2;
    if (side < 2) { x = h.x + (side ? ex : -ex); y = h.y + (st.rnd() * 2 - 1) * ey; }
    else { y = h.y + (side === 2 ? ey : -ey); x = h.x + (st.rnd() * 2 - 1) * ex; }
    x = clamp(x, -ARENA.hw + 0.5, ARENA.hw - 0.5); y = clamp(y, -ARENA.hh + 0.5, ARENA.hh - 0.5);
    if (Math.abs(x - h.x) > VIEW.halfW + 0.4 || Math.abs(y - h.y) > VIEW.halfH + 0.4) break;
  }
  return { x, y };
}
function spawnRate(st) { return st.bossSpawned ? 0.7 : (0.9 + minute(st) * 0.55) * st.S.rateK; }
function foeCap(st) { return st.bossSpawned ? 40 : Math.min(170, Math.round((22 + minute(st) * 14) * st.S.capK)); }
function pickKind(st) {
  const m = minute(st), r = st.rnd();
  if (m < 1.5) return r < 0.6 ? "bat" : "slime";
  if (m < 3) return r < 0.45 ? "bat" : "slime";
  if (m < 4.5) return r < 0.35 ? "bat" : r < 0.75 ? "slime" : "wraith";
  if (m < 7) return r < 0.3 ? "bat" : r < 0.6 ? "slime" : r < 0.88 ? "wraith" : "brute";
  return r < 0.25 ? "bat" : r < 0.5 ? "slime" : r < 0.82 ? "wraith" : "brute";
}

// ---- weapons ----
function wstat(st, k) {
  const lv = st.weapons[k] || 0, evo = !!st.evolved[k];
  const cdK = Math.pow(0.92, st.items.hourglass || 0), area = 1 + 0.12 * (st.items.candle || 0), dmgK = 1 + 0.1 * st.might;
  switch (k) {
    case "bolt": return evo ? { cd: 0.16 * cdK, n: 1, dmg: 24 * dmgK, pierce: 2, speed: 12 } : { cd: (1.15 - 0.1 * lv) * cdK, n: 1 + Math.floor(lv / 2), dmg: (10 + 3 * lv) * dmgK, pierce: lv >= 4 ? 1 : 0, speed: 9 };
    case "whip": return evo ? { cd: 1.0 * cdK, dmg: 45 * dmgK, w: 4.2 * area, h: 1.1 * area, sides: 2, heal: 1 } : { cd: (1.4 - 0.06 * lv) * cdK, dmg: (12 + 5 * lv) * dmgK, w: (2.4 + 0.25 * lv) * area, h: 0.8 * area, sides: lv >= 2 ? 2 : 1, heal: 0 };
    case "knives": return evo ? { n: 6, r: 1.9 * area, spin: 4.6, dmg: 20 * dmgK, hit: 0.35 } : { n: [0, 2, 2, 3, 3, 4][lv], r: (1.25 + 0.05 * lv) * area, spin: 3.2, dmg: (6 + 2.5 * lv) * dmgK, hit: 0.45 };
    case "aura": return evo ? { r: 2.5 * area, dmg: 16 * dmgK, tick: 0.4, slow: 0.45 } : { r: (1.05 + 0.12 * lv) * area, dmg: (4 + 2 * lv) * dmgK, tick: 0.5, slow: 0 };
    case "zap": return evo ? { cd: 0.9 * cdK, n: 4, dmg: 70 * dmgK, splash: 1.6 * area } : { cd: (2.5 - 0.2 * lv) * cdK, n: 1 + Math.floor(lv / 2), dmg: (25 + 8 * lv) * dmgK, splash: (0.7 + 0.05 * lv) * area };
  }
  return null;
}
function onScreen(st, f) { return Math.abs(f.x - st.hero.x) < VIEW.halfW + 0.3 && Math.abs(f.y - st.hero.y) < VIEW.halfH - 0.5; }
function hurtFoe(st, f, d, kx, ky) {
  if (f.hp <= 0) return;
  d = Math.round(d);
  f.hp -= d;
  if (f.kind !== "lord" && f.kind !== "elite") { f.kx += kx || 0; f.ky += ky || 0; }
  st.events.push({ e: "hit", id: f.id, d, x: f.x, y: f.y });
  if (f.hp <= 0) killFoe(st, f);
}
function killFoe(st, f) {
  const i = st.foes.indexOf(f);
  if (i >= 0) st.foes.splice(i, 1);
  st.gone.push(f);
  st.kills++;
  st.events.push({ e: "kill", kind: f.kind, x: f.x, y: f.y, boss: f.kind === "lord", elite: f.kind === "elite" });
  const K = FOES[f.kind];
  if (K.xp) dropGem(st, f.x, f.y, K.xp + Math.floor(minute(st) / 4));
  if (f.kind === "elite") st.drops.push({ id: st.nextId++, kind: "chest", x: f.x, y: f.y, act: null });
  if (f.kind === "brute" && st.rnd() < 0.12) st.drops.push({ id: st.nextId++, kind: "heart", x: f.x, y: f.y, act: null });
  if (f.kind === "lord") { st.boss = null; st.won = true; st.over = true; st.events.push({ e: "won" }); }
}
function dropGem(st, x, y, v) {
  if (st.gems.length >= 240) {
    // Too many on the floor: the oldest gem soaks the value up (it turns green, then red).
    const g = st.gems[0]; g.v += v; return;
  }
  st.gems.push({ x, y, v, pull: false, act: null, look: null });
}
function hurtHero(st, d) {
  const h = st.hero;
  if (h.hp <= 0) return;
  d = Math.max(1, d - (st.items.armor || 0));
  h.hp = Math.max(0, h.hp - d);
  st.hurtAcc += d;
  if (h.hp <= 0) { st.over = true; st.won = false; st.events.push({ e: "dead" }); }
}
function heal(st, n) { const h = st.hero; const before = h.hp; h.hp = Math.min(h.maxHp, h.hp + n); return h.hp - before; }
function nearest(st, x, y, maxD, skip) {
  let best = null, bd = maxD * maxD;
  for (const f of st.foes) {
    if (skip && skip.indexOf(f) >= 0) continue;
    const d = (f.x - x) * (f.x - x) + (f.y - y) * (f.y - y);
    if (d < bd) { bd = d; best = f; }
  }
  return best;
}
function fireWeapons(st, dt) {
  const h = st.hero;
  // Magic bolt: at the nearest foes.
  if (st.weapons.bolt) {
    const s = wstat(st, "bolt");
    st.cds.bolt -= dt;
    if (st.cds.bolt <= 0) {
      const used = [];
      for (let i = 0; i < s.n; i++) {
        const f = nearest(st, h.x, h.y, 9.5, used) || used[0];
        if (!f) break;
        used.push(f);
        const dx = f.x - h.x, dy = f.y - h.y, d = Math.hypot(dx, dy) || 1, sp = (i - (s.n - 1) / 2) * 0.08;
        const ux = dx / d - dy / d * sp, uy = dy / d + dx / d * sp;
        st.shots.push({ id: st.nextId++, x: h.x, y: h.y + 0.25, vx: ux * s.speed, vy: uy * s.speed, dmg: s.dmg, pierce: s.pierce, life: 1.3, hit: [], evo: !!st.evolved.bolt, act: null, look: null });
      }
      if (used.length) { st.cds.bolt = s.cd; st.events.push({ e: "bolt" }); } else st.cds.bolt = 0.1;
    }
  }
  // Whip: a lash across the hero's side (both sides from level 2).
  if (st.weapons.whip) {
    const s = wstat(st, "whip");
    st.cds.whip -= dt;
    if (st.cds.whip <= 0) {
      st.cds.whip = s.cd;
      let healed = 0;
      for (let k = 0; k < s.sides; k++) {
        const side = k === 0 ? h.face : -h.face;
        const cx = h.x + side * (s.w / 2 + 0.15), cy = h.y + 0.15 + k * 0.25;
        st.slashes.push({ x: cx, y: cy, w: s.w, h: s.h, side, t: 0, evo: !!st.evolved.whip, delay: k * 0.12 });
        for (const f of st.foes.slice()) {
          if (Math.abs(f.x - cx) < s.w / 2 + f.r && Math.abs(f.y - cy) < s.h / 2 + f.r) {
            hurtFoe(st, f, s.dmg, side * 2.5, 0);
            if (s.heal && healed < 8) healed += heal(st, s.heal);
          }
        }
      }
      st.events.push({ e: "whip", evo: !!st.evolved.whip });
    }
  }
  // Orbit knives: hurt what they touch (each foe at most every few tenths).
  if (st.weapons.knives) {
    const s = wstat(st, "knives");
    st.knifeA += s.spin * dt;
    st.knives = [];
    for (let i = 0; i < s.n; i++) {
      const a = st.knifeA + i * Math.PI * 2 / s.n;
      st.knives.push({ x: h.x + Math.cos(a) * s.r, y: h.y + 0.2 + Math.sin(a) * s.r, a });
    }
    for (const f of st.foes.slice()) {
      if (f.knifeCd > 0) continue;
      for (const k of st.knives) {
        if (Math.abs(f.x - k.x) < f.r + 0.3 && Math.abs(f.y - k.y) < f.r + 0.3) {
          const dx = f.x - h.x, dy = f.y - h.y, d = Math.hypot(dx, dy) || 1;
          f.knifeCd = s.hit;
          hurtFoe(st, f, s.dmg, dx / d * 3, dy / d * 3);
          break;
        }
      }
    }
  } else st.knives = [];
  // Holy aura: ticks on everything close.
  if (st.weapons.aura) {
    const s = wstat(st, "aura");
    st.auraR = s.r;
    st.cds.aura -= dt;
    const tick = st.cds.aura <= 0;
    if (tick) st.cds.aura = s.tick;
    for (const f of st.foes.slice()) {
      const dx = f.x - h.x, dy = f.y - h.y, d = Math.hypot(dx, dy);
      if (d < s.r + f.r) {
        f.slow = s.slow;
        if (tick) hurtFoe(st, f, s.dmg, dx / (d || 1) * 1.2, dy / (d || 1) * 1.2);
      }
    }
  } else st.auraR = 0;
  // Sky zap: random foes on screen.
  if (st.weapons.zap) {
    const s = wstat(st, "zap");
    st.cds.zap -= dt;
    if (st.cds.zap <= 0) {
      const seen = st.foes.filter((f) => onScreen(st, f));
      if (seen.length) {
        st.cds.zap = s.cd;
        for (let i = 0; i < s.n && seen.length; i++) {
          const j = Math.floor(st.rnd() * seen.length), f = seen.splice(j, 1)[0];
          const x = f.x, y = f.y;
          st.zaps.push({ x, y, t: 0, evo: !!st.evolved.zap });
          st.events.push({ e: "zap", x, y, evo: !!st.evolved.zap });
          for (const g of st.foes.slice()) if (Math.hypot(g.x - x, g.y - y) < s.splash + g.r) hurtFoe(st, g, s.dmg, 0, 0);
        }
      } else st.cds.zap = 0.2;
    }
  }
}
function stepShots(st, dt) {
  for (let i = st.shots.length - 1; i >= 0; i--) {
    const s = st.shots[i];
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    let dead = s.life <= 0;
    if (!dead) for (const f of st.foes) {
      if (s.hit.indexOf(f.id) >= 0) continue;
      if (Math.abs(f.x - s.x) < f.r + 0.2 && Math.abs(f.y - s.y) < f.r + 0.2) {
        s.hit.push(f.id);
        const sp = Math.hypot(s.vx, s.vy) || 1;
        hurtFoe(st, f, s.dmg, s.vx / sp * 1.5, s.vy / sp * 1.5);
        if (s.pierce-- <= 0) { dead = true; break; }
      }
    }
    if (dead) { st.shots.splice(i, 1); st.gone.push(s); }
  }
  for (let i = st.slashes.length - 1; i >= 0; i--) { const s = st.slashes[i]; s.t += dt; if (s.t > 0.22 + s.delay) { st.slashes.splice(i, 1); st.gone.push(s); } }
  for (let i = st.zaps.length - 1; i >= 0; i--) { const z = st.zaps[i]; z.t += dt; if (z.t > 0.16) { st.zaps.splice(i, 1); st.gone.push(z); } }
}

// ---- the swarm ----
function timedEvents(st) {
  const h = st.hero;
  if (st.rings.length && st.t >= st.rings[0]) {
    st.rings.shift();
    const n = 18;
    for (let i = 0; i < n; i++) {
      const a = i * Math.PI * 2 / n;
      addFoe(st, "bat", clamp(h.x + Math.cos(a) * 7.5, -ARENA.hw + 0.5, ARENA.hw - 0.5), clamp(h.y + Math.sin(a) * 9.5, -ARENA.hh + 0.5, ARENA.hh - 0.5));
    }
    st.events.push({ e: "warn", text: "Surrounded!" });
  }
  if (st.swarms.length && st.t >= st.swarms[0]) {
    st.swarms.shift();
    const dir = st.rnd() < 0.5 ? 1 : -1, n = 12;
    for (let i = 0; i < n; i++) {
      const b = addFoe(st, "bee", h.x - dir * (VIEW.halfW + 2 + (i % 4) * 0.7), h.y + (Math.floor(i / 4) - 1) * 1.1 + (st.rnd() - 0.5) * 0.6, dir * FOES.bee.speed, 0);
      b.mode = "fly";
    }
    st.events.push({ e: "warn", text: "Bee swarm!" });
  }
  if (st.elites.length && st.t >= st.elites[0]) {
    st.elites.shift();
    const s = spawnSpot(st);
    addFoe(st, "elite", s.x, s.y);
    st.events.push({ e: "warn", text: "An elite is coming" });
  }
  if (!st.bossSpawned && st.t >= st.night) {
    st.bossSpawned = true;
    const s = spawnSpot(st);
    st.boss = addFoe(st, "lord", s.x, s.y);
    st.events.push({ e: "boss", hp: st.boss.hp });
  }
}
function spawnSwarm(st, dt) {
  st.spawnT += dt * spawnRate(st);
  const cap = foeCap(st);
  while (st.spawnT >= 1) {
    st.spawnT -= 1;
    if (st.foes.length >= cap) continue;
    const s = spawnSpot(st);
    addFoe(st, st.bossSpawned ? "bat" : pickKind(st), s.x, s.y);
  }
}
function bossMoves(st, f, dt, dx, dy, d) {
  // Elites and the Night Lord flash, then dash at you; the Lord also calls bats.
  f.modeT -= dt;
  if (f.mode === "walk" && f.modeT <= 0) { f.mode = "tell"; f.modeT = 0.6; f.dx = dx / d; f.dy = dy / d; st.events.push({ e: "tell", id: f.id }); }
  else if (f.mode === "tell" && f.modeT <= 0) { f.mode = "dash"; f.modeT = 0.7; }
  else if (f.mode === "dash" && f.modeT <= 0) {
    f.mode = "walk"; f.modeT = f.kind === "lord" ? 3.5 : 4.5;
    if (f.kind === "lord") {
      st.events.push({ e: "summon", x: f.x, y: f.y });
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; addFoe(st, "bat", clamp(f.x + Math.cos(a) * 1.6, -ARENA.hw + 0.5, ARENA.hw - 0.5), clamp(f.y + Math.sin(a) * 1.6, -ARENA.hh + 0.5, ARENA.hh - 0.5)); }
    }
  }
  if (f.mode === "tell") return 0;
  if (f.mode === "dash") { f.x += f.dx * 6.5 * dt; f.y += f.dy * 6.5 * dt; return 0; }
  return 1;
}
function stepFoes(st, dt) {
  const h = st.hero;
  for (let i = st.foes.length - 1; i >= 0; i--) {
    const f = st.foes[i];
    f.t += dt;
    if (f.hitCd > 0) f.hitCd -= dt;
    if (f.knifeCd > 0) f.knifeCd -= dt;
    const slow = f.slow || 0; f.slow = 0;
    if (f.mode === "fly") {
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (Math.abs(f.x - h.x) > VIEW.halfW + 6 || Math.abs(f.x) > ARENA.hw + 4) { st.foes.splice(i, 1); st.gone.push(f); continue; }
    } else {
      const dx = h.x - f.x, dy = h.y - f.y, d = Math.hypot(dx, dy) || 1;
      let k = 1;
      if (f.kind === "elite" || f.kind === "lord") k = bossMoves(st, f, dt, dx, dy, d);
      if (k > 0) {
        let ux = dx / d, uy = dy / d;
        if (f.kind === "bat" || f.kind === "wraith") { const w = Math.sin(f.t * 3 + f.id) * 0.45; const ox = ux; ux += -uy * w; uy += ox * w; }
        const sp = f.speed * (1 - slow);
        f.x += ux * sp * dt; f.y += uy * sp * dt;
      }
      // Stragglers far behind come back around.
      if (d > 17 && f.kind !== "lord" && f.kind !== "elite") { const s = spawnSpot(st); f.x = s.x; f.y = s.y; }
    }
    if (f.kx || f.ky) { f.x += f.kx * dt; f.y += f.ky * dt; const damp = Math.pow(0.002, dt); f.kx *= damp; f.ky *= damp; if (Math.abs(f.kx) + Math.abs(f.ky) < 0.05) { f.kx = 0; f.ky = 0; } }
    if (f.mode !== "fly") { f.x = clamp(f.x, -ARENA.hw + f.r, ARENA.hw - f.r); f.y = clamp(f.y, -ARENA.hh + f.r, ARENA.hh - f.r); }
    // Touching the hero hurts (each foe at most every 0.8 s).
    if (f.hitCd <= 0 && Math.abs(f.x - h.x) < f.r + HERO.r && Math.abs(f.y - h.y) < f.r + HERO.r && Math.hypot(f.x - h.x, f.y - h.y) < f.r + HERO.r) {
      f.hitCd = 0.8;
      hurtHero(st, f.dmg);
      if (st.over) return;
    }
  }
  // Keep the crowd from stacking: a coarse grid, push overlapping pairs apart.
  const grid = st.grid; grid.clear();
  const key = (cx, cy) => (cx + 64) * 256 + (cy + 64);
  for (const f of st.foes) { const k = key(Math.floor(f.x), Math.floor(f.y)); let c = grid.get(k); if (!c) { c = []; grid.set(k, c); } c.push(f); }
  for (const f of st.foes) {
    if (f.mode === "fly") continue;
    const cx = Math.floor(f.x), cy = Math.floor(f.y);
    for (let ax = -1; ax <= 1; ax++) for (let ay = -1; ay <= 1; ay++) {
      const c = grid.get(key(cx + ax, cy + ay));
      if (!c) continue;
      for (const g of c) {
        if (g.id <= f.id || g.mode === "fly") continue;
        const dx = g.x - f.x, dy = g.y - f.y, rr = (f.r + g.r) * 0.85, d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), push = (rr - d) / d * 0.5;
        const wf = f.kind === "lord" || f.kind === "elite" ? 0 : 1, wg = g.kind === "lord" || g.kind === "elite" ? 0 : 1;
        f.x -= dx * push * wf; f.y -= dy * push * wf; g.x += dx * push * wg; g.y += dy * push * wg;
      }
    }
  }
}

// ---- gems, drops, level-ups ----
function pickupRange(st) { return HERO.pickup * (1 + 0.4 * (st.items.magnet || 0)); }
function stepPickups(st, dt) {
  const h = st.hero, pr = pickupRange(st);
  let got = 0;
  for (let i = st.gems.length - 1; i >= 0; i--) {
    const g = st.gems[i];
    const dx = h.x - g.x, dy = h.y - g.y;
    if (!g.pull) { if (Math.abs(dx) < pr && Math.abs(dy) < pr && dx * dx + dy * dy < pr * pr) g.pull = true; else continue; }
    const d = Math.hypot(dx, dy);
    if (d < 0.4) { st.xp += g.v; got += g.v; st.gems.splice(i, 1); st.gone.push(g); continue; }
    const sp = Math.min(d / dt, 10);
    g.x += dx / d * sp * dt; g.y += dy / d * sp * dt;
  }
  if (got) st.events.push({ e: "gem", v: got });
  for (let i = st.drops.length - 1; i >= 0; i--) {
    const d = st.drops[i];
    if (Math.hypot(h.x - d.x, h.y - d.y) > 0.7) continue;
    st.drops.splice(i, 1); st.gone.push(d);
    if (d.kind === "heart") st.events.push({ e: "heal", n: heal(st, 30) });
    else openChest(st);
  }
  while (st.xp >= st.need) { st.xp -= st.need; st.lv++; st.need = needFor(st.lv); st.pending++; }
  if (st.pending > 0 && st.state === "play" && !st.over) offerChoices(st);
}
function evolvable(st) {
  const out = [];
  for (const k in st.weapons) if (st.weapons[k] >= WEAPON_MAX && !st.evolved[k] && (st.items[WEAPONS[k].item] || 0) > 0) out.push(k);
  return out;
}
function openChest(st) {
  const ev = evolvable(st);
  if (ev.length) { const k = ev[0]; st.evolved[k] = true; st.events.push({ e: "evolve", k, name: WEAPONS[k].evo, chest: true }); return; }
  const up = Object.keys(st.weapons).filter((k) => st.weapons[k] < WEAPON_MAX);
  if (up.length) { const k = up[Math.floor(st.rnd() * up.length)]; st.weapons[k]++; st.events.push({ e: "chest", text: WEAPONS[k].name + " Lv " + st.weapons[k] }); return; }
  st.events.push({ e: "chest", text: "+" + heal(st, 50) + " health" });
}
/** Every upgrade on offer right now: "evo:k", "w:k", "i:k". */
function options(st) {
  const out = [];
  for (const k of evolvable(st)) out.push("evo:" + k);
  const wn = Object.keys(st.weapons).length, inn = Object.keys(st.items).length;
  for (const k in WEAPONS) { const lv = st.weapons[k] || 0; if (lv ? lv < WEAPON_MAX : wn < MAX_WEAPONS) out.push("w:" + k); }
  for (const k in ITEMS) { const lv = st.items[k] || 0; if (lv ? lv < ITEM_MAX : inn < MAX_ITEMS) out.push("i:" + k); }
  return out;
}
function offerChoices(st) {
  const all = options(st);
  const pick = [];
  const evo = all.filter((o) => o.indexOf("evo:") === 0);
  if (evo.length) pick.push(evo[0]);
  const rest = all.filter((o) => pick.indexOf(o) < 0);
  while (pick.length < 3 && rest.length) pick.push(rest.splice(Math.floor(st.rnd() * rest.length), 1)[0]);
  if (pick.length < 3) pick.push("heal");
  if (pick.length < 3) pick.push("might");
  st.choices = pick; st.state = "pick";
  st.events.push({ e: "levelup", lv: st.lv, choices: pick.slice() });
}
function describe(st, o) {
  const [t, k] = o.split(":");
  if (t === "evo") return { name: "EVOLVE " + WEAPONS[k].evo, about: WEAPONS[k].evoAbout };
  if (t === "w") { const lv = st.weapons[k] || 0; return lv ? { name: WEAPONS[k].name + " Lv " + (lv + 1), about: WEAPONS[k].up } : { name: "New: " + WEAPONS[k].name, about: WEAPONS[k].about }; }
  if (t === "i") { const lv = st.items[k] || 0; return { name: (lv ? ITEMS[k].name + " Lv " + (lv + 1) : "New: " + ITEMS[k].name), about: ITEMS[k].about }; }
  if (o === "heal") return { name: "Snack", about: "heal 30" };
  return { name: "Might", about: "+10% damage" };
}
function choose(st, i) {
  if (st.state !== "pick" || !st.choices) return;
  const o = st.choices[Math.max(0, Math.min(st.choices.length - 1, i))];
  const [t, k] = o.split(":");
  if (t === "evo") { st.evolved[k] = true; st.events.push({ e: "evolve", k, name: WEAPONS[k].evo }); }
  else if (t === "w") { st.weapons[k] = (st.weapons[k] || 0) + 1; if (st.cds[k] !== undefined && st.weapons[k] === 1) st.cds[k] = 0.2; }
  else if (t === "i") { st.items[k] = (st.items[k] || 0) + 1; if (k === "heart") { st.hero.maxHp += 20; heal(st, 20); } }
  else if (o === "heal") heal(st, 30);
  else st.might++;
  st.events.push({ e: "chosen", o, name: describe(st, o).name });
  st.choices = null; st.pending--; st.state = "play";
  if (st.pending > 0) offerChoices(st);
}

/** One step. inp = { x, y } stick (y up) or null. */
function stepRun(st, dt, inp) {
  if (st.over || st.state !== "play") return;
  st.t += dt;
  const h = st.hero;
  const mx = inp ? inp.x : 0, my = inp ? inp.y : 0;
  const sp = HERO.speed * (1 + 0.1 * (st.items.wings || 0));
  h.x = clamp(h.x + mx * sp * dt, -ARENA.hw + HERO.r, ARENA.hw - HERO.r);
  h.y = clamp(h.y + my * sp * dt, -ARENA.hh + HERO.r, ARENA.hh - HERO.r);
  h.moving = mx * mx + my * my > 0.01;
  if (Math.abs(mx) > 0.15) h.face = mx > 0 ? 1 : -1;
  timedEvents(st);
  spawnSwarm(st, dt);
  stepFoes(st, dt);
  if (st.over) return;
  fireWeapons(st, dt);
  stepShots(st, dt);
  if (st.over) return;
  stepPickups(st, dt);
  st.hurtT -= dt;
  if (st.hurtAcc > 0 && st.hurtT <= 0) { st.events.push({ e: "hurt", d: st.hurtAcc, hp: h.hp }); st.hurtAcc = 0; st.hurtT = 0.25; }
}
`;

export const NIGHT_RUN_SOURCE = `// Night run: plays one night. Drag anywhere to walk (a floating joystick); the weapons fire on
// their own. Gems level you up: pick one of three upgrades. Survive to 10:00 and beat the Night Lord.
${ACTION_JS}
${NIGHT_CORE}
${PROGRESS_JS}
const LOOK = { bat: "Bat", slime: "Slime", bee: "Bee", wraith: "Wraith", brute: "Brute", elite: "Elite", lord: "Night Lord" };
const KILL_COLOR = { bat: "#9A6BFF", slime: "#7BD35A", bee: "#FFD23C", wraith: "#9FE8FF", brute: "#B07CFF", elite: "#FFC93C", lord: "#FF4A5A" };
const PALETTES = ${JSON.stringify(STAGES.map(({ ground, patch, border }) => ({ ground, patch, border })))};
const ICONS = { bolt: "✦", whip: "〰", knives: "🗡", aura: "◎", zap: "⚡", heart: "❤", hourglass: "⌛", wings: "🪶", armor: "🛡", candle: "🕯", magnet: "🧲" };

function grab(self, game, name) {
  const pool = self.pool[name] || (self.pool[name] = []);
  const a = pool.pop() || game.spawn(name, [0, -80, 0]);
  if (a) a.show();
  return a;
}
function release(self, name, a) { if (!a) return; a.hide(); a.setPosition(0, -80, 0); (self.pool[name] || (self.pool[name] = [])).push(a); }
function clock(t) { const s = Math.max(0, Math.floor(t)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
function gearText(st) {
  const out = [];
  for (const k in st.weapons) out.push(ICONS[k] + (st.evolved[k] ? "★" : st.weapons[k]));
  const it = [];
  for (const k in st.items) it.push(ICONS[k] + st.items[k]);
  return out.join(" ") + (it.length ? "   " + it.join(" ") : "");
}
function gemLook(v) { return v >= 20 ? "Gem red" : v >= 5 ? "Gem green" : "Gem blue"; }

// ---- in a game feed (game.feed.mode: "play" or "preview"; null outside a feed) ----
// A feed run is a short night: three minutes with one elite, then a weaker Night Lord. A vertical
// drag belongs to the feed (it moves on to the next game), so a tap walks the hero to that spot;
// sideways drags still steer. The preview card plays itself: it keeps away from the swarm, picks up
// gems and chooses its upgrades.
const FEED_NIGHT = 180;
function feedNight(st) {
  st.night = FEED_NIGHT; st.lordK = 0.4;
  st.elites = [90]; st.swarms = [55, 125]; st.rings = [100];
}
/** The preview's hero: away from foes close by, towards gems and drops, never into a corner. */
function demoStep(self, st, dt) {
  const h = st.hero;
  let ax = 0, ay = 0;
  for (const f of st.foes) {
    const dx = h.x - f.x, dy = h.y - f.y, d2 = dx * dx + dy * dy;
    if (d2 > 9) continue;
    const d = Math.sqrt(d2) || 1e-3, k = (3 - d) / 3 * (f.kind === "elite" || f.kind === "lord" ? 3 : 1);
    ax += dx / d * k; ay += dy / d * k;
  }
  let g = null, gd = 30;
  for (const q of st.gems.concat(st.drops)) { const d2 = (q.x - h.x) * (q.x - h.x) + (q.y - h.y) * (q.y - h.y); if (d2 < gd) { gd = d2; g = q; } }
  if (g) { const d = Math.sqrt(gd) || 1; ax += (g.x - h.x) / d * 0.9; ay += (g.y - h.y) / d * 0.9; }
  // A slow wander keeps the hero walking; the edges of the field push back.
  self.wander = (self.wander || 0) + dt * 0.45;
  ax += Math.cos(self.wander) * 0.4; ay += Math.sin(self.wander) * 0.4;
  ax -= clamp(h.x / (ARENA.hw - 3), -1, 1) * 0.5; ay -= clamp(h.y / (ARENA.hh - 3), -1, 1) * 0.5;
  const m = Math.hypot(ax, ay);
  return m > 0.05 ? { x: ax / m, y: ay / m } : null;
}
/** The upgrade the preview's hero takes: evolutions first, then weapons, a snack when low. */
function botChoice(st) {
  const c = st.choices || [], low = st.hero.hp < st.hero.maxHp * 0.5;
  const rank = (o) => o.indexOf("evo:") === 0 ? 0 : o === "heal" && low ? 1 : o.indexOf("w:") === 0 ? 2 : o.indexOf("i:") === 0 ? 3 : 4;
  let best = 0;
  c.forEach((o, i) => { if (rank(o) < rank(c[best])) best = i; });
  return best;
}
/** Feed play: a tap sets where to walk; the stick takes over when used. */
function feedWalk(self, st, stick, inp) {
  if (stick.tapped && self.tapAt) {
    // The hero's picture stands 0.55 above its feet: put the picture where the finger was.
    self.goal = { x: clamp(self.tapAt[0], -ARENA.hw + HERO.r, ARENA.hw - HERO.r), y: clamp(self.tapAt[1] - 0.55, -ARENA.hh + HERO.r, ARENA.hh - HERO.r) };
    self.tapAt = null;
  }
  if (inp || stick.held) { self.goal = null; return inp; }
  if (!self.goal) return null;
  const dx = self.goal.x - st.hero.x, dy = self.goal.y - st.hero.y, d = Math.hypot(dx, dy);
  if (d < 0.12) { self.goal = null; return null; }
  const k = Math.min(1, d / 0.4);
  return { x: dx / d * k, y: dy / d * k };
}

function react(self, me, game, ev) {
  const st = self.run, h = st.hero;
  const P = (x, y) => [x, y, 1];
  switch (ev.e) {
    case "hit": {
      const f = st.foes.find((x) => x.id === ev.id);
      if (f && f.act && self.flashBudget > 0) { self.flashBudget--; f.act.flash("#FFFFFF", 0.06); }
      if (self.textBudget > 0 && (ev.d >= 20 || game.chance(0.25))) { self.textBudget--; game.popText(String(ev.d), P(ev.x, ev.y + 0.4), { color: ev.d >= 40 ? "#FFD23C" : "#FFFFFF", size: ev.d >= 40 ? 0.42 : 0.32, rise: 0.6, life: 0.45 }); }
      break;
    }
    case "kill":
      if (ev.boss || ev.elite || self.burstBudget > 0) {
        self.burstBudget--;
        game.burst(P(ev.x, ev.y), { color: KILL_COLOR[ev.kind], color2: "#FFFFFF", count: ev.boss ? 70 : ev.elite ? 34 : 7, speed: ev.boss ? 7 : ev.elite ? 5 : 2.4, size: ev.boss ? 0.2 : 0.11, life: 0.4, shape: "square" });
      }
      if (self.soundT <= 0) { self.soundT = 0.07; game.sound("pop", 0.25); }
      if (ev.elite) { game.shake(0.25, 0.3); game.sound("smash", 0.6); game.popText("Chest!", P(ev.x, ev.y + 1), { color: "#FFD23C", size: 0.6 }); }
      if (ev.boss) { game.shake(0.6, 0.8); game.flash("#FFFFFF", 0.4); game.slowMotion(0.3, 1.2); game.sound("smash", 1); game.vibrate(150); game.set("bossOn", false); }
      break;
    case "bolt": if (self.soundT <= 0) { self.soundT = 0.05; game.sound("click", 0.15); } break;
    case "whip": game.sound("whoosh", ev.evo ? 0.4 : 0.25); break;
    case "zap": game.burst(P(ev.x, ev.y), { color: "#BFF4FF", color2: "#FFFFFF", count: ev.evo ? 16 : 10, speed: 3, size: 0.12, life: 0.3 }); game.sound("hit", 0.3); if (ev.evo) game.shake(0.08, 0.1); break;
    case "gem": if (self.gemT <= 0) { self.gemT = 0.06; game.sound("coin", 0.18); } break;
    case "heal": game.popText("+" + ev.n, P(h.x, h.y + 1), { color: "#7CFF6B", size: 0.6 }); game.sound("point", 0.6); break;
    case "chest": game.popText(ev.text, P(h.x, h.y + 1.2), { color: "#FFD23C", size: 0.55, life: 1.4 }); game.sound("point", 0.8); game.burst(P(h.x, h.y), { color: "#FFD23C", color2: "#FFFFFF", count: 30, speed: 4, shape: "star" }); break;
    case "evolve":
      game.popText(ev.name + "!", P(h.x, h.y + 1.4), { color: "#FF9AF0", size: 0.75, life: 1.6 });
      game.sound("combo", 1); game.flash("#FFFFFF", 0.25); game.postPulse({ bloom: 1.2 }, 0.8);
      game.burst(P(h.x, h.y), { color: "#FF9AF0", color2: "#FFFFFF", count: 50, speed: 5, shape: "star" });
      break;
    case "warn": game.popText(ev.text, P(h.x, h.y + 3.2), { color: "#FF7A7A", size: 0.6, life: 1.4 }); game.sound("whistle", 0.4); break;
    case "tell": { const f = st.foes.find((x) => x.id === ev.id); if (f && f.act) f.act.flash("#FF3B30", 0.5); break; }
    case "summon": game.popText("Rise!", P(ev.x, ev.y + 2), { color: "#FF4A5A", size: 0.7 }); game.sound("over", 0.3); break;
    case "boss":
      game.set("bossOn", true); game.set("bossMax", ev.hp); game.set("bossHp", ev.hp);
      game.popText("THE NIGHT LORD", P(h.x, h.y + 3), { color: "#FF4A5A", size: 0.9, life: 2 });
      game.sound("over", 0.8); game.shake(0.4, 0.8); game.flash("#400010", 0.6);
      break;
    case "hurt":
      game.set("hp", Math.ceil(ev.hp));
      if (self.heroA) self.heroA.flash("#FF3B30", 0.15);
      game.shake(0.12, 0.15); game.vibrate(25); game.sound("hit", 0.4);
      if (ev.d >= 10) game.postPulse({ vignette: 0.5, saturation: -0.3 }, 0.35);
      break;
    case "levelup": {
      const names = ev.choices.map((o) => { const d = describe(st, o); return d.name + " · " + d.about; });
      game.set("choice1", names[0] || ""); game.set("choice2", names[1] || ""); game.set("choice3", names[2] || "");
      game.set("pick", 0); game.set("lv", st.lv);
      game.burst(P(h.x, h.y), { color: "#5BC8FF", color2: "#FFFFFF", count: 26, speed: 4, shape: "star" });
      game.sound("point", 0.7);
      // The preview's hero chooses on its own (the Level up screen would hold the demo).
      if (game.feed.mode === "preview") { self.autoPick = 0.6; break; }
      game.wait(0.05, () => game.showScreen("Level up"));
      break;
    }
    case "chosen":
      game.set("gearText", gearText(st)); game.set("maxHp", h.maxHp); game.set("hp", Math.ceil(h.hp));
      game.popText(ev.name, P(h.x, h.y + 1.3), { color: "#7FF6FF", size: 0.5 });
      game.sound("select", 0.6);
      break;
    case "dead":
      if (self.heroA) self.heroA.setColor("#FF6A6A");
      game.slowMotion(0.3, 1.2); game.flash("#FF0000", 0.4); game.shake(0.5, 0.6); game.sound("over", 0.9);
      break;
    case "won": game.sound("cheer", 1); game.postPulse({ bloom: 1.4 }, 1.4); game.flash("#FFE9B0", 0.6); break;
  }
}

function finish(self, game) {
  self.ended = true;
  const st = self.run, h = st.hero, night = st.si + 1;
  game.showControls(false);
  game.set("won", st.won);
  if (st.won) {
    const pct = h.hp / h.maxHp;
    const stars = pct >= 0.6 ? 3 : pct >= 0.3 ? 2 : 1;
    const best = recordLevel(game, night, stars, 100000 + st.kills, "Dawn · " + st.kills + " foes", false);
    game.set("resultTitle", stars === 3 ? "Flawless dawn!" : "You saw the dawn!");
    game.set("resultStars", starLine(stars));
    game.set("resultLine1", st.kills + " foes · level " + st.lv + " · " + Math.round(pct * 100) + "% HP" + (best ? " · new best!" : ""));
    game.set("resultLine2", "Stars: 60% HP ★★★ · 30% ★★ · " + gearText(st));
    game.set("canNext", night < STAGES.length);
  } else {
    // A lost night keeps the longest survival, as long as the night has no stars yet.
    const d = readProgress(game);
    while (d.s.length < night) { d.s.push(0); d.b.push(""); d.v.push(null); }
    const old = Number(d.v[night - 1] || 0), t = Math.floor(st.t);
    if (!(Number(d.s[night - 1]) > 0) && t > old) { d.v[night - 1] = t; d.b[night - 1] = "Best: " + clock(t); game.set("progress", JSON.stringify(d)); }
    game.set("resultTitle", "Fell at " + clock(st.t));
    game.set("resultStars", starLine(0));
    game.set("resultLine1", st.kills + " foes · level " + st.lv + (t > old ? " · longest yet!" : ""));
    game.set("resultLine2", "Keep moving: circle the swarm and pick up gems");
    game.set("canNext", false);
  }
  game.wait(st.won ? 2 : 1.4, () => game.showScreen("Results"));
}

behaviour("Night run", {
  settings: {},
  start(me, game) {
    const si = Math.max(0, Math.min(STAGES.length - 1, Math.floor(Number(game.get("level") || 1)) - 1));
    this.run = newRun(si);
    if (game.feed.mode) feedNight(this.run);
    this.pool = {}; this.ended = false; this.knifeA = []; this.goal = null; this.tapAt = null; this.autoPick = 0;
    this.flashBudget = 0; this.textBudget = 0; this.burstBudget = 0; this.soundT = 0; this.gemT = 0;
    this.heroA = game.find("Hero"); this.cam = game.find("Camera"); this.aura = game.find("Aura");
    this.hpBack = game.find("Hero hp back"); this.hpFill = game.find("Hero hp fill");
    const pal = PALETTES[si];
    const g = game.find("Ground"); if (g) g.setColor(pal.ground);
    for (const a of game.byTag("patch")) a.setColor(pal.patch);
    for (const a of game.byTag("border")) a.setColor(pal.border);
    if (this.aura) this.aura.hide();
    game.set("stageName", (si + 1) + " · " + STAGES[si].name);
    game.set("hp", HERO.hp); game.set("maxHp", HERO.hp); game.set("lv", 1); game.set("xp", 0); game.set("xpNeed", this.run.need);
    game.set("clock", "0:00"); game.set("kills", 0); game.set("bossOn", false); game.set("bossHp", 1); game.set("bossMax", 1);
    game.set("gearText", gearText(this.run)); game.set("pick", 0); game.set("won", false); game.set("canNext", false);
    game.popText("Survive until dawn", [0, 2.5, 1], { color: "#FFD23C", size: 0.6, life: 2 });
    if (game.feed.mode === "preview") game.showControls(false);
    else if (game.feed.mode === "play") game.popText("Tap to walk there", [0, -1.6, 1], { color: "#C9C2E8", size: 0.45, life: 3 });
  },
  update(me, game, dt) {
    const st = this.run;
    if (this.ended) return;
    if (st.state === "pick") { const p = Number(game.get("pick") || 0); if (p >= 1) { game.set("pick", 0); choose(st, p - 1); } }
    if (st.state === "pick" && this.autoPick > 0) { this.autoPick -= dt; if (this.autoPick <= 0) choose(st, botChoice(st)); }
    this.flashBudget = 24; this.textBudget = Math.min(this.textBudget + dt * 8, 4); this.burstBudget = Math.min(this.burstBudget + dt * 14, 6);
    this.soundT -= dt; this.gemT -= dt;
    const stick = game.joystick("move", { side: "full", radius: 56, color: "#FFFFFF" });
    let inp = stick.power > 0 ? { x: stick.x, y: stick.y } : null;
    if (game.feed.mode === "preview") inp = demoStep(this, st, dt);
    else if (game.feed.mode === "play") inp = feedWalk(this, st, stick, inp);
    stepRun(st, dt, inp);
    const h = st.hero;
    if (this.heroA) {
      this.heroA.setPosition(h.x, h.y + 0.55, 0.2);
      this.heroA.setScale(h.face, 1, 1);
      const clip = h.moving ? "run" : "idle";
      if (clip !== this.clip) { this.clip = clip; this.heroA.play(clip); }
    }
    const pct = Math.max(0, h.hp / h.maxHp);
    if (this.hpBack) this.hpBack.setPosition(h.x, h.y - 0.18, 0.25);
    if (this.hpFill) { this.hpFill.setPosition(h.x - 0.45 * (1 - pct), h.y - 0.18, 0.26); this.hpFill.setScale(Math.max(0.001, pct), 1, 1); }
    if (this.cam) this.cam.setPosition(clamp(h.x, -ARENA.hw + VIEW.halfW - 0.6, ARENA.hw - VIEW.halfW + 0.6), clamp(h.y, -ARENA.hh + VIEW.halfH - 1.2, ARENA.hh - VIEW.halfH + 1.2), 10);
    if (this.aura) {
      if (st.auraR > 0) { this.aura.show(); this.aura.setPosition(h.x, h.y + 0.2, -0.3); const s = st.auraR * 2 * (1 + Math.sin(st.t * 6) * 0.03); this.aura.setScale(s, s, 1); }
      else this.aura.hide();
    }
    // Foes, shots, slashes, zaps, gems, drops: give new ones a look, move them, recycle the gone.
    for (const f of st.foes) {
      if (!f.act) { f.look = LOOK[f.kind]; f.act = grab(this, game, f.look); }
      if (!f.act) continue;
      f.act.setPosition(f.x, f.y + f.r * 0.6, -0.01 * (f.y - h.y) / 20);
      const sq = f.mode === "tell" ? 0.85 : 1;
      f.act.setScale(f.x < h.x ? sq : -sq, 1 / sq, 1);
    }
    for (const s of st.shots) {
      if (!s.act) { s.look = s.evo ? "Star" : "Bolt"; s.act = grab(this, game, s.look); }
      if (s.act) { s.act.setPosition(s.x, s.y, 0.4); s.act.setRotation(0, 0, Math.atan2(s.vy, s.vx) * 180 / Math.PI); }
    }
    for (const s of st.slashes) {
      if (s.t < s.delay) continue;
      if (!s.act) { s.look = s.evo ? "Blood slash" : "Slash"; s.act = grab(this, game, s.look); }
      if (s.act) { const k = Math.min(1, (s.t - s.delay) / 0.08); s.act.setPosition(s.x, s.y, 0.35); s.act.setScale(s.side * s.w * k, s.h * (1.2 - k * 0.4), 1); s.act.setOpacity(Math.max(0, 1 - (s.t - s.delay) / 0.22)); }
    }
    for (const z of st.zaps) {
      if (!z.act) { z.look = "Zap"; z.act = grab(this, game, "Zap"); if (z.act) { z.act.setPosition(z.x, z.y + 5, 0.45); z.act.setScale(z.evo ? 1.8 : 1, 1, 1); } }
    }
    const knives = st.knives || [];
    while (this.knifeA.length < knives.length) { const a = grab(this, game, st.evolved.knives ? "Blade" : "Knife"); if (!a) break; this.knifeA.push(a); }
    while (this.knifeA.length > knives.length) release(this, "Knife", this.knifeA.pop());
    if (st.evolved.knives && !this.bladesOn) { this.bladesOn = true; for (const a of this.knifeA.splice(0)) release(this, "Knife", a); }
    knives.forEach((k, i) => { const a = this.knifeA[i]; if (a) { a.setPosition(k.x, k.y, 0.3); a.setRotation(0, 0, k.a * 180 / Math.PI); } });
    for (const g of st.gems) {
      const look = gemLook(g.v);
      if (g.act && g.look !== look) { release(this, g.look, g.act); g.act = null; }
      if (!g.act) { g.look = look; g.act = grab(this, game, look); if (g.act) g.act.setPosition(g.x, g.y, -0.2); }
      else if (g.pull) g.act.setPosition(g.x, g.y, -0.2);
    }
    for (const d of st.drops) {
      if (!d.act) { d.look = d.kind === "chest" ? "Chest" : "Heart pickup"; d.act = grab(this, game, d.look); }
      if (d.act) d.act.setPosition(d.x, d.y + Math.sin(st.t * 4) * 0.08, -0.1);
    }
    for (const g of st.gone) if (g.act) { release(this, g.look, g.act); g.act = null; }
    st.gone.length = 0;
    for (const ev of st.events) react(this, me, game, ev);
    st.events.length = 0;
    // HUD numbers.
    const remain = st.bossSpawned ? "BOSS" : clock(st.t);
    if (remain !== this.shownClock) { this.shownClock = remain; game.set("clock", remain); }
    if (st.kills !== this.shownKills) { this.shownKills = st.kills; game.set("kills", st.kills); }
    if (st.xp !== this.shownXp || st.need !== this.shownNeed) { this.shownXp = st.xp; this.shownNeed = st.need; game.set("xp", st.xp); game.set("xpNeed", st.need); }
    const hp = Math.ceil(h.hp);
    if (hp !== this.shownHp) { this.shownHp = hp; game.set("hp", hp); }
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

const POST: PostSettings = { enabled: true, bloom: 0.55, bloomThreshold: 0.6, vignette: 0.55, saturation: 1.15, contrast: 1.08, brightness: 1.0, fringing: 0, sharpen: 0.1 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#C9C2E8', panel: 'rgba(16,12,30,0.88)', gold: '#FFD23C' };

/** The hidden templates the Night run script pools. */
function templates(p: Project): SceneObject[] {
  const out: SceneObject[] = [];
  const hide = (o: SceneObject, about: string, tags: string[] = []) => { o.visible = false; o.position = [0, -80, 0]; o.ignoreTaps = true; o.about = `Template: ${about}`; o.tags = tags; out.push(o); return o; };
  const foe = (name: string, anim: string, clip: string, h: number, color: string, about: string) => {
    const s = animSprite(p, name, [0, -80, 0], h, [{ name: clip, anim }]);
    s.sprite!.color = color;
    hide(s, about, ['enemy']);
  };
  foe('Bat', 'bat-fly', 'fly', 0.75, '#C8B8FF', 'a bat: quick, weak, comes in flocks.');
  foe('Slime', 'slime-hop', 'hop', 0.7, '#FFFFFF', 'a slime: slow and steady.');
  foe('Bee', 'bee-fly', 'fly', 0.6, '#FFFFFF', 'a swarm bee: flies straight across the field.');
  foe('Wraith', 'bat-fly', 'fly', 0.95, '#9FE8FF', 'a wraith: a pale, tougher flier (from minute 3).');
  foe('Brute', 'slime-hop', 'hop', 1.3, '#B07CFF', 'a brute: a big purple slime (from minute 4:30); sometimes drops a heart.');
  foe('Elite', 'slime-hop', 'hop', 1.8, '#FFC93C', 'an elite: flashes red and dashes; drops a chest.');
  foe('Night Lord', 'bat-fly', 'fly', 3.0, '#FF4A5A', 'the Night Lord boss: dashes and calls bats.');
  hide(sprite('Bolt', [0, 0, 0], 0.5, 0.5, { asset: packImage(p, 'space-plasma-ball'), color: '#8FD8FF', batch: true }), 'a magic bolt (pooled).', ['shot']);
  hide(sprite('Star', [0, 0, 0], 0.55, 0.55, { asset: packImage(p, 'space-sparkle'), color: '#FFE27A', batch: true }), 'a Star Volley star (the evolved bolt).', ['shot']);
  hide(sprite('Knife', [0, 0, 0], 0.62, 0.62, { asset: packImage(p, 'items-sword'), batch: true }), 'an orbiting knife.', ['shot']);
  hide(sprite('Blade', [0, 0, 0], 0.8, 0.8, { asset: packImage(p, 'items-sword'), color: '#FF9AF0', batch: true }), 'a Blade Storm blade (the evolved knives).', ['shot']);
  hide(quad('Slash', [0, 0, 0], 1, 1, '#E8F4FF'), 'the whip lash (scaled to the lash size).');
  hide(quad('Blood slash', [0, 0, 0], 1, 1, '#FF5A6A'), 'the Blood Lash (the evolved whip).');
  hide(quad('Zap', [0, 0, 0], 0.22, 10, '#BFF4FF'), 'a lightning strike from the sky.');
  hide(sprite('Gem blue', [0, 0, 0], 0.34, 0.37, { asset: packImage(p, 'items-crystal'), color: '#7FD0FF', batch: true }), 'an XP gem (1).', ['gem']);
  hide(sprite('Gem green', [0, 0, 0], 0.4, 0.42, { asset: packImage(p, 'items-emerald'), batch: true }), 'a bigger XP gem (5+).', ['gem']);
  hide(sprite('Gem red', [0, 0, 0], 0.5, 0.43, { asset: packImage(p, 'items-ruby'), batch: true }), 'a big XP gem (20+).', ['gem']);
  hide(sprite('Chest', [0, 0, 0], 0.8, 0.7, { asset: packImage(p, 'items-small-chest') }), 'an elite\'s chest: evolves a weapon or levels one up.', ['drop']);
  hide(sprite('Heart pickup', [0, 0, 0], 0.5, 0.43, { asset: packImage(p, 'items-heart') }), 'a heart: heals 30.', ['drop']);
  for (const o of out) for (const x of [o]) if (x.kind === 'sprite' && x.physics) x.physics = undefined;
  return out;
}

/** The field: ground, darker and lighter patches, mushrooms, stones and the stone border. */
function field(p: Project): SceneObject[] {
  const out: SceneObject[] = [];
  const { hw, hh } = ARENA;
  const ground = quad('Ground', [0, 0, -2], hw * 2 + 24, hh * 2 + 24, STAGES[0].ground, { about: 'The field (tinted per night by the Night run script).' });
  ground.physics = undefined; ground.ignoreTaps = true;
  out.push(ground);
  let seed = 77;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 70; i++) {
    const q = quad(`Patch ${i + 1}`, [(r() * 2 - 1) * hw, (r() * 2 - 1) * hh, -1.9], 1.2 + r() * 2.6, 0.8 + r() * 1.6, STAGES[0].patch, { rot: Math.round(r() * 180), tags: ['patch'], batch: true });
    q.physics = undefined; q.ignoreTaps = true;
    out.push(q);
  }
  const mush = packImage(p, 'items-mushroom'), stone = packImage(p, 'tiles-stone-block'), crystal = packImage(p, 'items-crystal');
  for (let i = 0; i < 36; i++) {
    const kind = i % 3;
    const s = kind === 0 ? 0.45 : kind === 1 ? 0.55 : 0.4;
    const d = sprite(`Decor ${i + 1}`, [(r() * 2 - 1) * (hw - 1), (r() * 2 - 1) * (hh - 1), -1.8], s, s, { asset: kind === 0 ? mush : kind === 1 ? stone : crystal, color: kind === 2 ? '#8A7AFF' : '#B8B8C8', batch: true });
    d.ignoreTaps = true;
    out.push(d);
  }
  // The border: a ring of stone blocks just outside the field.
  let n = 0;
  const block = (x: number, y: number) => { n++; const b = sprite(`Border ${n}`, [x, y, -1.5], 1, 1, { asset: stone, color: '#9AA89A', batch: true, tags: ['border'] }); b.ignoreTaps = true; out.push(b); };
  for (let x = -hw - 0.5; x <= hw + 0.5; x += 1) { block(x, hh + 0.5); block(x, -hh - 0.5); }
  for (let y = -hh + 0.5; y <= hh - 0.5; y += 1) { block(-hw - 0.5, y); block(hw + 0.5, y); }
  return out;
}

function playScene(p: Project, script: { id: string; name: string }, hudId: string): Scene {
  const s = flatScene('Play', STAGES[0].bg, VIEW.halfH, POST);
  s.about = 'One night. The Night run script tints the field, follows the hero with the camera and spawns the swarm, weapons and gems from the hidden templates.';
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.about = 'Follows the hero (moved by the Night run script), kept inside the field.';
  const hero = animSprite(p, 'Hero', [0, 0.55, 0.2], 1.2, [{ name: 'idle', anim: 'hero-idle' }, { name: 'run', anim: 'hero-run' }], { tags: ['player'], about: 'You. The Night run script walks you with the joystick.' });
  const hpBack = quad('Hero hp back', [0, -0.18, 0.25], 0.9, 0.1, '#3A0E14', { about: 'Your health bar (back).' });
  const hpFill = quad('Hero hp fill', [0, -0.18, 0.26], 0.9, 0.1, '#FF4A5A', { about: 'Your health bar (fill).' });
  for (const q of [hpBack, hpFill]) { q.physics = undefined; q.ignoreTaps = true; }
  const aura = sprite('Aura', [0, 0, -0.3], 1, 1, { asset: packImage(p, 'space-shield-bubble'), color: '#FFE27A', about: 'The Holy Aura ring (shown once you have it).' });
  aura.ignoreTaps = true;
  const run = newObject('group', 'Run', [0, 0, 0]);
  run.about = 'Runs the night: the Night run script.';
  run.behaviours = [newBehaviour('script', script.id, script.name, {})];
  s.objects.push(...field(p), ...templates(p), aura, hero, hpBack, hpFill, run);
  s.hud = [hudId];
  s.rules = [
    saveProgressRule(),
    rule('Low health', 'run', [when('varCompare', { name: 'hp', op: 'lte', value: 25 }), when('varCompare', { name: 'hp', op: 'gt', value: 0 })], [act('postPulse', { vignette: 0.6, saturation: -0.35, seconds: 0.8 }), act('vibrate', { ms: 25 })], 'Low on health: the screen darkens at the edges.'),
  ];
  return s;
}

export function nightSwarmProject(): Project {
  const p = newProject('Night Swarm', '2d');
  p.example = 'nightswarm';
  p.settings.ui = { theme: 'arcade', primary: '#7A4CFF', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(16,12,30,0.9)', radius: 14 };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('stageName', ''), newVariable('hp', HERO.hp), newVariable('maxHp', HERO.hp), newVariable('lv', 1), newVariable('xp', 0), newVariable('xpNeed', 5),
    newVariable('clock', '0:00'), newVariable('kills', 0), newVariable('bossOn', false), newVariable('bossHp', 1), newVariable('bossMax', 1), newVariable('gearText', ''),
    newVariable('pick', 0), newVariable('choice1', ''), newVariable('choice2', ''), newVariable('choice3', ''),
  ];
  const script = newScript('Night run', 'developer', NIGHT_RUN_SOURCE);
  script.steps = [
    'Tint the field for the night and follow the hero with the camera.',
    'Drag anywhere: a floating joystick walks the hero. Weapons fire on their own (you start with Magic Bolt).',
    'Foes pour in from outside the screen, more and tougher every minute: bats, slimes, bee swarms, wraiths, brutes; elites at 3, 6 and 9 minutes drop chests.',
    'Fallen foes drop gems; enough gems is a level-up: choose a new weapon, a weapon level or a passive item. Level 5 + its item evolves a weapon.',
    'At 10:00 the Night Lord arrives: beat it to see the dawn. Stars by health left; the longest survival is saved.',
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each night tile from the saved progress: stars, best line, lock.', 'Tap an open night to play it.'];
  picker.settings = [{ key: 'count', label: 'Nights', value: STAGES.length, min: 1, max: 12, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Night HUD', 'hud');
  hud.elements = [
    el({ type: 'bar', bind: 'xp', maxVar: 'xpNeed', anchor: 'top', align: 'center', color: '#5BC8FF' }),
    el({ type: 'text', text: 'Lv {lv}', anchor: 'top', align: 'left', color: '#7FD0FF' }),
    el({ type: 'text', text: '{clock}', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '☠ {kills}   ♥ {hp}', anchor: 'top', align: 'left', size: 'small', color: '#FFB0B0' }),
    el({ type: 'text', text: 'NIGHT LORD', anchor: 'top', align: 'center', size: 'small', color: '#FF4A5A', showWhen: { name: 'bossOn', op: 'eq', value: true } }),
    el({ type: 'bar', bind: 'bossHp', maxVar: 'bossMax', anchor: 'top', align: 'center', color: '#FF3B30', showWhen: { name: 'bossOn', op: 'eq', value: true } }),
    el({ type: 'text', text: '{gearText}', anchor: 'bottom', align: 'center', size: 'small', color: '#FFD23C' }),
    el({ type: 'text', text: 'Drag anywhere to move · weapons fire on their own', anchor: 'bottom', align: 'center', size: 'small', color: '#C9C2E8', showWhen: { name: 'lv', op: 'lte', value: 1 } }),
  ];
  const levelUp = newScreen('Level up', 'overlay');
  levelUp.pausesGame = true;
  levelUp.background = 'rgba(12,8,30,0.84)';
  const pickBtn = (n: number) => el({ type: 'button', text: `{choice${n}}`, anchor: 'center', size: 'big', actions: [act('setVar', { name: 'pick', value: n }), act('playSound', { preset: 'select' }), act('hideScreen', { screen: 'Level up' })] });
  levelUp.elements = [
    el({ type: 'text', text: 'LEVEL {lv}!', anchor: 'center', size: 'huge', color: '#5BC8FF' }),
    el({ type: 'text', text: 'Choose an upgrade', anchor: 'center', color: '#C9C2E8' }),
    pickBtn(1), pickBtn(2), pickBtn(3),
    el({ type: 'text', text: '{gearText}', anchor: 'center', size: 'small', color: '#FFD23C' }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{stageName} · {clock}', anchor: 'center', color: '#C9C2E8' }), el({ type: 'text', text: '{gearText}', anchor: 'center', size: 'small', color: '#FFD23C' }), el({ type: 'text', text: 'Evolve: weapon Lv 5 + its item (Bolt+Hourglass, Whip+Heart, Knives+Wings, Aura+Iron Skin, Zap+Candle)', anchor: 'center', size: 'small', color: '#FF9AF0' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Nights', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'NIGHT SWARM', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Survive the night · 10 minutes', anchor: 'top', color: '#FFD23C' }),
    el({ type: 'text', text: 'Drag to move · weapons fire on their own · grab gems, level up, evolve', anchor: 'bottom', size: 'small', color: '#C9C2E8' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
  ];
  p.screens = [hud, levelUp, pause, results, levelsHudScreen, menuScreen];

  const play = playScene(p, script, hud.id);

  const tiles = levelTiles(STAGES.map((s) => s.name), {
    w: 5.6, h: 2.5, gap: 0.45, cols: 1, center: [0, -0.6], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFD23C', info: '#E6E0FF',
    labelSize: 0.5, starsSize: 0.5, infoSize: 0.32, labelY: 0.55, starsY: -0.3, infoY: -0.85, sub: { color: '#C9C2E8', size: 0.26, y: 0.12 },
  }, lockArt.id, ['Night 1 · the gentlest swarm', 'Night 2 · tougher, faster', 'Night 3 · the longest night']);
  const levels = levelsScene('#120E24', 8.2, { ...POST, bloom: 0.3 }, tiles, picker, { count: STAGES.length, playScene: 'Play', tileColor: '#5A3FC0', doneColor: '#46309A', lockedColor: '#2A2440', perfectColor: '#C99A1A' }, levelsHudScreen.id);

  // ---- menu: the hero under the moon, bats circling ----
  const menu = flatScene('Menu', '#120E24', 8.2, { ...POST, bloom: 0.7 });
  const moon = prim('Moon', 'cylinder', [1.6, 4.4, -3], [2.6, 0.1, 2.6], '#FFF3C4', { unlit: true, rot: [90, 0, 0] });
  const glow = prim('Moon glow', 'cylinder', [1.6, 4.4, -3.1], [3.6, 0.1, 3.6], '#5A4A8A', { unlit: true, rot: [90, 0, 0], opacity: 0.5 });
  const mground = quad('Menu ground', [0, -6.2, -2], 12, 5, '#1F3B2C', { about: 'The meadow.' });
  mground.physics = undefined;
  const mhero = animSprite(p, 'Menu hero', [0, -2.6, 0], 2.0, [{ name: 'idle', anim: 'hero-idle' }]);
  const bats: SceneObject[] = [];
  [[-2.4, 1.2, 0.8], [2.3, 0.4, 1.1], [-1.2, 3.0, 0.9], [1.0, 2.0, 1.3], [-2.8, -0.6, 1.0]].forEach(([x, y, sp], i) => {
    const b = animSprite(p, `Menu bat ${i + 1}`, [x, y, 0], 0.9, [{ name: 'fly', anim: 'bat-fly' }]);
    b.sprite!.color = i % 2 ? '#C8B8FF' : '#9FE8FF';
    b.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.3, speed: sp })];
    bats.push(b);
  });
  const gems: SceneObject[] = [[-1.4, -4.2], [1.6, -4.0], [0.3, -4.6], [-2.6, -3.9], [2.7, -4.5]].map(([x, y], i) => sprite(`Menu gem ${i + 1}`, [x, y, 0.1], 0.4, 0.43, { asset: packImage(p, i % 2 ? 'items-emerald' : 'items-crystal') }));
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: STAGES.length, playScene: 'Play' })];
  menu.objects.push(glow, moon, mground, ...gems, mhero, ...bats, counter);
  menu.hud = [menuScreen.id];
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'whoosh', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
