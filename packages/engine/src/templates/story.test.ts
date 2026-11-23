import type { StoryScene } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import { drag, hold, run, tap, type Harness } from '../test/harness';
import type { GameInput } from '../template';
import { TITLE_CARD_SECONDS } from './shared';
import { ENDING_SECONDS, GOOD_POINTS, SCENE_POINTS, story } from './story';

// A known story: s1 → s2 (→ good) or s3 (→ back to s1, or the other ending).
const SCENES: StoryScene[] = [
  { id: 's1', place: 'outside', who: 'hero', text: 'You find a map by the old well. Follow it?', choices: [{ text: 'Follow the map', to: 's2' }, { text: 'Go home', to: 's3' }] },
  { id: 's2', place: 'night', text: 'The map leads to a hill under the stars.', choices: [{ text: 'Dig', to: 's4' }, { text: 'Wait', to: 's4' }] },
  { id: 's3', place: 'inside', who: 'friend', text: 'Your friend is at home.', choices: [{ text: 'Go back out', to: 's1' }, { text: 'Stay in', to: 's5' }] },
  { id: 's4', place: 'night', who: 'hero', text: 'A box of old coins!', ending: 'good' },
  { id: 's5', place: 'inside', text: 'A quiet evening.', ending: 'other' },
];
const plain = (extra: Record<string, number | boolean | string> = {}) => ({
  params: { timer: 0, typing: 'type', frame: 'bubble', ...extra },
  content: { kind: 'story' as const, scenes: SCENES },
});
const choice = (h: Harness, i: number): GameInput => tap(Number(h.inspect()[`choice${i}x`]), Number(h.inspect()[`choice${i}y`]));
const past = (h: Harness, seconds: number) => h.frames(Math.ceil(seconds * 60));
/** Waits for the words to be out and the choices to show. */
const read = (h: Harness) => {
  for (let i = 0; i < 600 && !(h.inspect().typed === true && Number(h.inspect().choices) > 0); i += 1) h.frames(1);
};

describe('story template', () => {
  it('runs 900 frames in play and in preview without throwing; the preview picks its own way and loops', () => {
    for (const mode of ['play', 'preview'] as const) {
      const h = run(story, mode);
      expect(() => h.frames(900)).not.toThrow();
      if (mode === 'preview') {
        expect(h.over).toBe(false);
        expect(h.scores.length, 'the demo player moves through scenes').toBeGreaterThan(1);
      }
    }
  });

  it('plays a story to a good ending: scenes score once each, the good ending more, then the game is over', () => {
    const h = run(story, 'play', { overrides: plain() });
    expect(h.inspect().phase).toBe('intro');
    past(h, TITLE_CARD_SECONDS + 0.1);
    expect(h.inspect()).toMatchObject({ phase: 'scene', scene: 's1', score: SCENE_POINTS });
    // A tap before the words are out finishes them; the next picks a choice.
    h.input(tap(10, 10));
    h.frames(1);
    expect(h.inspect()).toMatchObject({ typed: true, choices: 2 });
    h.input(choice(h, 1));
    past(h, 0.6);
    expect(h.inspect()).toMatchObject({ scene: 's3', score: 2 * SCENE_POINTS });
    read(h);
    h.input(choice(h, 0));
    past(h, 0.6);
    // Back at the start: seen before, no points again.
    expect(h.inspect()).toMatchObject({ scene: 's1', score: 2 * SCENE_POINTS });
    read(h);
    h.input(choice(h, 0));
    past(h, 0.6);
    read(h);
    h.input(choice(h, 0));
    past(h, 0.6);
    expect(h.inspect()).toMatchObject({ phase: 'ending', scene: 's4', ending: 'good', good: true, score: 4 * SCENE_POINTS + GOOD_POINTS });
    expect(h.sounds).toContain('good');
    past(h, 4 + ENDING_SECONDS);
    expect(h.over).toBe(true);
    expect(h.overs).toEqual([4 * SCENE_POINTS + GOOD_POINTS]);
  });

  it('reaches another ending without the good points; a tap on an ending ends it sooner', () => {
    const h = run(story, 'play', { overrides: plain({ typing: 'instant' }) });
    h.input(tap(5, 5));
    h.frames(2);
    h.input(choice(h, 1));
    past(h, 0.6);
    h.frames(2);
    h.input(choice(h, 1));
    past(h, 0.6);
    expect(h.inspect()).toMatchObject({ phase: 'ending', ending: 'other', good: false });
    past(h, 1);
    h.input(tap(100, 100));
    expect(h.over).toBe(true);
    expect(h.overs).toEqual([3 * SCENE_POINTS]);
  });

  it('with a timer, the story moves on by itself and always ends without input', () => {
    const h = run(story, 'play', { overrides: plain({ timer: 5 }) });
    h.until(120);
    expect(h.over).toBe(true);
    expect(h.sounds).toContain('choose');
  });

  it('without a timer, it waits for the player', () => {
    const h = run(story, 'play', { overrides: plain({ timer: 0 }) });
    h.until(60);
    expect(h.over).toBe(false);
    expect(h.inspect()).toMatchObject({ phase: 'scene', scene: 's1', typed: true });
  });

  it('taps outside the choices and the other inputs change nothing', () => {
    const h = run(story, 'play', { overrides: plain({ typing: 'instant' }) });
    past(h, TITLE_CARD_SECONDS + 0.1);
    h.frames(2);
    for (const input of [tap(1, 1), hold('start'), hold('end', 500), drag('start', 0), drag('move', 50), drag('end', 80)]) h.input(input);
    h.frames(2);
    expect(h.inspect()).toMatchObject({ phase: 'scene', scene: 's1' });
  });

  it('keeps the text box and the choices on a small phone screen, every frame style', () => {
    const long: StoryScene[] = [{ ...SCENES[0]!, text: 'x '.repeat(70).trim(), choices: [{ text: 'A choice of about thirty letters', to: 's2' }, { text: 'Another long choice, two lines?', to: 's3' }] }, ...SCENES.slice(1)];
    for (const size of [{ w: 375, h: 667 }, { w: 412, h: 915 }]) {
      for (const frame of ['bubble', 'book', 'screen']) {
        const h = run(story, 'play', { overrides: { ...plain({ frame, typing: 'instant' }), content: { kind: 'story', scenes: long } }, size });
        past(h, TITLE_CARD_SECONDS + 0.2);
        const info = h.inspect();
        expect(info.choices).toBe(2);
        expect(Number(info.choice1y), `${frame} ${size.h}`).toBeLessThan(size.h - 20);
      }
    }
  });
});
