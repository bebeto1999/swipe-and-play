import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { packSlotIds, validateAtlasManifest } from './atlas';
import { beatFromTaps } from './beats';
import { deckTexts } from './texts';
import { validateDeck } from './validate';
import { describeIssues } from './validation';

/**
 * The five proven loops (v2.0 step 10, `e2five0`): decks written by hand as JSON v2 (Studio, step 14, will open them),
 * beside the fixtures in `fixtures/loops/`, served in dev only at `/dev/decks/loops/<name>.json`, never in the catalog
 * until step 20. Part 10a: the one-tap flyer and the neon rhythm runner. Each validates with the names, wears a pack on
 * disk whose slots it names, and the runner's beat is its recording through `beatFromTaps`.
 */
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const LOOPS = `${ROOT}packages/deck/fixtures/loops/`;
const json = (file: string): unknown => JSON.parse(readFileSync(`${LOOPS}${file}`, 'utf8'));
const slotsOf = (pack: string) => {
  const v = validateAtlasManifest(readFileSync(`${ROOT}apps/web/public/packs/${pack}/pack.json`, 'utf8'));
  if (!v.ok) throw new Error(pack);
  return packSlotIds(v.deck);
};

describe('the five proven loops, part 10a', () => {
  for (const [file, pack, title] of [
    ['puff-flyer.json', 'puff-sky', 'Puff Flyer'],
    ['neon-rhythm-run.json', 'neon-pulse', 'Neon Rhythm Run'],
    // v2.0 step 10b: the hill driver and the slingshot wrecker.
    ['hilltop-buggy.json', 'buggy-hills', 'Hilltop Buggy'],
    ['owlet-sling.json', 'owlet-keep', 'Owlet Sling'],
    // v2.0 step 10c: the snake arena.
    ['glow-snake-arena.json', 'glow-coils', 'Glow Snake Arena'],
    // v2.0 step 19 (moved up after 10+): Glow Road, the lighting showcase.
    ['glow-road.json', 'night-road', 'Glow Road'],
  ] as const) {
    it(`${title} validates with the names and every pack slot it names is in ${pack}`, () => {
      const v = validateDeck(json(file), { packSlots: slotsOf(pack) });
      expect(v.ok, v.ok ? '' : describeIssues(v.issues)).toBe(true);
      if (!v.ok) return;
      expect(v.deck).toMatchObject({ title, pack, source: 'engine' });
      expect(v.deck.id).toBe(`loop-${file.replace(/\.json$/, '')}`);
      // Our names only: no word of the originals anywhere in the deck.
      expect(deckTexts(v.deck).join(' ')).not.toMatch(/flappy|geometry|dash|gears|robtop|hill climb|fingersoft|angry|rovio|pig|slither|\.io|kooapps|lowtech/i);
    });
  }

  it('the runner’s beat is its recording snapped to the loop’s eighths, keeping the thumb’s lag', () => {
    const recording = json('neon-rhythm-run.recording.json') as { grid: number; taps: Array<{ t: number; lane?: number; hold?: number }> };
    const deck = json('neon-rhythm-run.json') as { beats: Array<{ id: string; taps: unknown }> };
    expect(deck.beats[0]).toEqual(beatFromTaps('track', recording.taps, { grid: recording.grid }));
    // Every tap on the grid plus one lag; every hold whole eighths.
    const taps = deck.beats[0]?.taps as Array<{ t: number; hold?: number }>;
    const lag = (taps[0]?.t ?? 0) % recording.grid;
    for (const t of taps) {
      expect((t.t - lag) % recording.grid).toBe(0);
      if (t.hold) expect(t.hold % recording.grid).toBe(0);
    }
  });

  it('refuses the seams written wrong: a lane without a beat, a pair from the top, a gate without a gap or not a thing', () => {
    const base = json('puff-flyer.json') as { cards: Array<{ spawners: Array<Record<string, unknown>> }> };
    const withSpawner = (spawner: Record<string, unknown>) => ({ ...base, cards: [{ ...base.cards[0], spawners: [spawner] }] });
    const messages = (input: unknown) => {
      const v = validateDeck(input);
      return v.ok ? [] : v.issues.map((i) => i.message);
    };
    expect(messages(withSpawner({ id: 'p', thing: 'tower', from: 'right', rhythm: 'often', lane: 1, cap: 4 }))).toContain('a lane is a lane of a beat: this spawner has no beat');
    expect(messages(withSpawner({ id: 'p', thing: 'tower', from: 'top', rhythm: 'often', gap: 'normal', cap: 4 }))).toContain('a pair comes in from a side (right or left)');
    expect(messages(withSpawner({ id: 'p', thing: 'tower', from: 'right', rhythm: 'often', gate: 'feather', cap: 4 }))).toContain('a gate stands in a pair’s gap: this spawner has no gap');
    expect(messages(withSpawner({ id: 'p', thing: 'tower', from: 'right', rhythm: 'often', gap: 'normal', gate: 'kite', cap: 4 }))).toContain('no thing "kite" in this game');
    expect(messages({ ...base, cards: [{ ...base.cards[0], begin: 'later' }] }).join(' ')).toMatch(/now or tap/);
  });

  it('v2.0 step 10b: refuses the new seams written wrong: a break of no thing, a row for a thing twice, a camera word not on the list', () => {
    const buggy = json('hilltop-buggy.json') as { cards: Array<Record<string, unknown>> };
    const sling = json('owlet-sling.json') as { cards: Array<{ moments: unknown[] } & Record<string, unknown>> };
    const messages = (input: unknown) => {
      const v = validateDeck(input);
      return v.ok ? [] : v.issues.map((i) => i.message);
    };
    const garage = buggy.cards[0] as { more: Array<{ thing: string }> };
    expect(messages({ ...buggy, cards: [{ ...garage, more: [garage.more[0], { ...garage.more[1], thing: 'wheel' }] }, buggy.cards[1]] })).toContain('"wheel" has a row already: one row a thing');
    expect(messages({ ...buggy, cards: [garage, { ...buggy.cards[1], camera: 'chase' }] }).join(' ')).toMatch(/scroll or follow/);
    const gate = sling.cards[0]!;
    expect(messages({ ...sling, cards: [{ ...gate, moments: [{ when: { on: 'break', thing: 'troll' }, then: { do: 'win' } }] }] })).toContain('no thing "troll" in this game');
    // The rows' words and the confirm pill are the deck's names (the filter and the names check read them).
    expect(deckTexts(buggy)).toEqual(expect.arrayContaining(['Paint', 'Wheels', 'Hat', 'Drive!', 'Berry', 'Spokes', 'Crown']));
  });

  it('v2.0 step 10c: refuses the new seams written wrong: a drop of no thing or by a thing that never breaks, a segment on a non-snake, an arena bigger than a screen that does not follow, a frame off an Aim card', () => {
    const snake = json('glow-snake-arena.json') as { things: Array<Record<string, unknown> & { body: Record<string, unknown>; look: Record<string, unknown> }>; cards: Array<Record<string, unknown>> };
    const sling = json('owlet-sling.json') as { cards: Array<Record<string, unknown>> };
    const messages = (input: unknown) => {
      const v = validateDeck(input);
      return v.ok ? [] : v.issues.map((i) => i.message);
    };
    const [hero, ...rest] = snake.things;
    if (!hero) throw new Error('no hero');
    const withHero = (h: Record<string, unknown>) => ({ ...snake, things: [h, ...rest] });
    expect(messages(withHero({ ...hero, body: { ...hero.body, drops: 'apple' } }))).toContain('no thing "apple" in this game');
    expect(messages(withHero({ ...hero, body: { is: 'slithers', drops: 'berry' } }))).toContain('only a thing that breaks leaves something behind');
    expect(messages(withHero({ ...hero, body: { ...hero.body, drops: 'snake' } }))).toContain('a thing cannot leave a copy of itself');
    expect(messages(withHero({ ...hero, body: { is: 'falls' } }))).toContain('only a snake (a body that slithers) has segments to draw');
    const pit = snake.cards[0]!;
    expect(messages({ ...snake, cards: [{ ...pit, camera: 'scroll' }] })).toContain('an arena bigger than one screen needs `camera: follow`');
    expect(messages({ ...snake, cards: [{ ...pit, camera: 'frame' }] })).toContain('only an Aim card frames its play (`frame`)');
    expect(messages({ ...sling, cards: [{ ...sling.cards[0], camera: 'follow' }] })).toContain('an Aim card stays still or frames its play (`scroll` or `frame`)');
    expect(messages({ ...snake, cards: [{ ...pit, screens: 5 }] }).join(' ')).toMatch(/4/);
    // (v2.0 step 19 added `none`: the sky alone.)
    expect(messages({ ...sling, cards: [{ ...sling.cards[0], backdrop: 'foggy' }] }).join(' ')).toMatch(/clear, hazy or none/);
  });

  it('v2.0 step 19: Glow Road is daily and built from the primitives; refuses its seams written wrong: a drift without a height or from the top, a fade on a beam, a lit picture not in the pack', () => {
    const road = json('glow-road.json') as { daily: boolean; things: Array<Record<string, unknown> & { look: Record<string, unknown> }>; cards: Array<Record<string, unknown> & { spawners: Array<Record<string, unknown>>; lights: Array<Record<string, unknown>> }> };
    expect(road.daily).toBe(true);
    const messages = (input: unknown, packSlots?: readonly string[]) => {
      const v = validateDeck(input, packSlots ? { packSlots } : {});
      return v.ok ? [] : v.issues.map((i) => i.message);
    };
    const card = road.cards[0]!;
    const withSpawner = (spawner: Record<string, unknown>) => ({ ...road, cards: [{ ...card, spawners: [spawner] }] });
    expect(messages(withSpawner({ id: 'r', thing: 'stone', from: 'right', rhythm: 'nonstop', drift: 'gentle', cap: 9 }))).toContain('a drift starts at the spawner’s `at` height: this spawner has no `at`');
    expect(messages(withSpawner({ id: 'r', thing: 'stone', from: 'top', at: { x: 0, y: 100 }, rhythm: 'nonstop', drift: 'gentle', cap: 9 }))).toContain('a drift comes in from a side (right or left)');
    expect(messages(withSpawner({ id: 'r', thing: 'stone', from: 'right', at: { x: 0, y: 100 }, rhythm: 'nonstop', drift: 'wobbly', cap: 9 })).join(' ')).toMatch(/gentle or steep/);
    const lights = card.lights.map((l) => (l.kind === 'beam' ? { ...l, fade: 'quick' } : l));
    expect(messages({ ...road, cards: [{ ...card, lights }] })).toContain('only a light-up fades (a glow or a beam is on or off)');
    const stone = road.things.find((t) => t.id === 'stone')!;
    const things = road.things.map((t) => (t === stone ? { ...t, look: { ...t.look, lit: 'pack:tile-gold' } } : t));
    expect(messages({ ...road, things }, slotsOf('night-road'))).toContain('"tile-gold" is not a slot of the pack "night-road"');
    // The Control tray's new verb is the input rule's: a tap, a hold or a sideways drag shines; a tilt cannot.
    const moth = road.things.find((t) => t.id === 'moth')!;
    const tilted = road.things.map((t) => (t === moth ? { ...t, control: [{ on: 'tilt', does: 'shine' }] } : t));
    expect(messages({ ...road, things: tilted }).join(' ')).toMatch(/cannot shine/);
  });
});
