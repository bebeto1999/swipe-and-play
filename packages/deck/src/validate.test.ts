import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { randomDeck } from './random';
import type { Card, Deck, Thing } from './schema';
import { validateBrick, validateDeck } from './validate';
import { describeIssues } from './validation';
import { CAPS, GAME_MAX_BYTES } from './vocabulary';

const fixture = (name: string): Deck => JSON.parse(readFileSync(fileURLToPath(new URL(`../fixtures/${name}.json`, import.meta.url)), 'utf8')) as Deck;
/** A fresh copy of the mixed deck to break. */
const mixed = (): Deck => structuredClone(fixture('mixed-frog'));
const issuesOf = (deck: unknown, options?: Parameters<typeof validateDeck>[1]) => {
  const v = validateDeck(deck, options);
  return v.ok ? [] : v.issues;
};
const paths = (deck: unknown, options?: Parameters<typeof validateDeck>[1]) => issuesOf(deck, options).map((i) => i.path);
const frog = (deck: Deck): Thing => deck.things.find((t) => t.id === 'frog')!;
const card = (deck: Deck, id: string): Card => deck.cards.find((c) => c.id === id)!;

describe('validateDeck: the shape', () => {
  it('takes JSON text or a value, and says when it is neither', () => {
    const deck = fixture('run-hop');
    expect(validateDeck(JSON.stringify(deck)).ok).toBe(true);
    expect(issuesOf('{not json')).toEqual([{ path: '', message: 'not JSON' }]);
    expect(issuesOf(null)).toEqual([{ path: '', message: 'a deck is a JSON object' }]);
    expect(issuesOf([deck])).toEqual([{ path: '', message: 'a deck is a JSON object' }]);
  });

  it('wants v: 2, an id and at least one card, and reports schema issues with readable paths', () => {
    expect(issuesOf({ ...fixture('run-hop'), v: 1 })).toEqual([{ path: 'v', message: 'a deck says v: 2' }]);
    expect(paths({ ...fixture('run-hop'), id: 'Bad Id', cards: [] })).toEqual(['id', 'cards']);
    expect(issuesOf({ ...fixture('run-hop'), cards: [] })[0]?.message).toBe('a game has at least one card');
    const deck = mixed();
    (card(deck, 'run').put[0] as { x: unknown }).x = 'left';
    expect(paths(deck)).toEqual(['cards[0].put[0].x']);
  });

  it('refuses a word outside a closed list and names the list', () => {
    const deck = mixed();
    (frog(deck).body as { is: string }).is = 'wobbles';
    expect(issuesOf(deck)).toEqual([{ path: 'things[0].body.is', message: '"wobbles" is not a body (still, falls, floats, bounces, slides, spins, rolls, ghost, slithers)' }]);
    const other = mixed();
    (other.dials as { speed: string }).speed = 'ludicrous';
    expect(issuesOf(other)[0]?.message).toBe('"ludicrous" is not a speed (chill, normal, hectic)');
  });

  it('refuses an unknown field (the schema is strict) and a bad art ref', () => {
    const deck = mixed();
    (frog(deck) as unknown as { speed: number }).speed = 3;
    expect(issuesOf(deck)[0]?.path).toBe('things[0]');
    const other = mixed();
    frog(other).look.art = 'https://elsewhere.example/frog.png';
    expect(issuesOf(other)[0]).toMatchObject({ path: 'things[0].look.art' });
  });

  it('refuses a game past the byte cap before reading it', () => {
    const deck = { ...fixture('run-hop'), title: 'x'.repeat(GAME_MAX_BYTES) };
    const issues = issuesOf(deck);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toMatch(/^at most 6291456 bytes in a game, this one has \d+$/);
  });
});

describe('validateDeck: the input rule is law', () => {
  it('a Control is never a vertical swipe or drag, and the message says whose gesture it is', () => {
    const deck = mixed();
    (frog(deck).control as Array<{ on: string; does: string }>).push({ on: 'vswipe', does: 'jump' });
    const issues = issuesOf(deck);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toBe('things[0].control[2].on');
    expect(issues[0]?.message).toBe('"vswipe" is not a gesture a game may use; vertical swipe and vertical drag are the feed\'s (allowed: tap, hold, hdrag, tilt)');
    const drag = mixed();
    (frog(drag).control as Array<{ on: string; does: string }>)[0] = { on: 'vdrag', does: 'steer' };
    expect(issuesOf(drag)[0]?.message).toContain('vertical swipe and vertical drag are the feed');
  });

  it('a verb must fit its gesture, and a gesture is worn once per thing', () => {
    const deck = mixed();
    frog(deck).control = [{ on: 'tap', does: 'steer' }];
    expect(issuesOf(deck)).toEqual([{ path: 'things[0].control[0].does', message: 'a tap cannot steer; it does jump, dash, duck, flap, shoot, grab, flip, drive, shine' }]);
    const twice = mixed();
    frog(twice).control = [{ on: 'tap', does: 'jump' }, { on: 'tap', does: 'dash' }];
    expect(issuesOf(twice)).toEqual([{ path: 'things[0].control[1].on', message: 'a second tap control: one per gesture' }]);
  });
});

describe('validateDeck: references', () => {
  it('a placed thing, a touch rule’s pair, a count, a card, a path and a beat must exist', () => {
    const deck = mixed();
    card(deck, 'run').put.push({ of: 'dragon', x: 10, y: 10 });
    frog(deck).touch!.push({ with: 'dragon', then: { do: 'count', count: 'gold', by: 1 } });
    card(deck, 'run').moments!.push({ when: { on: 'count', count: 'gold', reaches: 1 }, then: { do: 'go', card: 'credits' } });
    deck.things.find((t) => t.id === 'bird')!.moves = { does: 'patrols', path: 'loop' };
    deck.cards.push({ id: 'beat', kind: 'beat', beat: 'drums', put: [] });
    expect(issuesOf(deck)).toEqual([
      { path: 'things[0].touch[4].with', message: 'no thing "dragon" to touch' },
      { path: 'things[0].touch[4].then.count', message: 'no count "gold" in this game' },
      { path: 'things[5].moves.path', message: 'no path "loop" to walk' },
      { path: 'cards[0].put[14].of', message: 'no thing "dragon" in this game' },
      { path: 'cards[0].moments[3].when.count', message: 'no count "gold" in this game' },
      { path: 'cards[0].moments[3].then.card', message: 'no card "credits" in this game' },
      { path: 'cards[4].beat', message: 'no beat "drums" in this game' },
    ]);
  });

  it('a thing cannot touch itself, a patrol needs its path, only a patrol walks one', () => {
    const deck = mixed();
    frog(deck).touch = [{ with: 'frog', then: { do: 'win' } }];
    expect(issuesOf(deck)).toEqual([{ path: 'things[0].touch[0].with', message: 'a thing cannot touch itself' }]);
    const bird = mixed();
    bird.things.find((t) => t.id === 'bird')!.moves = { does: 'patrols' };
    expect(issuesOf(bird)).toEqual([{ path: 'things[5].moves.path', message: 'a patrol needs the path it walks' }]);
    const teacher = mixed();
    teacher.things.find((t) => t.id === 'teacher')!.moves = { does: 'flees', path: 'swoop' };
    expect(issuesOf(teacher)[0]?.message).toBe('only a patrol walks a path (this thing flees)');
  });

  it('a light sits on a thing placed on its card, and eight lights at once count every placed copy', () => {
    const deck = mixed();
    const run = card(deck, 'run');
    run.lights = [{ thing: 'boss', kind: 'glow' }];
    expect(issuesOf(deck)).toEqual([{ path: 'cards[0].lights[0].thing', message: '"boss" is not placed or spawned on this card, so the light would light nothing' }]);
    // Four grounds, four coins, one frog: nine lit copies.
    run.lights = [{ thing: 'ground', kind: 'glow' }, { thing: 'coin', kind: 'light-up' }, { thing: 'frog', kind: 'beam', aim: 'finger' }];
    expect(issuesOf(deck)).toEqual([{ path: 'cards[0].lights', message: 'at most 8 lights lit at once on a card (a light counts once per placed copy of its thing), this one has 9' }]);
    run.lights.pop();
    expect(issuesOf(deck)).toEqual([]);
    // Step 5: a light may sit on a thing the card spawns (the arena's birds), not on one it neither places nor spawns.
    const arena = card(deck, 'arena');
    arena.lights = [{ thing: 'bird', kind: 'light-up', colour: 'lime' }];
    expect(issuesOf(deck)).toEqual([]);
    arena.lights = [{ thing: 'coin', kind: 'glow' }];
    expect(paths(deck)).toEqual(['cards[2].lights[0].thing']);
  });

  it('a spawner has a rhythm or a beat, `here` needs a spot, a moment can only switch its own card’s spawner', () => {
    const deck = mixed();
    const arena = card(deck, 'arena');
    arena.spawners!.push({ id: 'more', thing: 'bird', from: 'here', rhythm: 'often', beat: 'x', cap: 2 });
    arena.moments!.push({ when: { on: 'start' }, then: { do: 'spawner', spawner: 'ghosts', set: 'off' } });
    expect(paths(deck)).toEqual(['cards[2].spawners[1].rhythm', 'cards[2].spawners[1].at']);
    arena.spawners!.pop();
    expect(issuesOf(deck)).toEqual([{ path: 'cards[2].moments[4].then.spawner', message: 'no spawner "ghosts" on this card' }]);
    frog(deck).touch!.push({ with: 'coin', then: { do: 'spawner', spawner: 'birds', set: 'on' } });
    expect(issuesOf(deck)[0]).toEqual({ path: 'things[0].touch[4].then.spawner', message: 'a spawner lives on a card: only a moment there can switch one' });
  });

  it('a joint ties two different placed things; a goal and an asker name placed things; `next` is another card', () => {
    const deck = mixed();
    const run = card(deck, 'run');
    run.joints = [{ kind: 'rope', a: 'frog', b: 'frog' }, { kind: 'pin', a: 'frog', b: 'boss' }];
    run.goal = { kind: 'reach', thing: 'boss' };
    run.next = 'run';
    const ask = card(deck, 'ask');
    if (ask.kind === 'ask') ask.asker = 'boss';
    expect(issuesOf(deck)).toEqual([
      { path: 'cards[0].joints[0].b', message: 'a joint ties two different things' },
      { path: 'cards[0].joints[1].b', message: '"boss" is not placed on this card' },
      { path: 'cards[0].goal.thing', message: '"boss" is not placed on this card' },
      { path: 'cards[0].next', message: 'a card cannot follow itself' },
      { path: 'cards[1].asker', message: '"boss" is not placed on this card' },
    ]);
  });

  it('a mode effect names a mode the thing has; a moment at the start or a time cannot repeat', () => {
    const deck = mixed();
    const arena = card(deck, 'arena');
    arena.moments![2] = { when: { on: 'count', count: 'homework', reaches: 20 }, then: { do: 'mode', thing: 'frog', mode: 'cape' } };
    arena.moments![0] = { when: { on: 'start' }, then: { do: 'say', line: 'Hi' }, every: true };
    expect(issuesOf(deck)).toEqual([
      { path: 'cards[2].moments[0].every', message: 'a moment at the start comes once' },
      { path: 'cards[2].moments[2].then.mode', message: '"frog" has no mode "cape"' },
    ]);
  });

  it('an Ask card’s right answer exists, its answers differ and its pass fits; a Dress card dresses a thing that exists', () => {
    const deck = mixed();
    const ask = card(deck, 'ask');
    if (ask.kind !== 'ask') throw new Error('ask');
    ask.questions[0]!.right = 3;
    ask.questions[1]!.answers = ['Same', 'same '];
    ask.pass = 9;
    deck.cards.push({ id: 'dress', kind: 'dress', thing: 'dragon', put: [], options: [{ label: 'A', look: { art: 'pack:a' } }, { label: 'B', look: { art: 'pack:b' } }] });
    expect(issuesOf(deck)).toEqual([
      { path: 'cards[1].questions[0].right', message: 'the right answer is number 4, the question has 3 answers' },
      { path: 'cards[1].questions[1].answers[1]', message: 'the same answer twice' },
      { path: 'cards[1].pass', message: '9 right answers wanted, the card asks 5 questions' },
      { path: 'cards[4].thing', message: 'no thing "dragon" in this game' },
    ]);
  });

  it('a Tell card is a graph: every choice leads somewhere, every page is reached and reaches an ending, one ending is good', () => {
    const deck = mixed();
    const tell = card(deck, 'tell');
    if (tell.kind !== 'tell') throw new Error('tell');
    tell.pages.push({ id: 'lost', text: 'Nobody comes here.', choices: [{ text: 'Loop', to: 'lost' }] });
    tell.pages[0]!.choices!.push({ text: 'Vanish', to: 'nowhere' });
    expect(issuesOf(deck)).toEqual([
      { path: 'cards[3].pages[0].choices[2].to', message: 'leads to a page "nowhere" that is not there' },
      { path: 'cards[3].pages[3]', message: 'no choice leads to this page from the first' },
    ]);
    tell.pages[0]!.choices!.pop();
    tell.pages[0]!.choices![0]!.to = 'lost';
    expect(issuesOf(deck)).toEqual([
      { path: 'cards[3].pages[1]', message: 'no choice leads to this page from the first' },
      { path: 'cards[3].pages[3]', message: 'this page never leads to an ending' },
    ]);
    const noGood = mixed();
    const t2 = card(noGood, 'tell');
    if (t2.kind === 'tell') t2.pages[1]!.ending = 'other';
    expect(issuesOf(noGood)).toEqual([{ path: 'cards[3].pages', message: 'no ending is marked good' }]);
  });

  it('a pack: art ref needs the deck’s pack, and the pack’s slots when the caller knows them', () => {
    const deck = mixed();
    delete deck.pack;
    expect(issuesOf(deck)[0]).toEqual({ path: 'things[0].look.art', message: '"pack:hero" names a pack slot, but the deck has no pack' });
    const slots = ['hero', 'prop-1', 'tile', 'enemy-1', 'enemy-2', 'enemy-3'];
    const issues = issuesOf(mixed(), { packSlots: slots });
    expect(issues).toEqual([{ path: 'things[0].modes[0].look.art', message: '"hero-2" is not a slot of the pack "jungle"' }]);
    expect(validateDeck(mixed(), { packSlots: [...slots, 'hero-2'] }).ok).toBe(true);
  });

  it('ids are unique: things, counts, cards, pages, spawners, modes; a remix is not of itself', () => {
    const deck = mixed();
    deck.things.push(structuredClone(frog(deck)));
    deck.cards.push({ ...structuredClone(card(deck, 'tell')), id: 'tell' });
    deck.remix = { of: deck.id, chain: [] };
    expect(paths(deck)).toEqual(['things[8].id', 'cards[4].id', 'remix.of']);
  });
});

describe('validateDeck: the caps and the tier', () => {
  it('holds a free deck to 8 cards and 60 things and names the Studio lift', () => {
    const deck = randomDeck(1, { kinds: ['run', 'arena', 'aim', 'beat', 'ask', 'tell', 'dress', 'run', 'arena'] });
    delete deck.tier;
    const issues = issuesOf(deck);
    expect(issues).toEqual([{ path: 'cards', message: 'at most 8 cards in a game, this one has 9 (the Studio tier allows 50)' }]);
    deck.tier = 'studio';
    expect(validateDeck(deck).ok).toBe(true);
    expect(issuesOf(deck, { tier: 'free' })).toEqual([{ path: 'tier', message: 'this game needs the Studio tier (its creator has free)' }]);
    expect(validateDeck(deck, { tier: 'studio' }).ok).toBe(true);
  });

  it('holds every card to 60 things on screen and 12 rule cards, whatever the tier', () => {
    const deck = mixed();
    deck.tier = 'studio';
    const run = card(deck, 'run');
    while (run.put.length < CAPS.studio.onScreen + 1) run.put.push({ of: 'coin', x: run.put.length * 10, y: 400 });
    while ((run.moments?.length ?? 0) < CAPS.studio.moments + 1) run.moments!.push({ when: { on: 'time', seconds: run.moments!.length }, then: { do: 'ouch' } });
    expect(issuesOf(deck)).toEqual([
      { path: 'cards[0].put', message: 'at most 60 things on a card' },
      { path: 'cards[0].moments', message: 'at most 12 rule cards on a card' },
    ]);
  });

  it('describeIssues is one line per issue', () => {
    expect(describeIssues([{ path: 'cards', message: 'too many' }, { path: '', message: 'not JSON' }])).toBe('cards: too many\nnot JSON');
  });
});

describe('validateBrick', () => {
  it('checks a fragment on its own things and counts', () => {
    const brick = {
      v: 2,
      brick: 'coin-run',
      title: 'A run of coins',
      creator: 'ada',
      counts: [{ id: 'coins', label: 'Coins', start: 0, role: 'score' }],
      things: [{ id: 'coin', name: 'Coin', look: { art: 'pack:prop-1' }, body: { is: 'ghost' }, touch: [{ with: 'hero', then: { do: 'count', count: 'coins', by: 1 }, other: 'vanishes' }] }],
    };
    const v = validateBrick(brick);
    expect(v.ok ? [] : v.issues).toEqual([{ path: 'things[0].touch[0].with', message: 'no thing "hero" to touch' }]);
    const whole = { ...brick, things: [...brick.things, { id: 'hero', name: 'Hero', look: { art: 'pack:hero' }, body: { is: 'falls' } }] };
    expect(validateBrick(whole).ok).toBe(true);
    expect(validateBrick({ ...whole, v: 1 }).ok).toBe(false);
  });
});
