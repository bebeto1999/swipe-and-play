import { t } from '@sap/shared/i18n';
import { useEffect, useId, useRef, useState } from 'react';
import {
  BEST_REPORT_ASK,
  BEST_REPORT_FAILED_LINE,
  BEST_REPORT_KEEP,
  BEST_REPORT_LABEL,
  BEST_REPORT_SEND,
  RECORD_SIGN_IN_LINE,
  WEEK_BOARD_TITLE,
  WEEK_SIGN_IN_LINE,
  beatLine,
  bestReportLine,
  crownName,
  crownTagText,
  guestBeatLine,
  holderName,
  nextRung,
  recordScore,
  recordTagText,
  rungLine,
  standsLine,
  weekPlaceLine,
  type BestReportAnswer,
  type GameRecord,
  type RecordLadder,
  type WeekBoard,
} from '@sap/shared';
import { CrownIcon, TrophyIcon } from '../feed/icons';
import { Face } from '../identity/Face';
import { VerifiedBadge } from '../identity/VerifiedBadge';
import type { RecordOutcome } from './useCardRecord';
import { StoryFace } from '../teasers/StoryRing';

/**
 * v2.0 step 23: the best score's tag (Afterglow: a cyan pill with a trophy), "Best · @sam · 1,300" ("Best · you · 1,340"), and what a tap on it offers: the holder's
 * creator page (only when the holder has one: since 2026-12-09 any account's handle shows, with its avatar drawn before it,
 * and the page only when one goes with it) and a challenge against the best ("Beat 1,300": the card arms the
 * target and the run starts), or for the player's own best, a friend challenged to beat it. A tap on the tag opens the
 * pills under it; a tap on a pill acts and closes them. Taps fire on release (a click). Minimal on purpose: step 24's card and
 * step 25's sticker restyle it over the same props. Global best scores (2026-12-08): the words say "best score", never
 * "verified": the score is the player's, checked only for sense. A signed-in account may report someone else's best from the
 * same menu ("Report this score"): it asks in place first (the comments' pattern: one muted line, "Keep it" focused, "Report
 * it"), then says one calm muted line under the tag (a polite live region); 3 accounts' reports hide it until the owner looks.
 */
export const RECORD_ARM = (score: number) => t`Beat ${recordScore(score)}`;
export const RECORD_PAGE = (record: GameRecord) => t`${holderName(record)}’s page`;
export const RECORD_CHALLENGE = t('Challenge a friend to beat it');

/**
 * The tag's words, the holder's face drawn before their handle when they picked one (2026-12-09; decorative: the words name
 * them), and since part 4b the owner's badge right after the handle.
 */
function TagWords({ record, text }: { record: GameRecord; text: string }) {
  const holder = !record.mine && record.holder?.handle ? record.holder : null;
  const name = holderName(record);
  const at = holder ? text.indexOf(name) : -1;
  if (!holder || at < 0) return <>{text}</>;
  const after = at + name.length;
  return (
    <>
      {text.slice(0, at)}
      <HolderAvatar avatar={holder.avatar} photo={holder.photo} className="record-tag__avatar" />
      {holder.verified ? (
        <>
          <span className="record-tag__name">{name}</span>
          <VerifiedBadge className="record-tag__verified" />
        </>
      ) : (
        <span className="record-tag__name">{name}</span>
      )}
      {text.slice(after)}
    </>
  );
}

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
  const box = useRef<HTMLDivElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);
  // A tap anywhere else puts the menu away: left open, it came back over Paused after the run that tap began (2026-12-28).
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('click', away, true);
    return () => document.removeEventListener('click', away, true);
  }, [open]);
  const text = recordTagText(record);
  if (!text || record.score === null) return null;
  const handle = !record.mine && record.holder?.handle ? record.holder.handle : null;
  const actions: Array<{ key: string; label: string; act: () => void }> = [];
  if (handle && record.holder?.page && onOpenHolder) actions.push({ key: 'holder', label: RECORD_PAGE(record), act: () => onOpenHolder(handle) });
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
        <TagWords record={record} text={text} />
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
    <div ref={box} className={`record-tag${className ? ` ${className}` : ''}`} data-testid={testId} data-mine={record.mine ? 'true' : 'false'} data-open={open ? 'true' : 'false'}>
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
        <TagWords record={record} text={text} />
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

/**
 * Weekly crowns (2026-12-10): a best's or a crown's holder's picture (decorative: the words name them), the one place for the
 * best's pill, the crown pill and the week's board. Part 4b ("faces everywhere"): the Face, the holder's screened photo when
 * the server sent one (`records_for`, `crown_week_json`: 16 and over only; a teen's is the handle and drawn avatar), else the
 * library avatar; nothing without either.
 */
export function HolderAvatar({ avatar, photo, className }: { avatar: string | undefined; photo?: string | undefined; className?: string }) {
  if (!avatar && !photo) return null;
  return <Face id={avatar} photo={photo} adult={Boolean(photo)} className={className} />;
}

/** The week's crown on the card's shoulder, under the best: "@kim · this week" (filled when it is the viewer's), words only. */
export function CrownTag({ week, className, testId = 'crown-tag' }: { week: WeekBoard | undefined; className?: string; testId?: string }) {
  const text = crownTagText(week);
  const first = week?.top[0];
  if (!text || !first) return null;
  const name = crownName(first);
  const other = !first.mine && first.handle ? first : null;
  return (
    <p className={`tag record-tag__tag crown-tag${className ? ` ${className}` : ''}`} data-testid={testId} data-mine={first.mine ? 'true' : 'false'}>
      <CrownIcon width={16} height={16} strokeWidth={2.2} />
      <span className="visually-hidden">{t('This week’s crown:')} </span>
      <HolderAvatar avatar={other?.avatar} photo={other?.photo} className="record-tag__avatar" />
      <span className="record-tag__name">{name}</span>
      {other?.verified ? <VerifiedBadge className="record-tag__verified" /> : null}
      {text.slice(name.length)}
    </p>
  );
}

/** The result panel's week: "Top 3 this week", each place with its holder and score (the viewer's lit), then the viewer's place. */
export function WeekBoardView({ week }: { week: WeekBoard }) {
  if (!week.top.length) return null;
  const line = weekPlaceLine(week);
  return (
    <section className="week-board" aria-label={WEEK_BOARD_TITLE} data-testid="week-board">
      <p className="week-board__title" aria-hidden="true">
        <CrownIcon width={14} height={14} strokeWidth={2.4} />
        {WEEK_BOARD_TITLE}
      </p>
      <ol className="week-board__list">
        {week.top.map((place) => (
          <li key={place.place} className="week-board__row" data-mine={place.mine ? 'true' : 'false'} data-testid="week-place" data-place={place.place}>
            <span className="week-board__place">{place.place}</span>
            {/* Stories everywhere (2026-12-16): a holder with a live story wears the ring; a tap opens it. */}
            <StoryFace handle={!place.mine && place.handle && (place.avatar || place.photo) ? place.handle : null}>
              <HolderAvatar avatar={!place.mine && place.handle ? place.avatar : undefined} photo={!place.mine && place.handle ? place.photo : undefined} className="week-board__avatar" />
            </StoryFace>
            <span className="week-board__name">
              {crownName(place)}
              {!place.mine && place.handle && place.verified ? <VerifiedBadge className="record-tag__verified" /> : null}
            </span>
            <span className="week-board__score">{recordScore(place.score)}</span>
          </li>
        ))}
      </ol>
      {line ? (
        <p className="week-board__mine" data-testid="week-place-line">
          {line}
        </p>
      ) : null}
    </section>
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

/** The line under a beaten best the server would not show (no run it knew of, the day's claims spent, beaten first). */
export const RECORD_REFUSED_LINE = t('This run wasn’t kept, so the best score stays as it was.');
/** The same on a game nobody holds yet (2026-12-09: every new game; "stays as it was" would claim a best that isn't there). */
export const RECORD_REFUSED_FIRST_LINE = t('This run wasn’t kept, so there’s no best score here yet.');
/** The line under a beaten best whose claim did not get through: the run waits on the device and goes again (`waitingRuns.ts`). */
export const RECORD_WAITING_LINE = t('We’ll send your score as soon as we can.');
/** The line under a beaten best held for a look (a jump far past the best: shown only once the owner has looked). */
export const RECORD_HELD_LINE = t('Big jump! It shows once we’ve had a look.');

/**
 * The result sticker's best-score lines: how the run did against the best, the next rung, and the best's tag. v2.0 step 25
 * (`myfrh3b`, the box's two states): the best STANDS: "Next rung: top 10 at 980." (top 10, then top 3, then "the best
 * score", so there is always a reachable target) then "@sam’s 1,300 still stands." and the holder's tappable tag; one's own
 * best standing says only "Your 1,340 is still the best score." (no rung above the top). The best is BEATEN: "You beat
 * @sam’s 1,300." and the tag "Best · you · 1,340" (the sticker's head says "You did it!" in the win green with "New best
 * score"); a claim not kept says so in one calm line (a held one: it waits for a look), and the old best's tag stays; one that
 * could not be sent yet says when it will be.
 */
export function RecordResult({ outcome, record, ladder, onOpenHolder, onArm, onChallenge, onReport }: RecordResultProps) {
  let lines: Array<{ key: string; text: string }>;
  let shown: GameRecord | null;
  const held = outcome.kind === 'fell' && outcome.claim === 'refused' && outcome.reason === 'held';
  if (outcome.kind === 'fell') {
    const kept = outcome.claim !== 'refused';
    // A refusal on a game nobody holds yet says only that (never "You set the first best score" before it).
    const open = outcome.was.score === null;
    const beat = kept || held || !open ? [{ key: 'beat', text: beatLine(outcome.was) }] : [];
    const waiting = outcome.claim === 'waiting' ? [{ key: 'waiting', text: RECORD_WAITING_LINE }] : [];
    lines = [...beat, ...waiting, ...(kept ? [] : [held ? { key: 'held', text: RECORD_HELD_LINE } : { key: 'refused', text: open ? RECORD_REFUSED_FIRST_LINE : RECORD_REFUSED_LINE }])];
    shown = kept ? (outcome.claim === 'kept' && record?.mine ? record : { game: outcome.was.game, score: outcome.score, holder: null, mine: true }) : outcome.was;
  } else if (outcome.kind === 'guest') {
    lines = [
      { key: 'beat', text: guestBeatLine(outcome.was) },
      { key: 'sign-in', text: RECORD_SIGN_IN_LINE },
    ];
    shown = outcome.was;
  } else {
    const rung = outcome.record.mine ? null : nextRung(outcome.score, ladder, outcome.record);
    const stands = standsLine(outcome.record);
    lines = [
      ...(rung ? [{ key: 'rung', text: rungLine(rung) }] : []),
      ...(stands ? [{ key: 'stands', text: stands }] : []),
      ...(outcome.week === 'guest' ? [{ key: 'week-sign-in', text: WEEK_SIGN_IN_LINE }] : []),
    ];
    shown = record ?? outcome.record;
  }
  // Weekly crowns (2026-12-10): the week's top 3 under the best, as the card knows it now (after a kept claim: with the run).
  const week = (record ?? (outcome.kind === 'stands' ? outcome.record : outcome.was)).week;
  return (
    <div
      className="card__record"
      data-testid="record-result"
      data-outcome={outcome.kind === 'fell' ? (held ? 'held' : outcome.claim === 'refused' ? 'refused' : 'fell') : outcome.kind}
      // 2026-12-11: a best the player just took is said by the head ("New best score") and the line above; its pill
      // ("Best · you · N") is then out of sight (styles/records.css), which keeps the result short.
      data-own={outcome.kind === 'fell' && outcome.claim !== 'refused' && shown?.mine ? 'true' : undefined}
    >
      {lines.map((line) => (
        <p key={line.key} className="card__record-line" data-line={line.key}>
          {line.text}
        </p>
      ))}
      {shown ? <RecordTag record={shown} onOpenHolder={onOpenHolder} onArm={onArm} onChallenge={onChallenge} onReport={onReport} testId="result-record-tag" className="card__record-tag" /> : null}
      {week ? <WeekBoardView week={week} /> : null}
    </div>
  );
}
