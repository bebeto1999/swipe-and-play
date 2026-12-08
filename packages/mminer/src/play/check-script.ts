/**
 * Script checks for the studio's Code screen, run in the play frame (they evaluate the script): TypeScript to JavaScript through sucrase, and a check that
 * runs the same compileScript the runtime uses (with stand-in libraries so a developer script that
 * imports a URL still parses in the studio).
 */
import { transform } from 'sucrase';
import type { Script } from '../core/schema';
import { compileScript, findImports, violatesPolicy } from '../runtime/scripts';
import { importBindings, libsFor } from '../runtime/libs';

export interface TsResult { code?: string; error?: string; }

/** Strips TypeScript types. Imports stay (compileScript handles them). */
export function compileTs(source: string): TsResult {
  try {
    const { code } = transform(source, { transforms: ['typescript'], keepUnusedImports: true, disableESTransforms: true });
    return { code };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** A value that accepts any property access, call or construction: stands in for a library the studio did not load. */
export function stub(): unknown {
  const target = function () { /* stand-in */ } as unknown as Record<string | symbol, unknown>;
  const handler: ProxyHandler<object> = {
    get: (_t, key) => {
      if (key === Symbol.toPrimitive) return () => 0;
      if (key === 'then' || key === Symbol.toStringTag) return undefined;
      if (key === 'valueOf' || key === 'toString') return () => '';
      return proxy;
    },
    apply: () => proxy,
    construct: () => proxy as object,
    has: () => true,
  };
  const proxy: unknown = new Proxy(target, handler);
  return proxy;
}

/** Libraries for a developer script: the ones already loaded, and stand-ins for the rest. */
export function studioLibs(source: string, imports?: string[]): Record<string, unknown> {
  const libs: Record<string, unknown> = {};
  const urls = imports && imports.length > 0 ? imports : findImports(source);
  for (const url of urls) for (const b of importBindings(source, url)) libs[b.name] = stub();
  return { ...libs, ...libsFor(urls) };
}

export interface ScriptCheck {
  ok: boolean;
  /** JavaScript the runtime will run (from TypeScript), when the language is ts. */
  compiled?: string;
  error?: string;
  /** Set when an AI script uses something outside the engine API. */
  policy?: string;
  behaviours: string[];
  settings: Record<string, number | string | boolean>;
}

/** Compiles the script the way the runtime will and reports what it found. */
export function checkScript(script: Pick<Script, 'from' | 'lang' | 'source' | 'name'> & { imports?: string[] }): ScriptCheck {
  let compiled: string | undefined;
  if (script.lang === 'ts') {
    const ts = compileTs(script.source);
    if (ts.error) return { ok: false, error: `TypeScript: ${ts.error}`, behaviours: [], settings: {} };
    compiled = ts.code;
  }
  const code = compiled ?? script.source;
  if (script.from === 'ai') {
    const bad = violatesPolicy(code);
    if (bad) return { ok: false, policy: `This script ${bad}.`, compiled, behaviours: [], settings: {} };
  }
  const libs = script.from === 'developer' ? studioLibs(script.source, script.imports) : {};
  const result = compileScript({ ...script, compiled }, libs);
  if (result.error) return { ok: false, error: result.error, compiled, behaviours: [], settings: {} };
  const chosen = result.behaviours.find((b) => b.name === script.name) ?? result.behaviours[0];
  return { ok: true, compiled, behaviours: result.behaviours.map((b) => b.name), settings: { ...(chosen?.def.settings ?? {}) } };
}
