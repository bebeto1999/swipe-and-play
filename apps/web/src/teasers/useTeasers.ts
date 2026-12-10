import { useEffect, useState } from 'react';
import { teaserReportTarget, type HomeTeasers, type TeaserCreator, type TeaserRow, type TeaserStatusAnswer } from '@sap/shared/teasers';
import { creatorReportTarget, type ReportsStore } from '../moderation/reports';
import { useReports } from '../moderation/useReports';
import type { TeaserActions } from './teaserState';

/**
 * Part 2, "Teasers": the circles' teasers for the screen showing them (Home's circles row). `home_teasers()` for anyone
 * the server knows (followed creators first, then Rising creators with a teaser; the server's order and its teen rule),
 * read again when a teaser was posted or deleted (`actions.version`); and, for a signed-in account, `my_teaser_status()`:
 * whether the "Your teaser" circle shows (only for an account that can post one). A teaser or a creator reported on this
 * device is left out at once, and a teaser past its 24 hours too (the read is not live: it is filtered here as time goes).
 */
export interface TeasersView {
  /** The caller's own live teasers, oldest first. */
  mine: TeaserRow[];
  /** The creators with a live teaser, in the server's order. */
  creators: TeaserCreator[];
  /** The account may post a teaser (a visible published game of its own). */
  can: boolean;
  status: TeaserStatusAnswer | null;
  /** The reads are in (or there is nothing to read). */
  ready: boolean;
}

const NONE: TeasersView = { mine: [], creators: [], can: false, status: null, ready: true };

/** The teasers still shown: not past `until`, not reported here (nor their creator). */
export function shownTeasers(home: HomeTeasers, hidden: (target: string) => boolean, now: number): HomeTeasers {
  const live = (row: TeaserRow) => Date.parse(row.until) > now && !hidden(teaserReportTarget(row.id));
  return {
    mine: home.mine.filter((row) => Date.parse(row.until) > now),
    creators: home.creators.flatMap((creator) => {
      if (hidden(creatorReportTarget(creator.person.handle))) return [];
      const teasers = creator.teasers.filter(live);
      return teasers.length ? [{ ...creator, teasers }] : [];
    }),
  };
}

export function useTeasers(actions: TeaserActions | null, reports: ReportsStore, now: () => number = Date.now): TeasersView {
  useReports(reports);
  const [home, setHome] = useState<HomeTeasers | null>(null);
  const [status, setStatus] = useState<TeaserStatusAnswer | null>(null);
  const [ready, setReady] = useState(actions === null);
  const signedIn = actions !== null && actions.account() !== null;
  const version = actions?.version ?? 0;
  useEffect(() => {
    if (!actions) return;
    let on = true;
    void Promise.all([actions.source.home(), signedIn ? actions.source.status() : Promise.resolve(null)]).then(([read, mine]) => {
      if (!on) return;
      setHome(read);
      setStatus(mine);
      setReady(true);
    });
    return () => {
      on = false;
    };
    // The source and the account, not the actions object (a new one when the app re-renders).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actions?.source, signedIn, version]);
  const hiddenIds = reports.hiddenIds();
  const shown = home ? shownTeasers(home, (target) => hiddenIds.has(target), now()) : null;
  if (!actions) return NONE;
  return { mine: shown?.mine ?? [], creators: shown?.creators ?? [], can: signedIn && status?.can === true, status, ready };
}
