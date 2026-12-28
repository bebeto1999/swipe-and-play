import type { SupabaseClient } from '@supabase/supabase-js';
import { THIRD_PARTY_TEMPLATE } from '@sap/shared';
import { STUDIO_GAMES_COLUMN_STEPS, STUDIO_GAMES_MAX, STUDIO_ID_PREFIX, createStudioCatalog, isStudioGameId, studioEntries, type StudioCatalog, type StudioGamesSource } from '../catalog/studioGames';
import { creditIds, creditOf, withCredits, type RemixCreditOf } from '../catalog/remix';
import type { CatalogEntry } from '../catalog/catalog';
import { appSupabase } from './client';
import { cloudError } from './session';

/**
 * The merge with mMiner (2026-12-08): the published Studio games (`catalog/studioGames.ts`) on Supabase. A plain read of
 * `public.games` under its row level security ("games: read published": published, and never a held creator's), the
 * same read every player has, with the publishable key alone: no session is waited for (an anonymous visitor reads it
 * too) and nothing is written. Narrowed to the review's rows (`submitted`, `html5`, an id starting `u-`), newest first;
 * every row is checked on the device (`studioEntries`). A read that takes longer than `STUDIO_READ_TIMEOUT_MS` is
 * aborted and rejects; `appStudioCatalog()` is null without Supabase (tests, the e2e, the lint).
 */
export const STUDIO_READ_TIMEOUT_MS = 10_000;
/** The table read. */
export const STUDIO_GAMES_TABLE = 'games';

export interface SupabaseStudioGamesOptions {
  client: () => Promise<SupabaseClient>;
  /** How long one read may take (the client's loading included); the app's `STUDIO_READ_TIMEOUT_MS` by default. */
  timeoutMs?: number;
}

/** `run` with a signal that aborts after `ms`; rejects then, whether or not `run` heard it. */
async function withDeadline<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`The studio games did not come within ${ms} ms`));
    }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Postgres' undefined_column: the database does not have `games.description` (20261210040000_game_descriptions.sql) or
 * `games.readiness` (20261209030000_readiness.sql) yet.
 */
const UNDEFINED_COLUMN = '42703';

export function createSupabaseStudioGames(options: SupabaseStudioGamesOptions): StudioGamesSource {
  const timeoutMs = options.timeoutMs ?? STUDIO_READ_TIMEOUT_MS;
  // The polish plan, point 3 (2026-12-09), game descriptions (2026-12-09) and part 5b's previews: the readiness,
  // description and preview columns are read once the database has them; until then the read goes again one step older
  // (`STUDIO_GAMES_COLUMN_STEPS`: without the preview video and poster, then without the description, then without the
  // readiness too), and from then on, on this page, so the Studio games never go missing for them.
  let step = 0;
  let columns: string = STUDIO_GAMES_COLUMN_STEPS[0];
  const published = (client: SupabaseClient) =>
    client.from(STUDIO_GAMES_TABLE).select(columns).eq('source', 'submitted').eq('template', THIRD_PARTY_TEMPLATE).eq('status', 'published').like('id', `${STUDIO_ID_PREFIX}%`);
  /** One read; again with older columns while the database answers that one is not a column. */
  const read = async <T>(run: () => PromiseLike<{ data: T; error: unknown; status: number }>): Promise<T> => {
    let answer = await run();
    while (answer.error && step < STUDIO_GAMES_COLUMN_STEPS.length - 1 && cloudError(answer.error, answer.status).code === UNDEFINED_COLUMN) {
      step += 1;
      columns = STUDIO_GAMES_COLUMN_STEPS[step]!;
      answer = await run();
    }
    if (answer.error) throw cloudError(answer.error, answer.status);
    return answer.data;
  };
  /**
   * Remix, rethought (2026-12-16): the originals the remixes among `games` credit, read with the same players' read (a
   * house game or a Studio game, published and not held); one that does not come back is gone (the card's calm words).
   * A read that fails leaves the credits unread (absent): the card shows none rather than a wrong one.
   */
  const credited = async (client: SupabaseClient, games: CatalogEntry[], signal: AbortSignal): Promise<CatalogEntry[]> => {
    const ids = creditIds(games);
    if (!ids.length) return games;
    const answer = await client.from(STUDIO_GAMES_TABLE).select('id, title, creator, creator_handle').eq('status', 'published').in('id', ids).abortSignal(signal);
    if (answer.error || !Array.isArray(answer.data)) return games;
    const credits = new Map<string, RemixCreditOf>();
    for (const row of answer.data as unknown[]) {
      const credit = creditOf(row);
      if (credit) credits.set(credit.id, credit);
    }
    return withCredits(games, credits);
  };
  return {
    newest(limit) {
      const size = Math.max(1, Math.min(STUDIO_GAMES_MAX, Math.floor(limit)));
      return withDeadline(timeoutMs, async (signal) => {
        const client = await options.client();
        const data = await read(() => published(client).order('created_at', { ascending: false }).order('id', { ascending: true }).limit(size).abortSignal(signal));
        return credited(client, studioEntries(data, size), signal);
      });
    },
    byIds(ids) {
      const wanted = [...new Set(ids.filter(isStudioGameId))].slice(0, STUDIO_GAMES_MAX);
      if (!wanted.length) return Promise.resolve([]);
      return withDeadline(timeoutMs, async (signal) => {
        const client = await options.client();
        const data = await read(() => published(client).in('id', wanted).abortSignal(signal));
        return credited(client, studioEntries(data).filter((game) => wanted.includes(game.id)), signal);
      });
    },
  };
}

declare global {
  interface Window {
    /**
     * Dev builds only (the e2e, Remix, rethought): public.games rows as the players' read would answer them, newest
     * first. Studio games (`/u/<id>/`) are the ones dealt; any row may be an original a remix credits (a house game too).
     */
    __sapStudioRows?: readonly unknown[];
  }
}

/** Dev builds only: the studio games from `window.__sapStudioRows`, read and credited as the database's would be. */
export function standInStudioGames(rows: readonly unknown[]): StudioGamesSource {
  const credits = new Map<string, RemixCreditOf>();
  for (const row of rows) {
    const status = (row as { status?: unknown } | null)?.status;
    const credit = status === 'published' ? creditOf(row) : null;
    if (credit) credits.set(credit.id, credit);
  }
  const games = () => withCredits(studioEntries(rows.filter((row) => isStudioGameId((row as { id?: unknown } | null)?.id))), credits);
  return {
    newest: async (limit) => games().slice(0, Math.max(1, Math.min(STUDIO_GAMES_MAX, Math.floor(limit)))),
    byIds: async (ids) => games().filter((game) => ids.includes(game.id)),
  };
}

let app: StudioCatalog | null | undefined;

/** The app's studio games, made on first use; null when Supabase is not configured (or off), but the e2e's stand-in. */
export function appStudioCatalog(): StudioCatalog | null {
  if (app === undefined) {
    const client = appSupabase();
    const stand = import.meta.env.DEV && typeof window !== 'undefined' && Array.isArray(window.__sapStudioRows) ? window.__sapStudioRows : null;
    app = client ? createStudioCatalog(createSupabaseStudioGames({ client: () => appSupabase()! })) : stand ? createStudioCatalog(standInStudioGames(stand)) : null;
  }
  return app;
}

/** Tests only: the app's studio games from now on (`undefined`: made again from the build's env on next use). */
export function setAppStudioCatalog(catalog: StudioCatalog | null | undefined): void {
  app = catalog;
}
