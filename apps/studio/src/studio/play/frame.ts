/**
 * The studio's line to the play frame: the only place a game's code runs. Swipe & Play serves it on the
 * game origin at /studio-play/ (VITE_STUDIO_PLAY_URL); the studio's own page never evaluates code (its
 * Content-Security-Policy refuses eval). Play tests show the frame's index.html; script checks and
 * headless runs go to its tools.html, a hidden iframe answering by postMessage
 * (packages/mminer/play-frame/tools.ts).
 *
 * installPlayFrame() (main.tsx) switches the engine's script checks to the frame's answers. Without it
 * (Node tests, scripts) every helper here runs locally instead, as the engine always did.
 */
import { t } from '@sap/shared/i18n';
import type { BootOptions } from '@sap/mminer/runtime/bridge';
import type { Project, Script } from '@sap/mminer/core/schema';
import type { ScriptCheck } from '@sap/mminer/play/check-script';
import type { ShotReport } from '@sap/mminer/play/snapshots';
import type { ScriptTestResult } from '@sap/mminer/runtime/test';
import { compileHere, scriptKey, setScriptCompiler, type ScriptInfo, type ScriptLike } from '@sap/mminer/play/script-info';
import { collectAssetDataUrls } from '@sap/mminer/export/assets';

/** Where the play frame lives, as an absolute URL ending with '/'. */
export function playFrameUrl(): string {
  const env = import.meta.env.VITE_STUDIO_PLAY_URL as string | undefined;
  const u = env || '/studio-play/';
  return new URL(u.endsWith('/') ? u : `${u}/`, location.href).href;
}
/** The play-test page (the runtime waiting for a `load` message). */
export const playPageUrl = () => `${playFrameUrl()}index.html`;

let installed = false;

// ---------- the tools iframe ----------

interface Pending { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }
let tools: Promise<Window> | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();

function toolsWindow(): Promise<Window> {
  if (tools) return tools;
  tools = new Promise<Window>((resolve, reject) => {
    const f = document.createElement('iframe');
    f.title = t('Play tools');
    f.tabIndex = -1;
    f.setAttribute('aria-hidden', 'true');
    f.setAttribute('sandbox', 'allow-scripts');
    // Laid out (not display:none): screenshots measure the game's texts and buttons.
    f.style.cssText = 'position:fixed;left:-10000px;top:0;width:390px;height:844px;border:0;opacity:0;pointer-events:none';
    const give = (e: Error) => { window.removeEventListener('message', onMsg); f.remove(); tools = null; reject(e); };
    const timer = setTimeout(() => give(new Error(t('The play frame did not load.'))), 30_000);
    const onMsg = (ev: MessageEvent<{ mminerTools?: boolean; type?: string; id?: number; ok?: boolean; result?: unknown; error?: string }>) => {
      if (ev.source !== f.contentWindow) return;
      const m = ev.data;
      if (!m || m.mminerTools !== true) return;
      if (m.type === 'ready') { clearTimeout(timer); resolve(f.contentWindow!); return; }
      const p = typeof m.id === 'number' ? pending.get(m.id) : undefined;
      if (!p) return;
      pending.delete(m.id!);
      clearTimeout(p.timer);
      if (m.ok) p.resolve(m.result); else p.reject(new Error(m.error || t('The play frame failed.')));
    };
    window.addEventListener('message', onMsg);
    f.src = `${playFrameUrl()}tools.html`;
    document.body.appendChild(f);
  });
  return tools;
}

async function call<T>(method: string, args: unknown[], timeoutMs = 120_000): Promise<T> {
  const w = await toolsWindow();
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(t('The play frame did not answer in time.'))); }, timeoutMs);
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
    w.postMessage({ mminerTools: true, id, method, args }, '*');
  });
}

// ---------- what the engine's checks know about scripts ----------

const known = new Map<string, ScriptInfo>();
const plainScript = (s: ScriptLike): ScriptLike => ({ source: s.source, from: s.from, lang: s.lang, name: s.name, ...(s.compiled !== undefined ? { compiled: s.compiled } : {}) });

/** scriptInfo() on the studio's page: the frame's answer, or "unknown" until there is one. */
function fromFrame(s: ScriptLike): ScriptInfo {
  const hit = known.get(scriptKey(s));
  if (hit) return hit;
  if (import.meta.env.DEV) console.warn('[play frame] script checked before its answer came:', s.name);
  return { behaviours: [], parses: true, unknown: true };
}

/** Points the engine's script checks at the play frame. Called once, before the studio renders. */
export function installPlayFrame(): void {
  installed = true;
  setScriptCompiler(fromFrame);
}

/** Gets the frame's answers for these scripts (the ones not known yet). True when anything was new. */
export async function warmScripts(scripts: ScriptLike[]): Promise<boolean> {
  if (!installed) return false;
  const todo = new Map<string, ScriptLike>();
  for (const s of scripts) { const k = scriptKey(s); if (!known.has(k) && !todo.has(k)) todo.set(k, plainScript(s)); }
  if (todo.size === 0) return false;
  const infos = await call<ScriptInfo[]>('scriptInfo', [[...todo.values()]]);
  [...todo.keys()].forEach((k, i) => { if (infos[i]) known.set(k, infos[i]); });
  return true;
}
/** Gets the frame's answers for every script of a project. */
export const warmProject = (p: Project) => warmScripts(p.scripts);

/** One script's answer, from the frame (here without it). */
export async function scriptInfoOf(s: ScriptLike): Promise<ScriptInfo> {
  if (!installed) return compileHere(s);
  await warmScripts([s]);
  return known.get(scriptKey(s)) ?? { behaviours: [], parses: true, unknown: true };
}

// ---------- runs ----------

/** The Code screen's check: compiles (TypeScript too) and runs the script's top level. */
export async function checkScriptInFrame(script: Pick<Script, 'from' | 'lang' | 'source' | 'name'> & { imports?: string[] }): Promise<ScriptCheck> {
  const s = { from: script.from, lang: script.lang, source: script.source, name: script.name, ...(script.imports ? { imports: script.imports } : {}) };
  if (!installed) return (await import('@sap/mminer/play/check-script')).checkScript(s);
  return call<ScriptCheck>('checkScript', [s], 30_000);
}

/** A headless test play of a scene (see runtime/test.ts). */
export async function scriptTest(project: Project, sceneId: string, focusObjectId: string | null, seconds = 20): Promise<ScriptTestResult> {
  if (!installed) return (await import('@sap/mminer/runtime/test')).runScriptTest(project, sceneId, focusObjectId, seconds);
  const blobs = await collectAssetDataUrls(project, false);
  return call<ScriptTestResult>('scriptTest', [project, sceneId, focusObjectId, seconds, blobs], (seconds + 60) * 1000);
}

/** The play bots (see play/play-check.ts). */
export async function playCheck(project: Project): Promise<{ findings: string[]; summary: string }> {
  if (!installed) return (await import('@sap/mminer/play/play-check')).runPlayCheck(project);
  const blobs = await collectAssetDataUrls(project, false);
  return call('playCheck', [project, blobs], 300_000);
}

/** Phone-size pictures of the game's scenes (see play/snapshots.ts). */
export async function captureGame(project: Project): Promise<ShotReport> {
  if (!installed) return (await import('@sap/mminer/play/snapshots')).captureGame(project);
  const blobs = await collectAssetDataUrls(project, false);
  return call<ShotReport>('capture', [project, blobs], 180_000);
}

/**
 * Plays the game full screen in a new tab: the play frame's page, handed the project once it says
 * ready. Opens the tab at once (call it straight from the tap); false when the browser blocked it.
 */
export function openFullScreen(project: Project, options: BootOptions | Promise<BootOptions>): boolean {
  const w = window.open(playPageUrl(), '_blank');
  if (!w) return false;
  const onMsg = (ev: MessageEvent<{ mminer?: boolean; type?: string }>) => {
    if (ev.source !== w || !ev.data?.mminer || ev.data.type !== 'ready') return;
    window.removeEventListener('message', onMsg);
    void Promise.resolve(options).then((o) => w.postMessage({ type: 'load', project, options: o }, '*'));
  };
  window.addEventListener('message', onMsg);
  setTimeout(() => window.removeEventListener('message', onMsg), 120_000);
  return true;
}
