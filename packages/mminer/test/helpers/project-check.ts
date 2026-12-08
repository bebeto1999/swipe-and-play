/** An examples-style validity check for generated projects (game maker tests). */
import type { Action, Condition, Project, Scene } from '../../src/core/schema';
import { BUILTINS } from '../../src/runtime/builtins';
import { FEED_MODE_VAR } from '../../src/runtime/feed';
import { compileScript } from '../../src/runtime/scripts';
import { loadProblems } from '../../src/export/checks';


const WILD = new Set(['*', 'anywhere', 'anything', '', '$tapped', '$a', '$b']);
const COND_KEYS: Partial<Record<Condition['type'], string[]>> = { tap: ['target'], swipe: ['target'], collide: ['a', 'b'], enter: ['a', 'b'], exit: ['a', 'b'], near: ['a', 'b'], belowFloor: ['target'], animationEnd: ['target'] };
const ACT_KEYS: Partial<Record<Action['type'], string[]>> = { playAnim: ['target'], spawn: ['template', 'at'], destroy: ['target'], show: ['target'], hide: ['target'], moveTo: ['target', 'to'], teleport: ['target', 'to'], launch: ['target'], setSpeedScale: ['target'], addForce: ['target'], effect: ['target'], popText: ['at'], burst: ['at'] };

function refOk(s: Scene, ref: unknown): boolean {
  const r = String(ref ?? '');
  if (WILD.has(r)) return true;
  if (r.startsWith('tag:')) return s.objects.some((o) => o.tags.includes(r.slice(4)));
  const named = s.objects.filter((o) => o.name === r || o.id === r);
  if (named.length === 1) return true;
  return s.objects.some((o) => o.marker?.tag === r);
}

export function projectProblems(p: Project): string[] {
  const out = [...loadProblems(p)];
  // feedMode is built in (the game feed's mode: play, preview or '' outside a feed).
  const vars = new Set([...p.variables.map((v) => v.name), FEED_MODE_VAR]);
  const ids = new Set<string>();
  for (const s of p.scenes) {
    const mains = s.objects.filter((o) => o.kind === 'camera' && o.camera?.main);
    if (mains.length !== 1) out.push(`${s.name}: ${mains.length} main cameras`);
    const names = new Map<string, number>();
    for (const o of s.objects) {
      if (ids.has(o.id)) out.push(`id ${o.id} twice`);
      ids.add(o.id);
      names.set(o.name, (names.get(o.name) ?? 0) + 1);
      if (o.parent && !s.objects.some((x) => x.id === o.parent)) out.push(`${o.name}: parent missing`);
      for (const b of o.behaviours) {
        if (b.kind === 'builtin' && !BUILTINS[b.ref]) out.push(`${o.name}: unknown built-in ${b.ref}`);
        for (const [k, v] of Object.entries(b.settings)) if (!['number', 'string', 'boolean'].includes(typeof v)) out.push(`${o.name}.${k} is ${typeof v}`);
      }
      if (p.mode === '2d' && o.physics?.body === 'dynamic' && !o.physics.lockZ) out.push(`${o.name}: dynamic without lockZ`);
      for (const b of o.behaviours) if (b.kind === 'builtin' && b.ref === 'spawner') {
        const t = String(b.settings.template);
        if (!s.objects.some((x) => x.name === t)) out.push(`${o.name}: spawner template ${t} missing`);
      }
    }
    for (const r of s.rules) {
      for (const c of r.when) {
        for (const k of COND_KEYS[c.type] ?? []) if (!refOk(s, c.params[k])) out.push(`${s.name} · ${r.name} · ${c.type}.${k} = ${String(c.params[k])}`);
        if ((c.type === 'varCompare' || c.type === 'varChanged') && !vars.has(String(c.params.name))) out.push(`${r.name}: no variable ${String(c.params.name)}`);
        if (c.type === 'varVsVar' && (!vars.has(String(c.params.name)) || !vars.has(String(c.params.other)))) out.push(`${r.name}: varVsVar variable missing`);
      }
      for (const a of r.then) {
        for (const k of ACT_KEYS[a.type] ?? []) if (a.params[k] !== undefined && !refOk(s, a.params[k])) out.push(`${s.name} · ${r.name} · ${a.type}.${k} = ${String(a.params[k])}`);
        if (['setVar', 'addVar', 'toggleVar', 'maxVar', 'calcVar', 'mulVar'].includes(a.type) && !vars.has(String(a.params.name))) out.push(`${r.name}: no variable ${String(a.params.name)}`);
      }
    }
  }
  for (const sc of p.screens) for (const e of sc.elements) {
    for (const m of (e.text ?? '').matchAll(/\{([A-Za-z_]\w*)\}/g)) if (!vars.has(m[1])) out.push(`${sc.name}: {${m[1]}} undeclared`);
    if (e.showWhen && !vars.has(e.showWhen.name)) out.push(`${sc.name}: showWhen ${e.showWhen.name}`);
  }
  for (const s of p.scripts) {
    const c = compileScript(s);
    if (c.error) out.push(`${s.name}: ${c.error}`);
    if (!c.behaviours.some((b) => b.name === s.name)) out.push(`${s.name}: name mismatch`);
    if (!p.scenes.some((x) => x.objects.some((o) => o.behaviours.some((b) => b.kind === 'script' && b.ref === s.id)))) out.push(`${s.name}: not attached`);
  }
  return out;
}

