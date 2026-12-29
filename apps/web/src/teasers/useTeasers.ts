import { useEffect, useRef, useState } from 'react';
import { teaserReportTarget, type HomeStories, type StoryCreator, type StoryRow, type StoryStatusAnswer } from '@sap/shared/teasers';
import { creatorReportTarget, type ReportsStore } from '../moderation/reports';
import { useReports } from '../moderation/useReports';
import type { TeaserActions } from './teaserState';

/**
 * Part 2, "Teasers": the circles' teasers for the screen showing them (Home's circles row). `home_teasers()` for anyone
 * the server knows (followed creators first, then Rising creators with a teaser; the server's order and its teen rule),
 * read again when a teaser was posted or deleted (`actions.version`); and, for a signed-in account, `my_teaser_status()`:
 * whether the "Your story" circle shows (only for an account that can post one). A teaser or a creator reported on this
 * device is left out at once, and a teaser past its 24 hours too (the read is not live: it is filtered here as time goes).
 *
 * Stories (docs/stories.md, 2026-12-11): the reads are stories (`HomeStories`, `StoryStatusAnswer`): a photo or a video,
 * with or without a game; "Your story" shows for every account the server says may post (`can`: no game needed).
 */
export interface TeasersView {
  /** The caller's own live stories, oldest first. */
  mine: StoryRow[];
  /** The people with a live story, in the server's order. */
  creators: StoryCreator[];
  /** The account may post a story (the server's word: a handle, 13 and over, not held). */
  can: boolean;
  status: StoryStatusAnswer | null;
  /** The reads are in (or there is nothing to read). */
  ready: boolean;
}

const NONE: TeasersView = { mine: [], creators: [], can: false, status: null, ready: true };

/** The stories still shown: not past `until`, not reported here (nor their author). */
export function shownTeasers(home: HomeStories, hidden: (target: string) => boolean, now: number): HomeStories {
  const live = (row: StoryRow) => Date.parse(row.until) > now && !hidden(teaserReportTarget(row.id));
  return {
    mine: home.mine.filter((row) => Date.parse(row.until) > now),
    creators: home.creators.flatMap((creator) => {
      if (hidden(creatorReportTarget(creator.person.handle))) return [];
      const stories = creator.stories.filter(live);
      return stories.length ? [{ ...creator, stories }] : [];
    }),
  };
}

export function useTeasers(actions: TeaserActions | null, reports: ReportsStore, now: () => number = Date.now): TeasersView {
  useReports(reports);
  const [home, setHome] = useState<HomeStories | null>(null);
  const [status, setStatus] = useState<StoryStatusAnswer | null>(null);
  const [ready, setReady] = useState(actions === null);
  const signedIn = actions !== null && actions.account() !== null;
  const version = actions?.version ?? 0;
  // Whose reads are on screen: a later read of the same that fails (just after a story was posted) leaves them there.
  const shownFor = useRef<{ source: TeaserActions['source']; signedIn: boolean } | null>(null);
  useEffect(() => {
    if (!actions) return;
    let on = true;
    void Promise.all([actions.source.home(), signedIn ? actions.source.status() : Promise.resolve(null)]).then(([read, mine]) => {
      if (!on) return;
      const same = shownFor.current?.source === actions.source && shownFor.current.signedIn === signedIn;
      shownFor.current = { source: actions.source, signedIn };
      setHome((was) => read ?? (same ? was : null));
      setStatus((was) => mine ?? (same ? was : null));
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
