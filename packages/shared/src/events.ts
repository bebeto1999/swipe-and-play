/**
 * Event analytics (step 16): the one schema every signal the feed logs is written in, from the first
 * day. The web app stamps and queues events (`apps/web/src/events/`), the Supabase sink of step 23
 * sends them to Postgres, where raw events are aggregated hourly and kept about 14 days: so every
 * event is small (`EVENT_MAX_BYTES`), carries no personal data (the random guest id is the only
 * "who"), and the set of names is closed. `docs/events.md` says what each one means for ranking.
 *
 * The envelope: `{ v, id, at, who, session, game?, template?, name, data }`.
 * - `v`: the schema version (`EVENT_VERSION`); a breaking change bumps it.
 * - `id`: a random token (`EVENT_ID_LENGTH` characters, base64url) the receiver dedupes on, since a
 *   batch whose delivery failed is sent again with the same ids.
 * - `at`: when it happened, epoch milliseconds (the device clock).
 * - `who`: the guest id (`apps/web/src/identity/guest.ts`), the account id after step 24's upgrade.
 * - `session`: a random token per app open (`SESSION_ID_LENGTH` characters).
 * - `game`, `template`: the game the event is about (absent for app-level events). Tags and creator
 *   are not repeated here: the server joins them from the games table by `game`.
 * - `name` and `data`: one of `EVENT_NAMES`, with the data shape `EventDataMap` gives it.
 *
 * Flags in `data` are written only when true (absent means false): `flag(condition)` makes one. It
 * keeps the largest event (`play-exit`) under the size budget with room for longer game ids.
 */

import { AD_ACTS, AD_KINDS, AD_PROVIDERS, REWARDED_ONLY_ACTS, type AdAct, type AdKind, type AdProviderName } from './ads';
import { CHALLENGE_ACTS, CHALLENGE_TARGET_MAX, challengeOutcome, type ChallengeAct } from './challenge';
import { REPORT_REASONS, SETTING_KEYS, SETTING_VALUES, type ReportReason, type SettingKey, type SettingValue } from './moderation';
import { MOODS, TASTE_CODE_MAX, TASTE_MOODS_MAX, TASTE_TIMES, type MoodId, type TasteTime } from './vocabulary';

export const EVENT_VERSION = 1 as const;
/** No serialised event (UTF-8 JSON) may be larger than this. */
export const EVENT_MAX_BYTES = 300;
/** Event ids: 12 base64url characters, 72 random bits. */
export const EVENT_ID_LENGTH = 12;
/** Session ids: 8 base64url characters, 48 random bits (unique per guest, which is all the key needs). */
export const SESSION_ID_LENGTH = 8;

export const EVENT_NAMES = [
  'app-open',
  'welcome-play',
  'feed-order',
  'variant',
  'taste',
  'impression',
  'preview-watch',
  'skip',
  'play-start',
  'hold-20s',
  'score',
  'play-exit',
  'replay',
  'return',
  'like',
  'save',
  'share',
  'challenge',
  'best',
  'report',
  'settings',
  'ad',
  'nav',
] as const;

export type EventName = (typeof EVENT_NAMES)[number];

/**
 * Typed and validated before their features exist, emitted once they do. Like, save and share are
 * emitted since step 29 (the card's side rail), challenge since step 31 (challenge links): none waits now.
 */
export const PLACEHOLDER_EVENT_NAMES = [] as const satisfies readonly EventName[];

/**
 * How a visitor arrived (step 29), when the link said so: `share`, a game link someone shared from the
 * card's rail (`/?g=<id>&s=share`); `challenge` (step 31), a friend's challenge link
 * (`/?g=<id>&c=<token>&s=challenge`). Carried on `app-open` as `from`. Append only.
 * 2026-12-30, the publicity videos: `ig-` (Instagram) or `tt-` (TikTok) and the video's name, so a total says which video
 * brings players (`/?g=<id>&s=ig-dakar`). The link says it, the same for everyone who saw the video: nothing about a person.
 */
export const ARRIVAL_SOURCES = ['share', 'challenge', 'ig-dakar', 'ig-defi', 'ig-oneswipe', 'tt-dakar', 'tt-defi', 'tt-oneswipe'] as const;
export type ArrivalSource = (typeof ARRIVAL_SOURCES)[number];

/**
 * v1.1 step 5 (`socmood`): the onboarding flow the build runs, carried on `app-open` as `flow` so time
 * to first play can be compared before and after a change of flow. `taste-card`: the welcome leads
 * straight to the home and the mood question is a card in the feed (dealt 4th). Absent: an older build,
 * the step 20 gate (the mood-and-session screen between Play as guest and the home). Append only.
 */
export const APP_FLOWS = ['taste-card'] as const;
export type AppFlow = (typeof APP_FLOWS)[number];

export type PreviewKindName = 'clip' | 'live' | 'poster';
export type PreviewEndName = 'left' | 'play';
/** Why a run ended for good; `back` (step 18): the player went back to the grid from a game it opened. */
export type ExitReasonName = 'swipe' | 'handle' | 'escape' | 'next' | 'over' | 'back';
export const EXIT_REASONS = ['swipe', 'handle', 'escape', 'next', 'over', 'back'] as const satisfies readonly ExitReasonName[];
export type ShareRoute = 'native' | 'link';
type NoData = Record<string, never>;

/**
 * The feed's ordering rules (step 17): `shuffle-v1` is v0.1's seeded shuffle of the hand-made
 * catalog (`apps/web/src/feed/order.ts`); `hand` is the catalog's hand order, the deterministic
 * switch for the e2e and the design lint (`?order=hand`). A changed rule gets a new version. Step 25:
 * `ranked-v1` is the server's ranked feed (`public.feed_next`, `docs/supabase.md`); when it cannot be
 * had the device deals `shuffle-v1` as before. 2026-12-09: `thompson-v1` is the device's rules over a Thompson-sampled base
 * (the games' records from `public.game_stats()`, `apps/web/src/feed/thompson.ts`), steered during the visit (`steer.ts`).
 * Append only.
 */
export const FEED_ALGOS = ['shuffle-v1', 'hand', 'ranked-v1', 'thompson-v1'] as const;
export type FeedAlgo = (typeof FEED_ALGOS)[number];
/**
 * Whether the order may use the player (step 32: the Settings screen's "Personalized feed"):
 * `personalized`, the picks on the mood-and-session screen and the games seen on this device shape the
 * order (step 25's ranking adds to it); `non-personalized`, the same seeded shuffle for every player,
 * nothing about the player used (the switch the EU DSA and the UK Children's Code want; also the hand
 * order). Append only.
 */
export const FEED_MODES = ['non-personalized', 'personalized'] as const;
export type FeedModeName = (typeof FEED_MODES)[number];
/**
 * Step 25: why the ranked feed dealt a card there (`impression.slot`): `ranked` by its score,
 * `explore` the exploration slot (a new or low-data game, every 5th to 8th card), `opening` the
 * new player's variety opening, `linked` a deep link's game. Append only.
 */
export const FEED_SLOTS = ['ranked', 'explore', 'opening', 'linked'] as const;
export type FeedSlot = (typeof FEED_SLOTS)[number];
/** The largest `impression.score` the validator takes (the ranked feed's scores are well under 10). */
export const FEED_SCORE_MAX = 1000;
/** Which opening the order dealt: `variety` (a new player: the templates round-robin first) or `returning`. */
export const FEED_OPENINGS = ['variety', 'returning'] as const;
export type FeedOpeningName = (typeof FEED_OPENINGS)[number];

/**
 * The swipe-versus-grid test (step 18): the home screen each guest gets after the welcome, `swipe`
 * (the feed) or `grid` (a portal-style grid of posters over the same order). One arm per guest.
 * Ended by part 4a (2026-12-09): every player lands on the Instagram-style Home, so the app sends no `variant` and no
 * `app-open.arm` any more; the names stay so the events already sent (and the results page) still read.
 */
export const VARIANT_ARMS = ['swipe', 'grid'] as const;
export type VariantArm = (typeof VARIANT_ARMS)[number];
/** How the guest's arm was decided: `assigned` by the seeded split of the guest id, or `override` by a `?variant=` link (it sticks). */
export const VARIANT_HOWS = ['assigned', 'override'] as const;
export type VariantHow = (typeof VARIANT_HOWS)[number];

/**
 * v1.1 step 2 (`soctabs`): the tab bar's tabs; `nav` logs a move from one tab to another. Append only.
 * Part 4a (2026-12-09, the owner: "the same home page as Instagram, and that page becomes the landing page"): `home`, the
 * Instagram-style Home, is the bar's first tab and where every player lands; Discover (the step 18 grid) went with the
 * swipe-versus-grid test, so the app logs `discover` no more (a queued event from before the update still reads). The bar's
 * own order is the app's (`apps/web/src/shell/tabs.ts`: Home, Feed, Create, Activity, Profile).
 */
export const NAV_TABS = ['feed', 'discover', 'create', 'activity', 'profile', 'home'] as const;
export type NavTab = (typeof NAV_TABS)[number];

/** The data each event carries. A flag (`?: true`) is present only when true. */
export interface EventDataMap {
  /**
   * The app opened: a first visit on this device, or a return `daysSince` whole days after the last open
   * (absent when unknown); `arm`: the guest's home in the swipe-versus-grid test (step 18); `from`
   * (step 29): the link it opened on said how it travelled (`share`: a link shared from a card's rail);
   * `flow` (v1.1 step 5): the onboarding flow of the build (`APP_FLOWS`; absent before v1.1 step 5).
   */
  'app-open': { visit: 'first' | 'return'; daysSince?: number; arm?: VariantArm; from?: ArrivalSource; flow?: AppFlow };
  /** Play as guest on the welcome: the visitor chose to play. */
  'welcome-play': NoData;
  /**
   * The feed's order for this session (step 17), once per app open before the first impression: the
   * rule (`algo`), whether it is personalised (`mode`), the `seed`, the catalog version it was drawn
   * from (`catalog`, a short hash), the opening; `seen`: how many catalog games moved later as seen
   * in an earlier session; `linked`: a deep link put its game first (the impression at position 0).
   * The order itself is not listed (the byte budget): `orderFeed` recomputes it from these.
   * `taste` (step 20): the player's picks that shaped the opening, as `tasteCode` (a number from 1 to
   * `TASTE_CODE_MAX`; `tasteOfCode` reads it back); absent when no taste steered the order.
   * `tasteAt` (v1.1 step 5): the taste came from the feed's mood card after this many cards: those
   * kept their places and the taste steered the cards after them (absent: from the first card).
   */
  'feed-order': { algo: FeedAlgo; mode: FeedModeName; seed: number; catalog: string; opening: FeedOpeningName; seen?: number; linked?: true; taste?: number; tasteAt?: number };
  /**
   * The swipe-versus-grid test (step 18), once per app open right after `app-open`: the guest's
   * `arm` (the feed or the grid after the welcome) and `how` it was decided (the seeded split of the
   * guest id, or a `?variant=` override that sticks for the guest). App-level: no game.
   */
  variant: { arm: VariantArm; how: VariantHow };
  /**
   * The mood-and-session screen was answered (step 20), once per answer: the `moods` picked (up to
   * three, in the order picked) and the `time` the player has (absent when they did not say), or
   * `skipped` with nothing picked. App-level: no game.
   */
  taste: { moods: MoodId[]; time?: TasteTime; skipped?: true };
  /**
   * A card settled on screen at `position` in the feed's order (0 = the first card); `warm` when it was
   * preloaded. Step 25, a card the ranked feed dealt: its `slot` and `score` (absent for the device's
   * own order).
   */
  impression: { position: number; warm?: true; slot?: FeedSlot; score?: number };
  /** The preview ended: `seconds` watched (tenths), `ratio` of its length (0 to 1), what it was, and whether the card was `left` or Play started the game. */
  'preview-watch': { kind: PreviewKindName; seconds: number; ratio: number; ended: PreviewEndName };
  /** The card was left without Play after `seconds` on screen; `under1s`: a flick past it, the strong no. */
  skip: { seconds: number; under1s?: true };
  /** A run started (Play, or Play again after a `replay`). */
  'play-start': NoData;
  /** The run reached 20 seconds of play, pauses excluded: the key yes. Once per run. */
  'hold-20s': NoData;
  /** The game's score, debounced (a burst of `sap:score` becomes one event); the last one before `play-exit` is the run's. */
  score: { score: number };
  /** The run is over for good: why, the time played (pauses excluded), the whole second the player left at, the last score, and the two board flags. Once per run. */
  'play-exit': { reason: ExitReasonName; secondsPlayed: number; exitSecond: number; score?: number; swipeOutUnder5s?: true; heldPast20s?: true };
  /** Play again: the yes signal. A `play-start` follows. */
  replay: NoData;
  /** A game seen in an earlier session is on screen again, `daysSince` whole days after it was last seen; `played` when the player played it before. */
  return: { daysSince: number; played?: true };
  /** Step 29: the game was liked on the card's rail, or the like taken back (`undo`: the un-like). A positive signal for ranking. */
  like: { undo?: true };
  /** Step 29: the game was saved to the player's Saved list, or the save taken back (`undo`). A positive signal for ranking. */
  save: { undo?: true };
  /**
   * Step 29: the game's link was handed on from the card's rail: `via` the system share sheet
   * (`native`) or a copied link (`link`); `cancelled` when the share sheet was opened and dismissed.
   */
  share: { via?: ShareRoute; cancelled?: true };
  /**
   * Step 31, friend challenges (`docs/challenges.md`): `act` says what happened. `sent`: the player's
   * challenge link was handed on (`target` the score to beat; `via` and `cancelled` as on `share`).
   * `opened`: a challenge link this device had not seen opened the app (`target`). `beat`, `tied`,
   * `missed`: a run against a challenge ended (`target`, the run's `score`; the act is the comparison).
   * `invalid`: a challenge link whose token was malformed or edited (nothing else; app-level).
   */
  challenge: { act: ChallengeAct; target?: number; score?: number; via?: ShareRoute; cancelled?: true };
  /**
   * Step 30: a finished run beat the player's own best on this game (`prev`, the best before it; the
   * game's first score is never a best). Kept on the device in the play history; not a ranking signal
   * by itself.
   */
  best: { score: number; prev: number };
  /**
   * Step 32: the player reported the game on its card and it was hidden on this device. The `reason`
   * only: the optional note never travels in an event (it waits in the device's report queue for step
   * 33's review, `ReportsSync`).
   */
  report: { reason: ReportReason };
  /** Step 32: a setting changed on the Settings screen: which one and its new value. App-level: no game. */
  settings: { key: SettingKey; value: SettingValue };
  /**
   * Step 34, ads between games (`docs/ads.md`): an ad slot's moment. `kind` the format, `act` what
   * happened (`declined` and `granted` are a rewarded ad's only), `provider` who served it (the app's own
   * placeholder cards in this build). Game-level: the game the break followed, or the game the reward
   * was for. Nothing about the player and nothing about the ad's content.
   */
  ad: { kind: AdKind; act: AdAct; provider: AdProviderName };
  /**
   * v1.1 step 2: the player moved between the tab bar's tabs (a tap on the bar, the phone's back or a
   * link): the `tab` now shown and the one it came `from`. App-level: no game.
   */
  nav: { tab: NavTab; from: NavTab };
}

export type EventData<N extends EventName> = EventDataMap[N];

/** The game an event is about. */
export interface EventContext {
  game?: string;
  template?: string;
}

export interface SapEventOf<N extends EventName> {
  v: typeof EVENT_VERSION;
  id: string;
  at: number;
  who: string;
  session: string;
  game?: string;
  template?: string;
  name: N;
  data: EventDataMap[N];
}

/** Any event: a union over the names, so `event.name` narrows `event.data`. */
export type SapEvent = { [N in EventName]: SapEventOf<N> }[EventName];

/** A flag for `data`: `true` when on, absent (undefined) when off. */
export const flag = (on: boolean): true | undefined => (on ? true : undefined);

export const isEventName = (value: unknown): value is EventName => typeof value === 'string' && (EVENT_NAMES as readonly string[]).includes(value);

type Field =
  | { kind: 'number'; min: number; max: number; integer?: boolean; optional?: boolean }
  | { kind: 'enum'; values: readonly string[]; optional?: boolean }
  | { kind: 'text'; pattern: RegExp; min: number; max: number; optional?: boolean }
  | { kind: 'list'; values: readonly string[]; max: number; optional?: boolean }
  | { kind: 'flag' };

const DAYS: Field = { kind: 'number', min: 0, max: 100_000, integer: true };
const SECONDS: Field = { kind: 'number', min: 0, max: 86_400 };
const SCORE: Field = { kind: 'number', min: -1e9, max: 1e9 };
const VIA: Field = { kind: 'enum', values: ['native', 'link'], optional: true };
const TARGET: Field = { kind: 'number', min: -CHALLENGE_TARGET_MAX, max: CHALLENGE_TARGET_MAX, integer: true, optional: true };

/** The validator's view of `EventDataMap`, field by field. */
const DATA_FIELDS: { readonly [N in EventName]: Readonly<Record<string, Field>> } = {
  'app-open': {
    visit: { kind: 'enum', values: ['first', 'return'] },
    daysSince: { ...DAYS, optional: true },
    arm: { kind: 'enum', values: VARIANT_ARMS, optional: true },
    from: { kind: 'enum', values: ARRIVAL_SOURCES, optional: true },
    flow: { kind: 'enum', values: APP_FLOWS, optional: true },
  },
  'welcome-play': {},
  'feed-order': {
    algo: { kind: 'enum', values: FEED_ALGOS },
    mode: { kind: 'enum', values: FEED_MODES },
    seed: { kind: 'number', min: 0, max: 4_294_967_295, integer: true },
    catalog: { kind: 'text', pattern: /^[A-Za-z0-9_.-]+$/, min: 1, max: 16 },
    opening: { kind: 'enum', values: FEED_OPENINGS },
    seen: { kind: 'number', min: 0, max: 100_000, integer: true, optional: true },
    linked: { kind: 'flag' },
    taste: { kind: 'number', min: 1, max: TASTE_CODE_MAX, integer: true, optional: true },
    tasteAt: { kind: 'number', min: 1, max: 100_000, integer: true, optional: true },
  },
  variant: { arm: { kind: 'enum', values: VARIANT_ARMS }, how: { kind: 'enum', values: VARIANT_HOWS } },
  taste: { moods: { kind: 'list', values: MOODS, max: TASTE_MOODS_MAX }, time: { kind: 'enum', values: TASTE_TIMES, optional: true }, skipped: { kind: 'flag' } },
  impression: {
    position: { kind: 'number', min: 0, max: 100_000, integer: true },
    warm: { kind: 'flag' },
    slot: { kind: 'enum', values: FEED_SLOTS, optional: true },
    score: { kind: 'number', min: 0, max: FEED_SCORE_MAX, optional: true },
  },
  'preview-watch': { kind: { kind: 'enum', values: ['clip', 'live', 'poster'] }, seconds: SECONDS, ratio: { kind: 'number', min: 0, max: 1 }, ended: { kind: 'enum', values: ['left', 'play'] } },
  skip: { seconds: SECONDS, under1s: { kind: 'flag' } },
  'play-start': {},
  'hold-20s': {},
  score: { score: SCORE },
  'play-exit': {
    reason: { kind: 'enum', values: EXIT_REASONS },
    secondsPlayed: SECONDS,
    exitSecond: { ...SECONDS, integer: true },
    score: { ...SCORE, optional: true },
    swipeOutUnder5s: { kind: 'flag' },
    heldPast20s: { kind: 'flag' },
  },
  replay: {},
  return: { daysSince: DAYS, played: { kind: 'flag' } },
  like: { undo: { kind: 'flag' } },
  save: { undo: { kind: 'flag' } },
  share: { via: VIA, cancelled: { kind: 'flag' } },
  challenge: { act: { kind: 'enum', values: CHALLENGE_ACTS }, target: TARGET, score: { ...SCORE, optional: true }, via: VIA, cancelled: { kind: 'flag' } },
  best: { score: SCORE, prev: SCORE },
  report: { reason: { kind: 'enum', values: REPORT_REASONS } },
  settings: { key: { kind: 'enum', values: SETTING_KEYS }, value: { kind: 'enum', values: SETTING_VALUES } },
  ad: { kind: { kind: 'enum', values: AD_KINDS }, act: { kind: 'enum', values: AD_ACTS }, provider: { kind: 'enum', values: AD_PROVIDERS } },
  nav: { tab: { kind: 'enum', values: NAV_TABS }, from: { kind: 'enum', values: NAV_TABS } },
};

const TOKEN = /^[A-Za-z0-9_-]+$/;
const GAME_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/;
const ENVELOPE_KEYS = new Set(['v', 'id', 'at', 'who', 'session', 'game', 'template', 'name', 'data']);

const isPlainObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;

function checkField(path: string, field: Field, value: unknown, issues: string[]) {
  if (value === undefined) {
    if (field.kind !== 'flag' && !field.optional) issues.push(`${path}: required`);
    return;
  }
  switch (field.kind) {
    case 'flag':
      if (value !== true) issues.push(`${path}: a flag is true or absent`);
      return;
    case 'enum':
      if (typeof value !== 'string' || !field.values.includes(value)) issues.push(`${path}: one of ${field.values.join(', ')}`);
      return;
    case 'text':
      if (typeof value !== 'string' || value.length < field.min || value.length > field.max || !field.pattern.test(value)) issues.push(`${path}: ${field.min} to ${field.max} characters of ${field.pattern.source}`);
      return;
    case 'list':
      if (!Array.isArray(value) || value.length > field.max) issues.push(`${path}: a list of at most ${field.max}`);
      else if (!value.every((item) => typeof item === 'string' && field.values.includes(item))) issues.push(`${path}: each one of ${field.values.join(', ')}`);
      else if (new Set(value).size !== value.length) issues.push(`${path}: no repeats`);
      return;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) issues.push(`${path}: a finite number`);
      else if (value < field.min || value > field.max) issues.push(`${path}: between ${field.min} and ${field.max}`);
      else if (field.integer && !Number.isInteger(value)) issues.push(`${path}: a whole number`);
  }
}

/** The issues with `data` for the event `name` (empty when it is valid). Unknown fields are issues. */
export function eventDataIssues(name: EventName, data: unknown): string[] {
  if (!isPlainObject(data)) return ['data: an object'];
  const fields = DATA_FIELDS[name];
  const issues: string[] = [];
  for (const key of Object.keys(data)) {
    if (!(key in fields) && data[key] !== undefined) issues.push(`data.${key}: not a field of ${name}`);
  }
  for (const [key, field] of Object.entries(fields)) checkField(`data.${key}`, field, data[key], issues);
  // A skipped mood-and-session screen picked nothing.
  if (name === 'taste' && data.skipped === true && ((Array.isArray(data.moods) && data.moods.length > 0) || data.time !== undefined)) issues.push('data.skipped: a skip picks nothing');
  if (name === 'challenge') issues.push(...challengeIssues(data));
  // Step 34: an interstitial is never declined or granted (only a rewarded ad is offered and rewards).
  if (name === 'ad' && data.kind === 'interstitial' && (REWARDED_ONLY_ACTS as readonly unknown[]).includes(data.act)) issues.push(`data.act: ${String(data.act)} is a rewarded ad's only`);
  // v1.1 step 2: a move is between two tabs.
  if (name === 'nav' && data.tab !== undefined && data.tab === data.from) issues.push('data.from: another tab than data.tab');
  return issues;
}

/** Step 31: which fields each `challenge` act carries, and an outcome that agrees with its numbers. */
function challengeIssues(data: Record<string, unknown>): string[] {
  const act = data.act;
  if (typeof act !== 'string' || !(CHALLENGE_ACTS as readonly string[]).includes(act)) return [];
  const issues: string[] = [];
  const has = (key: string) => data[key] !== undefined;
  if (act === 'invalid') {
    for (const key of ['target', 'score', 'via', 'cancelled']) if (has(key)) issues.push(`data.${key}: not part of an invalid challenge`);
    return issues;
  }
  if (!has('target')) issues.push(`data.target: required when ${act}`);
  const outcome = act === 'beat' || act === 'tied' || act === 'missed';
  if (outcome && !has('score')) issues.push(`data.score: required when ${act}`);
  if (!outcome && has('score')) issues.push(`data.score: only on an outcome`);
  if (act !== 'sent') for (const key of ['via', 'cancelled']) if (has(key)) issues.push(`data.${key}: only when sent`);
  if (data.cancelled === true && data.via !== 'native') issues.push('data.cancelled: only a share sheet can be dismissed');
  if (outcome && typeof data.target === 'number' && typeof data.score === 'number' && challengeOutcome(data.target, data.score) !== act) issues.push(`data.act: ${data.score} against ${data.target} is not ${act}`);
  return issues;
}

/** The UTF-8 size of an event as it is stored and sent (JSON). */
export function eventBytes(event: unknown): number {
  return new TextEncoder().encode(JSON.stringify(event)).length;
}

const checkText = (path: string, value: unknown, pattern: RegExp, min: number, max: number, issues: string[]) => {
  if (typeof value !== 'string' || value.length < min || value.length > max || !pattern.test(value)) issues.push(`${path}: ${min} to ${max} characters of [A-Za-z0-9_-]`);
};

export type EventCheck = { ok: true; event: SapEvent } | { ok: false; issues: string[] };

/** Checks a whole event: the envelope, the name, the data for that name, and the size budget. */
export function validateEvent(value: unknown): EventCheck {
  if (!isPlainObject(value)) return { ok: false, issues: ['event: an object'] };
  const issues: string[] = [];
  for (const key of Object.keys(value)) if (!ENVELOPE_KEYS.has(key) && value[key] !== undefined) issues.push(`${key}: not an envelope field`);
  if (value.v !== EVENT_VERSION) issues.push(`v: ${EVENT_VERSION}`);
  checkText('id', value.id, TOKEN, 8, 32, issues);
  if (typeof value.at !== 'number' || !Number.isInteger(value.at) || value.at <= 0) issues.push('at: epoch milliseconds');
  checkText('who', value.who, TOKEN, 1, 64, issues);
  checkText('session', value.session, TOKEN, 4, 32, issues);
  if (value.game !== undefined) checkText('game', value.game, GAME_ID, 1, 64, issues);
  if (value.template !== undefined) checkText('template', value.template, GAME_ID, 1, 32, issues);
  if (!isEventName(value.name)) issues.push(`name: one of ${EVENT_NAMES.join(', ')}`);
  else issues.push(...eventDataIssues(value.name, value.data));
  if (issues.length === 0) {
    const bytes = eventBytes(value);
    if (bytes > EVENT_MAX_BYTES) issues.push(`event: ${bytes} bytes, over the ${EVENT_MAX_BYTES}-byte budget`);
  }
  return issues.length ? { ok: false, issues } : { ok: true, event: value as unknown as SapEvent };
}
