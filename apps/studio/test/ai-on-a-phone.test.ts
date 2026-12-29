// @vitest-environment jsdom
/**
 * The AI maker on a player's phone (2026-12-28): the screen stays on while a build or a change runs (a phone gone dark cuts
 * the answer's connection), and with a bad line a player never reads the words for the studio on its maker's own computer.
 * The AI itself is never called: makeGame is a promise the test settles.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { readyWords, setLanguage } from '@sap/shared/i18n';
import type { MakeResult } from '@/ai/game-maker';

let made: { done: (r: MakeResult) => void; fail: (e: unknown) => void };
vi.mock('@/ai/game-maker', async (original) => ({
  ...await original<typeof import('@/ai/game-maker')>(),
  makeGame: () => new Promise((done, fail) => { made = { done, fail }; }),
}));
const health = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('@/ai/client', async (original) => ({ ...await original<typeof import('@/ai/client')>(), aiHealth: health }));
const account = vi.hoisted(() => ({ on: true }));
vi.mock('@/studio/account', async (original) => ({ ...await original<typeof import('@/studio/account')>(), accountsOn: () => account.on, accessToken: async () => 'token' }));

sessionStorage.setItem('mminer:create-flow', JSON.stringify({ phase: 'outline', description: 'a fishing game', outline: { title: 'Fishing', pitch: 'Fish.', mode: '2d', howToPlay: [], scenes: [], features: [] } }));

const { FR } = await import('@/i18n/fr');
const { MakerError } = await import('@/ai/game-maker');
const { buildProjectFromPlan } = await import('@/ai/game-plan');
const { offlineChoice, offlinePlan } = await import('@/ai/offline-games');
const store = await import('@/studio/store');
const { CreateWithAIScreen } = await import('@/studio/screens/CreateWithAI');
const { changeFlow, keepAiVersion, openChange, sendChange } = await import('@/studio/change');

const wait = async (ms = 20) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
const plan = offlinePlan(offlineChoice('a fishing game', []));
const result = (): MakeResult => ({ project: buildProjectFromPlan(plan).project, plan, test: { ok: true, summary: '', errors: [], findings: [] }, issues: [], review: null, rounds: 0, repaired: false, shots: [], noEnding: false }) as unknown as MakeResult;

let host: HTMLElement;
let locks: Array<{ held: boolean }>;
const held = () => locks.filter((l) => l.held).length;
/** The page goes behind another app and comes back: the browser lets every lock go by itself. */
function look(state: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
  if (state === 'hidden') for (const l of locks) l.held = false;
  document.dispatchEvent(new Event('visibilitychange'));
}
const press = async (text: string) => { await act(async () => { [...host.querySelectorAll('button')].find((b) => b.textContent!.includes(text))!.click(); }); await wait(); };

beforeEach(async () => {
  locks = [];
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: { request: vi.fn(async () => { const lock = { held: true }; locks.push(lock); return { release: async () => { lock.held = false; } }; }) },
  });
  store.aiMode.value = 'claude';
  account.on = true;
  host = document.createElement('div');
  document.body.append(host);
});
afterEach(() => { render(null, host); host.remove(); store.closeProject(); changeFlow.value = null; setLanguage('en'); delete (navigator as { wakeLock?: unknown }).wakeLock; });

describe('the phone’s screen while the AI works', () => {
  it('stays on through a build, again after the page was hidden, and may sleep once the build stops or is ready', async () => {
    await act(async () => { render(h(CreateWithAIScreen, null), host); });
    await wait();
    expect(held()).toBe(0);
    await press('Build it');
    expect(host.textContent).toContain('Keep Swipe & Play open until your game is ready.');
    expect(host.textContent).not.toMatch(/keeps going/);
    expect(held()).toBe(1);
    look('hidden');
    expect(held()).toBe(0);
    look('visible');
    await wait();
    expect(held()).toBe(1);
    made.fail(new MakerError('', 'network'));
    await wait();
    expect(host.textContent).toContain('Could not reach the AI');
    expect(held()).toBe(0);
    // Nothing is asked for once it is over.
    look('visible');
    await wait();
    expect(held()).toBe(0);

    await press('Try again');
    if (!host.textContent!.includes('Building')) await press('Build it');
    expect(held()).toBe(1);
    made.done(result());
    await wait();
    expect(host.textContent).toContain('is ready');
    expect(held()).toBe(0);
  });

  it('stays on while "Change with AI" works', async () => {
    const p = buildProjectFromPlan(plan).project;
    store.openProject(p, { draft: true, worth: true });
    await keepAiVersion(p, plan, { description: 'a fishing game', answers: [] });
    openChange();
    const sending = sendChange('make it easier', { confirmed: true });
    await wait();
    expect(changeFlow.value?.phase).toBe('working');
    expect(held()).toBe(1);
    made.fail(new MakerError('', 'network'));
    await sending;
    expect(held()).toBe(0);
  });

  it('a browser that cannot, or says no, builds all the same', async () => {
    const { stayAwake } = await import('@/studio/awake');
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { throw new DOMException('battery', 'NotAllowedError'); } } });
    const sleep = stayAwake();
    await wait();
    sleep();
    delete (navigator as { wakeLock?: unknown }).wakeLock;
    expect(() => stayAwake()()).not.toThrow();
  });
});

describe('with a bad line', () => {
  it('a player reads that the AI is not answering, never what a developer would set up', async () => {
    for (const language of ['en', 'fr'] as const) {
      // The words are read as the screens load, so each language loads them again.
      vi.resetModules();
      sessionStorage.clear();
      const i18n = await import('@sap/shared/i18n');
      i18n.setLanguage(language, language === 'fr' ? readyWords(FR) : null);
      const flow = await import('@/studio/ai-flow');
      const maker = await import('@/ai/game-maker');
      const again = await import('@/studio/store');
      const { CreateWithAIScreen: Screen } = await import('@/studio/screens/CreateWithAI');
      const { DescribeScreen } = await import('@/studio/screens/Describe');
      const { offlineBehaviour } = await import('@/ai/offline');
      again.aiMode.value = 'offline';
      for (const what of ['build', 'change'] as const) for (const kind of ['offline', 'network'] as const) {
        const trouble = flow.explainAiError(new maker.MakerError('', kind), what);
        expect(`${trouble.title} ${trouble.text}`).not.toMatch(/npm|\.env/);
      }
      await act(async () => { render(h(Screen, null), host); });
      await wait();
      const note = host.querySelector('.cw-offline-note')!.textContent!;
      expect(note).not.toMatch(/npm|\.env/);
      expect(note).toContain(language === 'fr' ? 'L’IA ne répond pas. Vérifie ta connexion et réessaie.' : 'The AI is not answering. Check your connection and try again.');
      render(null, host);
      // "Describe a behaviour" goes on without the AI: its hint and what its script says are for a player too.
      const p = buildProjectFromPlan(plan).project;
      again.openProject(p, { draft: true });
      const object = again.scene.peek()!.objects[0]!;
      health.mockClear();
      await act(async () => { render(h(DescribeScreen, { objectId: object.id, scriptId: 'new' }), host); });
      expect(health, 'the AI is looked for again').toHaveBeenCalledTimes(1);
      const hints = [...host.querySelectorAll('.mm-hint')].map((x) => x.textContent!).join(' ');
      expect(hints).toContain(language === 'fr' ? 'L’IA ne répond pas. En attendant,' : 'The AI is not answering. Until it does,');
      const script = offlineBehaviour({ words: 'xyzzy plugh', object: { id: object.id, name: object.name, kind: object.kind }, scene: { name: '', objects: [], variables: [], rules: [] } } as never);
      expect(script.notes.join(' ')).toMatch(language === 'fr' ? /^L’IA n’était pas là pour aider\./ : /^The AI was not there to help\./);
      expect(`${hints} ${script.notes.join(' ')}`).not.toMatch(/\.env|API/);
      render(null, host);
      again.closeProject();
      // On its own, on its maker's computer, the studio still says what to start.
      account.on = false;
      expect(flow.explainAiError(new maker.MakerError('', 'offline')).text).toMatch(/npm run dev/);
      account.on = true;
    }
  });
});
