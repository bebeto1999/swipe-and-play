import { afterEach, describe, expect, it } from 'vitest';
import { detectPreviewEnv, previewKind } from '../feed/GameCard';
import { REDUCE_MOTION_CLASS, appReducesMotion, applyReduceMotion, systemReducesMotion } from './motion';

afterEach(() => document.documentElement.classList.remove(REDUCE_MOTION_CLASS));

describe('reduce motion (step 32)', () => {
  it('puts the class on the root and takes it off again', () => {
    expect(appReducesMotion()).toBe(false);
    applyReduceMotion(document.documentElement, true);
    expect(document.documentElement.classList.contains('reduce-motion')).toBe(true);
    expect(appReducesMotion()).toBe(true);
    applyReduceMotion(document.documentElement, false);
    expect(appReducesMotion()).toBe(false);
    applyReduceMotion(null, true); // nothing to do, no throw
  });

  it('reads the system’s setting safely (jsdom has no matchMedia: false)', () => {
    expect(systemReducesMotion(window)).toBe(false);
    const asking = { matchMedia: () => ({ matches: true }) } as unknown as Window;
    expect(systemReducesMotion(asking)).toBe(true);
    const broken = {
      matchMedia: () => {
        throw new Error('no');
      },
    } as unknown as Window;
    expect(systemReducesMotion(broken)).toBe(false);
  });

  it('keeps a clip game still under the app’s setting, as under the system’s', () => {
    const preview = { clip: 'preview.webm', poster: 'poster.svg' };
    expect(previewKind(preview, detectPreviewEnv())).toBe('clip');
    applyReduceMotion(document.documentElement, true);
    expect(detectPreviewEnv().reducedMotion).toBe(true);
    expect(previewKind(preview, detectPreviewEnv())).toBe('poster');
  });
});
