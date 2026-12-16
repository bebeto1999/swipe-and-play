import { useContext, useState } from 'react';
import { HOUSE_HANDLE } from '@sap/shared';
import { REMIX_WORDS, remixVoiceCount } from '@sap/shared/remix';
import type { CatalogEntry } from '../catalog/catalog';
import { canRemix, creditWords } from '../catalog/remix';
import { creatorLabel } from '../social/CreatorLine';
import { RemixWallContext } from '../social/RemixWall';
import { appRemixCounts, useRemixCount } from '../social/remixes';
import { createBatchCache, type CountsCache } from '../social/counts';
import { MicIcon, RemixIcon } from './icons';

/**
 * Remix, rethought (2026-12-16; the canvas's "A remix in the feed with its credit" and the feed card's "38 remixes"): the
 * lines under a card's caption. On a remix: the credit, always the ORIGINAL and its maker (a link to the original; calm
 * words once it is gone), and "Voice: @them" when it carries its maker's recorded voice. On a game others remixed: the
 * "N remixes" pill, which opens the face wall (when the app has one). Nothing at all for a game with neither.
 */
export interface RemixLinesProps {
  entry: Pick<CatalogEntry, 'id' | 'title' | 'build' | 'remix' | 'creator' | 'creatorHandle'>;
  /** The remix counts (the app's by default; tests pass theirs). */
  counts?: CountsCache<number>;
}

/** Where the credit's link goes: the original game in the feed (`?g=`). */
export const originalHref = (id: string): string => `/?g=${encodeURIComponent(id)}`;

export function RemixLines({ entry, counts }: RemixLinesProps) {
  const openWall = useContext(RemixWallContext);
  // The count is asked only for an original that can be remixed and only where the wall can open.
  const asks = !entry.remix && canRemix(entry) && openWall !== null;
  const [none] = useState(() => createBatchCache<number>({ fetch: null }));
  const count = useRemixCount(entry.id, asks ? (counts ?? appRemixCounts()) : none);
  const remix = entry.remix;
  const voice = remix && remixVoiceCount(remix) > 0 && entry.creatorHandle ? REMIX_WORDS.voiceBy(entry.creatorHandle) : null;
  const shownCount = asks && typeof count === 'number' && count > 0 ? count : null;
  if (!remix && shownCount === null) return null;
  return (
    <div className="card__remix" data-testid="card-remix">
      {remix && remix.credit !== undefined ? (
        remix.credit ? (
          <a className="card__remix-credit" href={originalHref(remix.credit.id)} data-testid="remix-credit">
            <RemixIcon width={16} height={16} strokeWidth={2.2} />
            <span>{creditWords(remix.credit)}</span>
          </a>
        ) : (
          <p className="card__remix-credit" data-gone="true" data-testid="remix-credit">
            <RemixIcon width={16} height={16} strokeWidth={2.2} />
            <span>{creditWords(null)}</span>
          </p>
        )
      ) : null}
      {voice ? (
        <p className="card__remix-voice" data-testid="remix-voice">
          <MicIcon width={14} height={14} />
          <span>{voice}</span>
        </p>
      ) : null}
      {shownCount !== null && openWall ? (
        <button
          type="button"
          className="card__remix-count"
          aria-haspopup="dialog"
          data-testid="remix-count"
          data-count={shownCount}
          onClick={() => openWall({ game: entry.id, title: entry.title, maker: entry.creatorHandle ? creatorLabel(entry.creatorHandle) : entry.creator === HOUSE_HANDLE ? 'Swipe And Play' : entry.creator })}
        >
          <RemixIcon width={16} height={16} strokeWidth={2.2} />
          <span>{REMIX_WORDS.count(shownCount)}</span>
        </button>
      ) : null}
    </div>
  );
}
