/**
 * What the engine's checks need to know about a script (does it compile, which behaviours and default
 * settings it defines, does it parse as a feed build's ahead-of-time function). Finding out means running
 * the script's top level, which needs eval: fine in Node and in the play frame, refused on the studio's
 * page by Swipe & Play's Content-Security-Policy. So the checks ask through scriptInfo(), which answers
 * here by default; the studio points it at answers the play frame worked out (play-frame/tools.ts).
 */
import type { Script } from '../core/schema';
import { compileScript, scriptBody, scriptFunctionSource } from '../runtime/scripts';

export type ScriptLike = Pick<Script, 'source' | 'from' | 'lang' | 'name'> & { compiled?: string };

export interface ScriptInfo {
  /** Set when the script does not compile, its top level throws, or it defines no behaviour. */
  error?: string;
  /** The behaviours it defines, with their default settings. */
  behaviours: Array<{ name: string; settings: Record<string, number | string | boolean> }>;
  /** Its code parses as the function a feed build ships (scriptFunctionSource). */
  parses: boolean;
  /** Not checked: no answer from the play frame yet (the studio only). Treat as no news. */
  unknown?: boolean;
}

/** Scripts with the same key get the same answer (the name plays no part in compiling). */
export function scriptKey(s: ScriptLike): string {
  return `${s.from}\u0000${scriptBody(s)}`;
}

/** Default settings as plain data (they cross postMessage): functions and symbols left out. */
function plainSettings(settings: unknown): Record<string, number | string | boolean> {
  const out: Record<string, number | string | boolean> = {};
  if (!settings || typeof settings !== 'object') return out;
  for (const [k, v] of Object.entries(settings)) if (typeof v !== 'function' && typeof v !== 'symbol') out[k] = v as number | string | boolean;
  return out;
}

const memo = new Map<string, ScriptInfo>();

/**
 * Runs the script's top level here. Throws the EvalError of a page whose Content-Security-Policy
 * refuses eval, so a caller can tell "refused" from "broken".
 */
export function compileHere(s: ScriptLike): ScriptInfo {
  const key = scriptKey(s);
  const hit = memo.get(key);
  if (hit) return hit;
  let parses = true;
  try { new Function(`return (${scriptFunctionSource(s)});`); } catch (e) {
    if (e instanceof EvalError) throw e;
    parses = false;
  }
  const c = compileScript(s);
  const behaviours = c.behaviours.map((b) => ({ name: b.name, settings: plainSettings(b.def.settings) }));
  const info: ScriptInfo = c.error ? { error: c.error, behaviours, parses } : { behaviours, parses };
  if (memo.size > 400) memo.clear();
  memo.set(key, info);
  return info;
}

type Compiler = (s: ScriptLike) => ScriptInfo;
let compiler: Compiler = compileHere;

/** Where scriptInfo() gets its answers (the studio: from the play frame). */
export function setScriptCompiler(c: Compiler): void { compiler = c; }

/** What the checks know about a script: compiled here, or answered by the play frame in the studio. */
export function scriptInfo(s: ScriptLike): ScriptInfo { return compiler(s); }
