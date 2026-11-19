import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { REPORT_NOTE_MAX, REPORT_REASONS, REPORT_REASON_LABELS, isReportReason, type ReportReason } from '@sap/shared';

/**
 * The report sheet (step 32): one step from a card's rail Report, for any game on any screen (the
 * feed, the grid's player, Saved's and the profile's). A closed reason select, an optional short note
 * (at most `REPORT_NOTE_MAX` characters, read by the review team only, never shown to anyone else and
 * never in an event) and one action, "Report and hide": the app hides the game on this device at once,
 * queues the report for step 33's review and says thanks. Built like the Sign in sheet: modal (the app
 * makes the rest inert and holds the game under it still), keys stop at it, Escape, the scrim and
 * Cancel close it; focus starts on the select and returns to Report on a cancel.
 */
export const REPORT_TITLE = 'Report this game';
/** v1.1 step 3: the same sheet on a creator's page. */
export const REPORT_CREATOR_TITLE = 'Report this creator';
export const reportCreatorLead = (name: string): string => `Tell us what’s wrong with ${name}. Their page and games disappear from this device right away.`;
export const REPORT_REASON_LABEL = 'What’s wrong?';
export const REPORT_REASON_UNSAID = 'Pick a reason';
export const REPORT_NOTE_LABEL = 'Anything else? (optional)';
export const REPORT_NOTE_HINT = 'Only the review team reads this. Other players never see it.';
export const REPORT_SUBMIT = 'Report and hide';
export const REPORT_CANCEL = 'Cancel';
export const REPORT_PICK_ONE = 'Pick a reason first.';

/** The line under the head: what happens, before anything is sent. */
export const reportLead = (title: string): string => `Tell us what’s wrong with ${title}. It disappears from this device right away.`;
/** Said (politely) once the game is hidden; honest that the report has not left the device (it waits for step 33). */
export const reportedNote = (title: string): string => `${title} is hidden on this device. Thanks, your report is saved here to send later.`;
/** How much of the note is left. */
export const noteLeft = (note: string): string => {
  const left = Math.max(0, REPORT_NOTE_MAX - note.length);
  return left === 1 ? '1 character left' : `${left} characters left`;
};

export interface ReportSheetProps {
  /** The reported game's title. */
  title: string;
  /** Report and hide: the reason and the note as typed (the store trims and caps it). */
  onReport: (reason: ReportReason, note: string) => void;
  onCancel: () => void;
  /** v1.1 step 3: what is reported (a creator's page reads "Report this creator"). */
  target?: 'game' | 'creator';
}

export function ReportSheet({ title, onReport, onCancel, target = 'game' }: ReportSheetProps) {
  const titleId = useId();
  const leadId = useId();
  const reasonId = useId();
  const noteId = useId();
  const hintId = useId();
  const errorId = useId();
  const select = useRef<HTMLSelectElement>(null);
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [note, setNote] = useState('');
  const [missing, setMissing] = useState(false);
  const cancel = useRef(onCancel);
  cancel.current = onCancel;
  // The control that opened the sheet (Report on the rail), read once at the first render.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));

  useEffect(() => {
    select.current?.focus({ preventScroll: true });
    // On a cancel the app has lifted `inert` in the same commit, so Report can take focus again; after
    // a report its card is gone (the app moves focus on).
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  // Keys stop at the sheet: the feed does not page and a card does not take Escape under it. Typing,
  // the select's arrows and Tab are the browser's own and still work.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key !== 'Escape') return;
      event.preventDefault();
      cancel.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reason) {
      setMissing(true);
      select.current?.focus({ preventScroll: true });
      return;
    }
    onReport(reason, note);
  };

  return (
    <div
      className="sheet"
      data-testid="report-sheet"
      onClick={(event) => {
        if (event.target === event.currentTarget) cancel.current();
      }}
    >
      <section className="sheet__panel report diecut" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={leadId}>
        <h2 className="sheet__title" id={titleId}>
          {target === 'creator' ? REPORT_CREATOR_TITLE : REPORT_TITLE}
        </h2>
        <p className="report__lead" id={leadId}>
          {target === 'creator' ? reportCreatorLead(title) : reportLead(title)}
        </p>
        <form className="report__form" onSubmit={submit} noValidate>
          <label className="report__label" htmlFor={reasonId}>
            {REPORT_REASON_LABEL}
          </label>
          <select
            ref={select}
            id={reasonId}
            className="report__select"
            value={reason}
            required
            aria-invalid={missing && !reason ? true : undefined}
            aria-describedby={missing && !reason ? errorId : undefined}
            data-testid="report-reason"
            onChange={(event) => {
              const value = event.target.value;
              setReason(isReportReason(value) ? value : '');
            }}
          >
            <option value="" disabled>
              {REPORT_REASON_UNSAID}
            </option>
            {REPORT_REASONS.map((value) => (
              <option key={value} value={value}>
                {REPORT_REASON_LABELS[value]}
              </option>
            ))}
          </select>
          {missing && !reason ? (
            <p className="report__error" id={errorId} role="alert">
              {REPORT_PICK_ONE}
            </p>
          ) : null}
          <label className="report__label" htmlFor={noteId}>
            {REPORT_NOTE_LABEL}
          </label>
          <textarea id={noteId} className="report__note" rows={2} maxLength={REPORT_NOTE_MAX} value={note} aria-describedby={hintId} data-testid="report-note-field" onChange={(event) => setNote(event.target.value.slice(0, REPORT_NOTE_MAX))} />
          <p className="report__hint" id={hintId}>
            {REPORT_NOTE_HINT} <span className="report__left">{noteLeft(note)}</span>
          </p>
          <div className="report__actions">
            <button type="submit" className="btn btn--primary report__submit" data-testid="report-submit">
              {REPORT_SUBMIT}
            </button>
            <button type="button" className="btn btn--ghost report__cancel" onClick={() => cancel.current()}>
              {REPORT_CANCEL}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
