/**
 * Live preview of a screen in the Screen editor: the runtime's own OverlayLayer on a plain div,
 * with a host that reads the variables' default values and turns button taps into a toast.
 */
import { t } from '@sap/shared/i18n';
import type { Project, Screen, ScreenElement, UiTheme } from '@sap/mminer/core/schema';
import { LOOKS } from '@sap/mminer/core/defaults';
import { OverlayLayer, type OverlayHost } from '@sap/mminer/runtime/overlays';
import { getBlob } from '@sap/mminer/storage/db';
import { showToast } from '../store';

export const PREVIEW_W = 390;
export const PREVIEW_H = 300;

/** Mounts the screen into `container` (position: relative, sized). Returns the unmount function. */
export function mountPreview(container: HTMLElement, project: Project, screen: Screen): () => void {
  const urls: string[] = [];
  const host: OverlayHost = {
    getVar: (name) => project.variables.find((v) => v.name === name)?.value,
    runActions: () => showToast(t('Buttons work in the play test')),
    preview: true,
    assetUrl: async (id) => {
      const a = project.assets.find((x) => x.id === id);
      if (!a?.blobKey) return undefined;
      const b = await getBlob(a.blobKey);
      if (!b) return undefined;
      const u = URL.createObjectURL(b);
      urls.push(u);
      return u;
    },
  };
  const layer = new OverlayLayer(container, project, host);
  layer.show(screen.id);
  return () => { layer.destroy(); for (const u of urls) URL.revokeObjectURL(u); };
}

/** What a theme sample shows: a HUD (score, bar, button) or a menu on the theme's panel. */
export type ThemeSampleKind = 'hud' | 'menu';

/** A tiny project holding one sample screen in the given UI theme (Settings › Game style). */
export function themeSampleProject(ui: UiTheme | undefined, kind: ThemeSampleKind): { project: Project; screen: Screen } {
  const el = (e: Omit<ScreenElement, 'id'>, i: number): ScreenElement => ({ id: `s${i}`, ...e });
  const sample: Array<Omit<ScreenElement, 'id'>> = kind === 'hud'
    ? [
      { type: 'text', text: t('Level 3'), anchor: 'top', align: 'left', size: 'small' },
      { type: 'text', text: '1280', anchor: 'top', align: 'center', size: 'big' },
      { type: 'button', text: t('II'), anchor: 'top', align: 'right', style: 'ghost' },
      { type: 'bar', bind: 'hp', max: 100, anchor: 'center' },
      { type: 'button', text: t('Play'), anchor: 'bottom', size: 'big' },
    ]
    : [
      { type: 'text', text: t('Paused'), anchor: 'center', size: 'big' },
      { type: 'text', text: t('Best 2450'), anchor: 'center', size: 'small' },
      { type: 'bar', bind: 'hp', max: 100, anchor: 'center' },
      { type: 'button', text: t('Resume'), anchor: 'center' },
      { type: 'button', text: t('Menu'), anchor: 'center', style: 'ghost' },
    ];
  const elements = sample.map(el);
  const screen: Screen = { id: 'sample', name: t('Sample'), kind: kind === 'hud' ? 'hud' : 'overlay', elements, background: kind === 'menu' ? 'rgba(20,22,27,0.7)' : undefined };
  const project = { screens: [screen], variables: [{ name: 'hp', type: 'number', value: 68, saved: false }], assets: [], settings: { ui } } as unknown as Project;
  return { project, screen };
}

/** Mounts a theme sample into `container` (position: relative, sized). Returns the unmount function. */
export function mountThemeSample(container: HTMLElement, ui: UiTheme | undefined, kind: ThemeSampleKind): () => void {
  const { project, screen } = themeSampleProject(ui, kind);
  const host: OverlayHost = { getVar: (n) => (n === 'hp' ? 68 : undefined), runActions: () => undefined, assetUrl: async () => undefined, preview: true };
  const layer = new OverlayLayer(container, project, host);
  layer.show(screen.id);
  return () => layer.destroy();
}

/** A CSS background that stands in for the scene behind the screen: sky to horizon, then ground. */
export function sceneBackdrop(scene: { look: keyof typeof LOOKS; lookOverrides?: { sky?: string; horizon?: string }; mode?: string; objects: Array<{ kind: string; render?: { primitive?: string; material?: { color?: string } }; scale: [number, number, number]; name: string }> } | null | undefined): string {
  if (!scene) return 'linear-gradient(#8CC1EC, #DCEBF7)';
  const look = LOOKS[scene.look] ?? LOOKS.sunny;
  const sky = scene.lookOverrides?.sky ?? look.sky;
  const horizon = scene.lookOverrides?.horizon ?? look.horizon;
  if (scene.mode === '2d' || scene.look === 'flat') return `linear-gradient(${sky}, ${horizon})`;
  return `linear-gradient(${sky} 0%, ${horizon} 58%, ${groundColor(scene)} 58%, ${groundColor(scene)} 100%)`;
}

/** The colour of the widest flat primitive (the ground or the court), or a default green. */
export function groundColor(scene: { objects: Array<{ kind: string; render?: { primitive?: string; material?: { color?: string } }; scale: [number, number, number] }> }): string {
  let best: { area: number; color: string } | null = null;
  for (const o of scene.objects) {
    if (o.kind !== 'primitive' || !o.render?.material?.color) continue;
    const prim = o.render.primitive ?? 'box';
    if (prim !== 'box' && prim !== 'plane') continue;
    const area = Math.abs(o.scale[0] * o.scale[2]);
    if (area < 4) continue;
    if (!best || area > best.area) best = { area, color: o.render.material.color };
  }
  return best?.color ?? '#58A77D';
}
