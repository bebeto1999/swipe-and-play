/**
 * Midnight Parcel, shared parts: the neon palette, small object builders (quads, discs, balls,
 * pictures, animated pack sprites, world text), the night-city backdrop, and the frame scripts that
 * every chapter shares: the chapter director (instruction banner, clock, win / lose moment, stars,
 * saving, unlocking, story chaining), the story card, the chapter map, the title and the ending.
 *
 * Mini-game scripts talk to the director through variables only: "phase" is "intro" | "play" |
 * "done"; a mini-game sets "result" to 1..3 (a win with that many stars) or -1 (a loss, with "why"),
 * keeps "score" and "goal" (the HUD line under the clock) up to date, and for survival chapters
 * "liveStars" (the stars it would give if the clock ran out now).
 */
import { uid } from '../../core/ids';
import { newBehaviour, newObject } from '../../core/defaults';
import type { Action, Asset, Condition, PostSettings, Rule, SceneObject, SpriteClip, Vec3 } from '../../core/schema';
import { PACK_ANIMS, PACK_IMAGES, packAnimAsset, packImageAsset } from '../../library/pack';
import type { Project } from '../../core/schema';

export const rule = (name: string, group: string, when: Condition[], then: Action[], words?: string): Rule => ({ id: uid('r'), name, on: true, when, then, group, words });
export const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
export const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });

/** The neon night palette. */
export const C = {
  night: '#0B0820', ink: '#140C33', deep: '#1D1250', violet: '#5B2DD6',
  pink: '#FF3DA6', cyan: '#29E7FF', amber: '#FFC23D', lime: '#8CFF5A', orange: '#FF8A2A',
  red: '#FF4057', white: '#FFFFFF', cream: '#FFF3D6', blue: '#3D7BFF', purple: '#B04DFF', teal: '#1FC8B4',
};

export const CHAPTER_COUNT = 12;

/** Bloom, a soft vignette and a hint of colour fringing: the night-neon look of every scene. */
export const NEON_POST: PostSettings = {
  enabled: true, bloom: 0.85, bloomThreshold: 0.5, vignette: 0.42, saturation: 1.18, contrast: 1.08,
  brightness: 1.0, fringing: 0.08, sharpen: 0.12, tonemap: 'neutral',
};

// ---------- object builders ----------

export interface Opts { rot?: number; parent?: string | null; batch?: boolean; tags?: string[]; hidden?: boolean; about?: string; ignoreTaps?: boolean; behaviours?: SceneObject['behaviours'] }

function finish(o: SceneObject, x: Opts): SceneObject {
  if (x.rot) o.rotation = [0, 0, x.rot];
  if (x.parent !== undefined) o.parent = x.parent;
  if (x.tags) o.tags = x.tags;
  if (x.hidden) o.visible = false;
  if (x.about) o.about = x.about;
  if (x.ignoreTaps) o.ignoreTaps = true;
  if (x.behaviours) o.behaviours = x.behaviours;
  delete o.physics;
  return o;
}

/** A flat coloured rectangle. */
export function quad(name: string, pos: Vec3, w: number, h: number, color: string, x: Opts = {}): SceneObject {
  const o = newObject('sprite', name, pos);
  o.sprite = { color, width: w, height: h, ...(x.batch ? { batch: true } : {}) };
  return finish(o, x);
}

/** A flat unlit primitive: 'disc' (a cylinder facing the camera), 'ball' (a sphere) or 'box'. */
export function shape(name: string, kind: 'disc' | 'ball' | 'box', pos: Vec3, size: Vec3, color: string, x: Opts & { opacity?: number } = {}): SceneObject {
  const o = newObject('primitive', name, pos);
  o.render = {
    primitive: kind === 'disc' ? 'cylinder' : kind === 'ball' ? 'sphere' : 'box',
    material: { color, unlit: true, ...(x.opacity !== undefined ? { opacity: x.opacity } : {}) },
    castShadows: false, receiveShadows: false, ...(x.batch ? { batch: true } : {}),
  };
  o.scale = kind === 'disc' ? [size[0], 0.005, size[1]] : size;
  const out = finish(o, x);
  if (kind === 'disc') out.rotation = [90, 0, x.rot ?? 0];
  return out;
}
/** A flat circle of radius r. */
export const disc = (name: string, pos: Vec3, r: number, color: string, x: Opts & { opacity?: number } = {}) => shape(name, 'disc', pos, [r * 2, r * 2, 1], color, x);
/** An oval (a squashed disc) w wide and h tall. */
export const oval = (name: string, pos: Vec3, w: number, h: number, color: string, x: Opts & { opacity?: number } = {}) => shape(name, 'disc', pos, [w, h, 1], color, x);

export function group(name: string, pos: Vec3, x: Opts = {}): SceneObject {
  return finish(newObject('group', name, pos), x);
}

/** World text, white so setColor tints it to the exact colour. */
export function words(name: string, text: string, pos: Vec3, size: number, color = C.white, x: Opts = {}): SceneObject {
  const o = newObject('text', name, pos);
  o.text = { text, size, color, align: 'center' };
  return finish(o, x);
}

export function marker(name: string, tag: string, pos: Vec3): SceneObject {
  const o = newObject('marker', name, pos);
  o.marker = { tag, color: C.cyan };
  return o;
}

// ---------- the asset pack ----------

export interface Art { img(id: string): Asset; anim(id: string): Asset }

export function packArt(p: Project): Art {
  return {
    img(id) {
      const im = PACK_IMAGES.find((i) => i.id === id);
      if (!im) throw new Error(`No pack image ${id}`);
      const { asset, added } = packImageAsset(p.assets, im);
      if (added) p.assets.push(asset);
      return asset;
    },
    anim(id) {
      const an = PACK_ANIMS.find((a) => a.id === id);
      if (!an) throw new Error(`No pack animation ${id}`);
      const { asset, added } = packAnimAsset(p.assets, an);
      if (added) p.assets.push(asset);
      return asset;
    },
  };
}

/** A picture sprite `height` tall, keeping the picture's proportions. */
export function pic(name: string, asset: Asset, pos: Vec3, height: number, x: Opts = {}): SceneObject {
  const w = Number(asset.meta.width ?? 1), h = Number(asset.meta.height ?? 1);
  const o = newObject('sprite', name, pos);
  o.sprite = { asset: asset.id, color: '#FFFFFF', width: Math.round((w / h) * height * 100) / 100, height, ...(x.batch ? { batch: true } : {}) };
  return finish(o, x);
}

/** A picture stretched to w × h (backgrounds). */
export function picFill(name: string, asset: Asset, pos: Vec3, w: number, h: number, x: Opts = {}): SceneObject {
  const o = newObject('sprite', name, pos);
  o.sprite = { asset: asset.id, color: '#FFFFFF', width: w, height: h };
  return finish(o, x);
}

/** An animated pack sprite with named clips (the first one plays at start). */
export function animated(name: string, art: Art, clips: Array<[string, string]>, pos: Vec3, height: number, x: Opts = {}): SceneObject {
  const list: SpriteClip[] = clips.map(([clip, id]) => {
    const an = PACK_ANIMS.find((a) => a.id === id)!;
    return { name: clip, asset: art.anim(id).id, frames: an.frames, fps: an.fps, ...(an.loop ? {} : { loop: false }) };
  });
  const first = PACK_ANIMS.find((a) => a.id === clips[0][1])!;
  const o = newObject('sprite', name, pos);
  o.sprite = { asset: list[0].asset, color: '#FFFFFF', width: Math.round((first.frameWidth / first.frameHeight) * height * 100) / 100, height, frames: list[0].frames, fps: list[0].fps, clips: list };
  return finish(o, x);
}

/** Kiko the night courier: the pack's red-capped runner (idle · run · jump). */
export function kiko(name: string, art: Art, pos: Vec3, height: number, x: Opts = {}, first: 'run' | 'idle' | 'jump' = 'run'): SceneObject {
  const all: Array<[string, string]> = [['run', 'hero-run'], ['idle', 'hero-idle'], ['jump', 'hero-jump']];
  const clips = [...all.filter((c) => c[0] === first), ...all.filter((c) => c[0] !== first)];
  return animated(name, art, clips, pos, height, x);
}

/** The gift: a pink box with a gold ribbon and bow, as a group of quads. */
export function parcel(name: string, pos: Vec3, size: number, x: Opts = {}): SceneObject[] {
  const g = group(name, pos, { ...x, about: x.about ?? 'The birthday parcel Kiko is delivering.' });
  const s = size;
  return [
    g,
    quad(`${name} box`, [0, 0, 0], s, s * 0.82, C.pink, { parent: g.id }),
    quad(`${name} lid`, [0, s * 0.41, 0.005], s * 1.1, s * 0.2, '#FF6FBE', { parent: g.id }),
    quad(`${name} ribbon`, [0, 0.02, 0.01], s * 0.18, s * 0.98, C.amber, { parent: g.id }),
    quad(`${name} bow L`, [-s * 0.16, s * 0.56, 0.012], s * 0.3, s * 0.22, C.amber, { parent: g.id, rot: 25 }),
    quad(`${name} bow R`, [s * 0.16, s * 0.56, 0.012], s * 0.3, s * 0.22, C.amber, { parent: g.id, rot: -25 }),
  ];
}

/** Deterministic pseudo-random numbers for building scenery. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/**
 * The night-city skyline: dark towers with lit windows along a baseline, batched (a few draw calls).
 * `z` is the layer depth (further back = more negative).
 */
export function skyline(prefix: string, baseY: number, z: number, seed: number, opts: { from?: number; to?: number; tall?: number; tint?: string; windows?: number } = {}): SceneObject[] {
  const rnd = seeded(seed);
  const out: SceneObject[] = [];
  const from = opts.from ?? -5.2, to = opts.to ?? 5.2, tall = opts.tall ?? 4;
  const tints = [opts.tint ?? '#1A1145', '#211656', '#170F3B'];
  const lights = [C.amber, C.cyan, C.pink, '#FFE9A8'];
  let x = from, i = 0;
  while (x < to) {
    const w = 0.9 + rnd() * 1.3, h = tall * (0.35 + rnd() * 0.75);
    i++;
    out.push(quad(`${prefix} tower ${i}`, [x + w / 2, baseY + h / 2, z], w, h, tints[i % tints.length], { batch: true, ignoreTaps: true }));
    // A neon edge on the roof of some towers.
    if (rnd() < 0.5) out.push(quad(`${prefix} roof ${i}`, [x + w / 2, baseY + h + 0.03, z + 0.001], w, 0.06, lights[i % lights.length], { batch: true, ignoreTaps: true }));
    const cols = Math.max(1, Math.floor(w / 0.32)), rows = Math.floor(h / 0.42);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (rnd() > (opts.windows ?? 0.3)) continue;
      out.push(quad(`${prefix} window ${i}.${r}.${c}`, [x + 0.2 + c * 0.32 + (w - cols * 0.32) / 2, baseY + 0.3 + r * 0.42, z + 0.002], 0.14, 0.18, lights[Math.floor(rnd() * lights.length)], { batch: true, ignoreTaps: true }));
    }
    x += w + 0.05 + rnd() * 0.15;
  }
  return out;
}

/** Stars and a moon in the night sky. */
export function nightSky(prefix: string, seed: number, moon: Vec3 | null = [2.2, 5.6, -4.6]): SceneObject[] {
  const rnd = seeded(seed);
  const out: SceneObject[] = [];
  for (let i = 0; i < 40; i++) {
    const s = 0.04 + rnd() * 0.06;
    out.push(quad(`${prefix} star ${i + 1}`, [-5 + rnd() * 10, -2 + rnd() * 10.5, -4.8], s, s, rnd() < 0.3 ? C.cyan : '#FFFFFF', { rot: 45, batch: true, ignoreTaps: true }));
  }
  if (moon) {
    out.push(disc(`${prefix} moon glow`, [moon[0], moon[1], moon[2] - 0.05], 1.05, '#2C1F6E', { ignoreTaps: true }));
    out.push(disc(`${prefix} moon`, moon, 0.72, C.cream, { ignoreTaps: true }));
    out.push(disc(`${prefix} moon bite`, [moon[0] + 0.32, moon[1] + 0.2, moon[2] + 0.01], 0.6, '#2C1F6E', { ignoreTaps: true }));
  }
  return out;
}

// ---------- the shared script prelude for mini-games ----------

/** Helpers every mini-game script starts with (they only set variables the director reads). */
export const PRELUDE = `// --- shared with every chapter: talk to the Chapter director through variables ---
const playing = (game) => game.get("phase") === "play";
function win(game, stars) { if (playing(game)) game.set("result", Math.max(1, Math.min(3, Math.round(stars)))); }
function lose(game, why) { if (playing(game)) { game.set("why", why || "Try again!"); game.set("result", -1); } }
/** Stars for finishing early: lots of time left = 3. */
function timeStars(game) { const f = Number(game.get("timeLeft")) / Math.max(1, Number(game.get("timeMax"))); return f >= 0.4 ? 3 : f >= 0.15 ? 2 : 1; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// ---------------------------------------------------------------------------------
`;

// ---------- the chapter director ----------

export const DIRECTOR_SOURCE = `// Chapter director: the same frame around every mini-game. It shows the one-line instruction,
// runs the clock, and when the mini-game sets "result" (1-3 stars for a win, -1 for a loss) it plays
// the win or lose moment, saves stars and the best score, unlocks the next chapter and shows the
// Result screen. In story mode a win rolls on to the next story card by itself.
const STAR_LINES = ["☆ ☆ ☆", "★ ☆ ☆", "★ ★ ☆", "★ ★ ★"];
const LAST = ${CHAPTER_COUNT};

function showBanner(st, game, text, color, sub) {
  if (st.band) { st.band.show(); st.band.setColor(color); st.band.setScale(0.02, 1, 1); game.tween(st.band, { scale: [1, 1, 1] }, 0.25, { ease: "out" }); }
  if (st.head) { st.head.show(); st.head.setText(text); st.head.setScale(0.2); game.tween(st.head, { scale: 1 }, 0.45, { ease: "back" }); }
  if (st.sub) { if (sub) { st.sub.show(); st.sub.setText(sub); st.sub.setScale(0.2); game.tween(st.sub, { scale: 1 }, 0.4, { ease: "back" }); } else st.sub.hide(); }
}
function hideBanner(st, game) {
  for (const a of [st.band, st.head, st.sub]) if (a) game.tween(a, { scale: [0.02, 0.02, 1] }, 0.2, { ease: "in", then: () => a.hide() });
}

function finish(st, game, r) {
  st.over = true;
  game.set("phase", "done");
  const ch = st.chapter;
  const top = [0, 1.2, 2];
  if (r > 0) {
    const stars = Math.max(1, Math.min(3, r));
    const bonus = Math.ceil(st.left) * 10;
    const score = Math.round(Number(game.get("score") || 0)) + bonus;
    game.set("score", score);
    game.set("stars", stars);
    game.set("starText", STAR_LINES[stars]);
    if (stars > Number(game.get("s" + ch) || 0)) game.set("s" + ch, stars);
    if (score > Number(game.get("b" + ch) || 0)) { game.set("b" + ch, score); game.set("newBest", true); } else game.set("newBest", false);
    game.set("best", Number(game.get("b" + ch) || 0));
    if (Number(game.get("unlocked") || 1) < ch + 1) game.set("unlocked", Math.min(LAST, ch + 1));
    game.set("fails", 0);
    game.set("nav", ch >= LAST ? "finale" : "next");
    game.set("outcome", "win");
    game.set("autoNote", game.get("story") === true && ch < LAST ? "Story mode: next chapter in a moment…" : "");
    showBanner(st, game, stars === 3 ? "PERFECT!" : "CLEAR!", "#8CFF5A", "+" + bonus + " time bonus");
    game.sound("cheer", 0.7); game.sound("clear", 0.6);
    game.flash("#FFFFFF", 0.22); game.postPulse({ bloom: 1.3, saturation: 0.3 }, 0.8); game.vibrate(40);
    for (let k = 0; k < stars; k++) game.wait(0.35 + k * 0.22, () => {
      game.popText("★", [(k - 1) * 1.1, top[1] + 1.6, 2.2], { color: "#FFC23D", size: 1.2, rise: 0.4, life: 1.1 });
      game.sound("coin", 0.6); game.vibrate(15);
    });
    for (let k = 0; k < 5; k++) game.wait(k * 0.16, () => game.burst([game.random(-3, 3), game.random(-2, 4), 1.5], { color: game.pick(["#FF3DA6", "#29E7FF", "#FFC23D", "#8CFF5A"]), color2: "#FFFFFF", count: 30, speed: 5, shape: "star", life: 0.8 }));
    game.wait(1.5, () => { hideBanner(st, game); game.showScreen("Result"); });
    // Story mode: the chain rolls on by itself.
    if (game.get("story") === true && ch < LAST) game.wait(4.2, () => { game.set("chapter", ch + 1); game.goToScene("Story"); });
  } else {
    const fails = Number(game.get("fails") || 0) + 1;
    game.set("fails", fails);
    game.set("starText", STAR_LINES[0]);
    game.set("best", Number(game.get("b" + ch) || 0));
    // Stuck twice in a row: offer to skip ahead (and unlock the next chapter for the map).
    const skip = fails >= 2 && ch < LAST;
    if (skip && Number(game.get("unlocked") || 1) < ch + 1) game.set("unlocked", ch + 1);
    game.set("nav", skip ? "skip" : "");
    game.set("outcome", "lose");
    game.set("autoNote", "");
    showBanner(st, game, "OOPS!", "#FF3DA6", String(game.get("why") || ""));
    game.sound("fail", 0.8); game.shake(0.3, 0.4); game.vibrate(120);
    game.postPulse({ saturation: -0.6, fringing: 0.6 }, 0.7);
    game.wait(1.3, () => { hideBanner(st, game); game.showScreen("Result"); });
  }
}

behaviour("Chapter director", {
  settings: { chapter: 1, time: 20, survive: false, intro: "GO!", name: "Chapter", clock: "11:48 PM" },
  start(me, game) {
    this.over = false;
    this.left = this.time;
    this.lastSec = Math.ceil(this.time);
    this.band = game.find("Banner band");
    this.head = game.find("Banner");
    this.sub = game.find("Banner sub");
    game.set("chapter", this.chapter);
    game.set("chTitle", this.name);
    game.set("chClock", this.clock);
    game.set("phase", "intro"); game.set("result", 0); game.set("score", 0); game.set("why", "");
    game.set("outcome", ""); game.set("nav", ""); game.set("starText", ""); game.set("liveStars", 3); game.set("newBest", false);
    game.set("timeMax", this.time); game.set("timeLeft", this.time); game.set("secs", Math.ceil(this.time));
    showBanner(this, game, this.intro, "#5B2DD6", "");
    game.sound("whoosh", 0.6);
    game.wait(1.35, () => {
      if (this.over) return;
      hideBanner(this, game);
      game.set("phase", "play");
      game.popText("GO!", [0, 1, 2.2], { color: "#29E7FF", size: 1.3, life: 0.7 });
      game.sound("select", 0.8); game.vibrate(15);
    });
  },
  update(me, game, dt) {
    if (this.over) return;
    const r = Number(game.get("result") || 0);
    if (r !== 0) { finish(this, game, r); return; }
    if (game.get("phase") !== "play") return;
    this.left = Math.max(0, this.left - dt);
    game.set("timeLeft", Math.ceil(this.left * 10) / 10);
    const sec = Math.ceil(this.left);
    if (sec !== this.lastSec) {
      this.lastSec = sec;
      game.set("secs", sec);
      if (sec <= 3 && sec > 0) { game.sound("click", 0.9); game.popText(String(sec), [0, 4.6, 2.2], { color: "#FF4057", size: 0.9, life: 0.6 }); game.postPulse({ vignette: 0.25 }, 0.4); }
    }
    if (this.left <= 0) {
      if (this.survive) game.set("result", Math.max(1, Number(game.get("liveStars") || 1)));
      else { game.set("why", "Time's up!"); game.set("result", -1); }
    }
  },
});
`;

// ---------- the story card ----------

export interface Card { clock: string; title: string; text: string }

export const storySource = (cards: Card[]) => `// Story card: between chapters a short animated card tells what happens next (the clock ticks
// one minute closer to midnight), then a tap starts the chapter. Chapter scenes are named Ch1..Ch12.
const CARDS = ${JSON.stringify(cards, null, 1)};

behaviour("Story card", {
  settings: { minutesFrom: 48 },
  start(me, game) {
    const n = Math.max(1, Math.min(CARDS.length, Math.round(Number(game.get("chapter") || 1))));
    this.n = n; this.t = 0; this.ready = false;
    const c = CARDS[n - 1];
    game.set("cardClock", c.clock); game.set("cardTitle", c.title); game.set("cardText", c.text);
    game.set("cardHint", "");
    // The clock's minute hand ticks from the last minute to this one.
    this.minute = game.find("Minute hand");
    this.hour = game.find("Hour hand");
    const m0 = this.minutesFrom + n - 2, m1 = this.minutesFrom + n - 1;
    if (this.minute) { this.minute.setRotation(0, 0, -m0 * 6); game.wait(0.6, () => { game.tween(this.minute, { rotation: [0, 0, -m1 * 6] }, 0.35, { ease: "elastic" }); game.sound("click", 0.9); game.vibrate(10); }); }
    if (this.hour) this.hour.setRotation(0, 0, -(330 + m1 * 0.5));
    this.runner = game.find("Kiko");
    this.parcel = game.find("Card parcel");
    const card = game.find("Card");
    if (card) { card.setScale(0.6); game.tween(card, { scale: 1 }, 0.5, { ease: "back" }); }
    game.sound("whoosh", 0.5);
    game.wait(0.9, () => { this.ready = true; game.set("cardHint", "Tap to start"); });
  },
  update(me, game, dt) {
    this.t += dt;
    // Kiko runs along the rooftops, the skyline slides by.
    const sky = game.find("Card skyline");
    if (sky) sky.setPosition(-((this.t * 1.6) % 24), 0, 0);
    if (this.runner) this.runner.setPosition(-0.4 + Math.sin(this.t * 0.9) * 0.5, -2.55 + Math.abs(Math.sin(this.t * 7)) * 0.08, 0.5);
    if (this.parcel) this.parcel.setRotation(0, 0, Math.sin(this.t * 7) * 6);
  },
  on: {
    pointerDown(me, game) {
      if (!this.ready) return;
      this.ready = false;
      game.sound("select", 0.9); game.vibrate(15);
      game.flash("#FFFFFF", 0.15);
      game.goToScene("Ch" + this.n);
    },
  },
});
`;

// ---------- the chapter map ----------

export const MAP_SOURCE = `// Chapter map: twelve stops across the city. Stars under each cleared stop; locked stops wait
// for the one before (or a skip). Tap a stop to play it (from its story card).
const LAST = ${CHAPTER_COUNT};
const STARS = ["", "★", "★★", "★★★"];

behaviour("Chapter map", {
  settings: {},
  start(me, game) {
    this.t = 0;
    const unlocked = Math.max(1, Number(game.get("unlocked") || 1));
    let total = 0, next = 0;
    this.nodes = [];
    for (let i = 1; i <= LAST; i++) {
      const s = Number(game.get("s" + i) || 0);
      total += s;
      if (!next && s === 0 && i <= unlocked) next = i;
      const node = game.find("Stop " + i);
      if (!node) continue;
      const open = i <= unlocked;
      this.nodes.push({ i, node, open, x: node.x, y: node.y });
      const face = game.find("Stop " + i + " face");
      if (face) face.setColor(!open ? "#2A2154" : s === 3 ? "#FFC23D" : s > 0 ? "#29E7FF" : "#FF3DA6");
      const ring = game.find("Stop " + i + " ring");
      if (ring) ring.setColor(open ? "#FFFFFF" : "#4A3D80");
      const lock = game.find("Stop " + i + " lock");
      if (lock) { if (open) lock.hide(); else lock.show(); }
      const num = game.find("Stop " + i + " number");
      if (num) { if (open) num.show(); else num.hide(); }
      const st = game.find("Stop " + i + " stars");
      if (st) st.setText(STARS[s] || "");
      // Pop the stops in one after another.
      node.setScale(0.01);
      game.wait(0.04 * i, () => game.tween(node, { scale: 1 }, 0.35, { ease: "back" }));
    }
    game.set("totalStars", total);
    this.next = next || Math.min(unlocked, LAST);
    game.set("chapter", this.next);
    const here = this.nodes.find((n) => n.i === this.next);
    this.kiko = game.find("Map Kiko");
    if (here && this.kiko) this.kiko.setPosition(here.x, here.y + 0.95, 0.6);
  },
  update(me, game, dt) {
    this.t += dt;
    const here = this.nodes.find((n) => n.i === this.next);
    if (here && this.kiko) this.kiko.setPosition(here.x, here.y + 0.95 + Math.abs(Math.sin(this.t * 4)) * 0.18, 0.6);
    const glow = game.find("Stop glow");
    if (glow && here) { glow.setPosition(here.x, here.y, -0.05); const s = 1 + Math.sin(this.t * 5) * 0.12; glow.setScale(s * 1.5, 0.04, s * 1.5); }
  },
  on: {
    pointerDown(me, game, p) {
      if (!p.world) return;
      let best = null, bd = 0.85;
      for (const n of this.nodes) { const d = Math.hypot(n.x - p.world[0], n.y - p.world[1]); if (d < bd) { bd = d; best = n; } }
      if (!best) return;
      if (!best.open) {
        game.tween(best.node, { scale: 1.15 }, 0.08, { then: () => game.tween(best.node, { scale: 1 }, 0.25, { ease: "elastic" }) });
        game.popText("Clear stop " + (best.i - 1) + " first", [best.x, best.y + 1, 1], { color: "#FF3DA6", size: 0.45 });
        game.sound("fail", 0.4); game.vibrate(30);
        return;
      }
      game.set("chapter", best.i);
      game.set("story", false);
      game.burst([best.x, best.y, 1], { color: "#29E7FF", color2: "#FFFFFF", count: 24, speed: 3, shape: "star" });
      game.sound("select", 0.9); game.vibrate(15);
      game.tween(best.node, { scale: 1.3 }, 0.15, { ease: "out" });
      game.wait(0.18, () => game.goToScene("Story"));
    },
  },
});
`;

// ---------- title and ending ----------

export const TITLE_SOURCE = `// Title: Kiko runs over the rooftops under the moon; works out the total stars and which chapter
// "Play story" continues from (the first one without stars).
const LAST = ${CHAPTER_COUNT};
behaviour("Title show", {
  settings: {},
  start(me, game) {
    this.t = 0;
    let total = 0, next = 0;
    const unlocked = Math.max(1, Number(game.get("unlocked") || 1));
    for (let i = 1; i <= LAST; i++) { const s = Number(game.get("s" + i) || 0); total += s; if (!next && s === 0 && i <= unlocked) next = i; }
    game.set("totalStars", total);
    game.set("chapter", next || 1);
    game.set("story", true);
    this.kiko = game.find("Kiko");
    this.logo = game.find("Logo parcel");
    game.sound("pop", 0.4);
  },
  update(me, game, dt) {
    this.t += dt;
    const back = game.find("Title skyline");
    if (back) back.setPosition(-((this.t * 1.2) % 30), 0, 0);
    if (this.kiko) this.kiko.setPosition(Math.sin(this.t * 0.6) * 1.2, -3.15 + Math.abs(Math.sin(this.t * 7)) * 0.07, 0.5);
    if (this.logo) { this.logo.setRotation(0, 0, Math.sin(this.t * 2.2) * 8); this.logo.setPosition(0, 1.4 + Math.sin(this.t * 1.7) * 0.15, 0.4); }
    if (Math.floor(this.t / 1.1) !== Math.floor((this.t - dt) / 1.1)) game.burst([game.random(-3, 3), game.random(-1, 5), -1], { color: game.pick(["#FF3DA6", "#29E7FF", "#FFC23D"]), color2: "#FFFFFF", count: 18, speed: 2.5, shape: "star", life: 0.9 });
  },
});
`;

export const ENDING_SOURCE = `// Ending: midnight, the parcel is delivered. Fireworks over the city and the star total.
const LAST = ${CHAPTER_COUNT};
behaviour("Ending show", {
  settings: {},
  start(me, game) {
    this.t = 0; this.next = 0.3;
    let total = 0;
    for (let i = 1; i <= LAST; i++) total += Number(game.get("s" + i) || 0);
    game.set("totalStars", total);
    game.set("story", false);
    game.sound("cheer", 0.9); game.vibrate(60);
    const k = game.find("Kiko");
    if (k) k.play("jump", { loop: true });
  },
  update(me, game, dt) {
    this.t += dt;
    if (this.t >= this.next) {
      this.next = this.t + 0.45 + Math.random() * 0.4;
      const at = [game.random(-3, 3), game.random(1, 6), -1];
      game.burst(at, { color: game.pick(["#FF3DA6", "#29E7FF", "#FFC23D", "#8CFF5A", "#B04DFF"]), color2: "#FFFFFF", count: 46, speed: 4.5, shape: game.chance(0.5) ? "star" : "dot", life: 1.1, gravity: 1.5 });
      game.sound(game.chance(0.5) ? "pop" : "smash", 0.35);
    }
    const cake = game.find("Ending parcel");
    if (cake) cake.setRotation(0, 0, Math.sin(this.t * 3) * 5);
  },
});
`;

// ---------- a chapter ----------

/** One mini-game: its frame settings, story card, script and scene objects. */
export interface ChapterDef {
  n: number;
  /** Short name on the map, HUD and result ("Jar Jam"). */
  name: string;
  /** The clock on its story card ("11:48 PM"). */
  clock: string;
  /** The one-line instruction ("TAP THEM OUT!"). */
  intro: string;
  /** Seconds on the clock. */
  time: number;
  /** Survival chapter: lasting until the clock runs out is a win (stars from "liveStars"). */
  survive: boolean;
  /** The story card text. */
  card: string;
  /** The mechanic in a few words (for the scene's about and the test). */
  gesture: string;
  scriptName: string;
  /** The mini-game script, without the shared prelude. */
  source: string;
  steps: string[];
  /** Backdrop picture: the starry sky, the blue bokeh, or none (the scene builds its own). */
  bg: 'space' | 'blocks' | 'none';
  /** Scene objects; the one named "Game" gets the chapter's script. */
  build(art: Art): SceneObject[];
}
