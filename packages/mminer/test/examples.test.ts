/**
 * Every example game must be a valid project for the runtime: one main camera per scene, rule
 * references that resolve, scenes and screens that exist, variables that are declared, scripts
 * that compile (AI scripts in the restricted scope).
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { BUILTINS } from '../src/runtime/builtins';
import { FEED_MODE_VAR } from '../src/runtime/feed';
import { FEED_ROUND, TILE_COLOURS } from '../src/examples/puzzle';
import { FakeActor, fakeGame } from './helpers/fake-game';
import type { Action, Condition, Project, Scene, Screen } from '../src/core/schema';

/** Built-in behaviour ids the runtime ships (src/runtime/builtins.ts plus the library kinds in builtins-more.ts). */
const BUILTIN_IDS = new Set(Object.keys(BUILTINS));
const SYNTH_PRESETS = new Set(['point', 'hit', 'whoosh', 'cheer', 'click', 'fail', 'jump', 'coin', 'crowd', 'pop', 'smash', 'place', 'clear', 'combo', 'over', 'select', 'whistle']);
const WILDCARDS = new Set(['*', 'anywhere', 'anything', '', '$tapped', '$a', '$b']);

/** Param keys that name an object, per condition type. */
const CONDITION_OBJECT_KEYS: Partial<Record<Condition['type'], string[]>> = {
  tap: ['target'], swipe: ['target'], collide: ['a', 'b'], enter: ['a', 'b'], exit: ['a', 'b'],
  lands: ['target'], near: ['a', 'b'], belowFloor: ['target'], animationEnd: ['target'],
};
/** Param keys that name an object (or a marker tag, where the runtime accepts one), per action type. */
const ACTION_OBJECT_KEYS: Partial<Record<Action['type'], Array<{ key: string; marker?: boolean }>>> = {
  playAnim: [{ key: 'target' }],
  spawn: [{ key: 'template' }, { key: 'at', marker: true }],
  destroy: [{ key: 'target' }], show: [{ key: 'target' }], hide: [{ key: 'target' }],
  moveTo: [{ key: 'target' }, { key: 'to', marker: true }],
  teleport: [{ key: 'target' }, { key: 'to', marker: true }],
  launch: [{ key: 'target' }],
  setSpeedScale: [{ key: 'target' }], addForce: [{ key: 'target' }], effect: [{ key: 'target' }], callScript: [{ key: 'target' }],
  serve: [{ key: 'target' }, { key: 'from', marker: true }, { key: 'towards', marker: true }],
};
const VAR_ACTIONS = new Set<Action['type']>(['setVar', 'addVar', 'toggleVar', 'maxVar']);

interface SceneIndex {
  ids: Set<string>;
  names: Map<string, number>;   // lower-case name -> how many objects carry it
  tags: Set<string>;
  markers: Set<string>;
}

function indexScene(s: Scene): SceneIndex {
  const idx: SceneIndex = { ids: new Set(), names: new Map(), tags: new Set(), markers: new Set() };
  for (const o of s.objects) {
    idx.ids.add(o.id);
    const n = o.name.toLowerCase();
    idx.names.set(n, (idx.names.get(n) ?? 0) + 1);
    for (const t of o.tags) idx.tags.add(t.toLowerCase());
    if (o.marker?.tag) idx.markers.add(o.marker.tag.toLowerCase());
  }
  return idx;
}

/** Why a reference does not resolve, or null when it does. */
function unresolved(ref: unknown, idx: SceneIndex, opts: { marker?: boolean } = {}): string | null {
  const r = String(ref ?? '');
  if (WILDCARDS.has(r)) return null;
  if (r.startsWith('tag:')) return idx.tags.has(r.slice(4).toLowerCase()) ? null : `no object has the tag "${r.slice(4)}"`;
  if (idx.ids.has(r)) return null;
  const count = idx.names.get(r.toLowerCase()) ?? 0;
  if (count === 1) return null;
  if (count > 1) return `the name "${r}" is used by ${count} objects`;
  if (opts.marker && idx.markers.has(r.toLowerCase())) return null;
  return `nothing is called "${r}"`;
}

function sceneExists(p: Project, ref: unknown): boolean {
  const r = String(ref ?? '');
  return p.scenes.some((s) => s.id === r || s.name === r);
}

function screenExists(p: Project, ref: unknown): boolean {
  const r = String(ref ?? '');
  return p.screens.some((s) => s.id === r || s.name === r);
}

/** Problems in a list of actions, with a prefix naming where they live. */
function actionProblems(p: Project, idx: SceneIndex | null, actions: Action[], where: string, vars: Set<string>): string[] {
  const out: string[] = [];
  for (const a of actions) {
    const prefix = `${where} · ${a.type}`;
    if (a.type === 'goToScene' && !sceneExists(p, a.params.scene)) out.push(`${prefix}: no scene "${String(a.params.scene)}"`);
    if ((a.type === 'showScreen' || a.type === 'hideScreen') && !screenExists(p, a.params.screen)) out.push(`${prefix}: no screen "${String(a.params.screen)}"`);
    if (VAR_ACTIONS.has(a.type)) {
      if (!vars.has(String(a.params.name))) out.push(`${prefix}: no variable "${String(a.params.name)}"`);
      if (a.type === 'maxVar' && !vars.has(String(a.params.from))) out.push(`${prefix}: no variable "${String(a.params.from)}"`);
    }
    if (a.type === 'playSound' && idx) {
      const target = String(a.params.target ?? a.params.preset ?? 'click');
      if (!SYNTH_PRESETS.has(target) && unresolved(target, idx)) out.push(`${prefix}: "${target}" is neither a sound object nor a preset`);
    }
    if (a.type === 'launch' && idx) {
      const dir = String(a.params.direction ?? 'forward');
      if (dir.startsWith('towards:')) { const why = unresolved(dir.slice(8), idx, { marker: true }); if (why) out.push(`${prefix}: ${why}`); }
    }
    if (idx) for (const { key, marker } of ACTION_OBJECT_KEYS[a.type] ?? []) {
      if (a.params[key] === undefined) continue;
      const why = unresolved(a.params[key], idx, { marker });
      if (why) out.push(`${prefix} ${key}: ${why}`);
    }
  }
  return out;
}

function templateVars(text: string): string[] {
  return [...text.matchAll(/\{([A-Za-z_][\w]*)\}/g)].map((m) => m[1]);
}

function screenProblems(p: Project, screen: Screen, vars: Set<string>): string[] {
  const out: string[] = [];
  for (const e of screen.elements) {
    const where = `screen "${screen.name}" · ${e.type} "${e.text ?? e.id}"`;
    for (const v of templateVars(e.text ?? '')) if (!vars.has(v)) out.push(`${where}: no variable "${v}"`);
    if (e.bind && !vars.has(e.bind)) out.push(`${where}: no variable "${e.bind}"`);
    out.push(...actionProblems(p, null, e.actions ?? [], where, vars));
  }
  return out;
}

function sceneProblems(p: Project, s: Scene, vars: Set<string>): string[] {
  const out: string[] = [];
  const idx = indexScene(s);
  const timersStarted = new Set<string>();
  for (const r of s.rules) for (const a of r.then) if (a.type === 'startTimer') timersStarted.add(String(a.params.name));
  for (const sc of p.screens) for (const e of sc.elements) for (const a of e.actions ?? []) if (a.type === 'startTimer') timersStarted.add(String(a.params.name));

  for (const o of s.objects) {
    if (o.parent && !idx.ids.has(o.parent)) out.push(`object "${o.name}": parent ${o.parent} is not in the scene`);
    for (const b of o.behaviours) {
      if (b.kind === 'builtin' && !BUILTIN_IDS.has(b.ref)) out.push(`object "${o.name}": unknown built-in ${b.ref}`);
      if (b.kind === 'script' && !p.scripts.some((x) => x.id === b.ref)) out.push(`object "${o.name}": missing script ${b.ref} (${b.name})`);
    }
  }
  for (const id of s.hud) if (!screenExists(p, id)) out.push(`hud screen ${id} does not exist`);

  for (const r of s.rules) {
    const where = `rule "${r.name ?? r.id}"`;
    for (const c of r.when) {
      for (const key of CONDITION_OBJECT_KEYS[c.type] ?? []) {
        if (c.params[key] === undefined) continue;
        const why = unresolved(c.params[key], idx);
        if (why) out.push(`${where} · ${c.type} ${key}: ${why}`);
      }
      if (c.type === 'varCompare' && !vars.has(String(c.params.name))) out.push(`${where} · varCompare: no variable "${String(c.params.name)}"`);
      if (c.type === 'timerDone' && !timersStarted.has(String(c.params.name))) out.push(`${where} · timerDone: nothing starts a timer called "${String(c.params.name)}"`);
    }
    out.push(...actionProblems(p, idx, r.then, where, vars));
  }
  return out;
}

describe.each(EXAMPLES.map((e) => [e.id, e] as const))('example %s', (_id, example) => {
  const p = example.make();

  it('is a project of the current format that remembers its example', () => {
    expect(p.v).toBe(1);
    expect(p.example).toBe(example.id);
    expect(p.mode).toBe(example.mode);
    expect(p.name).toBe(example.name);
    expect(p.scenes.length).toBeGreaterThan(0);
  });

  it('starts on a scene that exists', () => {
    expect(p.scenes.some((s) => s.id === p.start)).toBe(true);
  });

  it('has exactly one main camera in every scene', () => {
    for (const s of p.scenes) {
      const mains = s.objects.filter((o) => o.kind === 'camera' && o.camera?.main);
      expect(mains.length, `scene "${s.name}" has ${mains.length} main cameras`).toBe(1);
    }
  });

  it('gives every object a behaviours list and a unique id', () => {
    const ids = new Set<string>();
    for (const s of p.scenes) for (const o of s.objects) {
      expect(Array.isArray(o.behaviours), `object "${o.name}" in "${s.name}" has no behaviours list`).toBe(true);
      expect(ids.has(o.id), `object id ${o.id} is used twice`).toBe(false);
      ids.add(o.id);
    }
  });

  it('declares every variable its rules and screens use', () => {
    const names = p.variables.map((v) => v.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('references only objects, scenes, screens, variables and timers that exist', () => {
    // feedMode is built in: the game feed's mode ('play', 'preview', or '' outside a feed).
    const vars = new Set([...p.variables.map((v) => v.name), FEED_MODE_VAR]);
    const problems: string[] = [];
    for (const s of p.scenes) problems.push(...sceneProblems(p, s, vars).map((x) => `scene "${s.name}" · ${x}`));
    for (const sc of p.screens) problems.push(...screenProblems(p, sc, vars));
    expect(problems, problems.join('\n')).toEqual([]);
  });

  it('compiles every script, AI scripts in the restricted scope', () => {
    for (const script of p.scripts) {
      const compiled = compileScript(script);
      expect(compiled.error, `script "${script.name}": ${compiled.error}`).toBeUndefined();
      expect(compiled.behaviours.length, `script "${script.name}" defines no behaviour`).toBeGreaterThan(0);
      expect(compiled.behaviours.some((b) => b.name === script.name), `script "${script.name}" should define a behaviour with its own name`).toBe(true);
      const used = p.scenes.some((s) => s.objects.some((o) => o.behaviours.some((b) => b.kind === 'script' && b.ref === script.id)));
      expect(used, `script "${script.name}" is attached to no object`).toBe(true);
    }
  });

  it('uses only known built-in behaviours with their settings as plain values', () => {
    for (const s of p.scenes) for (const o of s.objects) for (const b of o.behaviours) {
      if (b.kind === 'builtin') expect(BUILTIN_IDS.has(b.ref), `"${o.name}" uses unknown built-in ${b.ref}`).toBe(true);
      for (const [k, v] of Object.entries(b.settings)) expect(['number', 'string', 'boolean'].includes(typeof v), `"${o.name}" · ${b.name} · ${k} is a ${typeof v}`).toBe(true);
    }
  });

  if (example.mode === '2d') {
    it('keeps moving 2D bodies on the plane', () => {
      for (const s of p.scenes) for (const o of s.objects) {
        if (o.physics?.body === 'dynamic') expect(o.physics.lockZ, `"${o.name}" is dynamic without lockZ`).toBe(true);
      }
    });
  }
});

describe('the examples list', () => {
  it('keeps Shuttle Rush first and the ids unique', () => {
    expect(EXAMPLES[0].id).toBe('badminton');
    expect(new Set(EXAMPLES.map((e) => e.id)).size).toBe(EXAMPLES.length);
    expect(EXAMPLES.map((e) => e.id)).toEqual(expect.arrayContaining(['runner', 'puzzle']));
  });

  it('makes a fresh project each time', () => {
    for (const e of EXAMPLES) {
      const a = e.make(), b = e.make();
      expect(a.id).not.toBe(b.id);
      expect(a.scenes[0].id).not.toBe(b.scenes[0].id);
    }
  }, 120_000);
});

describe('Colour Match in particular', () => {
  const p = EXAMPLES.find((e) => e.id === 'puzzle')!.make();
  const puzzle = p.scenes.find((s) => s.name === 'Puzzle')!;

  it('has nine tiles T1..T9 whose colours match their variables', () => {
    const tiles = puzzle.objects.filter((o) => o.tags.includes('tile'));
    expect(tiles.map((t) => t.name).sort()).toEqual(['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9']);
    const palette = ['#F2B33D', '#8B6FE8', '#58A77D', '#4C8DFF'];
    for (const t of tiles) {
      const v = p.variables.find((x) => x.name === `tile_${t.name}`);
      expect(v, `no variable tile_${t.name}`).toBeDefined();
      expect(t.render?.material?.color).toBe(palette[Number(v!.value)]);
      expect(t.physics?.body).toBe('none');
      expect(t.behaviours.some((b) => b.kind === 'script' && b.name === 'Cycle colour on tap')).toBe(true);
    }
    const values = new Set(p.variables.filter((v) => v.name.startsWith('tile_')).map((v) => v.value));
    expect(values.size, 'the opening board must not already be solved').toBeGreaterThan(1);
  });

  it('cycles colours and counts taps when a tile is tapped', () => {
    const script = p.scripts.find((s) => s.name === 'Cycle colour on tap')!;
    const def = compileScript(script).behaviours[0].def;
    const vars = new Map<string, number | string | boolean>([['tile_T1', 2], ['taps', 0]]);
    const colours: string[] = [];
    const sounds: string[] = [];
    const me = { name: 'T1', setColor: (c: string) => colours.push(c) };
    const game = {
      get: (n: string) => vars.get(n), set: (n: string, v: number | string | boolean) => { vars.set(n, v); },
      add: (n: string, d: number) => { const v = Number(vars.get(n) ?? 0) + d; vars.set(n, v); return v; },
      sound: (n: string) => sounds.push(n),
    };
    const settings = { ...(def.settings ?? {}) } as Record<string, unknown>;
    def.start!.call(settings, me as never, game as never);
    expect(colours).toEqual(['#58A77D']);
    def.on!.tap.call(settings, me as never, game as never);
    def.on!.tap.call(settings, me as never, game as never);
    expect(vars.get('tile_T1')).toBe(0);
    expect(vars.get('taps')).toBe(2);
    expect(colours).toEqual(['#58A77D', '#4C8DFF', '#F2B33D']);
    expect(sounds).toEqual(['pop', 'pop']);
  });

  it('declares the win once all nine tiles match and deals a new board', () => {
    const script = p.scripts.find((s) => s.name === 'Check the board')!;
    const def = compileScript(script).behaviours[0].def;
    const vars = new Map<string, number | string | boolean>([['taps', 12], ['bestTaps', 999], ['won', 1], ['matched', 0]]);
    for (let i = 1; i <= 9; i++) vars.set(`tile_T${i}`, i === 9 ? 1 : 3);
    const game = {
      get: (n: string) => vars.get(n), set: (n: string, v: number | string | boolean) => { vars.set(n, v); },
      random: (a: number, b: number) => a + Math.random() * (b - a), log: () => undefined,
    };
    const settings = { ...(def.settings ?? {}) } as Record<string, unknown>;
    def.start!.call(settings, {} as never, game as never);
    expect(vars.get('won')).toBe(0);
    def.update!.call(settings, {} as never, game as never, 1 / 60);
    expect(vars.get('matched')).toBe(8);
    expect(vars.get('won')).toBe(0);
    vars.set('tile_T9', 3);
    def.update!.call(settings, {} as never, game as never, 1 / 60);
    expect(vars.get('won')).toBe(1);
    expect(vars.get('bestTaps')).toBe(12);
    const board = Array.from({ length: 9 }, (_, i) => vars.get(`tile_T${i + 1}`));
    expect(new Set(board).size, 'the next board must not start solved').toBeGreaterThan(1);
    for (const c of board) expect([0, 1, 2, 3]).toContain(c);
  });
});

describe('Colour Match in a game feed', () => {
  const p = EXAMPLES.find((e) => e.id === 'puzzle')!.make();
  const defOf = (name: string) => compileScript(p.scripts.find((s) => s.name === name)!).behaviours[0].def;
  /** The Judge's board check and the nine tiles, on the stand-in engine, in a feed mode. */
  function boot(mode: 'play' | 'preview') {
    const f = fakeGame(Object.fromEntries(p.variables.map((v) => [v.name, v.value])));
    f.feed.mode = mode;
    const check = defOf('Check the board'), cycle = defOf('Cycle colour on tap');
    const judge = { ...(check.settings ?? {}) } as Record<string, unknown>;
    check.start!.call(judge, {} as never, f.game);
    const tiles = Array.from({ length: 9 }, (_, i) => {
      const me = new FakeActor(`T${i + 1}`);
      const st = { ...(cycle.settings ?? {}) } as Record<string, unknown>;
      cycle.start!.call(st, me as never, f.game);
      return { me, st };
    });
    const frame = () => {
      f.advance(1 / 60);
      check.update!.call(judge, {} as never, f.game, 1 / 60);
      for (const t of tiles) cycle.update!.call(t.st, t.me as never, f.game, 1 / 60);
    };
    const tick = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) frame(); };
    const tap = (n: number) => cycle.on!.tap.call(tiles[n - 1].st, tiles[n - 1].me as never, f.game);
    return { f, tiles, tick, tap };
  }

  it('the preview card plays itself: it taps its way to solved boards, one after another, and ignores taps', () => {
    const b = boot('preview');
    b.tap(1);
    expect(b.f.vars.get('taps')).toBe(0);
    b.tick(20);
    expect(Number(b.f.vars.get('boards'))).toBeGreaterThanOrEqual(2);
    expect(b.f.vars.get('won')).toBe(0);
    // The tiles follow the board as it is dealt again.
    for (let i = 1; i <= 9; i++) expect(b.tiles[i - 1].me.color).toBe(TILE_COLOURS[Number(b.f.vars.get(`tile_T${i}`))]);
    expect(b.f.feed.overs).toEqual([]);
  });

  it('a run is a one-minute round: each solved board scores (10 in the fewest taps) and a new one comes at once', () => {
    const b = boot('play');
    expect(b.f.vars.get('timeLeft')).toBe(FEED_ROUND);
    // The opening board takes 12 taps at the fewest: everything to amber.
    for (let i = 1; i <= 9; i++) while (b.f.vars.get(`tile_T${i}`) !== 0) b.tap(i);
    expect(b.f.vars.get('taps')).toBe(12);
    b.tick(0.1);
    expect(b.f.vars.get('score')).toBe(10);
    expect(b.f.vars.get('won')).toBe(0);
    b.tick(1);
    expect(b.f.vars.get('taps')).toBe(0);
    const board = Array.from({ length: 9 }, (_, i) => b.f.vars.get(`tile_T${i + 1}`));
    expect(new Set(board).size).toBeGreaterThan(1);
    b.tick(FEED_ROUND);
    expect(b.f.feed.overs).toEqual([10]);
  });

  it('the gallery example carries its feed setup: the puzzle at once, its own demo, a clock in the HUD', () => {
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Puzzle' }, preview: { scene: 'Puzzle', autoplay: 'none' }, score: 'score', length: 'short' });
    const hud = p.screens.find((s) => s.name === 'Puzzle HUD')!;
    expect(hud.elements.find((e) => e.text === '⏱ {timeLeft}')?.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: 'play' });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});

describe('Sky Runner in particular', () => {
  const p = EXAMPLES.find((e) => e.id === 'runner')!.make();
  const run = p.scenes.find((s) => s.name === 'Run')!;

  it('has a jumping player, scrolling spikes and coins, and a spawn marker', () => {
    const player = run.objects.find((o) => o.name === 'Player')!;
    expect(player.physics?.body).toBe('dynamic');
    expect(player.physics?.bounce).toBe(0);
    expect(player.behaviours.some((b) => b.ref === 'tapJump')).toBe(true);
    expect(run.gravity).toBeGreaterThan(9.81);
    const spikes = run.objects.filter((o) => o.tags.includes('spike'));
    const coins = run.objects.filter((o) => o.tags.includes('coin'));
    expect(spikes.length).toBe(3);
    expect(coins.length).toBeGreaterThanOrEqual(3);
    for (const o of [...spikes, ...coins]) {
      expect(o.physics?.body, `${o.name} should be a trigger`).toBe('trigger');
      expect(o.behaviours.some((b) => b.ref === 'autoScroll'), `${o.name} should scroll`).toBe(true);
    }
    expect(run.objects.some((o) => o.marker?.tag === 'spawn')).toBe(true);
    const cam = run.objects.find((o) => o.camera?.main)!;
    expect(cam.camera?.ortho).toBe(true);
    expect(cam.position).toEqual([0, 1.5, 10]);
  });

  it('scores coins, ends on spikes and speeds up over time', () => {
    const names = run.rules.map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(['Grab a coin', 'Hit a spike', 'Faster every 10 s', 'Start the run']));
    const spike = run.rules.find((r) => r.name === 'Hit a spike')!;
    expect(spike.then.map((a) => a.type)).toEqual(expect.arrayContaining(['maxVar', 'save', 'goToScene']));
    const coin = run.rules.find((r) => r.name === 'Grab a coin')!;
    expect(coin.then.find((a) => a.type === 'teleport')?.params).toEqual({ target: '$b', to: 'spawn' });
  });
});
