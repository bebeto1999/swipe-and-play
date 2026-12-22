import { t } from '@sap/shared/i18n';
import { createContext, useEffect, useId, useRef, useState } from 'react';
import { REMIX_WORDS } from '@sap/shared/remix';
import { CloseIcon, PlayIcon, RemixIcon } from '../feed/icons';
import { GAMES_ORIGIN } from '../game/origin';
import { creatorLabel } from './CreatorLine';
import { WALL_ORDERS, WALL_ORDER_WORDS, appRemixes, wallFaceUrl, type RemixSource, type Wall, type WallOrder, type WallRemix } from './remixes';

/**
 * The face wall (Remix, rethought, 2026-12-16; the canvas's "The face wall: everyone who put themselves in a game"): over
 * the app, opened from a card's "N remixes" pill. "N people put themselves in <title>", the original with Play, the order
 * (Most played, Newest, People you follow), then a grid of faces: each remix's own face picture (a drawn face for a teen;
 * the maker's initial for a remix of words or voice alone) with its maker's handle; a tap plays that remix. At the foot the
 * red "Put yourself in it" (the Remix button's way). Escape, the close button or a tap outside close it.
 */
export interface RemixWallRequest {
  /** The original game (a remix's wall is its original's). */
  game: string;
  title: string;
  /** The original's maker, as the card names it ("@kofi", "Swipe And Play"). */
  maker: string;
}

/** Opens the wall (the app's); null: no wall here (a test, a dev route), and the pill is not shown. */
export const RemixWallContext = createContext<((request: RemixWallRequest) => void) | null>(null);

export interface RemixWallProps {
  request: RemixWallRequest;
  onClose: () => void;
  /** Plays a remix (the app's: the feed at that game); a guest may too. */
  onPlay: (id: string) => void;
  /** Plays the original. */
  onPlayOriginal: () => void;
  /** "Put yourself in it": the Remix button's way (an account to the studio, a guest to Sign in). */
  onRemix: () => void;
  /** Where the wall comes from; the app's by default. */
  source?: RemixSource | null;
  /** Whether "People you follow" can answer (a signed-in player). */
  signedIn: boolean;
  gamesOrigin?: string;
}

type Load = { status: 'loading' } | { status: 'failed' } | { status: 'found'; wall: Wall };

export function RemixWall({ request, onClose, onPlay, onPlayOriginal, onRemix, source: sourceProp, signedIn, gamesOrigin = GAMES_ORIGIN }: RemixWallProps) {
  const source = sourceProp === undefined ? appRemixes() : sourceProp;
  const titleId = useId();
  const [order, setOrder] = useState<WallOrder>('top');
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const close = useRef(onClose);
  close.current = onClose;
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!source) {
      setLoad({ status: 'found', wall: { game: request.game, total: 0, remixes: [] } });
      return;
    }
    let on = true;
    setLoad({ status: 'loading' });
    source.wall(request.game, order).then(
      (wall) => on && setLoad({ status: 'found', wall }),
      () => on && setLoad({ status: 'failed' }),
    );
    return () => {
      on = false;
    };
  }, [source, request.game, order]);

  useEffect(() => {
    first.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const total = load.status === 'found' ? load.wall.total : null;
  const orders = WALL_ORDERS.filter((o) => o !== 'following' || signedIn);
  return (
    <div className="sheet remix-wall" data-testid="remix-wall" onClick={(event) => event.target === event.currentTarget && close.current()}>
      <section className="sheet__panel remix-wall__panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="remix-wall__head">
          <h2 className="sheet__title remix-wall__title" id={titleId}>
            {total ? REMIX_WORDS.wallTitle(total, request.title) : request.title}
          </h2>
          <button ref={first} type="button" className="btn btn--ghost remix-wall__close" aria-label={t('Close')} data-testid="remix-wall-close" onClick={() => close.current()}>
            <CloseIcon width={20} height={20} />
          </button>
        </div>
        <div className="remix-wall__original">
          <span className="remix-wall__original-words">
            <strong>{request.title}</strong>
            <span>{t('The original, by')} {request.maker}</span>
          </span>
          <button type="button" className="btn btn--ghost remix-wall__play" data-testid="remix-wall-original" onClick={onPlayOriginal}>
            <PlayIcon width={16} height={16} />
            <span>{t('Play')}</span>
          </button>
        </div>
        <div className="remix-wall__orders" role="group" aria-label={t('Order')}>
          {orders.map((o) => (
            <button key={o} type="button" className="chip remix-wall__order" aria-pressed={order === o} data-order={o} onClick={() => setOrder(o)}>
              {WALL_ORDER_WORDS[o]}
            </button>
          ))}
        </div>
        {load.status === 'loading' ? <p className="remix-wall__note">{t('Finding the remixes…')}</p> : null}
        {load.status === 'failed' ? (
          <p className="remix-wall__note" role="alert">
            {t('The remixes could not be read. Check your connection and try again.')}
          </p>
        ) : null}
        {load.status === 'found' && !load.wall.remixes.length ? (
          <p className="remix-wall__note" data-testid="remix-wall-empty">
            {order === 'following' && load.wall.total ? t('Nobody you follow has remixed it yet.') : REMIX_WORDS.wallEmpty(request.title)}
          </p>
        ) : null}
        {load.status === 'found' && load.wall.remixes.length ? (
          <ul className="remix-wall__grid" role="list" data-testid="remix-wall-grid">
            {load.wall.remixes.map((remix) => (
              <li key={remix.id}>
                <WallFace remix={remix} gamesOrigin={gamesOrigin} onPlay={() => onPlay(remix.id)} />
              </li>
            ))}
          </ul>
        ) : null}
        <button type="button" className="btn btn--primary remix-wall__remix" data-testid="remix-wall-remix" onClick={onRemix}>
          <RemixIcon width={20} height={20} strokeWidth={2.2} />
          <span>{REMIX_WORDS.putYourself}</span>
        </button>
      </section>
    </div>
  );
}

function WallFace({ remix, gamesOrigin, onPlay }: { remix: WallRemix; gamesOrigin: string; onPlay: () => void }) {
  const face = wallFaceUrl(remix, gamesOrigin);
  const who = remix.handle ? creatorLabel(remix.handle) : remix.creator;
  return (
    <button type="button" className="remix-wall__face" data-testid="remix-wall-face" data-remix={remix.id} aria-label={t`Play ${remix.title}, by ${who}`} onClick={onPlay}>
      <span className="remix-wall__picture" aria-hidden="true">
        {face ? <img src={face} alt="" loading="lazy" decoding="async" width={96} height={96} /> : <span className="remix-wall__initial">{(remix.handle ?? remix.creator).slice(0, 1).toUpperCase()}</span>}
      </span>
      <span className="remix-wall__who">{who}</span>
    </button>
  );
}
