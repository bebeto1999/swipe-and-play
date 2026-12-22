import { t } from '@sap/shared/i18n';
import { isScreenedPhotoPath } from '@sap/shared';
import type { PhotoProblem } from '../profile/profileData';
import { PHOTO_CHECK_PATH, deleteServerPhoto, timeoutSignal } from '../supabase/photosApi';
import { isStudioGameId } from '../catalog/studioGames';

/**
 * A creator's own screenshot for one of their games (2026-12-22, the owner: "a game in a creator page should show a
 * screenshot (a custom one) instead of displaying the name. If the user don't add a screenshot there the name is
 * displayed"): added, changed and removed on the game's card in "Your games". The server's part is
 * `supabase/migrations/20261222010000_game_looks.sql`:
 * - `my_game_looks()`: each of the player's games with its screenshot (`cover`) and its preview's picture (`picture`).
 * - The picture goes through the same check as a profile photo (`POST /api/photos/check`: 16 and over, at most 200 KB, each
 *   side at most 1280 px), then `set_my_game_cover(p_game, p_key)` puts it on the game; the picture it replaced leaves the
 *   bucket. `p_key` null takes it off.
 * Plain TS, no React: what each answer means is tested on its own (`gameLooks.test.ts`).
 */
export const MY_GAME_LOOKS_RPC = 'my_game_looks';
export const SET_MY_GAME_COVER_RPC = 'set_my_game_cover';
/** The check may take this long (the picture goes up, then a model looks at it). */
export const COVER_CHECK_TIMEOUT_MS = 60_000;

export interface GameLook {
  /** The screenshot, a key in the media bucket; null: none. */
  cover: string | null;
  /** The preview's own picture, a key in the media bucket; null: none (the tile shows the name). */
  picture: string | null;
}
export type LooksByGame = ReadonlyMap<string, GameLook>;

export type CoverProblem = PhotoProblem | 'held' | 'gone';
export type CoverResult = { ok: true; cover: string | null } | { ok: false; problem: CoverProblem };

export interface GameLooks {
  /** The player's games' pictures; null: a server without them yet, or none reached (the cards then offer no screenshot). */
  load(): Promise<LooksByGame | null>;
  set(game: string, picture: Blob): Promise<CoverResult>;
  clear(game: string): Promise<CoverResult>;
  /** The game is gone: its screenshot leaves the bucket too. Never rejects. */
  forget(cover: string): Promise<void>;
}

export type LooksRpc = (fn: string, args?: Record<string, unknown>) => Promise<unknown>;

const keyOf = (value: unknown): string | null => (typeof value === 'string' && value && !/[^\w./-]/.test(value) ? value : null);

/** `my_game_looks`'s answer, each row checked (one that does not read is left out); null when it is not a list. */
export function parseGameLooks(json: unknown): LooksByGame | null {
  if (!Array.isArray(json)) return null;
  const looks = new Map<string, GameLook>();
  for (const raw of json) {
    const row = raw as { game?: unknown; cover?: unknown; picture?: unknown } | null;
    if (!row || !isStudioGameId(row.game)) continue;
    looks.set(row.game, { cover: isScreenedPhotoPath(row.cover) ? row.cover : null, picture: keyOf(row.picture) });
  }
  return looks;
}

/** What a refusal of `set_my_game_cover` means. */
function rpcProblem(error: unknown): CoverProblem {
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  if (code === '55000') return 'held';
  if (code === 'P0002') return 'gone';
  if (code === '42501') return 'not-allowed';
  return 'unavailable';
}

/** The picture check's answer: the approved picture's key, or why not (`supabase/profileSource.ts` reads it the same way). */
async function readCheck(response: Response): Promise<{ ok: true; key: string } | { ok: false; problem: PhotoProblem }> {
  const body = (await response.json().catch(() => null)) as { verdict?: unknown; key?: unknown; error?: unknown } | null;
  if (response.ok && body?.verdict === 'approved' && isScreenedPhotoPath(body.key)) return { ok: true, key: body.key };
  if (response.ok && body?.verdict === 'refused') return { ok: false, problem: 'refused' };
  const known: readonly PhotoProblem[] = ['limit', 'not-allowed', 'too-big', 'not-a-picture', 'session'];
  return { ok: false, problem: known.find((p) => p === body?.error) ?? 'unavailable' };
}

export interface GameLooksOptions {
  rpc: LooksRpc;
  /** The player's access token, or null (no session). */
  token: () => Promise<string | null>;
  fetch?: typeof fetch;
}

export function createGameLooks({ rpc, token, fetch: fetchOption }: GameLooksOptions): GameLooks {
  const fetchImpl: typeof fetch = fetchOption ?? ((input, init) => fetch(input, init));
  const forget = async (cover: string) => {
    const bearer = await token().catch(() => null);
    if (bearer) await deleteServerPhoto(bearer, cover, fetchImpl);
  };
  const put = async (game: string, key: string | null): Promise<CoverResult> => {
    let answer: { game?: unknown; cover?: unknown; was?: unknown } | null;
    try {
      answer = (await rpc(SET_MY_GAME_COVER_RPC, { p_game: game, p_key: key })) as typeof answer;
    } catch (error) {
      return { ok: false, problem: rpcProblem(error) };
    }
    if (!answer || answer.game !== game || (answer.cover ?? null) !== key) return { ok: false, problem: 'unavailable' };
    // The picture it replaced or took off leaves the bucket (never the one just set; the server keeps one still in use).
    if (isScreenedPhotoPath(answer.was) && answer.was !== key) await forget(answer.was);
    return { ok: true, cover: key };
  };
  return {
    async load() {
      try {
        return parseGameLooks(await rpc(MY_GAME_LOOKS_RPC));
      } catch {
        return null;
      }
    },
    async set(game, picture) {
      let checked: Awaited<ReturnType<typeof readCheck>>;
      try {
        const bearer = await token();
        if (!bearer) return { ok: false, problem: 'session' };
        const response = await fetchImpl(PHOTO_CHECK_PATH, {
          method: 'POST',
          headers: { 'content-type': picture.type, authorization: `Bearer ${bearer}` },
          body: picture,
          ...timeoutSignal(COVER_CHECK_TIMEOUT_MS),
        });
        checked = await readCheck(response);
      } catch {
        return { ok: false, problem: 'offline' };
      }
      return checked.ok ? put(game, checked.key) : checked;
    },
    clear: (game) => put(game, null),
    forget: (cover) => forget(cover).catch(() => undefined),
  };
}

/** Dev and design-lint builds without a server: a picture is kept in memory, nothing leaves the device. */
export function seedGameLooks(): GameLooks {
  const looks = new Map<string, GameLook>();
  return {
    load: async () => looks,
    // The card shows the picked picture itself; the key only says that there is one.
    set: async (game) => {
      const cover = `photos/00000000-0000-4000-8000-000000000000/${'0'.repeat(64)}.webp`;
      looks.set(game, { cover, picture: null });
      return { ok: true, cover };
    },
    clear: async (game) => (looks.delete(game), { ok: true, cover: null }),
    forget: async () => undefined,
  };
}

// ---------------------------------------------------------------------------------------------
// The words.
// ---------------------------------------------------------------------------------------------

export const COVER_COPY = {
  label: t('Screenshot'),
  none: t('Players see the game’s name on your page. Add a screenshot to show it instead.'),
  picture: t('Players see your preview’s picture on your page. Add a screenshot to show it instead.'),
  has: t('Players see this screenshot on your page.'),
  add: t('Add a screenshot'),
  change: t('Change it'),
  remove: t('Remove'),
  checking: t('Checking your screenshot…'),
  removing: t('Removing it…'),
  saved: t('Your screenshot is on your page. Players may see it after a few minutes.'),
  removed: t('Your screenshot is off your page.'),
  teen: t('Your own screenshot opens at 16. Until then, players see the game’s name or its preview’s picture.'),
} as const;

export const COVER_PROBLEMS: Readonly<Record<CoverProblem | 'too-small', string>> = {
  refused: t('This picture can’t be used. Try another one.'),
  'too-big': t('That picture didn’t work. Try another one.'),
  'too-small': t('That picture is too small. Try another one.'),
  'not-a-picture': t('That file isn’t a picture we can use. Try another one.'),
  limit: t('That’s enough pictures for today. Try again tomorrow.'),
  'not-allowed': t('Your own screenshot is for players of 16 and over.'),
  session: t('Sign in again to add a screenshot.'),
  unavailable: t('Couldn’t check your screenshot right now. Try again in a moment.'),
  offline: t('That didn’t work. Check your connection and try again.'),
  held: t('This game is in review right now. Add a screenshot once it is back.'),
  gone: t('This game is no longer on Swipe And Play.'),
};
