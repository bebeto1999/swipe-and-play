import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BEST_MIN_SECONDS, takesRecord, takesWeek, weekTopPlace, type BestReportAnswer, type GameRecord, type RecordReason } from '@sap/shared';
import { readRecord, rememberRecord, type RecordSource } from './source';
import { appWaitingRuns, type WaitingRun } from './waitingRuns';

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
 *   record carries the new board, `refused`), or `guest`: a guest's run would have made this week's top 3. Since 2026-12-28 a
 *   claim that does not get through is `waiting` (`waitingRuns.ts`: kept on the device and sent again), and a `guest`'s run is
 *   kept the same way, for the sign-in its line asks for;
 * - `report`: reports the shown best (`report_best`), offered only to a signed-in account on someone else's best, and only
 *   where the source can take a report (absent otherwise: the tag offers no Report).
 */
export type RecordOutcome =
  | { kind: 'fell'; was: GameRecord; score: number; claim: 'sending' | 'waiting' | 'kept' | 'refused'; reason?: RecordReason }
  | { kind: 'guest'; was: GameRecord; score: number }
  | { kind: 'stands'; record: GameRecord; score: number; week?: 'sending' | 'waiting' | 'kept' | 'refused' | 'guest' };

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
  /** The run whose result is on show: raised when one ends and when the next starts, so a late answer never speaks over it. */
  const turn = useRef(0);
  /** The best could not be read (offline as the card opened): asked again at every chance, one more `ask` each time. */
  const unread = useRef(false);
  const [ask, setAsk] = useState(0);
  /** The server has said what the best is (or that there is none): until then no best on the card means "not known yet". */
  const answered = useRef(false);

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
        // The server answers: what waited for it can go too.
        void appWaitingRuns().send(source);
        if (!on) return;
        unread.current = false;
        answered.current = true;
        setRecord(next);
      })
      .catch(() => {
        if (on) unread.current = true;
      });
    return () => {
      on = false;
    };
  }, [source, game, active, ask]);

  /** Another chance, when a run starts and when the internet is back: the best that could not be read, the runs that wait. */
  const again = useCallback(() => {
    if (unread.current) setAsk((n) => n + 1);
    if (source) void appWaitingRuns().send(source);
  }, [source]);
  useEffect(() => {
    if (!active) return;
    // Back from another app or a locked phone: a new week may have begun, or the best moved (a quick look away asks nothing: the
    // source's cache). Until 2026-12-28 the card kept last week's board, and a run was measured against last week's own best.
    const back = () => {
      if (document.visibilityState === 'visible') setAsk((n) => n + 1);
    };
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', back);
    };
  }, [active, again]);

  /** What an answer says of the best. One that comes after a better one (two claims on a slow line) never takes it back down. */
  const learn = useCallback((next: GameRecord) => {
    const known = latest.current;
    if (known && known.score !== null && next.score !== null && next.score < known.score) return;
    rememberRecord(next);
    if (live.current) setRecord(next);
  }, []);

  // A run that had to wait has its answer: the best as it now stands, and the words under that run if they are still on show.
  useEffect(
    () =>
      appWaitingRuns().subscribe((run, answer, best) => {
        if (run.game !== game) return;
        if (best) learn(best);
        setOutcome((shown) => {
          // (Of two runs on a game the better one waits: a lesser one on show is answered by it.)
          if (!shown || shown.kind === 'guest' || shown.score > run.score) return shown;
          const own = shown.score === run.score;
          if (shown.kind === 'stands') return shown.week === 'waiting' ? { ...shown, week: answer.ok && own ? 'kept' : 'refused' } : shown;
          if (shown.claim !== 'waiting') return shown;
          if (!answer.ok) return { ...shown, claim: 'refused', ...(own ? { reason: answer.reason } : {}) };
          if (answer.record && own) return { ...shown, claim: 'kept' };
          return { kind: 'stands', record: best ?? shown.was, score: shown.score, ...(own ? { week: 'kept' } : {}) };
        });
      }),
    [game, learn],
  );

  const onOver = useCallback(
    (score: number, seconds: number) => {
      const own = (turn.current += 1);
      const show = (next: RecordOutcome | null) => {
        if (live.current && turn.current === own) setOutcome(next);
      };
      const run: WaitingRun = { game, score, seconds, at: Date.now() };
      setArmed(false);
      if (!source) return show(null);
      const judge = (was: GameRecord | null) => {
        if (!was) return show(null);
        if (!takesRecord(was, score)) {
          if (was.score === null) return show(null);
          const stands: RecordOutcome & { kind: 'stands' } = { kind: 'stands', record: was, score };
          show(stands);
          // Weekly crowns: a run that beats the account's own best of the week is claimed for the week's board.
          if (!takesWeek(was.week, score) || !(seconds >= BEST_MIN_SECONDS)) return;
          source
            .account()
            .then((account) => {
              if (!account) {
                if (weekTopPlace(was.week, score) === null) return;
                appWaitingRuns().keep(run);
                return show({ ...stands, week: 'guest' });
              }
              show({ ...stands, week: 'sending' });
              appWaitingRuns()
                .claim(source, run)
                .then((answer) => {
                  if (!answer.ok) return show({ ...stands, week: 'refused' });
                  // Kept for the week (or, if the best had moved meanwhile, as the best: the server knows better).
                  learn(answer.record ?? { ...(latest.current ?? was), week: answer.week });
                  show(answer.record ? { kind: 'fell', was, score, claim: 'kept' } : { ...stands, week: 'kept' });
                })
                .catch(() => show({ ...stands, week: 'waiting' }));
            })
            .catch(() => appWaitingRuns().keep(run));
          return;
        }
        source
          .account()
          .then((account) => {
            if (!account) {
              // Its line says to sign in to hold the best: the run is there for the account that does.
              appWaitingRuns().keep(run);
              return show({ kind: 'guest', was, score });
            }
            show({ kind: 'fell', was, score, claim: 'sending' });
            appWaitingRuns()
              .claim(source, run)
              .then((answer) => {
                if (!answer.ok) return show({ kind: 'fell', was, score, claim: 'refused', reason: answer.reason });
                // (No best in it: someone got past the best first; the run still counted for the week.)
                learn(answer.record ?? { ...(latest.current ?? was), week: answer.week });
                show(answer.record ? { kind: 'fell', was, score, claim: 'kept' } : { kind: 'stands', record: was, score, week: 'kept' });
              })
              // Offline or the server out of reach: the run waits and is sent again.
              .catch(() => show({ kind: 'fell', was, score, claim: 'waiting' }));
          })
          .catch(() => appWaitingRuns().keep(run));
      };
      if (latest.current || (answered.current && !unread.current)) return judge(latest.current);
      // The best is not known because it could not be read, or a very slow line has not brought it yet: asked once more before
      // the run is judged. Still out of reach, the run waits, and the server is asked about it once it can be.
      show(null);
      readRecord(source, game)
        .then((now) => {
          unread.current = false;
          answered.current = true;
          if (live.current) setRecord(now);
          judge(now);
        })
        .catch(() => {
          if (score > 0 && seconds >= BEST_MIN_SECONDS) appWaitingRuns().keep(run);
        });
    },
    [game, source, learn],
  );

  const reset = useCallback(() => {
    turn.current += 1;
    setOutcome(null);
    again();
  }, [again]);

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
