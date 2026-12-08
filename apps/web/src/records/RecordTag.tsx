import { useEffect, useId, useRef, useState } from 'react';
import {
  BEST_REPORT_ASK,
  BEST_REPORT_FAILED_LINE,
  BEST_REPORT_KEEP,
  BEST_REPORT_LABEL,
  BEST_REPORT_SEND,
  RECORD_SIGN_IN_LINE,
  beatLine,
  bestReportLine,
  holderName,
  nextRung,
  recordScore,
  recordTagText,
  rungLine,
  standsLine,
  type BestReportAnswer,
  type GameRecord,
  type RecordLadder,
} from '@sap/shared';
import { TrophyIcon } from '../feed/icons';
import type { RecordOutcome } from './useCardRecord';

/**
 * v2.0 step 23: the best score's tag (Afterglow: a cyan pill with a trophy), "Best · @sam · 1,300" ("Best · you · 1,340"), and what a tap on it offers: the holder's
 * creator page (only when the holder has one: a handle) and a challenge against the best ("Beat 1,300": the card arms the
 * target and the run starts), or for the player's own best, a friend challenged to beat it. A tap on the tag opens the
 * pills under it; a tap on a pill acts and closes them. Taps fire on release (a click). Minimal on purpose: step 24's card and
 * step 25's sticker restyle it over the same props. Global best scores (2026-12-08): the words say "best score", never
 * "verified": the score is the player's, checked only for sense. A signed-in account may report someone else's best from the
 * same menu ("Report this score"): it asks in place first (the comments' pattern: one muted line, "Keep it" focused, "Report
 * it"), then says one calm muted line under the tag (a polite live region); 3 accounts' reports hide it until the owner looks.
 */
export const RECORD_ARM = (score: number) => `Beat ${recordScore(score)}`;
export const RECORD_PAGE = (record: GameRecord) => `${holderName(record)}’s page`;
export const RECORD_CHALLENGE = 'Challenge a friend to beat it';

export interface RecordTagProps {
  record: GameRecord;
  /** Opens the holder's creator page (absent: no page to open, as for a guest's test or a holder with no handle). */
  onOpenHolder?: (handle: string) => void;
  /** Arms a challenge against the record and plays (absent: nothing to arm, as on a result already). */
  onArm?: () => void;
  /** The player's own best: a friend challenged to beat it (the result sticker's Challenge a friend, with the best's score). */
  onChallenge?: () => void;
  /** Reports the best (`report_best`): given only to a signed-in account on someone else's best. */
  onReport?: () => Promise<BestReportAnswer>;
  className?: string;
  testId?: string;
}

export function RecordTag({ record, onOpenHolder, onArm, onChallenge, onReport, className, testId = 'record-tag' }: RecordTagProps) {
  const [open, setOpen] = useState(false);
  // The report: asking in place, sent (no second Report from this tag), and the line after it.
  const [asking, setAsking] = useState(false);
  const [reported, setReported] = useState(false);
  const [note, setNote] = useState('');
  const keep = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);
  const text = recordTagText(record);
  if (!text || record.score === null) return null;
  const handle = !record.mine && record.holder?.handle ? record.holder.handle : null;
  const actions: Array<{ key: string; label: string; act: () => void }> = [];
  if (handle && onOpenHolder) actions.push({ key: 'holder', label: RECORD_PAGE(record), act: () => onOpenHolder(handle) });
  if (!record.mine && onArm) actions.push({ key: 'arm', label: RECORD_ARM(record.score), act: onArm });
  if (record.mine && onChallenge) actions.push({ key: 'challenge', label: RECORD_CHALLENGE, act: onChallenge });
  if (!record.mine && onReport && !reported) actions.push({ key: 'report', label: BEST_REPORT_LABEL, act: () => (setNote(''), setAsking(true)) });
  const send = () => {
    if (!onReport) return;
    setAsking(false);
    setReported(true);
    onReport()
      .then((answer) => setNote(bestReportLine(answer)))
      .catch(() => {
        // Nothing was counted: the pill comes back for another try.
        setReported(false);
        setNote(BEST_REPORT_FAILED_LINE);
      });
  };
  // The line after a report (a polite live region, there before it speaks), for as long as a report can be or was sent.
  const said =
    onReport || reported ? (
      <p className="record-tag__note" role="status" data-testid={`${testId}-note`}>
        {note}
      </p>
    ) : null;
  if (!actions.length) {
    const tag = (
      <p className={`tag record-tag__tag${!said && className ? ` ${className}` : ''}`} data-testid={said ? `${testId}-text` : testId} data-mine={record.mine ? 'true' : 'false'}>
        <TrophyIcon width={16} height={16} strokeWidth={2.2} />
        {text}
      </p>
    );
    if (!said) return tag;
    // Reported, and nothing else to offer: the tag as words, the line under it.
    return (
      <div className={`record-tag${className ? ` ${className}` : ''}`} data-testid={testId} data-mine="false" data-open="false">
        {tag}
        {said}
      </div>
    );
  }
  return (
    <div className={`record-tag${className ? ` ${className}` : ''}`} data-testid={testId} data-mine={record.mine ? 'true' : 'false'} data-open={open ? 'true' : 'false'}>
      <button
        type="button"
        className="tag record-tag__tag"
        aria-expanded={open}
        aria-controls={menuId}
        data-testid={`${testId}-button`}
        onClick={() => {
          setAsking(false);
          setOpen((was) => !was);
        }}
      >
        <TrophyIcon width={16} height={16} strokeWidth={2.2} />
        {text}
      </button>
      {open ? (
        <div className="record-tag__menu" id={menuId} data-testid={`${testId}-menu`}>
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              className="btn btn--ghost record-tag__pill"
              data-testid={`${testId}-${action.key}`}
              onClick={() => {
                setOpen(false);
                action.act();
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
      ) : null}
      {asking ? (
        <div className="record-tag__ask" role="group" aria-label={BEST_REPORT_LABEL} data-testid={`${testId}-ask`}>
          <p className="record-tag__note">{BEST_REPORT_ASK}</p>
          <div className="record-tag__menu">
            <button ref={keep} type="button" className="btn btn--ghost record-tag__pill" data-testid={`${testId}-keep`} onClick={() => setAsking(false)}>
              {BEST_REPORT_KEEP}
            </button>
            <button type="button" className="btn btn--ghost record-tag__pill" data-testid={`${testId}-send`} onClick={send}>
              {BEST_REPORT_SEND}
            </button>
          </div>
        </div>
      ) : null}
      {said}
    </div>
  );
}

export interface RecordResultProps {
  outcome: RecordOutcome;
  /** The game's best now (after a kept claim: the player's). */
  record: GameRecord | null;
  /** The same leaderboard's rungs (`score_rank`), for the next one. */
  ladder?: RecordLadder | null;
  onOpenHolder?: (handle: string) => void;
  onArm?: () => void;
  onChallenge?: () => void;
  /** Reports the best (a signed-in account, someone else's best): the tag's menu offers it. */
  onReport?: () => Promise<BestReportAnswer>;
}

/** The line under a beaten best the server would not show (no run it knew of, the day's claims spent, beaten first, offline). */
export const RECORD_REFUSED_LINE = 'This run wasn’t kept, so the best score stays as it was.';
/** The line under a beaten best held for a look (a jump far past the best: shown only once the owner has looked). */
export const RECORD_HELD_LINE = 'Big jump! It shows once we’ve had a look.';

/**
 * The result sticker's best-score lines: how the run did against the best, the next rung, and the best's tag. v2.0 step 25
 * (`myfrh3b`, the box's two states): the best STANDS: "Next rung: top 10 at 980." (top 10, then top 3, then "the best
 * score", so there is always a reachable target) then "@sam’s 1,300 still stands." and the holder's tappable tag; one's own
 * best standing says only "Your 1,340 is still the best score." (no rung above the top). The best is BEATEN: "You beat
 * @sam’s 1,300." and the tag "Best · you · 1,340" (the sticker's head says "You did it!" in the win green with "New best
 * score"); a claim not kept says so in one calm line (a held one: it waits for a look), and the old best's tag stays.
 */
export function RecordResult({ outcome, record, ladder, onOpenHolder, onArm, onChallenge, onReport }: RecordResultProps) {
  let lines: Array<{ key: string; text: string }>;
  let shown: GameRecord | null;
  const held = outcome.kind === 'fell' && outcome.claim === 'refused' && outcome.reason === 'held';
  if (outcome.kind === 'fell') {
    const kept = outcome.claim !== 'refused';
    lines = [{ key: 'beat', text: beatLine(outcome.was) }, ...(kept ? [] : [held ? { key: 'held', text: RECORD_HELD_LINE } : { key: 'refused', text: RECORD_REFUSED_LINE }])];
    shown = kept ? (outcome.claim === 'kept' && record?.mine ? record : { game: outcome.was.game, score: outcome.score, holder: null, mine: true }) : outcome.was;
  } else if (outcome.kind === 'guest') {
    lines = [
      { key: 'beat', text: beatLine(outcome.was) },
      { key: 'sign-in', text: RECORD_SIGN_IN_LINE },
    ];
    shown = outcome.was;
  } else {
    const rung = outcome.record.mine ? null : nextRung(outcome.score, ladder, outcome.record);
    const stands = standsLine(outcome.record);
    lines = [...(rung ? [{ key: 'rung', text: rungLine(rung) }] : []), ...(stands ? [{ key: 'stands', text: stands }] : [])];
    shown = record ?? outcome.record;
  }
  return (
    <div className="card__record" data-testid="record-result" data-outcome={outcome.kind === 'fell' ? (held ? 'held' : outcome.claim === 'refused' ? 'refused' : 'fell') : outcome.kind}>
      {lines.map((line) => (
        <p key={line.key} className="card__record-line" data-line={line.key}>
          {line.text}
        </p>
      ))}
      {shown ? <RecordTag record={shown} onOpenHolder={onOpenHolder} onArm={onArm} onChallenge={onChallenge} onReport={onReport} testId="result-record-tag" className="card__record-tag" /> : null}
    </div>
  );
}
