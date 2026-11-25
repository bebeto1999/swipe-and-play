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
  it('gives every line its path, the title and the bricks’ titles marked as titles, the Ask and Tell words and the say lines as sentences', () => {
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
    expect(lines.map((l) => [l.path, l.text, l.title ? 'title' : l.sentence ? 'sentence' : 'name'])).toEqual([
      ['title', 'Frog', 'title'],
      ['things[0].name', 'Frog', 'name'],
      ['counts[0].label', 'Flies', 'name'],
      ['things[0].touch[0].then.line', 'Ribbit', 'sentence'],
      ['cards[0].name', 'Quiz', 'name'],
      ['cards[0].questions[0].text', 'One?', 'sentence'],
      ['cards[0].questions[0].answers[0]', 'Yes', 'sentence'],
      ['cards[0].questions[0].answers[1]', 'No', 'sentence'],
      ['cards[1].pages[0].text', 'Once', 'sentence'],
      ['cards[1].pages[0].choices[0].text', 'Go', 'sentence'],
      ['cards[2].options[0].label', 'Hat', 'name'],
      ['cards[2].moments[0].then.line', 'Hi', 'sentence'],
      ['bricks[0].title', 'Coins', 'title'],
    ]);
    expect(lines.every((l) => !(l.title && l.sentence))).toBe(true);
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

  it('reads the things’ names, the counts’ labels, the cards’ names and the Dress labels', () => {
    const run = fixture('run-hop');
    const things = run.things as Array<Record<string, unknown>>;
    expect(issuesOf({ ...run, things: things.map((t, i) => (i === 0 ? { ...t, name: 'Mario' } : t)) })).toEqual([{ path: 'things[0].name', message: 'Mario is a character from Super Mario by Nintendo: pick your own name.' }]);
    // "Flappy" stays refused wherever names are checked, a thing's name included.
    expect(issuesOf({ ...run, things: things.map((t, i) => (i === 0 ? { ...t, name: 'Flappy' } : t)) }).map((i) => [i.path, i.message])).toEqual([['things[0].name', '“Flappy” comes from Flappy Bird, a game by .GEARS: pick your own name.']]);
    expect(issuesOf({ ...run, title: 'Flappy Fish' }).map((i) => i.path)).toEqual(['title']);
    const counts = run.counts as Array<Record<string, unknown>>;
    expect(issuesOf({ ...run, counts: counts.map((c, i) => (i === 0 ? { ...c, label: 'Roblox coins' } : c)) }).map((i) => i.path)).toEqual(['counts[0].label']);
    const cards = run.cards as Array<Record<string, unknown>>;
    expect(issuesOf({ ...run, cards: cards.map((c, i) => (i === 0 ? { ...c, name: 'Xbox level' } : c)) }).map((i) => i.path)).toEqual(['cards[0].name']);
    const dress = fixture('dress-frog');
    const dressCards = dress.cards as Array<Record<string, unknown>>;
    const dressAt = dressCards.findIndex((c) => c.kind === 'dress');
    const dressCard = dressCards[dressAt] as { options: Array<Record<string, unknown>> };
    const options = dressCard.options.map((o, i) => (i === 0 ? { ...o, label: 'Pikachu hat' } : o));
    expect(issuesOf({ ...dress, cards: dressCards.map((c, i) => (i === dressAt ? { ...dressCard, options } : c)) }).map((i) => i.path)).toEqual([`cards[${dressAt}].options[0].label`]);
    // An everyday word that is also a listed title passes as a thing's name: a portal is a portal.
    expect(issuesOf({ ...run, things: things.map((t, i) => (i === 1 ? { ...t, name: 'Portal' } : t)) })).toEqual([]);
    // Seven everyday words and first names pass as a bare title, not with a number or a game word (2026-11-25).
    expect(issuesOf({ ...run, title: 'Destiny' })).toEqual([]);
    expect(issuesOf({ ...run, title: 'Halo' })).toEqual([]);
    for (const title of ['Halo 3', 'Destiny 2', 'Destiny game']) expect(issuesOf({ ...run, title }).map((i) => i.path), title).toEqual(['title']);
  });

  it('names, not sentences (2026-11-25): an Ask card, a Tell card and a say line may mention Mario, Xbox and Roblox', () => {
    const ask = fixture('ask-jump');
    const askCard = (ask.cards as Array<Record<string, unknown>>)[0] as { questions: Array<{ text: string; answers: string[] }> };
    const first = askCard.questions[0]!;
    const answers = first.answers.map((a, i) => ['Nintendo', 'Xbox', 'Roblox', 'Pikachu'][i] ?? a);
    const fanQuiz = { ...ask, cards: [{ ...askCard, questions: [{ ...first, text: 'Who made Mario?', answers }, ...askCard.questions.slice(1)] }] };
    expect(issuesOf(fanQuiz)).toEqual([]);
    const tell = fixture('tell-fork');
    const tellCard = (tell.cards as Array<Record<string, unknown>>)[0] as { pages: Array<{ text: string; choices?: Array<Record<string, unknown>> }> };
    const pages = tellCard.pages.map((p, i) =>
      i === 0 ? { ...p, text: 'My cousin Mario got an Xbox and plays Roblox.', choices: (p.choices ?? []).map((c, k) => (k === 0 ? { ...c, text: 'Play Roblox with Mario' } : c)) } : p,
    );
    expect(issuesOf({ ...tell, cards: [{ ...tellCard, pages }] })).toEqual([]);
    expect(deckNameIssues({ things: [{ id: 'hero', name: 'Hero', touch: [{ with: 'sign', then: { do: 'say', line: 'Mario says hi from his Xbox' } }] }] })).toEqual([]);
    // The text filter still reads every sentence: `deckTexts` keeps them.
    expect(deckTextPaths({ ...tell, cards: [{ ...tellCard, pages }] }).some((l) => l.sentence && l.text.includes('Mario'))).toBe(true);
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
