/**
 * Developer shaders: a 'shader' asset holds GLSL that replaces a primitive's material.
 *
 * meta: { vertex: string, fragment: string, uniforms?: Record<string, number[]> }
 *
 * The GLSL follows the PlayCanvas 2.x ShaderMaterial convention: no #version line and no precision
 * line (the engine adds them), `attribute` / `varying` / `uniform` keywords, and `gl_FragColor` as
 * the output. The engine fills the standard uniforms it finds by name (matrix_model,
 * matrix_viewProjection, matrix_normal, view_position …); mMiner sets `uTime` (seconds) every
 * frame and any numbers in meta.uniforms once.
 *
 * Returns null when the shader can't be built, so the standard material stays.
 */
import * as pc from 'playcanvas';
import type { Asset } from '../core/schema';

/** Attribute names a shader may declare; mapped to the engine's vertex semantics. */
export const SHADER_ATTRIBUTES: Record<string, string> = {
  vertex_position: pc.SEMANTIC_POSITION,
  vertex_normal: pc.SEMANTIC_NORMAL,
  vertex_texCoord0: pc.SEMANTIC_TEXCOORD0,
  vertex_texCoord1: pc.SEMANTIC_TEXCOORD1,
  vertex_color: pc.SEMANTIC_COLOR,
  vertex_tangent: pc.SEMANTIC_TANGENT,
};

/** The uniform mMiner updates every frame: seconds since the scene started. */
export const TIME_UNIFORM = 'uTime';

interface Entry { key: string; material: pc.ShaderMaterial; }

/**
 * Materials are cached per app (per graphics device): the editor viewport, the play iframe and a
 * headless test each run their own app, and a shader compiled for one device cannot draw on another.
 */
interface AppCache { byAsset: Map<string, Entry>; timed: Entry[]; clock: number; }
const caches = new WeakMap<pc.AppBase, AppCache>();

function cacheFor(app: pc.AppBase): AppCache {
  let c = caches.get(app);
  if (!c) {
    const made: AppCache = { byAsset: new Map(), timed: [], clock: 0 };
    c = made;
    caches.set(app, c);
    app.on('update', (dt: number) => {
      made.clock += dt;
      for (const e of made.timed) {
        try { e.material.setParameter(TIME_UNIFORM, made.clock); } catch { /* material gone */ }
      }
    });
  }
  return c;
}

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

function attributesIn(vertex: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of vertex.matchAll(/\battribute\s+\w+\s+(\w+)\s*;/g)) {
    const sem = SHADER_ATTRIBUTES[m[1]];
    if (sem) out[m[1]] = sem;
  }
  if (Object.keys(out).length === 0) out.vertex_position = pc.SEMANTIC_POSITION;
  return out;
}

export function shaderMaterial(app: pc.AppBase, asset: Asset | undefined): pc.Material | null {
  if (!asset || asset.kind !== 'shader') return null;
  const cache = cacheFor(app);
  const meta = (asset.meta ?? {}) as { vertex?: unknown; fragment?: unknown; uniforms?: unknown };
  // The engine adds its own #version line, so one written by the creator is dropped.
  const vertex = (typeof meta.vertex === 'string' ? meta.vertex : '').replace(/^\s*#version[^\n]*\n/, '');
  const fragment = (typeof meta.fragment === 'string' ? meta.fragment : '').replace(/^\s*#version[^\n]*\n/, '');
  if (!vertex.trim() || !fragment.trim()) return null;
  const uniforms = (meta.uniforms && typeof meta.uniforms === 'object' ? meta.uniforms : {}) as Record<string, unknown>;
  const key = `${asset.id}:${hash(vertex + '\u0000' + fragment + '\u0000' + JSON.stringify(uniforms))}`;
  const hit = cache.byAsset.get(asset.id);
  if (hit && hit.key === key) return hit.material;
  try {
    const material = new pc.ShaderMaterial({
      uniqueName: `mminer-shader-${key}`,
      vertexGLSL: vertex,
      fragmentGLSL: fragment,
      attributes: attributesIn(vertex),
    });
    material.name = asset.name;
    material.setParameter(TIME_UNIFORM, 0);
    for (const [name, value] of Object.entries(uniforms)) {
      if (typeof value === 'number') material.setParameter(name, value);
      else if (Array.isArray(value) && value.every((v) => typeof v === 'number')) material.setParameter(name, value.length === 1 ? value[0] : (value as number[]));
    }
    material.update();
    const entry: Entry = { key, material };
    if (hit) {
      const i = cache.timed.indexOf(hit);
      if (i >= 0) cache.timed.splice(i, 1);
      try { hit.material.destroy(); } catch { /* ignore */ }
    }
    cache.byAsset.set(asset.id, entry);
    if (fragment.includes(TIME_UNIFORM) || vertex.includes(TIME_UNIFORM)) cache.timed.push(entry);
    return material;
  } catch (e) {
    console.warn(`Shader "${asset.name}" could not be built:`, (e as Error)?.message ?? e);
    return null;
  }
}

/** Forgets the materials built for one app (when its project closes). */
export function _resetShaders(app: pc.AppBase) {
  const c = caches.get(app);
  if (!c) return;
  for (const e of c.byAsset.values()) { try { e.material.destroy(); } catch { /* ignore */ } }
  c.byAsset.clear(); c.timed.length = 0; c.clock = 0;
}
