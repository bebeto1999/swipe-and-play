import { useId, type ReactNode } from 'react';
import {
  addAnswer,
  addChoice,
  addQuestion,
  addScene,
  answerRules,
  choiceRules,
  contentItemIssues,
  draftLength,
  makeChoices,
  makeEnding,
  markCorrect,
  moveQuestion,
  moveScene,
  plainContentIssue,
  questionRules,
  removeAnswer,
  removeChoice,
  removeQuestion,
  removeScene,
  sceneRules,
  setAnswerText,
  setChoice,
  setQuestionText,
  setScene,
  starterContent,
  storyMap,
  STORY_ISSUE,
  type Game,
  type GameContent,
  type Issue,
  type QuizContent,
  type QuizSpec,
  type StoryContent,
  type StoryEnding,
  type StorySpec,
  type TemplateManifest,
} from '@sap/templates';
import { ArrowIcon } from '../feed/icons';

/**
 * The editor's content controls (v1.2 step 2, `crtmpl2`), by the manifest's `CONTENT_CONTROLS` name: a quiz's
 * questions (`QuestionList`) and a story's scenes (`SceneList`). Plain lists, mobile first, one card per item
 * on the editor's dashed rules: the words with their character count as you type (the manifest's limits are
 * the inputs' `maxLength`), the moves (up, down, remove) within the manifest's bounds, and what is still to
 * do in plain words next to its item. A quiz marks its right answer with a radio per answer; a story picks
 * each choice's scene from a list (or makes a new scene or ending from it), and its map lists every scene
 * with where it stands: the start, an ending, or a calm note (no choice leads here yet, never reaches an
 * ending, a choice that leads nowhere) before Publish. The list operations are `@sap/templates`'
 * (`contentEdit.ts`): this file only renders them. v1.2 step 5 (`credit0`): the preview's sheet (`PartSheet.tsx`)
 * edits one question or scene in place with the same `CharField` and the same operations.
 */

export const CONTENT_COPY = {
  addQuestion: 'Add a question',
  addAnswer: 'Add an answer',
  answersLabel: 'Answers: mark the right one',
  rightAnswer: (n: number) => `Answer ${n} is the right one`,
  addScene: 'Add a scene',
  addEnding: 'Add an ending',
  addChoice: 'Add a choice',
  makeEnding: 'Make it an ending',
  giveChoices: 'Give it choices instead',
  mapTitle: 'Story map',
  pickScene: 'Pick a scene',
  newScene: 'A new scene',
  newEnding: 'A new ending',
  leadsTo: (n: number) => `Choice ${n} leads to`,
  start: 'Start',
  good: 'Good ending',
  other: 'Other ending',
  noCharacter: 'Nobody',
  reset: 'Start the list again',
  broken: 'This draft’s list could not be read.',
} as const;

const NEW_SCENE = '__new';
const NEW_ENDING = '__end';

/** "42/140": the characters written of the field's limit. */
export const countLabel = (value: string, max: number) => `${value.length}/${max}`;

/** "about 81 s: a medium game." */
export const contentLengthLine = (label: string, seconds: number, length: string) => `Your ${label} run${label.endsWith('s') ? '' : 's'} about ${Math.round(seconds)} s: a ${length} game.`;

/** A slot's label as a chip says it: "Place: outside" reads "Outside". */
export function slotWord(manifest: TemplateManifest, id: string): string {
  const label = manifest.assetSlots.find((s) => s.id === id)?.label ?? id;
  const word = label.includes(': ') ? (label.split(': ').pop() ?? label) : label;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** The first words of a scene, for the choice's scene list and the map. */
export function sceneName(content: StoryContent, index: number): string {
  const scene = content.scenes[index];
  const words = scene?.text.trim() ?? '';
  const short = words.length > 28 ? `${words.slice(0, 27).trimEnd()}…` : words;
  return `Scene ${index + 1}${short ? `: ${short}` : ''}`;
}

export interface CharFieldProps {
  id: string;
  label: string;
  value: string;
  max: number;
  multiline?: boolean;
  invalid?: boolean;
  placeholder?: string;
  hideLabel?: boolean;
  testId: string;
  onChange: (value: string) => void;
}

/** A text input or text area with its label and its character count, shown as you type. */
export function CharField({ id, label, value, max, multiline = false, invalid, placeholder, hideLabel = false, testId, onChange }: CharFieldProps) {
  const countId = `${id}-count`;
  const props = { id, value, maxLength: max, placeholder, autoComplete: 'off', 'aria-invalid': invalid ? true : undefined, 'aria-describedby': countId, 'data-testid': testId };
  return (
    <div className="create__charfield">
      <label className={hideLabel ? 'visually-hidden' : 'create__sublabel'} htmlFor={id}>
        {label}
      </label>
      {multiline ? (
        <textarea {...props} className="create__input create__textarea" rows={2} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <input {...props} className="create__input" type="text" onChange={(event) => onChange(event.target.value)} />
      )}
      <span className="create__count" id={countId} data-testid="char-count" data-full={value.length >= max ? 'true' : undefined}>
        {countLabel(value, max)}
      </span>
    </div>
  );
}

function Moves({ index, count, noun, canRemove, onMove, onRemove, testId }: { index: number; count: number; noun: string; canRemove: boolean; onMove: (to: number) => void; onRemove: () => void; testId: string }) {
  return (
    <span className="create__level-actions">
      <button type="button" className="btn btn--ghost create__small" aria-label={`Move ${noun} ${index + 1} up`} disabled={index === 0} onClick={() => onMove(index - 1)}>
        <ArrowIcon width={18} height={18} />
      </button>
      <button type="button" className="btn btn--ghost create__small create__down" aria-label={`Move ${noun} ${index + 1} down`} disabled={index === count - 1} onClick={() => onMove(index + 1)}>
        <ArrowIcon width={18} height={18} />
      </button>
      <button type="button" className="btn btn--ghost create__small" aria-label={`Remove ${noun} ${index + 1}`} disabled={!canRemove} data-testid={testId} onClick={onRemove}>
        Remove
      </button>
    </span>
  );
}

function ItemErrors({ lines, notes, testId }: { lines: string[]; notes?: string[]; testId: string }) {
  if (!lines.length && !notes?.length) return null;
  return (
    <div className="create__item-notes" data-testid={testId}>
      {notes?.map((line) => (
        <p key={line} className="create__note" data-testid="content-note">
          {line}
        </p>
      ))}
      {lines.length ? (
        <p className="create__error" data-testid="content-error">
          {lines.join(' ')}
        </p>
      ) : null}
    </div>
  );
}

export interface ContentFieldProps {
  manifest: TemplateManifest;
  draft: Game;
  /** Every issue of the draft (the content ones are read here, item by item). */
  issues: readonly Issue[];
  labelId: string;
  onChange: (next: Game) => void;
}

const words = (manifest: TemplateManifest, issues: readonly Issue[] | undefined) => [...new Set((issues ?? []).map((issue) => plainContentIssue(manifest, issue)))];

/** The content control the manifest names, or a way back to a valid list when the draft's cannot be read. */
export function ContentField({ manifest, draft, issues, labelId, onChange }: ContentFieldProps) {
  const spec = manifest.content;
  if (!spec) return null;
  const content = draft.content;
  const set = (next: GameContent | null) => {
    if (next) onChange({ ...draft, content: next });
  };
  if (!content || content.kind !== spec.kind) {
    return (
      <div className="create__content">
        <p className="create__hint">{CONTENT_COPY.broken}</p>
        <button type="button" className="btn btn--ghost" data-testid="content-reset" onClick={() => set(starterContent(spec))}>
          {CONTENT_COPY.reset}
        </button>
      </div>
    );
  }
  const length = draftLength(manifest, draft);
  const tail = <p className="create__hint" data-testid="length-line">{contentLengthLine(spec.label.toLowerCase(), length.expected, draft.length)}</p>;
  if (spec.kind === 'quiz' && content.kind === 'quiz') return <QuestionList spec={spec} manifest={manifest} content={content} issues={issues} labelId={labelId} set={set} tail={tail} />;
  if (spec.kind === 'story' && content.kind === 'story') return <SceneList spec={spec} manifest={manifest} content={content} issues={issues} labelId={labelId} set={set} tail={tail} />;
  return null;
}

interface ListProps<S, C> {
  spec: S;
  manifest: TemplateManifest;
  content: C;
  issues: readonly Issue[];
  labelId: string;
  set: (next: GameContent | null) => void;
  tail: ReactNode;
}

function QuestionList({ spec, manifest, content, issues, labelId, set, tail }: ListProps<QuizSpec, QuizContent>) {
  const base = useId();
  const rules = questionRules(spec, content);
  const byItem = contentItemIssues(issues, 'questions');
  return (
    <div className="create__content" data-testid="question-list">
      <ol className="create__items" aria-labelledby={labelId}>
        {content.questions.map((question, i) => {
          const own = byItem.get(i) ?? [];
          const bad = (path: string) => own.some((issue) => issue.path === path);
          const answers = answerRules(spec, question);
          const id = `${base}-q${i}`;
          return (
            <li key={i} className="create__item" data-testid="question" data-invalid={own.length ? 'true' : undefined}>
              <div className="create__item-head">
                <h4 className="create__item-title">Question {i + 1}</h4>
                <Moves index={i} count={content.questions.length} noun="question" canRemove={rules.canRemove} testId="remove-question" onMove={(to) => set(moveQuestion(content, i, to))} onRemove={() => set(removeQuestion(spec, content, i))} />
              </div>
              <CharField id={`${id}-text`} label={`Question ${i + 1}`} hideLabel value={question.text} max={spec.questionMax} multiline invalid={bad(`content.questions[${i}].text`)} placeholder="Write the question" testId="question-text" onChange={(text) => set(setQuestionText(content, i, text))} />
              <fieldset className="create__answers">
                <legend className="create__sublabel">{CONTENT_COPY.answersLabel}</legend>
                {question.answers.map((answer, j) => (
                  <div key={j} className="create__answer" data-testid="answer" data-correct={j === question.correct ? 'true' : undefined}>
                    <input id={`${id}-right-${j}`} className="create__radio" type="radio" name={`${id}-right`} checked={j === question.correct} aria-label={CONTENT_COPY.rightAnswer(j + 1)} data-testid="mark-right" onChange={() => set(markCorrect(content, i, j))} />
                    <CharField id={`${id}-a${j}`} label={`Answer ${j + 1}`} hideLabel value={answer} max={spec.answerMax} invalid={bad(`content.questions[${i}].answers[${j}]`)} placeholder={`Answer ${j + 1}`} testId="answer-text" onChange={(text) => set(setAnswerText(content, i, j, text))} />
                    <button type="button" className="btn btn--ghost create__small" aria-label={`Remove answer ${j + 1}`} disabled={!answers.canRemove} data-testid="remove-answer" onClick={() => set(removeAnswer(spec, content, i, j))}>
                      Remove
                    </button>
                  </div>
                ))}
              </fieldset>
              <button type="button" className="btn btn--ghost create__add-one" disabled={!answers.canAdd} data-testid="add-answer" onClick={() => set(addAnswer(spec, content, i))}>
                {CONTENT_COPY.addAnswer}
              </button>
              <ItemErrors lines={words(manifest, own)} testId="question-issues" />
            </li>
          );
        })}
      </ol>
      <div className="create__add">
        <button type="button" className="btn btn--ghost" disabled={!rules.canAdd} data-testid="add-question" onClick={() => set(addQuestion(spec, content))}>
          {CONTENT_COPY.addQuestion}
        </button>
      </div>
      <p className="create__hint">{`${rules.min} to ${rules.max} questions, ${spec.answers.min} to ${spec.answers.max} answers each.`}</p>
      {tail}
    </div>
  );
}

function SceneList({ spec, manifest, content, issues, labelId, set, tail }: ListProps<StorySpec, StoryContent>) {
  const base = useId();
  const rules = sceneRules(spec, content);
  const map = storyMap(content);
  const byItem = contentItemIssues(issues, 'scenes');
  const focusScene = (index: number) => {
    const target = document.getElementById(`${base}-s${index}-text`);
    target?.scrollIntoView?.({ block: 'center' });
    target?.focus({ preventScroll: true });
  };
  const notesOf = (index: number) => {
    const scene = map.scenes[index];
    if (!scene) return [];
    const out: string[] = [];
    if (!scene.reachable) out.push(plainContentIssue(manifest, { path: `content.scenes[${index}]`, message: STORY_ISSUE.unreachable }));
    else if (!scene.toEnding) out.push(plainContentIssue(manifest, { path: `content.scenes[${index}]`, message: STORY_ISSUE.noEnding }));
    return out;
  };
  const toFix = map.scenes.filter((s) => !s.reachable || !s.toEnding || s.missing.length).length;
  const pickTarget = (i: number, j: number, value: string) => {
    if (value === NEW_SCENE) set(addScene(spec, content, { from: { scene: i, choice: j } }));
    else if (value === NEW_ENDING) set(addScene(spec, content, { ending: map.good > 0 ? 'other' : 'good', from: { scene: i, choice: j } }));
    else set(setChoice(content, i, j, { to: value }));
  };
  return (
    <div className="create__content" data-testid="scene-list">
      <section className="create__map diecut" aria-labelledby={`${base}-map`} data-testid="story-map">
        <h4 className="create__item-title" id={`${base}-map`}>
          {CONTENT_COPY.mapTitle}
        </h4>
        <p className="create__hint" data-testid="map-summary">
          {`${content.scenes.length} scenes, ${map.endings} endings (${map.good} good).`} {toFix ? `${toFix} ${toFix === 1 ? 'scene needs' : 'scenes need'} a look before you publish.` : 'Every scene is reached and every path ends.'}
        </p>
        <ol className="create__map-list">
          {map.scenes.map((scene) => {
            const s = content.scenes[scene.index];
            const state = !scene.reachable ? 'unreachable' : scene.missing.length ? 'missing' : !scene.toEnding ? 'no-ending' : scene.ending ? scene.ending : scene.index === 0 ? 'start' : 'scene';
            const leads = (s?.choices ?? []).map((c) => content.scenes.findIndex((x) => x.id === c.to)).map((k) => (k >= 0 ? String(k + 1) : '?'));
            const what = scene.ending === 'good' ? CONTENT_COPY.good : scene.ending ? CONTENT_COPY.other : leads.length ? `to ${leads.join(', ')}` : '';
            const note = state === 'unreachable' ? 'no way in yet' : state === 'missing' ? 'a choice leads nowhere' : state === 'no-ending' ? 'never ends' : '';
            return (
              <li key={scene.id} data-testid="map-scene" data-state={state}>
                <button type="button" className="create__map-row" onClick={() => focusScene(scene.index)}>
                  <span className="create__map-n">{scene.index + 1}</span>
                  <span className="create__map-what">
                    {scene.index === 0 ? `${CONTENT_COPY.start}, ` : ''}
                    {what}
                  </span>
                  {note ? <span className="create__map-note">{note}</span> : null}
                </button>
              </li>
            );
          })}
        </ol>
      </section>
      <ol className="create__items" aria-labelledby={labelId}>
        {content.scenes.map((scene, i) => {
          const own = (byItem.get(i) ?? []).filter((issue) => issue.path !== `content.scenes[${i}]`);
          const bad = (path: string) => own.some((issue) => issue.path === path);
          const choices = choiceRules(spec, scene);
          const id = `${base}-s${i}`;
          const tag = i === 0 ? CONTENT_COPY.start : scene.ending === 'good' ? CONTENT_COPY.good : scene.ending ? CONTENT_COPY.other : null;
          const notes = notesOf(i);
          return (
            <li key={scene.id} className="create__item" data-testid="scene" data-scene={scene.id} data-ending={scene.ending} data-invalid={own.length ? 'true' : undefined}>
              <div className="create__item-head">
                <h4 className="create__item-title">
                  Scene {i + 1}
                  {tag ? <span className="tag create__item-tag">{tag}</span> : null}
                </h4>
                <Moves index={i} count={content.scenes.length} noun="scene" canRemove={rules.canRemove} testId="remove-scene" onMove={(to) => set(moveScene(content, i, to))} onRemove={() => set(removeScene(spec, content, i))} />
              </div>
              <div className="create__chipset" role="group" aria-label={`Place of scene ${i + 1}`}>
                {spec.places.map((place) => (
                  <button key={place} type="button" className="mood" aria-pressed={scene.place === place} data-place={place} onClick={() => set(setScene(content, i, { place }))}>
                    {slotWord(manifest, place)}
                  </button>
                ))}
              </div>
              {spec.characters.length ? (
                <div className="create__chipset" role="group" aria-label={`Character in scene ${i + 1}`}>
                  <button type="button" className="mood" aria-pressed={!scene.who} data-who="none" onClick={() => set(setScene(content, i, { who: null }))}>
                    {CONTENT_COPY.noCharacter}
                  </button>
                  {spec.characters.map((who) => (
                    <button key={who} type="button" className="mood" aria-pressed={scene.who === who} data-who={who} onClick={() => set(setScene(content, i, { who }))}>
                      {slotWord(manifest, who)}
                    </button>
                  ))}
                </div>
              ) : null}
              <CharField id={`${id}-text`} label={`Scene ${i + 1}`} hideLabel value={scene.text} max={spec.textMax} multiline invalid={bad(`content.scenes[${i}].text`)} placeholder="What happens here?" testId="scene-text" onChange={(text) => set(setScene(content, i, { text }))} />
              {scene.ending ? (
                <div className="create__ending">
                  <div className="create__chipset" role="group" aria-label={`Ending of scene ${i + 1}`}>
                    {(['good', 'other'] as const satisfies readonly StoryEnding[]).map((kind) => (
                      <button key={kind} type="button" className="mood" aria-pressed={scene.ending === kind} data-ending={kind} onClick={() => set(makeEnding(content, i, kind))}>
                        {kind === 'good' ? CONTENT_COPY.good : CONTENT_COPY.other}
                      </button>
                    ))}
                  </div>
                  <button type="button" className="btn btn--ghost create__add-one" data-testid="give-choices" onClick={() => set(makeChoices(spec, content, i))}>
                    {CONTENT_COPY.giveChoices}
                  </button>
                </div>
              ) : (
                <div className="create__choices">
                  {(scene.choices ?? []).map((choice, j) => (
                    <div key={j} className="create__choice" data-testid="choice">
                      <CharField id={`${id}-c${j}`} label={`Choice ${j + 1}`} value={choice.text} max={spec.choiceMax} invalid={bad(`content.scenes[${i}].choices[${j}].text`)} placeholder="What the player taps" testId="choice-text" onChange={(text) => set(setChoice(content, i, j, { text }))} />
                      <div className="create__choice-to">
                        <label className="visually-hidden" htmlFor={`${id}-c${j}-to`}>
                          {CONTENT_COPY.leadsTo(j + 1)}
                        </label>
                        <select id={`${id}-c${j}-to`} className="create__select" value={content.scenes.some((x) => x.id === choice.to) ? choice.to : ''} aria-invalid={bad(`content.scenes[${i}].choices[${j}].to`) ? true : undefined} data-testid="choice-to" onChange={(event) => pickTarget(i, j, event.target.value)}>
                          <option value="">{CONTENT_COPY.pickScene}</option>
                          {content.scenes.map((target, k) => (
                            <option key={target.id} value={target.id}>
                              {sceneName(content, k)}
                            </option>
                          ))}
                          {rules.canAdd ? <option value={NEW_SCENE}>{CONTENT_COPY.newScene}</option> : null}
                          {rules.canAdd ? <option value={NEW_ENDING}>{CONTENT_COPY.newEnding}</option> : null}
                        </select>
                        <button type="button" className="btn btn--ghost create__small" aria-label={`Remove choice ${j + 1}`} disabled={!choices.canRemove} data-testid="remove-choice" onClick={() => set(removeChoice(spec, content, i, j))}>
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                  <div className="create__add">
                    <button type="button" className="btn btn--ghost" disabled={!choices.canAdd} data-testid="add-choice" onClick={() => set(addChoice(spec, content, i))}>
                      {CONTENT_COPY.addChoice}
                    </button>
                    <button type="button" className="btn btn--ghost" data-testid="make-ending" onClick={() => set(makeEnding(content, i, map.good > 0 ? 'other' : 'good'))}>
                      {CONTENT_COPY.makeEnding}
                    </button>
                  </div>
                </div>
              )}
              <ItemErrors lines={words(manifest, own)} notes={notes} testId="scene-issues" />
            </li>
          );
        })}
      </ol>
      <div className="create__add">
        <button type="button" className="btn btn--ghost" disabled={!rules.canAdd} data-testid="add-scene" onClick={() => set(addScene(spec, content))}>
          {CONTENT_COPY.addScene}
        </button>
        <button type="button" className="btn btn--ghost" disabled={!rules.canAdd} data-testid="add-ending" onClick={() => set(addScene(spec, content, { ending: map.good > 0 ? 'other' : 'good' }))}>
          {CONTENT_COPY.addEnding}
        </button>
      </div>
      <p className="create__hint">{`${rules.min} to ${rules.max} scenes, ${spec.choices.min} or ${spec.choices.max} choices each; at least ${spec.endings.min} endings, one of them good.`}</p>
      {tail}
    </div>
  );
}
