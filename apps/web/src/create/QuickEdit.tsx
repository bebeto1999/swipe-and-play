import { useId } from 'react';
import { FEEL_CUSTOM, feelLabel, feelOf, feelParams, paramValue, type EditorPart, type Game, type TemplateManifest } from '@sap/templates';

/**
 * v1.2 step 5 (`credit0`), the preview side of the editor, beside the tap on the preview itself:
 *
 * - `PartsRow`: every tappable part of the game as a chip (`@sap/templates` `editorParts`: the picture slots, the
 *   scene parts, the title, a text template's questions or scenes). A hit test on a canvas is not accessible, so
 *   this row is the keyboard's and the screen reader's way to the same sheet; a tap on a chip opens it too.
 * - `FeelRows`: the numbers that carry feel words in the manifest (`feel.ts`), each as a row of chips (Chill,
 *   Normal, Hectic); a value set on the form's slider that matches no word reads "Custom". A tap sets the value
 *   and the preview follows at once (the same draft as the form: one source of truth).
 */
export const QUICK_COPY = {
  parts: 'Parts you can change',
  feel: 'How it feels',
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

export function FeelRows({ manifest, draft, onChange }: { manifest: TemplateManifest; draft: Game; onChange: (next: Game) => void }) {
  const id = useId();
  const params = feelParams(manifest);
  if (!params.length) return null;
  return (
    <div className="quick__group" data-testid="feel-rows">
      <span className="create__label" id={`${id}-label`}>
        {QUICK_COPY.feel}
      </span>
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
