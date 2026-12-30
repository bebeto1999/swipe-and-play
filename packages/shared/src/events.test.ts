import { describe, expect, it } from 'vitest';
import { AD_ACTS, AD_KINDS } from './ads';
import { REPORT_REASONS, SETTING_KEYS } from './moderation';
import { APP_FLOWS, ARRIVAL_SOURCES, EVENT_ID_LENGTH, NAV_TABS, EVENT_MAX_BYTES, EVENT_NAMES, EVENT_VERSION, FEED_SLOTS, PLACEHOLDER_EVENT_NAMES, SESSION_ID_LENGTH, eventBytes, eventDataIssues, flag, isEventName, validateEvent, type EventDataMap, type EventName, type SapEvent } from './events';

// The worst realistic case for the size budget: a guest id (a v4 UUID), a game id of 24 characters
// (the catalog's longest is 14), a template name of 12, big numbers everywhere.
const ENVELOPE = {
  v: EVENT_VERSION,
  id: 'A'.repeat(EVENT_ID_LENGTH),
  at: 1_763_500_000_000,
  who: '3f1c2a9e-7b4d-4e8f-9a0b-1c2d3e4f5a6b',
  session: 'S'.repeat(SESSION_ID_LENGTH),
  game: 'a-rather-long-game-id-24',
  template: 'physics-flip',
} as const;

/** One sample of every event, each at its largest realistic size. */
const SAMPLES: { [N in EventName]: EventDataMap[N] } = {
  'app-open': { visit: 'return', daysSince: 365, arm: 'swipe', from: 'challenge', flow: 'taste-card' },
  'welcome-play': {},
  'feed-order': { algo: 'shuffle-v1', mode: 'non-personalized', seed: 4_294_967_295, catalog: 'ffffffff', opening: 'returning', seen: 300, linked: true, taste: 255, tasteAt: 3 },
  variant: { arm: 'swipe', how: 'override' },
  taste: { moods: ['quick-reflex', 'chill', 'brainy'], time: 'couple' },
  impression: { position: 12_345, warm: true, slot: 'opening', score: 123.4567 },
  'preview-watch': { kind: 'poster', seconds: 1234.5, ratio: 0.987, ended: 'left' },
  skip: { seconds: 12_345.6, under1s: true },
  'play-start': {},
  'hold-20s': {},
  score: { score: -123_456_789 },
  'play-exit': { reason: 'escape', secondsPlayed: 9999.9, exitSecond: 9999, score: 999_999, heldPast20s: true },
  replay: {},
  return: { daysSince: 9999, played: true },
  like: { undo: true },
  save: { undo: true },
  share: { via: 'native', cancelled: true },
  challenge: { act: 'sent', target: -1_000_000_000, via: 'native', cancelled: true },
  best: { score: 999_999_999, prev: -999_999_999 },
  report: { reason: 'hateful' },
  settings: { key: 'reduce-motion', value: 'off' },
  ad: { kind: 'interstitial', act: 'completed', provider: 'placeholder' },
  nav: { tab: 'activity', from: 'discover' },
};

/** The app-level events: they never carry a game (and `feed-order` would not fit the budget with one). */
const APP_LEVEL: readonly EventName[] = ['app-open', 'welcome-play', 'feed-order', 'variant', 'taste', 'settings', 'nav'];
const { game: _game, template: _template, ...APP_ENVELOPE } = ENVELOPE;
const event = <N extends EventName>(name: N, data: EventDataMap[N] = SAMPLES[name], extra: Record<string, unknown> = {}) => ({ ...(APP_LEVEL.includes(name) ? APP_ENVELOPE : ENVELOPE), name, data, ...extra });
const issuesOf = (value: unknown) => {
  const check = validateEvent(value);
  return check.ok ? [] : check.issues;
};

describe('events: the schema (step 16)', () => {
  it('names a closed set, the placeholders among them', () => {
    expect(new Set(EVENT_NAMES).size).toBe(EVENT_NAMES.length);
    for (const name of PLACEHOLDER_EVENT_NAMES) expect(EVENT_NAMES).toContain(name);
    expect(EVENT_NAMES).toEqual(expect.arrayContaining(['app-open', 'impression', 'preview-watch', 'skip', 'play-start', 'hold-20s', 'score', 'play-exit', 'replay', 'return']));
    expect(isEventName('skip')).toBe(true);
    expect(isEventName('purchase')).toBe(false);
    expect(isEventName(7)).toBe(false);
  });

  it('every name validates with its data, and stays under the byte budget at its largest', () => {
    const sizes: Record<string, number> = {};
    for (const name of EVENT_NAMES) {
      const value = event(name);
      expect(issuesOf(value), name).toEqual([]);
      const check = validateEvent(value);
      expect(check.ok && check.event.name).toBe(name);
      sizes[name] = eventBytes(value);
      expect(sizes[name], `${name} is ${sizes[name]} bytes`).toBeLessThanOrEqual(EVENT_MAX_BYTES);
    }
    // v1.1 step 5: feed-order (297 with tasteAt) passed play-exit (293) as the largest.
    expect(Math.max(...Object.values(sizes))).toBe(sizes['feed-order']);
    expect(sizes['play-exit']).toBeLessThanOrEqual(EVENT_MAX_BYTES - 5);
    // An app-level event has no game: still valid.
    expect(issuesOf({ ...event('app-open', { visit: 'first' }), game: undefined, template: undefined })).toEqual([]);
  });

  it('feed-order (step 17): the rule, the mode, the seed, the catalog version and the opening; nothing else', () => {
    expect(issuesOf(event('feed-order', { algo: 'hand', mode: 'non-personalized', seed: 0, catalog: '0a1b2c3d', opening: 'variety' }))).toEqual([]);
    // Step 20's taste code took 12 of the 27 bytes left (285); v1.1 step 5's tasteAt 12 more: 297.
    expect(eventBytes(event('feed-order')), 'the largest realistic feed-order').toBeLessThanOrEqual(EVENT_MAX_BYTES);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], algo: 'ranked' } as never))).toEqual(['data.algo: one of shuffle-v1, hand, ranked-v1, thompson-v1']);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], algo: 'thompson-v1' })), '2026-12-09: the Thompson order').toEqual([]);
    // Step 32: the Settings screen's switch: `personalized` (the default) or `non-personalized`.
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], mode: 'personalized' }))).toEqual([]);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], mode: 'profiled' } as never))).toEqual(['data.mode: one of non-personalized, personalized']);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], seed: -1 }))).toEqual(['data.seed: between 0 and 4294967295']);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], seed: 2 ** 32 }))).toEqual(['data.seed: between 0 and 4294967295']);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], seed: 1.5 }))).toEqual(['data.seed: a whole number']);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], catalog: '' }))).toEqual([expect.stringMatching(/^data\.catalog: 1 to 16 characters/)]);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], catalog: 'has space' }))).toEqual([expect.stringMatching(/^data\.catalog:/)]);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], catalog: 'x'.repeat(17) }))).toEqual([expect.stringMatching(/^data\.catalog:/)]);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], opening: 'first' } as never))).toEqual(['data.opening: one of variety, returning']);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], ids: ['a', 'b'] } as never)), 'the order is never listed').toEqual(['data.ids: not a field of feed-order']);
    const { seed: _seed, ...noSeed } = SAMPLES['feed-order'];
    expect(issuesOf(event('feed-order', noSeed as never))).toEqual(['data.seed: required']);
  });

  it('step 25: feed-order names the ranked feed (ranked-v1); an impression of a ranked card carries its slot and score', () => {
    expect(issuesOf(event('feed-order', { algo: 'ranked-v1', mode: 'personalized', seed: 7, catalog: '0a1b2c3d', opening: 'variety', taste: 16 }))).toEqual([]);
    for (const slot of FEED_SLOTS) expect(issuesOf(event('impression', { position: 0, slot, score: 0.0987 })), slot).toEqual([]);
    expect(issuesOf(event('impression', { position: 0 })), 'the device’s own order carries neither').toEqual([]);
    expect(eventBytes(event('impression')), 'the largest impression (264 bytes)').toBeLessThanOrEqual(EVENT_MAX_BYTES - 30);
  });

  it('variant (step 18): the arm and how it was decided, app-level, far under the budget; app-open may carry the arm', () => {
    expect(issuesOf(event('variant', { arm: 'grid', how: 'assigned' }))).toEqual([]);
    expect(eventBytes(event('variant')), 'the largest variant').toBeLessThanOrEqual(EVENT_MAX_BYTES - 100);
    expect(issuesOf(event('variant', { arm: 'list', how: 'assigned' } as never))).toEqual(['data.arm: one of swipe, grid']);
    expect(issuesOf(event('variant', { arm: 'grid', how: 'forced' } as never))).toEqual(['data.how: one of assigned, override']);
    expect(issuesOf(event('variant', { arm: 'grid' } as never))).toEqual(['data.how: required']);
    expect(issuesOf(event('variant', { arm: 'grid', how: 'override', test: 'home' } as never))).toEqual(['data.test: not a field of variant']);
    expect(issuesOf(event('app-open', { visit: 'first', arm: 'grid' }))).toEqual([]);
    expect(issuesOf(event('app-open', { visit: 'first' })), 'the arm is optional').toEqual([]);
    expect(issuesOf(event('app-open', { visit: 'first', arm: 'feed' } as never))).toEqual(['data.arm: one of swipe, grid']);
  });

  it('taste (step 20): the moods picked from the vocabulary, the time, or a skip; app-level, far under the budget', () => {
    expect(issuesOf(event('taste', { moods: ['aim'] })), 'the time is optional').toEqual([]);
    expect(issuesOf(event('taste', { moods: [], time: 'longer' }))).toEqual([]);
    expect(issuesOf(event('taste', { moods: [], skipped: true }))).toEqual([]);
    expect(eventBytes(event('taste')), 'the largest taste').toBeLessThanOrEqual(EVENT_MAX_BYTES - 40);
    expect(issuesOf(event('taste', { moods: ['neon'] } as never)), 'an unknown mood').toEqual(['data.moods: each one of chill, quick-reflex, aim, rhythm, brainy, silly']);
    expect(issuesOf(event('taste', { moods: ['aim', 'chill', 'silly', 'rhythm'] }))).toEqual(['data.moods: a list of at most 3']);
    expect(issuesOf(event('taste', { moods: ['aim', 'aim'] }))).toEqual(['data.moods: no repeats']);
    expect(issuesOf(event('taste', { moods: 'aim' } as never))).toEqual(['data.moods: a list of at most 3']);
    expect(issuesOf(event('taste', { time: 'ten' } as never))).toEqual(['data.moods: required']);
    expect(issuesOf(event('taste', { moods: [], time: 'forever' } as never))).toEqual(['data.time: one of couple, ten, longer']);
    expect(issuesOf(event('taste', { moods: ['aim'], skipped: true }))).toEqual(['data.skipped: a skip picks nothing']);
    expect(issuesOf(event('taste', { moods: [], why: 'busy' } as never))).toEqual(['data.why: not a field of taste']);
  });

  it('v1.1 step 5: app-open may name the onboarding flow (taste-card); feed-order may say after how many cards the mood card steered', () => {
    expect(APP_FLOWS).toEqual(['taste-card']);
    expect(issuesOf(event('app-open', { visit: 'first', flow: 'taste-card' }))).toEqual([]);
    expect(issuesOf(event('app-open', { visit: 'first' })), 'absent: an older build, the gate').toEqual([]);
    expect(issuesOf(event('app-open', { visit: 'first', flow: 'gate' } as never))).toEqual(['data.flow: one of taste-card']);
    expect(eventBytes(event('app-open')), 'the largest app-open, from a challenge with its flow').toBeLessThanOrEqual(EVENT_MAX_BYTES - 60);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], tasteAt: 1 }))).toEqual([]);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], tasteAt: undefined }))).toEqual([]);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], tasteAt: 0 })), 'absent means from the first card').toEqual(['data.tasteAt: between 1 and 100000']);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], tasteAt: 2.5 }))).toEqual(['data.tasteAt: a whole number']);
    // The mood card's place took 12 bytes: the largest realistic feed-order is 297, under the budget.
    expect(eventBytes(event('feed-order')), 'the largest realistic feed-order').toBeLessThanOrEqual(EVENT_MAX_BYTES);
  });

  it('feed-order carries the taste code (step 20) only as a small whole number', () => {
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], taste: 1 }))).toEqual([]);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], taste: undefined }))).toEqual([]);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], taste: 0 }))).toEqual(['data.taste: between 1 and 255']);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], taste: 256 }))).toEqual(['data.taste: between 1 and 255']);
    expect(issuesOf(event('feed-order', { ...SAMPLES['feed-order'], taste: ['aim'] } as never))).toEqual(['data.taste: a finite number']);
  });

  it('like, save and share (step 29): emitted now; an un-like or un-save is undo, a dismissed share sheet cancelled; app-open may say it came from a share', () => {
    expect(PLACEHOLDER_EVENT_NAMES, 'the challenge came in step 31: none waits').toEqual([]);
    expect(ARRIVAL_SOURCES).toEqual(['share', 'challenge', 'ig-dakar', 'ig-defi', 'ig-oneswipe', 'tt-dakar', 'tt-defi', 'tt-oneswipe']);
    expect(issuesOf(event('like', {}))).toEqual([]);
    expect(issuesOf(event('like', { undo: true }))).toEqual([]);
    expect(issuesOf(event('save', { undo: flag(false) }))).toEqual([]);
    expect(issuesOf(event('save', { undo: false } as never)), 'a flag is true or absent').toEqual(['data.undo: a flag is true or absent']);
    expect(issuesOf(event('like', { on: false } as never)), 'the off state is undo, nothing else').toEqual(['data.on: not a field of like']);
    expect(issuesOf(event('share', { via: 'link' }))).toEqual([]);
    expect(issuesOf(event('share', { via: 'native' }))).toEqual([]);
    expect(issuesOf(event('share', { via: 'sheet' } as never))).toEqual(['data.via: one of native, link']);
    expect(issuesOf(event('share', { via: 'native', cancelled: false } as never))).toEqual(['data.cancelled: a flag is true or absent']);
    for (const name of ['like', 'save', 'share'] as const) expect(eventBytes(event(name)), `${name} at its largest`).toBeLessThanOrEqual(EVENT_MAX_BYTES - 40);
    expect(issuesOf(event('app-open', { visit: 'first', from: 'share' }))).toEqual([]);
    expect(issuesOf(event('app-open', { visit: 'first', from: 'email' } as never))).toEqual(['data.from: one of share, challenge, ig-dakar, ig-defi, ig-oneswipe, tt-dakar, tt-defi, tt-oneswipe']);
    expect(eventBytes(event('app-open')), 'the largest app-open, from a challenge with its flow (v1.1 step 5)').toBeLessThanOrEqual(EVENT_MAX_BYTES - 60);
  });

  it('best (step 30): a new personal best with the one before it, both required, well under the budget', () => {
    expect(EVENT_NAMES).toContain('best');
    expect(PLACEHOLDER_EVENT_NAMES).not.toContain('best');
    expect(issuesOf(event('best', { score: 12, prev: 9 }))).toEqual([]);
    expect(issuesOf(event('best', { score: 12 } as never)), 'a first score is not a best').toEqual(['data.prev: required']);
    expect(issuesOf(event('best', { score: 12, prev: 9, held: true } as never))).toEqual(['data.held: not a field of best']);
    expect(issuesOf(event('best', { score: '12', prev: 9 } as never))).toHaveLength(1);
    expect(eventBytes(event('best')), 'the largest best').toBeLessThanOrEqual(EVENT_MAX_BYTES - 40);
  });

  it('challenge (step 31): sent, opened, the three outcomes and invalid, each with its own fields, under the budget; app-open may say it came from a challenge', () => {
    expect(issuesOf(event('challenge', { act: 'sent', target: 1240, via: 'link' }))).toEqual([]);
    expect(issuesOf(event('challenge', { act: 'sent', target: 0, via: 'native', cancelled: true }))).toEqual([]);
    expect(issuesOf(event('challenge', { act: 'opened', target: 1240 }))).toEqual([]);
    expect(issuesOf(event('challenge', { act: 'beat', target: 1240, score: 1300 }))).toEqual([]);
    expect(issuesOf(event('challenge', { act: 'tied', target: 0, score: 0 }))).toEqual([]);
    expect(issuesOf(event('challenge', { act: 'missed', target: 0, score: -2 }))).toEqual([]);
    expect(issuesOf({ ...event('challenge', { act: 'invalid' }), game: undefined, template: undefined }), 'app-level, nothing else').toEqual([]);
    expect(issuesOf(event('challenge', { act: 'invalid', target: 3 }))).toEqual(['data.target: not part of an invalid challenge']);
    expect(issuesOf(event('challenge', { act: 'opened' }))).toEqual(['data.target: required when opened']);
    expect(issuesOf(event('challenge', { act: 'beat', target: 3 }))).toEqual(['data.score: required when beat']);
    expect(issuesOf(event('challenge', { act: 'sent', target: 3, score: 4 }))).toEqual(['data.score: only on an outcome']);
    expect(issuesOf(event('challenge', { act: 'opened', target: 3, via: 'link' }))).toEqual(['data.via: only when sent']);
    expect(issuesOf(event('challenge', { act: 'sent', target: 3, via: 'link', cancelled: true }))).toEqual(['data.cancelled: only a share sheet can be dismissed']);
    expect(issuesOf(event('challenge', { act: 'beat', target: 5, score: 5 })), 'the act agrees with the numbers').toEqual(['data.act: 5 against 5 is not beat']);
    expect(issuesOf(event('challenge', { act: 'sent', target: 1.5 }))).toEqual(['data.target: a whole number']);
    expect(issuesOf(event('challenge', { act: 'sent', target: 2_000_000_000 }))).toEqual(['data.target: between -1000000000 and 1000000000']);
    expect(issuesOf(event('challenge', { act: 'won', target: 1 } as never))).toEqual(['data.act: one of sent, opened, beat, tied, missed, invalid']);
    expect(issuesOf(event('challenge', { via: 'native' } as never)), 'the step 16 placeholder shape is gone').toEqual(['data.act: required']);
    expect(eventBytes(event('challenge', { act: 'missed', target: -1_000_000_000, score: -999_999_999.5 })), 'the largest outcome').toBeLessThanOrEqual(EVENT_MAX_BYTES - 30);
    expect(eventBytes(event('challenge')), 'the largest send (266 bytes)').toBeLessThanOrEqual(EVENT_MAX_BYTES - 30);
    expect(issuesOf(event('app-open', { visit: 'first', from: 'challenge' }))).toEqual([]);
  });

  it('report (step 32): the reason only, from the closed list; never a note; well under the budget', () => {
    for (const reason of REPORT_REASONS) expect(issuesOf(event('report', { reason })), reason).toEqual([]);
    expect(issuesOf(event('report', { reason: 'boring' } as never))).toEqual([`data.reason: one of ${REPORT_REASONS.join(', ')}`]);
    expect(issuesOf(event('report', {} as never))).toEqual(['data.reason: required']);
    expect(issuesOf(event('report', { reason: 'other', note: 'it was mean' } as never)), 'the note stays on the device').toEqual(['data.note: not a field of report']);
    expect(eventBytes(event('report')), 'the largest report').toBeLessThanOrEqual(EVENT_MAX_BYTES - 50);
  });

  it('settings (step 32): the changed key and its value, app-level, nothing personal, far under the budget', () => {
    for (const key of SETTING_KEYS) for (const value of ['on', 'off'] as const) expect(issuesOf(event('settings', { key, value })), `${key} ${value}`).toEqual([]);
    expect(issuesOf(event('settings', { key: 'volume', value: 'on' } as never))).toEqual(['data.key: one of personalized, sound, reduce-motion, remix-open, open-in-studio, save-data, keep-clip']);
    expect(issuesOf(event('settings', { key: 'sound', value: true } as never))).toEqual(['data.value: one of on, off']);
    expect(issuesOf(event('settings', { key: 'sound', value: 'off', all: { sound: false } } as never))).toEqual(['data.all: not a field of settings']);
    expect(eventBytes(event('settings')), 'the largest settings').toBeLessThanOrEqual(EVENT_MAX_BYTES - 100);
  });

  it('ad (step 34): the format, what happened and who served it; declined and granted are rewarded only; far under the budget', () => {
    for (const kind of AD_KINDS) for (const act of AD_ACTS) {
      const expected = kind === 'interstitial' && (act === 'declined' || act === 'granted') ? [`data.act: ${act} is a rewarded ad's only`] : [];
      expect(issuesOf(event('ad', { kind, act, provider: 'placeholder' })), `${kind} ${act}`).toEqual(expected);
    }
    expect(issuesOf(event('ad', { kind: 'banner', act: 'shown', provider: 'placeholder' } as never))).toEqual(['data.kind: one of interstitial, rewarded']);
    expect(issuesOf(event('ad', { kind: 'rewarded', act: 'clicked', provider: 'placeholder' } as never))).toEqual([`data.act: one of ${AD_ACTS.join(', ')}`]);
    expect(issuesOf(event('ad', { kind: 'rewarded', act: 'shown', provider: 'some-network' } as never)), 'a provider is named in the closed list first').toEqual(['data.provider: one of placeholder']);
    expect(issuesOf(event('ad', { kind: 'rewarded', act: 'shown', provider: 'placeholder', creative: 'x' } as never)), 'nothing about the ad itself').toEqual(['data.creative: not a field of ad']);
    expect(issuesOf({ ...event('ad'), game: undefined, template: undefined }), 'app-level is allowed too').toEqual([]);
    expect(eventBytes(event('ad')), 'the largest ad (258 bytes)').toBeLessThanOrEqual(EVENT_MAX_BYTES - 40);
  });

  it('nav (v1.1 step 2): a move between two of the tab bar’s tabs, app-level, far under the budget', () => {
    expect(NAV_TABS).toEqual(['feed', 'discover', 'create', 'activity', 'profile', 'home']);
    for (const tab of NAV_TABS) for (const from of NAV_TABS) {
      const expected = tab === from ? ['data.from: another tab than data.tab'] : [];
      expect(issuesOf(event('nav', { tab, from })), `${from} to ${tab}`).toEqual(expected);
    }
    expect(issuesOf(event('nav', { tab: 'saved', from: 'feed' } as never))).toEqual(['data.tab: one of feed, discover, create, activity, profile, home']);
    expect(issuesOf(event('nav', { tab: 'feed' } as never))).toEqual(['data.from: required']);
    expect(issuesOf(event('nav', { tab: 'feed', from: 'profile', via: 'bar' } as never))).toEqual(['data.via: not a field of nav']);
    expect(eventBytes(event('nav')), 'the largest nav').toBeLessThanOrEqual(EVENT_MAX_BYTES - 100);
  });

  it('play-exit takes the reason back (step 18: the grid’s Back), and still no unknown reason', () => {
    expect(issuesOf(event('play-exit', { reason: 'back', secondsPlayed: 3.2, exitSecond: 3, swipeOutUnder5s: true }))).toEqual([]);
    expect(issuesOf(event('play-exit', { reason: 'home', secondsPlayed: 1, exitSecond: 1 } as never))).toEqual(['data.reason: one of swipe, handle, escape, next, over, back']);
  });

  it('measures UTF-8 bytes, not characters', () => {
    expect(eventBytes({ a: 'é' })).toBe(JSON.stringify({ a: 'é' }).length + 1);
  });

  it('rejects unknown names, unknown fields and wrong types', () => {
    expect(issuesOf(event('purchase' as EventName, {} as never))).toEqual([expect.stringMatching(/^name:/)]);
    expect(issuesOf(event('skip', { seconds: 1, swipe: true } as never))).toEqual(['data.swipe: not a field of skip']);
    expect(issuesOf(event('skip', { seconds: '1' } as never))).toEqual(['data.seconds: a finite number']);
    expect(issuesOf(event('skip', { seconds: Number.NaN }))).toEqual(['data.seconds: a finite number']);
    expect(issuesOf(event('skip', {} as never))).toEqual(['data.seconds: required']);
    expect(issuesOf(event('impression', { position: 1.5 }))).toEqual(['data.position: a whole number']);
    expect(issuesOf(event('impression', { position: 3, slot: 'promoted' } as never))).toEqual(['data.slot: one of ranked, explore, opening, linked']);
    expect(issuesOf(event('impression', { position: 3, score: -1 }))).toEqual(['data.score: between 0 and 1000']);
    expect(issuesOf(event('preview-watch', { kind: 'gif', seconds: 1, ratio: 2, ended: 'left' } as never))).toEqual(['data.kind: one of clip, live, poster', 'data.ratio: between 0 and 1']);
    expect(issuesOf(event('play-exit', { reason: 'quit', secondsPlayed: 1, exitSecond: 1 } as never))).toEqual(['data.reason: one of swipe, handle, escape, next, over, back']);
    expect(issuesOf(event('play-start', [] as never))).toEqual(['data: an object']);
    expect(eventDataIssues('welcome-play', { extra: 1 })).toEqual(['data.extra: not a field of welcome-play']);
  });

  it('writes flags only when true: false is an issue, undefined is absent', () => {
    expect(flag(true)).toBe(true);
    expect(flag(false)).toBeUndefined();
    expect(issuesOf(event('skip', { seconds: 0.4, under1s: flag(true) }))).toEqual([]);
    expect(issuesOf(event('skip', { seconds: 4, under1s: flag(false) }))).toEqual([]);
    expect(issuesOf(event('skip', { seconds: 4, under1s: false } as never))).toEqual(['data.under1s: a flag is true or absent']);
  });

  it('checks the envelope: version, ids, time, who, session, game and nothing else', () => {
    expect(issuesOf(event('replay', {}, { v: 2 }))).toEqual(['v: 1']);
    expect(issuesOf(event('replay', {}, { id: 'short' }))).toEqual([expect.stringMatching(/^id:/)]);
    expect(issuesOf(event('replay', {}, { at: 0 }))).toEqual(['at: epoch milliseconds']);
    expect(issuesOf(event('replay', {}, { at: 1.5 }))).toEqual(['at: epoch milliseconds']);
    expect(issuesOf(event('replay', {}, { who: '' }))).toEqual([expect.stringMatching(/^who:/)]);
    expect(issuesOf(event('replay', {}, { who: 'someone@example.com' })), 'an email is not a guest id').toEqual([expect.stringMatching(/^who:/)]);
    expect(issuesOf(event('replay', {}, { session: undefined }))).toEqual([expect.stringMatching(/^session:/)]);
    expect(issuesOf(event('replay', {}, { game: 'has space' }))).toEqual([expect.stringMatching(/^game:/)]);
    expect(issuesOf(event('replay', {}, { tags: ['a'] }))).toEqual(['tags: not an envelope field']);
    expect(issuesOf(null)).toEqual(['event: an object']);
    expect(issuesOf('event')).toEqual(['event: an object']);
  });

  it('rejects an event over the byte budget even when every field is valid', () => {
    const long = event('play-exit', SAMPLES['play-exit'], { game: 'g'.repeat(64), template: 't'.repeat(32) });
    expect(eventBytes(long)).toBeGreaterThan(EVENT_MAX_BYTES);
    expect(issuesOf(long)).toEqual([expect.stringMatching(/over the 300-byte budget/)]);
  });

  it('narrows the data by the name', () => {
    const check = validateEvent(event('play-exit'));
    if (!check.ok) throw new Error(check.issues.join('; '));
    const seen: SapEvent = check.event;
    if (seen.name === 'play-exit') expect(seen.data.secondsPlayed).toBe(9999.9);
    else throw new Error('expected play-exit');
  });
});
