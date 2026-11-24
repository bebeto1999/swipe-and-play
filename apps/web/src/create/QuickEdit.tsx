import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import { FEEL_CUSTOM, feelLabel, feelOf, feelParams, paramValue, type EditorPart, type Game, type TemplateManifest } from '@sap/templates';
import { CloseIcon } from '../feed/icons';

/**
 * v1.2 step 5 (`credit0`), the preview side of the editor, beside the tap on the preview itself:
 *
 * - `PartsRow`: every tappable part of the game as a chip (`@sap/templates` `editorParts`: the picture slots, the
 *   scene parts, the title, a text template's questions or scenes). A hit test on a canvas is not accessible, so
 *   this row is the keyboard's and the screen reader's way to the same sheet; a tap on a chip opens it too.
 * - `FeelRows`: the numbers that carry feel words in the manifest (`feel.ts`), each as a row of chips (Chill,
 *   Normal, Hectic); a value set on the form's slider that matches no word reads "Custom". A tap sets the value
 *   and the preview follows at once (the same draft as the form: one source of truth).
 *
 * v2.0 step 2 ("Lite in Style 3"): the feel rows moved from the page into `FeelSheet`, the sheet the rail's Feel
 * button opens over the paused game (the part sheet's paper sticker, not modal: the preview reacts to each word).
 * The form's sliders underneath still show the number.
 */
export const QUICK_COPY = {
  parts: 'Everything you can tap',
  feel: 'How it feels',
  feelLine: 'Pick a word. The preview changes as you pick.',
  close: 'Close',
  custom: FEEL_CUSTOM,
} as const;

export function PartsRow({ parts, open, onOpen }: { parts: readonly EditorPart[]; open: string | null; onOpen: (part: EditorPart, chip: HTMLElement) => void }) {
  const id = useId();
  return (
    <div className="quick__group" data-testid="parts-row">
      <span className="create__label" id={`${id}-label`}>
        {QUICK_COPY.parts}
      </span>
      <div className="quick__row quick__row--wrap" role="group" aria-labelledby={`${id}-label`}>
        {parts.map((part) => (
          <button key={part.key} type="button" className="mood quick__chip" aria-expanded={open === part.key} data-testid="part" data-part={part.key} onClick={(event) => onOpen(part, event.currentTarget)}>
            {part.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function FeelRows({ manifest, draft, onChange, labelId }: { manifest: TemplateManifest; draft: Game; onChange: (next: Game) => void; labelId?: string }) {
  const id = useId();
  const params = feelParams(manifest);
  if (!params.length) return null;
  return (
    <div className="quick__group" data-testid="feel-rows">
      {labelId ? null : (
        <span className="create__label" id={`${id}-label`}>
          {QUICK_COPY.feel}
        </span>
      )}
      {params.map((param) => {
        const feel = feelOf(param) ?? [];
        const value = paramValue(param, draft);
        const word = feelLabel(param, value);
        return (
          <div key={param.id} className="quick__feel" role="group" aria-labelledby={`${id}-${param.id}`} data-testid="feel" data-param={param.id} data-feel={word ?? undefined}>
            <span className="quick__feel-name" id={`${id}-${param.id}`}>
              {param.label}
            </span>
            <div className="quick__row quick__row--wrap">
              {feel.map((entry) => (
                <button key={entry.label} type="button" className="mood" aria-pressed={word === entry.label} data-testid="feel-chip" data-feel={entry.label} onClick={() => onChange({ ...draft, params: { ...draft.params, [param.id]: entry.value } })}>
                  {entry.label}
                </button>
              ))}
              {word === FEEL_CUSTOM ? (
                <span className="quick__custom" data-testid="feel-custom">
                  {QUICK_COPY.custom}: {typeof value === 'number' ? value : ''}
                </span>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * v2.0 step 2: the feel words in a sheet over the paused game (the rail's Feel). The part sheet's paper sticker,
 * LEVEL, at the foot of the screen, not modal: Escape and the round Close shut it; the focus goes to the chosen
 * word of the first row on open and back to `returnFocus` (the rail's button) on close.
 */
export function FeelSheet({ manifest, draft, onChange, onClose, returnFocus }: { manifest: TemplateManifest; draft: Game; onChange: (next: Game) => void; onClose: () => void; returnFocus?: () => HTMLElement | null }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = panel.current;
    (root?.querySelector<HTMLElement>('button[aria-pressed="true"]') ?? root?.querySelector<HTMLElement>('[data-testid="feel-chip"]'))?.focus({ preventScroll: true });
  }, []);
  const back = useRef(returnFocus);
  back.current = returnFocus;
  useEffect(() => () => back.current?.()?.focus({ preventScroll: true }), []);
  const onKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    onClose();
  };
  return (
    <section ref={panel} className="partsheet diecut" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="feel-sheet" onKeyDown={onKey}>
      <div className="partsheet__head">
        <h3 className="partsheet__title" id={`${id}-title`}>
          {QUICK_COPY.feel}
        </h3>
        <button type="button" className="partsheet__close" aria-label={QUICK_COPY.close} data-testid="feel-sheet-close" onClick={onClose}>
          <CloseIcon width={20} height={20} />
        </button>
      </div>
      <p className="create__hint">{QUICK_COPY.feelLine}</p>
      <FeelRows manifest={manifest} draft={draft} onChange={onChange} labelId={`${id}-title`} />
    </section>
  );
}
