/**
 * JavaScript libraries a developer script imports (URLs). Loaded before the scene builds so
 * compileScript can hand them to the script by the names the import statements bind.
 *
 *   import three from "https://esm.sh/three"        -> three = module.default (or the module)
 *   import * as vec from "https://…/vec.js"          -> vec   = module
 *   import { a, b as c } from "https://…/lib.js"     -> a = module.a, c = module.b
 *   // @import https://…/noise.js                    -> noise = module.default (or the module)
 *
 * Dynamic import of https URLs works in the studio, in the sandboxed play iframe and in exports.
 */
import type { Project } from '../core/schema';
import { findImports } from './scripts';

const cache = new Map<string, unknown>();
const loaded = new Map<string, { names: string[]; mod: unknown }>();
const failed = new Set<string>();

export interface ImportBinding { name: string; member: string | null; }

/** Identifier for a URL with no import statement: last path segment, no extension, identifier chars only. */
export function nameForUrl(url: string): string {
  let last = url.split(/[?#]/)[0].split('/').filter(Boolean).pop() ?? 'lib';
  last = last.replace(/\.(m?js|cjs|ts|json|wasm)$/i, '');
  if (last.indexOf('@') > 0) last = last.slice(0, last.indexOf('@'));   // three@0.160.0 -> three
  let name = last.replace(/[^A-Za-z0-9_$]/g, '');
  if (!name) name = 'lib';
  if (/^\d/.test(name)) name = `_${name}`;
  return name;
}

/** What names a script's import statements bind for a URL (member null = default export or module). */
export function importBindings(source: string, url: string): ImportBinding[] {
  const out: ImportBinding[] = [];
  const esc = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // The clause holds names, braces, commas and "* as": never a quote or a semicolon (which would
  // mean the match ran across an earlier import statement).
  const re = new RegExp(`import\\s+([^;"']*?)\\s+from\\s+["']${esc}["']`, 'g');
  for (const m of source.matchAll(re)) {
    const clause = m[1].trim();
    if (!clause) continue;
    const star = clause.match(/\*\s+as\s+([A-Za-z_$][\w$]*)/);
    if (star) out.push({ name: star[1], member: '*' });
    const braces = clause.match(/\{([^}]*)\}/);
    if (braces) {
      for (const part of braces[1].split(',')) {
        const p = part.trim();
        if (!p) continue;
        const as = p.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
        if (as) out.push({ name: as[2], member: as[1] });
        else if (/^[A-Za-z_$][\w$]*$/.test(p)) out.push({ name: p, member: p });
      }
    }
    const def = clause.replace(/\{[^}]*\}/, '').replace(/\*\s+as\s+[A-Za-z_$][\w$]*/, '').replace(/,/g, ' ').trim();
    if (def && /^[A-Za-z_$][\w$]*$/.test(def)) out.push({ name: def, member: null });
  }
  if (out.length === 0) out.push({ name: nameForUrl(url), member: null });
  return out;
}

function valueFor(mod: unknown, member: string | null): unknown {
  const m = mod as Record<string, unknown> | null;
  if (member === '*') return mod;
  if (member === null) return m && 'default' in m && m.default !== undefined ? m.default : mod;
  return m ? m[member] : undefined;
}

/** Loads every library any developer script in the project imports. Failures are reported, not thrown. */
export async function preloadLibs(project: Project, log: (text: string) => void): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const script of project.scripts) {
    if (script.from !== 'developer') continue;
    const urls = script.imports && script.imports.length > 0 ? script.imports : findImports(script.source);
    for (const url of urls) {
      if (!/^https?:\/\//i.test(url) && !url.startsWith('/') && !url.startsWith('.')) { log(`Could not load ${url}: only URLs can be imported`); continue; }
      const bindings = importBindings(script.source, url);
      jobs.push((async () => {
        try {
          let entry = loaded.get(url);
          if (!entry) {
            if (failed.has(url)) return;
            const mod: unknown = await import(/* @vite-ignore */ url);
            entry = { names: [], mod };
            loaded.set(url, entry);
          }
          for (const b of bindings) {
            cache.set(b.name, valueFor(entry.mod, b.member));
            if (!entry.names.includes(b.name)) entry.names.push(b.name);
          }
        } catch (e) {
          failed.add(url);
          log(`Could not load ${url}: ${(e as Error)?.message ?? String(e)}`);
        }
      })());
    }
  }
  await Promise.all(jobs);
}

/** The libraries a script receives by name. Unknown import lists fall back to every cached library. */
export function libsFor(imports: string[] | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (imports && imports.length > 0 && imports.every((u) => loaded.has(u))) {
    for (const u of imports) for (const n of loaded.get(u)!.names) out[n] = cache.get(n);
    return out;
  }
  for (const [k, v] of cache) out[k] = v;
  return out;
}

export function _setLib(name: string, value: unknown) { cache.set(name, value); }

/** Names the libraries are known under (for the studio's compile check). */
export function libNames(): string[] { return [...cache.keys()]; }
