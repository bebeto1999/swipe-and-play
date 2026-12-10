import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BEST_MIN_SECONDS, takesRecord, takesWeek, weekTopPlace, type BestReportAnswer, type GameRecord, type RecordReason } from '@sap/shared';
import { readRecord, rememberRecord, type RecordSource } from './source';

/**
 * What a card knows of its game's best score, and what a run did to it (global best scores, 2026-12-08; v2.0 step 23's
 * hook). The one hook the feed card reads; its words are `@sap/shared` `records.ts`, its tag and lines `RecordTag.tsx`.
 *
 * - `record`: the game's best once the card has been on screen (null: none to show: a teen's or an unknown band's game, a
 *   game not published, hidden by reports, or no server; since 2026-12-09 there is no plays gate);
 * - `armed`: the player armed a challenge against it (the tag's "Beat 1,300"): the card shows the target until the run ends;
 * - `outcome`, after a run of play: `fell` (an account's run beat it: "You did it!", the claim on its way to `claim_best`
 *   with the run's score and seconds, then `kept`, or `refused`: not shown, with the server's word when it gave one, `held`
 *   included, and the heading is Game over again), `guest` (a guest's run would have: the best is an account's), `stands` (the
 *   best still stands: the next rung). Weekly crowns (2026-12-10): a run under the best that beats the account's own best of
 *   the week (and lasted `BEST_MIN_SECONDS`) goes to `claim_best` too; `stands.week` says how (`sending`, `kept`: the card's
 *   record carries the new board, `refused`), or `guest`: a guest's run would have made this week's top 3;
 * - `report`: reports the shown best (`report_best`), offered only to a signed-in account on someone else's best, and only
 *   where the source can take a report (absent otherwise: the tag offers no Report).
 */
export type RecordOutcome =
  | { kind: 'fell'; was: GameRecord; score: number; claim: 'sending' | 'kept' | 'refused'; reason?: RecordReason }
  | { kind: 'guest'; was: GameRecord; score: number }
  | { kind: 'stands'; record: GameRecord; score: number; week?: 'sending' | 'kept' | 'refused' | 'guest' };

export interface CardRecord {
  record: GameRecord | null;
  outcome: RecordOutcome | null;
  armed: boolean;
  arm(): void;
  /** A run of play ended with `score` after `seconds` of play. */
  onOver(score: number, seconds: number): void;
  /** A new run starts (Play again, a fresh card): the outcome goes, the target stays armed. */
  reset(): void;
  /** Reports the best shown on the game (absent: a guest, the player's own best, none shown, or no source that takes reports). */
  report?: () => Promise<BestReportAnswer>;
}

export function useCardRecord(game: string, source: RecordSource | null, active: boolean): CardRecord {
  const [record, setRecord] = useState<GameRecord | null>(null);
  const [outcome, setOutcome] = useState<RecordOutcome | null>(null);
  const [armed, setArmed] = useState(false);
  const live = useRef(true);
  const latest = useRef(record);
  latest.current = record;

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  // Read once the card is on screen (and again a minute later at most: the source's cache).
  useEffect(() => {
    if (!source || !active) return;
    let on = true;
    readRecord(source, game)
      .then((next) => {
        if (on) setRecord(next);
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [source, game, active]);

  const onOver = useCallback(
    (score: number, seconds: number) => {
      const was = latest.current;
      setArmed(false);
      if (!was || !source) return setOutcome(null);
      if (!takesRecord(was, score)) {
        if (was.score === null) return setOutcome(null);
        const stands: RecordOutcome & { kind: 'stands' } = { kind: 'stands', record: was, score };
        setOutcome(stands);
        // Weekly crowns: a run that beats the account's own best of the week is claimed for the week's board.
        if (!takesWeek(was.week, score) || !(seconds >= BEST_MIN_SECONDS)) return;
        void source.account().then((account) => {
          if (!live.current) return;
          if (!account) return setOutcome(weekTopPlace(was.week, score) === null ? stands : { ...stands, week: 'guest' });
          setOutcome({ ...stands, week: 'sending' });
          source
            .claim(game, score, seconds)
            .then((answer) => {
              if (!live.current) return;
              if (!answer.ok) return setOutcome({ ...stands, week: 'refused' });
              // Kept for the week (or, if the best had moved meanwhile, as the best: the server knows better).
              const next = answer.record ?? { ...(latest.current ?? was), week: answer.week };
              rememberRecord(next);
              setRecord(next);
              setOutcome(answer.record ? { kind: 'fell', was, score, claim: 'kept' } : { ...stands, week: 'kept' });
            })
            .catch(() => {
              if (live.current) setOutcome({ ...stands, week: 'refused' });
            });
        });
        return;
      }
      void source.account().then((account) => {
        if (!live.current) return;
        if (!account) return setOutcome({ kind: 'guest', was, score });
        setOutcome({ kind: 'fell', was, score, claim: 'sending' });
        source
          .claim(game, score, seconds)
          .then((answer) => {
            if (!live.current) return;
            if (answer.ok && answer.record) {
              rememberRecord(answer.record);
              setRecord(answer.record);
              setOutcome({ kind: 'fell', was, score, claim: 'kept' });
            } else if (answer.ok) {
              // Someone got past the best first; the run still counted for the week.
              const next = { ...(latest.current ?? was), week: answer.week };
              rememberRecord(next);
              setRecord(next);
              setOutcome({ kind: 'stands', record: was, score, week: 'kept' });
            } else {
              setOutcome({ kind: 'fell', was, score, claim: 'refused', reason: answer.reason });
            }
          })
          .catch(() => {
            // Offline or the server out of reach: the run is not kept (nothing waits to send it again).
            if (live.current) setOutcome({ kind: 'fell', was, score, claim: 'refused' });
          });
      });
    },
    [game, source],
  );

  const reset = useCallback(() => {
    setOutcome(null);
  }, []);

  const arm = useCallback(() => setArmed(true), []);

  // Whether this device may report the best it shows: asked once someone else's best is on screen.
  const [account, setAccount] = useState(false);
  const reportable = Boolean(source?.report && record && record.score !== null && !record.mine);
  useEffect(() => {
    if (!source || !reportable) return;
    let on = true;
    source
      .account()
      .then((yes) => {
        if (on) setAccount(yes);
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [source, reportable]);
  const report = useMemo(() => {
    const send = source?.report;
    return send && reportable && account ? () => send.call(source, game) : undefined;
  }, [source, reportable, account, game]);

  return { record, outcome, armed, arm, onOver, reset, report };
}
