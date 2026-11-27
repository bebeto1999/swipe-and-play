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

/** The result sticker's record lines: how the run did against the record, the next rung, and the record's tag. */
export function RecordResult({ outcome, record, ladder, onOpenHolder, onArm, onChallenge }: RecordResultProps) {
  let lines: string[];
  let shown: GameRecord | null;
  if (outcome.kind === 'fell') {
    const kept = outcome.claim !== 'refused';
    lines = kept ? [beatLine(outcome.was)] : [beatLine(outcome.was), 'The run couldn’t be checked, so the record stays as it was.'];
    shown = kept ? (outcome.claim === 'kept' && record?.mine ? record : { game: outcome.was.game, score: outcome.score, holder: null, mine: true }) : outcome.was;
  } else if (outcome.kind === 'guest') {
    lines = [beatLine(outcome.was), RECORD_SIGN_IN_LINE];
    shown = outcome.was;
  } else {
    const rung = nextRung(outcome.score, ladder, outcome.record);
    const stands = standsLine(outcome.record);
    lines = [...(rung && rung.rung !== 'record' ? [rungLine(rung)] : []), ...(stands ? [stands] : [])];
    shown = record ?? outcome.record;
  }
  return (
    <div className="card__record" data-testid="record-result" data-outcome={outcome.kind === 'fell' ? (outcome.claim === 'refused' ? 'refused' : 'fell') : outcome.kind}>
      {lines.map((line) => (
        <p key={line} className="card__record-line">
          {line}
        </p>
      ))}
      {shown ? <RecordTag record={shown} onOpenHolder={onOpenHolder} onArm={onArm} onChallenge={onChallenge} testId="result-record-tag" className="card__record-tag" /> : null}
    </div>
  );
}
