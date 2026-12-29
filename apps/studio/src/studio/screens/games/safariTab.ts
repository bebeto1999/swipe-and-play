/**
 * Safari on an iPhone or iPad, in a tab: it deletes what a website keeps on the device after 7 days of use without a visit to that site. The app added to
 * the Home Screen is spared (2026-12-29). So My projects says so there, and nowhere else.
 */
export function forgetsAfterAWeek(nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> & { standalone?: boolean } = navigator): boolean {
  const apple = /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);
  return apple && nav.standalone !== true;
}
