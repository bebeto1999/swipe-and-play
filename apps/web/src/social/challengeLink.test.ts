import { setLanguage } from '@sap/shared/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeChallenge, encodeChallenge, type Challenge } from '@sap/shared';
import { named, testTracker } from '../test/events';
import {
  CHALLENGE_PARAM,
  SEED_TARGET,
  canChallenge,
  challengeBestLabel,
  challengeSentData,
  challengeText,
  challengeUrl,
  formatScore,
  keepsScore,
  outcomeLine,
  readChallengeLink,
  sendChallenge,
  shareChallenge,
  targetLabel,
  trackChallengeArrival,
} from './challengeLink';
import { createChallengesStore } from './challenges';
import { COPY_BY_HAND, LINK_COPIED, arrivalOf, type ShareEnv } from './share';

// Friend challenges in the web app (step 31): the link, reading it on arrival, the texts, and the send.

const ORIGIN = 'https://swipe.test';
const DUNE: Challenge = { game: 'dune-dash', target: 1240, id: 'Ab3_x-', issuedAt: 1_763_500_000_000 };
const TOKEN = encodeChallenge(DUNE);
const abort = () => Object.assign(new Error('dismissed'), { name: 'AbortError' });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the challenge link (step 31)', () => {
  it('is /?g=<game>&c=<token>&s=challenge on the feed’s origin, and says it came from a challenge', () => {
    const url = new URL(challengeUrl(DUNE, ORIGIN));
    expect(url.origin + url.pathname).toBe(`${ORIGIN}/`);
    expect([...url.searchParams.keys()]).toEqual(['g', CHALLENGE_PARAM, 's']);
    expect(url.searchParams.get('g')).toBe('dune-dash');
    expect(url.searchParams.get('c')).toBe(TOKEN);
    expect(url.search, 'the token needs no escaping').toContain(`c=${TOKEN}`);
    expect(arrivalOf(url.search)).toBe('challenge');
  });

  it('carries no personal data: the game, the score, a random id and a time', () => {
    const url = challengeUrl(DUNE, ORIGIN);
    expect(url).toBe(`${ORIGIN}/?g=dune-dash&c=v1.dune-dash.1240.Ab3_x-.t5xxb4.Q7aNl4XJ&s=challenge`);
  });

  it('from an app in French it says so, and reads the same (2026-12-29)', () => {
    setLanguage('fr', {});
    const url = new URL(challengeUrl(DUNE, ORIGIN));
    setLanguage('en');
    expect(url.toString()).toBe(`${challengeUrl(DUNE, ORIGIN)}&l=fr`);
    expect(readChallengeLink(url.search)).toEqual({ status: 'valid', challenge: DUNE });
  });

  it('reads a sound token for its own game, and refuses an edited, malformed or misplaced one', () => {
    expect(readChallengeLink(`?g=dune-dash&c=${TOKEN}&s=challenge`)).toEqual({ status: 'valid', challenge: DUNE });
    expect(readChallengeLink('?g=dune-dash')).toEqual({ status: 'none' });
    expect(readChallengeLink(`?g=dune-dash&c=${TOKEN.replace('1240', '9999')}`)).toEqual({ status: 'invalid', problem: 'checksum' });
    expect(readChallengeLink('?g=dune-dash&c=hello')).toEqual({ status: 'invalid', problem: 'malformed' });
    expect(readChallengeLink('?g=dune-dash&c=')).toEqual({ status: 'invalid', problem: 'malformed' });
    expect(readChallengeLink(`?g=neon-metronome&c=${TOKEN}`), 'pasted onto another game').toEqual({ status: 'invalid', problem: 'game' });
    expect(readChallengeLink(`?c=${TOKEN}`), 'no game in the link').toEqual({ status: 'invalid', problem: 'game' });
    expect(readChallengeLink(`?g=dune-dash&c=${TOKEN.replace('v1.', 'v9.')}`)).toEqual({ status: 'invalid', problem: 'version' });
  });

  it('takes c=seed as a valid challenge only where seeds are allowed (dev and the design lint’s build)', () => {
    expect(readChallengeLink('?g=dune-dash&c=seed')).toEqual({ status: 'invalid', problem: 'malformed' });
    const seeded = readChallengeLink('?g=dune-dash&c=seed', { seedAllowed: true, now: DUNE.issuedAt });
    expect(seeded.status).toBe('valid');
    if (seeded.status !== 'valid') return;
    expect(seeded.challenge).toMatchObject({ game: 'dune-dash', target: SEED_TARGET, issuedAt: DUNE.issuedAt });
    expect(decodeChallenge(encodeChallenge(seeded.challenge), 'dune-dash').ok, 'made with the real codec').toBe(true);
    expect(readChallengeLink('?c=seed', { seedAllowed: true }).status, 'a seed needs a game').toBe('invalid');
  });

  it('speaks in the app’s voice: grouped numbers, Beat 1,240, Beat my 1,240 on Dune Dash, and how a run did', () => {
    expect(formatScore(1240)).toBe('1,240');
    expect(formatScore(0)).toBe('0');
    expect(formatScore(-1500)).toBe('-1,500');
    expect(targetLabel(1240)).toBe('Beat 1,240');
    expect(targetLabel(0)).toBe('Beat 0');
    expect(challengeText(1240, 'Dune Dash')).toBe('Beat my 1,240 on Dune Dash');
    expect(outcomeLine('beat', 1240)).toBe('You beat your friend’s 1,240.');
    expect(outcomeLine('tied', 0)).toBe('You tied your friend’s 0.');
    expect(outcomeLine('missed', 1240)).toBe('Not this time: your friend’s 1,240 still stands.');
    expect(challengeBestLabel('Dune Dash', 1240)).toBe('Challenge a friend to beat your 1,240 on Dune Dash');
  });

  it('offers a challenge only for a game that keeps score and a whole score: engine games always, a build once it sent sap:score', () => {
    expect(keepsScore({}, false)).toBe(true);
    expect(keepsScore({ source: 'engine' }, false)).toBe(true);
    expect(keepsScore({ source: 'submitted' }, false)).toBe(false);
    expect(keepsScore({ source: 'licensed' }, true)).toBe(true);
    expect(canChallenge({}, 0, false), 'a score of 0 is a score').toBe(true);
    expect(canChallenge({}, undefined, false)).toBe(false);
    expect(canChallenge({}, 2.5, false)).toBe(false);
    expect(canChallenge({ source: 'submitted' }, 12, false)).toBe(false);
    expect(canChallenge({ source: 'submitted' }, 12, true)).toBe(true);
  });

  it('logs a send like a share: native, cancelled, link; nothing when no copy worked', () => {
    expect(challengeSentData('shared', 5)).toEqual({ act: 'sent', target: 5, via: 'native' });
    expect(challengeSentData('cancelled', 5)).toEqual({ act: 'sent', target: 5, via: 'native', cancelled: true });
    expect(challengeSentData('copied', 0)).toEqual({ act: 'sent', target: 0, via: 'link' });
    expect(challengeSentData('failed', 5)).toBeNull();
  });
});

describe('a challenge on arrival (step 31)', () => {
  it('is kept and logged as opened once per tracker and only when new to the device; one that does not read is logged as invalid, app-level', () => {
    const challenges = createChallengesStore({ storage: null, owner: () => 'guest-1' });
    const events = testTracker();
    trackChallengeArrival(events, { status: 'valid', challenge: DUNE }, challenges);
    trackChallengeArrival(events, { status: 'valid', challenge: DUNE }, challenges); // React's development double effect
    expect(named(events.recent(), 'challenge').map((e) => [e.game, e.data])).toEqual([['dune-dash', { act: 'opened', target: 1240 }]]);
    expect(challenges.get('received', DUNE.id)).toMatchObject({ target: 1240, tries: 0 });
    const later = testTracker();
    trackChallengeArrival(later, { status: 'valid', challenge: DUNE }, challenges);
    expect(named(later.recent(), 'challenge'), 'opened before on this device').toEqual([]);
    const tampered = testTracker();
    trackChallengeArrival(tampered, { status: 'invalid', problem: 'checksum' }, challenges);
    trackChallengeArrival(tampered, { status: 'invalid', problem: 'checksum' }, challenges);
    expect(named(tampered.recent(), 'challenge').map((e) => [e.game, e.data])).toEqual([[undefined, { act: 'invalid' }]]);
    const plain = testTracker();
    trackChallengeArrival(plain, { status: 'none' }, challenges);
    expect(plain.recent()).toEqual([]);
  });
});

describe('sending a challenge (step 31)', () => {
  const game = { id: 'dune-dash', title: 'Dune Dash', template: 'runner' };
  const setup = (env: ShareEnv) => {
    const events = testTracker();
    const challenges = createChallengesStore({ storage: null, owner: () => 'guest-1' });
    const notes: string[] = [];
    const send = (target: number) => sendChallenge(game, target, { env, events, challenges, onNote: (note) => notes.push(note.text), origin: ORIGIN });
    return { events, challenges, notes, send };
  };

  it('hands the sheet the voice line and a fresh link, synchronously from the tap', async () => {
    const share = vi.fn(async (_data: ShareData) => {});
    const { challenge, result } = shareChallenge(game, 1240, { share }, ORIGIN);
    expect(share, 'nothing awaited before the sheet').toHaveBeenCalledTimes(1);
    const data = share.mock.calls[0]?.[0] as ShareData;
    expect(data.title).toBe('Dune Dash');
    expect(data.text).toBe('Beat my 1,240 on Dune Dash');
    expect(data.url).toBe(challengeUrl(challenge, ORIGIN));
    expect(challenge).toMatchObject({ game: 'dune-dash', target: 1240 });
    expect(await result).toEqual({ outcome: 'shared', url: data.url });
  });

  it('copies the link where there is no sheet: Link copied, the sent challenge kept, challenge sent via link', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    const { events, challenges, notes, send } = setup({ writeText });
    expect(await send(0)).toBe('copied');
    const url = writeText.mock.calls[0]?.[0] ?? '';
    const token = new URL(url).searchParams.get('c');
    const read = decodeChallenge(token, 'dune-dash');
    expect(read.ok && read.challenge.target, 'a target of 0 travels like any other').toBe(0);
    expect(notes).toEqual([LINK_COPIED]);
    expect(named(events.recent(), 'challenge').map((e) => [e.game, e.template, e.data])).toEqual([['dune-dash', 'runner', { act: 'sent', target: 0, via: 'link' }]]);
    expect(challenges.list()).toEqual([expect.objectContaining({ kind: 'sent', game: 'dune-dash', target: 0, id: read.ok ? read.challenge.id : '' })]);
  });

  it('a dismissed sheet is the player’s answer: logged as cancelled, nothing kept, no note, no copy', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    const { events, challenges, notes, send } = setup({ share: async () => Promise.reject(abort()), writeText });
    expect(await send(7)).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
    expect(named(events.recent(), 'challenge').map((e) => e.data)).toEqual([{ act: 'sent', target: 7, via: 'native', cancelled: true }]);
    expect(challenges.list()).toEqual([]);
    expect(notes).toEqual([]);
  });

  it('when nothing copies, the link is shown to copy by hand and kept, but not logged as sent', async () => {
    const { events, challenges, notes, send } = setup({ copyByHand: () => false });
    expect(await send(3)).toBe('failed');
    expect(notes[0]?.startsWith(`${COPY_BY_HAND} ${ORIGIN}/?g=dune-dash&c=v1.dune-dash.3.`)).toBe(true);
    expect(named(events.recent(), 'challenge')).toEqual([]);
    expect(challenges.list()).toHaveLength(1);
  });
});
