import { createContext, useContext, useEffect, useRef } from 'react';
import { deeperState, depthOf } from './history';

/**
 * The phone's Back closes the sheet on screen (2026-12-28). Until now a sheet over the app (Share, the comments, a story,
 * the story maker, Report, Sign in...) was no history entry: Back changed the screen behind it, and on Home it left the app.
 *
 * One way for every sheet, after the pattern of `grid/openGame.ts`: each open sheet has a history entry of its own (the
 * same address), so Back pops it and closes the top one, and a sheet closed by its own button takes its entry back with it
 * (that pop is ours to ignore). The entries are settled once React has drawn the change, so a sheet that hands over to
 * another (the story viewer to the maker) keeps the one entry. A move to another screen from a sheet goes through `leave`:
 * the sheets close, their entries go, and only then the app moves; a move made on top of them would be popped with them.
 * How far a pop went is read from the entries' depth (`shell/history.ts`), so two Backs at once close the sheet and still
 * move the screen.
 */
export interface SheetBack {
  /** A sheet opened: `close` closes it. Answers what takes it off again once it is closed. */
  add: (close: () => void) => () => void;
  /** A sheet is open: the app's, or one a screen draws itself. */
  open: () => boolean;
  /** Makes the history's entries match the open sheets, once the change on screen is done. */
  settle: () => void;
  /** Back is not for the sheet for now (it records): answers what gives it back. */
  hold: () => () => void;
  /** Asked first at every pop of the history: true when it was the sheets' and the screen under them stays. */
  tookPop: () => boolean;
  /** Runs `go` (a move to another screen) with every sheet closed and its entry gone; at once when none is open. */
  leave: (go: () => void) => void;
}

/** In a sheet's entry: which of the sheets' entries it is, and its depth (a screen's entry pushed over it copies the key, and lies deeper). */
const SHEET_KEY = 'sapSheet';
const entriesAt = (state: unknown): number => {
  const mark = (state as { [SHEET_KEY]?: { n: number; depth: number } } | null)?.[SHEET_KEY];
  return mark && mark.depth === depthOf(state) ? mark.n : 0;
};

export function createSheetBack(win: Window = window): SheetBack {
  // The open sheets, the top one last.
  let sheets: Array<() => void> = [];
  // How many entries of theirs lie under the page, and the depth of the entry they lie on. A page loaded again on a sheet's
  // entry (a reload, Back from Google's sign-in) shows no sheet: the first `settle` takes its entries back, or a Back would do nothing.
  let entries = win.history.length > 1 ? entriesAt(win.history.state) : 0;
  let under = depthOf(win.history.state) - entries;
  // A step back we asked for ourselves: its pop is ours to ignore. The address of the entry it leaves, which the one it lands on takes.
  let leaving: string | null = null;
  let holds = 0;
  let settling = false;
  let waiting: Array<() => void> = [];

  const settleNow = () => {
    settling = false;
    if (leaving !== null) return; // The pop settles again.
    while (entries < sheets.length) {
      try {
        if (entries === 0) under = depthOf(win.history.state);
        win.history.pushState(deeperState(win.history.state, { [SHEET_KEY]: { n: entries + 1, depth: depthOf(win.history.state) + 1 } }), '');
        entries += 1;
      } catch {
        // The browser takes no more entries for now: this sheet closes by its own buttons only.
        break;
      }
    }
    if (entries > sheets.length) {
      leaving = win.location.href;
      win.history.go(sheets.length - entries);
      return;
    }
    if (entries > 0) return;
    const due = waiting;
    waiting = [];
    for (const go of due) go();
  };
  const settle = () => {
    if (settling) return;
    settling = true;
    queueMicrotask(settleNow);
  };

  return {
    add(close) {
      sheets.push(close);
      return () => {
        sheets = sheets.filter((sheet) => sheet !== close);
      };
    },
    open: () => sheets.length > 0,
    settle,
    hold() {
      holds += 1;
      return () => {
        holds -= 1;
      };
    },
    tookPop() {
      if (entries === 0) return false;
      const depth = depthOf(win.history.state);
      const left = Math.min(entries, Math.max(0, depth - under));
      const gone = entries - left;
      if (gone === 0) return false;
      entries = left;
      const from = leaving;
      leaving = null;
      if (from === null) {
        // The player's Back: the top sheet closes. While it records it stays, and gets its entry back.
        if (holds === 0) for (const close of sheets.splice(-gone).reverse()) close();
      } else if (depth >= under && win.location.href !== from) {
        // What the screen wrote into the address as the sheet closed (a report takes its game off the feed) stays written.
        win.history.replaceState(win.history.state, '', from);
      }
      settle();
      return depth >= under;
    },
    leave(go) {
      if (entries === 0 && sheets.length === 0) return go();
      waiting.push(go);
      for (const close of sheets.splice(0).reverse()) close();
      settle();
    },
  };
}

/** The app's (App.tsx), for a sheet that a screen draws itself; null: no Back to catch (tests). */
export const SheetBackContext = createContext<SheetBack | null>(null);

/** Back closes this sheet while it is `open` (App.tsx, for the sheets it holds). */
export function useSheetBack(back: SheetBack | null, open: boolean, close: () => void): void {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!back) return;
    back.settle();
    return open ? back.add(() => latest.current()) : undefined;
  }, [back, open]);
}

/** The same for a sheet that is drawn only while it is open: called in the sheet itself. */
export function useOwnSheetBack(close: () => void): void {
  const back = useContext(SheetBackContext);
  useSheetBack(back, true, close);
  useEffect(() => () => back?.settle(), [back]);
}

/** The same for a small menu (a More), drawn inside it: Back closes the menu and the screen stays. */
export function MenuBack({ close }: { close: () => void }): null {
  useOwnSheetBack(close);
  return null;
}

/** Back does nothing while `on` (a sheet that records or prepares a video: its Close is off too). */
export function useHoldBack(on: boolean): void {
  const back = useContext(SheetBackContext);
  useEffect(() => (on ? back?.hold() : undefined), [back, on]);
}
