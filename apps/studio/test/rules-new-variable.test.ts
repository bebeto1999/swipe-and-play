// @vitest-environment jsdom
/**
 * A rule written from a sentence brings its variable along. Without it the points of a new game counted in the play test,
 * but the export said "no variable called ..." and the feed showed 0 (2026-12-28).
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { h, render, type ComponentType } from 'preact';
import { act } from 'preact/test-utils';
import { newProject } from '@sap/mminer/core/defaults';
import { sapChecks } from '@sap/mminer/export/swipeandplay';

const { LogicScreen } = await import('@/studio/screens/Logic');
const store = await import('@/studio/store');

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function write(sentence: string) {
  const host = document.createElement('div');
  document.body.append(host);
  await act(async () => { render(h(LogicScreen as ComponentType, null), host); await wait(); });
  const input = host.querySelector<HTMLInputElement>('input[placeholder^="e.g. when"]')!;
  await act(async () => { input.value = sentence; input.dispatchEvent(new Event('input', { bubbles: true })); await wait(); });
  await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await wait(60); });
}

beforeAll(() => { vi.stubGlobal('scrollTo', () => undefined); });
afterEach(() => { store.closeProject(); document.body.innerHTML = ''; });

it('adds the variable a written rule counts in, and the feed finds the score', async () => {
  store.openProject(newProject('Mine', '2d'), { draft: true, worth: true });
  store.aiMode.value = 'offline';
  expect(sapChecks(store.project.value!).some((c) => c.text.startsWith('No score'))).toBe(true);
  await write('when the player taps anywhere, add 1 to score');
  const p = store.project.value!;
  expect(p.scenes[0].rules).toHaveLength(1);
  expect(p.variables).toMatchObject([{ name: 'score', type: 'number', value: 0 }]);
  expect(sapChecks(p).some((c) => c.text.startsWith('No score'))).toBe(false);
});

it('adds nothing for a word that is only compared: the check still says it is unknown', async () => {
  store.openProject(newProject('Mine', '2d'), { draft: true, worth: true });
  store.aiMode.value = 'offline';
  await write('when the game is over, play a pop sound');
  expect(store.project.value!.variables).toEqual([]);
});
