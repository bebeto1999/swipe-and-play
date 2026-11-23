import { describe, expect, it } from 'vitest';
import { COMMENT_MODEL } from './commentFilter';
import { GAME_TEXT_CALL_MAX_CHARS, GAME_TEXT_QUESTIONS, gameTextInput, gameTexts, screenGameText, textCalls, TextModelUnavailable } from './gameText';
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

describe('the publish text filter reads the text templates’ words too (v1.2 step 2)', () => {
  const quiz = { kind: 'quiz', questions: [{ text: 'Which planet is red?', answers: ['Mars', 'Venus'], correct: 0 }, { text: ' Two? ', answers: ['Mars', 'Yes'], correct: 1 }] };
  const story = { kind: 'story', scenes: [{ id: 's1', place: 'outside', text: 'A key on the sand.', choices: [{ text: 'Take it', to: 's2' }, { text: 'Leave it', to: 's3' }] }, { id: 's2', place: 'inside', text: 'It opens a door.', ending: 'good' }] };

  it('walks the text slots by id, then every question and its answers, every scene and its choices, in order, each once', () => {
    expect(gameTexts({ title: 'Space Quiz', texts: { perfect: 'Wow!', title: 'Space Quiz' }, content: quiz })).toEqual({ title: ['Space Quiz'], words: ['Wow!', 'Which planet is red?', 'Mars', 'Venus', 'Two?', 'Yes'] });
    expect(gameTexts({ title: 'Key', texts: { 'the-end': 'The end', 'good-end': 'Yay' }, content: story }).words).toEqual(['Yay', 'The end', 'A key on the sand.', 'Take it', 'Leave it', 'It opens a door.']);
    expect(gameTexts({ title: 'X', content: { kind: 'quiz', questions: 'nope' } }).words).toEqual([]);
  });

  it('refuses a question, an answer, a scene or a choice by the word list before any model call', async () => {
    const ai = fakeAi(cleanCommentAnswer());
    const bad = { ...quiz, questions: [...quiz.questions, { text: 'Add me on snapchat?', answers: ['Ok', 'No'], correct: 0 }] };
    expect(await screenGameText(ai, { title: 'Quiz', content: bad })).toMatchObject({ passed: false, field: 'words', calls: 0 });
    const choice = { ...story, scenes: [{ ...story.scenes[0], choices: [{ text: 'dm me', to: 's2' }, { text: 'Leave', to: 's3' }] }] };
    expect(await screenGameText(ai, { title: 'Key', content: choice })).toMatchObject({ passed: false, field: 'words' });
    expect(ai.run).not.toHaveBeenCalled();
  });

  it('a full quiz or story stays two model calls; longer words are cut into calls of at most the cap, nothing left out', async () => {
    const big = { kind: 'quiz', questions: Array.from({ length: 10 }, (_, i) => ({ text: `${'q'.repeat(96)} ${i}?`, answers: ['a', 'b', 'c', 'd'].map((l) => `${l.repeat(28)} ${i}`), correct: 0 })) };
    const clean = fakeAi(cleanCommentAnswer());
    expect(await screenGameText(clean, { title: 'Big', texts: { perfect: 'Yes!' }, content: big })).toEqual({ passed: true, calls: 2 });
    const lines = Array.from({ length: 30 }, (_, i) => `${'w'.repeat(190)} ${i}`);
    const calls = textCalls(lines, 1000);
    expect(calls.flat()).toEqual(lines);
    for (const call of calls) expect(call.join('\n').length).toBeLessThanOrEqual(1000);
    expect(textCalls(['x'.repeat(2500)], 1000).flat().join('')).toBe('x'.repeat(2500));
    expect(GAME_TEXT_CALL_MAX_CHARS).toBeGreaterThanOrEqual(3000);
  });
});
