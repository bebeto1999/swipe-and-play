import { DIAL_RANGES, DIAL_WORD_LEVELS, GRAVITY_WORDS, SPEED_WORDS, type Deck } from '@sap/deck';
import { describe, expect, it } from 'vitest';
import { DARKNESS_AMBIENT } from './light';
import { skyAtHour } from './render';
import { BOUNCE_LIFT, BOUNCE_UNIT, CHAOS_JITTER, GRAVITY, SPEED_PACE, ambientOfPct, bounceLiftOf, chaosOf, gravityOf, hourOf, paceOf } from './stickers';
import { body, deck, fixture, heroOf, run, started } from './test/decks';

// v2.0 step 29 (`xovyv8y`): a custom number beside a dial's word. The runtime reads it clamped to its cap, a word alone
// reads its table exactly (the goldens never move), and the deck's scale agrees with the runtime's tables.

const withDials = (d: Deck, dials: Record<string, unknown>): Deck => ({ ...d, dials: { ...(d.dials ?? {}), ...dials } as Deck['dials'] });

describe('the deck’s scale and the runtime’s tables agree', () => {
  it('a word’s level is its row as a multiple of normal (gravity, speed), of rubber (bounce) and of wild (chaos)', () => {
    for (const w of GRAVITY_WORDS) expect(DIAL_WORD_LEVELS.gravity[w]).toBeCloseTo(GRAVITY[w] / GRAVITY.normal, 1);
    for (const w of SPEED_WORDS) expect(DIAL_WORD_LEVELS.speed[w]).toBeCloseTo(SPEED_PACE[w] / SPEED_PACE.normal, 1);
    for (const w of ['none', 'some', 'bouncy', 'rubber'] as const) expect(DIAL_WORD_LEVELS.bounce[w]).toBeCloseTo(BOUNCE_LIFT[w] / BOUNCE_UNIT, 1);
    for (const w of ['calm', 'some', 'wild'] as const) expect(DIAL_WORD_LEVELS.chaos[w]).toBeCloseTo((CHAOS_JITTER[w] / CHAOS_JITTER.wild) * 100, 0);
    for (const w of ['none', 'dim', 'dark', 'black'] as const) expect(ambientOfPct(DIAL_WORD_LEVELS.darkness[w]!)).toBeCloseTo(DARKNESS_AMBIENT[w], 1);
  });
  it('a word alone reads its row exactly; a custom reads the scale, clamped', () => {
    const words = deck({ dials: { gravity: 'heavy', speed: 'chill', bounce: 'rubber', chaos: 'wild' } });
    expect(gravityOf(words, words.cards[0])).toBe(GRAVITY.heavy);
    expect(paceOf(words, words.cards[0])).toBe(SPEED_PACE.chill);
    expect(bounceLiftOf(words, words.cards[0])).toBe(BOUNCE_LIFT.rubber);
    expect(chaosOf(words, words.cards[0])).toBe(CHAOS_JITTER.wild);
    expect(hourOf(words, words.cards[0])).toBeNull();
    const own = withDials(deck(), { gravityX: 1.6, speedX: 2, bounceX: 1.5, chaosPct: 50, hour: 7 });
    expect(gravityOf(own, own.cards[0])).toBeCloseTo(GRAVITY.normal * 1.6);
    expect(paceOf(own, own.cards[0])).toBe(SPEED_PACE.normal * 2);
    expect(bounceLiftOf(own, own.cards[0])).toBeCloseTo(BOUNCE_LIFT.rubber);
    expect(chaosOf(own, own.cards[0])).toBeCloseTo(CHAOS_JITTER.wild / 2);
    expect(hourOf(own, own.cards[0])).toBe(7);
    const past = withDials(deck(), { gravityX: 40, speedX: 0, hour: 99 });
    expect(gravityOf(past, past.cards[0])).toBe(GRAVITY.normal * DIAL_RANGES.gravity.max);
    expect(paceOf(past, past.cards[0])).toBe(SPEED_PACE.normal * DIAL_RANGES.speed.min);
    expect(hourOf(past, past.cards[0])).toBe(23);
  });
});

describe('a custom value in play', () => {
  it('no gravity holds the hero in the air; a value past the cap plays exactly as the cap', () => {
    const still = started(withDials(deck(), { gravityX: 0 }));
    const y0 = heroOf(still).y;
    run(still, 60);
    expect(heroOf(still).y).toBeCloseTo(y0, 3);
    const capped = started(withDials(deck(), { gravityX: 3 }));
    const past = started(withDials(deck(), { gravityX: 99 }));
    run(capped, 90);
    run(past, 90);
    expect(past.hash()).toBe(capped.hash());
    expect(past.hash()).not.toBe(started(deck()).hash());
  });
  it('a custom speed drives a Run card’s hero that much further', () => {
    const base = fixture('run-hop');
    const normal = started(base);
    const twice = started(withDials(base, { speedX: 2 }));
    run(normal, 30);
    run(twice, 30);
    const vx = (sim: typeof normal) => Math.abs(sim.inspect().heroVX as number);
    expect(vx(normal)).toBe(SPEED_PACE.normal);
    expect(vx(twice)).toBe(SPEED_PACE.normal * 2);
    expect(twice.snapshot().camera.x).toBeGreaterThan(normal.snapshot().camera.x);
  });
  it('a custom darkness is the light pass’s floor until a darkness effect speaks; a custom hour blends the sky', () => {
    const dark = started(withDials(deck(), { darknessPct: 40, hour: 7 }));
    run(dark, 2);
    const snap = dark.snapshot();
    expect(snap.darkPct).toBe(40);
    expect(ambientOfPct(snap.darkPct!)).toBeCloseTo(0.6);
    expect(snap.darkness).toBe('dim');
    expect(snap.hour).toBe(7);
    expect(snap.sky).toBe('dawn');
    const words = started(deck());
    run(words, 2);
    expect(words.snapshot().darkPct).toBeNull();
    expect(words.snapshot().hour).toBeNull();
    // The hash carries the share only while it is in play (a deck of words hashes as before this step).
    expect(dark.hash()).not.toBe(words.hash());
  });
  it('the sky at an hour sits between its anchors and meets them on the hour', () => {
    expect(skyAtHour(12)).toEqual(skyAtHour(12.4));
    const dawn = skyAtHour(6);
    const day = skyAtHour(12);
    const nine = skyAtHour(9);
    const red = (hex: string) => parseInt(hex.slice(1, 3), 16);
    expect(red(nine.top)).toBeGreaterThan(Math.min(red(dawn.top), red(day.top)) - 1);
    expect(red(nine.top)).toBeLessThan(Math.max(red(dawn.top), red(day.top)) + 1);
    expect(nine.top).not.toBe(dawn.top);
    expect(nine.top).not.toBe(day.top);
    expect(skyAtHour(0)).toEqual(skyAtHour(24));
    expect(skyAtHour(23).top).not.toBe(skyAtHour(0).top);
  });
  it('a bounce of 1.5x lifts a body’s restitution as rubber does', () => {
    const rubber = started(deck({ dials: { bounce: 'rubber' } }));
    const own = started(withDials(deck(), { bounceX: 1.5 }));
    run(rubber, 120);
    run(own, 120);
    expect(body(own, 'hero')?.y).toBeCloseTo(body(rubber, 'hero')?.y ?? -1, 3);
  });
});
