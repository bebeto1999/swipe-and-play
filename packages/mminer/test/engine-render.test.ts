/**
 * Rendering, text, colour, light and object gaps: setText and live {variable} text, setColor on images
 * and models, flash, lit sprites, setLight, the 'ready' event, attachTo, shared materials and batching,
 * the Trail ribbon, follow axis locks, the post-effects clear colour and the Shooter's bullet pool.
 * Runs on a real PlayCanvas app with the null graphics device (no WebGL needed).
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import * as pc from 'playcanvas';
import type { ObjectKind, SceneObject, Vec3 } from '../src/core/schema';
import { Actor, type GameApi, type GameHooks, type PosLike, toVec3 } from '../src/runtime/api';
import { buildObject, sharedMaterialCount, type AssetProvider, type BuildContext, type Built } from '../src/runtime/world';
import { BUILTINS, builtinDefaults } from '../src/runtime/builtins';
import { fillRibbon, TRAIL_POINTS, type TrailPoint } from '../src/runtime/builtins-more';
import { PostFx } from '../src/runtime/post';
import { profileFor } from '../src/runtime/quality';
import { POST_DEFAULTS } from '../src/core/defaults';
import { applySunQuality, applySunToLight } from '../src/runtime/looks';
import type { LookSettings } from '../src/core/schema';

// ---------- a headless PlayCanvas app ----------

function fakeCanvas(): HTMLCanvasElement {
  const ctx2d = { font: '', textBaseline: '', fillStyle: '', measureText: (t: string) => ({ width: t.length * 30 }), fillText() {}, clearRect() {} };
  return { width: 64, height: 64, style: {}, getContext: () => ctx2d, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ width: 64, height: 64, left: 0, top: 0 }) } as unknown as HTMLCanvasElement;
}

let app: pc.AppBase;
const texTexts: string[] = [];
beforeAll(() => {
  // World text draws on a 2D canvas: give node one that records what was drawn.
  (globalThis as unknown as { document: unknown }).document = {
    addEventListener() {}, removeEventListener() {}, hidden: false,
    createElement: () => { const c = fakeCanvas(); const ctx = c.getContext('2d') as unknown as { fillText: (t: string) => void }; ctx.fillText = (t: string) => { texTexts.push(t); }; return c; },
  };
  const canvas = fakeCanvas();
  app = new pc.AppBase(canvas);
  const opts = new pc.AppOptions();
  opts.graphicsDevice = new pc.NullGraphicsDevice(canvas);
  opts.componentSystems = [pc.RenderComponentSystem, pc.LightComponentSystem, pc.CameraComponentSystem];
  opts.batchManager = pc.BatchManager;
  app.init(opts);
  // The null device has no texture upload; the text only needs to exist.
  (pc.Texture.prototype as unknown as { setSource: () => void }).setSource = () => {};
});

const textures = new Map<string, pc.Texture>();
const pendingModels = new Map<string, (a: pc.Asset | undefined) => void>();
const assets: AssetProvider = {
  get: () => undefined,
  url: async () => undefined,
  texture: async (id) => { if (!textures.has(id)) textures.set(id, new pc.Texture(app.graphicsDevice, { width: 4, height: 4, name: id })); return textures.get(id); },
  container: (id) => new Promise((resolve) => { pendingModels.set(id, resolve); }),
};

const vars = new Map<string, number | string | boolean>();
const fillText = (text: string) => text.replace(/\{([A-Za-z_][\w]*)\}/g, (_, k) => { const v = vars.get(k); return v === undefined ? `{${k}}` : String(v); });
const ctx = (): BuildContext => ({ app, assets, mode: '3d', quality: profileFor('high'), editor: false, fillText });

let nextId = 0;
function obj(kind: ObjectKind, extra: Partial<SceneObject> = {}): SceneObject {
  return { id: `o${++nextId}`, name: `${kind}${nextId}`, kind, parent: null, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], visible: true, tags: [], behaviours: [], ...extra } as SceneObject;
}

const actors: Actor[] = [];
const hooks: GameHooks = { log: () => {}, destroyActor: (a) => { a.dead = true; a.built.dispose(); }, now: () => 0, find: (ref) => actors.find((a) => a.id === ref || a.name === ref) ?? null };
function actor(o: SceneObject): Actor {
  const b = buildObject(ctx(), o);
  app.root.addChild(b.entity);
  const a = new Actor(b, hooks);
  actors.push(a);
  return a;
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const mats = (a: Actor) => (a.built.visual ?? a.entity).findComponents('render').flatMap((r) => (r as pc.RenderComponent).meshInstances.map((mi) => mi.material as pc.StandardMaterial));

afterEach(() => { for (const a of actors.splice(0)) if (!a.dead) a.built.dispose(); vars.clear(); texTexts.length = 0; });

// ---------- 1. text ----------

describe('world text', () => {
  it('setText redraws only when the string changes', () => {
    const a = actor(obj('text', { text: { text: 'Hello', size: 1, color: '#FFFFFF' } }));
    const tex0 = mats(a)[0].emissiveMap;
    expect(a.text).toBe('Hello');
    a.setText('Hello');
    expect(mats(a)[0].emissiveMap).toBe(tex0);
    a.setText('Bye now');
    expect(a.text).toBe('Bye now');
    expect(mats(a)[0].emissiveMap).not.toBe(tex0);
    expect(texTexts.at(-1)).toBe('Bye now');
  });

  it('fills {variable} placeholders live, redrawing when the value changes', () => {
    vars.set('score', 3);
    const a = actor(obj('text', { text: { text: 'Score: {score}', size: 1, color: '#FFFFFF' } }));
    expect(texTexts.at(-1)).toBe('Score: 3');
    const before = texTexts.length;
    a.built.tick?.(1 / 60);
    expect(texTexts.length).toBe(before); // unchanged value: no redraw
    vars.set('score', 4);
    a.built.tick?.(1 / 60);
    expect(texTexts.at(-1)).toBe('Score: 4');
    a.setText('Lives {lives}');
    vars.set('lives', 2);
    a.built.tick?.(1 / 60);
    expect(texTexts.at(-1)).toBe('Lives 2');
  });

  it('a bound text shows its variable', () => {
    vars.set('coins', 12);
    actor(obj('text', { text: { text: 'x', size: 1, color: '#FFFFFF', bind: 'coins' } }));
    expect(texTexts.at(-1)).toBe('12');
  });
});

// ---------- 2. colour and flash ----------

describe('setColor and flash', () => {
  it('tints a textured sprite through its emissive, keeping the image and the shared material', async () => {
    const a = actor(obj('sprite', { sprite: { asset: 'img', width: 1, height: 1 } }));
    const b = actor(obj('sprite', { sprite: { asset: 'img', width: 1, height: 1 } }));
    await flush();
    const shared = mats(a)[0];
    expect(mats(b)[0]).toBe(shared);
    expect(shared.emissiveMap).toBe(textures.get('img'));
    a.setColor('#FF0000');
    const own = mats(a)[0];
    expect(own).not.toBe(shared);
    expect(own.emissiveMap).toBe(textures.get('img'));
    expect([own.emissive.r, own.emissive.g, own.emissive.b]).toEqual([1, 0, 0]);
    expect([shared.emissive.r, shared.emissive.g]).toEqual([1, 1]);
    a.setColor('#00FF00');
    expect(mats(a)[0]).toBe(own); // cloned once
  });

  it('tints every mesh of a model, once it has loaded, and fires ready', async () => {
    const o = obj('model', { render: { asset: 'm1' } });
    const a = actor(o);
    expect(a.ready).toBe(false);
    const seen: string[] = [];
    a.on('ready', () => seen.push('ready'));
    a.begin();
    expect(seen).toEqual([]);
    a.setColor('#0000FF');
    // The glTF arrives: two child meshes sharing one material.
    const m = new pc.StandardMaterial();
    const root = new pc.Entity('gltf', app);
    for (const n of ['a', 'b']) { const c = new pc.Entity(n, app); c.addComponent('render', { type: 'box', material: m }); root.addChild(c); }
    const asset = { resource: { instantiateRenderEntity: () => root, animations: [] } } as unknown as pc.Asset;
    pendingModels.get('m1')!(asset);
    await flush();
    expect(a.ready).toBe(true);
    expect(seen).toEqual(['ready']);
    const ms = mats(a);
    expect(ms).toHaveLength(2);
    expect(ms[0]).toBe(ms[1]); // one clone per shared material
    expect(ms[0]).not.toBe(m);
    expect([ms[0].diffuse.r, ms[0].diffuse.g, ms[0].diffuse.b]).toEqual([0, 0, 1]);
  });

  it('other kinds are ready at once and say so when the game begins them', () => {
    const a = actor(obj('primitive', { render: { primitive: 'box' } }));
    let n = 0;
    a.on('ready', () => n++);
    expect(a.ready).toBe(true);
    a.begin(); a.begin();
    expect(n).toBe(1);
  });

  it('flash lights the object up and restores it; images flash as a silhouette', async () => {
    const box = actor(obj('primitive', { render: { primitive: 'box', material: { color: '#336699' } } }));
    box.flash('#FFFFFF', 0.2);
    expect(box.flashing).toBe(true);
    const m = mats(box)[0];
    expect(m.emissive.r).toBe(1);
    box.stepFlash(0.1);
    expect(m.emissive.r).toBeCloseTo(0.5, 5);
    box.stepFlash(0.2);
    expect(box.flashing).toBe(false);
    expect(m.emissive.r).toBe(0);

    const spr = actor(obj('sprite', { sprite: { asset: 'img2', width: 1, height: 1 } }));
    await flush();
    spr.flash('#FF0000', 0.1);
    const sm = mats(spr)[0];
    expect(sm.emissiveMap).toBeNull();
    expect(sm.opacityMap).toBe(textures.get('img2'));
    spr.stepFlash(0.2);
    expect(sm.emissiveMap).toBe(textures.get('img2'));
    expect(sm.emissive.g).toBe(1);
  });
});

// ---------- 3. lit sprites ----------

describe('lit sprites', () => {
  it('a lit sprite uses lighting with its image as the diffuse map; tinting goes to the diffuse', async () => {
    const a = actor(obj('sprite', { sprite: { asset: 'img3', width: 1, height: 1, lit: true } }));
    await flush();
    const m = mats(a)[0];
    expect(m.useLighting).toBe(true);
    expect(m.diffuseMap).toBe(textures.get('img3'));
    expect(m.twoSidedLighting).toBe(true);
    a.setColor('#808080');
    expect(mats(a)[0].diffuse.r).toBeCloseTo(128 / 255, 5);
  });
});

// ---------- 4. lights ----------

describe('setLight', () => {
  it('changes and reads back a light', () => {
    const a = actor(obj('light', { light: { type: 'point', color: '#FFFFFF', intensity: 1, shadows: false, range: 5 } }));
    a.setLight({ intensity: 2.5, color: '#FF8800', range: 12 });
    const l = a.light!;
    expect(l.intensity).toBe(2.5);
    expect(l.range).toBe(12);
    expect(l.color.toLowerCase()).toBe('#ff8800');
    a.setLight({ on: false });
    expect(a.light!.on).toBe(false);
    expect(actor(obj('primitive')).light).toBeNull();
  });
});

// ---------- 6. attachTo ----------

describe('attachTo', () => {
  it('parents keeping the world position, moves with the parent, detaches, refuses loops', () => {
    const p = actor(obj('primitive', { position: [5, 0, 0], scale: [2, 2, 2] }));
    const c = actor(obj('primitive', { position: [6, 1, 0] }));
    expect(c.attachTo(p)).toBe(true);
    expect(c.parent).toBe(p);
    expect(c.position[0]).toBeCloseTo(6, 5);
    expect(c.scale[0]).toBeCloseTo(0.5, 5); // world size kept under a 2x parent
    p.setPosition(10, 0, 0);
    expect(c.position[0]).toBeCloseTo(11, 5);
    expect(p.attachTo(c)).toBe(false);
    expect(c.attachTo(null)).toBe(true);
    expect(c.parent).toBeNull();
    expect(c.entity.parent).toBe(app.root);
    expect(c.position[0]).toBeCloseTo(11, 5);
  });
});

// ---------- 7. shared materials and batching ----------

describe('shared materials and batching', () => {
  it('300 identical spheres share one material; setColor still tints one alone', () => {
    const before = sharedMaterialCount(app);
    const crowd = Array.from({ length: 300 }, () => actor(obj('primitive', { render: { primitive: 'sphere', material: { color: '#E0457B' }, batch: true } })));
    expect(sharedMaterialCount(app) - before).toBe(1);
    const first = mats(crowd[0])[0];
    expect(crowd.every((a) => mats(a)[0] === first)).toBe(true);
    crowd[7].setColor('#00FF00');
    expect(mats(crowd[7])[0]).not.toBe(first);
    expect(mats(crowd[8])[0]).toBe(first);
    expect(crowd[0].entity.render!.batchGroupId).toBeGreaterThanOrEqual(0);
  });

  it('objects without Batch stay out of the batch group', () => {
    const a = actor(obj('primitive', { render: { primitive: 'box' } }));
    expect(a.entity.render!.batchGroupId).toBe(-1);
  });
});

// ---------- 8. trail ----------

describe('Trail', () => {
  it('builds a camera-facing ribbon that fades with age and collapses unused vertices', () => {
    const pts: TrailPoint[] = Array.from({ length: 8 }, () => ({ x: 0, y: 0, z: 0, t: 0 }));
    // Moving along +x, seen from the front (view along -z): the ribbon spreads along y.
    pts[0] = { x: 0, y: 0, z: 0, t: 0 }; pts[1] = { x: 1, y: 0, z: 0, t: 0.5 }; pts[2] = { x: 2, y: 0, z: 0, t: 1 };
    const pos = new Float32Array(8 * 6), col = new Uint8ClampedArray(8 * 8);
    expect(fillRibbon(pts, 3, 1, 1, 0.4, false, [0, 0, -1], pos, col)).toBe(3);
    expect(Math.abs(pos[1 * 6 + 1] - pos[1 * 6 + 4])).toBeCloseTo(0.4, 5);
    expect(pos[1 * 6 + 2]).toBeCloseTo(0, 5);
    expect(col[0 * 8 + 3]).toBe(0);      // oldest: fully faded
    expect(col[1 * 8 + 3]).toBe(128);    // half way
    expect(col[2 * 8 + 3]).toBe(255);    // newest
    expect(col[5 * 8 + 3]).toBe(0);      // unused
    expect(pos[5 * 6]).toBeCloseTo(2, 5); // collapsed onto the last point
  });

  it('is in the library and runs on a live entity without leaking meshes per frame', () => {
    expect(BUILTINS.trail.label).toBe('Trail');
    expect(TRAIL_POINTS).toBeGreaterThan(8);
    const a = actor(obj('primitive'));
    const game = { time: 0, camera: null } as unknown as GameApi;
    const inst = BUILTINS.trail.create(a, builtinDefaults('trail'), game);
    for (let i = 0; i < 120; i++) { (game as { time: number }).time = i / 60; a.setPosition(i * 0.05, 0, 0); inst.update?.(1 / 60); }
    const trails = app.root.children.filter((c) => c.name === 'trail');
    expect(trails).toHaveLength(1);
    expect((trails[0] as pc.Entity).enabled).toBe(true);
    inst.destroy?.();
    expect(app.root.children.filter((c) => c.name === 'trail')).toHaveLength(0);
  });
});

// ---------- 9. follow axis locks ----------

describe('Follow axis locks', () => {
  it('an axis switched off stays put', () => {
    const target = actor(obj('primitive', { name: 'Player' } as Partial<SceneObject>));
    const cam = actor(obj('primitive', { position: [0, 5, 8] }));
    const game = { find: (n: string) => (n === 'Player' ? target : null) } as unknown as GameApi;
    const inst = BUILTINS.follow.create(cam, { ...builtinDefaults('follow'), smooth: 0, lookAt: false, followY: false }, game);
    target.setPosition(3, 10, 2);
    inst.update?.(1 / 60);
    expect(cam.position[0]).toBeCloseTo(3, 5);
    expect(cam.position[1]).toBeCloseTo(5, 5); // Y locked
    expect(cam.position[2]).toBeCloseTo(10, 5);
  });
});

// ---------- 10. clear colour under post effects ----------

describe('post effects clear colour', () => {
  it('puts the linear equivalent of the sRGB clear colour on the camera, and gives it back when off', () => {
    const cam = new pc.Entity('cam', app);
    cam.addComponent('camera', { clearColor: new pc.Color(0.5, 0.25, 0.1, 1) });
    app.root.addChild(cam);
    const post = new PostFx(app);
    // The null device cannot build a CameraFrame; stand in for one so the colour logic runs.
    (post as unknown as { frame: unknown }).frame = { destroy() {} };
    (post as unknown as { entity: pc.Entity }).entity = cam;
    post.update(0);
    const c = cam.camera!.clearColor;
    expect(c.r).toBeCloseTo(new pc.Color().linear(new pc.Color(0.5, 0.25, 0.1)).r, 6);
    expect(c.r).toBeLessThan(0.3);
    post.update(0); // no double conversion
    expect(c.r).toBeCloseTo(0.214, 2);
    cam.camera!.clearColor = new pc.Color(1, 1, 1, 1); // a look sets a new (sRGB) colour
    post.update(0);
    expect(cam.camera!.clearColor.r).toBeCloseTo(1, 5);
    cam.camera!.clearColor = new pc.Color(0.5, 0.5, 0.5, 1);
    post.update(0);
    post.detach();
    expect(cam.camera!.clearColor.r).toBeCloseTo(0.5, 5);
    void POST_DEFAULTS;
    cam.destroy();
  });
});

// ---------- 11. shooter pool ----------

describe('Shooter bullet pool', () => {
  it('reuses spent bullets instead of spawning a new one per shot', () => {
    const bulletTpl = actor(obj('primitive', { name: 'Bullet' } as Partial<SceneObject>));
    let spawned = 0, time = 0;
    const game = {
      get time() { return time; }, input: { pointer: { x: 0, y: 0, down: false } }, camera: { entity: { camera: { projection: pc.PROJECTION_PERSPECTIVE } } },
      spawn: (_n: string, at?: PosLike) => { spawned++; const a = actor(obj('primitive', { name: `Bullet ${spawned}`, position: at ? toVec3(at) as Vec3 : [0, 0, 0] } as Partial<SceneObject>)); return a; },
      sound() {}, find: () => null, byTag: () => [], actors,
    } as unknown as GameApi;
    const gun = actor(obj('primitive'));
    gun.emit = () => {};
    const inst = BUILTINS.shooter.create(gun, { ...builtinDefaults('shooter'), rate: 10, life: 0.25 }, game);
    for (let i = 0; i < 180; i++) { time += 1 / 60; inst.update?.(1 / 60); }
    // 3 s at 10 shots a second with bullets living 0.25 s: about 3 alive at once.
    expect(spawned).toBeLessThanOrEqual(5);
    expect(spawned).toBeGreaterThanOrEqual(2);
    void bulletTpl;
  });
});

// ---------- 6b. spawning a template with children ----------

describe('spawning a template that has children', () => {
  it('copies the whole hierarchy with new ids, and removing the copy removes its children', async () => {
    const { Game } = await import('../src/runtime/game');
    const tpl = obj('primitive', { name: 'Tank', position: [0, -50, 0], visible: false });
    const turret = obj('primitive', { name: 'Turret', parent: tpl.id, position: [0, 1, 0] });
    const barrel = obj('primitive', { name: 'Barrel', parent: turret.id, position: [0, 0, 1] });
    const project = { id: 'p', mode: '3d', scenes: [], screens: [], variables: [], assets: [], scripts: [], settings: { quality: { mode: 'fixed', tier: 'high' } } } as unknown as import('../src/core/schema').Project;
    const game = new Game({} as HTMLElement, project, { headless: true });
    game.app = app as pc.Application;
    (game as unknown as { assets: AssetProvider }).assets = assets;
    game.scene = { id: 's', name: 'S', look: 'flat', objects: [tpl, turret, barrel], rules: [], hud: [], gravity: 9.8, floorY: 0 } as unknown as import('../src/core/schema').Scene;
    const copy = game.spawnFrom(tpl, [4, 0, 0]);
    expect(game.actors).toHaveLength(3);
    const [t2, b2] = [game.actors[1], game.actors[2]];
    expect(copy.visible).toBe(true);
    expect(t2.built.obj.parent).toBe(copy.id);
    expect(b2.built.obj.parent).toBe(t2.id);
    expect(t2.id).not.toBe(turret.id);
    expect(t2.entity.parent).toBe(copy.entity);
    expect(b2.position[0]).toBeCloseTo(4, 5);
    expect(b2.position[1]).toBeCloseTo(1, 5);
    expect(b2.position[2]).toBeCloseTo(1, 5);
    copy.destroy();
    expect(game.actors).toHaveLength(0);
    expect(t2.dead && b2.dead).toBe(true);
  });
});

describe('rotation and material extras', () => {
  it('rotateLocal turns about the object\'s own axis, quaternion round-trips', () => {
    const a = actor(obj('primitive', { render: { primitive: 'box', material: { color: '#FFFFFF' } } }));
    a.setRotation(90, 0, 0);            // own Y now points along world Z
    a.rotateLocal('y', 90);
    const up = a.entity.up; // own Y stays along world Z after a turn about it
    expect(Math.abs(up.z)).toBeCloseTo(1, 4);
    const q = a.quaternion;
    a.setRotation(0, 0, 0);
    a.setQuaternion(q[0], q[1], q[2], q[3]);
    expect(a.entity.up.z).toBeCloseTo(up.z, 4);
    a.setRotation(0, 0, 0);
    a.rotateWorld('y', 90);
    expect(a.entity.forward.x).toBeCloseTo(-1, 4);
  });

  it('setLocalPosition / setLocalRotation place a child relative to its parent', () => {
    const parent = actor(obj('primitive')), kid = actor(obj('primitive'));
    parent.entity.addChild(kid.entity);
    parent.setPosition(10, 0, -5);
    kid.setLocalPosition(0, 1, 0);
    expect(kid.localPosition).toEqual([0, 1, 0]);
    expect(kid.position[0]).toBeCloseTo(10, 5);
    expect(kid.position[1]).toBeCloseTo(1, 5);
    expect(kid.position[2]).toBeCloseTo(-5, 5);
    parent.setPosition(20, 0, -50);       // the child rides along
    expect(kid.position[0]).toBeCloseTo(20, 5);
    expect(kid.position[2]).toBeCloseTo(-50, 5);
    parent.setRotation(0, 90, 0);
    kid.setLocalRotation(0, 90, 0);
    expect(kid.localRotation[1]).toBeCloseTo(90, 4);
    expect(Math.abs(kid.yaw)).toBeCloseTo(180, 3);   // 90 from the parent + 90 of its own
  });

  it('setMaterial changes gloss and metalness on this object only', () => {
    const spec = { render: { primitive: 'sphere' as const, material: { color: '#808080' } } };
    const a = actor(obj('primitive', spec)), b = actor(obj('primitive', spec));
    a.setMaterial({ gloss: 0.9, metalness: 0.4, glow: '#FF0000', glowStrength: 2 });
    const ma = a.entity.findComponents('render').flatMap((r) => (r as pc.RenderComponent).meshInstances)[0].material as pc.StandardMaterial;
    const mb = b.entity.findComponents('render').flatMap((r) => (r as pc.RenderComponent).meshInstances)[0].material as pc.StandardMaterial;
    expect(ma.gloss).toBeCloseTo(0.9);
    expect(ma.metalness).toBeCloseTo(0.4);
    expect(ma.emissive.r).toBeCloseTo(1);
    expect(ma.emissiveIntensity).toBe(2);
    expect(mb.gloss).not.toBeCloseTo(0.9);
    expect(ma).not.toBe(mb);
  });
});

describe('model colliders fit the real mesh', () => {
  it('a mesh off its origin and smaller than a unit box gets a collider around it', async () => {
    const { fitColliderToMesh } = await import('../src/runtime/world');
    const root = new pc.Entity('model root');
    app.root.addChild(root);
    root.setLocalScale(2, 2, 2);
    const inst = new pc.Entity('inst');
    const part = new pc.Entity('part');
    part.addComponent('render', { type: 'box' });
    part.setLocalPosition(0, 0.5, 0.25);
    part.setLocalScale(0.4, 0.3, 0.2);
    inst.addChild(part);
    root.addChild(inst);
    const built = { obj: obj('model'), entity: root, collider: { shape: 'box', half: [1, 1, 1], radius: 1, height: 2, offset: [0, 1, 0] }, dispose() {} } as unknown as Built;
    let told = 0;
    built.onCollider = () => { told++; };
    expect(fitColliderToMesh(built, inst)).toBe(true);
    // Box mesh is 1 unit: part is 0.4 × 0.3 × 0.2 at (0, 0.5, 0.25), then the root scales by 2.
    expect(built.collider.half[0]).toBeCloseTo(0.4, 5);
    expect(built.collider.half[1]).toBeCloseTo(0.3, 5);
    expect(built.collider.half[2]).toBeCloseTo(0.2, 5);
    expect(built.collider.offset[1]).toBeCloseTo(1.0, 5);
    expect(built.collider.offset[2]).toBeCloseTo(0.5, 5);
    expect(told).toBe(1);
    root.destroy();
  });
});

// 2026-12-29: a slow phone lowers the quality in the middle of a run; the sun turned with it and two games went nearly black.
describe('the sun when the quality changes', () => {
  it('keeps its own angle, colour and strength; only its shadows follow the quality', () => {
    const sun = new pc.Entity('sun', app);
    sun.addComponent('light', { type: 'directional' });
    const look = { sun: '#FFF1DC', sunIntensity: 1.25, sunAngle: [50, 20], shadows: true } as unknown as LookSettings;
    applySunToLight(sun, look, profileFor('high'));
    expect(sun.light!.castShadows).toBe(true);
    // The scene's own sun, and what a script made of it.
    sun.setLocalEulerAngles(-145, 25, 10);
    sun.light!.intensity = 0.4;
    const was = sun.getLocalRotation().clone();
    applySunQuality(sun, look, profileFor('low'));
    expect(sun.getLocalRotation().equals(was)).toBe(true);
    expect(sun.light!.intensity).toBe(0.4);
    expect(sun.light!.castShadows).toBe(false);
    expect(sun.light!.shadowResolution).toBe(profileFor('low').shadowResolution);
    applySunQuality(sun, look, profileFor('medium'));
    expect(sun.light!.castShadows).toBe(true);
    applySunQuality(new pc.Entity('no light', app), look, profileFor('low'));
  });
});
