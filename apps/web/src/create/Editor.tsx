import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { INPUT_LABELS, MOOD_LABELS, type MoodId } from '@sap/shared';
import {
  addLevel,
  draftLength,
  editorForm,
  fieldIssues,
  levelRules,
  moveLevel,
  paramValue,
  removeLevel,
  snapParam,
  validateCreatorGame,
  withDerivedLength,
  withTitle,
  type EditorField,
  type Game,
  type GameLevel,
  type Library,
  type TemplateManifest,
} from '@sap/templates';
import { ArrowIcon, ChevronIcon, SoundIcon } from '../feed/icons';
import { GameHost } from '../game/GameHost';
import { mediaCrossOrigin, mediaUrl } from '../media/media';
import { GUEST_CREATOR, creatorName, type Creation, type CreationsStore } from './creations';
import { lookLabel, slotLooks } from './library';

/**
 * The game editor (step 35): one draft of one template, every control generated from the manifest
 * (`@sap/templates` `editorForm`): the name and moods, a picker over the library's looks for each
 * picture and sound slot (with previews; an optional slot can be left empty), an input per text slot
 * within its limit, a control per param by its type (`PARAM_CONTROLS`: a slider within min, max and
 * step, a switch, chips), the levels as an ordered list to add to, remove from and reorder within the
 * manifest's bounds, the length the levels' pacing gives. Every change is checked by
 * `validateCreatorGame` (the template's schema plus the creator rules); what is wrong is said in plain
 * words next to its field. The live preview is the real engine player in GameHost, handed the draft over
 * the bridge (the inline route) `PREVIEW_DEBOUNCE_MS` after the last change while the draft is valid; the
 * draft autosaves to the device (`CreationsStore.save`) `AUTOSAVE_MS` after the last change and when the
 * editor goes. "Test on this phone" opens the draft full-screen like a feed card; Publish (the screen's
 * one pink action) puts it in this device's feed and sends it for review.
 *
 * A new kind of param (a richer control), a per-level setting or a new template reaches this screen
 * through the manifest: `EditorField` and `PARAM_CONTROLS` are the seams; nothing here names a template.
 */
export const PREVIEW_DEBOUNCE_MS = 250;
export const AUTOSAVE_MS = 400;
export const PREVIEW_LIVE = 'The preview plays your game as you change it.';
export const PREVIEW_STALE = 'Fix the marked fields and the preview catches up.';
export const TEST_ON_PHONE = 'Test on this phone';
export const PUBLISH = 'Publish';
export const FIX_FIRST = 'Fix the marked fields first.';
export const NONE_LOOK = 'None';
export const ADD_LEVEL = 'Add a level';
export const DELETE_GAME = 'Delete this game';
export const DELETE_CONFIRM = {
  title: 'Delete this game?',
  line: 'It goes from this device. A copy already sent for review stays there until the review.',
  yes: 'Delete it',
  no: 'Keep it',
} as const;
export const EDITOR_LINE = 'Kept on this device as you go.';

/** "tap and hold", "horizontal drag, tilt and tap": the manifest's inputs in words. */
function listWords(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? '';
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

/** The input rule as the editor says it: the template's own inputs, never a vertical swipe. */
export const inputRuleLine = (inputs: readonly (keyof typeof INPUT_LABELS)[]): string => `Players ${listWords(inputs.map((i) => INPUT_LABELS[i]))}. Never a vertical swipe: that one is the feed’s.`;

/** The length line under the levels. */
export const lengthLine = (seconds: number, length: string): string => `Your levels run ${seconds} s: a ${length} game.`;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A stored draft as the editor's state: every field the form reads is there with its type (a damaged
 * record still opens; validation names what is wrong). Unknown keys are kept, so they are reported.
 */
export function asDraft(raw: Record<string, unknown>, manifest: TemplateManifest): Game {
  const text = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback);
  return {
    ...raw,
    id: text(raw.id, 'draft'),
    template: manifest.id,
    version: text(raw.version, manifest.version),
    title: text(raw.title, ''),
    creator: text(raw.creator, GUEST_CREATOR),
    source: 'engine',
    tags: Array.isArray(raw.tags) ? raw.tags.filter((tag): tag is MoodId => typeof tag === 'string') : [],
    length: raw.length === 'medium' ? 'medium' : 'short',
    assets: isRecord(raw.assets) ? (raw.assets as Record<string, string>) : {},
    params: isRecord(raw.params) ? (raw.params as Game['params']) : {},
    texts: isRecord(raw.texts) ? (raw.texts as Record<string, string>) : {},
    levels: Array.isArray(raw.levels) ? (raw.levels.filter(isRecord) as GameLevel[]) : [],
  } as Game;
}

/** Plays a library sound once (the picker's preview); a page that cannot play says nothing. */
function defaultPlaySound(url: string): void {
  try {
    const audio = new Audio(url);
    void audio.play()?.catch(() => undefined);
  } catch {
    // no audio here
  }
}

export interface EditorProps {
  creation: Creation;
  manifest: TemplateManifest;
  /** The library's looks (null while it loads: the pickers wait). */
  library: Library | null;
  store: CreationsStore;
  backLabel: string;
  onBack: () => void;
  /** The draft (saved) full-screen in play mode. */
  onTest: () => void;
  /** Published on this device (and sent for review): the app opens the home on it. */
  onPublished: (id: string, title: string) => void;
  /** Deleted from this device. */
  onDeleted: () => void;
  debug?: boolean;
  gamesOrigin?: string;
  /** A sheet is over the screen: the preview holds still. */
  paused?: boolean;
  /** Plays a sound of the picker (tests pass a spy). */
  playSound?: (url: string) => void;
}

export function Editor({ creation, manifest, library, store, backLabel, onBack, onTest, onPublished, onDeleted, debug, gamesOrigin, paused, playSound = defaultPlaySound }: EditorProps) {
  const [draft, setDraft] = useState<Game>(() => withDerivedLength(manifest, asDraft(creation.draft, manifest)));
  const latest = useRef(draft);
  latest.current = draft;
  const form = useMemo(() => editorForm(manifest), [manifest]);
  const checked = useMemo(() => validateCreatorGame(manifest, draft), [manifest, draft]);
  const issues = useMemo(() => (checked.ok ? {} : fieldIssues(manifest, checked.issues, draft)), [checked, manifest, draft]);
  const [preview, setPreview] = useState<Game | null>(() => (checked.ok ? checked.value : null));
  const [blocked, setBlocked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const titleId = useId();
  const confirmId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);

  // The live preview: the last valid draft, a moment after the last change.
  useEffect(() => {
    if (!checked.ok) return;
    const value = checked.value;
    const timer = setTimeout(() => setPreview(value), PREVIEW_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [checked]);

  // Autosave a moment after the last change, and whenever the editor or the page goes.
  useEffect(() => {
    const timer = setTimeout(() => store.save(creation.id, draft), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [store, creation.id, draft]);
  useEffect(() => {
    const save = () => store.save(creation.id, latest.current);
    window.addEventListener('pagehide', save);
    return () => {
      window.removeEventListener('pagehide', save);
      save();
    };
  }, [store, creation.id]);

  useEffect(() => {
    if (confirming) keep.current?.focus({ preventScroll: true });
  }, [confirming]);

  const change = (next: Game) => {
    setBlocked(false);
    setDraft(withDerivedLength(manifest, next));
  };

  /** The first field that says what is wrong takes the focus. */
  const showFirstIssue = () => {
    setBlocked(true);
    requestAnimationFrame(() => {
      const target = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"] button, [data-invalid="true"] input, [data-invalid="true"] select');
      target?.scrollIntoView?.({ block: 'center' });
      target?.focus({ preventScroll: true });
    });
  };

  const test = () => {
    if (!checked.ok) return showFirstIssue();
    store.save(creation.id, latest.current);
    onTest();
  };

  const publish = () => {
    if (!checked.ok) return showFirstIssue();
    const game: Game = { ...checked.value, creator: creatorName() };
    store.save(creation.id, latest.current);
    void store.publish(creation.id, game);
    onPublished(creation.id, game.title);
  };

  const cancelDelete = () => {
    setConfirming(false);
    requestAnimationFrame(() => deleteButton.current?.focus({ preventScroll: true }));
  };
  const onConfirmKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    cancelDelete();
  };
  const deleteGame = () => {
    store.remove(creation.id);
    onDeleted();
  };

  const title = draft.title.trim() || 'Untitled game';
  const errorOf = (path: string) => issues[path];

  return (
    <div className="create__screen" data-testid="create-editor" data-template={manifest.id} data-valid={checked.ok ? 'true' : 'false'}>
      <nav className="grid-player__bar" aria-label="Your games">
        <button type="button" className="btn btn--ghost grid-player__back" onClick={onBack}>
          <ChevronIcon width={20} height={20} />
          {backLabel}
        </button>
      </nav>
      <section className="grid create create--editor" aria-labelledby={titleId}>
        <div className="create__editor">
          <div className="grid__head create__head">
            <h2 className="grid__title" id={titleId}>
              {title}
            </h2>
            <p className="grid__line">
              {form.name}. {EDITOR_LINE}
            </p>
          </div>

          <div className="create__preview" data-testid="create-preview">
            <div className="create__stage">
              {preview ? (
                <GameHost key={creation.id} className="create__host" game={preview as unknown as Record<string, unknown>} mode="preview" paused={paused} title={`Preview of ${title}`} debug={debug} gamesOrigin={gamesOrigin} />
              ) : (
                <p className="create__stage-note">{PREVIEW_STALE}</p>
              )}
            </div>
            <p className="create__preview-note" aria-live="polite" data-testid="preview-note" data-state={checked.ok ? 'live' : 'stale'}>
              {checked.ok ? PREVIEW_LIVE : PREVIEW_STALE}
            </p>
            <div className="create__actions">
              <button type="button" className="btn btn--ghost" data-testid="test-draft" onClick={test}>
                {TEST_ON_PHONE}
              </button>
              <button type="button" className="btn btn--primary create__publish" data-testid="publish" aria-disabled={checked.ok ? undefined : 'true'} aria-describedby={blocked ? `${titleId}-blocked` : undefined} onClick={publish}>
                {PUBLISH}
              </button>
            </div>
            {blocked && !checked.ok ? (
              <p className="create__error" id={`${titleId}-blocked`} role="alert" data-testid="publish-blocked">
                {FIX_FIRST}
              </p>
            ) : null}
          </div>

          <form ref={formRef} className="create__form" noValidate onSubmit={(event) => event.preventDefault()}>
            {form.sections.map((section) => (
              <section key={section.id} className="create__section" data-section={section.id} aria-labelledby={`${titleId}-${section.id}`}>
                <h3 className="create__section-title" id={`${titleId}-${section.id}`}>
                  {section.title}
                </h3>
                {section.id === 'rules' ? <p className="create__hint">{inputRuleLine(form.inputs)}</p> : null}
                {section.fields.map((field, index) => (
                  <Field key={field.path} eager={section.id === 'pictures' && index === 0} field={field} draft={draft} manifest={manifest} library={library} errors={errorOf(field.path)} onChange={change} playSound={playSound} />
                ))}
              </section>
            ))}
            {issues.game?.length ? (
              <p className="create__error" role="alert" data-testid="field-error" data-field="game">
                {issues.game.join(' ')}
              </p>
            ) : null}
          </form>

          <div className="create__danger">
            {confirming ? (
              <div className="profile__confirm diecut" role="group" aria-labelledby={confirmId} data-testid="delete-game-confirm" onKeyDown={onConfirmKey}>
                <h3 className="profile__confirm-title" id={confirmId}>
                  {DELETE_CONFIRM.title}
                </h3>
                <p className="profile__confirm-line">{DELETE_CONFIRM.line}</p>
                <div className="profile__confirm-actions">
                  <button ref={keep} type="button" className="btn btn--ghost" onClick={cancelDelete}>
                    {DELETE_CONFIRM.no}
                  </button>
                  <button type="button" className="btn btn--ghost" data-testid="delete-game-yes" onClick={deleteGame}>
                    {DELETE_CONFIRM.yes}
                  </button>
                </div>
              </div>
            ) : (
              <button ref={deleteButton} type="button" className="btn btn--ghost create__delete" data-testid="delete-game" onClick={() => setConfirming(true)}>
                {DELETE_GAME}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

interface FieldProps {
  field: EditorField;
  draft: Game;
  manifest: TemplateManifest;
  library: Library | null;
  errors: string[] | undefined;
  onChange: (next: Game) => void;
  playSound: (url: string) => void;
  /** The first pictures load at once (the screen's first images); the rest as they near the view. */
  eager?: boolean;
}

/** One generated field: its label, its control by kind, and what is wrong with it in plain words. */
function Field({ field, draft, manifest, library, errors, onChange, playSound, eager = false }: FieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const invalid = errors?.length ? true : undefined;
  const describedBy = invalid ? errorId : undefined;
  let control: ReactNode;
  let labelled = false;

  switch (field.kind) {
    case 'title':
      labelled = true;
      control = <input id={id} className="create__input" type="text" value={draft.title} maxLength={field.max} autoComplete="off" aria-invalid={invalid} aria-describedby={describedBy} onChange={(event) => onChange(withTitle(manifest, draft, event.target.value))} />;
      break;
    case 'text': {
      labelled = true;
      const value = draft.texts[field.id] ?? '';
      control = (
        <input
          id={id}
          className="create__input"
          type="text"
          value={value}
          maxLength={field.max}
          placeholder={field.fallback}
          autoComplete="off"
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(event) => {
            const texts = { ...draft.texts };
            if (event.target.value === '' && !field.required) delete texts[field.id];
            else texts[field.id] = event.target.value;
            onChange({ ...draft, texts });
          }}
        />
      );
      break;
    }
    case 'moods': {
      const full = draft.tags.length >= field.max;
      control = (
        <div className="create__chipset" role="group" aria-labelledby={`${id}-label`} aria-describedby={describedBy}>
          {field.options.map((mood) => {
            const on = draft.tags.includes(mood);
            return (
              <button
                key={mood}
                type="button"
                className="mood"
                aria-pressed={on}
                aria-disabled={!on && full ? 'true' : undefined}
                data-mood={mood}
                onClick={() => {
                  if (on) onChange({ ...draft, tags: draft.tags.filter((tag) => tag !== mood) });
                  else if (!full) onChange({ ...draft, tags: [...draft.tags, mood] });
                }}
              >
                {MOOD_LABELS[mood]}
              </button>
            );
          })}
        </div>
      );
      break;
    }
    case 'asset': {
      const looks = slotLooks(library, manifest.id, field.id);
      const chosen = draft.assets[field.id];
      const pick = (url: string | undefined) => {
        const assets = { ...draft.assets };
        if (url === undefined) delete assets[field.id];
        else assets[field.id] = url;
        onChange({ ...draft, assets });
      };
      control = (
        <div className={`create__looks create__chips--${field.asset}`} role="group" aria-labelledby={`${id}-label`} aria-describedby={describedBy} data-invalid={invalid ? 'true' : undefined}>
          {field.required ? null : (
            <button type="button" className="create__chip create__chip--none" aria-pressed={chosen === undefined} data-testid="look" data-asset-slot={field.id} data-look="none" onClick={() => pick(undefined)}>
              {NONE_LOOK}
            </button>
          )}
          {looks.length === 0 ? <span className="create__hint">{library ? 'No looks in the library for this slot.' : 'Finding the library'}</span> : null}
          {looks.map((entry) => {
            const label = lookLabel(library, entry.look);
            const src = mediaUrl(entry.url);
            return field.asset === 'image' ? (
              <button key={entry.look} type="button" className="create__chip create__chip--image" aria-pressed={chosen === entry.url} aria-label={label} title={label} data-testid="look" data-asset-slot={field.id} data-look={entry.look} onClick={() => pick(entry.url)}>
                <img src={src} crossOrigin={mediaCrossOrigin(src)} alt="" width={40} height={40} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} />
              </button>
            ) : (
              <button
                key={entry.look}
                type="button"
                className="create__chip create__chip--sound"
                aria-pressed={chosen === entry.url}
                data-testid="look"
                data-asset-slot={field.id}
                data-look={entry.look}
                onClick={() => {
                  pick(entry.url);
                  playSound(src);
                }}
              >
                <SoundIcon width={18} height={18} />
                {label}
              </button>
            );
          })}
        </div>
      );
      break;
    }
    case 'param': {
      const param = field.param;
      const value = paramValue(param, draft);
      const set = (next: number | boolean | string) => onChange({ ...draft, params: { ...draft.params, [param.id]: next } });
      if (param.type === 'number') {
        labelled = true;
        const number = typeof value === 'number' ? value : param.default;
        control = (
          <div className="create__slider">
            <input id={id} className="create__range" type="range" min={param.min} max={param.max} step={param.step} value={number} aria-invalid={invalid} aria-describedby={describedBy} aria-valuetext={String(number)} onChange={(event) => set(snapParam(param, Number(event.target.value)))} />
            <output className="create__value" htmlFor={id} data-testid="param-value">
              {number}
            </output>
          </div>
        );
      } else if (param.type === 'boolean') {
        const on = value === true;
        control = (
          <button type="button" className="switch" role="switch" aria-checked={on} aria-labelledby={`${id}-label`} aria-describedby={describedBy} onClick={() => set(!on)}>
            <span className="switch__track" aria-hidden="true">
              <span className="switch__knob" />
            </span>
          </button>
        );
      } else {
        control = (
          <div className="create__chipset" role="group" aria-labelledby={`${id}-label`} aria-describedby={describedBy}>
            {param.choices.map((choice) => (
              <button key={choice.id} type="button" className="mood" aria-pressed={value === choice.id} data-choice={choice.id} onClick={() => set(choice.id)}>
                {choice.label}
              </button>
            ))}
          </div>
        );
      }
      break;
    }
    case 'levels':
      control = <LevelsControl field={field} draft={draft} manifest={manifest} labelId={`${id}-label`} describedBy={describedBy} onChange={onChange} />;
      break;
  }

  return (
    <div className={`create__field create__field--${field.kind}`} data-testid="field" data-field={field.path} data-invalid={invalid ? 'true' : undefined}>
      {labelled ? (
        <label className="create__label" htmlFor={id} id={`${id}-label`}>
          {field.label}
        </label>
      ) : (
        <span className="create__label" id={`${id}-label`}>
          {field.label}
        </span>
      )}
      {control}
      {invalid ? (
        <p className="create__error" id={errorId} data-testid="field-error" data-field={field.path}>
          {errors?.join(' ')}
        </p>
      ) : null}
    </div>
  );
}

function LevelsControl({ field, draft, manifest, labelId, describedBy, onChange }: { field: Extract<EditorField, { kind: 'levels' }>; draft: Game; manifest: TemplateManifest; labelId: string; describedBy?: string; onChange: (next: Game) => void }) {
  const [next, setNext] = useState(field.patterns[0]?.id ?? '');
  const selectId = useId();
  const rules = levelRules(manifest, draft.levels);
  const patternOf = (id: string) => field.patterns.find((p) => p.id === id);
  const length = draftLength(manifest, draft);
  const setLevels = (levels: GameLevel[] | null) => {
    if (levels) onChange({ ...draft, levels });
  };
  const nextSeed = () => draft.levels.reduce((max, level) => Math.max(max, level.seed ?? 0), 0) + 1;

  return (
    <div className="create__levels-box" aria-describedby={describedBy}>
      <ol className="create__levels" aria-labelledby={labelId} data-testid="levels">
        {draft.levels.map((level, i) => {
          const pattern = patternOf(level.pattern);
          const name = pattern?.label ?? level.pattern;
          return (
            <li key={`${i}:${level.pattern}:${level.seed ?? ''}`} className="create__level" data-testid="level" data-pattern={level.pattern}>
              <span className="create__level-name">
                {i + 1}. {name}
              </span>
              <span className="create__level-time">{pattern ? `${pattern.seconds} s` : ''}</span>
              <span className="create__level-actions">
                <button type="button" className="btn btn--ghost create__small" aria-label={`Move level ${i + 1} up`} disabled={i === 0} onClick={() => setLevels(moveLevel(draft.levels, i, i - 1))}>
                  <ArrowIcon width={18} height={18} />
                </button>
                <button type="button" className="btn btn--ghost create__small create__down" aria-label={`Move level ${i + 1} down`} disabled={i === draft.levels.length - 1} onClick={() => setLevels(moveLevel(draft.levels, i, i + 1))}>
                  <ArrowIcon width={18} height={18} />
                </button>
                <button type="button" className="btn btn--ghost create__small" aria-label={`Remove level ${i + 1}`} disabled={!rules.canRemove} data-testid="remove-level" onClick={() => setLevels(removeLevel(manifest, draft.levels, i))}>
                  Remove
                </button>
              </span>
            </li>
          );
        })}
      </ol>
      <div className="create__add">
        <label className="visually-hidden" htmlFor={selectId}>
          Level to add
        </label>
        <select id={selectId} className="create__select" value={next} data-testid="level-pattern" onChange={(event) => setNext(event.target.value)}>
          {field.patterns.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}, {p.seconds} s
            </option>
          ))}
        </select>
        <button type="button" className="btn btn--ghost" disabled={!rules.canAdd} data-testid="add-level" onClick={() => setLevels(addLevel(manifest, draft.levels, next, nextSeed()))}>
          {ADD_LEVEL}
        </button>
      </div>
      <p className="create__hint" data-testid="length-line">
        {lengthLine(length.expected, draft.length)} {`${rules.min} to ${rules.max} levels.`}
      </p>
    </div>
  );
}
