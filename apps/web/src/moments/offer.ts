import { createContext, useEffect, useState } from 'react';
import type { TakenClip } from '../game/clip';
import type { RecordOutcome } from '../records/useCardRecord';
import type { MomentClaim, MomentView, MomentsSource } from './momentSource';

/**
 * Part 6, "Share my run": when the card's foot offers it. Only after a run the server kept as something worth showing (the
 * game's best: `fell` kept; or this week's board: `stands` with the week kept, which covers a crown, a top 3 place and the
 * player's own best), only for a signed-in account with a handle (never a guest), only with a clip from the frame, and only
 * when the server says the claim is true and fresh (`my_moment_status(game, score)`: its kind and the caption it will write)
 * and the day's 3 are not used up. The server checks all of it again on the upload.
 */
export interface MomentAccount {
  handle: string;
  /** 16 and over by the device's word (the server reads the band from the database): only then a face and voice. */
  adult: boolean;
}

export interface MomentActions {
  source: MomentsSource;
  /** The signed-in account with a handle, or null (a guest, or no handle yet). */
  account(): MomentAccount | null;
  /** Opens the app's report sheet on a moment (`moment:<id>` in the device's report store); absent: no Report. */
  report?: (moment: MomentView) => void;
  /** Says in the app's note line that a moment was not shared, when its sheet was closed while it was still sending. */
  failed?: (line: string) => void;
}

/** The app's moments (App.tsx); null: no moments here (no server, tests). */
export const MomentsContext = createContext<MomentActions | null>(null);

export interface MomentOffer {
  claim: MomentClaim;
  today: number;
  limit: number;
}

/** Whether a run's record outcome is one the server kept (a best, a crown, a top 3 place or the player's own best). */
export function outcomeKept(outcome: RecordOutcome | null | undefined): boolean {
  if (!outcome) return false;
  if (outcome.kind === 'fell') return outcome.claim === 'kept';
  return outcome.kind === 'stands' && outcome.week === 'kept';
}

/** The offer for this run, or null; asked once per run when everything is in. */
export function useMomentOffer(options: { actions: MomentActions | null; game: string; score: number | null; outcome: RecordOutcome | null; clip: TakenClip | null }): MomentOffer | null {
  const { actions, game, score, outcome, clip } = options;
  const [offer, setOffer] = useState<MomentOffer | null>(null);
  const kept = outcomeKept(outcome);
  const handle = kept && clip && actions ? (actions.account()?.handle ?? null) : null;
  useEffect(() => {
    setOffer(null);
    if (!kept || !clip || !actions || !handle || score === null || !Number.isFinite(score)) return;
    let on = true;
    actions.source
      .status(game, score)
      .then((status) => {
        if (on && status?.claim && status.today < status.limit) setOffer({ claim: status.claim, today: status.today, limit: status.limit });
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [kept, clip, actions, handle, game, score]);
  return offer;
}
