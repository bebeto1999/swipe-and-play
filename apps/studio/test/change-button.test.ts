// @vitest-environment jsdom
/**
 * "Change with AI" on screen: the Scene's button shows only for a game with a kept plan, and the sheet
 * asks what should change, with the example chips, Send and Cancel, and the warning for a game edited
 * by hand. The flow behind it is in change-with-ai.test.ts.
 */
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { h, render } from 'preact';

const { buildProjectFromPlan } = await import('@/ai/game-plan');
const { offlineChoice, offlinePlan } = await import('@/ai/offline-games');
const { newProject } = await import('@sap/mminer/core/defaults');
const store = await import('@/studio/store');
const { ChangeButton, ChangeSheet, CHANGE_EXAMPLES, CHANGE_WORDS, changeFlow, closeChange, keepAiVersion } = await import('@/studio/change');

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const planA = offlinePlan(offlineChoice('a fishing game', []));

function mount(component: () => unknown) {
  const host = document.createElement('div');
  document.body.append(host);
  render(h(component as never, {}), host);
  return host;
}
const button = (host: HTMLElement) => host.querySelector<HTMLButtonElement>(`button[aria-label="${CHANGE_WORDS.button}"]`);

afterEach(() => { closeChange(); store.closeProject(); document.body.innerHTML = ''; });

describe('the Change with AI button', () => {
  it('shows nothing for a game without a kept plan, and shows for one the AI made', async () => {
    const host = mount(ChangeButton);
    store.openProject(newProject('Mine', '2d'), { draft: true });
    await wait();
    expect(button(host)).toBeNull();
    expect(host.innerHTML).toBe('');

    const made = buildProjectFromPlan(planA).project;
    store.openProject(made, { draft: true, worth: true });
    await keepAiVersion(made, planA, { description: 'a fishing game', answers: [] });
    await wait();
    expect(button(host)).not.toBeNull();

    // Another game without a plan: gone again.
    store.openProject(newProject('Other', '3d'));
    await wait();
    expect(button(host)).toBeNull();
  });

  it('opens the sheet: the question, the four examples, Send (off until there are words) and Cancel', async () => {
    const host = mount(ChangeButton);
    const sheet = mount(ChangeSheet);
    const made = buildProjectFromPlan(planA).project;
    store.openProject(made, { draft: true, worth: true });
    await keepAiVersion(made, planA, { description: 'a fishing game', answers: [] });
    await wait();
    button(host)!.click();
    await wait();
    expect(sheet.querySelector('[role="dialog"]')?.getAttribute('data-phase')).toBe('ask');
    expect(sheet.textContent).toContain(CHANGE_WORDS.ask);
    const chips = [...sheet.querySelectorAll<HTMLButtonElement>('.cg-chip')].map((b) => b.textContent);
    expect(chips).toEqual(CHANGE_EXAMPLES);
    const send = [...sheet.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Send')!;
    expect(send.disabled).toBe(true);
    // A chip fills the box; a second one adds to it.
    sheet.querySelectorAll<HTMLButtonElement>('.cg-chip')[0].click();
    await wait();
    sheet.querySelectorAll<HTMLButtonElement>('.cg-chip')[1].click();
    await wait();
    expect(sheet.querySelector('textarea')!.value).toBe('Make it easier, add a timer');
    expect(send.disabled).toBe(false);
    [...sheet.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Cancel')!.click();
    await wait();
    expect(changeFlow.peek()).toBeNull();
    expect(sheet.innerHTML).toBe('');
  });

  it('shows the warning and Continue or Cancel when the game was edited by hand', async () => {
    const sheet = mount(ChangeSheet);
    const made = buildProjectFromPlan(planA).project;
    store.openProject(made, { draft: true, worth: true });
    await keepAiVersion(made, planA, { description: 'a fishing game', answers: [] });
    changeFlow.value = { phase: 'confirm', words: 'Faster enemies', projectId: made.id, name: made.name, progress: null, startedAt: 0, error: null };
    await wait();
    expect(sheet.textContent).toContain(CHANGE_WORDS.replace);
    const labels = [...sheet.querySelectorAll('button')].map((b) => b.textContent);
    expect(labels).toEqual(['Continue', 'Cancel']);
  });
});
