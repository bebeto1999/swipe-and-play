import { StrictMode } from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { named, testTracker } from '../test/events';
import { AdBreak } from './AdBreak';
import { INTERSTITIAL_SKIP_SECONDS, PLACEHOLDER_INTERSTITIAL_SECONDS, createPlaceholderProvider } from './placeholder';
import type { AdProvider } from './provider';

const GAME = { id: 'moon-hop', title: 'Moon Hop', template: 'runner' };

afterEach(() => {
  vi.useRealTimers();
});

/** The break's `ad` events as `kind:act`. */
const acts = (events: ReturnType<typeof testTracker>) => named(events.recent(), 'ad').map((e) => `${e.data.kind}:${e.data.act}`);

describe('AdBreak (step 34)', () => {
  it('logs shown, then skipped when the player skips it, and tells its owner', async () => {
    vi.useFakeTimers();
    const events = testTracker();
    const onShown = vi.fn();
    const onSkippable = vi.fn();
    const onResult = vi.fn();
    const { getByTestId } = render(<AdBreak kind="interstitial" provider={createPlaceholderProvider()} running events={events} game={GAME} onShown={onShown} onSkippable={onSkippable} onResult={onResult} testId="slot" />);
    expect(getByTestId('slot').querySelector('[data-testid="house-ad"]')).not.toBeNull();
    expect(onShown).toHaveBeenCalledTimes(1);
    expect(acts(events)).toEqual(['interstitial:shown']);
    expect(named(events.recent(), 'ad')[0]?.game).toBe('moon-hop');
    act(() => void vi.advanceTimersByTime(INTERSTITIAL_SKIP_SECONDS * 1000));
    expect(onSkippable).toHaveBeenCalledTimes(1);
    await act(async () => getByTestId('slot').querySelector<HTMLButtonElement>('[data-testid="ad-skip"]')?.click());
    expect(onResult).toHaveBeenCalledWith({ outcome: 'skipped' });
    expect(acts(events)).toEqual(['interstitial:shown', 'interstitial:skipped']);
  });

  it('logs completed for a break waited out; an aborted one tells its owner nothing', async () => {
    vi.useFakeTimers();
    const events = testTracker();
    const onResult = vi.fn();
    const view = render(<AdBreak kind="interstitial" provider={createPlaceholderProvider()} running events={events} game={GAME} onResult={onResult} />);
    act(() => void vi.advanceTimersByTime(PLACEHOLDER_INTERSTITIAL_SECONDS * 1000));
    // The card leaves (a swipe on after the end): aborted a tick later, completed, no result to the owner.
    view.rerender(<AdBreak kind="interstitial" provider={createPlaceholderProvider()} running={false} events={events} game={GAME} onResult={onResult} />);
    await act(async () => void vi.advanceTimersByTime(1));
    expect(acts(events)).toEqual(['interstitial:shown', 'interstitial:completed']);
    expect(onResult).not.toHaveBeenCalled();
  });

  it('a break that leaves the DOM mid-countdown is skipped, once', async () => {
    vi.useFakeTimers();
    const events = testTracker();
    const view = render(<AdBreak kind="rewarded" provider={createPlaceholderProvider()} running events={events} game={GAME} />);
    view.unmount();
    await act(async () => void vi.advanceTimersByTime(1));
    expect(acts(events)).toEqual(['rewarded:shown', 'rewarded:skipped']);
  });

  it('is StrictMode-safe: React’s development re-run keeps the same break, logged once', async () => {
    vi.useFakeTimers();
    const events = testTracker();
    let shows = 0;
    const real = createPlaceholderProvider();
    const counting: AdProvider = { ...real, showInterstitial: (ctx) => ((shows += 1), real.showInterstitial(ctx)) };
    const { container } = render(
      <StrictMode>
        <AdBreak kind="interstitial" provider={counting} running events={events} game={GAME} />
      </StrictMode>,
    );
    await act(async () => void vi.advanceTimersByTime(1));
    expect(shows).toBe(1);
    expect(acts(events)).toEqual(['interstitial:shown']);
    expect(container.querySelectorAll('[data-testid="house-ad"]')).toHaveLength(1);
  });

  it('logs nothing for a provider that shows nothing', async () => {
    const events = testTracker();
    const empty: AdProvider = { name: 'placeholder', ready: () => true, showInterstitial: () => Promise.resolve({ outcome: 'unavailable' }), showRewarded: () => Promise.resolve({ outcome: 'unavailable' }) };
    const onResult = vi.fn();
    await act(async () => void render(<AdBreak kind="interstitial" provider={empty} running events={events} onResult={onResult} />));
    expect(acts(events)).toEqual([]);
    expect(onResult).toHaveBeenCalledWith({ outcome: 'unavailable' });
  });
});
