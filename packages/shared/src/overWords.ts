// The fix after v2.0 step 25: the host shows the result. In the feed card the result sticker says how a run ended, so the
// game's own over paper ("Game over" or "You did it!", the score, step 21's progress news) would be a second verdict on the
// same screen, partly under the creator pill and the sticker. A page opened BY THE CARD (`?host=card` on the player page)
// draws only its dim at game over and hands the paper's words to the card instead, as `sap:event over-words` just before
// `sap:over`. Every other host (Studio's world and Try it, Lite's preview, the clip recorder, the dev play page, an HTML5
// export) keeps its paper: it has no sticker. Plain TS: the main bundle, the game origin and both players share it.

/** The player page's query parameter that names its host, and the feed card's value. */
export const HOST_PARAM = 'host';
export const CARD_HOST = 'card';

/** True when the player page's query names the feed card as its host (`?host=card`). */
export function isCardHost(search: string | URLSearchParams): boolean {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  return params.get(HOST_PARAM) === CARD_HOST;
}

/** The `sap:event` that carries the paper's words to the card (sent only to a card host, in a run of play, before `sap:over`). */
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
 * The card's words for the deck's own win once the paper is gone: "You did it!" stays the record's (step 23's box: the result
 * says it only when the record falls), so a won game says so in a line under the score.
 */
export const GAME_WON_LINE = 'You finished the game!';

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
