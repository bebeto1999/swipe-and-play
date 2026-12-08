import { describe, expect, it } from 'vitest';
import { compileScript, instantiate } from '../src/runtime/scripts';
import { applyScriptFiles } from '../src/export/sync';
import { badmintonProject } from '../src/examples/badminton';
import type { Actor, GameApi } from '../src/runtime/api';

describe('end-review fixes', () => {
  it('a script instance lists the events its on block handles', () => {
    const c = compileScript({ name: 'Jump', from: 'ai', lang: 'js', source: 'behaviour("Jump", { on: { tapAnywhere(me) {}, collide(me) {} } });' });
    expect(c.error).toBeUndefined();
    const ref = { id: 'b1', kind: 'script' as const, ref: 's1', name: 'Jump', on: true, settings: {} };
    const inst = instantiate({} as Actor, {} as GameApi, 'Jump', c.behaviours[0].def, {}, ref);
    expect(inst.handles).toEqual(['tapAnywhere', 'collide']);
  });

  it('pull ignores an older file left behind by a renamed script', () => {
    const p = badmintonProject();
    const s = p.scripts[0]; // "Return the shuttle" → scripts/return-the-shuttle.js
    const header = (name: string) => `// @mminer id=${s.id} name="${name}"\n`;
    const fresh = { path: 'scripts/return-the-shuttle.js', text: `${header(s.name)}behaviour("Return the shuttle", { settings: { skill: 0.9 } });\n` };
    const stale = { path: 'scripts/old-name.js', text: `${header('Old name')}behaviour("Old name", {});\n` };
    for (const order of [[fresh, stale], [stale, fresh]]) {
      const copy = structuredClone(p);
      applyScriptFiles(copy, order);
      expect(copy.scripts[0].source).toContain('skill: 0.9');
    }
  });
});
