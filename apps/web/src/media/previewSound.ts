import { useContext, useEffect, useSyncExternalStore, type RefObject } from 'react';
import { appSettings, type SettingsStore } from '../settings/prefs';
import { SettingsContext } from '../settings/useSettings';

/**
 * 2026-12-22 (the owner: "sound are on by default ... a preview should play the sound of the game, or an added sound"): one
 * sound for every preview (the feed's cards, Home's posts and moments, the stories). On from the start when the Sound setting
 * is on; a tap on any sound button turns all of them off or on for the visit, and the Sound setting, once changed, decides
 * again.
 *
 * A browser may refuse sound before the player's first tap on the page. The preview then plays muted (`refused`), and the
 * first tap or key anywhere turns the sound on, inside that very tap (`subscribe`'s listeners run in it), which is what
 * phones ask for. A tap on a sound button itself while refused means "on". Nothing sounds while the page is hidden.
 */
export interface PreviewSound {
  /** Whether a preview on screen may sound right now. */
  audible(): boolean;
  /** A sound button's tap; returns `audible()` after it. */
  toggle(): boolean;
  /** The browser declined to play with sound: muted until the player's next tap or key. */
  refused(): void;
  subscribe(listener: () => void): () => void;
  version(): number;
}

/** On every sound button: the first-tap listener leaves these taps to the button. */
export const SOUND_BUTTON = 'data-preview-sound';
const GESTURES = ['pointerup', 'touchend', 'keydown', 'click'] as const;

export function createPreviewSound(settings: Pick<SettingsStore, 'get' | 'subscribe'>): PreviewSound {
  let choice: { on: boolean; setting: boolean } | null = null;
  let blocked = false;
  let count = 0;
  let detach: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const wanted = () => {
    const setting = settings.get().sound;
    return choice && choice.setting === setting ? choice.on : setting;
  };
  const changed = () => {
    count += 1;
    for (const listener of [...listeners]) listener();
  };
  const onGesture = (event: Event) => {
    if (!blocked) return;
    if (event.target instanceof Element && event.target.closest(`[${SOUND_BUTTON}]`)) return;
    blocked = false;
    changed();
  };
  const attach = () => {
    const offSettings = settings.subscribe(changed);
    document.addEventListener('visibilitychange', changed);
    for (const name of GESTURES) document.addEventListener(name, onGesture, true);
    return () => {
      offSettings();
      document.removeEventListener('visibilitychange', changed);
      for (const name of GESTURES) document.removeEventListener(name, onGesture, true);
    };
  };
  const audible = () => wanted() && !blocked && document.visibilityState !== 'hidden';
  return {
    audible,
    toggle() {
      const on = blocked || !wanted();
      blocked = false;
      choice = { on, setting: settings.get().sound };
      changed();
      return audible();
    },
    refused() {
      if (blocked) return;
      blocked = true;
      changed();
    },
    subscribe(listener) {
      listeners.add(listener);
      detach ??= attach();
      return () => {
        listeners.delete(listener);
        if (listeners.size || !detach) return;
        detach();
        detach = null;
      };
    },
    version: () => count,
  };
}

const stores = new WeakMap<object, PreviewSound>();
/** The one sound that follows a settings store. */
export function previewSoundOf(settings: SettingsStore): PreviewSound {
  let store = stores.get(settings);
  if (!store) stores.set(settings, (store = createPreviewSound(settings)));
  return store;
}

/** The previews' sound here; the component renders again when it changes. */
export function usePreviewSound(): PreviewSound {
  const sound = previewSoundOf(useContext(SettingsContext) ?? appSettings());
  useSyncExternalStore(sound.subscribe, sound.version, sound.version);
  return sound;
}

const nameOf = (reason: unknown): unknown => (reason as { name?: unknown } | null)?.name;

/**
 * Plays a preview's video with its sound when it may have it (`may`: the box's own word). Refused with sound, it plays muted
 * and the sound waits for the player's first tap. Rejects as `play()` does when the video cannot play at all.
 */
export async function playPreview(el: HTMLMediaElement, sound: PreviewSound, may: boolean): Promise<void> {
  const loud = may && sound.audible();
  el.muted = !loud;
  try {
    await el.play();
  } catch (reason) {
    if (!loud || nameOf(reason) !== 'NotAllowedError') throw reason;
    el.muted = true;
    sound.refused();
    await el.play();
  }
}

/** Keeps a video's `muted` in step with the previews' sound, inside the tap that changed it; `mounted`: its element is there. */
export function useVideoSound(video: RefObject<HTMLVideoElement | null>, sound: PreviewSound, may: boolean, mounted: unknown = true): void {
  useEffect(() => {
    const apply = () => {
      const el = video.current;
      if (!el) return;
      const muted = !(may && sound.audible());
      if (el.muted === muted) return;
      const ran = !el.paused;
      el.muted = muted;
      // Some phones pause a video that is unmuted outside a tap (coming back to the page): it goes on muted, as when refused.
      if (muted || !ran || !el.paused) return;
      el.muted = true;
      sound.refused();
      void el.play()?.catch(() => undefined);
    };
    apply();
    return sound.subscribe(apply);
  }, [video, sound, may, mounted]);
}
