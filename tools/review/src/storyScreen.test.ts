/**
 * Stories (2026-12-11): the checks shared by teasers, moments and game previews (storyScreen.ts), with the model faked:
 * the story rules over a video's frames, an early stop, what was said, the detail a row keeps, and Workers AI's answer
 * read as numbers (an unreadable one is a failure of the moment, never a refusal).
 */
import { describe, expect, it } from 'vitest';
import type { StoryScores } from '@sap/api/src/screen';
import { PERSON_AT, photoScreen, workersAiScreen, workersAiStoryScreen } from './services';
import { detailBody, refusalOf, screenStoryPictures, transcriptRefusal, type StoryPicture } from './storyScreen';
import { TemporaryError } from './temporary';

const CLEAN: StoryScores = { sexual: 0.01, violence: 0.02, hate: 0.01, child: 0.03, person: 0.03, several: 0.01 };
const picture = (n: number): StoryPicture => ({ file: `frame-00${n}.webp`, bytes: new Uint8Array([n]), atMs: n * 1000 - 500 });
const POSTER: StoryPicture = { file: 'poster.webp', bytes: new Uint8Array([0]), atMs: 7500, repeats: false };
const screenWith = (scores: Record<string, Partial<StoryScores>>) => {
  const seen: string[] = [];
  return { seen, screen: async (p: { file: string }) => { seen.push(p.file); return { ...CLEAN, ...scores[p.file] }; } };
};

describe('the story rules over a video (storyScreen.ts)', () => {
  it('passes clean frames, and a single frame a profile photo would be refused for', async () => {
    const { screen, seen } = screenWith({ 'frame-002.webp': { violence: 0.3 }, 'frame-003.webp': { sexual: 0.26 } });
    expect(await screenStoryPictures(screen, [POSTER, picture(1), picture(2), picture(3)], true)).toBeNull();
    expect(seen).toEqual(['poster.webp', 'frame-001.webp', 'frame-002.webp', 'frame-003.webp']);
  });

  it('refuses one frame at 0.5 and stops there; names the rule, the frame, where and the number', async () => {
    const { screen, seen } = screenWith({ 'frame-002.webp': { violence: 0.62 } });
    expect(await screenStoryPictures(screen, [POSTER, picture(1), picture(2), picture(3)], true)).toEqual({ note: 'frame-002.webp violence 0.62', detail: { rule: 'violence', atMs: 1500, score: 0.62 } });
    expect(seen).toEqual(['poster.webp', 'frame-001.webp', 'frame-002.webp']);
  });

  it('refuses the same category at 0.25 on two frames (the poster is not a second frame)', async () => {
    const twice = screenWith({ 'poster.webp': { hate: 0.3 }, 'frame-001.webp': { hate: 0.3 }, 'frame-003.webp': { hate: 0.27 } });
    expect(await screenStoryPictures(twice.screen, [POSTER, picture(1), picture(2), picture(3), picture(4)], true)).toEqual({ note: 'frame-001.webp hate 0.30', detail: { rule: 'hate', atMs: 500, score: 0.3 } });
    expect(twice.seen).toHaveLength(4);
    const once = screenWith({ 'poster.webp': { hate: 0.3 }, 'frame-001.webp': { hate: 0.3 } });
    expect(await screenStoryPictures(once.screen, [POSTER, picture(1), picture(2)], true)).toBeNull();
  });

  it('people: several real people pass from 16; under 16 the first frame with a person refuses', async () => {
    const friends = { 'frame-001.webp': { person: 0.95, several: 0.9 }, 'frame-002.webp': { person: 0.9, several: 0.8 } };
    expect(await screenStoryPictures(screenWith(friends).screen, [picture(1), picture(2)], true)).toBeNull();
    expect(await screenStoryPictures(screenWith(friends).screen, [picture(1), picture(2)], false)).toEqual({ note: 'frame-001.webp person 0.95', detail: { rule: 'person', atMs: 500, score: 0.95 } });
  });

  it('a photo story is one picture: as strict as a profile photo (0.25), and no place in a video', async () => {
    const photo: StoryPicture = { file: 'photo.webp', bytes: new Uint8Array([1]), atMs: null, alone: true };
    expect(await screenStoryPictures(screenWith({ 'photo.webp': { violence: 0.24 } }).screen, [photo], true)).toBeNull();
    expect(await screenStoryPictures(screenWith({ 'photo.webp': { violence: 0.25 } }).screen, [photo], true)).toEqual({ note: 'photo.webp violence 0.25', detail: { rule: 'violence', atMs: null, score: 0.25 } });
    // The same picture as one frame of a video (not alone) needs 0.5, or a second frame.
    expect(await screenStoryPictures(screenWith({ 'photo.webp': { violence: 0.49 } }).screen, [{ ...photo, alone: false }], true)).toBeNull();
    expect(await screenStoryPictures(screenWith({ 'photo.webp': { child: 0.5 } }).screen, [photo], true)).toEqual({ note: 'photo.webp child 0.50', detail: { rule: 'child', atMs: null, score: 0.5 } });
  });

  it('an answer that cannot be read stops the screening as a failure of the moment (never a refusal, never a pass)', async () => {
    const screen = async (p: { file: string }) => { if (p.file === 'frame-002.webp') throw new TemporaryError('no readable answer'); return CLEAN; };
    await expect(screenStoryPictures(screen, [picture(1), picture(2), picture(3)], true)).rejects.toBeInstanceOf(TemporaryError);
  });

  it('hands every frame\u2019s numbers to a caller that prints them (the diagnostic)', async () => {
    const got: string[] = [];
    await screenStoryPictures(screenWith({}).screen, [picture(1), picture(2)], true, (frame) => got.push(`${frame.file} ${frame.scores.violence}`));
    expect(got).toEqual(['frame-001.webp 0.02', 'frame-002.webp 0.02']);
  });

  it('what was said: an "@name" or a link refuses nothing; a word, an email or a phone number does, named for the row', () => {
    expect(transcriptRefusal('thanks for watching @beatcube, www.example.com')).toBeNull();
    expect(transcriptRefusal('')).toBeNull();
    expect(transcriptRefusal('you are a bitch')).toEqual({ note: 'word', detail: { rule: 'word', atMs: null, score: null } });
    expect(transcriptRefusal('mail me at someone@example.com')).toEqual({ note: 'email', detail: { rule: 'email', atMs: null, score: null } });
  });

  it('the detail as the database takes it', () => {
    expect(detailBody({ rule: 'violence', atMs: 3500, score: 0.62 })).toEqual({ rule: 'violence', at_ms: 3500, score: 0.62 });
    expect(detailBody(null)).toBeNull();
    expect(refusalOf({ rule: 'sexual', file: 'frame-001.webp', atMs: 499.6, score: 0.666 })).toEqual({ note: 'frame-001.webp sexual 0.67', detail: { rule: 'sexual', atMs: 500, score: 0.67 } });
  });
});

describe('Workers AI as the story screen (services.ts)', () => {
  const noul = (p: number) => ({ type: 'noul', noul: p });
  const answers = (over: Record<string, unknown> = {}) => ({ sexual: noul(0.01), violence: noul(0.3), hate: noul(0.01), child: noul(0.02), people: { type: 'choice', probabilities: { none: 0.25, one: 0.25, several: 0.5 } }, ...over });
  const respond = (result: unknown, sent: unknown[] = []) => (async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ success: true, result }), { status: 200 });
  }) as unknown as typeof fetch;
  const shot = { file: 'frame-002.webp', mime: 'image/webp', bytes: new Uint8Array([1, 2, 3]) };

  it('asks with the story\u2019s context and reads the numbers; the sprite check is asked as before', async () => {
    const sent: Array<{ state: string; questions: Record<string, { instructions: string }> }> = [];
    const scores = await workersAiStoryScreen({ account: 'acc', token: 'tok', fetch: respond({ answers: answers() }, sent) })(shot);
    expect(scores).toEqual({ sexual: 0.01, violence: 0.3, hate: 0.01, child: 0.02, person: 0.75, several: 0.5 });
    expect(sent[0]!.state).toMatch(/24-hour story in a games app/);
    expect(sent[0]!.questions.violence!.instructions).toMatch(/REAL violence/);
    // The same answer through the photo check (a game sprite, a profile photo): refused, as strict as ever.
    const spriteSent: Array<{ state: string }> = [];
    const sprite = await workersAiScreen({ account: 'acc', token: 'tok', fetch: respond({ answers: answers() }, spriteSent) })({ file: 'a.webp', sha256: 'x', mime: 'image/webp', bytes: new Uint8Array([1]), use: 'image' });
    expect(sprite).toEqual({ approved: false, person: true });
    expect(spriteSent[0]!.state).toMatch(/sprite or background/);
    expect(PERSON_AT).toBe(0.25);
    expect(photoScreen({ answers: answers({ violence: noul(0.01), people: { type: 'choice', probabilities: { none: 0.97, one: 0.02, several: 0.01 } } }) })).toEqual({ approved: true, person: false });
  });

  it('an answer that cannot be read is a TemporaryError that names the picture; a refusal of the request for good is not', async () => {
    for (const result of [null, {}, { answers: answers({ violence: noul(7) }) }, { answers: answers({ people: { type: 'choice', probabilities: { none: 0.1 } } }) }]) {
      const error = await workersAiStoryScreen({ account: 'acc', token: 'tok', fetch: respond(result) })(shot).then(() => null, (e: unknown) => e);
      expect(error, JSON.stringify(result)).toBeInstanceOf(TemporaryError);
      expect((error as Error).message).toBe('the picture check gave no readable answer for frame-002.webp (uncertain)');
    }
    const bad = (async () => new Response(JSON.stringify({ success: false, errors: [{ message: 'bad input' }] }), { status: 400 })) as unknown as typeof fetch;
    const error = await workersAiStoryScreen({ account: 'acc', token: 'tok', fetch: bad })(shot).then(() => null, (e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(TemporaryError);
    const busy = (async () => new Response('slow down', { status: 429 })) as unknown as typeof fetch;
    await expect(workersAiStoryScreen({ account: 'acc', token: 'tok', fetch: busy })(shot)).rejects.toBeInstanceOf(TemporaryError);
  });
});
