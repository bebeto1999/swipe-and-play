import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import {
  paramHint,
  paramValue,
  setAnswerText,
  setChoice,
  setQuestionText,
  setScene,
  type EditorPart,
  type Game,
  type Library,
  type TemplateManifest,
} from '@sap/templates';
import { CloseIcon } from '../feed/icons';
import { mediaCrossOrigin, mediaUrl } from '../media/media';
import { CharField } from './ContentFields';
import { lookLabel, slotLooks } from './library';
import { CameraIcon } from './photoIcons';
import { DRAW_COPY, PHOTO_COPY, type PhotoAccess } from './photoRules';

/**
 * v1.2 step 5 (`credit0`), the preview is the editor: ONE part's choices in place, in a bottom sheet over the
 * editor (the preview above it keeps playing and shows each pick at once). What it holds comes from the manifest
 * through the part (`@sap/templates` `editorParts`), never from a template's name:
 *
 * - a picture slot: the library's looks for it (None for an optional slot), the creator's own picture where the
 *   16+ rule allows it (step 36: its tile and "Use your own picture"; a guest reads the sign-in line), and the
 *   v1.2 step 6’s "Draw your own" (`drawTool`, the editor's: every creator, a drawing checked like a photo);
 * - a scene part: the choice param's chips and the chosen one's hint;
 * - the title: the start card's words, within the slot's limit;
 * - a question or a scene (a text template): its words and its answers or choices, within the content's limits
 *   (the same `CharField` and `contentEdit.ts` operations as the form; the publish filter is the same).
 *
 * Not modal: no scrim, the page stays live. Escape and the round Close shut it; focus goes in on open (the
 * tapped answer or choice, else the chosen look or the first field) and back to `returnFocus` on close.
 */
export const PART_SHEET_COPY = {
  close: 'Close',
  slot: 'Pick a look. The preview changes as you pick.',
  part: 'Pick one. The preview changes as you pick.',
  text: 'The words on the start card.',
  question: 'The question and its answers, as players see them.',
  scene: 'This scene’s words and its choices.',
  none: 'None',
  finding: 'Finding the library',
  empty: 'No looks in the library for this slot.',
  right: 'Right answer',
} as const;

export interface PartSheetProps {
  part: EditorPart;
  manifest: TemplateManifest;
  draft: Game;
  library: Library | null;
  /** A change from the sheet; `key` groups typing into one undo step. */
  onChange: (next: Game, key?: string) => void;
  onClose: () => void;
  /** Step 36: whether the creator may use their own pictures (the 16+ rule, `photoRules.ts`). */
  photoAccess: PhotoAccess;
  /**
   * Step 36: the newest own picture for this slot (its path), the pictures' data, and the photo tool (allowed only).
   * v1.2 step 6: for every creator, a drawing as the tile (`drawing`); the photo tool still only with `onOpen`.
   */
  photo?: { path?: string; data: Readonly<Record<string, string>>; onOpen?: () => void; drawing?: boolean };
  /** The tapped answer (a quiz) or choice (a story): its field takes the focus. */
  focus?: { answer?: number; choice?: number };
  /** Where the focus goes back to on close (the Parts row's chip). */
  returnFocus?: () => HTMLElement | null;
  /** Plays a picked sound look (not used by picture slots; kept for a sound part later). */
  playSound?: (url: string) => void;
  /**
   * v1.2 step 6 (`crdraw0`) plugs "Draw your own" in HERE: a picture slot's extra row under the looks and the own
   * picture (a pixel or sticker drawing dropped into the slot, screened before publish like a photo). Absent: no row.
   */
  drawTool?: (slot: { id: string; label: string; size: { w: number; h: number } }) => ReactNode;
}

export function PartSheet({ part, manifest, draft, library, onChange, onClose, photoAccess, photo, focus, returnFocus, drawTool }: PartSheetProps) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const titleId = `${id}-title`;

  // Focus into the sheet when it opens (or shows another part); back to the opener when it closes.
  const target = part.key;
  useEffect(() => {
    const root = panel.current;
    if (!root) return;
    const wanted =
      (focus?.answer !== undefined ? root.querySelector<HTMLElement>(`[data-answer="${focus.answer}"] [data-testid="sheet-answer-text"]`) : null) ??
      (focus?.choice !== undefined ? root.querySelector<HTMLElement>(`[data-choice="${focus.choice}"] [data-testid="sheet-choice-text"]`) : null) ??
      root.querySelector<HTMLElement>('textarea, input[type="text"], button[aria-pressed="true"]') ??
      root.querySelector<HTMLElement>('button');
    wanted?.focus({ preventScroll: true });
  }, [target, focus?.answer, focus?.choice]);
  const back = useRef(returnFocus);
  back.current = returnFocus;
  useEffect(() => () => back.current?.()?.focus({ preventScroll: true }), []);

  const onKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    onClose();
  };

  let line: string = PART_SHEET_COPY.slot;
  let body: ReactNode = null;
  if (part.kind === 'slot') {
    const slot = manifest.assetSlots.find((s) => s.id === part.id);
    const looks = slotLooks(library, manifest.id, part.id);
    const chosen = draft.assets[part.id];
    const pick = (url: string | undefined) => {
      const assets = { ...draft.assets };
      if (url === undefined) delete assets[part.id];
      else assets[part.id] = url;
      onChange({ ...draft, assets });
    };
    const own = photo?.path && photo.data[photo.path] ? { path: photo.path, data: photo.data[photo.path] as string } : null;
    body = (
      <>
        <div className="create__looks create__chips--image partsheet__looks" role="group" aria-labelledby={titleId}>
          {slot?.optional ? (
            <button type="button" className="create__chip create__chip--none" aria-pressed={chosen === undefined} data-testid="sheet-look" data-sheet-slot={part.id} data-look="none" onClick={() => pick(undefined)}>
              {PART_SHEET_COPY.none}
            </button>
          ) : null}
          {own ? (
            <button type="button" className={`create__chip create__chip--image create__chip--photo${photo?.drawing ? ' create__chip--drawing' : ''}`} aria-pressed={chosen === own.path} aria-label={photo?.drawing ? DRAW_COPY.yours : PHOTO_COPY.yours} title={photo?.drawing ? DRAW_COPY.yours : PHOTO_COPY.yours} data-testid="sheet-look" data-sheet-slot={part.id} data-look={photo?.drawing ? 'drawing' : 'photo'} onClick={() => pick(own.path)}>
              <img src={own.data} alt="" width={40} height={40} decoding="async" draggable={false} />
            </button>
          ) : null}
          {looks.length === 0 ? <span className="create__hint">{library ? PART_SHEET_COPY.empty : PART_SHEET_COPY.finding}</span> : null}
          {looks.map((entry) => {
            const label = lookLabel(library, entry.look);
            const src = mediaUrl(entry.url);
            return (
              <button key={entry.look} type="button" className="create__chip create__chip--image" aria-pressed={chosen === entry.url} aria-label={label} title={label} data-testid="sheet-look" data-sheet-slot={part.id} data-look={entry.look} onClick={() => pick(entry.url)}>
                <img src={src} crossOrigin={mediaCrossOrigin(src)} alt="" width={40} height={40} decoding="async" draggable={false} />
              </button>
            );
          })}
        </div>
        {photo?.onOpen ? (
          <button type="button" className="btn btn--ghost create__photo" data-testid="sheet-photo-open" data-sheet-slot={part.id} onClick={photo.onOpen}>
            <CameraIcon width={20} height={20} />
            {PHOTO_COPY.use}
          </button>
        ) : photoAccess === 'guest' ? (
          <p className="create__hint" data-testid="sheet-photo-sign-in">
            {PHOTO_COPY.signIn}
          </p>
        ) : null}
        {/* v1.2 step 6: "Draw your own" (`drawTool`). */}
        {drawTool && slot ? drawTool({ id: slot.id, label: slot.label, size: slot.size ?? { w: 256, h: 256 } }) : null}
      </>
    );
  } else if (part.kind === 'part') {
    line = PART_SHEET_COPY.part;
    const param = manifest.params.find((p) => p.id === part.param);
    if (param?.type === 'choice') {
      const value = paramValue(param, draft);
      const hint = paramHint(param, value);
      body = (
        <>
          <div className="create__chipset" role="group" aria-labelledby={titleId}>
            {param.choices.map((choice) => (
              <button key={choice.id} type="button" className="mood" aria-pressed={value === choice.id} data-testid="sheet-choice" data-choice={choice.id} onClick={() => onChange({ ...draft, params: { ...draft.params, [param.id]: choice.id } })}>
                {choice.label}
              </button>
            ))}
          </div>
          {hint ? <p className="create__hint">{hint}</p> : null}
        </>
      );
    }
  } else if (part.kind === 'text') {
    line = PART_SHEET_COPY.text;
    const slot = manifest.textSlots.find((t) => t.id === part.id);
    if (slot) {
      const value = draft.texts[slot.id] ?? '';
      body = (
        <CharField
          id={`${id}-text`}
          label={slot.label}
          value={value}
          max={slot.max}
          placeholder={slot.default}
          testId="sheet-text"
          onChange={(text) => {
            const texts = { ...draft.texts };
            if (text === '' && slot.default !== undefined) delete texts[slot.id];
            else texts[slot.id] = text;
            onChange({ ...draft, texts }, `texts.${slot.id}`);
          }}
        />
      );
    }
  } else if (part.kind === 'question') {
    line = PART_SHEET_COPY.question;
    const spec = manifest.content?.kind === 'quiz' ? manifest.content : null;
    const content = draft.content?.kind === 'quiz' ? draft.content : null;
    const question = content?.questions[part.index];
    if (spec && content && question) {
      const set = (next: typeof content | null) => next && onChange({ ...draft, content: next }, `content.questions[${part.index}]`);
      body = (
        <div className="partsheet__fields">
          <CharField id={`${id}-q`} label={part.label} value={question.text} max={spec.questionMax} multiline placeholder="Write the question" testId="sheet-question-text" onChange={(text) => set(setQuestionText(content, part.index, text))} />
          {question.answers.map((answer, j) => (
            <div key={j} className="partsheet__answer" data-answer={j}>
              <CharField id={`${id}-a${j}`} label={j === question.correct ? `Answer ${j + 1} (${PART_SHEET_COPY.right.toLowerCase()})` : `Answer ${j + 1}`} value={answer} max={spec.answerMax} placeholder={`Answer ${j + 1}`} testId="sheet-answer-text" onChange={(text) => set(setAnswerText(content, part.index, j, text))} />
            </div>
          ))}
        </div>
      );
    }
  } else if (part.kind === 'scene') {
    line = PART_SHEET_COPY.scene;
    const spec = manifest.content?.kind === 'story' ? manifest.content : null;
    const content = draft.content?.kind === 'story' ? draft.content : null;
    const scene = content?.scenes[part.index];
    if (spec && content && scene) {
      const set = (next: typeof content | null) => next && onChange({ ...draft, content: next }, `content.scenes[${part.index}]`);
      body = (
        <div className="partsheet__fields">
          <CharField id={`${id}-s`} label={part.label} value={scene.text} max={spec.textMax} multiline placeholder="Write what happens" testId="sheet-scene-text" onChange={(text) => set(setScene(content, part.index, { text }))} />
          {(scene.choices ?? []).map((choice, j) => (
            <div key={j} className="partsheet__answer" data-choice={j}>
              <CharField id={`${id}-c${j}`} label={`Choice ${j + 1}`} value={choice.text} max={spec.choiceMax} placeholder={`Choice ${j + 1}`} testId="sheet-choice-text" onChange={(text) => set(setChoice(content, part.index, j, { text }))} />
            </div>
          ))}
        </div>
      );
    }
  }

  return (
    <section ref={panel} className="partsheet diecut" role="dialog" aria-modal="false" aria-labelledby={titleId} data-testid="part-sheet" data-part={part.key} onKeyDown={onKey}>
      <div className="partsheet__head">
        <h3 className="partsheet__title" id={titleId}>
          {part.label}
        </h3>
        <button type="button" className="partsheet__close" aria-label={PART_SHEET_COPY.close} data-testid="part-sheet-close" onClick={onClose}>
          <CloseIcon width={20} height={20} />
        </button>
      </div>
      <p className="create__hint">{line}</p>
      {body}
    </section>
  );
}
