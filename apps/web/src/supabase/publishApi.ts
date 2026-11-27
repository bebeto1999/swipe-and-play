import { PUBLISH_PATH, isPublishReason, type PublishReason } from '@sap/shared';
import type { CreationsSync, GameJson, SubmitAnswer, SubmitExtras } from '../create/creations';
import { timeoutSignal } from './photosApi';

/**
 * Publish for everyone (v1.2 step 1, `crpub01`): `CreationsSync` on the web origin's function
 * `POST /api/games/publish` (`apps/api/src/publish.ts`), with the session's access token. The function runs
 * the checks (the template schema, the pictures' screening verdicts, the text filter on the title and the
 * words, the daily limit) and answers `live` (published for everyone at once, poster first: the feed deals it
 * in the exploration slot, every app that loads adds it) or `refused` with a calm reason category; the game
 * then stays a draft. A guest (an anonymous session) is not sent at all: its game stays in its own feed
 * (`local`) with one line saying to sign in. Offline, a server failure, the model out of reach: the promise
 * rejects and the game waits (`waiting`) for the next start, where the checks run again.
 *
 * Plain TS, no zod: the creations store (main bundle) holds it.
 */
export const PUBLISH_TIMEOUT_MS = 25_000;

/** What the creator reads for each reason: calm, one sentence, never the filter's words. */
export const PUBLISH_REASON_LINES: Readonly<Record<PublishReason, string>> = {
  title: 'The title can’t be used. Change it and publish again.',
  words: 'Some of the words can’t be used. Change them and publish again.',
  picture: 'A picture isn’t approved yet. Pick it again or use the library art.',
  game: 'Something in the game needs a fix. Check the marked fields and publish again.',
  limit: 'You’ve published as many games as a day allows. Try again tomorrow.',
  paused: 'A report on this game is being reviewed. It stays off the feed until then.',
  removed: 'This game was taken down after a review, so it can’t be published again.',
  owner: 'This game was published from another account, so it can’t be published from here.',
  account: 'Sign in on your profile to publish it for everyone.',
  // v2.0 step 22: a remix the server would not take (its parent went down, said no remix, or changed its credit).
  remix: 'The game you remixed changed or isn’t up any more, so this remix can’t be published. Open it again from its card.',
};

/** The line a guest's game carries: it is in its own feed, and an account publishes for everyone. */
export const GUEST_PUBLISH_LINE = PUBLISH_REASON_LINES.account;

export interface PublishSyncOptions {
  /** The session's access token (null: no session to send with). */
  token: () => Promise<string | null>;
  /** Whether the device's session is an ACCOUNT's (a guest's games are never sent). */
  account: () => Promise<boolean>;
  fetch?: typeof fetch;
  endpoint?: string;
  timeoutMs?: number;
}

/**
 * v2.0 step 9: a refusal for another game's name carries `names: [{name, kind, field, message}]`; the first one's
 * line ("Flappy Bird is the name of a game by .GEARS: pick your own name.") replaces the calm reason, so the creator
 * reads which word to change. Anything else (an older function, a malformed answer) keeps the calm reason.
 */
function nameLineOf(names: unknown): string | null {
  const first: unknown = Array.isArray(names) ? names[0] : null;
  const message = typeof first === 'object' && first !== null ? (first as { message?: unknown }).message : null;
  return typeof message === 'string' && message.length > 0 && message.length <= 240 ? message : null;
}

/** The function's answer read into the store's terms; throws when it should go again later. */
export function readPublishAnswer(status: number, body: Record<string, unknown> | null): SubmitAnswer {
  if (status === 200 && body?.verdict === 'live') {
    return { ok: true, state: 'live', ...(typeof body.poster === 'string' ? { poster: body.poster } : {}), ...(typeof body.publishedAt === 'string' ? { publishedAt: body.publishedAt } : {}) };
  }
  if (status === 200 && body?.verdict === 'refused') {
    const reason: PublishReason = isPublishReason(body.reason) ? body.reason : 'game';
    if (reason === 'account') return { ok: true, state: 'local', message: GUEST_PUBLISH_LINE };
    return { ok: false, reason, message: nameLineOf(body.names) ?? PUBLISH_REASON_LINES[reason] };
  }
  if (status === 422) return { ok: false, reason: 'game', message: PUBLISH_REASON_LINES.game };
  throw new Error(`the publish function answered ${status}${typeof body?.error === 'string' ? ` ${body.error}` : ''}`);
}

export function createPublishSync(options: PublishSyncOptions): CreationsSync {
  const fetchImpl = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  return {
    async submit(game: GameJson, extras: SubmitExtras = {}): Promise<SubmitAnswer> {
      if (!(await options.account())) return { ok: true, state: 'local', message: GUEST_PUBLISH_LINE };
      const token = await options.token();
      if (!token) throw new Error('no session to publish with');
      const response = await fetchImpl(options.endpoint ?? PUBLISH_PATH, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ game, ...(extras.poster ? { poster: extras.poster } : {}) }),
        ...timeoutSignal(options.timeoutMs ?? PUBLISH_TIMEOUT_MS),
      });
      const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      return readPublishAnswer(response.status, body);
    },
  };
}

declare global {
  interface Window {
    /** Dev builds only (the e2e): a stand-in access token, so Publish calls the (routed) function as an account without Supabase. */
    __sapPublishToken?: string;
  }
}
