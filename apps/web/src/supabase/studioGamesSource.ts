import type { SupabaseClient } from '@supabase/supabase-js';
import { THIRD_PARTY_TEMPLATE } from '@sap/shared';
import { STUDIO_GAMES_COLUMNS, STUDIO_GAMES_COLUMNS_BEFORE_READINESS, STUDIO_GAMES_MAX, STUDIO_ID_PREFIX, createStudioCatalog, isStudioGameId, studioEntries, type StudioCatalog, type StudioGamesSource } from '../catalog/studioGames';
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

/** Postgres' undefined_column: the database does not have `games.readiness` yet (20261209030000_readiness.sql). */
const UNDEFINED_COLUMN = '42703';

export function createSupabaseStudioGames(options: SupabaseStudioGamesOptions): StudioGamesSource {
  const timeoutMs = options.timeoutMs ?? STUDIO_READ_TIMEOUT_MS;
  // The polish plan, point 3 (2026-12-09): the readiness column is read once the database has it; until then the read
  // goes again without it (and from then on, on this page), so the Studio games never go missing for it.
  let columns = STUDIO_GAMES_COLUMNS;
  const published = (client: SupabaseClient) =>
    client.from(STUDIO_GAMES_TABLE).select(columns).eq('source', 'submitted').eq('template', THIRD_PARTY_TEMPLATE).eq('status', 'published').like('id', `${STUDIO_ID_PREFIX}%`);
  /** One read; again with the older columns when the database answers that readiness is not a column. */
  const read = async <T>(run: () => PromiseLike<{ data: T; error: unknown; status: number }>): Promise<T> => {
    let answer = await run();
    if (answer.error && columns !== STUDIO_GAMES_COLUMNS_BEFORE_READINESS && cloudError(answer.error, answer.status).code === UNDEFINED_COLUMN) {
      columns = STUDIO_GAMES_COLUMNS_BEFORE_READINESS;
      answer = await run();
    }
    if (answer.error) throw cloudError(answer.error, answer.status);
    return answer.data;
  };
  return {
    newest(limit) {
      const size = Math.max(1, Math.min(STUDIO_GAMES_MAX, Math.floor(limit)));
      return withDeadline(timeoutMs, async (signal) => {
        const client = await options.client();
        const data = await read(() => published(client).order('created_at', { ascending: false }).order('id', { ascending: true }).limit(size).abortSignal(signal));
        return studioEntries(data, size);
      });
    },
    byIds(ids) {
      const wanted = [...new Set(ids.filter(isStudioGameId))].slice(0, STUDIO_GAMES_MAX);
      if (!wanted.length) return Promise.resolve([]);
      return withDeadline(timeoutMs, async (signal) => {
        const client = await options.client();
        const data = await read(() => published(client).in('id', wanted).abortSignal(signal));
        return studioEntries(data).filter((game) => wanted.includes(game.id));
      });
    },
  };
}

let app: StudioCatalog | null | undefined;

/** The app's studio games, made on first use; null when Supabase is not configured (or off). */
export function appStudioCatalog(): StudioCatalog | null {
  if (app === undefined) {
    const client = appSupabase();
    app = client ? createStudioCatalog(createSupabaseStudioGames({ client: () => client })) : null;
  }
  return app;
}

/** Tests only: the app's studio games from now on (`undefined`: made again from the build's env on next use). */
export function setAppStudioCatalog(catalog: StudioCatalog | null | undefined): void {
  app = catalog;
}
