import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getManifest, randomGame, type Game, type RuleCard } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import type { AimCard, AskCard, BeatCard, Deck, RunCard, TellCard } from '../src/schema';
import { RUNTIME, levelClocks, type LevelClock } from './common';
import { convertGame } from './index';
import { apexOf, fitJumps, v1Track } from './runner';
import { v1Notes, windowWord } from './tapTiming';
import { V2_RISE, v1Rise, v1Table } from './flick';
import { dealQuiz, timerWord } from './quiz';

const CATALOG = join(__dirname, '../../../apps/web/public/catalog');
const game = (id: string) => JSON.parse(readFileSync(join(CATALOG, `${id}.json`), 'utf8')) as Game;
const deckOf = (g: Game): Deck => {
  const r = convertGame(g);
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.deck;
};
const notesOf = (g: Game) => {
  const r = convertGame(g);
  return r.notes.map((n) => n.key);
};
const input = (g: Game) => {
  const manifest = getManifest(g.template);
  if (!manifest) throw new Error(g.template);
  return { game: g, manifest };
};
const taps = (d: Deck, spawner: string) => {
  const card = d.cards[0] as RunCard;
  const s = card.spawners?.find((x) => x.id === spawner);
  return (d.beats?.find((b) => b.id === s?.beat)?.taps ?? []).filter((t) => (t.lane ?? 0) === (s?.lane ?? 0));
};

describe('the runner: one Run card on one clock, the v1 track laid by beats', () => {
  it('rebuilds the v1 track from the level’s pattern and seed, the same every time, in time order', () => {
    const g = game('dune-dash');
    const a = v1Track(input(g));
    expect(a).toEqual(v1Track(input(g)));
    expect(a.end).toBeCloseTo(20 + 30 / 1.2, 6);
    expect(a.pieces.length).toBeGreaterThan(20);
    expect(a.pieces.every((p, i) => i === 0 || p.t >= (a.pieces[i - 1]?.t ?? 0))).toBe(true);
    // A clear start: nothing in the first 1.8 s (the engine's opening stretch), coins and crates after.
    expect(a.pieces[0]?.t).toBeGreaterThan(1.8);
    expect(new Set(a.pieces.map((p) => p.kind))).toEqual(new Set(['crate', 'block', 'coin']));
  });

  it('lays each hazard on the beat it is jumped on: its middle comes the jump’s apex after its tap', () => {
    const g = game('dune-dash');
    const d = deckOf(g);
    const card = d.cards[0] as RunCard;
    expect(d.cards).toHaveLength(1);
    expect(card.goal).toEqual({ kind: 'survive', seconds: 45 });
    expect(d.dials).toMatchObject({ gravity: 'normal', speed: 'hectic' });
    const apex = apexOf('normal');
    const crates = v1Track(input(g)).pieces.filter((p) => p.kind === 'crate' && p.seconds * RUNTIME.pace.hectic < 60);
    const laid = taps(d, 'crate').filter((t) => t.t < 45_000);
    expect(laid.length).toBeGreaterThan(5);
    for (const t of laid) expect(crates.some((p) => Math.abs(p.t - (t.t / 1000 + apex)) < 0.06)).toBe(true);
    // Every beat ends on a mark past the card, so it never starts again on it.
    for (const b of d.beats ?? []) expect(b.taps[b.taps.length - 1]?.t).toBeGreaterThan(45_000);
  });

  it('a painted level’s pieces come at their seconds; a light hero is feather-weight', () => {
    const g = game('midnight-boardwalk');
    const track = v1Track(input(g));
    // The first painted piece: a crate 3 s in (its middle 15 px later at the level's pace).
    expect(track.pieces.find((p) => p.kind === 'crate')?.t).toBeCloseTo(3.04, 2);
    expect(deckOf(game('moon-hop')).things.find((t) => t.id === 'runner')?.body.weight).toBe('feather');
    expect(deckOf(g).things.find((t) => t.id === 'runner')?.body.weight).toBeUndefined();
  });

  it('moves a hazard too close for one v2 jump to where one jump clears it', () => {
    const apex = apexOf('normal');
    const crate = { t: 10, kind: 'crate' as const, seconds: 0.08, height: 0 };
    const gap = { t: 10.45, kind: 'gap' as const, seconds: 0.25, height: 0 };
    const fitted = fitJumps([crate, gap], apex);
    expect(fitted.moved).toBe(1);
    const moved = fitted.pieces[1]?.t ?? 0;
    expect(moved === 10 + 2 * apex + 0.05 || moved <= 10 + apex * 0.8).toBe(true);
    expect(fitJumps([crate, { ...gap, t: 12 }], apex).moved).toBe(0);
  });

  it('the variants: a duck is a hold and bars to duck, a shield one more life, rows of two, the double jump one jump (noted)', () => {
    const duck = deckOf(game('candy-limbo'));
    expect(duck.things.find((t) => t.id === 'runner')?.control).toEqual([{ on: 'tap', does: 'jump' }, { on: 'hold', does: 'duck' }]);
    expect(duck.things.some((t) => t.id === 'bar')).toBe(true);
    const lava = deckOf(game('lava-leap'));
    expect(lava.counts?.find((c) => c.id === 'lives')).toMatchObject({ start: 1, max: 2, show: false });
    expect(notesOf(game('lava-leap'))).toEqual(expect.arrayContaining(['runner.double-jump', 'runner.shield']));
    expect(notesOf(game('dusk-dino'))).toContain('runner.hills');
  });

  it('rule cards: a repeating time card unrolled, a coins card on a coins count, a level card at the level’s start, a boss on the track', () => {
    const base = game('dune-dash');
    const rules: RuleCard[] = [
      { when: 'time', value: 5, effect: 'sky', to: 'night', cooldown: 10 },
      { when: 'coins', value: 3, effect: 'speed', to: 'faster' },
      { when: 'level', value: 2, effect: 'sounds', to: 'buzz' },
      { when: 'time', value: 12, effect: 'boss' },
    ];
    const d = deckOf({ ...base, rules });
    const moments = (d.cards[0] as RunCard).moments ?? [];
    expect(moments.filter((m) => m.then.do === 'sky').map((m) => (m.when.on === 'time' ? m.when.seconds : -1))).toEqual([5, 15, 25, 35]);
    expect(moments).toContainEqual({ when: { on: 'count', count: 'coins', reaches: 3 }, then: { do: 'speed', to: 'faster' } });
    expect(moments).toContainEqual({ when: { on: 'time', seconds: 20 }, then: { do: 'music', to: 'driving' } });
    expect(d.counts?.find((c) => c.id === 'coins')).toMatchObject({ role: 'own', show: false });
    expect(taps(d, 'boss').some((t) => Math.abs(t.t / 1000 - (12 + 1.8 - apexOf('normal'))) < 0.01)).toBe(true);
    expect(moments.length).toBeLessThanOrEqual(12);
  });

  it('a long game splits into cards of at most 115 s (a beat’s room), the score and the lives travelling', () => {
    const manifest = getManifest('runner');
    if (!manifest) throw new Error('runner');
    const long = { ...randomGame(manifest, 4), length: 'medium' as const, levels: Array.from({ length: 8 }, (_, i) => ({ pattern: 'gaps', seed: 40 + i })) };
    const d = deckOf(long);
    expect(d.cards.length).toBeGreaterThan(1);
    expect(d.cards.length).toBeLessThanOrEqual(8);
    for (const c of d.cards) expect((c.goal as { seconds: number }).seconds).toBeLessThanOrEqual(115);
    expect((d.beats ?? []).length).toBeLessThanOrEqual(16);
  });
});

describe('tap-timing: a Beat card per level, the notes as the engine schedules them', () => {
  it('a steady level is a note every beat from the lead-in, a syncopated one rests, an accelerating one tightens', () => {
    const g = game('neon-metronome');
    const { notes, levels } = v1Notes(input(g));
    const first = notes.filter((n) => n.at < (levels[1]?.start ?? 0));
    expect(first[0]?.at).toBeCloseTo(1.2, 6);
    expect((first[1]?.at ?? 0) - (first[0]?.at ?? 0)).toBeCloseTo(0.6, 6);
    const second = notes.filter((n) => n.at >= (levels[1]?.start ?? 0) && n.at < (levels[2]?.start ?? 0));
    expect(second.length).toBeLessThan((levels[1]?.seconds ?? 0) / 0.6);
    const third = notes.filter((n) => n.at >= (levels[2]?.start ?? 0));
    const gap = (i: number) => (third[i + 1]?.at ?? 0) - (third[i]?.at ?? 0);
    expect(gap(third.length - 3)).toBeLessThan(gap(1));
  });

  it('the deck: a card per level, its beat the level’s notes, the window word, the lives travelling by “you miss 1”', () => {
    const g = game('tide-lanes');
    const d = deckOf(g);
    expect(d.cards).toHaveLength(3);
    const card = d.cards[0] as BeatCard;
    expect(card).toMatchObject({ kind: 'beat', lanes: 3, window: windowWord(150), misses: 10 });
    expect(card.moments?.[0]).toEqual({ when: { on: 'miss', times: 1 }, then: { do: 'count', count: 'lives', by: -1 }, every: true });
    expect(d.counts?.find((c) => c.role === 'lives')).toMatchObject({ start: 4, max: 4 });
    const beat = d.beats?.find((b) => b.id === card.beat);
    expect(beat?.taps.some((t) => t.hold)).toBe(true);
    expect(beat?.taps.some((t) => (t.lane ?? 0) === 2)).toBe(true);
    expect([windowWord(90), windowWord(200), windowWord(320)]).toEqual(['strict', 'normal', 'forgiving']);
  });

  it('a time card’s tempo change is in the notes (closer after it fires); a score card’s is left out and noted', () => {
    const g = game('disco-drops');
    const plain = v1Notes(input(g)).notes;
    const faster = v1Notes(input({ ...g, rules: [{ when: 'time', value: 10, effect: 'speed', to: 'faster' }] })).notes;
    const step = (ns: typeof plain) => (ns.find((n) => n.at > 15)?.at ?? 0) - (ns.filter((n) => n.at <= 15).pop()?.at ?? 0);
    expect(step(faster)).toBeLessThan(step(plain));
    expect(notesOf({ ...g, rules: [{ when: 'score', value: 50, effect: 'speed', to: 'faster' }] })).toContain('rules.speed-score');
  });
});

describe('flick: an Aim card per level, the table as the engine lays it', () => {
  it('lays the goals and walls of each pattern, shots = goals + 2, the heights fitted to the v2 pull', () => {
    const g = game('pinball-alley');
    const levels = convertGame(g).ok ? deckOf(g).cards : [];
    const level = levelClocks(input(g))[0] as LevelClock;
    const table = v1Table(input(g), level);
    expect(table.goals).toHaveLength(level.pattern === 'maze' ? 3 : level.pattern === 'corridor' ? 2 : 1);
    expect(table.shots).toBe(table.goals.length + 2);
    const first = levels[0] as AimCard;
    expect(first).toMatchObject({ kind: 'aim', shots: table.shots, power: 'mighty', goal: { kind: 'clear', thing: 'goal' }, limit: Math.round(level.seconds) });
    expect(first.put.filter((p) => p.of === 'wall').length).toBeGreaterThan(0);
    // The rises are scaled by the v2 shot's highest over v1's at the game's power.
    expect(V2_RISE / v1Rise(2.5)).toBeGreaterThan(1);
    // Every goal stays inside the screen and above the floor.
    for (const c of levels as AimCard[]) for (const p of c.put.filter((x) => x.of === 'goal')) expect(p.y).toBeGreaterThan(0);
  });

  it('moving goals swing on one path; the wind is left out and noted; more than 8 levels keep the Studio tier', () => {
    const d = deckOf(game('mesa-gusts'));
    expect(d.things.find((t) => t.id === 'goal')?.moves).toEqual({ does: 'patrols', path: 'swing', play: 'repeat' });
    expect(d.paths?.[0]?.id).toBe('swing');
    expect(notesOf(game('mesa-gusts'))).toContain('flick.wind');
    const g = game('backyard-hoops');
    const ten = deckOf({ ...g, length: 'medium', levels: Array.from({ length: 10 }, (_, i) => ({ pattern: 'open', seed: 10 + i })) });
    expect(ten.cards).toHaveLength(10);
    expect(ten.tier).toBe('studio');
  });
});

describe('quiz and story', () => {
  it('a quiz is one Ask card, every question played (pass 0), dealt as v1 deals them', () => {
    const g = game('snack-smarts');
    const d = deckOf(g);
    const card = d.cards[0] as AskCard;
    expect(card).toMatchObject({ kind: 'ask', style: 'tap', pass: 0, timer: timerWord(8), asker: 'host' });
    expect(card.questions).toEqual(dealQuiz(input(g)));
    // Shuffled: the same questions and answers, each right answer still the right one.
    const content = g.content?.kind === 'quiz' ? g.content.questions : [];
    for (const q of card.questions) {
      const source = content.find((c) => c.text === q.text);
      expect(q.answers[q.right]).toBe(source?.answers[source.correct]);
    }
    expect(d.counts?.find((c) => c.role === 'lives')).toMatchObject({ start: 3 });
    expect(deckOf(game('planet-pop-quiz')).counts?.some((c) => c.role === 'lives')).toBe(false);
  });

  it('a story is one Tell card: the same scenes as pages, the same choices, good endings good, the rest other', () => {
    const g = game('lighthouse-key');
    const card = deckOf(g).cards[0] as TellCard;
    const scenes = g.content?.kind === 'story' ? g.content.scenes : [];
    expect(card.pages.map((p) => p.id)).toEqual(scenes.map((s) => s.id));
    for (const page of card.pages) {
      const scene = scenes.find((s) => s.id === page.id);
      expect(page.text).toBe(scene?.text);
      if (scene?.ending) expect(page.ending).toBe(scene.ending === 'good' ? 'good' : 'other');
      else expect(page.choices).toEqual(scene?.choices);
    }
  });
});
