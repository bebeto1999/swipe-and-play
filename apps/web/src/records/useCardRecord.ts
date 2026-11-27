import { useCallback, useEffect, useRef, useState } from 'react';
import { RECORD_RUN_EVENT, takesRecord, type GameRecord } from '@sap/shared';
import { readRecord, rememberRecord, type RecordSource } from './source';

/**
 * v2.0 step 23: what a card knows of its game's record, and what a run did to it. The one hook the feed card (and step 24's
 * card v2, step 25's result sticker v2) reads; its words are `@sap/shared` `records.ts`, its tag and lines `RecordTag.tsx`.
 *
 * - `record`: the game's record once the card has been on screen (null: none to show: under the 20-play gate, a teen's game,
 *   not an engine game, or no server);
 * - `armed`: the player armed a challenge against it (the tag's "Beat 1,300"): the card shows the target until the run ends;
 * - `outcome`, after a run of play: `fell` (an account's run took it: "You did it!", the claim on its way to the server's
 *   replay, then `kept`, or `refused`: not kept, and the heading is Game over again), `guest` (a guest's run would have: the record is an account's), `stands` (the record still
 *   stands: the next rung). A run the game origin sent no recording for (a v1 engine game with the v2 switch off) cannot be
 *   checked, so it takes nothing and the result says nothing of the record.
 */
export type RecordOutcome =
  | { kind: 'fell'; was: GameRecord; score: number; claim: 'sending' | 'kept' | 'refused' }
  | { kind: 'guest'; was: GameRecord; score: number }
  | { kind: 'stands'; record: GameRecord; score: number };

export interface CardRecord {
  record: GameRecord | null;
  outcome: RecordOutcome | null;
  armed: boolean;
  arm(): void;
  /** The host's `sap:event` (the run's recording, before its over). */
  onEvent(name: string, data: unknown): void;
  /** A run of play ended with `score`. */
  onOver(score: number): void;
  /** A new run starts (Play again, a fresh card): the outcome goes, the target stays armed. */
  reset(): void;
}

export function useCardRecord(game: string, source: RecordSource | null, active: boolean): CardRecord {
  const [record, setRecord] = useState<GameRecord | null>(null);
  const [outcome, setOutcome] = useState<RecordOutcome | null>(null);
  const [armed, setArmed] = useState(false);
  const run = useRef<unknown>(null);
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

  const onEvent = useCallback((name: string, data: unknown) => {
    if (name === RECORD_RUN_EVENT && typeof data === 'object' && data !== null) run.current = data;
  }, []);

  const onOver = useCallback(
    (score: number) => {
      const was = latest.current;
      const recording = run.current;
      run.current = null;
      setArmed(false);
      if (!was || !source) return setOutcome(null);
      if (!takesRecord(was, score)) return setOutcome(was.score === null ? null : { kind: 'stands', record: was, score });
      if (!recording) return setOutcome(null);
      void source.account().then((account) => {
        if (!live.current) return;
        if (!account) return setOutcome({ kind: 'guest', was, score });
        setOutcome({ kind: 'fell', was, score, claim: 'sending' });
        source
          .claim(game, score, recording)
          .then((answer) => {
            if (!live.current) return;
            if (answer.ok) {
              rememberRecord(answer.record);
              setRecord(answer.record);
              setOutcome({ kind: 'fell', was, score, claim: 'kept' });
            } else {
              setOutcome({ kind: 'fell', was, score, claim: 'refused' });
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
    run.current = null;
    setOutcome(null);
  }, []);

  const arm = useCallback(() => setArmed(true), []);

  return { record, outcome, armed, arm, onEvent, onOver, reset };
}
