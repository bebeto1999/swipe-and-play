import { t } from '@sap/shared/i18n';
import type { AdContext, AdOutcome, AdProvider, AdResult } from './provider';

/**
 * The placeholder provider (step 34): the app's own house cards in every ad slot until a network approves
 * the app. No request, no script, no tracking: a clearly labelled "Ad" sticker in the locked system that
 * promotes the app's own features (the creator tools on the way, challenges, Saved), never a fake
 * third-party ad. It behaves like a real provider so the slots, the frequency policy and the events can
 * be tried and measured now:
 * - interstitial: the card counts down `skipAfterSeconds` ("Skip in 5", the skip `aria-disabled`), then
 *   offers "Skip ad" (`onSkippable`); a skip before `interstitialSeconds` is `skipped`, after it the card
 *   says "Next game" and leaving is `completed`;
 * - rewarded: the card counts down `rewardedSeconds` ("Continue in 5"), then "Continue playing" resolves
 *   `completed` (the card grants the reward); "Close the ad" before that, or leaving, is `skipped`.
 * The countdown holds while the page is hidden. Drawn as plain DOM into the slot, as a real SDK owns its
 * own markup; styles in `styles/ads.css`.
 */
export const AD_LABEL = t('Ad');
export const HOUSE_FROM = t('From Swipe And Play');
/** Seconds before an interstitial can be skipped. */
export const INTERSTITIAL_SKIP_SECONDS = 5;
/** The placeholder interstitial's whole length: waited out, it is `completed`. */
export const PLACEHOLDER_INTERSTITIAL_SECONDS = 15;
/** Seconds a rewarded placeholder runs before its reward is earned. */
export const REWARDED_SECONDS = 5;

export const skipIn = (seconds: number) => t`Skip in ${seconds}`;
export const SKIP_AD = t('Skip ad');
export const NEXT_GAME = t('Next game');
export const rewardIn = (seconds: number) => t`Continue in ${seconds}`;
export const REWARD_READY = t('Continue playing');
export const CLOSE_AD = t('Close the ad');
export const REWARD_NOTE = t('Stay to the end to keep playing.');

/** One house card: what the placeholder promotes. */
export interface HouseCard {
  id: string;
  title: string;
  line: string;
}

/** The rotation, first one first: the creator tools on the way, then two features players have today. */
export const HOUSE_CARDS: readonly HouseCard[] = [
  { id: 'create', title: t('Make your own game'), line: t('A new game maker is on the way. Made a game already? Send it to us from Create.') },
  { id: 'challenge', title: t('Dare a friend'), line: t('After a run, Challenge a friend sends a link with your score to beat. No names, no chat.') },
  { id: 'save', title: t('Keep the good ones'), line: t('Tap Save on a game and find it again under Saved, at the top of the screen.') },
];

export interface PlaceholderOptions {
  cards?: readonly HouseCard[];
  skipAfterSeconds?: number;
  interstitialSeconds?: number;
  rewardedSeconds?: number;
  /** One tick a second (tests fake them). */
  timers?: { set: (fn: () => void, ms: number) => unknown; clear: (handle: unknown) => void };
  /** Whether the page is hidden now (the countdown holds meanwhile). */
  hidden?: () => boolean;
}

type Phase = 'counting' | 'skippable' | 'ended';

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createPlaceholderProvider(options: PlaceholderOptions = {}): AdProvider {
  const cards = options.cards?.length ? options.cards : HOUSE_CARDS;
  const skipAfter = options.skipAfterSeconds ?? INTERSTITIAL_SKIP_SECONDS;
  const length = Math.max(skipAfter, options.interstitialSeconds ?? PLACEHOLDER_INTERSTITIAL_SECONDS);
  const rewardAfter = options.rewardedSeconds ?? REWARDED_SECONDS;
  const timers = options.timers ?? { set: (fn: () => void, ms: number) => setTimeout(fn, ms), clear: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>) };
  const hidden = options.hidden ?? (() => typeof document !== 'undefined' && document.visibilityState === 'hidden');
  let shown = 0;

  const show = (kind: 'interstitial' | 'rewarded', ctx: AdContext): Promise<AdResult> =>
    new Promise((resolve) => {
      const card = cards[shown % cards.length] ?? HOUSE_CARDS[0];
      shown += 1;
      const doc = ctx.slot.ownerDocument;
      const rewarded = kind === 'rewarded';
      const wait = rewarded ? rewardAfter : skipAfter;
      let elapsed = 0;
      let phase: Phase = 'counting';
      let timer: unknown = null;
      let done = false;

      const root = el(doc, 'section', rewarded ? 'house house--rewarded' : 'house');
      root.dataset.testid = 'house-ad';
      root.dataset.kind = kind;
      root.dataset.card = card?.id ?? '';
      root.setAttribute('aria-label', AD_LABEL);
      const sticker = el(doc, 'div', 'house__sticker diecut');
      sticker.append(el(doc, 'p', 'tag house__tag', AD_LABEL), el(doc, 'h2', 'house__title', card?.title ?? ''), el(doc, 'p', 'house__line', card?.line ?? ''), el(doc, 'p', 'house__from', HOUSE_FROM));
      const actions = el(doc, 'div', 'house__actions');
      const primary = el(doc, 'button', rewarded ? 'btn btn--primary house__reward' : 'btn btn--primary house__skip');
      primary.type = 'button';
      primary.dataset.testid = rewarded ? 'ad-reward' : 'ad-skip';
      actions.append(primary);
      let close: HTMLButtonElement | null = null;
      if (rewarded) {
        sticker.append(el(doc, 'p', 'house__note', REWARD_NOTE));
        close = el(doc, 'button', 'btn btn--ghost house__close', CLOSE_AD);
        close.type = 'button';
        close.dataset.testid = 'ad-close';
        actions.append(close);
      }
      const status = el(doc, 'p', 'visually-hidden');
      status.setAttribute('aria-live', 'polite');
      status.dataset.testid = 'ad-status';
      root.append(sticker, actions, status);

      const render = () => {
        root.dataset.state = phase;
        const left = Math.max(0, wait - elapsed);
        if (phase === 'counting') {
          primary.textContent = rewarded ? rewardIn(left) : skipIn(left);
          primary.setAttribute('aria-disabled', 'true');
        } else {
          primary.textContent = rewarded ? REWARD_READY : phase === 'ended' ? NEXT_GAME : SKIP_AD;
          primary.removeAttribute('aria-disabled');
          close?.remove();
        }
      };
      const say = (text: string) => {
        status.textContent = text;
      };

      const finish = (outcome: AdOutcome) => {
        if (done) return;
        done = true;
        if (timer !== null) timers.clear(timer);
        timer = null;
        ctx.signal.removeEventListener('abort', onAbort);
        root.remove();
        resolve({ outcome });
      };
      /** Leaving or a close: a rewarded ad not watched to its end earns nothing; an interstitial waited out is complete. */
      const leave = () => finish(!rewarded && phase === 'ended' ? 'completed' : rewarded && phase !== 'counting' ? 'completed' : 'skipped');
      function onAbort() {
        leave();
      }

      const tick = () => {
        timer = null;
        if (done) return;
        if (!hidden()) elapsed += 1;
        if (phase === 'counting' && elapsed >= wait) {
          phase = rewarded ? 'ended' : 'skippable';
          say(rewarded ? t('You can continue playing now.') : t('You can skip the ad now.'));
          if (!rewarded) ctx.onSkippable?.();
        }
        if (!rewarded && phase === 'skippable' && elapsed >= length) {
          phase = 'ended';
          say(t('The ad is over.'));
        }
        render();
        if (phase !== 'ended') timer = timers.set(tick, 1000);
      };

      primary.addEventListener('click', () => {
        if (phase === 'counting') return; // aria-disabled: focusable, but not yet
        finish(rewarded || phase === 'ended' ? 'completed' : 'skipped');
      });
      // Closing a rewarded ad early earns nothing (once earned, Continue playing is the only way on).
      close?.addEventListener('click', () => finish('skipped'));

      if (ctx.signal.aborted) {
        resolve({ outcome: 'skipped' });
        return;
      }
      ctx.signal.addEventListener('abort', onAbort);
      render();
      say(rewarded ? t`An ad. You can continue playing in ${wait} seconds.` : t`An ad. You can skip it in ${wait} seconds.`);
      ctx.slot.replaceChildren(root);
      ctx.onShown?.();
      if (wait <= 0) tick();
      else timer = timers.set(tick, 1000);
    });

  return {
    name: 'placeholder',
    ready: () => true,
    showInterstitial: (ctx) => show('interstitial', ctx),
    showRewarded: (ctx) => show('rewarded', ctx),
  };
}

/** The app's placeholder provider. */
export const placeholderProvider: AdProvider = createPlaceholderProvider();
