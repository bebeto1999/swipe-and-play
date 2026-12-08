/**
 * Pizza Rush: a 3D pizza shop seen from above. Drag anywhere to steer the chef (a floating
 * joystick): walk past the oven to stack fresh pizza boxes on your tray, walk to the counter to put
 * them out, and stand there to serve the queue. Customers pay onto a pile of cash you walk over to
 * collect; with tables they sit, eat and leave a tip. Stand on the glowing pad to pay for the next
 * thing: a second oven, tables, a bigger tray, a kitchen helper who carries pizzas by himself, a
 * drive-thru window for cars, a cashier, faster ovens, speed shoes and a neon sign. Each day lasts
 * two and a half minutes with a goal of customers served; stars for beating it, and the shop (cash
 * and everything bought) is saved.
 *
 * Built from scene objects (the room, ovens, counter, tables, window, pads, the chef and staff are
 * characters with the Animator built-in), hidden templates (pizza boxes, customers, cars, cash) the
 * play script spawns, and screens for the HUD and results. The shop rules are a plain simulation
 * (PIZZA_CORE) with positions, which the tests drive with a bot chef.
 */
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import { act, el, group, hidden, model, pauseButton, pauseOverlay, prim, rule, when, words } from './simkit';

// ---------- the shop rules (no engine calls; the tests run this too) ----------

export const PIZZA_LAYOUT = {
  room: { x0: -5.6, x1: 5.6, z0: -9.0, z1: 7.0 },
  ovens: [{ x: -3.5, z: -8.4 }, { x: -0.5, z: -8.4 }, { x: 2.5, z: -8.4 }],
  pickupZ: -7.1,
  counter: { x: 0, z: -3, w: 4, d: 0.9 },
  pad: { x: 0, z: -4.1 },
  pile: { x: 2.9, z: -4.0 },
  queue: { x: 0, z: -1.75, step: 1.05 },
  door: { x: 0, z: 8.2 },
  tables: [{ x: 3.6, z: 0.6 }, { x: 3.6, z: 3.6 }, { x: -3.6, z: 0.6 }, { x: -3.6, z: 3.6 }],
  window: { x: -5.05, z: -5.6, sillX: -5.75, laneX: -6.9, carZ: -5.6 },
  drivePile: { x: -4.3, z: -6.9 },
  start: { x: 0.8, z: -5.8 },
};

export const PIZZA_UNLOCKS = [
  { id: 'oven2', name: 'Oven 2', cost: 30, pad: [-0.5, -6.0] },
  { id: 'table1', name: 'A table', cost: 40, pad: [3.6, 1.9] },
  { id: 'tray', name: 'Bigger tray', cost: 60, pad: [-2.2, -5.0] },
  { id: 'table2', name: 'Table 2', cost: 80, pad: [3.6, 4.9] },
  { id: 'helper', name: 'Kitchen helper', cost: 150, pad: [-4.3, -6.0] },
  { id: 'drive', name: 'Drive-thru', cost: 200, pad: [-4.4, -4.3] },
  { id: 'oven3', name: 'Oven 3', cost: 260, pad: [2.5, -6.0] },
  { id: 'cashier', name: 'Cashier', cost: 320, pad: [1.3, -5.0] },
  { id: 'fast', name: 'Faster ovens', cost: 380, pad: [4.4, -6.0] },
  { id: 'tables34', name: 'Tables 3 & 4', cost: 450, pad: [-3.6, 1.9] },
  { id: 'shoes', name: 'Speed shoes', cost: 520, pad: [4.4, -4.4] },
  { id: 'sign', name: 'Neon sign', cost: 800, pad: [-1.8, 5.4] },
] as Array<{ id: string; name: string; cost: number; pad: [number, number] }>;

export const PIZZA_CORE = `// ---- Pizza Rush core: chef, ovens, counter, customers, tables, drive-thru, unlocks, days ----
const LAY = ${JSON.stringify(PIZZA_LAYOUT)};
const UNLOCKS = ${JSON.stringify(PIZZA_UNLOCKS)};
const DAY_LEN = 150, PRICE = 5, CAR_PRICE = 8, TIP = 2, PATIENCE = 50, CAR_PATIENCE = 60;
const OVEN_MAX = 5, COUNTER_MAX = 10, WINDOW_MAX = 8, HELPER_CAP = 4, R = 0.35;

function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function has(s, id) { const k = UNLOCKS.findIndex((u) => u.id === id); return k >= 0 && k < s.next; }
function capOf(s) { return has(s, "tray") ? 6 : 4; }
function ovenTime(s) { return has(s, "fast") ? 2.2 : 3.2; }
function speedOf(s) { return has(s, "shoes") ? 5.6 : 4.3; }
function ovenOpen(s, k) { return k === 0 || (k === 1 && has(s, "oven2")) || (k === 2 && has(s, "oven3")); }
function tableOpen(s, k) { return k === 0 ? has(s, "table1") : k === 1 ? has(s, "table2") : has(s, "tables34"); }
function goalOf(day) { return 6 + 2 * day; }
function spawnGap(s) { return Math.max(3.2, 8.4 - 0.5 * (s.day - 1)) * (has(s, "sign") ? 0.7 : 1); }
function starsFor(served, goal) { return served >= Math.ceil(goal * 1.7) ? 3 : served >= Math.ceil(goal * 1.35) ? 2 : served >= goal ? 1 : 0; }
function dist(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }

function newSave() { return { day: 1, cash: 0, next: 0, paid: 0, best: {} }; }
function loadSave(text) {
  let d = null;
  try { d = JSON.parse(String(text || "")); } catch (e) { d = null; }
  const s = newSave();
  if (!d || typeof d !== "object") return s;
  s.day = Math.max(1, Math.floor(Number(d.day) || 1));
  s.cash = Math.max(0, Math.floor(Number(d.cash) || 0));
  s.next = Math.max(0, Math.min(UNLOCKS.length, Math.floor(Number(d.next) || 0)));
  s.paid = Math.max(0, Math.floor(Number(d.paid) || 0));
  s.best = d.best && typeof d.best === "object" ? d.best : {};
  return s;
}

/** A fresh day in the shop (what was bought stays). */
function newDay(save, seed) {
  const s = {
    day: save.day, t: 0, len: DAY_LEN, goal: goalOf(save.day), served: 0, lost: 0, over: false, stars: 0,
    cash: save.cash, next: save.next, paid: save.paid, best: save.best || {},
    me: { x: LAY.start.x, z: LAY.start.z, yaw: 180, stack: [], cd: 0, moving: false },
    ovens: LAY.ovens.map((o) => ({ x: o.x, z: o.z, stack: [], t: 0 })),
    counter: [], window: [], serveCd: 0, carCd: 0,
    piles: [{ id: "main", x: LAY.pile.x, z: LAY.pile.z, amt: 0 }, { id: "drive", x: LAY.drivePile.x, z: LAY.drivePile.z, amt: 0 }].concat(LAY.tables.map((t, k) => ({ id: "tip" + k, x: t.x, z: t.z + 1.15, amt: 0 }))),
    tables: LAY.tables.map((t) => ({ x: t.x, z: t.z, who: 0 })),
    cust: [], queue: [], custN: 0, spawnT: 1.5,
    helper: { x: -4.6, z: -6.6, yaw: 0, stack: [], cd: 0, moving: false },
    cars: [], carN: 0, carT: 4,
    pid: 0, rnd: rng(seed || save.day * 7919 + 17), events: [],
  };
  return s;
}
function saveOf(s) { return { day: s.day, cash: s.cash, next: s.next, paid: s.paid, best: s.best }; }
function newPizza(s) { return ++s.pid; }

// ---- moving about ----
function boxes(s) {
  const c = LAY.counter, out = [[c.x - c.w / 2, c.x + c.w / 2, c.z - c.d / 2, c.z + c.d / 2]];
  LAY.ovens.forEach((o, k) => { if (ovenOpen(s, k)) out.push([o.x - 0.9, o.x + 0.9, o.z - 0.7, o.z + 0.75]); });
  LAY.tables.forEach((t, k) => { if (tableOpen(s, k)) out.push([t.x - 0.7, t.x + 0.7, t.z - 0.7, t.z + 0.7]); });
  return out;
}
/** Keeps a walker (radius R) inside the room and out of the furniture. */
function collide(s, p) {
  const r = LAY.room;
  p.x = Math.max(r.x0 + R, Math.min(r.x1 - R, p.x));
  p.z = Math.max(r.z0 + R, Math.min(r.z1 - R, p.z));
  for (const b of boxes(s)) {
    const nx = Math.max(b[0], Math.min(b[1], p.x)), nz = Math.max(b[2], Math.min(b[3], p.z));
    const dx = p.x - nx, dz = p.z - nz, d = Math.hypot(dx, dz);
    if (d >= R) continue;
    if (d > 1e-6) { p.x = nx + (dx / d) * R; p.z = nz + (dz / d) * R; }
    else {
      // Inside the box: out by the nearest side.
      const pen = [[p.x - b[0] + R, -1, 0], [b[1] - p.x + R, 1, 0], [p.z - b[2] + R, 0, -1], [b[3] - p.z + R, 0, 1]].sort((a, b2) => a[0] - b2[0])[0];
      p.x += pen[1] * pen[0]; p.z += pen[2] * pen[0];
    }
  }
}
function walk(s, p, dx, dz, speed, dt) {
  const len = Math.hypot(dx, dz);
  p.moving = len > 0.05;
  if (!p.moving) return;
  const k = Math.min(1, len);
  p.x += (dx / len) * speed * k * dt; p.z += (dz / len) * speed * k * dt;
  p.yaw = Math.atan2(dx, dz) * 180 / Math.PI;
  collide(s, p);
}
/** Does the straight walk from (ax, az) to (bx, bz) pass through box b (grown by pad)? */
function hitBox(ax, az, bx, bz, b, pad) {
  for (let i = 1; i <= 16; i++) { const x = ax + ((bx - ax) * i) / 16, z = az + ((bz - az) * i) / 16; if (x > b[0] - pad && x < b[1] + pad && z > b[2] - pad && z < b[3] + pad) return true; }
  return false;
}
/** A step toward a point, round the corners of whatever furniture is in the way (counter, ovens, tables). */
function steer(s, p, tx, tz) {
  const r = LAY.room, m = R + 0.3, pad = R - 0.05;
  for (const b of boxes(s)) {
    // Furniture right next to the goal (a seat, a tip on a table) is not in the way.
    if (tx > b[0] - R - 0.15 && tx < b[1] + R + 0.15 && tz > b[2] - R - 0.15 && tz < b[3] + R + 0.15) continue;
    if (!hitBox(p.x, p.z, tx, tz, b, pad)) continue;
    // Shortest way round this box: from here, over its corners, to the goal.
    const nodes = [[p.x, p.z]];
    for (const [cx, cz] of [[b[0] - m, b[2] - m], [b[1] + m, b[2] - m], [b[1] + m, b[3] + m], [b[0] - m, b[3] + m]]) {
      if (cx < r.x0 + R || cx > r.x1 - R || cz < r.z0 + R || cz > r.z1 - R) continue;
      if (Math.hypot(cx - p.x, cz - p.z) < 0.2) continue;
      nodes.push([cx, cz]);
    }
    nodes.push([tx, tz]);
    const n = nodes.length, far = new Array(n).fill(1e9), from = new Array(n).fill(-1), done = new Array(n).fill(false);
    far[0] = 0;
    for (let it = 0; it < n; it++) {
      let u = -1;
      for (let k = 0; k < n; k++) if (!done[k] && (u < 0 || far[k] < far[u])) u = k;
      if (u < 0 || far[u] >= 1e9) break;
      done[u] = true;
      for (let v = 0; v < n; v++) {
        if (done[v] || hitBox(nodes[u][0], nodes[u][1], nodes[v][0], nodes[v][1], b, pad)) continue;
        const d = far[u] + Math.hypot(nodes[v][0] - nodes[u][0], nodes[v][1] - nodes[u][1]);
        if (d < far[v]) { far[v] = d; from[v] = u; }
      }
    }
    let k = n - 1;
    if (from[k] < 0) continue;
    while (from[k] > 0) k = from[k];
    return [nodes[k][0] - p.x, nodes[k][1] - p.z];
  }
  return [tx - p.x, tz - p.z];
}

// ---- the day ----
function seatOf(t) { return { x: t.x + (t.x > 0 ? -0.95 : 0.95), z: t.z + 0.05 }; }
function queueSpot(k) { return { x: LAY.queue.x, z: LAY.queue.z + k * LAY.queue.step }; }
function nextUnlock(s) { return UNLOCKS[s.next] || null; }

function step(s, dt, input) {
  let left = Math.max(0, dt);
  while (left > 1e-9) { const d = Math.min(0.05, left); tick(s, d, input || { dx: 0, dz: 0 }); left -= d; }
}
function tick(s, dt, input) {
  if (s.over) return;
  s.t += dt;
  const me = s.me;
  walk(s, me, input.dx, input.dz, speedOf(s), dt);
  me.cd -= dt;
  const cap = capOf(s);
  // The chef's hands: take from an oven, put out on the counter or the window, pay a pad, pick up cash.
  if (me.cd <= 0) {
    let did = false;
    for (let k = 0; k < 3 && !did; k++) {
      const o = s.ovens[k];
      if (ovenOpen(s, k) && o.stack.length && me.stack.length < cap && dist(me.x, me.z, o.x, LAY.pickupZ) < 1.3) { me.stack.push(o.stack.pop()); s.events.push({ e: "take", who: "me" }); did = true; }
    }
    if (!did && me.stack.length && s.counter.length < COUNTER_MAX && dist(me.x, me.z, LAY.pad.x, LAY.pad.z) < 1.2) { s.counter.push(me.stack.pop()); s.events.push({ e: "drop", at: "counter" }); did = true; }
    if (!did && has(s, "drive") && me.stack.length && s.window.length < WINDOW_MAX && dist(me.x, me.z, LAY.window.x, LAY.window.z) < 1.1) { s.window.push(me.stack.pop()); s.events.push({ e: "drop", at: "window" }); did = true; }
    if (did) me.cd = 0.1;
  }
  const u = nextUnlock(s);
  if (u && s.cash > 0 && dist(me.x, me.z, u.pad[0], u.pad[1]) < 0.9) {
    const pay = Math.min(s.cash, u.cost - s.paid, Math.max(1, Math.round(u.cost * 0.6 * dt)));
    s.cash -= pay; s.paid += pay;
    s.events.push({ e: "payPad", n: pay });
    if (s.paid >= u.cost) { s.next++; s.paid = 0; s.events.push({ e: "unlock", id: u.id, name: u.name }); }
  }
  for (const p of s.piles) if (p.amt > 0 && dist(me.x, me.z, p.x, p.z) < 1.1) { s.cash += p.amt; s.events.push({ e: "collect", amt: p.amt, x: p.x, z: p.z }); p.amt = 0; }
  // Ovens bake by themselves.
  s.ovens.forEach((o, k) => {
    if (!ovenOpen(s, k) || o.stack.length >= OVEN_MAX) { o.t = 0; return; }
    o.t += dt;
    if (o.t >= ovenTime(s)) { o.t = 0; o.stack.push(newPizza(s)); s.events.push({ e: "bake", oven: k }); }
  });
  helperTick(s, dt);
  customersTick(s, dt);
  carsTick(s, dt);
  if (s.t >= s.len) endDay(s);
}

function helperTick(s, dt) {
  if (!has(s, "helper")) return;
  const h = s.helper;
  h.cd -= dt;
  let tx = h.x, tz = h.z;
  if (h.stack.length < HELPER_CAP && !h.full) {
    let best = -1, most = 0;
    s.ovens.forEach((o, k) => { if (ovenOpen(s, k) && o.stack.length > most) { most = o.stack.length; best = k; } });
    if (best < 0 && h.stack.length) h.full = true;
    else if (best >= 0) {
      const o = s.ovens[best];
      tx = o.x + 0.4; tz = LAY.pickupZ;
      if (dist(h.x, h.z, tx, tz) < 0.5 && h.cd <= 0) { h.stack.push(o.stack.pop()); h.cd = 0.15; s.events.push({ e: "take", who: "helper" }); if (h.stack.length >= HELPER_CAP) h.full = true; }
    } else { tx = -4.6; tz = -6.6; }
  } else {
    const toWindow = has(s, "drive") && (s.counter.length >= COUNTER_MAX || (s.window.length < 2 && s.cars.length > 0 && s.counter.length >= 4));
    tx = toWindow ? LAY.window.x + 0.3 : LAY.pad.x - 0.6; tz = toWindow ? LAY.window.z - 0.4 : LAY.pad.z - 0.2;
    if (dist(h.x, h.z, tx, tz) < 0.5 && h.cd <= 0) {
      if (toWindow && s.window.length < WINDOW_MAX) { s.window.push(h.stack.pop()); h.cd = 0.15; s.events.push({ e: "drop", at: "window", who: "helper" }); }
      else if (!toWindow && s.counter.length < COUNTER_MAX) { s.counter.push(h.stack.pop()); h.cd = 0.15; s.events.push({ e: "drop", at: "counter", who: "helper" }); }
    }
    if (!h.stack.length) h.full = false;
  }
  const v = steer(s, h, tx, tz), d = Math.hypot(v[0], v[1]);
  if (d > 0.08) walk(s, h, v[0] / Math.max(d, 1), v[1] / Math.max(d, 1), 3.0, dt); else h.moving = false;
}

function customersTick(s, dt) {
  const me = s.me;
  if (s.t < s.len) {
    s.spawnT -= dt;
    if (s.spawnT <= 0 && s.queue.length < 6) {
      const want = 1 + Math.floor(s.rnd() * (s.day >= 3 ? 3 : 2));
      const c = { id: ++s.custN, look: s.custN % 4, want, got: [], x: LAY.door.x + (s.rnd() - 0.5) * 1.2, z: LAY.door.z, yaw: 180, state: "queue", wait: 0, eat: 0, table: -1, moving: true, mood: 1 };
      s.cust.push(c); s.queue.push(c.id);
      s.spawnT = spawnGap(s) * (0.75 + s.rnd() * 0.5);
      s.events.push({ e: "arrive", id: c.id });
    }
  }
  // Serving the front customer: the chef stands at the counter (or the cashier does it).
  const front = s.cust.find((c) => c.id === s.queue[0]);
  const server = has(s, "cashier") || dist(me.x, me.z, LAY.pad.x, LAY.pad.z) < 1.2;
  s.serveCd -= dt;
  if (front && server && s.counter.length && s.serveCd <= 0) {
    const spot = queueSpot(0);
    if (dist(front.x, front.z, spot.x, spot.z) < 0.25 && front.got.length < front.want) {
      front.got.push(s.counter.pop()); s.serveCd = 0.25;
      s.events.push({ e: "serve", id: front.id });
      if (front.got.length >= front.want) {
        s.piles[0].amt += front.want * PRICE; s.served++;
        s.events.push({ e: "paid", id: front.id, amt: front.want * PRICE });
        s.queue.shift();
        const free = s.tables.findIndex((t, k) => tableOpen(s, k) && !t.who);
        if (free >= 0) { front.state = "toTable"; front.table = free; s.tables[free].who = front.id; }
        else front.state = "leave";
      }
    }
  }
  for (const c of s.cust) {
    let target = null, speed = 2.4;
    if (c.state === "queue") {
      const k = s.queue.indexOf(c.id);
      target = queueSpot(k);
      c.wait += dt;
      c.mood = Math.max(0, 1 - c.wait / PATIENCE);
      if (c.wait > PATIENCE) {
        c.state = "leave"; s.queue.splice(k, 1); s.lost++; s.events.push({ e: "angry", id: c.id });
        continue;
      }
    } else if (c.state === "toTable") {
      const t = s.tables[c.table], seat = seatOf(t);
      target = seat;
      if (dist(c.x, c.z, seat.x, seat.z) < 0.15) { c.state = "eat"; c.eat = 6; c.x = seat.x; c.z = seat.z; c.yaw = t.x > 0 ? 90 : -90; }
    } else if (c.state === "eat") {
      c.moving = false;
      c.eat -= dt;
      if (c.eat <= 0) {
        s.piles[2 + c.table].amt += TIP * c.want;
        s.events.push({ e: "tip", table: c.table, amt: TIP * c.want });
        s.tables[c.table].who = 0; c.got = []; c.state = "leave";
      }
      continue;
    } else if (c.state === "leave") {
      target = { x: LAY.door.x, z: LAY.door.z + 0.5 };
      speed = 2.8;
    }
    if (!target) continue;
    const v = c.state === "queue" ? [target.x - c.x, target.z - c.z] : steer(s, c, target.x, target.z);
    const d = Math.hypot(v[0], v[1]);
    if (d > 0.05) {
      const m = Math.min(d, speed * dt);
      c.x += (v[0] / d) * m; c.z += (v[1] / d) * m; c.yaw = Math.atan2(v[0], v[1]) * 180 / Math.PI; c.moving = true;
    } else { c.moving = false; if (c.state === "queue") c.yaw = 180; }
    if (c.state === "leave" && c.z >= LAY.door.z) c.gone = true;
  }
  const gone = s.cust.filter((c) => c.gone);
  if (gone.length) { s.cust = s.cust.filter((c) => !c.gone); for (const c of gone) s.events.push({ e: "gone", id: c.id }); }
}

function carsTick(s, dt) {
  if (!has(s, "drive")) return;
  const W = LAY.window;
  if (s.t < s.len) {
    s.carT -= dt;
    if (s.carT <= 0 && s.cars.length < 2) {
      s.cars.push({ id: ++s.carN, look: s.carN % 2, want: 2 + Math.floor(s.rnd() * 3), got: [], z: 11, state: "in", wait: 0 });
      s.carT = 15 * (has(s, "sign") ? 0.75 : 1);
      s.events.push({ e: "car", id: s.carN });
    }
  }
  s.carCd -= dt;
  s.cars.forEach((c, k) => {
    if (c.state === "in") {
      const stop = W.carZ + (k === 0 ? 0 : 4.6);
      c.z = Math.max(stop, c.z - 6 * dt);
      if (k === 0 && c.z <= stop + 1e-6) {
        c.wait += dt;
        if (s.window.length && s.carCd <= 0 && c.got.length < c.want) { c.got.push(s.window.pop()); s.carCd = 0.3; s.events.push({ e: "serve", car: c.id }); }
        if (c.got.length >= c.want) { s.piles[1].amt += c.want * CAR_PRICE; s.served++; c.state = "out"; s.events.push({ e: "paid", car: c.id, amt: c.want * CAR_PRICE }); }
        else if (c.wait > CAR_PATIENCE) { c.state = "out"; s.lost++; s.events.push({ e: "angry", car: c.id }); }
      }
    } else { c.z -= 7 * dt; }
  });
  s.cars = s.cars.filter((c) => c.z > -14);
}

function endDay(s) {
  if (s.over) return;
  s.over = true;
  // Cash left lying about at closing is swept into the till.
  let swept = 0;
  for (const p of s.piles) { swept += p.amt; p.amt = 0; }
  s.cash += swept;
  s.stars = starsFor(s.served, s.goal);
  const was = Number(s.best[s.day]) || 0;
  s.best[s.day] = Math.max(was, s.served);
  s.events.push({ e: "dayOver", served: s.served, goal: s.goal, stars: s.stars, swept, best: s.best[s.day] });
}
/** What to save after the day: the next day if the goal was met, otherwise the same day again. */
function afterDay(s) { const out = saveOf(s); if (s.stars > 0) out.day = s.day + 1; return out; }

/** A sensible chef (the tests' bot and the title demo): where to walk now, as a joystick vector. */
function autoChef(s) {
  const me = s.me, cap = capOf(s), u = nextUnlock(s);
  const front = s.cust.find((c) => c.id === s.queue[0]);
  const waiting = s.queue.length > 0;
  let target = null;
  const demand = s.cust.filter((c) => c.state === "queue").reduce((n, c) => n + c.want - c.got.length, 0) + (has(s, "drive") ? s.cars.reduce((n, c) => n + c.want - c.got.length, 0) : 0);
  const ready = s.ovens.reduce((n, o, k) => n + (ovenOpen(s, k) ? o.stack.length : 0), 0);
  const carNeeds = has(s, "drive") && s.cars.length && s.window.length < s.cars[0].want - s.cars[0].got.length;
  const toWindow = carNeeds && s.window.length < WINDOW_MAX && (s.counter.length >= 3 || s.counter.length >= COUNTER_MAX);
  const canDrop = s.counter.length < COUNTER_MAX || toWindow;
  const nearPile = (min) => s.piles.filter((p) => p.amt >= min).sort((a, b) => dist(me.x, me.z, a.x, a.z) - dist(me.x, me.z, b.x, b.z))[0];
  const afford = u && s.cash >= u.cost - s.paid;
  if (!has(s, "cashier") && front && s.counter.length && dist(front.x, front.z, queueSpot(0).x, queueSpot(0).z) < 0.3) target = LAY.pad;
  else if (me.stack.length && canDrop && (me.stack.length >= cap || ready === 0 || s.counter.length + me.stack.length >= demand + 2)) target = toWindow ? LAY.window : LAY.pad;
  else if (afford && s.counter.length >= 2) target = { x: u.pad[0], z: u.pad[1] };
  else if (nearPile(15) && s.counter.length >= 2) target = nearPile(15);
  else if (me.stack.length < cap && ready > 0 && s.counter.length < COUNTER_MAX - 2) {
    let best = null, bd = 1e9;
    s.ovens.forEach((o, k) => { if (ovenOpen(s, k) && o.stack.length) { const d = dist(me.x, me.z, o.x, LAY.pickupZ) - o.stack.length * 0.6; if (d < bd) { bd = d; best = { x: o.x, z: LAY.pickupZ + 0.25 }; } } });
    target = best;
  }
  if (!target) {
    if (nearPile(1)) target = nearPile(1);
    else if (afford) target = { x: u.pad[0], z: u.pad[1] };
    else if (me.stack.length && canDrop) target = toWindow ? LAY.window : LAY.pad;
    else target = LAY.pad;
  }
  void waiting;
  const v = steer(s, me, target.x, target.z), d = Math.hypot(v[0], v[1]);
  if (d < 0.12) return { dx: 0, dz: 0 };
  return { dx: v[0] / Math.max(d, 0.6), dz: v[1] / Math.max(d, 0.6) };
}
`;

// ---------- the play scene ----------

export const PIZZA_PLAY_SOURCE = PIZZA_CORE + `
// ---- the play scene: joystick, drawing, juice ----
const BOX_H = 0.13, CAM = { y: 16, back: 10.5, pitch: -56 };
function stackSpot(x, z, yaw, i, ahead, base) {
  const r = yaw * Math.PI / 180;
  return [x + Math.sin(r) * ahead, base + i * BOX_H, z + Math.cos(r) * ahead];
}
/** Where every pizza box is: ovens, the chef's tray, the counter, the window, the helper, customers. */
function pizzaSpots(s) {
  const out = [];
  s.ovens.forEach((o) => o.stack.forEach((id, i) => out.push([id, o.x + 0.1, 1.02 + i * BOX_H, o.z + 0.95, 0])));
  s.me.stack.forEach((id, i) => { const p = stackSpot(s.me.x, s.me.z, s.me.yaw, i, 0.5, 1.0); out.push([id, p[0], p[1], p[2], s.me.yaw]); });
  s.helper.stack.forEach((id, i) => { const p = stackSpot(s.helper.x, s.helper.z, s.helper.yaw, i, 0.5, 1.0); out.push([id, p[0], p[1], p[2], s.helper.yaw]); });
  s.counter.forEach((id, i) => out.push([id, -1.45 + Math.floor(i / 5) * 0.62, 1.06 + (i % 5) * BOX_H, LAY.counter.z, 0]));
  s.window.forEach((id, i) => out.push([id, LAY.window.sillX + 0.05, 1.02 + (i % 4) * BOX_H, LAY.window.z - 0.3 + Math.floor(i / 4) * 0.6, 90]));
  for (const c of s.cust) c.got.forEach((id, i) => { const p = c.state === "eat" ? [s.tables[c.table].x, 0.86 + i * 0.03, s.tables[c.table].z] : stackSpot(c.x, c.z, c.yaw, i, 0.45, 0.95); out.push([id, p[0], p[1], p[2], c.yaw]); });
  return out;
}
function money(n) { return "$" + Math.floor(n); }

function hud(self, game) {
  const s = self.s;
  // The title demo leaves the HUD alone; the feed's preview card shows the demo shop's numbers.
  if (self.demo && game.feed.mode !== "preview") return;
  game.set("served", s.served);
  game.set("cash", money(s.cash));
  game.set("dayLine", "Day " + s.day);
  game.set("servedLine", s.served + " / " + s.goal + " served");
  game.set("dayPct", Math.max(0, Math.round((1 - s.t / s.len) * 100)));
  const u = nextUnlock(s);
  game.set("nextLine", u ? "Next: " + u.name + " " + money(u.cost - s.paid) : "Shop complete!");
}
function persist(self, game, save) { if (self.demo) return; game.set("shop", JSON.stringify(save || saveOf(self.s))); game.save(); }

function showUnlocked(self, game, pop) {
  const s = self.s;
  const show = (name, on) => { for (const a of game.byTag(name)) { if (on && !a.visible) { a.show(); if (pop) { const sc = a.scale; a.setScale(sc[0] * 0.2, sc[1] * 0.2, sc[2] * 0.2); game.tween(a, { scale: sc }, 0.45, { ease: "back" }); } } else if (!on && a.visible) a.hide(); } };
  for (const u of UNLOCKS) show("unlock " + u.id, has(s, u.id));
  const u = nextUnlock(s), pad = game.find("Pad"), lab = game.find("Pad label"), fill = game.find("Pad fill");
  if (u) {
    if (pad) { pad.show(); pad.setPosition(u.pad[0], 0.03, u.pad[1]); }
    if (fill) { fill.show(); fill.setPosition(u.pad[0], 0.05, u.pad[1]); }
    if (lab) { lab.show(); lab.setPosition(u.pad[0], 0.9, u.pad[1] + 0.2); lab.setText(u.name + " " + money(u.cost - s.paid)); }
  } else { if (pad) pad.hide(); if (fill) fill.hide(); if (lab) lab.hide(); }
}

function react(self, game, ev) {
  const s = self.s, loud = !self.demo;
  if (ev.e === "take") { if (loud && ev.who === "me") game.note(["C5", "D5", "E5", "G5", "A5", "C6"][Math.min(5, s.me.stack.length - 1)], 0.07, { wave: "triangle", volume: 0.25 }); }
  else if (ev.e === "drop") { if (loud && !ev.who) game.sound("place", 0.3); }
  else if (ev.e === "serve") { if (loud) game.sound("pop", 0.3); }
  else if (ev.e === "paid") {
    const at = ev.car ? [LAY.drivePile.x, 1.6, LAY.drivePile.z] : [LAY.pile.x, 1.6, LAY.pile.z];
    game.popText("+" + money(ev.amt), at, { color: "#7ED957", size: 0.7 });
    if (loud) game.sound("coin", 0.45);
  } else if (ev.e === "tip") {
    const t = LAY.tables[ev.table];
    game.popText("Tip " + money(ev.amt), [t.x, 1.8, t.z], { color: "#FFE066", size: 0.6 });
  } else if (ev.e === "collect") {
    game.popText("+" + money(ev.amt), [ev.x, 2.2, ev.z], { color: "#FFE066", size: 0.9 });
    game.burst([ev.x, 0.8, ev.z], { color: "#7ED957", color2: "#FFE066", count: 16, speed: 3, shape: "square" });
    if (loud) { game.sound("coin", 0.7); game.vibrate(15); }
  } else if (ev.e === "payPad") {
    self.payTick = (self.payTick || 0) + 1;
    if (loud && self.payTick % 4 === 0) game.sound("click", 0.25);
  } else if (ev.e === "unlock") {
    const u = UNLOCKS.find((x) => x.id === ev.id);
    game.popText(ev.name + "!", [u.pad[0], 2.4, u.pad[1]], { color: "#FFFFFF", size: 1.0, life: 1.4 });
    game.burst([u.pad[0], 1, u.pad[1]], { color: "#FFD23F", color2: "#FF5A36", count: 50, speed: 6, shape: "star" });
    if (loud) { game.sound("cheer", 0.7); game.flash("#FFF3B0", 0.2); game.shake(0.15, 0.25); }
    showUnlocked(self, game, true);
    persist(self, game);
  } else if (ev.e === "angry") {
    if (loud) { game.sound("fail", 0.4); game.popText("Too slow!", ev.car ? [LAY.window.laneX, 2.4, LAY.window.carZ] : [LAY.queue.x, 2.6, LAY.queue.z], { color: "#FF6B6B", size: 0.7 }); }
  } else if (ev.e === "arrive" || ev.e === "car") {
    if (loud && ev.e === "car") game.sound("whoosh", 0.3);
  } else if (ev.e === "dayOver") {
    if (self.demo) return;
    game.set("served", ev.served);
    game.set("stars", ev.stars);
    game.set("won", ev.stars > 0);
    game.set("starLine", "★".repeat(ev.stars) + "☆".repeat(3 - ev.stars));
    game.set("resultTitle", ev.stars > 0 ? "Day " + s.day + " done!" : "Closing time!");
    game.set("resultLine", ev.served + " customers served · goal " + ev.goal);
    game.set("bestLine", "Best on day " + s.day + ": " + ev.best + (ev.swept ? " · " + money(ev.swept) + " swept into the till" : ""));
    game.set("nextLine", ev.stars > 0 ? "Next: day " + (s.day + 1) + " (busier!)" : "Serve " + ev.goal + " to open day " + (s.day + 1));
    persist(self, game, afterDay(s));
    game.sound(ev.stars > 0 ? "cheer" : "over", 0.8);
    if (ev.stars > 0) game.burst([s.me.x, 2, s.me.z], { color: "#FFD23F", color2: "#FFFFFF", count: 60, speed: 6, shape: "star" });
    // In a game feed the Results screen never shows: the day is the run, and it ends here (settings.feed.results).
    game.wait(0.8, () => game.showScreen("Results"));
  }
}

function syncActors(self, game, dt) {
  const s = self.s;
  const k = Math.min(1, dt * 14);
  // Pizza boxes: one actor per pizza, gliding to where it is now.
  const seen = {};
  for (const [id, x, y, z, yaw] of pizzaSpots(s)) {
    seen[id] = true;
    let a = self.boxes[id];
    if (!a) {
      a = game.spawn("Pizza box", [x, y + 0.6, z]);
      if (!a) continue;
      self.boxes[id] = a;
      const sc = a.scale; a.setScale(0.01, 0.01, 0.01); game.tween(a, { scale: sc }, 0.25, { ease: "back" });
    }
    const p = a.position;
    a.setPosition(p[0] + (x - p[0]) * k, p[1] + (y - p[1]) * k, p[2] + (z - p[2]) * k);
    a.yaw = yaw;
  }
  for (const id in self.boxes) if (!seen[id]) { self.boxes[id].destroy(); delete self.boxes[id]; }
  // Chef and helper.
  const chef = self.chef;
  if (chef) { chef.setPosition(s.me.x, 0, s.me.z); chef.yaw = s.me.yaw; }
  if (self.helper && has(s, "helper")) { self.helper.setPosition(s.helper.x, 0, s.helper.z); self.helper.yaw = s.helper.yaw; }
  // Customers.
  const alive = {};
  for (const c of s.cust) {
    alive[c.id] = true;
    let a = self.people[c.id];
    if (!a) { a = game.spawn("Customer " + (c.look + 1), [c.x, 0, c.z]); if (!a) continue; self.people[c.id] = a; }
    a.setPosition(c.x, c.state === "eat" ? 0.05 : 0, c.z);
    a.yaw = c.yaw;
    let tag = self.tags[c.id];
    if (!tag) { tag = game.spawn("Want label", [c.x, 2.3, c.z]); self.tags[c.id] = tag; }
    if (tag) {
      tag.setPosition(c.x, 2.35, c.z);
      const left = c.want - c.got.length;
      const txt = c.state === "queue" && left > 0 ? "x" + left : c.state === "eat" ? "Yum" : "";
      if (tag.text !== txt) tag.setText(txt);
      const col = c.mood > 0.5 ? "#FFFFFF" : c.mood > 0.25 ? "#FFD23F" : "#FF5A5A";
      if (self.tagCol[c.id] !== col) { self.tagCol[c.id] = col; tag.setColor(col); }
    }
  }
  for (const id in self.people) if (!alive[id]) { self.people[id].destroy(); delete self.people[id]; if (self.tags[id]) self.tags[id].destroy(); delete self.tags[id]; }
  // Cars.
  const cars = {};
  for (const c of s.cars) {
    cars[c.id] = true;
    let a = self.cars[c.id];
    if (!a) { a = game.spawn(c.look ? "Car taxi" : "Car red", [LAY.window.laneX, 0, c.z]); if (!a) continue; self.cars[c.id] = a; }
    a.setPosition(LAY.window.laneX, 0, c.z);
  }
  for (const id in self.cars) if (!cars[id]) { self.cars[id].destroy(); delete self.cars[id]; }
  // Cash piles grow with the money on them.
  s.piles.forEach((p, i) => {
    const a = self.cash[i];
    if (!a) return;
    if (p.amt > 0) { if (!a.visible) a.show(); const h = Math.min(3, 0.35 + p.amt / 30); a.setScale(1, h, 1); }
    else if (a.visible) a.hide();
  });
  const u = nextUnlock(s), fill = game.find("Pad fill");
  if (u && fill) { const f = Math.max(0.05, s.paid / u.cost); fill.setScale(f * 1.6, 0.02, f * 1.6); }
  if (u && s.paid !== self.paidShown) { self.paidShown = s.paid; const lab = game.find("Pad label"); if (lab) lab.setText(u.name + " " + money(u.cost - s.paid)); }
  // Camera follows the chef from above and behind.
  if (self.cam) {
    const tx = Math.max(-2.2, Math.min(2.2, s.me.x * 0.6)), tz = Math.max(-6.2, Math.min(3.2, s.me.z));
    const p = self.cam.position, cx = p[0] + (tx - p[0]) * Math.min(1, dt * 5), cz = p[2] + (tz + CAM.back - p[2]) * Math.min(1, dt * 5);
    self.cam.setPosition(cx, CAM.y, cz);
  }
}

behaviour("Shop", {
  settings: { demo: false },
  start(me, game) {
    // The feed's preview card is the title demo (a bot chef on day 3) on the play screen.
    if (game.feed.mode === "preview") this.demo = true;
    const save = this.demo ? { day: 3, cash: 120, next: 6, paid: 0, best: {} } : loadSave(game.get("shop"));
    this.s = newDay(save, this.demo ? 4242 : save.day * 7919 + Math.floor(game.now() % 1000));
    this.boxes = {}; this.people = {}; this.tags = {}; this.tagCol = {}; this.cars = {};
    this.chef = game.find("Chef"); this.helper = game.find("Helper"); this.cam = game.find("Camera");
    this.cash = this.s.piles.map((p, i) => game.find("Cash " + (i + 1)));
    this.stick = null; this.input = { dx: 0, dz: 0 }; this.goal = null;
    if (this.cam) { this.cam.setRotation(CAM.pitch, 0, 0); this.cam.setPosition(0, CAM.y, this.s.me.z + CAM.back); }
    for (const n of ["Stick base", "Stick knob"]) { const a = game.find(n); if (a) a.hide(); }
    showUnlocked(this, game, false);
    hud(this, game);
    if (!this.demo) game.set("resultTitle", "");
  },
  update(me, game, dt) {
    const s = this.s;
    if (s.over) {
      // The title demo opens again when its day is over.
      if (this.demo) { for (const id in this.boxes) this.boxes[id].destroy(); this.boxes = {}; this.s = newDay({ day: 3, cash: 120, next: 6, paid: 0, best: {} }, 4242 + Math.floor(s.t)); }
      return;
    }
    const input = this.demo ? autoChef(s) : this.goal && !this.stick ? towardGoal(this, s, dt) : this.input;
    step(s, dt, input);
    const evs = s.events; s.events = [];
    for (const ev of evs) react(this, game, ev);
    syncActors(this, game, dt);
    this.hudT = (this.hudT || 0) - dt;
    if (this.hudT <= 0) { this.hudT = 0.2; hud(this, game); }
    this.saveT = (this.saveT || 0) + dt;
    if (this.saveT >= 5 && !s.over) { this.saveT = 0; persist(this, game); }
  },
  on: {
    pointerDown(me, game, p) {
      if (this.demo || !p) return;
      this.goal = null;
      this.stick = { x: p.x, y: p.y, world: p.world || null, moved: false };
      this.input = { dx: 0, dz: 0 };
      drawStick(this, game, p.x, p.y);
    },
    pointerMove(me, game, p) {
      if (!this.stick || !p) return;
      // Screen right is world +x, screen down is world +z (the camera looks toward -z).
      const dx = p.x - this.stick.x, dy = p.y - this.stick.y, len = Math.hypot(dx, dy), full = 60;
      if (len >= 10) this.stick.moved = true;
      // The base follows a finger that goes past the rim, so turning round is quick.
      if (len > full) { this.stick.x = p.x - (dx / len) * full; this.stick.y = p.y - (dy / len) * full; }
      const m = Math.min(1, len / full);
      this.input = len < 6 ? { dx: 0, dz: 0 } : { dx: (dx / len) * m, dz: (dy / len) * m };
      drawStick(this, game, p.x, p.y);
    },
    pointerUp(me, game, p) {
      const st = this.stick;
      this.stick = null; this.input = { dx: 0, dz: 0 };
      for (const n of ["Stick base", "Stick knob"]) { const a = game.find(n); if (a) a.hide(); }
      // In a game feed a vertical drag is the feed's (a swipe to the next game): a tap walks the chef
      // to that spot instead, and sideways drags still steer. A cancelled release (the feed took it) does nothing.
      if (game.feed.mode === "play" && st && !st.moved && st.world && !(p && p.cancelled)) setGoal(this, game, st.world);
    },
  },
});
/** Feed mode: walk the chef to a tapped spot on the floor (round the furniture, like the bot). */
function setGoal(self, game, w) {
  const r = LAY.room;
  self.goal = { x: Math.max(r.x0 + R, Math.min(r.x1 - R, w[0])), z: Math.max(r.z0 + R, Math.min(r.z1 - R, w[2])), t: 0 };
  game.burst([self.goal.x, 0.15, self.goal.z], { color: "#FFFFFF", color2: "#FFD23F", count: 8, speed: 1.6, life: 0.4 });
}
function towardGoal(self, s, dt) {
  const g = self.goal, me = s.me;
  g.t += dt;
  // There, or stuck against something for a while: stop.
  if (Math.hypot(g.x - me.x, g.z - me.z) < 0.15 || g.t > 8) { self.goal = null; return { dx: 0, dz: 0 }; }
  const v = steer(s, me, g.x, g.z), d = Math.hypot(v[0], v[1]);
  if (d < 0.05) { self.goal = null; return { dx: 0, dz: 0 }; }
  return { dx: v[0] / Math.max(d, 0.6), dz: v[1] / Math.max(d, 0.6) };
}
/** The floating joystick: two discs just under the camera, where the finger went down and where it is. */
function drawStick(self, game, x, y) {
  const base = game.find("Stick base"), knob = game.find("Stick knob");
  const b = game.toWorld(self.stick.x, self.stick.y, 6), k = game.toWorld(x, y, 6.02);
  if (base && b) { base.show(); base.setPosition(b[0], b[1], b[2]); }
  if (knob && k) { knob.show(); knob.setPosition(k[0], k[1], k[2]); }
}
`;

// ---------- the scene ----------

const POST: PostSettings = { enabled: true, bloom: 0.3, bloomThreshold: 0.8, vignette: 0.25, saturation: 1.15, contrast: 1.05, brightness: 1.02, fringing: 0, sharpen: 0.15 };
const FLOOR_A = '#F6E7D0', FLOOR_B = '#E9D2B4', WALL = '#FF8A5C', TRIM = '#FFFFFF';
const LOOKS = [
  { preset: 'striker' as const, colors: { skin: '#E8B894', shirt: '#3FA9F5', pants: '#2F3A5A', hair: '#3B2A1E' } },
  { preset: 'runner' as const, colors: { skin: '#C98A5E', shirt: '#7ED957', pants: '#3A3F55', hair: '#1E1410' } },
  { preset: 'knight' as const, colors: { skin: '#F1C9A5', shirt: '#B57BFF', pants: '#2F2A4A', hair: '#E3B04B' } },
  { preset: 'striker' as const, colors: { skin: '#8D5A3B', shirt: '#FFD23F', pants: '#5A3A2A', hair: '#140C08' } },
];

function person(name: string, pos: Vec3, look: { preset: 'striker' | 'runner' | 'knight' | 'robot'; colors: Record<string, string> }, about: string, height = 1.6): SceneObject {
  const c = newObject('character', name, pos);
  c.character = { preset: look.preset, colors: { skin: look.colors.skin, shirt: look.colors.shirt, pants: look.colors.pants, hair: look.colors.hair, accent: look.colors.accent }, height, prop: 'none' };
  c.behaviours = [newBehaviour('builtin', 'animator', 'Animator', { auto: true })];
  c.physics = undefined;
  c.rotation = [0, 180, 0];
  c.about = about;
  c.ignoreTaps = true;
  return c;
}
/** Text standing in the room, tilted back to face the camera. */
function sign(name: string, text: string, pos: Vec3, size: number, color: string, parent?: string): SceneObject {
  const t = words(name, text, pos, size, color, parent);
  t.rotation = [-56, 0, 0];
  t.ignoreTaps = true;
  return t;
}
const tagged = (o: SceneObject, ...tags: string[]): SceneObject => { o.tags = [...(o.tags ?? []), ...tags]; return o; };

function oven(name: string, x: number, z: number, tags: string[], visible: boolean): SceneObject[] {
  const g = group(name, [x, 0, z]);
  g.about = `${name}: bakes a pizza every few seconds (up to five wait on its shelf).`;
  g.tags = tags; if (!visible) g.visible = false;
  return [g,
    prim(`${name} body`, 'box', [0, 0.75, 0], [1.8, 1.5, 1.3], '#B8BEC9', { parent: g.id, gloss: 0.6 }),
    prim(`${name} top`, 'box', [0, 1.55, 0], [1.9, 0.12, 1.4], '#8A929E', { parent: g.id }),
    prim(`${name} mouth`, 'box', [0, 0.85, 0.66], [1.1, 0.55, 0.04], '#2A1A12', { parent: g.id }),
    prim(`${name} fire`, 'box', [0, 0.72, 0.67], [0.9, 0.18, 0.03], '#FF7A1A', { parent: g.id, emissive: '#FF5A00', unlit: true }),
    prim(`${name} shelf`, 'box', [0.1, 0.94, 0.95], [0.8, 0.06, 0.6], '#6E5640', { parent: g.id }),
    prim(`${name} chimney`, 'cylinder', [0.55, 2.0, -0.3], [0.3, 0.9, 0.3], '#8A929E', { parent: g.id }),
  ];
}
function table(name: string, x: number, z: number, tags: string[]): SceneObject[] {
  const g = group(name, [x, 0, z]);
  g.about = `${name}: a customer who finds it free sits, eats and leaves a tip on it.`;
  g.tags = tags; g.visible = false;
  const side = x > 0 ? -1 : 1;
  return [g,
    prim(`${name} top`, 'cylinder', [0, 0.78, 0], [1.3, 0.08, 1.3], '#FFFFFF', { parent: g.id }),
    prim(`${name} cloth`, 'cylinder', [0, 0.83, 0], [1.0, 0.02, 1.0], '#E8473B', { parent: g.id }),
    prim(`${name} leg`, 'cylinder', [0, 0.4, 0], [0.16, 0.78, 0.16], '#8A929E', { parent: g.id }),
    prim(`${name} chair`, 'box', [side * 0.95, 0.42, 0], [0.55, 0.12, 0.55], '#3FA9F5', { parent: g.id }),
    prim(`${name} chair back`, 'box', [side * 1.2, 0.8, 0], [0.1, 0.7, 0.55], '#3FA9F5', { parent: g.id }),
  ];
}

function shopObjects(p: Project): SceneObject[] {
  const L = PIZZA_LAYOUT;
  const out: SceneObject[] = [];
  // Floor tiles, walls (low, so the camera sees in), the door and the street. Tops sit a little above the
  // default ground (top at y 0) and apart from each other, or the surfaces flicker against it.
  for (let ix = 0; ix < 6; ix++) for (let iz = 0; iz < 8; iz++) {
    out.push(prim('Floor tile', 'box', [-5 + ix * 2, -0.01, -8 + iz * 2], [2, 0.08, 2], (ix + iz) % 2 ? FLOOR_A : FLOOR_B, { batch: true, shadows: false }));
  }
  out.push(prim('Back wall', 'box', [0, 1.1, -9.25], [11.6, 2.2, 0.4], WALL), prim('Back wall trim', 'box', [0, 2.25, -9.2], [11.6, 0.12, 0.5], TRIM));
  out.push(prim('Left wall', 'box', [-5.8, 0.45, -1.1], [0.35, 0.9, 16.2], WALL), prim('Right wall', 'box', [5.8, 0.45, -1], [0.35, 0.9, 16.4], WALL));
  out.push(prim('Front wall left', 'box', [-3.4, 0.45, 7.15], [4.4, 0.9, 0.35], WALL), prim('Front wall right', 'box', [3.4, 0.45, 7.15], [4.4, 0.9, 0.35], WALL));
  out.push(prim('Door mat', 'box', [0, 0.03, 7.3], [2.2, 0.03, 0.9], '#C8553D', { shadows: false }));
  out.push(prim('Street', 'box', [0, -0.02, 12], [30, 0.06, 8], '#6E737D', { shadows: false }), prim('Drive lane', 'box', [L.window.laneX, -0.01, -1], [2.6, 0.06, 22], '#5A5F69', { shadows: false }));
  out.push(sign('Shop name', 'PIZZA RUSH', [0, 2.9, -9.1], 0.9, '#FFFFFF'));
  // Ovens (the first one works from the start).
  out.push(...oven('Oven 1', L.ovens[0].x, L.ovens[0].z, [], true));
  out.push(...oven('Oven 2', L.ovens[1].x, L.ovens[1].z, ['unlock oven2'], false));
  out.push(...oven('Oven 3', L.ovens[2].x, L.ovens[2].z, ['unlock oven3'], false));
  // Counter, register and the chef's spot.
  const c = L.counter;
  out.push(prim('Counter', 'box', [c.x, 0.5, c.z], [c.w, 1.0, c.d], '#FFB627', { gloss: 0.5 }), prim('Counter top', 'box', [c.x, 1.02, c.z], [c.w + 0.1, 0.06, c.d + 0.1], '#FFFFFF'));
  out.push(prim('Register', 'box', [1.3, 1.2, c.z], [0.6, 0.3, 0.5], '#3A3F55'));
  out.push(prim('Counter spot', 'cylinder', [L.pad.x, 0.015, L.pad.z], [1.6, 0.02, 1.6], '#FFFFFF', { opacity: 0.45, unlit: true, shadows: false }));
  out.push(prim('Queue line', 'box', [L.queue.x, 0.012, L.queue.z + 2.8], [0.08, 0.02, 5.8], '#C8553D', { shadows: false }));
  // Drive-thru window (a gap in the left wall, a sill and a sign).
  const w = L.window;
  const win = group('Drive window', [0, 0, 0]);
  win.tags = ['unlock drive']; win.visible = false;
  win.about = 'The drive-thru window: put pizzas on the sill for the cars outside.';
  out.push(win, prim('Window sill', 'box', [w.sillX, 0.95, w.z], [0.5, 0.1, 1.4], '#FFFFFF', { parent: win.id }), prim('Window frame', 'box', [w.sillX, 2.1, w.z], [0.4, 0.12, 1.6], '#FFD23F', { parent: win.id }), sign('Drive sign', 'DRIVE', [w.laneX, 2.6, w.z - 1.9], 0.5, '#FFD23F', win.id));
  out.push(prim('Window spot', 'cylinder', [w.x, 0.015, w.z], [1.4, 0.02, 1.4], '#FFFFFF', { opacity: 0.45, unlit: true, shadows: false, parent: win.id }));
  // Tables.
  out.push(...table('Table 1', L.tables[0].x, L.tables[0].z, ['unlock table1']), ...table('Table 2', L.tables[1].x, L.tables[1].z, ['unlock table2']));
  out.push(...table('Table 3', L.tables[2].x, L.tables[2].z, ['unlock tables34']), ...table('Table 4', L.tables[3].x, L.tables[3].z, ['unlock tables34']));
  // Things bought later that only show (the shoes are on the chef, the speed is the reward).
  const neon = group('Neon sign', [0, 0, 0]);
  neon.tags = ['unlock sign']; neon.visible = false;
  out.push(neon, sign('Neon text', 'OPEN 24/7', [0, 1.9, 7.15], 0.6, '#FF4FD8', neon.id), prim('Neon bar', 'box', [0, 1.45, 7.15], [3.2, 0.08, 0.08], '#FF4FD8', { emissive: '#FF4FD8', unlit: true, parent: neon.id }));
  const fast = group('Fast oven badge', [0, 0, 0]);
  fast.tags = ['unlock fast']; fast.visible = false;
  out.push(fast, sign('Fast text', 'TURBO OVENS', [-0.5, 2.25, -8.7], 0.45, '#FFE066', fast.id));
  // The pad to pay for the next thing, its fill, and its price.
  out.push(prim('Pad', 'cylinder', [0, 0.03, -6], [1.7, 0.04, 1.7], '#FFD23F', { opacity: 0.75, unlit: true, shadows: false }));
  out.push(prim('Pad fill', 'cylinder', [0, 0.05, -6], [0.1, 0.02, 0.1], '#7ED957', { unlit: true, shadows: false }));
  out.push(sign('Pad label', '', [0, 0.9, -5.8], 0.42, '#FFFFFF'));
  // Cash piles: the till, the drive-thru and one per table.
  const cashAt = [[L.pile.x, L.pile.z], [L.drivePile.x, L.drivePile.z], ...L.tables.map((t) => [t.x, t.z + 1.15])];
  cashAt.forEach(([x, z], i) => {
    const g = group(`Cash ${i + 1}`, [x, 0, z]);
    g.about = i === 0 ? 'The till pile: customers pay here; walk over it to pick the cash up.' : i === 1 ? 'Drive-thru cash.' : 'A tip left on a table.';
    g.visible = false;
    out.push(g, prim(`Cash ${i + 1} bills`, 'box', [0, 0.25, 0], [0.7, 0.5, 0.45], '#5DBB3F', { parent: g.id }), prim(`Cash ${i + 1} band`, 'box', [0, 0.25, 0], [0.72, 0.12, 0.47], '#FFE066', { parent: g.id }));
  });
  // People: the chef, the helper and the cashier.
  out.push(tagged(person('Chef', [L.start.x, 0, L.start.z], { preset: 'runner', colors: { skin: '#E8B894', shirt: '#FFFFFF', pants: '#2F3A5A', hair: '#3B2A1E', accent: '#E8473B' } }, 'You: drag anywhere to walk; carries up to four pizza boxes (six with the bigger tray).', 1.7), 'chef'));
  const helper = person('Helper', [-4.6, 0, -6.6], { preset: 'robot', colors: { skin: '#A6ACB8', shirt: '#FF8A5C', pants: '#3A3F55', hair: '#FFD23F' } }, 'The kitchen helper: carries pizzas from the ovens to the counter by himself.', 1.5);
  helper.tags = ['unlock helper']; helper.visible = false;
  const cashier = person('Cashier', [1.3, 0, -3.9], { preset: 'knight', colors: { skin: '#F1C9A5', shirt: '#E8473B', pants: '#2F2A4A', hair: '#7A4A2A' } }, 'The cashier: serves the queue even when you are away from the counter.', 1.6);
  cashier.tags = ['unlock cashier']; cashier.visible = false;
  out.push(helper, cashier);
  // Joystick discs (shown while a finger is down).
  out.push(prim('Stick base', 'cylinder', [0, 6, 0], [0.9, 0.02, 0.9], '#FFFFFF', { opacity: 0.35, unlit: true, shadows: false, rot: [-56 + 90, 0, 0] }));
  out.push(prim('Stick knob', 'cylinder', [0, 6.02, 0], [0.42, 0.03, 0.42], '#FFFFFF', { opacity: 0.8, unlit: true, shadows: false, rot: [-56 + 90, 0, 0] }));
  // Templates the script spawns.
  const box = hidden(group('Pizza box'), 'a pizza box (one per pizza: on the oven shelf, your tray, the counter, the window).', [0, -30, 0]);
  out.push(box, prim('Pizza box card', 'box', [0, 0, 0], [0.56, 0.11, 0.56], '#F3E2C0', { parent: box.id, shadows: false }), prim('Pizza box logo', 'cylinder', [0, 0.06, 0], [0.32, 0.01, 0.32], '#E8473B', { parent: box.id, shadows: false, unlit: true }));
  LOOKS.forEach((look, i) => out.push(hidden(person(`Customer ${i + 1}`, [0, 0, 0], look, '', 1.55 + (i % 2) * 0.12), `customer look ${i + 1} (spawned at the door).`, [0, -30, 0])));
  out.push(hidden(sign('Want label', '', [0, 0, 0], 0.5, '#FFFFFF'), 'how many pizzas a customer still wants (over their head).', [0, -30, 0]));
  out.push(hidden(model(p, 'Car red', 'veh-car-red-3d', [0, 0, 0], 1.4, 180), 'a drive-thru car.', [0, -30, 0]));
  out.push(hidden(model(p, 'Car taxi', 'veh-taxi-3d', [0, 0, 0], 1.5, 180), 'a drive-thru taxi.', [0, -30, 0]));
  for (const [i, t] of L.tables.entries()) out.push(tagged(model(p, `Table ${i + 1} pizza`, 'food-pizza-3d', [t.x, 0.86, t.z], 0.05, 0, { visible: false }), `unlock ${i < 2 ? `table${i + 1}` : 'tables34'}`));
  return out;
}

function shopScene(name: string, p: Project): Scene {
  const s = newScene(name, '3d');
  s.look = 'sunny';
  s.lookOverrides = { sky: '#FFD9A8', horizon: '#FFF1DC', sunIntensity: 1.9, exposure: 1.05, shadows: true, fog: false };
  s.gravity = 0;
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 16, PIZZA_LAYOUT.start.z + 10.5];
  cam.rotation = [-56, 0, 0];
  cam.camera = { ...cam.camera!, fov: 60, main: true };
  const ground = s.objects.find((o) => o.name === 'Ground');
  if (ground) { ground.render!.material = { color: '#9BC46A' }; ground.scale = [60, 0.1, 60]; }
  s.post = { ...POST };
  s.objects.push(...shopObjects(p));
  return s;
}

export function pizzaRushProject(): Project {
  const p = newProject('Pizza Rush', '3d');
  p.example = 'pizzarush';
  p.scenes = [];
  p.assets = [];
  p.settings.ui = { theme: 'candy', primary: '#FF5A36', accent: '#FFD23F', text: '#3A2418', panel: 'rgba(255,246,236,0.95)', radius: 18 };
  p.variables = [
    newVariable('shop', '', true), newVariable('served', 0), newVariable('cash', '$0'), newVariable('dayLine', ''), newVariable('servedLine', ''), newVariable('dayPct', 100), newVariable('nextLine', ''),
    newVariable('stars', 0), newVariable('won', false), newVariable('starLine', ''), newVariable('resultTitle', ''), newVariable('resultLine', ''), newVariable('bestLine', ''),
  ];
  const play = newScript('Shop', 'developer', PIZZA_PLAY_SOURCE);
  play.settings = [{ key: 'demo', label: 'Run by itself (title screen)', value: false }];
  play.steps = [
    'Load the shop (day, cash, what was bought) from the saved "shop" text and open a new day of 150 seconds.',
    'A finger down anywhere is a joystick: drag to walk the chef. Near an oven he takes pizza boxes onto his tray (4, or 6 with the bigger tray); at the counter spot he puts them out and serves the queue.',
    'Customers pay onto the till pile; walk over cash to pick it up. With tables they sit, eat and leave a tip. Cars at the drive-thru buy from the window sill.',
    'Stand on the yellow pad to pay for the next thing: ovens, tables, tray, helper, drive-thru, cashier, faster ovens, shoes, a neon sign.',
    'When the day ends: stars for customers served against the goal; the next day is busier.',
  ];
  p.scripts = [play];

  const hud = newScreen('Shop HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{cash}', anchor: 'top', align: 'left', size: 'huge', color: '#2E9E4F' }),
    el({ type: 'text', text: '{dayLine}', anchor: 'top', align: 'center', size: 'big', color: '#FF5A36' }),
    pauseButton(),
    el({ type: 'bar', bind: 'dayPct', max: 100, anchor: 'top', color: '#FFD23F' }),
    el({ type: 'text', text: '{servedLine}', anchor: 'top', size: 'normal', color: '#3A2418' }),
    el({ type: 'text', text: '{nextLine}', anchor: 'bottom', size: 'small', color: '#3A2418' }),
  ];
  const results = newScreen('Results', 'overlay');
  results.pausesGame = true;
  results.background = 'rgba(255,246,236,0.95)';
  results.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'huge', color: '#FF5A36' }),
    el({ type: 'text', text: '{starLine}', anchor: 'center', size: 'huge', color: '#FFB627' }),
    el({ type: 'text', text: '{resultLine}', anchor: 'center', size: 'normal', color: '#3A2418' }),
    el({ type: 'text', text: '{bestLine}', anchor: 'center', size: 'small', color: '#3A2418' }),
    el({ type: 'text', text: '{nextLine}', anchor: 'center', size: 'small', color: '#2E9E4F' }),
    el({ type: 'button', text: 'Next day', anchor: 'center', size: 'big', showWhen: { name: 'won', op: 'eq', value: true }, actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Try again', anchor: 'center', size: 'big', showWhen: { name: 'won', op: 'eq', value: false }, actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Title' })] }),
  ];
  const pause = pauseOverlay('rgba(255,246,236,0.92)', 'Title', [el({ type: 'text', text: 'Cash and everything you bought are kept.', anchor: 'center', size: 'small', color: '#3A2418' })], true);
  const titleScreen = newScreen('Title screen', 'hud');
  titleScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'PIZZA', anchor: 'top', size: 'huge', color: '#FF5A36' }),
    el({ type: 'text', text: 'RUSH', anchor: 'top', size: 'huge', color: '#FFB627' }),
    el({ type: 'text', text: 'Drag anywhere to walk. Grab pizzas at the oven, put them on the counter, serve the queue, pick up the cash and stand on the yellow pad to buy ovens, tables, staff and more.', anchor: 'bottom', size: 'small', color: '#3A2418' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Play' })] }),
  ];
  p.screens = [hud, pause, results, titleScreen];

  const scene = shopScene('Play', p);
  scene.about = 'The pizza shop: the Shop script (on the Manager group) runs the day, the joystick, customers, staff and purchases.';
  scene.hud = [hud.id];
  const boss = group('Manager');
  boss.about = 'Runs the shop: the Shop script.';
  boss.behaviours = [newBehaviour('script', play.id, play.name, { demo: false })];
  scene.objects.push(boss);
  scene.rules = [rule('Open', 'scene', [when('sceneStart')], [act('playSound', { preset: 'whistle', volume: 0.4 })], 'A whistle: the shop opens.')];

  const title = shopScene('Title', p);
  title.about = 'The title: the shop runs itself (a demo chef on day 3) behind the logo.';
  title.hud = [titleScreen.id];
  const tb = group('Manager');
  tb.about = 'Runs the demo shop.';
  tb.behaviours = [newBehaviour('script', play.id, play.name, { demo: true })];
  title.objects.push(tb);
  title.rules = [];
  p.scenes = [title, scene];
  p.start = title.id;
  return p;
}
