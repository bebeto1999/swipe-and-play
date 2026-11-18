import { describe, expect, it } from 'vitest';
import {
  CHALLENGE_ACTS,
  CHALLENGE_ID_LENGTH,
  CHALLENGE_OUTCOMES,
  CHALLENGE_TARGET_MAX,
  CHALLENGE_TOKEN_MAX_LENGTH,
  CHALLENGE_TOKEN_VERSION,
  challengeCheck,
  challengeOutcome,
  createChallenge,
  decodeChallenge,
  encodeChallenge,
  isChallengeTarget,
  randomChallengeId,
  type Challenge,
} from './challenge';

// The challenge token (step 31): `v1.<game>.<target>.<id>.<issued>.<check>`, readable, tamper-evident
// against casual edits only (a truncated, salted SHA-256: the salt is public).

const AT = 1_763_500_000_000; // whole seconds
const DUNE: Challenge = { game: 'dune-dash', target: 1240, id: 'Ab3_x-', issuedAt: AT };
// Pinned with Node's own SHA-256 when the format was made: a change to the format must be a new version.
const DUNE_TOKEN = 'v1.dune-dash.1240.Ab3_x-.t5xxb4.Q7aNl4XJ';

/** The token with one of its six dot-separated fields replaced (the game is field 1; it has no dot here). */
const withField = (token: string, index: number, value: string) => {
  const parts = token.split('.');
  parts[index] = value;
  return parts.join('.');
};

describe('the challenge token (step 31)', () => {
  it('is readable and pinned: version, game, target, id, issue time (base 36 seconds), check', () => {
    expect(encodeChallenge(DUNE)).toBe(DUNE_TOKEN);
    expect(encodeChallenge({ game: 'neon-metronome', target: 0, id: 'AAAAAA', issuedAt: AT })).toBe('v1.neon-metronome.0.AAAAAA.t5xxb4.I55h0Zoa');
    expect(CHALLENGE_TOKEN_VERSION).toBe('v1');
    expect(DUNE_TOKEN.split('.')[5]).toBe(challengeCheck('v1.dune-dash.1240.Ab3_x-.t5xxb4'));
  });

  it('round-trips, including a target of 0, negative and the largest targets, a game id with dots, and a token for its own game', () => {
    for (const challenge of [
      DUNE,
      { ...DUNE, target: 0 },
      { ...DUNE, target: -45 },
      { ...DUNE, target: CHALLENGE_TARGET_MAX },
      { ...DUNE, target: -CHALLENGE_TARGET_MAX },
      { ...DUNE, game: 'studio.v2:pop-parade' },
      { ...DUNE, game: 'a'.repeat(64), issuedAt: 0 },
    ]) {
      const token = encodeChallenge(challenge);
      expect(token.length).toBeLessThanOrEqual(CHALLENGE_TOKEN_MAX_LENGTH);
      expect(decodeChallenge(token)).toEqual({ ok: true, challenge });
      expect(decodeChallenge(token, challenge.game)).toEqual({ ok: true, challenge });
    }
  });

  it('detects an edit of every field: the game, the target, the id, the issue time and the check itself', () => {
    const edits: [number, string][] = [
      [1, 'neon-metronome'],
      [2, '9999'],
      [2, '1241'],
      [3, 'Ab3_x_'],
      [4, 't5xxb5'],
      [5, 'Q7aNl4XK'],
      [5, 'AAAAAAAA'],
    ];
    for (const [index, value] of edits) expect(decodeChallenge(withField(DUNE_TOKEN, index, value)), `field ${index} = ${value}`).toEqual({ ok: false, problem: 'checksum' });
    // A dot inserted into the game moves nothing else: still the check that catches it.
    expect(decodeChallenge(DUNE_TOKEN.replace('dune-dash', 'dune.dash'))).toEqual({ ok: false, problem: 'checksum' });
  });

  it('refuses a token for another game than the link’s, even with a sound check', () => {
    expect(decodeChallenge(DUNE_TOKEN, 'neon-metronome')).toEqual({ ok: false, problem: 'game' });
    expect(decodeChallenge(DUNE_TOKEN, null).ok, 'no game to compare: the token alone').toBe(true);
  });

  it('reads only the versions it knows: a v2 is a version problem, anything else malformed', () => {
    expect(decodeChallenge(withField(DUNE_TOKEN, 0, 'v2'))).toEqual({ ok: false, problem: 'version' });
    expect(decodeChallenge(withField(DUNE_TOKEN, 0, 'v0'))).toEqual({ ok: false, problem: 'version' });
    expect(decodeChallenge('v2.anything-at-all')).toEqual({ ok: false, problem: 'version' });
    expect(decodeChallenge(withField(DUNE_TOKEN, 0, 'V1'))).toEqual({ ok: false, problem: 'malformed' });
    expect(decodeChallenge(DUNE_TOKEN.slice(3))).toEqual({ ok: false, problem: 'malformed' });
  });

  it('never throws on malformed input: wrong types, sizes, characters, leading zeros, minus zero, numbers out of range', () => {
    const malformed: unknown[] = [
      undefined,
      null,
      1240,
      {},
      '',
      'seed',
      'v1',
      'v1.dune-dash.1240',
      `${DUNE_TOKEN}.extra`.replace('v1.dune-dash', 'v1'),
      `v1.${'a'.repeat(CHALLENGE_TOKEN_MAX_LENGTH)}.1.AAAAAA.1.AAAAAAAA`,
      DUNE_TOKEN.replace('dune-dash', 'dune dash'),
      DUNE_TOKEN.replace('dune-dash', 'dune%2Ddash'),
      DUNE_TOKEN.replace('dune-dash', '-dune-dash'),
      withField(DUNE_TOKEN, 2, '01240'),
      withField(DUNE_TOKEN, 2, '-0'),
      withField(DUNE_TOKEN, 2, '+1240'),
      withField(DUNE_TOKEN, 2, '1e3'),
      withField(DUNE_TOKEN, 2, String(CHALLENGE_TARGET_MAX + 1)),
      withField(DUNE_TOKEN, 2, ''),
      withField(DUNE_TOKEN, 3, 'Ab3_x'),
      withField(DUNE_TOKEN, 3, 'Ab3_x-y'),
      withField(DUNE_TOKEN, 4, 'T5XXB4'),
      withField(DUNE_TOKEN, 4, '0t5xxb4'),
      withField(DUNE_TOKEN, 4, '123456789'),
      withField(DUNE_TOKEN, 5, 'Q7aNl4X'),
      withField(DUNE_TOKEN, 5, 'Q7aNl4XJ='),
    ];
    for (const token of malformed) expect(decodeChallenge(token), JSON.stringify(token)).toEqual({ ok: false, problem: 'malformed' });
  });

  it('encodes only what a token can carry: a game id, a whole target within range, a six-character id', () => {
    expect(() => encodeChallenge({ ...DUNE, game: '' })).toThrow(RangeError);
    expect(() => encodeChallenge({ ...DUNE, game: 'dune dash' })).toThrow(RangeError);
    expect(() => encodeChallenge({ ...DUNE, target: 1.5 })).toThrow(RangeError);
    expect(() => encodeChallenge({ ...DUNE, target: Number.NaN })).toThrow(RangeError);
    expect(() => encodeChallenge({ ...DUNE, target: CHALLENGE_TARGET_MAX + 1 })).toThrow(RangeError);
    expect(() => encodeChallenge({ ...DUNE, id: 'short' })).toThrow(RangeError);
    expect(() => encodeChallenge({ ...DUNE, issuedAt: -1000 })).toThrow(RangeError);
    expect(isChallengeTarget(0)).toBe(true);
    expect(isChallengeTarget(-3)).toBe(true);
    expect(isChallengeTarget(2.5)).toBe(false);
    expect(isChallengeTarget('3')).toBe(false);
  });

  it('makes a challenge now: a random id, the time to the second', () => {
    const made = createChallenge({ game: 'dune-dash', target: 7, now: AT + 999, id: 'zzzzzz' });
    expect(made).toEqual({ game: 'dune-dash', target: 7, id: 'zzzzzz', issuedAt: AT });
    const random = createChallenge({ game: 'dune-dash', target: 7 });
    expect(random.id).toMatch(new RegExp(`^[A-Za-z0-9_-]{${CHALLENGE_ID_LENGTH}}$`));
    expect(Math.abs(random.issuedAt - Date.now())).toBeLessThan(5000);
    expect(() => createChallenge({ game: 'dune-dash', target: 0.5 })).toThrow(RangeError);
    expect(randomChallengeId((bytes) => bytes.fill(255))).toBe('______');
    expect(randomChallengeId((bytes) => bytes.fill(64))).toBe('AAAAAA');
    expect(new Set(Array.from({ length: 50 }, () => randomChallengeId())).size).toBe(50);
  });

  it('compares a run with the target: higher beats, equal ties, lower misses, a target of 0 included', () => {
    expect(challengeOutcome(1240, 1300)).toBe('beat');
    expect(challengeOutcome(1240, 1240)).toBe('tied');
    expect(challengeOutcome(1240, 900)).toBe('missed');
    expect(challengeOutcome(0, 1)).toBe('beat');
    expect(challengeOutcome(0, 0)).toBe('tied');
    expect(challengeOutcome(0, -1)).toBe('missed');
    expect(CHALLENGE_ACTS).toEqual(expect.arrayContaining([...CHALLENGE_OUTCOMES, 'sent', 'opened', 'invalid']));
  });
});
