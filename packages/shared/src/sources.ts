/**
 * Where a game comes from (step 21, `eng3way` "Three ways a game enters the feed"). Plain TS (the
 * web bundle imports it; the zod schemas over these lists live in `@sap/templates` `entry.ts`).
 *
 * - `engine`: made in the built-in engine. Its game JSON names a template; the engine player page
 *   (`/play/?game=<json>` on the game origin) runs it, in a frame sandboxed with
 *   `allow-scripts allow-same-origin` (the player keeps the game origin, step 8).
 * - `submitted` (through the onboarding tool and SDK, step 40) and `licensed` (from a portal): a
 *   third-party HTML5 build, its own page on the game origin (`build`, a root-relative path). The
 *   feed frames that page with `allow-scripts` alone (an opaque origin: the bridge accepts `'null'`
 *   from that frame's own window only) and talks to it over the same bridge.
 *
 * The feed does not care which: the card, the grid, the order, the events and the bridge treat every
 * game alike. The one place a third-party game shows its source is the order key and the events'
 * `template`, both `THIRD_PARTY_TEMPLATE`: a build has no template of ours.
 */
export const GAME_SOURCES = ['engine', 'submitted', 'licensed'] as const;
export type GameSource = (typeof GAME_SOURCES)[number];

export const ENGINE_SOURCE = 'engine' satisfies GameSource;
export const THIRD_PARTY_SOURCES = ['submitted', 'licensed'] as const satisfies ReadonlyArray<GameSource>;
export type ThirdPartySource = (typeof THIRD_PARTY_SOURCES)[number];

/**
 * The template key of every third-party game: what the catalog index writes as its `template`, what
 * the feed order groups it by (`orderKey`) and what its events are stamped with. One key for all of
 * them while they are few (a new player meets one among the first cards, spread like a fourth
 * template); reserved: no engine template may take this id.
 */
export const THIRD_PARTY_TEMPLATE = 'html5';

export const isGameSource = (value: unknown): value is GameSource => typeof value === 'string' && (GAME_SOURCES as ReadonlyArray<string>).includes(value);

/** A submitted or licensed game (absent or `engine` is false). */
export const isThirdPartySource = (value: unknown): value is ThirdPartySource => typeof value === 'string' && (THIRD_PARTY_SOURCES as ReadonlyArray<string>).includes(value);

/** The engine player's page on the game origin: never a third-party build. */
export const ENGINE_PLAYER_PATH = '/play/';

/**
 * A third-party build's page: a root-relative path on the game origin (`/builds/<id>/`), so one
 * catalog serves every deployment (the game origin differs between dev and production) and a build
 * can never point the feed at another site. Not protocol-relative (`//host`), no backslash, no
 * control characters or spaces, not the engine player.
 */
export function isBuildPath(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 200) return false;
  if (!value.startsWith('/') || value.startsWith('//')) return false;
  if (/[\\\s\u0000-\u001f\u007f]/.test(value)) return false;
  const path = value.split(/[?#]/, 1)[0] ?? '';
  return path !== ENGINE_PLAYER_PATH.slice(0, -1) && !path.startsWith(ENGINE_PLAYER_PATH);
}

export const BUILD_PATH_RULE = 'a path on the game origin that starts with one "/" (for example /builds/my-game/), not the engine player';
