let working = 0;
/** Whether the AI is at work now, whatever the browser says about its screen: its answer comes to this page, so the page must stay. */
export const aiWorks = (): boolean => working > 0;

/**
 * Keeps the phone's screen on while the AI works (2026-12-28). A build takes minutes without a touch, and a phone that goes
 * dark cuts the connection its answer comes over: the whole build is lost. The browser lets the screen go whenever the page
 * is hidden, so it is asked again each time the page is back. A browser without this, or one that says no (a phone saving
 * its battery): the build goes on as before. Returns what lets the screen sleep again.
 */
export function stayAwake(): () => void {
  working += 1;
  if (typeof document === 'undefined' || !('wakeLock' in navigator)) return () => { working -= 1; };
  let on = true;
  const locks: WakeLockSentinel[] = [];
  const letGo = () => { for (const lock of locks.splice(0)) void lock.release().catch(() => undefined); };
  const ask = async () => {
    if (document.visibilityState !== 'visible') return;
    try { locks.push(await navigator.wakeLock.request('screen')); } catch { return; }
    if (!on) letGo();
  };
  document.addEventListener('visibilitychange', ask);
  void ask();
  return () => { working -= 1; on = false; document.removeEventListener('visibilitychange', ask); letGo(); };
}
