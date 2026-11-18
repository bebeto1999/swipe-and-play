import { sha256 } from './sha256';

/**
 * Friend challenges (step 31): the token a challenge link carries, `/?g=<game>&c=<token>&s=challenge`.
 * One codec for the web app that writes and reads it and for the server that may check it later
 * (after step 23), hence here in `@sap/shared` (plain TS, no dependencies).
 *
 * The token, version `v1`, is readable on purpose (a parent or a teacher can see what a link carries):
 *
 *   v1.<game>.<target>.<id>.<issued>.<check>
 *
 * - `game`: the catalog id (it may itself contain dots: the fields are read from both ends);
 * - `target`: the score to beat, a whole number written in decimal (`-1e9` to `1e9`);
 * - `id`: a random challenge id, `CHALLENGE_ID_LENGTH` base64url characters (36 bits): it tells two
 *   challenges of the same score apart on a device, nothing more;
 * - `issued`: when it was made, whole seconds since 1970 in base 36;
 * - `check`: the first 6 bytes of SHA-256 over the fixed app salt and everything before it, in
 *   base64url (8 characters).
 *
 * Nothing about a person is in it: no name, no guest id, no device. What the check proves is little,
 * and it is named for what it is: TAMPER-EVIDENT AGAINST CASUAL EDITS ONLY. Someone who changes the
 * score (or the game, the id, the time) in a link by hand gets a link the app ignores. The salt ships in
 * the web bundle, so anyone who reads the code can mint a valid token for any score; it is not a
 * signature and proves nothing about who played what. `docs/challenges.md` says what that means and what
 * the server-side check (signed scores from the game origin, recorded runs) will add after step 23. A
 * new format gets a new version (`v2`): the reader refuses versions it does not know.
 */
export const CHALLENGE_TOKEN_VERSION = 'v1' as const;
/** The versions this code reads. Append only. */
export const CHALLENGE_TOKEN_VERSIONS = [CHALLENGE_TOKEN_VERSION] as const;
export type ChallengeTokenVersion = (typeof CHALLENGE_TOKEN_VERSIONS)[number];
/** The fixed app salt of the `v1` check. Public (it is in the bundle): it keeps casual edits out, nothing more. */
export const CHALLENGE_SALT = 'swipe-and-play:challenge:v1';
export const CHALLENGE_ID_LENGTH = 6;
export const CHALLENGE_CHECK_LENGTH = 8;
/** The largest target either way. */
export const CHALLENGE_TARGET_MAX = 1_000_000_000;
/** No token is longer (a 64-character game id, the largest numbers). */
export const CHALLENGE_TOKEN_MAX_LENGTH = 128;

/** What happened to a challenge, as the `challenge` event says (step 31). */
export const CHALLENGE_ACTS = ['sent', 'opened', 'beat', 'tied', 'missed', 'invalid'] as const;
export type ChallengeAct = (typeof CHALLENGE_ACTS)[number];
/** How a run did against a challenge's target. */
export const CHALLENGE_OUTCOMES = ['beat', 'tied', 'missed'] as const satisfies readonly ChallengeAct[];
export type ChallengeOutcome = (typeof CHALLENGE_OUTCOMES)[number];

/** A challenge: beat `target` on `game`. */
export interface Challenge {
  game: string;
  target: number;
  /** The random challenge id (`CHALLENGE_ID_LENGTH` base64url characters). */
  id: string;
  /** When it was made, epoch milliseconds (whole seconds: the token keeps seconds). */
  issuedAt: number;
}

/** Why a token was refused: not a token at all, a version this code does not read, a check that does not match (an edit), or a token for another game than the link's. */
export type ChallengeProblem = 'malformed' | 'version' | 'checksum' | 'game';
export type ChallengeCheck = { ok: true; challenge: Challenge } | { ok: false; problem: ChallengeProblem };

const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const GAME_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const TARGET = /^-?(0|[1-9][0-9]{0,9})$/;
const ID = /^[A-Za-z0-9_-]{6}$/;
const ISSUED = /^(0|[1-9a-z][0-9a-z]{0,7})$/;
const CHECK = /^[A-Za-z0-9_-]{8}$/;
const TOKEN = /^[A-Za-z0-9_.:-]+$/;
const VERSION_LIKE = /^v[0-9]+$/;

/** A score a challenge can carry: a whole number within `CHALLENGE_TARGET_MAX` either way. */
export const isChallengeTarget = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= CHALLENGE_TARGET_MAX;

/** Whether `value` can be a challenge's game id. */
export const isChallengeGame = (value: unknown): value is string => typeof value === 'string' && GAME_ID.test(value);

/** How `score` did against `target`: higher beats it, equal ties it, lower misses (a target of 0 is a target like any other). */
export function challengeOutcome(target: number, score: number): ChallengeOutcome {
  return score > target ? 'beat' : score === target ? 'tied' : 'missed';
}

function base64url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] as number;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += BASE64URL[a >> 2];
    out += BASE64URL[((a & 3) << 4) | ((b ?? 0) >> 4)];
    if (b !== undefined) out += BASE64URL[((b & 15) << 2) | ((c ?? 0) >> 6)];
    if (c !== undefined) out += BASE64URL[c & 63];
  }
  return out;
}

/** The `v1` check over a token's body (`v1.<game>.<target>.<id>.<issued>`). */
export function challengeCheck(body: string): string {
  return base64url(sha256(`${CHALLENGE_SALT}\n${body}`).subarray(0, 6));
}

/** A fresh random challenge id. `random` fills a byte array (the page's `crypto.getRandomValues` by default). */
export function randomChallengeId(random: (bytes: Uint8Array) => Uint8Array = (bytes) => globalThis.crypto.getRandomValues(bytes)): string {
  const bytes = random(new Uint8Array(CHALLENGE_ID_LENGTH));
  // 256 is a multiple of 64: every character is equally likely.
  return [...bytes].map((byte) => BASE64URL[byte & 63]).join('');
}

/** A new challenge to beat `target` on `game`, made now. Throws a RangeError for a game id or a score a token cannot carry. */
export function createChallenge(options: { game: string; target: number; now?: number; id?: string }): Challenge {
  const challenge: Challenge = { game: options.game, target: options.target, id: options.id ?? randomChallengeId(), issuedAt: Math.floor((options.now ?? Date.now()) / 1000) * 1000 };
  encodeChallenge(challenge); // the same checks
  return challenge;
}

/** The token for a challenge. Throws a RangeError when a field cannot be carried. */
export function encodeChallenge(challenge: Challenge): string {
  const { game, target, id, issuedAt } = challenge;
  if (!isChallengeGame(game)) throw new RangeError(`challenge: the game id ${JSON.stringify(game)} cannot be carried`);
  if (!isChallengeTarget(target)) throw new RangeError(`challenge: the target ${String(target)} is not a whole number within ${CHALLENGE_TARGET_MAX}`);
  if (!ID.test(id)) throw new RangeError(`challenge: the id must be ${CHALLENGE_ID_LENGTH} base64url characters`);
  const seconds = Math.floor(issuedAt / 1000);
  if (!Number.isFinite(issuedAt) || seconds < 0 || !ISSUED.test(seconds.toString(36))) throw new RangeError('challenge: the issue time is out of range');
  const body = `${CHALLENGE_TOKEN_VERSION}.${game}.${target === 0 ? 0 : target}.${id}.${seconds.toString(36)}`;
  return `${body}.${challengeCheck(body)}`;
}

/**
 * Reads a token. `game`, when given, is the link's own game (`g`): a token for another game is refused.
 * Never throws: anything that is not a well-formed `v1` token with a matching check is a problem, and
 * the app then ignores it silently (the game still opens, without a target).
 */
export function decodeChallenge(token: unknown, game?: string | null): ChallengeCheck {
  if (typeof token !== 'string' || token.length === 0 || token.length > CHALLENGE_TOKEN_MAX_LENGTH || !TOKEN.test(token)) return { ok: false, problem: 'malformed' };
  const parts = token.split('.');
  const version = parts[0] ?? '';
  if (version !== CHALLENGE_TOKEN_VERSION) return { ok: false, problem: VERSION_LIKE.test(version) ? 'version' : 'malformed' };
  if (parts.length < 6) return { ok: false, problem: 'malformed' };
  const [target, id, issued, check] = parts.slice(-4) as [string, string, string, string];
  const gameId = parts.slice(1, -4).join('.');
  if (!GAME_ID.test(gameId) || !TARGET.test(target) || target === '-0' || !ID.test(id) || !ISSUED.test(issued) || !CHECK.test(check)) return { ok: false, problem: 'malformed' };
  const score = Number(target);
  if (!isChallengeTarget(score)) return { ok: false, problem: 'malformed' };
  const body = parts.slice(0, -1).join('.');
  if (challengeCheck(body) !== check) return { ok: false, problem: 'checksum' };
  if (game !== undefined && game !== null && game !== gameId) return { ok: false, problem: 'game' };
  return { ok: true, challenge: { game: gameId, target: score, id, issuedAt: parseInt(issued, 36) * 1000 } };
}
