import { STUDIO_GAME_ID_PATTERN, THIRD_PARTY_TEMPLATE, creatorMediaParts, descriptionOf, isHandle, parseGameRecords, screenedPhotoParts, studioBuildOf } from '@sap/shared';
import type { LinkBest } from '@sap/shared/link-card';

/**
 * What the preview of a shared link needs from Supabase (2026-12-29, `linkPage.ts`): a creator's game, a game's best score,
 * whether a player's page is there. Asked as a visitor of the app who never signed in: the publishable key alone, the same
 * questions as the app's own (`apps/web/src/supabase/studioGamesSource.ts`, `records/source.ts`), so the database answers
 * only what everybody may see: a game not published or of a held creator, a best hidden by reports and a deleted or held
 * player do not come back. What comes back is read as strictly as the app reads it.
 *
 * A preview is worth little beside the page itself, so nothing here can hold the server up: an answer is kept a minute (no
 * longer, or a game just taken down would go on showing), a question already on its way is not asked twice, at most
 * `FACTS_AT_ONCE` are asked at once, one is given up on after `FACT_LIMIT_MS`, and one that fails is only "not known"
 * (undefined). Whoever asks waits less than that (`linkPage.ts`): an answer that comes later serves the next one.
 */
export interface LinkStudioGame {
  title: string;
  line: string | null;
  /** The key in the media bucket of a picture that link previews can show; null: none. */
  picture: string | null;
}

/** null: there is none to show. undefined: not known now. */
export interface LinkFacts {
  /** A creator's published game. */
  game(id: string): Promise<LinkStudioGame | null | undefined>;
  best(id: string): Promise<LinkBest | null | undefined>;
  /** Whether everybody can open this player's page. */
  creator(handle: string): Promise<boolean | undefined>;
}

export const FACT_KEPT_MS = 60_000;
export const FACT_LIMIT_MS = 3000;
export const FACTS_AT_ONCE = 8;
/** The most answers kept; the oldest goes first. */
export const FACTS_KEPT = 500;

export interface LinkFactsOptions {
  url: string;
  /** The publishable key (the browser's own). */
  key: string;
  fetch?: typeof fetch;
  now?: () => number;
  limitMs?: number;
  log?: (line: string) => void;
}

/** An answer's rows. Anything else is no answer ("not known"), never "there is none": a preview would take the link for the app's. */
function rowsOf(answer: unknown): unknown[] {
  if (!Array.isArray(answer)) throw new Error('answered no list');
  return answer;
}

const isRow = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** WebP is what the app stores where the phone can write it; not every preview shows it, a PNG they all do. */
function pictureOf(row: Record<string, unknown>, id: string): string | null {
  if (screenedPhotoParts(row.cover)?.type === 'image/png') return row.cover as string;
  const poster = creatorMediaParts(row.preview_poster, id);
  return poster?.name === 'poster' && poster.ext === 'png' ? (row.preview_poster as string) : null;
}

/** One `public.games` row, or null when the app would not show it as a card either (`studioEntryOf`). */
export function studioGameOf(row: unknown, id: string): LinkStudioGame | null {
  if (!isRow(row) || row.id !== id || row.status !== 'published' || !studioBuildOf(row.build_url) || typeof row.title !== 'string') return null;
  const title = row.title.trim();
  if (!title || title.length > 80 || /[\u0000-\u001f\u007f-\u009f]/.test(title)) return null;
  return { title, line: descriptionOf(row.description), picture: pictureOf(row, id) };
}

export function createLinkFacts(options: LinkFactsOptions): LinkFacts {
  const send = options.fetch ?? ((input, init) => fetch(input, init));
  const now = options.now ?? Date.now;
  const base = `${options.url.replace(/\/+$/, '')}/rest/v1`;
  const headers = { apikey: options.key, authorization: `Bearer ${options.key}`, accept: 'application/json' };
  const kept = new Map<string, { at: number; answer: Promise<unknown> }>();
  let asking = 0;
  let loggedAt = -Infinity;

  const read = async <T>(path: string, init: RequestInit, parse: (rows: unknown[]) => T): Promise<T> => {
    const response = await send(`${base}${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) }, redirect: 'error', signal: AbortSignal.timeout(options.limitMs ?? FACT_LIMIT_MS) });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(`answered ${response.status}`);
    }
    return parse(rowsOf(await response.json()));
  };

  const ask = <T>(what: string, key: string, path: string, init: RequestInit, parse: (rows: unknown[]) => T): Promise<T | undefined> => {
    const name = `${what} ${key}`;
    const known = kept.get(name);
    if (known && now() - known.at < FACT_KEPT_MS) return known.answer as Promise<T | undefined>;
    if (asking >= FACTS_AT_ONCE) return Promise.resolve(undefined);
    asking++;
    const held: { at: number; answer: Promise<unknown> } = { at: now(), answer: Promise.resolve() };
    const answer = read(path, init, parse)
      .catch((error: unknown) => {
        // Not kept: the next one asks again. One line a minute at most, never the link's own words.
        if (kept.get(name) === held) kept.delete(name);
        if (now() - loggedAt >= FACT_KEPT_MS) {
          loggedAt = now();
          options.log?.(`links: a ${what} could not be read (${error instanceof Error ? error.message : String(error)})`);
        }
        return undefined;
      })
      .finally(() => asking--);
    held.answer = answer;
    kept.delete(name);
    kept.set(name, held);
    if (kept.size > FACTS_KEPT) kept.delete(kept.keys().next().value as string);
    return answer;
  };

  return {
    game(id) {
      if (!STUDIO_GAME_ID_PATTERN.test(id)) return Promise.resolve(null);
      const query = new URLSearchParams({ select: 'id,title,description,status,build_url,cover,preview_poster', id: `eq.${id}`, source: 'eq.submitted', template: `eq.${THIRD_PARTY_TEMPLATE}`, status: 'eq.published', limit: '1' });
      return ask('game', id, `/games?${query}`, {}, (rows) => studioGameOf(rows[0], id));
    },
    best(id) {
      return ask('best score', id, '/rpc/records_for', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ p_games: [id] }) }, (rows) => {
        const record = parseGameRecords(rows).get(id);
        return record && record.score !== null ? { score: record.score, handle: record.holder?.handle ?? null } : null;
      });
    },
    creator(handle) {
      if (!isHandle(handle)) return Promise.resolve(false);
      const query = new URLSearchParams({ select: 'handle', handle: `eq.${handle}`, limit: '1' });
      return ask('player', handle, `/creators?${query}`, {}, (rows) => isRow(rows[0]) && rows[0].handle === handle);
    },
  };
}
