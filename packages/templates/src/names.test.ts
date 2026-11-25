import { describe, expect, it } from 'vitest';
import { runner, starterGame, getManifest } from './index';
import { gameNameProblems, gameNameTexts } from './names';
import { validateCreatorGame } from './editor';

describe('gameNameProblems', () => {
  it('reads the title, every text slot and a text template’s content, each with its field', () => {
    const texts = gameNameTexts({ title: 'Ice Dash', texts: { title: 'Ice Dash', gameover: 'Ouch!' }, content: { kind: 'quiz', questions: [{ text: 'Who?', answers: ['Me', 'You'], correct: 0 }] } });
    expect(texts).toEqual([
      { text: 'Ice Dash', title: true, field: 'title' },
      { text: 'Ouch!', title: false, field: 'words' },
      { text: 'Who?', field: 'words' },
      { text: 'Me', field: 'words' },
      { text: 'You', field: 'words' },
    ]);
    expect(gameNameTexts(null)).toEqual([]);
    expect(gameNameTexts({ title: 3, texts: 'x', content: 'y' })).toEqual([]);
  });

  it('refuses a title that is another game’s name with the title field, and words with the words field', () => {
    const game = starterGame(runner, { id: 'c-flappy0001', creator: 'a guest', title: 'Flappy Bird' });
    expect(gameNameProblems(game).map((p) => [p.field, p.name, p.message])).toEqual([['title', 'Flappy Bird', 'Flappy Bird is the name of a game by .GEARS: pick your own name.']]);
    const words = { ...starterGame(runner, { id: 'c-words00001', creator: 'a guest', title: 'Sky Run' }), texts: { title: 'Sky Run', gameover: 'Newton Bill crashed!' } };
    expect(gameNameProblems(words).map((p) => [p.field, p.name])).toEqual([['words', 'Newton Bill']]);
    // The start card's title is a title too: "Portal" alone there is the game's name; a line saying "portal" is not.
    expect(gameNameProblems({ title: 'Jump Gate', texts: { title: 'Portal' } }).map((p) => p.name)).toEqual(['Portal']);
    expect(gameNameProblems({ title: 'Jump Gate', texts: { gameover: 'Portal' } })).toEqual([]);
    const quiz = { title: 'Bird Quiz', content: { kind: 'quiz', questions: [{ text: 'Who made Angry Birds?', answers: ['Rovio', 'Me'], correct: 0 }] } };
    expect(gameNameProblems(quiz).map((p) => p.name)).toEqual(['Angry Birds', 'Rovio']);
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
