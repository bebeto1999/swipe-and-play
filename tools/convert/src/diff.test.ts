import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fnv, hex, replay, type LoggedInput } from '@sap/runtime';
import { describe, expect, it } from 'vitest';
import { INTENTS, catalogGames, deckOf, playV1, playV2, type Intent, type Outcome } from './diff';

/**
 * The dual-runtime diff over every engine game of the catalog (v2.0 step 13), and the converted catalog's v2 golden.
 *
 * The tolerance, in plain words (docs/engine-v2/README.md "What step 13 built" has the table per game):
 * - every intent ends the same way on both runtimes: over or not, won or lost;
 * - the runner: the run lasts as long to within half a second (a crash at the same hazard, the finish at the same
 *   second); its score is on a new scale (the metres at the v2 pace plus 5 a coin, against v1's 1 a 40 px plus 5 a coin):
 *   a whole run (the player's) scores between 0.8 and 1.8 times v1's, never compared closer (an idle run's few points are not compared);
 * - tap-timing: the same notes, every one hit by the player (v1 counts a long note twice: its press and its end), none
 *   by an idle thumb; the v2 run is longer by the runtime's 2 s lead a card (at most 2.5 s a card);
 * - the quiz: the same right answers, the same loss when the lives run out; the story: the same ending reached by the
 *   same choices;
 * - flick: an idle thumb loses on the clock at the same second (within half a second); a player's goals are NOT
 *   compared (v1 aims sideways on a meter and banks off the walls, v2 pulls back a slingshot on the same table): the
 *   goals each scores are recorded, both runs must end.
 * The golden (`converted-golden.json`, `SAP_WRITE_GOLDEN_CONVERTED=1` writes it, never to make it pass): every
 * converted deck's JSON hash and each intent's v2 run (its input log, the state hash every 2 s and at the end, its
 * score and outcome), replayed to the tick.
 */

const GOLDEN = join(__dirname, 'converted-golden.json');
const EVERY = 120;

interface GoldenRun {
  key: string;
  deck: string;
  seed: number;
  ticks: number;
  log: LoggedInput[];
  checkpoints: string[];
  score: number;
  won: boolean;
}

const games = catalogGames();
const rows: string[] = [];

function row(id: string, intent: Intent, a: Outcome, b: Outcome): string {
  const end = (o: Outcome) => (o.over ? (o.won ? 'won' : 'lost') : 'cap');
  return `| ${id} | ${intent} | ${end(a)} ${a.seconds}s, ${a.score} | ${end(b)} ${b.seconds}s, ${b.score} | ${a.progress} / ${b.progress} |`;
}

describe('every catalog game plays alike on both runtimes (the dual-runtime diff)', () => {
  it('has the five engine templates and every engine game of the catalog (25), Pop Parade left out', () => {
    expect(games.length).toBe(25);
    expect(new Set(games.map((g) => g.template))).toEqual(new Set(['runner', 'tap-timing', 'flick', 'quiz', 'story']));
    expect(games.some((g) => g.id === 'pop-parade')).toBe(false);
  });

  for (const game of games) {
    it(`${game.id} (${game.template})`, () => {
      const deck = deckOf(game);
      for (const intent of INTENTS[game.template] ?? []) {
        const a = playV1(game, intent);
        const b = playV2(deck, game.template, intent);
        rows.push(row(game.id, intent, a, b));
        const at = `${game.id} ${intent}`;
        expect(b.over, at).toBe(a.over);
        if (!(game.template === 'flick' && intent === 'player')) expect(b.won, at).toBe(a.won);
        if (game.template === 'runner') {
          expect(Math.abs(b.seconds - a.seconds), at).toBeLessThanOrEqual(0.5);
          if (intent === 'player' && a.score > 0) {
            expect(b.score / a.score, at).toBeGreaterThanOrEqual(0.8);
            expect(b.score / a.score, at).toBeLessThanOrEqual(1.8);
          }
        } else if (game.template === 'tap-timing') {
          const notes = deck.beats?.reduce((n, beat) => n + beat.taps.length, 0) ?? 0;
          const holds = deck.beats?.reduce((n, beat) => n + beat.taps.filter((t) => t.hold).length, 0) ?? 0;
          expect(b.progress, at).toBe(intent === 'player' ? notes : 0);
          expect(a.progress, at).toBe(intent === 'player' ? notes + holds : 0);
          expect(b.seconds - a.seconds, at).toBeGreaterThanOrEqual(0);
          expect(b.seconds - a.seconds, at).toBeLessThanOrEqual(2.5 * b.stage);
        } else if (game.template === 'flick') {
          if (intent === 'idle') expect(Math.abs(b.seconds - a.seconds), at).toBeLessThanOrEqual(0.5);
        } else expect(b.progress, at).toBe(a.progress);
      }
    });
  }

  it('prints the table (for the README)', () => {
    if (process.env.SAP_PRINT_DIFF === '1') console.log(['| Game | Intent | v1 | v2 | Progress v1 / v2 |', '|---|---|---|---|---|', ...rows].join('\n'));
    expect(rows.length).toBeGreaterThan(0);
  });
});

describe('the converted catalog replays to the tick (converted-golden.json)', () => {
  const runs = (): GoldenRun[] =>
    games.flatMap((game) => {
      const deck = deckOf(game);
      const deckHash = hex(fnv(JSON.stringify(deck)));
      return (INTENTS[game.template] ?? []).map((intent) => {
        const run = playV2(deck, game.template, intent);
        const seed = deck.seed ?? 0;
        const result = replay(deck, { seed, ticks: run.ticks, log: run.log });
        const checkpoints = result.hashes.filter((_, i) => (i + 1) % EVERY === 0 || i === result.hashes.length - 1);
        return { key: `${game.id}:${intent}`, deck: deckHash, seed, ticks: run.ticks, log: run.log, checkpoints, score: result.score, won: result.won };
      });
    });

  if (process.env.SAP_WRITE_GOLDEN_CONVERTED === '1') {
    it('writes converted-golden.json', () => {
      const all = runs();
      writeFileSync(GOLDEN, `${JSON.stringify({ made: 'v2.0 step 13: the converter over the catalog', every: EVERY, runs: all })}\n`);
      expect(all.length).toBeGreaterThan(0);
    });
    return;
  }

  const golden = existsSync(GOLDEN) ? (JSON.parse(readFileSync(GOLDEN, 'utf8')) as { runs: GoldenRun[] }) : null;
  it('has its file, a run for every catalog game and intent', () => {
    expect(golden).not.toBeNull();
    expect(golden?.runs.length).toBe(games.reduce((n, g) => n + (INTENTS[g.template]?.length ?? 0), 0));
  });
  for (const game of games) {
    it(`${game.id} converts to the same deck and its runs replay the same`, () => {
      const deck = deckOf(game);
      for (const before of golden?.runs.filter((r) => r.key.startsWith(`${game.id}:`)) ?? []) {
        expect(hex(fnv(JSON.stringify(deck))), `${before.key} deck`).toBe(before.deck);
        const result = replay(deck, { seed: before.seed, ticks: before.ticks, log: before.log });
        const checkpoints = result.hashes.filter((_, i) => (i + 1) % EVERY === 0 || i === result.hashes.length - 1);
        expect(checkpoints, `${before.key} ticks`).toEqual(before.checkpoints);
        expect(result.score, `${before.key} score`).toBe(before.score);
        expect(result.won, `${before.key} won`).toBe(before.won);
      }
    });
  }
});
