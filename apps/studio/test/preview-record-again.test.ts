// @vitest-environment jsdom
/**
 * "Record again" in Make a preview (2026-12-28): recording is another screen, and the preview being made comes back from it
 * with its song and its lengths, on the new recording. The player (sound and video) is faked; the rest is the real thing.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { newProject } from '@sap/mminer/core/defaults';

vi.mock('@/studio/preview/player', () => ({
  bubbleBox: () => ({ left: 0, top: 0, size: 0 }),
  PreviewPlayer: class { onTime = () => undefined; addMedia() {} setEdit() {} pause() {} seek() {} destroy() {} },
}));

const store = await import('@/studio/store');
const keep = await import('@/studio/preview/keep');
const { route } = await import('@/studio/router');
const { PreviewEditorScreen } = await import('@/studio/screens/PreviewEditor');

const take = (ms: number) => ({ blob: new Blob([new Uint8Array(100)], { type: 'video/webm' }), mime: 'video/webm', ms, width: 480, height: 1040, sound: true });
const wait = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 40)); }); };
let host: HTMLElement;
const open = async () => { await act(async () => { render(h(PreviewEditorScreen, null), host); }); await wait(); };
const leave = async () => { await act(async () => { render(null, host); }); };
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent!.startsWith(text))!;
const press = async (text: string) => { await act(async () => { button(text).click(); }); await wait(); };
const song = () => host.querySelector('[data-testid="music"] [aria-pressed="true"]')?.textContent;
/** The take the band is on, of the row of takes. */
const chosenTake = () => [...host.querySelectorAll('.mm-seg button[aria-pressed="true"]')].map((b) => b.textContent).find((t) => t!.startsWith('Take'));

let id: string;
beforeEach(async () => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }));
  host = document.createElement('div');
  document.body.append(host);
  const p = newProject('Lantern Leap', '2d');
  id = p.id;
  store.openProject(p, { draft: true, worth: true });
  await keep.keepTake(id, take(20_000));
});
afterEach(async () => { await leave(); host.remove(); vi.unstubAllGlobals(); store.closeProject(); });

describe('Record again', () => {
  it('brings the preview back on the new recording, its song still chosen; nothing is kept for Publish before Done', async () => {
    await open();
    await press('Epic');
    expect(song()).toBe('Epic');
    await press('Record again');
    expect(route.peek()).toMatchObject({ screen: 'play', id: 'record' });
    await leave();
    await keep.keepTake(id, take(30_000));
    await open();
    expect(song()).toBe('Epic');
    expect(chosenTake()).toBe('Take 2 · 0:30.0');
    expect((await keep.loadPreview(id)).edit).toBeNull();

    // The X still asks: this preview was never kept.
    const asked = vi.fn(() => false);
    vi.stubGlobal('confirm', asked);
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="Cancel"]')!.click(); });
    expect(asked).toHaveBeenCalledWith('Leave without keeping this preview?');
    await wait();
    expect(route.peek().screen).toBe('play'); // the test shows the screen itself: no step away from here
  });

  it('brings it back as it was when nothing was recorded, or the new recording is too short', async () => {
    await open();
    await press('Epic');
    await press('Record again');
    await leave();
    await open();
    expect(song()).toBe('Epic');
    await press('Record again');
    await leave();
    await keep.keepTake(id, take(3_000));
    await open();
    expect(song()).toBe('Epic');
    expect(chosenTake()).toBe('Take 1 · 0:20.0');
    expect(store.toast.peek()?.text).toBe('That take is under 5 seconds. Record a longer one.');
  });

  it('is only for the preview it was pressed on', async () => {
    await open();
    await press('Epic');
    await press('Record again');
    await leave();
    const other = newProject('Other', '2d');
    store.openProject(other, { draft: true, worth: true });
    await keep.keepTake(other.id, take(20_000));
    await open();
    expect(song()).not.toBe('Epic');
  });
});
