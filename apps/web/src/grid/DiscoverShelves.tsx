import { useId, useMemo, useState, useSyncExternalStore } from 'react';
import { moodLabel, type MoodId } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { appReactions, type ReactionsStore } from '../social/reactions';
import { readTaste } from '../taste/answer';
import { GameTile, tileHref } from './GameTile';
import { MOOD_CHANGE, MOOD_CHANGE_LABEL, MOOD_PICK_LABEL, discoverShelves, moodsWithGames, readDiscoverMood, saveDiscoverMood, startMood, utcToday, type Shelf } from './shelves';

/**
 * v2.0 step 26 (`jcj28me`): Discover's shelves above the grid (`shelves.ts` decides what is on each). Each shelf is a head and
 * a row of the grid's own poster tiles that swipes sideways and snaps to a tile, the next tile peeking in at the screen's edge
 * (no scrollbar on a phone: `styles/grid.css` `.shelf__list`); By mood's head names its mood and has a Change link (the moods
 * with games, as the mood card's chips); a Studio game's tile wears the lime Studio tag. A tile opens the same player over the
 * grid (`onOpen`, the grid's `useOpenGame`). Shelf tiles log no impressions (the grid's tiles do: the swipe-versus-grid test
 * counts those). No pink.
 */
export interface DiscoverShelvesProps {
  /** The shelves' source: every game the app loaded (the reported ones out). */
  games: readonly CatalogEntry[];
  /** Step 20b's Classic shelf (only while the catalog gate is on), or none. */
  classic?: readonly CatalogEntry[] | null;
  /** Where the player's likes are (Remixes of games you liked); the app's store by default. */
  reactions?: ReactionsStore;
  /** Today (tests); the UTC day by default. */
  today?: string;
  onOpen: (id: string, tile: HTMLAnchorElement) => void;
}

const likedKey = (store: ReactionsStore): string =>
  store
    .list('like')
    .map((e) => e.game)
    .sort()
    .join('\n');

export function DiscoverShelves({ games, classic, reactions, today, onOpen }: DiscoverShelvesProps) {
  const store = reactions ?? appReactions();
  const likes = useSyncExternalStore(store.subscribe, () => likedKey(store), () => likedKey(store));
  const liked = useMemo(() => new Set(likes ? likes.split('\n') : []), [likes]);
  const [picked, setPicked] = useState<MoodId | null>(() => readDiscoverMood());
  const [taste] = useState(() => readTaste()?.moods ?? []);
  const mood = useMemo(() => startMood(games, picked, taste), [games, picked, taste]);
  const moods = useMemo(() => moodsWithGames(games), [games]);
  const day = today ?? utcToday();
  const shelves = useMemo(() => discoverShelves({ games, today: day, liked, mood, classic }), [games, day, liked, mood, classic]);
  const pick = (next: MoodId) => {
    setPicked(next);
    saveDiscoverMood(next);
  };
  if (!shelves.length) return null;
  return (
    <>
      {shelves.map((shelf) => (
        <ShelfRow key={shelf.id} shelf={shelf} mood={mood} moods={moods} onPick={pick} onOpen={onOpen} />
      ))}
    </>
  );
}

function ShelfRow({ shelf, mood, moods, onPick, onOpen }: { shelf: Shelf; mood: MoodId | null; moods: readonly MoodId[]; onPick: (mood: MoodId) => void; onOpen: DiscoverShelvesProps['onOpen'] }) {
  const titleId = useId();
  const pickId = useId();
  const [changing, setChanging] = useState(false);
  const canChange = shelf.id === 'mood' && moods.length > 1;
  return (
    <section className="shelf" aria-labelledby={titleId} data-shelf={shelf.id} data-testid={`${shelf.id}-shelf`}>
      <div className="shelf__head">
        <h3 className="shelf__title" id={titleId}>
          {shelf.title}
        </h3>
        {canChange ? (
          <button type="button" className="shelf__change" aria-label={MOOD_CHANGE_LABEL} aria-expanded={changing} aria-controls={changing ? pickId : undefined} onClick={() => setChanging((open) => !open)}>
            {MOOD_CHANGE}
          </button>
        ) : null}
      </div>
      {canChange && changing ? (
        <div className="shelf__moods" role="group" aria-label={MOOD_PICK_LABEL} id={pickId} data-testid="shelf-moods">
          {moods.map((m) => (
            <button
              key={m}
              type="button"
              className="mood"
              data-mood={m}
              aria-pressed={m === mood}
              onClick={() => {
                onPick(m);
                setChanging(false);
              }}
            >
              {moodLabel(m)}
            </button>
          ))}
        </div>
      ) : null}
      <ol className="shelf__list" role="list" aria-labelledby={titleId}>
        {shelf.games.map((entry) => (
          <li key={entry.id} className="shelf__item" data-shelf-game={entry.id} data-moods={entry.tags.join(' ')}>
            <GameTile entry={entry} href={tileHref(entry.id)} testId="shelf-tile" studio={entry.studio === true} onOpen={(game, tile) => onOpen(game.id, tile)} />
          </li>
        ))}
      </ol>
    </section>
  );
}
