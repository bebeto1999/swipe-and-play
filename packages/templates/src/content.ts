import { z } from 'zod';
import type { Issue } from './validation';

/**
 * Content (v1.2 step 2, `crtmpl2`): the list-shaped words of a text-driven template, beside the slots,
 * texts and params every template has. A manifest that makes such games declares a `content` spec (the
 * limits); a game of it carries `content` (the data). Two kinds, a discriminated union on `kind`:
 *
 * - `quiz`: questions in play order, each with 2 to 4 answers (the manifest's `answers` range) and the
 *   index of the one right answer. The seconds per question are a number param (`timer`); the run is
 *   `questions × (timer + reveal)`.
 * - `story`: scenes, the first one the start. A scene shows one of the template's place pictures
 *   (`places`: image slot ids), an optional character (`characters`), its words, and either 2 or 3 choices
 *   (`to`: another scene's id) or an ending (`good` or `other`). It is checked as a graph: every choice
 *   leads to a scene that exists, every scene can be reached from the start, and from every scene an
 *   ending can still be reached (a loop is fine while a way out exists); at least `endings.min` endings,
 *   one of them good. The run is the deepest ending's distance from the start, in scenes, times a scene's
 *   seconds (the timer's when there is one, else `read`).
 *
 * Plain data, small by construction (the manifest caps every list and every text), checked by
 * `contentIssues` inside `validateGame`, mirrored as far as SQL can in `private.creator_game_issue`
 * (`templateShape(manifest).content`). A new content kind is a new member here, a `CONTENT_CONTROLS`
 * entry in `editor.ts` (it does not compile without one) and a template that plays it.
 */

const Label = z.string().min(1).max(40);
const SlotRef = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, 'a slot or param id');
const range = (lo: number, hi: number) => z.strictObject({ min: z.number().int().min(lo).max(hi), max: z.number().int().min(lo).max(hi) });

export const QuizSpecSchema = z.strictObject({
  kind: z.literal('quiz'),
  /** The editor section's head ("Questions"). */
  label: Label,
  questions: range(1, 20),
  answers: range(2, 6),
  /** The longest question and answer, in characters. */
  questionMax: z.number().int().min(10).max(200),
  answerMax: z.number().int().min(4).max(60),
  /** The number param that holds the seconds per question. */
  timer: SlotRef,
  /** Seconds the right answer shows after each question. */
  reveal: z.number().min(0).max(5),
});

export const StorySpecSchema = z.strictObject({
  kind: z.literal('story'),
  label: Label,
  scenes: range(2, 24),
  choices: range(1, 4),
  endings: range(1, 12),
  /** The longest scene text and choice, in characters. */
  textMax: z.number().int().min(10).max(300),
  choiceMax: z.number().int().min(4).max(60),
  /** The image slots a scene may show as its place, and as its character. */
  places: z.array(SlotRef).min(1).max(8),
  characters: z.array(SlotRef).max(8),
  /** The number param that holds the seconds to choose (0: no limit). */
  timer: SlotRef,
  /** A scene's seconds in the pacing when there is no timer (reading time). */
  read: z.number().min(1).max(30),
  /** Seconds a choice takes to move on (the turn to the next scene). */
  turn: z.number().min(0).max(5),
});

export const ContentSpecSchema = z.discriminatedUnion('kind', [QuizSpecSchema, StorySpecSchema]);
export type QuizSpec = z.infer<typeof QuizSpecSchema>;
export type StorySpec = z.infer<typeof StorySpecSchema>;
export type ContentSpec = z.infer<typeof ContentSpecSchema>;
export type ContentKind = ContentSpec['kind'];
export const CONTENT_KINDS = ['quiz', 'story'] as const satisfies ReadonlyArray<ContentKind>;

/** How a story ends: a good ending (at least one per story) or another one. */
export const STORY_ENDINGS = ['good', 'other'] as const;
export type StoryEnding = (typeof STORY_ENDINGS)[number];

/** A scene's id: short, stable while the creator edits (choices point at it). */
export const SCENE_ID_PATTERN = /^[a-z][a-z0-9-]{0,15}$/;
export const SceneIdSchema = z.string().regex(SCENE_ID_PATTERN, 'a scene id is lower-case letters, digits and dashes, starting with a letter (up to 16)');

// The game side: the shapes, with loose outer bounds; the manifest's limits are checked by `contentIssues`.
export const QuizQuestionSchema = z.strictObject({
  text: z.string().max(400),
  answers: z.array(z.string().max(200)).max(8),
  /** The right answer's index in `answers`. */
  correct: z.number().int().min(0).max(7),
});
export const QuizContentSchema = z.strictObject({ kind: z.literal('quiz'), questions: z.array(QuizQuestionSchema).max(40) });

export const StoryChoiceSchema = z.strictObject({
  text: z.string().max(200),
  /** The scene it leads to ('' while the creator has not picked one: an issue). */
  to: z.string().max(16),
});
export const StorySceneSchema = z.strictObject({
  id: SceneIdSchema,
  /** One of the manifest's `places` (an image slot). */
  place: z.string().max(40),
  /** One of the manifest's `characters`, or none. */
  who: z.string().max(40).optional(),
  text: z.string().max(400),
  choices: z.array(StoryChoiceSchema).max(6).optional(),
  ending: z.enum(STORY_ENDINGS).optional(),
});
export const StoryContentSchema = z.strictObject({ kind: z.literal('story'), scenes: z.array(StorySceneSchema).max(40) });

export const GameContentSchema = z.discriminatedUnion('kind', [QuizContentSchema, StoryContentSchema]);
export type QuizQuestion = z.infer<typeof QuizQuestionSchema>;
export type QuizContent = z.infer<typeof QuizContentSchema>;
export type StoryChoice = z.infer<typeof StoryChoiceSchema>;
export type StoryScene = z.infer<typeof StorySceneSchema>;
export type StoryContent = z.infer<typeof StoryContentSchema>;
export type GameContent = z.infer<typeof GameContentSchema>;

/** What `contentIssues` needs of a manifest. */
export interface ContentManifest {
  content?: ContentSpec;
  params: ReadonlyArray<{ id: string; type: string; default: unknown }>;
}

/** What `contentIssues` needs of a game. */
export interface ContentGame {
  content?: GameContent;
  params: Readonly<Record<string, unknown>>;
}

/** The issue messages the editor tells apart (the graph's: shown on the story map as calm notes). */
export const STORY_ISSUE = {
  unreachable: 'no choice leads to this scene from the start',
  noEnding: 'this scene never leads to an ending',
  missingTarget: 'leads to a scene that is not there',
  tooFewEndings: 'needs more endings',
  noGood: 'no ending is marked good',
} as const;

const blank = (text: string) => text.trim().length === 0;

/** A story's graph, scene by scene: what can be reached from the start, what can still reach an ending. */
export interface StoryMapScene {
  id: string;
  index: number;
  /** The start, or reached from it through choices. */
  reachable: boolean;
  /** An ending can be reached from here (an ending reaches itself). */
  toEnding: boolean;
  ending?: StoryEnding;
  /** Indexes of this scene's choices that lead nowhere (no scene has that id). */
  missing: number[];
  /** Steps from the start (0 for the start), or -1 when it cannot be reached. */
  depth: number;
}

export interface StoryMap {
  scenes: StoryMapScene[];
  endings: number;
  good: number;
  /** The deepest ending that can be reached, in scenes from the start (the start counts 1); 0 when none. */
  deepest: number;
}

/** The graph of a story (the first scene is the start). Pure; any shape, never throws. */
export function storyMap(content: Pick<StoryContent, 'scenes'>): StoryMap {
  const scenes = content.scenes;
  const index = new Map<string, number>();
  scenes.forEach((scene, i) => {
    if (!index.has(scene.id)) index.set(scene.id, i);
  });
  const next = scenes.map((scene) => (scene.ending ? [] : (scene.choices ?? []).map((c) => index.get(c.to)).filter((i): i is number => i !== undefined)));
  const depth = scenes.map(() => -1);
  if (scenes.length) {
    depth[0] = 0;
    const queue = [0];
    while (queue.length) {
      const at = queue.shift() as number;
      for (const to of next[at] ?? []) {
        if ((depth[to] ?? -1) < 0) {
          depth[to] = (depth[at] ?? 0) + 1;
          queue.push(to);
        }
      }
    }
  }
  // Backwards from every ending: what can still reach one.
  const toEnding = scenes.map((scene) => scene.ending !== undefined);
  let grew = true;
  while (grew) {
    grew = false;
    next.forEach((targets, i) => {
      if (!toEnding[i] && targets.some((t) => toEnding[t])) {
        toEnding[i] = true;
        grew = true;
      }
    });
  }
  let endings = 0;
  let good = 0;
  let deepest = 0;
  const out = scenes.map((scene, i): StoryMapScene => {
    if (scene.ending) {
      endings += 1;
      if (scene.ending === 'good') good += 1;
      if ((depth[i] ?? -1) >= 0) deepest = Math.max(deepest, (depth[i] ?? 0) + 1);
    }
    const missing = scene.ending ? [] : (scene.choices ?? []).flatMap((c, j) => (index.has(c.to) ? [] : [j]));
    return { id: scene.id, index: i, reachable: (depth[i] ?? -1) >= 0, toEnding: toEnding[i] === true, ...(scene.ending ? { ending: scene.ending } : {}), missing, depth: depth[i] ?? -1 };
  });
  return { scenes: out, endings, good, deepest };
}

function numberParam(manifest: ContentManifest, game: ContentGame | undefined, id: string): number {
  const value = game?.params[id];
  if (typeof value === 'number') return value;
  const param = manifest.params.find((p) => p.id === id);
  return typeof param?.default === 'number' ? param.default : 0;
}

/**
 * The full run of a content game in seconds, tenths (the pacing `checkLength` uses for these templates),
 * or null when the manifest or the game has no content of the same kind.
 */
export function contentRunSeconds(manifest: ContentManifest, game: ContentGame): number | null {
  const spec = manifest.content;
  const content = game.content;
  if (!spec || !content || spec.kind !== content.kind) return null;
  if (spec.kind === 'quiz' && content.kind === 'quiz') {
    const timer = numberParam(manifest, game, spec.timer);
    return Math.round(content.questions.length * (timer + spec.reveal) * 10) / 10;
  }
  if (spec.kind === 'story' && content.kind === 'story') {
    const timer = numberParam(manifest, game, spec.timer);
    const perScene = timer > 0 ? timer + spec.turn : spec.read;
    const map = storyMap(content);
    const scenes = map.deepest || map.scenes.filter((s) => s.reachable).length;
    return Math.round(scenes * perScene * 10) / 10;
  }
  return null;
}

/**
 * What is wrong with a game's content against its manifest's spec (paths under `content`). A manifest
 * without a spec takes no content; one with a spec needs content of its kind.
 */
export function contentIssues(manifest: ContentManifest, game: ContentGame): Issue[] {
  const spec = manifest.content;
  const content = game.content;
  const issues: Issue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });
  if (!spec) {
    if (content !== undefined) add('content', 'this template takes no content');
    return issues;
  }
  if (!content) {
    add('content', `missing ${spec.label.toLowerCase()}`);
    return issues;
  }
  if (content.kind !== spec.kind) {
    add('content.kind', `this template's content is a ${spec.kind}, not a ${content.kind}`);
    return issues;
  }
  if (spec.kind === 'quiz' && content.kind === 'quiz') {
    const n = content.questions.length;
    if (n < spec.questions.min || n > spec.questions.max) add('content.questions', `needs between ${spec.questions.min} and ${spec.questions.max} questions, has ${n}`);
    content.questions.forEach((q, i) => {
      const at = `content.questions[${i}]`;
      if (blank(q.text)) add(`${at}.text`, 'missing question');
      else if (q.text.length > spec.questionMax) add(`${at}.text`, `the question is ${q.text.length} characters, max ${spec.questionMax}`);
      const count = q.answers.length;
      if (count < spec.answers.min || count > spec.answers.max) add(`${at}.answers`, `needs between ${spec.answers.min} and ${spec.answers.max} answers, has ${count}`);
      const seen = new Set<string>();
      q.answers.forEach((a, j) => {
        if (blank(a)) add(`${at}.answers[${j}]`, 'missing answer');
        else if (a.length > spec.answerMax) add(`${at}.answers[${j}]`, `the answer is ${a.length} characters, max ${spec.answerMax}`);
        else {
          const key = a.trim().toLowerCase();
          if (seen.has(key)) add(`${at}.answers[${j}]`, 'the same answer twice');
          seen.add(key);
        }
      });
      if (q.correct >= count) add(`${at}.correct`, 'no right answer is marked');
    });
    return issues;
  }
  if (spec.kind === 'story' && content.kind === 'story') {
    const n = content.scenes.length;
    if (n < spec.scenes.min || n > spec.scenes.max) add('content.scenes', `needs between ${spec.scenes.min} and ${spec.scenes.max} scenes, has ${n}`);
    const ids = new Set<string>();
    content.scenes.forEach((scene, i) => {
      const at = `content.scenes[${i}]`;
      if (ids.has(scene.id)) add(`${at}.id`, `duplicate scene id "${scene.id}"`);
      ids.add(scene.id);
      if (!spec.places.includes(scene.place)) add(`${at}.place`, `"${scene.place}" is not a place of this template`);
      if (scene.who !== undefined && !spec.characters.includes(scene.who)) add(`${at}.who`, `"${scene.who}" is not a character of this template`);
      if (blank(scene.text)) add(`${at}.text`, 'missing scene text');
      else if (scene.text.length > spec.textMax) add(`${at}.text`, `the scene text is ${scene.text.length} characters, max ${spec.textMax}`);
      const choices = scene.choices ?? [];
      if (scene.ending) {
        if (choices.length) add(`${at}.choices`, 'an ending has no choices');
        return;
      }
      if (choices.length < spec.choices.min || choices.length > spec.choices.max) add(`${at}.choices`, `needs between ${spec.choices.min} and ${spec.choices.max} choices (or make it an ending), has ${choices.length}`);
      choices.forEach((choice, j) => {
        if (blank(choice.text)) add(`${at}.choices[${j}].text`, 'missing choice');
        else if (choice.text.length > spec.choiceMax) add(`${at}.choices[${j}].text`, `the choice is ${choice.text.length} characters, max ${spec.choiceMax}`);
      });
    });
    const map = storyMap(content);
    for (const scene of map.scenes) {
      const at = `content.scenes[${scene.index}]`;
      for (const j of scene.missing) add(`${at}.choices[${j}].to`, STORY_ISSUE.missingTarget);
      if (!scene.reachable) add(at, STORY_ISSUE.unreachable);
      else if (!scene.toEnding) add(at, STORY_ISSUE.noEnding);
    }
    if (map.endings < spec.endings.min) add('content.scenes', `${STORY_ISSUE.tooFewEndings}: at least ${spec.endings.min}, has ${map.endings}`);
    else if (map.endings > spec.endings.max) add('content.scenes', `at most ${spec.endings.max} endings, has ${map.endings}`);
    if (map.endings > 0 && map.good === 0) add('content.scenes', STORY_ISSUE.noGood);
  }
  return issues;
}

/**
 * Every word of a game's content in a stable order (the publish filter reads them, `apps/api` gameText.ts):
 * a quiz's questions, each followed by its answers; a story's scenes in order, each followed by its
 * choices. Trimmed, empty ones left out; nothing else (no ids, no slot names).
 */
export function contentTexts(content: unknown): string[] {
  const out: string[] = [];
  const push = (value: unknown) => {
    if (typeof value === 'string' && value.trim()) out.push(value.trim());
  };
  if (typeof content !== 'object' || content === null) return out;
  const c = content as { kind?: unknown; questions?: unknown; scenes?: unknown };
  if (c.kind === 'quiz' && Array.isArray(c.questions)) {
    for (const q of c.questions as Array<{ text?: unknown; answers?: unknown }>) {
      push(q?.text);
      if (Array.isArray(q?.answers)) for (const a of q.answers) push(a);
    }
  } else if (c.kind === 'story' && Array.isArray(c.scenes)) {
    for (const s of c.scenes as Array<{ text?: unknown; choices?: unknown }>) {
      push(s?.text);
      if (Array.isArray(s?.choices)) for (const choice of s.choices as Array<{ text?: unknown }>) push(choice?.text);
    }
  }
  return out;
}

/** The words a starter draft opens with: placeholders the creator writes over, valid as they stand. */
export const STARTER_WORDS = {
  quiz: [
    { text: 'Write your first question here?', answers: ['The right answer', 'A wrong answer', 'Another wrong one'], correct: 0 },
    { text: 'And a second question?', answers: ['A wrong answer', 'The right answer'], correct: 1 },
  ],
  story: {
    start: 'Your story starts here. Where does it go next?',
    left: 'Go left',
    right: 'Go right',
    good: 'A happy ending. Well done!',
    other: 'The end, for now. Try again?',
  },
} as const;

/** A valid first content for a spec: two questions, or a start scene with two choices and two endings. */
export function starterContent(spec: ContentSpec): GameContent {
  if (spec.kind === 'quiz') {
    const wanted = Math.max(spec.questions.min, Math.min(2, spec.questions.max));
    const questions = Array.from({ length: wanted }, (_, i) => {
      const base = STARTER_WORDS.quiz[i % STARTER_WORDS.quiz.length]!;
      const answers = base.answers.slice(0, Math.max(spec.answers.min, Math.min(base.answers.length, spec.answers.max))).map((a) => a.slice(0, spec.answerMax));
      while (answers.length < spec.answers.min) answers.push(`Answer ${answers.length + 1}`);
      return { text: base.text.slice(0, spec.questionMax), answers, correct: Math.min(base.correct, answers.length - 1) };
    });
    return { kind: 'quiz', questions };
  }
  const place = spec.places[0] ?? 'place';
  const second = spec.places[1] ?? place;
  const who = spec.characters[0];
  const w = STARTER_WORDS.story;
  const cut = (text: string) => text.slice(0, spec.textMax);
  return {
    kind: 'story',
    scenes: [
      { id: 's1', place, ...(who ? { who } : {}), text: cut(w.start), choices: [{ text: w.left.slice(0, spec.choiceMax), to: 's2' }, { text: w.right.slice(0, spec.choiceMax), to: 's3' }] },
      { id: 's2', place: second, ...(who ? { who } : {}), text: cut(w.good), ending: 'good' },
      { id: 's3', place, text: cut(w.other), ending: 'other' },
    ],
  };
}
