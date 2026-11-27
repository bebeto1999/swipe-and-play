import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { HOUSE_HANDLE } from '@sap/shared';
import { remixLine } from '@sap/deck/remixWords';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import { checkCreatorRows } from '../catalog/creatorGames';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { GamePlayer } from '../grid/GamePlayer';
import { GameTile, gameHref } from '../grid/GameTile';
import { useOpenGame } from '../grid/openGame';
import { Avatar } from '../identity/Avatar';
import { appReports, creatorReportTarget, type ReportsStore } from '../moderation/reports';
import { useReports, useVisibleGames } from '../moderation/useReports';
import { perf as appPerf, type Perf } from '../perf/perf';
import { SubBack } from '../shell/SubBack';
import { FollowPill, creatorLabel, type CreatorActions } from '../social/CreatorLine';
import { appSocial, formatCount, localCreatorPage, type CreatorPageData, type SocialSource } from '../social/creators';
import { appReactions, type ReactionsStore } from '../social/reactions';

/**
 * v1.1 step 3: a creator's page (`/?creator=<handle>`, a deep link; reached from a card's creator line). A
 * screen inside the tab it was opened from (its way back the round chevron), the profile's build: the
 * avatar and the name (the house account's "Swipe And Play", a player's @handle), one line, the real
 * counts (followers and total plays from the server's aggregates; nothing below 20, never for a teen
 * creator: a teen's page is the handle, the avatar and the games), Follow (an account; a guest is asked
 * to sign in), Report (a player creator: the report sheet, the first report holds the page and games for
 * review; the house account's games are reported one by one from their cards), then the published games
 * as the grid's tiles, each opening in the usual player over the page. Without a server: the house
 * account's page from the catalog, no counts; a player's page from the games this device knows.
 */
export const CREATOR_GAME_STATE = 'sapCreatorGame';
export const BACK_FROM_CREATOR = 'Back';
export const CREATOR_HOUSE_LINE = 'The team behind Swipe And Play. Every game in the first catalog is ours.';
export const CREATOR_GAMES_TITLE = 'Games';
export const CREATOR_REPORT = 'Report';
export const CREATOR_MISSING = { title: 'No creator here', line: 'This page isn’t there, or it’s waiting for a review.' } as const;
export const CREATOR_HIDDEN = { title: 'Hidden on this device', line: 'You reported this creator. Settings can show them again.' } as const;
export const CREATOR_FINDING = 'Finding the creator';
/** v2.0 step 30, dev and design-lint builds only: `?creator=<handle>&creatorseed=seed` gives the device's page three figures, a Studio tag and a remix line (the lint renders them). */
export const CREATOR_SEED_PARAM = 'creatorseed';

export const creatorLine = (page: Pick<CreatorPageData, 'house' | 'handle' | 'games'>): string =>
  page.house ? CREATOR_HOUSE_LINE : `${page.games.length === 1 ? 'One game' : `${page.games.length} games`} by @${page.handle}.`;
export const followersLabel = (n: number): string => (n === 1 ? 'follower' : 'followers');
export const playsLabel = (n: number): string => (n === 1 ? 'play' : 'plays');
/** v2.0 step 30: the scorecard's third figure (the server shows it under the plays gate, never for a teen). */
export const remixesLabel = (n: number): string => (n === 1 ? 'remix' : 'remixes');

export interface CreatorPageProps {
  handle: string;
  /** The catalog (as loaded by the app; the page loads it itself without). */
  games?: CatalogEntry[];
  /** Follow, the viewer's account and sign-in (the app's); without them no Follow pill. */
  actions?: CreatorActions | null;
  /** The server; the app's by default (`null`: the device alone). */
  social?: SocialSource | null;
  onBack: () => void;
  backLabel?: string;
  /** Opens the report sheet for this creator (the app's); without it no Report. */
  onReport?: (handle: string) => void;
  reports?: ReportsStore;
  reactions?: ReactionsStore;
  events?: Tracker;
  perf?: Perf;
  debug?: boolean;
  gamesOrigin?: string;
  paused?: boolean;
  /** v2.0 step 30: the lint's seed (above). */
  seed?: boolean;
}

type PageState = { status: 'finding' } | { status: 'missing' } | { status: 'shown'; page: CreatorPageData; games: CatalogEntry[] };

/** v2.0 step 30: the remix line under a remixed game's tile ("Remix of Puff Flyer by Swipe And Play"), the card's own words. */
function RemixDetail({ remix }: { remix: NonNullable<CatalogEntry['remix']> }) {
  const line = remixLine(remix);
  if (!line) return null;
  return (
    <span className="creator__remix" data-testid="creator-tile-remix">
      {line}
    </span>
  );
}

export function CreatorPage({ handle, games: given, actions = null, social: socialProp, onBack, backLabel = BACK_FROM_CREATOR, onReport, reports: reportsProp, reactions: reactionsProp, events: eventsProp, perf = appPerf, debug = false, gamesOrigin, paused = false, seed = false }: CreatorPageProps) {
  const social = socialProp === undefined ? appSocial() : socialProp;
  const reports = useReports(reportsProp ?? appReports());
  const reactions = reactionsProp ?? appReactions();
  const events = eventsProp ?? appEvents();
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const [catalog, setCatalog] = useState<CatalogEntry[] | undefined>(given);
  const [state, setState] = useState<PageState>({ status: 'finding' });
  const { openId, open, back } = useOpenGame(CREATOR_GAME_STATE, '[data-testid="creator-player"] .card__play');

  useEffect(() => {
    if (given) {
      setCatalog(given);
      return;
    }
    const controller = new AbortController();
    loadCatalogIndex(controller.signal)
      .then((index) => {
        if (!controller.signal.aborted) setCatalog(index.games);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalog([]);
      });
    return () => controller.abort();
  }, [given]);

  // The page: the server's, else what the device knows; its games as catalog entries (a published creator
  // game this device has not loaded yet is fetched and checked like the feed's).
  useEffect(() => {
    if (!catalog) return;
    let live = true;
    const show = async (): Promise<PageState> => {
      let page: CreatorPageData | null = null;
      let asked = false;
      if (social) {
        try {
          page = await social.creatorPage(handle);
          asked = true;
        } catch {
          asked = false;
        }
      }
      if (!asked) page = localCreatorPage(handle, catalog);
      if (!page) return { status: 'missing' };
      const byId = new Map(catalog.map((game) => [game.id, game]));
      const missing = page.games.filter((game) => !byId.has(game.id)).map((game) => game.id);
      if (missing.length && social) {
        try {
          for (const entry of await checkCreatorRows(await social.creatorGames(missing))) byId.set(entry.id, entry);
        } catch {
          // Shown without them.
        }
      }
      const entries = page.games.flatMap((game) => {
        const entry = byId.get(game.id);
        return entry ? [entry] : [];
      });
      if (seed) {
        // The lint's seed: three figures, the first tile a Studio game, the second a remix of it.
        const [first, second] = entries;
        const shown = entries.map((entry, i) => (i === 0 ? { ...entry, studio: true } : i === 1 && first ? { ...entry, studio: true, remix: { of: first.id, chain: [{ id: first.id, creator: page!.name, title: first.title }] } } : entry));
        return { status: 'shown', page: { ...page, plays: 1240, followers: 31, remixes: 3 }, games: second ? shown : entries };
      }
      return { status: 'shown', page, games: entries };
    };
    setState({ status: 'finding' });
    void show().then((next) => {
      if (live) setState(next);
    });
    return () => {
      live = false;
    };
  }, [catalog, handle, social, seed]);

  const shownGames = state.status === 'shown' ? state.games : null;
  const visible = useVisibleGames(shownGames, reports) ?? [];
  const hiddenHere = reports.isHidden(creatorReportTarget(handle));
  const opened = useMemo(() => (openId === null ? null : (visible.find((game) => game.id === openId) ?? null)), [openId, visible]);

  useEffect(() => {
    if (openId !== null && opened === null) back();
  }, [openId, opened, back]);

  useEffect(() => {
    if (shownGames) events.knowGames(shownGames);
  }, [events, shownGames]);

  // The keyboard starts at the page's head once it is there.
  useEffect(() => {
    if (state.status !== 'finding') title.current?.focus({ preventScroll: true });
  }, [state.status]);

  const page = state.status === 'shown' ? state.page : null;
  const house = handle === HOUSE_HANDLE;
  const own = actions?.account?.handle === handle;
  // (v2.0 step 30: `remixes` may be missing from a page an older stand-in or server shaped: none then.)
  const remixes = page?.remixes ?? null;
  const counts = page && (page.followers !== null || page.plays !== null || remixes !== null);
  const figures = page ? [page.followers, page.plays, remixes].filter((n) => n !== null).length : 0;

  return (
    <div className="creator-home" data-testid="creator-home" data-open={opened ? 'true' : undefined}>
      <div className={opened ? 'creator__screen creator__screen--behind' : 'creator__screen'} inert={opened !== null}>
        <SubBack label={backLabel} onBack={onBack} name={backLabel} />
        <section className="grid creator" aria-labelledby={titleId} data-testid="creator-page" data-handle={handle} data-house={house ? 'true' : undefined} data-view={hiddenHere ? 'hidden' : state.status}>
          <div className="creator__body">
            <div className="creator__head">
              <Avatar id={page?.avatar} size="lg" />
              <div className="creator__who">
                <h2 ref={title} className="grid__title creator__name" id={titleId} tabIndex={-1}>
                  {creatorLabel(handle)}
                </h2>
                <p className="grid__line" data-testid="creator-line-text">
                  {page ? creatorLine(page) : state.status === 'finding' ? CREATOR_FINDING : CREATOR_MISSING.line}
                </p>
              </div>
            </div>
            {page && !hiddenHere ? (
              <div className="creator__actions">
                {actions && !own ? <FollowPill handle={handle} actions={actions} className="creator__follow" /> : null}
                {onReport && !house && !own ? (
                  <button type="button" className="btn btn--ghost creator__report" aria-haspopup="dialog" data-testid="creator-report" onClick={() => onReport(handle)}>
                    {CREATOR_REPORT}
                    <span className="visually-hidden"> {creatorLabel(handle)}</span>
                  </button>
                ) : null}
              </div>
            ) : null}
            {page && counts && !hiddenHere ? (
              <dl className="creator__stats diecut" data-testid="creator-stats" data-stats={figures}>
                {page.followers !== null ? (
                  <div className="creator__stat" data-stat="followers">
                    <dt>{followersLabel(page.followers)}</dt>
                    <dd>{formatCount(page.followers)}</dd>
                  </div>
                ) : null}
                {page.plays !== null ? (
                  <div className="creator__stat" data-stat="plays">
                    <dt>{playsLabel(page.plays)}</dt>
                    <dd>{formatCount(page.plays)}</dd>
                  </div>
                ) : null}
                {/* v2.0 step 30: the published games that remix one of theirs. */}
                {remixes !== null ? (
                  <div className="creator__stat" data-stat="remixes">
                    <dt>{remixesLabel(remixes)}</dt>
                    <dd>{formatCount(remixes)}</dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
            {hiddenHere || state.status === 'missing' ? (
              <div className="creator__empty diecut" data-testid="creator-empty">
                <h3 className="creator__empty-title">{hiddenHere ? CREATOR_HIDDEN.title : CREATOR_MISSING.title}</h3>
                <p className="creator__empty-line">{hiddenHere ? CREATOR_HIDDEN.line : CREATOR_MISSING.line}</p>
              </div>
            ) : page ? (
              <>
                <h3 className="creator__section">{CREATOR_GAMES_TITLE}</h3>
                <ol className="grid__list" role="list" aria-label={`${CREATOR_GAMES_TITLE} by ${creatorLabel(handle)}`} data-testid="creator-games">
                  {visible.map((entry, i) => (
                    <li key={entry.id} className="grid__item" data-index={i} data-game={entry.id}>
                      {/* v2.0 step 30: the lime Studio tag on a Studio game's tile, a remix's credit line under a remixed game. */}
                      <GameTile entry={entry} href={gameHref(entry.id)} eager={i < 6} studio={entry.studio === true} detail={entry.remix ? <RemixDetail remix={entry.remix} /> : undefined} onOpen={(game, tile) => open(game.id, tile)} />
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <p className="creator__finding" aria-live="polite" data-testid="creator-finding">
                {CREATOR_FINDING}
              </p>
            )}
          </div>
        </section>
      </div>
      {opened ? (
        <GamePlayer entry={opened} backLabel={`Back to ${creatorLabel(handle)}`} onBack={back} testId="creator-player" perf={perf} events={events} reactions={reactions} debug={debug} gamesOrigin={gamesOrigin} paused={paused} />
      ) : null}
    </div>
  );
}
