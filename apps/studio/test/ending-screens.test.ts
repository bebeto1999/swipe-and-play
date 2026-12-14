// @vitest-environment jsdom
/**
 * What the creator sees of the ending (the owner, 2026-12-14):
 *
 *   the Scene screen's big button reads "Edit with AI": it opens Change with AI for a game the AI made, and
 *   rules from a sentence for a game made by hand;
 *   a change that leaves the game with no ending keeps the sheet open and says "This game does not end yet",
 *   with a button that sends that fix through Change with AI;
 *   the AI maker's ready screen says the same for a game that still has no ending, with the same button;
 *   and none of it ever shows code (game.feed.over()).
 *
 * Claude is the fake pass-through (test/helpers/fake-claude.ts): the real AI is never called.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, render } from 'preact';
import type { GamePlan } from '@/ai/game-plan';
// The Scene screen needs WebGL to render: its source says which button it shows.
import sceneSource from '../src/studio/screens/Scene.tsx?raw';

const { buildProjectFromPlan } = await import('@/ai/game-plan');
const { offlineChoice, offlinePlan } = await import('@/ai/offline-games');
const { newProject } = await import('@sap/mminer/core/defaults');
const { endsRuns } = await import('@sap/mminer/export/swipeandplay');
const store = await import('@/studio/store');
const { route, go } = await import('@/studio/router');
const change = await import('@/studio/change');
const { ChangeSheet, EditWithAiButton, EDIT_WITH_AI, ENDING_WORDS, CHANGE_WORDS, changeFlow, closeChange, keepAiVersion } = change;
const { stubClaude, systemText } = await import('./helpers/fake-claude');
type Posted = import('./helpers/fake-claude').Posted;

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function until(ok: () => boolean, what = 'condition') {
  for (let i = 0; i < 400 && !ok(); i++) await wait(5);
  if (!ok()) throw new Error(`timed out waiting for ${what}`);
}

const planA = offlinePlan(offlineChoice('a fishing game', []));
const resultsName = planA.scenes.find((s) => s.role === 'results')!.name;
/** The same plan with every way to its results scene taken out: a game with no ending. */
function withoutEnding(plan: GamePlan): GamePlan {
  const p = JSON.parse(JSON.stringify(plan)) as GamePlan;
  p.title = 'Endless';
  const goes = (s: { type: string; params: Array<{ key: string; value: unknown }> }) => s.type === 'goToScene' && s.params.some((x) => x.key === 'scene' && x.value === resultsName);
  for (const sc of p.scenes) sc.rules = sc.rules.map((r) => ({ ...r, then: r.then.filter((s) => !goes(s)) })).filter((r) => r.then.length > 0);
  for (const sc of p.screens) sc.elements = sc.elements.map((e) => ({ ...e, actions: (e.actions ?? []).filter((s) => !goes(s)) })).filter((e) => e.type !== 'button' || (e.actions ?? []).length > 0);
  p.scripts = [];
  return p;
}
const planEndless = withoutEnding(planA);

const isReview = (p: Posted) => /REVIEWER and POLISHER/.test(systemText(p.body));
const userText = (p: Posted) => {
  const c = (p.body.messages as Array<{ content: unknown }>)[0].content;
  return typeof c === 'string' ? c : (c as Array<{ type: string; text?: string }>).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
};
const happy = { score: 9, verdict: 'Good.', problems: [], changed: false, plan: null, improvements: '' };
const shot = (label: string) => ({ label, scene: 'Play', dataUrl: 'data:image/jpeg;base64,AAAA' });
const make = {
  tester: async () => ({ ok: true, errors: [] as string[], summary: 'played', findings: [] as string[] }),
  looker: async () => ({ shots: [shot('Start'), shot('Play')], findings: [] as string[] }),
};

function mount(component: () => unknown) {
  const host = document.createElement('div');
  document.body.append(host);
  render(h(component as never, {}), host);
  return host;
}
const buttons = (host: HTMLElement) => [...host.querySelectorAll<HTMLButtonElement>('button')];
const byText = (host: HTMLElement, text: string) => buttons(host).find((b) => b.textContent?.trim() === text);
const CODE = /game\.feed|feed\.over|\(\)/;

/** A game the AI just made, open as a draft, its plan kept beside it. */
async function aiGame(plan: GamePlan = planA) {
  const made = buildProjectFromPlan(plan).project;
  store.openProject(made, { draft: true, worth: true });
  await keepAiVersion(made, plan, { description: 'a fishing game', answers: [] });
  await wait();
  return made;
}

beforeEach(() => { store.aiMode.value = 'claude'; go('scene'); });
afterEach(() => {
  closeChange();
  store.closeProject();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  sessionStorage.clear();
  store.aiMode.value = 'unknown';
});

describe('the Scene screen\'s big button: "Edit with AI"', () => {
  it('is the button the Scene screen shows, and "Rules from a sentence" is gone from it', () => {
    const scene: string = sceneSource;
    expect(scene).toContain('<EditWithAiButton />');
    expect(scene).not.toContain('Rules from a sentence');
    expect(scene).toContain('<ChangeButton />');           // the small one in the top bar stays
    expect(EDIT_WITH_AI).toBe('Edit with AI');
  });

  it('for a game made by hand it opens rules from a sentence, the AI editing such a game has', async () => {
    store.openProject(newProject('Mine', '2d'), { draft: true });
    const host = mount(EditWithAiButton);
    await wait();
    const b = byText(host, 'Edit with AI')!;
    expect(b).toBeTruthy();
    expect(b.className).toContain('is-primary');
    b.click();
    await wait();
    expect(route.value).toMatchObject({ screen: 'logic', id: 'sentence' });
    expect(changeFlow.peek()).toBeNull();
  });

  it('for a game the AI made it opens Change with AI', async () => {
    await aiGame();
    const host = mount(EditWithAiButton);
    const sheet = mount(ChangeSheet);
    await wait();
    byText(host, 'Edit with AI')!.click();
    await wait();
    expect(changeFlow.peek()?.phase).toBe('ask');
    expect(sheet.textContent).toContain(CHANGE_WORDS.ask);
    expect(route.value.screen).toBe('scene');               // it stayed on the Scene
  });
});

describe('the Change sheet when the changed game has no ending', () => {
  it('says "This game does not end yet" in plain words, and its button sends that fix through Change with AI', async () => {
    // Every plan the AI returns has no ending, until the fix is asked for in the creator's kind of words.
    const posted = stubClaude((_b, p) => isReview(p) ? { text: JSON.stringify(happy) }
      : userText(p).includes(ENDING_WORDS.request) ? { text: JSON.stringify({ ...planA, title: 'It ends', pitch: 'now it ends' }) }
        : { text: JSON.stringify(planEndless) });
    await aiGame();
    const sheet = mount(ChangeSheet);
    let done = 0;
    change.openChange({ make, onDone: () => { done++; } });
    await change.sendChange('Add a timer');
    await wait();

    // The change is in (one undo step back), and the sheet stays to say what is missing.
    expect(done).toBe(1);
    expect(endsRuns(store.project.peek()!)).toBe(false);
    expect(changeFlow.peek()?.phase).toBe('noEnding');
    expect(sheet.querySelector('[role="dialog"]')?.getAttribute('data-phase')).toBe('noEnding');
    expect(sheet.textContent).toContain('This game does not end yet');
    expect(sheet.textContent).toContain(ENDING_WORDS.after);
    expect(buttons(sheet).map((b) => b.textContent?.trim())).toEqual(['Fix it with AI', 'Not now']);
    expect(sheet.textContent).not.toMatch(CODE);
    expect(store.toast.peek()?.text).not.toBe(CHANGE_WORDS.done);

    // The fix: one tap, the same sheet, the same AI path, with words a creator could have typed.
    const before = posted.length;
    byText(sheet, 'Fix it with AI')!.click();
    await until(() => changeFlow.peek() === null, 'the fix to finish');
    const design = posted[before];
    expect(isReview(design)).toBe(false);
    expect(userText(design)).toContain('The creator played it and asks for this change:');
    expect(userText(design)).toContain(ENDING_WORDS.request);
    expect(ENDING_WORDS.request).not.toMatch(CODE);
    expect(done).toBe(2);
    expect(endsRuns(store.project.peek()!)).toBe(true);
    expect(store.toast.peek()?.text).toBe(CHANGE_WORDS.done);
    expect(sheet.innerHTML).toBe('');
  }, 60000);

  it('"Not now" closes the sheet and keeps the change', async () => {
    stubClaude((_b, p) => isReview(p) ? { text: JSON.stringify(happy) } : { text: JSON.stringify(planEndless) });
    await aiGame();
    const sheet = mount(ChangeSheet);
    change.openChange({ make });
    await change.sendChange('Add a timer');
    await wait();
    expect(changeFlow.peek()?.phase).toBe('noEnding');
    byText(sheet, 'Not now')!.click();
    await wait();
    expect(changeFlow.peek()).toBeNull();
    expect(store.canUndo.peek()).toBe(true);
  }, 60000);
});

describe('the AI maker\'s ready screen for a game that still has no ending', () => {
  /** The ready screen restores its flow from the tab's storage: a finished build, as makeGame left it. */
  async function readyScreen(noEnding: boolean) {
    const made = await aiGame(noEnding ? planEndless : planA);
    sessionStorage.setItem('mminer:create-flow', JSON.stringify({
      phase: 'ready', description: 'a fishing game', projectId: made.id,
      summary: { name: made.name, pitch: 'Catch fish.', ok: true, testOk: true, testSummary: 'played', problems: [], repaired: false, score: 8, verdict: 'Nice.', rounds: 1, shots: [], noEnding },
    }));
    vi.resetModules();
    // The screen's own imports must be the ones this test drives (the open game, the sheet's flow).
    vi.doMock('@/studio/store', () => store);
    vi.doMock('@/studio/change', () => change);
    const { CreateWithAIScreen } = await import('@/studio/screens/CreateWithAI');
    const host = mount(CreateWithAIScreen);
    await wait();
    return { host, made };
  }
  afterEach(() => { vi.doUnmock('@/studio/store'); vi.doUnmock('@/studio/change'); });

  it('is not called ready: "This game does not end yet", with the fix one tap away, and no code', async () => {
    // The fix would be a real build: the fake AI never answers, so the sheet is seen working and then cancelled.
    vi.stubGlobal('fetch', (_url: string, init?: RequestInit) => new Promise((_resolve, reject) => { init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))); }));
    const { host, made } = await readyScreen(true);
    expect(host.textContent).toContain('This game does not end yet');
    expect(host.textContent).toContain(`${made.name} is built, but it is not finished`);
    expect(host.textContent).toContain(ENDING_WORDS.text);
    expect(host.textContent).not.toContain(`${made.name} is ready`);
    expect(host.textContent).not.toMatch(CODE);
    expect(host.querySelector('[data-ending="missing"]')).not.toBeNull();
    // Play and the studio are still there: the game is theirs to try and to edit.
    expect(byText(host, 'Play')).toBeTruthy();

    const fix = byText(host, 'Fix it with AI')!;
    expect(fix).toBeTruthy();
    fix.click();
    await until(() => changeFlow.peek()?.phase === 'working', 'the fix to start');
    expect(changeFlow.peek()!.words).toBe(ENDING_WORDS.request);
    closeChange();
    await wait();
    expect(changeFlow.peek()).toBeNull();
  }, 60000);

  it('a game that ends is ready as before', async () => {
    const { host, made } = await readyScreen(false);
    expect(host.textContent).toContain(`${made.name} is ready`);
    expect(host.textContent).not.toContain('does not end yet');
    expect(byText(host, 'Fix it with AI')).toBeUndefined();
    expect(host.querySelector('[data-ending="missing"]')).toBeNull();
  }, 60000);
});
