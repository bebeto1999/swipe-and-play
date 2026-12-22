import { t } from '@sap/shared/i18n';
import { useState, type MouseEvent, type ReactNode } from 'react';
import { pictureUrls, type CatalogEntry } from '../catalog/catalog';
import { mediaCrossOrigin } from '../media/media';
import { GAME_PARAM } from '../feed/session';

/** The tag on a Studio game's tile (a game a player made in Studio; it lived with Discover's shelves until part 4a). */
export const STUDIO_TAG = t('Studio');

/**
 * A game tile (step 18, shared since step 29 by the grid and the Saved screen, step 30 by the profile, v1.1 step 3 by a
 * creator's page): Afterglow's poster (AfterglowDiscover, AfterglowSaved), the game's poster at a 16 to 18px radius (a raised
 * block when it fails), the title in Manrope 800 and the creator in the muted 13px under it ("by" said to a screen reader
 * only). The whole tile is a link to the game (a new tab opens it); a plain click opens it in place through `onOpen`. The
 * profile and a creator's page show the poster alone (their own stylesheets). Styles: `styles/grid.css` (`.tile`).
 */
export interface GameTileProps {
  entry: CatalogEntry;
  /** Where the link goes (a new tab, a copied link). */
  href: string;
  /** The poster loads eagerly (the first rows). */
  eager?: boolean;
  /** A plain click: open the game here. */
  onOpen: (entry: CatalogEntry, tile: HTMLAnchorElement) => void;
  /** Lines under the byline (step 30: the profile's best score and when it was set). */
  detail?: ReactNode;
  /** v2.0 step 26: a published Studio game: the cyan Studio tag on the poster's corner (Discover). */
  studio?: boolean;
  /** v2.0 step 26: the tile's test id (`tile` by default; a Discover shelf's tiles are `shelf-tile`, so the grid's count stays its own). */
  testId?: string;
}

export const isPlainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** This page with `?g=<id>` (the grid: a new tab opens the grid with that game first). */
export function tileHref(id: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set(GAME_PARAM, id);
  return `${url.pathname}${url.search}`;
}

/** The plain game link, `/?g=<id>` (the Saved screen: a new tab opens the game first on the guest's home). */
export function gameHref(id: string): string {
  return `/?${new URLSearchParams({ [GAME_PARAM]: id }).toString()}`;
}

export function GameTile({ entry, href, eager = false, onOpen, detail, studio = false, testId = 'tile' }: GameTileProps) {
  // The game's own picture (its still) first, the drawn poster when that fails (`pictureUrls`).
  const [failed, setFailed] = useState(0);
  const poster = pictureUrls(entry)[failed];
  return (
    <a
      className="tile"
      href={href}
      data-testid={testId}
      data-studio={studio ? 'true' : undefined}
      onClick={(event) => {
        if (!isPlainClick(event)) return; // a new tab or window opens the link itself
        event.preventDefault();
        onOpen(entry, event.currentTarget);
      }}
    >
      {poster ? (
        <img
          key={poster}
          className="tile__poster"
          src={poster}
          crossOrigin={mediaCrossOrigin(poster)}
          alt=""
          decoding="async"
          loading={eager ? 'eager' : 'lazy'}
          draggable={false}
          onError={() => setFailed((n) => n + 1)}
        />
      ) : (
        // No picture at all (a Studio game whose creator made no preview yet): its name on a cover, never a blank block.
        <span className="tile__poster tile__poster--none" aria-hidden="true">
          <span className="tile__cover-title">{entry.title}</span>
        </span>
      )}
      {studio ? (
        // v2.0 step 26: made in Studio by a player (the cyan tag; its words are part of the link's name).
        <span className="tag tile__tag">{STUDIO_TAG}</span>
      ) : null}
      <span className="tile__title">{entry.title}</span>
      <span className="tile__by">
        <span className="visually-hidden">{t('by')} </span>
        {entry.creator}
      </span>
      {detail ? <span className="tile__detail">{detail}</span> : null}
    </a>
  );
}
