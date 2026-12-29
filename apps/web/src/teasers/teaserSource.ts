import { t, tn } from '@sap/shared/i18n';
import {
  TEASER_ID,
  TEASER_PHOTO_PIECE,
  TEASER_STATUSES,
  TEASERS_PATH,
  TEASERS_PER_DAY,
  parseHomeStories,
  parseStoryStatus,
  teaserPath,
  type HomeStories,
  type StoryCreator,
  type StoryStatusAnswer,
  type TeaserCorner,
  type TeaserKind,
  type TeaserSource,
  type TeaserSticker,
  type TeaserStatus,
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
 *
 * Stories (docs/stories.md, 2026-12-11; the table, the calls and these names stay "teaser"): the reads are read as stories
 * (`parseHomeStories`, `parseStoryStatus`: a story may have no game, and may be a photo); an upload may be a photo (the
 * file `photo`), may carry a caption (16 and over) and may tag no game (a video or a photo).
 */

/** What the maker sends. A face, a caption and a video's own sound only from 16 and over (the server checks the band anyway). */
export interface TeaserUpload {
  /** The tagged game: a run's own game (required); for a video or a photo any published game, or null (none). */
  game: string | null;
  sticker: TeaserSticker | null;
  /** One of our tracks, or none. Never with a photo. */
  music: string | null;
  /** A run or a video: the clip and the device's timer. */
  clip?: Blob;
  clipMs?: number;
  /** Stories: a photo (`source` `photo`): the picture the app already made small (`storyPhoto.ts`). */
  photo?: Blob;
  face?: { blob: Blob; ms: number; corner: TeaserCorner; mirror: boolean };
  /** Part 3: a video from the camera or the gallery (`import`); stories: a photo (`photo`); none: a run. */
  source?: TeaserSource;
  /** Part 3: an imported video's own sound kept (16 and over only; the server checks the band). */
  sound?: boolean;
  /** Stories: the caption (16 and over only), or none. */
  caption?: string | null;
}

/** `why`: only with the error `caption` (422): `contact` (a link, an email, a phone number or an @name) or `words`. */
export type TeaserPostAnswer = { ok: true; id: string; status: TeaserStatus } | { ok: false; error: string; why?: string };

export interface TeasersSource {
  /** The circles' read: the caller's own live stories and the people with one. Null when it cannot be read. */
  home(): Promise<HomeStories | null>;
  /** Whether the caller may post, the handy tags, today's counts, the recent stories (an account only). */
  status(): Promise<StoryStatusAnswer | null>;
  post(upload: TeaserUpload): Promise<TeaserPostAnswer>;
  /** The author's own story goes (the files too). */
  remove(id: string): Promise<boolean>;
  /**
   * Stories everywhere (the owner, 2026-12-16: "clicking a profile will lead you to the profile story no matter where it
   * is"): the live stories of these people (`stories_of`, at most `STORIES_OF_MAX` handles), the caller's own too. Null
   * when it cannot be read (no server, or a database without the function yet: then no face has a ring).
   */
  storiesOf?(handles: readonly string[]): Promise<StoryCreator[] | null>;
}

export const HOME_TEASERS_RPC = 'home_teasers';
/** Stories everywhere (2026-12-16, `20261216030000_stories_of.sql`): the stories of the people asked for by handle. */
export const STORIES_OF_RPC = 'stories_of';
/** The most handles one `stories_of` call reads (the database's limit too). */
export const STORIES_OF_MAX = 50;
export const MY_TEASER_STATUS_RPC = 'my_teaser_status';
/**
 * The upload waits this long: just under the ten minutes the server gives one. A long run with a face is 20 MB, which three
 * minutes cut every time on a weak line (2026-12-28); the maker can be closed meanwhile.
 */
export const TEASER_POST_TIMEOUT_MS = 570_000;
/** A delete is one short answer. */
export const TEASER_DELETE_TIMEOUT_MS = 20_000;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** What an upload is: a photo, a video from the camera or the gallery, or a run. */
export const uploadSource = (upload: Pick<TeaserUpload, 'source' | 'photo'>): TeaserSource => (upload.source === 'photo' || (upload.photo && !upload.source) ? 'photo' : upload.source === 'import' ? 'import' : 'run');

/**
 * The upload's form: the pieces and the fields `apps/api/src/teasers.ts` reads (nothing else: it refuses a stranger), as
 * docs/stories.md 2.3 lists them per source. A run says neither its source nor its sound (as before stories); a video says
 * both; a photo says its source only, and carries no track, no length and no face.
 */
export function teaserForm(upload: TeaserUpload): FormData {
  const form = new FormData();
  const source = uploadSource(upload);
  // A video or a photo with no game sends no `game` at all.
  if (upload.game) form.set('game', upload.game);
  form.set('sticker', upload.sticker ?? '');
  const caption = upload.caption?.trim();
  if (caption) form.set('caption', caption);
  if (source === 'photo') {
    form.set('source', 'photo');
    if (upload.photo) form.set(TEASER_PHOTO_PIECE, upload.photo, upload.photo.type.includes('webp') ? 'photo.webp' : upload.photo.type.includes('png') ? 'photo.png' : 'photo.jpg');
    return form;
  }
  form.set('music', upload.music ?? '');
  form.set('clipMs', String(Math.round(upload.clipMs ?? 0)));
  if (upload.clip) form.set('clip', upload.clip, upload.clip.type.includes('mp4') ? 'clip.mp4' : 'clip.webm');
  // Part 3: only an import says where it came from and whether its sound is kept (a run says neither, as before).
  if (source === 'import') {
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
        return isRecord(value) ? parseHomeStories(value) : null;
      } catch {
        return null;
      }
    },
    async status() {
      try {
        return parseStoryStatus(await rpc(MY_TEASER_STATUS_RPC, {}));
      } catch {
        return null;
      }
    },
    async storiesOf(handles) {
      const asked = handles.slice(0, STORIES_OF_MAX);
      if (asked.length === 0) return [];
      try {
        const value = await rpc(STORIES_OF_RPC, { p_handles: asked });
        return isRecord(value) ? parseHomeStories(value).creators : null;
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
        const error = isRecord(body) && typeof body.error === 'string' ? body.error : 'unavailable';
        // A caption that did not pass (422) also says why: `contact` or `words`.
        return { ok: false, error, ...(isRecord(body) && typeof body.why === 'string' ? { why: body.why } : {}) };
      } catch {
        return { ok: false, error: 'unavailable' };
      }
    },
    async remove(id) {
      if (!TEASER_ID.test(id)) return false;
      const bearer = await token().catch(() => null);
      if (!bearer) return false;
      try {
        const response = await fetchImpl(teaserPath(id), { method: 'DELETE', headers: { authorization: `Bearer ${bearer}` }, ...timeoutSignal(TEASER_DELETE_TIMEOUT_MS) });
        // Not there any more: a try before this one did delete it, and its answer was lost.
        return response.ok || response.status === 404;
      } catch {
        return false;
      }
    },
  };
}

/** The two daily limits as the maker says them (docs/stories.md 2.2 and 2.3: `today >= limit`, `opens >= opensLimit`). */
export const storyLimitText = (limit: number = TEASERS_PER_DAY): string => tn(limit, 'You have shared {n} story today.', 'You have shared {n} stories today.');
export const STORY_TRIES_TEXT = t('Too many tries today. Come back tomorrow.');

/** Which daily limit an account has reached, by the status it read: the stories that count first, then the uploads. */
export function storyLimitReached(status: Pick<StoryStatusAnswer, 'today' | 'limit' | 'opens' | 'opensLimit'> | null | undefined): 'limit' | 'tries' | null {
  if (!status) return null;
  if (status.today >= status.limit) return 'limit';
  if (status.opens >= status.opensLimit) return 'tries';
  return null;
}

/**
 * What the maker says when the upload was refused: every code of `TEASER_UPLOAD_ERRORS` with the line docs/stories.md 2.3
 * gives it. `kind`: what was sent (a photo's and a video's words differ where the file is named). `why`: the caption's
 * refusal (`contact` or `words`). `limit`: the day's number, from the status.
 */
export function storyPostProblemText(error: string, options: { kind?: TeaserKind; why?: string | undefined; limit?: number | undefined } = {}): string {
  switch (error) {
    case 'limit':
      return storyLimitText(options.limit);
    case 'tries':
      return STORY_TRIES_TEXT;
    case 'caption':
      return options.why === 'contact' ? t('A caption can’t have links, emails, phone numbers or @names.') : t('Some words in the caption aren’t allowed.');
    case 'caption-long':
      return t('The caption is too long.');
    case 'not-found':
      return t('This game can’t be tagged.');
    case 'age':
      return t('Faces, voices and captions are for 16 and over.');
    case 'too-big':
      return t('The file is too big.');
    case 'media-type':
      return t('This file can’t be used.');
    case 'media-length':
      return t('The video is too short or too long.');
    case 'session':
      return t('Sign in again to share a story.');
    case 'not-allowed':
      return t('Stories need an account with a name.');
    case 'unavailable':
    case 'not-configured':
      return t('Try again in a moment.');
    default:
      // `shape`, `media-missing`, `method`, or a code this app does not know: a fault of the app.
      return t('Something went wrong.');
  }
}

/** The keys a stand-in may write the app's way (`opensLimit`, `atMs`, a creator's `stories`) beside the database's. */
function asDatabaseJson(value: unknown): unknown {
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = { ...value };
  if (out.opens_limit === undefined && out.opensLimit !== undefined) out.opens_limit = out.opensLimit;
  if (Array.isArray(out.recent)) out.recent = out.recent.map((row) => (isRecord(row) && row.at_ms === undefined && row.atMs !== undefined ? { ...row, at_ms: row.atMs } : row));
  if (Array.isArray(out.creators)) out.creators = out.creators.map((entry) => (isRecord(entry) && entry.teasers === undefined && Array.isArray(entry.stories) ? { ...entry, teasers: entry.stories } : entry));
  return out;
}

/**
 * The dev stand-in (`window.__sapTeasers`: the end-to-end specs' and a local run's server). Its `home()` and `status()`
 * answer what the two RPCs answer (the database's JSON of docs/stories.md 2.2; the app's own key names are taken too), and
 * are read here by the same parsers as the server's answers, so a stand-in can hand out a photo story, a story with no game
 * or a refusal's detail and the app reads it exactly as it would in production. `post` gets the upload as the maker made it
 * (the pieces as Blobs: a spec records what was sent) and answers as the upload function does (`{ ok: false, error, why }`
 * for a refusal).
 */
export interface TeasersStandIn {
  home(): Promise<unknown>;
  status(): Promise<unknown>;
  /** Stories everywhere: what `stories_of` answers for these handles (absent: no face has a ring). */
  storiesOf?(handles: readonly string[]): Promise<unknown>;
  post(upload: TeaserUpload): Promise<TeaserPostAnswer>;
  remove(id: string): Promise<boolean>;
}

export function standInTeasers(standIn: TeasersStandIn): TeasersSource {
  return {
    async home() {
      try {
        const value = asDatabaseJson(await standIn.home());
        return isRecord(value) ? parseHomeStories(value) : null;
      } catch {
        return null;
      }
    },
    async status() {
      try {
        return parseStoryStatus(asDatabaseJson(await standIn.status()));
      } catch {
        return null;
      }
    },
    async storiesOf(handles) {
      if (!standIn.storiesOf) return null;
      try {
        const value = asDatabaseJson(await standIn.storiesOf(handles.slice(0, STORIES_OF_MAX)));
        return isRecord(value) ? parseHomeStories(value).creators : null;
      } catch {
        return null;
      }
    },
    async post(upload) {
      try {
        const answer = await standIn.post(upload);
        return isRecord(answer) && typeof answer.ok === 'boolean' ? answer : { ok: false, error: 'unavailable' };
      } catch {
        return { ok: false, error: 'unavailable' };
      }
    },
    async remove(id) {
      try {
        return (await standIn.remove(id)) === true;
      } catch {
        return false;
      }
    },
  };
}

declare global {
  interface Window {
    /** Dev builds only: the end-to-end specs' stand-in for the stories' server calls (`TeasersStandIn`). */
    __sapTeasers?: TeasersStandIn;
  }
}

/** The app's source: the cloud's, else the dev stand-in (dev builds), else null (no stories: no circles, no offer). */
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
  if (import.meta.env.DEV && window.__sapTeasers) return standInTeasers(window.__sapTeasers);
  return null;
}
