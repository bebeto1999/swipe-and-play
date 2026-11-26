import { describe, expect, it } from 'vitest';
import { PATH_POINTS, PathSchema, thingSentence, validateDeckForPlay } from '@sap/deck';
import { STARTERS, deckFromStarter } from './starters';
import { BEAT_START_MS, groundOf, laneAt, lessonsFor, lineOf, pathFromDrag, pathIdFor, pathSeconds, stageScale, traceFromDrag, withBeat, withGround, withLine, withPath, worldMapOf, type Sample } from './teach';
import { tryEdit } from './tray';

// v2.0 step 14b: screen C as data. A dragged finger becomes a deck path of offsets in milliseconds (stage units, thinned,
// valid by the schema) worn as Walks a path; a sideways trace becomes the ground's outline where the finger drew it (the
// camera and the letterbox taken off by a thing the frame drew); taps become the Beat card's beat; a typed line is said
// by the hero as its card starts or by a thing the hero touches. Each keeps the deck playable.

const starter = (name: string) => deckFromStarter(STARTERS.find((s) => s.name === name)!, 's-test', 'a guest');
/** A finger dragged from (x0, y0) by (dx, dy) over `ms`, a sample every 16 ms. */
const drag = (x0: number, y0: number, dx: number, dy: number, ms: number): Sample[] => Array.from({ length: Math.floor(ms / 16) + 1 }, (_, i) => ({ t: 1000 + i * 16, x: x0 + (dx * i * 16) / ms, y: y0 + (dy * i * 16) / ms }));

describe('teach by doing', () => {
  it('offers what each thing can be taught', () => {
    const run = starter('run-hop');
    expect(lessonsFor(run, 'block')).toEqual(['path', 'ground', 'react', 'say']);
    expect(lessonsFor(starter('beat-tap'), 'drum')).toEqual(['path', 'ground', 'beat', 'react', 'say']);
    expect(groundOf(run, 'frog')?.id).toBe('ground');
    expect(groundOf(starter('arena-swarm'), 'frog')).toBeUndefined();
  });

  it('draws a path: offsets in stage units at whole milliseconds, thinned to the cap, worn as Walks a path', () => {
    expect(stageScale(412, 655)).toBeCloseTo(655 / 640);
    const scale = 2;
    const path = pathFromDrag('path-block', drag(100, 100, 200, -60, 1500), scale)!;
    expect(PathSchema.safeParse(path).success).toBe(true);
    expect(path.points[0]).toEqual({ t: 0, dx: 0, dy: 0 });
    expect(path.points.at(-1)!.dx).toBeGreaterThanOrEqual(99);
    expect(path.points.at(-1)!.dy).toBe(-30);
    expect(pathSeconds(path)).toBe(1);
    // A long slow drag keeps at most the cap; a finger that hardly moved taught nothing.
    expect(pathFromDrag('p', drag(0, 0, 300, 0, 30_000), 1)!.points.length).toBeLessThanOrEqual(PATH_POINTS.max);
    expect(pathFromDrag('p', drag(0, 0, 4, 0, 500), 1)).toBeNull();
    const deck = starter('run-hop');
    const block = deck.things.find((t) => t.id === 'block')!;
    const id = pathIdFor(deck, block, 'path');
    const edited = tryEdit(deck, (d) => withPath(d, 'block', { ...path, id }, 'near'));
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    const walked = edited.deck.things.find((t) => t.id === 'block')!;
    expect(walked.moves).toEqual({ does: 'patrols', path: 'path-block', play: 'near' });
    expect(thingSentence(walked, edited.deck)).toContain('when you come near');
    // Taught again, the same path id is kept and replaced.
    const again = withPath(edited.deck, 'block', { ...path, id: pathIdFor(edited.deck, walked, 'path') }, 'repeat');
    expect(again.paths?.filter((p) => p.id === 'path-block')).toHaveLength(1);
    expect(again.things.find((t) => t.id === 'block')?.moves).toEqual({ does: 'patrols', path: 'path-block' });
  });

  it('maps a finger on a framed, zoomed Aim card by two still things the frame drew (v2.0 step 14c)', () => {
    const deck = starter('aim-knock');
    const card = { ...deck.cards[0]!, camera: 'frame' as const };
    // The fork (60, 520) and the ground (0, 600) drawn 1.32 times the letterbox's scale, the view moved.
    const s = stageScale(412, 655) * 1.32;
    const at = (x: number, y: number) => ({ x: 30 + x * s, y: -200 + y * s });
    const parts = [
      { target: { kind: 'part', id: 'fork' }, box: { ...at(60, 520), w: 20, h: 20 } },
      { target: { kind: 'part', id: 'ground' }, box: { ...at(0, 600), w: 400, h: 20 } },
    ];
    const map = worldMapOf(deck, card, parts, { w: 412, h: 655 });
    const p = at(200, 580);
    expect(map(p.x, p.y).x).toBeCloseTo(200);
    expect(map(p.x, p.y).y).toBeCloseTo(580);
  });

  it('traces the ground where the finger drew it, the camera taken off by a thing the frame drew', () => {
    const deck = starter('run-hop');
    const card = deck.cards[0]!;
    // The frame drew the frog (placed at 80, 520) at (60, 532) on a 412 by 655 frame.
    const scale = stageScale(412, 655);
    const map = worldMapOf(deck, card, [{ target: { kind: 'part', id: 'frog' }, box: { x: 60, y: 532, w: 40, h: 40 } }], { w: 412, h: 655 });
    expect(map(60, 532)).toEqual({ x: 80, y: 520 });
    expect(map(60 + 100 * scale, 532).x).toBeCloseTo(180);
    const trace = traceFromDrag('ground-x', drag(20, 600, 360, -40, 900), map)!;
    expect(trace).not.toBeNull();
    const edited = tryEdit(deck, (d) => withGround(d, 'frog', trace));
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    const ground = edited.deck.things.find((t) => t.id === 'ground')!;
    expect(ground.body.outline).toBe('ground-ground');
    const placed = edited.deck.cards[0]!.put.filter((p) => p.of === 'ground');
    expect(placed[0]).toEqual({ of: 'ground', x: trace.at.x, y: trace.at.y });
    // The copies keep their spacing.
    expect(placed[1]!.x - placed[0]!.x).toBe(720);
    expect(thingSentence(ground, edited.deck)).toMatch(/ground|floor/i);
    // A deck with no ground gets one, placed where the line starts.
    const arena = starter('arena-swarm');
    const made = tryEdit(arena, (d) => withGround(d, 'frog', trace));
    expect(made.ok).toBe(true);
    if (made.ok) {
      expect(made.deck.things.at(-1)).toMatchObject({ id: 'ground', name: 'Ground', body: { is: 'still', outline: 'ground-ground' } });
      expect(made.deck.cards[0]!.put.at(-1)).toEqual({ of: 'ground', x: trace.at.x, y: trace.at.y });
    }
  });

  it('taps a beat onto the Beat card, a second in, snapped to the grid, lanes by where the finger landed', () => {
    const deck = starter('beat-tap');
    expect(laneAt(10, 300, 3)).toBe(0);
    expect(laneAt(299, 300, 3)).toBe(2);
    expect(laneAt(150, 300, 1)).toBe(0);
    const edited = tryEdit(deck, (d) => withBeat(d, [{ t: 2300 }, { t: 2810 }, { t: 3290, hold: 400 }, { t: 3800, lane: 1 }]) ?? d);
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    const beat = edited.deck.beats?.find((b) => b.id === 'intro')!;
    expect(beat.taps[0]!.t).toBe(BEAT_START_MS);
    expect(beat.taps.map((t) => t.t % 250)).toEqual([0, 0, 0, 0]);
    expect(beat.taps[2]!.hold).toBeGreaterThan(0);
    expect(withBeat(starter('run-hop'), [{ t: 10 }])).toBeNull();
    expect(withBeat(deck, [])).toBeNull();
  });

  it('says a line: the hero as its card starts, any other thing when the hero touches it', () => {
    const deck = starter('run-hop');
    const hero = tryEdit(deck, (d) => withLine(d, 'frog', ' Let’s go! '));
    expect(hero.ok).toBe(true);
    if (!hero.ok) return;
    expect(hero.deck.cards[0]!.moments).toContainEqual({ when: { on: 'start' }, then: { do: 'say', line: 'Let’s go!' } });
    expect(lineOf(hero.deck, 'frog')).toBe('Let’s go!');
    // Said again: replaced, not added.
    const twice = withLine(hero.deck, 'frog', 'Hop!');
    expect(twice.cards[0]!.moments?.filter((m) => m.then.do === 'say')).toHaveLength(1);
    const coin = tryEdit(deck, (d) => withLine(d, 'coin', 'Shiny!'));
    expect(coin.ok).toBe(true);
    if (coin.ok) {
      expect(coin.deck.things.find((t) => t.id === 'frog')?.touch).toContainEqual({ with: 'coin', then: { do: 'say', line: 'Shiny!' } });
      expect(lineOf(coin.deck, 'coin')).toBe('Shiny!');
      expect(validateDeckForPlay(coin.deck).ok).toBe(true);
    }
  });
});
