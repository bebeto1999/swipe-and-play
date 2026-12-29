/**
 * An iPhone lets a video play with sound only once a tap has started it, and the face's countdown ends long after the tap (2026-12-29:
 * the clip stood still while the face was recorded). Started inside the tap, the clip may be un-muted and played later on.
 */
export function freeForSound(media: HTMLMediaElement | null): void {
  if (!media) return;
  const still = media.paused;
  try {
    void media.play?.()?.catch(() => undefined);
    if (still) media.pause();
  } catch {
    // jsdom and old browsers.
  }
}
