/**
 * Drop Shot: casual 3D badminton in a colourful stadium, played with two big buttons. Your
 * player runs to the shuttle on their own; you only pick the shot and its moment: DROP (soft, falls
 * just over the net) or LONG (a high clear to the back line), tapped as the shuttle comes in. Tap
 * too early and you swing at air; too late and it lands. The opponent mixes drops and clears too and
 * gets caught out when you wrong-foot it. First to 11.
 *
 * Reused from the engine as is: the court, mover, projectile (which also drops a shuttle stuck on the
 * net tape back to its side), player assist, animator, follow, bob and spin built-ins, characters with
 * rackets, the serve / lands / near rules and the scoring rules Shuttle Rush uses. The shot buttons
 * fire on press in their own colours, the NOW! cue shows by itself (Show when), and the CPU's serve is
 * rules (pickVar picks short or long). Needed code: the shot itself ("Shot buttons": aims exactly at
 * the drop or clear spot and grades the timing) and the opponent's rally play ("Mix drops and clears").
 */
import { uid } from '../core/ids';
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../core/defaults';
import type { Action, Condition, Project, Rule, Scene, SceneObject, Script, Vec3 } from '../core/schema';
import { ART, libraryArt } from './library-art';

const rule = (name: string, group: string, when: Condition[], then: Action[], words?: string): Rule => ({ id: uid('r'), name, on: true, when, then, group, words });
const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });
const stillPlaying = when('varCompare', { name: 'winner', op: 'eq', value: '' });

// ---------- scripts ----------

export const SHOT_BUTTONS_SOURCE = `// Shot buttons: the DROP and LONG buttons set "shot" and start a short "swing" timer (rules).
// This plays the shot when the shuttle is within reach while a shot is armed, aimed away from the
// opponent: a drop just over the net or a clear to the back line. Tapping while the shuttle is
// already in reach is "Perfect!": straighter and harder to return. On a game feed's preview card it
// presses the buttons itself.
behaviour("Shot buttons", {
  settings: { reach: 2.3, dropDepth: 1.5, longDepth: 6.0, dropArc: 0.65, longArc: 0.85, perfectTime: 0.18 },
  start(me, game) {
    this.was = false; this.enteredAt = -1; this.armedAt = -1; this.armed = "";
    this.ring = game.find("Reach ring"); this.spot = game.find("Landing spot");
  },
  update(me, game, dt) {
    const sh = game.Shuttle;
    if (!sh) return;
    const rally = game.get("phase") === "rally";
    const coming = rally && sh.inFlight && sh.lastHitBy !== me && sh.z > 0.2 && sh.velocity[2] > 0;
    const inReach = coming && me.distanceTo(sh) < this.reach && sh.y < 2.8 && !game.get("whiffed");
    if (inReach && !this.was) this.enteredAt = game.time;
    this.was = inReach;
    // Show where it will land, and light the ring under the player when it can be hit.
    if (this.spot) {
      if (coming) { const l = sh.predictLanding(); this.spot.setPosition(l[0], 0.03, l[2]); this.spot.show(); }
      else this.spot.hide();
    }
    // "canHit" shows the NOW! cue on the HUD (its Show when) and lights the ring.
    if (game.get("canHit") !== inReach) {
      game.set("canHit", inReach);
      if (this.ring) this.ring.setColor(inReach ? "#3DFF8B" : "#FFFFFF");
    }
    if (game.feed.mode === "preview") demoShot(this, game, dt, inReach);
    const shot = game.get("shot");
    if (shot !== "drop" && shot !== "long") { this.armed = ""; return; }
    if (this.armed !== shot) { this.armed = shot; this.armedAt = game.time; }
    if (!inReach) return;
    // Tapped in the first moment the shuttle was in reach: perfect. Tapped later than that: a weak, late shot.
    const perfect = this.armedAt >= this.enteredAt && this.armedAt - this.enteredAt <= this.perfectTime;
    const late = this.armedAt - this.enteredAt > this.perfectTime;
    const opp = game.Opponent;
    const awayX = opp && opp.x > 0 ? -1 : 1;
    const drop = shot === "drop";
    const target = drop
      ? [awayX * game.random(0.8, 2.1), 0, -this.dropDepth - game.random(-0.25, 0.25)]
      : [awayX * game.random(1.2, 2.3), 0, -this.longDepth - game.random(-0.3, 0.2)];
    const ok = sh.hitToward(target, { power: 1, arc: drop ? this.dropArc : this.longArc, miss: perfect ? 0 : late ? 0.3 : 0.12, by: me });
    if (!ok) return;
    game.set("shot", "");
    game.set("perfect", perfect);
    game.set("late", late);
    game.add("rally", 1);
    me.play(drop ? "swing" : "smash");
    game.sound(drop ? "whoosh" : "smash", 0.7);
    const p = sh.position;
    game.burst(p, { color: perfect ? "#3DFF8B" : "#FFFFFF", color2: drop ? "#7FDBFF" : "#FFD23F", count: perfect ? 34 : 16, speed: perfect ? 4.5 : 3, shape: "star" });
    game.popText(perfect ? "Perfect!" : late ? "Late!" : drop ? "Drop" : "Clear", [p[0], p[1] + 0.6, p[2]], { color: perfect ? "#3DFF8B" : late ? "#FFB347" : "#FFFFFF", size: perfect ? 0.7 : 0.5 });
    if (perfect) { game.shake(0.08, 0.2); game.vibrate(25); }
  },
});

// The preview card plays itself: it serves after a moment, and picks its shot as the shuttle comes into
// reach (mostly in time): a drop when the opponent is deep, a clear when it is up at the net.
function demoShot(st, game, dt, inReach) {
  if (game.get("shot")) return;
  if (game.get("phase") === "serve") {
    st.demoWait = (st.demoWait || 0) + dt;
    if (st.demoWait > 0.7) { st.demoWait = 0; game.set("shot", game.chance(0.4) ? "drop" : "long"); }
    return;
  }
  if (!inReach) { st.demoDelay = -1; return; }
  if (!(st.demoDelay >= 0)) st.demoDelay = game.random(0, 0.24);
  st.demoDelay -= dt;
  if (st.demoDelay > 0) return;
  st.demoDelay = 99;
  const opp = game.Opponent;
  game.set("shot", opp && opp.z < -4.2 ? "drop" : opp && opp.z > -2.6 ? "long" : game.chance(0.5) ? "drop" : "long");
}
`;

export const MIX_SHOTS_WORDS = 'The opponent waits a moment, then runs to where the shuttle will land. When it can reach it, it plays a drop if I am at the back and a clear if I am at the net, otherwise either. If my shot lands right where it already stands, or I hit late, it smashes. Between shots it only gets halfway back to the middle. The further it had to run, and after my perfect shots, the more likely it is to hit the net or hit out. (Its serve is done by rules.)';

export const MIX_SHOTS_SOURCE = `behaviour("Mix drops and clears", {
  settings: { skill: 0.8, reach: 1.7, reaction: 0.3, dropChance: 0.45 },
  start(me, game) { this.wait = 0; this.from = me.position; this.chasing = false; this.recover = me.home; },
  update(me, game, dt) {
    const sh = game.Shuttle, court = game.Court, player = game.Player;
    if (!sh || !court) return;
    const phase = game.get("phase");
    // Its serve is rules (walk to the serve spot, pick short or long, serve): stay out of their way.
    if (phase === "cpu-serve") { this.chasing = false; return; }
    // Between shots it only drifts halfway back to the middle, so a well-chosen shot can catch it out.
    if (phase !== "rally") this.recover = me.home;
    if (phase !== "rally" || !sh.inFlight || sh.lastHitBy === me) { this.chasing = false; me.walkTo(this.recover); return; }
    const spot = sh.predictLanding();
    if (!court.isOnSide(spot, me.side)) { this.chasing = false; me.walkTo(this.recover); return; }
    if (!this.chasing) {
      // A shot that lands right where it already stands is an easy kill: it smashes.
      this.chasing = true; this.wait = this.reaction; this.from = me.position;
      this.easy = (me.flatDistanceTo(spot) < 1.6 && !game.get("perfect")) || game.get("late");
    }
    if (this.wait > 0) { this.wait -= dt; return; }
    me.runTo(spot);
    if (me.distanceTo(sh) > this.reach || sh.y > 2.6) return;
    // How hard was that? Running far, or a perfect shot from the player, makes errors likelier.
    const stretch = Math.hypot(me.x - this.from[0], me.z - this.from[2]);
    const pressure = (game.get("perfect") ? 0.15 : 0) + Math.max(0, stretch - 2.4) * 0.12;
    const error = game.chance((1 - this.skill) * 0.25 + pressure);
    const deep = player ? player.z > 4.3 : false, atNet = player ? player.z < 2.8 : false;
    const drop = game.chance(deep ? 0.65 : atNet ? 0.2 : this.dropChance);
    const awayX = player && player.x > 0 ? -1 : 1;
    let target;
    const smash = this.easy && !error && sh.y > 1.2;
    if (smash) target = [awayX * game.random(1.6, 2.6), 0, game.random(5.2, 6.3)];
    else if (error) target = game.chance(0.5) ? [game.random(-2, 2), 0, -0.6] : [awayX * game.random(1, 3.4), 0, game.random(7.2, 8)];
    else if (drop) target = [awayX * game.random(0.6, 2.2), 0, game.random(1.2, 1.9)];
    else target = [awayX * game.random(1, 2.4), 0, game.random(5.5, 6.2)];
    const ok = sh.hitToward(target, { power: smash ? 1.4 : 1, arc: smash ? 0.1 : error ? (target[2] < 0 ? 0.3 : 0.6) : drop ? 0.65 : 0.85, by: me });
    if (!ok) return;
    if (smash) { me.play("smash"); game.sound("smash", 0.8); game.shake(0.15, 0.3); game.popText("SMASH!", [me.x, 2.6, me.z], { color: "#FF6B6B", size: 0.7 }); }
    this.chasing = false;
    this.recover = [(me.x + me.home[0]) / 2, 0, (me.z + me.home[2]) / 2];
    game.set("whiffed", false);
    game.set("perfect", false);
    game.set("late", false);
    game.add("rally", 1);
    if (!smash) me.play(drop ? "swing" : "smash");
    game.burst(sh.position, { color: "#FF6B6B", color2: "#FFFFFF", count: 14, speed: 3, shape: "star" });
    if (stretch > 3) game.popText("Stretch!", [me.x, 2.4, me.z], { color: "#FFD23F", size: 0.5 });
  },
});
`;

function aiScript(name: string, source: string, words: string, steps: string[], settings: Script['settings']): Script {
  const s = newScript(name, 'ai', source);
  s.words = words; s.steps = steps; s.settings = settings;
  return s;
}

// ---------- building blocks ----------

type PrimOpts = { shape?: 'box' | 'sphere' | 'cylinder' | 'capsule' | 'cone' | 'torus'; body?: 'none' | 'static'; parent?: string; about?: string; tags?: string[]; emissive?: string; opacity?: number; shadows?: boolean };

function prim(name: string, pos: Vec3, scale: Vec3, color: string, o: PrimOpts = {}): SceneObject {
  const p = newObject('primitive', name, pos);
  p.scale = scale;
  p.render = { primitive: o.shape ?? 'box', material: { color, ...(o.emissive ? { emissive: o.emissive } : {}), ...(o.opacity !== undefined ? { opacity: o.opacity } : {}) }, castShadows: o.shadows ?? true, receiveShadows: true };
  p.physics = defaultPhysics(o.body ?? 'none', 'box');
  if (o.parent) p.parent = o.parent;
  if (o.about) p.about = o.about;
  if (o.tags) p.tags = o.tags;
  return p;
}

function label(name: string, text: string, pos: Vec3, size: number, color: string, rotY = 0): SceneObject {
  const o = newObject('text', name, pos);
  o.text = { text, size, color, align: 'center' };
  o.rotation = [0, rotY, 0];
  return o;
}

function camera(pos: Vec3, rot: Vec3, fov = 58): SceneObject {
  const c = newObject('camera', 'Camera', pos);
  c.rotation = rot;
  c.camera = { fov, ortho: false, orthoHeight: 6, near: 0.1, far: 400, main: true };
  return c;
}

function sun(): SceneObject {
  const l = newObject('light', 'Sun light', [0, 14, 0]);
  l.light = { type: 'directional', color: '#FFF1DC', intensity: 2.1, shadows: true };
  l.rotation = [-58, 25, 0];
  return l;
}

/** The two shot buttons: their colours match their shot's sparks. */
export const DROP_COLOR = '#22B8F0';
export const LONG_COLOR = '#FFD23F';

const RAINBOW = ['#FF4D6D', '#FF9F1C', '#FFD23F', '#3DDC84', '#22B8F0', '#7B61FF', '#FF5FCB'];

/** The court: a blue playing surface on an orange mat, white lines, the net between two posts. */
function court(): SceneObject[] {
  const floor = prim('Arena floor', [0, -0.1, -2], [40, 0.1, 50], '#F28C38', { body: 'static', shadows: false, about: 'The orange arena floor.' });
  const mat = prim('Court', [0, 0.005, 0], [6.1, 0.02, 13.4], '#2E7BE6', { about: 'The badminton court. Player side is +z, the net at z = 0.' });
  mat.behaviours = [newBehaviour('builtin', 'court', 'Court', { playerSide: '+z', margin: 0.4 })];
  const net = prim('Net', [0, 0.78, 0], [6.3, 1.55, 0.04], '#FFFFFF', { body: 'static', opacity: 0.55, about: 'The net; 1.55 m high.' });
  const tape = prim('Net tape', [0, 1.56, 0], [6.3, 0.06, 0.05], '#FFFFFF', { shadows: false });
  const lineC = '#F4F8FF';
  const lines = [
    prim('Line left', [-3.0, 0.02, 0], [0.05, 0.01, 13.4], lineC), prim('Line right', [3.0, 0.02, 0], [0.05, 0.01, 13.4], lineC),
    prim('Line near', [0, 0.02, 6.65], [6.1, 0.01, 0.05], lineC), prim('Line far', [0, 0.02, -6.65], [6.1, 0.01, 0.05], lineC),
    prim('Short line near', [0, 0.02, 1.98], [6.1, 0.01, 0.05], lineC), prim('Short line far', [0, 0.02, -1.98], [6.1, 0.01, 0.05], lineC),
    prim('Centre line near', [0, 0.02, 4.3], [0.05, 0.01, 4.6], lineC), prim('Centre line far', [0, 0.02, -4.3], [0.05, 0.01, 4.6], lineC),
  ];
  for (const l of lines) l.render!.castShadows = false;
  return [floor, mat, net, tape, ...lines,
    prim('Post left', [-3.15, 0.78, 0], [0.09, 1.56, 0.09], '#FF4D6D', { shape: 'cylinder' }),
    prim('Post right', [3.15, 0.78, 0], [0.09, 1.56, 0.09], '#FF4D6D', { shape: 'cylinder' })];
}

/** Stands on three sides: stepped tiers in rainbow colours, a bouncing crowd, ad boards, floodlights, a big screen. */
function stadium(withCrowd = true): SceneObject[] {
  const out: SceneObject[] = [];
  const group = newObject('group', 'Stadium', [0, 0, 0]);
  group.about = 'Decoration: stands, crowd, boards, lights.';
  out.push(group);
  const add = (o: SceneObject) => { o.parent = group.id; out.push(o); return o; };
  let fan = 0;
  for (let tier = 0; tier < 3; tier++) {
    const h = 0.7 + tier * 0.75, y = h / 2;
    const color = RAINBOW[(tier * 2) % RAINBOW.length];
    // Side stands run along the court; the end stand faces the camera behind the far baseline.
    add(prim(`Stand left ${tier + 1}`, [-6.2 - tier * 1.2, y, -1], [1.2, h, 20], color));
    add(prim(`Stand right ${tier + 1}`, [6.2 + tier * 1.2, y, -1], [1.2, h, 20], RAINBOW[(tier * 2 + 3) % RAINBOW.length]));
    add(prim(`Stand end ${tier + 1}`, [0, y, -10.5 - tier * 1.2], [15 + tier * 2.4, h, 1.2], RAINBOW[(tier * 2 + 5) % RAINBOW.length]));
    if (!withCrowd) continue;
    const rows: Array<{ x: number; z: number }> = [];
    for (let k = 0; k < 7; k++) {
      rows.push({ x: -6.2 - tier * 1.2, z: -9 + k * 2.6 + (tier % 2) * 1.2 });
      rows.push({ x: 6.2 + tier * 1.2, z: -9 + k * 2.6 + ((tier + 1) % 2) * 1.2 });
    }
    for (let k = 0; k < 6; k++) rows.push({ x: -6.5 + k * 2.6 + (tier % 2) * 1.2, z: -10.5 - tier * 1.2 });
    for (const r of rows) {
      fan++;
      const f = add(prim(`Fan ${fan}`, [r.x, h + 0.42, r.z], [0.42, 0.42, 0.42], RAINBOW[(fan * 3) % RAINBOW.length], { shape: 'capsule', shadows: false }));
      f.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.08 + (fan % 3) * 0.04, speed: 1.4 + (fan % 5) * 0.35 })];
    }
  }
  // Ad boards around the court.
  const boards: Array<[string, Vec3, Vec3, number]> = [
    ['Board left', [-3.9, 0.35, -1], [0.12, 0.7, 14], 0], ['Board right', [3.9, 0.35, -1], [0.12, 0.7, 14], 0], ['Board far', [0, 0.35, -8.2], [7.9, 0.7, 0.12], 0],
  ];
  boards.forEach(([n, p, s], i) => add(prim(n, p, s, RAINBOW[(i * 2 + 1) % RAINBOW.length], { emissive: '#331A00' })));
  add(label('Board far words', 'DROP SHOT · DROP SHOT', [0, 0.36, -8.13], 0.38, '#FFFFFF'));
  // Big screen over the end stand.
  add(prim('Big screen frame', [0, 4.7, -13.6], [7.4, 3.0, 0.3], '#1B1F3A'));
  add(prim('Big screen', [0, 4.7, -13.42], [6.8, 2.5, 0.05], '#22B8F0', { emissive: '#0E5A86', shadows: false }));
  add(label('Big screen words', 'DROP SHOT', [0, 4.9, -13.35], 1.0, '#FFFFFF'));
  // Floodlight towers in the corners.
  for (const [x, z] of [[-9, -12], [9, -12], [-9, 7], [9, 7]] as Array<[number, number]>) {
    add(prim(`Light pole ${x > 0 ? 'R' : 'L'}${z > 0 ? 'near' : 'far'}`, [x, 4.5, z], [0.25, 9, 0.25], '#C9CED8', { shape: 'cylinder' }));
    add(prim(`Light panel ${x > 0 ? 'R' : 'L'}${z > 0 ? 'near' : 'far'}`, [x, 9.2, z], [1.6, 0.9, 0.3], '#FFF6C9', { emissive: '#FFF1A8', shadows: false }));
  }
  // Pennants on strings above the side stands.
  for (let k = 0; k < 10; k++) {
    add(prim(`Flag left ${k + 1}`, [-8.6, 4.2, -10 + k * 2], [0.06, 0.6, 0.5], RAINBOW[k % RAINBOW.length], { shape: 'cone', shadows: false }));
    add(prim(`Flag right ${k + 1}`, [8.6, 4.2, -10 + k * 2], [0.06, 0.6, 0.5], RAINBOW[(k + 3) % RAINBOW.length], { shape: 'cone', shadows: false }));
  }
  return out;
}

const PLAYER_LOOK = { preset: 'runner' as const, colors: { skin: '#C98A5E', shirt: '#22B8F0', pants: '#1B1F3A', hair: '#1E1410', accent: '#FFD23F' } };
const CPU_LOOK = { preset: 'robot' as const, colors: { skin: '#A6ACB8', shirt: '#FF4D6D', pants: '#3A3F55', hair: '#FFD23F', accent: '#FFFFFF' } };

function character(name: string, pos: Vec3, look: { preset: 'runner' | 'robot'; colors: { skin: string; shirt: string; pants: string; hair: string; accent: string } }): SceneObject {
  const c = newObject('character', name, pos);
  c.character = { preset: look.preset, colors: { ...look.colors }, height: 1.75, prop: 'racket' };
  c.behaviours = [newBehaviour('builtin', 'animator', 'Animator', { auto: true })];
  return c;
}

function stadiumScene(name: string): Scene {
  const s = newScene(name, '3d');
  s.look = 'sunny';
  s.lookOverrides = { sky: '#2F9BF0', horizon: '#86D3FF', sunIntensity: 2.1, exposure: 1.05, shadows: true, fog: false };
  s.objects = [];
  return s;
}

// ---------- the project ----------

export function dropShotProject(): Project {
  const p = newProject('Drop Shot', '3d');
  p.settings.ui = { theme: 'sport', primary: '#FF5A36', accent: '#FFCC00' }; // Sport HUD in hot orange with a yellow stripe.
  p.example = 'dropshot';
  p.scenes = [];
  const trophyArt = libraryArt(ART.trophy);
  p.assets = [trophyArt];
  p.variables = [
    newVariable('playerScore', 0), newVariable('cpuScore', 0), newVariable('rally', 0),
    newVariable('server', 'player'), newVariable('winner', ''), newVariable('phase', 'wait'),
    newVariable('shot', ''), newVariable('whiffed', false), newVariable('perfect', false), newVariable('late', false), newVariable('canHit', false), newVariable('cpuServe', 'long'),
    newVariable('longestRally', 0, true), newVariable('wins', 0, true), newVariable('matches', 0, true),
  ];

  const shotScript = newScript('Shot buttons', 'developer', SHOT_BUTTONS_SOURCE);
  shotScript.steps = [
    'The DROP and LONG buttons set "shot"; rules start a 0.35 s "swing" timer, after which an unplayed shot is a miss.',
    'Every frame: is the shuttle coming down on my half, within Reach of me, and not already missed? Then set "canHit" (the HUD shows NOW! while it is true) and light the ring.',
    'A marker on the floor shows where the shuttle will land.',
    'If a shot is armed while the shuttle is in reach, hit it away from the opponent: a drop to Drop depth or a clear to Long depth.',
    'Tapping within Perfect time of the shuttle being in reach is "Perfect!": no aiming error, and the opponent is likelier to miss.',
    'Tapping later than that is "Late!": a loose shot the opponent can smash. Tapping before it is in reach is a plain shot.',
  ];
  shotScript.settings = [
    { key: 'reach', label: 'Reach', value: 2.3, min: 1, max: 4, step: 0.1, unit: 'm' },
    { key: 'dropDepth', label: 'Drop depth past the net', value: 1.5, min: 0.6, max: 3, step: 0.1, unit: 'm' },
    { key: 'longDepth', label: 'Long depth past the net', value: 6, min: 4, max: 6.6, step: 0.1, unit: 'm' },
    { key: 'dropArc', label: 'Drop arc', value: 0.65, min: 0.3, max: 1.2, step: 0.05 },
    { key: 'longArc', label: 'Clear arc', value: 0.85, min: 0.3, max: 1.2, step: 0.05 },
    { key: 'perfectTime', label: 'Perfect time', value: 0.18, min: 0.05, max: 0.5, step: 0.01, unit: 's' },
  ];
  const mixScript = aiScript('Mix drops and clears', MIX_SHOTS_SOURCE, MIX_SHOTS_WORDS, [
    'When the shuttle is coming to its half, wait Reaction seconds, then run to where it will land.',
    'Within Reach: play a drop if the player is at the back, a clear if the player is at the net, otherwise either.',
    "If the shuttle lands right where it already stands (and the player’s shot was not perfect), it smashes: fast and flat to the back corner away from the player.",
    'The further it ran, and after a perfect shot from the player, the likelier it hits the net or out. Skill lowers errors.',
    'Every return adds 1 to the rally.',
  ], [
    { key: 'skill', label: 'Skill', value: 0.8, min: 0, max: 1, step: 0.05 },
    { key: 'reach', label: 'Reach', value: 1.7, min: 0.5, max: 3, step: 0.1, unit: 'm' },
    { key: 'reaction', label: 'Reaction', value: 0.3, min: 0, max: 1, step: 0.05, unit: 's' },
    { key: 'dropChance', label: 'Drops (otherwise)', value: 0.45, min: 0, max: 1, step: 0.05 },
  ]);
  p.scripts = [shotScript, mixScript];

  // ---- screens ----
  const tapShot = (shot: 'drop' | 'long') => [act('setVar', { name: 'shot', value: shot }), act('startTimer', { name: 'swing', seconds: 0.35 }), act('playSound', { preset: 'click', volume: 0.4 })];
  // Timing buttons: they fire the moment the finger goes down, not when it lifts. Each has its shot's colour.
  const hud = newScreen('Match HUD', 'hud');
  hud.elements = [
    { id: uid('e'), type: 'text', text: 'YOU {playerScore}', anchor: 'top', align: 'left', size: 'big', color: '#22B8F0' },
    { id: uid('e'), type: 'button', text: 'Pause', anchor: 'top', align: 'center', style: 'ghost', actions: [act('showScreen', { screen: 'Pause' })] },
    { id: uid('e'), type: 'text', text: 'rally {rally}', anchor: 'top', align: 'center', size: 'small' },
    { id: uid('e'), type: 'text', text: '{cpuScore} CPU', anchor: 'top', align: 'right', size: 'big', color: '#FF4D6D' },
    { id: uid('e'), type: 'text', text: 'first to 11', anchor: 'top', align: 'right', size: 'small' },
    { id: uid('e'), type: 'button', text: 'DROP', anchor: 'bottom', align: 'left', color: DROP_COLOR, fireOnPress: true, actions: tapShot('drop') },
    { id: uid('e'), type: 'text', text: 'NOW!', anchor: 'center', size: 'huge', color: '#3DFF8B', showWhen: { name: 'canHit', op: 'eq', value: true } },
    { id: uid('e'), type: 'button', text: 'LONG', anchor: 'bottom', align: 'right', color: LONG_COLOR, fireOnPress: true, actions: tapShot('long') },
  ];
  const pause = newScreen('Pause', 'overlay');
  pause.pausesGame = true;
  pause.elements = [
    { id: uid('e'), type: 'text', text: 'Paused', anchor: 'center', size: 'big' },
    { id: uid('e'), type: 'text', text: 'You {playerScore} · {cpuScore} CPU', anchor: 'center' },
    { id: uid('e'), type: 'button', text: 'Resume', anchor: 'center', actions: [act('hideScreen', { screen: 'Pause' })] },
    { id: uid('e'), type: 'button', text: 'Quit', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Menu' })] },
  ];
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    { id: uid('e'), type: 'text', text: 'DROP SHOT', anchor: 'top', size: 'huge', color: '#FFFFFF' },
    { id: uid('e'), type: 'text', text: 'Your player runs by themselves. You pick the shot.', anchor: 'top', size: 'small' },
    { id: uid('e'), type: 'text', text: 'DROP: soft, just over the net · LONG: high, to the back', anchor: 'bottom', size: 'small' },
    { id: uid('e'), type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Match' })] },
    { id: uid('e'), type: 'text', text: 'Wins {wins} of {matches} · longest rally {longestRally}', anchor: 'bottom', size: 'small', color: '#FFD23F' },
  ];
  const resultScreen = newScreen('Result screen', 'hud');
  resultScreen.elements = [
    { id: uid('e'), type: 'text', text: '{winner} won', anchor: 'top', size: 'huge' },
    { id: uid('e'), type: 'text', text: 'You {playerScore} · {cpuScore} CPU', anchor: 'top', size: 'big' },
    { id: uid('e'), type: 'text', text: 'Wins {wins} of {matches} · longest rally {longestRally}', anchor: 'top', size: 'small', color: '#FFD23F' },
    { id: uid('e'), type: 'button', text: 'Play again', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Match' })] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'bottom', style: 'ghost', actions: [act('goToScene', { scene: 'Menu' })] },
  ];
  p.screens = [hud, pause, menuScreen, resultScreen];

  // ---- the match ----
  const match = stadiumScene('Match');
  match.about = 'A badminton court in a colourful stadium. The player is at the near end (+z), the opponent at the far end (-z), the net at z = 0. The player runs by itself (Player assist); the DROP and LONG buttons pick the shot.';
  match.hud = [hud.id];
  const cam = camera([0, 5.6, 11.8], [-23, 0, 0], 58);
  cam.about = 'Fixed view from behind the player, looking down the court.';

  const player = character('Player', [0, 0, 4.6], PLAYER_LOOK);
  player.tags = ['player'];
  player.rotation = [0, 180, 0];
  player.about = 'You. Runs to the shuttle by itself; the buttons choose the shot.';
  player.behaviours = [
    newBehaviour('builtin', 'mover', 'Character mover', { run: 7, dash: 12, stayOnOwnHalf: true, side: 'player' }),
    newBehaviour('builtin', 'animator', 'Animator', {}),
    newBehaviour('builtin', 'playerAssist', 'Player assist', { ball: 'Shuttle', assist: 0.85 }),
    newBehaviour('script', shotScript.id, shotScript.name, { reach: 2.3, dropDepth: 1.5, longDepth: 6, dropArc: 0.65, longArc: 0.85, perfectTime: 0.18 }),
  ];
  const opponent = character('Opponent', [0, 0, -3.8], CPU_LOOK);
  opponent.tags = ['opponent'];
  opponent.about = 'The computer player at the far end. Mixes drops and clears.';
  opponent.behaviours = [
    newBehaviour('builtin', 'mover', 'Character mover', { run: 5, dash: 10, stayOnOwnHalf: true, side: 'opponent' }),
    newBehaviour('builtin', 'animator', 'Animator', {}),
    newBehaviour('script', mixScript.id, mixScript.name, { skill: 0.8, reach: 1.7, reaction: 0.3, dropChance: 0.45 }),
  ];

  const shuttle = newObject('primitive', 'Shuttle', [1.0, 0.09, 3.6]);
  shuttle.about = 'The shuttlecock. Light, with a lot of air drag.';
  shuttle.render = { primitive: 'cone', material: { color: '#FFFFFF', emissive: '#555555' }, castShadows: true, receiveShadows: false };
  shuttle.scale = [0.16, 0.18, 0.16];
  shuttle.physics = { body: 'dynamic', shape: 'sphere', radius: 0.09, mass: 0.05, bounce: 0.05, friction: 0.9, drag: 1.1, gravityScale: 1 };
  shuttle.behaviours = [
    newBehaviour('builtin', 'projectile', 'Projectile', { drag: 1.1, power: 1, arc: 0.6, cooldown: 0.4 }),
    newBehaviour('builtin', 'outOfBounds', 'Out of bounds', { belowY: -3, farther: 60, do: 'reset' }),
  ];
  const trail = newObject('effect', 'Shuttle trail', [0, 0, 0]);
  trail.parent = shuttle.id;
  trail.effect = { type: 'trail', color: '#FFFFFF', color2: '#7FDBFF', rate: 40, count: 20, size: 0.07, life: 0.45, speed: 0.2, autoplay: true };

  const ring = prim('Reach ring', [0, 0.03, 4.6], [1.6, 0.01, 1.6], '#FFFFFF', { shape: 'cylinder', opacity: 0.35, shadows: false, about: 'Under the player: turns green when the shuttle can be hit.' });
  ring.behaviours = [newBehaviour('builtin', 'follow', 'Follow', { target: 'Player', ox: 0, oy: 0.03, oz: 0, smooth: 0, lookAt: false })];
  const landing = prim('Landing spot', [0, 0.03, 3], [0.5, 0.01, 0.5], '#FFD23F', { shape: 'cylinder', opacity: 0.8, shadows: false, about: 'Shows where the shuttle will land on your half.' });
  landing.visible = false;

  const markers = [
    { name: 'Serve player', tag: 'serve-player', pos: [0.6, 0, 3.4] as Vec3 },
    { name: 'Serve opponent', tag: 'serve-opponent', pos: [-0.6, 0, -3.0] as Vec3 },
    { name: 'Serve opponent stand', tag: 'serve-opponent-stand', pos: [-0.6, 0, -3.4] as Vec3 },
    { name: 'Home player', tag: 'home-player', pos: [0, 0, 4.6] as Vec3 },
    { name: 'Home opponent', tag: 'home-opponent', pos: [0, 0, -3.8] as Vec3 },
    { name: 'Drop target', tag: 'drop-target', pos: [-1.2, 0, -1.6] as Vec3 },
    { name: 'Long target', tag: 'long-target', pos: [1.4, 0, -6.0] as Vec3 },
    { name: 'CPU short target', tag: 'cpu-short', pos: [0.9, 0, 2.3] as Vec3 },
    { name: 'CPU long target', tag: 'cpu-long', pos: [-1.1, 0, 5.8] as Vec3 },
    { name: 'Net top', tag: 'net-top', pos: [0, 2.4, 0] as Vec3 },
  ].map((m) => { const o = newObject('marker', m.name, m.pos); o.marker = { tag: m.tag, color: '#FF4D6D' }; return o; });

  match.objects = [cam, sun(), ...court(), ...stadium(true), player, opponent, shuttle, trail, ring, landing, ...markers];

  const pointFor = (who: 'you' | 'cpu', side: 'player' | 'opponent', inOut: 'in' | 'out', name: string): Rule => {
    const you = who === 'you';
    return rule(name, 'scoring', [when('lands', { target: 'Shuttle', side, in: inOut }), stillPlaying], [
      act('setVar', { name: 'phase', value: 'point' }), act('setVar', { name: 'shot', value: '' }), act('setVar', { name: 'whiffed', value: false }), act('setVar', { name: 'perfect', value: false }), act('setVar', { name: 'late', value: false }),
      act('maxVar', { name: 'longestRally', from: 'rally' }),
      act('addVar', { name: you ? 'playerScore' : 'cpuScore', value: 1 }),
      act('popText', { text: inOut === 'out' ? 'Out!' : you ? 'Point!' : 'Missed it', at: 'Shuttle', color: you ? '#3DFF8B' : '#FF6B6B', lift: 0.8 }),
      act('burst', { at: 'Shuttle', color: you ? '#22B8F0' : '#FF4D6D', color2: you ? '#FFD23F' : '#FFFFFF', count: you ? 50 : 20, speed: you ? 4.5 : 2.5, shape: you ? 'star' : 'dot' }),
      act('playSound', { preset: you ? 'point' : 'fail', volume: 0.7 }),
      ...(you ? [act('playSound', { preset: 'crowd', volume: 0.5 })] : [act('shake', { strength: 0.06, seconds: 0.2 })]),
      act('setVar', { name: 'server', value: you ? 'player' : 'opponent' }),
      act('setVar', { name: 'rally', value: 0 }),
      act('startTimer', { name: 'next', seconds: 1.6 }),
    ]);
  };

  match.rules = [
    rule('Start the match', 'scoring', [when('sceneStart')], [
      act('setVar', { name: 'playerScore', value: 0 }), act('setVar', { name: 'cpuScore', value: 0 }), act('setVar', { name: 'rally', value: 0 }),
      act('setVar', { name: 'winner', value: '' }), act('setVar', { name: 'server', value: 'player' }), act('setVar', { name: 'phase', value: 'wait' }),
      act('setVar', { name: 'shot', value: '' }), act('setVar', { name: 'whiffed', value: false }), act('setVar', { name: 'canHit', value: false }),
      act('playSound', { preset: 'whistle', volume: 0.6 }), act('playSound', { preset: 'crowd', volume: 0.4 }), act('startTimer', { name: 'next', seconds: 1.2 }),
    ]),
    rule('Your serve', 'serve', [when('timerDone', { name: 'next' }), when('varCompare', { name: 'server', op: 'eq', value: 'player' }), stillPlaying], [
      act('setVar', { name: 'shot', value: '' }), act('moveTo', { target: 'Player', to: 'home-player' }), act('teleport', { target: 'Shuttle', to: 'serve-player' }),
      act('setVar', { name: 'phase', value: 'serve' }), act('popText', { text: 'Your serve!', at: 'Player', color: '#FFD23F', lift: 2.3, size: 0.45 }),
    ], 'When it is my serve, my player goes home and the shuttle waits until I press a button.'),
    rule('Serve short', 'serve', [when('varCompare', { name: 'phase', op: 'eq', value: 'serve' }), when('varCompare', { name: 'shot', op: 'eq', value: 'drop' })], [
      act('serve', { target: 'Shuttle', from: 'serve-player', towards: 'drop-target', speed: 1.11 }), act('playAnim', { target: 'Player', clip: 'swing' }),
      act('setVar', { name: 'shot', value: '' }), act('setVar', { name: 'phase', value: 'rally' }), act('playSound', { preset: 'whoosh', volume: 0.5 }),
    ], 'DROP on my serve serves short, just over the net.'),
    rule('Serve long', 'serve', [when('varCompare', { name: 'phase', op: 'eq', value: 'serve' }), when('varCompare', { name: 'shot', op: 'eq', value: 'long' })], [
      act('serve', { target: 'Shuttle', from: 'serve-player', towards: 'long-target', speed: 1.11 }), act('playAnim', { target: 'Player', clip: 'smash' }),
      act('setVar', { name: 'shot', value: '' }), act('setVar', { name: 'phase', value: 'rally' }), act('playSound', { preset: 'whoosh', volume: 0.6 }),
    ], 'LONG on my serve serves high to the back.'),
    rule('CPU serve', 'serve', [when('timerDone', { name: 'next' }), when('varCompare', { name: 'server', op: 'eq', value: 'opponent' }), stillPlaying], [
      act('setVar', { name: 'shot', value: '' }), act('moveTo', { target: 'Player', to: 'home-player' }), act('teleport', { target: 'Shuttle', to: 'serve-opponent' }),
      act('setVar', { name: 'phase', value: 'cpu-serve' }), act('moveTo', { target: 'Opponent', to: 'serve-opponent-stand' }),
      act('pickVar', { name: 'cpuServe', values: 'short, short, long, long, long' }), act('startTimer', { name: 'serveDelay', seconds: 0.8 }),
    ], 'When it is their serve, the opponent walks to the serve spot and picks short (2 in 5) or long.'),
    rule('CPU serves short', 'serve', [when('timerDone', { name: 'serveDelay' }), when('varCompare', { name: 'phase', op: 'eq', value: 'cpu-serve' }), when('varCompare', { name: 'cpuServe', op: 'eq', value: 'short' })], [
      act('serve', { target: 'Shuttle', from: 'serve-opponent', towards: 'cpu-short', speed: 1.11 }), act('playAnim', { target: 'Opponent', clip: 'swing' }),
      act('setVar', { name: 'phase', value: 'rally' }), act('popText', { text: 'Short serve', at: 'Opponent', color: '#FF9F9F', size: 0.5, lift: 2.6 }),
    ], 'A short serve, just over the net.'),
    rule('CPU serves long', 'serve', [when('timerDone', { name: 'serveDelay' }), when('varCompare', { name: 'phase', op: 'eq', value: 'cpu-serve' }), when('varCompare', { name: 'cpuServe', op: 'eq', value: 'long' })], [
      act('serve', { target: 'Shuttle', from: 'serve-opponent', towards: 'cpu-long', speed: 1.11 }), act('playAnim', { target: 'Opponent', clip: 'swing' }),
      act('setVar', { name: 'phase', value: 'rally' }), act('popText', { text: 'Long serve', at: 'Opponent', color: '#FF9F9F', size: 0.5, lift: 2.6 }),
    ], 'A long serve, high to the back.'),
    rule('Swung too early', 'player', [when('timerDone', { name: 'swing' }), when('varCompare', { name: 'phase', op: 'eq', value: 'rally' }), when('varCompare', { name: 'shot', op: 'ne', value: '' })], [
      act('setVar', { name: 'shot', value: '' }), act('setVar', { name: 'whiffed', value: true }), act('playAnim', { target: 'Player', clip: 'swing' }),
      act('popText', { text: 'Too early!', at: 'Player', color: '#FF6B6B', lift: 2.2, size: 0.5 }), act('playSound', { preset: 'whoosh', volume: 0.3 }),
    ], 'If the shuttle did not come within reach while the shot was ready, the swing misses and the shuttle drops.'),
    rule('Tap between points', 'player', [when('timerDone', { name: 'swing' }), when('varCompare', { name: 'phase', op: 'ne', value: 'rally' })], [act('setVar', { name: 'shot', value: '' })]),
    pointFor('you', 'opponent', 'in', 'Point for you'),
    pointFor('cpu', 'player', 'in', 'Point for CPU'),
    pointFor('cpu', 'opponent', 'out', 'Out behind the opponent'),
    pointFor('you', 'player', 'out', 'Out behind you'),
    rule('Net', 'shuttle', [when('collide', { a: 'Shuttle', b: 'Net' })], [act('playSound', { preset: 'pop', volume: 0.5 }), act('popText', { text: 'Net!', at: 'net-top', color: '#FFD23F' })]),
    rule('Long rally', 'shuttle', [when('varCompare', { name: 'rally', op: 'gte', value: 8 })], [act('playSound', { preset: 'cheer', volume: 0.5 }), act('popText', { text: 'Great rally!', at: 'net-top', color: '#7FDBFF' })]),
    rule('Game point', 'scoring', [when('varCompare', { name: 'playerScore', op: 'eq', value: 10 })], [act('popText', { text: 'Game point!', at: 'net-top', color: '#22B8F0' }), act('playSound', { preset: 'whistle', volume: 0.5 })]),
    rule('CPU game point', 'scoring', [when('varCompare', { name: 'cpuScore', op: 'eq', value: 10 })], [act('popText', { text: 'Game point CPU', at: 'net-top', color: '#FF4D6D' }), act('playSound', { preset: 'whistle', volume: 0.5 })]),
    rule('You win', 'scoring', [when('varCompare', { name: 'playerScore', op: 'gte', value: 11 })], [
      act('setVar', { name: 'winner', value: 'You' }), act('setVar', { name: 'phase', value: 'over' }), act('addVar', { name: 'wins', value: 1 }), act('addVar', { name: 'matches', value: 1 }), act('save'),
      act('slowMotion', { factor: 0.35, seconds: 1.2 }), act('flash', { color: '#FFF6C9', seconds: 0.4 }),
      act('burst', { at: 'Player', color: '#22B8F0', color2: '#FFD23F', count: 90, speed: 5, shape: 'square', lift: 1.5 }),
      act('playAnim', { target: 'Player', clip: 'cheer', loop: true }), act('playAnim', { target: 'Opponent', clip: 'hit' }),
      act('playSound', { preset: 'cheer', volume: 0.9 }), act('startTimer', { name: 'end', seconds: 2.2 }),
    ]),
    rule('CPU wins', 'scoring', [when('varCompare', { name: 'cpuScore', op: 'gte', value: 11 })], [
      act('setVar', { name: 'winner', value: 'CPU' }), act('setVar', { name: 'phase', value: 'over' }), act('addVar', { name: 'matches', value: 1 }), act('save'),
      act('playAnim', { target: 'Opponent', clip: 'cheer', loop: true }), act('playAnim', { target: 'Player', clip: 'hit' }),
      act('playSound', { preset: 'over', volume: 0.7 }), act('startTimer', { name: 'end', seconds: 2 }),
    ]),
    rule('Match over', 'scoring', [when('timerDone', { name: 'end' }), when('varCompare', { name: 'feedMode', op: 'eq', value: '' })], [act('goToScene', { scene: 'Result' })]),
    // In a game feed (Swipe & Play) the match is the run: it ends with your points (the feed shows its own end card).
    rule('Match over in a feed', 'scoring', [when('timerDone', { name: 'end' }), when('varCompare', { name: 'feedMode', op: 'ne', value: '' })], [act('endRun', { score: 'playerScore' })]),
  ];

  // ---- menu: the stadium, your player warming up ----
  const menu = stadiumScene('Menu');
  menu.about = 'The title: the stadium with the player bouncing in front of the net.';
  menu.hud = [menuScreen.id];
  const hero = character('Hero', [0, 0, 2.4], PLAYER_LOOK);
  const rival = character('Rival', [0.6, 0, -2.6], CPU_LOOK);
  menu.objects = [camera([0, 2.6, 8.6], [-9, 0, 0], 52), sun(), ...court(), ...stadium(true), hero, rival];
  menu.rules = [rule('Warm up', 'scene', [when('sceneStart')], [act('playAnim', { target: 'Hero', clip: 'cheer', loop: true }), act('playAnim', { target: 'Rival', clip: 'wave', loop: true }), act('playSound', { preset: 'crowd', volume: 0.4 })])];

  // ---- result ----
  const result = stadiumScene('Result');
  result.about = 'After the match: the trophy when you win.';
  result.hud = [resultScreen.id];
  const resHero = character('Hero', [-0.5, 0, 2.6], PLAYER_LOOK);
  const pedestal = prim('Pedestal', [0.9, 0.4, 2.3], [0.8, 0.8, 0.8], '#7B61FF');
  const trophy = newObject('model', 'Trophy', [0.9, 1.25, 2.3]);
  trophy.scale = [0.9, 0.9, 0.9];
  trophy.render = { asset: trophyArt.id, material: {}, castShadows: true, receiveShadows: true };
  trophy.physics = defaultPhysics('none', 'box');
  trophy.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 45, axis: 'y' })];
  const confetti = newObject('marker', 'Confetti', [0, 3.4, 2.4]);
  confetti.marker = { tag: 'confetti', color: '#FFD23F' };
  result.objects = [camera([0, 2.0, 7.4], [-7, 0, 0], 50), sun(), ...court(), ...stadium(true), resHero, pedestal, trophy, confetti];
  result.rules = [
    rule('Winner cheers', 'scene', [when('sceneStart'), when('varCompare', { name: 'winner', op: 'eq', value: 'You' })], [act('playAnim', { target: 'Hero', clip: 'cheer', loop: true }), act('playSound', { preset: 'cheer', volume: 0.8 }), act('burst', { at: 'confetti', color: '#22B8F0', color2: '#FFD23F', count: 90, speed: 4, shape: 'square' })]),
    rule('Loser sits', 'scene', [when('sceneStart'), when('varCompare', { name: 'winner', op: 'eq', value: 'CPU' })], [act('playAnim', { target: 'Hero', clip: 'sit', loop: true }), act('hide', { target: 'Trophy' }), act('hide', { target: 'Pedestal' })]),
    rule('More confetti', 'scene', [when('every', { seconds: 1.3 }), when('varCompare', { name: 'winner', op: 'eq', value: 'You' })], [act('burst', { at: 'confetti', color: '#FF5FCB', color2: '#3DDC84', count: 40, speed: 3.5, shape: 'square' })]),
  ];

  p.scenes = [menu, match, result];
  p.start = menu.id;
  return p;
}
