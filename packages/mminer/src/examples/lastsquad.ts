/**
 * Last Squad: a crowd shooter on a long bridge. Your blue squad marches forward and fires on its
 * own; drag left and right to steer it through the better of two gates (+N adds soldiers, -N takes
 * them away), mow down the red crowds running at you, and beat the giant on the pedestal at the
 * end before he stomps your squad flat. Built with what a user has in the studio today: the
 * library's rigged hero (tinted blue, red and purple with a glow in the team colour) for every
 * person, primitives for the bridge, gates and bullets, 3D text for the gate numbers and live
 * counters ({squad} over the crowd and {bossHp} over the giant, attached to them), the camera's own
 * follow setting, screens with bars, rules for the hint and the menu, small "settings" scripts that
 * let a designer tune each gate and wave in the Inspector, and one developer script for the battle.
 * Soft bloom on the lamps and tracers; the giant flashes white when hit.
 *
 * Performance: a capped squad (40), enemy waves spawned only when the squad gets close, a pool of
 * reused bullets (no spawning per shot), damage that scales with the squad instead of more bullets,
 * and batched tracers, lamps, pillars and gate posts.
 */
import { uid } from '../core/ids';
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../core/defaults';
import type { Action, Asset, Condition, PostSettings, Project, Rule, Scene, SceneObject, Vec3 } from '../core/schema';
import { PACK_MODELS, packModelAsset } from '../library/pack';

const rule = (name: string, group: string, when: Condition[], then: Action[]): Rule => ({ id: uid('r'), name, on: true, when, then, group });
const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });

/**
 * A gate panel carries its number; the squad script reads it with gate.setting("Gate", "amount").
 * The panel colours itself and writes the number on its label, so changing the setting is enough.
 */
export const GATE_SOURCE = `behaviour("Gate", {
  settings: { amount: 5 },
  start(me, game) {
    // Blue for a gate that adds soldiers, red for one that takes them away.
    me.setColor(this.amount >= 0 ? "#3D8BFF" : "#FF4D5E");
    const label = game.find(me.name + " label");
    if (label) label.setText(this.amount >= 0 ? "+" + this.amount : String(this.amount));
  },
});
`;

/**
 * Team colour on a textured model: setColor tints every mesh (the model's colour setting already
 * does), and a soft glow in the same colour washes out the texture's own colours (a red cap under a
 * blue tint), so the team reads as one colour while the model keeps its shading.
 */
export const TEAM_COLOUR_SOURCE = `behaviour("Team colour", {
  settings: { color: "#3D7BFF", glow: 0.45, gloss: 0.55 },
  on: {
    ready(me) { me.setMaterial({ glow: this.color, glowStrength: this.glow, gloss: this.gloss }); },
  },
});
`;

/** A wave marker only carries how many enemies stand there. */
export const WAVE_SOURCE = `behaviour("Wave", {
  settings: { count: 8 },
});
`;

export const LAST_SQUAD_SOURCE = `// Last Squad: the whole battle in one behaviour on the Squad object.
// The bridge runs away from the camera along -z; x is across it (-HALF..HALF).
const SPEED = 5.2, HALF = 2.9, SPACING = 0.42, MAX = 40, SCALE = 0.8;
const SHOT_SPEED = 30, SHOT_LIFE = 0.72, POOL = 30;
const ENEMY_SPEED = 4.2, WAKE = 18;          // enemies start running when the squad is this close
const FEED_STAGES = 3;                       // a game feed's run: three stages, then it is over

function slot(i) { const r = SPACING * Math.sqrt(i + 0.3), a = i * 2.39996; return [Math.cos(a) * r, Math.sin(a) * r * 0.85]; }
function radiusOf(n) { return SPACING * Math.sqrt(Math.max(1, n)) + 0.3; }
function starLine(n) { return ["☆ ☆ ☆", "★ ☆ ☆", "★ ★ ☆", "★ ★ ★"][n]; }

// ---- the squad ----
function addSoldiers(st, game, n) {
  let added = 0;
  for (let i = 0; i < n && st.soldiers.length < MAX; i++) {
    const s = slot(st.soldiers.length);
    const a = game.spawn("Soldier", [st.ax + s[0], 0, st.az + s[1]]);
    if (!a) break;
    a.setRotation(0, 180, 0);
    a.setScale(0.01, 0.01, 0.01);
    game.wait(i * 0.03, () => game.tween(a, { scale: SCALE }, 0.35, { ease: "back" }));
    st.soldiers.push({ a, anim: "" });
    added++;
  }
  game.set("squad", st.soldiers.length);
  return added;
}
function removeSoldiers(st, game, n, near) {
  for (let k = 0; k < n && st.soldiers.length; k++) {
    let idx = st.soldiers.length - 1;
    if (near) { let best = 1e9; st.soldiers.forEach((s, i) => { const d = s.a.flatDistanceTo(near); if (d < best) { best = d; idx = i; } }); }
    const s = st.soldiers.splice(idx, 1)[0];
    const p = s.a.position;
    game.burst([p[0], 0.6, p[2]], { color: "#3D8BFF", color2: "#FFFFFF", count: 8, speed: 2.5, size: 0.1, shape: "square", life: 0.5 });
    game.tween(s.a, { position: [p[0], -0.2, p[2] + 0.6], rotation: [-85, 180, 0], scale: 0.05 }, 0.35, { ease: "in", then: () => s.a.destroy() });
  }
  game.set("squad", st.soldiers.length);
  if (!st.soldiers.length) lose(st, game);
}

// ---- bullets (a pool of reused tracers) ----
function fire(st, game) {
  const n = st.soldiers.length;
  if (!n) return;
  const b = st.pool.find((x) => !x.on);
  if (!b) return;
  const s = game.pick(st.soldiers).a.position;
  const x = s[0] + 0.12, y = 0.75, z = s[2] - 0.35;
  // Aim a little towards the nearest enemy ahead (or the boss), so the volleys converge.
  let tx = x, tz = z - 20;
  if (st.phase === "boss" && st.boss) { tx = st.boss.x + game.random(-0.8, 0.8); tz = st.boss.z; }
  else {
    let best = 1e9;
    for (const e of st.enemies) { if (e.dead || e.z > z || z - e.z > 22) continue; const d = Math.abs(e.x - x) + (z - e.z) * 0.3; if (d < best) { best = d; tx = e.x; tz = e.z; } }
  }
  const t = Math.max(0.05, (z - tz) / SHOT_SPEED);
  b.vx = Math.max(-6, Math.min(6, (tx - x) / t));
  b.x = x; b.y = y; b.z = z; b.life = SHOT_LIFE; b.on = true;
  b.a.setPosition(x, y, z);
  b.a.setRotation(0, Math.atan2(b.vx, -SHOT_SPEED) * 180 / Math.PI, 0);
  b.a.show();
  if (st.t - st.lastShot > 0.09) { st.lastShot = st.t; game.sound("click", 0.12); }
}
function damage(st) { return Math.max(1, Math.ceil(st.soldiers.length / 4)); }

// ---- enemies ----
function spawnWave(st, game, w) {
  w.spawned = true;
  const per = 5;
  for (let i = 0; i < w.count; i++) {
    const col = i % per, row = Math.floor(i / per);
    const x = Math.max(-HALF + 0.3, Math.min(HALF - 0.3, w.x + (col - (per - 1) / 2) * 1.05 + game.random(-0.15, 0.15)));
    const z = w.z - row * 1.0 + game.random(-0.2, 0.2);
    const a = game.spawn("Enemy", [x, 0, z]);
    if (!a) continue;
    a.setScale(SCALE, SCALE, SCALE);
    st.enemies.push({ a, x, z, hp: st.enemyHp, dead: false, running: false, anim: "" });
  }
}
function killEnemy(st, game, e) {
  e.dead = true;
  game.add("kills", 1);
  game.burst([e.x, 0.7, e.z], { color: "#FF4D5E", color2: "#FFD0D0", count: 10, speed: 3, size: 0.12, shape: "square", life: 0.55 });
  if (st.t - st.lastHit > 0.06) { st.lastHit = st.t; game.sound("hit", 0.35); }
  game.tween(e.a, { position: [e.x, -0.1, e.z - 0.5], rotation: [80, 0, 0], scale: 0.05 }, 0.4, { ease: "in", then: () => e.a.destroy() });
}

// ---- gates ----
function passGate(st, game, pair) {
  for (const g of pair) g.used = true;
  const pick = pair.reduce((a, b) => (Math.abs(b.x - st.ax) < Math.abs(a.x - st.ax) ? b : a));
  // The posts of this gate fold away too, so they never block the view as the camera passes.
  const id = pair[0].a.name.split(" ").slice(0, 2).join(" ");
  for (const post of [" post", " post left", " post right"].map((x) => game.find(id + x)).filter(Boolean)) game.tween(post, { scale: [0.2, 0.01, 0.2] }, 0.5, { ease: "in", then: () => post.hide() });
  for (const g of pair) {
    const parts = [g.a, g.label].filter(Boolean);
    if (g === pick) parts.forEach((p) => game.tween(p, { scale: [p.scale[0] * 1.25, p.scale[1] * 1.25, p.scale[2]] }, 0.12, { then: () => game.tween(p, { scale: 0.01 }, 0.25, { ease: "in", then: () => p.hide() }) }));
    else parts.forEach((p) => game.tween(p, { scale: 0.01 }, 0.4, { ease: "in", then: () => p.hide() }));
  }
  const n = pick.amount;
  const at = [st.ax, 2.4, st.az - 1.5];
  if (n >= 0) {
    const added = addSoldiers(st, game, n);
    game.popText(added < n ? "+" + added + " MAX" : "+" + n, at, { color: "#7FC4FF", size: 1.2 });
    game.burst([pick.x, 1.2, pick.z], { color: "#3D8BFF", color2: "#FFFFFF", count: 40, speed: 4.5, shape: "star" });
    game.sound("coin", 0.8); game.vibrate(20);
    game.postPulse({ bloom: 0.6 }, 0.3);
  } else {
    game.popText(String(n), at, { color: "#FF6B7A", size: 1.2 });
    game.burst([pick.x, 1.2, pick.z], { color: "#FF4D5E", color2: "#FFFFFF", count: 30, speed: 4, shape: "square" });
    game.sound("fail", 0.7); game.shake(0.2, 0.25); game.vibrate(40);
    removeSoldiers(st, game, -n, null);
  }
}

// ---- a game feed ----
// The preview's commander: heads for the better gate of the next pair, then holds the middle.
function demoSteer(st) {
  const pair = st.pairs.find((p) => !p[0].used);
  if (pair && st.az - pair[0].z < 24) {
    const best = pair.reduce((a, b) => (b.amount > a.amount ? b : a));
    return best.x;
  }
  return Math.sin(st.t * 0.6) * 0.9;
}

// ---- endings ----
function lose(st, game) {
  if (st.phase === "lost" || st.phase === "won") return;
  st.phase = "lost";
  game.popText("Squad lost!", [st.ax, 2.6, st.az - 2], { color: "#FF4D5E", size: 1.2, life: 1.4 });
  game.sound("over", 0.8); game.shake(0.4, 0.5); game.vibrate(80);
  game.set("stars", starLine(0));
  game.wait(1.5, () => game.showScreen("Defeated"));
}
function win(st, game) {
  st.phase = "won";
  const boss = st.boss;
  const n = st.soldiers.length;
  const stars = n >= 20 ? 3 : n >= 10 ? 2 : 1;
  game.set("stars", starLine(stars));
  game.set("bossHp", 0);
  if (st.bossLabel) st.bossLabel.hide();
  game.slowMotion(0.3, 1.2);
  game.flash("#FFFFFF", 0.35); game.shake(0.7, 0.8); game.vibrate(120);
  game.sound("smash", 0.9);
  game.wait(0.3, () => game.sound("cheer", 0.9));
  const bp = boss.position;
  for (let k = 0; k < 7; k++) game.wait(k * 0.08, () => game.burst([bp[0] + game.random(-1.5, 1.5), bp[1] + game.random(0.5, 3.5), bp[2]], { color: game.pick(["#FFD23C", "#FF4D5E", "#A66CFF"]), color2: "#FFFFFF", count: 40, speed: 6, shape: k % 2 ? "star" : "square" }));
  game.tween(boss, { position: [bp[0], bp[1] - 0.4, bp[2] - 1], rotation: [-88, 0, 0] }, 0.9, { ease: "in" });
  game.popText("VICTORY!", [st.ax, 3, st.az - 3], { color: "#FFD23C", size: 1.5, life: 1.8 });
  // In a feed run the next stage follows (until the last one); the Victory screen never shows there.
  if (st.feedMode) game.set("canNext", st.feedMode === "play" && st.stage < FEED_STAGES);
  game.wait(2.2, () => game.showScreen("Victory"));
}

behaviour("Last Squad", {
  settings: { startSquad: 4 },
  start(me, game) {
    // Portrait screens: the bridge (7.8 m wide, 12.4 m in front of the camera) fills the width.
    if (game.screen.width < game.screen.height) game.fitWidth(7.8, 12.4);
    const stage = Math.max(1, Math.floor(Number(game.get("stage") ?? 1)));
    this.stage = stage;
    this.enemyHp = 3 + stage;
    this.t = 0; this.fireT = 0; this.lastShot = -1; this.lastHit = -1; this.lastPop = 0; this.lastFlash = -1;
    this.ax = 0; this.az = me.z; this.tx = 0; this.drag = null; this.phase = "march";
    this.feedMode = (game.feed && game.feed.mode) || null;   // "play" | "preview" in a game feed
    this.soldiers = []; this.enemies = [];
    this.target = game.find("Camera target");
    // Gates come in pairs at the same distance; each panel says its number in its Gate settings.
    const gates = game.byTag("gate").map((g) => ({ a: g, x: g.x, z: g.z, amount: Number(g.setting("Gate", "amount") ?? 0), label: game.find(g.name + " label"), used: false }));
    this.pairs = [];
    for (const g of gates.sort((a, b) => b.z - a.z)) {
      const pair = this.pairs.find((p) => Math.abs(p[0].z - g.z) < 0.5);
      if (pair) pair.push(g); else this.pairs.push([g]);
    }
    this.waves = game.byTag("wave").map((w) => ({ x: w.x, z: w.z, count: Number(w.setting("Wave", "count") ?? 6) + (stage - 1) * 2, spawned: false }));
    this.boss = game.find("Boss");
    this.bossLabel = game.find("Boss hp label");   // a world text "{bossHp}" attached above the boss
    this.bossMax = 900 + (stage - 1) * 400;
    this.bossHp = this.bossMax; this.bossAcc = 0; this.bossPulse = 0; this.stompT = 2.2;
    this.stopZ = this.boss ? this.boss.z + 11 : -1e9;
    this.endZ = this.stopZ;
    this.pool = [];
    for (let i = 0; i < POOL; i++) { const a = game.spawn("Bullet", [0, -20, 0]); if (!a) break; a.hide(); this.pool.push({ a, on: false, x: 0, y: 0, z: 0, vx: 0, life: 0 }); }
    game.set("stage", stage); game.set("kills", 0); game.set("progress", 0);
    game.set("bossMax", this.bossMax); game.set("bossHp", this.bossMax); game.set("stars", starLine(0));
    if (this.feedMode) game.set("canNext", false);   // a lost stage never goes on, whatever came before
    addSoldiers(this, game, this.startSquad);
  },
  update(me, game, dt) {
    this.t += dt;
    const n = this.soldiers.length;
    const march = this.phase === "march";
    const fighting = march || this.phase === "boss";
    // March and steer.
    if (march) {
      this.az = Math.max(this.stopZ, this.az - SPEED * dt);
      if (this.az <= this.stopZ) { this.phase = "boss"; game.showScreen("Boss bar"); game.popText("BOSS!", [0, 0.4, this.az - 5], { color: "#FF4D5E", size: 1.4, life: 1.2 }); game.sound("whistle", 0.8); }
    }
    const lim = Math.max(0, HALF - radiusOf(n));
    if (this.feedMode === "preview" && fighting) this.tx = demoSteer(this);
    this.tx = Math.max(-lim, Math.min(lim, this.tx));
    this.ax += (this.tx - this.ax) * Math.min(1, dt * 12);
    me.setPosition(this.ax, 0, this.az);
    if (this.target) this.target.setPosition(0, 0, this.az);
    game.set("progress", Math.round(Math.min(1, -this.az / Math.max(1, -this.endZ)) * 100));
    // Soldiers hold their places in the crowd and run (or stand at the boss).
    const want = march ? "run" : "idle";
    this.soldiers.forEach((s, i) => {
      const sl = slot(i), p = s.a.position;
      const k = Math.min(1, dt * 9);
      s.a.setPosition(p[0] + (this.ax + sl[0] - p[0]) * k, 0, p[2] + (this.az + sl[1] - p[2]) * k);
      if (s.anim !== want && s.a.ready) { s.a.play(want, { loop: true }); s.anim = want; }   // ready: the model has loaded
    });
    // Fire: more soldiers fire faster and hit harder.
    if (fighting && n) {
      this.fireT -= dt;
      const rate = 6 + Math.min(n, MAX) * 0.25;
      while (this.fireT <= 0) { this.fireT += 1 / rate; fire(this, game); }
    }
    // Bullets fly and hit.
    const dmg = damage(this);
    for (const b of this.pool) {
      if (!b.on) continue;
      b.life -= dt; b.z -= SHOT_SPEED * dt; b.x += b.vx * dt;
      b.a.setPosition(b.x, b.y, b.z);
      let hit = false;
      for (const e of this.enemies) {
        if (e.dead || Math.abs(b.x - e.x) > 0.42 || Math.abs(b.z - e.z) > 0.5) continue;
        e.hp -= dmg; hit = true;
        if (e.hp <= 0) killEnemy(this, game, e);
        break;
      }
      const boss = this.boss;
      if (!hit && boss && this.bossHp > 0 && fighting && b.z < boss.z + 1.2 && Math.abs(b.x - boss.x) < 1.6) {
        hit = true;
        // A white hit flash a few times a second (not every bullet, so it flickers rather than stays white).
        if (this.t - this.lastFlash > 0.2) { this.lastFlash = this.t; boss.flash("#FFFFFF", 0.1); }
        this.bossHp = Math.max(0, this.bossHp - dmg); this.bossAcc += dmg; this.bossPulse = 1;
        game.set("bossHp", this.bossHp);
        if (this.bossHp <= 0) win(this, game);
      }
      if (hit || b.life <= 0) { b.on = false; b.a.hide(); if (hit && game.chance(0.3)) game.burst([b.x, b.y, b.z], { color: "#FFE066", count: 4, speed: 1.5, size: 0.08, life: 0.25 }); }
    }
    // Waves wake up when the squad comes near and run at it.
    for (const w of this.waves) if (!w.spawned && this.az - w.z < WAKE + 12) spawnWave(this, game, w);
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (!e.running && this.az - e.z < WAKE && fighting) e.running = true;
      if (e.running && fighting) {
        const dx = this.ax - e.x;
        e.x += Math.max(-1.6, Math.min(1.6, dx * 1.2)) * dt;
        e.z += ENEMY_SPEED * dt;
        e.a.setPosition(e.x, 0, e.z);
        e.a.setRotation(0, Math.atan2(dx * 0.4, 1) * 180 / Math.PI, 0);
        // Reached the squad: it takes one soldier down with it.
        if (Math.hypot(e.x - this.ax, e.z - this.az) < radiusOf(this.soldiers.length) + 0.2) {
          e.dead = true;
          game.burst([e.x, 0.7, e.z], { color: "#FF4D5E", color2: "#FFFFFF", count: 12, speed: 3, shape: "square" });
          game.tween(e.a, { scale: 0.01 }, 0.2, { ease: "in", then: () => e.a.destroy() });
          game.sound("hit", 0.6); game.shake(0.08, 0.12); game.vibrate(15);
          removeSoldiers(this, game, 1, [e.x, 0, e.z]);
        }
      }
      const clip = e.running ? "run" : "idle";
      if (e.anim !== clip && e.a.ready) { e.a.play(clip, { loop: true }); e.anim = clip; }
    }
    this.enemies = this.enemies.filter((e) => !e.dead);
    // Gates.
    for (const pair of this.pairs) if (!pair[0].used && this.az <= pair[0].z + 0.2 && fighting) passGate(this, game, pair);
    // The boss: damage numbers float up, he flinches, and he stomps the squad now and then.
    const boss = this.boss;
    if (boss && this.bossHp > 0) {
      this.lastPop += dt;
      if (this.bossAcc > 0 && this.lastPop > 0.2) {
        this.lastPop = 0;
        game.popText("-" + this.bossAcc, [boss.x + game.random(-1.2, 1.2), boss.y + game.random(1.2, 2.2), boss.z + 1], { color: "#FFE066", size: 0.7, rise: 1.4 });
        this.bossAcc = 0;
      }
      this.bossPulse = Math.max(0, this.bossPulse - dt * 6);
      const s = 3 * (1 + 0.04 * this.bossPulse);
      boss.setScale(s, s * (1 - 0.03 * this.bossPulse), s);
      if (this.phase === "boss") {
        this.stompT -= dt;
        if (this.stompT <= 0) {
          this.stompT = Math.max(0.9, 1.7 - this.stage * 0.1);
          const bp = boss.position;
          game.tween(boss, { position: [bp[0], bp[1] + 0.7, bp[2]] }, 0.18, { ease: "out", then: () => game.tween(boss, { position: bp }, 0.12, { ease: "in", then: () => {
            if (this.phase !== "boss") return;
            const lost = 1 + Math.floor(this.stage / 2);
            game.shake(0.35, 0.35); game.sound("smash", 0.7); game.vibrate(50);
            game.burst([this.ax, 0.3, this.az - 0.8], { color: "#FF8A3D", color2: "#FFE066", count: 30, speed: 5, shape: "square" });
            game.popText("-" + lost, [this.ax, 2, this.az], { color: "#FF4D5E", size: 1 });
            removeSoldiers(this, game, lost, null);
          } }) });
        }
      }
    }
  },
  on: {
    pointerDown(me, game, p) { if (p.world && this.feedMode !== "preview") this.drag = { sx: p.world[0], ax: this.tx }; },
    pointerMove(me, game, p) {
      if (!this.drag || !p.world) return;
      // Relative drag: slide a finger anywhere to move the squad across the bridge.
      const lim = Math.max(0, HALF - radiusOf(this.soldiers.length));
      const want = this.drag.ax + (p.world[0] - this.drag.sx) * 1.4;
      this.tx = Math.max(-lim, Math.min(lim, want));
      // At the rail, start counting from here so dragging back answers at once.
      if (this.tx !== want) { this.drag.sx = p.world[0]; this.drag.ax = this.tx; }
    },
    pointerUp() { this.drag = null; },
  },
});
`;

// ---------- scene building ----------

interface Mat { emissive?: string; gloss?: number; unlit?: boolean; opacity?: number; shadows?: boolean; receive?: boolean; metalness?: number; batch?: boolean }

function prim(name: string, shape: 'box' | 'sphere' | 'cylinder' | 'plane' | 'cone', pos: Vec3, scale: Vec3, color: string, o: Mat = {}): SceneObject {
  const b = newObject('primitive', name, pos);
  b.scale = scale;
  b.render = {
    primitive: shape,
    material: {
      color, gloss: o.gloss ?? 0.4,
      ...(o.emissive ? { emissive: o.emissive } : {}), ...(o.unlit ? { unlit: true } : {}),
      ...(o.opacity !== undefined ? { opacity: o.opacity } : {}), ...(o.metalness !== undefined ? { metalness: o.metalness } : {}),
    },
    castShadows: o.shadows ?? true,
    receiveShadows: o.receive ?? true,
    ...(o.batch ? { batch: true } : {}),
  };
  b.physics = defaultPhysics('none', 'box');
  return b;
}

function text(name: string, words: string, pos: Vec3, size: number, color: string): SceneObject {
  const t = newObject('text', name, pos);
  t.text = { text: words, size, color, align: 'center' };
  return t;
}

function person(name: string, hero: Asset, pos: Vec3, tint: string, scale: number, team: { id: string; name: string }, yaw = 0): SceneObject {
  const o = newObject('model', name, pos);
  o.scale = [scale, scale, scale];
  o.rotation = [0, yaw, 0];
  o.render = { asset: hero.id, material: { color: tint }, castShadows: true, receiveShadows: false };
  o.physics = defaultPhysics('none', 'box');
  o.behaviours = [newBehaviour('script', team.id, team.name, { color: tint, glow: 0.45, gloss: 0.55 })];
  return o;
}

const DECK = '#9AA3B2';
/** Height of the boss's hit-point label in his own (scaled ×3) units. */
const BOSS_LABEL_Y = 1.4;

/** The bridge from z = 12 down to the boss plaza, over water. */
function bridge(fromZ: number, toZ: number, plazaZ: number): SceneObject[] {
  const len = fromZ - toZ, cz = (fromZ + toZ) / 2;
  const out: SceneObject[] = [
    prim('Water', 'plane', [0, -3.5, cz - 20], [260, 1, 320], '#2F86C8', { gloss: 0.9, shadows: false }),
    prim('Deck', 'box', [0, -0.25, cz], [6.6, 0.5, len], DECK, { gloss: 0.3 }),
    prim('Lane line', 'box', [0, 0.005, cz], [0.12, 0.01, len], '#E8ECF2', { shadows: false, unlit: true }),
    prim('Rail left', 'box', [-3.45, 0.45, cz], [0.22, 0.22, len], '#D8DDE6', { gloss: 0.6 }),
    prim('Rail right', 'box', [3.45, 0.45, cz], [0.22, 0.22, len], '#D8DDE6', { gloss: 0.6 }),
    prim('Kerb left', 'box', [-3.35, 0.05, cz], [0.5, 0.2, len], '#6E7787'),
    prim('Kerb right', 'box', [3.35, 0.05, cz], [0.5, 0.2, len], '#6E7787'),
  ];
  // Pillars and lamps repeat all along the bridge: "Batch with look-alikes" draws each kind in one go.
  const b = { batch: true };
  for (let z = fromZ - 8, i = 1; z > toZ; z -= 18, i++) {
    out.push(prim(`Pillar ${i} left`, 'box', [-2.6, -2, z], [0.9, 3.5, 0.9], '#7D8594', { shadows: false, ...b }));
    out.push(prim(`Pillar ${i} right`, 'box', [2.6, -2, z], [0.9, 3.5, 0.9], '#7D8594', { shadows: false, ...b }));
    out.push(prim(`Lamp ${i} left`, 'box', [-3.45, 1.1, z], [0.14, 1.3, 0.14], '#4A5160', b));
    out.push(prim(`Lamp ${i} right`, 'box', [3.45, 1.1, z], [0.14, 1.3, 0.14], '#4A5160', b));
    out.push(prim(`Lamp ${i} left glow`, 'sphere', [-3.45, 1.85, z], [0.32, 0.32, 0.32], '#FFE9A8', { emissive: '#FFD66B', shadows: false, ...b }));
    out.push(prim(`Lamp ${i} right glow`, 'sphere', [3.45, 1.85, z], [0.32, 0.32, 0.32], '#FFE9A8', { emissive: '#FFD66B', shadows: false, ...b }));
  }
  out.push(
    prim('Plaza', 'cylinder', [0, -0.25, plazaZ], [15, 0.5, 15], '#8A92A3', { gloss: 0.3 }),
    prim('Plaza rim', 'cylinder', [0, -0.3, plazaZ], [15.6, 0.4, 15.6], '#5E6676'),
    prim('Pedestal', 'cylinder', [0, 0.6, plazaZ], [3.4, 1.2, 3.4], '#D6B25E', { gloss: 0.7, metalness: 0.3 }),
    prim('Pedestal step', 'cylinder', [0, 0.1, plazaZ], [4.4, 0.2, 4.4], '#B08E45', { gloss: 0.5 }),
    prim('Arch left', 'box', [-4.5, 3, plazaZ - 4], [0.9, 6, 0.9], '#5E6676'),
    prim('Arch right', 'box', [4.5, 3, plazaZ - 4], [0.9, 6, 0.9], '#5E6676'),
    prim('Arch top', 'box', [0, 6.3, plazaZ - 4], [10, 0.9, 0.9], '#5E6676'),
  );
  return out;
}

/** A pair of gates across the bridge at z: the left one and the right one, each with its number. */
function gatePair(i: number, z: number, left: number, right: number, gate: { id: string; name: string }): SceneObject[] {
  const out: SceneObject[] = [];
  for (const [side, x, n] of [['L', -1.6, left], ['R', 1.6, right]] as const) {
    const name = `Gate ${i} ${side}`;
    const panel = prim(name, 'box', [x, 1.2, z], [2.9, 2.2, 0.12], n >= 0 ? '#3D8BFF' : '#FF4D5E', { opacity: 0.72, gloss: 0.8, shadows: false, emissive: n >= 0 ? '#0E2A66' : '#5A0E16' });
    panel.tags = ['gate'];
    panel.about = `A gate: walking through it ${n >= 0 ? 'adds' : 'removes'} ${Math.abs(n)} soldiers. Change the number in its Gate settings (and its label).`;
    panel.behaviours = [newBehaviour('script', gate.id, gate.name, { amount: n })];
    out.push(panel);
    // Dark numbers: white ones could not be read on the see-through panels.
    out.push(text(`${name} label`, n >= 0 ? `+${n}` : `${n}`, [x, 1.3, z + 0.1], 1.6, n >= 0 ? '#061A45' : '#4A0610'));
  }
  out.push(prim(`Gate ${i} post`, 'box', [0, 1.3, z], [0.2, 2.6, 0.2], '#E8ECF2', { batch: true }));
  out.push(prim(`Gate ${i} post left`, 'box', [-3.15, 1.3, z], [0.2, 2.6, 0.2], '#E8ECF2', { batch: true }));
  out.push(prim(`Gate ${i} post right`, 'box', [3.15, 1.3, z], [0.2, 2.6, 0.2], '#E8ECF2', { batch: true }));
  return out;
}

function wave(i: number, z: number, count: number, w: { id: string; name: string }): SceneObject {
  const m = newObject('marker', `Wave ${i}`, [0, 0, z]);
  m.marker = { tag: 'wave', color: '#FF4D5E' };
  m.tags = ['wave'];
  m.about = `Enemies stand here (the Wave settings say how many) and run at the squad when it comes near.`;
  m.behaviours = [newBehaviour('script', w.id, w.name, { count })];
  return m;
}

/** Soft glow on the lamps and tracers, darker corners; a gate pulses it. */
const DAY_POST: PostSettings = { enabled: true, bloom: 0.3, bloomThreshold: 0.78, vignette: 0.32, saturation: 1.1, contrast: 1.05, brightness: 1, fringing: 0, sharpen: 0.15 };

function daylight(name: string): Scene {
  const s = newScene(name, '3d');
  s.post = { ...DAY_POST };
  s.look = 'sunny';
  s.lookOverrides = { sky: '#7EC3F0', horizon: '#D9F0FF', ambient: '#B8CDE0', sun: '#FFF4DE', sunIntensity: 2.2, shadows: true, fog: true, fogColor: '#CFE6F7', fogStart: 30, fogEnd: 110, exposure: 1.0, toneMapping: 'aces' };
  s.floorY = null;
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.light = { type: 'directional', color: '#FFF4DE', intensity: 2.2, shadows: true };
  sun.rotation = [-55, 30, 0];
  return s;
}

export function lastSquadProject(): Project {
  const p = newProject('Last Squad', '3d');
  p.settings.ui = { theme: 'arcade', primary: '#3D7BFF' }; // Arcade HUD in squad blue.
  p.example = 'lastsquad';
  p.scenes = [];
  const heroModel = PACK_MODELS.find((m) => m.id === 'hero-rigged')!;
  const hero = packModelAsset([], heroModel).asset;
  p.assets = [hero];
  p.variables = [
    newVariable('stage', 1, true), newVariable('squad', 0), newVariable('kills', 0), newVariable('progress', 0),
    newVariable('bossHp', 900), newVariable('bossMax', 900), newVariable('stars', '☆ ☆ ☆'),
    // In a game feed: whether the run goes on to the next stage after a victory.
    newVariable('canNext', false),
  ];

  const main = newScript('Last Squad', 'developer', LAST_SQUAD_SOURCE);
  main.steps = [
    'The squad marches along the bridge; drag left and right to steer it (the crowd keeps its formation).',
    'It fires on its own from a pool of tracers: more soldiers fire faster and hit harder.',
    'Walking through a gate adds or removes soldiers (blue +N, red -N), with a pop, particles and a sound.',
    'Each wave of red enemies wakes up when the squad is near and runs at it; one that reaches the squad takes a soldier down with it.',
    'At the end the squad stops in front of the giant on his pedestal: damage numbers float up off him, and every second or so he stomps and squashes soldiers.',
    'Beat him for victory and stars for the survivors; lose everyone and the squad is lost.',
  ];
  main.settings = [{ key: 'startSquad', label: 'Soldiers at the start', value: 4, min: 1, max: 20, step: 1 }];
  const gate = newScript('Gate', 'developer', GATE_SOURCE);
  gate.steps = ['Carries the gate number (amount) for the squad script, colours the panel (blue adds, red removes) and writes the number on its label.'];
  gate.settings = [{ key: 'amount', label: 'Soldiers added (negative removes)', value: 5, min: -30, max: 30, step: 1 }];
  const team = newScript('Team colour', 'developer', TEAM_COLOUR_SOURCE);
  team.steps = ['Once the model has loaded (ready), gives it a soft glow in the team colour on top of its tint, so the whole figure reads as that colour.'];
  team.settings = [
    { key: 'color', label: 'Colour', value: '#3D7BFF' },
    { key: 'glow', label: 'Colour strength', value: 0.45, min: 0, max: 1, step: 0.05 },
    { key: 'gloss', label: 'Shine', value: 0.55, min: 0, max: 1, step: 0.05 },
  ];
  const wav = newScript('Wave', 'developer', WAVE_SOURCE);
  wav.steps = ['Carries how many enemies stand at this marker.'];
  wav.settings = [{ key: 'count', label: 'Enemies', value: 8, min: 1, max: 20, step: 1 }];
  p.scripts = [main, gate, wav, team];

  // ---- screens ----
  const hud = newScreen('Squad HUD', 'hud');
  hud.elements = [
    { id: uid('e'), type: 'text', text: 'Stage {stage}', anchor: 'top', align: 'left' },
    // The squad count floats over the crowd (a world text attached to the squad), not up here.
    // Low, clear of the gates and enemies ahead; gone at the boss, whose own bar comes there.
    { id: uid('e'), type: 'bar', bind: 'progress', max: 100, anchor: 'bottom', color: '#7FC4FF', showWhen: { name: 'progress', op: 'lt', value: 100 } },
    { id: uid('e'), type: 'button', text: 'Pause', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] },
  ];
  const hint = newScreen('Hint', 'hud');
  // The spacers keep the hint above the progress bar of the Squad HUD.
  hint.elements = [
    { id: uid('e'), type: 'text', text: 'Drag left and right to steer · pick the blue gates', anchor: 'bottom' },
    { id: uid('e'), type: 'spacer', anchor: 'bottom' }, { id: uid('e'), type: 'spacer', anchor: 'bottom' },
  ];
  const bossBar = newScreen('Boss bar', 'hud');
  bossBar.elements = [
    { id: uid('e'), type: 'text', text: 'BOSS', anchor: 'bottom', size: 'big', color: '#FF6B7A' },
    { id: uid('e'), type: 'bar', bind: 'bossHp', maxVar: 'bossMax', anchor: 'bottom', color: '#FF4D5E' },
  ];
  const pause = newScreen('Pause', 'overlay');
  pause.background = 'rgba(10,20,40,0.75)';
  pause.elements = [
    { id: uid('e'), type: 'text', text: 'Paused', anchor: 'center', size: 'big' },
    { id: uid('e'), type: 'button', text: 'Resume', anchor: 'center', actions: [act('hideScreen', { screen: 'Pause' })] },
    { id: uid('e'), type: 'button', text: 'Restart', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Main menu' })] },
  ];
  const victory = newScreen('Victory', 'overlay');
  victory.background = 'rgba(10,24,48,0.6)';
  victory.elements = [
    { id: uid('e'), type: 'text', text: 'Victory!', anchor: 'center', size: 'big', color: '#FFD23C' },
    { id: uid('e'), type: 'text', text: '{stars}', anchor: 'center', size: 'huge', color: '#FFD23C' },
    { id: uid('e'), type: 'text', text: '{squad} soldiers made it · {kills} enemies down', anchor: 'center' },
    { id: uid('e'), type: 'button', text: 'Next stage', anchor: 'center', size: 'big', actions: [act('hideScreen', { screen: 'Victory' }), act('addVar', { name: 'stage', value: 1 }), act('save'), act('playSound', { preset: 'select' }), act('restartScene')] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Victory' }), act('goToScene', { scene: 'Main menu' })] },
  ];
  const defeated = newScreen('Defeated', 'overlay');
  defeated.background = 'rgba(48,10,16,0.66)';
  defeated.elements = [
    { id: uid('e'), type: 'text', text: 'Squad lost', anchor: 'center', size: 'big', color: '#FF6B7A' },
    { id: uid('e'), type: 'text', text: 'Grow the squad at the blue gates before the giant.', anchor: 'center' },
    { id: uid('e'), type: 'button', text: 'Try again', anchor: 'center', size: 'big', actions: [act('hideScreen', { screen: 'Defeated' }), act('playSound', { preset: 'select' }), act('restartScene')] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Defeated' }), act('goToScene', { scene: 'Main menu' })] },
  ];
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    { id: uid('e'), type: 'text', text: 'Last Squad', anchor: 'top', size: 'huge', color: '#FFFFFF' },
    { id: uid('e'), type: 'text', text: 'Grow your squad. Cross the bridge. Topple the giant.', anchor: 'top' },
    { id: uid('e'), type: 'button', text: 'Play stage {stage}', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Battle' })] },
  ];
  p.screens = [hud, hint, bossBar, pause, victory, defeated, menuScreen];

  // ---- battle ----
  const battle = daylight('Battle');
  battle.about = 'A long bridge along -z (x -2.9..2.9) from the start at z 0 to a plaza at z -128 where the boss stands on a pedestal. Gates in pairs, wave markers between them.';
  const target = newObject('group', 'Camera target', [0, 0, 0]);
  target.about = 'The squad script slides this along the bridge; the camera follows it (camera Follow setting).';
  const cam = battle.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 8, 9.6];
  cam.rotation = [-31, 0, 0];
  cam.camera = { fov: 64, ortho: false, orthoHeight: 8, near: 0.3, far: 500, main: true, clearColor: '#7EC3F0', follow: target.id, followLerp: 8 };
  const squad = newObject('group', 'Squad', [0, 0, 0]);
  squad.about = 'The squad: its script runs the battle (steering, soldiers, bullets, gates, waves, boss).';
  squad.behaviours = [newBehaviour('script', main.id, main.name, { startSquad: 4 })];
  const soldier = person('Soldier', hero, [12, 0, 0], '#3D7BFF', 0.8, team, 180);
  soldier.visible = false; soldier.tags = ['soldier'];
  soldier.about = 'Template: one blue soldier (the library hero, tinted). The squad script spawns copies.';
  const enemy = person('Enemy', hero, [14, 0, 0], '#E8423F', 0.8, team);
  enemy.visible = false; enemy.tags = ['enemy'];
  enemy.about = 'Template: one red enemy. The squad script spawns a wave of copies at each wave marker.';
  const bullet = prim('Bullet', 'sphere', [16, 0.75, 0], [0.16, 0.16, 0.8], '#FFE14D', { unlit: true, shadows: false, receive: false, batch: true });
  bullet.visible = false;
  bullet.about = 'Template: a glowing tracer. The squad script keeps a pool of copies and reuses them; they batch into one draw.';
  const boss = person('Boss', hero, [0, 1.2, -128], '#7B4BDB', 3, team);
  boss.about = 'The giant on the pedestal. The squad script gives him hit points, damage numbers and stomps.';
  boss.tags = ['boss'];
  const sign = text('Boss sign', 'BOSS', [0, 0.6, -126.25], 0.8, '#3A2A10');
  // Live counters in the world: {variable} text attached to what it counts (local units under the parent).
  const bossLabel = text('Boss hp label', '{bossHp}', [0, BOSS_LABEL_Y, 0], 0.5, '#8A0F1E');
  bossLabel.parent = boss.id;
  bossLabel.about = 'The giant\'s hit points, floating over his head (attached to the Boss).';
  const squadLabel = text('Squad count', '{squad}', [0, 2.2, 0], 1.1, '#1F4FD6');
  squadLabel.parent = squad.id;
  squadLabel.about = 'How many soldiers are left, floating over the crowd (attached to the Squad, which the script moves).';
  battle.objects.push(
    ...bridge(12, -122, -128),
    ...gatePair(1, -16, 6, 2, gate), ...gatePair(2, -42, -4, 10, gate), ...gatePair(3, -68, 12, -6, gate), ...gatePair(4, -94, -8, 15, gate),
    wave(1, -29, 6, wav), wave(2, -55, 10, wav), wave(3, -81, 12, wav), wave(4, -105, 12, wav),
    target, squad, squadLabel, soldier, enemy, bullet, boss, bossLabel, sign,
  );
  battle.hud = [hud.id, hint.id];
  battle.rules = [
    rule('Start', 'scene', [when('sceneStart')], [act('playSound', { preset: 'whistle', volume: 0.6 }), act('startTimer', { name: 'hint', seconds: 4 })]),
    rule('Hide the hint', 'scene', [when('timerDone', { name: 'hint' })], [act('hideScreen', { screen: 'Hint' })]),
  ];

  // ---- menu ----
  const menu = daylight('Main menu');
  menu.about = 'A short stretch of the bridge: a blue squad facing the giant in the distance.';
  const mcam = menu.objects.find((o) => o.kind === 'camera')!;
  mcam.position = [0, 3.2, 7.5];
  mcam.rotation = [-12, 0, 0];
  mcam.camera = { fov: 60, ortho: false, orthoHeight: 8, near: 0.3, far: 500, main: true, clearColor: '#7EC3F0' };
  const crowd: SceneObject[] = [];
  for (let i = 0; i < 7; i++) {
    const r = 0.42 * Math.sqrt(i + 0.3), a = i * 2.39996;
    crowd.push(person(`Squad member ${i + 1}`, hero, [Math.cos(a) * r, 0, 1.5 + Math.sin(a) * r * 0.85], '#3D7BFF', 0.8, team, 180));
  }
  const giant = person('Giant', hero, [0, 1.2, -16], '#7B4BDB', 3, team);
  const flare = newObject('marker', 'Flare', [0, 4.5, -15]);
  flare.marker = { tag: 'flare', color: '#FFD23C' };
  menu.objects.push(...bridge(12, -12, -18), ...crowd, giant, flare);
  menu.hud = [menuScreen.id];
  menu.rules = [
    rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })]),
    rule('Giant roars', 'scene', [when('every', { seconds: 2 })], [act('burst', { at: 'flare', color: '#A66CFF', color2: '#FFD23C', count: 20, speed: 3, shape: 'star' })]),
  ];

  p.scenes = [menu, battle];
  p.start = menu.id;
  return p;
}
