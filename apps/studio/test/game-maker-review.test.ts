/**
 * The AI game maker's pipeline: design → build → test → screenshots → AI review → polish, keeping the
 * best version, and no template fallback when the AI is offline. Claude is a fake pass-through
 * (test/helpers/fake-claude.ts): each step is one streamed answer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildsLeft, makeGame, MakerError, clarify, PLAN_TOKENS } from '@/ai/game-maker';
import { offlineChoice, offlinePlan } from '@/ai/offline-games';
import type { GamePlan } from '@/ai/game-plan';
import { aiMode, aiTokensLeft } from '@/studio/store';
import { stubClaude, systemText, type Posted } from './helpers/fake-claude';

const planA = offlinePlan(offlineChoice('a fishing game', []));
const planB: GamePlan = { ...planA, title: 'Polished', pitch: 'polished once' };
const planC: GamePlan = { ...planA, title: 'Polished twice', pitch: 'polished twice' };

type Review = { score: number; verdict: string; problems: string[]; changed: boolean; plan: GamePlan | null };
const isReview = (p: Posted) => /REVIEWER and POLISHER/.test(systemText(p.body));
/** The review request's user content: text blocks and screenshots. */
const content = (p: Posted) => (p.body.messages as Array<{ content: Array<{ type: string; text?: string }> }>)[0].content;
function fakeServer(reviews: Review[]) {
  return stubClaude((body, p) => {
    if (isReview(p)) {
      const r = reviews.shift()!;
      return { text: JSON.stringify({ ...r, improvements: r.changed ? 'better' : '' }) };
    }
    return { text: JSON.stringify(planA) };
  });
}

const shot = (label: string) => ({ label, scene: 'Play', dataUrl: 'data:image/jpeg;base64,AAAA' });
const looker = async () => ({ shots: [shot('Start'), shot('Play')], findings: [] as string[] });
const tester = async () => ({ ok: true, errors: [] as string[], summary: 'played', findings: [] as string[] });

describe('makeGame with the review loop', () => {
  beforeEach(() => { aiMode.value = 'claude'; });
  afterEach(() => { vi.unstubAllGlobals(); aiMode.value = 'unknown'; });

  it('sends screenshots to the review and keeps the polished version that scores better', async () => {
    const posted = fakeServer([
      { score: 5, verdict: 'Plain.', problems: ['dull'], changed: true, plan: planB },
      { score: 8, verdict: 'Much better.', problems: ['small thing'], changed: true, plan: planC },
    ]);
    const stages: string[] = [];
    const r = await makeGame('a fishing game', [], null, { tester, looker, onProgress: (p) => stages.push(p.stage) });
    const reviews = posted.filter(isReview);
    expect(reviews).toHaveLength(2);
    expect(content(reviews[0]).filter((b) => b.type === 'image')).toHaveLength(2);
    expect(content(reviews[0])[0].text).toMatch(/review round 1/);
    expect(content(reviews[1])[0].text).toMatch(/review round 2/);
    // The design went first, as one streamed answer with the capability sheet cached.
    expect(isReview(posted[0])).toBe(false);
    expect((posted[0].body.system as Array<{ cache_control?: unknown }>)[1].cache_control).toBeTruthy();
    // The second polish (unscored, checks not worse) counts as its parent's score + 1: it is kept.
    expect(r.plan.title).toBe('Polished twice');
    expect(r.repaired).toBe(true);
    expect(r.rounds).toBe(2);
    expect(r.review?.score).toBe(9);
    expect(r.shots).toHaveLength(2);
    expect(stages).toContain('look');
    expect(stages).toContain('review');
    expect(stages.at(-1)).toBe('done');
  }, 30000);

  it('stops when the reviewer is happy and keeps the first version', async () => {
    fakeServer([{ score: 9, verdict: 'Great.', problems: [], changed: false, plan: null }]);
    const r = await makeGame('a fishing game', [], null, { tester, looker });
    expect(r.plan.title).toBe(planA.title);
    expect(r.repaired).toBe(false);
    expect(r.rounds).toBe(1);
    expect(r.review?.verdict).toBe('Great.');
  }, 30000);

  it('keeps the earlier version when a polish scores worse', async () => {
    fakeServer([
      { score: 7, verdict: 'Good.', problems: [], changed: true, plan: planB },
      { score: 4, verdict: 'Worse.', problems: [], changed: false, plan: null },
    ]);
    const r = await makeGame('a fishing game', [], null, { tester, looker });
    expect(r.plan.title).toBe(planA.title);
    expect(r.review?.score).toBe(7);
  }, 30000);

  it('drops a polish that breaks the game', async () => {
    fakeServer([{ score: 6, verdict: 'Ok.', problems: [], changed: true, plan: planB }]);
    let calls = 0;
    const flaky = async () => (++calls === 1 ? { ok: true, errors: [], summary: 'played', findings: [] } : { ok: false, errors: ['boom'], summary: 'broke', findings: [] });
    const r = await makeGame('a fishing game', [], null, { tester: flaky, looker, rounds: 1 });
    expect(r.plan.title).toBe(planA.title);
    expect(r.test.ok).toBe(true);
  }, 30000);

  it('builds nothing without the AI (no template fallback)', async () => {
    aiMode.value = 'offline';
    await expect(makeGame('a fishing game', [], null, { tester, looker })).rejects.toBeInstanceOf(MakerError);
    await expect(clarify('a fishing game', [], false)).rejects.toMatchObject({ kind: 'offline' });
  });
});

describe('the steps as streamed answers', () => {
  beforeEach(() => { aiMode.value = 'claude'; });
  afterEach(() => { vi.unstubAllGlobals(); aiMode.value = 'unknown'; });

  it('clarify asks with the idea, an open-request pick and the sheet, and reads the questions', async () => {
    const options = [{ id: 'a', label: 'Cartoon', detail: 'flat', emoji: '🎨' }, { id: 'b', label: '3D world', detail: 'deep', emoji: '🧊' }];
    const posted = stubClaude(() => ({ text: JSON.stringify({ ready: false, understood: 'A fishing game', questions: [{ id: 'q1', question: 'Which look?', why: 'mood', options, recommended: 'b' }], outline: null }) }));
    const r = await clarify('a fishing game', [], false);
    expect(r.ready).toBe(false);
    expect(r.questions[0].recommended).toBe('b');
    const user = (posted[0].body.messages as Array<{ content: string }>)[0].content;
    expect(user).toMatch(/a fishing game/);
    expect(user).toMatch(/Open-request pick/);
    expect(systemText(posted[0].body)).toMatch(/game designer inside mMiner/);
    expect(posted[0].body.max_tokens).toBe(16000);
  });

  it('stops the build stream when the creator leaves', async () => {
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => new Promise((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    })));
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 30);
    await expect(makeGame('a fishing game', [], null, { tester, looker, signal: stop.signal })).rejects.toMatchObject({ kind: 'network', message: 'Stopped.' });
  });
});

describe('the account\'s AI for the day (Swipe & Play\'s x-ai-left)', () => {
  beforeEach(() => { aiMode.value = 'claude'; });
  afterEach(() => { vi.unstubAllGlobals(); aiMode.value = 'unknown'; aiTokensLeft.value = null; });

  it('does not start a build or a question round that could not fit in what is left', async () => {
    const posted = fakeServer([]);
    aiTokensLeft.value = PLAN_TOKENS - 1;
    await expect(makeGame('a fishing game', [], null, { tester, looker })).rejects.toMatchObject({ kind: 'quota', code: 'limit' });
    aiTokensLeft.value = 1000;
    await expect(clarify('a fishing game', [], false)).rejects.toMatchObject({ kind: 'quota', code: 'limit' });
    expect(posted).toHaveLength(0);
  });

  it('counts builds left from what past builds really cost', () => {
    expect(buildsLeft(null)).toBeNull();
    expect(buildsLeft(PLAN_TOKENS - 1, [])).toEqual({ n: 0, sure: true });
    expect(buildsLeft(250000, [])).toEqual({ n: 1, sure: false });
    expect(buildsLeft(250000, [40000, 60000, 50000])).toEqual({ n: 5, sure: true });
    expect(buildsLeft(PLAN_TOKENS, [900000])).toEqual({ n: 1, sure: true });
  });

  it('tells a used-up day from too many requests running', async () => {
    aiTokensLeft.value = 250000;
    stubClaude(() => ({ status: 429, error: { error: 'busy', message: 'Your AI requests are all still running. Try again when one has finished.' } }));
    await expect(clarify('a fishing game', [], false)).rejects.toMatchObject({ kind: 'quota', code: 'busy', message: /still running/ });
  });
});
