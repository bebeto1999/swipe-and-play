// The fix after v2.0 step 25: the host shows the result. In the feed card the result sticker says how a run ended, so the

import { t } from './i18n';
// game's own over paper ("Game over" or "You did it!", the score, step 21's progress news) would be a second verdict on the
// same screen, partly under the creator pill and the sticker. A game may hand the paper's words to the card instead, as
// `sap:event over-words` just before `sap:over`, and draw only its dim at game over.
// The merge's step 9 (2026-12-08): the old engine's player page, which learned it was the card's from `?host=card`
// (`HOST_PARAM`, `CARD_HOST`, `isCardHost`), is gone; a build page is framed as it is, so the card reads the event from any
// game that sends it.

/** The `sap:event` that carries the paper's words to the card (in a run of play, before `sap:over`). */
export const OVER_WORDS_EVENT = 'over-words';

/**
 * What a line of the paper's news is: a new best, the best that stands (`Your best: 42`, a daily game's `Today's best`), what
 * the run unlocked, the level the next run starts on (or every level done). The card keys its own lines by it.
 */
export const OVER_LINE_KINDS = ['new-best', 'best', 'unlock', 'level'] as const;
export type OverLineKind = (typeof OVER_LINE_KINDS)[number];

export interface OverLine {
  kind: OverLineKind;
  text: string;
  /** Said louder (the paper drew it in pink): a new best, an unlock. */
  loud: boolean;
}

export interface OverWords {
  /** The deck's (or the v1 template's) own verdict: the game was won (the paper's "You did it!"). */
  won: boolean;
  lines: OverLine[];
}

/** At most this many lines (the paper's own news is three at most); longer text is cut. */
export const OVER_LINES_MAX = 4;
export const OVER_LINE_MAX_CHARS = 120;

/**
 * The card's head for the deck's own win once the paper is gone (the fix after v2.0 step 27, the owner's answer to the fix
 * after 25's question): "You did it!" stays the record's (step 23's box: the result says it only when the record falls), so a
 * won game's head says the win in its own words, in plain ink (no pink, not the record's green); "Game over" stays for a lost
 * run.
 */
export const GAME_WON_TITLE = t('You finished it!');

/** The event's data, checked (it crosses the bridge from the game origin): null when it is not the shape. */
export function parseOverWords(data: unknown): OverWords | null {
  if (!data || typeof data !== 'object') return null;
  const { won, lines } = data as { won?: unknown; lines?: unknown };
  if (typeof won !== 'boolean' || !Array.isArray(lines)) return null;
  const out: OverLine[] = [];
  for (const line of lines.slice(0, OVER_LINES_MAX)) {
    if (!line || typeof line !== 'object') return null;
    const { kind, text, loud } = line as { kind?: unknown; text?: unknown; loud?: unknown };
    if (typeof kind !== 'string' || !(OVER_LINE_KINDS as readonly string[]).includes(kind)) return null;
    if (typeof text !== 'string' || !text.trim() || typeof loud !== 'boolean') return null;
    out.push({ kind: kind as OverLineKind, text: text.trim().slice(0, OVER_LINE_MAX_CHARS), loud });
  }
  return { won, lines: out };
}
