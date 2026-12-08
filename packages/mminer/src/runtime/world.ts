/**
 * Builds PlayCanvas entities from project objects. Shared by the editor viewport and the runtime.
 */
import * as pc from 'playcanvas';
import type { Asset, ColliderShape, MaterialDef, Mode, SceneObject, Vec3 } from '../core/schema';
import { hexToColor } from './colors';
import { buildCharacter, type CharacterRig } from './characters';
import { humanoidRig, type GltfClip } from './anim/gltf-rig';
import type { QualityProfile } from './quality';
import { shaderMaterial } from './shaders';

export interface AssetProvider {
  get(id: string): Asset | undefined;
  /** A URL the engine can load (blob:, data:, or http). */
  url(id: string): Promise<string | undefined>;
  texture(id: string): Promise<pc.Texture | undefined>;
  container(id: string): Promise<pc.Asset | undefined>;
}

export interface BuildContext {
  app: pc.AppBase;
  assets: AssetProvider;
  mode: Mode;
  quality: QualityProfile;
  /** In the editor, markers, lights and cameras get visible gizmo meshes and sounds get an icon. */
  editor: boolean;
  /** Replaces {variable} with its value (the running game): world text with placeholders stays live. */
  fillText?: (text: string) => string;
}

export interface ColliderSpec { shape: ColliderShape; half: Vec3; radius: number; height: number; offset: Vec3; }

export interface Built {
  obj: SceneObject;
  entity: pc.Entity;
  rig?: CharacterRig;
  /** The entity holding the model mesh (so selection highlights work). */
  visual?: pc.Entity;
  collider: ColliderSpec;
  /** Called by the runtime each frame (sprite animation, text binding, model swap). */
  tick?: (dt: number) => void;
  /** False while a model's glTF is still loading; true once its meshes are in the scene (other kinds: at once). */
  ready?: boolean;
  /** Called once when a model becomes ready (the runtime's actor listens). */
  onReady?: () => void;
  /** Called when the collider changed after building (a model fitted to its real mesh): the physics body follows. */
  onCollider?: () => void;
  /** Text objects: changes the shown text (may hold {variable} placeholders); redraws only when the string changes. */
  setText?: (text: string) => void;
  /** Text objects: the text as written (placeholders not filled). */
  text?: string;
  dispose(): void;
}

export const TEXTURE_CACHE = new WeakMap<pc.AppBase, Map<string, pc.Texture>>();

/** Materials an actor made its own (cloned from a shared one): recolouring changes them in place. */
export const OWN_MATERIALS = new WeakSet<pc.Material>();
/** Materials tinted by setColor: texture loads and sprite clip frames keep the tint. */
export const TINTED = new WeakSet<pc.Material>();
/** Materials showing a hit flash as a silhouette: clip frames leave the colour map off until it ends. */
export const FLASHING = new WeakSet<pc.Material>();

const SHARED_MATERIALS = new WeakMap<pc.AppBase, Map<string, pc.StandardMaterial>>();

/**
 * One material per distinct look: primitives (and plain image sprites) with identical settings share
 * it, so a crowd costs one material and can be batched. Recolouring clones it first (OWN_MATERIALS).
 */
export function sharedMaterial(app: pc.AppBase, key: string, make: () => pc.StandardMaterial): pc.StandardMaterial {
  let cache = SHARED_MATERIALS.get(app);
  if (!cache) { cache = new Map(); SHARED_MATERIALS.set(app, cache); }
  let m = cache.get(key);
  if (!m) { m = make(); cache.set(key, m); }
  return m;
}

/** Number of distinct shared materials made for this app (for tests and the draw-call check). */
export function sharedMaterialCount(app: pc.AppBase): number { return SHARED_MATERIALS.get(app)?.size ?? 0; }

function materialKey(def?: MaterialDef): string {
  const d = def ?? {};
  return JSON.stringify(['std', d.color ?? '', d.emissive ?? '', d.metalness ?? 0, d.gloss ?? 0.4, d.opacity ?? 1, !!d.unlit, d.texture ?? '']);
}

const BATCH_GROUPS = new WeakMap<pc.AppBase, number>();

/** The dynamic batch group "Batch" objects join: many identical small objects draw in a few calls. */
export function batchGroupFor(app: pc.AppBase): number {
  let id = BATCH_GROUPS.get(app);
  if (id === undefined) {
    const batcher = (app as unknown as { batcher?: pc.BatchManager | null }).batcher;
    if (!batcher) return -1;
    id = batcher.addGroup('mm-batch', true, 2000).id;
    BATCH_GROUPS.set(app, id);
  }
  return id;
}

/** Call after changing a material of a batched object: its batch is rebuilt with the new look. */
export function materialsChanged(entity: pc.Entity): void {
  for (const r of entity.findComponents('render') as pc.RenderComponent[]) {
    if (r.batchGroupId >= 0) (r.system as unknown as { app: pc.AppBase }).app.batcher?.markGroupDirty(r.batchGroupId);
  }
}

/** Puts a sprite's image on its material: the colour map (unlit) or the diffuse map (lit by scene lights). */
function setSpriteMap(m: pc.StandardMaterial, t: pc.Texture) {
  if (m.useLighting) m.diffuseMap = t;
  else if (!FLASHING.has(m)) m.emissiveMap = t;
  m.opacityMap = t;
  if (!TINTED.has(m)) { if (m.useLighting) m.diffuse.set(1, 1, 1); else m.emissive.set(1, 1, 1); }
}

function setSpriteTiling(m: pc.StandardMaterial, n: number, f: number) {
  m.emissiveMapTiling.set(1 / n, 1); m.opacityMapTiling.set(1 / n, 1); m.diffuseMapTiling.set(1 / n, 1);
  m.emissiveMapOffset.set(f / n, 0); m.opacityMapOffset.set(f / n, 0); m.diffuseMapOffset.set(f / n, 0);
}

export function applyTransform(e: pc.Entity, o: SceneObject) {
  e.setLocalPosition(o.position[0], o.position[1], o.position[2]);
  e.setLocalEulerAngles(o.rotation[0], o.rotation[1], o.rotation[2]);
  e.setLocalScale(o.scale[0], o.scale[1], o.scale[2]);
}

export function standardMaterial(def?: MaterialDef): pc.StandardMaterial {
  const m = new pc.StandardMaterial();
  const d = (def ?? {}) as { color?: string; emissive?: string; metalness?: number; gloss?: number; opacity?: number; unlit?: boolean };
  const c = hexToColor(d.color ?? '#B8BEC9');
  m.diffuse.set(c.r, c.g, c.b);
  if (d.emissive) { const e = hexToColor(d.emissive); m.emissive.set(e.r, e.g, e.b); }
  m.useMetalness = true;
  m.metalness = d.metalness ?? 0;
  m.gloss = d.gloss ?? 0.4;
  if (d.opacity !== undefined && d.opacity < 1) { m.opacity = d.opacity; m.blendType = pc.BLEND_NORMAL; }
  if (d.unlit) { m.useLighting = false; m.emissive.copy(m.diffuse); m.diffuse.set(0, 0, 0); }
  m.update();
  return m;
}

/** Collider from the object's physics block or its visual shape. */
export function colliderFor(o: SceneObject): ColliderSpec {
  const s = o.scale;
  const p = o.physics;
  const shape: ColliderShape = p?.shape ?? (o.character ? 'capsule' : o.render?.primitive === 'sphere' ? 'sphere' : 'box');
  let half: Vec3 = [Math.abs(s[0]) / 2, Math.abs(s[1]) / 2, Math.abs(s[2]) / 2];
  let radius = Math.max(half[0], half[2]);
  let height = Math.abs(s[1]);
  let offset: Vec3 = [0, 0, 0];
  if (o.render?.primitive === 'plane') half = [half[0], 0.02, half[2]];
  if (o.render?.primitive === 'capsule') { radius = half[0] * 0.5; height = Math.abs(s[1]) * 2; }
  if (o.render?.primitive === 'sphere') radius = half[0];
  if (o.sprite) { half = [o.sprite.width * half[0], o.sprite.height * half[1], 0.1]; radius = Math.min(half[0], half[1]); }
  if (o.character) {
    const h = o.character.height || 1.75;
    radius = 0.2 * (h / 1.75);
    height = h;
    half = [radius, h / 2, radius];
    offset = [0, h / 2, 0]; // character root is at the feet
  }
  if (o.render?.asset && !p?.size) { half = [half[0] * 0.5, half[1] * 0.5, half[2] * 0.5]; offset = [0, half[1], 0]; }
  if (p?.size) half = [p.size[0], p.size[1], p.size[2]];
  if (p?.radius) radius = p.radius;
  if (p?.offset) offset = [p.offset[0], p.offset[1], p.offset[2]];
  return { shape, half, radius, height, offset };
}

function textTexture(app: pc.AppBase, text: string, color: string, size: number): { tex: pc.Texture; aspect: number } {
  const canvas = document.createElement('canvas');
  const px = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = `600 ${px}px Inter, system-ui, sans-serif`;
  const w = Math.max(8, Math.ceil(ctx.measureText(text || ' ').width) + 16);
  canvas.width = w; canvas.height = px * 1.3;
  ctx.font = `600 ${px}px Inter, system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, 8, canvas.height / 2);
  const tex = new pc.Texture(app.graphicsDevice, { width: canvas.width, height: canvas.height, format: pc.PIXELFORMAT_RGBA8, mipmaps: true, name: 'text' });
  tex.setSource(canvas);
  void size;
  return { tex, aspect: canvas.width / canvas.height };
}

function gizmoMaterial(color: string): pc.StandardMaterial {
  const m = new pc.StandardMaterial();
  const c = hexToColor(color);
  m.diffuse.set(c.r, c.g, c.b);
  m.emissive.set(c.r * 0.5, c.g * 0.5, c.b * 0.5);
  m.useLighting = false;
  m.update();
  return m;
}

export function buildObject(ctx: BuildContext, o: SceneObject): Built {
  const { app } = ctx;
  const entity = new pc.Entity(o.name);
  entity.name = o.name;
  applyTransform(entity, o);
  const built: Built = { obj: o, entity, collider: colliderFor(o), dispose: () => entity.destroy() };
  const disposers: Array<() => void> = [];
  built.dispose = () => { for (const d of disposers) d(); entity.destroy(); };

  switch (o.kind) {
    case 'primitive': {
      const custom = o.render?.material?.shader ? shaderMaterial(app, ctx.assets.get(o.render.material.shader)) : null;
      // Identical settings share one material (a crowd of 300 balls is one material, not 300).
      const mat = custom ?? sharedMaterial(app, materialKey(o.render?.material), () => standardMaterial(o.render?.material));
      entity.addComponent('render', { type: o.render?.primitive ?? 'box', material: mat, castShadows: o.render?.castShadows ?? true, receiveShadows: o.render?.receiveShadows ?? true });
      if (o.render?.batch && !ctx.editor && !custom) entity.render!.batchGroupId = batchGroupFor(app);
      built.visual = entity;
      if (o.render?.material?.texture) {
        // Apply to the material the object has when the texture arrives: a script may have recoloured (cloned) it meanwhile.
        void ctx.assets.texture(o.render.material.texture).then((t) => {
          if (!t || !entity.render) return;
          for (const mi of entity.render.meshInstances) { const m = mi.material as pc.StandardMaterial; if (m.diffuseMap !== t) { m.diffuseMap = t; m.update(); } }
          materialsChanged(entity);
        });
      }
      break;
    }
    case 'model': {
      // Placeholder until the glTF arrives, then swap.
      const holder = new pc.Entity('model');
      entity.addChild(holder);
      built.visual = holder;
      if (o.render?.asset) {
        built.ready = false;
        const markReady = () => { if (built.ready) return; built.ready = true; built.onReady?.(); };
        void ctx.assets.container(o.render.asset).then((asset) => {
          if (!holder.parent) return;
          // A file that failed to load still counts as ready, so scripts waiting for it carry on.
          if (!asset) { markReady(); return; }
          const res = asset.resource as { instantiateRenderEntity?: (opts?: object) => pc.Entity; animations?: pc.Asset[] };
          const inst = res.instantiateRenderEntity?.({ castShadows: o.render?.castShadows ?? true, receiveShadows: o.render?.receiveShadows ?? true });
          if (inst) {
            holder.addChild(inst);
            // The collider (and the editor's selection box) follows the real mesh, wherever the file put its origin.
            if (!o.physics?.size && !o.physics?.offset) fitColliderToMesh(built, inst);
            // Animated glTF (a rigged model): its clips answer play("run") like a character's.
            const tracks = (res.animations ?? []).map((a) => a.resource as pc.AnimTrack | undefined).filter((t): t is pc.AnimTrack => !!t);
            // A humanoid skeleton also plays every library clip (retargeted); other rigs keep their own clips.
            const humanoid = humanoidRig(inst, gltfClipNames(tracks));
            if (humanoid) { built.rig = humanoid; built.tick ??= (dt) => humanoid.update(dt, 0); }
            else if (tracks.length) built.rig = gltfClipPlayer(inst, tracks);
            // Scenes have no reflection map, so a fully metallic surface with no metal map renders black.
            // Imported models that never said how metallic they are (glTF then assumes 1) look right this way.
            inst.findComponents('render').forEach((r) => {
              (r as pc.RenderComponent).meshInstances.forEach((mi) => {
                const m = mi.material as pc.StandardMaterial;
                if (m && m.useMetalness && !m.metalnessMap && m.metalness > 0.6) { m.metalness = 0.25; m.update(); }
              });
            });
            const tint = o.render?.material?.color;
            const glow = o.render?.material?.emissive;
            if (tint || glow) {
              const c = tint ? hexToColor(tint) : null;
              const g = glow ? hexToColor(glow) : null;
              inst.findComponents('render').forEach((r) => {
                (r as pc.RenderComponent).meshInstances.forEach((mi) => {
                  const m = mi.material as pc.StandardMaterial;
                  if (m && m.diffuse) {
                    const mm = m.clone();
                    if (c) mm.diffuse.set(c.r, c.g, c.b);
                    if (g) mm.emissive.set(g.r, g.g, g.b);
                    mm.update(); mi.material = mm; OWN_MATERIALS.add(mm);
                  }
                });
              });
            }
          }
          markReady();
        });
      } else if (ctx.editor) {
        entity.addComponent('render', { type: 'box', material: gizmoMaterial('#8B6FE8') });
      }
      break;
    }
    case 'character': {
      const def = o.character!;
      const rig = buildCharacter(def);
      entity.addChild(rig.root);
      built.rig = rig;
      built.visual = rig.root;
      disposers.push(() => rig.destroy());
      if (def.face) void ctx.assets.texture(def.face).then((t) => rig.setFace(t ?? null));
      built.tick = (dt) => rig.update(dt, 0);
      break;
    }
    case 'sprite': {
      const sp = o.sprite!;
      const lit = !!sp.lit;
      const makeMat = () => {
        const m = new pc.StandardMaterial();
        const c = hexToColor(sp.color ?? '#FFFFFF');
        if (lit) {
          // Lit by the scene's lights (sits in dark scenes); both faces light the same way.
          m.diffuse.set(c.r, c.g, c.b);
          m.useMetalness = true; m.metalness = 0; m.gloss = 0.2;
          m.twoSidedLighting = true;
        } else {
          m.diffuse.set(0, 0, 0);
          m.emissive.set(c.r, c.g, c.b);
          m.useLighting = false;
        }
        m.cull = pc.CULLFACE_NONE;
        m.blendType = pc.BLEND_NORMAL;
        m.opacityMapChannel = 'a';
        // A colour set on the sprite tints its image (the image arriving must not reset it to white).
        if ((sp.color ?? '#FFFFFF').toUpperCase() !== '#FFFFFF') TINTED.add(m);
        m.update();
        return m;
      };
      // A still image (or plain colour) shares its material with every sprite that looks the same;
      // animated sprites move their own texture window, so they keep their own.
      const still = !sp.clips?.length && (sp.frames ?? 1) <= 1;
      const mat = still ? sharedMaterial(app, JSON.stringify(['sprite', sp.asset ?? '', sp.color ?? '#FFFFFF', lit]), makeMat) : makeMat();
      const quad = new pc.Entity('sprite');
      quad.addComponent('render', { type: 'plane', material: mat, castShadows: false, receiveShadows: false });
      if (still && sp.batch && !ctx.editor) quad.render!.batchGroupId = batchGroupFor(app);
      quad.setLocalEulerAngles(90, 0, 0);
      quad.setLocalScale(sp.width * (sp.flipX ? -1 : 1), 1, sp.height);
      entity.addChild(quad);
      built.visual = quad;
      if (sp.clips?.length) {
        const player = spriteClipPlayer(quad, mat, sp.clips, ctx.assets);
        built.rig = player;
        built.tick = (dt) => player.update(dt, 0);
      } else if (sp.asset) {
        void ctx.assets.texture(sp.asset).then((t) => {
          if (!t) return;
          for (const m of new Set([mat, ...(quad.render?.meshInstances ?? []).map((mi) => mi.material as pc.StandardMaterial)])) {
            if (m.opacityMap === t) continue;
            setSpriteMap(m, t); m.update();
          }
          materialsChanged(quad);
          const frames = sp.frames ?? 1;
          if (frames > 1) {
            let f = sp.frame ?? 0, acc = 0;
            const setFrame = () => {
              for (const m of new Set([mat, ...(quad.render?.meshInstances ?? []).map((mi) => mi.material as pc.StandardMaterial)])) { setSpriteTiling(m, frames, f); m.update(); }
            };
            setFrame();
            built.tick = (dt) => { if (!sp.fps) return; acc += dt; if (acc > 1 / sp.fps) { acc = 0; f = (f + 1) % frames; setFrame(); } };
          }
        });
      }
      break;
    }
    case 'text': {
      const t = o.text!;
      // What the text says: a bound variable, or the text with any {variable} filled in (live while playing).
      let template = t.text;
      let bind = t.bind;
      const resolve = () => (ctx.fillText ? (bind ? ctx.fillText(`{${bind}}`) : ctx.fillText(template)) : template);
      let shown = resolve();
      let { tex, aspect } = textTexture(app, shown, t.color, t.size);
      const mat = new pc.StandardMaterial();
      mat.useLighting = false; mat.emissive.set(1, 1, 1); mat.emissiveMap = tex; mat.opacityMap = tex; mat.opacityMapChannel = 'a';
      mat.blendType = pc.BLEND_NORMAL; mat.cull = pc.CULLFACE_NONE; mat.diffuse.set(0, 0, 0); mat.update();
      const quad = new pc.Entity('text');
      quad.addComponent('render', { type: 'plane', material: mat, castShadows: false, receiveShadows: false });
      quad.setLocalEulerAngles(90, 0, 0);
      quad.setLocalScale(t.size * aspect, 1, t.size);
      entity.addChild(quad);
      built.visual = quad;
      built.text = template;
      // Redraws the texture only when the string really changed.
      const redraw = () => {
        const next = resolve();
        if (next === shown) return;
        shown = next;
        const old = tex;
        ({ tex, aspect } = textTexture(app, shown, t.color, t.size));
        for (const m of new Set([mat, ...(quad.render?.meshInstances ?? []).map((mi) => mi.material as pc.StandardMaterial)])) {
          if (!FLASHING.has(m)) m.emissiveMap = tex;
          m.opacityMap = tex; m.update();
        }
        quad.setLocalScale(t.size * aspect, 1, t.size);
        old.destroy();
      };
      const hasPlaceholder = (s: string) => /\{[A-Za-z_]\w*\}/.test(s);
      let live = !!bind || hasPlaceholder(template);
      // setText replaces a bound variable too: the script now decides what it says.
      built.setText = (text: string) => { template = String(text ?? ''); bind = undefined; built.text = template; live = hasPlaceholder(template); redraw(); };
      if (ctx.fillText) built.tick = () => { if (live) redraw(); };
      disposers.push(() => tex.destroy());
      break;
    }
    case 'light': {
      const l = o.light!;
      entity.addComponent('light', {
        type: l.type, color: hexToColor(l.color), intensity: l.intensity,
        castShadows: l.shadows && ctx.quality.shadows, shadowResolution: ctx.quality.shadowResolution,
        shadowDistance: ctx.quality.shadowDistance, shadowBias: 0.2, normalOffsetBias: 0.05,
        range: l.range ?? 10, innerConeAngle: (l.angle ?? 40) * 0.7, outerConeAngle: l.angle ?? 40,
      });
      if (ctx.editor) {
        const g = new pc.Entity('gizmo');
        g.addComponent('render', { type: l.type === 'directional' ? 'cone' : 'sphere', material: gizmoMaterial('#FFD27A'), castShadows: false, receiveShadows: false });
        g.setLocalScale(0.3, 0.3, 0.3);
        if (l.type === 'directional') g.setLocalEulerAngles(90, 0, 0);
        entity.addChild(g);
        built.visual = g;
      }
      break;
    }
    case 'camera': {
      const c = o.camera!;
      entity.addComponent('camera', {
        fov: c.fov, nearClip: c.near, farClip: c.far, projection: c.ortho ? pc.PROJECTION_ORTHOGRAPHIC : pc.PROJECTION_PERSPECTIVE,
        orthoHeight: c.orthoHeight, clearColor: hexToColor(c.clearColor ?? '#14161B'), enabled: false,
      });
      if (ctx.editor) {
        const g = new pc.Entity('gizmo');
        g.addComponent('render', { type: 'box', material: gizmoMaterial('#4C8DFF'), castShadows: false, receiveShadows: false });
        g.setLocalScale(0.35, 0.25, 0.45);
        const lens = new pc.Entity('lens');
        lens.addComponent('render', { type: 'cylinder', material: gizmoMaterial('#A6ACB8'), castShadows: false });
        lens.setLocalScale(0.18, 0.2, 0.18);
        lens.setLocalEulerAngles(90, 0, 0);
        lens.setLocalPosition(0, 0, -0.3);
        entity.addChild(g); entity.addChild(lens);
        built.visual = g;
      }
      break;
    }
    case 'effect': {
      const f = o.effect!;
      if (ctx.quality.effects || ctx.editor) {
        const c1 = hexToColor(f.color), c2 = hexToColor(f.color2 ?? f.color);
        const colorGraph = new pc.CurveSet([[0, c1.r, 1, c2.r], [0, c1.g, 1, c2.g], [0, c1.b, 1, c2.b]]);
        const alphaGraph = new pc.Curve([0, 1, 0.7, 0.8, 1, 0]);
        const scaleGraph = f.type === 'smoke' ? new pc.Curve([0, f.size * 0.5, 1, f.size * 3]) : new pc.Curve([0, f.size, 1, f.size * (f.type === 'sparkle' ? 0.2 : 0.8)]);
        const spd = f.speed;
        const velocityGraph = new pc.CurveSet([[0, -spd, 1, -spd * 0.3], [0, spd * (f.type === 'smoke' ? 1 : 0.5), 1, spd * 0.2], [0, -spd, 1, -spd * 0.3]]);
        const velocityGraph2 = new pc.CurveSet([[0, spd, 1, spd * 0.3], [0, spd * 1.5, 1, spd * 0.6], [0, spd, 1, spd * 0.3]]);
        const burst = f.type === 'burst' || f.type === 'confetti';
        entity.addComponent('particlesystem', {
          numParticles: burst ? f.count : Math.max(8, Math.ceil(f.rate * f.life)),
          lifetime: f.life, rate: burst ? 0 : 1 / Math.max(1, f.rate), rate2: burst ? 0 : 1 / Math.max(1, f.rate),
          loop: !burst, preWarm: false, autoPlay: f.autoplay && !ctx.editor,
          emitterShape: pc.EMITTERSHAPE_SPHERE, emitterRadius: 0.08,
          colorGraph, alphaGraph, scaleGraph, velocityGraph, velocityGraph2,
          startAngle: 0, startAngle2: f.type === 'confetti' ? 360 : 0,
          rotationSpeedGraph: new pc.Curve([0, f.type === 'confetti' ? 180 : 0]),
          blendType: f.type === 'smoke' ? pc.BLEND_NORMAL : pc.BLEND_ADDITIVE,
          localSpace: false, lighting: false, halfLambert: false, intensity: 1.2,
          localVelocityGraph: new pc.CurveSet([[0, 0], [0, 0], [0, 0]]),
          radialSpeedGraph: new pc.Curve([0, burst ? spd * 2 : 0]),
        });
        const ps = entity.particlesystem as unknown as { gravity?: number } | null;
        if (ps && f.gravity !== undefined) ps.gravity = f.gravity;
      }
      if (ctx.editor) {
        const g = new pc.Entity('gizmo');
        g.addComponent('render', { type: 'sphere', material: gizmoMaterial(f.color), castShadows: false, receiveShadows: false });
        g.setLocalScale(0.25, 0.25, 0.25);
        entity.addChild(g);
        built.visual = g;
      }
      break;
    }
    case 'sound':
    case 'marker':
    case 'screen':
    case 'group': {
      if (ctx.editor && o.kind !== 'group') {
        const color = o.kind === 'marker' ? (o.marker?.color ?? '#E05A5A') : o.kind === 'sound' ? '#A6ACB8' : '#4C8DFF';
        const g = new pc.Entity('gizmo');
        g.addComponent('render', { type: o.kind === 'marker' ? 'cone' : 'box', material: gizmoMaterial(color), castShadows: false, receiveShadows: false });
        g.setLocalScale(0.25, 0.4, 0.25);
        g.setLocalPosition(0, 0.2, 0);
        entity.addChild(g);
        built.visual = g;
      }
      break;
    }
  }
  if (!o.visible && !ctx.editor) entity.enabled = false;
  return built;
}

/**
 * Fits a model's box collider to its loaded meshes: bounds measured in the object's own space (so it
 * stays right when the object turns), scaled to world units. Skinned meshes keep the default guess.
 */
export function fitColliderToMesh(built: Built, inst: pc.Entity): boolean {
  const e = built.entity;
  const inv = e.getWorldTransform().clone().invert();
  const lo = new pc.Vec3(Infinity, Infinity, Infinity), hi = new pc.Vec3(-Infinity, -Infinity, -Infinity);
  const corner = new pc.Vec3(), out = new pc.Vec3();
  let any = false;
  for (const r of inst.findComponents('render') as pc.RenderComponent[]) {
    for (const mi of r.meshInstances) {
      if (mi.skinInstance) return false;
      if (!mi.mesh) continue;
      const ab = mi.mesh.aabb;
      const m = new pc.Mat4().mul2(inv, mi.node.getWorldTransform());
      const c = ab.center, h = ab.halfExtents;
      for (let i = 0; i < 8; i++) {
        corner.set(c.x + (i & 1 ? h.x : -h.x), c.y + (i & 2 ? h.y : -h.y), c.z + (i & 4 ? h.z : -h.z));
        m.transformPoint(corner, out);
        lo.min(out); hi.max(out);
        any = true;
      }
    }
  }
  if (!any || !isFinite(lo.x)) return false;
  const s = e.getLocalScale();
  const sx = Math.abs(s.x), sy = Math.abs(s.y), sz = Math.abs(s.z);
  const c = built.collider;
  c.half = [Math.max(0.01, (hi.x - lo.x) / 2 * sx), Math.max(0.01, (hi.y - lo.y) / 2 * sy), Math.max(0.01, (hi.z - lo.z) / 2 * sz)];
  c.offset = [(hi.x + lo.x) / 2 * sx, (hi.y + lo.y) / 2 * sy, (hi.z + lo.z) / 2 * sz];
  c.radius = Math.max(c.half[0], c.half[2]);
  c.height = c.half[1] * 2;
  built.onCollider?.();
  return true;
}

/** World-space AABB for picking and gizmos: from the collider spec placed at the entity. */
export function worldBounds(b: Built): { min: Vec3; max: Vec3; center: Vec3 } {
  const p = b.entity.getPosition();
  const sc = b.entity.getLocalScale();
  const c = b.collider;
  let half: Vec3 = c.shape === 'box' ? c.half : c.shape === 'sphere' ? [c.radius, c.radius, c.radius] : [c.radius, c.height / 2, c.radius];
  if (b.obj.kind === 'light' || b.obj.kind === 'camera' || b.obj.kind === 'marker' || b.obj.kind === 'effect' || b.obj.kind === 'sound' || b.obj.kind === 'screen' || b.obj.kind === 'group') {
    half = [0.3, 0.3, 0.3];
  } else if (b.obj.kind === 'character') {
    // collider half already in world units (height based)
  } else if (b.obj.render?.asset || b.obj.kind === 'text' || b.obj.kind === 'sprite') {
    half = [Math.max(half[0], 0.2), Math.max(half[1], 0.2), Math.max(half[2], 0.2)];
  }
  void sc;
  const center: Vec3 = [p.x + c.offset[0], p.y + c.offset[1], p.z + c.offset[2]];
  return { min: [center[0] - half[0], center[1] - half[1], center[2] - half[2]], max: [center[0] + half[0], center[1] + half[1], center[2] + half[2]], center };
}

// ---------- clip players (sprites with named strips, animated glTF) ----------

/** Plays named one-row strips on a sprite quad; shaped like a character rig so play(), clips and currentClip work. */
export function spriteClipPlayer(quad: pc.Entity, base: pc.StandardMaterial, clips: NonNullable<SceneObject['sprite']>['clips'] & object, assets: AssetProvider): CharacterRig {
  const textures = new Map<string, pc.Texture>();
  let clip = clips[0], frame = 0, acc = 0, speed = 1, loop = clip.loop !== false;
  const materials = () => {
    const list = new Set<pc.StandardMaterial>([base]);
    for (const mi of quad.render?.meshInstances ?? []) list.add(mi.material as pc.StandardMaterial);
    return [...list];
  };
  const apply = () => {
    const t = textures.get(clip.asset);
    if (!t) return;
    const n = Math.max(1, clip.frames);
    for (const m of materials()) {
      setSpriteMap(m, t);
      setSpriteTiling(m, n, frame);
      m.update();
    }
  };
  for (const c of clips) void assets.texture(c.asset).then((t) => { if (t) { textures.set(c.asset, t); if (c.asset === clip.asset) apply(); } });
  const rig: CharacterRig = {
    root: quad, parts: {}, materials: {},
    clips: clips.map((c) => c.name),
    current: clip.name,
    play(name, opts) {
      const next = clips.find((c) => c.name.toLowerCase() === String(name).toLowerCase());
      if (!next) return;
      if (next !== clip || frame >= next.frames - 1) { frame = 0; acc = 0; }
      clip = next; rig.current = next.name;
      loop = opts?.loop ?? next.loop !== false;
      speed = opts?.speed ?? 1;
      apply();
    },
    update(dt) {
      if (!clip.fps || clip.frames < 2) return;
      acc += dt * speed;
      const step = 1 / clip.fps;
      let changed = false;
      while (acc >= step) {
        acc -= step;
        if (frame < clip.frames - 1) { frame++; changed = true; } else if (loop) { frame = 0; changed = true; }
      }
      if (changed) apply();
    },
    setFace() { /* sprites have no face slot */ },
    destroy() { textures.clear(); },
  };
  return rig;
}

/** Short clip names from glTF animation names ("Armature|Running|baselayer" → "run"). */
export function clipName(raw: string, i: number): string {
  const s = raw.toLowerCase();
  for (const [word, name] of [['idle', 'idle'], ['walk', 'walk'], ['run', 'run'], ['jump', 'jump'], ['wave', 'wave'], ['dance', 'dance'], ['attack', 'attack'], ['punch', 'attack'], ['die', 'die'], ['death', 'die'], ['hit', 'hit']] as const) {
    if (s.includes(word)) return name;
  }
  const bits = s.split(/[|/:]/).map((b) => b.replace(/[^a-z0-9]+/g, ' ').trim()).filter((b) => b && b !== 'armature' && b !== 'baselayer');
  return bits[bits.length - 1] || `clip${i + 1}`;
}

/** Unique short names for a glTF's animations (idle, walk, run, dance…). */
export function gltfClipNames(tracks: pc.AnimTrack[]): GltfClip[] {
  const out: GltfClip[] = [];
  tracks.forEach((t, i) => {
    let n = clipName(t.name, i);
    while (out.some((c) => c.name === n)) n = `${n}${i + 1}`;
    out.push({ name: n, track: t });
  });
  return out;
}

/** Drives an animated glTF's clips with the anim component (PlayCanvas blends the transitions). */
export function gltfClipPlayer(inst: pc.Entity, tracks: pc.AnimTrack[]): CharacterRig {
  const names: string[] = [];
  inst.addComponent('anim', { activate: true });
  const anim = inst.anim!;
  tracks.forEach((t, i) => {
    let n = clipName(t.name, i);
    while (names.includes(n)) n = `${n}${i + 1}`;
    names.push(n);
    anim.assignAnimation(n, t);
  });
  const pick = (want: string) => names.find((n) => n === want);
  const rig: CharacterRig = {
    root: inst, parts: {}, materials: {},
    clips: names,
    current: pick('idle') ?? names[0],
    play(name, opts) {
      const n = pick(String(name).toLowerCase()) ?? names.find((x) => x.startsWith(String(name).toLowerCase()));
      if (!n) return;
      rig.current = n;
      anim.speed = opts?.speed ?? 1;
      anim.baseLayer?.transition(n, 0.15);
    },
    /** With the Animator on: idle, walk or run from how fast the object moves. */
    update(_dt, moveSpeed) {
      const loco = ['idle', 'walk', 'run'];
      if (!loco.includes(rig.current) && rig.current !== names[0]) return;
      const want = moveSpeed > 3.5 && pick('run') ? 'run' : moveSpeed > 0.3 ? (pick('walk') ? 'walk' : pick('run')) : pick('idle');
      if (want && want !== rig.current) rig.play(want);
    },
    setFace() { /* no face slot on imported models */ },
    destroy() { /* the entity owns the component */ },
  };
  if (rig.current !== names[0]) anim.baseLayer?.transition(rig.current, 0);
  return rig;
}
