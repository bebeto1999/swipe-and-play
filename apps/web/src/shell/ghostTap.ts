/**
 * A tap acts on what the player saw when the finger came down, never on what came up or lay under it in the same breath
 * (2026-12-28). A sheet closes at the first tap on its button, so the second half of a double tap landed on whatever lies under
 * it: Save on Edit profile, tapped twice, signed the player out ("Sign out" is right there), and Not now opened Create. A sheet
 * that opens under a double tap got the second half too: Share closed again at once, and a comment was liked. And a story
 * closes as the finger lifts, so the click of that same tap opened the game that lies under it on Home. All of these go
 * nowhere. Every other tap passes: two quick ones on one screen (Like, the next story), a tap elsewhere, the keyboard's.
 */
export const GHOST_TAP_MS = 400;
export const GHOST_TAP_PX = 30;

const SHEETS = '.sheet, [role="dialog"], [role="alertdialog"]';
/** The sheet a tap is on, or null: the screen itself. */
const sheetOf = (target: EventTarget | null): Element | null => (target instanceof Element ? target.closest(SHEETS) : null);

export function catchGhostTaps(win: Window = window): () => void {
  let last: { at: number; x: number; y: number; sheet: Element | null } | null = null;
  let pressed: Element | null = null;
  const onDown = (event: PointerEvent) => {
    pressed = sheetOf(event.target);
  };
  const onClick = (event: MouseEvent) => {
    // `detail` 0: the keyboard's click, or a script's.
    if (event.detail === 0) return;
    const { timeStamp: at, clientX: x, clientY: y } = event;
    const sheet = sheetOf(event.target);
    const again = last !== null && at - last.at <= GHOST_TAP_MS && Math.hypot(x - last.x, y - last.y) <= GHOST_TAP_PX;
    if ((again && last!.sheet !== sheet) || (pressed !== null && !pressed.isConnected)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    last = { at, x, y, sheet };
  };
  // Before React's own listener, which is on the app's root.
  win.addEventListener('pointerdown', onDown, { capture: true, passive: true });
  win.addEventListener('click', onClick, true);
  return () => {
    win.removeEventListener('pointerdown', onDown, { capture: true });
    win.removeEventListener('click', onClick, true);
  };
}
