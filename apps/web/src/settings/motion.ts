/**
 * The in-app "Reduce motion" setting (step 32): a class on the document's root that the app's own CSS
 * reads beside `prefers-reduced-motion` (base.css's Floor rule has a twin for it in settings.css), so
 * every transition and animation ends at once and the feed's scroll stops gliding. The card's preview
 * reads it too (`detectPreviewEnv`: a clip game stays still under it, as under the system setting).
 */
export const REDUCE_MOTION_CLASS = 'reduce-motion';

/** Puts the class on (or takes it off) the root element. */
export function applyReduceMotion(root: Element | null | undefined, on: boolean): void {
  root?.classList.toggle(REDUCE_MOTION_CLASS, on);
}

/** Whether the app asks for less motion itself (the class is on the root). */
export function appReducesMotion(doc: Document | undefined = typeof document === 'undefined' ? undefined : document): boolean {
  return doc?.documentElement.classList.contains(REDUCE_MOTION_CLASS) === true;
}

/** Whether the system asks for less motion (`prefers-reduced-motion: reduce`); false where it cannot say. */
export function systemReducesMotion(win: Window | undefined = typeof window === 'undefined' ? undefined : window): boolean {
  try {
    return typeof win?.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}
