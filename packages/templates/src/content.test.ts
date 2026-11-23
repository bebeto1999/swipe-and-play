import { describe, expect, it } from 'vitest';
import { contentIssues, contentRunSeconds, contentTexts, starterContent, storyMap, STORY_ISSUE, type QuizContent, type StoryContent, type StoryScene } from './content';
import {
  addAnswer,
  addChoice,
  addQuestion,
  addScene,
  contentItemIssues,
  makeChoices,
  makeEnding,
  markCorrect,
  moveQuestion,
  moveScene,
  newSceneId,
  plainContentIssue,
  removeAnswer,
  removeChoice,
  removeQuestion,
  removeScene,
  setAnswerText,
  setChoice,
  setQuestionText,
  setScene,
} from './contentEdit';
import { fieldIssues, starterGame, templateShape, validateCreatorGame, withDerivedLength } from './editor';
import { validateGame, type Game } from './game';
import { MANIFESTS, quiz, story, tapTiming } from './manifests/index';
import { randomGame } from './random';
import { describeIssues, validateManifest, type Issue } from './validation';
import { checkLength, expectedRunSeconds } from './vocabulary';

const quizSpec = quiz.content!.kind === 'quiz' ? quiz.content! : (null as never);
const storySpec = story.content!.kind === 'story' ? story.content! : (null as never);
const q = (text: string, answers: string[], correct = 0) => ({ text, answers, correct });
const quizGame = (questions: QuizContent['questions'], params: Game['params'] = {}): Game => ({ ...starterGame(quiz, { id: 'q-test', creator: 'a guest' }), params, content: { kind: 'quiz', questions } });
const scene = (id: string, extra: Partial<StoryScene> = {}): StoryScene => ({ id, place: 'outside', text: `Scene ${id}`, ...extra });
const go = (...to: string[]) => to.map((t, i) => ({ text: `Choice ${i + 1}`, to: t }));
const storyGame = (scenes: StoryScene[], params: Game['params'] = {}): Game => ({ ...starterGame(story, { id: 's-test', creator: 'a guest' }), params, content: { kind: 'story', scenes } });
const issuesOf = (game: Game): Issue[] => {
  const v = validateGame(game.template === 'quiz' ? quiz : story, game);
  return v.ok ? [] : v.issues;
};
const paths = (game: Game) => issuesOf(game).map((i) => i.path);

// A small sound story: start → a or b; a → good; b → loops back to the start or ends.
const SOUND: StoryScene[] = [
  scene('s1', { choices: go('s2', 's3') }),
  scene('s2', { choices: go('s4', 's1') }),
  scene('s3', { who: 'friend', choices: go('s1', 's5') }),
  scene('s4', { place: 'inside', ending: 'good' }),
  scene('s5', { place: 'night', ending: 'other' }),
];

describe('the text templates’ manifests (v1.2 step 2)', () => {
  it('are valid, tap only, with their content spec pointing at real params and picture slots', () => {
    for (const m of [quiz, story]) {
      const v = validateManifest(m);
      expect(v.ok, v.ok ? '' : describeIssues(v.issues)).toBe(true);
      expect(m.inputs).toEqual(['tap']);
      expect(m.levels).toEqual({ min: 1, max: 1 });
    }
    expect(storySpec.places.every((id) => story.assetSlots.some((s) => s.id === id && s.kind === 'image'))).toBe(true);
    const broken = validateManifest({ ...story, content: { ...storySpec, places: ['outside', 'choose'], timer: 'typing' } });
    expect(broken.ok ? [] : broken.issues.map((i) => i.path)).toEqual(['content.timer', 'content.places[1]']);
    // An action template takes no content, and a text template needs its own kind.
    const tap = randomGame(tapTiming, 1);
    expect(contentIssues(tapTiming, { ...tap, content: { kind: 'quiz', questions: [] } })).toEqual([{ path: 'content', message: 'this template takes no content' }]);
    expect(contentIssues(quiz, { params: {} }).map((i) => i.path)).toEqual(['content']);
    expect(contentIssues(quiz, { params: {}, content: { kind: 'story', scenes: [] } }).map((i) => i.path)).toEqual(['content.kind']);
  });

  it('keep every game well under the size cap and a full run under five minutes', () => {
    const biggest = quizGame(Array.from({ length: quizSpec.questions.max }, () => q('x'.repeat(quizSpec.questionMax), ['a', 'b', 'c', 'd'].map((l) => l.repeat(quizSpec.answerMax)))), { timer: 25 });
    const sized = withDerivedLength(quiz, biggest);
    expect(sized.length).toBe('medium');
    expect(validateCreatorGame(quiz, sized).ok).toBe(true);
    expect(new TextEncoder().encode(JSON.stringify(biggest)).length).toBeLessThan(8 * 1024);
    expect(contentRunSeconds(quiz, biggest)).toBeLessThanOrEqual(300);
  });
});

describe('a quiz’s content', () => {
  it('passes with 2 to 10 questions of 2 to 4 distinct answers, one marked right', () => {
    expect(paths(quizGame([q('Which is a fruit?', ['Apple', 'Brick']), q('2 + 2?', ['3', '4', '5', '22'], 1)]))).toEqual([]);
  });

  it('names what is wrong per question and answer', () => {
    const game = quizGame([q(' ', ['Yes', 'yes ']), q('A?', ['Only one']), q('B?', ['x', ''], 5), q('C'.repeat(101), ['x', 'y'])]);
    expect(paths(game)).toEqual(['content.questions[0].text', 'content.questions[0].answers[1]', 'content.questions[1].answers', 'content.questions[2].answers[1]', 'content.questions[2].correct', 'content.questions[3].text']);
    expect(paths(quizGame([q('Alone?', ['a', 'b'])]))).toEqual(['content.questions']);
  });

  it('paces by questions times the timer plus the reveal, and the length follows', () => {
    const game = quizGame([q('A?', ['x', 'y']), q('B?', ['x', 'y']), q('C?', ['x', 'y'])], { timer: 10 });
    expect(expectedRunSeconds(quiz, game.levels, game)).toBe(34.5);
    expect(checkLength(quiz, { ...game, length: 'short' }).verdict).toBe('ok');
    const long = quizGame(Array.from({ length: 6 }, (_, i) => q(`Q${i}?`, ['x', 'y'])), { timer: 20 });
    expect(contentRunSeconds(quiz, long)).toBe(129);
    expect(checkLength(quiz, { ...long, length: 'short' })).toMatchObject({ verdict: 'reject', message: expect.stringContaining('its questions run 129 s') });
    // The timer's default when the game leaves the param out.
    expect(contentRunSeconds(quiz, { ...game, params: {} })).toBe(3 * (12 + 1.5));
  });
});

describe('a story’s content is a graph', () => {
  it('passes when every scene is reached and every path can end, loops included', () => {
    expect(paths(storyGame(SOUND))).toEqual([]);
    const map = storyMap({ scenes: SOUND });
    expect(map).toMatchObject({ endings: 2, good: 1, deepest: 3 });
    expect(map.scenes.map((s) => s.depth)).toEqual([0, 1, 1, 2, 2]);
  });

  it('refuses a choice that leads to no scene', () => {
    const scenes = SOUND.map((s) => (s.id === 's2' ? { ...s, choices: go('s4', 'nowhere') } : s));
    expect(issuesOf(storyGame(scenes))).toEqual([{ path: 'content.scenes[1].choices[1].to', message: STORY_ISSUE.missingTarget }]);
    expect(paths(storyGame(SOUND.map((s) => (s.id === 's1' ? { ...s, choices: [{ text: 'Go', to: '' }, { text: 'Stay', to: 's3' }] } : s))))).toContain('content.scenes[0].choices[0].to');
  });

  it('refuses a scene no choice reaches from the start', () => {
    const scenes = [...SOUND, scene('s6', { ending: 'good' })];
    expect(issuesOf(storyGame(scenes))).toEqual([{ path: 'content.scenes[5]', message: STORY_ISSUE.unreachable }]);
  });

  it('refuses a dead end: a loop with no way out to an ending', () => {
    const scenes: StoryScene[] = [scene('s1', { choices: go('s2', 's4') }), scene('s2', { choices: go('s3', 's3') }), scene('s3', { choices: go('s2', 's2') }), scene('s4', { ending: 'good' }), scene('s5', { ending: 'other' })];
    const issues = issuesOf(storyGame(scenes));
    expect(issues).toContainEqual({ path: 'content.scenes[1]', message: STORY_ISSUE.noEnding });
    expect(issues).toContainEqual({ path: 'content.scenes[2]', message: STORY_ISSUE.noEnding });
    expect(issues).toContainEqual({ path: 'content.scenes[4]', message: STORY_ISSUE.unreachable });
  });

  it('wants enough endings, one of them good, and endings without choices', () => {
    const noGood = SOUND.map((s) => (s.ending ? { ...s, ending: 'other' as const } : s));
    expect(issuesOf(storyGame(noGood))).toEqual([{ path: 'content.scenes', message: STORY_ISSUE.noGood }]);
    const one: StoryScene[] = [scene('s1', { choices: go('s2', 's3') }), scene('s2', { choices: go('s3', 's1') }), scene('s3', { ending: 'good' })];
    expect(issuesOf(storyGame(one)).map((i) => i.message)).toEqual([`${STORY_ISSUE.tooFewEndings}: at least 2, has 1`]);
    const chatty = SOUND.map((s) => (s.id === 's4' ? { ...s, choices: go('s1', 's2') } : s));
    expect(paths(storyGame(chatty))).toEqual(['content.scenes[3].choices']);
  });

  it('checks places, characters, words and the choice count against the spec', () => {
    const scenes = SOUND.map((s, i) => (i === 0 ? { ...s, place: 'moon', who: 'dragon', text: '', choices: go('s2') } : i === 1 ? { ...s, text: 'x'.repeat(141) } : s));
    expect(paths(storyGame(scenes))).toEqual(['content.scenes[0].place', 'content.scenes[0].who', 'content.scenes[0].text', 'content.scenes[0].choices', 'content.scenes[1].text', 'content.scenes[2]', 'content.scenes[4]']);
  });

  it('paces by the deepest ending times a scene’s seconds (the timer’s plus the turn, else reading time)', () => {
    expect(contentRunSeconds(story, storyGame(SOUND, { timer: 10 }))).toBe(3 * 11);
    expect(contentRunSeconds(story, storyGame(SOUND, { timer: 0 }))).toBe(3 * storySpec.read);
    expect(contentRunSeconds(story, storyGame(SOUND))).toBe(3 * 16);
  });
});

describe('randomGame and the starter draft for the text templates', () => {
  it('randomGame makes valid quizzes and stories for many seeds, the length from the content', () => {
    for (const m of [quiz, story]) {
      for (let seed = 0; seed < 200; seed += 1) {
        const game = randomGame(m, seed);
        const v = validateGame(m, game);
        expect(v.ok, v.ok ? '' : `${m.id} ${seed}: ${describeIssues(v.issues)}`).toBe(true);
        expect(game.content?.kind).toBe(m.id);
      }
    }
    expect(randomGame(quiz, 7)).toEqual(randomGame(quiz, 7));
    // The action templates' games are unchanged: no content.
    expect(randomGame(tapTiming, 7).content).toBeUndefined();
  });

  it('the starter draft is a valid creator game: two questions, or three scenes with two endings', () => {
    for (const m of [quiz, story]) {
      const game = starterGame(m, { id: `draft-${m.id}`, creator: 'a guest' });
      const v = validateCreatorGame(m, game);
      expect(v.ok, v.ok ? '' : describeIssues(v.issues)).toBe(true);
    }
    expect((starterContent(quizSpec) as QuizContent).questions).toHaveLength(2);
    expect(storyMap(starterContent(storySpec) as StoryContent)).toMatchObject({ endings: 2, good: 1, deepest: 2 });
  });

  it('templateShape carries the content limits and the timer default for the server', () => {
    expect(templateShape(quiz).content).toEqual({ ...quizSpec, timerDefault: 12 });
    expect(templateShape(story).content).toEqual({ ...storySpec, timerDefault: 15 });
    expect(templateShape(tapTiming)).not.toHaveProperty('content');
    for (const m of MANIFESTS) expect(JSON.parse(JSON.stringify(templateShape(m)))).toEqual(templateShape(m));
  });
});

describe('every word of the content, for the publish filter', () => {
  it('walks questions then their answers, scenes then their choices, in order, trimmed, nothing else', () => {
    expect(contentTexts({ kind: 'quiz', questions: [q(' First? ', ['a', ' ', 'b']), q('Second?', ['c', 'd'])] })).toEqual(['First?', 'a', 'b', 'Second?', 'c', 'd']);
    expect(contentTexts({ kind: 'story', scenes: SOUND.slice(0, 2) })).toEqual(['Scene s1', 'Choice 1', 'Choice 2', 'Scene s2', 'Choice 1', 'Choice 2']);
    expect(contentTexts(null)).toEqual([]);
    expect(contentTexts({ kind: 'other', questions: [q('x', ['y'])] })).toEqual([]);
  });
});

describe('the editor’s list operations', () => {
  const base: QuizContent = { kind: 'quiz', questions: [q('A?', ['a1', 'a2', 'a3'], 2), q('B?', ['b1', 'b2'])] };

  it('add, remove and reorder questions within the limits', () => {
    const added = addQuestion(quizSpec, base);
    expect(added?.questions[2]).toEqual({ text: '', answers: ['', ''], correct: 0 });
    expect(removeQuestion(quizSpec, base, 0), 'never below the minimum').toBeNull();
    expect(removeQuestion(quizSpec, added!, 0)?.questions.map((x) => x.text)).toEqual(['B?', '']);
    expect(moveQuestion(base, 1, 0)?.questions.map((x) => x.text)).toEqual(['B?', 'A?']);
    expect(moveQuestion(base, 0, 0)).toBeNull();
    let full: QuizContent | null = base;
    while (full && full.questions.length < quizSpec.questions.max) full = addQuestion(quizSpec, full);
    expect(full && addQuestion(quizSpec, full)).toBeNull();
    expect(setQuestionText(base, 1, 'Bee?')?.questions[1]?.text).toBe('Bee?');
  });

  it('add and remove answers, and mark the right one: the mark follows its answer', () => {
    expect(addAnswer(quizSpec, base, 0)?.questions[0]?.answers).toEqual(['a1', 'a2', 'a3', '']);
    expect(addAnswer(quizSpec, addAnswer(quizSpec, base, 0)!, 0)).toBeNull();
    expect(removeAnswer(quizSpec, base, 0, 0)?.questions[0]).toEqual({ text: 'A?', answers: ['a2', 'a3'], correct: 1 });
    expect(removeAnswer(quizSpec, base, 0, 2)?.questions[0]).toEqual({ text: 'A?', answers: ['a1', 'a2'], correct: 0 });
    expect(removeAnswer(quizSpec, base, 1, 0), 'two answers at least').toBeNull();
    expect(markCorrect(base, 1, 1)?.questions[1]?.correct).toBe(1);
    expect(markCorrect(base, 1, 0)).toBeNull();
    expect(setAnswerText(base, 1, 1, 'bee')?.questions[1]?.answers).toEqual(['b1', 'bee']);
  });

  it('add scenes and endings (from a choice too), remove and reorder them, edit choices', () => {
    const start: StoryContent = { kind: 'story', scenes: SOUND };
    expect(newSceneId(start)).toBe('s6');
    const ending = addScene(storySpec, start, { ending: 'good', place: 'night' });
    expect(ending?.scenes[5]).toEqual({ id: 's6', place: 'night', text: '', ending: 'good' });
    const branch = addScene(storySpec, start, { from: { scene: 1, choice: 1 } });
    expect(branch?.scenes[5]).toEqual({ id: 's6', place: 'outside', text: '', choices: [{ text: '', to: '' }, { text: '', to: '' }] });
    expect(branch?.scenes[1]?.choices?.[1]?.to).toBe('s6');
    // Removing a scene leaves the choices that led there pointing nowhere (said as an issue).
    const removed = removeScene(storySpec, start, 3)!;
    expect(removed.scenes.map((s) => s.id)).toEqual(['s1', 's2', 's3', 's5']);
    expect(removed.scenes[1]?.choices?.[0]?.to).toBe('');
    expect(moveScene(start, 2, 0)?.scenes[0]?.id).toBe('s3');
    expect(setScene(start, 2, { who: null })?.scenes[2]).not.toHaveProperty('who');
    expect(setScene(start, 0, { text: 'Hi', place: 'inside', who: 'hero' })?.scenes[0]).toMatchObject({ text: 'Hi', place: 'inside', who: 'hero' });
    expect(addChoice(storySpec, start, 0)?.scenes[0]?.choices).toHaveLength(3);
    expect(addChoice(storySpec, start, 3), 'an ending takes no choices').toBeNull();
    expect(removeChoice(storySpec, start, 0, 0), 'two choices at least').toBeNull();
    expect(setChoice(start, 0, 1, { to: 's2' })?.scenes[0]?.choices?.[1]?.to).toBe('s2');
    expect(makeEnding(start, 1, 'other')?.scenes[1]).toEqual({ id: 's2', place: 'outside', text: 'Scene s2', ending: 'other' });
    expect(makeChoices(storySpec, start, 3)?.scenes[3]).toEqual({ id: 's4', place: 'inside', text: 'Scene s4', choices: [{ text: '', to: '' }, { text: '', to: '' }] });
    expect(makeChoices(storySpec, start, 0)).toBeNull();
  });

  it('says every content issue in plain words, item by item', () => {
    const bad = storyGame([...SOUND.map((s) => (s.id === 's2' ? { ...s, text: '', choices: go('s4', 'gone') } : s)), scene('s6', { ending: 'good' })]);
    const v = validateCreatorGame(story, bad);
    const issues = v.ok ? [] : v.issues;
    const words = issues.map((issue) => plainContentIssue(story, issue));
    expect(words).toEqual(['Write scene 2.', 'Pick where choice 2 of scene 2 leads.', 'No choice leads to scene 6 yet.']);
    expect(fieldIssues(story, issues).content).toEqual(words);
    const byScene = contentItemIssues(issues, 'scenes');
    expect([...byScene.keys()]).toEqual([1, 5]);
    const quizWords = issuesOf(quizGame([q('', ['a', 'a']), q('B?', ['x', 'y'], 3)])).map((issue) => plainContentIssue(quiz, issue));
    expect(quizWords).toEqual(['Write question 1.', 'Answer 2 of question 1 is the same as another one.', 'Mark the right answer of question 2.']);
    expect(plainContentIssue(story, { path: 'content.scenes[0]', message: STORY_ISSUE.noEnding })).toBe('Scene 1 never leads to an ending.');
    expect(plainContentIssue(story, { path: 'content.scenes', message: STORY_ISSUE.noGood })).toBe('Mark at least one ending as good.');
  });
});
