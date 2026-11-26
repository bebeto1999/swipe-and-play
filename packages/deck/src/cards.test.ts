import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CARD_KIND_FEEL,
  CARD_STICKERS,
  CARD_WORDS,
  DIAL_FEEL,
  DIAL_PARTS,
  GOAL_FEEL,
  MOMENT_PAIRS,
  RULE_CANVAS,
  RULE_THENS,
  RULE_WHENS,
  SPAWNER_STICKERS,
  SPAWNER_WORDS,
  TRIGGER_CARDS,
  TRIGGER_FEEL,
  addCard,
  addMoment,
  cardExits,
  cardHeading,
  cardRoom,
  cardSentence,
  deckReading,
  dialsReads,
  momentSentence,
  momentTimeline,
  moveCard,
  removeCard,
  removeMoment,
  rulesHeading,
  spawnerSentence,
  thenReads,
  thenStarter,
  travelOf,
  travelSentence,
  triggerLabel,
  triggerReads,
  whenStarter,
} from './cards';
import { CARD_KIND_PAIRS, LOSE_PAIRS, MISS_PAIRS, OTHER_PAIRS, cardKindsOf, randomCardDeck } from './random';
import type { Card, Deck, Moment } from './schema';
import type { Feel } from './trays';
import { validateDeck } from './validate';
import { describeIssues } from './validation';
import { CAPS, CARD_KINDS, DIAL_DEFAULTS, DIALS, DIAL_WORDS, EFFECT_KINDS, TRIGGER_KINDS } from './vocabulary';

const FIXTURES = fileURLToPath(new URL('../fixtures/', import.meta.url));
const load = (path: string): Deck => {
  const v = validateDeck(JSON.parse(readFileSync(`${FIXTURES}${path}`, 'utf8')));
  if (!v.ok) throw new Error(`${path}: ${describeIssues(v.issues)}`);
  return v.deck;
};
const issues = (deck: unknown) => {
  const v = validateDeck(deck);
  return v.ok ? [] : v.issues;
};
const ALL = [
  ...['run-hop', 'arena-swarm', 'aim-knock', 'beat-tap', 'ask-jump', 'tell-fork', 'dress-frog', 'mixed-frog', 'glow-night'],
  ...readdirSync(`${FIXTURES}loops`).filter((f) => f.endsWith('.json') && !f.includes('recording')).map((f) => `loops/${f.slice(0, -5)}`),
  'swap/frog-runner',
  'swap/frog-sling',
];

/** A feel word a 13-year-old reads (step 11's rule): a capital, one to four plain words, short, never a number. */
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

/** The canvas's screen 6 as a deck: a hero, a spring, a boss off the card, coins and a score. */
const SCREEN6: Deck = {
  v: 2,
  id: 'rule-cards',
  title: 'Rule cards',
  creator: 'test',
  tags: ['chill'],
  length: 'short',
  pack: 'test',
  counts: [
    { id: 'score', label: 'Score', start: 0, role: 'score' },
    { id: 'coins', label: 'Coins', start: 0, role: 'own' },
  ],
  things: [
    { id: 'hero', name: 'Hero', look: { art: 'pack:hero' }, body: { is: 'falls' }, control: [{ on: 'tap', does: 'jump' }] },
    { id: 'spring', name: 'Spring', look: { art: 'pack:prop-1' }, body: { is: 'still' } },
    { id: 'boss', name: 'Boss', look: { art: 'pack:enemy-1', size: 'huge' }, body: { is: 'falls' } },
  ],
  cards: [
    { id: 'run', kind: 'run', put: [{ of: 'hero', x: 80, y: 500 }, { of: 'spring', x: 300, y: 560 }, { of: 'spring', x: 600, y: 560 }] },
    { id: 'quiz', kind: 'ask', name: 'The quiz', put: [], questions: [{ text: 'Two and two?', answers: ['Four', 'Five'], right: 0 }] },
  ],
};

describe('the feel words of cards, moments, goals, dials and spawners', () => {
  it('every card word, trigger, goal, dial word and spawner word has a pill and a reading, never a number', () => {
    for (const kind of CARD_KINDS) expectFeel(CARD_KIND_FEEL[kind], `card ${kind}`);
    for (const part of CARD_WORDS) {
      expect(Object.keys(part.feel).sort(), part.part).toEqual([...part.words].sort());
      for (const word of part.words) expectFeel(part.feel[word], `card.${part.part}.${word}`);
      for (const kind of part.kinds) expect(CARD_KINDS, part.part).toContain(kind);
    }
    for (const [name, sticker] of Object.entries(CARD_STICKERS)) expectFeel(sticker.feel, `card sticker ${name}`);
    for (const kind of TRIGGER_KINDS) expectFeel(TRIGGER_FEEL[kind], `trigger ${kind}`);
    for (const goal of Object.keys(GOAL_FEEL) as Array<keyof typeof GOAL_FEEL>) expectFeel(GOAL_FEEL[goal], `goal ${goal}`);
    expect(DIAL_PARTS.map((p) => p.dial)).toEqual([...DIALS]);
    for (const dial of DIALS) {
      expect(Object.keys(DIAL_FEEL[dial]).sort(), dial).toEqual([...DIAL_WORDS[dial]].sort());
      for (const word of DIAL_WORDS[dial]) expectFeel(DIAL_FEEL[dial][word], `dial ${dial}.${word}`);
      // A default reads nothing (a deck that says nothing reads nothing): Lite's "Normal" sits in the middle.
      expect(DIAL_FEEL[dial][DIAL_DEFAULTS[dial]]?.reads, dial).toBe('');
    }
    expect(Object.values(DIAL_FEEL.speed).map((f) => f.label)).toEqual(['Chill', 'Normal', 'Hectic']);
    for (const part of SPAWNER_WORDS) for (const word of part.words) expectFeel(part.feel[word], `spawner.${part.part}.${word}`);
    for (const [name, sticker] of Object.entries(SPAWNER_STICKERS)) expectFeel(sticker, `spawner sticker ${name}`);
    // The card words the box names, each a list or a sticker.
    const named = [...CARD_WORDS.map((p) => p.part), ...Object.keys(CARD_STICKERS)];
    for (const word of ['scroll', 'screens', 'edges', 'power', 'shots', 'window', 'misses', 'timer', 'style', 'pass', 'begin', 'retry', 'camera', 'backdrop']) expect(named, word).toContain(word);
    expect(dialsReads({ gravity: 'floaty', speed: 'hectic', timeOfDay: 'night', chaos: 'calm' })).toEqual(['floaty', 'hectic', 'at night']);
  });
});

describe('rule cards: when this, then that (the canvas’s screen 6)', () => {
  const [run, quiz] = SCREEN6.cards as [Card, Card];

  it('the fixed list is every trigger and every effect, in the canvas’s order first', () => {
    expect([...RULE_WHENS].sort()).toEqual([...TRIGGER_KINDS].sort());
    expect([...RULE_THENS].sort()).toEqual([...EFFECT_KINDS].sort());
    expect(RULE_WHENS.slice(0, 5)).toEqual(RULE_CANVAS.when.map((w) => w.on));
    expect(RULE_THENS.slice(0, 6)).toEqual(RULE_CANVAS.then.map((t) => t.do));
    // A miss only on the cards a player can miss on; every other trigger anywhere.
    expect(TRIGGER_CARDS.miss).toEqual(['beat', 'ask']);
    for (const t of TRIGGER_KINDS) if (t !== 'miss') expect(TRIGGER_CARDS[t]).toEqual(CARD_KINDS);
    // A floor or a lift only on a touch: every other pair fits.
    expect(MOMENT_PAIRS).toHaveLength(TRIGGER_KINDS.length * EFFECT_KINDS.length - 2 * (TRIGGER_KINDS.length - 1));
  });

  it('reads the canvas’s chips as the canvas writes them, and their rule cards as sentences', () => {
    expect(RULE_CANVAS.when.map((w) => triggerLabel(w, SCREEN6, run))).toEqual(['time reaches 30 s', 'coins reach 10', 'you miss 3', 'score beats your best', 'hero touches a spring']);
    expect(RULE_CANVAS.then.map((t) => thenReads(t, SCREEN6, run))).toEqual(['night falls', 'everything gets faster', 'slow motion for 3 s', 'a boss appears', 'spooky music plays', 'you win this card']);
    const say = (when: Moment['when'], then: Moment['then'], card: Card = run) => momentSentence({ when, then }, SCREEN6, card);
    expect(say({ on: 'time', seconds: 30 }, { do: 'sky', to: 'night' })).toBe('At 30 s, night falls.');
    expect(say({ on: 'count', count: 'coins', reaches: 10 }, { do: 'go', card: 'quiz' })).toBe('When coins reach 10, go to the quiz.');
    expect(say({ on: 'time', seconds: 20 }, { do: 'speed', to: 'faster' })).toBe('At 20 s, everything gets faster.');
    expect(say({ on: 'touch', a: 'hero', b: 'spring' }, { do: 'bounce' })).toBe('When the hero touches a spring, the hero bounces.');
    expect(say({ on: 'miss', times: 3 }, { do: 'lose' }, quiz)).toBe('When you miss 3, you lose.');
    expect(say({ on: 'best', count: 'score' }, { do: 'win' }, quiz)).toBe('When your score beats your best, you win.');
    expect(momentSentence({ when: { on: 'touch', a: 'hero', b: 'spring' }, then: { do: 'count', count: 'coins', by: -2 }, every: true }, SCREEN6, run)).toBe('When the hero touches a spring, coins go down by 2, every time.');
    expect(triggerReads({ on: 'miss', times: 1 })).toBe('when you miss once');
    // Without the deck, ids stand in for names; nothing throws.
    expect(momentSentence({ when: { on: 'break', thing: 'crate' }, then: { do: 'spawn', thing: 'gem', count: 3 } })).toBe('When a crate breaks, 3 gems appear.');
  });

  it('a card offers the fixed list filled from its deck, and every rule card it offers sticks on and validates', () => {
    expect(whenStarter('time', SCREEN6, run)).toEqual({ on: 'time', seconds: 30 });
    expect(whenStarter('count', SCREEN6, run)).toEqual({ on: 'count', count: 'coins', reaches: 10 });
    expect(whenStarter('miss', SCREEN6, run)).toBeNull();
    expect(whenStarter('miss', SCREEN6, quiz)).toEqual({ on: 'miss', times: 1 });
    expect(whenStarter('touch', SCREEN6, run)).toEqual({ on: 'touch', a: 'hero', b: 'spring' });
    expect(thenStarter('spawn', SCREEN6, run)).toEqual({ do: 'spawn', thing: 'boss' });
    expect(thenStarter('go', SCREEN6, run)).toEqual({ do: 'go', card: 'quiz' });
    expect(thenStarter('solid', SCREEN6, run, { on: 'time', seconds: 30 })).toBeNull();
    let stuck = 0;
    for (const name of ALL) {
      const deck = load(`${name}.json`);
      for (const card of deck.cards) {
        if ((card.moments?.length ?? 0) >= CAPS.free.moments) continue;
        for (const w of RULE_WHENS) {
          const when = whenStarter(w, deck, card);
          if (!when) continue;
          for (const t of RULE_THENS) {
            const then = thenStarter(t, deck, card, when);
            if (!then) continue;
            const edit = addMoment(deck, card.id, { when, then });
            expect(edit.ok, `${name} ${card.id} ${w} → ${t}`).toBe(true);
            if (!edit.ok) continue;
            const v = validateDeck(edit.deck);
            expect(v.ok, `${name} ${card.id} ${w} → ${t}: ${v.ok ? '' : describeIssues(v.issues)}`).toBe(true);
            stuck += 1;
          }
        }
      }
    }
    expect(stuck).toBeGreaterThan(1000);
  });

  it('validateDeck refuses the rule cards that can never work, in the feel words', () => {
    const misses = structuredClone(SCREEN6);
    misses.cards[0]!.moments = [{ when: { on: 'miss', times: 3 }, then: { do: 'lose' } }];
    expect(issues(misses)).toEqual([{ path: 'cards[0].moments[0].when.on', message: '"You miss" plays on a Beat or an Ask card (this rule card is on a Run card)' }]);
    const tooMany = structuredClone(SCREEN6);
    tooMany.cards[1]!.moments = [{ when: { on: 'miss', times: 3 }, then: { do: 'lose' } }];
    expect(issues(tooMany)).toEqual([{ path: 'cards[1].moments[0].when.times', message: '"you miss 3" never comes: this Ask card asks 1 question' }]);
    const beat = load('beat-tap.json');
    beat.cards[0]!.moments = [{ when: { on: 'miss', times: 9 }, then: { do: 'lose' } }];
    expect(issues(beat)[0]?.message).toBe(`"you miss 9" never comes: this Beat card is lost at ${beat.cards[0]!.kind === 'beat' ? (beat.cards[0]!.misses ?? 3) : 3} misses`);
    const solid = structuredClone(SCREEN6);
    solid.cards[0]!.moments = [{ when: { on: 'time', seconds: 20 }, then: { do: 'solid' } }, { when: { on: 'touch', a: 'hero', b: 'spring' }, then: { do: 'carry' } }];
    expect(issues(solid)).toEqual([{ path: 'cards[0].moments[0].then.do', message: '"Solid" acts on what a touch meets, so it needs a "Touches" rule card (this one comes at 20 s)' }]);
    // Every fixture and loop already fits.
    for (const name of ALL) expect(() => load(`${name}.json`), name).not.toThrow();
  });

  it('a card’s timeline: the start, then by time, then the rule cards that wait; the cap in the heading', () => {
    const card = load('mixed-frog.json').cards[2] as Card;
    expect(momentTimeline(card).map((e) => [e.index, e.at])).toEqual([[0, 0], [1, null], [2, null], [3, null]]);
    const run = load('mixed-frog.json').cards[0] as Card;
    expect(momentTimeline({ moments: [run.moments![1]!, { when: { on: 'time', seconds: 3 }, then: { do: 'win' } }, { when: { on: 'start' }, then: { do: 'win' } }] }).map((e) => e.index)).toEqual([2, 1, 0]);
    expect(rulesHeading(run)).toBe('Rules · 3 of 12 cards');
    expect(rulesHeading(run, 'studio')).toBe('Rules · 3 of 12 cards');
  });
});

describe('a game is a deck of cards (the canvas’s screens D and F)', () => {
  const mixed = load('mixed-frog.json');

  it('reads the mixed deck as the canvas draws it: the row, each card’s heading, how it moves on, what travels', () => {
    const reading = deckReading(mixed);
    expect(reading.row).toBe('Run → Ask → Arena → Tell');
    expect(reading.cards.map((c) => c.heading)).toEqual(['Card 1 of 4 · Run', 'Card 2 of 4 · Ask', 'Card 3 of 4 · Arena', 'Card 4 of 4 · Tell']);
    // The rule that jumps between cards (screen D's "coins reach 10 →", "3 right →", then the playground's clock).
    expect(reading.cards.map((c) => c.exits[0])).toEqual([
      { when: 'homework eaten reaches 10', to: 'ask' },
      { when: 'right answers reach 3', to: 'arena' },
      { when: 'survive 30 s', to: 'tell' },
      { when: 'a good ending', to: null },
    ]);
    expect(reading.cards[1]?.exits[1]).toEqual({ when: '3 right', to: 'arena' });
    expect(reading.travel).toBe('Your frog, your homework eaten, your lives and your rules travel with you from card to card.');
    expect(reading.cards[0]?.sentence).toBe(
      'The way to school: the world scrolls, you keep up. 8 screens long. With the frog, grounds, blocks, coins, the bird and the teacher. Win it: reach the teacher. ' +
        'At 15 s, everything gets faster. When homework eaten reaches 10, go to the test. When lives reach 0, you lose. Then the test.',
    );
    // Screen F: the quiz you jump.
    expect(reading.cards[1]?.sentence).toBe(
      'The test: a question, answers you can touch. 5 questions, answers you jump onto, a calm clock, 3 right to pass, asked by the frog. With the frog and the lily pad. ' +
        'When right answers reach 3, go to the playground. When lives reach 0, you lose. Then the playground.',
    );
    expect(reading.cards[2]?.sentence).toContain('Birds come in from the right often, at most 6 at once. At dusk, a bit wild. Win it: survive 30 s. At the start, “Detention for everyone who is late!” pops up. When the frog touches the headmaster, lives go down by 1, every time.');
    expect(cardHeading(mixed.cards[3] as Card, mixed)).toBe('Card 4 of 4 · Tell');
  });

  it('every fixture, loop and harness deck reads without a throw, every sentence ending in a full stop, no id or slot left', () => {
    const decks = [...ALL.map((n) => load(`${n}.json`)), ...Array.from({ length: 64 }, (_, s) => randomCardDeck(s))];
    for (const deck of decks) {
      const reading = deckReading(deck);
      for (const c of reading.cards) {
        expect(c.sentence, `${deck.id} ${c.id}`).toMatch(/^[A-Z“][^]*\.$/);
        expect(c.sentence, `${deck.id} ${c.id}`).not.toMatch(/undefined|\{|\}|card-\d|NaN/);
        for (const e of c.exits) expect(e.when, `${deck.id} ${c.id}`).not.toMatch(/undefined|\{/);
      }
      for (const card of deck.cards) for (const s of card.spawners ?? []) expect(spawnerSentence(s, deck)).toMatch(/^[A-Z][^]*\.$/);
    }
    // The loops read as their games: the snake arena's loss, the slingshot's keeps, the buggy's garage.
    const buggy = load('loops/hilltop-buggy.json');
    expect(cardExits(buggy.cards[0] as Card, buggy)).toEqual([{ when: '“Drive!” tapped', to: 'drive' }]);
    expect(travelSentence(buggy)).toBe('Your buggy, your distance, your fuel, your coins and your rules travel with you from card to card.');
    const sling = load('loops/owlet-sling.json');
    expect(cardExits(sling.cards[0] as Card, sling)).toEqual([{ when: 'all goblins down', to: 'swing' }]);
    expect(cardSentence(sling.cards[0] as Card, sling)).toContain('3 shots, a mighty pull, framed close.');
    expect(spawnerSentence(load('loops/glow-road.json').cards[0]!.spawners![0]!, load('loops/glow-road.json'))).toBe('Road stones come in from the right non-stop, drifting gently, at most 24 at once.');
  });

  it('things and counts travel: the cards a thing is placed on, the one count store with its resets, a Dress pick worn on', () => {
    const t = travelOf(mixed);
    expect(t.things[0]).toBe('frog');
    expect(t.things).toEqual(['frog', 'ground']);
    expect(t.counts).toEqual(['homework', 'lives', 'right']);
    expect(t.resets).toEqual({});
    expect(t.rules).toBe(true);
    const dress = load('dress-frog.json');
    expect(travelOf(dress)).toMatchObject({ things: ['frog'], dressed: ['frog'] });
    expect(travelSentence(dress)).toBe('Your frog travels with you from card to card.');
    expect(travelSentence(load('run-hop.json'))).toBe('');
    const reset = structuredClone(mixed);
    reset.cards[2]!.reset = ['lives'];
    expect(travelOf(reset).resets).toEqual({ arena: ['lives'] });
    expect(cardSentence(reset.cards[2] as Card, reset)).toContain('Lives start afresh.');
  });
});

describe('the deck’s edits under its caps', () => {
  const mixed = load('mixed-frog.json');
  const blank = (id: string): Card => ({ id, kind: 'arena', put: [{ of: 'frog', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }] });

  it('up to eight cards (fifty in the Studio tier), any order; a card taken out leaves nothing pointing at it', () => {
    let deck = mixed;
    for (let i = 0; i < 4; i += 1) {
      const edit = addCard(deck, blank(`more-${i}`));
      expect(edit.ok).toBe(true);
      if (edit.ok) deck = edit.deck;
    }
    expect(cardRoom(deck)).toEqual({ have: 8, max: 8, full: true, words: '8 of 8 cards' });
    expect(validateDeck(deck).ok).toBe(true);
    expect(addCard(deck, blank('ninth'))).toEqual({ ok: false, message: 'the game is full: at most 8 cards in a game (the Studio tier allows 50)' });
    expect(addCard({ ...deck, tier: 'studio' }, blank('ninth')).ok).toBe(true);
    expect(addCard(mixed, blank('run'))).toEqual({ ok: false, message: 'a second card "run": ids are unique' });
    // Out: the Ask card. The Run card's rule card that switched to it goes, and the deck still validates.
    const out = removeCard(mixed, 'ask');
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.deck.cards.map((c) => c.id)).toEqual(['run', 'arena', 'tell']);
      expect(out.deck.cards[0]?.moments?.map((m) => m.then.do)).toEqual(['speed', 'lose']);
      expect(validateDeck(out.deck).ok).toBe(true);
    }
    expect(removeCard({ ...mixed, cards: [mixed.cards[0]!] }, 'run')).toEqual({ ok: false, message: 'a game has at least one card' });
    const moved = moveCard(mixed, 'tell', 0);
    expect(moved.ok && moved.deck.cards.map((c) => c.kind)).toEqual(['tell', 'run', 'ask', 'arena']);
    expect(moved.ok && validateDeck(moved.deck).ok).toBe(true);
  });

  it('up to twelve rule cards on a card; a rule card that does not fit is refused; one comes off by its place', () => {
    let deck = mixed;
    for (let i = deck.cards[0]!.moments!.length; i < CAPS.free.moments; i += 1) {
      const edit = addMoment(deck, 'run', { when: { on: 'time', seconds: i }, then: { do: 'say', line: `Line ${i}` } });
      expect(edit.ok).toBe(true);
      if (edit.ok) deck = edit.deck;
    }
    expect(rulesHeading(deck.cards[0]!)).toBe('Rules · 12 of 12 cards');
    expect(validateDeck(deck).ok).toBe(true);
    expect(addMoment(deck, 'run', { when: { on: 'start' }, then: { do: 'win' } })).toEqual({ ok: false, message: 'this card is full: at most 12 rule cards on a card' });
    expect(addMoment(mixed, 'run', { when: { on: 'miss', times: 1 }, then: { do: 'win' } })).toEqual({ ok: false, message: '"You miss" plays on a Beat or an Ask card' });
    expect(addMoment(mixed, 'run', { when: { on: 'start' }, then: { do: 'carry' } })).toEqual({ ok: false, message: '"Carry it" acts on what a touch meets, so it needs a touch' });
    const off = removeMoment(deck, 'run', 0);
    expect(off.ok && off.deck.cards[0]?.moments?.length).toBe(11);
    expect(removeMoment(mixed, 'tell', 0).ok).toBe(false);
    // The schema holds a hand-written deck to the same cap, in the cap's words.
    const thirteen = structuredClone(deck);
    thirteen.cards[0]!.moments!.push({ when: { on: 'start' }, then: { do: 'win' } });
    expect(issues(thirteen).map((i) => i.message)).toEqual(['at most 12 rule cards on a card']);
    const nine = structuredClone(mixed);
    nine.cards.push(...Array.from({ length: 5 }, (_, i) => blank(`x-${i}`)));
    expect(issues(nine)).toEqual([{ path: 'cards', message: 'at most 8 cards in a game, this one has 9 (the Studio tier allows 50)' }]);
  });
});

describe('the cards’ harness (`randomCardDeck`): every kind, pair, rule card and card word comes up', () => {
  it('over the seeds every deck validates, every (kind, next kind) pair is laid, every rule-card pair drawn, every word', () => {
    const SEEDS = 64;
    const pairs = new Set<string>();
    const moments = new Set<string>();
    const sizes = new Set<number>();
    const seen = new Map<string, Set<string>>();
    const saw = (key: string, word: unknown) => {
      if (word === undefined) return;
      if (!seen.has(key)) seen.set(key, new Set());
      seen.get(key)?.add(String(word));
    };
    for (let seed = 0; seed < SEEDS; seed += 1) {
      const deck = randomCardDeck(seed);
      const v = validateDeck(deck);
      expect(v.ok, `seed ${seed}: ${v.ok ? '' : describeIssues(v.issues)}`).toBe(true);
      expect(deck.cards.map((c) => c.kind)).toEqual(cardKindsOf(seed));
      sizes.add(deck.cards.length);
      deck.cards.forEach((card, i) => {
        const next = deck.cards[i + 1];
        if (next && seed < CARD_KIND_PAIRS.length) pairs.add(`${card.kind}>${next.kind}`);
        for (const m of card.moments ?? []) moments.add(`${m.when.on}:${m.then.do}`);
        for (const part of CARD_WORDS) if (part.kinds.includes(card.kind)) saw(part.part, part.part === 'goal' ? card.goal?.kind : (card as Record<string, unknown>)[part.part]);
        for (const [dial, word] of Object.entries(card.dials ?? {})) saw(`dial.${dial}`, word);
        for (const s of card.spawners ?? []) for (const part of SPAWNER_WORDS) saw(`spawner.${part.part}`, (s as Record<string, unknown>)[part.part]);
        for (const name of Object.keys(CARD_STICKERS)) if ((card as Record<string, unknown>)[name] !== undefined) saw('sticker', name);
      });
    }
    expect(sizes.size).toBe(8);
    for (const [a, b] of CARD_KIND_PAIRS) expect(pairs.has(`${a}>${b}`), `${a} → ${b}`).toBe(true);
    for (const [t, e] of [...OTHER_PAIRS, ...MISS_PAIRS, ...LOSE_PAIRS]) expect(moments.has(`${t}:${e}`), `${t} → ${e}`).toBe(true);
    expect(OTHER_PAIRS.length + MISS_PAIRS.length + LOSE_PAIRS.length).toBe(MOMENT_PAIRS.length);
    for (const part of CARD_WORDS) {
      // The camera's words per kind ("scroll" stands for absent): a Run card scrolls or follows, an arena follows, an Aim card frames.
      const words = part.part === 'camera' ? ['scroll', 'follow', 'frame'] : part.words;
      expect([...(seen.get(part.part) ?? [])].sort(), part.part).toEqual([...words].sort());
    }
    for (const dial of DIALS) expect([...(seen.get(`dial.${dial}`) ?? [])].sort(), dial).toEqual([...DIAL_WORDS[dial]].sort());
    for (const part of SPAWNER_WORDS) expect([...(seen.get(`spawner.${part.part}`) ?? [])].sort(), part.part).toEqual([...part.words].sort());
    for (const name of Object.keys(CARD_STICKERS)) expect(seen.get('sticker')?.has(name), name).toBe(true);
    expect(randomCardDeck(9)).toEqual(randomCardDeck(9));
  });
});
