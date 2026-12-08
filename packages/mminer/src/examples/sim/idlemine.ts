/**
 * Idle Mine: an idle mining tycoon. Shafts are stacked down the mountain: miners walk to the ore
 * face, dig and drop their load in the crate; the elevator rides down, collects every crate and
 * brings the ore up; the carrier walks it to the warehouse, where it turns into cash. Tap a part to
 * make it do one round, or hire a manager to run it for you. Upgrade every part, open deeper
 * shafts, and when the mine has earned enough, sell it and start a richer one (Emerald Hollow, Ruby
 * Deep, Crystal Core: income x1, x3, x9). Managers keep earning while the game is closed: the
 * player is greeted with what they made.
 *
 * Engine feature: the wall clock (src/runtime/clock.ts): game.save() stamps the save time, and
 * game.now() - game.savedAt says how long the mine was left alone, which pays the offline earnings. Built like
 * the other examples: tunnels, crates, the elevator, the warehouse and the buttons are scene
 * objects, miners are pack sprites, the HUD and the welcome / results cards are screens; the mine
 * itself is a plain simulation (MINE_CORE) the tests run with a bot tycoon.
 */
import { newBehaviour, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import { animSprite } from '../levelkit';
import { act, el, flat2d, group, label, oval, packImage, pauseOverlay, pauseButton, rect, rule, when } from './simkit';

// ---------- the mine rules (no engine calls; the tests run this too) ----------

export const MINE_DATA = {
  mines: [
    { name: 'Emerald Hollow', mult: 1, ore: 'emerald', rock: '#5B4636', face: '#2FA36B' },
    { name: 'Ruby Deep', mult: 3, ore: 'ruby', rock: '#4E3942', face: '#D8344F' },
    { name: 'Crystal Core', mult: 9, ore: 'crystal', rock: '#363F58', face: '#7FD8FF' },
  ],
  /** Cash earned in one mine for one, two and three stars (one star lets you sell it). */
  goals: [2500, 250000, 25000000],
  shaftCost: [0, 250, 2000, 15000, 110000],
  awayCap: 3 * 3600,
};

export const MINE_CORE = `// ---- Idle Mine core: shafts, elevator, carrier, managers, upgrades, offline pay, selling ----
const DATA = ${JSON.stringify(MINE_DATA)};
const MINES = DATA.mines, GOALS = DATA.goals;
const SHAFTS = 5, WALK = 1.6, DIG = 1.2, CYCLE = 2 * WALK + DIG, CARRY_T = 4, PAUSE = 0.4, UNLOAD = 0.3, MAX_LVL = 60;

function depthOf(i) { return 3 + 3.2 * i; }
function minersAt(L) { return Math.min(5, 1 + Math.floor((L - 1) / 4)); }
function perMiner(i, L) { return Math.round(3 * Math.pow(4, i) * Math.pow(1.17, L - 1)); }
function shaftUpCost(i, L) { return Math.round(10 * Math.pow(5, i) * Math.pow(1.22, L - 1)); }
function elevCap(E) { return Math.round(20 * Math.pow(1.22, E - 1)); }
function elevSpeed(E) { return Math.min(9, 3 + 0.2 * (E - 1)); }
function elevUpCost(E) { return Math.round(15 * Math.pow(1.25, E - 1)); }
function carryCap(C) { return Math.round(15 * Math.pow(1.22, C - 1)); }
function carryUpCost(C) { return Math.round(12 * Math.pow(1.25, C - 1)); }
function mgrCost(part) { return part === "elev" ? 80 : part === "carry" ? 60 : 50 * Math.pow(5, Number(part)); }
function shaftCost(i) { return DATA.shaftCost[i] || 0; }
function multOf(m) { return MINES[m.mine].mult; }

function newMine(idx, keep) {
  const m = {
    v: 1, mine: Math.max(0, Math.min(MINES.length - 1, idx || 0)), cash: 0, earned: 0, top: 0,
    shafts: [{ lvl: 1, crate: 0, t: -1, mgr: false }],
    elev: { lvl: 1, mgr: false, t: -1, load: 0, k: 0 }, carry: { lvl: 1, mgr: false, t: -1, load: 0, sold: false },
    stars: [0, 0, 0], sold: 0, events: [],
  };
  if (keep) { m.stars = keep.stars.slice(); m.sold = keep.sold; }
  return m;
}
function loadMine(text) {
  let d = null;
  try { d = JSON.parse(String(text || "")); } catch (e) { d = null; }
  if (!d || typeof d !== "object" || !Array.isArray(d.shafts) || !d.shafts.length) return newMine(0);
  const m = newMine(Number(d.mine) || 0);
  m.cash = Math.max(0, Number(d.cash) || 0); m.earned = Math.max(0, Number(d.earned) || 0); m.top = Math.max(0, Number(d.top) || 0);
  m.shafts = d.shafts.slice(0, SHAFTS).map((s) => ({ lvl: Math.max(1, Number(s.lvl) || 1), crate: Math.max(0, Number(s.crate) || 0), t: -1, mgr: !!s.mgr }));
  if (d.elev) m.elev = { lvl: Math.max(1, Number(d.elev.lvl) || 1), mgr: !!d.elev.mgr, t: -1, load: 0, k: 0 };
  if (d.carry) m.carry = { lvl: Math.max(1, Number(d.carry.lvl) || 1), mgr: !!d.carry.mgr, t: -1, load: 0, sold: false };
  // Ore in the cab or in the carrier's hands when the game closed is put back on the surface.
  m.top += Math.max(0, Number(d.elev && d.elev.load) || 0) + Math.max(0, Number(d.carry && !d.carry.sold && d.carry.load) || 0);
  if (Array.isArray(d.stars)) m.stars = [0, 1, 2].map((k) => Math.max(0, Math.min(3, Number(d.stars[k]) || 0)));
  m.sold = Number(d.sold) || 0;
  return m;
}
function saveText(m) { const c = Object.assign({}, m); delete c.events; return JSON.stringify(c); }

// ---- rates (per second, in base ore value) ----
function shaftRate(m, i) { const s = m.shafts[i]; return (minersAt(s.lvl) * perMiner(i, s.lvl)) / CYCLE; }
function tripTime(m) { const d = depthOf(m.shafts.length - 1); return (2 * d) / elevSpeed(m.elev.lvl) + PAUSE * m.shafts.length + UNLOAD; }
function elevRate(m) { return elevCap(m.elev.lvl) / tripTime(m); }
function carryRate(m) { return carryCap(m.carry.lvl) / CARRY_T; }
/** What the managers earn per second on their own (cash): the slowest link of the chain. */
function idleRate(m) {
  let dig = 0;
  m.shafts.forEach((s, i) => { if (s.mgr) dig += shaftRate(m, i); });
  const up = m.elev.mgr ? elevRate(m) : 0, sell = m.carry.mgr ? carryRate(m) : 0;
  return Math.min(dig, up, sell) * multOf(m);
}
/** Cash the managers made while the game was closed (capped at three hours). */
function awayPay(m, seconds) { return Math.floor(idleRate(m) * Math.max(0, Math.min(DATA.awayCap, Number(seconds) || 0))); }

// ---- time passing ----
function stepParts(m, dt) {
  m.shafts.forEach((s, i) => {
    if (s.t < 0 && s.mgr) s.t = 0;
    if (s.t < 0) return;
    s.t += dt;
    if (s.t >= CYCLE) {
      const got = minersAt(s.lvl) * perMiner(i, s.lvl);
      s.crate += got;
      m.events.push({ e: "dug", shaft: i, n: got });
      s.t = s.mgr ? s.t - CYCLE : -1;
    }
  });
  const E = m.elev;
  if (E.t < 0 && E.mgr && m.shafts.some((s) => s.crate > 0)) startTrip(m);
  if (E.t >= 0) {
    E.t += dt;
    const cap = elevCap(E.lvl), sp = elevSpeed(E.lvl);
    while (E.k < m.shafts.length && E.t >= depthOf(E.k) / sp + PAUSE * E.k) {
      const s = m.shafts[E.k], take = Math.min(s.crate, cap - E.load);
      if (take > 0) { s.crate -= take; E.load += take; m.events.push({ e: "pick", shaft: E.k, n: take }); }
      E.k++;
    }
    if (E.t >= tripTime(m)) {
      m.top += E.load;
      m.events.push({ e: "unload", n: E.load });
      E.load = 0; E.t = -1; E.k = 0;
    }
  }
  const C = m.carry;
  if (C.t < 0 && C.mgr && m.top > 0) startCarry(m);
  if (C.t >= 0) {
    C.t += dt;
    if (!C.sold && C.t >= CARRY_T / 2) {
      const cash = C.load * multOf(m);
      m.cash += cash; m.earned += cash; C.sold = true;
      m.events.push({ e: "sold", n: C.load, cash });
      const stars = starsOf(m.earned);
      if (stars > (m.starNow || 0)) { m.starNow = stars; m.events.push({ e: "star", stars }); }
    }
    if (C.t >= CARRY_T) { C.t = -1; C.load = 0; C.sold = false; }
  }
}
function step(m, dt) {
  let left = Math.max(0, dt);
  while (left > 1e-9) { const d = Math.min(0.25, left); stepParts(m, d); left -= d; }
}
function startTrip(m) { m.elev.t = 0; m.elev.k = 0; m.elev.load = 0; }
function startCarry(m) { const C = m.carry; C.load = Math.min(m.top, carryCap(C.lvl)); m.top -= C.load; C.t = 0; C.sold = false; }

// ---- taps and purchases ----
function tapShaft(m, i) {
  const s = m.shafts[i];
  if (!s || s.t >= 0) return false;
  s.t = 0; m.events.push({ e: "work", shaft: i });
  return true;
}
function tapElev(m) {
  if (m.elev.t >= 0) return false;
  if (!m.shafts.some((s) => s.crate > 0)) { m.events.push({ e: "empty", part: "elev" }); return false; }
  startTrip(m); m.events.push({ e: "work", part: "elev" });
  return true;
}
function tapCarry(m) {
  if (m.carry.t >= 0) return false;
  if (m.top <= 0) { m.events.push({ e: "empty", part: "carry" }); return false; }
  startCarry(m); m.events.push({ e: "work", part: "carry" });
  return true;
}
function upCost(m, part) {
  if (part === "elev") return m.elev.lvl >= MAX_LVL ? Infinity : elevUpCost(m.elev.lvl);
  if (part === "carry") return m.carry.lvl >= MAX_LVL ? Infinity : carryUpCost(m.carry.lvl);
  const s = m.shafts[Number(part)];
  return !s || s.lvl >= MAX_LVL ? Infinity : shaftUpCost(Number(part), s.lvl);
}
function pay(m, cost, what) {
  if (!(cost <= m.cash)) { m.events.push({ e: "poor", what, cost }); return false; }
  m.cash -= cost;
  return true;
}
function upgrade(m, part) {
  if (!pay(m, upCost(m, part), "up")) return false;
  const o = part === "elev" ? m.elev : part === "carry" ? m.carry : m.shafts[Number(part)];
  o.lvl++;
  m.events.push({ e: "up", part, lvl: o.lvl, more: part !== "elev" && part !== "carry" && minersAt(o.lvl) > minersAt(o.lvl - 1) });
  return true;
}
function hire(m, part) {
  const o = part === "elev" ? m.elev : part === "carry" ? m.carry : m.shafts[Number(part)];
  if (!o || o.mgr) return false;
  if (!pay(m, mgrCost(part), "mgr")) return false;
  o.mgr = true;
  m.events.push({ e: "hire", part });
  return true;
}
function nextShaftCost(m) { return m.shafts.length >= SHAFTS ? Infinity : shaftCost(m.shafts.length); }
function buildShaft(m) {
  if (m.shafts.length >= SHAFTS) return false;
  if (!pay(m, nextShaftCost(m), "shaft")) return false;
  m.shafts.push({ lvl: 1, crate: 0, t: -1, mgr: false });
  m.events.push({ e: "shaft", shaft: m.shafts.length - 1 });
  return true;
}
function starsOf(earned) { let s = 0; for (const g of GOALS) if (earned >= g) s++; return s; }
function canSell(m) { return starsOf(m.earned) >= 1; }
/** Sells the mine: keeps the best stars and moves on to the next (richer) mine. */
function sellMine(m) {
  if (!canSell(m)) return null;
  const stars = starsOf(m.earned), was = m.mine;
  const best = Math.max(m.stars[was] || 0, stars);
  const keep = { stars: m.stars.slice(), sold: m.sold + 1 };
  keep.stars[was] = best;
  const next = newMine(Math.min(MINES.length - 1, was + 1), keep);
  return { stars, best, earned: m.earned, from: MINES[was].name, to: MINES[next.mine].name, next };
}

/** A busy tycoon (the tests' bot and the title demo): taps what is idle and buys what helps most. */
function autoMine(m, opts) {
  const acts = [];
  const o = opts || {};
  m.shafts.forEach((s, i) => { if (!s.mgr && s.t < 0) acts.push({ a: "tap", part: i }); });
  if (!m.elev.mgr && m.elev.t < 0 && m.shafts.some((s) => s.crate > 0)) acts.push({ a: "tap", part: "elev" });
  if (!m.carry.mgr && m.carry.t < 0 && m.top > 0) acts.push({ a: "tap", part: "carry" });
  if (o.tapOnly) return acts;
  // Managers first (cheapest), then the slowest link of the chain, then a new shaft.
  const hires = [];
  m.shafts.forEach((s, i) => { if (!s.mgr) hires.push(String(i)); });
  if (!m.elev.mgr) hires.push("elev");
  if (!m.carry.mgr) hires.push("carry");
  hires.sort((a, b) => mgrCost(a) - mgrCost(b));
  if (hires.length && mgrCost(hires[0]) <= m.cash && mgrCost(hires[0]) <= 4 * Math.max(10, m.earned / 6)) { acts.push({ a: "hire", part: hires[0] }); return acts; }
  let dig = 0;
  m.shafts.forEach((s, i) => { dig += shaftRate(m, i); });
  const links = [{ part: "elev", rate: elevRate(m) }, { part: "carry", rate: carryRate(m) }];
  let low = links[0];
  for (const l of links) if (l.rate < low.rate) low = l;
  let part = low.rate < dig ? low.part : null;
  if (!part) { let best = 0, bi = 0; m.shafts.forEach((s, i) => { const r = shaftRate(m, i) / upCost(m, String(i)); if (r > best) { best = r; bi = i; } }); part = String(bi); }
  const sc = nextShaftCost(m);
  if (sc <= m.cash && sc < upCost(m, part) * 6) { acts.push({ a: "shaft" }); return acts; }
  if (upCost(m, part) <= m.cash) acts.push({ a: "up", part });
  return acts;
}
function doMine(m, a) {
  if (a.a === "tap") return a.part === "elev" ? tapElev(m) : a.part === "carry" ? tapCarry(m) : tapShaft(m, Number(a.part));
  if (a.a === "up") return upgrade(m, a.part);
  if (a.a === "hire") return hire(m, a.part);
  if (a.a === "shaft") return buildShaft(m);
  return false;
}
`;

// ---------- the play scene ----------

export const MINE_LAYOUT = {
  shaftX: -3.05, cabTop: 0.85, tunnel: { x: 0.55, w: 6.3, h: 2.0 }, face: 3.35, crate: -2.05,
  btnY: 1.3, up: { x: 2.55, w: 2.0 }, boss: { x: -1.55, w: 1.9 }, btnH: 0.6,
  pile: [-2.05, 0.75] as [number, number], carry: { from: -1.55, to: 1.25, y: 0.95 }, house: [2.5, 1.3] as [number, number],
  surfUp: { y: 2.95 }, surfBoss: { y: 3.7 }, elevBtnX: -2.55, houseBtnX: 2.5,
  cam: { top: -1.0, half: 8 },
};

export const MINE_PLAY_SOURCE = MINE_CORE + `
// ---- the play scene: drawing, taps and scrolling, juice ----
const LAY = ${JSON.stringify(MINE_LAYOUT)};
// In a game feed a run is one shift: three minutes in a new mine, scored by the cash earned. The view
// stays put (vertical drags are the feed's), so the shift has the two shafts that fit on the screen.
const FEED_SHIFT = 180, FEED_SHAFTS = 2;
function rowY(i) { return -depthOf(i); }
function fmt(n) {
  n = Math.floor(Number(n) || 0);
  if (n < 1000) return String(n);
  const u = [["B", 1e9], ["M", 1e6], ["K", 1e3]];
  for (const [s, v] of u) if (n >= v) { const x = n / v; return (x >= 100 ? Math.floor(x) : Math.floor(x * 10) / 10) + s; }
  return String(n);
}
function money(m, base) { return "$" + fmt(base * multOf(m)); }
function awaySince(game) { const at = Number(game.savedAt) || 0; return at > 0 ? Math.max(0, game.now() - at) : 0; }
function inBox(p, cx, cy, w, h) { return Math.abs(p[0] - cx) <= w / 2 && Math.abs(p[1] - cy) <= h / 2; }

/** What a tap at a world point means. */
function hitTest(m, p) {
  for (let i = 0; i < m.shafts.length; i++) {
    const y = rowY(i);
    if (inBox(p, LAY.up.x, y + LAY.btnY, LAY.up.w, LAY.btnH + 0.1)) return { a: "up", part: String(i) };
    if (inBox(p, LAY.boss.x, y + LAY.btnY, LAY.boss.w, LAY.btnH + 0.1)) return m.shafts[i].mgr ? null : { a: "hire", part: String(i) };
    if (inBox(p, LAY.tunnel.x, y - 0.25, LAY.tunnel.w, LAY.tunnel.h)) return { a: "tap", part: i };
  }
  if (m.shafts.length < SHAFTS && inBox(p, LAY.tunnel.x, rowY(m.shafts.length) - 0.25, LAY.tunnel.w, LAY.tunnel.h)) return { a: "shaft" };
  if (inBox(p, LAY.elevBtnX, LAY.surfUp.y, 2.1, LAY.btnH + 0.1)) return { a: "up", part: "elev" };
  if (inBox(p, LAY.elevBtnX, LAY.surfBoss.y, 2.1, LAY.btnH + 0.1)) return m.elev.mgr ? null : { a: "hire", part: "elev" };
  if (inBox(p, LAY.houseBtnX, LAY.surfUp.y, 2.1, LAY.btnH + 0.1)) return { a: "up", part: "carry" };
  if (inBox(p, LAY.houseBtnX, LAY.surfBoss.y, 2.1, LAY.btnH + 0.1)) return m.carry.mgr ? null : { a: "hire", part: "carry" };
  if (p[0] < LAY.shaftX + 0.6 && p[1] < 2.6 && p[1] > rowY(m.shafts.length - 1) - 1.4) return { a: "tap", part: "elev" };
  if (p[0] > LAY.shaftX + 0.6 && p[1] > 0.2 && p[1] < 2.7) return { a: "tap", part: "carry" };
  return null;
}
/** Where to tap for an action (the tests use it). */
function spotOf(m, a) {
  const surf = (x, y) => [x, y, 0];
  if (a.a === "shaft") return surf(LAY.tunnel.x, rowY(m.shafts.length) - 0.25);
  const part = a.part;
  if (part === "elev") return a.a === "tap" ? surf(LAY.shaftX, 1.2) : surf(LAY.elevBtnX, a.a === "up" ? LAY.surfUp.y : LAY.surfBoss.y);
  if (part === "carry") return a.a === "tap" ? surf(0, 1.2) : surf(LAY.houseBtnX, a.a === "up" ? LAY.surfUp.y : LAY.surfBoss.y);
  const y = rowY(Number(part));
  if (a.a === "tap") return surf(LAY.tunnel.x, y - 0.25);
  return surf(a.a === "up" ? LAY.up.x : LAY.boss.x, y + LAY.btnY);
}

// ---- drawing ----
function setT(game, name, text) { const a = game.find(name); if (a && a.text !== text) a.setText(text); }
function drawRows(self, game) {
  const m = self.m;
  for (let i = 0; i < SHAFTS; i++) {
    const built = i < m.shafts.length, next = i === m.shafts.length;
    const lock = game.find("Shaft " + (i + 1) + " rock");
    if (lock) { if (built) lock.hide(); else lock.show(); }
    const sign = game.find("Shaft " + (i + 1) + " sign");
    if (sign) { if (next) { sign.show(); sign.setColor(nextShaftCost(m) <= m.cash ? "#7ED957" : "#C9B79C"); } else sign.hide(); }
    setT(game, "Shaft " + (i + 1) + " sign text", next ? "Dig shaft " + (i + 1) + " · $" + fmt(nextShaftCost(m)) : "");
    for (const n of ["up", "up text", "boss", "boss text", "info", "crate", "crate text", "tap"]) { const a = game.find("Shaft " + (i + 1) + " " + n); if (a) { if (built) a.show(); else a.hide(); } }
    if (!built) continue;
    const s = m.shafts[i], cost = upCost(m, String(i));
    setT(game, "Shaft " + (i + 1) + " up text", "Lv " + s.lvl + " · Up $" + fmt(cost));
    const up = game.find("Shaft " + (i + 1) + " up"); if (up) up.setColor(cost <= m.cash ? "#7ED957" : "#9C8B74");
    setT(game, "Shaft " + (i + 1) + " boss text", s.mgr ? "Manager" : "Hire $" + fmt(mgrCost(String(i))));
    const boss = game.find("Shaft " + (i + 1) + " boss"); if (boss) boss.setColor(s.mgr ? "#FFD23F" : mgrCost(String(i)) <= m.cash ? "#7ED957" : "#9C8B74");
    setT(game, "Shaft " + (i + 1) + " info", minersAt(s.lvl) + " miner" + (minersAt(s.lvl) > 1 ? "s" : "") + " · " + money(m, shaftRate(m, i)) + "/s");
    setT(game, "Shaft " + (i + 1) + " crate text", money(m, s.crate));
    const tap = game.find("Shaft " + (i + 1) + " tap");
    if (tap) { if (!s.mgr && s.t < 0) tap.show(); else tap.hide(); }
  }
  setT(game, "Elevator up text", "Lift Lv " + m.elev.lvl + " · Up $" + fmt(upCost(m, "elev")));
  setT(game, "Elevator boss text", m.elev.mgr ? "Manager" : "Hire $" + fmt(mgrCost("elev")));
  setT(game, "Warehouse up text", "Carry Lv " + m.carry.lvl + " · Up $" + fmt(upCost(m, "carry")));
  setT(game, "Warehouse boss text", m.carry.mgr ? "Manager" : "Hire $" + fmt(mgrCost("carry")));
  for (const [n, part, mgr] of [["Elevator", "elev", m.elev.mgr], ["Warehouse", "carry", m.carry.mgr]]) {
    const up = game.find(n + " up"); if (up) up.setColor(upCost(m, part) <= m.cash ? "#7ED957" : "#9C8B74");
    const boss = game.find(n + " boss"); if (boss) boss.setColor(mgr ? "#FFD23F" : mgrCost(part) <= m.cash ? "#7ED957" : "#9C8B74");
  }
  setT(game, "Pile text", money(m, m.top));
  const et = game.find("Elevator tap"); if (et) { if (!m.elev.mgr && m.elev.t < 0 && m.shafts.some((s) => s.crate > 0)) et.show(); else et.hide(); }
  const ct = game.find("Warehouse tap"); if (ct) { if (!m.carry.mgr && m.carry.t < 0 && m.top > 0) ct.show(); else ct.hide(); }
}
/** Where the elevator cab is (depth below the top) at trip time t. */
function cabDepth(m) {
  const E = m.elev;
  if (E.t < 0) return 0;
  const sp = elevSpeed(E.lvl);
  let d = 0, time = 0;
  for (let k = 0; k < m.shafts.length; k++) {
    const leg = (depthOf(k) - d) / sp;
    if (E.t < time + leg) return d + (E.t - time) * sp;
    time += leg; d = depthOf(k);
    if (E.t < time + PAUSE) return d;
    time += PAUSE;
  }
  return Math.max(0, d - (E.t - time) * sp);
}
function drawMovers(self, game, dt) {
  const m = self.m;
  for (let i = 0; i < SHAFTS; i++) {
    const s = m.shafts[i], y = rowY(i) - 0.72;
    const n = s ? minersAt(s.lvl) : 0;
    for (let j = 0; j < 5; j++) {
      const a = self.miners[i][j];
      if (!a) continue;
      if (j >= n) { if (a.visible) a.hide(); continue; }
      if (!a.visible) a.show();
      const home = LAY.crate + 0.55 + j * 0.22, face = LAY.face - 0.55 - j * 0.18;
      let x = home, run = false, dir = 1;
      if (s.t >= 0) {
        const t = s.t;
        if (t < WALK) { x = home + (face - home) * (t / WALK); run = true; }
        else if (t < WALK + DIG) { x = face; dir = 1; }
        else { x = face + (home - face) * ((t - WALK - DIG) / WALK); run = true; dir = -1; }
      }
      a.setPosition(x, y, 0.3 + j * 0.01);
      const sc = a.scale, want = dir < 0 ? -Math.abs(sc[0]) : Math.abs(sc[0]);
      if (sc[0] !== want) a.setScale(want, sc[1], sc[2]);
      const clip = run ? "run" : "idle";
      if (self.clip[i * 5 + j] !== clip) { self.clip[i * 5 + j] = clip; a.play(clip); }
    }
    // Picks at the face: chips of ore fly while the miners dig.
    if (s && s.t >= WALK && s.t < WALK + DIG) {
      self.chip[i] = (self.chip[i] || 0) - dt;
      if (self.chip[i] <= 0) { self.chip[i] = 0.3; game.burst([LAY.face - 0.2, rowY(i) - 0.5, 1], { color: MINES[m.mine].face, color2: "#FFFFFF", count: 4, speed: 2, gravity: 6, size: 0.1 }); if (!self.demo && self.view(i)) game.sound("hit", 0.12); }
    }
  }
  const cab = game.find("Cab");
  if (cab) cab.setPosition(LAY.shaftX, LAY.cabTop - cabDepth(m), 0.6);
  setT(game, "Cab text", m.elev.load > 0 ? money(m, m.elev.load) : "");
  const ct = game.find("Cab text"); if (ct && cab) ct.setPosition(LAY.shaftX, cab.y + 0.75, 0.8);
  const c = m.carry, carrier = game.find("Carrier");
  if (carrier) {
    let x = LAY.carry.from, run = false, dir = 1;
    if (c.t >= 0) {
      const half = CARRY_T / 2;
      if (c.t < half) { x = LAY.carry.from + (LAY.carry.to - LAY.carry.from) * (c.t / half); run = true; }
      else { x = LAY.carry.to + (LAY.carry.from - LAY.carry.to) * ((c.t - half) / half); run = true; dir = -1; }
    }
    carrier.setPosition(x, LAY.carry.y, 0.5);
    const sc = carrier.scale, want = dir < 0 ? -Math.abs(sc[0]) : Math.abs(sc[0]);
    if (sc[0] !== want) carrier.setScale(want, sc[1], sc[2]);
    const clip = run ? "run" : "idle";
    if (self.clipC !== clip) { self.clipC = clip; carrier.play(clip); }
    const bag = game.find("Carrier load");
    if (bag) { bag.setText(c.t >= 0 && !c.sold ? money(m, c.load) : ""); bag.setPosition(x, LAY.carry.y + 0.85, 0.7); }
  }
}
function hud(self, game) {
  // The title demo leaves the HUD alone; the feed's preview card shows the demo mine's numbers.
  if (self.demo && game.feed.mode !== "preview") return;
  const m = self.m, stars = starsOf(m.earned);
  game.set("earned", Math.floor(m.earned));
  game.set("cash", "$" + fmt(m.cash));
  const r = idleRate(m);
  game.set("income", r > 0 ? "$" + fmt(r) + "/s idle" : "Hire managers to earn idle");
  game.set("mineName", MINES[m.mine].name + (MINES[m.mine].mult > 1 ? " · x" + MINES[m.mine].mult : ""));
  const goal = GOALS[Math.min(GOALS.length - 1, stars)];
  game.set("goalLine", stars >= 3 ? "★★★ Sell the mine to move on" : "★".repeat(stars) + "☆".repeat(3 - stars) + " next at $" + fmt(goal) + " earned");
  game.set("goalPct", stars >= 3 ? 100 : Math.floor((m.earned / goal) * 100));
  // A feed shift never sells the mine.
  game.set("canSell", canSell(m) && !game.feed.mode);
}
function persist(self, game) { if (self.demo) return; game.set("mineSave", saveText(self.m)); game.save(); }

function react(self, game, ev) {
  const m = self.m, loud = !self.demo;
  if (ev.e === "dug") {
    if (self.view(ev.shaft)) game.popText("+" + money(m, ev.n), [LAY.crate, rowY(ev.shaft) + 0.45, 3], { color: "#FFE066", size: 0.34 });
  } else if (ev.e === "pick") {
    if (loud && self.view(ev.shaft)) game.sound("place", 0.2);
  } else if (ev.e === "unload") {
    game.burst([LAY.pile[0], LAY.pile[1] + 0.3, 2], { color: MINES[m.mine].face, color2: "#FFFFFF", count: 8, speed: 2, gravity: 5 });
    if (loud) game.sound("place", 0.35);
  } else if (ev.e === "sold") {
    game.popText("+$" + fmt(ev.cash), [LAY.house[0], LAY.house[1] + 1.5, 4], { color: "#FFE066", size: 0.6 });
    game.burst([LAY.house[0], LAY.house[1] + 0.5, 3], { color: "#FFD23F", color2: "#FFFFFF", count: 14, speed: 3, shape: "star" });
    const h = game.find("Warehouse"); if (h) { const s = h.scale; game.tween(h, { scale: [s[0] * 1.05, s[1] * 0.95, s[2]] }, 0.08, { then: () => game.tween(h, { scale: s }, 0.2, { ease: "back" }) }); }
    if (loud) game.sound("coin", 0.5);
  } else if (ev.e === "star") {
    if (!loud) return;
    game.popText(ev.stars === 1 ? "★ You can sell this mine!" : "★".repeat(ev.stars) + " Mine goal!", [0, self.camY + 3, 6], { color: "#FFD23F", size: 0.6, life: 1.8 });
    game.sound("cheer", 0.6); game.flash("#FFF3B0", 0.25);
  } else if (ev.e === "work") {
    if (loud) game.sound("click", 0.35);
  } else if (ev.e === "empty") {
    if (loud) { game.popText(ev.part === "elev" ? "No ore in the crates yet" : "Nothing up top yet", ev.part === "elev" ? [LAY.shaftX + 1.6, 2.1, 6] : [0, 2.1, 6], { color: "#FFFFFF", size: 0.36 }); game.sound("fail", 0.3); }
  } else if (ev.e === "poor") {
    if (loud) { game.popText("Need $" + fmt(ev.cost), [0, self.camY, 7], { color: "#FFB3B3", size: 0.45 }); game.sound("fail", 0.35); }
  } else if (ev.e === "up") {
    const at = ev.part === "elev" ? [LAY.elevBtnX, LAY.surfUp.y, 5] : ev.part === "carry" ? [LAY.houseBtnX, LAY.surfUp.y, 5] : [LAY.up.x, rowY(Number(ev.part)) + LAY.btnY, 5];
    game.popText(ev.more ? "New miner!" : "Level " + ev.lvl, [at[0], at[1] + 0.6, 6], { color: "#FFFFFF", size: ev.more ? 0.5 : 0.4 });
    game.burst(at, { color: "#7ED957", color2: "#FFFFFF", count: ev.more ? 20 : 10, speed: 3, shape: "star" });
    if (loud) game.note(["C5", "D5", "E5", "G5", "A5", "C6"][Math.min(5, self.combo++)], 0.12, { wave: "triangle", volume: 0.3 });
  } else if (ev.e === "hire") {
    const at = ev.part === "elev" ? [LAY.elevBtnX, LAY.surfBoss.y, 5] : ev.part === "carry" ? [LAY.houseBtnX, LAY.surfBoss.y, 5] : [LAY.boss.x, rowY(Number(ev.part)) + LAY.btnY, 5];
    game.popText("Manager hired!", [at[0], at[1] + 0.6, 6], { color: "#FFD23F", size: 0.5 });
    game.burst(at, { color: "#FFD23F", color2: "#FFFFFF", count: 24, speed: 4, shape: "star" });
    if (loud) { game.sound("cheer", 0.5); game.flash("#FFF3B0", 0.15); }
  } else if (ev.e === "shaft") {
    const y = rowY(ev.shaft);
    game.burst([LAY.tunnel.x, y, 4], { color: MINES[m.mine].rock, color2: "#C9A27A", count: 40, speed: 5, gravity: 8 });
    game.popText("Shaft " + (ev.shaft + 1) + " open!", [LAY.tunnel.x, y + 0.6, 6], { color: "#FFFFFF", size: 0.6 });
    if (loud) { game.sound("smash", 0.7); game.shake(0.25, 0.3); }
    if (game.feed.mode !== "play") self.camTo = Math.max(self.camMin(), Math.min(LAY.cam.top, y + 2));
  }
}
function flush(self, game) {
  const evs = self.m.events; self.m.events = [];
  let bought = false;
  for (const ev of evs) { react(self, game, ev); if (ev.e === "up" || ev.e === "hire" || ev.e === "shaft") bought = true; }
  if (bought) persist(self, game);
}
function act(self, game, a) {
  if (!a) return;
  if (game.feed.mode === "play" && a.a === "shaft" && self.m.shafts.length >= FEED_SHAFTS) return;
  doMine(self.m, a);
  if (a.a !== "up") self.combo = 0;
  flush(self, game);
  drawRows(self, game);
  hud(self, game);
}

/** Feed mode: the shift's clock; when it runs out the run is over with the cash earned. */
function feedShift(self, game, dt) {
  self.shiftT += dt;
  const left = Math.max(0, Math.ceil(FEED_SHIFT - self.shiftT));
  if (left !== game.get("shiftLeft")) { game.set("shiftLeft", left); if (left <= 5 && left > 0) game.sound("click", 0.4); }
  if (self.shiftT < FEED_SHIFT) return;
  self.shiftOver = true; self.down = null;
  hud(self, game);
  game.popText("Shift over! $" + fmt(self.m.earned), [0, self.camY + 1, 7], { color: "#FFE066", size: 0.8, life: 2 });
  game.sound("cheer", 0.7);
  game.feed.over(Math.floor(self.m.earned));
}

behaviour("Mine", {
  settings: { demo: false },
  start(me, game) {
    // The feed's preview card is the title demo (Ruby Deep, run by its managers) on the play screen.
    if (game.feed.mode === "preview") this.demo = true;
    this.shiftT = 0; this.shiftOver = false;
    if (game.feed.mode === "play") game.set("shiftLeft", FEED_SHIFT);
    this.m = this.demo ? newMine(1) : loadMine(game.get("mineSave"));
    if (this.demo) {
      const m = this.m;
      m.shafts = [{ lvl: 6, crate: 30, t: -1, mgr: true }, { lvl: 3, crate: 0, t: -1, mgr: true }, { lvl: 1, crate: 0, t: -1, mgr: true }];
      m.elev.mgr = true; m.elev.lvl = 8; m.carry.mgr = true; m.carry.lvl = 9; m.cash = 1800; m.top = 20;
    }
    this.m.starNow = starsOf(this.m.earned);
    this.miners = [];
    for (let i = 0; i < SHAFTS; i++) { const row = []; for (let j = 0; j < 5; j++) row.push(game.find("Miner " + (i + 1) + "-" + (j + 1))); this.miners.push(row); }
    this.clip = []; this.clipC = ""; this.chip = []; this.combo = 0; this.saveT = 0; this.pending = 0;
    this.cam = game.find("Camera");
    this.camY = LAY.cam.top; this.camTo = null; this.down = null;
    this.camMin = () => Math.min(LAY.cam.top, rowY(Math.min(SHAFTS - 1, this.m.shafts.length)) + 4);
    this.view = (i) => Math.abs(rowY(i) - this.camY) < LAY.cam.half;
    if (this.cam) this.cam.setPosition(0, this.camY, this.cam.z);
    // Paint the ore face in this mine's colours.
    for (let i = 0; i < SHAFTS; i++) { const f = game.find("Shaft " + (i + 1) + " face"); if (f) f.setColor(MINES[this.m.mine].face); }
    for (const a of game.byTag("rock")) a.setColor(MINES[this.m.mine].rock);
    for (const a of game.byTag("gem")) a.hide();
    for (const a of game.byTag("gem " + MINES[this.m.mine].ore)) a.show();
    // Back after a while: the managers kept working (time since the last save, so a trip to the menu counts too, once).
    const away = this.demo ? 0 : awaySince(game);
    if (away > 60) {
      const got = awayPay(this.m, away);
      if (got > 0) {
        this.pending = got;
        game.set("awayLine", "Your managers earned $" + fmt(got) + " in " + (away >= 3600 ? Math.floor(away / 3600) + "h " : "") + Math.floor((away % 3600) / 60) + "m" + (away > DATA.awayCap ? " (3 h max)" : ""));
        game.showScreen("Welcome back");
      } else game.popText("Hire managers to keep digging while you are away", [0, 2.6, 6], { color: "#FFFFFF", size: 0.4, life: 2.5 });
    }
    game.set("cmd", "");
    drawRows(this, game); hud(this, game);
    persist(this, game);
  },
  update(me, game, dt) {
    if (this.shiftOver) return;
    const m = this.m;
    if (game.feed.mode === "play") feedShift(this, game, dt);
    // Buttons on the screens talk through the "cmd" variable.
    const cmd = String(game.get("cmd") || "");
    if (cmd) {
      game.set("cmd", "");
      if (cmd === "collect" && this.pending > 0) {
        m.cash += this.pending; m.earned += this.pending;
        game.popText("+$" + fmt(this.pending), [0, this.camY + 2, 7], { color: "#FFE066", size: 0.8 });
        game.burst([0, this.camY + 2, 7], { color: "#FFD23F", color2: "#FFFFFF", count: 40, speed: 5, shape: "star" });
        game.sound("coin", 0.8); game.wait(0.15, () => game.sound("cheer", 0.5));
        this.pending = 0;
        const s = starsOf(m.earned); if (s > m.starNow) m.starNow = s;
        persist(this, game);
      } else if (cmd === "sell") {
        const r = sellMine(m);
        if (r) {
          this.m = r.next;
          game.set("resultTitle", r.from + " sold!");
          game.set("stars", r.stars);
          game.set("starLine", "★".repeat(r.stars) + "☆".repeat(3 - r.stars));
          game.set("resultLine", "Earned $" + fmt(r.earned) + " · best here " + "★".repeat(r.best) + "☆".repeat(3 - r.best));
          game.set("nextLine", "Next: " + r.to + " (income x" + MINES[r.next.mine].mult + ")");
          game.sound("cheer", 0.8); game.wait(0.2, () => game.sound("combo", 0.6));
          game.flash("#FFF3B0", 0.3);
          persist(this, game);
          game.showScreen("Results");
          return;
        }
      }
    }
    if (this.demo) { this.think = (this.think || 0) - dt; if (this.think <= 0) { this.think = 1.2; for (const a of autoMine(m)) doMine(m, a); } }
    step(m, dt);
    flush(this, game);
    drawMovers(this, game, dt);
    this.drawT = (this.drawT || 0) - dt;
    if (this.drawT <= 0) { this.drawT = 0.2; drawRows(this, game); hud(this, game); }
    this.saveT += dt;
    if (this.saveT >= 5) { this.saveT = 0; persist(this, game); }
    // Camera: eases to a target after a new shaft; otherwise follows the finger.
    if (this.camTo !== null && !this.down) {
      this.camY += (this.camTo - this.camY) * Math.min(1, dt * 4);
      if (Math.abs(this.camTo - this.camY) < 0.02) { this.camY = this.camTo; this.camTo = null; }
      if (this.cam) this.cam.setPosition(0, this.camY, this.cam.z);
    }
    if (this.demo && this.cam) { this.demoT = (this.demoT || 0) + dt; this.camY = LAY.cam.top - 2.5 + Math.sin(this.demoT * 0.25) * 2.5; this.cam.setPosition(0, this.camY, this.cam.z); }
  },
  on: {
    pointerDown(me, game, p) {
      if (this.demo || this.shiftOver || !p) return;
      this.down = { x: p.x, y: p.y, world: p.world, lastY: p.y, moved: false };
    },
    pointerMove(me, game, p) {
      const d = this.down;
      // In a feed the view stays put: the two shafts of a shift fit on the screen.
      if (!d || !p || game.feed.mode === "play") return;
      if (Math.abs(p.y - d.y) > 10) d.moved = true;
      if (!d.moved) return;
      const h = (game.screen && game.screen.height) || 844;
      this.camY = Math.max(this.camMin(), Math.min(LAY.cam.top, this.camY + ((p.y - d.lastY) / h) * LAY.cam.half * 2));
      d.lastY = p.y;
      this.camTo = null;
      if (this.cam) this.cam.setPosition(0, this.camY, this.cam.z);
    },
    pointerUp(me, game, p) {
      const d = this.down;
      this.down = null;
      // A cancelled release is a vertical swipe the feed took (to the next game): no tap.
      if (!d || d.moved || !d.world || (p && p.cancelled)) return;
      act(this, game, hitTest(this.m, d.world));
    },
  },
});
`;

// ---------- the scene ----------

const SKY = '#8ED6FF', INK = '#3B2A20';
const POST: PostSettings = { enabled: true, bloom: 0.25, bloomThreshold: 0.8, vignette: 0.25, saturation: 1.1, contrast: 1.05, brightness: 1.0, fringing: 0, sharpen: 0.1 };
const GEMS: Array<[string, string, number]> = [['emerald', 'items-emerald', 123 / 128], ['ruby', 'items-ruby', 128 / 109], ['crystal', 'items-crystal', 119 / 128]];

function button(name: string, at: [number, number], w: number, text: string, about: string): SceneObject[] {
  return [rect(name, [at[0], at[1], 1], w, MINE_LAYOUT.btnH, '#9C8B74', { about }), label(`${name} text`, text, [at[0], at[1], 1.1], 0.24, '#FFFFFF')];
}

function mineObjects(p: Project): SceneObject[] {
  const L = MINE_LAYOUT;
  const out: SceneObject[] = [];
  const deep = -3 - 3.2 * 4 - 3;
  // Sky, hills and the ground.
  out.push(rect('Sky', [0, 8, -8], 12, 16, SKY), oval('Sun', [2.6, 6.6, -7.5], 1.6, 1.6, '#FFE27A'));
  out.push(oval('Hill', [-2.6, 0.6, -7], 6, 3.2, '#7CC46A'), oval('Hill far', [2.8, 0.7, -7.2], 6.5, 2.6, '#9AD488'));
  out.push(rect('Rock', [0, (0.3 + deep) / 2, -6], 12, 0.3 - deep, '#5B4636', { tags: ['rock'], about: 'The mountain: shafts are dug down into it.' }));
  out.push(rect('Grass edge', [0, 0.3, -5.5], 12, 0.25, '#5DBB3F'));
  // Elevator: the shaft, headframe, cab and the ore pile on top.
  out.push(rect('Lift shaft', [L.shaftX, (0.3 + deep) / 2, -5], 0.95, 0.3 - deep, '#2A1E17'));
  for (let y = 0; y > deep; y -= 1.6) out.push(rect('Lift rail', [L.shaftX, y - 0.8, -4.9], 0.85, 0.08, '#6E5640', { batch: true }));
  out.push(rect('Headframe left', [L.shaftX - 0.45, 1.3, -4.5], 0.12, 2.0, '#8A5A3A'), rect('Headframe right', [L.shaftX + 0.45, 1.3, -4.5], 0.12, 2.0, '#8A5A3A'), rect('Headframe top', [L.shaftX, 2.3, -4.5], 1.15, 0.14, '#8A5A3A'), oval('Wheel', [L.shaftX, 2.4, -4.4], 0.5, 0.5, '#C9A27A'));
  out.push(rect('Cab', [L.shaftX, L.cabTop, 0.6], 0.8, 1.0, '#C8553D', { about: 'The elevator cab: rides down, collects every crate, brings the ore up. Tap the shaft to send it.' }), label('Cab text', '', [L.shaftX, L.cabTop + 0.75, 0.8], 0.24, '#FFFFFF'));
  out.push(label('Elevator tap', 'TAP', [L.shaftX, 1.95, 2], 0.3, '#FFE066'));
  out.push(rect('Pile', [L.pile[0], L.pile[1], 0], 0.85, 0.85, '#FFFFFF', { asset: packImage(p, 'tiles-crate'), about: 'Ore brought up by the elevator waits here for the carrier.' }), label('Pile text', '$0', [L.pile[0], L.pile[1] + 0.75, 0.2], 0.26, '#FFFFFF'));
  // Warehouse and carrier.
  const [hx, hy] = L.house;
  out.push(rect('Warehouse', [hx, hy, -0.3], 2.3, 1.9, '#E9C58A', { about: 'The warehouse: the carrier sells the ore here. Tap the surface to send him.' }), rect('Warehouse roof', [hx, hy + 1.1, -0.25], 2.6, 0.42, '#C8553D'), rect('Warehouse door', [hx - 0.35, hy - 0.4, -0.2], 0.8, 1.1, '#8A5A3A'), label('Warehouse sign', 'SELL', [hx + 0.55, hy + 0.3, -0.1], 0.3, INK));
  out.push(label('Warehouse tap', 'TAP', [0, 2.1, 2], 0.3, '#FFE066'));
  const carrier = animSprite(p, 'Carrier', [L.carry.from, L.carry.y, 0.5], 1.0, [{ name: 'idle', anim: 'hero-idle' }, { name: 'run', anim: 'hero-run' }], { about: 'The carrier: walks ore from the pile to the warehouse.' });
  carrier.ignoreTaps = true;
  out.push(carrier, label('Carrier load', '', [L.carry.from, L.carry.y + 0.85, 0.7], 0.24, '#FFFFFF'));
  out.push(...button('Elevator up', [L.elevBtnX, L.surfUp.y], 2.1, 'Lift Lv 1', 'Upgrade the elevator: carries more, rides faster.'), ...button('Elevator boss', [L.elevBtnX, L.surfBoss.y], 2.1, 'Hire', 'Hire an elevator manager: it rides by itself.'));
  out.push(...button('Warehouse up', [L.houseBtnX, L.surfUp.y], 2.1, 'Carry Lv 1', 'Upgrade the carrier: carries more each walk.'), ...button('Warehouse boss', [L.houseBtnX, L.surfBoss.y], 2.1, 'Hire', 'Hire a warehouse manager: the carrier walks by himself.'));
  // Five shaft rows (only the dug ones show; the next one has a sign).
  for (let i = 0; i < 5; i++) {
    const y = -3 - 3.2 * i, n = i + 1;
    out.push(rect(`Shaft ${n} tunnel`, [L.tunnel.x, y - 0.25, -2], L.tunnel.w, L.tunnel.h, '#2E211A', { about: `Shaft ${n}: tap it to send the miners for one round.` }));
    out.push(rect(`Shaft ${n} floor`, [L.tunnel.x, y - 1.2, -1.9], L.tunnel.w, 0.12, '#8A6A4A'), rect(`Shaft ${n} beam`, [L.tunnel.x - 1.2, y - 0.25, -1.8], 0.14, L.tunnel.h, '#8A5A3A'), rect(`Shaft ${n} beam 2`, [L.tunnel.x + 1.3, y - 0.25, -1.8], 0.14, L.tunnel.h, '#8A5A3A'));
    out.push(oval(`Shaft ${n} lamp`, [L.tunnel.x + 0.05, y + 0.5, -1.7], 0.28, 0.28, '#FFE27A'));
    out.push(rect(`Shaft ${n} face`, [L.face, y - 0.3, -1.5], 0.75, 1.75, '#2FA36B'));
    for (const [k, id, aspect] of GEMS) {
      for (const [dx, dy, s] of [[-0.1, 0.25, 0.42], [0.12, -0.35, 0.36], [-0.05, -0.85, 0.3]] as Array<[number, number, number]>) {
        out.push(rect(`Shaft ${n} ${k}`, [L.face + dx, y + dy, -1.4], Math.round(s * aspect * 100) / 100, s, '#FFFFFF', { asset: packImage(p, id), tags: ['gem', `gem ${k}`] }));
      }
    }
    out.push(rect(`Shaft ${n} crate`, [L.crate, y - 0.8, 0.2], 0.8, 0.8, '#FFFFFF', { asset: packImage(p, 'tiles-crate'), about: `Shaft ${n}'s crate: the miners drop ore here for the elevator.` }), label(`Shaft ${n} crate text`, '$0', [L.crate, y - 0.05, 0.3], 0.26, '#FFFFFF'));
    out.push(label(`Shaft ${n} tap`, 'TAP', [L.tunnel.x + 0.6, y + 0.25, 1], 0.36, '#FFE066'));
    out.push(...button(`Shaft ${n} up`, [L.up.x, y + L.btnY], L.up.w, 'Lv 1', `Upgrade shaft ${n}: more ore per miner, and a new miner every four levels.`), ...button(`Shaft ${n} boss`, [L.boss.x, y + L.btnY], L.boss.w, 'Hire', `Hire a manager for shaft ${n}: the miners dig by themselves.`));
    out.push(label(`Shaft ${n} info`, '', [0.5, y + L.btnY, 1.1], 0.2, '#FFFFFF'));
    for (let j = 0; j < 5; j++) {
      const a = animSprite(p, `Miner ${n}-${j + 1}`, [L.crate + 0.55 + j * 0.22, y - 0.72, 0.3 + j * 0.01], 0.95, [{ name: 'idle', anim: 'hero-idle' }, { name: 'run', anim: 'hero-run' }], { tags: ['miner'], about: `A miner in shaft ${n}.`, visible: i === 0 && j === 0 });
      a.ignoreTaps = true;
      out.push(a);
    }
    // Undug rock and the sign to dig the next shaft.
    out.push(rect(`Shaft ${n} rock`, [L.tunnel.x, y - 0.25, 1.5], L.tunnel.w + 0.1, L.tunnel.h + 0.1, '#5B4636', { tags: ['rock'], visible: i > 0 }));
    out.push(rect(`Shaft ${n} sign`, [L.tunnel.x, y - 0.25, 1.6], 3.6, 0.8, '#C9B79C', { visible: i === 1, about: `Dig shaft ${n} (tap when you can afford it).` }), label(`Shaft ${n} sign text`, '', [L.tunnel.x, y - 0.25, 1.7], 0.28, INK));
  }
  return out;
}

export function idleMineProject(): Project {
  const p = newProject('Idle Mine', '2d');
  p.example = 'idlemine';
  p.scenes = [];
  p.assets = [];
  p.settings.ui = { theme: 'arcade', primary: '#FFB627', accent: '#7ED957', text: '#FFFFFF', panel: 'rgba(40,28,20,0.92)', radius: 14 };
  p.variables = [
    newVariable('mineSave', '', true), newVariable('earned', 0), newVariable('shiftLeft', 0), newVariable('cash', '$0'), newVariable('income', ''), newVariable('mineName', ''), newVariable('goalLine', ''), newVariable('goalPct', 0),
    newVariable('canSell', false), newVariable('cmd', ''), newVariable('awayLine', ''), newVariable('resultTitle', ''), newVariable('stars', 0), newVariable('starLine', ''), newVariable('resultLine', ''), newVariable('nextLine', ''),
  ];
  const play = newScript('Mine', 'developer', MINE_PLAY_SOURCE);
  play.settings = [{ key: 'demo', label: 'Run by itself (title screen)', value: false }];
  play.steps = [
    'Load the mine from the saved "mineSave" text; if the player was away (game.secondsAway), managers earned cash meanwhile: show the Welcome back card.',
    'Tap a shaft: its miners walk to the ore face, dig and drop the ore in the crate. Tap the lift: the cab rides down, collects every crate and brings the ore up. Tap the surface: the carrier sells it at the warehouse.',
    'Managers run their part by themselves. Upgrade buttons add ore per miner (a new miner every four levels), lift capacity and speed, carrier capacity.',
    'Dig deeper shafts for richer ore. Earned goals give stars; with one star the mine can be sold for a richer one (x3 income).',
    'Drag up and down to scroll the mine; the mine is saved every few seconds.',
  ];
  p.scripts = [play];

  const hud = newScreen('Mine HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{cash}', anchor: 'top', align: 'left', size: 'huge', color: '#FFE066' }),
    pauseButton(),
    el({ type: 'text', text: '{mineName} · {income}', anchor: 'top', align: 'left', size: 'small', color: '#FFFFFF' }),
    el({ type: 'bar', bind: 'goalPct', max: 100, anchor: 'top', color: '#FFD23F' }),
    el({ type: 'text', text: '{goalLine}', anchor: 'top', size: 'small', color: '#FFFFFF' }),
    // A feed run is one shift: its clock (only set in a feed), where the pause button is outside a feed.
    el({ type: 'text', text: '⏱ {shiftLeft}', anchor: 'top', align: 'right', size: 'big', color: '#FFE066', showWhen: { name: 'shiftLeft', op: 'gt', value: 0 } }),
    el({ type: 'button', text: 'Sell mine', anchor: 'bottom', size: 'big', showWhen: { name: 'canSell', op: 'eq', value: true }, actions: [act('playSound', { preset: 'select' }), act('showScreen', { screen: 'Sell' })] }),
  ];
  const sell = newScreen('Sell', 'overlay');
  sell.pausesGame = true;
  sell.background = 'rgba(30,20,14,0.9)';
  sell.elements = [
    el({ type: 'text', text: 'Sell this mine?', anchor: 'center', size: 'huge', color: '#FFE066' }),
    el({ type: 'text', text: 'You keep your stars and start a richer mine from scratch (managers and upgrades stay here).', anchor: 'center', size: 'small' }),
    el({ type: 'button', text: 'Sell it', anchor: 'center', size: 'big', actions: [act('hideScreen', { screen: 'Sell' }), act('setVar', { name: 'cmd', value: 'sell' })] }),
    el({ type: 'button', text: 'Keep digging', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Sell' })] }),
  ];
  const welcome = newScreen('Welcome back', 'overlay');
  welcome.pausesGame = true;
  welcome.background = 'rgba(30,20,14,0.9)';
  welcome.elements = [
    el({ type: 'text', text: 'Welcome back!', anchor: 'center', size: 'huge', color: '#FFE066' }),
    el({ type: 'text', text: '{awayLine}', anchor: 'center', size: 'normal' }),
    el({ type: 'button', text: 'Collect', anchor: 'center', size: 'big', actions: [act('hideScreen', { screen: 'Welcome back' }), act('setVar', { name: 'cmd', value: 'collect' })] }),
  ];
  const results = newScreen('Results', 'overlay');
  results.pausesGame = true;
  results.background = 'rgba(30,20,14,0.92)';
  results.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'huge', color: '#FFE066' }),
    el({ type: 'text', text: '{starLine}', anchor: 'center', size: 'huge', color: '#FFD23F' }),
    el({ type: 'text', text: '{resultLine}', anchor: 'center', size: 'normal' }),
    el({ type: 'text', text: '{nextLine}', anchor: 'center', size: 'small', color: '#7ED957' }),
    el({ type: 'button', text: 'Next mine', anchor: 'center', size: 'big', actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Title' })] }),
  ];
  const pause = pauseOverlay('rgba(30,20,14,0.9)', 'Title', [el({ type: 'text', text: 'Managers keep digging while you are away (up to 3 hours).', anchor: 'center', size: 'small' })], false);
  const titleScreen = newScreen('Title screen', 'hud');
  titleScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'IDLE', anchor: 'top', size: 'huge', color: '#FFE066' }),
    el({ type: 'text', text: 'MINE', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Tap shafts to dig, the lift to bring ore up and the surface to sell it. Upgrade, hire managers, dig deeper, sell the mine for a richer one. Managers dig while you are away.', anchor: 'bottom', size: 'small' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Play' })] }),
  ];
  p.screens = [hud, pause, sell, welcome, results, titleScreen];

  const scene = flat2d('Play', SKY, MINE_LAYOUT.cam.half, [0, MINE_LAYOUT.cam.top], POST);
  scene.about = 'The mine: the Mine script (on the Tycoon group) runs the shafts, lift and warehouse, scrolls the view and saves the mine.';
  scene.hud = [hud.id];
  const boss = group('Tycoon');
  boss.about = 'Runs the mine: the Mine script.';
  boss.behaviours = [newBehaviour('script', play.id, play.name, { demo: false })];
  scene.objects.push(...mineObjects(p), boss);
  scene.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'whistle', volume: 0.4 })], 'A whistle: the shift starts.')];

  const title = flat2d('Title', SKY, MINE_LAYOUT.cam.half, [0, MINE_LAYOUT.cam.top], POST);
  title.about = 'The title: a demo mine (Ruby Deep) runs itself behind the logo while the view drifts up and down.';
  title.hud = [titleScreen.id];
  const tb = group('Tycoon');
  tb.about = 'Runs the demo mine.';
  tb.behaviours = [newBehaviour('script', play.id, play.name, { demo: true })];
  title.objects.push(...mineObjects(p), tb);
  title.rules = [];
  p.scenes = [title, scene];
  p.start = title.id;
  return p;
}
