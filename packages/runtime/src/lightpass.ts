import type { Deck } from '@sap/deck';
import { BEAM_EDGE, BEAM_SOURCE_STRENGTH, DARKNESS_AMBIENT, LIGHTS_DRAWN, MAP_TINT, SHADOW_DEPTH, SHADOW_DISCS, SHADOW_SOFT, aimPoint, bump, discsOf, shapeOf, type Disc, type LightShape, type Spot } from './light';
import type { Body, Snapshot } from './types';
import { CAPS } from './words';
import { ambientOfPct } from './stickers';

/**
 * The light pass (v2.0 step 5, `e2light`): the darkness layer and the lights, drawn under the overlays (the HUD,
 * the pills and the say box stay fully lit). It renders a small LIGHT MAP (half the canvas's CSS pixels; smooth,
 * so it is drawn up with the canvas's bilinear smoothing) and composites it onto the player's one 2D canvas:
 * `lighter` for the halo after the sky and before the things (each light's colour in the air around it, never on
 * a thing), `multiply` for the darkness after the things (the map's floor is the Darkness dial's, lights add
 * toward 1). The map comes from
 * ONE WebGL draw (a full-screen triangle whose fragment shader sums at most eight lights and, in the Studio
 * tier, their soft shadows) on an offscreen canvas that is never in the page, or, where WebGL is missing, lost
 * or drawn by the CPU (SwiftShader, llvmpipe: measured nine times dearer there), from a 2D-canvas painter of
 * radial gradients that looks close. The path is chosen once at boot (`path`), never per frame; a lost context
 * hands over to the 2D path for good. Shaders are GLSL strings the GPU compiles: no eval, no worker, nothing the game
 * origin's CSP (`script-src 'self'`, `worker-src 'none'`) forbids. Nothing here touches the simulation.
 */
export type LightPathChoice = 'auto' | 'webgl' | '2d';
export type LightPath = 'webgl' | '2d' | 'none';

/** The light map's size against the canvas's CSS pixels. */
export const MAP_SCALE = 0.5;
/** Rows between the map and the halo on the WebGL canvas, so smoothing never samples one from the other. */
const GAP = 2;
/** The 2D path's soft beam edge: five nested cones at a fifth each (the WebGL path's smoothstep, in steps). */
const CONE_STEPS = [1, 0.9, 0.8, 0.7, BEAM_EDGE] as const;
/** The cost figure's smoothing: an exponential average over about thirty frames. */
const COST_EASE = 1 / 30;

export const LIGHT_VERTEX = `attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

/** The one fragment shader: the light map's rows on top, the halo's under a gap, everything in map heights. */
export const LIGHT_FRAGMENT = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec3 uMap;
uniform float uAmbient;
uniform float uTint;
uniform float uDepth;
uniform float uSoft;
uniform int uCount;
uniform int uDiscs;
uniform vec4 uA[8];
uniform vec4 uB[8];
uniform vec4 uC[8];
uniform vec4 uD[8];
uniform vec3 uDisc[8];

float bump(float u) { float k = clamp(1.0 - u * u, 0.0, 1.0); return k * k; }

float falloff(vec4 a, vec4 b, vec4 d, vec2 p) {
  vec2 v = p - a.xy;
  float dist = length(v);
  float body = bump(dist / a.z);
  if (b.z > 1.5) return body;
  float src = d.x > 0.0 ? bump(dist / d.x) * d.y : 0.0;
  float c = dist > 0.0 ? dot(v, b.xy) / dist : 1.0;
  return max(src, body * smoothstep(b.z, b.w, c));
}

float shade(vec2 l, vec3 disc, vec2 p) {
  vec2 lc = disc.xy - l;
  float dc = length(lc);
  if (dc <= disc.z) return 0.0;
  vec2 lp = p - l;
  float dp = length(lp);
  if (dp <= dc - disc.z || dp <= 0.0) return 0.0;
  vec2 dir = lp / dp;
  float t = dot(lc, dir);
  if (t <= 0.0) return 0.0;
  float perp = length(lc - dir * t);
  float pen = disc.z * 0.3 + max(0.0, dp - dc) * uSoft;
  return (1.0 - smoothstep(disc.z - pen, disc.z + pen, perp)) * smoothstep(dc - disc.z, dc, dp);
}

void main() {
  float row = uMap.z - gl_FragCoord.y;
  bool halo = row >= uMap.y + ${GAP.toFixed(1)};
  if (!halo && row >= uMap.y) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec2 p = vec2(gl_FragCoord.x, halo ? row - uMap.y - ${GAP.toFixed(1)} : row) / uMap.y;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${LIGHTS_DRAWN}; i++) {
    if (i >= uCount) break;
    vec4 a = uA[i];
    vec4 b = uB[i];
    vec4 c = uC[i];
    vec4 d = uD[i];
    float f = falloff(a, b, d, p);
    if (f <= 0.0) continue;
    if (halo) {
      sum += c.rgb * c.a * f;
      continue;
    }
    float lit = 1.0;
    if (d.z > 0.5) {
      float s = 0.0;
      for (int j = 0; j < ${SHADOW_DISCS}; j++) {
        if (j >= uDiscs) break;
        s = max(s, shade(a.xy, uDisc[j], p));
      }
      lit = 1.0 - s * uDepth;
    }
    sum += mix(c.rgb, vec3(1.0), uTint) * a.w * f * lit;
  }
  if (halo) { gl_FragColor = vec4(sum, 1.0); return; }
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  gl_FragColor = vec4(min(vec3(1.0), vec3(uAmbient) + sum) + n / 255.0, 1.0);
}`;

const UNIFORMS = ['uMap', 'uAmbient', 'uTint', 'uDepth', 'uSoft', 'uCount', 'uDiscs', 'uA', 'uB', 'uC', 'uD', 'uDisc'] as const;
type UniformName = (typeof UNIFORMS)[number];

/** Whether a WebGL context is drawn by the CPU (SwiftShader, llvmpipe, a basic render driver): measured, the 2D path is cheaper there. */
export function softwareRenderer(gl: WebGLRenderingContext): boolean {
  const info = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL: number } | null;
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

/** Whether a deck can need the pass at all: a light on any card, or a Darkness dial above none. */
export function deckUsesLight(deck: Deck): boolean {
  if ((deck.dials?.darkness ?? 'none') !== 'none') return true;
  // v2.0 step 10: a `darkness` effect (a rule card or a touch) can bring the dark later in the run.
  const darkens = (e: { do: string; to?: string }) => e.do === 'darkness' && e.to !== 'none';
  if (deck.things.some((t) => t.touch?.some((r) => darkens(r.then)))) return true;
  return deck.cards.some((c) => (c.lights?.length ?? 0) > 0 || (c.dials?.darkness ?? 'none') !== 'none' || (c.moments ?? []).some((m) => darkens(m.then)));
}

export interface LightPassOptions {
  deck: Deck;
  /** `auto` (WebGL on a GPU, else the 2D path), or a path to force (`?light=2d|webgl` with `debug=1`, for a proof; `webgl` takes even a software WebGL). */
  path?: LightPathChoice;
  /** Makes the pass's own canvases (never put in the page); absent: `document.createElement('canvas')`. */
  createCanvas?: () => HTMLCanvasElement | null;
  /** The cost figure's clock (absent: `performance.now`). Never read by the simulation. */
  now?: () => number;
}

interface Gl {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  uniforms: Record<UniformName, WebGLUniformLocation | null>;
}

/** A body where the display draws it: between its last two ticks by `alpha`. */
export function spotOf(b: Body, alpha: number): Spot & { kind: string; collides: boolean; removed: boolean; thing: string } {
  return { id: b.id, x: b.px + (b.x - b.px) * alpha, y: b.py + (b.y - b.py) * alpha, w: b.w, h: b.h, facing: b.facing, gravitySign: b.gravitySign, kind: b.kind, collides: b.collides, removed: b.removed, thing: b.thing };
}

/** v2.0 step 10c: a snake's segment where the display draws it (its path between the last two ticks), the size of a segment. */
export function segSpot(b: Body, seg: number, alpha: number): Spot & { kind: string; collides: boolean; removed: boolean; thing: string } {
  const spot = spotOf(b, alpha);
  const c = b.chain;
  if (!c || seg * 2 + 1 >= c.length) return spot;
  const p = b.pchain && b.pchain.length === c.length ? b.pchain : c;
  const x = (p[seg * 2] ?? 0) + ((c[seg * 2] ?? 0) - (p[seg * 2] ?? 0)) * alpha;
  const y = (p[seg * 2 + 1] ?? 0) + ((c[seg * 2 + 1] ?? 0) - (p[seg * 2 + 1] ?? 0)) * alpha;
  return { ...spot, x, y, w: b.w * 0.5, h: b.h * 0.5 };
}

/** The snapshot's lit lights as shapes, world units, at `alpha` (the same geometry the simulation's shine test reads). */
export function shapesOf(snap: Snapshot, alpha: number): LightShape[] {
  const byId = new Map<number, Body>();
  for (const b of snap.bodies) if (!b.removed) byId.set(b.id, b);
  const heroBody = snap.bodies.find((b) => b.hero && !b.removed);
  const hero = heroBody ? spotOf(heroBody, alpha) : null;
  const out: LightShape[] = [];
  for (const l of snap.lights) {
    if (out.length >= LIGHTS_DRAWN) break;
    const b = byId.get(l.body);
    if (!b) continue;
    const at = l.seg !== undefined ? segSpot(b, l.seg, alpha) : spotOf(b, alpha);
    out.push(shapeOf(l, at, aimPoint(l, at, hero, snap.finger, snap.camera), snap.tick));
  }
  return out;
}

export class LightPass {
  readonly shadows: boolean;
  private _path: LightPath;
  private readonly createCanvas: () => HTMLCanvasElement | null;
  private readonly now: () => number;
  private glState: Gl | null = null;
  private map2d: CanvasRenderingContext2D | null = null;
  private halo2d: CanvasRenderingContext2D | null = null;
  private scratch: CanvasRenderingContext2D | null = null;
  private cost = 0;
  private frame: Frame | null = null;
  private frames = 0;
  private readonly a = new Float32Array(LIGHTS_DRAWN * 4);
  private readonly b = new Float32Array(LIGHTS_DRAWN * 4);
  private readonly c = new Float32Array(LIGHTS_DRAWN * 4);
  private readonly d = new Float32Array(LIGHTS_DRAWN * 4);
  private readonly discs = new Float32Array(SHADOW_DISCS * 3);

  constructor(options: LightPassOptions) {
    this.shadows = CAPS[options.deck.tier ?? 'free'].softShadows;
    this.createCanvas = options.createCanvas ?? (() => (typeof document === 'undefined' ? null : document.createElement('canvas')));
    this.now = options.now ?? (() => (typeof performance === 'undefined' ? 0 : performance.now()));
    const choice = options.path ?? 'auto';
    if (!deckUsesLight(options.deck)) this._path = 'none';
    else if (choice !== '2d' && this.startGl(choice === 'webgl')) this._path = 'webgl';
    else this._path = this.start2d() ? '2d' : 'none';
  }

  /** The path chosen at boot (or `2d` after a lost WebGL context); `none` for a deck without lights or darkness. */
  get path(): LightPath {
    return this._path;
  }

  /** The pass's average cost a frame, milliseconds of the main thread (the frames it drew). */
  get ms(): number {
    return this.cost;
  }

  get drawn(): number {
    return this.frames;
  }

  /** Releases the WebGL context (a page keeps few of them alive). */
  destroy(): void {
    const s = this.glState;
    this.glState = null;
    if (s) s.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  /**
   * The whole pass at once (tests, and a caller with nothing to draw between): the halo, then the darkness, over
   * what `g` already shows. The renderer calls the three steps itself so the halo lands behind the things.
   */
  draw(g: CanvasRenderingContext2D, snap: Snapshot, alpha: number, w: number, h: number, t: { scale: number; ox: number; oy: number }, shake: { x: number; y: number }): void {
    this.begin(snap, alpha, w, h, t, shake);
    this.halo(g);
    this.darkness(g);
  }

  /**
   * Readies the frame for the snapshot at `alpha` on a canvas of `w` by `h` CSS pixels (`t` the letterbox, `shake`
   * the frame's shake in stage units, as the world is drawn): the light map and the halo, from ONE WebGL draw or
   * the 2D painter. Then `halo(g)` after the sky and before the things (light in the air: around a thing, never
   * on it, so the hero keeps its colours) and `darkness(g)` after the things, before the overlays and the HUD.
   */
  begin(snap: Snapshot, alpha: number, w: number, h: number, t: { scale: number; ox: number; oy: number }, shake: { x: number; y: number }): void {
    this.frame = null;
    if (this._path === 'none') return;
    // v2.0 step 29: a custom Darkness share sets the floor itself; else the word's.
    const ambient = snap.darkPct !== null && snap.darkPct !== undefined ? ambientOfPct(snap.darkPct) : (DARKNESS_AMBIENT[snap.darkness] ?? 1);
    const world = shapesOf(snap, alpha);
    if (ambient >= 1 && world.length === 0) return;
    const start = this.now();
    const mw = Math.max(1, Math.ceil(w * MAP_SCALE));
    const mh = Math.max(1, Math.ceil(h * MAP_SCALE));
    const k = t.scale * MAP_SCALE;
    const ox = (t.ox + (shake.x - snap.camera.x) * t.scale) * MAP_SCALE;
    const oy = (t.oy + (shake.y - snap.camera.y) * t.scale) * MAP_SCALE;
    const shapes = world.map((s) => ({ ...s, x: ox + s.x * k, y: oy + s.y * k, radius: s.radius * k, source: s.source * k }));
    const discs: Disc[] =
      this.shadows && ambient < 1 && shapes.length
        ? discsOf(
            snap.bodies.map((b) => spotOf(b, alpha)),
            world,
          ).map((d) => ({ x: ox + d.x * k, y: oy + d.y * k, r: d.r * k, body: d.body }))
        : [];
    const frame: Frame = { w, h, mw, mh, ambient, halo: shapes.length ? haloBox(shapes, mw, mh) : null, map: null, glow: null, haloY: 0, spent: 0 };
    if (shapes.length) {
      if (this._path === 'webgl' && (!this.glState || this.glState.gl.isContextLost())) this.fallBack();
      if (this._path === 'webgl' && this.glState) {
        this.renderGl(this.glState, shapes, discs, ambient, mw, mh);
        frame.map = ambient < 1 ? this.glState.canvas : null;
        frame.glow = this.glState.canvas;
        frame.haloY = mh + GAP;
      } else if (this.map2d && this.halo2d) {
        if (ambient < 1) {
          this.paintMap(this.map2d, shapes, discs, ambient, mw, mh);
          frame.map = this.map2d.canvas;
        }
        if (frame.halo) {
          this.paintHalo(this.halo2d, shapes, frame.halo, mw, mh);
          frame.glow = this.halo2d.canvas;
        }
      }
    }
    frame.spent = this.now() - start;
    this.frame = frame;
  }

  /** The halo, added (`lighter`) where any light reaches; `g`'s transform is the canvas's CSS pixels. */
  halo(g: CanvasRenderingContext2D): void {
    const f = this.frame;
    if (!f || !f.halo || !f.glow) return;
    const start = this.now();
    const b = f.halo;
    g.save();
    g.imageSmoothingEnabled = true;
    g.globalCompositeOperation = 'lighter';
    g.drawImage(f.glow, b.x, f.haloY + b.y, b.w, b.h, b.x / MAP_SCALE, b.y / MAP_SCALE, b.w / MAP_SCALE, b.h / MAP_SCALE);
    g.restore();
    f.spent += this.now() - start;
  }

  /** The darkness layer (`multiply` by the light map, or by the flat floor when no light is lit), and the frame's cost. */
  darkness(g: CanvasRenderingContext2D): void {
    const f = this.frame;
    if (!f) return;
    const start = this.now();
    if (f.ambient < 1) {
      g.save();
      g.imageSmoothingEnabled = true;
      g.globalCompositeOperation = 'multiply';
      if (f.map) g.drawImage(f.map, 0, 0, f.mw, f.mh, 0, 0, f.mw / MAP_SCALE, f.mh / MAP_SCALE);
      else {
        g.fillStyle = grey(f.ambient);
        g.fillRect(0, 0, f.w, f.h);
      }
      g.restore();
    }
    const spent = Math.max(0, f.spent + this.now() - start);
    this.cost = this.frames === 0 ? spent : this.cost + (spent - this.cost) * COST_EASE;
    this.frames += 1;
    this.frame = null;
  }

  // ---------------------------------------------------------------------------------------------
  // WebGL
  // ---------------------------------------------------------------------------------------------
  private startGl(forced: boolean): boolean {
    const canvas = this.createCanvas();
    if (!canvas) return false;
    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' }) as WebGLRenderingContext | null;
    } catch {
      gl = null;
    }
    if (!gl) return false;
    // A WebGL drawn by the CPU (SwiftShader, llvmpipe) costs more than the 2D path there: `auto` takes the 2D path.
    if (!forced && softwareRenderer(gl)) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return false;
    }
    const vs = compile(gl, gl.VERTEX_SHADER, LIGHT_VERTEX);
    const fs = compile(gl, gl.FRAGMENT_SHADER, LIGHT_FRAGMENT);
    const program = gl.createProgram();
    if (!vs || !fs || !program) return false;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    // One triangle over the whole viewport.
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const uniforms = {} as Record<UniformName, WebGLUniformLocation | null>;
    for (const name of UNIFORMS) uniforms[name] = gl.getUniformLocation(program, name);
    canvas.addEventListener('webglcontextlost', (event) => {
      // A lost context (the GPU reset, too many contexts) is not waited for: the 2D path takes over for good.
      event.preventDefault();
      this.fallBack();
    });
    this.glState = { canvas, gl, program, uniforms };
    return true;
  }

  private fallBack(): void {
    this.glState = null;
    this._path = this.start2d() ? '2d' : 'none';
  }

  private renderGl(s: Gl, shapes: ReadonlyArray<LightShape>, discs: ReadonlyArray<Disc>, ambient: number, mw: number, mh: number): void {
    const { gl, canvas, uniforms: u } = s;
    const rows = mh * 2 + GAP;
    if (canvas.width !== mw) canvas.width = mw;
    if (canvas.height !== rows) canvas.height = rows;
    gl.viewport(0, 0, mw, rows);
    const n = Math.min(LIGHTS_DRAWN, shapes.length);
    this.a.fill(0);
    this.b.fill(0);
    this.c.fill(0);
    this.d.fill(0);
    for (let i = 0; i < n; i += 1) {
      const l = shapes[i] as LightShape;
      const o = i * 4;
      this.a.set([l.x / mh, l.y / mh, Math.max(1e-4, l.radius / mh), l.intensity], o);
      if (l.kind === 'beam') this.b.set([l.dx, l.dy, Math.cos(l.spread), Math.cos(l.spread * BEAM_EDGE)], o);
      else this.b.set([1, 0, 2, 2], o);
      this.c.set([l.rgb[0], l.rgb[1], l.rgb[2], l.halo], o);
      this.d.set([l.kind === 'beam' ? l.source / mh : 0, BEAM_SOURCE_STRENGTH, discs.length && l.kind !== 'light-up' ? 1 : 0, 0], o);
    }
    this.discs.fill(0);
    const m = Math.min(SHADOW_DISCS, discs.length);
    for (let j = 0; j < m; j += 1) {
      const d = discs[j] as Disc;
      this.discs.set([d.x / mh, d.y / mh, d.r / mh], j * 3);
    }
    gl.uniform3f(u.uMap, mw, mh, rows);
    gl.uniform1f(u.uAmbient, ambient);
    gl.uniform1f(u.uTint, MAP_TINT);
    gl.uniform1f(u.uDepth, SHADOW_DEPTH);
    gl.uniform1f(u.uSoft, SHADOW_SOFT);
    gl.uniform1i(u.uCount, n);
    gl.uniform1i(u.uDiscs, m);
    gl.uniform4fv(u.uA, this.a);
    gl.uniform4fv(u.uB, this.b);
    gl.uniform4fv(u.uC, this.c);
    gl.uniform4fv(u.uD, this.d);
    gl.uniform3fv(u.uDisc, this.discs);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ---------------------------------------------------------------------------------------------
  // The 2D path
  // ---------------------------------------------------------------------------------------------
  private start2d(): boolean {
    if (this.map2d && this.halo2d) return true;
    const make = (): CanvasRenderingContext2D | null => {
      const canvas = this.createCanvas();
      return canvas ? canvas.getContext('2d') : null;
    };
    this.map2d = make();
    this.halo2d = make();
    this.scratch = this.shadows ? make() : null;
    return this.map2d !== null && this.halo2d !== null;
  }

  private paintMap(ctx: CanvasRenderingContext2D, shapes: ReadonlyArray<LightShape>, discs: ReadonlyArray<Disc>, ambient: number, mw: number, mh: number): void {
    fit(ctx, mw, mh);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = grey(ambient);
    ctx.fillRect(0, 0, mw, mh);
    ctx.globalCompositeOperation = 'lighter';
    const scratch = this.scratch;
    for (const s of shapes.slice(0, LIGHTS_DRAWN)) {
      const colour: [number, number, number] = [0, 1, 2].map((i) => ((s.rgb[i] as number) * (1 - MAP_TINT) + MAP_TINT) * s.intensity) as [number, number, number];
      const blockers = s.kind === 'light-up' ? [] : discs.filter((d) => Math.hypot(d.x - s.x, d.y - s.y) < s.radius + d.r && Math.hypot(d.x - s.x, d.y - s.y) > d.r);
      if (!blockers.length || !scratch) {
        paintShape(ctx, s, colour);
        continue;
      }
      // A light with blockers: drawn alone inside its own box, its shadows cut out (hard-edged: a canvas blur costs
      // more than the whole pass where the 2D path runs), then added.
      fit(scratch, mw, mh);
      const box = haloBox([s], mw, mh);
      if (!box) continue;
      scratch.globalCompositeOperation = 'source-over';
      scratch.clearRect(box.x, box.y, box.w, box.h);
      scratch.save();
      scratch.beginPath();
      scratch.rect(box.x, box.y, box.w, box.h);
      scratch.clip();
      paintShape(scratch, s, colour);
      scratch.globalCompositeOperation = 'destination-out';
      scratch.fillStyle = `rgba(0,0,0,${SHADOW_DEPTH})`;
      for (const d of blockers) shadowPath(scratch, s, d);
      scratch.restore();
      ctx.drawImage(scratch.canvas, box.x, box.y, box.w, box.h, box.x, box.y, box.w, box.h);
    }
  }

  private paintHalo(ctx: CanvasRenderingContext2D, shapes: ReadonlyArray<LightShape>, box: Box, mw: number, mh: number): void {
    fit(ctx, mw, mh);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.globalCompositeOperation = 'lighter';
    for (const s of shapes.slice(0, LIGHTS_DRAWN)) {
      paintShape(ctx, s, [s.rgb[0] * s.halo, s.rgb[1] * s.halo, s.rgb[2] * s.halo]);
    }
  }
}

interface Frame {
  w: number;
  h: number;
  mw: number;
  mh: number;
  ambient: number;
  /** Where the halo reaches (map pixels), the halo's source and the row it starts at; the light map's source (null: the flat floor). */
  halo: Box | null;
  glow: CanvasImageSource | null;
  haloY: number;
  map: CanvasImageSource | null;
  /** The frame's cost so far, ms. */
  spent: number;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where any light's halo can reach, map pixels (whole pixels, inside the map); null when none is on the map. */
function haloBox(shapes: ReadonlyArray<LightShape>, mw: number, mh: number): Box | null {
  let x0 = mw;
  let y0 = mh;
  let x1 = 0;
  let y1 = 0;
  for (const s of shapes) {
    x0 = Math.min(x0, s.x - s.radius);
    y0 = Math.min(y0, s.y - s.radius);
    x1 = Math.max(x1, s.x + s.radius);
    y1 = Math.max(y1, s.y + s.radius);
  }
  x0 = Math.max(0, Math.floor(x0));
  y0 = Math.max(0, Math.floor(y0));
  x1 = Math.min(mw, Math.ceil(x1));
  y1 = Math.min(mh, Math.ceil(y1));
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

function compile(gl: WebGLRenderingContext, kind: number, source: string): WebGLShader | null {
  const shader = gl.createShader(kind);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

function fit(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  if (ctx.canvas.width !== w) ctx.canvas.width = w;
  if (ctx.canvas.height !== h) ctx.canvas.height = h;
}

function grey(v: number): string {
  const c = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgb(${c},${c},${c})`;
}

/** The gradient stops (shares of the radius): enough that the falloff reads smooth once the map is drawn up. */
const STOPS = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] as const;

/** A gradient from a shape's source out to `radius`: the colour at its peak, the falloff (1 - u²)² as the alpha, times `share`. */
function gradient(ctx: CanvasRenderingContext2D, s: LightShape, radius: number, colour: readonly [number, number, number], share: number): CanvasGradient {
  const peak = Math.max(1e-6, colour[0], colour[1], colour[2]);
  const rgb = colour.map((v) => Math.round((v / peak) * 255)).join(',');
  const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, Math.max(1e-3, radius));
  for (const u of STOPS) g.addColorStop(u, `rgba(${rgb},${Math.min(1, bump(u) * peak * share).toFixed(4)})`);
  return g;
}

/** One light added onto `ctx` (its compositing already `lighter`): a disc, or a beam's holder glow and five nested cones. */
function paintShape(ctx: CanvasRenderingContext2D, s: LightShape, colour: readonly [number, number, number]): void {
  if (s.kind !== 'beam') {
    ctx.fillStyle = gradient(ctx, s, s.radius, colour, 1);
    ctx.fillRect(s.x - s.radius, s.y - s.radius, s.radius * 2, s.radius * 2);
    return;
  }
  if (s.source > 0) {
    ctx.fillStyle = gradient(ctx, s, s.source, colour, BEAM_SOURCE_STRENGTH);
    ctx.fillRect(s.x - s.source, s.y - s.source, s.source * 2, s.source * 2);
  }
  const angle = Math.atan2(s.dy, s.dx);
  ctx.fillStyle = gradient(ctx, s, s.radius, colour, 1 / CONE_STEPS.length);
  for (const step of CONE_STEPS) {
    const half = s.spread * step;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.arc(s.x, s.y, s.radius, angle - half, angle + half);
    ctx.closePath();
    ctx.fill();
  }
}

/** A disc's shadow from a light: from the disc's middle out past the light's reach, between the two tangents. */
function shadowPath(ctx: CanvasRenderingContext2D, s: LightShape, d: Disc): void {
  const dx = d.x - s.x;
  const dy = d.y - s.y;
  const dc = Math.hypot(dx, dy);
  if (dc <= d.r) return;
  const angle = Math.atan2(dy, dx);
  const half = Math.asin(Math.min(1, d.r / dc));
  const far = s.radius * 1.2 + dc;
  const nx = -dy / dc;
  const ny = dx / dc;
  ctx.beginPath();
  ctx.moveTo(d.x + nx * d.r, d.y + ny * d.r);
  ctx.lineTo(s.x + Math.cos(angle + half) * far, s.y + Math.sin(angle + half) * far);
  ctx.lineTo(s.x + Math.cos(angle - half) * far, s.y + Math.sin(angle - half) * far);
  ctx.lineTo(d.x - nx * d.r, d.y - ny * d.r);
  ctx.closePath();
  ctx.fill();
}
