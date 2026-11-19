/**
 * How deep a history entry is above the app's home (v1.1 step 2, `soctabs`): the tab bar keeps the
 * browser's history shallow so the phone's back always ends on the home tab, never out of the app
 * from another tab. The home is depth 0 (the entry the app opened on, or the one it puts under a deep
 * link); another tab is ONE entry above it (depth 1: tabs replace each other there); what a tab opens
 * over itself (an opened game, Settings over the profile, Create's editor) is pushed above that with
 * `sapDepth` one more than the entry it came from. So a tab switch from anywhere is a known number of
 * steps back (`history.go`), then at most one push or replace.
 */
export const DEPTH_KEY = 'sapDepth';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The depth of a history state (`window.history.state`): 0 for the home, an entry without it, or anything unreadable. */
export function depthOf(state: unknown): number {
  const depth = isRecord(state) ? state[DEPTH_KEY] : undefined;
  return typeof depth === 'number' && Number.isInteger(depth) && depth > 0 ? depth : 0;
}

/** The state of an entry pushed over `state`: its keys, `extra`, and one more depth. */
export function deeperState(state: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...(isRecord(state) ? state : {}), ...extra, [DEPTH_KEY]: depthOf(state) + 1 };
}

/** A fresh state at `depth` (a tab's own entry: nothing of what was open over it). */
export const stateAt = (depth: number): Record<string, unknown> => (depth > 0 ? { [DEPTH_KEY]: depth } : {});
