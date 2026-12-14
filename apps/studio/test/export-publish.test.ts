// @vitest-environment jsdom
/**
 * The Export screen inside Swipe & Play (the owner, 2026-12-14):
 *
 *   the big button at the bottom is Publish ("Publish to Swipe And Play", "Update my game" for a project that has a
 *   game in the feed), with the checklist of what it requires right above it, and it waits for every condition;
 *   every download (the HTML file, the Swipe & Play zip) is a secondary button, locked until the project has a
 *   published game, with one line saying why;
 *   "Run ends on" is where a creator gives the game its end without code;
 *   the studio on its own (no accounts) is as before: the big button downloads the HTML file.
 *
 * The account, the play frame, the store, the engine's size and the network are faked.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { newProject, newScene } from '@sap/mminer/core/defaults';
import type { Project } from '@sap/mminer/core/schema';

const state = vi.hoisted(() => ({ project: { value: null as unknown }, accounts: true }));
vi.mock('@/studio/account', () => ({
  SIGN_IN_URL: '/',
  accountsOn: () => state.accounts,
  currentAccount: async () => ({ kind: 'account', id: 'u-1', band: 'adult' }),
  accessToken: async () => 'token',
}));
vi.mock('@/studio/store', () => ({
  project: state.project,
  update: (fn: (d: Project) => void) => { fn(state.project.value as Project); },
  showToast: vi.fn(),
  toast: { value: null },
  kept: { peek: () => true },
  keepProject: async () => true,
}));
vi.mock('@/studio/router', () => ({ go: vi.fn() }));
vi.mock('@/studio/play/frame', () => ({ warmProject: async () => false }));
vi.mock('@/studio/metrics', () => ({ track: vi.fn() }));
vi.mock('@/studio/description', () => ({ prefillDescription: async () => undefined, setDescription: vi.fn() }));
vi.mock('@/studio/screens/PreviewRow', () => ({ PreviewRow: () => null }));
vi.mock('@sap/mminer/export/runtime-source', () => ({ runtimeSize: async () => 400_000 }));
vi.mock('@sap/mminer/export/swipeandplay-build', () => ({ buildSapPackage: vi.fn() }));

const { ExportScreen } = await import('@/studio/screens/Export');
const { rememberGame, DOWNLOAD_LOCKED_LINE } = await import('@/studio/publish');
const { endsRuns } = await import('@sap/mminer/export/swipeandplay');

let root: HTMLElement;
beforeEach(() => {
  root = document.createElement('div');
  document.body.append(root);
  localStorage.clear();
  state.accounts = true;
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ reviews: [] }), { status: 200, headers: { 'content-type': 'application/json' } })));
});
afterEach(() => {
  render(null, root);
  root.remove();
  vi.unstubAllGlobals();
});

async function show(p: Project) {
  state.project.value = p;
  await act(async () => { render(h(ExportScreen, {}), root); });
  for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

/** A game with an end and a kind of game: all Publish needs but the rules. */
function ending(): Project {
  const p = newProject('Lantern Leap', '2d');
  p.scenes[0]!.rules.push({ id: 'r1', on: true, when: [{ type: 'tap', params: { target: '*' } }], then: [{ type: 'endRun', params: {} }] });
  p.settings.feed = { category: 'timing' };
  return p;
}

const q = (sel: string) => root.querySelector(sel) as HTMLElement | null;
const buttons = () => [...root.querySelectorAll<HTMLButtonElement>('button')];
const byText = (text: RegExp) => buttons().filter((b) => text.test(b.textContent ?? ''));
const primary = () => buttons().filter((b) => b.className.includes('is-primary'));

describe('Export inside Swipe & Play', () => {
  it('the big button is Publish, closed until every condition holds, with the checklist right above it', async () => {
    await show(newProject('My game', '2d'));
    const send = q('[data-testid="publish-send"]') as HTMLButtonElement;
    expect(send.textContent).toBe('Publish to Swipe And Play');
    expect(send.disabled).toBe(true);
    // It is the screen's one big primary button: no download is primary any more.
    expect(primary()).toEqual([send]);
    const lines = [...root.querySelectorAll<HTMLElement>('[data-testid="publish-conditions"] li')];
    expect(lines.map((li) => [li.dataset.condition, li.dataset.ok])).toEqual([['account', 'true'], ['end', 'false'], ['listing', 'false'], ['rules', 'false']]);
    expect(q('[data-testid="publish-conditions"]')!.compareDocumentPosition(send) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The game's missing end is no longer a "Tip" among the checks.
    expect(q('[data-testid="sap-checks"]')!.textContent).toContain('Needed to publish');
    expect(root.textContent).not.toMatch(/feed\.over|endRun/);
  });

  it('with the game ended, the listing set and the rules ticked, the button opens', async () => {
    await show(ending());
    const send = () => q('[data-testid="publish-send"]') as HTMLButtonElement;
    expect(send().disabled).toBe(true);
    const rules = q('[data-testid="publish-rules"]') as HTMLInputElement;
    await act(async () => { rules.checked = true; rules.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(send().disabled).toBe(false);
    expect(q('[data-testid="sap-checks"]')!.textContent).not.toContain('Needed to publish');
  });

  it('every download is a secondary button, locked until the project has a published game, with one line saying why', async () => {
    await show(ending());
    const card = q('[data-testid="downloads"]')!;
    expect(card.dataset.locked).toBe('true');
    expect(q('[data-testid="downloads-line"]')!.textContent).toBe(DOWNLOAD_LOCKED_LINE);
    expect(root.textContent!.split(DOWNLOAD_LOCKED_LINE)).toHaveLength(2); // said once
    const downloads = byText(/^Download /);
    expect(downloads.map((b) => b.textContent)).toEqual(['Download lantern-leap.html', 'Download the Swipe & Play zip']);
    for (const b of downloads) {
      expect(b.disabled, b.textContent ?? '').toBe(true);
      expect(b.className).toContain('is-ghost');
      expect(card.contains(b)).toBe(true);
    }
  });

  it('a project with a game in the feed: the downloads open and the big button reads "Update my game"', async () => {
    const p = ending();
    rememberGame(p.id, 'u-0123456789ab');
    await show(p);
    expect(q('[data-testid="publish-send"]')!.textContent).toBe('Update my game');
    expect(q('[data-testid="publish-update"]')!.textContent).toMatch(/keeps its likes, comments and best scores/);
    expect(q('[data-testid="downloads"]')!.dataset.locked).toBe('false');
    expect(root.textContent).not.toContain(DOWNLOAD_LOCKED_LINE);
    const downloads = byText(/^Download /);
    expect(downloads).toHaveLength(2);
    for (const b of downloads) expect(b.disabled, b.textContent ?? '').toBe(false);
  });

  it('"Run ends on" gives the game its end without code: the scene that shows the result', async () => {
    const p = newProject('Lantern Leap', '2d');
    const results = newScene('Results');
    p.scenes.push(results);
    p.scenes[0]!.rules.push({ id: 'r1', on: true, when: [{ type: 'tap', params: { target: '*' } }], then: [{ type: 'goToScene', params: { scene: 'Results' } }] });
    expect(endsRuns(p)).toBe(false);
    await show(p);
    const select = q('[data-testid="run-ends-on"]') as HTMLSelectElement;
    // The scene Play starts in cannot be the result.
    expect([...select.options].map((o) => o.textContent)).toEqual(['No scene', 'Results']);
    expect(select.value).toBe('');
    await act(async () => { select.value = results.id; select.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(p.settings.feed?.results?.scenes).toEqual([results.id]);
    expect(endsRuns(p)).toBe(true);
    await act(async () => { select.value = ''; select.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(p.settings.feed?.results?.scenes).toEqual([]);
  });
});

describe('Export in the studio on its own (no accounts)', () => {
  it('is as before: the big button downloads the HTML file, the zip is in the card, nothing is locked or published', async () => {
    state.accounts = false;
    await show(newProject('My game', '2d'));
    expect(q('[data-testid="publish-bar"]')).toBeNull();
    expect(q('[data-testid="publish"]')).toBeNull();
    expect(q('[data-testid="downloads"]')).toBeNull();
    expect(root.textContent).not.toContain(DOWNLOAD_LOCKED_LINE);
    const big = primary();
    expect(big.map((b) => b.textContent)).toEqual(['Download my-game.html']);
    expect(big[0]!.disabled).toBe(false);
    const zip = byText(/^Download the Swipe & Play zip$/);
    expect(zip).toHaveLength(1);
    expect(zip[0]!.disabled).toBe(false);
    expect(q('[data-testid="sap-card"]')!.contains(zip[0]!)).toBe(true);
    // No account, no required end: the missing end stays a tip here.
    expect(q('[data-testid="sap-checks"]')!.textContent).not.toContain('Needed to publish');
    expect(fetch).not.toHaveBeenCalled();
  });
});
