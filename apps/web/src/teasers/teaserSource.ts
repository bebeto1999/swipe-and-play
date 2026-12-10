import {
  TEASER_ID,
  TEASER_STATUSES,
  TEASERS_PATH,
  parseHomeTeasers,
  parseTeaserStatus,
  teaserPath,
  type HomeTeasers,
  type TeaserCorner,
  type TeaserSource,
  type TeaserSticker,
  type TeaserStatus,
  type TeaserStatusAnswer,
} from '@sap/shared/teasers';
import { appCloud } from '../supabase/cloud';
import { timeoutSignal } from '../supabase/photosApi';

/**
 * Part 2 of docs/home-b-and-teasers.md, "Teasers" (`supabase/migrations/20261210110000_teasers.sql`, NOT APPLIED until the
 * owner's go): the app's calls for creators' teasers. The reads are RPCs with the session (`home_teasers` for anyone,
 * `my_teaser_status` for an account); the upload and a delete are the web origin's own functions (`POST /api/teasers`,
 * `DELETE /api/teasers/<id>`, `apps/api/src/teasers.ts`) with the session as a bearer. Every answer is read field by field
 * (`@sap/shared/teasers`' parsers): a teaser that does not read is dropped; a photo or a name only for 16 and over.
 * Part 3 (20261210120000_teasers_more.sql): the circles may carry suggested creators (a new player's, 16 and over only),
 * and an upload may be a video from the phone (`source` `import`, its own sound only from 16).
 */

/** What the maker sends. A face only from 16 and over (the server checks the band in the database anyway). */
export interface TeaserUpload {
  game: string;
  sticker: TeaserSticker | null;
  music: string | null;
  clip: Blob;
  clipMs: number;
  face?: { blob: Blob; ms: number; corner: TeaserCorner; mirror: boolean };
  /** Part 3: a video from the phone (`import`); none: a run. */
  source?: TeaserSource;
  /** Part 3: an imported video's own sound kept (16 and over only; the server checks the band). */
  sound?: boolean;
}

export type TeaserPostAnswer = { ok: true; id: string; status: TeaserStatus } | { ok: false; error: string };

export interface TeasersSource {
  /** The circles' read: the caller's own live teasers and the creators with one. Null when it cannot be read. */
  home(): Promise<HomeTeasers | null>;
  /** Whether the caller may post, on which games, today's count, the recent teasers (an account only). */
  status(): Promise<TeaserStatusAnswer | null>;
  post(upload: TeaserUpload): Promise<TeaserPostAnswer>;
  /** The creator's own teaser goes (the files too). */
  remove(id: string): Promise<boolean>;
}

export const HOME_TEASERS_RPC = 'home_teasers';
export const MY_TEASER_STATUS_RPC = 'my_teaser_status';
/** The upload waits this long (two pieces of a few MB on a phone's link). */
export const TEASER_POST_TIMEOUT_MS = 60_000;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The upload's form: the pieces and the fields `apps/api/src/teasers.ts` reads (nothing else: it refuses a stranger). */
export function teaserForm(upload: TeaserUpload): FormData {
  const form = new FormData();
  form.set('game', upload.game);
  form.set('sticker', upload.sticker ?? '');
  form.set('music', upload.music ?? '');
  form.set('clipMs', String(Math.round(upload.clipMs)));
  form.set('clip', upload.clip, upload.clip.type.includes('mp4') ? 'clip.mp4' : 'clip.webm');
  // Part 3: only an import says where it came from and whether its sound is kept (a run says neither, as before).
  if (upload.source === 'import') {
    form.set('source', 'import');
    form.set('sound', upload.sound ? 'yes' : 'no');
  }
  if (upload.face) {
    form.set('face', upload.face.blob, upload.face.blob.type.includes('mp4') ? 'face.mp4' : 'face.webm');
    form.set('faceMs', String(Math.round(upload.face.ms)));
    form.set('corner', upload.face.corner);
    form.set('mirror', upload.face.mirror ? 'yes' : 'no');
    form.set('consent', 'yes');
  }
  return form;
}

export type TeaserRpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;
export type TeaserFetch = (input: string, init: RequestInit) => Promise<Response>;

export interface TeasersSourceOptions {
  rpc: TeaserRpc;
  /** The session's access token, or null (no session: no upload). */
  token: () => Promise<string | null>;
  fetchImpl?: TeaserFetch;
}

/** The calls over an RPC and the web origin's functions; a failure is null (or `{ok: false}`), never a throw. */
export function teasersSourceOf({ rpc, token, fetchImpl = (input, init) => fetch(input, init) }: TeasersSourceOptions): TeasersSource {
  return {
    async home() {
      try {
        const value = await rpc(HOME_TEASERS_RPC, {});
        return isRecord(value) ? parseHomeTeasers(value) : null;
      } catch {
        return null;
      }
    },
    async status() {
      try {
        return parseTeaserStatus(await rpc(MY_TEASER_STATUS_RPC, {}));
      } catch {
        return null;
      }
    },
    async post(upload) {
      const bearer = await token().catch(() => null);
      if (!bearer) return { ok: false, error: 'session' };
      try {
        const response = await fetchImpl(TEASERS_PATH, { method: 'POST', headers: { authorization: `Bearer ${bearer}` }, body: teaserForm(upload), ...timeoutSignal(TEASER_POST_TIMEOUT_MS) });
        const body = (await response.json().catch(() => null)) as unknown;
        if (response.ok && isRecord(body) && isRecord(body.teaser) && typeof body.teaser.id === 'string' && TEASER_ID.test(body.teaser.id)) {
          const status = (TEASER_STATUSES as readonly unknown[]).includes(body.teaser.status) ? (body.teaser.status as TeaserStatus) : 'queued';
          return { ok: true, id: body.teaser.id, status };
        }
        return { ok: false, error: isRecord(body) && typeof body.error === 'string' ? body.error : 'unavailable' };
      } catch {
        return { ok: false, error: 'unavailable' };
      }
    },
    async remove(id) {
      if (!TEASER_ID.test(id)) return false;
      const bearer = await token().catch(() => null);
      if (!bearer) return false;
      try {
        const response = await fetchImpl(teaserPath(id), { method: 'DELETE', headers: { authorization: `Bearer ${bearer}` }, ...timeoutSignal(TEASER_POST_TIMEOUT_MS) });
        return response.ok;
      } catch {
        return false;
      }
    },
  };
}

/**
 * What the maker says when the upload was refused (the function's codes, `TEASER_UPLOAD_ERRORS`). `source`: an imported
 * video's pieces are its own (Part 3), so its line says to try another video.
 */
export function teaserPostProblemText(error: string, source: TeaserSource = 'run'): string {
  switch (error) {
    case 'limit':
      return 'You have shared 3 teasers today. Try again tomorrow.';
    case 'not-found':
      return 'This game is not published right now. Pick another one.';
    case 'age':
      return 'Faces and voices are for creators 16 and over.';
    case 'too-big':
    case 'media-type':
    case 'media-missing':
    case 'media-length':
      return source === 'import' ? 'This video could not be sent. Try another one.' : 'This clip could not be sent. Play again and use the new run.';
    case 'session':
    case 'not-allowed':
      return 'Sign in again to share a teaser.';
    default:
      return 'This could not be sent right now. Try again.';
  }
}

declare global {
  interface Window {
    /** Dev builds only: the end-to-end specs' stand-in for the teasers' server calls (Part 2). */
    __sapTeasers?: TeasersSource;
  }
}

/** The app's source: the cloud's, else the dev stand-in (dev builds), else null (no teasers: no circles, no offer). */
export function appTeasers(): TeasersSource | null {
  const cloud = appCloud();
  if (cloud) {
    return teasersSourceOf({
      rpc: async (fn, args) => {
        await cloud.session.ready();
        const client = await cloud.client();
        const { data, error } = await client.rpc(fn, args);
        if (error) throw new Error(error.message);
        return data as unknown;
      },
      token: async () => {
        await cloud.session.ready();
        const client = await cloud.client();
        const { data } = await client.auth.getSession();
        return data.session?.access_token ?? null;
      },
    });
  }
  if (typeof window === 'undefined') return null;
  if (import.meta.env.DEV && window.__sapTeasers) return window.__sapTeasers;
  return null;
}
