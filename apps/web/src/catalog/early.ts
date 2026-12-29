import type { SupabaseConfig } from '../supabase/client';

/**
 * What the first card needs, asked for by the page's first small script (`main.tsx`) while the app's own large file is still
 * on its way (2026-12-28): the game list, the media manifest, the players' games and the games' records (all the same for
 * everybody: no session goes with them). Before, the app asked for them once it ran, behind its fonts and the account part
 * (supabase-js): on a slow line (400 kbit/s) the first card waited 3.5 s more for a few KB.
 *
 * Nobody has to know: the app reads through `earlyFetch` in place of `fetch`. It hands out the answer that is there (or on its
 * way) for that very address, and asks as ever when there is none, it failed, or nobody took it within `EARLY_KEPT_MS`.
 */
export const EARLY_KEPT_MS = 60_000;

/**
 * The two reads of the database, exactly as the app addresses them (`supabase/studioGamesSource.ts`, `feed/stats.ts`):
 * early.test.ts fails when they part, for the app would ask twice.
 */
export const EARLY_GAMES_PATH =
  '/rest/v1/games?select=id%2Csource%2Ctemplate%2Ctitle%2Ccreator%2Ccreator_handle%2Ccategory%2Cmoods%2Clength%2Cbuild_url%2Chandle_mode%2Cstatus%2Ccreated_at%2Creadiness%2Cdescription%2Cpreview_video%2Cpreview_poster%2Cremix_of%2Cremix_root%2Cremix%2Cremix_in_feed%2Ccover%2Cpreview_song&source=eq.submitted&template=eq.html5&status=eq.published&id=like.u-%25&order=created_at.desc%2Cid.asc&limit=50';
export const EARLY_STATS_PATH = '/rest/v1/rpc/game_stats';

const asked = new Map<string, { at: number; answer: Promise<Response> }>();
/** The same file by its path or its full address. */
const keyOf = (url: string): string => new URL(url, window.location.href).href;

export function askEarly(url: string, init: RequestInit = {}, now = Date.now()): void {
  const answer = fetch(url, init);
  answer.catch(() => undefined);
  asked.set(keyOf(url), { at: now, answer });
}

export async function earlyFetch(url: string, init: RequestInit = {}, now = Date.now()): Promise<Response> {
  const key = keyOf(url);
  const early = asked.get(key);
  if (early && now - early.at < EARLY_KEPT_MS) {
    const answer = await early.answer.catch(() => null);
    asked.delete(key);
    if (init.signal?.aborted) throw new DOMException('The reader left', 'AbortError');
    if (answer?.ok) return answer.clone();
  }
  return fetch(url, init);
}

/** The page's questions. `config`: the database, or null (none); `media`: this build reads its media from the bucket. */
export function askForFirstCard({ config, media }: { config: SupabaseConfig | null; media: boolean }): void {
  // `no-cache` as the app's own reads: never a stale list.
  askEarly('/catalog/index.json', { cache: 'no-cache' });
  if (media) askEarly('/catalog/media.json', { cache: 'no-cache' });
  if (!config) return;
  const headers = { apikey: config.key, authorization: `Bearer ${config.key}` };
  askEarly(`${config.url}${EARLY_GAMES_PATH}`, { headers });
  askEarly(`${config.url}${EARLY_STATS_PATH}`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: '{}' });
}
