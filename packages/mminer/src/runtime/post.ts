/**
 * Post effects over the finished frame: bloom, vignette, colour grading, colour fringes, sharpening
 * and tone mapping, on PlayCanvas's CameraFrame. A scene opts in with `scene.post.enabled`; without
 * it nothing is created and the camera renders straight to the screen as before.
 *
 * Phone cost: the scene renders once into an HDR target, bloom works from a half-resolution copy,
 * and everything else is folded into one compose pass. TAA, SSAO and depth of field stay off. The
 * low quality tier keeps only grading and vignette (they cost nothing extra in the compose pass).
 */
import * as pc from 'playcanvas';
import type { LookSettings, PostSettings, PostTonemap } from '../core/schema';
import type { QualityProfile } from './quality';

const TONEMAPS: Record<PostTonemap, number> = {
  linear: pc.TONEMAP_LINEAR, aces: pc.TONEMAP_ACES, filmic: pc.TONEMAP_FILMIC, neutral: pc.TONEMAP_NEUTRAL, agx: pc.TONEMAP_AGX,
};

/** Values a pulse adds on top of the scene's settings, fading out over its life. */
export interface PostPulse { bloom?: number; vignette?: number; fringing?: number; saturation?: number; brightness?: number; contrast?: number }

/** Engine bloom intensity for the 0..1 "bloom" setting. */
export const BLOOM_SCALE = 0.08;

export class PostFx {
  private frame: pc.CameraFrame | null = null;
  private entity: pc.Entity | null = null;
  private base: PostSettings | null = null;
  private look: Pick<LookSettings, 'toneMapping'> = { toneMapping: 'linear' };
  private quality: QualityProfile | null = null;
  private pulses: Array<{ add: PostPulse; t: number; life: number }> = [];
  /** The clear colour the scene asked for (sRGB, like every other colour in mMiner). */
  private srgbClear = new pc.Color();
  /** What is on the camera while post effects draw it: the same colour in linear light. */
  private linearClear = new pc.Color(-1, -1, -1, -1);

  constructor(private app: pc.AppBase) {}

  /** True while a CameraFrame draws this camera. */
  get active(): boolean { return !!this.frame; }
  /** The settings in use (with any `set` changes), or null when off. */
  get settings(): PostSettings | null { return this.base ? { ...this.base } : null; }

  /** Switches post effects on for this camera with these settings, or off when `settings` is null. */
  attach(cameraEntity: pc.Entity | null, settings: PostSettings | null, look: Pick<LookSettings, 'toneMapping'>, quality: QualityProfile): void {
    if (this.entity !== cameraEntity || !settings) this.detach();
    this.base = settings ? { ...settings } : null;
    this.look = look;
    this.quality = quality;
    if (!settings || !cameraEntity?.camera) return;
    if (!this.frame) {
      try {
        this.frame = new pc.CameraFrame(this.app, cameraEntity.camera);
        this.entity = cameraEntity;
      } catch {
        this.frame = null; this.entity = null;
        return;
      }
    }
    this.push();
    this.syncClear();
  }

  /**
   * The scene draws into a linear HDR target and the compose pass converts to sRGB at the end, but the
   * camera's clear colour is written into that target as is, so an sRGB colour came out much lighter than
   * the same colour on a sprite. Put the linear equivalent on the camera (and notice when a look or a
   * script sets a new clear colour, which is again sRGB).
   */
  private syncClear(): void {
    const cam = this.frame ? this.entity?.camera : null;
    if (!cam) return;
    const c = cam.clearColor;
    if (c.equals(this.linearClear)) return;
    this.srgbClear.copy(c);
    this.linearClear.linear(c);
    cam.clearColor = this.linearClear;
  }

  /** Call before the camera entity is destroyed. */
  detach(): void {
    // A camera that lives on without post effects gets its own colour back.
    const cam = this.frame ? this.entity?.camera : null;
    if (cam && cam.clearColor.equals(this.linearClear)) { try { cam.clearColor = this.srgbClear; } catch { /* camera gone */ } }
    this.linearClear.set(-1, -1, -1, -1);
    if (this.frame) { try { this.frame.destroy(); } catch { /* the camera may already be gone */ } }
    this.frame = null;
    this.entity = null;
    this.pulses = [];
  }

  /** Changes some settings while the game runs (e.g. a script turning the bloom up). */
  set(partial: Partial<PostSettings>): void {
    if (!this.base) return;
    this.base = { ...this.base, ...partial };
    this.push();
  }

  /** A short boost that fades out: { bloom: 0.8 } for a flash of glow on a big moment. */
  pulse(add: PostPulse, seconds = 0.4): void {
    if (!this.frame) return;
    this.pulses.push({ add, t: 0, life: Math.max(0.05, seconds) });
    if (this.pulses.length > 8) this.pulses.shift();
    this.push();
  }

  setQuality(quality: QualityProfile, look: Pick<LookSettings, 'toneMapping'>): void {
    this.quality = quality; this.look = look;
    this.push();
    this.syncClear();
  }

  update(dt: number): void {
    this.syncClear();
    if (!this.pulses.length) return;
    for (const p of this.pulses) p.t += dt;
    this.pulses = this.pulses.filter((p) => p.t < p.life);
    this.push();
  }

  private push(): void {
    const f = this.frame, s = this.base, q = this.quality;
    if (!f || !s || !q) return;
    const add: Required<PostPulse> = { bloom: 0, vignette: 0, fringing: 0, saturation: 0, brightness: 0, contrast: 0 };
    for (const p of this.pulses) {
      const k = (1 - p.t / p.life) ** 2;
      for (const key of Object.keys(add) as Array<keyof PostPulse>) add[key] += (p.add[key] ?? 0) * k;
    }
    const low = q.tier === 'low';
    f.rendering.samples = q.tier === 'high' ? 4 : q.tier === 'medium' ? 2 : 1;
    f.rendering.toneMapping = TONEMAPS[s.tonemap ?? this.look.toneMapping] ?? pc.TONEMAP_LINEAR;
    f.rendering.sharpness = low ? 0 : clamp(s.sharpen, 0, 1);

    f.bloom.intensity = low ? 0 : Math.max(0, s.bloom + add.bloom) * BLOOM_SCALE;
    f.bloom.threshold = Math.max(0, s.bloomThreshold);
    f.bloom.blurLevel = q.tier === 'high' ? 16 : 12;

    f.grading.enabled = true;
    f.grading.brightness = Math.max(0, s.brightness + add.brightness);
    f.grading.contrast = Math.max(0, s.contrast + add.contrast);
    f.grading.saturation = Math.max(0, s.saturation + add.saturation);

    f.vignette.intensity = clamp(s.vignette + add.vignette, 0, 1);
    f.vignette.inner = 0.45;
    f.vignette.outer = 1.05;
    f.vignette.curvature = 0.5;

    f.fringing.intensity = low ? 0 : Math.max(0, s.fringing + add.fringing) * 20;
    f.taa.enabled = false;
    f.dof.enabled = false;
    f.update();
  }
}

function clamp(v: number, a: number, b: number) { return Math.min(b, Math.max(a, v)); }
