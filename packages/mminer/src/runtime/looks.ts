import * as pc from 'playcanvas';
import type { LookSettings, Scene } from '../core/schema';
import { LOOKS } from '../core/defaults';
import { hexToColor, hexToRgba } from './colors';
import type { QualityProfile } from './quality';

export function resolveLook(scene: Scene): LookSettings {
  return { ...LOOKS[scene.look] ?? LOOKS.sunny, ...(scene.lookOverrides ?? {}) };
}

/** A 1 x 64 vertical gradient texture, used for the sky dome. */
export function gradientTexture(device: pc.GraphicsDevice, top: string, bottom: string): pc.Texture {
  const h = 64;
  const tex = new pc.Texture(device, {
    width: 1, height: h, format: pc.PIXELFORMAT_RGBA8, mipmaps: false,
    addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE,
    minFilter: pc.FILTER_LINEAR, magFilter: pc.FILTER_LINEAR, name: 'sky-gradient',
  });
  const pixels = tex.lock() as Uint8Array;
  const a = hexToRgba(top), b = hexToRgba(bottom);
  for (let y = 0; y < h; y++) {
    // v = 0 at the top row of the texture; sphere UVs put v=0 at the top pole.
    const t = y / (h - 1);
    const e = t * t; // keep the horizon colour low on the dome
    pixels[y * 4 + 0] = Math.round((a[0] + (b[0] - a[0]) * e) * 255);
    pixels[y * 4 + 1] = Math.round((a[1] + (b[1] - a[1]) * e) * 255);
    pixels[y * 4 + 2] = Math.round((a[2] + (b[2] - a[2]) * e) * 255);
    pixels[y * 4 + 3] = 255;
  }
  tex.unlock();
  return tex;
}

export interface LookHandles {
  sky: pc.Entity;
  apply(look: LookSettings, quality: QualityProfile): void;
  destroy(): void;
}

/** Creates the sky dome and returns a handle that applies look settings to the scene. */
export function createLookHandles(app: pc.AppBase, cameraEntity: () => pc.Entity | null, modeOf: '3d' | '2d' | (() => '3d' | '2d')): LookHandles {
  // The mode can change per scene (a 2D scene in a 3D project), so it is read on every apply.
  const currentMode = () => (typeof modeOf === 'function' ? modeOf() : modeOf);
  const device = app.graphicsDevice;
  const sky = new pc.Entity('mm-sky');
  const mat = new pc.StandardMaterial();
  mat.useLighting = false;
  mat.useSkybox = false;
  mat.diffuse.set(0, 0, 0);
  mat.emissive.set(1, 1, 1);
  mat.cull = pc.CULLFACE_FRONT;
  mat.depthWrite = false;
  // The dome is far past the fog's end: fogged, it would show as a flat fog-coloured wall, not the sky.
  mat.useFog = false;
  mat.update();
  sky.addComponent('render', { type: 'sphere', castShadows: false, receiveShadows: false, material: mat });
  sky.setLocalScale(400, 400, 400);
  app.root.addChild(sky);
  sky.enabled = currentMode() === '3d';

  let tex: pc.Texture | null = null;

  // The dome stays centred on the camera and inside its far plane, so a long drive never leaves the sky.
  const follow = () => {
    if (!sky.enabled) return;
    const cam = cameraEntity();
    if (!cam) return;
    const p = cam.getPosition();
    sky.setPosition(p.x, p.y, p.z);
    const far = cam.camera?.farClip ?? 300;
    const d = Math.max(2, Math.min(400, far * 1.8));
    const s = sky.getLocalScale();
    if (Math.abs(s.x - d) > 1e-3) sky.setLocalScale(d, d, d);
  };
  app.on('update', follow);

  function apply(look: LookSettings, quality: QualityProfile) {
    const mode = currentMode();
    const cam = cameraEntity();
    if (tex) tex.destroy();
    tex = gradientTexture(device, look.sky, look.horizon);
    mat.emissiveMap = tex;
    mat.update();
    const ambient = hexToColor(look.ambient);
    app.scene.ambientLight.set(ambient.r, ambient.g, ambient.b);
    app.scene.exposure = look.exposure;
    // Fog
    const fog = (app.scene as unknown as { fog: { type: string; color: pc.Color; start: number; end: number } }).fog;
    if (fog && typeof fog === 'object') {
      fog.type = look.fog && quality.fog && mode === '3d' ? pc.FOG_LINEAR : pc.FOG_NONE;
      const fc = hexToColor(look.fogColor);
      fog.color.set(fc.r, fc.g, fc.b);
      fog.start = look.fogStart;
      fog.end = look.fogEnd;
    }
    if (cam && cam.camera) {
      const cc = hexToColor(mode === '2d' ? look.sky : look.horizon);
      cam.camera.clearColor = cc;
      const tm = look.toneMapping === 'aces' ? pc.TONEMAP_ACES : look.toneMapping === 'filmic' ? pc.TONEMAP_FILMIC : pc.TONEMAP_LINEAR;
      (cam.camera as unknown as { toneMapping: number }).toneMapping = tm;
    }
    sky.enabled = mode === '3d';
    follow();
  }

  return {
    sky,
    apply,
    destroy() { app.off('update', follow); sky.destroy(); if (tex) tex.destroy(); },
  };
}

/** What of the sun depends on the quality: its shadows. A quality step in the middle of a run changes this and nothing else of it (its angle is the scene's own). */
export function applySunQuality(light: pc.Entity, look: LookSettings, quality: QualityProfile) {
  if (!light.light) return;
  light.light.castShadows = look.shadows && quality.shadows;
  light.light.shadowResolution = quality.shadowResolution;
  light.light.shadowDistance = quality.shadowDistance;
}

/** Applies the look's sun settings to a directional light entity. */
export function applySunToLight(light: pc.Entity, look: LookSettings, quality: QualityProfile) {
  if (!light.light) return;
  const c = hexToColor(look.sun);
  light.light.color = c;
  light.light.intensity = look.sunIntensity;
  applySunQuality(light, look, quality);
  light.light.shadowBias = 0.2;
  light.light.normalOffsetBias = 0.05;
  light.setLocalEulerAngles(-look.sunAngle[0], look.sunAngle[1], 0);
}
