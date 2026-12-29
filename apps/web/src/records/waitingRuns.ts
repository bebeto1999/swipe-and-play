import { BEST_RUN_WINDOW_MAX_MINUTES, takesRecord, takesWeek, type GameRecord, type RecordClaimAnswer } from '@sap/shared';
import { safeLocalStorage, who as currentWho, type KeyValueStore } from '../identity/guest';
import { appRecords, rememberRecord, type RecordSource } from './source';

/**
 * Runs that beat a best and that the server has not answered for yet (2026-12-28). Before, a run whose claim did not get
 * through was gone for good, and so was a guest's run over the best, although its result says "Sign in on your profile to
 * hold the best score."
 *
 * - An account's run is kept on the device BEFORE its claim leaves, so a page closed meanwhile sends it at its next start. It
 *   goes once the server answered, whatever the answer; a claim that failed goes again when the internet is back, when a run
 *   starts, when another card's best is read, and at the next start (`identity/account.ts` `resume`).
 * - A guest's is kept under the guest id. When Google is linked to that guest, the user on the server stays the same (its
 *   `play-start` is there), so the account takes the run and claims it. Signed in to an account made on another device, the
 *   server knows no run of that account: it is dropped.
 * - One run per game, the better one (it takes whatever the other would), for as long as the server can look back for a run
 *   (`BEST_RUN_WINDOW_MAX_MINUTES`).
 *
 * Kept here, a run is only a reminder to ask. It goes through the same `claim_best` as any other, with every one of its
 * checks (an account, a `play-start` of the game the server received in time, no wild jump, the claims of the day), so what
 * someone writes in this storage by hand gets them nothing they could not ask the server for anyway.
 */
export const WAITING_RUNS_KEY_PREFIX = 'sap:waiting-runs:';
export const waitingRunsKey = (owner: string): string => `${WAITING_RUNS_KEY_PREFIX}${owner}`;
export const WAITING_RUNS_VERSION = 1;
/** Games with a run waiting: far more than anyone plays in the time a run is kept. */
export const WAITING_RUNS_MAX = 20;
export const WAITING_RUN_MS = BEST_RUN_WINDOW_MAX_MINUTES * 60_000;

export interface WaitingRun {
  game: string;
  score: number;
  /** Time played, pauses excluded, as the app measured it. */
  seconds: number;
  /** When the run ended (epoch ms). */
  at: number;
}

/** Told when a run that waited got its answer: the run, the answer, and the game's best as it now stands (null: none known). */
export type WaitingRunListener = (run: WaitingRun, answer: RecordClaimAnswer, best: GameRecord | null) => void;

export interface WaitingRunsOptions {
  /** Where the runs are kept: the page's `localStorage` when omitted, null for memory only. */
  storage?: (KeyValueStore & Partial<Pick<Storage, 'removeItem'>>) | null;
  /** Whose runs these are: the current identity's id (`who()`: the guest id, the account id once signed in). */
  owner?: () => string;
  now?: () => number;
}

export interface WaitingRuns {
  /** Keeps a run for later (a guest's, or one whose game's best is not known yet). */
  keep(run: WaitingRun): void;
  /** Claims a run now, kept until the server answered; rejects when it waits for another try. */
  claim(source: RecordSource, run: WaitingRun): Promise<RecordClaimAnswer>;
  /** Asks again for every run that waits, an account's only; true when none is left. Never rejects. */
  send(source: RecordSource): Promise<boolean>;
  /** After a sign-in that linked: the guest's runs are the account's. */
  adopt(formerOwner: string): void;
  /** Forgets an owner's runs. */
  drop(owner: string): void;
  list(): WaitingRun[];
  subscribe(listener: WaitingRunListener): () => void;
}

const GAME_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function readRun(value: unknown): WaitingRun | null {
  if (!value || typeof value !== 'object') return null;
  const { game, score, seconds, at } = value as Record<string, unknown>;
  return typeof game === 'string' && GAME_ID.test(game) && isNumber(score) && isNumber(seconds) && isNumber(at) ? { game, score, seconds, at } : null;
}

/** What the boards, as just read, already say of a run; null: it still takes something, so it is claimed. */
function settledBy(best: GameRecord | null, run: WaitingRun): RecordClaimAnswer | null {
  if (!best) return { ok: false, reason: 'gate' };
  if (takesRecord(best, run.score) || takesWeek(best.week, run.score)) return null;
  // The claim did arrive, only its answer was lost on the way: the run is on the board.
  if (best.mine && best.score === run.score) return { ok: true, record: best };
  if (best.week?.mine?.score === run.score) return { ok: true, record: null, week: best.week };
  return { ok: false, reason: 'not-better' };
}

export function createWaitingRuns(options: WaitingRunsOptions = {}): WaitingRuns {
  const storage: WaitingRunsOptions['storage'] = options.storage === undefined ? safeLocalStorage() : options.storage;
  const owner = options.owner ?? currentWho;
  const now = options.now ?? (() => Date.now());
  // Where storage cannot be written, an owner's runs live here for the page's life.
  const memory = new Map<string, WaitingRun[]>();
  const listeners = new Set<WaitingRunListener>();
  /** The runs on their way right now (never sent twice at once). */
  const leaving = new Set<string>();
  let sending: { whose: string; done: Promise<boolean> } | null = null;

  const keyOf = (whose: string, run: WaitingRun) => `${whose}\n${run.game}\n${run.at}`;

  const read = (whose: string): WaitingRun[] => {
    let runs: unknown = memory.get(whose);
    if (!runs) {
      try {
        runs = (JSON.parse(storage?.getItem(waitingRunsKey(whose)) || 'null') as { runs?: unknown } | null)?.runs;
      } catch {
        // Unreadable: nothing waits.
      }
    }
    return (Array.isArray(runs) ? runs : []).flatMap((value) => readRun(value) ?? []).filter((run) => now() - run.at < WAITING_RUN_MS);
  };

  const write = (whose: string, runs: WaitingRun[]) => {
    memory.delete(whose);
    try {
      if (!storage) throw new Error('No storage');
      if (runs.length || typeof storage.removeItem !== 'function') storage.setItem(waitingRunsKey(whose), JSON.stringify({ v: WAITING_RUNS_VERSION, runs }));
      else storage.removeItem(waitingRunsKey(whose));
    } catch {
      if (runs.length) memory.set(whose, runs);
    }
  };

  const keepFor = (whose: string, run: WaitingRun) => {
    const runs = read(whose);
    const had = runs.find((other) => other.game === run.game);
    if (had && had.score >= run.score) return;
    write(whose, [...runs.filter((other) => other !== had), run].slice(-WAITING_RUNS_MAX));
  };

  const forget = (whose: string, run: WaitingRun) => {
    const runs = read(whose);
    const rest = runs.filter((other) => other.game !== run.game || other.at !== run.at);
    if (rest.length !== runs.length) write(whose, rest);
  };

  async function claimFor(whose: string, source: RecordSource, run: WaitingRun): Promise<RecordClaimAnswer> {
    const key = keyOf(whose, run);
    leaving.add(key);
    try {
      let answer = await source.claim(run.game, run.score, run.seconds);
      // Right after a sign-in the server may not have the account's profile yet: that is no answer about the run.
      if (!answer.ok && answer.reason === 'account') throw new Error('The server does not know the account yet');
      if (!answer.ok && answer.reason === 'not-better') {
        // Beaten by itself: an earlier try got through and nobody heard (the answer was lost, or another tab sent it).
        const settled = settledBy((await source.records([run.game])).get(run.game) ?? null, run);
        if (settled?.ok) answer = settled;
      }
      forget(whose, run);
      return answer;
    } finally {
      leaving.delete(key);
    }
  }

  async function sendAll(whose: string, source: RecordSource): Promise<boolean> {
    try {
      const runs = read(whose).filter((run) => !leaving.has(keyOf(whose, run)));
      if (runs.length && (await source.account())) {
        const bests = await source.records(runs.map((run) => run.game));
        for (const run of runs) {
          const best = bests.get(run.game) ?? null;
          const settled = settledBy(best, run);
          if (settled) forget(whose, run);
          const answer = settled ?? (await claimFor(whose, source, run));
          const next = answer.ok ? (answer.record ?? (best ? { ...best, week: answer.week } : null)) : best;
          if (next) rememberRecord(next);
          for (const listener of listeners) listener(run, answer, next);
        }
      }
    } catch {
      // Still out of reach: what is left waits for the next moment.
    }
    return read(whose).length === 0;
  }

  // One round at a time per owner (right after a sign-in the guest's may still be ending: the account's starts all the same).
  const send = (source: RecordSource): Promise<boolean> => {
    const whose = owner();
    if (sending?.whose === whose) return sending.done;
    const done = sendAll(whose, source).finally(() => {
      if (sending?.done === done) sending = null;
    });
    sending = { whose, done };
    return done;
  };

  return {
    keep: (run) => keepFor(owner(), run),
    async claim(source, run) {
      const whose = owner();
      keepFor(whose, run);
      const answer = await claimFor(whose, source, run);
      // This one got through, so the others can.
      if (read(whose).length) void send(source);
      return answer;
    },
    send,
    adopt(formerOwner) {
      const whose = owner();
      if (!formerOwner || formerOwner === whose) return;
      for (const run of read(formerOwner)) keepFor(whose, run);
      write(formerOwner, []);
    },
    drop: (whose) => write(whose, []),
    list: () => read(owner()),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

let app: WaitingRuns | null = null;

/** The app's waiting runs, made on first use; they go again whenever the internet is back, whatever the screen. */
export function appWaitingRuns(): WaitingRuns {
  if (app) return app;
  const runs = createWaitingRuns();
  app = runs;
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      const source = appRecords();
      if (source) void runs.send(source);
    });
  }
  return runs;
}

/** The app's, sent through the app's own record source (at a start, after a sign-in, before a sign-out); true when none is left. */
export function sendAppWaitingRuns(): Promise<boolean> {
  const source = appRecords();
  return source ? appWaitingRuns().send(source) : Promise.resolve(true);
}
