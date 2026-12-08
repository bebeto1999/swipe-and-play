import { useEffect, useMemo, useState } from 'react';
import { appStudioCatalog } from '../supabase/studioGamesSource';
import type { CatalogEntry } from './catalog';
import { isStudioGameId, withStudioGames, type StudioCatalog } from './studioGames';

/**
 * The merge with mMiner (2026-12-08): `games` (a loaded catalog, null while it loads) plus the published Studio games
 * among `ids` it does not have, fetched by id (`StudioCatalog.byIds`): a screen that names games by id (Activity's
 * challenges) still finds a Studio game that is no longer among the newest the catalog carries. The list itself until one
 * comes (and for good without Supabase, or when none is missing); a game that is not published any more stays out.
 */
export function useStudioGames(games: CatalogEntry[] | null, ids: readonly string[], studio: StudioCatalog | null | undefined = undefined): CatalogEntry[] | null {
  const source = studio === undefined ? appStudioCatalog() : studio;
  const known = useMemo(() => new Set((games ?? []).map((game) => game.id)), [games]);
  const missing = [...new Set(ids.filter((id) => isStudioGameId(id) && !known.has(id)))].sort();
  const key = missing.join(',');
  const [found, setFound] = useState<CatalogEntry[]>([]);

  useEffect(() => {
    if (!games || !source || !key) return;
    let live = true;
    void source.byIds(key.split(',')).then((more) => {
      if (live && more.length) setFound(more);
    });
    return () => {
      live = false;
    };
  }, [games, source, key]);

  return useMemo(() => (games && found.length ? withStudioGames(games, found) : games), [games, found]);
}
