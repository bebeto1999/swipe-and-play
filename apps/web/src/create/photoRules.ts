import type { SupabaseClient } from '@supabase/supabase-js';
import type { AccountView } from '../identity/account';
import type { AgeBand } from '../identity/age';

/**
 * Who may use their own pictures in a game, and what the photo tool says (step 36, `engphot`).
 *
 * The owner's default (docs/safety.md "Your own pictures", the owner can change it): only a signed-in
 * account whose profile says `age_band = 'adult'` (16 and over) gets "Use your own picture". A teen (13 to
 * 15) gets the library only (the board: creator accounts under 16 are limited to library assets and their
 * own drawings); a guest's age is unknown, so a guest is invited, in one plain line, to sign in; an account
 * whose band the device does not know yet gets the library until it does (the editor reads it again from
 * the server). Step 37: the picture is checked before it can be shared (`photoCheck.ts`); a picture the
 * check could not reach stays on the device, as in step 36.
 */
export type PhotoAccess = 'allowed' | 'guest' | 'teen' | 'unknown';

/** What the account's view allows (pure: the band comes from the server, through the device's copy). */
export function photoAccess(view: AccountView): PhotoAccess {
  if (view.kind !== 'account') return 'guest';
  if (view.band === 'adult') return 'allowed';
  return view.band === 'teen' ? 'teen' : 'unknown';
}

/** The editor's words (the locked voice: plain, short, sentence case). */
export const PHOTO_COPY = {
  use: 'Use your own picture',
  signIn: 'Sign in on your profile to use your own pictures.',
  yours: 'Your picture',
  title: 'Your own picture',
  line: (slot: string) => `For “${slot}”. It’s checked before anyone else can see it.`,
  take: 'Take a photo',
  pick: 'Pick a picture',
  another: 'Choose another',
  frame: 'Drag to place it, pinch or slide to zoom.',
  zoom: 'Zoom',
  move: 'Move',
  erase: 'Erase',
  eraseHint: 'Tap a colour in the picture to remove it.',
  removeBackground: 'Remove the background',
  undo: 'Undo',
  consentLead: 'Only use pictures that are yours to use.',
  consent: 'This is me, my pet or my stuff, or I have permission from the people in it.',
  checked: 'Use this picture sends it for a safety check. A picture that passes is kept online so your game can be shared.',
  place: 'Use this picture',
  /** Step 37: while the check runs. */
  checking: 'Checking the picture',
  /** Step 37: the check said no. One calm line, never the reason. */
  refused: 'This picture can’t be used in shared games. Try another, or use the library art.',
  cancel: 'Cancel',
  tickFirst: 'Tick the box first.',
  pickFirst: 'Take a photo or pick a picture first.',
  notPicture: 'That file isn’t a picture. Try a photo or a PNG, JPEG or WebP.',
  tooBig: 'That picture is too big to open here. Try a smaller one.',
  unreadable: 'That picture didn’t open. Try another one.',
  tooHeavy: 'That picture didn’t fit in 200 KB, even smaller. Try zooming in.',
  working: 'Opening the picture',
  held: 'A picture that wasn’t checked stays on this device, and so does this game. Add it again when you’re online to share the game.',
  missing: (slot: string) => `Your picture for “${slot}” is not on this device any more. Pick another.`,
} as const;

/** The consent gate before a picture is placed: the box must be ticked (nothing about it is stored). */
export function consentGate(state: { picture: boolean; consent: boolean }): { ok: true } | { ok: false; say: string } {
  if (!state.picture) return { ok: false, say: PHOTO_COPY.pickFirst };
  if (!state.consent) return { ok: false, say: PHOTO_COPY.tickFirst };
  return { ok: true };
}

/** The account's band as its profile on the server says, or null (no row, no band, refused). */
export async function readAccountBand(client: Pick<SupabaseClient, 'from'>, account: string): Promise<AgeBand | null> {
  const { data, error } = await client.from('profiles').select('age_band').eq('id', account).maybeSingle();
  if (error) throw new Error(error.message);
  const band = (data as { age_band?: unknown } | null)?.age_band;
  return band === 'teen' || band === 'adult' ? band : null;
}
