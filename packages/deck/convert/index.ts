import { getManifest, validateGame, type Game } from '@sap/templates';
import { validateDeck, validateDeckForPlay } from '../src/validate';
import type { Issue } from '../src/validation';
import type { Deck } from '../src/schema';
import type { ConvertInput, ConvertNote, Converted } from './common';
import { flick } from './flick';
import { quiz } from './quiz';
import { runner } from './runner';
import { story } from './story';
import { tapTiming } from './tapTiming';

/**
 * The converter (v2.0 step 13, `e2conv0`): every v1 game JSON (`@sap/templates` `GameSchema`) as a JSON v2 deck under
 * the SAME id, one function per template (`docs/engine-v2/README.md` "What step 13 built" has the table and every
 * choice). A separate entry, `@sap/deck/convert`: the one part of the deck package that reads `@sap/templates`; the deck
 * index never imports it. Pure and deterministic (the same game, the same deck), so the game origin converts a game as
 * it loads it (the v2 switch, `apps/games/src/runtimeSwitch.ts`) and nothing stored has to change.
 */

export type { ConvertNote } from './common';
export { RUNTIME, GROUND_TOP, LIBRARY_PACKS, lookOf } from './common';
export { v1Track, heroWeight, apexOf, type TrackPiece } from './runner';
export { v1Notes, windowWord, type V1Note } from './tapTiming';
export { v1Table, v1Rise, V2_RISE, type V1Table } from './flick';
export { dealQuiz, timerWord } from './quiz';

const CONVERTERS: Readonly<Record<string, (input: ConvertInput) => Converted>> = { runner, 'tap-timing': tapTiming, flick, quiz, story };
/** The v1 templates the converter carries across (every engine template: a third-party build is not a v1 game JSON). */
export const CONVERTED_TEMPLATES = Object.keys(CONVERTERS);

export type ConvertResult = { ok: true; deck: Deck; notes: ConvertNote[] } | { ok: false; issues: Issue[]; notes: ConvertNote[] };

/** Whether a game JSON is one the converter takes: an engine game of a v1 template (a deck, a build or anything else is not). */
export function isConvertible(json: unknown): json is Pick<Game, 'template'> {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return false;
  const g = json as Record<string, unknown>;
  return typeof g.template === 'string' && g.template in CONVERTERS && (g.source === undefined || g.source === 'engine') && g.v === undefined;
}

/**
 * A v1 game JSON as a deck: checked against its template (`validateGame`, which fills the manifest's defaults, as the
 * engine plays it), converted, and the deck checked by `validateDeck` (every rule, the fits of steps 11 and 12 and the
 * names; `{play: true}` checks with `validateDeckForPlay`'s rules alone, as the player loads a deck, so a name the list
 * gained later never stops a game). The notes say what did not carry across exactly.
 */
export function convertGame(json: unknown, options: { play?: boolean } = {}): ConvertResult {
  const template = typeof json === 'object' && json !== null ? (json as { template?: unknown }).template : undefined;
  const manifest = typeof template === 'string' ? getManifest(template) : undefined;
  const convert = typeof template === 'string' ? CONVERTERS[template] : undefined;
  if (!manifest || !convert) return { ok: false, issues: [{ path: 'template', message: `the converter has no template "${String(template)}"` }], notes: [] };
  const checked = validateGame(manifest, json);
  if (!checked.ok) return { ok: false, issues: checked.issues, notes: [] };
  const { deck, notes } = convert({ game: checked.value, manifest });
  const valid = options.play ? validateDeckForPlay(deck) : validateDeck(deck);
  return valid.ok ? { ok: true, deck: valid.deck, notes: dedupe(notes) } : { ok: false, issues: valid.issues, notes: dedupe(notes) };
}

function dedupe(notes: ConvertNote[]): ConvertNote[] {
  const seen = new Set<string>();
  return notes.filter((n) => (seen.has(n.text) ? false : (seen.add(n.text), true)));
}
