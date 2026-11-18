import {
  createChallenge,
  decodeChallenge,
  encodeChallenge,
  isChallengeTarget,
  type Challenge,
  type ChallengeOutcome,
  type ChallengeProblem,
  type EventDataMap,
} from '@sap/shared';
import { isThirdParty, type CatalogEntry } from '../catalog/catalog';
import type { Tracker } from '../events/track';
import { GAME_PARAM } from '../feed/session';
import type { ChallengesStore } from './challenges';
import { ARRIVAL_PARAM, CHALLENGE_ARRIVAL, shareLink, shareNoteFor, type ShareEnv, type ShareNote, type ShareOutcome, type ShareResult } from './share';

/**
 * Friend challenges (step 31) in the web app: the link, its text, reading it on arrival, and the words
 * the card and the profile say. The token itself is `@sap/shared` `challenge.ts` (versioned, readable,
 * tamper-evident against casual edits only: `docs/challenges.md`).
 *
 * The link is `/?g=<game>&c=<token>&s=challenge` on the feed's origin: `g` opens that game first and
 * skips the welcome (any game link does), `c` carries the challenge, `s` says how the visit came
 * (`app-open.from: 'challenge'`). The app reads `c` and `s` once and drops both from the address bar.
 * A token that does not read (malformed, edited, another game's, a version this build does not know)
 * is ignored without a word: the game opens with no target, and `challenge {act: 'invalid'}` is logged.
 *
 * Only games that keep score offer a challenge: every engine game, and a third-party build once it has
 * reported a live score (`sap:score`) on this device (the history's `scored`); a build that only ever
 * sends the bridge's required `sap:over {score}` never offers one.
 */
export const CHALLENGE_PARAM = 'c';
/** Dev and design-lint builds only: `?g=<id>&c=seed` stands for a valid challenge of `SEED_TARGET` on that game. */
export const CHALLENGE_SEED = 'seed';
export const SEED_TARGET = 1240;
export const CHALLENGE_A_FRIEND = 'Challenge a friend';
export const CHALLENGE_BACK = 'Challenge back';
/** The profile's short label on a personal best (its accessible name says the rest). */
export const CHALLENGE_SHORT = 'Challenge';

const SCORE_FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/** A score as the challenge texts write it: 1,240. */
export const formatScore = (score: number): string => SCORE_FORMAT.format(score);

/** The card's target sticker: "Beat 1,240". */
export const targetLabel = (target: number): string => `Beat ${formatScore(target)}`;

/** The share sheet's line, in the app's voice: "Beat my 1,240 on Dune Dash". */
export const challengeText = (target: number, title: string): string => `Beat my ${formatScore(target)} on ${title}`;

/** The result sticker's line after a run against a friend's challenge. */
export function outcomeLine(outcome: ChallengeOutcome, target: number): string {
  const theirs = `your friend’s ${formatScore(target)}`;
  if (outcome === 'beat') return `You beat ${theirs}.`;
  if (outcome === 'tied') return `You tied ${theirs}.`;
  return `Not this time: ${theirs} still stands.`;
}

/** The accessible name of the profile's Challenge on a best. */
export const challengeBestLabel = (title: string, best: number): string => `${CHALLENGE_A_FRIEND} to beat your ${formatScore(best)} on ${title}`;

/** The link that carries `challenge` (absolute, on the feed's own origin). */
export function challengeUrl(challenge: Challenge, origin: string = window.location.origin): string {
  const url = new URL('/', origin);
  url.searchParams.set(GAME_PARAM, challenge.game);
  url.searchParams.set(CHALLENGE_PARAM, encodeChallenge(challenge));
  url.searchParams.set(ARRIVAL_PARAM, CHALLENGE_ARRIVAL);
  return url.toString();
}

/** What a page's address says about a challenge: none, one that reads, or one to ignore. */
export type ChallengeArrival = { status: 'none' } | { status: 'valid'; challenge: Challenge } | { status: 'invalid'; problem: ChallengeProblem };

/**
 * Reads `c` against the link's own game (`g`). `seed` (in dev and design-lint builds only, `seedAllowed`)
 * stands for a valid challenge of `SEED_TARGET` on `g`, made with the real codec.
 */
export function readChallengeLink(search: string, options: { seedAllowed?: boolean; now?: number } = {}): ChallengeArrival {
  const query = new URLSearchParams(search);
  const token = query.get(CHALLENGE_PARAM);
  if (token === null) return { status: 'none' };
  const game = query.get(GAME_PARAM);
  if (options.seedAllowed && token === CHALLENGE_SEED && game) {
    try {
      return { status: 'valid', challenge: createChallenge({ game, target: SEED_TARGET, now: options.now }) };
    } catch {
      return { status: 'invalid', problem: 'malformed' };
    }
  }
  const check = decodeChallenge(token, game ?? '');
  return check.ok ? { status: 'valid', challenge: check.challenge } : { status: 'invalid', problem: check.problem };
}

const arrivals = new WeakSet<Tracker>();

/**
 * The app open's challenge (once per tracker: React's development double effects log nothing twice).
 * A sound one is kept among the received challenges and, when this device had not seen it, logged as
 * `challenge {act: 'opened', target}` with its game; one that does not read is logged as
 * `challenge {act: 'invalid'}`, app-level (its game cannot be trusted either).
 */
export function trackChallengeArrival(events: Tracker, arrival: ChallengeArrival, challenges: ChallengesStore): void {
  if (arrival.status === 'none' || arrivals.has(events)) return;
  arrivals.add(events);
  if (arrival.status === 'invalid') {
    events.track('challenge', { act: 'invalid' });
    return;
  }
  const { challenge } = arrival;
  if (challenges.addReceived(challenge)?.fresh) events.track('challenge', { act: 'opened', target: challenge.target }, { game: challenge.game });
}

/** Whether a game keeps score, so a challenge on it means something: engine games always; a build once it sent `sap:score`. */
export const keepsScore = (entry: Pick<CatalogEntry, 'source'>, scored: boolean): boolean => !isThirdParty(entry) || scored;

/** Whether a finished run (or a best) on `entry` can be a challenge. */
export const canChallenge = (entry: Pick<CatalogEntry, 'source'>, score: number | undefined, scored: boolean): score is number => isChallengeTarget(score) && keepsScore(entry, scored);

/**
 * Makes a challenge to beat `target` on `game` and hands its link on through Share's route (the sheet,
 * else a copy). Straight from the tap: the token is made synchronously, nothing is awaited before the sheet.
 */
export function shareChallenge(game: Pick<CatalogEntry, 'id' | 'title'>, target: number, env: ShareEnv, origin?: string): { challenge: Challenge; result: Promise<ShareResult> } {
  const challenge = createChallenge({ game: game.id, target });
  const url = challengeUrl(challenge, origin);
  return { challenge, result: shareLink({ title: game.title, text: challengeText(target, game.title), url }, env) };
}

/**
 * The whole send, for the card's result sticker and the profile's bests: the link handed on (straight
 * from the tap), `challenge {act: 'sent'}` tracked as Share tracks `share`, the challenge kept among the
 * device's sent ones unless the sheet was dismissed, and the note to show (Link copied, or the link to
 * copy by hand). Resolves with the share's outcome.
 */
export function sendChallenge(
  game: Pick<CatalogEntry, 'id' | 'title' | 'template'>,
  target: number,
  deps: { env: ShareEnv; events: Tracker; challenges: ChallengesStore; onNote: (note: ShareNote) => void; origin?: string },
): Promise<ShareOutcome> {
  const { challenge, result } = shareChallenge(game, target, deps.env, deps.origin);
  return result.then(({ outcome, url }) => {
    const data = challengeSentData(outcome, target);
    if (data) deps.events.track('challenge', data, { game: game.id, template: game.template });
    if (outcome !== 'cancelled') deps.challenges.addSent(challenge);
    const note = shareNoteFor(outcome, url);
    if (note) deps.onNote(note);
    return outcome;
  });
}

/** The `challenge` event of a send; null when nothing was handed on (a copy that failed everywhere: the link is shown). */
export function challengeSentData(outcome: ShareOutcome, target: number): EventDataMap['challenge'] | null {
  switch (outcome) {
    case 'shared':
      return { act: 'sent', target, via: 'native' };
    case 'cancelled':
      return { act: 'sent', target, via: 'native', cancelled: true };
    case 'copied':
      return { act: 'sent', target, via: 'link' };
    default:
      return null;
  }
}
