import { t } from '@sap/shared/i18n';
import { isAvatar, isHandle, isScreenedPhotoPath, profileNameOf } from '@sap/shared';
import {
  MOMENT_FILE_KEY,
  MOMENT_ID,
  MOMENT_STATUSES,
  MOMENTS_PATH,
  MOMENTS_PER_DAY,
  isMomentKind,
  momentPath,
  type MomentCorner,
  type MomentKind,
  type MomentStatus,
} from '@sap/shared/moments';
import { parseRefusalDetail } from '@sap/shared/teasers';
import type { HomePerson } from '../home/homeSource';
import { appCloud } from '../supabase/cloud';
import { timeoutSignal } from '../supabase/photosApi';

/**
 * Part 6, "Share my run" (2026-12-10; `supabase/migrations/20261210090000_moments.sql`, NOT APPLIED until the owner's go):
 * the app's calls for players' moments. The reads and the likes are RPCs with the player's session (`my_moment_status`,
 * `player_moments`, `like_moment`, `unlike_moment`, `share_moment`); the upload and a delete are the web origin's own
 * functions (`POST /api/moments`, `DELETE /api/moments/<id>`, `apps/api/src/moments.ts`) with the session as a bearer.
 * Every answer is read here field by field: a moment that does not read is dropped, never shown half; a photo or a name
 * only for 16 and over (the server sends none for a teen, and the parser drops a stray one too).
 */

/** One live moment as the app shows it (`@sap/shared/moments` `MomentRow`, read again here). */
export interface MomentView {
  id: string;
  game: string;
  title: string;
  kind: MomentKind;
  score: number;
  /** The server's words, from what is true ("beat @awa's record on Paint Grab"); never the player's. */
  caption: string;
  /** Bucket keys (`moments/<user>/<moment>.<hash8>.mp4` and `.webp`). */
  video: string;
  poster: string;
  face: boolean;
  /** Null for a player under 16 (no counts). */
  likes: number | null;
  shares: number | null;
  liked: boolean;
  mine: boolean;
  /** When it went live (ms). */
  at: number;
  player: HomePerson;
}

export interface MomentClaim {
  kind: MomentKind;
  caption: string;
}

export interface MomentRecent {
  id: string;
  game: string;
  title: string;
  status: MomentStatus;
  reason: string | null;
  at: number;
  /** Why and where it was refused (docs/stories.md 2.6: `parseRefusalDetail`), for Activity's second line. */
  rule?: string | null;
  atMs?: number | null;
  score?: number | null;
}

/** `my_moment_status`, read. */
export interface MomentStatusView {
  today: number;
  limit: number;
  claim: MomentClaim | null;
  recent: MomentRecent[];
}

/** What the composer sends. A face only from 16 and over (the server checks the band in the database anyway). */
export interface MomentUpload {
  game: string;
  score: number;
  kind: MomentKind;
  clip: Blob;
  clipMs: number;
  face?: { blob: Blob; ms: number; corner: MomentCorner; mirror: boolean };
}

export type MomentPostAnswer = { ok: true; id: string; status: MomentStatus; caption: string } | { ok: false; error: string };

export interface MomentsSource {
  status(game?: string, score?: number): Promise<MomentStatusView | null>;
  post(upload: MomentUpload): Promise<MomentPostAnswer>;
  /** The player's own moment goes (the files too). */
  remove(id: string): Promise<boolean>;
  like(id: string, on: boolean): Promise<{ liked: boolean; likes: number | null } | null>;
  share(id: string): Promise<{ shares: number | null } | null>;
  player(handle: string): Promise<MomentView[] | null>;
}

export const MY_MOMENT_STATUS_RPC = 'my_moment_status';
export const PLAYER_MOMENTS_RPC = 'player_moments';
export const LIKE_MOMENT_RPC = 'like_moment';
export const UNLIKE_MOMENT_RPC = 'unlike_moment';
export const SHARE_MOMENT_RPC = 'share_moment';
/**
 * The upload waits this long: just under the ten minutes the server gives one. A long run with a face is 20 MB, which three
 * minutes cut every time on a weak line (2026-12-28); the sheet can be closed meanwhile.
 */
export const MOMENT_POST_TIMEOUT_MS = 570_000;
/** A delete is one short answer. */
export const MOMENT_DELETE_TIMEOUT_MS = 20_000;

const GAME_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const countOrNull = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null);
const timeOf = (value: unknown): number => (typeof value === 'string' ? Date.parse(value) : NaN);

/** A moment's player: the handle and drawing for everyone, the photo and name for 16 and over. */
function parseMomentPerson(value: unknown): HomePerson | null {
  if (!isRecord(value) || !isHandle(value.handle)) return null;
  const adult = value.adult === true;
  const photo = adult && isScreenedPhotoPath(value.photo) ? value.photo : undefined;
  const name = adult ? profileNameOf(value.name) : null;
  return {
    handle: value.handle,
    ...(isAvatar(value.avatar) ? { avatar: value.avatar as string } : {}),
    house: false,
    adult,
    verified: value.verified === true,
    ...(photo ? { photo } : {}),
    ...(name ? { name } : {}),
  };
}

/** One moment as the server sent it, or null. A teen's moment never carries counts nor a face. */
export function parseMoment(value: unknown): MomentView | null {
  if (!isRecord(value)) return null;
  const { id, game, title, kind, score, caption, video, poster } = value;
  if (typeof id !== 'string' || !MOMENT_ID.test(id) || typeof game !== 'string' || !GAME_ID.test(game)) return null;
  if (typeof title !== 'string' || !title || !isMomentKind(kind) || typeof score !== 'number' || !Number.isFinite(score)) return null;
  if (typeof caption !== 'string' || !caption || typeof video !== 'string' || !MOMENT_FILE_KEY.test(video) || !video.endsWith('.mp4')) return null;
  if (typeof poster !== 'string' || !MOMENT_FILE_KEY.test(poster) || !poster.endsWith('.webp')) return null;
  const player = parseMomentPerson(value.player);
  const at = timeOf(value.at);
  if (!player || !Number.isFinite(at)) return null;
  // A face is the server's to allow (16 and over); a moment that says it has one for a younger player does not read.
  if (value.face === true && !player.adult) return null;
  return {
    id,
    game,
    title: title.slice(0, 80),
    kind,
    score,
    caption: caption.slice(0, 200),
    video,
    poster,
    face: value.face === true,
    likes: player.adult ? countOrNull(value.likes) : null,
    shares: player.adult ? countOrNull(value.shares) : null,
    liked: value.liked === true,
    mine: value.mine === true,
    at,
    player,
  };
}

export function parseMoments(value: unknown): MomentView[] | null {
  if (!Array.isArray(value)) return null;
  return value.map(parseMoment).filter((moment): moment is MomentView => moment !== null);
}

/** `my_moment_status`'s answer, or null. */
export function parseMomentStatus(value: unknown): MomentStatusView | null {
  if (!isRecord(value)) return null;
  const today = countOrNull(value.today);
  const limit = countOrNull(value.limit) ?? MOMENTS_PER_DAY;
  if (today === null) return null;
  let claim: MomentClaim | null = null;
  if (isRecord(value.claim) && isMomentKind(value.claim.kind) && typeof value.claim.caption === 'string' && value.claim.caption) claim = { kind: value.claim.kind, caption: value.claim.caption.slice(0, 200) };
  const recent: MomentRecent[] = [];
  for (const item of Array.isArray(value.recent) ? value.recent : []) {
    if (!isRecord(item) || typeof item.id !== 'string' || !MOMENT_ID.test(item.id) || typeof item.game !== 'string' || typeof item.title !== 'string') continue;
    if (!(MOMENT_STATUSES as readonly unknown[]).includes(item.status)) continue;
    const at = timeOf(item.at);
    if (!Number.isFinite(at)) continue;
    recent.push({ id: item.id, game: item.game, title: item.title.slice(0, 80), status: item.status as MomentStatus, reason: typeof item.reason === 'string' ? item.reason : null, at, ...parseRefusalDetail(item) });
  }
  return { today, limit, claim, recent };
}

/** The upload's form: the two pieces and the fields `apps/api/src/moments.ts` reads (nothing else: it refuses a stranger). */
export function momentForm(upload: MomentUpload): FormData {
  const form = new FormData();
  form.set('game', upload.game);
  form.set('score', String(upload.score));
  form.set('kind', upload.kind);
  form.set('clipMs', String(Math.round(upload.clipMs)));
  form.set('clip', upload.clip, upload.clip.type.includes('mp4') ? 'clip.mp4' : 'clip.webm');
  if (upload.face) {
    form.set('face', upload.face.blob, upload.face.blob.type.includes('mp4') ? 'face.mp4' : 'face.webm');
    form.set('faceMs', String(Math.round(upload.face.ms)));
    form.set('corner', upload.face.corner);
    form.set('mirror', upload.face.mirror ? 'yes' : 'no');
    form.set('consent', 'yes');
  }
  return form;
}

export type MomentRpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;
export type MomentFetch = (input: string, init: RequestInit) => Promise<Response>;

export interface MomentsSourceOptions {
  rpc: MomentRpc;
  /** The session's access token, or null (a guest's device: no upload). */
  token: () => Promise<string | null>;
  fetchImpl?: MomentFetch;
}

/** The calls over an RPC and the web origin's functions; a failure is null (or `{ok: false}`), never a throw. */
export function momentsSourceOf({ rpc, token, fetchImpl = (input, init) => fetch(input, init) }: MomentsSourceOptions): MomentsSource {
  const call = async <T>(fn: string, args: Record<string, unknown>, parse: (value: unknown) => T | null): Promise<T | null> => {
    try {
      return parse(await rpc(fn, args));
    } catch {
      return null;
    }
  };
  return {
    status: (game, score) => call(MY_MOMENT_STATUS_RPC, game !== undefined && score !== undefined ? { p_game: game, p_score: score } : {}, parseMomentStatus),
    player: (handle) => call(PLAYER_MOMENTS_RPC, { p_handle: handle }, parseMoments),
    like: (id, on) =>
      call(on ? LIKE_MOMENT_RPC : UNLIKE_MOMENT_RPC, { p_id: id }, (value) => (isRecord(value) && typeof value.liked === 'boolean' ? { liked: value.liked, likes: countOrNull(value.likes) } : null)),
    share: (id) => call(SHARE_MOMENT_RPC, { p_id: id }, (value) => (isRecord(value) ? { shares: countOrNull(value.shares) } : null)),
    async post(upload) {
      const bearer = await token().catch(() => null);
      if (!bearer) return { ok: false, error: 'session' };
      try {
        const response = await fetchImpl(MOMENTS_PATH, { method: 'POST', headers: { authorization: `Bearer ${bearer}` }, body: momentForm(upload), ...timeoutSignal(MOMENT_POST_TIMEOUT_MS) });
        const body = (await response.json().catch(() => null)) as unknown;
        if (response.ok && isRecord(body) && isRecord(body.moment) && typeof body.moment.id === 'string' && MOMENT_ID.test(body.moment.id)) {
          const status = (MOMENT_STATUSES as readonly unknown[]).includes(body.moment.status) ? (body.moment.status as MomentStatus) : 'queued';
          return { ok: true, id: body.moment.id, status, caption: typeof body.moment.caption === 'string' ? body.moment.caption : '' };
        }
        return { ok: false, error: isRecord(body) && typeof body.error === 'string' ? body.error : 'unavailable' };
      } catch {
        return { ok: false, error: 'unavailable' };
      }
    },
    async remove(id) {
      if (!MOMENT_ID.test(id)) return false;
      const bearer = await token().catch(() => null);
      if (!bearer) return false;
      try {
        const response = await fetchImpl(momentPath(id), { method: 'DELETE', headers: { authorization: `Bearer ${bearer}` }, ...timeoutSignal(MOMENT_DELETE_TIMEOUT_MS) });
        // Not there any more: a try before this one did delete it, and its answer was lost.
        return response.ok || response.status === 404;
      } catch {
        return false;
      }
    },
  };
}

/** What the composer says when the upload was refused (the function's codes, `MOMENT_UPLOAD_ERRORS`). */
export function postProblemText(error: string): string {
  switch (error) {
    case 'limit':
      return t('You have shared 3 moments today. Try again tomorrow.');
    case 'claim':
      return t('This run is no longer your best. Play again!');
    case 'posted':
      return t('You already shared this run.');
    case 'age':
      return t('Faces and voices are for players 16 and over.');
    case 'too-big':
    case 'media-type':
    case 'media-missing':
    case 'media-length':
      return t('This clip could not be sent. Try another run.');
    case 'session':
    case 'not-allowed':
      return t('Sign in again to share your run.');
    default:
      return t('This could not be sent right now. Try again.');
  }
}

declare global {
  interface Window {
    /** Dev builds only: the end-to-end specs' stand-in for the moments' server calls (part 6). */
    __sapMoments?: MomentsSource;
  }
}

/** The app's source: the cloud's, else the dev stand-in (dev builds), else null (no moments: no offer, no tab). */
export function appMoments(): MomentsSource | null {
  const cloud = appCloud();
  if (cloud) {
    return momentsSourceOf({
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
  if (import.meta.env.DEV && window.__sapMoments) return window.__sapMoments;
  return null;
}
