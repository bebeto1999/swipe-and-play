import { language, t } from '@sap/shared/i18n';
import { LINK_ARRIVAL_PARAM, linkAddress } from '@sap/shared/links';
import { APP_NAME, ARRIVAL_SOURCES, type ArrivalSource, type EventDataMap } from '@sap/shared';

/**
 * Share (step 29): the card's rail hands the game on as a deep link, `/?g=<id>&s=share`. The link
 * opens that game first in the feed and skips the welcome (a game link always does); `s=share` says
 * the visit came from a share, so the receiving app open logs `app-open` with `from: 'share'` (and then
 * drops the parameter from the address bar, so a reload or a copy of the bar does not count twice).
 * 2026-12-29: a link made by an app in French also says `l=fr` (`@sap/shared` `links.ts`): the language of the preview a
 * chat shows of it (the server's `linkPage.ts`), never of the app that opens it.
 *
 * The route: the system share sheet (`navigator.share`, the Web Share API: phones, and desktop
 * browsers that have it) with the game's title and the link; where there is none, or it refuses the
 * data, the link is copied (the Clipboard API, else a selected field and `execCommand('copy')`: plain
 * http on the LAN has no Clipboard API) and the card says so politely. A dismissed share sheet is
 * `cancelled`: nothing is copied behind the player's back. Nothing is sent anywhere by the app itself.
 */
export const ARRIVAL_PARAM = LINK_ARRIVAL_PARAM;
export const SHARE_ARRIVAL: ArrivalSource = 'share';
/** Step 31: a friend's challenge link (`/?g=<id>&c=<token>&s=challenge`, `social/challengeLink.ts`). */
export const CHALLENGE_ARRIVAL: ArrivalSource = 'challenge';
export const LINK_COPIED = t('Link copied');
export const COPY_BY_HAND = t('Copy this link:');
/** How long the copied note stays on the card. */
export const SHARE_NOTE_MS = 2500;
/** How long the note stays when the player must copy the link by hand. */
export const SHARE_HAND_NOTE_MS = 8000;

/** The link that opens `gameId` first, marked as a share. Absolute, on the feed's own origin. */
export function shareUrl(gameId: string, origin: string = window.location.origin): string {
  return linkAddress({ kind: 'game', game: gameId }, origin, language());
}

/** How the page was reached, when its link says so (`?s=share`); undefined otherwise. */
export function arrivalOf(search: string): ArrivalSource | undefined {
  const value = new URLSearchParams(search).get(ARRIVAL_PARAM);
  return (ARRIVAL_SOURCES as readonly string[]).includes(value ?? '')
    ? (value as ArrivalSource)
    : undefined;
}

/** The browser's share and copy abilities (tests pass fakes). */
export interface ShareEnv {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  writeText?: (text: string) => Promise<void>;
  /** Copies with a selected field and `execCommand('copy')`; false when the browser refused. */
  copyByHand?: (text: string) => boolean;
}

/** Copies `text` through a hidden, selected field (the last resort); focus goes back where it was. */
export function copyWithSelection(text: string, doc: Document = document): boolean {
  const field = doc.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.setAttribute('aria-hidden', 'true');
  field.tabIndex = -1;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  field.style.pointerEvents = 'none';
  const before = doc.activeElement as HTMLElement | null;
  doc.body.append(field);
  try {
    field.focus({ preventScroll: true });
    field.select();
    return typeof doc.execCommand === 'function' && doc.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    before?.focus?.({ preventScroll: true });
  }
}

/** What this browser offers. */
export function browserShareEnv(win: Window = window): ShareEnv {
  const nav = win.navigator;
  return {
    share: typeof nav.share === 'function' ? (data) => nav.share(data) : undefined,
    canShare: typeof nav.canShare === 'function' ? (data) => nav.canShare(data) : undefined,
    writeText:
      typeof nav.clipboard?.writeText === 'function'
        ? (text) => nav.clipboard.writeText(text)
        : undefined,
    copyByHand: (text) => copyWithSelection(text, win.document),
  };
}

/** `shared` (the sheet took it), `cancelled` (the sheet was dismissed), `copied`, or `failed` (nothing could copy it: the link is shown to copy by hand). */
export type ShareOutcome = 'shared' | 'cancelled' | 'copied' | 'failed';
export interface ShareResult {
  outcome: ShareOutcome;
  url: string;
}

const errorName = (reason: unknown): unknown => (reason as { name?: unknown } | null)?.name;

/** What a share hands on: the sheet's title and line, and the link (the one thing a copy takes). */
export interface ShareLinkData {
  title: string;
  text: string;
  url: string;
}

/** Whether `shareLink` opens the share menu for `data` (2026-12-09: the Share sheet's row says "Share link"), else it copies ("Copy link"). */
export function offersShareMenu(env: ShareEnv, data: ShareLinkData): boolean {
  try {
    return env.share !== undefined && (env.canShare ? env.canShare(data) : true);
  } catch {
    return false;
  }
}

/**
 * Hands a link on (step 31: the route Share and the challenges share): the share sheet first, else a
 * copy of the link alone. Call it straight from the tap (nothing is awaited before the sheet opens).
 */
export async function shareLink(data: ShareLinkData, env: ShareEnv): Promise<ShareResult> {
  const { url } = data;
  const offered = offersShareMenu(env, data);
  if (offered && env.share) {
    try {
      await env.share(data);
      return { outcome: 'shared', url };
    } catch (reason) {
      // The player dismissed the sheet: that is their answer. Anything else (no target, the data
      // refused, a sheet already open) falls back to the copied link.
      if (errorName(reason) === 'AbortError') return { outcome: 'cancelled', url };
    }
  }
  if (env.writeText) {
    try {
      await env.writeText(url);
      return { outcome: 'copied', url };
    } catch {
      // Refused (no permission, the page not focused): the selected field below.
    }
  }
  try {
    if (env.copyByHand?.(url)) return { outcome: 'copied', url };
  } catch {
    // Nothing left that copies: the link is shown instead.
  }
  return { outcome: 'failed', url };
}

/**
 * Shares a game's link: the share sheet first, else a copy. Call it straight from the tap (the share
 * sheet needs the tap's user activation: nothing is awaited before it opens).
 */
export async function shareGame(
  game: { id: string; title: string },
  env: ShareEnv,
  origin?: string,
): Promise<ShareResult> {
  return shareLink(gameShareData(game, origin), env);
}

/** What sharing a game hands on: its title, "Play <title> on Swipe And Play" and its share link. */
export function gameShareData(game: { id: string; title: string }, origin?: string): ShareLinkData {
  return { title: game.title, text: t`Play ${game.title} on ${APP_NAME}`, url: shareUrl(game.id, origin) };
}

/** The note a share leaves on the card: Link copied, or the link to copy by hand; nothing for the sheet. */
export interface ShareNote {
  text: string;
  ms: number;
}

export function shareNoteFor(outcome: ShareOutcome, url: string): ShareNote | null {
  if (outcome === 'copied') return { text: LINK_COPIED, ms: SHARE_NOTE_MS };
  if (outcome === 'failed') return { text: `${COPY_BY_HAND} ${url}`, ms: SHARE_HAND_NOTE_MS };
  return null;
}

/** The `share` event for an outcome; null when nothing was handed on (a copy that failed). */
export function shareEventData(outcome: ShareOutcome): EventDataMap['share'] | null {
  switch (outcome) {
    case 'shared':
      return { via: 'native' };
    case 'cancelled':
      return { via: 'native', cancelled: true };
    case 'copied':
      return { via: 'link' };
    default:
      return null;
  }
}
