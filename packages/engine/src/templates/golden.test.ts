import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getManifest, randomGame, type Game } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import { harness, type Harness } from '../test/harness';
import type { GameInput } from '../template';
import { getTemplate } from './index';

/**
 * v1.2 step 3 (`crvarnt`): the variants are manifest params whose defaults reproduce the games made before
 * them EXACTLY. `golden.json` was written by this file from the engine as it stood before the variants
 * (commit e339e96, `SAP_WRITE_GOLDEN=1 npx vitest run --project engine src/templates/golden.test.ts`):
 * every engine game of the catalog, plus three random games per action template standing in for creator
 * games already published (their JSON is kept in the file: today's `randomGame` draws the variants too),
 * each played for `FRAMES` ticks in preview (the demo player) and in play (a scripted thumb that also
 * sends the inputs the variants listen for: holds to tap-timing, low taps to the runner), with every
 * canvas call and property write hashed per frame, the state (`inspect()`, the keys it had then) and the
 * scores. The test plays them again on today's engine and compares checkpoint by checkpoint. Never
 * rewrite the file to make it pass: a difference means a default no longer plays as before.
 */
const FRAMES = 1500;
const EVERY = 50;
const SIZE = { w: 360, h: 640 };
const GOLDEN = join(__dirname, 'golden.json');
const CATALOG = join(__dirname, '../../../../apps/web/public/catalog');

interface Run {
  key: string;
  mode: 'play' | 'preview';
  keys: string[];
  checkpoints: Array<{ frame: number; draw: string; state: string }>;
  scores: number[];
  overs: number[];
  sounds: string;
  final: Record<string, number | boolean | string>;
}
interface Golden {
  made: string;
  frames: number;
  games: Array<{ key: string; game: Game }>;
  runs: Run[];
}

/** FNV-1a over a string, 8 hex digits. */
function fnv(text: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
const hex = (n: number) => n.toString(16).padStart(8, '0');

/** A canvas argument as stable text: numbers to 4 places, objects by their kind. */
function argText(value: unknown): string {
  if (typeof value === 'number') return Number.isFinite(value) ? value.toFixed(4) : String(value);
  if (typeof value === 'string' || typeof value === 'boolean') return String(value);
  if (value === null || value === undefined) return String(value);
  return typeof value;
}

/** Every engine game of the catalog, by its JSON (the clip fields left out: the engine never reads them). */
function catalogGames(): Array<{ key: string; game: Game }> {
  const index = JSON.parse(readFileSync(join(CATALOG, 'index.json'), 'utf8')) as { games: Array<{ id: string; source?: string }> };
  return index.games
    .filter((entry) => entry.source === undefined || entry.source === 'engine')
    .map((entry) => {
      const game = JSON.parse(readFileSync(join(CATALOG, `${entry.id}.json`), 'utf8')) as Game;
      delete game.preview;
      return { key: `catalog:${entry.id}`, game };
    });
}

/** The scripted thumb of play mode, per template: deterministic, reading only the state keys every version has. */
function thumb(template: string, h: Harness, frame: number): void {
  const s = h.inspect();
  if (template === 'runner') {
    const next = Number(s.nextHazardIn);
    if (frame % 97 === 13) h.input({ kind: 'tap', x: 180, y: 600 });
    if (s.grounded && next > 0 && next < 0.3) {
      if (s.nextHazardHold) h.input({ kind: 'hold', phase: 'start', x: 180, y: 200, ms: 0 });
      else h.input({ kind: 'tap', x: 180, y: 200 });
    }
    if (frame % 40 === 27) h.input({ kind: 'hold', phase: 'end', x: 180, y: 200, ms: 450 });
  } else if (template === 'tap-timing') {
    const note = Number(s.nextNoteAt);
    if (note > 0 && Math.abs(h.t - note) < 0.009 && frame % 11 !== 0) h.input({ kind: 'tap', x: 90 + (frame % 3) * 90, y: 250 + (frame % 5) * 70 });
    if (frame % 211 === 0) h.input({ kind: 'tap', x: 180, y: 380 });
    if (frame % 173 === 50) h.input({ kind: 'hold', phase: 'start', x: 180, y: 380, ms: 0 });
    if (frame % 173 === 90) h.input({ kind: 'hold', phase: 'end', x: 180, y: 380, ms: 900 });
  } else if (template === 'flick') {
    const k = frame % 150;
    if (k === 20) h.input({ kind: 'hdrag', phase: 'start', x: 180, y: 560, dx: 0, total: 0 });
    if (k > 20 && k < 50) h.input({ kind: 'hdrag', phase: 'move', x: 180 + (k - 20) * 2, y: 560, dx: 2, total: ((frame / 150) % 2 > 1 ? -1 : 1) * (k - 20) * 2 });
    if (k === 50) h.input({ kind: 'hdrag', phase: 'end', x: 200, y: 560, dx: 0, total: ((frame / 150) % 2 > 1 ? -1 : 1) * 58 });
    if (frame % 60 === 5) h.input({ kind: 'tilt', x: Math.sin(frame / 60), y: 0 });
  } else if (frame % 83 === 40) h.input({ kind: 'tap', x: 180, y: 420 + (frame % 4) * 50 } as GameInput);
}

function play(key: string, game: Game, mode: 'play' | 'preview', keys?: string[]): Run {
  const template = getTemplate(game.template);
  if (!template) throw new Error(`no template ${game.template}`);
  const calls: Array<{ name: string; args: unknown[] }> = [];
  const h = harness(template, { overrides: game, size: SIZE, calls, writes: true });
  h.start(mode);
  const stateKeys = keys ?? Object.keys(h.inspect()).sort();
  const project = () => {
    const s = h.inspect();
    return Object.fromEntries(stateKeys.map((k) => [k, s[k] ?? null])) as Record<string, number | boolean | string>;
  };
  const checkpoints: Run['checkpoints'] = [];
  let draw = 0x811c9dc5;
  for (let frame = 1; frame <= FRAMES && !h.over; frame += 1) {
    if (mode === 'play') thumb(game.template, h, frame);
    calls.length = 0;
    h.frames(1);
    for (const call of calls) draw = fnv(`${call.name}(${call.args.map(argText).join(',')})`, draw);
    if (frame % EVERY === 0 || h.over) checkpoints.push({ frame, draw: hex(draw), state: hex(fnv(JSON.stringify(project()))) });
  }
  return { key, mode, keys: stateKeys, checkpoints, scores: [...h.scores], overs: [...h.overs], sounds: hex(fnv(h.sounds.join(','))), final: project() };
}

describe('existing games play exactly as before the variants (golden.json, e339e96)', () => {
  if (process.env.SAP_WRITE_GOLDEN === '1') {
    it('writes golden.json from this engine', () => {
      const games = [...catalogGames()];
      for (const id of ['tap-timing', 'runner', 'flick']) {
        const manifest = getManifest(id);
        if (!manifest) throw new Error(id);
        for (const seed of [1, 2, 3]) games.push({ key: `random:${id}:${seed}`, game: randomGame(manifest, seed) });
      }
      const runs = games.flatMap(({ key, game }) => (['preview', 'play'] as const).map((mode) => play(key, game, mode)));
      const golden: Golden = { made: 'e339e96, before the variants (v1.2 step 3)', frames: FRAMES, games, runs };
      writeFileSync(GOLDEN, `${JSON.stringify(golden)}\n`);
      expect(runs.length).toBe(games.length * 2);
    }, 300_000);
    return;
  }

  const golden = existsSync(GOLDEN) ? (JSON.parse(readFileSync(GOLDEN, 'utf8')) as Golden) : null;
  it('has its file, with every engine catalog game of then and the random stand-ins', () => {
    expect(golden).not.toBeNull();
    const keys = new Set(golden?.games.map((g) => g.key));
    expect([...keys].filter((k) => k.startsWith('catalog:')).length).toBeGreaterThanOrEqual(13);
    expect([...keys].filter((k) => k.startsWith('random:')).length).toBe(9);
  });

  it('randomGame draws every seed as before, the variants added last (the harness and the AI draft see the old games plus knobs)', () => {
    for (const entry of golden?.games.filter((g) => g.key.startsWith('random:')) ?? []) {
      const [, id = '', seed = '0'] = entry.key.split(':');
      const manifest = getManifest(id);
      if (!manifest) throw new Error(id);
      const now = randomGame(manifest, Number(seed));
      const params = Object.fromEntries(Object.entries(now.params).filter(([key]) => !(manifest.variants ?? []).includes(key)));
      expect({ ...now, params }, entry.key).toEqual(entry.game);
    }
  });

  for (const entry of golden?.games ?? []) {
    it(`${entry.key} plays the same in preview and in play`, () => {
      // A catalog game is read from today's catalog: its JSON must be unchanged too.
      const game = entry.key.startsWith('catalog:') ? (catalogGames().find((g) => g.key === entry.key)?.game ?? null) : entry.game;
      expect(game).toEqual(entry.game);
      for (const mode of ['preview', 'play'] as const) {
        const before = golden?.runs.find((r) => r.key === entry.key && r.mode === mode);
        if (!before || !game) throw new Error(`no golden run for ${entry.key} ${mode}`);
        const now = play(entry.key, game, mode, before.keys);
        expect(now.scores, `${entry.key} ${mode} scores`).toEqual(before.scores);
        expect(now.overs, `${entry.key} ${mode} overs`).toEqual(before.overs);
        expect(now.sounds, `${entry.key} ${mode} sounds`).toBe(before.sounds);
        expect(now.final, `${entry.key} ${mode} final state`).toEqual(before.final);
        expect(now.checkpoints, `${entry.key} ${mode} frames and state`).toEqual(before.checkpoints);
      }
    }, 60_000);
  }
});
