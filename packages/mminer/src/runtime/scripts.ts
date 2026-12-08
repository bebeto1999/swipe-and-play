/**
 * Script system: one kind of script for everyone.
 *
 *   behaviour("Return the shuttle", {
 *     settings: { skill: 0.7, reach: 1.6 },
 *     start(me, game) {},
 *     update(me, game, dt) {},
 *     on: { tap(me, game) {}, collide(me, game, other) {} },
 *   });
 *
 * AI scripts compile in a restricted scope: window, document, fetch and friends are shadowed so the
 * script can only talk to the engine API. Developer scripts compile with full access.
 */
import type { Script } from '../core/schema';
import type { Actor, BehaviourInstance, GameApi } from './api';

export interface BehaviourDef {
  settings?: Record<string, number | string | boolean>;
  start?: (me: Actor, game: GameApi) => void;
  update?: (me: Actor, game: GameApi, dt: number) => void;
  on?: Record<string, (me: Actor, game: GameApi, ...args: unknown[]) => void>;
  destroy?: (me: Actor, game: GameApi) => void;
}

export interface CompiledScript {
  behaviours: Array<{ name: string; def: BehaviourDef }>;
  error?: string;
}

const SHADOWED = [
  'window', 'self', 'globalThis', 'document', 'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource',
  'importScripts', 'Function', 'navigator', 'localStorage', 'sessionStorage', 'indexedDB',
  'caches', 'open', 'close', 'postMessage', 'parent', 'top', 'frames', 'location', 'history',
  'Worker', 'SharedWorker', 'ServiceWorker', 'Notification', 'alert', 'confirm', 'prompt',
  'setTimeout', 'setInterval', 'requestAnimationFrame', 'queueMicrotask', 'Promise', 'Reflect', 'Proxy',
  'require', 'module', 'exports', 'process', 'crypto', 'Image', 'Audio', 'Blob', 'URL', 'FileReader',
];

const REGEX_BEFORE = /(?:^|[(,=:[!&|?{};+\-*%<>~^])$/;
const REGEX_AFTER_WORD = /\b(?:return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await)$/;

/**
 * The code of a script with comments blanked and the insides of strings, templates and regex literals
 * emptied (template `${...}` parts stay code). Used by the policy check, so the word "window" in a
 * comment or a string is not mistaken for using the browser window.
 */
export function codeOnly(source: string): string {
  let out = '';
  let i = 0;
  const n = source.length;
  const templates: number[] = []; // brace depth at each open `${`
  let depth = 0;
  while (i < n) {
    const c = source[i], d = source[i + 1];
    if (c === '/' && d === '/') { const j = source.indexOf('\n', i); const end = j < 0 ? n : j; out += ' '.repeat(end - i); i = end; continue; }
    if (c === '/' && d === '*') { const j = source.indexOf('*/', i + 2); const end = j < 0 ? n : j + 2; out += source.slice(i, end).replace(/[^\n]/g, ' '); i = end; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && source[j] !== c && source[j] !== '\n') j += source[j] === '\\' ? 2 : 1;
      out += c + ' '.repeat(Math.max(0, Math.min(j, n) - i - 1)) + (j < n && source[j] === c ? c : '');
      i = j < n && source[j] === c ? j + 1 : j;
      continue;
    }
    if (c === '`' || (c === '}' && templates.length > 0 && templates[templates.length - 1] === depth)) {
      // A template literal, or the rest of one after a `${...}` part.
      if (c === '}') templates.pop();
      out += c;
      let j = i + 1;
      while (j < n && source[j] !== '`' && !(source[j] === '$' && source[j + 1] === '{')) {
        if (source[j] === '\\') { out += '  '; j += 2; continue; }
        out += source[j] === '\n' ? '\n' : ' ';
        j++;
      }
      if (j >= n) { i = n; continue; }
      if (source[j] === '`') { out += '`'; i = j + 1; continue; }
      out += '${';
      templates.push(depth);
      i = j + 2;
      continue;
    }
    if (c === '/') {
      const before = out.replace(/\s+$/, '');
      if (REGEX_BEFORE.test(before) || REGEX_AFTER_WORD.test(before)) {
        let j = i + 1, inClass = false;
        while (j < n && source[j] !== '\n') {
          const x = source[j];
          if (x === '\\') { j += 2; continue; }
          if (x === '[') inClass = true; else if (x === ']') inClass = false; else if (x === '/' && !inClass) break;
          j++;
        }
        const closed = j < n && source[j] === '/';
        out += '/' + ' '.repeat(Math.max(0, Math.min(j, n) - i - 1)) + (closed ? '/' : '');
        i = closed ? j + 1 : j;
        continue;
      }
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    out += c;
    i++;
  }
  return out;
}

/** Browser globals an AI script may not use by name (a property such as `me.window` or a setting key `window:` is fine). */
const BANNED_NAMES = ['XMLHttpRequest', 'WebSocket', 'document', 'window', 'globalThis', 'localStorage', 'indexedDB', 'navigator', 'postMessage', 'setTimeout', 'setInterval'];
/** Banned only when called. */
const BANNED_CALLS = ['fetch', 'require'];

/**
 * Static policy check for an AI script before it even runs. Comments and strings are ignored, and so are
 * property names (`this.perfectWindow`, `me.window`, `settings: { window: 0.2 }`); real use of a browser
 * global is not. The runtime also shadows these names, so this is the first of two locks.
 */
export function violatesPolicy(source: string): string | null {
  const code = codeOnly(source);
  // Things the runtime cannot shadow: also checked on the raw text (comments removed), so hiding them in a string does not help.
  const raw = source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
  const always: Array<[RegExp, string]> = [[/\bimport\s*\(/, 'import()'], [/\beval\s*\(/, 'eval'], [/\bnew\s+Function\b/, 'new Function'], [/\bconstructor\b/, 'constructor'], [/\b__proto__\b/, '__proto__']];
  for (const [re, what] of always) if (re.test(code) || re.test(raw)) return `uses ${what}`;
  if (/(^|[^.\w$])import\s+[\w{*]/m.test(code)) return 'uses import';
  const uses = (name: string, call: boolean): boolean => {
    const re = new RegExp(`(^|[^.\\w$])${name}(?![\\w$])`, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(code))) {
      const at = m.index + m[1].length;
      const before = code.slice(0, at).replace(/\s+$/, '');
      const after = code.slice(at + name.length).replace(/^\s+/, '');
      if (before.endsWith('?.')) continue;                                  // a?.window: a property
      if (/[{,]$/.test(before) && after.startsWith(':')) continue;          // { window: 0.2 }: an object key
      if (call && !after.startsWith('(')) continue;
      return true;
    }
    return false;
  };
  for (const name of BANNED_NAMES) if (uses(name, false)) return `uses ${name}`;
  for (const name of BANNED_CALLS) if (uses(name, true)) return `uses ${name}`;
  return null;
}

/** Library imports a developer script declares: `import x from "https://..."` or `// @import https://...` */
export function findImports(source: string): string[] {
  const out = new Set<string>();
  for (const m of source.matchAll(/import\s+(?:[\w*{}\s,]+\s+from\s+)?["']([^"']+)["']/g)) out.add(m[1]);
  for (const m of source.matchAll(/\/\/\s*@import\s+(\S+)/g)) out.add(m[1]);
  for (const m of source.matchAll(/import\s*\(\s*["']([^"']+)["']\s*\)/g)) out.add(m[1]);
  return [...out];
}

/** The body a script compiles to: import lines turned into comments (libs come in as parameters), `export` dropped. */
export function scriptBody(script: Pick<Script, 'source'> & { compiled?: string }): string {
  let source = script.compiled ?? script.source;
  source = source.replace(/^\s*import\s+[^;]+;?\s*$/gm, (line) => `// ${line.trim()}`);
  source = source.replace(/^\s*export\s+(default\s+)?/gm, '');
  return source;
}

/** The parameters a script's code runs with: AI scripts get the engine only, the browser's globals shadowed. */
export function scriptParams(from: Script['from'], libNames: string[] = []): string[] {
  return from === 'ai' ? ['behaviour', 'Math', 'console', ...SHADOWED] : ['behaviour', 'libs', ...libNames];
}

/**
 * A script as a function expression for a file (exports whose Content-Security-Policy refuses
 * `new Function`): the same parameters and body `compileScript` builds at run time. Developer scripts
 * get no libs this way (a feed build may load nothing from elsewhere).
 */
export function scriptFunctionSource(script: Pick<Script, 'source' | 'from'> & { compiled?: string }): string {
  return `function (${scriptParams(script.from).join(', ')}) {"use strict";\n${scriptBody(script)}\n}`;
}

/** A script compiled ahead of time: window.__MMINER_SCRIPTS__[script id] in a feed build. */
export type ScriptFactory = (...args: unknown[]) => void;

export function compileScript(script: Pick<Script, 'source' | 'from' | 'lang' | 'name'> & { compiled?: string }, libs: Record<string, unknown> = {}, factory?: ScriptFactory): CompiledScript {
  const behaviours: CompiledScript['behaviours'] = [];
  const collector = (name: string, def: BehaviourDef) => {
    if (typeof name !== 'string' || !def || typeof def !== 'object') throw new Error('behaviour(name, { ... }) needs a name and an object');
    behaviours.push({ name, def });
  };
  const source = scriptBody(script);
  try {
    if (script.from === 'ai') {
      const bad = violatesPolicy(source);
      if (bad) return { behaviours: [], error: `This behaviour ${bad}, which AI scripts may not do. Only the engine API is allowed.` };
      const fn = factory ?? new Function(...scriptParams('ai'), `"use strict";\n${source}\n`);
      const safeConsole = { log: () => undefined, warn: () => undefined, error: () => undefined };
      fn(collector, Math, safeConsole, ...SHADOWED.map(() => undefined));
    } else {
      const libNames = factory ? [] : Object.keys(libs);
      const fn = factory ?? new Function(...scriptParams(script.from, libNames), `"use strict";\n${source}\n`);
      fn(collector, libs, ...libNames.map((k) => libs[k]));
    }
  } catch (e) {
    return { behaviours: [], error: (e as Error).message };
  }
  if (behaviours.length === 0) return { behaviours, error: 'The script did not call behaviour("name", { ... }).' };
  return { behaviours };
}

/** Builds a runtime instance of one compiled behaviour on an actor. */
export function instantiate(actor: Actor, game: GameApi, name: string, def: BehaviourDef, refSettings: Record<string, number | string | boolean>, ref: BehaviourInstance['ref']): BehaviourInstance {
  const settings: Record<string, number | string | boolean> = { ...(def.settings ?? {}), ...refSettings };
  const inst: BehaviourInstance = {
    ref, name, kind: 'script', settings, errors: 0, enabled: true, handles: Object.keys(def.on ?? {}),
    start: def.start ? () => def.start!.call(settings, actor, game) : undefined,
    update: def.update ? (dt: number) => def.update!.call(settings, actor, game, dt) : undefined,
    on: def.on ? (event: string, ...args: unknown[]) => { const h = def.on![event]; if (h) h.call(settings, actor, game, ...args); } : undefined,
    destroy: def.destroy ? () => def.destroy!.call(settings, actor, game) : undefined,
  };
  return inst;
}

/** A readable template developers and the offline writer start from. */
export const SCRIPT_TEMPLATE = `behaviour("My behaviour", {
  settings: { speed: 3 },
  start(me, game) {
    // runs once when the scene starts
  },
  update(me, game, dt) {
    // runs every frame; this.speed is the setting above
  },
  on: {
    tap(me, game) { },
    collide(me, game, other) { },
  },
});
`;
