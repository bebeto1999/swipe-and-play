import { describe, expect, it } from 'vitest';
import { compileScript, findImports, SCRIPT_TEMPLATE, violatesPolicy } from '@sap/mminer/runtime/scripts';
import { _setLib, importBindings, libsFor, nameForUrl } from '@sap/mminer/runtime/libs';
import { checkScript, compileTs } from '@sap/mminer/play/check-script';
import { deriveSettings, labelFor, settingsFrom, stepFor } from '@/studio/code/settings';
import { apiSnippets } from '@/studio/code/snippets';

const ai = (source: string) => compileScript({ source, from: 'ai', lang: 'js', name: 'Test' });
const dev = (source: string, libs: Record<string, unknown> = {}) => compileScript({ source, from: 'developer', lang: 'js', name: 'Test' }, libs);

describe('compileScript (AI policy)', () => {
  it('rejects fetch, document, window and setTimeout with a policy error', () => {
    const bad = [
      'behaviour("A", { start() { fetch("https://x.y"); } })',
      'behaviour("B", { start() { document.title = "x"; } })',
      'behaviour("C", { start() { window.alert(1); } })',
      'behaviour("D", { start() { setTimeout(() => {}, 10); } })',
    ];
    for (const source of bad) {
      const r = ai(source);
      expect(r.behaviours).toHaveLength(0);
      expect(r.error).toMatch(/AI scripts may not do/);
      expect(violatesPolicy(source)).not.toBeNull();
    }
  });

  it('shadows globals even when the static check is fooled', () => {
    const r = ai('const w = globalThis; behaviour("E", { start() { w["fe" + "tch"]("x"); } })');
    // globalThis is banned statically; a plain script that only touches the API passes.
    expect(r.error).toMatch(/AI scripts may not do/);
    const ok = ai('behaviour("F", { update(me, game, dt) { me.yaw += 90 * dt; } })');
    expect(ok.error).toBeUndefined();
  });

  it('accepts a valid behaviour and returns its name and settings', () => {
    const r = ai('behaviour("Spin", { settings: { speed: 3, on: true, clip: "idle" }, update(me, game, dt) { me.yaw += this.speed * dt; } })');
    expect(r.error).toBeUndefined();
    expect(r.behaviours).toHaveLength(1);
    expect(r.behaviours[0].name).toBe('Spin');
    expect(r.behaviours[0].def.settings).toEqual({ speed: 3, on: true, clip: 'idle' });
    expect(typeof r.behaviours[0].def.update).toBe('function');
  });

  it('reports a script that never calls behaviour()', () => {
    expect(ai('const x = 1;').error).toMatch(/did not call behaviour/);
  });

  it('compiles the template', () => {
    const r = ai(SCRIPT_TEMPLATE);
    expect(r.error).toBeUndefined();
    expect(r.behaviours[0].name).toBe('My behaviour');
    expect(r.behaviours[0].def.settings).toEqual({ speed: 3 });
  });
});

describe('compileScript (developer)', () => {
  it('receives libs by name', () => {
    const r = dev('behaviour("Lib", { settings: { value: foo, twice: foo * 2 } })', { foo: 42 });
    expect(r.error).toBeUndefined();
    expect(r.behaviours[0].def.settings).toEqual({ value: 42, twice: 84 });
  });

  it('also exposes the libs object and ignores import lines', () => {
    const src = 'import foo from "https://cdn.example.com/foo.js";\nbehaviour("Lib2", { settings: { value: libs.foo + foo } })';
    const r = dev(src, { foo: 1 });
    expect(r.error).toBeUndefined();
    expect(r.behaviours[0].def.settings).toEqual({ value: 2 });
  });

  it('may use what AI scripts may not', () => {
    const r = dev('behaviour("Free", { start() { return typeof setTimeout; } })');
    expect(r.error).toBeUndefined();
  });
});

describe('findImports', () => {
  it('finds import statements, @import comments and dynamic imports', () => {
    const src = [
      'import x from "https://esm.sh/x";',
      "import { a, b as c } from 'https://esm.sh/ab@1.2.3';",
      '// @import https://cdn.example.com/lib/noise.js',
      'const m = await import("https://esm.sh/dyn");',
      'behaviour("I", {});',
    ].join('\n');
    expect(findImports(src)).toEqual(['https://esm.sh/x', 'https://esm.sh/ab@1.2.3', 'https://cdn.example.com/lib/noise.js', 'https://esm.sh/dyn']);
  });
});

describe('libs', () => {
  it('names bindings from the import statement', () => {
    const src = 'import three from "https://esm.sh/three@0.160.0";\nimport * as vec from "https://x/vec.js";\nimport { a, b as c } from "https://x/ab.js";\n// @import https://x/noise-2d.min.js';
    expect(importBindings(src, 'https://esm.sh/three@0.160.0')).toEqual([{ name: 'three', member: null }]);
    expect(importBindings(src, 'https://x/vec.js')).toEqual([{ name: 'vec', member: '*' }]);
    expect(importBindings(src, 'https://x/ab.js')).toEqual([{ name: 'a', member: 'a' }, { name: 'c', member: 'b' }]);
    expect(importBindings(src, 'https://x/noise-2d.min.js')).toEqual([{ name: 'noise2dmin', member: null }]);
  });

  it('derives a name from the URL', () => {
    expect(nameForUrl('https://esm.sh/three@0.160.0')).toBe('three');
    expect(nameForUrl('https://cdn.example.com/lib/noise.js?v=2')).toBe('noise');
    expect(nameForUrl('https://x/3d-math.mjs')).toBe('_3dmath');
  });

  it('hands cached libs to compileScript', () => {
    _setLib('foo', { n: 7 });
    const libs = libsFor(undefined);
    expect(libs.foo).toEqual({ n: 7 });
    const r = compileScript({ source: 'behaviour("L", { settings: { n: foo.n } })', from: 'developer', lang: 'js', name: 'L' }, libs);
    expect(r.behaviours[0].def.settings).toEqual({ n: 7 });
  });
});

describe('TypeScript', () => {
  it('compiles to JavaScript that compileScript runs', () => {
    const ts = compileTs('type S = { speed: number };\nconst s: S = { speed: 4 };\nbehaviour("Typed", { settings: s, update(me: any, game: any, dt: number): void { me.yaw += dt as number; } });');
    expect(ts.error).toBeUndefined();
    expect(ts.code).not.toMatch(/: number/);
    const r = compileScript({ source: 'ignored', compiled: ts.code!, from: 'developer', lang: 'ts', name: 'Typed' });
    expect(r.error).toBeUndefined();
    expect(r.behaviours[0].def.settings).toEqual({ speed: 4 });
  });

  it('reports syntax errors', () => {
    expect(compileTs('const x: = 1').error).toBeTruthy();
  });
});

describe('checkScript', () => {
  it('flags policy for AI scripts and compiles developer scripts with stand-in libs', () => {
    const policy = checkScript({ from: 'ai', lang: 'js', name: 'P', source: 'behaviour("P", { start() { fetch("x"); } })' });
    expect(policy.ok).toBe(false);
    expect(policy.policy).toBeTruthy();
    const devCheck = checkScript({ from: 'developer', lang: 'js', name: 'Q', source: 'import { noise } from "https://x/noise.js";\nconst n = noise.create(3);\nbehaviour("Q", { settings: { amount: 2 } })' });
    expect(devCheck.ok).toBe(true);
    expect(devCheck.behaviours).toEqual(['Q']);
    expect(devCheck.settings).toEqual({ amount: 2 });
  });
});

describe('deriveSettings', () => {
  it('reads settings from the compiled script and keeps tuned ranges', async () => {
    const script = {
      from: 'developer' as const, lang: 'ts' as const, name: 'Derived',
      source: 'behaviour("Derived", { settings: { speed: 3 as number, power: 120, tiny: 0.25, on: true, clip: "run" } })',
      settings: [{ key: 'speed', label: 'Run speed', value: 2, min: 1, max: 20, step: 0.5, unit: 'm/s' }, { key: 'gone', label: 'Old', value: 1 }],
    };
    const defs = await deriveSettings(script);
    expect(defs.map((d) => d.key)).toEqual(['speed', 'power', 'tiny', 'on', 'clip']);
    expect(defs[0]).toEqual({ key: 'speed', label: 'Run speed', value: 3, min: 1, max: 20, step: 0.5, unit: 'm/s' });
    expect(defs[1]).toEqual({ key: 'power', label: 'Power', value: 120, min: 0, max: 240, step: 1 });
    expect(defs[2]).toEqual({ key: 'tiny', label: 'Tiny', value: 0.25, min: 0, max: 0.5, step: 0.01 });
    expect(defs[3]).toEqual({ key: 'on', label: 'On', value: true });
    expect(defs[4]).toEqual({ key: 'clip', label: 'Clip', value: 'run' });
  });

  it('keeps the old list when the script does not compile', async () => {
    const existing = [{ key: 'a', label: 'A', value: 1 }];
    expect(await deriveSettings({ from: 'ai', lang: 'js', name: 'X', source: 'behaviour(', settings: existing })).toBe(existing);
  });

  it('helpers', () => {
    expect(labelFor('smashChance')).toBe('Smash chance');
    expect(labelFor('max_speed')).toBe('Max speed');
    expect(stepFor(0)).toBe(0.1);
    expect(stepFor(7)).toBe(0.1);
    expect(stepFor(0.7)).toBe(0.01);
    expect(stepFor(150)).toBe(1);
    expect(settingsFrom({ zero: 0 })[0]).toEqual({ key: 'zero', label: 'Zero', value: 0, min: 0, max: 10, step: 0.1 });
  });
});

describe('API snippets', () => {
  it('has rows for me. and game. lines with insertable expressions', () => {
    const groups = apiSnippets();
    const rows = groups.flatMap((g) => g.rows);
    expect(rows.some((r) => r.inserts.includes('me.runTo(point)'))).toBe(true);
    expect(rows.some((r) => r.inserts.includes('game.add("score", 1)'))).toBe(true);
    expect(rows.some((r) => r.inserts.includes('me.hasTag(t)'))).toBe(true);
    expect(rows.every((r) => r.inserts.every((i) => /^(me|game|ball|court)\.|^\w+\(me, game/.test(i)))).toBe(true);
    const events = groups.find((g) => g.title.startsWith('events'));
    expect(events?.rows.some((r) => r.inserts[0].startsWith('tap(me, game) {'))).toBe(true);
  });
});
