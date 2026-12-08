/**
 * The play frame's tools page: the studio's hidden helper for everything that runs a game's code
 * (script checks, headless test plays, the AI maker's play check and screenshots), so that the studio's
 * own page never evaluates code. It answers the page that framed it, by postMessage:
 *   request  { mminerTools: true, id, method, args }
 *   answer   { mminerTools: true, id, ok: true, result } or { mminerTools: true, id, ok: false, error }
 * and says { mminerTools: true, type: 'ready' } once loaded. Game runs go one at a time; checks do not wait.
 */
import './frame.css';
import type { Project, Script } from '../src/core/schema';
import { compileHere, type ScriptInfo, type ScriptLike } from '../src/play/script-info';
import { checkScript, type ScriptCheck } from '../src/play/check-script';
import { runScriptTest, type ScriptTestResult } from '../src/runtime/test';
import { runPlayCheck } from '../src/play/play-check';
import { captureGame, type ShotReport } from '../src/play/snapshots';
import { preloadLibs } from '../src/runtime/libs';

type Blobs = Record<string, string>;

async function libsFor(project: Project): Promise<void> {
  try { await preloadLibs(project, () => undefined); } catch { /* a library that does not load shows up as the script's error */ }
}

/** The quick ones: they only run scripts' top level. */
const checks = {
  scriptInfo: (scripts: ScriptLike[]): ScriptInfo[] => scripts.map((s) => compileHere(s)),
  checkScript: (script: Pick<Script, 'from' | 'lang' | 'source' | 'name'> & { imports?: string[] }): ScriptCheck => checkScript(script),
};

/** The ones that play a game for a while: one at a time. */
const runs = {
  scriptTest: async (project: Project, sceneId: string, focus: string | null, seconds: number, blobs?: Blobs): Promise<ScriptTestResult> => {
    await libsFor(project);
    return runScriptTest(project, sceneId, focus, seconds, blobs);
  },
  playCheck: async (project: Project, blobs?: Blobs): Promise<{ findings: string[]; summary: string }> => {
    await libsFor(project);
    return runPlayCheck(project, { blobs });
  },
  capture: async (project: Project, blobs?: Blobs): Promise<ShotReport> => {
    await libsFor(project);
    return captureGame(project, blobs);
  },
};

type Method = keyof typeof checks | keyof typeof runs;
interface Request { mminerTools: true; id: number; method: Method; args: unknown[] }

let queue: Promise<unknown> = Promise.resolve();

window.addEventListener('message', (ev: MessageEvent<Request>) => {
  if (window.parent === window || ev.source !== window.parent) return;
  const m = ev.data;
  if (!m || m.mminerTools !== true || typeof m.id !== 'number' || !Array.isArray(m.args)) return;
  const target = ev.origin && ev.origin !== 'null' ? ev.origin : '*';
  const reply = (body: { ok: true; result: unknown } | { ok: false; error: string }) => window.parent.postMessage({ mminerTools: true, id: m.id, ...body }, target);
  const fail = (e: unknown) => reply({ ok: false, error: e instanceof Error ? e.message : String(e) });
  if (m.method in checks) {
    try { reply({ ok: true, result: (checks[m.method as keyof typeof checks] as (...a: unknown[]) => unknown)(...m.args) }); } catch (e) { fail(e); }
    return;
  }
  if (m.method in runs) {
    const run = runs[m.method as keyof typeof runs] as (...a: unknown[]) => Promise<unknown>;
    queue = queue.then(() => run(...m.args).then((result) => reply({ ok: true, result }), fail));
    return;
  }
  fail(new Error(`The play frame has no "${String(m.method)}".`));
});

if (window.parent !== window) window.parent.postMessage({ mminerTools: true, type: 'ready' }, '*');
