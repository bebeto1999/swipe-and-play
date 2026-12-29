// @vitest-environment jsdom
/** The example games come when they are asked for (2026-12-28): what the gallery shows meanwhile, and on a line that breaks. */
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { newProject } from '@sap/mminer/core/defaults';

const line = vi.hoisted(() => ({ up: true, reload: vi.fn() }));
vi.mock('@/studio/screens/games/examples', async (original) => {
  const real = await original<typeof import('@/studio/screens/games/examples')>();
  const loadExamples = () => (line.up ? real.loadExamples() : Promise.reject(new TypeError('Failed to fetch dynamically imported module')));
  return { ...real, loadExamples, loadExamplesAgain: () => real.loadExamplesAgain(loadExamples, line.reload) };
});

const store = await import('@/studio/store');
const { ExampleGallery } = await import('@/studio/screens/games/Gallery');
const { openExample } = await import('@/studio/screens/games/actions');
const { loadExamples } = await import('@/studio/screens/games/examples');
const { stayAwake } = await import('@/studio/awake');

const host = document.createElement('div');
const settle = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
afterEach(() => { render(null, host); line.up = true; line.reload.mockClear(); vi.unstubAllGlobals(); store.closeProject(); });

describe('the example gallery', () => {
  it('says it is loading, says when the games did not come, and shows them on "Try again"', async () => {
    line.up = false;
    await act(async () => { render(h(ExampleGallery, null), host); });
    await settle();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('The examples did not load. Check your connection and try again.');
    expect(host.querySelectorAll('.mm-gcard')).toHaveLength(0);
    line.up = true;
    await loadExamples();
    await act(async () => { [...host.querySelectorAll('button')].find((b) => b.textContent === 'Try again')!.click(); });
    await settle();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelectorAll('.mm-gcard').length).toBeGreaterThan(50);
  });

  it('loads the page again when the file still does not come (a browser that remembers the failure, a release that renamed it): only with a line, and never while the AI works', async () => {
    line.up = false;
    const page = vi.fn(async () => new Response(null));
    vi.stubGlobal('fetch', page);
    await act(async () => { render(h(ExampleGallery, null), host); });
    await settle();
    expect(line.reload, 'opening the gallery').not.toHaveBeenCalled();
    const again = async () => { await act(async () => { [...host.querySelectorAll('button')].find((b) => b.textContent === 'Try again')!.click(); }); await settle(); };

    page.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await again();
    expect(line.reload, 'no line').not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')).not.toBeNull();

    const sleep = stayAwake();
    await again();
    expect(line.reload, 'the AI works').not.toHaveBeenCalled();
    sleep();

    await again();
    expect(line.reload).toHaveBeenCalledTimes(1);
  });

  it('keeps the open game when an example does not come', async () => {
    line.up = false;
    store.openProject(newProject('Mine', '2d'), { draft: true, worth: true });
    await openExample('runner');
    expect(store.project.peek()?.name).toBe('Mine');
    expect(store.toast.peek()).toMatchObject({ text: 'The examples did not load. Check your connection and try again.', bad: true });
  });
});
