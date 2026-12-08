/**
 * Character animation: channel → joint signs, the procedural rig keeping its rest pose and sides,
 * crossfades without jumps, the upper-body layer, one-shots returning to the loop, speed-matched
 * locomotion and the Animator's auto matching (walk / run / jump / fall / land / lean / fidget),
 * retargeting onto the library hero's skeleton, and every library clip on both rigs without NaN.
 * Runs on a headless PlayCanvas app (null graphics device).
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as pc from 'playcanvas';
import { mediaFile } from '@sap/mminer/test/helpers/paths';
import type { ObjectKind, SceneObject } from '@sap/mminer/core/schema';
import { Actor, type GameHooks } from '@sap/mminer/runtime/api';
import { buildObject, type AssetProvider, type BuildContext } from '@sap/mminer/runtime/world';
import { BUILTINS, builtinDefaults } from '@sap/mminer/runtime/builtins';
import { profileFor } from '@sap/mminer/runtime/quality';
import { buildCharacter, CHARACTER_CLIPS } from '@sap/mminer/runtime/characters';
import { CHANNELS, CHANNEL_RANGE, type AnimClip, type Channel, type Pose } from '@sap/mminer/runtime/anim/clip';
import { ANIM_LIBRARY } from '@sap/mminer/runtime/anim/library';
import { allClips, findClip, resolveClip, searchClips, styleClips } from '@sap/mminer/runtime/anim';
import { AnimPlayer, finalPose } from '@sap/mminer/runtime/anim/player';
import { jointRotations, qRotate, type Q, type V3 } from '@sap/mminer/runtime/anim/rigmath';
import { createRetargeter, findHumanoid } from '@sap/mminer/runtime/anim/retarget';
import { humanoidRig } from '@sap/mminer/runtime/anim/gltf-rig';
import { capabilitySheet } from '@/ai/capabilities';

// ---------- headless app ----------

function fakeCanvas(): HTMLCanvasElement {
  const ctx2d = { font: '', textBaseline: '', fillStyle: '', measureText: (t: string) => ({ width: t.length * 30 }), fillText() {}, clearRect() {} };
  return { width: 64, height: 64, style: {}, getContext: () => ctx2d, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ width: 64, height: 64, left: 0, top: 0 }) } as unknown as HTMLCanvasElement;
}
let app: pc.AppBase;
beforeAll(() => {
  (globalThis as unknown as { document: unknown }).document = { addEventListener() {}, removeEventListener() {}, hidden: false, createElement: () => fakeCanvas() };
  const canvas = fakeCanvas();
  app = new pc.AppBase(canvas);
  const opts = new pc.AppOptions();
  opts.graphicsDevice = new pc.NullGraphicsDevice(canvas);
  opts.componentSystems = [pc.RenderComponentSystem, pc.LightComponentSystem, pc.CameraComponentSystem, pc.AnimComponentSystem];
  app.init(opts);
});

const assets: AssetProvider = { get: () => undefined, url: async () => undefined, texture: async () => undefined, container: async () => undefined };
const ctx = (): BuildContext => ({ app, assets, mode: '3d', quality: profileFor('high'), editor: false });
let nextId = 0;
function obj(kind: ObjectKind, extra: Partial<SceneObject> = {}): SceneObject {
  return { id: `a${++nextId}`, name: `${kind}${nextId}`, kind, parent: null, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], visible: true, tags: [], behaviours: [], ...extra } as SceneObject;
}
const actors: Actor[] = [];
const hooks: GameHooks = { log: () => {}, destroyActor: (a) => { a.dead = true; a.built.dispose(); }, now: () => 0, find: (ref) => actors.find((a) => a.id === ref || a.name === ref) ?? null };
function character(extra: Partial<SceneObject> = {}): Actor {
  const b = buildObject(ctx(), obj('character', { character: { preset: 'striker', height: 1.75, colors: { skin: '#E8B894', shirt: '#F2B33D', pants: '#2F5AA8' }, prop: 'racket' }, ...extra }));
  app.root.addChild(b.entity);
  const a = new Actor(b, hooks);
  actors.push(a);
  return a;
}
afterEach(() => { for (const a of actors.splice(0)) if (!a.dead) a.built.dispose(); });

const near = (a: V3, b: V3, tol = 0.02) => a.every((v, i) => Math.abs(v - b[i]) < tol);
const DOWN: V3 = [0, -1, 0], UP: V3 = [0, 1, 0], FWD: V3 = [0, 0, 1];
const wpos = (e: pc.GraphNode) => { const p = e.getPosition(); return [p.x, p.y, p.z] as V3; };
const finiteQ = (q: pc.Quat) => [q.x, q.y, q.z, q.w].every(Number.isFinite) && Math.abs(Math.hypot(q.x, q.y, q.z, q.w) - 1) < 1e-3;

function clip(id: string, keys: Array<[number, Pose]>, extra: Partial<AnimClip> = {}): AnimClip {
  return { id, name: id, category: 'Moves', about: '', tags: [], duration: 1, loop: true, keys: keys.map(([t, pose]) => ({ t, pose })), ...extra };
}

// ---------- 1. channel → joint signs ----------

describe('channel mapping', () => {
  const j = (p: Pose) => jointRotations(p);
  it('arms: -180 up, -90 forward, out 90 to its own side, elbow folds forward', () => {
    expect(near(qRotate(j({ armL: -180 }).armL, DOWN), UP)).toBe(true);
    expect(near(qRotate(j({ armR: -90 }).armR, DOWN), FWD)).toBe(true);
    expect(near(qRotate(j({ armOutL: 90 }).armL, DOWN), [1, 0, 0])).toBe(true); // left arm to +x (its left)
    expect(near(qRotate(j({ armOutR: 90 }).armR, DOWN), [-1, 0, 0])).toBe(true);
    expect(qRotate(j({ elbowL: 90 }).elbowL, DOWN)[2]).toBeCloseTo(1, 3);
    expect(qRotate(j({ armL: 30 }).armL, DOWN)[2]).toBeLessThan(0); // + = behind
  });
  it('legs, knees and feet', () => {
    expect(near(qRotate(j({ legL: -90 }).legL, DOWN), FWD)).toBe(true);
    expect(qRotate(j({ kneeR: 90 }).kneeR, DOWN)[2]).toBeCloseTo(-1, 3);
    expect(qRotate(j({ legOutL: 30 }).legL, DOWN)[0]).toBeGreaterThan(0.4);
    expect(qRotate(j({ legOutR: 30 }).legR, DOWN)[0]).toBeLessThan(-0.4);
    expect(qRotate(j({ footL: 30 }).footL, FWD)[1]).toBeGreaterThan(0.4); // toes up
  });
  it('body: pitch forward, turn and roll to its left (+x), head nods down', () => {
    expect(qRotate(j({ torsoPitch: 30 }).torso, UP)[2]).toBeGreaterThan(0.4);
    expect(qRotate(j({ hipsPitch: -20 }).hips, UP)[2]).toBeLessThan(-0.3);
    expect(qRotate(j({ hipsTurn: 90 }).hips, FWD)[0]).toBeCloseTo(1, 3);
    expect(qRotate(j({ torsoTurn: 30 }).torso, FWD)[0]).toBeGreaterThan(0.4);
    expect(qRotate(j({ hipsRoll: 20 }).hips, UP)[0]).toBeGreaterThan(0.3);
    expect(qRotate(j({ torsoRoll: 20 }).torso, UP)[0]).toBeGreaterThan(0.3);
    expect(qRotate(j({ headPitch: 30 }).head, FWD)[1]).toBeLessThan(-0.4);
    expect(qRotate(j({ headTurn: 40 }).head, FWD)[0]).toBeGreaterThan(0.5);
    expect(j({ hipsY: 0.2, hipsX: -0.1 }).hipsOffset).toEqual([-0.1, 0.2]);
  });
});

// ---------- 2. the procedural rig ----------

describe('procedural characters', () => {
  it('keeps the old rest pose: arms 8° in, legs straight, hips at leg height', () => {
    const rig = buildCharacter({ preset: 'striker', height: 1.75, colors: { skin: '#E8B894', shirt: '#F2B33D', pants: '#2F5AA8' } });
    const old = (z: number) => new pc.Quat().setFromEulerAngles(0, 0, z);
    const L = rig.parts.shoulderL.getLocalRotation(), R = rig.parts.shoulderR.getLocalRotation();
    // Left arm (+x) was the old "shoulderR" with z -8; right arm (-x) the old "shoulderL" with z +8.
    expect(Math.abs(L.dot(old(-8)))).toBeCloseTo(1, 5);
    expect(Math.abs(R.dot(old(8)))).toBeCloseTo(1, 5);
    expect(rig.parts.shoulderL.getLocalPosition().x).toBeGreaterThan(0);
    expect(rig.parts.hipL.getLocalPosition().x).toBeGreaterThan(0);
    expect(rig.parts.hips.getLocalPosition().y).toBeCloseTo(0.74, 3);
    expect(rig.clips.slice(0, 11)).toEqual([...CHARACTER_CLIPS]);
    rig.destroy();
  });

  it('plays the 11 classic clips: wave raises the right hand, cheer both, sit lowers the hips', () => {
    const a = character();
    const rig = a.built.rig!;
    const head = () => wpos(rig.parts.head)[1];
    rig.play('wave');
    for (let i = 0; i < 36; i++) rig.update(1 / 60, 0);
    expect(wpos(rig.parts.handR)[1]).toBeGreaterThan(head());
    expect(wpos(rig.parts.handL)[1]).toBeLessThan(1.0);
    expect(wpos(rig.parts.handR)[0]).toBeLessThan(0); // right hand on -x
    expect(rig.parts.prop.parent).toBe(rig.parts.handR);
    rig.play('cheer');
    for (let i = 0; i < 30; i++) rig.update(1 / 60, 0);
    expect(wpos(rig.parts.handL)[1]).toBeGreaterThan(head());
    expect(wpos(rig.parts.handR)[1]).toBeGreaterThan(head());
    rig.play('sit');
    for (let i = 0; i < 30; i++) rig.update(1 / 60, 0);
    expect(rig.parts.hips.getLocalPosition().y).toBeLessThan(0.5);
    for (const name of CHARACTER_CLIPS) { rig.play(name); for (let i = 0; i < 20; i++) rig.update(1 / 30, 1); }
    expect(Object.values(rig.parts).every((p) => finiteQ(p.getLocalRotation()))).toBe(true);
  });

  it('plays library clips by id or plain words, and lists them in me.clips', () => {
    const a = character();
    expect(a.clips.length).toBeGreaterThan(CHARACTER_CLIPS.length);
    const lib = ANIM_LIBRARY.find((c) => !CHARACTER_CLIPS.includes(c.id as never))!;
    expect(a.clips).toContain(lib.id);
    a.play(lib.id, { loop: true });
    a.built.rig!.update(0.5, 0);
    expect(a.currentClip).toBe(lib.id);
    expect(resolveClip('jump')?.id).toBe('jump');
  });
});

// ---------- 3. the player ----------

const A = clip('arms-forward', [[0, { armL: -90, armR: -90 }], [1, { armL: -90, armR: -90 }]]);
const B = clip('arms-down', [[0, { armL: 0, armR: 0, legL: -20 }], [1, { armL: 0, armR: 0, legL: -20 }]]);
const WAVE = clip('wave-r', [[0, { armR: -160, armOutR: 20 }], [0.5, { armR: -160, armOutR: 50 }], [1, { armR: -160, armOutR: 20 }]]);
const SHOT = clip('shot', [[0, {}], [0.5, { torsoPitch: 30 }], [1, {}]], { loop: false, duration: 0.5 });
const STRIDE = clip('stride', [[0, { legL: 20, legR: -20 }], [0.5, { legL: -20, legR: 20 }], [1, { legL: 20, legR: -20 }]], { category: 'Walk', speed: 1.4, duration: 0.8 });
const FIX: Record<string, AnimClip> = Object.fromEntries([A, B, WAVE, SHOT, STRIDE].map((c) => [c.id, c]));
const resolve = (n: string) => FIX[n] ?? findClip(n);
const player = () => new AnimPlayer(resolve, { ...styleClips('normal'), walk: STRIDE });

function maxJump(p: AnimPlayer, frames: number, speed = 0) {
  let prev = finalPose(p.update(1 / 60, speed)), worst = 0;
  for (let i = 0; i < frames; i++) {
    const cur = finalPose(p.update(1 / 60, speed));
    for (const ch of CHANNELS) worst = Math.max(worst, Math.abs((cur[ch] ?? 0) - (prev[ch] ?? 0)) * (ch === 'hipsY' || ch === 'hipsX' ? 100 : 1));
    prev = cur;
  }
  return worst;
}

describe('clip player', () => {
  it('crossfades without jumps (and jumps with fade 0)', () => {
    const p = player();
    p.play('arms-forward', { fade: 0 });
    p.update(0.5, 0);
    p.play('arms-down', { fade: 0.25 });
    expect(maxJump(p, 40)).toBeLessThan(7); // 90° spread over 15 frames
    const q = player();
    q.play('arms-forward', { fade: 0 });
    const before = q.update(0.5, 0).pose.armL!;
    q.play('arms-down', { fade: 0 });
    expect(Math.abs(q.update(1 / 60, 0).pose.armL! - before)).toBeGreaterThan(80);
  });

  it('a one-shot plays, returns to the loop and reports its end', () => {
    const p = player();
    const ended: string[] = [];
    p.onEnd = (n) => ended.push(n);
    p.play('arms-forward', { fade: 0 });
    p.play('shot');
    expect(p.current).toBe('shot');
    // Short one-shots hand back to the loop a bit faster (a quarter of the clip): 90° over ~8 frames.
    expect(maxJump(p, 50)).toBeLessThan(13);
    expect(ended).toEqual(['shot']);
    expect(p.current).toBe('arms-forward');
    expect(p.update(0.5, 0).pose.armL).toBeCloseTo(-90, 3);
  });

  it('plays an upper-body layer over the base and fades it out again', () => {
    const p = player();
    p.play('arms-down', { fade: 0 });
    p.play('wave-r', { layer: 'upper', fade: 0.2 });
    for (let i = 0; i < 30; i++) p.update(1 / 60, 0);
    const out = p.update(1 / 60, 0).pose;
    expect(out.armR).toBeCloseTo(-160, 0);   // layer owns the right arm
    expect(out.legL).toBeCloseTo(-20, 3);    // base keeps the legs
    expect(out.armL).toBeCloseTo(0, 3);      // and the arm the layer does not use
    expect(p.layerClip).toBe('wave-r');
    p.stopLayer(0.2);
    expect(maxJump(p, 30)).toBeLessThan(15);
    expect(p.update(1 / 60, 0).pose.armR ?? 0).toBeCloseTo(0, 3);
    expect(p.layerClip).toBe('');
  });

  it('locomotion follows the speed: idle, walk, run, with steps matched to the clip speed', () => {
    const p = player();
    for (let i = 0; i < 30; i++) p.update(1 / 60, 0);
    expect(p.current).toBe('idle');
    for (let i = 0; i < 30; i++) p.update(1 / 60, 1.4);
    expect(p.current).toBe('walk');
    // At the clip's own speed one stride takes its duration (0.8 s): legL comes back to where it started.
    const start = p.update(1 / 60, 1.4).pose.legL!;
    for (let i = 0; i < 48; i++) p.update(1 / 60, 1.4);
    expect(p.update(0, 1.4).pose.legL!).toBeCloseTo(start, 0);
    for (let i = 0; i < 40; i++) p.update(1 / 60, 7);
    expect(p.current).toBe('run');
    expect(maxJump(p, 60, 7)).toBeLessThan(35); // a sprint's own knee speed, no jumps on top
    p.air = 'rise';
    for (let i = 0; i < 20; i++) p.update(1 / 60, 0);
    expect(p.current).toBe('jump');
    p.air = 'fall';
    for (let i = 0; i < 20; i++) p.update(1 / 60, 0);
    expect(p.current).toBe('fall');
  });

  it('the engine clips sample inside the channel ranges; every clip samples finite', () => {
    for (const c of allClips()) {
      const core = !ANIM_LIBRARY.includes(c);
      for (let k = 0; k <= 8; k++) {
        const pose = new AnimPlayer(resolve, styleClips()).update(0, 0) && (() => { const pl = new AnimPlayer(resolve, styleClips()); pl.play(c.id, { fade: 0 }); return pl.update((c.duration * k) / 8, 0).pose; })();
        for (const [ch, v] of Object.entries(pose) as Array<[Channel, number]>) {
          expect(Number.isFinite(v), `${c.id} ${ch}`).toBe(true);
          const [lo, hi] = CHANNEL_RANGE[ch];
          const slack = ch === 'hipsY' || ch === 'hipsX' ? 0.05 : 5;
          if (core) expect(v >= lo - slack && v <= hi + slack, `${c.id} ${ch}=${v}`).toBe(true);
        }
      }
    }
  });
});

// ---------- 4. the Animator's auto matching ----------

describe('Animator auto matching', () => {
  const game = { dt: 1 / 60, time: 0 } as never;
  function animated(settings: Record<string, unknown> = {}) {
    const a = character();
    const inst = BUILTINS.animator.create(a, { ...builtinDefaults('animator'), ...settings } as never, game);
    const step = (n: number, move: (i: number) => void = () => {}) => { for (let i = 0; i < n; i++) { move(i); inst.update?.(1 / 60); } };
    return { a, rig: a.built.rig!, step };
  }

  it('walks and runs from how fast the object really moves', () => {
    const { a, rig, step } = animated();
    step(10);
    expect(rig.current).toBe('idle');
    step(40, () => a.setPosition(a.position[0], 0, a.position[2] + 1.4 / 60));
    expect(rig.current).toBe('walk');
    step(40, () => a.setPosition(a.position[0], 0, a.position[2] + 6 / 60));
    expect(rig.current).toBe('run');
    step(40);
    expect(rig.current).toBe('idle');
  });

  it('rises, falls and squashes on landing; leans into a turn', () => {
    const { a, rig, step } = animated();
    step(5);
    let vy = 5, y = 0;
    const seen = new Set<string>();
    step(80, () => { vy -= 9.8 / 60; y = Math.max(0, y + vy / 60); a.setPosition(0, y, 0); seen.add(rig.current); });
    expect(seen.has('jump')).toBe(true);
    expect(seen.has('fall')).toBe(true);
    expect(rig.current).toBe('idle');
    // The landing squash dips the hips for a moment after touching down.
    const { a: b, rig: r2, step: s2 } = animated();
    s2(5);
    let v2 = 4, y2 = 0, landedAt = -1, minHips = 9;
    s2(90, (i) => { v2 -= 9.8 / 60; y2 = Math.max(0, y2 + v2 / 60); if (y2 === 0 && landedAt < 0 && i > 5) landedAt = i; b.setPosition(0, y2, 0); if (landedAt >= 0) minHips = Math.min(minHips, r2.parts.hips.getLocalPosition().y); });
    expect(minHips).toBeLessThan(0.7);
    // Turning left while running rolls the hips toward +x.
    const { a: c, rig: r3, step: s3 } = animated();
    let yaw = 0;
    s3(40, () => { yaw += 120 / 60; c.yaw = yaw; const f = [Math.sin(yaw * Math.PI / 180), 0, Math.cos(yaw * Math.PI / 180)]; const p = c.position; c.setPosition(p[0] + f[0] * 5 / 60, 0, p[2] + f[2] * 5 / 60); });
    const up = r3.parts.hips.getLocalRotation().transformVector(new pc.Vec3(0, 1, 0));
    expect(up.x).toBeGreaterThan(0.02);
  });

  it('plays an idle fidget after standing still, styles pick library clips, auto off stays put', () => {
    const { rig, step } = animated({ fidget: 1 });
    step(150);
    expect(rig.current).not.toBe('idle');
    const style = styleClips('zombie');
    if (ANIM_LIBRARY.some((c) => c.category === 'Walk' && (c.id.includes('zombie') || c.tags.includes('zombie')))) expect(style.walk.id).toMatch(/zombie/);
    const { a, rig: r2, step: s2 } = animated({ auto: false });
    s2(30, () => a.setPosition(0, 0, a.position[2] + 0.1));
    expect(r2.current).toBe('idle');
  });

  it('emits animationEnd when a one-shot finishes', () => {
    const { a, step } = animated();
    const ends: unknown[] = [];
    a.on('animationEnd', (c) => ends.push(c));
    step(2);
    a.play('wave');
    step(90);
    expect(ends).toContain('wave');
  });
});

// ---------- 5. retargeting onto the library hero ----------

function heroSkeleton(): pc.Entity {
  const glb = readFileSync(mediaFile('library/pack/hero-rigged.glb'));
  const len = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + len).toString('utf8')) as { nodes: Array<{ name?: string; children?: number[]; rotation?: number[]; translation?: number[]; scale?: number[] }>; scenes: Array<{ nodes: number[] }> };
  const ents = json.nodes.map((n) => {
    const e = new pc.Entity(n.name ?? 'node');
    if (n.translation) e.setLocalPosition(n.translation[0], n.translation[1], n.translation[2]);
    if (n.rotation) e.setLocalRotation(n.rotation[0], n.rotation[1], n.rotation[2], n.rotation[3]);
    if (n.scale) e.setLocalScale(n.scale[0], n.scale[1], n.scale[2]);
    return e;
  });
  json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => ents[i].addChild(ents[c])));
  const root = new pc.Entity('hero');
  for (const i of json.scenes[0].nodes) root.addChild(ents[i]);
  app.root.addChild(root);
  return root;
}

describe('retargeting onto the rigged hero', () => {
  it('finds the humanoid bones and puts the hero in the same pose as the procedural rig', () => {
    const root = heroSkeleton();
    const bones = findHumanoid(root)!;
    expect(bones).toBeTruthy();
    expect(bones.spine.map((b) => b.name).sort()).toEqual(['Spine', 'Spine01', 'Spine02']);
    expect(bones.spine[0].parent).toBe(bones.hips); // ordered from the hips up
    for (let i = 1; i < bones.spine.length; i++) expect(bones.spine[i].parent).toBe(bones.spine[i - 1]);
    expect(wpos(bones.armL!)[0]).toBeGreaterThan(0); // the hero's left arm is on +x, like the channels assume
    const rt = createRetargeter(root, bones);
    const ext = { hips: 0, torso: 0, head: 0, armL: 0, armR: 0, legL: 0, legR: 0, prop: 0 };
    const hand = (side: 'L' | 'R') => wpos(side === 'L' ? bones.foreArmL!.children[0] : bones.foreArmR!.children[0]);
    rt.apply({ pose: {}, add: {}, ext });
    const shoulderY = wpos(bones.armL!)[1];
    expect(hand('L')[1]).toBeLessThan(shoulderY - 0.2); // arms hang down at rest (the hero is 0.9 m tall)
    rt.apply({ pose: { armL: -180 }, add: {}, ext });
    expect(hand('L')[1]).toBeGreaterThan(wpos(bones.head!)[1]);
    rt.apply({ pose: { armR: -90 }, add: {}, ext });
    expect(hand('R')[2] - wpos(bones.armR!)[2]).toBeGreaterThan(0.25); // the whole arm (0.27 m) forward = +z
    rt.apply({ pose: { legL: -90, kneeL: 90 }, add: {}, ext });
    expect(wpos(bones.legL!)[2] - wpos(bones.upLegL!)[2]).toBeGreaterThan(0.15); // the thigh (0.2 m) forward
    const hipsY0 = wpos(bones.hips!)[1];
    rt.apply({ pose: { hipsY: -0.3 }, add: {}, ext });
    expect(wpos(bones.hips!)[1]).toBeLessThan(hipsY0 - 0.1);
    root.destroy();
  });

  it('plays every clip on the hero with finite rotations, alongside its own clips', () => {
    const root = heroSkeleton();
    const rig = humanoidRig(root, [])!;
    expect(rig).toBeTruthy();
    expect(rig.clips).toContain('wave');
    const nodes: pc.GraphNode[] = [];
    root.forEach((n) => { nodes.push(n); });
    for (const c of allClips()) {
      rig.play(c.id, { fade: 0.1 });
      for (let i = 0; i < 4; i++) rig.update(c.duration / 4, c.speed ?? 0);
      const bad = nodes.find((n) => !finiteQ(n.getLocalRotation()) || !Number.isFinite(n.getLocalPosition().x));
      expect(bad, `${c.id} broke ${bad?.name}`).toBeUndefined();
    }
    root.destroy();
  });
});

// ---------- 6. the library everywhere ----------

describe('the animation library', () => {
  it('every library clip plays on a procedural character without NaN', () => {
    const rig = buildCharacter({ preset: 'robot', height: 1.4, colors: { skin: '#A6ACB8', shirt: '#E05A5A', pants: '#5A6070' }, prop: 'sword' });
    for (const c of ANIM_LIBRARY) {
      rig.play(c.id, { fade: 0.1 });
      for (let i = 0; i < 4; i++) rig.update(c.duration / 4, c.speed ?? 0);
      const bad = Object.entries(rig.parts).find(([, p]) => !finiteQ(p.getLocalRotation()) || !Number.isFinite(p.getLocalPosition().y));
      expect(bad?.[0], c.id).toBeUndefined();
    }
    rig.destroy();
  });

  it('is searchable, and the AI sheet lists real clip ids by category', () => {
    expect(searchClips('wave').some((c) => c.id === 'wave')).toBe(true);
    expect(searchClips({ category: 'Idle' }).every((c) => c.category === 'Idle')).toBe(true);
    const sheet = capabilitySheet();
    expect(sheet).toContain('## Animation library');
    for (const c of ANIM_LIBRARY.slice(0, 20)) expect(sheet).toContain(c.id);
  });
});
