import { useEffect, useRef } from 'react';
import type { AdKind } from '@sap/shared';
import type { Tracker } from '../events/track';
import { trackAd, type AdEventGame } from './ads';
import { showAd, type AdProvider, type AdResult } from './provider';

/**
 * One ad break on screen (step 34): an empty slot the provider fills (`provider.ts`), held while
 * `running` is true. It logs the break's own `ad` events, once each: `shown` when the provider says the
 * ad is up, then `completed` or `skipped` when it resolves (a break the player left, or that left the
 * DOM, is aborted and resolves `skipped` unless it had already run to its end). A provider that shows
 * nothing (`unavailable`, `failed` before it was up) logs nothing. `onResult` hears only an end the
 * player made on the ad itself (its skip, its Continue playing, its close), never an abort.
 *
 * StrictMode-safe: the abort waits a tick and React's development re-run of the effect cancels it, so the
 * same break goes on and nothing is logged twice.
 */
export interface AdBreakProps {
  kind: AdKind;
  provider: AdProvider;
  /** The break runs while true; false (or leaving the DOM) aborts it. */
  running: boolean;
  events: Pick<Tracker, 'track'>;
  /** The game the break follows or rewards (the event's game; context for the provider). */
  game?: AdEventGame & { title: string };
  onShown?: () => void;
  onSkippable?: () => void;
  onResult?: (result: AdResult) => void;
  /** Focus the ad's first control when it shows (a rewarded break the player just asked for). */
  autoFocus?: boolean;
  className?: string;
  testId?: string;
}

interface Session {
  controller: AbortController;
  abortTimer: ReturnType<typeof setTimeout> | null;
  shown: boolean;
}

export function AdBreak(props: AdBreakProps) {
  const { running, className, testId } = props;
  const slot = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const session = useRef<Session | null>(null);

  useEffect(() => {
    if (!running) return;
    const open = session.current;
    if (open) {
      // React's development re-run: the same break goes on.
      if (open.abortTimer !== null) clearTimeout(open.abortTimer);
      open.abortTimer = null;
    } else if (slot.current) {
      const target = slot.current;
      const { provider, kind, events, game } = latest.current;
      const controller = new AbortController();
      const current: Session = { controller, abortTimer: null, shown: false };
      session.current = current;
      void showAd(provider, kind, {
        slot: target,
        signal: controller.signal,
        game: game ? { id: game.id, title: game.title } : undefined,
        onShown: () => {
          if (current.shown || controller.signal.aborted) return;
          current.shown = true;
          trackAd(events, provider, kind, 'shown', game);
          if (latest.current.autoFocus) target.querySelector<HTMLElement>('button, [tabindex]')?.focus({ preventScroll: true });
          latest.current.onShown?.();
        },
        onSkippable: () => {
          if (!controller.signal.aborted) latest.current.onSkippable?.();
        },
      }).then((result) => {
        if (session.current === current) session.current = null;
        if (current.shown) trackAd(events, provider, kind, result.outcome === 'completed' ? 'completed' : 'skipped', game);
        if (!controller.signal.aborted) latest.current.onResult?.(result);
      });
    }
    return () => {
      const current = session.current;
      if (!current) return;
      current.abortTimer = setTimeout(() => {
        current.abortTimer = null;
        current.controller.abort();
      }, 0);
    };
  }, [running]);

  return <div ref={slot} className={className ? `ad-break ${className}` : 'ad-break'} data-testid={testId} />;
}
