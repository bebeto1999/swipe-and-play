/**
 * The input rule: the one list of gestures a game may use, the two it never may, and the rule in
 * words. One source of truth for the template schema (`@sap/templates`), the runtime and its
 * `rules.ts` surface (`@sap/engine`), the editor, the checker CLI and the developer docs.
 *
 * Why: the feed owns the vertical swipe in every state, so one swipe works everywhere (board rule
 * vswp7rl; handle mode for licensed games is decision eanykym, step 13).
 */
export const INPUT_KINDS = ['tap', 'hold', 'hdrag', 'tilt'] as const;
export type InputKind = (typeof INPUT_KINDS)[number];

/** Gestures no game may use: the feed's. Named so the checker and the editor can say which. */
export const FORBIDDEN_INPUTS = ['vswipe', 'vdrag'] as const;
export type ForbiddenInput = (typeof FORBIDDEN_INPUTS)[number];

/** Human names for every kind, for the editor, the checker and docs. */
export const INPUT_LABELS: Readonly<Record<InputKind | ForbiddenInput, string>> = {
  tap: 'tap',
  hold: 'hold',
  hdrag: 'horizontal drag',
  tilt: 'tilt',
  vswipe: 'vertical swipe',
  vdrag: 'vertical drag',
};

/** The rule in one paragraph, for creators (the editor) and for the checker's report. */
export const INPUT_RULE =
  'A game may use tap, hold, horizontal drag and tilt. It never uses a vertical swipe or a vertical drag: ' +
  'that gesture is the feed’s, in every state, so one swipe works everywhere and the rule stays simple to teach. ' +
  'The engine enforces it: a template cannot ask for vertical input, the runtime hands any vertical movement to the ' +
  'browser and tells the game nothing, and a submitted game is checked for vertical input before it goes live. ' +
  'A licensed game that cannot be changed is not rejected: the checker tags it as needing vertical input and the feed ' +
  'runs it in handle mode, with an edge handle to leave.';

export function isInputKind(value: unknown): value is InputKind {
  return typeof value === 'string' && (INPUT_KINDS as ReadonlyArray<string>).includes(value);
}

export function isForbiddenInput(value: unknown): value is ForbiddenInput {
  return typeof value === 'string' && (FORBIDDEN_INPUTS as ReadonlyArray<string>).includes(value);
}
