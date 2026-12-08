import { uid } from './ids';
import type {
  Asset, BehaviourRef, LookId, LookSettings, ObjectKind, PhysicsDef, PostSettings, Project, ProjectSettings,
  Scene, SceneObject, Screen, Script, Vec3, Variable,
} from './schema';

export const LOOKS: Record<LookId, LookSettings> = {
  sunny: {
    sky: '#8CC1EC', horizon: '#DCEBF7', sun: '#FFF4D6', sunIntensity: 2.2, sunAngle: [52, 35],
    ambient: '#B9C8D9', shadows: true, fog: true, fogColor: '#C9DDF0', fogStart: 40, fogEnd: 140,
    exposure: 1.0, toneMapping: 'aces',
  },
  night: {
    sky: '#0B1230', horizon: '#2A2F6B', sun: '#9FB4FF', sunIntensity: 0.9, sunAngle: [40, -60],
    ambient: '#30365A', shadows: true, fog: true, fogColor: '#121838', fogStart: 25, fogEnd: 90,
    exposure: 1.1, toneMapping: 'filmic',
  },
  neon: {
    sky: '#12031F', horizon: '#3A0B5C', sun: '#FF5FD2', sunIntensity: 1.4, sunAngle: [35, 120],
    ambient: '#4A1E6E', shadows: false, fog: true, fogColor: '#2A0A45', fogStart: 15, fogEnd: 70,
    exposure: 1.3, toneMapping: 'aces',
  },
  studio: {
    sky: '#E9ECF1', horizon: '#FFFFFF', sun: '#FFFFFF', sunIntensity: 1.8, sunAngle: [60, 20],
    ambient: '#CFD4DC', shadows: true, fog: false, fogColor: '#FFFFFF', fogStart: 50, fogEnd: 200,
    exposure: 1.0, toneMapping: 'linear',
  },
  flat: {
    sky: '#1E2128', horizon: '#1E2128', sun: '#FFFFFF', sunIntensity: 0, sunAngle: [90, 0],
    ambient: '#FFFFFF', shadows: false, fog: false, fogColor: '#000000', fogStart: 50, fogEnd: 200,
    exposure: 1.0, toneMapping: 'linear',
  },
};

export const LOOK_NAMES: Record<LookId, string> = {
  sunny: 'Sunny', night: 'Night', neon: 'Neon', studio: 'Studio', flat: 'Flat (2D)',
};

/** Post effects a scene gets when they are switched on (all neutral except a soft glow and vignette). */
export const POST_DEFAULTS: PostSettings = {
  enabled: false, bloom: 0.35, bloomThreshold: 0.8, vignette: 0.3, saturation: 1.05, contrast: 1.05,
  brightness: 1, fringing: 0, sharpen: 0,
};

/** One-tap starting points for the post effects. */
export const POST_PRESETS: Record<'soft' | 'glow' | 'neon' | 'cinematic' | 'retro', { name: string; settings: Omit<PostSettings, 'enabled'> }> = {
  soft: { name: 'Soft', settings: { bloom: 0.25, bloomThreshold: 0.9, vignette: 0.25, saturation: 1.05, contrast: 1.0, brightness: 1.02, fringing: 0, sharpen: 0 } },
  glow: { name: 'Glow', settings: { bloom: 0.6, bloomThreshold: 0.7, vignette: 0.3, saturation: 1.15, contrast: 1.08, brightness: 1, fringing: 0, sharpen: 0.2 } },
  neon: { name: 'Neon', settings: { bloom: 0.9, bloomThreshold: 0.5, vignette: 0.45, saturation: 1.3, contrast: 1.15, brightness: 1, fringing: 0.25, sharpen: 0.2, tonemap: 'aces' } },
  cinematic: { name: 'Cinematic', settings: { bloom: 0.35, bloomThreshold: 0.9, vignette: 0.55, saturation: 0.9, contrast: 1.2, brightness: 0.98, fringing: 0.15, sharpen: 0.1, tonemap: 'filmic' } },
  retro: { name: 'Retro', settings: { bloom: 0.45, bloomThreshold: 0.6, vignette: 0.6, saturation: 0.75, contrast: 1.25, brightness: 1.05, fringing: 0.5, sharpen: 0, tonemap: 'neutral' } },
};

/** The scene's post settings with every field present, or null when they are off. */
export function resolvePost(scene: Pick<Scene, 'post'>): PostSettings | null {
  const p = scene.post;
  if (!p || !p.enabled) return null;
  return { ...POST_DEFAULTS, ...p };
}

export function defaultSettings(): ProjectSettings {
  return {
    quality: { mode: 'auto', tier: 'medium' },
    splash: true,
    budgetMB: 10,
    orientation: 'portrait',
    storePackage: false,
    developer: false,
  };
}

export function defaultPhysics(body: PhysicsDef['body'] = 'none', shape: PhysicsDef['shape'] = 'box'): PhysicsDef {
  return { body, shape, mass: 1, bounce: 0.3, friction: 0.5, drag: 0, gravityScale: 1 };
}

export function newBehaviour(kind: 'builtin' | 'script', ref: string, name: string, settings: Record<string, number | string | boolean> = {}): BehaviourRef {
  return { id: uid('b'), kind, ref, name, on: true, settings };
}

export function newObject(kind: ObjectKind, name: string, position: Vec3 = [0, 0, 0]): SceneObject {
  const o: SceneObject = {
    id: uid('o'), name, kind, parent: null,
    position, rotation: [0, 0, 0], scale: [1, 1, 1],
    visible: true, tags: [], behaviours: [],
  };
  switch (kind) {
    case 'primitive':
      o.render = { primitive: 'box', material: { color: '#F2B33D' }, castShadows: true, receiveShadows: true };
      o.physics = defaultPhysics('static', 'box');
      break;
    case 'model':
      o.render = { material: {}, castShadows: true, receiveShadows: true };
      o.physics = defaultPhysics('static', 'box');
      break;
    case 'character':
      o.character = { preset: 'striker', colors: { skin: '#E8B894', shirt: '#F2B33D', pants: '#2F5AA8', hair: '#3B2A1E' }, height: 1.75, prop: 'none' };
      o.physics = { ...defaultPhysics('kinematic', 'capsule'), radius: 0.35 };
      o.behaviours = [
        newBehaviour('builtin', 'mover', 'Character mover', { run: 7, dash: 12, stayOnOwnHalf: true }),
        newBehaviour('builtin', 'animator', 'Animator', {}),
      ];
      break;
    case 'sprite':
      o.sprite = { color: '#F2B33D', width: 1, height: 1 };
      o.physics = { ...defaultPhysics('none', 'box'), lockZ: true, lockRotation: true };
      break;
    case 'text':
      o.text = { text: 'Text', size: 0.5, color: '#F2F3F5', align: 'center' };
      break;
    case 'light':
      o.light = { type: 'point', color: '#FFFFFF', intensity: 1.5, shadows: false, range: 12 };
      o.position = [position[0], position[1] + 3, position[2]];
      break;
    case 'camera':
      o.camera = { fov: 50, ortho: false, orthoHeight: 6, near: 0.1, far: 300, main: false };
      // A camera added without a position gets a useful default view.
      if (position.every((v) => v === 0)) { o.position = [0, 6, 10]; o.rotation = [-25, 0, 0]; }
      break;
    case 'effect':
      o.effect = { type: 'sparkle', color: '#FFD27A', color2: '#FFFFFF', rate: 20, count: 30, size: 0.08, life: 1, speed: 1.5, autoplay: true };
      break;
    case 'sound':
      o.sound = { preset: 'point', volume: 0.8, loop: false, autoplay: false };
      break;
    case 'marker':
      o.marker = { tag: 'spawn', color: '#E05A5A' };
      break;
    case 'screen':
      break;
    case 'group':
      break;
  }
  return o;
}

export function newScene(name: string, mode?: Scene['mode']): Scene {
  const scene: Scene = {
    id: uid('s'), name, mode, look: mode === '2d' ? 'flat' : 'sunny', objects: [], rules: [], hud: [],
    gravity: 9.81, floorY: 0, transition: 'fade',
  };
  const cam = newObject('camera', 'Camera');
  cam.camera!.main = true;
  if (mode === '2d') {
    cam.camera!.ortho = true;
    cam.position = [0, 0, 10];
    cam.rotation = [0, 0, 0];
  }
  const sun = newObject('light', 'Sun light', [0, 10, 0]);
  sun.light = { type: 'directional', color: '#FFF4D6', intensity: 2, shadows: mode !== '2d' };
  sun.rotation = [-52, 35, 0];
  scene.objects.push(cam, sun);
  if (mode !== '2d') {
    const ground = newObject('primitive', 'Ground', [0, -0.05, 0]);
    ground.render = { primitive: 'box', material: { color: '#58A77D' }, receiveShadows: true, castShadows: false };
    ground.scale = [30, 0.1, 30];
    ground.physics = defaultPhysics('static', 'box');
    scene.objects.push(ground);
  }
  return scene;
}

export function newScreen(name: string, kind: Screen['kind'] = 'overlay'): Screen {
  return { id: uid('sc'), name, kind, elements: [], background: kind === 'overlay' ? 'rgba(20,22,27,0.7)' : undefined, pausesGame: kind === 'overlay' };
}

export function newVariable(name: string, value: number | string | boolean = 0, saved = false): Variable {
  return { name, type: typeof value as Variable['type'], value, saved };
}

export function newScript(name: string, from: Script['from'], source: string): Script {
  const now = Date.now();
  return { id: uid('scr'), name, from, lang: 'js', source, settings: [], createdAt: now, updatedAt: now };
}

export function newAsset(name: string, kind: Asset['kind'], source: Asset['source'], bytes = 0, meta: Record<string, unknown> = {}): Asset {
  return { id: uid('a'), name, kind, source, bytes, meta, createdAt: Date.now() };
}

export function newProject(name: string, mode: Project['mode'] = '3d'): Project {
  const scene = newScene('Main', mode === '2d' ? '2d' : undefined);
  const now = Date.now();
  return {
    v: 1, id: uid('p'), name, mode, start: scene.id,
    scenes: [scene], screens: [], variables: [], assets: [], scripts: [],
    settings: defaultSettings(), createdAt: now, updatedAt: now,
  };
}

/** Deep clone through JSON: project documents are plain data by design. */
export function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
