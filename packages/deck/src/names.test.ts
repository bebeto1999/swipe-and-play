import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { deckNameIssues } from './names';
import { randomDeck } from './random';
import { deckTextPaths } from './texts';
import { validateBrick, validateDeck, validateDeckForPlay } from './validate';

const fixture = (name: string): Record<string, unknown> => JSON.parse(readFileSync(fileURLToPath(new URL(`../fixtures/${name}.json`, import.meta.url)), 'utf8')) as Record<string, unknown>;
const issuesOf = (value: unknown) => {
  const v = validateDeck(value);
  return v.ok ? [] : v.issues;
};

/** A fixture renamed: its title, its first thing (the hero) and its first card. */
function renamed(name: string, title: string, hero: string, card?: string): Record<string, unknown> {
  const deck = fixture(name);
  const things = (deck.things as Array<Record<string, unknown>>).map((t, i) => (i === 0 ? { ...t, name: hero } : t));
  const cards = (deck.cards as Array<Record<string, unknown>>).map((c, i) => (i === 0 && card ? { ...c, name: card } : c));
  return { ...deck, title, things, cards };
}

describe('deckTextPaths', () => {
  it('gives every line its path, the title and the bricks’ titles marked as titles', () => {
    const lines = deckTextPaths({
      title: 'Frog',
      things: [{ id: 'frog', name: 'Frog', touch: [{ with: 'sign', then: { do: 'say', line: 'Ribbit' } }] }],
      counts: [{ id: 'score', label: 'Flies' }],
      cards: [
        { id: 'a', kind: 'ask', name: 'Quiz', questions: [{ text: 'One?', answers: ['Yes', 'No'], right: 0 }] },
        { id: 't', kind: 'tell', pages: [{ id: 'p', text: 'Once', choices: [{ text: 'Go', to: 'q' }] }] },
        { id: 'd', kind: 'dress', options: [{ label: 'Hat' }], moments: [{ when: { on: 'start' }, then: { do: 'say', line: 'Hi' } }] },
      ],
      bricks: [{ id: 'b', title: 'Coins', creator: 'ada' }],
    });
    expect(lines.map((l) => [l.path, l.text, l.title])).toEqual([
      ['title', 'Frog', true],
      ['things[0].name', 'Frog', false],
      ['counts[0].label', 'Flies', false],
      ['things[0].touch[0].then.line', 'Ribbit', false],
      ['cards[0].name', 'Quiz', false],
      ['cards[0].questions[0].text', 'One?', false],
      ['cards[0].questions[0].answers[0]', 'Yes', false],
      ['cards[0].questions[0].answers[1]', 'No', false],
      ['cards[1].pages[0].text', 'Once', false],
      ['cards[1].pages[0].choices[0].text', 'Go', false],
      ['cards[2].options[0].label', 'Hat', false],
      ['cards[2].moments[0].then.line', 'Hi', false],
      ['bricks[0].title', 'Coins', true],
    ]);
  });
});

describe('validateDeck refuses other games’ names (v2.0 step 9)', () => {
  it('at the line’s path, in the creator’s words, after every other rule; the player’s check lets the deck play', () => {
    const deck = { ...fixture('run-hop'), title: 'Flappy Bird' };
    expect(issuesOf(deck)).toEqual([{ path: 'title', message: 'Flappy Bird is the name of a game by .GEARS: pick your own name.' }]);
    expect(validateDeckForPlay(deck).ok).toBe(true);
    // A broken deck answers with its own issues first (the first failing layer answers).
    expect(issuesOf({ ...deck, cards: [] }).some((i) => i.path === 'title')).toBe(false);
  });

  it('reads the things’ names, the counts’ labels, the Ask and Tell words, the Dress labels and the say lines', () => {
    const run = fixture('run-hop');
    const things = run.things as Array<Record<string, unknown>>;
    expect(issuesOf({ ...run, things: things.map((t, i) => (i === 0 ? { ...t, name: 'Mario' } : t)) })).toEqual([{ path: 'things[0].name', message: 'Mario is a character from Super Mario by Nintendo: pick your own name.' }]);
    const ask = fixture('ask-jump');
    const askCard = (ask.cards as Array<Record<string, unknown>>)[0] as { questions: Array<{ answers: string[] }> };
    const answers = [...(askCard.questions[0]?.answers ?? [])];
    answers[0] = 'Pikachu';
    const askIssues = issuesOf({ ...ask, cards: [{ ...askCard, questions: [{ ...askCard.questions[0], answers }, ...askCard.questions.slice(1)] }] });
    expect(askIssues.map((i) => i.path)).toEqual(['cards[0].questions[0].answers[0]']);
    const tell = fixture('tell-fork');
    const tellCard = (tell.cards as Array<Record<string, unknown>>)[0] as { pages: Array<Record<string, unknown>> };
    const pages = tellCard.pages.map((p, i) => (i === 0 ? { ...p, text: 'You meet Sonic the Hedgehog at the fork.' } : p));
    expect(issuesOf({ ...tell, cards: [{ ...tellCard, pages }] }).map((i) => i.path)).toEqual(['cards[0].pages[0].text']);
    // An everyday word that is also a listed title passes as a thing's name or a line: a portal is a portal.
    expect(issuesOf({ ...run, things: things.map((t, i) => (i === 1 ? { ...t, name: 'Portal' } : t)) })).toEqual([]);
  });

  it('every fixture passes, and 200 random decks do', () => {
    for (const name of ['run-hop', 'arena-swarm', 'aim-knock', 'beat-tap', 'ask-jump', 'tell-fork', 'dress-frog', 'mixed-frog', 'glow-night']) expect(deckNameIssues(fixture(name)), name).toEqual([]);
    for (let seed = 1; seed <= 200; seed++) expect(deckNameIssues(randomDeck(seed)), String(seed)).toEqual([]);
  });

  it('the five loops of step 10, the first test: the originals’ names and characters are refused, our own pass', () => {
    const originals: Array<[string, string, string, string]> = [
      ['run-hop', 'Flappy Bird', 'Faby', 'Flappy Bird'],
      ['run-hop', 'Hill Climb Racing', 'Newton Bill', 'Hill Climb Racing'],
      ['aim-knock', 'Angry Birds', 'Mighty Eagle', 'Angry Birds'],
      ['arena-swarm', 'Slither.io', 'Snake', 'Slither.io'],
      ['beat-tap', 'Geometry Dash', 'Cube', 'Geometry Dash'],
    ];
    for (const [base, title, hero, name] of originals) {
      const issues = issuesOf(renamed(base, title, hero));
      expect(issues[0], title).toMatchObject({ path: 'title' });
      expect(issues[0]?.message, title).toContain(`${name} is the name of a game by`);
    }
    expect(issuesOf(renamed('run-hop', 'Sky Hop', 'Newton Bill'))).toEqual([{ path: 'things[0].name', message: 'Newton Bill is a character from Hill Climb Racing by Fingersoft: pick your own name.' }]);
    expect(issuesOf(renamed('aim-knock', 'Crate Wrecker', 'King Pig')).map((i) => i.path)).toEqual(['things[0].name']);
    // Clone-style names are the same name: "Flappy" anything, a joined spelling, a .io.
    expect(issuesOf(renamed('run-hop', 'Flappy Songbird', 'Songbird')).map((i) => i.path)).toEqual(['title']);
    expect(issuesOf(renamed('arena-swarm', 'SlitherIO Night', 'Snake')).map((i) => i.path)).toEqual(['title']);
    expect(issuesOf(renamed('beat-tap', 'GeometryDash Neon', 'Cube')).map((i) => i.path)).toEqual(['title']);
    // Our own names for the same loops pass.
    const ours: Array<[string, string, string, string]> = [
      ['run-hop', 'Puff Flyer', 'Songbird', 'The windy sky'],
      ['run-hop', 'Hilltop Buggy', 'Buggy', 'Bumpy hills'],
      ['aim-knock', 'Owlet Sling', 'Owlet', 'The stone keep'],
      ['arena-swarm', 'Glow Snake Arena', 'Glow snake', 'The arena'],
      ['beat-tap', 'Neon Rhythm Run', 'Cube', 'The neon road'],
    ];
    for (const [base, title, hero, card] of ours) expect(issuesOf(renamed(base, title, hero, card)), title).toEqual([]);
  });
});

describe('validateBrick refuses other games’ names (v2.0 step 9)', () => {
  it('in its title and its things’ names', () => {
    const brick = {
      v: 2,
      brick: 'coin-run',
      title: 'Mario Coins',
      creator: 'ada',
      things: [{ id: 'coin', name: 'Coin', look: { art: 'pack:prop-1' }, body: { is: 'ghost' } }],
    };
    const v = validateBrick(brick);
    expect(v.ok ? [] : v.issues).toEqual([{ path: 'title', message: 'Mario is a character from Super Mario by Nintendo: pick your own name.' }]);
    expect(validateBrick({ ...brick, title: 'Gold Coins' }).ok).toBe(true);
    const named = validateBrick({ ...brick, title: 'Gold Coins', things: [{ ...brick.things[0], name: 'Pac-Man pellet' }] });
    expect(named.ok ? [] : named.issues.map((i) => i.path)).toEqual(['things[0].name']);
  });
});
