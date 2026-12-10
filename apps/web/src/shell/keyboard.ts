import { useEffect, useState, type CSSProperties } from 'react';

/**
 * The owner's feedback of 2026-12-09: on a phone the comment sheet sat under the keyboard. A sheet is `position: fixed` on
 * the LAYOUT viewport (inset 0), and the keyboard shrinks only the VISUAL viewport: always on iOS Safari, and on Android
 * Chrome by default (`interactive-widget=resizes-visual`). So while a field has the keyboard up, a sheet follows
 * `window.visualViewport` (its `resize` and `scroll`): the sheet's box becomes the visible part of the page (its top at the
 * viewport's `offsetTop`, its height the viewport's), so the panel and its field sit right above the keyboard and the list
 * scrolls in what is left (`--sheet-height` caps the panel; `data-keyboard` lets a sheet drop what it can spare).
 *
 * The viewport meta keeps its default (no `interactive-widget=resizes-content`): that would resize the whole layout, the
 * feed card and the game's frame under the sheet included, each time a keyboard opens; following the visual viewport gives
 * the same result on Android and is the only way on iOS. With no keyboard (and no `visualViewport`) nothing changes: the
 * sheet keeps its CSS.
 */

/** What a sheet reads of the visual viewport: the visible part of the page, in the layout viewport's CSS pixels. */
export interface ViewportBox {
  /** The visible part's top (the visual viewport's `offsetTop`). */
  top: number;
  /** The visible part's height (the visual viewport's `height`). */
  height: number;
  /** How much shorter it is than the layout viewport (the keyboard, mostly). */
  shortBy: number;
}

/** The part of `VisualViewport` a sheet reads (tests hand in a fake). */
export interface VisualViewportLike extends EventTarget {
  readonly height: number;
  readonly offsetTop: number;
  readonly scale?: number;
}

/** Shorter than the layout by this much or more: a keyboard (a toolbar settling or a rounding is less). */
export const KEYBOARD_MIN_PX = 80;

/** The visible part of the page from the visual viewport and the layout viewport's height. */
export function viewportBox(viewport: Pick<VisualViewportLike, 'height' | 'offsetTop'>, layoutHeight: number): ViewportBox {
  const top = Math.max(0, Math.round(viewport.offsetTop));
  const height = Math.max(0, Math.round(viewport.height));
  return { top, height, shortBy: Math.max(0, Math.round(layoutHeight) - height) };
}

/** A keyboard is up: the visible part is a keyboard shorter than the layout, at the page's own zoom (a pinch is not one). */
export const keyboardUp = (box: ViewportBox | null, scale = 1): boolean => box !== null && box.shortBy >= KEYBOARD_MIN_PX && Math.abs(scale - 1) < 0.01;

/** The sheet's box while the visible part differs from the layout (a keyboard, or the page scrolled under it); else none. */
export function sheetStyle(box: ViewportBox | null, keyboard: boolean): CSSProperties | undefined {
  if (!box || (!keyboard && box.top === 0)) return undefined;
  return { top: `${box.top}px`, bottom: 'auto', height: `${box.height}px`, ['--sheet-height' as string]: `${box.height}px` };
}

type Viewport = { box: ViewportBox; scale: number } | null;

const layoutHeight = (): number => document.documentElement.clientHeight || window.innerHeight;

function readViewport(): Viewport {
  if (typeof window === 'undefined') return null;
  const viewport = window.visualViewport as VisualViewportLike | null | undefined;
  if (!viewport) return null;
  return { box: viewportBox(viewport, layoutHeight()), scale: viewport.scale ?? 1 };
}

const same = (a: Viewport, b: Viewport): boolean =>
  a === b || (a !== null && b !== null && a.scale === b.scale && a.box.top === b.box.top && a.box.height === b.box.height && a.box.shortBy === b.box.shortBy);

/**
 * For a sheet with a text field: follows the visual viewport while it is open. `style` goes on the sheet (`.sheet`), and
 * `keyboard` says the keyboard is up (`data-keyboard="open"`).
 */
export function useSheetViewport(): { style: CSSProperties | undefined; keyboard: boolean } {
  const [viewport, setViewport] = useState<Viewport>(readViewport);
  useEffect(() => {
    const visual = window.visualViewport as VisualViewportLike | null | undefined;
    if (!visual) return;
    const update = () => {
      const next = readViewport();
      setViewport((was) => (same(was, next) ? was : next));
    };
    visual.addEventListener('resize', update);
    visual.addEventListener('scroll', update);
    update();
    return () => {
      visual.removeEventListener('resize', update);
      visual.removeEventListener('scroll', update);
    };
  }, []);
  const keyboard = keyboardUp(viewport?.box ?? null, viewport?.scale ?? 1);
  return { style: sheetStyle(viewport?.box ?? null, keyboard), keyboard };
}
