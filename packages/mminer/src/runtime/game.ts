/**
 * The running game: one PlayCanvas app, the current scene's actors, physics, rules, screens.
 * Used by the play test (in a sandboxed iframe), by exports, and headlessly by script tests.
 */
import * as pc from 'playcanvas';
import { searchClips } from './anim';
import { createDiscWorld } from './discs';
import type { Action, Asset, BehaviourRef, Project, QualityTier, Rule, Scene, SceneObject, Vec3 } from '../core/schema';
import { findScene, sceneMode } from '../core/schema';
import { clone } from '../core/defaults';
import { uid } from '../core/ids';
import { Actor, BEAT, withActorLookup, type BehaviourInstance, type GameApi, type GameHooks, type InputState, type PosLike, toVec3 } from './api';
import { AudioEngine } from './audio';
import { BUILTINS, builtinDefaults } from './builtins';
import type { BootOptions, FromRuntime, LogEntry, LogKind } from './bridge';
import { InputManager, type SwipeEvent } from './input';
import { applySunQuality, applySunToLight, createLookHandles, resolveLook, type LookHandles } from './looks';
import { OverlayLayer } from './overlays';
import { PhysicsWorld, boxCorners, isTumbler, rotatedOffset, setBodyRotation, type Body } from './physics';
import { attachPhysicsApi } from './physics-api';
import { CirclePile } from './circle-pile';
import { awaySeconds, savedAtOf, stampSave, wallSeconds } from './clock';
import { attachMaskApi } from './mask';
import { pickTop, rayMeshInstance } from './picking';
import { lowerTier, pickTier, profileFor, type QualityProfile } from './quality';
import { PostFx, type PostPulse } from './post';
import { resolvePost } from '../core/defaults';
import { Music } from './music';
import { RuleEngine, applyVarAction, pressAt, type RuleContext } from './rules';
import { compileScript, instantiate, type ScriptFactory } from './scripts';
import { Fx, type BurstOptions, type Ease, type PopTextOptions } from './fx';
import { buildObject, worldBounds, type AssetProvider, type Built } from './world';
import { initDecoders } from './decoders';
import { libsFor, preloadLibs } from './libs';
import { createWorld2D, type World2DOptions } from './vehicle2d';
import { TouchControls } from './touch-controls';
import { Autoplayer } from './autoplay';
import { FEED_MODE_VAR, FEED_NEXT_LEVEL_DELAY, FeedController, feedApiOf, isResultsScene, isResultsScreen, needsVerticalInput, type FeedGame, type FeedMode, type Insets, type SapLike } from './feed';

export interface GameOptions extends BootOptions {
  onMessage?: (m: FromRuntime) => void;
}

class RuntimeAssets implements AssetProvider {
  private textures = new Map<string, Promise<pc.Texture | undefined>>();
  private containers = new Map<string, Promise<pc.Asset | undefined>>();
  constructor(private app: pc.AppBase, private project: Project, private blobs: Record<string, string>) {}
  get(id: string): Asset | undefined { return this.project.assets.find((a) => a.id === id); }
  async url(id: string): Promise<string | undefined> {
    const a = this.get(id);
    if (!a) return undefined;
    return this.blobs[id] ?? (a.meta.url as string | undefined);
  }
  texture(id: string): Promise<pc.Texture | undefined> {
    if (!this.textures.has(id)) {
      this.textures.set(id, (async () => {
        const url = await this.url(id);
        if (!url) return undefined;
        return new Promise<pc.Texture | undefined>((resolve) => {
          const asset = new pc.Asset(`tex-${id}`, 'texture', { url, filename: `${id}.png` });
          asset.once('load', () => resolve(asset.resource as pc.Texture));
          asset.once('error', () => resolve(undefined));
          this.app.assets.add(asset);
          this.app.assets.load(asset);
        });
      })());
    }
    return this.textures.get(id)!;
  }
  container(id: string): Promise<pc.Asset | undefined> {
    if (!this.containers.has(id)) {
      this.containers.set(id, (async () => {
        const url = await this.url(id);
        if (!url) return undefined;
        return new Promise<pc.Asset | undefined>((resolve) => {
          this.app.assets.loadFromUrlAndFilename(url, `${id}.${this.get(id)?.meta.format === 'gltf' ? 'gltf' : 'glb'}`, 'container', (err, asset) => resolve(err || !asset ? undefined : asset));
        });
      })());
    }
    return this.containers.get(id)!;
  }
  /** Resolves once every picture and model asked for so far has loaded (or failed), or after ms at most. */
  settled(ms: number): Promise<void> {
    const all = Promise.all([...this.textures.values(), ...this.containers.values()]).then(() => undefined);
    return Promise.race([all, new Promise<void>((r) => setTimeout(r, ms))]);
  }
}

/** In a feed, how long (ms) a start waits at most for the scene's pictures and models before it runs. */
const FEED_ASSET_WAIT_MS = 4000;

export class Game implements GameHooks {
  app!: pc.Application;
  canvas!: HTMLCanvasElement;
  assets!: RuntimeAssets;
  input!: InputManager;
  audio = new AudioEngine();
  music: Music;
  overlays!: OverlayLayer;
  /** On-screen joysticks, look pads and buttons scripts ask for (game.joystick, game.lookPad, game.touchButton). */
  controls = new TouchControls(() => this.api.screen);
  physics = new PhysicsWorld();
  rules!: RuleEngine;
  look!: LookHandles;
  actors: Actor[] = [];
  byId = new Map<string, Actor>();
  scene!: Scene;
  sceneId = '';
  vars = new Map<string, number | string | boolean>();
  time = 0;
  dt = 0;
  timeScale = 1;
  paused = false;
  /** Held by a game feed: no ticks, no drawing, no sound (before its first start, or while the player peeks at the next card). */
  held = false;
  /** The game feed driving this game (Swipe & Play), or null. */
  feed: FeedController | null = null;
  private autoplayer: Autoplayer | null = null;
  /** In a feed: this scene's round already ended (its results screen came), and the next level is loading. */
  private feedRoundDone = false;
  started = false;
  destroyed = false;
  tier: QualityTier;
  quality: QualityProfile;
  showColliders = false;
  fx!: Fx;
  /** Bloom, vignette and grading (null when headless). */
  postFx: PostFx | null = null;
  /** Studio play test: the game is paused and a tap opens the object in the Inspector. */
  editMode = false;
  /** Browsers refuse vibration until the player has touched the screen. */
  private gestured = false;
  /**
   * Buzzes the phone, only once the page has had a real user gesture (the browser's own sticky
   * activation where it reports one): before that, browsers block the call and log an error each time.
   */
  vibrate(ms: number) {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    const ua = (navigator as unknown as { userActivation?: { hasBeenActive?: boolean } }).userActivation;
    const active = ua && typeof ua.hasBeenActive === 'boolean' ? ua.hasBeenActive : this.gestured;
    if (!active || !(ms > 0)) return;
    try { navigator.vibrate(Math.min(1000, ms)); } catch { /* ignore */ }
  }
  logs: LogEntry[] = [];
  api: GameApi;
  cameraActor: Actor | null = null;
  private sunEntity: pc.Entity | null = null;
  private timers: Array<{ name: string; at: number }> = [];
  private waits: Array<{ at: number; fn: () => void }> = [];
  private slowUntil = 0;
  private slowFactor = 1;
  private inputState: InputState = { swipe: null, tapped: null, pointer: { x: 0, y: 0, down: false }, keys: new Set() };
  private fpsFrames = 0; private fpsTime = 0; private lowFpsTime = 0; private fps = 60;
  private fade: HTMLElement | null = null;
  private resizeObs: ResizeObserver | null = null;
  private pendingScene: string | null = null;
  /** The next scene to load is a new run ("Play from the start"): the music begins anew with it. */
  private freshRun = false;
  /** The beat when the last finger came down, for "Right on the beat". */
  private pressed: RuleContext['pressed'];
  /** Listeners on the page, taken off with the game. */
  private offs: Array<() => void> = [];
  private buildToken = 0;
  private touchingPrev = new Set<string>();
  private touchingNow = new Set<string>();

  constructor(public container: HTMLElement, public project: Project, public opts: GameOptions = {}) {
    // A feed build is silent until the feed starts a run in play mode (sounds in scene start code included).
    if (opts.headless || opts.target === 'swipeandplay') this.audio.muted = true;
    this.music = new Music(this.audio, project, opts, (t) => this.log('error', t));
    this.tier = pickTier(project.settings.quality, opts.quality);
    this.quality = profileFor(this.tier);
    this.api = withActorLookup(this.makeApi());
    this.physics.events = {
      collide: (a, b, n, speed) => this.onCollide(a, b, n, speed),
      enter: (b, t) => this.onTrigger('enter', b, t),
      exit: (b, t) => this.onTrigger('exit', b, t),
      land: (b, speed) => this.onLand(b, speed),
    };
  }

  // ---------- boot ----------

  async start(): Promise<void> {
    const { container, opts } = this;
    container.style.position = container.style.position || 'relative';
    container.style.overflow = 'hidden';
    container.style.background = '#14161B';
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
    container.appendChild(this.canvas);
    this.app = new pc.Application(this.canvas, {
      graphicsDeviceOptions: { antialias: this.quality.antialias, alpha: false, powerPreference: 'high-performance' },
    });
    this.app.setCanvasFillMode(pc.FILLMODE_NONE);
    this.app.setCanvasResolution(pc.RESOLUTION_AUTO);
    this.app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio);
    this.assets = new RuntimeAssets(this.app, this.project, opts.blobs ?? {});
    // In a feed the vertical swipe is the feed's (its scroll), unless the game needs vertical drags (handle mode).
    this.input = new InputManager(this.canvas, { feedScroll: opts.target === 'swipeandplay' && !needsVerticalInput(this.project) });
    if (opts.target === 'swipeandplay') {
      // Own files from an opaque origin are cross-origin: images drawn into WebGL must be CORS requests.
      try { (this.app.loader.getHandler('texture') as unknown as { crossOrigin?: string }).crossOrigin = 'anonymous'; } catch { /* ignore */ }
    }
    this.overlays = new OverlayLayer(container, this.project, {
      getVar: (n) => this.vars.get(n),
      varsKey: () => JSON.stringify([...this.vars]),
      runActions: (actions) => this.runActions(actions, {}),
      assetUrl: (id) => this.assets.url(id),
    }, { cssInFile: !!opts.cssFile, inFeed: opts.target === 'swipeandplay' });
    if (opts.insetTop) this.overlays.root.style.top = `${opts.insetTop}px`;
    // Touch controls draw between the scene and the screens.
    const pad = document.createElement('div');
    pad.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
    container.insertBefore(pad, this.overlays.root);
    this.controls.layer = pad;
    this.fade = document.createElement('div');
    this.fade.style.cssText = 'position:absolute;inset:0;background:#14161B;opacity:0;pointer-events:none;transition:opacity .25s';
    container.appendChild(this.fade);
    this.fx = new Fx(this.app, () => this.cameraActor?.entity ?? null, () => (this.scene ? sceneMode(this.project, this.scene) : this.project.mode), () => this.quality.effects, container);
    this.wireInput();
    this.resize();
    if (!opts.headless) {
      this.resizeObs = new ResizeObserver(() => this.resize());
      this.resizeObs.observe(container);
      this.wireSound();
    }
    this.initVars();
    this.loadSaved();
    for (const [k, v] of Object.entries(opts.vars ?? {})) this.vars.set(k, v);
    this.look = createLookHandles(this.app, () => this.cameraActor?.entity ?? null, () => (this.scene ? sceneMode(this.project, this.scene) : this.project.mode));
    if (!opts.headless) this.postFx = new PostFx(this.app);
    await initDecoders(this.app, { draco: opts.draco });
    await preloadLibs(this.project, (t) => this.log('error', t));
    if (opts.slowMotion) this.timeScale = opts.slowMotion;
    this.showColliders = !!opts.showColliders;
    this.music.begin(this.feedMode ?? 'play');
    await this.loadScene(opts.sceneId ?? this.project.start);
    if (!opts.headless) {
      this.app.on('update', (dt: number) => this.tick(dt));
      this.app.start();
    }
    this.started = true;
  }

  private resize() {
    const r = this.container.getBoundingClientRect();
    const w = Math.max(2, Math.floor(r.width)), h = Math.max(2, Math.floor(r.height));
    this.app.resizeCanvas(w, h);
  }

  /** What wakes and quiets the sound besides the game itself. */
  private wireSound() {
    const listen = (target: EventTarget, type: string, fn: () => void) => {
      target.addEventListener(type, fn, { capture: true, passive: true });
      this.offs.push(() => target.removeEventListener(type, fn, { capture: true }));
    };
    // An iPhone lets a page sound only from a finger that is lifted, and the first one may lift from a button, not from the canvas.
    const wake = () => { if (!this.held && !this.audio.muted) this.audio.unlock(); };
    listen(this.container, 'pointerup', wake);
    listen(this.container, 'touchend', wake);
    // A feed pauses the game itself when its page is hidden. Anywhere else the pictures stop by themselves, but a song would play on.
    if (this.opts.target === 'swipeandplay') return;
    const seen = () => { this.music.hold(document.hidden); if (!document.hidden) this.audio.resume(); };
    listen(document, 'visibilitychange', seen);
    if (document.hidden) seen();
  }

  private initVars() {
    this.vars.clear();
    for (const v of this.project.variables) this.vars.set(v.name, v.value);
    // Built in: the feed mode of this run ('play', 'preview', or '' outside a feed), for "Show when" and rules.
    if (!this.project.variables.some((v) => v.name === FEED_MODE_VAR)) this.vars.set(FEED_MODE_VAR, this.feedMode ?? '');
  }

  /** The feed's mode; a feed build still booting is in its first preview; null outside a feed. */
  get feedMode(): FeedMode | null { return this.feed?.mode ?? (this.opts.target === 'swipeandplay' ? 'preview' : null); }

  private saveKey() { return `mminer:save:${this.project.id}`; }
  loadSaved() {
    try {
      const raw = localStorage.getItem(this.saveKey());
      if (!raw) return;
      const data = JSON.parse(raw) as Record<string, number | string | boolean>;
      for (const v of this.project.variables) if (v.saved && data[v.name] !== undefined) this.vars.set(v.name, data[v.name]);
      this.savedAt = savedAtOf(data); this.secondsAway = awaySeconds(this.savedAt, wallSeconds());
    } catch { /* no storage */ }
  }
  /** Wall-clock seconds of the last save, and how long before this launch it was (clock.ts). */
  savedAt = 0;
  secondsAway = 0;
  save() {
    try {
      const data: Record<string, number | string | boolean> = {};
      for (const v of this.project.variables) if (v.saved) data[v.name] = this.vars.get(v.name) ?? v.value;
      const now = Date.now();
      localStorage.setItem(this.saveKey(), JSON.stringify(stampSave(data, now)));
      this.savedAt = now / 1000;
      this.log('info', 'Progress saved');
    } catch { /* no storage */ }
  }

  // ---------- scenes ----------

  async loadScene(id: string): Promise<void> {
    const scene = findScene(this.project, id);
    if (!scene) { this.log('error', `No scene called ${id}`); return; }
    const token = ++this.buildToken;
    this.musicFor(scene);
    this.disposeScene();
    this.scene = clone(scene);
    this.sceneId = scene.id;
    // Reset per-scene state before behaviours start, so timers, waits and screens they create survive.
    this.timers = []; this.waits = []; this.paused = false; this.feedRoundDone = false;
    this.controls.clear();
    this.touchingPrev.clear(); this.touchingNow.clear();
    this.overlays.hideAll();
    for (const s of this.scene.hud) this.overlays.show(s);
    const mode = sceneMode(this.project, scene);
    this.physics.gravity = scene.gravity;
    this.physics.floorY = scene.floorY;
    // In 2D, z is layering only: contacts never depend on it.
    this.physics.flat2d = mode === '2d';
    this.look.sky.enabled = mode === '3d';

    const ctx = { app: this.app, assets: this.assets, mode, quality: this.quality, editor: false, fillText: (t: string) => this.fillText(t) };
    const builtById = new Map<string, Built>();
    for (const o of this.scene.objects) {
      const built = buildObject(ctx, o);
      builtById.set(o.id, built);
    }
    for (const o of this.scene.objects) {
      const built = builtById.get(o.id)!;
      const parent = o.parent ? builtById.get(o.parent)?.entity : null;
      (parent ?? this.app.root).addChild(built.entity);
    }
    if (token !== this.buildToken) return;
    for (const o of this.scene.objects) this.addActor(builtById.get(o.id)!);

    this.cameraActor = this.actors.find((a) => a.built.obj.camera?.main) ?? this.actors.find((a) => a.built.obj.camera) ?? null;
    if (!this.cameraActor) {
      const cam = new pc.Entity('fallback-camera');
      cam.addComponent('camera', { fov: 50, clearColor: new pc.Color(0.08, 0.09, 0.11) });
      cam.setPosition(0, 5, 10); cam.lookAt(0, 0, 0);
      this.app.root.addChild(cam);
      const fake: Built = { obj: { id: 'cam', name: 'Camera', kind: 'camera', parent: null, position: [0, 5, 10], rotation: [0, 0, 0], scale: [1, 1, 1], visible: true, tags: [], behaviours: [], camera: { fov: 50, ortho: mode === '2d', orthoHeight: 6, near: 0.1, far: 300, main: true } }, entity: cam, collider: { shape: 'box', half: [0.3, 0.3, 0.3], radius: 0.3, height: 0.6, offset: [0, 0, 0] }, dispose: () => cam.destroy() };
      this.cameraActor = new Actor(fake, this);
    }
    if (this.cameraActor.entity.camera) {
      this.cameraActor.entity.camera.enabled = true;
      if (mode === '2d') this.cameraActor.entity.camera.projection = pc.PROJECTION_ORTHOGRAPHIC;
    }
    const look = resolveLook(this.scene);
    this.look.apply(look, this.quality);
    this.sunEntity = this.actors.find((a) => a.built.obj.light?.type === 'directional')?.entity ?? null;
    if (this.sunEntity) applySunToLight(this.sunEntity, { ...look, sunAngle: [-this.sunEntity.getEulerAngles().x, this.sunEntity.getEulerAngles().y] }, this.quality);
    this.postFx?.attach(this.cameraActor.entity, resolvePost(this.scene), look, this.quality);

    // Behaviours: builtins first (they add methods), then scripts.
    for (const a of this.actors) this.attachBehaviours(a);
    for (const a of this.actors) for (const b of a.behaviours) if (b.enabled && b.start) { try { b.start(); } catch (e) { a.scriptError(b, e); } }

    this.rules = new RuleEngine(this.ruleHost(), this.scene.rules);
    this.rules.start();
    // A level of the run ended and this is the next one (by a results screen or a rule's levelDone and restart):
    // the run's score so far carries over (addUp). Nothing happens when no level was reported.
    this.feed?.nextLevel();
    // 'ready' now for everything already built; a model fires it when its file arrives.
    for (const a of [...this.actors]) a.begin();
    this.log('info', `Scene: ${scene.name}`);
    this.post({ type: 'loaded', sceneId: scene.id });
    this.post({ type: 'scene', sceneId: scene.id });
    if (this.fade && scene.transition !== 'cut') { this.fade.style.opacity = '1'; setTimeout(() => { if (this.fade) this.fade.style.opacity = '0'; }, 60); }
  }

  /**
   * The music goes on from scene to scene. Outside a feed a run ends at a results scene, and the scene after it is a new
   * one (in a feed a results scene never loads, and every run is a start of the feed's). Before the scene's own rules, so
   * that "The scene starts: Change the music" wins, in a results scene too.
   */
  private musicFor(scene: Scene) {
    const ends = this.endsRunHere(isResultsScene(this.project, scene.id));
    if (this.freshRun || (this.music.ended && !ends && this.feedMode === null)) this.music.begin('play');
    this.freshRun = false;
    if (ends) this.music.runOver();
  }

  /** Outside a feed: whether results (a screen or a scene of settings.feed.results) end the run. A won level with a next one does not, as in a feed. */
  private endsRunHere(results: boolean): boolean {
    const next = this.project.settings.feed?.results?.next;
    return results && this.feedMode === null && !(next && this.vars.get(next) === true);
  }

  private disposeScene() {
    this.fx?.clear();
    this.postFx?.detach();
    for (const a of this.actors) { for (const b of a.behaviours) { try { b.destroy?.(); } catch { /* ignore */ } } a.built.dispose(); a.dead = true; }
    this.actors = []; this.byId.clear();
    this.physics.bodies.clear();
    this.audio.stopAll();
    if (this.cameraActor && this.cameraActor.built.obj.id === 'cam') this.cameraActor.built.dispose();
    this.cameraActor = null;
  }

  private addActor(built: Built): Actor {
    const actor = new Actor(built, this);
    this.actors.push(actor);
    this.byId.set(actor.id, actor);
    const o = built.obj;
    if (o.physics && o.physics.body !== 'none') {
      const c = built.collider;
      const p = built.entity.getPosition();
      const body: Body = {
        id: o.id, type: o.physics.body, shape: c.shape, pos: [p.x + c.offset[0], p.y + c.offset[1], p.z + c.offset[2]],
        half: [...c.half] as Vec3, radius: c.radius, height: c.height, vel: [0, 0, 0], mass: o.physics.mass, bounce: o.physics.bounce,
        friction: o.physics.friction, drag: o.physics.drag, gravityScale: o.physics.gravityScale, lockZ: !!o.physics.lockZ,
        enabled: o.visible !== false, kinematicVel: [0, 0, 0], grounded: false, touching: new Set(), userData: actor,
      };
      // A model fitted to its real mesh after loading: the body takes the new size and centre.
      built.onCollider = () => {
        body.half = [...c.half] as Vec3; body.radius = c.radius; body.height = c.height;
        const pp = built.entity.getPosition(); const oo = rotatedOffset(body, c.offset);
        body.pos = [pp.x + oo[0], pp.y + oo[1], pp.z + oo[2]];
      };
      // Rotated boxes collide as drawn; the collider offset turns with the object.
      const q = built.entity.getRotation();
      setBodyRotation(body, q.x, q.y, q.z, q.w);
      const off = rotatedOffset(body, c.offset);
      body.pos = [p.x + off[0], p.y + off[1], p.z + off[2]];
      if (o.physics.body === 'dynamic') {
        body.tumble = !!o.physics.tumble;
        body.angDamp = o.physics.spinDamping ?? 0.4;
        body.angVel = [0, 0, 0];
        const h = o.physics.hinge;
        if (h) {
          const hw = rotatedOffset(body, [h[0], h[1], h[2]]);
          body.pin = { anchor: [p.x + hw[0], p.y + hw[1], p.z + hw[2]], local: [h[0] - c.offset[0], h[1] - c.offset[1], h[2] - c.offset[2]] };
        }
      }
      actor.body = body;
      this.physics.add(body);
    }
    attachPhysicsApi(actor);
    attachMaskApi(actor);
    if (o.sound) {
      if (o.sound.asset) void this.assets.url(o.sound.asset).then(async (u) => { if (u) { const r = await fetch(u); await this.audio.load(o.sound!.asset!, await r.arrayBuffer()); if (o.sound!.autoplay) this.audio.play(o.sound!.asset!, o.sound!.volume, o.sound!.loop); } });
      else if (o.sound.autoplay && o.sound.preset && o.sound.loop) { /* looping synth: play on first gesture */ }
    }
    return actor;
  }

  private attachBehaviours(actor: Actor) {
    const o = actor.built.obj;
    for (const ref of o.behaviours) {
      if (!ref.on) continue;
      const inst = this.makeBehaviour(actor, ref);
      if (!inst) continue;
      actor.behaviours.push(inst);
      if (inst.api) for (const [k, fn] of Object.entries(inst.api)) actor[k] = fn;
    }
    actor.on('animationEnd', (clip) => this.rules?.event('animationEnd', { a: actor, clip: String(clip) }));
  }

  private makeBehaviour(actor: Actor, ref: BehaviourRef): BehaviourInstance | null {
    if (ref.kind === 'builtin') {
      const def = BUILTINS[ref.ref];
      if (!def) { this.log('error', `${actor.name}: unknown built-in ${ref.ref}`, actor.id); return null; }
      const settings = { ...builtinDefaults(ref.ref), ...ref.settings };
      const partial = def.create(actor, settings, this.api);
      return { ref, name: def.label, kind: 'builtin', settings, errors: 0, enabled: true, ...partial };
    }
    const script = this.project.scripts.find((s) => s.id === ref.ref);
    if (!script) { this.log('error', `${actor.name}: missing script for ${ref.name}`, actor.id); return null; }
    // A feed build ships its scripts compiled ahead of time (its CSP refuses new Function).
    const factory = typeof window !== 'undefined' ? (window as unknown as { __MMINER_SCRIPTS__?: Record<string, ScriptFactory> }).__MMINER_SCRIPTS__?.[script.id] : undefined;
    const compiled = compileScript(script, script.from === 'developer' ? libsFor(script.imports) : {}, factory);
    if (compiled.error) { this.log('error', `${ref.name}: ${compiled.error}`, actor.id); return null; }
    const chosen = compiled.behaviours.find((b) => b.name === script.name) ?? compiled.behaviours[0];
    const inst = instantiate(actor, this.api, script.name, chosen.def, ref.settings, ref);
    return inst;
  }

  /** A copy of a template object, with copies of everything under it (same hierarchy, new ids). */
  private spawnCount = 0;
  spawnFrom(template: SceneObject, at?: PosLike, name?: string): Actor {
    const objs = this.scene.objects;
    const family: SceneObject[] = [template];
    if (objs.some((x) => x.parent === template.id)) {
      for (let i = 0; i < family.length; i++) for (const x of objs) if (x.parent === family[i].id && !family.includes(x)) family.push(x);
    }
    // A running counter (not the actor count, which drops when objects are destroyed) keeps names unique.
    const n = ++this.spawnCount;
    const ids = new Map<string, string>();
    const clones = family.map((src, i) => {
      const o = clone(src);
      o.id = uid('o');
      ids.set(src.id, o.id);
      if (i === 0) { o.name = name ?? `${template.name} ${n}`; o.visible = true; o.parent = null; if (at) o.position = toVec3(at); }
      else o.name = `${src.name} ${n}`;
      return o;
    });
    for (const o of clones.slice(1)) o.parent = ids.get(o.parent ?? '') ?? null;
    const mode = sceneMode(this.project, this.scene);
    const ctx = { app: this.app, assets: this.assets, mode, quality: this.quality, editor: false, fillText: (t: string) => this.fillText(t) };
    const builts = clones.map((o) => buildObject(ctx, o));
    clones.forEach((o, i) => {
      const parent = o.parent ? builts[clones.findIndex((c) => c.id === o.parent)]?.entity : null;
      (parent ?? this.app.root).addChild(builts[i].entity);
    });
    objs.push(...clones);
    const actors = builts.map((b) => this.addActor(b));
    // Copies keep the template's speed factor (a setSpeedScale on a tag reaches later copies too).
    family.forEach((src, i) => { const t = this.byId.get(src.id); if (t && actors[i]) actors[i].speedScale = t.speedScale; });
    for (const a of actors) this.attachBehaviours(a);
    for (const a of actors) for (const b of a.behaviours) if (b.start) { try { b.start(); } catch (e) { a.scriptError(b, e); } }
    for (const a of actors) a.begin();
    return actors[0];
  }

  destroyActor(actor: Actor) {
    if (actor.dead) return;
    actor.dead = true;
    // Objects attached to it go with it (their entities go with its entity).
    for (const c of [...this.actors]) if (!c.dead && c.built.obj.parent === actor.id) this.destroyActor(c);
    for (const b of actor.behaviours) { try { b.destroy?.(); } catch { /* ignore */ } }
    this.physics.remove(actor.id);
    actor.built.dispose();
    this.actors = this.actors.filter((a) => a !== actor);
    this.byId.delete(actor.id);
    this.scene.objects = this.scene.objects.filter((o) => o.id !== actor.id);
  }

  /** `fresh`: as a new run, with the music from its start. */
  goToScene(name: string, fresh = false) {
    const s = findScene(this.project, name);
    if (!s) { this.log('error', `No scene called ${name}`); return; }
    this.save();
    // In a feed a results scene never loads: the round ends there (feedTakesScene). Anywhere else it loads as usual.
    if (this.feedTakesScene(s.id)) return;
    this.pendingScene = s.id;
    if (fresh) this.freshRun = true;
  }

  // ---------- loop ----------

  tick(rawDt: number) {
    if (this.destroyed || this.held) return;
    this.autoplayer?.step(Math.min(rawDt, 0.1));
    this.feed?.tick();
    this.music.tick(rawDt, this.paused);
    if (this.pendingScene) { const id = this.pendingScene; this.pendingScene = null; void this.loadScene(id); return; }
    if (!this.scene) return;
    this.fpsFrames++; this.fpsTime += rawDt;
    if (this.fpsTime >= 1) {
      this.fps = this.fpsFrames / this.fpsTime; this.fpsFrames = 0; this.fpsTime = 0;
      this.post({ type: 'fps', fps: Math.round(this.fps), tier: this.tier });
      if (this.fps < 24 && this.project.settings.quality.mode !== 'fixed') { this.lowFpsTime++; if (this.lowFpsTime >= 3 && this.tier !== 'low') { this.setQuality(lowerTier(this.tier)); this.lowFpsTime = 0; } } else this.lowFpsTime = 0;
      this.post({ type: 'vars', vars: Object.fromEntries([...this.vars].filter(([k]) => k !== FEED_MODE_VAR || this.project.variables.some((v) => v.name === k))) });
    }
    if (this.paused) { this.controls.releaseAll(); this.controls.endFrame(); this.controls.render(); this.overlays.update(); return; }
    this.fx.beginFrame();
    const scale = this.time < this.slowUntil ? this.slowFactor : this.timeScale;
    const dt = Math.min(rawDt, 0.1) * scale;
    this.dt = dt; this.time += dt;
    // Kinematic bodies follow their entities before the step.
    for (const a of this.actors) {
      const b = a.body; if (!b) continue;
      // Orientation follows the object, except a tumbling body owns its own (unless a script turned it).
      const q = a.entity.getRotation(), wq = b._wq;
      if (!isTumbler(b) || !wq || Math.abs(wq[0] - q.x) + Math.abs(wq[1] - q.y) + Math.abs(wq[2] - q.z) + Math.abs(wq[3] - q.w) > 1e-4) setBodyRotation(b, q.x, q.y, q.z, q.w);
      if (b.type === 'kinematic' || b.type === 'static' || b.type === 'trigger') {
        const p = a.entity.getPosition(); const o = rotatedOffset(b, a.built.collider.offset);
        b.pos = [p.x + o[0], p.y + o[1], p.z + o[2]];
      }
      b.enabled = a.entity.enabled;
    }
    this.physics.step(dt);
    this.touchingPrev = this.touchingNow; this.touchingNow = new Set();
    for (const a of this.actors) {
      const b = a.body; if (!b || b.type !== 'dynamic') continue;
      if (isTumbler(b) && b.rot) { a.entity.setRotation(b.rot[0], b.rot[1], b.rot[2], b.rot[3]); b._wq = [b.rot[0], b.rot[1], b.rot[2], b.rot[3]]; }
      const o = rotatedOffset(b, a.built.collider.offset);
      a.entity.setPosition(b.pos[0] - o[0], b.pos[1] - o[1], b.pos[2] - o[2]);
    }
    for (const a of [...this.actors]) {
      if (a.dead) continue;
      a.built.tick?.(dt);
      if (a.flashing) a.stepFlash(dt);
      for (const b of a.behaviours) if (b.enabled && b.update) { try { b.update(dt); } catch (e) { a.scriptError(b, e); } }
    }
    // Camera follow (from the camera definition)
    const cam = this.cameraActor;
    if (cam && cam.built.obj.camera?.follow) {
      const t = this.find(cam.built.obj.camera.follow);
      if (t) {
        const off = cam.built.obj.position; const base = t.built.obj.position;
        const cd = cam.built.obj.camera;
        const p = cam.position;
        // Axis locks: an axis switched off keeps the camera where it is on that axis.
        const want: Vec3 = [cd.followX === false ? p[0] : t.x + (off[0] - base[0]), cd.followY === false ? p[1] : t.y + (off[1] - base[1]), cd.followZ === false ? p[2] : t.z + (off[2] - base[2])];
        const k = Math.min(1, dt * (cd.followLerp ?? 6));
        cam.setPosition(p[0] + (want[0] - p[0]) * k, p[1] + (want[1] - p[1]) * k, p[2] + (want[2] - p[2]) * k);
      }
    }
    this.rules.update();
    for (const t of [...this.timers]) if (this.time >= t.at) { this.timers = this.timers.filter((x) => x !== t); this.rules.event('timerDone', { timer: t.name }); for (const a of this.actors) a.emit('timerDone', t.name); }
    for (const w of [...this.waits]) if (this.time >= w.at) { this.waits = this.waits.filter((x) => x !== w); try { w.fn(); } catch (e) { this.log('error', (e as Error).message); } }
    this.fx.update(dt, Math.min(rawDt, 0.1));
    this.postFx?.update(Math.min(rawDt, 0.1));
    this.overlays.update();
    this.controls.render();
    this.controls.endFrame();
    if (this.showColliders) this.drawColliders();
    this.inputState.swipe = null;
  }

  private drawColliders() {
    const col = new pc.Color(0.6, 1, 0.75);
    const trig = new pc.Color(1, 0.82, 0.48);
    for (const b of this.physics.bodies.values()) {
      if (!b.enabled) continue;
      const c = b.type === 'trigger' ? trig : col;
      const [x, y, z] = b.pos;
      const hx = b.shape === 'box' ? b.half[0] : b.radius, hy = b.shape === 'box' ? b.half[1] : b.shape === 'capsule' ? b.height / 2 : b.radius, hz = b.shape === 'box' ? b.half[2] : b.radius;
      const P = (a: number, bb: number, cc: number) => new pc.Vec3(a, bb, cc);
      const pts = b.shape === 'box' && b._m ? ((cs) => [0, 1, 5, 4, 2, 3, 7, 6].map((i) => P(cs[i][0], cs[i][1], cs[i][2])))(boxCorners(b)) : [P(x - hx, y - hy, z - hz), P(x + hx, y - hy, z - hz), P(x + hx, y - hy, z + hz), P(x - hx, y - hy, z + hz), P(x - hx, y + hy, z - hz), P(x + hx, y + hy, z - hz), P(x + hx, y + hy, z + hz), P(x - hx, y + hy, z + hz)];
      const e = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
      const lines: pc.Vec3[] = [];
      for (const [i, j] of e) lines.push(pts[i], pts[j]);
      this.app.drawLines(lines, c, false);
    }
  }

  // ---------- input ----------

  private wireInput() {
    const inp = this.input;
    const pointerEvent = (name: string, x: number, y: number, extra: Record<string, unknown> = {}) => {
      const world = this.toWorld(x, y, 0) ?? undefined;
      this.inputState.pointer.world = world;
      if (this.paused || this.editMode) return;
      const info = { x, y, world, ...extra };
      for (const a of [...this.actors]) a.emit(name, info);
    };
    inp.on('down', (e) => { this.audio.unlock(); this.gestured = true; this.pressed = pressAt(this.music, this.pressed); this.inputState.pointer = { x: e.x, y: e.y, down: true };
      if (!this.paused && !this.editMode) this.controls.down(e.id ?? 0, e.x, e.y);
      if (e.pointers === 1) pointerEvent('pointerDown', e.x, e.y);
      // Every finger, for two-thumb play (rhythm lanes, dual sticks): pointerDown/Up stay single-finger as before.
      pointerEvent('fingerDown', e.x, e.y, { finger: e.id ?? 0, fingers: e.pointers });
    });
    inp.on('drag', (e) => { this.inputState.pointer = { ...this.inputState.pointer, x: e.x, y: e.y, down: true }; if (e.pointers === 1) pointerEvent('pointerMove', e.x, e.y); });
    inp.on('fingermove', (e) => { this.controls.move(e.id ?? 0, e.x, e.y); pointerEvent('fingerMove', e.x, e.y, { finger: e.id ?? 0, fingers: e.pointers }); });
    // Sound is asked for as the finger lifts too: an iPhone takes no other moment of a touch for it (2026-12-29: every effect stayed silent there).
    inp.on('up', (e) => { this.audio.unlock(); this.controls.up(e.id ?? 0, e.x, e.y, e.cancelled === true); this.inputState.pointer = { ...this.inputState.pointer, x: e.x, y: e.y, down: e.pointers > 0 }; const gone = e.cancelled ? { cancelled: true } : {};
      if (e.pointers === 0) pointerEvent('pointerUp', e.x, e.y, gone);
      pointerEvent('fingerUp', e.x, e.y, { finger: e.id ?? 0, fingers: e.pointers, ...gone });
    });
    inp.on('tap', (e) => {
      if (this.editMode) { const hit = this.pickActor(e.x, e.y); if (hit) this.post({ type: 'tapObject', objectId: hit.id }); return; }
      if (this.paused) return;
      const actor = this.pickActor(e.x, e.y);
      this.inputState.tapped = actor;
      if (actor) actor.emit('tap');
      for (const a of this.actors) a.emit('tapAnywhere', actor);
      this.rules.event('tap', { tapped: actor, pressed: this.pressed });
    });
    inp.on('swipe', (e) => {
      if (this.paused) return;
      const actor = this.pickActor(e.x, e.y);
      this.inputState.swipe = e;
      for (const a of this.actors) a.emit('swipe', e, actor);
      this.rules.event('swipe', { swipe: e, tapped: actor, pressed: this.pressed });
    });
    inp.on('keydown', (e) => {
      this.inputState.keys = inp.keys;
      for (const a of this.actors) a.emit('keyDown', e.key);
      this.rules.event('keyDown', { key: e.key });
    });
  }

  /** The top-most visible object under a screen point (see picking.ts); "Ignore taps" objects let taps through while playing. */
  pickActor(x: number, y: number): Actor | null {
    const cam = this.cameraActor?.entity.camera;
    if (!cam) return null;
    return pickTop(this.actors, cam, x, y, { respectIgnore: !this.editMode });
  }

  /** The top-most object under a screen point plus the hit point (ray against its meshes, or the plane z=0 / y=0 as a fallback). */
  pickAt(x: number, y: number): { actor: Actor; point: Vec3 } | null {
    const actor = this.pickActor(x, y);
    const cam = this.cameraActor?.entity.camera;
    if (!actor || !cam) return null;
    const from = cam.screenToWorld(x, y, cam.nearClip), to = cam.screenToWorld(x, y, cam.farClip);
    const o: Vec3 = [from.x, from.y, from.z];
    const d = new pc.Vec3().sub2(to, from).normalize();
    let best = Infinity;
    for (const r of actor.entity.findComponents('render') as pc.RenderComponent[]) {
      for (const mi of r.meshInstances) { const t = rayMeshInstance(mi, o, [d.x, d.y, d.z]); if (t !== null && t < best) best = t; }
    }
    if (best === Infinity) { const p = actor.position; return { actor, point: p }; }
    return { actor, point: [o[0] + d.x * best, o[1] + d.y * best, o[2] + d.z * best] };
  }

  toPlane(x: number, y: number, point: Vec3, normal: Vec3): Vec3 | null {
    const cam = this.cameraActor?.entity.camera;
    if (!cam) return null;
    const from = cam.screenToWorld(x, y, cam.nearClip), to = cam.screenToWorld(x, y, cam.farClip);
    const d = new pc.Vec3().sub2(to, from);
    const n = new pc.Vec3(normal[0], normal[1], normal[2]).normalize();
    const den = n.dot(d);
    if (Math.abs(den) < 1e-8) return null;
    const t = n.dot(new pc.Vec3(point[0] - from.x, point[1] - from.y, point[2] - from.z)) / den;
    if (t < 0) return null;
    return [from.x + d.x * t, from.y + d.y * t, from.z + d.z * t];
  }

  fitWidth(width: number, distance = 10) {
    const cam = this.cameraActor?.entity.camera;
    if (!cam) return;
    const aspect = Math.max(0.1, this.app.graphicsDevice.width / Math.max(1, this.app.graphicsDevice.height));
    if (cam.projection === pc.PROJECTION_ORTHOGRAPHIC) { cam.orthoHeight = width / aspect / 2; return; }
    const hfov = 2 * Math.atan(width / 2 / Math.max(0.01, distance));
    cam.fov = Math.min(120, Math.max(5, (2 * Math.atan(Math.tan(hfov / 2) / aspect) * 180) / Math.PI));
  }

  toWorld(x: number, y: number, planeY = 0): Vec3 | null {
    const cam = this.cameraActor?.entity.camera;
    if (!cam) return null;
    const from = cam.screenToWorld(x, y, cam.nearClip);
    const to = cam.screenToWorld(x, y, cam.farClip);
    const dir = new pc.Vec3().sub2(to, from);
    if (cam.projection === pc.PROJECTION_ORTHOGRAPHIC) return [from.x, from.y, planeY];
    if (Math.abs(dir.y) < 1e-6) return null;
    const t = (planeY - from.y) / dir.y;
    if (t < 0) return null;
    return [from.x + dir.x * t, planeY, from.z + dir.z * t];
  }

  swipeToWorld(swipe: SwipeEvent, upRatio = 0.5): Vec3 {
    const cam = this.cameraActor?.entity;
    if (!cam) return [swipe.dirX, upRatio, -swipe.dirY];
    const right = cam.right.clone(); right.y = 0; right.normalize();
    const fwd = cam.forward.clone(); fwd.y = 0; fwd.normalize();
    const x = right.x * swipe.dirX + fwd.x * -swipe.dirY;
    const z = right.z * swipe.dirX + fwd.z * -swipe.dirY;
    const len = Math.hypot(x, z) || 1;
    return [x / len, upRatio, z / len];
  }

  // ---------- events from physics ----------

  private onCollide(a: Body, b: Body, n: Vec3, speed: number) {
    const A = a.userData as Actor, B = b.userData as Actor;
    if (!A || !B) return;
    if (speed > 0) { A.emit('collide', B, speed); B.emit('collide', A, speed); }
    // Rules hear a touch when it begins, not on every frame two things rest together.
    const key = A.id < B.id ? `${A.id}|${B.id}` : `${B.id}|${A.id}`;
    this.touchingNow.add(key);
    if (!this.touchingPrev.has(key)) this.rules.event('collide', { a: A, b: B });
    void n;
  }
  private onTrigger(kind: 'enter' | 'exit', body: Body, trig: Body) {
    const A = body.userData as Actor, T = trig.userData as Actor;
    if (!A || !T) return;
    A.emit(kind, T); T.emit(kind, A);
    this.rules.event(kind, { a: A, b: T });
  }
  private onLand(body: Body, speed: number) {
    const A = body.userData as Actor;
    if (!A) return;
    // A ball or shuttle only "lands" after it was hit, served or launched; settling at rest is not a point.
    const flying = A.getBehaviour('projectile') ? A['inFlight'] !== false : true;
    const court = this.actors.find((x) => x.getBehaviour('court'));
    const pos = A.position;
    let side = 'none', inside = false;
    if (court) {
      const sideOf = court['sideOf'] as ((p: Vec3) => string) | undefined;
      const isInside = court['isInside'] as ((p: Vec3) => boolean) | undefined;
      inside = isInside ? isInside(pos) : false;
      const c = court.position;
      side = inside ? (sideOf ? sideOf(pos) : 'none') : ((pos[2] - c[2]) * (String(court.setting('court', 'playerSide') ?? '+z') === '-z' ? -1 : 1) >= 0 ? 'player' : 'opponent');
    }
    A.emit('land', speed, side, inside);
    if (flying) this.rules.event('lands', { land: { actor: A, side, inside, pos }, a: A });
  }

  // ---------- rules host ----------

  private ruleHost() {
    const self = this;
    return {
      get time() { return self.time; },
      music: this.music,
      find: (ref: string) => this.find(ref),
      matchActor: (ref: string, actor: Actor | null | undefined, ctx: RuleContext) => this.matchActor(ref, actor, ctx),
      getVar: (n: string) => this.vars.get(n),
      runActions: (actions: Action[], ctx: RuleContext, rule: Rule) => this.runActions(actions, ctx, rule),
      log: (text: string, rule: Rule) => this.log('rule', `Rule${rule.name ? ` · ${rule.name}` : ''} → ${text.split('→')[1]?.trim() ?? text}`),
    };
  }

  find(ref: string): Actor | null {
    if (!ref) return null;
    const byId = this.byId.get(ref);
    if (byId) return byId;
    const lower = ref.toLowerCase();
    return this.actors.find((a) => a.name === ref) ?? this.actors.find((a) => a.name.toLowerCase() === lower) ?? this.actors.find((a) => a.name.replace(/\s+/g, '').toLowerCase() === lower) ?? null;
  }

  matchActor(ref: string, actor: Actor | null | undefined, ctx: RuleContext): boolean {
    if (!actor) return false;
    if (ref === '*' || ref === 'anything' || ref === '') return true;
    if (ref === '$tapped') return actor === ctx.tapped;
    if (ref.startsWith('tag:')) return actor.hasTag(ref.slice(4));
    if (actor.id === ref) return true;
    return actor.name === ref || actor.name.toLowerCase() === ref.toLowerCase();
  }

  private targets(ref: string, ctx: RuleContext): Actor[] {
    if (ref === '$tapped') return ctx.tapped ? [ctx.tapped] : [];
    if (ref === '$a') return ctx.a ? [ctx.a] : [];
    if (ref === '$b') return ctx.b ? [ctx.b] : [];
    if (ref.startsWith('tag:')) return this.actors.filter((a) => a.hasTag(ref.slice(4)));
    const a = this.find(ref);
    return a ? [a] : [];
  }

  private pointOf(ref: string, ctx: RuleContext): Vec3 | null {
    const m = this.marker(ref);
    if (m) return m;
    const t = this.targets(ref, ctx)[0];
    return t ? t.position : null;
  }

  marker(tag: string): Vec3 | null {
    const m = this.actors.find((a) => a.built.obj.marker?.tag === tag) ?? this.actors.find((a) => a.kind === 'marker' && a.name.toLowerCase() === tag.toLowerCase());
    return m ? m.position : null;
  }

  runActions(actions: Action[], ctx: RuleContext, rule?: Rule) {
    for (const a of actions) {
      try { this.runAction(a, ctx); } catch (e) { this.log('error', `${rule?.name ?? 'Rule'} · ${a.type}: ${(e as Error).message}`); }
    }
  }

  runAction(a: Action, ctx: RuleContext) {
    const p = a.params;
    const s = (k: string, d = '') => String(p[k] ?? d);
    const n = (k: string, d = 0) => { const v = Number(p[k]); return Number.isFinite(v) ? v : d; };
    switch (a.type) {
      case 'setVar': { const cur = this.vars.get(s('name')); const raw = p.value; const v = typeof cur === 'number' && typeof raw !== 'number' ? Number(raw) : raw; this.vars.set(s('name'), (Number.isNaN(v as number) ? raw : v) as number | string | boolean); break; }
      case 'addVar': this.vars.set(s('name'), Number(this.vars.get(s('name')) ?? 0) + n('value', 1)); break;
      case 'toggleVar': this.vars.set(s('name'), !this.vars.get(s('name'))); break;
      case 'maxVar': this.vars.set(s('name'), Math.max(Number(this.vars.get(s('name')) ?? 0), Number(this.vars.get(s('from')) ?? 0))); break;
      case 'playAnim': for (const t of this.targets(s('target'), ctx)) t.play(s('clip', 'idle'), { loop: p.loop ? true : undefined, layer: p.layer === 'upper' ? 'upper' : undefined }); break;
      case 'playSound': {
        const target = s('target', s('preset', 'click'));
        const so = this.find(target);
        if (so?.built.obj.sound) { const sd = so.built.obj.sound; if (sd.asset) this.audio.play(sd.asset, n('volume', sd.volume), sd.loop); else if (sd.preset) this.audio.synth(sd.preset, n('volume', sd.volume)); }
        else this.audio.synth(target as never, n('volume', 0.8));
        break;
      }
      case 'goToScene': this.goToScene(s('scene')); break;
      case 'restartScene': this.pendingScene = this.sceneId; break;
      case 'playMusic': this.music.change(p.song, p.restart === true || p.restart === 'true'); break;
      case 'stopMusic': this.music.stop(n('seconds', 1)); break;
      case 'showScreen': { if (this.feedTakesScreen(s('screen'))) break; if (this.endsRunHere(isResultsScreen(this.project, s('screen')))) this.music.runOver(); const sc = this.overlays.show(s('screen')); if (sc?.pausesGame) this.paused = true; break; }
      case 'hideScreen': { this.overlays.hide(s('screen')); if (this.music.ended && this.feedMode === null && isResultsScreen(this.project, s('screen'))) this.music.begin('play'); if (!this.overlays.shown().some((id) => this.project.screens.find((x) => x.id === id)?.pausesGame)) this.paused = false; break; }
      case 'spawn': { const tpl = this.scene.objects.find((o) => o.id === s('template') || o.name === s('template')); if (tpl) { const at = p.at ? this.pointOf(s('at'), ctx) ?? undefined : undefined; this.spawnFrom(tpl, at, p.name ? s('name') : undefined); } break; }
      case 'destroy': for (const t of this.targets(s('target'), ctx)) t.destroy(); break;
      case 'show': for (const t of this.targets(s('target'), ctx)) t.show(); break;
      case 'hide': for (const t of this.targets(s('target'), ctx)) t.hide(); break;
      case 'teleport': { const to = this.pointOf(s('to'), ctx); if (to) for (const t of this.targets(s('target'), ctx)) { t.setPosition(to[0], to[1], to[2]); if (t.body) t.body.vel = [0, 0, 0]; } break; }
      case 'moveTo': { const to = this.pointOf(s('to'), ctx); if (to) for (const t of this.targets(s('target'), ctx)) { const run = t['runTo'] as ((x: PosLike) => void) | undefined; if (run) run(to); else { const secs = Math.max(0.01, n('seconds', 1)); const from = t.position; const t0 = this.time; const step = () => { const k = Math.min(1, (this.time - t0) / secs); t.setPosition(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k); if (k < 1 && !t.dead) this.waits.push({ at: this.time, fn: step }); }; step(); } } break; }
      case 'launch': {
        const dirKind = s('direction', 'forward');
        for (const t of this.targets(s('target'), ctx)) {
          const hitToward = t['hitToward'] as ((pt: PosLike, o?: object) => boolean) | undefined;
          let dir: Vec3;
          if (dirKind === 'swipe' && ctx.swipe) dir = this.swipeToWorld(ctx.swipe, n('up', 0.5));
          else if (dirKind === 'up') dir = [0, 1, 0];
          else if (dirKind.startsWith('towards:')) { const tp = this.pointOf(dirKind.slice(8), ctx) ?? t.position; const tv = t.position; const d: Vec3 = [tp[0] - tv[0], 0, tp[2] - tv[2]]; const l = Math.hypot(d[0], d[2]) || 1; dir = [d[0] / l, n('up', 0.5), d[2] / l]; }
          else { const f = t.forward(); dir = [f[0], n('up', 0.5), f[2]]; }
          if (hitToward) {
            // Swipe speed decides how deep the shot goes; the launch solver lands it there.
            const swipePower = ctx.swipe ? Math.min(1.5, Math.max(0.5, 0.4 + ctx.swipe.speed / 1500)) : 1;
            const reach = n('speed', 0) > 0 ? n('speed') : 5.5 + swipePower * 3;
            const tp = t.position;
            hitToward([tp[0] + dir[0] * reach, 0, tp[2] + dir[2] * reach], { power: n('power', 1), by: this.actors.find((a) => a.hasTag('player')) ?? this.find('Player') ?? undefined, arc: n('up', 0.55) });
          } else {
            const launch = t['launch'] as ((d: PosLike, sp: number) => void) | undefined;
            const speed = n('speed', 10) * (ctx.swipe ? Math.min(1.6, 0.6 + ctx.swipe.speed / 1400) : 1);
            if (launch) launch(dir, speed); else t.setVelocity(dir[0] * speed, dir[1] * speed, dir[2] * speed);
          }
        }
        break;
      }
      case 'setSpeedScale': {
        // absolute sets the factor (0 = frozen); otherwise it multiplies, never down to 0 or below.
        const abs = p.absolute === true || p.absolute === 'true';
        const f = n('factor', 1);
        for (const t of this.targets(s('target'), ctx)) t.speedScale = abs ? Math.max(0, Math.min(100, f)) : Math.max(0.01, Math.min(100, t.speedScale * (f > 0 ? f : 1)));
        break;
      }
      case 'addForce': for (const t of this.targets(s('target'), ctx)) t.push(n('x'), n('y'), n('z')); break;
      case 'setLook': { this.scene.look = s('look', 'sunny') as Scene['look']; const look = resolveLook(this.scene); this.look.apply(look, this.quality); if (this.sunEntity) applySunToLight(this.sunEntity, look, this.quality); this.postFx?.setQuality(this.quality, look); break; }
      case 'log': this.log('info', s('text')); break;
      case 'save': this.save(); break;
      case 'startTimer': this.timers = this.timers.filter((t) => t.name !== s('name')).concat({ name: s('name'), at: this.time + n('seconds', 1) }); break;
      case 'slowMotion': this.slowFactor = n('factor', 0.3); this.slowUntil = this.time + n('seconds', 1.5); break;
      case 'pause': this.paused = true; break;
      case 'resume': this.paused = false; break;
      case 'endRun': { const v = p.score ? Number(this.vars.get(s('score'))) : Number.NaN; if (this.feedMode === null) this.music.runOver(); this.feed?.over(Number.isFinite(v) ? v : undefined); break; }
      case 'levelDone': { const lv = Number(this.vars.get(s('level', 'level'))); const sc = p.score ? Number(this.vars.get(s('score'))) : Number.NaN; this.feed?.level(Number.isFinite(lv) ? lv : 0, Number.isFinite(sc) ? sc : undefined); break; }
      case 'effect': for (const t of this.targets(s('target'), ctx)) { const ps = t.entity.particlesystem; if (!ps) continue; const what = s('do', 'play'); if (what === 'stop') ps.stop(); else { ps.reset(); ps.play(); } } break;
      case 'vibrate': this.vibrate(n('ms', 40)); break;
      case 'serve': {
        for (const t of this.targets(s('target'), ctx)) {
          const serve = t['serve'] as ((from: PosLike | string, towards: PosLike | string, speed?: number) => void) | undefined;
          if (!serve) continue;
          const from = this.pointOf(s('from'), ctx) ?? t.home;
          const towards = this.pointOf(s('towards'), ctx) ?? [from[0], 0, -from[2]];
          serve(from, towards, n('speed', 1));
        }
        break;
      }
      case 'shake': this.fx.shake(n('strength', 0.25), n('seconds', 0.3)); break;
      case 'flash': this.fx.flash(s('color', '#FFFFFF'), n('seconds', 0.25)); break;
      case 'burst': { const at = this.pointOf(s('at', '$a'), ctx) ?? this.pointOf(s('target', ''), ctx); if (at) this.fx.burst([at[0], at[1] + n('lift', 0), at[2]], { color: s('color', '#FFD27A'), color2: p.color2 ? s('color2') : undefined, count: n('count', 24), speed: n('speed', 3), size: p.size !== undefined ? n('size') : undefined, shape: (p.shape as BurstOptions['shape']) ?? 'dot' }); break; }
      case 'popText': { const at = this.pointOf(s('at', '$a'), ctx) ?? this.cameraActor?.position ?? null; if (at) this.fx.popText(this.fillText(s('text', '+1')), [at[0], at[1] + n('lift', 1), at[2]], { color: s('color', '#FFFFFF'), size: p.size !== undefined ? n('size') : undefined }); break; }
      case 'callScript': for (const t of this.targets(s('target'), ctx)) { const fn = t[s('method')]; if (typeof fn === 'function') (fn as () => void)(); } break;
      case 'mulVar': case 'clampVar': case 'randomVar': case 'calcVar': case 'pickVar': applyVarAction(a, (k) => this.vars.get(k), (k, v) => this.vars.set(k, v)); break;
      case 'postPulse': this.postFx?.pulse({ bloom: n('bloom', 0.8), vignette: n('vignette', 0), fringing: n('fringing', 0.3), saturation: n('saturation', 0), brightness: n('brightness', 0) }, n('seconds', 0.4)); break;
      case 'setLight': {
        const opts: { intensity?: number; color?: string; range?: number } = {};
        if (p.intensity !== undefined && p.intensity !== '') opts.intensity = n('intensity', 1);
        if (p.range !== undefined && p.range !== '') opts.range = n('range', 10);
        if (p.color) opts.color = s('color');
        for (const t of this.targets(s('target'), ctx)) t.setLight?.(opts);
        break;
      }
    }
  }

  // ---------- api for scripts ----------

  private makeApi(): GameApi {
    const self = this;
    const vars = new Proxy({} as Record<string, number | string | boolean>, {
      get: (_t, k) => (typeof k === 'string' ? self.vars.get(k) : undefined),
      set: (_t, k, v) => { if (typeof k === 'string') self.vars.set(k, v as number); return true; },
      has: (_t, k) => typeof k === 'string' && self.vars.has(k),
      ownKeys: () => [...self.vars.keys()],
      getOwnPropertyDescriptor: (_t, k) => (typeof k === 'string' && self.vars.has(k) ? { enumerable: true, configurable: true, value: self.vars.get(k) } : undefined),
    });
    const api: GameApi = {
      get time() { return self.time; }, get dt() { return self.dt; },
      feed: feedApiOf(() => self.feed, () => self.feedMode),
      music: {
        get song() { return self.music.song; }, get beat() { return self.music.beat; }, get bpm() { return self.music.bpm; },
        play: (id, restart = false) => self.music.change(id, restart === true),
        stop: (seconds = 1) => self.music.stop(seconds),
      },
      get [BEAT]() { return self.music; },
      get gravity() { return self.physics.gravity; }, get floorY() { return self.physics.floorY; },
      get input() { return self.inputState; }, get actors() { return self.actors; }, get camera() { return self.cameraActor; },
      get screen() { const r = self.canvas?.getBoundingClientRect(); return { width: r?.width ?? 390, height: r?.height ?? 844 }; },
      find: (name) => self.find(name),
      byTag: (tag) => self.actors.filter((a) => a.hasTag(tag)),
      vars,
      get: (name) => self.vars.get(name),
      set: (name, value) => { self.vars.set(name, value); },
      add: (name, delta) => { const v = Number(self.vars.get(name) ?? 0) + delta; self.vars.set(name, v); return v; },
      chance: (p) => Math.random() < p,
      random: (a = 0, b = 1) => a + Math.random() * (b - a),
      pick: (list) => list[Math.floor(Math.random() * list.length)],
      goToScene: (name) => self.goToScene(name),
      restartScene: () => { self.pendingScene = self.sceneId; },
      showScreen: (name) => self.runAction({ type: 'showScreen', params: { screen: name } }, {}),
      hideScreen: (name) => self.runAction({ type: 'hideScreen', params: { screen: name } }, {}),
      sound: (name, volume = 0.8) => self.runAction({ type: 'playSound', params: { target: name, volume } }, {}),
      note: (pitch, seconds = 0.2, opts = {}) => self.audio.note(pitch, seconds, opts),
      now: () => wallSeconds(),
      get savedAt() { return self.savedAt; }, get secondsAway() { return self.secondsAway; },
      save: () => self.save(),
      discs: (opts = {}) => createDiscWorld(opts),
      log: (text) => self.log('script', String(text)),
      spawn: (template, at) => { const tpl = self.scene.objects.find((o) => o.name === template || o.id === template); return tpl ? self.spawnFrom(tpl, at) : null; },
      marker: (tag) => self.marker(tag),
      timer: (name, seconds) => self.runAction({ type: 'startTimer', params: { name, seconds } }, {}),
      wait: (seconds, fn) => { self.waits.push({ at: self.time + seconds, fn }); },
      slowMotion: (factor, seconds = 1.5) => { self.slowFactor = factor; self.slowUntil = self.time + seconds; },
      vibrate: (ms) => self.vibrate(ms),
      toWorld: (x, y, planeY = 0) => self.toWorld(x, y, planeY),
      shake: (strength = 0.25, seconds = 0.3) => self.fx.shake(strength, seconds),
      flash: (color = '#FFFFFF', seconds = 0.25) => self.fx.flash(color, seconds),
      burst: (at, opts = {}) => self.fx.burst(toVec3(at), opts),
      popText: (text, at, opts = {}) => self.fx.popText(String(text), toVec3(at), opts),
      tween: (target, to, seconds = 0.3, opts = {}) => self.tweenActor(target, to, seconds, opts),
      /** What is under a screen point: the top-most object and where the finger ray hits it (null if nothing). */
      pickAt: (x: number, y: number) => self.pickAt(x, y),
      /** A screen point projected onto any plane (a point on it and its normal), e.g. a standing board. */
      toPlane: (x: number, y: number, point: PosLike, normal: PosLike) => self.toPlane(x, y, toVec3(point), toVec3(normal)),
      /** Fits the camera so a width (metres) fills the screen across, at a distance in front of it (perspective) or for an orthographic camera. */
      fitWidth: (width: number, distance?: number) => self.fitWidth(width, distance),
      toScreen: (pos) => { const cam = self.cameraActor?.entity.camera; if (!cam) return null; const v = toVec3(pos); const out = cam.worldToScreen(new pc.Vec3(v[0], v[1], v[2])); return { x: out.x, y: out.y }; },
      swipeToWorld: (swipe, upRatio) => self.swipeToWorld(swipe, upRatio),
      animations: (filter) => searchClips(filter),
      /** A stable 2D pile of circles in a box (circle-pile.ts): game.circlePile({ left, right, floor, gravity }). */
      circlePile: (opts) => new CirclePile(opts),
      /** A side-view physics world for wheeled vehicles on segment ground (src/runtime/vehicle2d.ts). */
      world2d: (opts?: World2DOptions) => createWorld2D(opts),
      /** Changes the scene's post effects while it runs: game.setPost({ bloom: 0.8, vignette: 0.5 }). */
      setPost: (partial: Record<string, unknown>) => self.postFx?.set(partial),
      /** A fading boost of the post effects: game.postPulse({ bloom: 1, fringing: 0.5 }, 0.4). */
      postPulse: (add: PostPulse, seconds = 0.4) => self.postFx?.pulse(add, seconds),
      /** A virtual joystick (made the first time, then read every frame): { x, y, power, angle, held, tapped }. */
      joystick: (name = 'move', opts = {}) => self.controls.stick(name, opts),
      /** Drag-to-look area: { dx, dy } pixels this frame, held, tapped. */
      lookPad: (name = 'look', opts = {}) => self.controls.pad(name, opts),
      /** A round on-screen button: { held, pressed, released }. */
      touchButton: (name, opts = {}) => self.controls.button(name, opts),
      /** Shows or hides every touch control (they keep working only while shown). */
      showControls: (on = true) => { self.controls.visible = !!on; if (!on) self.controls.releaseAll(); },
    };
    return api;
  }

  // ---------- misc ----------

  setQuality(tier: QualityTier) {
    this.tier = tier; this.quality = profileFor(tier);
    this.app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio);
    const look = resolveLook(this.scene);
    this.look.apply(look, this.quality);
    if (this.sunEntity) applySunQuality(this.sunEntity, look, this.quality);
    this.postFx?.setQuality(this.quality, look);
    this.log('info', `Quality: ${tier}`);
    this.post({ type: 'fps', fps: Math.round(this.fps), tier });
  }

  setSetting(objectId: string, behaviourId: string, key: string, value: number | string | boolean) {
    const a = this.byId.get(objectId);
    const b = a?.behaviours.find((x) => x.ref.id === behaviourId);
    if (b) b.settings[key] = value;
  }

  now() { return this.time; }

  log(kind: LogKind, text: string, object?: string) {
    const entry: LogEntry = { at: Math.round(this.time * 10) / 10, kind, text, object };
    this.logs.push(entry);
    if (this.logs.length > 400) this.logs.splice(0, this.logs.length - 400);
    this.post({ type: 'log', entry });
  }

  post(m: FromRuntime) {
    this.opts.onMessage?.(m);
    if (this.opts.studio && typeof window !== 'undefined' && window.parent && window.parent !== window) {
      try { window.parent.postMessage({ mminer: true, ...m }, '*'); } catch { /* ignore */ }
    }
  }

  /** Animates an actor's position, scale and rotation (degrees) to new values. */
  tweenActor(a: Actor, to: { position?: Vec3; scale?: number | Vec3; rotation?: Vec3; yaw?: number }, seconds: number, opts: { ease?: Ease; then?: () => void } = {}) {
    if (!a || a.dead) return;
    const p0 = a.position, s0 = a.scale, r0 = a.rotation;
    const s1: Vec3 | null = to.scale === undefined ? null : typeof to.scale === 'number' ? [to.scale, to.scale, to.scale] : to.scale;
    const r1: Vec3 | null = to.rotation ?? null;
    // A yaw tween turns the heading (tilt kept); yaw + 360 spins a full turn.
    const y0 = !to.rotation && to.yaw !== undefined ? a.yaw : null;
    const lerp = (x: number, y: number, k: number) => x + (y - x) * k;
    this.fx.tween(seconds, (k) => {
      if (a.dead) return;
      if (to.position) a.setPosition(lerp(p0[0], to.position[0], k), lerp(p0[1], to.position[1], k), lerp(p0[2], to.position[2], k));
      if (s1) a.setScale(lerp(s0[0], s1[0], k), lerp(s0[1], s1[1], k), lerp(s0[2], s1[2], k));
      if (r1) a.setRotation(lerp(r0[0], r1[0], k), lerp(r0[1], r1[1], k), lerp(r0[2], r1[2], k));
      else if (y0 !== null) a.yaw = lerp(y0, to.yaw as number, k);
    }, opts.ease ?? 'out', opts.then, a);
  }

  /** Replaces {variable} with its value. */
  fillText(text: string): string {
    return text.replace(/\{([A-Za-z_][\w]*)\}/g, (_, k) => { const v = this.vars.get(k); return v === undefined ? `{${k}}` : String(typeof v === 'number' ? Math.round(v * 100) / 100 : v); });
  }

  // ---------- game feed (Swipe & Play) ----------

  /** Connects a game feed's SDK (window.SAP): the game waits held for its first start. */
  attachFeed(host: SapLike, booted?: { scene: string; set?: Record<string, number | string | boolean> }): FeedController {
    const self = this;
    let pristine = booted ?? null;
    const target: FeedGame = {
      get project() { return self.project; },
      setHeld: (on) => this.setHeld(on),
      // Un-muted by the Play tap, whose message an iPhone counts as the tap itself.
      setMuted: (on) => { this.audio.muted = on; if (on) this.audio.stopAll(); else this.audio.unlock(); this.music.mute(on); },
      runOver: () => this.music.runOver(),
      startFresh: async (start, mode) => {
        // The first preview can use the scene the game booted into (same scene, same variables): the card shows sooner.
        const reuse = !!pristine && mode === 'preview' && start.scene === pristine.scene && JSON.stringify(start.set ?? {}) === JSON.stringify(pristine.set ?? {});
        pristine = null;
        // A preview plays by itself: real touches and keys do nothing there (built-ins included).
        if (this.input) this.input.realInput = mode !== 'preview';
        if (!reuse) {
          this.initVars();
          for (const [k, v] of Object.entries(start.set ?? {})) this.vars.set(k, v);
          this.pendingScene = null;
          this.slowUntil = 0; this.timeScale = 1;
          this.music.begin(mode);
          await this.loadScene(start.scene);
        }
        // Held until the scene's pictures and models are in (capped): the first frames are the same every
        // time, whatever order the files arrive in.
        if (!this.opts.headless) await this.assets.settled(FEED_ASSET_WAIT_MS);
      },
      getVar: (name) => this.vars.get(name),
      afterFrame: (fn) => { if (this.opts.headless) fn(); else this.app.once('frameend', fn); },
      setInsets: (i) => this.setInsets(i),
      setAutoplay: (on) => { this.autoplayer = on ? new Autoplayer(this.input) : null; },
    };
    this.feed = new FeedController(target, host);
    this.feed.attach();
    return this.feed;
  }

  /**
   * In a feed a results screen (settings.feed.results) never shows: a won level with a next one goes on
   * to it (a level event, level + 1, the scene again), anything else ends the run (or loops the preview).
   */
  private feedTakesScreen(ref: string): boolean {
    if (!this.feed?.mode || !isResultsScreen(this.project, ref)) return false;
    this.feedEndsRound();
    return true;
  }

  /**
   * In a feed a results scene (settings.feed.results.scenes) never loads: going to it ends the round the way
   * a results screen does, and the feed's own end card takes over. Outside a feed (the plain HTML export, the
   * studio's play test, any other site) this is always false: the scene loads and the game shows its own
   * results and Play again. Going to the scene the game is already in is a restart, never an ending.
   */
  private feedTakesScene(id: string): boolean {
    if (!this.feed?.mode || id === this.sceneId || !isResultsScene(this.project, id)) return false;
    // The run is over: the scene it ended in stands still behind the feed's end card, as it would be gone outside a feed.
    if (this.feedEndsRound() === 'over') this.paused = true;
    return true;
  }

  /**
   * A round of a feed run reached its results (a results screen or scene), once per scene load: a won level
   * with a next one goes on (a level event, level + 1, the scene again); anything else ends the run (a preview
   * starts again by itself). A run that a script or the End the run action already ended stays ended, with no
   * next level: FeedController.over answers once per run.
   */
  private feedEndsRound(): 'next' | 'over' | null {
    const feed = this.feed;
    if (!feed?.mode || this.feedRoundDone) return null;
    this.feedRoundDone = true;
    const r = this.project.settings.feed?.results ?? {};
    if (feed.mode === 'play' && !feed.runEnded && r.next && this.vars.get(r.next) === true) {
      const lv = r.level ?? 'level';
      const n = Number(this.vars.get(lv) ?? 0) || 0;
      feed.level(n);
      this.waits.push({ at: this.time + FEED_NEXT_LEVEL_DELAY, fn: () => { this.vars.set(lv, n + 1); this.pendingScene = this.sceneId; } });
      return 'next';
    }
    feed.over();
    return 'over';
  }

  setHeld(on: boolean) {
    if (this.held === on) return;
    this.held = on;
    if (this.app) this.app.autoRender = !on;
    // The song first: nothing of it may be left to hear when the sound wakes.
    this.music.hold(on);
    if (on) { this.controls.releaseAll(); this.audio.suspend(); } else this.audio.resume();
  }

  /** Keeps the screens (HUD, menus) inside these insets. */
  setInsets(i: Insets) {
    const r = this.overlays?.root;
    if (!r) return;
    r.style.top = `${Math.max(0, i.top, this.opts.insetTop ?? 0)}px`;
    r.style.right = `${Math.max(0, i.right)}px`;
    r.style.bottom = `${Math.max(0, i.bottom)}px`;
    r.style.left = `${Math.max(0, i.left)}px`;
  }

  setEditMode(on: boolean) {
    this.editMode = on;
    this.paused = on || this.overlays.shown().some((id) => this.project.screens.find((x) => x.id === id)?.pausesGame);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.autoplayer = null;
    for (const off of this.offs) off();
    this.music.destroy();
    this.disposeScene();
    this.resizeObs?.disconnect();
    this.input?.destroy();
    this.overlays?.destroy();
    this.fx?.destroy();
    this.look?.destroy();
    this.audio.close();
    try { this.app.destroy(); } catch { /* ignore */ }
    this.canvas?.remove();
    this.fade?.remove();
  }
}
