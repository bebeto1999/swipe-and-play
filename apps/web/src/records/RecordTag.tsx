import { useId, useState } from 'react';
import { RECORD_SIGN_IN_LINE, beatLine, holderName, nextRung, recordScore, recordTagText, rungLine, standsLine, type GameRecord, type RecordLadder } from '@sap/shared';
import type { RecordOutcome } from './useCardRecord';

/**
 * v2.0 step 23: the record's lime tag, "Best · @sam · 1,300" ("Best · you · 1,340"), and what a tap on it offers: the holder's
 * creator page (only when the holder has one: a handle) and a challenge against the record ("Beat 1,300": the card arms the
 * target and the run starts), or for the player's own record, a friend challenged to beat it. A tap on the tag opens the two
 * pills under it; a tap on a pill acts and closes them. Taps fire on release (a click). Minimal on purpose: step 24's card and
 * step 25's sticker restyle it over the same props.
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
  /** The player's own record: a friend challenged to beat it (the result sticker's Challenge a friend, with the record's score). */
  onChallenge?: () => void;
  className?: string;
  testId?: string;
}

export function RecordTag({ record, onOpenHolder, onArm, onChallenge, className, testId = 'record-tag' }: RecordTagProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const text = recordTagText(record);
  if (!text || record.score === null) return null;
  const handle = !record.mine && record.holder?.handle ? record.holder.handle : null;
  const actions: Array<{ key: string; label: string; act: () => void }> = [];
  if (handle && onOpenHolder) actions.push({ key: 'holder', label: RECORD_PAGE(record), act: () => onOpenHolder(handle) });
  if (!record.mine && onArm) actions.push({ key: 'arm', label: RECORD_ARM(record.score), act: onArm });
  if (record.mine && onChallenge) actions.push({ key: 'challenge', label: RECORD_CHALLENGE, act: onChallenge });
  if (!actions.length) {
    return (
      <p className={`tag record-tag__tag${className ? ` ${className}` : ''}`} data-testid={testId} data-mine={record.mine ? 'true' : 'false'}>
        {text}
      </p>
    );
  }
  return (
    <div className={`record-tag${className ? ` ${className}` : ''}`} data-testid={testId} data-mine={record.mine ? 'true' : 'false'} data-open={open ? 'true' : 'false'}>
      <button type="button" className="tag record-tag__tag" aria-expanded={open} aria-controls={menuId} data-testid={`${testId}-button`} onClick={() => setOpen((was) => !was)}>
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
    </div>
  );
}

export interface RecordResultProps {
  outcome: RecordOutcome;
  /** The game's record now (after a kept claim: the player's). */
  record: GameRecord | null;
  /** The same leaderboard's rungs (`score_rank`), for the next one. */
  ladder?: RecordLadder | null;
  onOpenHolder?: (handle: string) => void;
  onArm?: () => void;
  onChallenge?: () => void;
}

/** The line under a beaten record the server would not keep (its replay differed, the day's claims spent, offline). */
export const RECORD_REFUSED_LINE = 'The run couldn’t be checked, so the record stays as it was.';

/**
 * The result sticker's record lines: how the run did against the record, the next rung, and the record's tag. v2.0 step 25
 * (`myfrh3b`, the box's two states): the record STANDS: "Next rung: top 10 at 980." (top 10, then top 3, then "the record",
 * so there is always a reachable target) then "@sam’s 1,300 still stands." and the holder's tappable tag; one's own record
 * standing says only "Your 1,340 is still the record." (no rung above the top). The record is BEATEN: "You beat @sam’s
 * 1,300." and the tag "Best · you · 1,340" (the sticker's head says "You did it!" in the win green with "New record").
 */
export function RecordResult({ outcome, record, ladder, onOpenHolder, onArm, onChallenge }: RecordResultProps) {
  let lines: Array<{ key: string; text: string }>;
  let shown: GameRecord | null;
  if (outcome.kind === 'fell') {
    const kept = outcome.claim !== 'refused';
    lines = [{ key: 'beat', text: beatLine(outcome.was) }, ...(kept ? [] : [{ key: 'refused', text: RECORD_REFUSED_LINE }])];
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
    <div className="card__record" data-testid="record-result" data-outcome={outcome.kind === 'fell' ? (outcome.claim === 'refused' ? 'refused' : 'fell') : outcome.kind}>
      {lines.map((line) => (
        <p key={line.key} className="card__record-line" data-line={line.key}>
          {line.text}
        </p>
      ))}
      {shown ? <RecordTag record={shown} onOpenHolder={onOpenHolder} onArm={onArm} onChallenge={onChallenge} testId="result-record-tag" className="card__record-tag" /> : null}
    </div>
  );
}
