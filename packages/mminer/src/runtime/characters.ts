/**
 * Procedural stylised people (toy proportions, a full face, per-preset hair and gear) animated from
 * channel poses (src/runtime/anim): the 11 clips every character has always had (idle, walk, run,
 * swing, smash, dive, cheer, jump, hit, wave, sit) plus every clip of the animation library, with
 * crossfades, an upper-body layer and speed-matched locomotion (anim/player.ts). A rigged glTF
 * character plays the same clips through the retargeter (anim/retarget.ts).
 *
 * Joint layout: the character faces +z; its left arm and leg sit on +x (shoulderL, elbowL, handL,
 * hipL, kneeL, ankleL), its right on -x. The prop is held in the right hand.
 */
import * as pc from 'playcanvas';
import type { CharacterDef, CharacterPreset } from '../core/schema';
import { hexToColor } from './colors';
import { LEGACY_CLIPS } from './anim/core';
import { allClipIds, resolveClip, styleClips } from './anim';
import { AnimPlayer, finalPose, type PlayOptions } from './anim/player';
import { jointRotations, type Q } from './anim/rigmath';

export const CHARACTER_CLIPS = LEGACY_CLIPS;
export type ClipName = typeof CHARACTER_CLIPS[number];
export type { PlayOptions };

export interface PresetShape { headScale: number; shoulder: number; limb: number; bulk: number; }
export const PRESETS: Record<CharacterPreset, PresetShape & { label: string; set: string }> = {
  striker: { label: 'Striker', set: 'Sports', headScale: 1, shoulder: 1, limb: 1, bulk: 1 },
  knight: { label: 'Knight', set: 'Adventure', headScale: 0.95, shoulder: 1.25, limb: 1, bulk: 1.3 },
  runner: { label: 'Runner', set: 'Casual', headScale: 1.05, shoulder: 0.9, limb: 1.1, bulk: 0.85 },
  robot: { label: 'Robot', set: 'Sci-fi', headScale: 1.1, shoulder: 1.2, limb: 0.95, bulk: 1.15 },
};

/** Default outfit for each preset. */
export const PRESET_COLORS: Record<CharacterPreset, { skin: string; shirt: string; pants: string; hair: string }> = {
  striker: { skin: '#E8B894', shirt: '#F2B33D', pants: '#2F5AA8', hair: '#3B2A1E' },
  knight: { skin: '#D9A77C', shirt: '#8B6FE8', pants: '#3A3A4A', hair: '#2A1A10' },
  runner: { skin: '#C98A5E', shirt: '#58A77D', pants: '#F2F3F5', hair: '#1E1410' },
  robot: { skin: '#A6ACB8', shirt: '#E05A5A', pants: '#5A6070', hair: '#4C8DFF' },
};

export interface CharacterRig {
  root: pc.Entity;
  parts: Record<string, pc.Entity>;
  materials: Record<string, pc.StandardMaterial>;
  clips: readonly string[];
  current: string;
  play(clip: string, opts?: PlayOptions): void;
  /** moveSpeed in m/s drives walk/run blending while a loop clip plays. */
  update(dt: number, moveSpeed: number): void;
  setFace(texture: pc.Texture | null): void;
  destroy(): void;
  /** Channel-pose clip player (procedural characters and humanoid glTF models). */
  anim?: AnimPlayer;
  /** Fades out a clip playing on the upper-body layer. */
  stopLayer?(fade?: number): void;
}

/** Every clip name a channel-driven rig answers to: its own names first, then the library ids. */
export function rigClipNames(own: readonly string[]): string[] {
  const seen = new Set(own);
  return [...own, ...allClipIds().filter((id) => !seen.has(id))];
}

const setQ = (e: pc.Entity, q: Q) => e.setLocalRotation(q[0], q[1], q[2], q[3]);

function mat(color: string, opts: { gloss?: number; metal?: number; emissive?: string } = {}): pc.StandardMaterial {
  const m = new pc.StandardMaterial();
  const c = hexToColor(color);
  m.diffuse.set(c.r, c.g, c.b);
  m.gloss = opts.gloss ?? 0.35;
  m.useMetalness = true;
  m.metalness = opts.metal ?? 0;
  if (opts.emissive) { const e = hexToColor(opts.emissive); m.emissive.set(e.r, e.g, e.b); }
  m.update();
  return m;
}

function shape(name: string, type: 'sphere' | 'capsule' | 'cylinder' | 'torus' | 'box', material: pc.StandardMaterial, s: [number, number, number], offset: [number, number, number]): pc.Entity {
  const e = new pc.Entity(name);
  e.addComponent('render', { type, material, castShadows: true, receiveShadows: false });
  e.setLocalScale(s[0], s[1], s[2]);
  e.setLocalPosition(offset[0], offset[1], offset[2]);
  return e;
}

export function buildCharacter(def: CharacterDef): CharacterRig {
  const preset = PRESETS[def.preset] ?? PRESETS.striker;
  const h = def.height || 1.75;
  const u = h / 1.75; // unit scale vs a 1.75 m person
  const bulk = preset.bulk;
  const limb = preset.limb;

  const materials = {
    skin: mat(def.colors.skin, { gloss: 0.32 }),
    shirt: mat(def.colors.shirt, { gloss: 0.28 }),
    pants: mat(def.colors.pants, { gloss: 0.26 }),
    hair: mat(def.colors.hair ?? '#3B2A1E', { gloss: 0.55 }),
    accent: mat(def.colors.accent ?? '#F2F3F5', { gloss: 0.45 }),
    prop: mat('#2A2E37', { gloss: 0.6, metal: 0.3 }),
    strings: mat('#F2F3F5', { gloss: 0.1 }),
  };
  const robot = def.preset === 'robot', knight = def.preset === 'knight', runner = def.preset === 'runner';
  if (robot) {
    materials.skin = mat(def.colors.skin, { gloss: 0.75, metal: 0.55 });
    materials.shirt = mat(def.colors.shirt, { gloss: 0.65, metal: 0.4 });
    materials.pants = mat(def.colors.pants, { gloss: 0.6, metal: 0.45 });
    materials.hair = mat(def.colors.hair ?? '#4C8DFF', { emissive: def.colors.hair ?? '#4C8DFF' });
  }
  // Face and trim colours derived from the outfit, so recolouring keeps the look coherent.
  const skinC = hexToColor(def.colors.skin);
  const mix = (a: pc.Color, hex: string, k: number) => { const b = hexToColor(hex); return `#${[a.r + (b.r - a.r) * k, a.g + (b.g - a.g) * k, a.b + (b.b - a.b) * k].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('')}`; };
  const face = {
    white: mat('#FBFBF8', { gloss: 0.85 }),
    pupil: mat('#1B1D24', { gloss: 0.95 }),
    iris: mat(mix(hexToColor(def.colors.hair ?? '#3B2A1E'), '#4A6FA5', 0.45), { gloss: 0.9 }),
    shine: mat('#FFFFFF', { emissive: '#FFFFFF' }),
    blush: mat(mix(skinC, '#FF6F7D', 0.38), { gloss: 0.2 }),
    nose: mat(mix(skinC, '#B5684A', 0.16), { gloss: 0.3 }),
    mouth: mat('#7A2E35', { gloss: 0.5 }),
    sole: mat('#F4F1EA', { gloss: 0.3 }),
    shoe: mat(def.colors.accent ?? '#F2F3F5', { gloss: 0.55 }),
    trim: mat(mix(hexToColor(def.colors.pants), '#000000', 0.35), { gloss: 0.35 }),
    metal: mat('#D3D8E2', { gloss: 0.72, metal: 0.22 }),
    screen: mat('#10141C', { gloss: 0.95 }),
  };

  // Stylised proportions: a big friendly head, a short rounded body, chunky hands and shoes.
  const legLen = 0.74 * u * limb;        // hip to floor
  const footH = 0.085 * u;
  const thigh = (legLen - footH * 0.6) * 0.5, shin = (legLen - footH * 0.6) * 0.5;
  const torsoLen = 0.46 * u;
  const headR = 0.165 * u * preset.headScale;
  const shoulderW = 0.36 * u * preset.shoulder;
  const upperArm = 0.25 * u * limb, foreArm = 0.23 * u * limb;
  const thick = 0.105 * u * bulk;

  const part = (parent: pc.Entity, name: string, type: 'sphere' | 'capsule' | 'cylinder' | 'torus' | 'box' | 'cone', material: pc.StandardMaterial, s: [number, number, number], at: [number, number, number], rot?: [number, number, number], shadows = true): pc.Entity => {
    const e = new pc.Entity(name);
    e.addComponent('render', { type, material, castShadows: shadows, receiveShadows: shadows });
    // The capsule primitive is 2 units tall (1 wide): halve Y so s[1] is the real length.
    e.setLocalScale(s[0], type === 'capsule' ? s[1] / 2 : s[1], s[2]);
    e.setLocalPosition(at[0], at[1], at[2]);
    if (rot) e.setLocalEulerAngles(rot[0], rot[1], rot[2]);
    parent.addChild(e);
    return e;
  };

  const root = new pc.Entity('character');
  const hips = new pc.Entity('hips');
  hips.setLocalPosition(0, legLen, 0);
  root.addChild(hips);

  // ---- Pelvis + torso ----
  part(hips, 'pelvis', 'sphere', materials.pants, [0.32 * u * bulk, 0.2 * u, 0.23 * u * bulk], [0, 0.03 * u, 0]);
  const torso = new pc.Entity('torso');
  torso.setLocalPosition(0, 0.08 * u, 0);
  hips.addChild(torso);
  part(torso, 'belly', 'sphere', materials.shirt, [0.31 * u * bulk, 0.3 * u, 0.23 * u * bulk], [0, 0.09 * u, 0]);
  const chest = robot
    ? part(torso, 'chest', 'box', materials.shirt, [shoulderW * 1.02, torsoLen * 0.62, 0.25 * u * bulk], [0, torsoLen * 0.52, 0])
    : part(torso, 'chest', 'sphere', materials.shirt, [shoulderW * 1.05, torsoLen * 0.78, 0.26 * u * bulk], [0, torsoLen * 0.5, 0]);
  part(torso, 'belt', 'cylinder', robot ? face.metal : face.trim, [0.31 * u * bulk, 0.045 * u, 0.235 * u * bulk], [0, -0.035 * u, 0], undefined, false);
  if (!robot) part(torso, 'buckle', 'box', knight ? face.metal : materials.accent, [0.055 * u, 0.04 * u, 0.02 * u], [0, -0.035 * u, 0.116 * u * bulk], undefined, false);
  if (knight) {
    part(torso, 'breastplate', 'sphere', face.metal, [shoulderW * 0.86, torsoLen * 0.6, 0.2 * u * bulk], [0, torsoLen * 0.55, 0.05 * u], undefined, true);
    part(torso, 'emblem', 'sphere', materials.shirt, [0.07 * u, 0.08 * u, 0.02 * u], [0, torsoLen * 0.58, 0.15 * u * bulk], undefined, false);
  } else if (robot) {
    part(torso, 'core', 'cylinder', materials.hair, [0.09 * u, 0.02 * u, 0.09 * u], [0, torsoLen * 0.55, 0.13 * u * bulk], [90, 0, 0], false);
  } else {
    // Collar / shirt stripe
    part(torso, 'collar', 'torus', materials.accent, [0.16 * u, 0.09 * u, 0.15 * u], [0, torsoLen * 0.84, 0.005 * u], undefined, false);
    part(torso, 'stripe', 'box', materials.accent, [shoulderW * 0.7, 0.035 * u, 0.02 * u], [0, torsoLen * 0.44, 0.128 * u * bulk], undefined, false);
  }

  // ---- Head ----
  const neck = new pc.Entity('neck');
  neck.setLocalPosition(0, torsoLen * 0.86, 0);
  torso.addChild(neck);
  part(neck, 'neckPiece', 'cylinder', robot ? face.metal : materials.skin, [0.085 * u, 0.09 * u, 0.085 * u], [0, 0.02 * u, 0]);
  const hy = headR * 1.02 + 0.04 * u; // head centre above the neck pivot
  let head: pc.Entity;
  if (robot) {
    head = part(neck, 'head', 'box', materials.skin, [headR * 1.95, headR * 1.75, headR * 1.8], [0, hy, 0]);
    part(neck, 'screen', 'box', face.screen, [headR * 1.6, headR * 1.15, headR * 0.06], [0, hy, headR * 0.9], undefined, false);
    for (const sx of [-1, 1]) {
      part(neck, 'eye', 'box', materials.hair, [headR * 0.32, headR * 0.22, headR * 0.04], [sx * headR * 0.38, hy + headR * 0.1, headR * 0.94], undefined, false);
      part(neck, 'ear', 'cylinder', face.metal, [headR * 0.45, headR * 0.16, headR * 0.45], [sx * headR * 1.02, hy, 0], [0, 0, 90]);
    }
    part(neck, 'smile', 'box', materials.hair, [headR * 0.5, headR * 0.07, headR * 0.04], [0, hy - headR * 0.3, headR * 0.94], undefined, false);
    part(neck, 'antenna', 'cylinder', face.metal, [0.018 * u, headR * 0.7, 0.018 * u], [0, hy + headR * 1.15, 0]);
    part(neck, 'antennaTip', 'sphere', materials.hair, [0.06 * u, 0.06 * u, 0.06 * u], [0, hy + headR * 1.55, 0], undefined, false);
  } else {
    head = part(neck, 'head', 'sphere', materials.skin, [headR * 2, headR * 2.02, headR * 1.92], [0, hy, 0]);
    // cheeks / jaw fullness
    part(neck, 'jaw', 'sphere', materials.skin, [headR * 1.6, headR * 1.2, headR * 1.5], [0, hy - headR * 0.42, headR * 0.12]);
    for (const sx of [-1, 1]) {
      part(neck, 'ear', 'sphere', materials.skin, [headR * 0.3, headR * 0.42, headR * 0.2], [sx * headR * 0.98, hy - headR * 0.05, -headR * 0.05]);
      // Eye: white, iris, pupil, two shines — sits on the sphere surface, looking forward.
      const ex = sx * headR * 0.36, ey = hy + headR * 0.02, ez = headR * 0.86;
      part(neck, 'eyeWhite', 'sphere', face.white, [headR * 0.4, headR * 0.5, headR * 0.22], [ex, ey, ez], undefined, false);
      part(neck, 'iris', 'sphere', face.iris, [headR * 0.29, headR * 0.36, headR * 0.12], [ex + sx * headR * 0.01, ey - headR * 0.02, ez + headR * 0.07], undefined, false);
      part(neck, 'pupil', 'sphere', face.pupil, [headR * 0.17, headR * 0.22, headR * 0.08], [ex + sx * headR * 0.01, ey - headR * 0.02, ez + headR * 0.1], undefined, false);
      part(neck, 'shine', 'sphere', face.shine, [headR * 0.08, headR * 0.08, headR * 0.04], [ex - headR * 0.05, ey + headR * 0.07, ez + headR * 0.13], undefined, false);
      part(neck, 'brow', 'capsule', materials.hair, [headR * 0.09, headR * 0.3, headR * 0.07], [ex + sx * headR * 0.02, ey + headR * 0.36, headR * 0.86], [0, 0, 90 - sx * 10], false);
      part(neck, 'blush', 'sphere', face.blush, [headR * 0.28, headR * 0.15, headR * 0.08], [sx * headR * 0.6, hy - headR * 0.32, headR * 0.74], undefined, false);
    }
    part(neck, 'nose', 'sphere', face.nose, [headR * 0.2, headR * 0.17, headR * 0.16], [0, hy - headR * 0.2, headR * 0.98], undefined, false);
    part(neck, 'mouth', 'capsule', face.mouth, [headR * 0.08, headR * 0.26, headR * 0.06], [0, hy - headR * 0.47, headR * 0.86], [0, 0, 90], false);

    // Hair / headgear per preset
    if (knight) {
      part(neck, 'helmet', 'sphere', face.metal, [headR * 2.16, headR * 1.7, headR * 2.08], [0, hy + headR * 0.38, -headR * 0.04]);
      part(neck, 'helmetRim', 'torus', face.metal, [headR * 2.12, headR * 1.4, headR * 2.04], [0, hy + headR * 0.3, 0]);
      part(neck, 'crest', 'box', materials.shirt, [headR * 0.16, headR * 0.7, headR * 1.7], [0, hy + headR * 1.18, -headR * 0.1]);
      part(neck, 'noseGuard', 'box', face.metal, [headR * 0.12, headR * 0.5, headR * 0.1], [0, hy + headR * 0.22, headR * 1.0], undefined, false);
    } else if (runner) {
      part(neck, 'hairCap', 'sphere', materials.hair, [headR * 2.1, headR * 1.5, headR * 2.06], [0, hy + headR * 0.5, -headR * 0.1]);
      part(neck, 'hairBack', 'sphere', materials.hair, [headR * 1.9, headR * 1.6, headR * 1.3], [0, hy + headR * 0.02, -headR * 0.5]);
      part(neck, 'headband', 'torus', materials.accent, [headR * 2.1, headR * 1.3, headR * 2.08], [0, hy + headR * 0.52, 0], [8, 0, 0], false);
      part(neck, 'ponytail', 'sphere', materials.hair, [headR * 0.62, headR * 1.0, headR * 0.62], [0, hy + headR * 0.25, -headR * 1.22], [-30, 0, 0]);
      part(neck, 'tie', 'sphere', materials.accent, [headR * 0.3, headR * 0.3, headR * 0.3], [0, hy + headR * 0.68, -headR * 0.98], undefined, false);
    } else {
      // Striker: soft cap of hair with a swept fringe and side tufts.
      part(neck, 'hairCap', 'sphere', materials.hair, [headR * 2.12, headR * 1.55, headR * 2.08], [0, hy + headR * 0.5, -headR * 0.12]);
      part(neck, 'hairBack', 'sphere', materials.hair, [headR * 1.95, headR * 1.5, headR * 1.3], [0, hy + headR * 0.05, -headR * 0.5]);
      const tufts: Array<[number, number, number, number]> = [[-0.55, 0.78, 0.7, 0.55], [-0.15, 0.86, 0.78, 0.6], [0.28, 0.84, 0.76, 0.58], [0.66, 0.7, 0.62, 0.5]];
      for (const [x, y, z, s] of tufts) part(neck, 'fringe', 'sphere', materials.hair, [headR * s, headR * s * 0.75, headR * s * 0.8], [headR * x, hy + headR * y, headR * z], [0, 0, -25], false);
      for (const sx of [-1, 1]) part(neck, 'sideburn', 'sphere', materials.hair, [headR * 0.35, headR * 0.7, headR * 0.5], [sx * headR * 0.88, hy + headR * 0.2, -headR * 0.15]);
    }
  }
  // Face plate for a photo (hidden until a texture is set)
  const faceMat = new pc.StandardMaterial();
  faceMat.useLighting = true; faceMat.opacity = 1; faceMat.update();
  const facePlate = new pc.Entity('face');
  facePlate.addComponent('render', { type: 'plane', material: faceMat, castShadows: false });
  facePlate.setLocalScale(headR * 1.45, 1, headR * 1.6);
  facePlate.setLocalEulerAngles(90, 0, 0);
  facePlate.setLocalPosition(0, hy - headR * 0.08, headR * 1.08);
  facePlate.enabled = false;
  neck.addChild(facePlate);
  // Blinking: the eye whites, irises and pupils squash for a moment every few seconds.
  const blinkParts = neck.children.filter((c) => ['eyeWhite', 'iris', 'pupil', 'shine'].includes(c.name)) as pc.Entity[];
  const blinkBase = blinkParts.map((e) => e.getLocalScale().clone());

  // ---- Arms ----
  // side +1 = the character's left (+x), -1 = its right.
  const mkArm = (side: -1 | 1) => {
    const sh = new pc.Entity(side > 0 ? 'shoulderL' : 'shoulderR');
    sh.setLocalPosition(side * (shoulderW / 2 + thick * 0.2), torsoLen * 0.72, 0);
    torso.addChild(sh);
    part(sh, 'shoulderBall', 'sphere', knight ? face.metal : materials.shirt, [thick * (knight ? 1.6 : 1.35), thick * (knight ? 1.25 : 1.3), thick * (knight ? 1.5 : 1.3)], [0, -thick * 0.15, 0]);
    part(sh, 'upperArm', 'capsule', robot ? face.metal : (knight ? materials.shirt : materials.skin), [thick * 0.82, upperArm + thick * 0.4, thick * 0.82], [0, -upperArm / 2, 0]);
    if (!robot && !knight) part(sh, 'sleeve', 'cylinder', materials.shirt, [thick * 1.15, upperArm * 0.42, thick * 1.15], [0, -upperArm * 0.22, 0]);
    const el = new pc.Entity(side > 0 ? 'elbowL' : 'elbowR');
    el.setLocalPosition(0, -upperArm, 0);
    sh.addChild(el);
    part(el, 'foreArm', 'capsule', robot ? materials.skin : knight ? face.metal : materials.skin, [thick * 0.76, foreArm + thick * 0.35, thick * 0.76], [0, -foreArm / 2, 0]);
    if (!robot) part(el, 'cuff', 'cylinder', knight ? face.metal : materials.accent, [thick * 0.92, thick * 0.32, thick * 0.92], [0, -foreArm * 0.86, 0], undefined, false);
    const hand = new pc.Entity(side > 0 ? 'handL' : 'handR');
    hand.setLocalPosition(0, -foreArm, 0);
    el.addChild(hand);
    const glove = robot || knight ? face.metal : materials.skin;
    part(hand, 'palm', 'sphere', glove, [thick * 1.15, thick * 1.25, thick * 1.0], [0, -thick * 0.35, 0]);
    part(hand, 'thumb', 'sphere', glove, [thick * 0.45, thick * 0.6, thick * 0.45], [-side * thick * 0.5, -thick * 0.2, thick * 0.25], [0, 0, side * 30], false);
    return { sh, el, hand };
  };
  const L = mkArm(1), R = mkArm(-1);

  // ---- Legs ----
  const shorts = !knight && !robot;
  const mkLeg = (side: -1 | 1) => {
    const hip = new pc.Entity(side > 0 ? 'hipL' : 'hipR');
    hip.setLocalPosition(side * 0.085 * u * bulk, 0, 0);
    hips.addChild(hip);
    part(hip, 'thigh', 'capsule', materials.pants, [thick * 1.42, thigh + thick * 0.5, thick * 1.25], [0, -thigh / 2, 0]);
    const knee = new pc.Entity(side > 0 ? 'kneeL' : 'kneeR');
    knee.setLocalPosition(0, -thigh, 0);
    hip.addChild(knee);
    part(knee, 'shin', 'capsule', shorts ? materials.skin : (robot ? face.metal : materials.pants), [thick * 1.1, shin + thick * 0.3, thick * 1.1], [0, -shin / 2, 0]);
    if (shorts) part(knee, 'sock', 'cylinder', face.sole, [thick * 1.16, shin * 0.3, thick * 1.02], [0, -shin * 0.8, 0], undefined, false);
    if (knight) part(knee, 'greave', 'sphere', face.metal, [thick * 1.15, shin * 0.55, thick * 1.2], [0, -shin * 0.55, thick * 0.1]);
    // Rounded shoe with a light sole, toe forward (on an ankle joint so feet can point).
    const ankle = new pc.Entity(side > 0 ? 'ankleL' : 'ankleR');
    ankle.setLocalPosition(0, -shin, 0);
    knee.addChild(ankle);
    part(ankle, 'foot', 'sphere', robot ? materials.pants : face.shoe, [thick * 1.45, footH * 1.15, thick * 2.5], [0, -footH * 0.05, thick * 0.55]);
    part(ankle, 'sole', 'sphere', face.sole, [thick * 1.4, footH * 0.5, thick * 2.42], [0, -footH * 0.33, thick * 0.55], undefined, false);
    return { hip, knee, ankle };
  };
  const LL = mkLeg(1), RL = mkLeg(-1);
  void chest;

  // Prop in the right hand
  let prop: pc.Entity | null = null;
  if (def.prop && def.prop !== 'none') {
    prop = new pc.Entity('prop');
    if (def.prop === 'racket') {
      const handle = shape('handle', 'cylinder', materials.prop, [0.03 * u, 0.26 * u, 0.03 * u], [0, -0.1 * u, 0]);
      const grip = shape('grip', 'cylinder', materials.accent, [0.036 * u, 0.1 * u, 0.036 * u], [0, -0.02 * u, 0]);
      const frame = shape('frame', 'torus', materials.prop, [0.26 * u, 0.26 * u, 0.26 * u], [0, -0.38 * u, 0]);
      frame.setLocalEulerAngles(90, 0, 0);
      const strings = shape('strings', 'box', materials.strings, [0.2 * u, 0.2 * u, 0.004 * u], [0, -0.38 * u, 0]);
      prop.addChild(handle); prop.addChild(grip); prop.addChild(frame); prop.addChild(strings);
    } else if (def.prop === 'bat') {
      prop.addChild(shape('bat', 'cylinder', materials.prop, [0.05 * u, 0.7 * u, 0.05 * u], [0, -0.35 * u, 0]));
    } else {
      prop.addChild(shape('blade', 'box', face.metal, [0.05 * u, 0.7 * u, 0.012 * u], [0, -0.4 * u, 0]));
      prop.addChild(shape('guard', 'box', materials.prop, [0.18 * u, 0.03 * u, 0.03 * u], [0, -0.05 * u, 0]));
    }
    prop.setLocalEulerAngles(180, 0, 0); // points away from the hand, downwards at rest
    R.hand.addChild(prop);
  }

  const parts: Record<string, pc.Entity> = {
    hips, torso, neck, head, shoulderL: L.sh, shoulderR: R.sh, elbowL: L.el, elbowR: R.el,
    handL: L.hand, handR: R.hand, hipL: LL.hip, hipR: RL.hip, kneeL: LL.knee, kneeR: RL.knee, ankleL: LL.ankle, ankleR: RL.ankle,
  };
  if (prop) parts.prop = prop;

  const blinkSeed = Math.random() * 3;
  let time = 0;
  let destroyed = false;
  // Channel hipsY / hipsX are metres for a 1.75 m person with 0.9 m of thigh + shin: scale to these legs.
  const legScale = (thigh + shin) / 0.9;
  const anim = new AnimPlayer(resolveClip, styleClips('normal'));

  /** Puts the joints in a channel pose (0 everywhere = the rest pose: standing, arms down). */
  function apply(p: import('./anim/clip').Pose) {
    const j = jointRotations(p, { armRestOut: -8 });
    hips.setLocalPosition(j.hipsOffset[0] * legScale, legLen + j.hipsOffset[1] * legScale, 0);
    setQ(hips, j.hips); setQ(torso, j.torso); setQ(neck, j.head);
    setQ(L.sh, j.armL); setQ(R.sh, j.armR); setQ(L.el, j.elbowL); setQ(R.el, j.elbowR);
    setQ(LL.hip, j.legL); setQ(RL.hip, j.legR); setQ(LL.knee, j.kneeL); setQ(RL.knee, j.kneeR);
    setQ(LL.ankle, j.footL); setQ(RL.ankle, j.footR);
    if (prop) prop.setLocalEulerAngles(180 + j.prop, 0, 0);
  }

  let clipList: string[] | null = null;
  const rig: CharacterRig = {
    root, parts, materials,
    get clips() { return (clipList ??= rigClipNames(CHARACTER_CLIPS)); },
    get current() { return anim.current; },
    set current(_v: string) { /* read-only: follows the player */ },
    anim,
    play(clip, opts) {
      if (!anim.play(String(clip ?? ''), opts)) anim.play('idle', { fade: opts?.fade });
    },
    stopLayer(fade) { anim.stopLayer(fade); },
    update(dt, moveSpeed) {
      if (destroyed) return;
      time += dt;
      apply(finalPose(anim.update(dt, moveSpeed)));
      // Blink for ~0.12 s every 3.2 s (offset per character so a crowd does not blink together).
      const bt = (time + blinkSeed) % 3.2;
      const lid = bt < 0.12 ? Math.max(0.12, Math.abs(bt / 0.06 - 1)) : 1;
      for (let i = 0; i < blinkParts.length; i++) { const b = blinkBase[i]; blinkParts[i].setLocalScale(b.x, b.y * lid, b.z); }
    },
    setFace(texture) {
      if (texture) {
        faceMat.diffuseMap = texture; faceMat.update();
        facePlate.enabled = true;
      } else {
        facePlate.enabled = false;
      }
    },
    destroy() { destroyed = true; root.destroy(); },
  };
  apply({});
  return rig;
}
