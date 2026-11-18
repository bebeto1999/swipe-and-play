import { VARIANT_ARMS, type SapEvent, type VariantArm, type VariantHow } from '@sap/shared';

/**
 * The swipe-versus-grid results (step 18): pure functions from a device's events to the numbers the
 * board's success metrics name (time to first play, games per session), plus the hold and quick-exit
 * shares, per arm; the small export each tester's phone hands the owner, and the merge of several.
 *
 * A session is one app open (the events' `session`, step 16). It counts when it has an arm (its
 * `variant` event, else the arm on its `app-open`) and reached the home (the feed or the grid:
 * `feed-order`, an `impression` or a `play-start`); one that stayed on the welcome or a dev route does
 * not. Per session:
 * - `firstPlayS`: seconds from the moment the home showed (the session's first `welcome-play` when the
 *   welcome was up, else `app-open`) to its first `play-start`; null without a play.
 * - `games`: distinct games with a `play-start`; `plays`: `play-start` events (Play and Play again).
 * - `held`: `hold-20s` events (runs that reached 20 s of play); `quick`: `play-exit` events with
 *   `swipeOutUnder5s` (left before the end under 5 s of play, not replayed: the strong no).
 * Nothing personal leaves the device in an export: no guest id, no times of day, no game ids; the
 * random session id is kept so a summary pasted twice is counted once.
 */
export const RESULTS_KIND = 'swipe-and-play/swipe-vs-grid';
export const RESULTS_VERSION = 1;

export interface SessionResult {
  /** The session's random id (dedupes a summary pasted twice). */
  id: string;
  arm: VariantArm;
  how: VariantHow;
  /** Seconds from the home showing to the first play (tenths), null without a play. */
  firstPlayS: number | null;
  games: number;
  plays: number;
  held: number;
  quick: number;
}

export interface Spread {
  median: number | null;
  mean: number | null;
}

export interface ArmSummary {
  arm: VariantArm;
  sessions: number;
  /** Sessions with at least one play. */
  played: number;
  /** Time to first play, seconds, over the sessions with a play. */
  firstPlay: Spread;
  /** Distinct games played per session, over every session. */
  games: Spread;
  plays: number;
  held: number;
  quick: number;
  /** `held` over `plays` (0 to 1), null without a play. */
  heldShare: number | null;
  /** `quick` over `plays` (0 to 1), null without a play. */
  quickShare: number | null;
}

export interface ResultsExport {
  kind: typeof RESULTS_KIND;
  v: typeof RESULTS_VERSION;
  /** When the summary was made (ISO), so the owner can tell two exports of one phone apart. */
  exportedAt: string;
  sessions: SessionResult[];
  /** The per-arm numbers of these sessions, for a person reading the JSON; the import recomputes them. */
  arms: ArmSummary[];
}

const tenths = (value: number) => Math.round(value * 10) / 10;

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? null) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

export function mean(values: readonly number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

const HOME_SHOWN = new Set<SapEvent['name']>(['feed-order', 'impression', 'play-start']);

/** One result per counted session, in the order the sessions began. Events may come in any order and repeat (by id). */
export function sessionResults(events: readonly SapEvent[]): SessionResult[] {
  const sessions = new Map<string, SapEvent[]>();
  const ids = new Set<string>();
  for (const event of events) {
    if (ids.has(event.id)) continue;
    ids.add(event.id);
    const list = sessions.get(event.session);
    if (list) list.push(event);
    else sessions.set(event.session, [event]);
  }
  const results: { at: number; result: SessionResult }[] = [];
  for (const [id, unsorted] of sessions) {
    const list = [...unsorted].sort((a, b) => a.at - b.at);
    const variant = list.find((e) => e.name === 'variant');
    const open = list.find((e) => e.name === 'app-open');
    const arm = variant?.name === 'variant' ? variant.data.arm : open?.name === 'app-open' ? open.data.arm : undefined;
    if (!arm || !list.some((e) => HOME_SHOWN.has(e.name))) continue;
    const how: VariantHow = variant?.name === 'variant' ? variant.data.how : 'assigned';
    const starts = list.filter((e) => e.name === 'play-start');
    const first = starts[0];
    const shownAt = list.find((e) => e.name === 'welcome-play' && (!first || e.at <= first.at))?.at ?? open?.at ?? variant?.at ?? list[0]?.at ?? 0;
    results.push({
      at: list[0]?.at ?? 0,
      result: {
        id,
        arm,
        how,
        firstPlayS: first ? tenths(Math.max(0, first.at - shownAt) / 1000) : null,
        games: new Set(starts.map((e) => e.game ?? '')).size,
        plays: starts.length,
        held: list.filter((e) => e.name === 'hold-20s').length,
        quick: list.filter((e) => e.name === 'play-exit' && e.data.swipeOutUnder5s === true).length,
      },
    });
  }
  return results.sort((a, b) => a.at - b.at).map((entry) => entry.result);
}

const spread = (values: readonly number[]): Spread => {
  const m = median(values);
  const avg = mean(values);
  return { median: m === null ? null : tenths(m), mean: avg === null ? null : tenths(avg) };
};

/** The numbers of one arm over these sessions. */
export function summarizeArm(arm: VariantArm, sessions: readonly SessionResult[]): ArmSummary {
  const mine = sessions.filter((s) => s.arm === arm);
  const firstPlays = mine.map((s) => s.firstPlayS).filter((s): s is number => s !== null);
  const plays = mine.reduce((sum, s) => sum + s.plays, 0);
  const held = mine.reduce((sum, s) => sum + s.held, 0);
  const quick = mine.reduce((sum, s) => sum + s.quick, 0);
  return {
    arm,
    sessions: mine.length,
    played: firstPlays.length,
    firstPlay: spread(firstPlays),
    games: spread(mine.map((s) => s.games)),
    plays,
    held,
    quick,
    heldShare: plays ? held / plays : null,
    quickShare: plays ? quick / plays : null,
  };
}

/** One summary per arm, swipe first. */
export function summarize(sessions: readonly SessionResult[]): ArmSummary[] {
  return VARIANT_ARMS.map((arm) => summarizeArm(arm, sessions));
}

/** The device's summary, as exported. */
export function exportResults(sessions: readonly SessionResult[], now: Date = new Date()): ResultsExport {
  return { kind: RESULTS_KIND, v: RESULTS_VERSION, exportedAt: now.toISOString(), sessions: [...sessions], arms: summarize(sessions) };
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 1e6;

function readSession(value: unknown): SessionResult | null {
  if (!value || typeof value !== 'object') return null;
  const s = value as Record<string, unknown>;
  if (typeof s.id !== 'string' || !s.id || s.id.length > 64) return null;
  if (!(VARIANT_ARMS as readonly unknown[]).includes(s.arm)) return null;
  const firstPlayS = s.firstPlayS === null || s.firstPlayS === undefined ? null : s.firstPlayS;
  if (firstPlayS !== null && !(typeof firstPlayS === 'number' && Number.isFinite(firstPlayS) && firstPlayS >= 0)) return null;
  if (!isCount(s.games) || !isCount(s.plays) || !isCount(s.held) || !isCount(s.quick)) return null;
  return { id: s.id, arm: s.arm as VariantArm, how: s.how === 'override' ? 'override' : 'assigned', firstPlayS, games: s.games, plays: s.plays, held: s.held, quick: s.quick };
}

/** Stands in, among a paste's values, for a chunk between braces that is not valid JSON. */
export const NOT_JSON: unique symbol = Symbol('not JSON');

/**
 * The JSON values in a paste: one object, an array of them, or several objects one after another
 * (each chunk between top-level braces; one that does not parse is `NOT_JSON` in its place).
 */
export function jsonValues(text: string): { values: unknown[]; issues: string[] } {
  const trimmed = text.trim();
  if (!trimmed) return { values: [], issues: [] };
  try {
    const whole: unknown = JSON.parse(trimmed);
    return { values: Array.isArray(whole) ? whole : [whole], issues: [] };
  } catch {
    // Several summaries pasted one after another: split them on the top-level braces below.
  }
  const values: unknown[] = [];
  const issues: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}' && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        const chunk = trimmed.slice(start, i + 1);
        try {
          values.push(JSON.parse(chunk) as unknown);
        } catch {
          values.push(NOT_JSON);
        }
        start = -1;
      }
    }
  }
  if (depth > 0) issues.push('The last summary is cut short (a closing brace is missing).');
  if (!values.length && !issues.length) issues.push('Nothing in the paste looks like a summary.');
  return { values, issues };
}

/** The summaries in a paste, checked; what is not a summary of this test is named in `issues`. */
export function parseResults(text: string): { exports: ResultsExport[]; issues: string[] } {
  const { values, issues } = jsonValues(text);
  const exports: ResultsExport[] = [];
  values.forEach((value, i) => {
    if (value === NOT_JSON) {
      issues.push(`Summary ${i + 1} is not valid JSON.`);
      return;
    }
    const raw = value as Partial<ResultsExport> | null;
    if (!raw || typeof raw !== 'object' || raw.kind !== RESULTS_KIND) {
      issues.push(`Summary ${i + 1} is not a swipe-versus-grid summary.`);
      return;
    }
    if (raw.v !== RESULTS_VERSION || !Array.isArray(raw.sessions)) {
      issues.push(`Summary ${i + 1} has a version this page cannot read.`);
      return;
    }
    const sessions = raw.sessions.map(readSession);
    const bad = sessions.filter((s) => s === null).length;
    if (bad) issues.push(`Summary ${i + 1}: ${bad} session${bad === 1 ? '' : 's'} could not be read and ${bad === 1 ? 'was' : 'were'} left out.`);
    const kept = sessions.filter((s): s is SessionResult => s !== null);
    exports.push({ kind: RESULTS_KIND, v: RESULTS_VERSION, exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '', sessions: kept, arms: summarize(kept) });
  });
  return { exports, issues };
}

/** Every session of several summaries once (by its id: a phone exported twice, or pasted twice, counts once). */
export function mergeResults(exports: readonly Pick<ResultsExport, 'sessions'>[]): SessionResult[] {
  const byId = new Map<string, SessionResult>();
  for (const summary of exports) for (const session of summary.sessions) if (!byId.has(session.id)) byId.set(session.id, session);
  return [...byId.values()];
}
