// @vitest-environment jsdom
/**
 * "Ready to publish?" on the publish step (the owner's polish plan, point 3): the score and the advice show before the
 * creator uploads, and they are advice only: Publish stays available whatever the score. The account, the play frame,
 * the build and the metrics are faked; the checklist is the engine's own (@sap/mminer/export/readiness).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { newAsset, newProject, newScreen, newVariable } from '@sap/mminer/core/defaults';
import type { Project } from '@sap/mminer/core/schema';
import { estimateFeedBytes, readiness, type Readiness } from '@sap/mminer/export/readiness';

vi.mock('@/studio/account', () => ({
  SIGN_IN_URL: '/',
  currentAccount: async () => ({ kind: 'account', id: 'u-1', band: 'adult' }),
  accessToken: async () => 'token',
}));
vi.mock('@/studio/play/frame', () => ({ warmProject: async () => false }));
vi.mock('@/studio/metrics', () => ({ track: vi.fn() }));
vi.mock('@/studio/store', () => ({ showToast: vi.fn(), toast: { value: null } }));
vi.mock('@sap/mminer/export/swipeandplay-build', () => ({ buildSapPackage: vi.fn() }));

const { PublishPanel } = await import('@/studio/screens/Publish');
const { ReadinessCard, readinessLine } = await import('@/studio/screens/Readiness');

let root: HTMLElement;
beforeEach(() => {
  root = document.createElement('div');
  document.body.append(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

/** A game that holds every check. */
function polished(): Project {
  const p = newProject('Lantern Leap', '2d');
  p.variables.push(newVariable('score', 0));
  const scene = p.scenes[0]!;
  scene.rules.push(
    { id: 'r1', on: true, when: [{ type: 'tap', params: { target: '*' } }], then: [{ type: 'addVar', params: { name: 'score', amount: 1 } }, { type: 'playSound', params: { preset: 'point' } }] },
    { id: 'r2', on: true, when: [{ type: 'varCompare', params: { name: 'score', op: 'gte', value: 10 } }], then: [{ type: 'endRun', params: {} }] },
  );
  const hud = newScreen('HUD', 'hud');
  hud.elements.push({ id: 'e1', type: 'text', text: 'Tap to light a lantern', anchor: 'bottom' });
  p.screens.push(hud);
  scene.hud.push('HUD');
  const cover = newAsset('Lantern cover', 'image', 'import', 40_000);
  p.assets.push(cover);
  p.settings.icon = cover.id;
  p.settings.feed = { category: 'timing' };
  return p;
}

async function show(p: Project) {
  await act(async () => {
    render(h(PublishPanel, { p, problems: [], blocked: false }), root);
  });
  // The account check settles on the next turn.
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

const q = (sel: string) => root.querySelector(sel) as HTMLElement | null;

describe('ready to publish, on the publish step', () => {
  it('shows the score and one line of advice for each check that does not hold, before anything is sent', async () => {
    await show(newProject('My game', '2d'));
    const card = q('[data-testid="readiness"]');
    expect(card).not.toBeNull();
    expect(card!.textContent).toContain('Ready to publish?');
    expect(card!.dataset.score).toBe('29');
    expect(card!.dataset.passed).toBe('false');
    expect(card!.textContent).toContain('29/100');
    const items = [...card!.querySelectorAll('li')];
    expect(items.map((li) => li.dataset.check)).toEqual(['light', 'portrait', 'sound', 'ending', 'instructions', 'title', 'cover']);
    expect(items.filter((li) => li.dataset.ok === 'false').map((li) => li.dataset.check)).toEqual(['sound', 'ending', 'instructions', 'title', 'cover']);
    expect(items.find((li) => li.dataset.check === 'title')!.textContent).toMatch(/at least 3 letters/);
    expect(card!.textContent).toContain('You can publish now all the same.');
    // It sits above the button.
    const button = q('[data-testid="publish-send"]')!;
    expect(card!.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('never blocks: with a low score, Publish is available once the rules are ticked', async () => {
    await show(newProject('My game', '2d'));
    const button = q('[data-testid="publish-send"]') as HTMLButtonElement;
    expect(button.disabled).toBe(true); // the rules are not ticked yet, as before
    const rules = q('[data-testid="publish-rules"]') as HTMLInputElement;
    await act(async () => {
      rules.checked = true;
      rules.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect((q('[data-testid="publish-send"]') as HTMLButtonElement).disabled).toBe(false);
    expect(q('[data-testid="readiness"]')!.dataset.passed).toBe('false');
  });

  it('a polished game: 100 and passed, the same checklist the review stores', async () => {
    const p = polished();
    await show(p);
    const card = q('[data-testid="readiness"]')!;
    expect(card.dataset.score).toBe('100');
    expect(card.dataset.passed).toBe('true');
    expect(card.textContent).toContain('Polished: every check holds.');
    expect(readiness(p, { bytes: estimateFeedBytes(p) })).toMatchObject({ score: 100, passed: true });
  });

  it('the card on its own: a tip count when it passes with tips, the advice only for what does not hold', () => {
    const r: Readiness = {
      score: 86,
      passed: true,
      checks: [
        { id: 'light', ok: true, label: 'Loads light', advice: 'About 1.0 MB to download: it opens fast.' },
        { id: 'cover', ok: false, label: 'Has a cover picture', advice: 'Add a cover picture.' },
      ],
    };
    expect(readinessLine(r)).toBe('Looks polished. One tip below, if you like.');
    render(h(ReadinessCard, { r }), root);
    const items = [...root.querySelectorAll('li')];
    expect(items[0]!.textContent).not.toContain('opens fast');
    expect(items[1]!.textContent).toContain('Add a cover picture.');
    expect(q('[data-testid="readiness"]')!.className).toContain('is-ok');
  });
});
