/**
 * Entry of the self-contained runtime bundle (public/runtime/mminer-runtime.js).
 *
 * In an exported HTML file: window.__MMINER_PROJECT__ holds the project and the bundle boots it
 * full screen. In the studio's play-test iframe: the page waits for a `load` message.
 */
import type { Project } from '../core/schema';
import { boot } from './index';
import type { BootOptions, ToRuntime } from './bridge';
import type { Game } from './game';
import { feedStarts, type SapLike } from './feed';
import type { ScriptFactory } from './scripts';

declare global {
  interface Window {
    __MMINER_PROJECT__?: Project;
    __MMINER_OPTIONS__?: BootOptions;
    __MMINER_BLOBS__?: Record<string, string>;
    mminer?: { boot: typeof boot; game: Game | null; version: string };
    /** Scripts compiled ahead of time by a feed build (its CSP refuses new Function), by script id. */
    __MMINER_SCRIPTS__?: Record<string, ScriptFactory>;
    /** The Swipe & Play SDK (sap-sdk.js), in a feed build. */
    SAP?: SapLike;
  }
}

const SPLASH_CSS = 'position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:#14161B;color:#F2F3F5;font-family:Inter,system-ui,sans-serif;z-index:10;transition:opacity .4s';

/** A div styled through the CSSOM (never a style attribute: feed builds' CSP refuses those). */
function div(css: string, text?: string): HTMLDivElement {
  const el = document.createElement('div');
  el.style.cssText = css;
  if (text !== undefined) el.textContent = text;
  return el;
}

function splash(container: HTMLElement, name: string): () => void {
  const el = div(SPLASH_CSS);
  const badge = div('width:64px;height:64px;border-radius:18px;background:#F2B33D;display:flex;align-items:center;justify-content:center');
  badge.innerHTML = '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#14161B" stroke-width="2.2" stroke-linejoin="round"><path d="M12 2l9 5v10l-9 5-9-5V7z"/><path d="M12 12l9-5M12 12v10M12 12L3 7"/></svg>';
  el.append(badge, div("font-size:18px;font-weight:700;font-family:'Space Grotesk',Inter,sans-serif", name), div('font-size:12px;color:#A6ACB8', 'Made with mMiner'));
  container.appendChild(el);
  return () => { el.style.opacity = '0'; setTimeout(() => el.remove(), 450); };
}

function showError(container: HTMLElement, msg: string) {
  container.replaceChildren();
  const box = div(`${SPLASH_CSS};padding:24px;text-align:center`);
  box.append(div('font-weight:600', 'This game could not start.'), div('font-size:12px;color:#A6ACB8', msg));
  container.appendChild(box);
}

function fullscreenContainer(inFeed = false): HTMLElement {
  // In a feed a vertical swipe the game lets through must chain on to the feed's scroll: no overscroll-behavior.
  const over = inFeed ? '' : ';overscroll-behavior:none';
  document.documentElement.style.cssText = `height:100%;margin:0;background:#14161B${over}`;
  document.body.style.cssText = `height:100%;margin:0;background:#14161B;overflow:hidden${over}`;
  const c = document.createElement('div');
  c.id = 'mminer-game';
  c.style.cssText = 'position:fixed;inset:0;background:#14161B';
  document.body.appendChild(c);
  return c;
}

let current: Game | null = null;

/**
 * A feed build (Swipe & Play): load the game into its preview scene, held, then hand it to the feed's
 * SDK, which says ready and starts it (preview or play) when the player gets there.
 */
async function startInFeed(project: Project, options: BootOptions) {
  const container = fullscreenContainer(true);
  const sap = window.SAP;
  const preview = feedStarts(project).preview;
  try {
    if (!sap) throw new Error('sap-sdk.js is missing from the build.');
    current = await boot(container, project, { ...options, splash: false, sceneId: preview.scene, vars: preview.set });
    if (window.mminer) window.mminer.game = current;
    current.attachFeed(sap, { scene: preview.scene, set: preview.set });
  } catch (e) {
    const msg = (e as Error).message;
    showError(container, msg);
    try { sap?.event('load-error', { message: msg }); } catch { /* ignore */ }
  }
}

async function startWith(project: Project, options: BootOptions) {
  if (options.target === 'swipeandplay') { await startInFeed(project, { ...options, blobs: { ...(window.__MMINER_BLOBS__ ?? {}), ...(options.blobs ?? {}) } }); return; }
  const container = fullscreenContainer();
  const hide = options.splash !== false && project.settings.splash ? splash(container, project.name) : null;
  try {
    current = await boot(container, project, { ...options, blobs: { ...(window.__MMINER_BLOBS__ ?? {}), ...(options.blobs ?? {}) } });
    if (window.mminer) window.mminer.game = current;
    if (hide) setTimeout(hide, 900);
  } catch (e) {
    const msg = (e as Error).message;
    showError(container, msg);
    try { studioHost()?.postMessage({ mminer: true, type: 'error', message: msg }, '*'); } catch { /* ignore */ }
  }
}

/** Who drives a play-test page: the studio around the frame, or the studio tab that opened it full screen. */
function studioHost(): Window | null {
  if (window.parent !== window) return window.parent;
  return (window.opener as Window | null) ?? null;
}

function listen() {
  window.addEventListener('message', (ev: MessageEvent<ToRuntime & { mminer?: boolean }>) => {
    const host = studioHost();
    if (!host || ev.source !== host) return;
    const m = ev.data;
    if (!m || typeof m !== 'object' || !('type' in m)) return;
    switch (m.type) {
      case 'load': if (current) { current.destroy(); current = null; document.getElementById('mminer-game')?.remove(); } void startWith(m.project, { ...m.options, studio: true }); break;
      case 'pause': if (current) current.paused = true; break;
      case 'resume': if (current) current.paused = false; break;
      case 'stop': current?.destroy(); current = null; break;
      case 'slowMotion': if (current) current.timeScale = m.factor; break;
      case 'colliders': if (current) current.showColliders = m.on; break;
      case 'quality': current?.setQuality(m.tier); break;
      case 'setting': current?.setSetting(m.objectId, m.behaviourId, m.key, m.value); break;
      case 'goToScene': current?.goToScene(m.sceneId, m.fresh === true); break;
      case 'edit': current?.setEditMode(m.on); break;
    }
  });
}

window.mminer = { boot, game: null, version: '0.1.0' };
if (window.__MMINER_PROJECT__) {
  void startWith(window.__MMINER_PROJECT__, window.__MMINER_OPTIONS__ ?? {});
} else {
  // Only the studio's play-test frame takes a project by message; an exported game never does.
  listen();
  try { studioHost()?.postMessage({ mminer: true, type: 'ready' }, '*'); } catch { /* ignore */ }
}

export { boot };
