/**
 * The v2 switch (v2.0 step 13, `e2conv0`): whether the player page plays a v1 engine game on the v2 runtime, converted
 * as it loads (`@sap/deck/convert`: the same id, nothing stored changes). The retirement of the v1 player is THIS
 * switch, and it is OFF: a production build turns it on only when it is built with `VITE_SAP_V2_CONVERTED=1` (the
 * owner's decision, HANDOFF "Next"), so a deploy of any other step leaves every player on v1. In dev (the Vite server:
 * the e2e, the owner's look) a page asks for it with `?v2=1`; a production page ignores the query.
 *
 * Only the URL route converts (the feed, Discover, a challenge, a creator's live game). The inline route (Lite's live
 * preview and "Play it") stays on v1 until Lite writes decks (step 14 on): its callouts and seek speak the manifest's words.
 * A game the converter refuses plays on v1 (a warning), so the switch can never stop a game playing.
 */
export interface SwitchEnv {
  /** `import.meta.env.VITE_SAP_V2_CONVERTED`. */
  flag: string | undefined;
  /** `import.meta.env.DEV`. */
  dev: boolean;
  query: URLSearchParams;
}

export function convertedOn(env: SwitchEnv): boolean {
  if (env.flag === '1') return true;
  return env.dev && env.query.get('v2') === '1';
}

/** The page's own switch, read once. */
export function pageSwitch(query: URLSearchParams): boolean {
  return convertedOn({ flag: import.meta.env.VITE_SAP_V2_CONVERTED as string | undefined, dev: import.meta.env.DEV === true, query });
}
