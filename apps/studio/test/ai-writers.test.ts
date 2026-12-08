/**
 * Describe-a-behaviour and words-to-rules through the /api/ai pass-through (src/ai/client.ts): the
 * studio's own prompts go out, the structured answers come back in the project's shapes, and the
 * offline writer steps in when the AI is not set up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newObject, newProject } from '@sap/mminer/core/defaults';
import { behaviourRequest, quotaRemaining, writeBehaviour, writeRules, WRITE_TOKENS } from '@/ai/client';
import { setAiSession } from '@/ai/claude';
import { aiMode, aiTokensLeft } from '@/studio/store';
import { stubClaude, systemText } from './helpers/fake-claude';

const p = newProject('Writers', '3d');
const scene = p.scenes[0];
const ball = newObject('primitive', 'Ball');
scene.objects.push(ball);

describe('AI writers through the pass-through', () => {
  beforeEach(() => { aiMode.value = 'claude'; });
  afterEach(() => { vi.unstubAllGlobals(); aiMode.value = 'unknown'; });

  it('writes a behaviour from the words, with "no limit" settings left open', async () => {
    const posted = stubClaude(() => ({ text: JSON.stringify({
      name: 'Bounce', steps: ['It hops.'], source: 'behaviour("Bounce", { update() {} })', notes: [], needsBuiltins: [], understood: true,
      settings: [{ key: 'height', label: 'Height', value: 2, min: 0, max: null, step: null, unit: 'm' }],
    }) }));
    const r = await writeBehaviour(behaviourRequest(p, scene, ball, 'make it bounce'));
    expect(r.from).toBe('claude');
    expect(r.name).toBe('Bounce');
    expect(r.settings).toEqual([{ key: 'height', label: 'Height', value: 2, min: 0, max: undefined, step: undefined, unit: 'm' }]);
    expect(systemText(posted[0].body)).toMatch(/You write behaviours for mMiner/);
    const user = (posted[0].body.messages as Array<{ content: string }>)[0].content;
    expect(user).toMatch(/The creator wrote: """make it bounce"""/);
    expect(user).toMatch(/Write the behaviour for Ball\./);
  });

  it('turns rule params from key/value pairs back into the project\'s params', async () => {
    stubClaude(() => ({ text: JSON.stringify({
      rules: [{ name: 'Coin', group: null, when: [{ type: 'collide', params: [{ key: 'a', value: 'Ball' }, { key: 'b', value: 'tag:coin' }] }], then: [{ type: 'addVar', params: [{ key: 'name', value: 'score' }, { key: 'value', value: 1 }] }] }],
      steps: ['When the ball hits a coin, score goes up.'], notes: [],
    }) }));
    const r = await writeRules({ words: 'ball hits coin adds a point', scene: { name: scene.name, about: '', mode: '3d', objects: [], variables: [], rules: [] }, scenes: [scene.name], screens: [] });
    expect(r.from).toBe('claude');
    expect(r.rules).toHaveLength(1);
    expect(r.rules[0]).toMatchObject({ name: 'Coin', on: true, words: 'ball hits coin adds a point', when: [{ type: 'collide', params: { a: 'Ball', b: 'tag:coin' } }], then: [{ type: 'addVar', params: { name: 'score', value: 1 } }] });
    expect(r.rules[0].group).toBeUndefined();
  });

  it('hands over to the offline writer when the pass-through has no key', async () => {
    stubClaude(() => ({ status: 503, error: { error: 'no-key', message: 'No key set.' } }));
    const r = await writeBehaviour(behaviourRequest(p, scene, ball, 'spin around'));
    expect(r.from).toBe('offline');
    expect(aiMode.value).toBe('offline');
  });

  it('says why when signed out, out of AI for the day or unreachable, with no stand-in script', async () => {
    stubClaude(() => ({ status: 401, error: { error: 'session', message: 'Sign in to use the AI.' } }));
    await expect(writeBehaviour(behaviourRequest(p, scene, ball, 'spin around'))).rejects.toMatchObject({ kind: 'signin', message: 'Sign in to use the AI.' });
    stubClaude(() => ({ status: 429, error: { error: 'limit', message: 'Your AI for today is used up.' } }));
    await expect(writeRules({ words: 'tap adds a point', scene: { name: scene.name, about: '', mode: '3d', objects: [], variables: [], rules: [] }, scenes: [], screens: [] })).rejects.toMatchObject({ kind: 'quota' });
    stubClaude(() => ({ status: 502, error: { error: 'unavailable', message: 'The AI could not be reached.' } }));
    await expect(writeBehaviour(behaviourRequest(p, scene, ball, 'spin around'))).rejects.toMatchObject({ kind: 'network' });
    expect(aiMode.value).toBe('claude');
  });

  it('sends the account\'s session and counts what Swipe & Play says is left today', async () => {
    setAiSession(async () => 'access-token-1');
    try {
      const posted = stubClaude(() => ({ text: JSON.stringify({ name: 'Spin', steps: [], source: 'behaviour("Spin", { update() {} })', notes: [], needsBuiltins: [], understood: true, settings: [] }), left: '40000' }));
      await writeBehaviour(behaviourRequest(p, scene, ball, 'spin around'));
      expect(posted[0].headers.authorization).toBe('Bearer access-token-1');
      expect(aiTokensLeft.value).toBe(40000);
      expect(quotaRemaining()).toBe(Math.floor(40000 / WRITE_TOKENS));
      // The account's own limit: "0" left, the message shown as it came.
      stubClaude(() => ({ status: 429, error: { error: 'limit', message: 'Your AI for today is used up.' }, left: '0' }));
      await expect(writeBehaviour(behaviourRequest(p, scene, ball, 'spin around'))).rejects.toMatchObject({ kind: 'quota' });
      expect(aiTokensLeft.value).toBe(0);
      // With nothing left the offline writer answers, without asking.
      const again = stubClaude(() => ({ text: '{}' }));
      const r = await writeBehaviour(behaviourRequest(p, scene, ball, 'spin around'));
      expect(r.from).toBe('offline');
      expect(r.notes[0]).toMatch(/used up; it comes back after midnight UTC/);
      expect(again).toHaveLength(0);
    } finally {
      setAiSession(null);
      aiTokensLeft.value = null;
    }
  });
});
