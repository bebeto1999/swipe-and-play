import { describe, expect, it } from 'vitest';
import { COMMENT_MODEL } from './commentFilter';
import { GAME_TEXT_QUESTIONS, gameTextInput, gameTexts, screenGameText, TextModelUnavailable } from './gameText';
import { cleanCommentAnswer, fakeAi } from './testing';

describe('the publish text filter (v1.2 step 1)', () => {
  it('groups a game’s words: the title (with a text slot saying the same), then the other words once each', () => {
    expect(gameTexts({ title: ' Ice Dash ', texts: { title: 'Ice Dash', gameover: 'Ouch!', cheer: 'Ouch!', win: ' ' } })).toEqual({ title: ['Ice Dash'], words: ['Ouch!'] });
    expect(gameTexts({ title: '', texts: null })).toEqual({ title: [], words: [] });
  });

  it('asks the comment filter’s six questions about the words only', () => {
    const input = gameTextInput(['Ice Dash']);
    expect(Object.keys(GAME_TEXT_QUESTIONS)).toEqual(['insult', 'hate', 'sexual', 'contact', 'selfharm', 'threat']);
    expect(input).toMatchObject({ model: 'clef', state: { text: 'Ice Dash' } });
  });

  it('refuses by the word list and patterns first, with no model call', async () => {
    const ai = fakeAi(cleanCommentAnswer());
    expect(await screenGameText(ai, { title: 'Ice Dash', texts: { gameover: 'dm me on discord' } })).toMatchObject({ passed: false, field: 'words', model: 'words', calls: 0 });
    expect(await screenGameText(ai, { title: 'www.example.com', texts: {} })).toMatchObject({ passed: false, field: 'title' });
    expect(ai.run).not.toHaveBeenCalled();
  });

  it('then one model call per group, the title first; a flag or an unreadable answer refuses (fail closed)', async () => {
    const clean = fakeAi(cleanCommentAnswer());
    expect(await screenGameText(clean, { title: 'Ice Dash', texts: { gameover: 'Ouch!' } })).toEqual({ passed: true, calls: 2 });
    expect(clean.run.mock.calls.map((call) => call[0])).toEqual([COMMENT_MODEL, COMMENT_MODEL]);
    expect(await screenGameText(fakeAi(cleanCommentAnswer({ sexual: { type: 'noul', noul: 0.8 } })), { title: 'Ice Dash' })).toMatchObject({ passed: false, field: 'title', flags: ['sexual'] });
    expect(await screenGameText(fakeAi({ nothing: true }), { title: 'Ice Dash' })).toMatchObject({ passed: false, flags: ['uncertain'] });
  });

  it('a model out of reach decides nothing: it throws, and the function answers unavailable', async () => {
    await expect(screenGameText(fakeAi(new Error('down')), { title: 'Ice Dash' })).rejects.toBeInstanceOf(TextModelUnavailable);
  });
});
