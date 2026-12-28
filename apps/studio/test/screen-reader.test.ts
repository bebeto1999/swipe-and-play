// @vitest-environment jsdom
/**
 * The game maker with a screen reader (2026-12-28): a chosen chip says it is chosen, the save question takes the focus, and
 * the remix sheets are named in the player's language.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { h, render, type ComponentChild, type ComponentType } from 'preact';
import { act } from 'preact/test-utils';
import { readyWords, setLanguage } from '@sap/shared/i18n';
import { newProject } from '@sap/mminer/core/defaults';

vi.mock('@/studio/remix/source', () => ({
  loadRemixProject: vi.fn(),
  readHandle: vi.fn(),
  readRemixSource: vi.fn(),
  readHouseSource: async () => ({ id: 'fox', title: 'Fox Run', buildUrl: '', listing: { category: null, moods: [], length: null }, credit: { root: { id: 'fox', title: 'Fox Run', by: 'Ada' } } }),
}));

const { FR } = await import('@/i18n/fr');
const { Chip, Segmented } = await import('@/studio/components/ui');
const { SavePrompt, readyToLeave } = await import('@/studio/leave');
const { RemixScreen } = await import('@/studio/screens/Remix');
const store = await import('@/studio/store');

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function mount(node: ComponentChild): Promise<HTMLElement> {
  const host = document.createElement('div');
  document.body.append(host);
  await act(async () => { render(node, host); await wait(); });
  await act(async () => { await wait(); });
  return host;
}
const button = (host: HTMLElement, text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === text)!;

beforeAll(() => { vi.stubGlobal('scrollTo', () => undefined); });
afterEach(() => { setLanguage('en'); store.closeProject(); document.body.innerHTML = ''; });

describe('what is chosen', () => {
  it('a chip that can be chosen says whether it is; one that only does something is a plain button', async () => {
    const host = await mount(h('div', null, h(Chip, { on: true, onClick: () => undefined, children: 'Calm' }), h(Chip, { on: false, onClick: () => undefined, children: 'Silly' }), h(Chip, { onClick: () => undefined, children: 'Full screen' })));
    expect([...host.querySelectorAll('button')].map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', null]);
  });

  it('a row of choices says which one is on', async () => {
    const host = await mount(h(Segmented as ComponentType<Record<string, unknown>>, { value: '2d', options: [{ value: '2d', label: '2D' }, { value: '3d', label: '3D' }], onChange: () => undefined }));
    expect([...host.querySelectorAll('button')].map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  });
});

describe('the save question', () => {
  it('takes the focus while it is up, and gives it back after', async () => {
    const page = document.createElement('button');
    document.body.append(page);
    page.focus();
    store.openProject(newProject('Mine', '2d'), { draft: true, worth: true });
    const host = await mount(h(SavePrompt, null));
    let leaving!: Promise<boolean>;
    await act(async () => { leaving = readyToLeave(); await wait(); });
    expect(document.activeElement).toBe(button(host, 'Save to My projects'));
    await act(async () => { button(host, 'Keep editing').click(); await wait(); });
    expect(await leaving).toBe(false);
    expect(document.activeElement).toBe(page);
  });
});

describe('the remix sheets', () => {
  it('are named in the player’s language', async () => {
    setLanguage('fr', readyWords(FR));
    const p = newProject('Fox Run', '2d');
    p.remix = { of: 'fox' };
    store.openProject(p, { draft: true, worth: true });
    const host = await mount(h(RemixScreen, { gameId: 'fox' }));
    const named: Array<string | null> = [];
    for (const door of ['face', 'voice', 'words', 'look']) {
      await act(async () => { host.querySelector<HTMLButtonElement>(`[data-testid="remix-door-${door}"]`)!.click(); await wait(); });
      named.push(host.querySelector('[role="dialog"]')!.getAttribute('aria-label'));
      await act(async () => { host.querySelector<HTMLElement>('.mm-modal')!.click(); await wait(); });
    }
    expect(named).toEqual(['Visage', 'Voix', 'Mots', 'Ambiance']);
  });
});
