import { SCENE_ID_PATTERN, STORY_ISSUE, type QuizContent, type QuizQuestion, type QuizSpec, type StoryChoice, type StoryContent, type StoryEnding, type StoryScene, type StorySpec } from './content';
import type { TemplateManifest } from './manifest';
import type { Issue } from './validation';

/**
 * The editor's list operations on a text template's content (v1.2 step 2, `crtmpl2`), pure like the level
 * list's (`addLevel`...): each returns the new content, or null when the manifest's limits refuse it (a
 * question past the maximum, the last answer allowed removed...). They keep the draft's shape; what is
 * still to write (an empty question, a choice that leads nowhere yet) is said by `contentIssues` in plain
 * words (`plainContentIssue`), next to the item it is about.
 */

export interface ListRules {
  min: number;
  max: number;
  count: number;
  canAdd: boolean;
  canRemove: boolean;
}

const rules = (range: { min: number; max: number }, count: number): ListRules => ({ min: range.min, max: range.max, count, canAdd: count < range.max, canRemove: count > range.min });

function moved<T>(list: readonly T[], from: number, to: number): T[] | null {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return null;
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item === undefined) return null;
  next.splice(to, 0, item);
  return next;
}

// ---- Quiz ----------------------------------------------------------------------------------------

/** What the question list may do next. */
export const questionRules = (spec: QuizSpec, content: QuizContent): ListRules => rules(spec.questions, content.questions.length);
/** What a question's answer list may do next. */
export const answerRules = (spec: QuizSpec, question: QuizQuestion): ListRules => rules(spec.answers, question.answers.length);

const withQuestion = (content: QuizContent, i: number, change: (q: QuizQuestion) => QuizQuestion | null): QuizContent | null => {
  const q = content.questions[i];
  if (!q) return null;
  const next = change(q);
  return next ? { ...content, questions: content.questions.map((item, k) => (k === i ? next : item)) } : null;
};

/** A new empty question at the end (as many empty answers as the minimum, the first marked right); null at the maximum. */
export function addQuestion(spec: QuizSpec, content: QuizContent): QuizContent | null {
  if (!questionRules(spec, content).canAdd) return null;
  return { ...content, questions: [...content.questions, { text: '', answers: Array.from({ length: spec.answers.min }, () => ''), correct: 0 }] };
}

export function removeQuestion(spec: QuizSpec, content: QuizContent, i: number): QuizContent | null {
  if (!questionRules(spec, content).canRemove || !content.questions[i]) return null;
  return { ...content, questions: content.questions.filter((_, k) => k !== i) };
}

export function moveQuestion(content: QuizContent, from: number, to: number): QuizContent | null {
  const questions = moved(content.questions, from, to);
  return questions ? { ...content, questions } : null;
}

export const setQuestionText = (content: QuizContent, i: number, text: string): QuizContent | null => withQuestion(content, i, (q) => ({ ...q, text }));

/** A new empty answer at the end of question `i`; null at the maximum. */
export const addAnswer = (spec: QuizSpec, content: QuizContent, i: number): QuizContent | null =>
  withQuestion(content, i, (q) => (answerRules(spec, q).canAdd ? { ...q, answers: [...q.answers, ''] } : null));

/** Question `i` without answer `j`; the right answer's mark stays on the same answer (the first one when it was this one). Null at the minimum. */
export const removeAnswer = (spec: QuizSpec, content: QuizContent, i: number, j: number): QuizContent | null =>
  withQuestion(content, i, (q) => {
    if (!answerRules(spec, q).canRemove || j < 0 || j >= q.answers.length) return null;
    const correct = j === q.correct ? 0 : j < q.correct ? q.correct - 1 : q.correct;
    return { ...q, answers: q.answers.filter((_, k) => k !== j), correct };
  });

export const setAnswerText = (content: QuizContent, i: number, j: number, text: string): QuizContent | null =>
  withQuestion(content, i, (q) => (j >= 0 && j < q.answers.length ? { ...q, answers: q.answers.map((a, k) => (k === j ? text : a)) } : null));

/** Answer `j` marked as question `i`'s right one; null when it already is or does not exist. */
export const markCorrect = (content: QuizContent, i: number, j: number): QuizContent | null =>
  withQuestion(content, i, (q) => (j >= 0 && j < q.answers.length && j !== q.correct ? { ...q, correct: j } : null));

// ---- Story ---------------------------------------------------------------------------------------

/** What the scene list may do next. */
export const sceneRules = (spec: StorySpec, content: StoryContent): ListRules => rules(spec.scenes, content.scenes.length);
/** What a scene's choice list may do next (an ending takes none). */
export const choiceRules = (spec: StorySpec, scene: StoryScene): ListRules => {
  const r = rules(spec.choices, scene.choices?.length ?? 0);
  return scene.ending ? { ...r, canAdd: false, canRemove: false } : r;
};

/** A scene id no scene has yet (`s1`, `s2`...). */
export function newSceneId(content: Pick<StoryContent, 'scenes'>): string {
  const taken = new Set(content.scenes.map((s) => s.id));
  let n = content.scenes.length + 1;
  while (taken.has(`s${n}`)) n += 1;
  const id = `s${n}`;
  return SCENE_ID_PATTERN.test(id) ? id : `x${n % 1000}`;
}

const withScene = (content: StoryContent, i: number, change: (s: StoryScene) => StoryScene | null): StoryContent | null => {
  const scene = content.scenes[i];
  if (!scene) return null;
  const next = change(scene);
  return next ? { ...content, scenes: content.scenes.map((item, k) => (k === i ? next : item)) } : null;
};

const emptyChoices = (count: number): StoryChoice[] => Array.from({ length: count }, () => ({ text: '', to: '' }));

export interface AddSceneOptions {
  /** An ending of this kind instead of a scene with choices. */
  ending?: StoryEnding;
  /** The new scene's place (the first place by default). */
  place?: string;
  /** The choice that leads to the new scene (`scene` index, `choice` index). */
  from?: { scene: number; choice: number };
}

/** A new scene at the end (empty words, empty choices, or an ending); null at the maximum. */
export function addScene(spec: StorySpec, content: StoryContent, options: AddSceneOptions = {}): StoryContent | null {
  if (!sceneRules(spec, content).canAdd) return null;
  const id = newSceneId(content);
  const place = options.place && spec.places.includes(options.place) ? options.place : (spec.places[0] ?? 'place');
  const scene: StoryScene = options.ending ? { id, place, text: '', ending: options.ending } : { id, place, text: '', choices: emptyChoices(spec.choices.min) };
  let scenes = [...content.scenes, scene];
  const from = options.from;
  if (from) {
    const source = scenes[from.scene];
    if (!source?.choices?.[from.choice]) return null;
    scenes = scenes.map((s, k) => (k === from.scene ? { ...s, choices: (s.choices ?? []).map((c, j) => (j === from.choice ? { ...c, to: id } : c)) } : s));
  }
  return { ...content, scenes };
}

/** The story without scene `i`; every choice that led there now leads nowhere (an issue to fix). Null at the minimum. */
export function removeScene(spec: StorySpec, content: StoryContent, i: number): StoryContent | null {
  const gone = content.scenes[i];
  if (!sceneRules(spec, content).canRemove || !gone) return null;
  const scenes = content.scenes.filter((_, k) => k !== i).map((s) => (s.choices?.some((c) => c.to === gone.id) ? { ...s, choices: s.choices.map((c) => (c.to === gone.id ? { ...c, to: '' } : c)) } : s));
  return { ...content, scenes };
}

/** Scene `from` moved to `to` (moving a scene to the top makes it the start). */
export function moveScene(content: StoryContent, from: number, to: number): StoryContent | null {
  const scenes = moved(content.scenes, from, to);
  return scenes ? { ...content, scenes } : null;
}

/** Scene `i`'s words, place or character (`who: null` takes the character away). */
export const setScene = (content: StoryContent, i: number, patch: { text?: string; place?: string; who?: string | null }): StoryContent | null =>
  withScene(content, i, (s) => {
    const next: StoryScene = { ...s, ...(patch.text !== undefined ? { text: patch.text } : {}), ...(patch.place !== undefined ? { place: patch.place } : {}) };
    if (patch.who === null) delete next.who;
    else if (patch.who !== undefined) next.who = patch.who;
    return next;
  });

export const addChoice = (spec: StorySpec, content: StoryContent, i: number): StoryContent | null =>
  withScene(content, i, (s) => (choiceRules(spec, s).canAdd ? { ...s, choices: [...(s.choices ?? []), { text: '', to: '' }] } : null));

export const removeChoice = (spec: StorySpec, content: StoryContent, i: number, j: number): StoryContent | null =>
  withScene(content, i, (s) => (choiceRules(spec, s).canRemove && s.choices?.[j] ? { ...s, choices: s.choices.filter((_, k) => k !== j) } : null));

export const setChoice = (content: StoryContent, i: number, j: number, patch: Partial<StoryChoice>): StoryContent | null =>
  withScene(content, i, (s) => (s.choices?.[j] ? { ...s, choices: s.choices.map((c, k) => (k === j ? { ...c, ...patch } : c)) } : null));

/** Scene `i` as an ending of this kind (its choices go); null when it already is that ending. */
export const makeEnding = (content: StoryContent, i: number, ending: StoryEnding): StoryContent | null =>
  withScene(content, i, (s) => {
    if (s.ending === ending) return null;
    const next: StoryScene = { ...s, ending };
    delete next.choices;
    return next;
  });

/** Ending `i` as a scene with choices again (as many empty choices as the minimum); null when it is not an ending. */
export const makeChoices = (spec: StorySpec, content: StoryContent, i: number): StoryContent | null =>
  withScene(content, i, (s) => {
    if (!s.ending) return null;
    const next: StoryScene = { ...s, choices: emptyChoices(spec.choices.min) };
    delete next.ending;
    return next;
  });

// ---- Plain words -----------------------------------------------------------------------------------

const range = (r: { min: number; max: number }) => (r.max === r.min + 1 ? `${r.min} or ${r.max}` : `${r.min} to ${r.max}`);

/** One content issue in plain words for the creator (`fieldIssues` routes every `content` path here). */
export function plainContentIssue(manifest: Pick<TemplateManifest, 'content'>, issue: Issue): string {
  const spec = manifest.content;
  if (!spec) return 'This template has no questions or scenes.';
  const path = issue.path;
  if (path === 'content' || path === 'content.kind') return /takes no content/.test(issue.message) ? 'This template has no questions or scenes.' : `Add your ${spec.label.toLowerCase()}.`;
  if (spec.kind === 'quiz') {
    if (path === 'content.questions') return `A quiz has ${range(spec.questions)} questions.`;
    const m = /^content\.questions\[(\d+)\](?:\.(text|answers|correct))?(?:\[(\d+)\])?/.exec(path);
    if (!m) return `Check the questions: ${issue.message}.`;
    const q = Number(m[1]) + 1;
    const what = m[2];
    if (what === 'text') return /missing/.test(issue.message) ? `Write question ${q}.` : `Question ${q} takes up to ${spec.questionMax} letters.`;
    if (what === 'answers' && m[3] !== undefined) {
      const a = Number(m[3]) + 1;
      if (/missing/.test(issue.message)) return `Write answer ${a} of question ${q}.`;
      if (/same answer/.test(issue.message)) return `Answer ${a} of question ${q} is the same as another one.`;
      return `Answers take up to ${spec.answerMax} letters.`;
    }
    if (what === 'answers') return `Question ${q} needs ${range(spec.answers)} answers.`;
    if (what === 'correct') return `Mark the right answer of question ${q}.`;
    return `Check question ${q}.`;
  }
  if (path === 'content.scenes') {
    if (issue.message.startsWith(STORY_ISSUE.tooFewEndings)) return `A story needs at least ${spec.endings.min} endings.`;
    if (issue.message === STORY_ISSUE.noGood) return 'Mark at least one ending as good.';
    if (/endings/.test(issue.message)) return `A story has at most ${spec.endings.max} endings.`;
    return `A story has ${range(spec.scenes)} scenes.`;
  }
  const m = /^content\.scenes\[(\d+)\](?:\.(id|place|who|text|choices))?(?:\[(\d+)\])?(?:\.(text|to))?/.exec(path);
  if (!m) return `Check the scenes: ${issue.message}.`;
  const n = Number(m[1]) + 1;
  const what = m[2];
  if (!what) return issue.message === STORY_ISSUE.unreachable ? `No choice leads to scene ${n} yet.` : `Scene ${n} never leads to an ending.`;
  if (what === 'id') return `Scene ${n} has the same name as another scene.`;
  if (what === 'place') return `Pick a place for scene ${n}.`;
  if (what === 'who') return `Pick a character for scene ${n}, or none.`;
  if (what === 'text') return /missing/.test(issue.message) ? `Write scene ${n}.` : `Scene ${n} takes up to ${spec.textMax} letters.`;
  if (m[3] === undefined) return /an ending has no choices/.test(issue.message) ? 'An ending has no choices.' : `Scene ${n} needs ${range(spec.choices)} choices, or make it an ending.`;
  const c = Number(m[3]) + 1;
  if (m[4] === 'to') return `Pick where choice ${c} of scene ${n} leads.`;
  return /missing/.test(issue.message) ? `Write choice ${c} of scene ${n}.` : `Choices take up to ${spec.choiceMax} letters.`;
}

/** The issues of one content item (`content.questions[2]`, `content.scenes[0]`), the list's own (`content.questions`) under `-1`. */
export function contentItemIssues(issues: readonly Issue[], list: 'questions' | 'scenes'): Map<number, Issue[]> {
  const out = new Map<number, Issue[]>();
  const pattern = new RegExp(`^content\\.${list}(?:\\[(\\d+)\\])?`);
  for (const issue of issues) {
    const m = pattern.exec(issue.path);
    if (!m && issue.path !== 'content') continue;
    const key = m?.[1] !== undefined ? Number(m[1]) : -1;
    const bucket = out.get(key) ?? [];
    bucket.push(issue);
    out.set(key, bucket);
  }
  return out;
}
