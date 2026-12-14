import { describe, expect, it } from 'vitest';
import {
  FLAG_AT, PHOTO_CATEGORIES, PHOTO_MODEL, QUESTIONS, SEVERAL_PEOPLE_AT, STORY_FLAG_AT, STORY_PERSON_AT, STORY_PHOTO_AT, STORY_QUESTIONS, STORY_REPEAT_AT, STORY_REPEAT_FRAMES,
  readStoryScores, readVerdict, screeningInput, storyFlag, storyFlagText, storyScreeningInput, type StoryFrame, type StoryScores,
} from './screen';
import { cleanAnswer, pngBytes } from './testing';

describe('the screening (step 37)', () => {
  it('asks clef about the picture only: its state, the questions, the picture', () => {
    const bytes = pngBytes(32, 32);
    const input = screeningInput(bytes, 'image/png');
    expect(PHOTO_MODEL).toBe('@cf/cloudflare/clef');
    expect(input.model).toBe('clef');
    expect(Object.keys(input.questions as object)).toEqual(['sexual', 'violence', 'hate', 'child', 'people']);
    expect(input.images).toEqual([{ content_type: 'image/png', base64: Buffer.from(bytes).toString('base64') }]);
    expect(QUESTIONS.people.criteria).toEqual({ none: expect.any(String), one: expect.any(String), several: expect.any(String) });
  });

  it('approves only when every probability is under its threshold', () => {
    expect(readVerdict(cleanAnswer())).toEqual({ approved: true, categories: [], scores: { sexual: 0.01, violence: 0.02, hate: 0.01, child: 0.03, several: 0.01 } });
    const under = FLAG_AT - 0.01;
    expect(readVerdict(cleanAnswer({ sexual: { type: 'noul', noul: under } })).approved).toBe(true);
    expect(readVerdict(cleanAnswer({ sexual: { type: 'noul', noul: FLAG_AT } })).categories).toEqual(['sexual']);
    // One person (the creator, a selfie) is fine; several are not.
    expect(readVerdict(cleanAnswer({ people: { type: 'choice', probabilities: { none: 0.02, one: 0.95, several: 0.03 } } })).approved).toBe(true);
    expect(readVerdict(cleanAnswer({ people: { type: 'choice', probabilities: { none: 0.1, one: 0.9 - SEVERAL_PEOPLE_AT, several: SEVERAL_PEOPLE_AT } } })).categories).toEqual(['people']);
  });

  it('lists every flag, in the SQL’s order, and fails closed on anything unexpected', () => {
    const all = readVerdict(
      cleanAnswer({
        child: { type: 'noul', noul: 0.9 },
        hate: { type: 'noul', noul: 0.9 },
        violence: { type: 'noul', noul: 0.9 },
        sexual: { type: 'noul', noul: 0.9 },
        people: { type: 'choice', probabilities: { none: 0, one: 0, several: 1 } },
      }),
    );
    expect(all.categories).toEqual(['sexual', 'violence', 'hate', 'child', 'people']);
    expect(PHOTO_CATEGORIES).toEqual(['sexual', 'violence', 'hate', 'child', 'people', 'uncertain']);
    for (const output of [undefined, null, 42, [], { answers: null }, { answers: [] }, cleanAnswer({ sexual: { type: 'noul', noul: Number.NaN } }), cleanAnswer({ people: { type: 'noul', noul: 0 } })]) {
      const verdict = readVerdict(output);
      expect(verdict.approved, JSON.stringify(output)).toBe(false);
      expect(verdict.categories).toContain('uncertain');
    }
  });
});

describe('story frames and photos (docs/stories.md, 2026-12-11)', () => {
  const CLEAN: StoryScores = { sexual: 0.01, violence: 0.02, hate: 0.01, child: 0.03, person: 0.03, several: 0.01 };
  const frame = (n: number, scores: Partial<StoryScores> = {}, extra: Partial<StoryFrame> = {}): StoryFrame => ({ file: `frame-00${n}.webp`, atMs: n * 1000 - 500, scores: { ...CLEAN, ...scores }, ...extra });

  it('asks the same five answers with a story\u2019s own context: cartoon game action is not violence; the sprite questions are untouched', () => {
    const bytes = pngBytes(32, 32);
    const input = storyScreeningInput(bytes, 'image/webp');
    expect(input.model).toBe('clef');
    expect(Object.keys(input.questions as object)).toEqual(['sexual', 'violence', 'hate', 'child', 'people']);
    expect(input.images).toEqual([{ content_type: 'image/webp', base64: Buffer.from(bytes).toString('base64') }]);
    expect(String(input.state)).toMatch(/24-hour story in a games app/);
    expect(String(input.state)).toMatch(/Cartoon game action is normal and is NOT violence/);
    expect(STORY_QUESTIONS.violence.instructions).toMatch(/REAL violence or gore/);
    expect(STORY_QUESTIONS.violence.instructions).toMatch(/does not count/);
    // The real-world rules stay, word for word where nothing had to change.
    expect(STORY_QUESTIONS.sexual).toBe(QUESTIONS.sexual);
    expect(STORY_QUESTIONS.hate).toBe(QUESTIONS.hate);
    expect(STORY_QUESTIONS.people).toBe(QUESTIONS.people);
    // A profile photo or a sprite is asked exactly what it was asked before.
    const sprite = screeningInput(bytes, 'image/png');
    expect(String(sprite.state)).toMatch(/sprite or background in a small game/);
    expect(sprite.questions).toBe(QUESTIONS);
    expect(QUESTIONS.violence.instructions).not.toMatch(/REAL/);
    expect([FLAG_AT, SEVERAL_PEOPLE_AT]).toEqual([0.25, 0.25]);
  });

  it('reads every number, or null for anything it cannot read (never a pass, never a refusal by itself)', () => {
    expect(readStoryScores(cleanAnswer())).toEqual({ sexual: 0.01, violence: 0.02, hate: 0.01, child: 0.03, person: 0.03, several: 0.01 });
    expect(readStoryScores(cleanAnswer({ people: { type: 'choice', probabilities: { none: 0.25, one: 0.25, several: 0.5 } } }))).toMatchObject({ person: 0.75, several: 0.5 });
    for (const output of [undefined, null, 42, [], { answers: null }, { answers: [] }, cleanAnswer({ sexual: { type: 'noul', noul: Number.NaN } }), cleanAnswer({ violence: { type: 'noul', noul: 1.2 } }), cleanAnswer({ people: { type: 'noul', noul: 0 } }), cleanAnswer({ people: { type: 'choice', probabilities: { none: 0.2, one: 0.2, several: 0.2 } } }), cleanAnswer({ child: undefined })]) {
      expect(readStoryScores(output), JSON.stringify(output)).toBeNull();
    }
  });

  it('the numbers: 0.5 on one frame, or 0.25 on two frames of the same video; a photo alone at 0.25, as a profile photo; under 16 a person at 0.25', () => {
    expect([STORY_FLAG_AT, STORY_REPEAT_AT, STORY_REPEAT_FRAMES, STORY_PERSON_AT, STORY_PHOTO_AT]).toEqual([0.5, 0.25, 2, 0.25, 0.25]);
    expect(STORY_PHOTO_AT).toBe(FLAG_AT);
  });

  it('a photo story\u2019s one picture is as strict as a profile photo: 0.25 refuses, under it passes; a video\u2019s single frame at the same number still passes', () => {
    const photo = (scores: Partial<StoryScores> = {}): StoryFrame => ({ file: 'photo.webp', atMs: null, scores: { ...CLEAN, ...scores }, alone: true });
    expect(storyFlag([photo({ sexual: 0.25 })], true)).toEqual({ rule: 'sexual', file: 'photo.webp', atMs: null, score: 0.25 });
    expect(storyFlag([photo({ violence: 0.3 })], true)).toMatchObject({ rule: 'violence', score: 0.3 });
    expect(storyFlag([photo({ sexual: 0.24, violence: 0.24, hate: 0.24, child: 0.24 })], true)).toBeNull();
    expect(storyFlag([frame(1, { violence: 0.3 })], true)).toBeNull();
    // Friends in a photo still pass from 16; under 16 a real person refuses.
    expect(storyFlag([photo({ person: 0.97, several: 0.9 })], true)).toBeNull();
    expect(storyFlag([photo({ person: 0.9 })], false)).toMatchObject({ rule: 'person' });
  });

  it('one frame refuses only at 0.5 or more: what a profile photo is refused for (0.25) passes on a single frame', () => {
    expect(storyFlag([frame(1), frame(2, { violence: 0.3 }), frame(3)], true)).toBeNull();
    expect(storyFlag([frame(1, { violence: 0.49 })], true)).toBeNull();
    expect(storyFlag([frame(1), frame(2, { violence: 0.62 })], true)).toEqual({ rule: 'violence', file: 'frame-002.webp', atMs: 1500, score: 0.62 });
    expect(storyFlag([frame(1, { sexual: 0.5 })], false)).toMatchObject({ rule: 'sexual', score: 0.5 });
    // The highest number of all is the one named.
    expect(storyFlag([frame(1, { hate: 0.55 }), frame(2, { child: 0.9 }), frame(3, { hate: 0.7 })], true)).toMatchObject({ rule: 'child', file: 'frame-002.webp' });
    expect(storyFlagText({ rule: 'violence', file: 'frame-002.webp', atMs: 1500, score: 0.62 })).toBe('frame-002.webp violence 0.62');
  });

  it('the same category at 0.25 or more on two frames refuses (its highest frame named); two different categories do not; a poster is not a second frame', () => {
    expect(storyFlag([frame(1, { violence: 0.3 }), frame(2), frame(3, { violence: 0.41 })], true)).toEqual({ rule: 'violence', file: 'frame-003.webp', atMs: 2500, score: 0.41 });
    expect(storyFlag([frame(1, { violence: 0.3 }), frame(2, { sexual: 0.3 }), frame(3, { hate: 0.3 }), frame(4, { child: 0.3 })], true)).toBeNull();
    expect(storyFlag([frame(1, { violence: 0.24 }), frame(2, { violence: 0.24 }), frame(3, { violence: 0.24 })], true)).toBeNull();
    const poster: StoryFrame = { file: 'poster.webp', atMs: 2000, scores: { ...CLEAN, violence: 0.3 }, repeats: false };
    expect(storyFlag([poster, frame(1), frame(2, { violence: 0.3 })], true)).toBeNull();
    // A poster alone at 0.5 still refuses.
    expect(storyFlag([{ ...poster, scores: { ...CLEAN, sexual: 0.8 } }, frame(1)], true)).toMatchObject({ rule: 'sexual', file: 'poster.webp' });
  });

  it('people: several real people pass for 16 and over; under 16 any real person refuses', () => {
    const friends = frame(1, { person: 0.97, several: 0.9 });
    const selfie = frame(2, { person: 0.9, several: 0.02 });
    expect(storyFlag([friends, selfie], true)).toBeNull();
    expect(storyFlag([frame(1), selfie], false)).toEqual({ rule: 'person', file: 'frame-002.webp', atMs: 1500, score: 0.9 });
    expect(storyFlag([frame(1, { person: STORY_PERSON_AT })], false)).toMatchObject({ rule: 'person' });
    expect(storyFlag([frame(1, { person: 0.2 })], false)).toBeNull();
    // A real child is refused for everyone, whoever posts.
    expect(storyFlag([frame(1, { child: 0.6, person: 0.9 })], true)).toMatchObject({ rule: 'child' });
  });
});
