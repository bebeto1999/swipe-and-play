/**
 * Inspector › Look › Animations (characters and models): the animation library as a searchable,
 * category-filtered list. Tapping a clip plays it on this object in a small live view at the top of
 * the Inspector; "Idle / Walk / Run" set it as the Animator's clip for that role.
 */
import { t } from '@sap/shared/i18n';
import { named } from '@/i18n/say';
import { mediaBase } from '@sap/mminer/library/media';
import { useEffect, useRef, useState } from 'preact/hooks';
import * as pc from 'playcanvas';
import type { Project, SceneObject } from '@sap/mminer/core/schema';
import { newBehaviour } from '@sap/mminer/core/defaults';
import { builtinDefaults } from '@sap/mminer/runtime/builtins';
import { buildObject, type Built } from '@sap/mminer/runtime/world';
import { profileFor } from '@sap/mminer/runtime/quality';
import { initDecoders } from '@sap/mminer/runtime/decoders';
import { findClip, LOCO_STYLES, type ClipInfo } from '@sap/mminer/runtime/anim';
import { StudioAssets } from '../viewport/EditorViewport';
import { attachBehaviour, project, showToast, updateBehaviour } from '../store';
import { ClipBrowser } from '../logic/ClipPicker';
import { Button, Label } from '../components/ui';

type Role = 'idle' | 'walk' | 'run';

/** A tiny engine that shows one object playing one clip (lives only while the Inspector previews). */
class Preview {
  app: pc.Application;
  private built: Built;
  private cam: pc.Entity;
  private framed = false;
  private clip = '';
  private wait = 0;
  private obs: ResizeObserver;
  private canvas: HTMLCanvasElement;

  constructor(private host: HTMLElement, obj: SceneObject, p: Project) {
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'width:100%;height:100%;display:block;touch-action:none';
    host.appendChild(this.canvas);
    const app = new pc.Application(this.canvas, { graphicsDeviceOptions: { antialias: true, alpha: false } });
    this.app = app;
    app.setCanvasFillMode(pc.FILLMODE_NONE);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    app.scene.ambientLight = new pc.Color(0.5, 0.52, 0.58);
    this.cam = new pc.Entity('preview-cam');
    this.cam.addComponent('camera', { fov: 38, nearClip: 0.05, farClip: 200, clearColor: new pc.Color(0.11, 0.12, 0.15) });
    app.root.addChild(this.cam);
    const sun = new pc.Entity('sun');
    sun.addComponent('light', { type: 'directional', intensity: 1.15, color: new pc.Color(1, 0.97, 0.92), castShadows: false });
    sun.setEulerAngles(45, 30, 0);
    app.root.addChild(sun);
    const fill = new pc.Entity('fill');
    fill.addComponent('light', { type: 'directional', intensity: 0.35, color: new pc.Color(0.7, 0.8, 1), castShadows: false });
    fill.setEulerAngles(30, 200, 0);
    app.root.addChild(fill);
    const floor = new pc.Entity('floor');
    const fm = new pc.StandardMaterial(); fm.diffuse.set(0.17, 0.19, 0.23); fm.update();
    floor.addComponent('render', { type: 'cylinder', material: fm, castShadows: false });
    floor.setLocalScale(1.6, 0.02, 1.6);
    floor.setLocalPosition(0, -0.01, 0);
    app.root.addChild(floor);
    void initDecoders(app, { draco: { jsUrl: `${mediaBase()}draco/draco_decoder_gltf.js`, wasmUrl: `${mediaBase()}draco/draco_decoder_gltf.wasm` } });
    const assets = new StudioAssets(app, () => p);
    const copy: SceneObject = { ...obj, position: [0, 0, 0], rotation: [0, 0, 0], parent: null, behaviours: [], visible: true };
    this.built = buildObject({ app, assets, mode: '3d', quality: profileFor('high'), editor: false }, copy);
    app.root.addChild(this.built.entity);
    this.obs = new ResizeObserver(() => this.resize());
    this.obs.observe(host);
    this.resize();
    app.on('update', (dt: number) => this.frame(dt));
    app.start();
  }

  play(clip: string) {
    this.clip = clip;
    this.wait = 0;
    this.built.rig?.play(clip, { fade: 0.25 });
  }

  private resize() {
    const r = this.host.getBoundingClientRect();
    this.app.resizeCanvas(Math.max(2, Math.floor(r.width)), Math.max(2, Math.floor(r.height)));
  }

  private frame(dt: number) {
    this.built.tick?.(dt);
    if (!this.framed && this.built.ready !== false) this.frameObject();
    // One-shots play again after a short pause so the move can be watched more than once.
    const rig = this.built.rig;
    if (rig && this.clip && rig.current !== this.clip) {
      this.wait += dt;
      if (this.wait > 0.8) this.play(this.clip);
    }
  }

  private frameObject() {
    // Skinned meshes report their bounds late, so a rigged model is framed by its bones; others by their meshes.
    const min = new pc.Vec3(Infinity, Infinity, Infinity), max = new pc.Vec3(-Infinity, -Infinity, -Infinity);
    const grow = (p: pc.Vec3) => { min.min(p); max.max(p); };
    let any = false;
    for (const r of this.built.entity.findComponents('render') as pc.RenderComponent[]) {
      for (const mi of r.meshInstances) {
        if (mi.skinInstance) { for (const b of mi.skinInstance.bones) { grow(b.getPosition()); any = true; } continue; }
        grow(mi.aabb.getMin()); grow(mi.aabb.getMax()); any = true;
      }
    }
    if (!any || !Number.isFinite(min.x)) return;
    const box = new pc.BoundingBox();
    box.setMinMax(min, max);
    box.halfExtents.y *= 1.08;
    this.framed = true;
    const c = box.center, h = Math.max(box.halfExtents.y * 2, box.halfExtents.x * 1.2, 0.3);
    const dist = (h / (2 * Math.tan((38 * Math.PI) / 360))) * 1.25 + box.halfExtents.z;
    this.cam.setPosition(c.x + dist * 0.35, c.y + h * 0.12, c.z + dist * 0.94);
    this.cam.lookAt(c.x, c.y, c.z);
  }

  destroy() {
    this.obs.disconnect();
    this.built.dispose();
    try { this.app.destroy(); } catch { /* ignore */ }
    this.canvas.remove();
  }
}

/** The live preview strip: the object playing `clip` (restarts when `nonce` changes). */
export function AnimPreview({ obj, clip, nonce, height = 220 }: { obj: SceneObject; clip: string; nonce: number; height?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<Preview | null>(null);
  const p = project.value;
  const look = JSON.stringify([obj.kind, obj.character, obj.render?.asset, obj.render?.material, obj.scale]);
  useEffect(() => {
    if (!host.current || !p) return;
    const v = new Preview(host.current, obj, p);
    view.current = v;
    v.play(clip);
    return () => { v.destroy(); if (view.current === v) view.current = null; };
  }, [obj.id, look]);
  useEffect(() => { view.current?.play(clip); }, [clip, nonce]);
  return <div ref={host} style={{ height, flex: 'none', position: 'relative', overflow: 'hidden', background: '#1C1F26' }} />;
}

/** The Animator on this object (added when a role is set and it has none). */
function animatorOf(o: SceneObject) { return o.behaviours.find((b) => b.kind === 'builtin' && b.ref === 'animator'); }

export function AnimationsSection({ o, previewing, onPreview }: { o: SceneObject; previewing: string; onPreview: (clip: string) => void }) {
  const [open, setOpen] = useState(false);
  const animator = animatorOf(o);
  const roleOf = (r: Role) => String(animator?.settings[`${r}Clip`] ?? '');
  const style = String(animator?.settings.style ?? 'normal');
  const useAs = (r: Role, id: string) => {
    if (animator) updateBehaviour(o.id, animator.id, (b) => { b.settings[`${r}Clip`] = id; });
    else attachBehaviour(o.id, newBehaviour('builtin', 'animator', 'Animator', { ...builtinDefaults('animator'), [`${r}Clip`]: id }));
    showToast(t`${clipName(id)} is now the ${named(r, 'animation')}`);
  };
  const clearRole = (r: Role) => { if (animator) updateBehaviour(o.id, animator.id, (b) => { b.settings[`${r}Clip`] = ''; }); };
  const setStyle = (st: string) => {
    if (animator) updateBehaviour(o.id, animator.id, (b) => { b.settings.style = st; });
    else attachBehaviour(o.id, newBehaviour('builtin', 'animator', 'Animator', { ...builtinDefaults('animator'), style: st }));
  };
  const clipName = (id: string) => { const clip = findClip(id); return clip ? named(clip.name, 'animation') : id; };
  const roleBtn = (c: ClipInfo, r: Role) => {
    const on = roleOf(r) === c.id;
    return <button key={r} type="button" class={`mm-btn is-xs${on ? ' is-primary' : ' is-ghost'}`} title={t`Use as ${named(r, 'animation')}`} onClick={() => (on ? clearRole(r) : useAs(r, c.id))}>{named(r[0].toUpperCase() + r.slice(1), 'animation')}</button>;
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 'none' }}>
      <Label>{t('Animations')}</Label>
      <div class="mm-hint">{t`Tap one to watch it on this ${named(o.kind, 'kind')} above. Idle / Walk / Run make it the Animator's clip for that move.`}</div>
      <div class="mm-field"><label>{t('Locomotion style')}</label>
        <select value={style} onChange={(e) => setStyle((e.currentTarget as HTMLSelectElement).value)}>{(LOCO_STYLES as readonly string[]).includes(style) ? null : <option value={style}>{style}</option>}{LOCO_STYLES.map((st) => <option key={st} value={st}>{named(st, 'animation')}</option>)}</select>
      </div>
      <div class="mm-chips">
        {(['idle', 'walk', 'run'] as Role[]).map((r) => {
          const id = roleOf(r);
          return <span key={r} class="mm-chip is-outline">{named(r, 'animation')}: {id ? clipName(id) : t`from ${named(style, 'animation')}`}{id ? <button type="button" aria-label={t`Clear ${named(r, 'animation')}`} style={{ marginLeft: 6, background: 'transparent', border: 0, color: 'var(--muted)', padding: 0 }} onClick={() => clearRole(r)}>×</button> : null}</span>;
        })}
      </div>
      {previewing ? <Button variant="ghost" size="sm" onClick={() => onPreview('')}>{t('Stop the preview')}</Button> : null}
      {open ? (
        <ClipBrowser value={previewing} onPick={(c) => onPreview(c.id)}
          row={(c) => <div class="mm-row" style={{ gap: 4, flex: 'none' }}>{c.category === 'Idle' && c.loop ? roleBtn(c, 'idle') : null}{c.category === 'Walk' || c.category === 'Run' ? <>{roleBtn(c, 'walk')}{roleBtn(c, 'run')}</> : null}</div>} />
      ) : <Button variant="ghost" size="lg" block onClick={() => setOpen(true)}>{t`Browse ${o.kind === 'model' ? t('animations (rigged humanoid models)') : t('the animation library')}`}</Button>}
    </div>
  );
}
