import { act, render } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { deeperState, depthOf } from './history';
import { SheetBackContext, createSheetBack, useHoldBack, useOwnSheetBack, useSheetBack, type SheetBack } from './sheetBack';

// 2026-12-28: the phone's Back closes the sheet on top, and nothing else moves. The history here is a stand-in whose steps
// back land when the test says so (a browser's do later than the call too).

function standIn() {
  const stack: Array<{ state: unknown; url: string }> = [{ state: {}, url: 'https://app.test/?feed=1' }];
  let at = 0;
  let asked = 0;
  const win = {
    history: {
      get length() {
        return stack.length;
      },
      get state() {
        return stack[at]!.state;
      },
      pushState(state: unknown, _title: string, url?: string) {
        stack.splice(at + 1);
        stack.push({ state, url: url ?? stack[at]!.url });
        at += 1;
      },
      replaceState(state: unknown, _title: string, url?: string) {
        stack[at] = { state, url: url ?? stack[at]!.url };
      },
      go(steps: number) {
        asked += steps;
      },
    },
    location: {
      get href() {
        return stack[at]!.url;
      },
    },
  } as unknown as Window;
  const back = createSheetBack(win);
  return {
    win,
    back,
    entry: () => at,
    /** The steps back the app asked for land. */
    async land() {
      const steps = asked;
      asked = 0;
      if (!steps) return undefined;
      at += steps;
      const took = back.tookPop();
      await flush();
      return took;
    },
    /** The player's own Back, `steps` at once. */
    async press(steps = 1) {
      at -= steps;
      const took = back.tookPop();
      await flush();
      return took;
    },
    asked: () => asked,
    write: (url: string) => win.history.replaceState(win.history.state, '', url),
  };
}
const flush = () => act(async () => undefined);
/** Opens a sheet as `useSheetBack` does. */
const open = async (back: SheetBack, close: () => void) => {
  const off = back.add(close);
  back.settle();
  await flush();
  return async () => {
    off();
    back.settle();
    await flush();
  };
};

describe('Back and the open sheet', () => {
  it('an open sheet is one entry; Back closes it and says the screen under it stays', async () => {
    const phone = standIn();
    const close = vi.fn();
    const off = await open(phone.back, close);
    expect(phone.entry()).toBe(1);
    expect(phone.win.location.href, 'the same address').toBe('https://app.test/?feed=1');
    expect(await phone.press()).toBe(true);
    expect(close).toHaveBeenCalledTimes(1);
    await off();
    expect(phone.entry()).toBe(0);
    expect(phone.asked(), 'nothing more to take back').toBe(0);
    expect(await phone.press(0), 'the next pop is the app’s').toBe(false);
  });

  it('a sheet closed by its own button takes its entry back, and that pop is nobody’s', async () => {
    const phone = standIn();
    const close = vi.fn();
    const off = await open(phone.back, close);
    await off();
    expect(phone.asked()).toBe(-1);
    expect(await phone.land()).toBe(true);
    expect(phone.entry()).toBe(0);
    expect(close).not.toHaveBeenCalled();
  });

  it('a sheet that hands over to another (the story viewer to the maker) keeps the one entry', async () => {
    const phone = standIn();
    const viewer = vi.fn();
    const maker = vi.fn();
    const off = phone.back.add(viewer);
    phone.back.settle();
    await flush();
    off();
    phone.back.add(maker);
    phone.back.settle();
    await flush();
    expect(phone.entry()).toBe(1);
    expect(phone.asked()).toBe(0);
    expect(await phone.press()).toBe(true);
    expect(maker).toHaveBeenCalledTimes(1);
    expect(viewer).not.toHaveBeenCalled();
  });

  it('a sheet over a sheet: Back closes the top one, then the other; two at once close both', async () => {
    const phone = standIn();
    const under = vi.fn();
    const top = vi.fn();
    await open(phone.back, under);
    await open(phone.back, top);
    expect(phone.entry()).toBe(2);
    await phone.press();
    expect([under.mock.calls.length, top.mock.calls.length]).toEqual([0, 1]);
    await phone.press();
    expect(under).toHaveBeenCalledTimes(1);
    await open(phone.back, under);
    await open(phone.back, top);
    expect(await phone.press(2)).toBe(true);
    expect([under.mock.calls.length, top.mock.calls.length]).toEqual([2, 2]);
  });

  it('two Backs that land beyond the sheet’s entry: it closes, and the app shows the screen they landed on', async () => {
    const phone = standIn();
    phone.win.history.pushState(deeperState(phone.win.history.state), '', 'https://app.test/?creator=ada');
    const close = vi.fn();
    await open(phone.back, close);
    expect(await phone.press(2)).toBe(false);
    expect(close).toHaveBeenCalledTimes(1);
    expect(phone.win.location.href).toBe('https://app.test/?feed=1');
  });

  it('a way out to another screen waits until the sheets and their entries are gone', async () => {
    const phone = standIn();
    const close = vi.fn();
    const go = vi.fn(() => phone.win.history.pushState(deeperState(phone.win.history.state), '', 'https://app.test/?creator=ada'));
    phone.back.leave(go);
    expect(go, 'at once with no sheet open').toHaveBeenCalledTimes(1);
    await phone.press();
    await open(phone.back, close);
    phone.back.leave(go);
    await flush();
    expect(close).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledTimes(1);
    await phone.land();
    expect(go).toHaveBeenCalledTimes(2);
    expect(phone.entry(), 'the creator’s page right over the screen').toBe(1);
    expect(depthOf(phone.win.history.state)).toBe(1);
  });

  it('keeps the address the screen wrote while the sheet closed (the feed moved on from a reported game)', async () => {
    const phone = standIn();
    const off = await open(phone.back, vi.fn());
    phone.write('https://app.test/?feed=1&g=next');
    await off();
    await phone.land();
    expect(phone.win.location.href).toBe('https://app.test/?feed=1&g=next');
  });

  it('while a sheet records, Back leaves it open and its entry in place', async () => {
    const phone = standIn();
    const close = vi.fn();
    await open(phone.back, close);
    const release = phone.back.hold();
    expect(await phone.press()).toBe(true);
    expect(close).not.toHaveBeenCalled();
    expect(phone.entry()).toBe(1);
    release();
    await phone.press();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('a history that takes no more entries: the sheet opens all the same', async () => {
    const phone = standIn();
    phone.win.history.pushState = () => {
      throw new Error('too many');
    };
    const off = await open(phone.back, vi.fn());
    expect(phone.entry()).toBe(0);
    await off();
    expect(phone.asked()).toBe(0);
  });

  it('a page loaded again with a sheet open (a reload, Back from Google): the sheet is gone, and so is its entry', async () => {
    const phone = standIn();
    phone.win.history.pushState(deeperState({}), '', 'https://app.test/?profile=1');
    await open(phone.back, vi.fn());
    await open(phone.back, vi.fn());
    expect(phone.entry()).toBe(3);
    const again = createSheetBack(phone.win);
    again.settle();
    await flush();
    expect(phone.asked(), 'both entries are taken back').toBe(-2);
    // A screen pushed over a sheet's entry copies its keys, and is no sheet: it stays.
    const other = standIn();
    await open(other.back, vi.fn());
    other.win.history.pushState(deeperState(other.win.history.state), '');
    createSheetBack(other.win).settle();
    await flush();
    expect(other.asked()).toBe(0);
  });

  it('the hooks: a sheet the app holds, and one that a screen draws itself', async () => {
    const phone = standIn();
    let show: (what: { app: boolean; own: boolean; busy: boolean }) => void = () => undefined;
    const closed = vi.fn();
    function Own({ busy }: { busy: boolean }) {
      useOwnSheetBack(() => closed('own'));
      useHoldBack(busy);
      return null;
    }
    function Screen() {
      const [open, setOpen] = useState({ app: false, own: false, busy: false });
      show = setOpen;
      useSheetBack(phone.back, open.app, () => closed('app'));
      return <SheetBackContext.Provider value={phone.back}>{open.own ? <Own busy={open.busy} /> : null}</SheetBackContext.Provider>;
    }
    const at = (what: Parameters<typeof show>[0]) => act(async () => show(what));
    render(<Screen />);
    await flush();
    expect(phone.entry(), 'none open').toBe(0);
    await at({ app: true, own: false, busy: false });
    expect(phone.entry()).toBe(1);
    await at({ app: false, own: true, busy: true });
    expect(phone.entry(), 'handed over').toBe(1);
    await phone.press();
    expect(closed).not.toHaveBeenCalled();
    await at({ app: false, own: true, busy: false });
    await phone.press();
    expect(closed.mock.calls).toEqual([['own']]);
    await at({ app: false, own: false, busy: false });
    expect(phone.asked()).toBe(0);
    await at({ app: false, own: true, busy: false });
    await at({ app: false, own: false, busy: false });
    expect(phone.asked(), 'closed by its own button').toBe(-1);
  });
});
