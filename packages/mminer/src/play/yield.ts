/**
 * Lets the browser breathe (events, asset loads) without a timer. Timers in a hidden or covered page
 * are slowed to once a second or less, which turned a 90-second bot run into many minutes; a message
 * channel answers on the next turn of the event loop either way.
 */
export function yieldNow(): Promise<void> {
  if (typeof MessageChannel === 'undefined') return new Promise((r) => setTimeout(r, 0));
  return new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
}

/** Real waiting time that also passes in a background page. */
export async function waitReal(ms: number): Promise<void> {
  // Long waits in a visible page can use a timer; short ones yield, since a covered page may still
  // get its timers slowed.
  if (typeof document === 'undefined' || (!document.hidden && ms >= 200)) { await new Promise<void>((r) => setTimeout(r, ms)); return; }
  const end = performance.now() + ms;
  while (performance.now() < end) await yieldNow();
}
