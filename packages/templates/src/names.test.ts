import { describe, expect, it } from 'vitest';
import { runner, starterGame, getManifest } from './index';
import { gameNameProblems, gameNameTexts } from './names';
import { validateCreatorGame } from './editor';

describe('gameNameProblems', () => {
  it('reads the title, every text slot and a text template’s content, each with its field; only the two titles are names, the rest sentences', () => {
    const texts = gameNameTexts({ title: 'Ice Dash', texts: { gameover: 'Ouch!', title: 'Ice Dash Go' }, content: { kind: 'quiz', questions: [{ text: 'Who?', answers: ['Me', 'You'], correct: 0 }] } });
    expect(texts).toEqual([
      { text: 'Ice Dash', title: true, field: 'title' },
      { text: 'Ice Dash Go', title: true, field: 'words' },
      { text: 'Ouch!', sentence: true, field: 'words' },
      { text: 'Who?', sentence: true, field: 'words' },
      { text: 'Me', sentence: true, field: 'words' },
      { text: 'You', sentence: true, field: 'words' },
    ]);
    expect(gameNameTexts(null)).toEqual([]);
    expect(gameNameTexts({ title: 3, texts: 'x', content: 'y' })).toEqual([]);
    // A sentence repeating the start card's title never hides it from the check (the title slot is read first).
    expect(gameNameProblems({ title: 'Jump Gate', texts: { gameover: 'Portal', title: 'Portal' } }).map((p) => [p.field, p.name])).toEqual([['words', 'Portal']]);
  });

  it('refuses a title that is another game’s name with the title field, and the start card’s title with the words field', () => {
    const game = starterGame(runner, { id: 'c-flappy0001', creator: 'a guest', title: 'Flappy Bird' });
    expect(gameNameProblems(game).map((p) => [p.field, p.name, p.message])).toEqual([['title', 'Flappy Bird', 'Flappy Bird is the name of a game by .GEARS: pick your own name.']]);
    expect(gameNameProblems({ ...game, title: 'Flappy Fish', texts: { title: 'Sky Run' } }).map((p) => [p.field, p.name])).toEqual([['title', 'Flappy Bird']]);
    const start = { ...starterGame(runner, { id: 'c-words00001', creator: 'a guest', title: 'Sky Run' }), texts: { title: 'Newton Bill Run', gameover: 'Ouch!' } };
    expect(gameNameProblems(start).map((p) => [p.field, p.name])).toEqual([['words', 'Newton Bill']]);
    // The start card's title is a title too: "Portal" alone there is the game's name; a line saying "portal" is not.
    expect(gameNameProblems({ title: 'Jump Gate', texts: { title: 'Portal' } }).map((p) => p.name)).toEqual(['Portal']);
    expect(gameNameProblems({ title: 'Jump Gate', texts: { gameover: 'Portal' } })).toEqual([]);
    // Seven everyday words and first names pass as a bare title, not with a number (2026-11-25).
    expect(gameNameProblems({ title: 'Destiny', texts: { title: 'Halo' } })).toEqual([]);
    expect(gameNameProblems({ title: 'Halo 3' }).map((p) => p.name)).toEqual(['Halo']);
  });

  it('names, not sentences (2026-11-25): a fan quiz, a story and the message slots may mention Mario, Xbox and Roblox', () => {
    const quiz = {
      title: 'Game Fan Quiz',
      texts: { title: 'Game Fan Quiz', perfect: 'You beat Mario at his own quiz!' },
      content: { kind: 'quiz', questions: [{ text: 'Who made Mario?', answers: ['Nintendo', 'Xbox', 'Roblox'], correct: 0 }, { text: 'Which one has Angry Birds?', answers: ['Rovio', 'Me'], correct: 0 }] },
    };
    expect(gameNameProblems(quiz)).toEqual([]);
    const story = {
      title: 'Cousin Day',
      texts: { title: 'Cousin Day', 'good-end': 'Mario wins the Roblox race', 'the-end': 'Back to the Xbox' },
      content: { kind: 'story', scenes: [{ id: 's1', text: 'My cousin Mario got an Xbox.', choices: [{ text: 'Play Roblox', to: 's2' }, { text: 'Ask Mario', to: 's2' }] }, { id: 's2', text: 'We played Roblox all day.', ending: 'good' }] },
    };
    expect(gameNameProblems(story)).toEqual([]);
    // The same words as a title are still refused.
    expect(gameNameProblems({ ...story, title: 'Mario and the Xbox' }).map((p) => [p.field, p.name])).toEqual([
      ['title', 'Mario'],
      ['title', 'Xbox'],
    ]);
  });

  it('lets every starter game through, and leaves validateCreatorGame alone (a name never stops play or the preview)', () => {
    for (const id of ['runner', 'tap-timing', 'flick', 'quiz', 'story']) {
      const manifest = getManifest(id);
      if (!manifest) continue;
      const game = starterGame(manifest, { id: `c-starter${id.length}0`, creator: 'a guest', title: 'My Game' });
      expect(gameNameProblems(game), id).toEqual([]);
    }
    const named = starterGame(runner, { id: 'c-geometry01', creator: 'a guest', title: 'Geometry Dash' });
    expect(validateCreatorGame(runner, named).ok).toBe(true);
    expect(gameNameProblems(named).map((p) => p.name)).toEqual(['Geometry Dash']);
  });
});
