/**
 * The editor's 3D view: builds the scene with the shared world builder, shows gizmos for
 * selection and transform tools, orbits with two fingers (or one with the Orbit tool), picks on tap.
 */
import { mediaBase } from '@sap/mminer/library/media';
import * as pc from 'playcanvas';
import type { Asset, Mode, Project, Scene, SceneObject, Vec3 } from '@sap/mminer/core/schema';
import { sceneMode } from '@sap/mminer/core/schema';
import { InputManager } from '@sap/mminer/runtime/input';
import { applySunToLight, createLookHandles, resolveLook, type LookHandles } from '@sap/mminer/runtime/looks';
import { rayBox } from '@sap/mminer/runtime/physics';
import { profileFor } from '@sap/mminer/runtime/quality';
import { applyTransform, buildObject, worldBounds, type AssetProvider, type Built } from '@sap/mminer/runtime/world';
import { blobUrl } from '@sap/mminer/storage/db';
import { initDecoders } from '@sap/mminer/runtime/decoders';
import type { Tool } from '../store';

export interface TransformPatch { position?: Vec3; rotation?: Vec3; scale?: Vec3; }

export interface ViewportCallbacks {
  onSelect(id: string | null): void;
  onTransform(id: string, patch: TransformPatch, final: boolean): void;
  onFrame?(info: { selectedScreen: { x: number; y: number } | null }): void;
}

export class StudioAssets implements AssetProvider {
  private textures = new Map<string, Promise<pc.Texture | undefined>>();
  private containers = new Map<string, Promise<pc.Asset | undefined>>();
  constructor(private app: pc.AppBase, private getProject: () => Project | null) {}
  get(id: string): Asset | undefined { return this.getProject()?.assets.find((a) => a.id === id); }
  async url(id: string): Promise<string | undefined> {
    const a = this.get(id);
    if (!a) return undefined;
    if (a.blobKey) return blobUrl(a.blobKey);
    return a.meta.url as string | undefined;
  }
  texture(id: string): Promise<pc.Texture | undefined> {
    if (!this.textures.has(id)) this.textures.set(id, (async () => {
      const url = await this.url(id); if (!url) return undefined;
      return new Promise<pc.Texture | undefined>((resolve) => {
        const asset = new pc.Asset(`tex-${id}`, 'texture', { url, filename: `${id}.png` });
        asset.once('load', () => resolve(asset.resource as pc.Texture)); asset.once('error', () => resolve(undefined));
        this.app.assets.add(asset); this.app.assets.load(asset);
      });
    })());
    return this.textures.get(id)!;
  }
  container(id: string): Promise<pc.Asset | undefined> {
    if (!this.containers.has(id)) this.containers.set(id, (async () => {
      const url = await this.url(id); if (!url) return undefined;
      return new Promise<pc.Asset | undefined>((resolve) => this.app.assets.loadFromUrlAndFilename(url, `${id}.${this.get(id)?.meta.format === 'gltf' ? 'gltf' : 'glb'}`, 'container', (err, asset) => resolve(err || !asset ? undefined : asset)));
    })());
    return this.containers.get(id)!;
  }
}

const AXIS_COLORS = { x: new pc.Color(0.88, 0.35, 0.35), y: new pc.Color(0.35, 0.78, 0.43), z: new pc.Color(0.3, 0.55, 1) };
const SEL_COLOR = new pc.Color(0.95, 0.7, 0.24);
const GRID_COLOR = new pc.Color(1, 1, 1, 0.18);

type DragKind = 'none' | 'orbit' | 'pan' | 'axis' | 'plane' | 'rotate' | 'scale';

export class EditorViewport {
  app!: pc.Application;
  canvas!: HTMLCanvasElement;
  input!: InputManager;
  cameraEntity!: pc.Entity;
  look!: LookHandles;
  private assets!: StudioAssets;
  private built = new Map<string, Built>();
  private hashes = new Map<string, string>();
  private project: Project | null = null;
  private scene: Scene | null = null;
  private mode: Mode = '3d';
  private sceneKey = '';
  selectedId: string | null = null;
  tool: Tool = 'move';
  snap = true;
  // orbit state
  private target = new pc.Vec3(0, 0.8, 0);
  private yaw = 0;
  private pitch = -24;
  private distance = 14;
  private orthoHeight = 6;
  // drag state
  private drag: DragKind = 'none';
  private dragAxis: 'x' | 'y' | 'z' = 'x';
  private dragStart: { pos: Vec3; rot: Vec3; scale: Vec3; hit: Vec3 | null; px: number; py: number } | null = null;
  private resizeObs: ResizeObserver | null = null;
  private destroyed = false;
  private pinchCommit: string | null = null;
  private handleScreen: Record<'x' | 'y' | 'z', { x: number; y: number }> | null = null;

  constructor(public container: HTMLElement, private cb: ViewportCallbacks) {}

  mount() {
    this.canvas = document.createElement('canvas');
    this.container.appendChild(this.canvas);
    this.app = new pc.Application(this.canvas, { graphicsDeviceOptions: { antialias: true, alpha: false, powerPreference: 'high-performance' } });
    this.app.setCanvasFillMode(pc.FILLMODE_NONE);
    this.app.setCanvasResolution(pc.RESOLUTION_AUTO);
    this.app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.assets = new StudioAssets(this.app, () => this.project);
    this.cameraEntity = new pc.Entity('editor-camera');
    this.cameraEntity.addComponent('camera', { fov: 55, nearClip: 0.05, farClip: 600, clearColor: new pc.Color(0.55, 0.76, 0.93) });
    (this.cameraEntity.camera as unknown as { toneMapping: number }).toneMapping = pc.TONEMAP_ACES;
    this.app.root.addChild(this.cameraEntity);
    this.look = createLookHandles(this.app, () => this.cameraEntity, '3d');
    this.input = new InputManager(this.canvas);
    this.wireInput();
    this.resize();
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(this.container);
    this.app.on('update', (dt: number) => this.frame(dt));
    this.app.start();
    this.updateCamera();
    void initDecoders(this.app, { draco: { jsUrl: `${mediaBase()}draco/draco_decoder_gltf.js`, wasmUrl: `${mediaBase()}draco/draco_decoder_gltf.wasm` } });
  }

  private resize() {
    const r = this.container.getBoundingClientRect();
    this.app.resizeCanvas(Math.max(2, Math.floor(r.width)), Math.max(2, Math.floor(r.height)));
  }

  destroy() {
    this.destroyed = true;
    this.resizeObs?.disconnect();
    this.input?.destroy();
    for (const b of this.built.values()) b.dispose();
    this.built.clear();
    this.look?.destroy();
    try { this.app.destroy(); } catch { /* ignore */ }
    this.canvas?.remove();
  }

  // ---------- scene sync ----------

  setScene(project: Project, scene: Scene) {
    const freshScene = scene.id !== this.sceneKey;
    this.project = project;
    this.scene = scene;
    this.mode = sceneMode(project, scene);
    if (freshScene) {
      for (const b of this.built.values()) b.dispose();
      this.built.clear(); this.hashes.clear();
      this.sceneKey = scene.id;
      this.resetCamera();
    }
    const ctx = { app: this.app, assets: this.assets, mode: this.mode, quality: profileFor('high'), editor: true };
    const seen = new Set<string>();
    let structural = false;
    for (const o of scene.objects) {
      seen.add(o.id);
      const h = hashOf(o);
      const prev = this.hashes.get(o.id);
      if (prev === h) { const b = this.built.get(o.id)!; if (!sameTransform(b.obj, o)) applyTransform(b.entity, o); b.obj = o; continue; }
      const old = this.built.get(o.id);
      if (old) old.dispose();
      const b = buildObject(ctx, o);
      this.built.set(o.id, b);
      this.hashes.set(o.id, h);
      structural = true;
    }
    for (const id of [...this.built.keys()]) if (!seen.has(id)) { this.built.get(id)!.dispose(); this.built.delete(id); this.hashes.delete(id); structural = true; }
    if (structural || freshScene) {
      for (const o of scene.objects) {
        const b = this.built.get(o.id)!;
        const parent = o.parent ? this.built.get(o.parent)?.entity : null;
        const want = parent ?? this.app.root;
        if (b.entity.parent !== want) { b.entity.parent?.removeChild(b.entity); want.addChild(b.entity); }
      }
    }
    const look = resolveLook(scene);
    this.look.sky.enabled = this.mode === '3d';
    this.look.apply(look, profileFor('high'));
    const sun = scene.objects.find((o) => o.light?.type === 'directional');
    if (sun) { const b = this.built.get(sun.id); if (b) applySunToLight(b.entity, { ...look, sunAngle: [-sun.rotation[0], sun.rotation[1]] }, profileFor('high')); }
    if (this.cameraEntity.camera) {
      this.cameraEntity.camera.projection = this.mode === '2d' ? pc.PROJECTION_ORTHOGRAPHIC : pc.PROJECTION_PERSPECTIVE;
      this.cameraEntity.camera.orthoHeight = this.orthoHeight;
    }
  }

  setSelected(id: string | null) { this.selectedId = id; }
  setTool(t: Tool) { this.tool = t; }
  setSnap(s: boolean) { this.snap = s; }

  resetCamera() {
    if (this.mode === '2d') { this.target.set(0, 0, 0); this.yaw = 0; this.pitch = 0; this.distance = 20; this.orthoHeight = 6; }
    else { this.target.set(0, 0.8, 0); this.yaw = 0; this.pitch = -24; this.distance = 14; }
    this.updateCamera();
  }

  focusOn(id: string) {
    const b = this.built.get(id);
    if (!b) return;
    const wb = worldBounds(b);
    this.target.set(wb.center[0], wb.center[1], wb.center[2]);
    const size = Math.max(wb.max[0] - wb.min[0], wb.max[1] - wb.min[1], wb.max[2] - wb.min[2]);
    this.distance = Math.max(3, size * 2.5);
    this.updateCamera();
  }

  /** Looks through a scene camera (for a quick preview) by copying its transform. */
  lookThrough(obj: SceneObject) {
    const b = this.built.get(obj.id);
    if (!b) return;
    const p = b.entity.getPosition();
    const f = b.entity.forward;
    this.distance = 10;
    this.target.set(p.x + f.x * this.distance, p.y + f.y * this.distance, p.z + f.z * this.distance);
    const e = b.entity.getEulerAngles();
    this.pitch = e.x; this.yaw = e.y;
    this.updateCamera();
  }

  private updateCamera() {
    const cam = this.cameraEntity;
    if (this.mode === '2d') {
      cam.setPosition(this.target.x, this.target.y, this.target.z + 20);
      cam.setEulerAngles(0, 0, 0);
      if (cam.camera) cam.camera.orthoHeight = this.orthoHeight;
      return;
    }
    const yawR = this.yaw * Math.PI / 180, pitchR = this.pitch * Math.PI / 180;
    const cp = Math.cos(pitchR);
    const x = this.target.x + Math.sin(yawR) * cp * this.distance;
    const y = this.target.y - Math.sin(pitchR) * this.distance;
    const z = this.target.z + Math.cos(yawR) * cp * this.distance;
    cam.setPosition(x, Math.max(0.2, y), z);
    cam.lookAt(this.target);
  }

  // ---------- picking ----------

  private ray(x: number, y: number): { o: Vec3; d: Vec3 } | null {
    const cam = this.cameraEntity.camera;
    if (!cam) return null;
    const from = cam.screenToWorld(x, y, cam.nearClip);
    const to = cam.screenToWorld(x, y, cam.farClip);
    const dir = new pc.Vec3().sub2(to, from).normalize();
    return { o: [from.x, from.y, from.z], d: [dir.x, dir.y, dir.z] };
  }

  pick(x: number, y: number): string | null {
    const r = this.ray(x, y);
    if (!r) return null;
    let best: { id: string; t: number } | null = null;
    const eye = this.cameraEntity.getPosition();
    for (const [id, b] of this.built) {
      if (b.obj.kind === 'group') continue;
      if (b.obj.parent) continue; // children are picked through their group for now
      if (b.obj.kind === 'camera' && b.entity.getPosition().distance(eye) <= 3) continue; // its marker is hidden up close
      const wb = worldBounds(b);
      const half: Vec3 = [Math.max(0.15, (wb.max[0] - wb.min[0]) / 2), Math.max(0.15, (wb.max[1] - wb.min[1]) / 2), Math.max(0.15, (wb.max[2] - wb.min[2]) / 2)];
      const t = rayBox(r.o, r.d, wb.center, half);
      if (t !== null && (!best || t < best.t)) best = { id, t };
    }
    // Prefer small things over the ground when both are hit.
    if (best) {
      const b = this.built.get(best.id)!;
      const wb = worldBounds(b);
      const vol = (wb.max[0] - wb.min[0]) * (wb.max[1] - wb.min[1]) * (wb.max[2] - wb.min[2]);
      if (vol > 200) {
        for (const [id, o] of this.built) {
          if (id === best.id || o.obj.parent || o.obj.kind === 'group') continue;
          const ob = worldBounds(o);
          const half: Vec3 = [Math.max(0.25, (ob.max[0] - ob.min[0]) / 2), Math.max(0.25, (ob.max[1] - ob.min[1]) / 2), Math.max(0.25, (ob.max[2] - ob.min[2]) / 2)];
          const t = rayBox(r.o, r.d, ob.center, half);
          if (t !== null && t < best.t + 3) { const v2 = (ob.max[0] - ob.min[0]) * (ob.max[1] - ob.min[1]) * (ob.max[2] - ob.min[2]); if (v2 < 200) { best = { id, t }; break; } }
        }
      }
    }
    return best?.id ?? null;
  }

  private planeHit(x: number, y: number, planeY: number): Vec3 | null {
    const r = this.ray(x, y);
    if (!r) return null;
    if (this.mode === '2d') return [r.o[0], r.o[1], planeY];
    if (Math.abs(r.d[1]) < 1e-5) return null;
    const t = (planeY - r.o[1]) / r.d[1];
    if (t < 0) return null;
    return [r.o[0] + r.d[0] * t, planeY, r.o[2] + r.d[2] * t];
  }

  private screenOf(p: Vec3): { x: number; y: number } | null {
    const cam = this.cameraEntity.camera;
    if (!cam) return null;
    const out = cam.worldToScreen(new pc.Vec3(p[0], p[1], p[2]));
    if (out.z < 0) return null;
    return { x: out.x, y: out.y };
  }

  private snapValue(v: number, step: number) { return this.snap ? Math.round(v / step) * step : v; }

  // ---------- input ----------

  private wireInput() {
    const inp = this.input;
    inp.on('tap', (e) => {
      const id = this.pick(e.x, e.y);
      this.cb.onSelect(id);
    });
    inp.on('dragstart', (e) => {
      this.drag = 'none';
      const sel = this.selectedId ? this.built.get(this.selectedId) : null;
      if (sel && this.tool !== 'orbit') {
        // Axis handle?
        if (this.handleScreen && this.tool === 'move') {
          for (const axis of ['x', 'y', 'z'] as const) {
            const h = this.handleScreen[axis];
            if (Math.hypot(h.x - e.x, h.y - e.y) < 26) { this.drag = 'axis'; this.dragAxis = axis; break; }
          }
        }
        if (this.drag === 'none' && this.pick(e.x, e.y) === this.selectedId) {
          this.drag = this.tool === 'move' ? 'plane' : this.tool === 'rotate' ? 'rotate' : 'scale';
        }
        if (this.drag !== 'none') {
          const o = sel.obj;
          const hit = this.planeHit(e.x, e.y, this.mode === '2d' ? o.position[2] : o.position[1]);
          this.dragStart = { pos: [...o.position] as Vec3, rot: [...o.rotation] as Vec3, scale: [...o.scale] as Vec3, hit, px: e.x, py: e.y };
          return;
        }
      }
      this.drag = this.mode === '2d' ? 'pan' : 'orbit';
    });
    inp.on('drag', (e) => {
      if (e.pointers === 2) { this.orbitBy(e.dx, e.dy); return; }
      const sel = this.selectedId ? this.built.get(this.selectedId) : null;
      switch (this.drag) {
        case 'orbit': this.orbitBy(e.dx, e.dy); break;
        case 'pan': this.panBy(e.dx, e.dy); break;
        case 'plane': {
          if (!sel || !this.dragStart) return;
          const o = sel.obj;
          const hit = this.planeHit(e.x, e.y, this.mode === '2d' ? this.dragStart.pos[2] : this.dragStart.pos[1]);
          if (!hit || !this.dragStart.hit) return;
          const d: Vec3 = [hit[0] - this.dragStart.hit[0], hit[1] - this.dragStart.hit[1], hit[2] - this.dragStart.hit[2]];
          const pos: Vec3 = this.mode === '2d'
            ? [this.snapValue(this.dragStart.pos[0] + d[0], 0.5), this.snapValue(this.dragStart.pos[1] + d[1], 0.5), this.dragStart.pos[2]]
            : [this.snapValue(this.dragStart.pos[0] + d[0], 0.5), this.dragStart.pos[1], this.snapValue(this.dragStart.pos[2] + d[2], 0.5)];
          this.applyLive(o, { position: pos });
          break;
        }
        case 'axis': {
          if (!sel || !this.dragStart || !this.handleScreen) return;
          const o = sel.obj;
          const center = this.screenOf(this.dragStart.pos); const h = this.handleScreen[this.dragAxis];
          if (!center) return;
          const ax = h.x - center.x, ay = h.y - center.y; const len2 = ax * ax + ay * ay || 1;
          const along = ((e.x - this.dragStart.px) * ax + (e.y - this.dragStart.py) * ay) / len2;
          const worldLen = this.handleLength();
          const pos: Vec3 = [...this.dragStart.pos] as Vec3;
          const i = this.dragAxis === 'x' ? 0 : this.dragAxis === 'y' ? 1 : 2;
          pos[i] = this.snapValue(this.dragStart.pos[i] + along * worldLen, 0.5);
          this.applyLive(o, { position: pos });
          break;
        }
        case 'rotate': {
          if (!sel || !this.dragStart) return;
          const o = sel.obj;
          const deg = this.dragStart.rot[1] + (e.x - this.dragStart.px) * 0.6;
          const rot: Vec3 = this.mode === '2d' ? [this.dragStart.rot[0], this.dragStart.rot[1], this.snapValue(this.dragStart.rot[2] - (e.x - this.dragStart.px) * 0.6, 15)] : [this.dragStart.rot[0], this.snapValue(deg, 15), this.dragStart.rot[2]];
          this.applyLive(o, { rotation: rot });
          break;
        }
        case 'scale': {
          if (!sel || !this.dragStart) return;
          const o = sel.obj;
          const f = Math.max(0.05, 1 - (e.y - this.dragStart.py) * 0.008);
          const s: Vec3 = this.dragStart.scale.map((v) => Math.max(0.01, this.snapValue(v * f, 0.25))) as Vec3;
          this.applyLive(o, { scale: s });
          break;
        }
      }
    });
    inp.on('up', (e) => {
      // A pinch-to-scale is saved once, when the last finger lifts.
      if (e.pointers > 0 || !this.pinchCommit) return;
      const b = this.built.get(this.pinchCommit);
      this.pinchCommit = null;
      if (b) this.cb.onTransform(b.obj.id, { scale: [...b.obj.scale] as Vec3 }, true);
    });
    inp.on('dragend', () => {
      const sel = this.selectedId ? this.built.get(this.selectedId) : null;
      if (sel && this.drag !== 'none' && this.drag !== 'orbit' && this.drag !== 'pan') {
        const o = sel.obj;
        this.cb.onTransform(o.id, { position: [...o.position] as Vec3, rotation: [...o.rotation] as Vec3, scale: [...o.scale] as Vec3 }, true);
      }
      this.drag = 'none'; this.dragStart = null;
    });
    inp.on('pinch', (p) => {
      const sel = this.selectedId ? this.built.get(this.selectedId) : null;
      if (sel && this.tool === 'scale') {
        const o = sel.obj;
        const s: Vec3 = o.scale.map((v) => Math.max(0.01, v * p.scale)) as Vec3;
        this.applyLive(o, { scale: s });
        this.pinchCommit = o.id;
        return;
      }
      if (this.mode === '2d') this.orthoHeight = Math.min(60, Math.max(1, this.orthoHeight / p.scale));
      else this.distance = Math.min(90, Math.max(1.5, this.distance / p.scale));
      this.updateCamera();
    });
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const k = e.deltaY > 0 ? 1.1 : 0.9;
      if (this.mode === '2d') this.orthoHeight = Math.min(60, Math.max(1, this.orthoHeight * k)); else this.distance = Math.min(90, Math.max(1.5, this.distance * k));
      this.updateCamera();
    }, { passive: false });
  }

  private applyLive(o: SceneObject, patch: TransformPatch) {
    // Never mutate the store's object: undo snapshots share it. Work on a copy until the store catches up.
    const next: SceneObject = { ...o, ...patch };
    const b = this.built.get(o.id);
    if (b) { b.obj = next; applyTransform(b.entity, next); }
    this.cb.onTransform(o.id, patch, false);
  }

  private orbitBy(dx: number, dy: number) {
    if (this.mode === '2d') { this.panBy(dx, dy); return; }
    this.yaw -= dx * 0.4;
    this.pitch = Math.max(-85, Math.min(5, this.pitch - dy * 0.3));
    this.updateCamera();
  }

  private panBy(dx: number, dy: number) {
    const r = this.container.getBoundingClientRect();
    if (this.mode === '2d') {
      const unitsPerPx = (this.orthoHeight * 2) / Math.max(1, r.height);
      this.target.x -= dx * unitsPerPx; this.target.y += dy * unitsPerPx;
    } else {
      const right = this.cameraEntity.right, up = this.cameraEntity.up;
      const k = this.distance * 0.0015;
      this.target.x -= (right.x * dx - up.x * dy) * k; this.target.y -= (right.y * dx - up.y * dy) * k; this.target.z -= (right.z * dx - up.z * dy) * k;
    }
    this.updateCamera();
  }

  private handleLength() { return this.mode === '2d' ? this.orthoHeight * 0.25 : this.distance * 0.11; }

  // ---------- per frame ----------

  private frame(dt: number) {
    if (this.destroyed) return;
    const eye = this.cameraEntity.getPosition();
    for (const b of this.built.values()) {
      b.tick?.(dt);
      // A scene camera's marker right in front of the editor view would hide the scene: fade it out up close.
      if (b.obj.kind === 'camera') {
        const far = b.entity.getPosition().distance(eye) > 3;
        for (const c of b.entity.children) (c as pc.Entity).enabled = far;
      }
    }
    this.drawGrid();
    this.handleScreen = null;
    let selectedScreen: { x: number; y: number } | null = null;
    const sel = this.selectedId ? this.built.get(this.selectedId) : null;
    if (sel) {
      const wb = worldBounds(sel);
      this.drawBox(wb.min, wb.max, SEL_COLOR);
      selectedScreen = this.screenOf([wb.center[0], wb.max[1] + 0.25, wb.center[2]]);
      if (this.tool === 'move') {
        const c = wb.center; const L = this.handleLength();
        const ends: Record<'x' | 'y' | 'z', Vec3> = { x: [c[0] + L, c[1], c[2]], y: [c[0], c[1] + L, c[2]], z: [c[0], c[1], c[2] + L] };
        const hs: Record<'x' | 'y' | 'z', { x: number; y: number }> = { x: { x: -999, y: -999 }, y: { x: -999, y: -999 }, z: { x: -999, y: -999 } };
        for (const axis of ['x', 'y', 'z'] as const) {
          if (this.mode === '2d' && axis === 'z') continue;
          this.app.drawLine(new pc.Vec3(c[0], c[1], c[2]), new pc.Vec3(...ends[axis]), AXIS_COLORS[axis], false);
          const tip = ends[axis]; const r = L * 0.08;
          this.drawBox([tip[0] - r, tip[1] - r, tip[2] - r], [tip[0] + r, tip[1] + r, tip[2] + r], AXIS_COLORS[axis]);
          const s = this.screenOf(tip); if (s) hs[axis] = s;
        }
        this.handleScreen = hs;
      } else if (this.tool === 'rotate') {
        const c = wb.center; const R = Math.max(wb.max[0] - wb.min[0], wb.max[2] - wb.min[2]) * 0.7 + 0.2;
        const pts: pc.Vec3[] = [];
        for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2; const p = this.mode === '2d' ? new pc.Vec3(c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R, c[2]) : new pc.Vec3(c[0] + Math.cos(a) * R, c[1], c[2] + Math.sin(a) * R); if (i > 0) pts.push(pts[pts.length - 1], p); else pts.push(p); }
        pts.pop();
        this.app.drawLines(pts, AXIS_COLORS.y, false);
      }
    }
    this.cb.onFrame?.({ selectedScreen });
  }

  private drawBox(min: Vec3, max: Vec3, color: pc.Color) {
    const P = (x: number, y: number, z: number) => new pc.Vec3(x, y, z);
    const c = [P(min[0], min[1], min[2]), P(max[0], min[1], min[2]), P(max[0], min[1], max[2]), P(min[0], min[1], max[2]), P(min[0], max[1], min[2]), P(max[0], max[1], min[2]), P(max[0], max[1], max[2]), P(min[0], max[1], max[2])];
    const e = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    const lines: pc.Vec3[] = [];
    for (const [i, j] of e) lines.push(c[i], c[j]);
    this.app.drawLines(lines, color, false);
  }

  private drawGrid() {
    if (this.mode === '2d') return;
    const y = (this.scene?.floorY ?? 0) + 0.01;
    const n = 10, s = 1;
    const lines: pc.Vec3[] = [];
    for (let i = -n; i <= n; i++) {
      lines.push(new pc.Vec3(i * s, y, -n * s), new pc.Vec3(i * s, y, n * s));
      lines.push(new pc.Vec3(-n * s, y, i * s), new pc.Vec3(n * s, y, i * s));
    }
    this.app.drawLines(lines, GRID_COLOR, true);
  }
}

function hashOf(o: SceneObject): string {
  const { position, rotation, scale, ...rest } = o;
  void position; void rotation; void scale;
  return JSON.stringify(rest);
}

function sameTransform(a: SceneObject, b: SceneObject): boolean {
  return a.position.every((v, i) => v === b.position[i]) && a.rotation.every((v, i) => v === b.rotation[i]) && a.scale.every((v, i) => v === b.scale[i]);
}
