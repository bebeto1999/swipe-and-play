/**
 * Saved-project pictures for My projects: a small WebP of the editor viewport (180 px wide, 4:5,
 * at most ~30 KB) kept in the meta store (db.ts getThumb/setThumb). Taken when the project saves
 * (at most every 20 s) and when leaving the Scene screen. Rendering and reading happen in the same
 * task, so the WebGL canvas needs no preserveDrawingBuffer.
 */
import { effect } from '@preact/signals';
import type * as pc from 'playcanvas';
import { setThumb } from '@sap/mminer/storage/db';
import { project, saved, kept } from './store';

const W = 180, H = 225, MAX_BYTES = 30_000;
let source: (() => string | null) | null = null;
const last = new Map<string, number>();

/** Draws the app's current scene and returns a cover-cropped 180×225 WebP data URL (or null). */
export function snapshotApp(app: pc.AppBase): string | null {
  try {
    const src = app.graphicsDevice.canvas as HTMLCanvasElement;
    if (!src || src.width < 8 || src.height < 8) return null;
    app.render();
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    if (!g) return null;
    const s = Math.max(W / src.width, H / src.height);
    const sw = W / s, sh = H / s;
    g.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, W, H);
    for (const q of [0.72, 0.55, 0.4]) {
      const url = c.toDataURL('image/webp', q);
      if (url.startsWith('data:image/webp') && url.length * 0.75 <= MAX_BYTES) return url;
      if (!url.startsWith('data:image/webp')) { const j = c.toDataURL('image/jpeg', q); if (j.length * 0.75 <= MAX_BYTES) return j; }
    }
  } catch { /* lost context, tainted canvas: no picture */ }
  return null;
}

export function setThumbSource(fn: (() => string | null) | null) { source = fn; }

/** Take the picture now (e.g. before the viewport goes away). */
export function captureThumbNow(force = false) {
  const p = project.peek();
  // A draft has no card in My projects yet: its picture is taken once it is saved.
  if (!p || !source || !kept.peek()) return;
  // An example nobody has changed yet keeps the example's own (better framed) picture.
  if (p.example && p.updatedAt - p.createdAt < 1000) return;
  const t = Date.now();
  if (!force && t - (last.get(p.id) ?? 0) < 20_000) return;
  const url = source();
  if (!url) return;
  last.set(p.id, t);
  void setThumb(p.id, url).catch(() => { /* storage full: keep the initials tile */ });
}

effect(() => {
  if (saved.value === 'saved' && project.peek()) setTimeout(() => captureThumbNow(), 0);
});
