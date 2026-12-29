/**
 * The engine API that scripts (AI-written and developer-written), built-ins and rules share.
 * `me` is an Actor; `game` is the GameApi. Keep this small and sentence-like: the AI writes against it.
 */
import * as pc from 'playcanvas';
import type { BehaviourRef, Vec3 } from '../core/schema';
import { FLASHING, materialsChanged, OWN_MATERIALS, TINTED, type Built } from './world';
import type { Body } from './physics';
import type { SwipeEvent } from './input';
import { hexToColor } from './colors';
import { buildCharacter, PRESET_COLORS, PRESETS } from './characters';

const BASE_BLEND = new WeakMap<pc.Material, number>();

/** A light's settings as scripts and rules read and change them. */
export interface LightSettings { intensity?: number; color?: string; range?: number; angle?: number; on?: boolean }

/** Tinted copies shared by every batched object of the same base material and colour (crowds stay batched). */
const SHARED_TINTS = new WeakMap<pc.Material, Map<string, pc.StandardMaterial>>();
const TINT_BASE = new WeakMap<pc.Material, pc.Material>();
function sharedTint(m: pc.StandardMaterial, hex: string, c: pc.Color): pc.StandardMaterial {
  const base = (TINT_BASE.get(m) ?? m) as pc.StandardMaterial;
  let byHex = SHARED_TINTS.get(base);
  if (!byHex) { byHex = new Map(); SHARED_TINTS.set(base, byHex); }
  const key = hex.toUpperCase();
  let t = byHex.get(key);
  if (!t) {
    t = base.clone();
    if (!t.useLighting) t.emissive.set(c.r, c.g, c.b); else t.diffuse.set(c.r, c.g, c.b);
    TINTED.add(t);
    t.update();
    TINT_BASE.set(t, base);
    byHex.set(key, t);
  }
  return t;
}

interface FlashState {
  mats: Array<{ m: pc.StandardMaterial; emissive: pc.Color; silhouette: boolean }>;
  /** Batched objects get their shared material back when the flash ends, so they rejoin the batch. */
  restore?: Array<{ mi: pc.MeshInstance; mat: pc.Material }>;
  t: number;
  life: number;
  color: pc.Color;
}

export type PosLike = Vec3 | { position: Vec3 } | { x: number; y: number; z: number };

export function toVec3(p: PosLike): Vec3 {
  if (Array.isArray(p)) return [p[0], p[1], p[2]];
  if ('position' in p) return toVec3(p.position);
  return [p.x, p.y, p.z];
}

/**
 * Heading (degrees around world Y, 0 = facing +Z) of a world rotation: where its +Z axis points on the
 * ground plane. When the nose points straight up or down, the up axis tells which way it leans.
 */
export function headingOf(q: pc.Quat): number {
  const f = q.transformVector(new pc.Vec3(0, 0, 1));
  if (Math.hypot(f.x, f.z) > 1e-4) return Math.atan2(f.x, f.z) * 180 / Math.PI;
  const u = q.transformVector(new pc.Vec3(0, 1, 0));
  const s = f.y > 0 ? -1 : 1;
  return Math.hypot(u.x, u.z) > 1e-6 ? Math.atan2(s * u.x, s * u.z) * 180 / Math.PI : 0;
}

export interface BehaviourInstance {
  ref: BehaviourRef;
  name: string;
  kind: 'builtin' | 'script';
  settings: Record<string, number | string | boolean>;
  start?(): void;
  update?(dt: number): void;
  on?(event: string, ...args: unknown[]): void;
  destroy?(): void;
  /** Methods the behaviour contributes to the actor (e.g. runTo from the mover). */
  api?: Record<string, (...args: never[]) => unknown>;
  errors: number;
  enabled: boolean;
  /** Event names a script's `on` block handles (tap, tapAnywhere, collide...). */
  handles?: string[];
}

export interface GameHooks {
  log(kind: 'rule' | 'script' | 'error' | 'info' | 'test', text: string, object?: string): void;
  destroyActor(actor: Actor): void;
  now(): number;
  /** An actor by id or name (the running game has one; test harnesses may not). */
  find?(ref: string): Actor | null;
}

/** One object in the running scene. */
export class Actor {
  id: string;
  name: string;
  kind: string;
  tags: string[];
  built: Built;
  body: Body | null = null;
  behaviours: BehaviourInstance[] = [];
  home: Vec3;
  side: 'player' | 'opponent' | 'none' = 'none';
  speedScale = 1;
  dead = false;
  /** False while a model's file is still loading; the 'ready' event fires when it is in the scene. */
  ready = true;
  private handlers: Record<string, Array<(...args: unknown[]) => void>> = {};
  private live = false;
  private readySent = false;
  private pendingTint: string | null = null;
  private tintAfterFlash: string | null = null;
  private pendingMaterial: Parameters<Actor['setMaterial']>[0] | null = null;
  /** Shared material → this actor's own copy, so one clone serves every mesh that used it. */
  private ownMats = new Map<pc.Material, pc.StandardMaterial>();
  private flashState: FlashState | null = null;
  /** Dynamic methods contributed by built-ins (runTo, predictLanding, isOnSide ...). */
  [key: string]: unknown;

  constructor(built: Built, private hooks: GameHooks) {
    this.id = built.obj.id;
    this.name = built.obj.name;
    this.kind = built.obj.kind;
    this.tags = built.obj.tags ?? [];
    this.built = built;
    const p = built.entity.getPosition();
    this.home = [p.x, p.y, p.z];
    const t = (built.obj.tags ?? []).map((x) => x.toLowerCase());
    if (t.includes('player')) this.side = 'player';
    if (t.includes('opponent') || t.includes('cpu')) this.side = 'opponent';
    this.ready = built.ready !== false;
    built.onReady = () => this.markReady();
  }

  /** The game calls this once the actor's behaviours have started: 'ready' fires now or when the model arrives. */
  begin() {
    this.live = true;
    if (this.ready && !this.readySent) { this.readySent = true; this.emit('ready'); }
  }
  private markReady() {
    if (this.dead) return;
    this.ready = true;
    if (this.pendingTint) { const t = this.pendingTint; this.pendingTint = null; this.setColor(t); }
    if (this.pendingMaterial) { const m = this.pendingMaterial; this.pendingMaterial = null; this.setMaterial(m); }
    if (this.live && !this.readySent) { this.readySent = true; this.emit('ready'); }
  }

  get entity(): pc.Entity { return this.built.entity; }

  // ---- transform ----
  get position(): Vec3 { const p = this.built.entity.getPosition(); return [p.x, p.y, p.z]; }
  set position(v: Vec3) { this.setPosition(v[0], v[1], v[2]); }
  get x() { return this.position[0]; } get y() { return this.position[1]; } get z() { return this.position[2]; }
  setPosition(x: number, y: number, z: number) {
    this.built.entity.setPosition(x, y, z);
    if (this.body) {
      const o = this.built.collider.offset;
      // The collider offset turns with the object (rotated colliders), so place the body the same way.
      const r = this.built.entity.getRotation().transformVector(new pc.Vec3(o[0], o[1], o[2]));
      this.body.pos = [x + r.x, y + r.y, z + r.z];
    }
  }
  moveBy(dx: number, dy: number, dz: number) { const p = this.position; this.setPosition(p[0] + dx, p[1] + dy, p[2] + dz); }
  /** Position relative to the parent object (the same as position for an object with no parent). */
  get localPosition(): Vec3 { const p = this.built.entity.getLocalPosition(); return [p.x, p.y, p.z]; }
  setLocalPosition(x: number, y: number, z: number) {
    this.built.entity.setLocalPosition(x, y, z);
    if (this.body) { const p = this.built.entity.getPosition(); this.setPosition(p.x, p.y, p.z); }
  }
  /** Rotation relative to the parent object, Euler degrees. */
  get localRotation(): Vec3 { const e = this.built.entity.getLocalEulerAngles(); return [e.x, e.y, e.z]; }
  setLocalRotation(x: number, y: number, z: number) { this.built.entity.setLocalEulerAngles(x, y, z); }
  get rotation(): Vec3 { const e = this.built.entity.getEulerAngles(); return [e.x, e.y, e.z]; }
  setRotation(x: number, y: number, z: number) { this.built.entity.setEulerAngles(x, y, z); }
  /** Turns the object about its OWN axis ('x' | 'y' | 'z' or a direction [x,y,z] in its own space), in degrees. */
  rotateLocal(axis: 'x' | 'y' | 'z' | Vec3, degrees: number) {
    const a = axis === 'x' ? [1, 0, 0] : axis === 'y' ? [0, 1, 0] : axis === 'z' ? [0, 0, 1] : axis;
    const q = new pc.Quat().setFromAxisAngle(new pc.Vec3(a[0], a[1], a[2]).normalize(), degrees);
    this.built.entity.setLocalRotation(this.built.entity.getLocalRotation().clone().mul(q));
  }
  /** Turns the object about a WORLD axis through its centre, in degrees. */
  rotateWorld(axis: 'x' | 'y' | 'z' | Vec3, degrees: number) {
    const a = axis === 'x' ? [1, 0, 0] : axis === 'y' ? [0, 1, 0] : axis === 'z' ? [0, 0, 1] : axis;
    const q = new pc.Quat().setFromAxisAngle(new pc.Vec3(a[0], a[1], a[2]).normalize(), degrees);
    this.built.entity.setRotation(q.mul(this.built.entity.getRotation().clone()));
  }
  /** World rotation as a quaternion [x, y, z, w]; setQuaternion sets it (no Euler order to think about). */
  get quaternion(): [number, number, number, number] { const q = this.built.entity.getRotation(); return [q.x, q.y, q.z, q.w]; }
  setQuaternion(x: number, y: number, z: number, w: number) { this.built.entity.setRotation(new pc.Quat(x, y, z, w).normalize()); }
  /**
   * Heading in degrees around world Y, 0 = facing +Z, in (-180, 180]. Read from where the object's +Z
   * points (not from Euler angles, which flip x/z to 180 past ±90° and lock the heading at 89°).
   */
  get yaw() { return headingOf(this.built.entity.getRotation()); }
  /** Sets the heading; any tilt (pitch / roll relative to the heading) is kept. */
  set yaw(v: number) {
    if (!Number.isFinite(v)) return;
    const q = this.built.entity.getRotation();
    const old = headingOf(q);
    const rest = new pc.Quat().setFromAxisAngle(pc.Vec3.UP, -old).mul(q);
    this.built.entity.setRotation(new pc.Quat().setFromAxisAngle(pc.Vec3.UP, v).mul(rest).normalize());
  }
  get scale(): Vec3 { const s = this.built.entity.getLocalScale(); return [s.x, s.y, s.z]; }
  setScale(x: number, y = x, z = x) { this.built.entity.setLocalScale(x, y, z); }
  faceTowards(target: PosLike) {
    const t = toVec3(target), p = this.position;
    const dx = t[0] - p[0], dz = t[2] - p[2];
    if (Math.abs(dx) + Math.abs(dz) < 1e-4) return;
    // A camera looks along its -Z: aim the view at the point (with pitch), like a chase camera expects.
    if (this.kind === 'camera') { this.built.entity.lookAt(t[0], t[1], t[2]); return; }
    this.yaw = Math.atan2(dx, dz) * 180 / Math.PI;
  }
  /**
   * Where the object's front points (unit vector): its +Z axis, the same front that yaw, faceTowards,
   * carDrive and library models use (yaw 0 = facing +Z). A camera's front is where it looks (its -Z).
   */
  forward(): Vec3 {
    const f = this.built.entity.forward;
    return this.kind === 'camera' ? [f.x, f.y, f.z] : [-f.x, -f.y, -f.z];
  }
  distanceTo(target: PosLike): number {
    const t = toVec3(target), p = this.position;
    return Math.hypot(t[0] - p[0], t[1] - p[1], t[2] - p[2]);
  }
  flatDistanceTo(target: PosLike): number {
    const t = toVec3(target), p = this.position;
    return Math.hypot(t[0] - p[0], t[2] - p[2]);
  }

  // ---- physics ----
  get velocity(): Vec3 { return this.body ? [...this.body.vel] as Vec3 : [0, 0, 0]; }
  setVelocity(x: number, y: number, z: number) { if (this.body) this.body.vel = [x, y, z]; }
  push(x: number, y: number, z: number) { if (this.body) { this.body.vel[0] += x; this.body.vel[1] += y; this.body.vel[2] += z; } }
  get grounded() { return this.body?.grounded ?? true; }
  get speed() { const v = this.velocity; return Math.hypot(v[0], v[1], v[2]); }

  // ---- looks ----
  get visible() { return this.built.entity.enabled; }
  show() { this.built.entity.enabled = true; }
  hide() { this.built.entity.enabled = false; }
  /** This actor's own copy of a mesh's material (cloned once from a shared one, then changed in place). */
  private own(mi: pc.MeshInstance): pc.StandardMaterial {
    const m = mi.material as pc.StandardMaterial;
    if (OWN_MATERIALS.has(m)) return m;
    let c = this.ownMats.get(m);
    if (!c) { c = m.clone(); OWN_MATERIALS.add(c); if (TINTED.has(m)) TINTED.add(c); this.ownMats.set(m, c); }
    mi.material = c;
    return c;
  }
  /** Whether this object draws in a batch group (Batch with look-alikes). */
  private batched(): boolean {
    return (this.built.entity.findComponents('render') as pc.RenderComponent[]).some((r) => r.batchGroupId >= 0);
  }
  /** The meshes that make up this object's look: models and characters include every child mesh. */
  private looks(): readonly pc.MeshInstance[] {
    const v = this.built.visual ?? this.built.entity;
    // Models, characters and groups are made of child meshes: tint, flash and fade reach all of them.
    if (this.kind === 'model' || this.kind === 'character' || this.kind === 'group') {
      const out: pc.MeshInstance[] = [];
      for (const r of v.findComponents('render') as pc.RenderComponent[]) out.push(...r.meshInstances);
      return out;
    }
    return v.render?.meshInstances ?? [];
  }

  /**
   * Tints the object: plain shapes take the colour, images (sprites, world text) and models keep their
   * texture and are tinted by it. A model still loading is tinted when it arrives.
   */
  setColor(hex: string) {
    // A flash in progress keeps running; the new colour lands when it ends.
    if (this.flashState) { this.tintAfterFlash = hex; return; }
    const c = hexToColor(hex);
    if (this.kind === 'model' && !this.ready) this.pendingTint = hex;
    // Characters keep their outfit colours (setCharacter swaps outfits): only a mesh on the root is tinted.
    const meshes = this.kind === 'character' ? ((this.built.visual ?? this.built.entity).render?.meshInstances ?? []) : this.looks();
    if (!meshes.length) return;
    if (this.batched()) {
      // Batched crowds share one tinted copy per colour, so recolouring keeps them in the batch.
      for (const mi of meshes) {
        const cur = mi.material as pc.StandardMaterial;
        if (OWN_MATERIALS.has(cur)) { if (!cur.useLighting) cur.emissive.set(c.r, c.g, c.b); else cur.diffuse.set(c.r, c.g, c.b); TINTED.add(cur); cur.update(); }
        else mi.material = sharedTint(cur, hex, c);
      }
      materialsChanged(this.built.entity);
      return;
    }
    for (const mi of meshes) {
      const m = this.own(mi);
      // Unlit (sprites, text, flat shapes): the colour is the emissive, multiplied with any image.
      if (!m.useLighting) m.emissive.set(c.r, c.g, c.b); else m.diffuse.set(c.r, c.g, c.b);
      TINTED.add(m);
      m.update();
    }
    materialsChanged(this.built.entity);
  }

  /** Changes how shiny the surface is: gloss 0..1, metalness 0..1, glow colour and strength. Per object, like setColor. */
  setMaterial(opts: { gloss?: number; metalness?: number; glow?: string; glowStrength?: number; opacity?: number }) {
    // A model still loading gets the settings when it arrives (like setColor).
    if (this.kind === 'model' && !this.ready) { this.pendingMaterial = { ...(this.pendingMaterial ?? {}), ...opts }; return; }
    const meshes = this.looks();
    if (!meshes.length) return;
    const g = opts.glow ? hexToColor(opts.glow) : null;
    for (const mi of meshes) {
      const m = this.own(mi);
      if (opts.gloss !== undefined) m.gloss = Math.max(0, Math.min(1, opts.gloss));
      if (opts.metalness !== undefined) { m.useMetalness = true; m.metalness = Math.max(0, Math.min(1, opts.metalness)); }
      if (g) m.emissive.set(g.r, g.g, g.b);
      if (opts.glowStrength !== undefined) m.emissiveIntensity = Math.max(0, opts.glowStrength);
      m.update();
    }
    if (opts.opacity !== undefined) this.setOpacity(opts.opacity);
    materialsChanged(this.built.entity);
  }

  /** A quick hit flash: the object lights up in a colour and fades back (images flash as a solid silhouette). */
  flash(hex = '#FFFFFF', seconds = 0.12) {
    this.endFlash();
    const c = hexToColor(hex);
    const mats: FlashState['mats'] = [];
    const seen = new Set<pc.Material>();
    const restore = this.batched() ? this.looks().filter((mi) => !!mi.material && !OWN_MATERIALS.has(mi.material)).map((mi) => ({ mi, mat: mi.material as pc.Material })) : undefined;
    for (const mi of this.looks()) {
      const m = this.own(mi);
      if (seen.has(m)) continue;
      seen.add(m);
      const silhouette = !m.useLighting && !!m.emissiveMap;
      mats.push({ m, emissive: m.emissive.clone(), silhouette });
      if (silhouette) { FLASHING.add(m); m.emissiveMap = null; }
      m.emissive.set(c.r, c.g, c.b);
      m.update();
    }
    if (!mats.length) return;
    this.flashState = { mats, t: 0, life: Math.max(0.02, Number(seconds) || 0.12), color: c, restore };
    materialsChanged(this.built.entity);
  }
  get flashing() { return !!this.flashState; }
  /** Advanced by the game each frame while a flash runs. */
  stepFlash(dt: number) {
    const f = this.flashState;
    if (!f) return;
    f.t += dt;
    const k = f.t / f.life;
    if (k >= 1) { this.endFlash(); return; }
    // Lit surfaces fade back; silhouettes hold until the end (a crisp hit flash).
    for (const e of f.mats) {
      if (e.silhouette) continue;
      e.m.emissive.set(f.color.r + (e.emissive.r - f.color.r) * k, f.color.g + (e.emissive.g - f.color.g) * k, f.color.b + (e.emissive.b - f.color.b) * k);
      e.m.update();
    }
  }
  private endFlash() {
    const f = this.flashState;
    if (!f) return;
    this.flashState = null;
    for (const e of f.mats) {
      e.m.emissive.copy(e.emissive);
      if (e.silhouette) { FLASHING.delete(e.m); e.m.emissiveMap = e.m.opacityMap; }
      e.m.update();
    }
    if (f.restore) for (const r of f.restore) r.mi.material = r.mat;
    materialsChanged(this.built.entity);
    if (this.tintAfterFlash) { const t = this.tintAfterFlash; this.tintAfterFlash = null; this.setColor(t); }
  }

  // ---- text ----
  /** World text objects: what it says now (as written, {variable} placeholders unfilled). */
  get text(): string { return this.built.text ?? ''; }
  /** World text objects: shows new text; {score} style placeholders stay live. */
  setText(text: string | number) { this.built.setText?.(String(text ?? '')); }

  // ---- lights ----
  /** Light objects: { type, intensity, color, range, angle, on }; null for other objects. */
  get light(): (Required<LightSettings> & { type: string }) | null {
    const l = this.built.entity.light;
    if (!l) return null;
    return { type: String(l.type), intensity: l.intensity, color: l.color.toString(false), range: l.range, angle: l.outerConeAngle, on: l.enabled };
  }
  /** Changes a light while playing: me.setLight({ intensity: 2, color: "#FFAA66", range: 8 }). */
  setLight(opts: LightSettings) {
    const l = this.built.entity.light;
    if (!l || !opts) return;
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : undefined);
    const intensity = n(opts.intensity), range = n(opts.range), angle = n(opts.angle);
    if (intensity !== undefined) l.intensity = Math.max(0, intensity);
    if (typeof opts.color === 'string' && opts.color) l.color = hexToColor(opts.color);
    if (range !== undefined) l.range = Math.max(0.01, range);
    if (angle !== undefined) { const a = Math.max(1, Math.min(179, angle)); l.outerConeAngle = a; l.innerConeAngle = a * 0.7; }
    if (opts.on !== undefined) l.enabled = !!opts.on;
  }

  /** Fades the object: 1 is solid, 0 is invisible (it keeps playing and colliding). */
  setOpacity(alpha: number) {
    const a = Math.max(0, Math.min(1, alpha));
    this.opacityValue = a;
    for (const r of this.built.entity.findComponents('render') as pc.RenderComponent[]) {
      for (const mi of r.meshInstances) {
        const m = this.own(mi);
        if (!BASE_BLEND.has(m)) BASE_BLEND.set(m, m.blendType);
        m.opacity = a;
        m.blendType = a < 1 ? pc.BLEND_NORMAL : BASE_BLEND.get(m)!;
        m.update();
      }
    }
    materialsChanged(this.built.entity);
  }
  opacityValue = 1;
  get opacity() { return this.opacityValue; }

  // ---- animation ----
  /** Plays a clip: one of the 11 names, a library id ("shrug", "walk-zombie") or the model's own clip; opts { loop, speed, fade, layer: 'upper' }. */
  play(clip: string, opts?: { loop?: boolean; speed?: number; fade?: number; layer?: 'base' | 'upper' }) {
    this.built.rig?.play(clip, opts);
    this.emit('animation', clip);
  }
  /** Fades out a clip playing on the upper-body layer (me.play(id, { layer: 'upper' })). */
  stopLayer(fade?: number) { this.built.rig?.stopLayer?.(fade); }
  /** Swaps a character for another preset (striker, knight, runner, robot) with its outfit. */
  setCharacter(preset: string): boolean {
    const o = this.built.obj;
    const key = String(preset ?? '').toLowerCase() as keyof typeof PRESETS;
    if (!o.character || !(key in PRESETS)) return false;
    if (o.character.preset === key && this.built.rig) return true;
    const def = { ...o.character, preset: key, colors: { ...o.character.colors, ...PRESET_COLORS[key] } };
    const clip = this.built.rig?.current;
    this.built.rig?.destroy();
    const rig = buildCharacter(def);
    this.built.entity.addChild(rig.root);
    this.built.rig = rig;
    this.built.visual = rig.root;
    this.built.obj = { ...o, character: def };
    if (clip) rig.play(clip, { loop: clip === 'cheer' || clip === 'sit' });
    return true;
  }
  get currentClip() { return this.built.rig?.current ?? ''; }
  isPlaying(clip: string) { return this.currentClip === clip; }
  get clips(): readonly string[] { return this.built.rig?.clips ?? []; }

  // ---- parenting ----
  /** The object this one is attached to (moves with), or null. */
  get parent(): Actor | null {
    const id = this.built.obj.parent;
    return id ? this.hooks.find?.(id) ?? null : null;
  }
  /**
   * Attaches this object to another so it moves, turns and scales with it (null detaches it into the
   * scene). keepWorld keeps it where it is on screen; false keeps its numbers as offsets from the new parent.
   */
  attachTo(other: Actor | string | null, keepWorld = true): boolean {
    const target = typeof other === 'string' ? this.hooks.find?.(other) ?? null : other;
    if (target === this || (target && target.dead) || this.dead) return false;
    const e = this.built.entity;
    if (target) for (let n: pc.GraphNode | null = target.entity; n; n = n.parent) if (n === e) return false; // no loops
    const sceneRoot = e.root;
    const parent = target ? target.entity : sceneRoot;
    if (!parent || parent === e) return false;
    const pos = e.getPosition().clone(), rot = e.getRotation().clone();
    const ws = e.getWorldTransform().getScale(new pc.Vec3());
    if (e.parent) e.reparent(parent); else parent.addChild(e);
    if (keepWorld) {
      e.setPosition(pos); e.setRotation(rot);
      const ps = parent.getWorldTransform().getScale(new pc.Vec3());
      e.setLocalScale(ws.x / (ps.x || 1), ws.y / (ps.y || 1), ws.z / (ps.z || 1));
    }
    this.built.obj.parent = target ? target.id : null;
    if (this.body) { const p = e.getPosition(), o = this.built.collider.offset; this.body.pos = [p.x + o[0], p.y + o[1], p.z + o[2]]; }
    return true;
  }

  // ---- lifecycle & events ----
  hasTag(tag: string) { return this.tags.map((t) => t.toLowerCase()).includes(tag.toLowerCase()); }
  destroy() { if (!this.dead) this.hooks.destroyActor(this); }
  on(event: string, fn: (...args: unknown[]) => void) { (this.handlers[event] ??= []).push(fn); return () => { this.handlers[event] = (this.handlers[event] ?? []).filter((f) => f !== fn); }; }
  emit(event: string, ...args: unknown[]) {
    for (const fn of this.handlers[event] ?? []) { try { fn(...args); } catch (e) { this.hooks.log('error', `${this.name}: ${(e as Error).message}`, this.id); } }
    for (const b of this.behaviours) if (b.enabled && b.on) { try { b.on(event, ...args); } catch (e) { this.scriptError(b, e); } }
  }
  scriptError(b: BehaviourInstance, e: unknown) {
    b.errors++;
    this.hooks.log('error', `${this.name} · ${b.name}: ${(e as Error)?.message ?? String(e)}`, this.id);
    if (b.errors >= 3) { b.enabled = false; this.hooks.log('error', `${b.name} on ${this.name} was switched off after 3 errors`, this.id); }
  }
  getBehaviour(name: string): BehaviourInstance | undefined {
    return this.behaviours.find((b) => b.name === name || b.ref.ref === name || b.ref.id === name);
  }
  setting(behaviour: string, key: string): number | string | boolean | undefined {
    return this.getBehaviour(behaviour)?.settings[key];
  }
  toString() { return this.name; }
}

export interface InputState {
  swipe: SwipeEvent | null;
  tapped: Actor | null;
  pointer: { x: number; y: number; down: boolean; world?: Vec3 };
  keys: Set<string>;
}

/** Where built-ins find the beat of the music: `game.music` may be an object of the creator. */
export const BEAT = Symbol('beat');

/** The `game` object scripts receive. Actors are also reachable as game.<Name>. */
export interface GameApi {
  time: number;
  dt: number;
  gravity: number;
  floorY: number | null;
  input: InputState;
  actors: Actor[];
  camera: Actor | null;
  screen: { width: number; height: number };
  find(name: string): Actor | null;
  byTag(tag: string): Actor[];
  vars: Record<string, number | string | boolean>;
  get(name: string): number | string | boolean | undefined;
  set(name: string, value: number | string | boolean): void;
  add(name: string, delta: number): number;
  chance(p: number): boolean;
  random(a?: number, b?: number): number;
  pick<T>(list: T[]): T;
  goToScene(name: string): void;
  restartScene(): void;
  showScreen(name: string): void;
  hideScreen(name: string): void;
  sound(nameOrPreset: string, volume?: number): void;
  /** A pitched synth note: "C4" / "F#3" / MIDI number / Hz, seconds, { wave, volume, delay, slide } (notes.ts). */
  note(pitch: string | number, seconds?: number, opts?: import('./notes').NoteOptions): void;
  /** Wall-clock seconds (keeps going while the game is closed; clock.ts). */
  now(): number;
  /** Wall-clock seconds of the last save (0 = never saved). */
  readonly savedAt: number;
  /** Seconds between the last save and when the game was opened (offline progress; 0 the first time). */
  readonly secondsAway: number;
  /** Saves the saved variables (and the time) now. */
  save(): void;
  /**
   * The game feed around the game (Swipe & Play), when there is one: `game.feed.mode` is 'play' (a real
   * run: skip menus, chain levels), 'preview' (the silent self-playing demo) or null (not in a feed).
   * Report `game.feed.level(n)` when a level is done. A run ends by itself when the game goes to a results
   * scene (or shows a results screen) named in the feed settings; `game.feed.over()` ends it from a script
   * (either way the feed gets one `over` per run).
   */
  readonly feed: import('./feed').FeedApi;
  /**
   * The music of the game (music.ts): `game.music.beat` counts beats since the run began (3.5 is half way from beat 3 to
   * beat 4), also without a song (120 a minute) and with the sound off; `play(id)` changes to another of our songs,
   * `stop(seconds)` fades it out. An object of the creator called "music" takes this name (withActorLookup).
   */
  readonly music: import('./music').MusicApi;
  /** The beat for built-ins, whatever objects a scene has. */
  readonly [BEAT]?: import('./music').BeatClock;
  /** A table-physics world for round things on a plane: exact circle collisions, spin, cushions, pockets, slopes (discs.ts). */
  discs(opts?: import('./discs').DiscWorldOptions): import('./discs').DiscWorld;
  log(text: string): void;
  spawn(template: string, at?: PosLike): Actor | null;
  marker(tag: string): Vec3 | null;
  timer(name: string, seconds: number): void;
  wait(seconds: number, fn: () => void): void;
  slowMotion(factor: number, seconds?: number): void;
  vibrate(ms: number): void;
  toWorld(x: number, y: number, planeY?: number): Vec3 | null;
  toScreen(pos: PosLike): { x: number; y: number } | null;
  /** The top-most object under a screen point and where the ray hits it. */
  pickAt(x: number, y: number): { actor: Actor; point: Vec3 } | null;
  /** A screen point projected onto a plane given by a point and a normal. */
  toPlane(x: number, y: number, point: PosLike, normal: PosLike): Vec3 | null;
  /** Fits the camera so this many metres fill the screen across (at a distance for perspective cameras). */
  fitWidth(width: number, distance?: number): void;
  /** Shakes the camera: strength in metres, fades over the seconds. */
  shake(strength?: number, seconds?: number): void;
  /** Flashes the screen with a colour. */
  flash(color?: string, seconds?: number): void;
  /** Particle burst at a point: { color, color2, count, speed, size, life, shape: 'dot' | 'square' | 'star', gravity }. */
  burst(at: PosLike, opts?: import('./fx').BurstOptions): void;
  /** Floating text that pops up and fades: { color, size, rise, life }. */
  popText(text: string | number, at: PosLike, opts?: import('./fx').PopTextOptions): void;
  /** Animates position / scale / rotation / yaw of an actor; opts { ease: 'out' | 'in' | 'inOut' | 'back' | 'elastic' | 'linear', then }. */
  tween(target: Actor, to: { position?: Vec3; scale?: number | Vec3; rotation?: Vec3; yaw?: number }, seconds?: number, opts?: { ease?: import('./fx').Ease; then?: () => void }): void;
  swipeToWorld(swipe: SwipeEvent, upRatio?: number): Vec3;
  /** Searches the animation library: words ("happy walk") or { category, tag, text, loop }; returns { id, name, category, tags, about, loop, duration }. */
  animations(filter?: string | { category?: string; tag?: string; text?: string; loop?: boolean }): import('./anim/registry').ClipInfo[];
  /** A stable 2D pile of circles in a box (drop-and-merge games): step it each frame and copy positions to actors (circle-pile.ts). */
  circlePile(opts: import('./circle-pile').PileOptions): import('./circle-pile').CirclePile;
  /** A virtual joystick, made with opts the first time (src/runtime/touch-controls.ts): { x, y (up), power, angle, held, tapped }. */
  joystick(name?: string, opts?: import('./touch-controls').StickOptions): import('./touch-controls').StickState;
  /** A drag-to-look area: { dx, dy } pixels moved this frame, held, tapped. */
  lookPad(name?: string, opts?: import('./touch-controls').PadOptions): import('./touch-controls').PadState;
  /** A round on-screen button: { held, pressed, released }. */
  touchButton(name: string, opts?: import('./touch-controls').ButtonOptions): import('./touch-controls').ButtonState;
  /** Shows (true) or hides (false) every touch control. */
  showControls(on?: boolean): void;
  /** Any actor by its name, e.g. game.Shuttle. */
  [actorName: string]: unknown;
}

/** Wraps a plain game object so `game.Shuttle` resolves actors by name. */
export function withActorLookup(game: GameApi): GameApi {
  return new Proxy(game, {
    get(target, prop, receiver) {
      // Scripts older than game.music may have an object of exactly that name: theirs stays theirs.
      const own = prop === 'music' && target.actors.find((a) => a.name === prop);
      if (own) return own;
      if (typeof prop === 'symbol' || prop in target) return Reflect.get(target, prop, receiver);
      const a = target.find(prop);
      return a ?? undefined;
    },
    has(target, prop) {
      if (typeof prop === 'symbol') return prop in target;
      return prop in target || !!target.find(prop);
    },
  });
}
