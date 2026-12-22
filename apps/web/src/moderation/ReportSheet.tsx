import { t, tn } from '@sap/shared/i18n';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { REPORT_NOTE_MAX, REPORT_REASONS, REPORT_REASON_LABELS, isReportReason, type ReportReason } from '@sap/shared';
import { CheckIcon } from '../feed/icons';
import { useSheetViewport } from '../shell/keyboard';

/**
 * The report sheet (step 32): one step from a card's rail Report, for any game on any screen (the
 * feed, the grid's player, Saved's and the profile's). A closed reason select, an optional short note
 * (at most `REPORT_NOTE_MAX` characters, read by the review team only, never shown to anyone else and
 * never in an event) and one action, "Report and hide": the app hides the game on this device at once,
 * queues the report for step 33's review and says thanks. Built like the Sign in sheet: modal (the app
 * makes the rest inert and holds the game under it still), keys stop at it, Escape, the scrim and
 * Cancel close it; focus starts on the select and returns to Report on a cancel.
 * Afterglow (2026-12-07, AfterglowReport): the reasons are a radio group of choice tiles, two a row (native radios inside
 * their labels, so the arrows move between them as ever; picked, the tile turns light with a tick), named "What’s wrong?";
 * focus starts on the group's first reason (the picked one once there is one). Nothing picked on Report and hide: the
 * group is marked invalid and says "Pick a reason first." under it.
 */
export const REPORT_TITLE = t('Report this game');
/** v1.1 step 3: the same sheet on a creator's page. */
export const REPORT_CREATOR_TITLE = t('Report this creator');
export const reportCreatorLead = (name: string): string => t`Tell us what’s wrong with ${name}. Their page and games disappear from this device right away.`;
/** Part 6: the same sheet on a player's moment (Home's post, the profile's Moments). */
export const REPORT_MOMENT_TITLE = t('Report this moment');
/** Part 2: the same sheet on someone's story (the viewer's ···; "teaser" before 2026-12-11). */
export const REPORT_TEASER_TITLE = t('Report this story');
export const REPORT_REASON_LABEL = t('What’s wrong?');
/** The select's empty choice before Afterglow; kept for callers (the radio group starts with nothing picked). */
export const REPORT_REASON_UNSAID = t('Pick a reason');
export const REPORT_NOTE_LABEL = t('Anything else? (optional)');
export const REPORT_NOTE_HINT = t('Only the review team reads this. Other players never see it.');
export const REPORT_SUBMIT = t('Report and hide');
export const REPORT_CANCEL = t('Cancel');
export const REPORT_PICK_ONE = t('Pick a reason first.');

/** The line under the head: what happens, before anything is sent. */
export const reportLead = (title: string): string => t`Tell us what’s wrong with ${title}. It disappears from this device right away.`;
/** Said (politely) once the game is hidden; honest that the report has not left the device (it waits for step 33). */
export const reportedNote = (title: string): string => t`${title} is hidden on this device. Thanks, your report is saved here to send later.`;
/** How much of the note is left. */
export const noteLeft = (note: string): string => {
  const left = Math.max(0, REPORT_NOTE_MAX - note.length);
  return tn(left, '1 character left', '{n} characters left');
};

export interface ReportSheetProps {
  /** The reported game's title. */
  title: string;
  /** Report and hide: the reason and the note as typed (the store trims and caps it). */
  onReport: (reason: ReportReason, note: string) => void;
  onCancel: () => void;
  /** v1.1 step 3: what is reported (a creator's page reads "Report this creator"; part 6: "Report this moment"; stories: "Report this story"). */
  target?: 'game' | 'creator' | 'moment' | 'teaser';
}

export function ReportSheet({ title, onReport, onCancel, target = 'game' }: ReportSheetProps) {
  // 2026-12-09: the sheet stays above a phone's keyboard while its field has it (shell/keyboard.ts).
  const viewport = useSheetViewport();
  const titleId = useId();
  const leadId = useId();
  const reasonId = useId();
  const noteId = useId();
  const hintId = useId();
  const errorId = useId();
  const reasons = useRef<HTMLDivElement>(null);
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [note, setNote] = useState('');
  const [missing, setMissing] = useState(false);
  const cancel = useRef(onCancel);
  cancel.current = onCancel;
  // The control that opened the sheet (Report on the rail), read once at the first render.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));

  /** Focus into the reasons: the picked one, else the first (as a radio group takes the Tab). */
  const focusReasons = () => (reasons.current?.querySelector<HTMLInputElement>('input:checked') ?? reasons.current?.querySelector<HTMLInputElement>('input'))?.focus({ preventScroll: true });

  useEffect(() => {
    focusReasons();
    // On a cancel the app has lifted `inert` in the same commit, so Report can take focus again; after
    // a report its card is gone (the app moves focus on).
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  // Keys stop at the sheet: the feed does not page and a card does not take Escape under it. Typing,
  // the radios' arrows and Tab are the browser's own and still work.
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
      focusReasons();
      return;
    }
    onReport(reason, note);
  };

  return (
    <div
      className="sheet"
      data-testid="report-sheet"
      data-keyboard={viewport.keyboard ? 'open' : undefined}
      style={viewport.style}
      onClick={(event) => {
        if (event.target === event.currentTarget) cancel.current();
      }}
    >
      <section className="sheet__panel report" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={leadId}>
        <h2 className="sheet__title" id={titleId}>
          {target === 'creator' ? REPORT_CREATOR_TITLE : target === 'moment' ? REPORT_MOMENT_TITLE : target === 'teaser' ? REPORT_TEASER_TITLE : REPORT_TITLE}
        </h2>
        <p className="report__lead" id={leadId}>
          {target === 'creator' ? reportCreatorLead(title) : reportLead(title)}
        </p>
        <form className="report__form" onSubmit={submit} noValidate>
          <div className="report__reasons">
            <p className="report__label" id={reasonId}>
              {REPORT_REASON_LABEL}
            </p>
            <div
              ref={reasons}
              className="report__choices"
              role="radiogroup"
              aria-labelledby={reasonId}
              aria-required="true"
              aria-invalid={missing && !reason ? true : undefined}
              aria-describedby={missing && !reason ? errorId : undefined}
              data-testid="report-reason"
            >
              {REPORT_REASONS.map((value) => (
                <label key={value} className="chip chip--tile report__choice" data-reason={value}>
                  <input
                    type="radio"
                    className="report__radio"
                    name={reasonId}
                    value={value}
                    checked={reason === value}
                    onChange={(event) => {
                      const picked = event.target.value;
                      if (isReportReason(picked)) setReason(picked);
                    }}
                  />
                  {REPORT_REASON_LABELS[value]}
                  {reason === value ? <CheckIcon className="report__tick" width={18} height={18} strokeWidth={2.8} /> : null}
                </label>
              ))}
            </div>
            {missing && !reason ? (
              <p className="report__error" id={errorId} role="alert">
                {REPORT_PICK_ONE}
              </p>
            ) : null}
          </div>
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
