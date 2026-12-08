/**
 * Game feel ("juice"): camera shake, particle bursts at a point, floating text, screen flash and
 * tweens. Shared by rules (actions shake / burst / popText / flash) and scripts (game.shake ...).
 */
import * as pc from 'playcanvas';
import type { Vec3 } from '../core/schema';
import { hexToColor } from './colors';
import { themeIn, type PopStyle } from './ui-themes';

export interface BurstOptions {
  color?: string;
  color2?: string;
  count?: number;
  speed?: number;
  size?: number;
  life?: number;
  /** 'dot' = soft round sparks, 'square' = shards (good for blocks), 'star' = sharp sparkles. */
  shape?: 'dot' | 'square' | 'star';
  /** Downward pull over the particle's life, in m/s. */
  gravity?: number;
}

export interface PopTextOptions { color?: string; size?: number; rise?: number; life?: number; bold?: boolean }

export type Ease = 'linear' | 'out' | 'in' | 'inOut' | 'back' | 'elastic';

export function ease(kind: Ease, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  switch (kind) {
    case 'linear': return k;
    case 'in': return k * k * k;
    case 'inOut': return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    case 'back': { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); }
    case 'elastic': return k === 0 || k === 1 ? k : Math.pow(2, -10 * k) * Math.sin((k * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
    default: return 1 - Math.pow(1 - k, 3); // 'out'
  }
}

interface Tween { t: number; dur: number; ease: Ease; apply: (k: number) => void; done?: () => void; owner?: unknown }
interface Timed { entity: pc.Entity; left: number; total: number; tick?: (k: number, dt: number) => void; dispose?: () => void }

export class Fx {
  private tweens: Tween[] = [];
  private timed: Timed[] = [];
  private shakeLeft = 0;
  private shakeTotal = 0;
  private shakeStrength = 0;
  private applied: [number, number, number] = [0, 0, 0];
  private flashEl: HTMLElement;
  private textures = new Map<string, pc.Texture>();

  constructor(
    private app: pc.AppBase,
    private camera: () => pc.Entity | null,
    private mode: () => '3d' | '2d',
    private effectsOn: () => boolean,
    private container: HTMLElement,
  ) {
    this.flashEl = document.createElement('div');
    this.flashEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .25s ease-out';
    container.appendChild(this.flashEl);
  }

  // ---- shake ----

  shake(strength = 0.25, seconds = 0.3) {
    // A bigger shake wins over a weaker one still running.
    if (strength >= this.shakeStrength * (this.shakeLeft / Math.max(this.shakeTotal, 1e-4))) {
      this.shakeStrength = strength; this.shakeLeft = seconds; this.shakeTotal = seconds;
    }
  }

  /** Removes last frame's shake offset so gameplay code sees the real camera position. */
  beginFrame() {
    const cam = this.camera();
    if (cam && (this.applied[0] || this.applied[1] || this.applied[2])) {
      const p = cam.getPosition();
      cam.setPosition(p.x - this.applied[0], p.y - this.applied[1], p.z - this.applied[2]);
    }
    this.applied = [0, 0, 0];
  }

  private applyShake(dt: number) {
    const cam = this.camera();
    if (!cam || this.shakeLeft <= 0) return;
    this.shakeLeft = Math.max(0, this.shakeLeft - dt);
    const k = this.shakeLeft / Math.max(this.shakeTotal, 1e-4);
    const s = this.shakeStrength * k * k;
    const r = () => (Math.random() * 2 - 1) * s;
    const right = cam.right, up = cam.up;
    const ox = r(), oy = r();
    const off: [number, number, number] = [right.x * ox + up.x * oy, right.y * ox + up.y * oy, right.z * ox + up.z * oy];
    const p = cam.getPosition();
    cam.setPosition(p.x + off[0], p.y + off[1], p.z + off[2]);
    this.applied = off;
    if (this.shakeLeft <= 0) this.shakeStrength = 0;
  }

  // ---- flash ----

  flash(color = '#FFFFFF', seconds = 0.25, strength = 0.55) {
    const el = this.flashEl;
    el.style.transition = 'none';
    el.style.background = color;
    el.style.opacity = String(strength);
    void el.offsetWidth; // restart the transition
    el.style.transition = `opacity ${Math.max(0.05, seconds)}s ease-out`;
    el.style.opacity = '0';
  }

  // ---- particles ----

  private texture(shape: 'dot' | 'square' | 'star'): pc.Texture | null {
    const hit = this.textures.get(shape);
    if (hit) return hit;
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const g = canvas.getContext('2d')!;
    if (shape === 'square') {
      g.fillStyle = '#fff'; g.fillRect(6, 6, size - 12, size - 12);
    } else if (shape === 'dot') {
      const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.35, 'rgba(255,255,255,0.85)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad; g.fillRect(0, 0, size, size);
    } else {
      g.translate(size / 2, size / 2); g.fillStyle = '#fff';
      g.beginPath();
      for (let i = 0; i < 8; i++) { const r = i % 2 === 0 ? size / 2 : size / 9; const a = (i / 8) * Math.PI * 2 - Math.PI / 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      g.closePath(); g.fill();
    }
    const tex = new pc.Texture(this.app.graphicsDevice, { width: size, height: size, format: pc.PIXELFORMAT_RGBA8, mipmaps: true, name: `fx-${shape}` });
    tex.setSource(canvas);
    this.textures.set(shape, tex);
    return tex;
  }

  burst(pos: Vec3, o: BurstOptions = {}) {
    if (!this.effectsOn()) return;
    const count = Math.max(1, Math.min(200, Math.round(o.count ?? 24)));
    const speed = o.speed ?? 3;
    const size = o.size ?? (this.mode() === '2d' ? 0.14 : 0.12);
    const life = o.life ?? 0.7;
    const shape = o.shape ?? 'dot';
    const grav = o.gravity ?? (shape === 'square' ? 6 : 2);
    const c1 = hexToColor(o.color ?? '#FFD27A'), c2 = hexToColor(o.color2 ?? o.color ?? '#FFFFFF');
    const e = new pc.Entity('fx-burst');
    e.setPosition(pos[0], pos[1], pos[2]);
    const tex = this.texture(shape);
    const flat = this.mode() === '2d';
    e.addComponent('particlesystem', {
      numParticles: count, lifetime: life, rate: 0, rate2: 0, loop: false, preWarm: false, autoPlay: true,
      emitterShape: pc.EMITTERSHAPE_SPHERE, emitterRadius: size * 0.5,
      colorGraph: new pc.CurveSet([[0, c1.r, 1, c2.r], [0, c1.g, 1, c2.g], [0, c1.b, 1, c2.b]]),
      alphaGraph: new pc.Curve([0, 1, 0.6, 0.9, 1, 0]),
      scaleGraph: new pc.Curve([0, size, 1, size * (shape === 'square' ? 0.6 : 0.15)]),
      // Spray outwards, then fall.
      velocityGraph: new pc.CurveSet([[0, 0], [0, speed * 0.4, 1, -grav], [0, 0]]),
      velocityGraph2: new pc.CurveSet([[0, 0], [0, speed * 0.9, 1, -grav * 0.6], [0, 0]]),
      radialSpeedGraph: new pc.Curve([0, speed, 1, speed * 0.15]),
      radialSpeedGraph2: new pc.Curve([0, speed * 0.45, 1, 0]),
      localVelocityGraph: new pc.CurveSet([[0, 0], [0, 0], [0, 0]]),
      startAngle: 0, startAngle2: 360,
      rotationSpeedGraph: new pc.Curve([0, shape === 'square' ? 240 : 0]),
      rotationSpeedGraph2: new pc.Curve([0, shape === 'square' ? -240 : 0]),
      blendType: pc.BLEND_ADDITIVE, depthWrite: false, lighting: false, intensity: shape === 'square' ? 1 : 1.6,
      colorMap: tex ?? undefined, localSpace: false, sort: pc.PARTICLESORT_NONE,
      wrap: false, alignToMotion: false, orientation: pc.PARTICLEORIENTATION_SCREEN,
    });
    if (flat) e.setPosition(pos[0], pos[1], pos[2] + 0.6); // in front of flat sprites and blocks
    this.app.root.addChild(e);
    this.timed.push({ entity: e, left: life + 0.3, total: life + 0.3 });
  }

  // ---- floating text ----

  popText(text: string, pos: Vec3, o: PopTextOptions = {}) {
    // Drawn in the game's UI theme (settings.ui): its font, outline, glow and default colour.
    const st: PopStyle = themeIn(this.container).pop;
    const color = o.color ?? st.color;
    if (st.upper) text = text.toUpperCase();
    const size = o.size ?? (this.mode() === '2d' ? 0.55 : 0.6);
    const canvas = document.createElement('canvas');
    const px = 96;
    const g = canvas.getContext('2d')!;
    const weight = o.bold === false ? Math.min(st.weight, 600) : st.weight;
    const font = `${st.italic ? 'italic ' : ''}${weight} ${px}px ${st.family}`;
    const glow = st.glow === 'self' ? color : st.glow;
    const pad = 32 + (glow ? px * 0.5 : 0) + (st.drop ? px * 0.1 : 0);
    g.font = font;
    const w = Math.max(16, Math.ceil(g.measureText(text).width + (st.italic ? px * 0.2 : 0)) + pad);
    canvas.width = w; canvas.height = Math.ceil(px * 1.4 + (glow ? px * 0.4 : 0));
    const cx = w / 2, cy = canvas.height / 2;
    g.font = font; g.textBaseline = 'middle'; g.textAlign = 'center';
    g.lineJoin = 'round'; g.lineWidth = px * st.strokeWidth; g.strokeStyle = st.stroke;
    if (st.drop) { g.fillStyle = st.drop; g.strokeStyle = st.drop; g.strokeText(text, cx, cy + px * 0.08); g.fillText(text, cx, cy + px * 0.08); g.strokeStyle = st.stroke; }
    if (glow) { g.shadowColor = glow; g.shadowBlur = px * 0.35; }
    g.strokeText(text, cx, cy);
    if (glow) g.strokeText(text, cx, cy);
    g.shadowBlur = 0;
    g.fillStyle = color; g.fillText(text, cx, cy);
    const tex = new pc.Texture(this.app.graphicsDevice, { width: canvas.width, height: canvas.height, format: pc.PIXELFORMAT_RGBA8, mipmaps: true, name: 'fx-text' });
    tex.setSource(canvas);
    const mat = new pc.StandardMaterial();
    mat.useLighting = false; mat.diffuse.set(0, 0, 0); mat.emissive.set(1, 1, 1);
    mat.emissiveMap = tex; mat.opacityMap = tex; mat.opacityMapChannel = 'a';
    mat.blendType = pc.BLEND_NORMAL; mat.depthTest = false; mat.depthWrite = false; mat.cull = pc.CULLFACE_NONE;
    mat.update();
    const root = new pc.Entity('fx-text');
    const plane = new pc.Entity('plane');
    plane.addComponent('render', { type: 'plane', material: mat, castShadows: false, receiveShadows: false });
    plane.setLocalEulerAngles(90, 0, 0);
    const aspect = canvas.width / canvas.height;
    plane.setLocalScale(size * aspect, 1, size);
    root.addChild(plane);
    root.setPosition(pos[0], pos[1], pos[2]);
    this.app.root.addChild(root);
    const rise = o.rise ?? (this.mode() === '2d' ? 0.8 : 1.2);
    const life = o.life ?? 0.9;
    const start: Vec3 = [pos[0], pos[1], pos[2]];
    this.timed.push({
      entity: root, left: life, total: life,
      tick: (k) => {
        const cam = this.camera();
        if (cam) root.setRotation(cam.getRotation());
        const pop = k < 0.18 ? ease('back', k / 0.18) : 1;
        const at: Vec3 = [start[0], start[1] + rise * ease('out', k), start[2]];
        // Kept inside the screen: shrunk when wider than it, slid in from an edge.
        const fit = cam ? this.fitOnScreen(cam, at, size * aspect / 2, size / 2) : 1;
        root.setLocalScale(pop * fit, pop * fit, pop * fit);
        root.setPosition(at[0], at[1], at[2]);
        mat.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        mat.update();
      },
      dispose: () => { tex.destroy(); },
    });
  }

  /**
   * Moves a camera-facing label centred at `at` (half size hw × hh in metres) so it lies inside the
   * view with a small margin; returns the scale that makes it fit when it is wider than the screen.
   */
  private fitOnScreen(cam: pc.Entity, at: Vec3, hw: number, hh: number): number {
    const c = cam.camera;
    const rect = this.app.graphicsDevice.clientRect;
    if (!c || !rect || rect.width < 8 || rect.height < 8) return 1;
    const P = new pc.Vec3(at[0], at[1], at[2]);
    const fwd = cam.forward;
    if (c.projection !== pc.PROJECTION_ORTHOGRAPHIC && P.clone().sub(cam.getPosition()).dot(fwd) <= c.nearClip) return 1;
    const R = cam.right, U = cam.up;
    const scr = (v: pc.Vec3) => c.worldToScreen(v, new pc.Vec3());
    const l = scr(P.clone().sub(R.clone().mulScalar(hw))), r = scr(P.clone().add(R.clone().mulScalar(hw)));
    const t = scr(P.clone().add(U.clone().mulScalar(hh))), b = scr(P.clone().sub(U.clone().mulScalar(hh)));
    const wPx = r.x - l.x, hPx = b.y - t.y;
    if (!(wPx > 0) || !(hPx > 0)) return 1;
    const m = Math.min(12, rect.width * 0.03);
    const fit = Math.min(1, (rect.width - 2 * m) / wPx);
    const perPxX = (2 * hw) / wPx, perPxY = (2 * hh) / hPx;
    const cx = (l.x + r.x) / 2, cy = (t.y + b.y) / 2, halfW = (wPx * fit) / 2, halfH = (hPx * fit) / 2;
    let dx = 0, dy = 0;
    if (cx - halfW < m) dx = m - (cx - halfW); else if (cx + halfW > rect.width - m) dx = rect.width - m - (cx + halfW);
    if (cy - halfH < m) dy = m - (cy - halfH); else if (cy + halfH > rect.height - m) dy = rect.height - m - (cy + halfH);
    if (dx || dy) {
      at[0] += R.x * dx * perPxX - U.x * dy * perPxY;
      at[1] += R.y * dx * perPxX - U.y * dy * perPxY;
      at[2] += R.z * dx * perPxX - U.z * dy * perPxY;
    }
    return fit;
  }

  // ---- tweens ----

  tween(seconds: number, apply: (k: number) => void, kind: Ease = 'out', done?: () => void, owner?: unknown) {
    if (owner !== undefined) this.tweens = this.tweens.filter((t) => t.owner !== owner);
    if (seconds <= 0) { apply(1); done?.(); return; }
    this.tweens.push({ t: 0, dur: seconds, ease: kind, apply, done, owner });
  }

  cancel(owner: unknown) { this.tweens = this.tweens.filter((t) => t.owner !== owner); }

  // ---- per frame ----

  /** dt is game time (slow motion applies); realDt drives the shake so it feels the same in slow motion. */
  update(dt: number, realDt: number) {
    for (const tw of [...this.tweens]) {
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      try { tw.apply(ease(tw.ease, k)); } catch { /* a destroyed target */ }
      if (k >= 1) { this.tweens = this.tweens.filter((x) => x !== tw); try { tw.done?.(); } catch { /* ignore */ } }
    }
    for (const t of [...this.timed]) {
      t.left -= dt;
      const k = 1 - Math.max(0, t.left) / t.total;
      t.tick?.(k, dt);
      if (t.left <= 0) { this.timed = this.timed.filter((x) => x !== t); t.entity.destroy(); t.dispose?.(); }
    }
    this.applyShake(realDt);
  }

  /** Called when a scene unloads. */
  clear() {
    for (const t of this.timed) { t.entity.destroy(); t.dispose?.(); }
    this.timed = []; this.tweens = [];
    this.shakeLeft = 0; this.shakeStrength = 0; this.applied = [0, 0, 0];
  }

  destroy() {
    this.clear();
    for (const t of this.textures.values()) t.destroy();
    this.textures.clear();
    this.flashEl.remove();
  }
}
