/**
 * The clip the recorder writes for a game that asks for one: the WebM `clip` every reader of step 12
 * knows; since step 22 the form names its MP4 twin and its still beside it. (Its own module since the merge,
 * 2026-12-08: `definitions.ts` and the written `mminer.ts` both read it, without an import cycle.)
 */
export const CLIP_FILE = 'preview.webm';
/** The clip's length: inside the board's 6 to 8 s, the window the recorder picks from a longer take. */
export const CLIP_SECONDS = 7;
/** Every catalog game's preview since step 22: a clip recorded from real play. */
export const CLIP_PREVIEW = { clip: CLIP_FILE, seconds: CLIP_SECONDS } as const;
