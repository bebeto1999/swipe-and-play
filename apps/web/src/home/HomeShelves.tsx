import { t } from '@sap/shared/i18n';
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { recordTagText, type GameRecord } from '@sap/shared';
import { pictureUrls, type CatalogEntry } from '../catalog/catalog';
import { CrownIcon, PlayIcon, SearchIcon } from '../feed/icons';
import { VerifiedBadge } from '../identity/VerifiedBadge';
import { mediaCrossOrigin, mediaKeyUrl } from '../media/media';
import { HolderAvatar } from '../records/RecordTag';
import { RANKED, TRENDING_SHELF, crownLine, playsLine, type ShelfCrown, type ShelfDay, type ShelfTrend } from './shelves';
import { BackIcon } from './icons';
import { PostMedia, tileTone } from './PostMedia';

/**
 * Home B (2026-12-10, the owner's pick "B with Teasers"; `docs/home-b-and-teasers.md` "Part 1: Home B"; the board
 * `docs/design/home-b-teasers/HomeB.dc.html` guides the layout only): the header's two round buttons (Search and This week's
 * crowns), Crowns up for grabs (2026-12-25, the owner: first, as big cards like the game of the day's, side by side, a red
 * Beat it on each; the whole list as rows behind See all and the header's crown), the game of the day, Trending this week (a shelf, and its
 * See all screen). A game opens in the full-screen Feed (`onPlay`), as a post's does.
 */
export const SHELF_COPY = {
  search: t('Search games and players'),
  crownsOpen: t('This week’s crowns'),
  day: t('Game of the day'),
  play: t('Play'),
  playGame: (title: string) => t`Play ${title}`,
  trending: t('Trending this week'),
  seeAll: t('See all'),
  seeAllOf: (what: string) => t`See all: ${what}`,
  rank: (n: number) => `#${n}`,
  crowns: t('Crowns up for grabs'),
  crownsScreen: t('This week’s crowns'),
  crownsLead: t('The best scores on this week’s most played games. Beat one and it’s yours.'),
  crownsEmpty: t('No crowns to take yet. Play a game and set the first best.'),
  trendingEmpty: t('Nothing is trending yet.'),
  beat: t('Beat it'),
  beatWho: (handle: string) => t`Beat @${handle}`,
  beatMine: t('Beat your best'),
  beatGame: (title: string) => t`Beat the best on ${title}`,
  beatWhoOn: (handle: string, title: string) => t`Beat @${handle} on ${title}`,
  beatMineOn: (title: string) => t`Beat your best on ${title}`,
  back: t('Back to Home'),
} as const;

/** Which screen lies over Home (a history entry each): the search, This week's crowns, or Trending's See all. */
export type HomeOver = 'search' | 'crowns' | 'trending';
/** The element of an over screen that takes the focus as it opens (the search's field; the others' Back). */
export const OVER_START = '[data-testid="home-search-field"], [data-home-over-start]';

export interface HomeHeadProps {
  /** The screen over Home: the buttons stay in place, unseen and inert, so the focus can come back to the one that opened it. */
  over: boolean;
  onSearch: (button: HTMLButtonElement) => void;
  onCrowns: (button: HTMLButtonElement) => void;
}

/**
 * The header's two round buttons, at the right of the app's wordmark row (the name, Unbounded): drawn into that row when
 * the shell has one (Home sits under it), else at the top of Home itself (Home alone, in the tests).
 */
export function HomeHead({ over, onSearch, onCrowns }: HomeHeadProps) {
  // Where they go is known after the first layout (the bar and Home mount together): nothing is drawn before, so Home's
  // column never shifts under a scroll put back on the way home from the Feed.
  const [bar, setBar] = useState<HTMLElement | null | undefined>(undefined);
  useLayoutEffect(() => {
    setBar(document.querySelector<HTMLElement>('[data-testid="shell"] > header.topbar'));
  }, []);
  if (bar === undefined) return null;
  const buttons = (
    <div className={bar ? 'home-head home-head--bar' : 'home-head'} data-over={over ? 'true' : undefined} inert={over} data-testid="home-head">
      <button type="button" className="home-head__btn" aria-label={SHELF_COPY.search} onClick={(event) => onSearch(event.currentTarget)} data-testid="home-search-open">
        <SearchIcon width={22} height={22} />
      </button>
      <button type="button" className="home-head__btn" aria-label={SHELF_COPY.crownsOpen} onClick={(event) => onCrowns(event.currentTarget)} data-testid="home-crowns-open">
        <CrownIcon width={22} height={22} />
      </button>
    </div>
  );
  return bar ? createPortal(buttons, bar) : buttons;
}

/** A game's small picture: its poster or still, else its title tile's colour. */
function GameThumb({ entry, className }: { entry: CatalogEntry; className: string }) {
  const [failed, setFailed] = useState(false);
  const picture = entry.poster && !entry.cover ? mediaKeyUrl(entry.poster) : pictureUrls(entry)[0];
  if (picture && !failed) {
    return <img className={className} src={picture} crossOrigin={mediaCrossOrigin(picture)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(true)} />;
  }
  return <span className={`${className} post__tile post__tile--${tileTone(entry.category)}`} aria-hidden="true" />;
}

/** A best's holder in words, their face before the handle and the badge after it (the record pill's face rules). */
function HolderWords({ record, text }: { record: GameRecord; text: string }) {
  const holder = !record.mine && record.holder?.handle ? record.holder : null;
  const name = record.mine ? t('you') : record.holder?.handle ? `@${record.holder.handle}` : '';
  const at = holder ? text.lastIndexOf(name) : -1;
  if (!holder || at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <HolderAvatar avatar={holder.avatar} photo={holder.photo} className="shelf-face" />
      {text.slice(at, at + name.length)}
      {holder.verified ? <VerifiedBadge className="shelf-badge" /> : null}
      {text.slice(at + name.length)}
    </>
  );
}

/** A section's head: its title, and See all at the right when there is more behind it. */
function ShelfHead({ id, title, more, onMore, moreTestId }: { id: string; title: string; more: boolean; onMore?: (button: HTMLButtonElement) => void; moreTestId?: string }) {
  return (
    <div className="shelf__head">
      <h2 className="home__head" id={id}>
        {title}
      </h2>
      {more && onMore ? (
        <button type="button" className="shelf__all" aria-label={SHELF_COPY.seeAllOf(title)} onClick={(event) => onMore(event.currentTarget)} data-testid={moreTestId}>
          {SHELF_COPY.seeAll}
        </button>
      ) : null}
    </div>
  );
}

/** The game of the day: one big card (its clip muted while on screen, else its poster), the title, the best, and Play. */
export function DayCard({ day, onPlay }: { day: ShelfDay; onPlay: (entry: CatalogEntry) => void }) {
  const id = useId();
  const { entry, best } = day;
  const text = best ? recordTagText(best) : null;
  return (
    <section className="day" aria-labelledby={id} data-testid="day-card" data-game={entry.id}>
      <h2 className="home__head" id={id}>
        {SHELF_COPY.day}
      </h2>
      <div className="day__card">
        <PostMedia entry={entry} label={SHELF_COPY.playGame(entry.title)} onTap={() => onPlay(entry)} className="day__media" testId="day-media" watchId={`day:${entry.id}`} />
        <div className="day__foot">
          <div className="day__text">
            <p className="day__title">{entry.title}</p>
            {best && text ? (
              <p className="day__best" data-testid="day-best">
                <HolderWords record={best} text={text} />
              </p>
            ) : null}
          </div>
          <button type="button" className="btn btn--primary day__play" onClick={() => onPlay(entry)} data-testid="day-play">
            <PlayIcon width={18} height={18} />
            {SHELF_COPY.play}
          </button>
        </div>
      </div>
    </section>
  );
}

/** Trending this week: a sideways shelf of up to ten tiles, "#1" to "#3" on the first three, "640 plays" where counts may show. */
export function TrendingShelf({ trending, onPlay, onSeeAll }: { trending: readonly ShelfTrend[]; onPlay: (entry: CatalogEntry) => void; onSeeAll: (button: HTMLButtonElement) => void }) {
  const id = useId();
  if (trending.length === 0) return null;
  return (
    <section className="shelf" aria-labelledby={id} data-testid="trending-shelf">
      <ShelfHead id={id} title={SHELF_COPY.trending} more onMore={onSeeAll} moreTestId="trending-all" />
      <ul className="shelf__list" role="list">
        {trending.slice(0, TRENDING_SHELF).map(({ entry, plays }, i) => (
          <li key={entry.id} className="shelf__item">
            <button type="button" className="shelf-tile" onClick={() => onPlay(entry)} data-game={entry.id} data-testid="trending-tile">
              <span className="shelf-tile__art">
                <GameThumb entry={entry} className="shelf-tile__picture" />
                {i < RANKED ? (
                  <span className="shelf-tile__rank" data-testid="trending-rank">
                    {SHELF_COPY.rank(i + 1)}
                  </span>
                ) : null}
              </span>
              <span className="shelf-tile__title">{entry.title}</span>
              {plays !== null && plays > 0 ? <span className="shelf-tile__line">{playsLine(plays)}</span> : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The crowns' rows: the game's picture, its title, "Best 66 · @yacinee" with the holder's face, and Beat it. */
function CrownRows({ crowns, onPlay }: { crowns: readonly ShelfCrown[]; onPlay: (entry: CatalogEntry) => void }) {
  return (
    <ul className="crowns" role="list">
      {crowns.map(({ entry, best }) => (
        <li key={entry.id} className="crown-row" data-testid="crown-row" data-game={entry.id}>
          <GameThumb entry={entry} className="crown-row__thumb" />
          <span className="crown-row__text">
            <span className="crown-row__title">{entry.title}</span>
            <span className="crown-row__line" data-testid="crown-line">
              <HolderWords record={best} text={crownLine(best)} />
            </span>
          </span>
          <button type="button" className="btn btn--ghost crown-row__beat" aria-label={SHELF_COPY.beatGame(entry.title)} onClick={() => onPlay(entry)} data-testid="crown-beat">
            {SHELF_COPY.beat}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The big card's red button names who holds the crown (the owner, 2026-12-27): "Beat @yacinee"; one's own: "Beat your best"; no name: "Beat it". */
const beatWords = (best: GameRecord, title: string): { text: string; label: string } =>
  best.mine ? { text: SHELF_COPY.beatMine, label: SHELF_COPY.beatMineOn(title) }
  : best.holder?.handle ? { text: SHELF_COPY.beatWho(best.holder.handle), label: SHELF_COPY.beatWhoOn(best.holder.handle, title) }
  : { text: SHELF_COPY.beat, label: SHELF_COPY.beatGame(title) };

/**
 * One crown as a big card, the game of the day's look: its preview (only the card in front plays, Home's watch), the title,
 * the best to beat with the holder's face, and a wide red Beat it.
 */
function CrownCard({ crown, onPlay }: { crown: ShelfCrown; onPlay: (entry: CatalogEntry) => void }) {
  const { entry, best } = crown;
  const beat = beatWords(best, entry.title);
  return (
    <li className="crown-card" data-testid="crown-card" data-game={entry.id}>
      <div className="day__card">
        <PostMedia entry={entry} label={SHELF_COPY.playGame(entry.title)} onTap={() => onPlay(entry)} className="day__media" testId="crown-media" watchId={`crown:${entry.id}`} />
        <div className="day__foot">
          <div className="day__text">
            <p className="day__title">{entry.title}</p>
            <p className="day__best" data-testid="crown-line">
              <HolderWords record={best} text={crownLine(best)} />
            </p>
          </div>
          <button type="button" className="btn btn--primary crown-card__beat" aria-label={beat.label} onClick={() => onPlay(entry)} data-testid="crown-beat">
            <span className="crown-card__who">{beat.text}</span>
          </button>
        </div>
      </div>
    </li>
  );
}

export interface CrownsShelfProps {
  cards: readonly ShelfCrown[];
  /** Every crown there is (the full list's length). */
  total: number;
  /** How far the row was swiped when Home was left, and each move of it (Home keeps it). */
  startAt?: number;
  onMove?: (left: number) => void;
  onPlay: (entry: CatalogEntry) => void;
  onSeeAll: (button: HTMLButtonElement) => void;
}

/** Crowns up for grabs: big cards side by side, the next one's edge showing; See all (the header's crown too) opens every one. */
export function CrownsShelf({ cards, total, startAt = 0, onMove, onPlay, onSeeAll }: CrownsShelfProps) {
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  // Back from a game: the row at the card the player left (as Home puts its own scroll back).
  useLayoutEffect(() => {
    if (list.current && startAt > 0) list.current.scrollLeft = startAt;
    // Once, as the row appears: after that it is the player's to move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (cards.length === 0) return null;
  return (
    <section className="shelf shelf--crowns" aria-labelledby={id} data-testid="crowns-shelf">
      <ShelfHead id={id} title={SHELF_COPY.crowns} more={total > 1} onMore={onSeeAll} moreTestId="crowns-all" />
      <ul ref={list} className="shelf__list crown-cards" role="list" onScroll={(event) => onMove?.(event.currentTarget.scrollLeft)} data-testid="crown-cards">
        {cards.map((crown) => (
          <CrownCard key={crown.entry.id} crown={crown} onPlay={onPlay} />
        ))}
      </ul>
    </section>
  );
}

/** A screen over Home (a history entry; the phone's back and Escape close it): a round Back, its title, then its list. */
function OverScreen({ title, testId, onBack, children }: { title: string; testId: string; onBack: () => void; children: ReactNode }) {
  const id = useId();
  const onKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    onBack();
  };
  return (
    <section className="home-list" aria-labelledby={id} data-testid={testId} onKeyDown={onKey}>
      <div className="home-search__bar">
        <button type="button" className="home-search__back" aria-label={SHELF_COPY.back} onClick={onBack} data-testid={`${testId}-back`} data-home-over-start="">
          <BackIcon />
        </button>
        <h2 className="home-list__title" id={id}>
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

/** This week's crowns: every crown up for grabs (the header's crown and the shelf's See all open it). */
export function CrownsScreen({ crowns, onPlay, onBack }: { crowns: readonly ShelfCrown[]; onPlay: (entry: CatalogEntry) => void; onBack: () => void }) {
  return (
    <OverScreen title={SHELF_COPY.crownsScreen} testId="crowns-screen" onBack={onBack}>
      <p className="home-list__lead">{SHELF_COPY.crownsLead}</p>
      {crowns.length ? <CrownRows crowns={crowns} onPlay={onPlay} /> : <p className="home-search__empty">{SHELF_COPY.crownsEmpty}</p>}
    </OverScreen>
  );
}

/** Trending this week's See all: the same list as rows, its rank, picture, title and plays. */
export function TrendingScreen({ trending, onPlay, onBack }: { trending: readonly ShelfTrend[]; onPlay: (entry: CatalogEntry) => void; onBack: () => void }) {
  return (
    <OverScreen title={SHELF_COPY.trending} testId="trending-screen" onBack={onBack}>
      {trending.length ? (
        <ol className="home-search__list trend-rows" role="list" data-testid="trending-rows">
          {trending.map(({ entry, plays }, i) => (
            <li key={entry.id} className="search-row">
              <button type="button" className="search-row__main" onClick={() => onPlay(entry)} data-game={entry.id}>
                <span className="trend-rows__rank" aria-hidden="true">
                  {i + 1}
                </span>
                <GameThumb entry={entry} className="search-row__thumb" />
                <span className="search-row__text">
                  <span className="search-row__title">{entry.title}</span>
                  {plays !== null && plays > 0 ? <span className="search-row__line">{playsLine(plays)}</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="home-search__empty">{SHELF_COPY.trendingEmpty}</p>
      )}
    </OverScreen>
  );
}
