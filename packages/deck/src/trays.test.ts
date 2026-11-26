import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { INPUT_KINDS } from '@sap/shared';
import { describe, expect, it } from 'vitest';
import { cardHeroOf } from './deck';
import { MOVE_BODY_PAIRS, VERB_BODY_PAIRS, randomThingDeck } from './random';
import type { Deck, Thing } from './schema';
import {
  BESIDE_WORDS,
  CARD_VERBS,
  EFFECT_FEEL,
  HERO_CARDS,
  MOVE_BODIES,
  TRAY_STICKERS,
  TRAY_WORDS,
  VERB_BODIES,
  VERB_HOME,
  cardAs,
  pluralName,
  swapControl,
  thingSentence,
  thingStickers,
  type Feel,
} from './trays';
import { validateDeck } from './validate';
import { describeIssues } from './validation';
import { BODY_KINDS, CARD_KINDS, CONTROL_FITS, CONTROL_VERBS, EFFECT_KINDS, MOVE_KINDS, TRAYS } from './vocabulary';

const FIXTURES = fileURLToPath(new URL('../fixtures/', import.meta.url));
const load = (path: string): Deck => {
  const v = validateDeck(JSON.parse(readFileSync(`${FIXTURES}${path}`, 'utf8')));
  if (!v.ok) throw new Error(`${path}: ${describeIssues(v.issues)}`);
  return v.deck;
};
const hero = (deck: Deck): Thing => deck.things.find((t) => (t.control?.length ?? 0) > 0)!;
const issues = (deck: unknown) => {
  const v = validateDeck(deck);
  return v.ok ? [] : v.issues;
};
const LOOPS = ['puff-flyer', 'neon-rhythm-run', 'hilltop-buggy', 'owlet-sling', 'glow-snake-arena', 'glow-road'] as const;

/** A feel word a 13-year-old reads: a capital, one to four plain words, short, and never a number. */
function expectFeel(feel: Feel | undefined, where: string) {
  expect(feel, where).toBeDefined();
  if (!feel) return;
  expect(feel.label, where).toMatch(/^[A-Z][a-z]/);
  expect(feel.label.split(' ').length, where).toBeLessThanOrEqual(4);
  expect(feel.label.length, where).toBeLessThanOrEqual(18);
  expect(feel.label + feel.reads.replace(/\{\w+\}/g, ''), where).not.toMatch(/\d/);
  expect(feel.reads, where).toBe(feel.reads.trim());
  if (feel.reads) expect(feel.reads.charAt(0), where).toBe(feel.reads.charAt(0).toLowerCase());
}

describe('the six trays: closed lists, every word with its feel words', () => {
  it('every tray is a set of closed lists, each word of each with a pill and a reading, no number anywhere', () => {
    expect(Object.keys(TRAY_WORDS)).toEqual([...TRAYS]);
    for (const tray of TRAYS) {
      for (const part of TRAY_WORDS[tray]) {
        expect(Object.keys(part.feel).sort(), `${tray}.${part.part}`).toEqual(expect.arrayContaining([...part.words].sort()));
        for (const word of part.words) expectFeel(part.feel[word], `${tray}.${part.part}.${word}`);
      }
      for (const [sticker, feel] of Object.entries(TRAY_STICKERS[tray])) expectFeel(feel, `${tray} sticker ${sticker}`);
    }
    for (const part of BESIDE_WORDS) for (const word of part.words) expectFeel(part.feel[word], `${part.where} ${word}`);
    // Every effect (a touch's and a moment's: one list) has its pill and reading; a touch takes them all but `spawner`.
    for (const kind of EFFECT_KINDS) expectFeel(EFFECT_FEEL[kind], `effect ${kind}`);
    expect(TRAY_WORDS.touch.find((p) => p.part === 'then')?.words).toEqual(EFFECT_KINDS.filter((k) => k !== 'spawner'));
    // The Control tray is the input rule's list: four gestures, never a vertical one.
    expect(TRAY_WORDS.control.find((p) => p.part === 'on')?.words).toBe(INPUT_KINDS);
  });

  it('carries every word the five loops and Glow Road added, each with its feel words', () => {
    const find = (word: string, where: string) => {
      for (const tray of TRAYS) {
        for (const part of TRAY_WORDS[tray]) if (part.part === where && part.words.includes(word)) return part.feel[word];
        if (where === 'sticker' && TRAY_STICKERS[tray][word]) return TRAY_STICKERS[tray][word];
      }
      return BESIDE_WORDS.find((p) => p.part === where && p.words.includes(word))?.feel[word];
    };
    const added: Array<[string, string]> = [
      // 10a: the flyer and the rhythm runner.
      ['tap', 'begin'], ['top', 'face'], ['side', 'face'], ['air', 'spin'], ['wide', 'gap'], ['darkness', 'then'], ['progress', 'role'],
      // 10b: the hill driver and the slingshot.
      ['drive', 'does'], ['distance', 'role'], ['breaks', 'sticker'], ['follow', 'camera'],
      // 10c: the snake arena.
      ['slithers', 'is'], ['drops', 'sticker'], ['forages', 'does'], ['segment', 'sticker'], ['frame', 'camera'], ['hazy', 'backdrop'],
      // 19: Glow Road.
      ['shine', 'does'], ['hops', 'does'], ['battery', 'role'], ['gentle', 'drift'], ['quick', 'fade'], ['lit', 'sticker'], ['none', 'backdrop'],
    ];
    for (const [word, where] of added) expectFeel(find(word, where), `${where} ${word}`);
    // 10a's held jump is a fit, not a word: a hold can jump.
    expect(CONTROL_FITS.hold).toContain('jump');
  });
});

describe('what fits what', () => {
  it('every verb moves some body, every body takes some verb (any thing can shine), every move some body', () => {
    for (const verb of CONTROL_VERBS) expect(VERB_BODIES[verb].length, verb).toBeGreaterThan(0);
    for (const body of BODY_KINDS) expect(CONTROL_VERBS.some((v) => VERB_BODIES[v].includes(body)), body).toBe(true);
    for (const move of MOVE_KINDS) expect(MOVE_BODIES[move].length, move).toBeGreaterThan(0);
    expect(VERB_BODIES.shine).toEqual(BODY_KINDS);
    expect(VERB_BODIES.jump).not.toContain('still');
    expect(VERB_BODIES.flip).not.toContain('floats');
    expect(VERB_BODIES.steer).toContain('slithers');
    expect(MOVE_BODIES.hops).not.toContain('floats');
  });

  it('a card’s hero plays its verbs on Run, Arena and Aim cards; every verb has a home card: aim the Aim card, shoot the Arena, the rest the Run card', () => {
    expect(HERO_CARDS).toEqual(['run', 'arena', 'aim']);
    for (const kind of CARD_KINDS) if (!(HERO_CARDS as readonly string[]).includes(kind)) expect(CARD_VERBS[kind], kind).toBeNull();
    expect(CARD_VERBS.aim).toEqual(['aim', 'shoot']);
    expect(CARD_VERBS.run).not.toContain('aim');
    expect(VERB_HOME).toMatchObject({ aim: 'aim', shoot: 'arena', jump: 'run', shine: 'run', drive: 'run' });
    for (const verb of CONTROL_VERBS) expect(CARD_VERBS[VERB_HOME[verb]], verb).toContain(verb);
  });

  it('every fixture and loop already fits (no deck needed a change)', () => {
    for (const name of ['run-hop', 'arena-swarm', 'aim-knock', 'beat-tap', 'ask-jump', 'tell-fork', 'dress-frog', 'mixed-frog', 'glow-night']) expect(() => load(`${name}.json`), name).not.toThrow();
    for (const name of LOOPS) expect(() => load(`loops/${name}.json`), name).not.toThrow();
  });

  it('validateDeck refuses what does not fit, in the feel words', () => {
    const mixed = (): Deck => structuredClone(load('mixed-frog.json'));
    const frogOf = (deck: Deck) => deck.things[0]!;
    const still = mixed();
    frogOf(still).body = { is: 'still' };
    expect(issues(still)).toEqual([
      { path: 'things[0].control[0].does', message: '"Tap → Jump" needs a body that falls, floats, bounces, slides or rolls (this one stays put)' },
      { path: 'things[0].control[1].does', message: '"Hold → Float" needs a body that falls, bounces, slides or rolls (this one stays put)' },
    ]);
    const floats = mixed();
    frogOf(floats).body = { is: 'floats' };
    frogOf(floats).control = [{ on: 'tap', does: 'flip' }, { on: 'hold', does: 'float' }];
    expect(issues(floats).map((i) => i.message)).toEqual([
      '"Tap → Flip gravity" needs a body that falls, bounces, slides or rolls (this one floats)',
      '"Hold → Float" needs a body that falls, bounces, slides or rolls (this one floats)',
    ]);
    const block = mixed();
    block.things.find((t) => t.id === 'block')!.moves = { does: 'follows' };
    expect(issues(block)).toEqual([{ path: 'things[2].moves.does', message: '"Follows you" needs a body that falls, floats, bounces, slides or rolls (this one stays put)' }]);
    const hop = mixed();
    hop.things.find((t) => t.id === 'teacher')!.moves = { does: 'hops' };
    expect(issues(hop)[0]?.message).toBe('"Hops" needs a body that falls, bounces, slides or rolls (this one floats)');
    const spin = mixed();
    spin.things.find((t) => t.id === 'teacher')!.look.spin = 'air';
    expect(issues(spin)[0]?.message).toBe('"Flips in the air" needs a body that falls, bounces, slides or rolls (this one floats)');
    const ghost = mixed();
    ghost.things.find((t) => t.id === 'coin')!.body = { is: 'ghost', breaks: true };
    expect(issues(ghost)[0]).toMatchObject({ path: 'things[1].body.breaks', message: expect.stringContaining('"Breaks" needs a body that stays put, falls') });
    const traced = mixed();
    traced.things.find((t) => t.id === 'boss')!.body = { is: 'falls', outline: 'swoop' };
    expect(issues(traced)[0]?.message).toBe('"Traced ground" needs a body that stays put (this one falls)');
    // A mode is checked on what it swaps: a body the frog's Tap → Jump cannot move.
    const mode = mixed();
    frogOf(mode).modes = [{ id: 'stone', body: { is: 'still' } }];
    expect(issues(mode)[0]).toMatchObject({ path: 'things[0].modes[0].body.is', message: '"Tap → Jump" needs a body that falls, floats, bounces, slides or rolls (this one stays put)' });
  });

  it('a card’s hero needs a verb that plays there, and the message names the card the verb plays on', () => {
    const run = structuredClone(load('run-hop.json'));
    run.things[0]!.control = [{ on: 'hdrag', does: 'aim' }];
    expect(issues(run)).toEqual([
      { path: 'cards[0].kind', message: 'Frog is the hero of a Run card, but nothing it does plays there (that hero can jump, float, dash, duck, flap, steer, grab, flip gravity, drive or shine); "Drag sideways → Aim" plays on an Aim card' },
    ]);
    const aim = structuredClone(load('aim-knock.json'));
    aim.things[0]!.control = [{ on: 'tap', does: 'jump' }];
    expect(issues(aim)[0]?.message).toBe('Cannonball is the hero of an Aim card, but nothing it does plays there (that hero can aim or shoot); "Tap → Jump" plays on a Run card');
    // A card that reads the finger itself (Beat, Ask, Tell, Dress) asks nothing of a hero.
    expect(cardHeroOf(load('ask-jump.json'), load('ask-jump.json').cards[0]!)?.id).toBe('frog');
  });
});

describe('reading a thing (the canvas’s screen A, "Reads as")', () => {
  it('every loop’s hero reads in plain words, from the feel words only', () => {
    const read = (name: (typeof LOOPS)[number]) => {
      const deck = load(`loops/${name}.json`);
      return thingSentence(hero(deck), deck);
    };
    expect(read('puff-flyer')).toBe('Songbird is small, light, from the pack, falls. Tap to flap. Golden feathers give +1 and vanish, plank towers and island floors end the run. Carries feathers.');
    expect(read('neon-rhythm-run')).toBe('Cube is small, light, from the pack, falls, flips in the air. Tap or hold to jump. Spikes end the run, grid blocks end the run from the side. Carries progress.');
    expect(read('hilltop-buggy')).toBe('Buggy is big, from the pack, falls. Hold or tap to drive. Coins give +1 coins and vanish, fuel cans give +12 fuel and vanish. Carries distance, fuel and coins.');
    expect(read('owlet-sling')).toBe('Owlet is small, round, from the pack, falls. Drag sideways to aim. Carries score.');
    expect(read('glow-snake-arena')).toBe('Glow Snake is small, from the pack, slithers, breaks when hit hard, leaves glow berries behind. Drag sideways to steer, hold to dash. Glow berries give +1 and come back. Carries length.');
    expect(read('glow-road')).toBe('Night Moth is small, light, from the pack, falls, hops on its own. Hold, drag sideways or tap to shine. Road stones hold you up while lit, fireflies give +15 light and vanish. Carries metres and light.');
  });

  it('the canvas’s own frog reads as the canvas says, and the Run fixture’s frog and its cast read too', () => {
    const deck = load('run-hop.json');
    const frog: Thing = {
      id: 'frog',
      name: 'Frog',
      look: { art: 'photos/0f3c2b1a-5d6e-4f70-8a9b-0c1d2e3f4a5b/' + 'ab12cd34'.repeat(8) + '.png' },
      body: { is: 'bounces' },
      moves: { does: 'with-you' },
      control: [{ on: 'tap', does: 'jump' }, { on: 'hold', does: 'float' }],
      touch: [{ with: 'coin', then: { do: 'count', count: 'coins', by: 1 } }, { with: 'block', then: { do: 'ouch' } }],
    };
    expect(thingSentence(frog, deck)).toBe('Frog is made by you, bounces, stays with you. Tap to jump, hold to float. Coins give +1, blocks hurt.');
    expect(thingSentence(hero(deck), deck)).toBe('Frog is from the pack, falls. Tap to jump, hold to float. Coins give +1 and vanish, blocks hurt. Carries coins and lives.');
    expect(deck.things.slice(1).map((t) => thingSentence(t, deck))).toEqual(['Coin is small, from the pack, lets things pass.', 'Block is from the pack, stays put.', 'Ground is huge, from the pack, stays put.']);
    // Without the deck, ids stand in for names.
    expect(thingSentence(hero(deck))).toContain('Coins give +1 and vanish');
    expect(thingStickers(hero(deck), deck)).toEqual({
      look: ['From the pack', 'Medium'],
      body: ['Falls'],
      moves: [],
      control: ['Tap → Jump', 'Hold → Float'],
      touch: ['Coin → +1', 'Block → Ouch'],
      counts: ['Coins', 'Lives: 3'],
    });
    expect(['Glow Berry', 'Fuel can', 'Box', 'UFO', 'Night Moth'].map(pluralName)).toEqual(['glow berries', 'fuel cans', 'boxes', 'UFOs', 'night moths']);
  });

  it('reads every drawn thing without a throw, in sentences that end with a full stop and carry no id', () => {
    for (let seed = 0; seed < 120; seed += 1) {
      const deck = randomThingDeck(seed);
      for (const t of deck.things) {
        const s = thingSentence(t, deck);
        expect(s, `seed ${seed} ${t.id}`).toMatch(new RegExp(`^${t.name} is [^.]+\\.( [A-Z][^]*\\.)?$`));
        expect(s, `seed ${seed} ${t.id}`).not.toMatch(/thing-\d|undefined|\{/);
      }
    }
  });
});

describe('the Control swap: a runner becomes a slingshot without a new template', () => {
  const runner = load('swap/frog-runner.json');
  const sling = load('swap/frog-sling.json');

  it('the pair is the Run fixture and the swap of its frog’s Tap → Jump for Drag sideways → Aim', () => {
    expect({ ...runner, id: 'fixture-run-hop' }).toEqual(load('run-hop.json'));
    const swapped = swapControl(runner, 'frog', 'tap', { on: 'hdrag', does: 'aim' });
    expect({ ...swapped, id: sling.id }).toEqual(sling);
    expect(validateDeck(swapped).ok).toBe(true);
    // Only the frog's Control and the card's kind changed: every other thing, count, dial and the card's own words are the runner's.
    expect(swapped.things.slice(1)).toEqual(runner.things.slice(1));
    expect(swapped.things[0]).toEqual({ ...runner.things[0], control: [{ on: 'hdrag', does: 'aim' }, { on: 'hold', does: 'float' }] });
    const [before] = runner.cards;
    const [after] = swapped.cards;
    expect(after).toEqual({ id: 'run', kind: 'aim', name: 'The meadow', put: before?.put, moments: before?.moments, goal: before?.goal, shots: 3 });
    expect(thingSentence(swapped.things[0]!, swapped)).toBe('Frog is from the pack, falls. Drag sideways to aim, hold to float. Coins give +1 and vanish, blocks hurt. Carries coins and lives.');
    // The runner itself is untouched (a copy is swapped).
    expect(runner.cards[0]?.kind).toBe('run');
  });

  it('the card follows the verb by rule, and only then', () => {
    // Back: Drag sideways → Aim swapped for Tap → Jump makes the Aim card a Run card (its scroll and screens start on their defaults).
    const back = swapControl(sling, 'frog', 'hdrag', { on: 'tap', does: 'jump' });
    expect(back.cards[0]).toMatchObject({ kind: 'run' });
    expect(back.cards[0]).not.toHaveProperty('shots');
    expect(validateDeck(back).ok).toBe(true);
    // A swap to a verb the card plays keeps the card: Hold → Float for Hold → Dash.
    expect(swapControl(runner, 'frog', 'hold', { on: 'hold', does: 'dash' }).cards[0]?.kind).toBe('run');
    // Shoot is at home on an Arena card.
    expect(swapControl(runner, 'frog', 'tap', { on: 'tap', does: 'shoot' }).cards[0]?.kind).toBe('arena');
    // A new gesture (none worn there) adds a control and never moves a card; one control per gesture.
    const added = swapControl(runner, 'frog', 'hdrag', { on: 'hdrag', does: 'aim' });
    expect(added.cards[0]?.kind).toBe('run');
    expect(added.things[0]?.control).toEqual([{ on: 'tap', does: 'jump' }, { on: 'hold', does: 'float' }, { on: 'hdrag', does: 'aim' }]);
    expect(swapControl(runner, 'frog', 'tap', { on: 'hold', does: 'dash' }).things[0]?.control).toEqual([{ on: 'hold', does: 'dash' }]);
    // A thing that is no card's hero moves no card; an unknown thing is an error.
    const coin = swapControl(runner, 'coin', 'tap', { on: 'tap', does: 'shine' });
    expect(coin.cards).toEqual(runner.cards);
    expect(() => swapControl(runner, 'dragon', 'tap', { on: 'tap', does: 'jump' })).toThrow(/dragon/);
    // A kind change keeps what every card shares and drops the old kind's own words.
    expect(cardAs({ id: 'a', kind: 'aim', shots: 2, power: 'mighty', camera: 'frame', put: [], backdrop: 'hazy' }, 'arena')).toEqual({ id: 'a', kind: 'arena', put: [], backdrop: 'hazy' });
  });
});

describe('the trays’ harness (`randomThingDeck`): every word comes up', () => {
  it('over the seeds every word of every tray and every sticker is drawn, every deck validates, and the schedule is pairwise', () => {
    const SEEDS = VERB_BODY_PAIRS.length * 3;
    const seen = new Map<string, Set<string>>();
    const saw = (key: string, word: string | undefined) => {
      if (word === undefined) return;
      if (!seen.has(key)) seen.set(key, new Set());
      seen.get(key)?.add(word);
    };
    for (let seed = 0; seed < SEEDS; seed += 1) {
      const deck = randomThingDeck(seed);
      const v = validateDeck(deck);
      expect(v.ok, `seed ${seed}: ${v.ok ? '' : describeIssues(v.issues)}`).toBe(true);
      for (const t of deck.things) {
        if (t.id === 'ground') continue;
        const art = t.look.art.startsWith('pack:') ? 'pack' : t.look.art.startsWith('photos/') ? 'screened' : t.look.art.startsWith('photo:') ? 'local' : 'url';
        saw('look.art', art);
        saw('look.size', t.look.size);
        saw('look.spin', t.look.spin);
        saw('body.is', t.body.is);
        saw('body.weight', t.body.weight);
        saw('body.shape', t.body.shape);
        saw('moves.does', t.moves?.does);
        saw('moves.play', t.moves?.play);
        saw('moves.pace', t.moves?.pace);
        for (const c of t.control ?? []) {
          saw('control.on', c.on);
          saw('control.does', c.does);
        }
        for (const rule of t.touch ?? []) {
          saw('touch.then', rule.then.do);
          saw('touch.other', rule.other);
          saw('touch.face', rule.face);
          saw('sticker', 'with');
        }
        for (const id of t.counts ?? []) saw('counts.role', deck.counts?.find((c) => c.id === id)?.role);
        if (t.look.flip) saw('sticker', 'flip');
        if (t.look.segment) saw('sticker', 'segment');
        if (t.look.lit) saw('sticker', 'lit');
        if (t.body.breaks) saw('sticker', 'breaks');
        if (t.body.drops) saw('sticker', 'drops');
        if (t.body.outline) saw('sticker', 'outline');
        if (t.moves?.path) saw('sticker', 'path');
      }
    }
    for (const tray of TRAYS) {
      for (const part of TRAY_WORDS[tray]) expect([...(seen.get(`${tray}.${part.part}`) ?? [])].sort(), `${tray}.${part.part}`).toEqual([...part.words].sort());
      for (const sticker of Object.keys(TRAY_STICKERS[tray])) expect(seen.get('sticker')?.has(sticker), `${tray} sticker ${sticker}`).toBe(true);
    }
    // The pairs the trays allow, and the full product they would make (the reason the harness is pairwise, not exhaustive).
    expect(VERB_BODY_PAIRS.length).toBe(CONTROL_VERBS.reduce((n, v) => n + VERB_BODIES[v].length, 0));
    expect(MOVE_BODY_PAIRS.length).toBe(MOVE_KINDS.reduce((n, m) => n + MOVE_BODIES[m].length, 0));
    const products = BODY_KINDS.reduce((n, body) => {
      const moves = MOVE_KINDS.filter((m) => MOVE_BODIES[m].includes(body)).length;
      const controls = INPUT_KINDS.reduce((k, on) => k * (1 + CONTROL_FITS[on].filter((v) => VERB_BODIES[v].includes(body)).length), 1);
      return n + moves * controls;
    }, 0);
    expect(products).toBeGreaterThan(10_000);
  });
});
