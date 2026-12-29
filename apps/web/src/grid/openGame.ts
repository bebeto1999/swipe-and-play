import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { deeperState, depthOf } from '../shell/history';
import { SheetBackContext } from '../shell/sheetBack';

/**
 * The open game of a list screen (step 18's grid, step 29's Saved screen): one at a time, a history
 * entry of its own (the same URL, `stateKey` in the history state) so the browser's Back and a
 * phone's back gesture close it; the screen's own Back pops that entry (its popstate is ignored).
 * Focus follows: the player's Play (`playSelector`) when a game opens, the tile it came from when the
 * list returns.
 */
export interface OpenGame {
  /** The open game's id, or null. */
  openId: string | null;
  /** Opens a game from its tile. */
  open: (id: string, tile: HTMLElement | null) => void;
  /** Closes the open game (the bar's Back, Escape): the list returns. */
  back: () => void;
}

export function useOpenGame(stateKey: string, playSelector: string): OpenGame {
  const sheetBack = useContext(SheetBackContext);
  const [openId, setOpenId] = useState<string | null>(null);
  const openRef = useRef(false);
  openRef.current = openId !== null;
  // The open game is a history entry of ours: Back pops it; the popstate that follows is ours to ignore.
  const pushed = useRef(false);
  const ignorePop = useRef(false);
  // How deep that entry is: a pop that lands on it closed something over the game (a sheet), not the game.
  const depth = useRef(Infinity);
  // The tile that opened the game gets focus back when the list returns.
  const opener = useRef<HTMLElement | null>(null);
  const focusWanted = useRef<'play' | 'tile' | null>(null);

  const open = useCallback(
    (id: string, tile: HTMLElement | null) => {
      opener.current = tile;
      focusWanted.current = 'play';
      setOpenId(id);
      try {
        // v1.1 step 2: one entry deeper than the list's (`shell/history.ts`): a tab switch knows how far back it is.
        window.history.pushState(deeperState(window.history.state, { [stateKey]: id }), '');
        pushed.current = true;
        depth.current = depthOf(window.history.state);
      } catch {
        pushed.current = false;
        depth.current = Infinity;
      }
    },
    [stateKey],
  );

  const back = useCallback(() => {
    if (!openRef.current) return;
    focusWanted.current = 'tile';
    setOpenId(null);
    if (pushed.current) {
      pushed.current = false;
      const step = () => {
        ignorePop.current = true;
        window.history.back();
      };
      // A game reported from its sheet closes with it: one step after the other (2026-12-28). Asked for at once, a browser may
      // make one step of the two, and a Back that does nothing stays behind.
      if (sheetBack) sheetBack.leave(step);
      else step();
    }
  }, [sheetBack]);

  // The browser's Back (or a phone's back gesture) while a game is open closes it.
  useEffect(() => {
    const onPop = () => {
      if (ignorePop.current) {
        ignorePop.current = false;
        return;
      }
      if (!openRef.current || depthOf(window.history.state) >= depth.current) return;
      pushed.current = false;
      focusWanted.current = 'tile';
      setOpenId(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Focus follows: the card's Play when a game opens, the tile it came from when the list returns.
  useEffect(() => {
    const wanted = focusWanted.current;
    focusWanted.current = null;
    if (wanted === 'play')
      document.querySelector<HTMLElement>(playSelector)?.focus({ preventScroll: true });
    else if (wanted === 'tile') opener.current?.focus({ preventScroll: true });
  }, [openId, playSelector]);

  return { openId, open, back };
}
