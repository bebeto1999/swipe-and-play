/**
 * Remix, rethought (the owner, 2026-12-16): a player puts THEMSELVES in a game they played, the way people remix on
 * TikTok or Instagram. A remix opens the game paused ("tap anything to change it") and adds the player's face (on the
 * hero, or on anything they tap), up to three short sounds in their own voice, their words (the game's name and a line
 * shown when a run ends) and a look (a colour filter over the game). It is published like any game (the automated
 * review), as a NEW game that always credits the ORIGINAL game's creator: a remix of a remix credits the original too,
 * never the remixer in between. Every game made in the Studio can be remixed (the 81 house games too), with no switch.
 *
 * The remix itself is a copy of the original's project (packages/mminer/src/remix/remix.ts) that carries `remix` (what
 * was made from what, and the player's additions). Its build's listing (swipeandplay.json) carries `RemixListing`; the
 * review checks it (tools/review) and writes it to the game's row (games.remix_of, remix_root, remix).
 *
 * Plain TS (its one import, the house's handle and name): the studio, the engine's export, the review job, the web app and
 * the tests share it.
 */

import { t as tr, tn } from './i18n';
import { HOUSE_HANDLE, HOUSE_NAME } from './creators';

/** The three sounds a player can say. Jump replaces the game's own jump sound; the feed plays start and end itself. */
export const VOICE_SLOTS = ['jump', 'start', 'end'] as const;
export type VoiceSlot = (typeof VOICE_SLOTS)[number];
/** Each sound is at most this long (the owner's canvas: "Up to 3 sounds, 2 seconds each"). */
export const VOICE_MAX_MS = 2000;
/** A recorded sound in a build is at most this many bytes (2 s of mono 16-bit PCM at 16 kHz is 64 KB). */
export const VOICE_MAX_BYTES = 200 * 1024;
/** The face picture: a circle, this many pixels square, at most this many bytes. */
export const FACE_SIDE = 256;
export const FACE_MAX_BYTES = 160 * 1024;
/** The line a remix shows when a run ends ("Beat me if you can!"). */
export const REMIX_LINE_MAX = 60;

/**
 * The looks: a colour filter the feed lays over the whole game (a CSS filter on its frame, so it works on every game
 * the same way and never changes the game itself). `none` is the game as made.
 */
export const REMIX_LOOKS = [
  { id: 'none', label: tr('As made'), filter: '' },
  { id: 'sunset', label: tr('Sunset'), filter: 'sepia(0.35) saturate(1.6) hue-rotate(-14deg) brightness(1.04)' },
  { id: 'night', label: tr('Night'), filter: 'sepia(0.45) hue-rotate(185deg) saturate(1.3) brightness(0.78) contrast(1.12)' },
  { id: 'candy', label: tr('Candy'), filter: 'saturate(1.9) hue-rotate(-28deg) brightness(1.06)' },
  { id: 'retro', label: tr('Retro'), filter: 'sepia(0.7) contrast(1.08) brightness(0.98)' },
  { id: 'mono', label: tr('Mono'), filter: 'grayscale(1) contrast(1.12)' },
] as const;
export type RemixLook = (typeof REMIX_LOOKS)[number]['id'];
export const isRemixLook = (v: unknown): v is RemixLook => typeof v === 'string' && REMIX_LOOKS.some((l) => l.id === v);
/** The CSS filter for a look ('' for none or an unknown one). */
export const remixLookFilter = (look: unknown): string => REMIX_LOOKS.find((l) => l.id === look)?.filter ?? '';

/** A face is a photo (16 and over, the front camera) or one of the drawn faces (everyone). */
export const DRAWN_FACES = ['fox', 'cat', 'robot', 'alien', 'bear', 'lion'] as const;
export type DrawnFace = (typeof DRAWN_FACES)[number];
export type FaceKind = 'photo' | 'drawn';

/** What a remix's build says about itself (its swipeandplay.json `remix`), paths relative to the build. */
export interface RemixListing {
  /** The game it was made from: a Studio game (u-…) or a house game's id. */
  of: string;
  line?: string;
  look?: RemixLook;
  /** The face picture in the build (assets/<id>.<ext>) and whether it is a photo or a drawn face. */
  face?: string;
  faceKind?: FaceKind;
  /** The recorded sounds in the build, by slot. */
  sounds?: Partial<Record<VoiceSlot, string>>;
}

const GAME_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const BUILD_FILE = /^assets\/[A-Za-z0-9_.-]{1,80}\.(png|webp|jpe?g|wav|webm|ogg|mp3|m4a)$/;

/** The listing's `remix`, checked (null: none, or not a remix the feed takes). Lines are trimmed; empty ones are dropped. */
export function parseRemixListing(v: unknown): RemixListing | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  if (typeof r.of !== 'string' || !GAME_ID.test(r.of)) return null;
  const out: RemixListing = { of: r.of };
  if (typeof r.line === 'string' && r.line.trim()) out.line = r.line.trim().slice(0, REMIX_LINE_MAX);
  if (isRemixLook(r.look) && r.look !== 'none') out.look = r.look;
  if (typeof r.face === 'string' && BUILD_FILE.test(r.face)) {
    out.face = r.face;
    out.faceKind = r.faceKind === 'drawn' ? 'drawn' : 'photo';
  }
  if (r.sounds && typeof r.sounds === 'object') {
    const sounds: Partial<Record<VoiceSlot, string>> = {};
    for (const slot of VOICE_SLOTS) {
      const path = (r.sounds as Record<string, unknown>)[slot];
      if (typeof path === 'string' && BUILD_FILE.test(path)) sounds[slot] = path;
    }
    if (Object.keys(sounds).length) out.sounds = sounds;
  }
  return out;
}

/** What of the player a remix carries. A remix with none of it is refused (the owner: "Change something"). */
export function remixHasYou(r: Pick<RemixListing, 'face' | 'sounds' | 'line'>): boolean {
  return !!r.face || !!r.line || Object.values(r.sounds ?? {}).some(Boolean);
}

/** The voice sounds a remix carries (0 to 3). */
export const remixVoiceCount = (r: Pick<RemixListing, 'sounds'> | null | undefined): number => Object.values(r?.sounds ?? {}).filter(Boolean).length;

/** The default name of a remix: "<Title> with @handle", at most 60 characters (the listing's limit). */
export function remixTitle(original: string, handle: string | null | undefined): string {
  const who = handle ? ` with @${handle}` : ' remix';
  const room = 60 - who.length;
  const t = original.trim() || tr('Game');
  return `${t.length > room ? `${t.slice(0, Math.max(1, room - 1)).trimEnd()}…` : t}${who}`;
}

/**
 * A remix's name may end with " with @<the remixer's own handle>" (the only @name a game's title may carry): the review
 * screens the name without it, and finish_review checks the handle is the uploader's own.
 */
export const REMIX_TITLE_HANDLE = / with @([a-z0-9_]{3,20})$/;
export const remixTitleBase = (title: string): string => title.replace(REMIX_TITLE_HANDLE, '');

/** The credit on a remix: always the ORIGINAL game and its creator, or calm words when the original is gone. */
export interface RemixCredit {
  /** The original game, when it is still in the feed. */
  root: { id: string; title: string; handle: string | null; creator: string } | null;
}
export const REMIX_GONE = tr('Remix of a game no longer on Swipe And Play');
export function remixCreditWords(c: RemixCredit): string {
  if (!c.root) return REMIX_GONE;
  // The house's games are credited by its name, as everywhere else ("Made by Swipe And Play").
  const by = c.root.handle === HOUSE_HANDLE ? HOUSE_NAME : c.root.handle ? `@${c.root.handle}` : c.root.creator;
  return tr`Remix of ${c.root.title} by ${by}`;
}

/** The game row's `remix` (jsonb), as the review writes it: the listing's additions with their build paths. */
export interface RemixRow {
  line?: string;
  look?: RemixLook;
  face?: string;
  faceKind?: FaceKind;
  sounds?: Partial<Record<VoiceSlot, string>>;
}
export function parseRemixRow(v: unknown): RemixRow | null {
  if (!v || typeof v !== 'object') return null;
  const r = parseRemixListing({ ...(v as object), of: 'x' });
  if (!r) return null;
  const { of: _of, ...row } = r;
  return row;
}

/** Words the studio and the app share. */
export const REMIX_WORDS = {
  button: tr('Remix'),
  endButton: tr('Remix this game'),
  endLine: (handle: string | null) => (handle ? tr`Put your face and your voice in it. @${handle} stays credited.` : tr('Put your face and your voice in it.')),
  tip: (handle: string | null) => (handle ? tr`Put your face and your voice in this game. @${handle} gets the credit.` : tr('Put your face and your voice in this game.')),
  count: (n: number) => tn(n, '1 remix', '{n} remixes'),
  wallTitle: (n: number, title: string) => tn(n, '1 person put themselves in {0}', '{n} people put themselves in {0}').replace('{0}', title),
  wallEmpty: (title: string) => tr`Nobody has put themselves in ${title} yet. Be the first.`,
  putYourself: tr('Put yourself in it'),
  voiceBy: (handle: string) => tr`Voice: @${handle}`,
  activity: (title: string) => tr`remixed your game ${title}.`,
  createTitle: tr('Remix a game you liked'),
  createLine: tr('Put your face, your voice and your words in a game you enjoyed. Its maker stays credited.'),
  signIn: tr('Sign in to remix games'),
} as const;
