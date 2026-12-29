import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  INSTALL_DONE_KEY,
  INSTALL_LATER_KEY,
  INSTALL_SNOOZE_DAYS,
  installChance,
  installPutAway,
  isIos,
  isStandalone,
  listenForInstall,
  promptInstall,
  resetInstallForTests,
  snoozeInstall,
} from './install';
import { catchEarlyPrompt, takeEarlyPrompt } from './earlyPrompt';

function memory() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k), map };
}
const DAY = 24 * 60 * 60 * 1000;
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

function fakeWindow(ua: string, standalone = false) {
  const target = new EventTarget();
  return Object.assign(target, {
    matchMedia: (q: string) => ({ matches: standalone && q.includes('standalone') }),
    navigator: { userAgent: ua, maxTouchPoints: 5 } as unknown as Navigator,
  }) as unknown as Window;
}
function promptEvent(outcome: 'accepted' | 'dismissed') {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  return Object.assign(event, { prompt: vi.fn(async () => undefined), userChoice: Promise.resolve({ outcome }) });
}

afterEach(() => resetInstallForTests());

describe('the install offer: what the device can do (2026-12-09)', () => {
  it('tells installed apps, iPhones and the rest apart', () => {
    expect(isStandalone(fakeWindow(ANDROID, true))).toBe(true);
    expect(isStandalone(fakeWindow(ANDROID))).toBe(false);
    expect(isIos({ userAgent: IPHONE, maxTouchPoints: 5 })).toBe(true);
    expect(isIos({ userAgent: ANDROID, maxTouchPoints: 5 })).toBe(false);
    expect(isIos({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', maxTouchPoints: 5 }), 'an iPad').toBe(true);
    expect(isIos({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', maxTouchPoints: 0 }), 'a Mac').toBe(false);
  });

  it('offers the browser prompt once it came, iOS its two taps, nothing when installed or without a way', () => {
    const android = fakeWindow(ANDROID);
    const storage = memory();
    listenForInstall(android, storage);
    expect(installChance(android as never)).toBeNull();
    const event = promptEvent('dismissed');
    android.dispatchEvent(event);
    expect(event.defaultPrevented, 'the browser’s own bar stays away').toBe(true);
    expect(installChance(android as never)).toBe('prompt');
    expect(installChance(fakeWindow(IPHONE) as never)).toBe('prompt'); // the kept prompt wins wherever it came
    resetInstallForTests();
    expect(installChance(fakeWindow(IPHONE) as never)).toBe('ios');
    expect(installChance(fakeWindow(IPHONE, true) as never)).toBeNull();
    expect(installChance(fakeWindow(`${IPHONE} Instagram 361.0.0.35.82`) as never), 'a browser inside another app cannot add it').toBeNull();
  });

  it('the prompt: accepted ends the offer on the device; it is used once', async () => {
    const android = fakeWindow(ANDROID);
    const storage = memory();
    listenForInstall(android, storage);
    const event = promptEvent('accepted');
    android.dispatchEvent(event);
    expect(await promptInstall(storage)).toBe(true);
    expect(event.prompt).toHaveBeenCalledOnce();
    expect(storage.getItem(INSTALL_DONE_KEY)).toBe('1');
    expect(installPutAway(storage)).toBe(true);
    expect(await promptInstall(storage), 'no prompt left').toBe(false);
  });

  it('appinstalled ends it too', () => {
    const android = fakeWindow(ANDROID);
    const storage = memory();
    listenForInstall(android, storage);
    android.dispatchEvent(promptEvent('dismissed'));
    android.dispatchEvent(new Event('appinstalled'));
    expect(installChance(android as never)).toBeNull();
    expect(storage.getItem(INSTALL_DONE_KEY)).toBe('1');
  });

  it('Not now puts it away for a week', () => {
    const storage = memory();
    const now = 1_800_000_000_000;
    expect(installPutAway(storage, now)).toBe(false);
    snoozeInstall(storage, now);
    expect(storage.getItem(INSTALL_LATER_KEY)).toBe(String(now));
    expect(installPutAway(storage, now + 1)).toBe(true);
    expect(installPutAway(storage, now + INSTALL_SNOOZE_DAYS * DAY - 1)).toBe(true);
    expect(installPutAway(storage, now + INSTALL_SNOOZE_DAYS * DAY)).toBe(false);
  });
});

describe('a prompt that came before the app (2026-12-22)', () => {
  it('is kept for the offer', () => {
    const page = new EventTarget() as unknown as Window;
    catchEarlyPrompt(page);
    const event = promptEvent('dismissed');
    page.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    const android = fakeWindow(ANDROID);
    listenForInstall(android, null);
    expect(installChance(android)).toBe('prompt');
    expect(takeEarlyPrompt()).toBeNull();
  });
});
