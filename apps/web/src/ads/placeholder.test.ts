import { afterEach, describe, expect, it, vi } from 'vitest';
import { STATUS_COPY } from '../create/reactions';
import { CHALLENGE_COPY } from '../create/WeeklyChallenge';
import { FR } from '../i18n/fr';
import { AD_LABEL, CLOSE_AD, HOUSE_CARDS, HOUSE_FROM, INTERSTITIAL_SKIP_SECONDS, NEXT_GAME, PLACEHOLDER_INTERSTITIAL_SECONDS, REWARDED_SECONDS, REWARD_READY, SKIP_AD, createPlaceholderProvider, rewardIn, skipIn } from './placeholder';
import { noAdsProvider, type AdContext, type AdResult } from './provider';

// The placeholder draws plain DOM into the slot, like a real SDK; its countdown ticks once a second on
// timers the test fakes. Nothing here touches the network.

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

function slotted(extra: Partial<AdContext> = {}) {
  const slot = document.createElement('div');
  document.body.append(slot);
  const controller = new AbortController();
  const onShown = vi.fn();
  const onSkippable = vi.fn();
  const ctx: AdContext = { slot, signal: controller.signal, onShown, onSkippable, ...extra };
  const card = () => slot.querySelector<HTMLElement>('[data-testid="house-ad"]');
  const button = (id: string) => slot.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
  return { slot, controller, ctx, onShown, onSkippable, card, button };
}

/** Settles a promise into a box the test can read synchronously after flushing microtasks. */
function watch(promise: Promise<AdResult>) {
  const box: { result: AdResult | null } = { result: null };
  void promise.then((result) => void (box.result = result));
  return box;
}

it('says nothing the app has left behind (2026-12-28): the game maker is there, Saved is on the profile, no Discover', () => {
  const lines = [...HOUSE_CARDS.map((card) => card.line), ...Object.values(STATUS_COPY).map((copy) => copy.line), CHALLENGE_COPY.judges];
  expect(lines.filter((line) => /on the way|Discover|top of the screen/.test(line))).toEqual([]);
  expect(lines.filter((line) => !FR[line])).toEqual([]);
});

const flush = () => Promise.resolve().then(() => Promise.resolve());

describe('placeholderProvider: the interstitial (step 34)', () => {
  it('shows a clearly labelled house card with a countdown, then a skip; a skip before its end is skipped', async () => {
    vi.useFakeTimers();
    const provider = createPlaceholderProvider();
    expect(provider.name).toBe('placeholder');
    expect(provider.ready()).toBe(true);
    const { ctx, card, button, onShown, onSkippable, slot } = slotted();
    const box = watch(provider.showInterstitial(ctx));
    expect(onShown).toHaveBeenCalledTimes(1);
    expect(card()?.getAttribute('aria-label')).toBe(AD_LABEL);
    expect(card()?.dataset.kind).toBe('interstitial');
    expect(card()?.dataset.state).toBe('counting');
    expect(slot.querySelector('.house__tag')?.textContent).toBe(AD_LABEL);
    expect(slot.querySelector('.house__title')?.textContent).toBe(HOUSE_CARDS[0]?.title);
    expect(slot.querySelector('.house__from')?.textContent).toBe(HOUSE_FROM);
    expect(button('ad-skip')?.textContent).toBe(skipIn(INTERSTITIAL_SKIP_SECONDS));
    expect(button('ad-skip')?.getAttribute('aria-disabled')).toBe('true');
    // A click while it counts down does nothing.
    button('ad-skip')?.click();
    await flush();
    expect(box.result).toBeNull();
    vi.advanceTimersByTime(2000);
    expect(button('ad-skip')?.textContent).toBe(skipIn(INTERSTITIAL_SKIP_SECONDS - 2));
    expect(onSkippable).not.toHaveBeenCalled();
    vi.advanceTimersByTime((INTERSTITIAL_SKIP_SECONDS - 2) * 1000);
    expect(onSkippable).toHaveBeenCalledTimes(1);
    expect(card()?.dataset.state).toBe('skippable');
    expect(button('ad-skip')?.textContent).toBe(SKIP_AD);
    expect(button('ad-skip')?.hasAttribute('aria-disabled')).toBe(false);
    button('ad-skip')?.click();
    await flush();
    expect(box.result).toEqual({ outcome: 'skipped' });
    expect(slot.childElementCount, 'the card cleans its slot').toBe(0);
  });

  it('runs to its end when waited out: Next game, completed; and the rotation moves on', async () => {
    vi.useFakeTimers();
    const provider = createPlaceholderProvider();
    const first = slotted();
    const box = watch(provider.showInterstitial(first.ctx));
    vi.advanceTimersByTime(PLACEHOLDER_INTERSTITIAL_SECONDS * 1000);
    expect(first.card()?.dataset.state).toBe('ended');
    expect(first.button('ad-skip')?.textContent).toBe(NEXT_GAME);
    vi.advanceTimersByTime(60_000);
    expect(first.button('ad-skip')?.textContent, 'nothing ticks after the end').toBe(NEXT_GAME);
    first.button('ad-skip')?.click();
    await flush();
    expect(box.result).toEqual({ outcome: 'completed' });
    const second = slotted();
    void provider.showInterstitial(second.ctx);
    expect(second.slot.querySelector('.house__title')?.textContent).toBe(HOUSE_CARDS[1]?.title);
  });

  it('tears down at once when the player leaves: skipped before its end, completed after', async () => {
    vi.useFakeTimers();
    const provider = createPlaceholderProvider();
    const early = slotted();
    const left = watch(provider.showInterstitial(early.ctx));
    vi.advanceTimersByTime(6000);
    early.controller.abort();
    await flush();
    expect(left.result).toEqual({ outcome: 'skipped' });
    expect(early.slot.childElementCount).toBe(0);
    const late = slotted();
    const waited = watch(provider.showInterstitial(late.ctx));
    vi.advanceTimersByTime(PLACEHOLDER_INTERSTITIAL_SECONDS * 1000);
    late.controller.abort();
    await flush();
    expect(waited.result).toEqual({ outcome: 'completed' });
    expect(vi.getTimerCount(), 'no timer left behind').toBe(0);
  });

  it('holds its countdown while the page is hidden', () => {
    vi.useFakeTimers();
    let hidden = true;
    const provider = createPlaceholderProvider({ hidden: () => hidden });
    const { ctx, button, onSkippable } = slotted();
    void provider.showInterstitial(ctx);
    vi.advanceTimersByTime(30_000);
    expect(onSkippable).not.toHaveBeenCalled();
    expect(button('ad-skip')?.textContent).toBe(skipIn(INTERSTITIAL_SKIP_SECONDS));
    hidden = false;
    vi.advanceTimersByTime(INTERSTITIAL_SKIP_SECONDS * 1000);
    expect(onSkippable).toHaveBeenCalledTimes(1);
  });
});

describe('placeholderProvider: the rewarded ad (step 34)', () => {
  it('counts down to its reward, then Continue playing completes it', async () => {
    vi.useFakeTimers();
    const provider = createPlaceholderProvider();
    const { ctx, card, button, onShown, onSkippable, slot } = slotted();
    const box = watch(provider.showRewarded(ctx));
    expect(onShown).toHaveBeenCalledTimes(1);
    expect(card()?.dataset.kind).toBe('rewarded');
    expect(button('ad-reward')?.textContent).toBe(rewardIn(REWARDED_SECONDS));
    expect(button('ad-reward')?.getAttribute('aria-disabled')).toBe('true');
    expect(button('ad-close')?.textContent).toBe(CLOSE_AD);
    button('ad-reward')?.click();
    await flush();
    expect(box.result).toBeNull();
    vi.advanceTimersByTime(REWARDED_SECONDS * 1000);
    expect(onSkippable, 'a rewarded ad is not skipped into a reward').not.toHaveBeenCalled();
    expect(button('ad-reward')?.textContent).toBe(REWARD_READY);
    expect(button('ad-close'), 'once earned, Continue playing is the way on').toBeNull();
    button('ad-reward')?.click();
    await flush();
    expect(box.result).toEqual({ outcome: 'completed' });
    expect(slot.childElementCount).toBe(0);
  });

  it('closed early, or left, earns nothing', async () => {
    vi.useFakeTimers();
    const provider = createPlaceholderProvider();
    const closed = slotted();
    const box = watch(provider.showRewarded(closed.ctx));
    vi.advanceTimersByTime(2000);
    closed.button('ad-close')?.click();
    await flush();
    expect(box.result).toEqual({ outcome: 'skipped' });
    const left = slotted();
    const leftBox = watch(provider.showRewarded(left.ctx));
    left.controller.abort();
    await flush();
    expect(leftBox.result).toEqual({ outcome: 'skipped' });
  });
});

describe('noAdsProvider', () => {
  it('is never ready and shows nothing', async () => {
    expect(noAdsProvider.name).toBe('none');
    expect(noAdsProvider.ready()).toBe(false);
    const { ctx, slot, onShown } = slotted();
    await expect(noAdsProvider.showInterstitial(ctx)).resolves.toEqual({ outcome: 'unavailable' });
    await expect(noAdsProvider.showRewarded(ctx)).resolves.toEqual({ outcome: 'unavailable' });
    expect(onShown).not.toHaveBeenCalled();
    expect(slot.childElementCount).toBe(0);
  });
});
