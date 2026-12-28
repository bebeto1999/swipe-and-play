import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureProblem, Recording } from '@sap/shared/capture';
import type { StoryStatusAnswer } from '@sap/shared/teasers';
import type { CatalogEntry } from '../catalog/catalog';
import type { TakenClip } from '../game/clip';
import { SLOW_SEND_LINE, SLOW_SEND_MS, sending } from '../shell/sending';
import { SHUTTER_HOLD_MS, STORY_MAKER_COPY, StoryMaker, fitCaption, isVideoFile, readTeaserConsent, teaserStartS, type StoryMakerProps } from './StoryMaker';
import type { CameraPermission, StoryCamera } from './storyCamera';
import type { StoryPhotoAnswer } from './storyPhoto';
import { forgetRunsForTests, keepRun } from './teaserState';
import type { TeaserPostAnswer, TeaserUpload, TeasersSource } from './teaserSource';

// Stories (docs/stories.md, 2026-12-11): the maker alone, with a fake camera, photo maker and video import (the real ones
// run in Chromium with its fake devices: tests/e2e/teasers.spec.ts).

const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const RUN: TakenClip = { blob: new Blob([new Uint8Array(100)], { type: 'video/webm' }), ms: 18_000, type: 'video/webm', width: 480, height: 854, sound: true };
const VIDEO: TakenClip = { blob: new Blob([new Uint8Array(80)], { type: 'video/webm' }), ms: 7_000, type: 'video/webm', width: 480, height: 854, sound: true };
const PHOTO = new Blob([new Uint8Array(300)], { type: 'image/jpeg' });
const STATUS: StoryStatusAnswer = { can: true, adult: true, today: 1, limit: 5, opens: 2, opensLimit: 15, games: [{ id: 'sg-meldrop', title: 'Meldrop' }], recent: [] };
const CATALOG = [
  { id: 'sg-hop', title: 'Hop', tags: ['jump'], creator: 'ana' },
  { id: 'dune-dash', title: 'Dune Dash', tags: ['run'], creator: 'robin_r' },
  { id: 'sg-meldrop', title: 'Meldrop', tags: ['merge'], creator: 'swipeandplay' },
] as unknown as CatalogEntry[];

function source(answers: TeaserPostAnswer[] = [{ ok: true, id: ID, status: 'queued' }], status: StoryStatusAnswer | null = STATUS) {
  const posted: TeaserUpload[] = [];
  const src: TeasersSource = {
    home: vi.fn(async () => null),
    status: vi.fn(async () => status),
    post: vi.fn(async (upload: TeaserUpload) => {
      posted.push(upload);
      return answers.length > 1 ? (answers.shift() as TeaserPostAnswer) : (answers[0] as TeaserPostAnswer);
    }),
    remove: vi.fn(async () => true),
  };
  return { src, posted };
}

/** A fake story camera: what the browser says of the permission, what opening answers, and a recording to finish by hand. */
function fakeCamera(permission: CameraPermission = 'granted', opened: MediaStream | CaptureProblem | null = null) {
  const stopped = vi.fn();
  const stream = { getTracks: () => [{ stop: stopped }], getAudioTracks: () => [] } as unknown as MediaStream;
  let finish: (made: Recording | null) => void = () => {};
  const stopRecording = vi.fn();
  const camera: StoryCamera = {
    permission: vi.fn(async () => permission),
    open: vi.fn(async () => opened ?? stream),
    record: vi.fn(() => ({ stop: stopRecording, done: new Promise<Recording | null>((resolve) => (finish = resolve)) })),
  };
  return { camera, stream, stopped, stopRecording, finish: (made: Recording | null) => finish(made) };
}

const photoAnswer = (): StoryPhotoAnswer => ({ ok: true, photo: { blob: PHOTO, width: 1080, height: 1920 } });
const session = (sound: boolean, from?: Blob | null) => ({ sound, video: document.createElement('video'), audio: null, url: from ? 'blob:from' : null });
const imageFile = () => new File([new Uint8Array(4000)], 'desk.heic', { type: 'image/heic' });
const videoFile = () => new File([new Uint8Array(4000)], 'holiday.mov', { type: 'video/quicktime' });

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 } as Storage;
}

/** The maker, mounted and past its first reads. */
async function mount(props: Partial<StoryMakerProps> = {}) {
  const made = source();
  const cam = fakeCamera();
  const all: StoryMakerProps = {
    source: made.src,
    account: { handle: 'ada', adult: true },
    status: STATUS,
    onClose: vi.fn(),
    onPosted: vi.fn(),
    camera: cam.camera,
    takePhoto: vi.fn(async () => photoAnswer()),
    makePhoto: vi.fn(async () => photoAnswer()),
    prepareImport: vi.fn(session),
    importClip: vi.fn(async () => ({ ok: true as const, clip: VIDEO })),
    games: vi.fn(async () => CATALOG),
    ...props,
  };
  const { unmount } = render(<StoryMaker {...all} />);
  await act(async () => undefined);
  const sheet = screen.getByTestId('story-maker');
  return { sheet, props: all, posted: made.posted, cam, unmount };
}

const tools = (sheet: HTMLElement) => [...sheet.querySelectorAll('.story-make__tool')].map((tool) => tool.textContent);
const pick = (sheet: HTMLElement, input: string, file: File) => fireEvent.change(within(sheet).getByTestId(input), { target: { files: [file] } });
/** From the gallery: a photo, on the preview. */
async function photoFromGallery(sheet: HTMLElement) {
  await act(async () => pick(sheet, 'story-gallery-input', imageFile()));
  expect(sheet.getAttribute('data-step')).toBe('preview');
}
const share = (sheet: HTMLElement) => act(async () => within(sheet).getByTestId('story-share').click());

beforeEach(() => {
  if (!URL.createObjectURL) Object.defineProperty(URL, 'createObjectURL', { value: () => 'blob:test', configurable: true });
  if (!URL.revokeObjectURL) Object.defineProperty(URL, 'revokeObjectURL', { value: () => undefined, configurable: true });
});
afterEach(() => {
  forgetRunsForTests();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the story maker: the ways in', () => {
  it('opens on the camera when it is already allowed: the shutter, Flip, Gallery; "My last run" only with a kept run', async () => {
    const { sheet, cam } = await mount();
    expect(screen.getByRole('dialog', { name: 'New story' })).toBeTruthy();
    expect(sheet.getAttribute('data-step')).toBe('capture');
    expect(cam.camera.open).toHaveBeenCalledWith('environment', true);
    expect(within(sheet).getByTestId('story-stage').getAttribute('data-camera')).toBe('live');
    expect(within(sheet).getByTestId('story-camera')).toBeTruthy();
    expect(within(sheet).getByTestId('story-shutter').getAttribute('aria-label')).toBe(STORY_MAKER_COPY.shutter);
    expect(within(sheet).getByTestId('story-gallery').textContent).toBe('Gallery');
    expect(within(sheet).queryByTestId('story-last-run')).toBeNull();
    expect(sheet.textContent).toContain('Tap for a photo. Hold for a video, up to 15 seconds.');
    const gallery = within(sheet).getByTestId('story-gallery-input') as HTMLInputElement;
    expect([gallery.type, gallery.accept]).toEqual(['file', 'image/*,video/*']);
    // The other lens: the camera opens again on it.
    await act(async () => within(sheet).getByTestId('story-flip').click());
    expect(cam.camera.open).toHaveBeenLastCalledWith('user', true);
    expect(within(sheet).getByTestId('story-camera').getAttribute('data-facing')).toBe('user');
    expect(cam.stopped, 'the lens before is let go').toHaveBeenCalled();
    // A run kept in this session (any game): offered beside the gallery.
    act(() => keepRun('dune-dash', RUN, 'Dune Dash'));
    expect(within(sheet).getByTestId('story-last-run').textContent).toBe('My last run');
  });

  it('never asks for the camera by itself: "Turn on the camera" asks, from a tap', async () => {
    const cam = fakeCamera('prompt');
    const { sheet } = await mount({ camera: cam.camera });
    expect(cam.camera.open).not.toHaveBeenCalled();
    expect(within(sheet).getByTestId('story-camera-ask').textContent).toContain('Take a photo or a video for your story.');
    expect(within(sheet).queryByTestId('story-shutter')).toBeNull();
    expect(within(sheet).getByTestId('story-gallery'), 'the gallery needs no camera').toBeTruthy();
    await act(async () => within(sheet).getByTestId('story-camera-on').click());
    expect(cam.camera.open).toHaveBeenCalledTimes(1);
    expect(within(sheet).getByTestId('story-shutter')).toBeTruthy();
  });

  it.each([
    ['denied', null, 'denied', /not allowed here/],
    ['unsupported', null, 'unsupported', /can’t show the camera here/],
    ['prompt', 'denied', 'denied', /not allowed here/],
    ['granted', 'no-device', 'no-device', /No camera was found/],
  ] as const)('the camera cannot be used (%s, opening: %s): the phone’s own camera and the gallery, never a dead end', async (permission, opened, problem, line) => {
    const cam = fakeCamera(permission, opened);
    const { sheet, props } = await mount({ camera: cam.camera });
    if (permission === 'prompt') await act(async () => within(sheet).getByTestId('story-camera-on').click());
    const off = within(sheet).getByTestId('story-camera-off');
    expect(off.getAttribute('data-problem')).toBe(problem);
    expect(off.textContent).toMatch(line);
    expect(within(sheet).queryByTestId('story-shutter')).toBeNull();
    expect(within(sheet).queryByTestId('story-flip')).toBeNull();
    const photo = within(sheet).getByTestId('story-photo-input') as HTMLInputElement;
    const video = within(sheet).getByTestId('story-video-input') as HTMLInputElement;
    expect([photo.accept, photo.getAttribute('capture')]).toEqual(['image/*', 'environment']);
    expect([video.accept, video.getAttribute('capture')]).toEqual(['video/*', 'environment']);
    const photoClick = vi.spyOn(photo, 'click').mockImplementation(() => undefined);
    const videoClick = vi.spyOn(video, 'click').mockImplementation(() => undefined);
    fireEvent.click(within(sheet).getByTestId('story-take-photo'));
    expect(photoClick).toHaveBeenCalled();
    expect(props.prepareImport, 'a photo needs no video session').not.toHaveBeenCalled();
    fireEvent.click(within(sheet).getByTestId('story-take-video'));
    expect(videoClick).toHaveBeenCalled();
    expect(props.prepareImport).toHaveBeenCalledWith(true);
    expect((within(sheet).getByTestId('story-gallery') as HTMLButtonElement).disabled).toBe(false);
    // The phone's camera gives a photo: on to the preview.
    await act(async () => pick(sheet, 'story-photo-input', imageFile()));
    expect(within(sheet).getByTestId('story-photo')).toBeTruthy();
  });

  it('a camera that failed for another reason can be tried again', async () => {
    const cam = fakeCamera('granted', 'failed');
    const { sheet } = await mount({ camera: cam.camera });
    expect(within(sheet).getByTestId('story-camera-off').textContent).toContain('The camera did not start.');
    await act(async () => within(sheet).getByTestId('story-camera-retry').click());
    expect(cam.camera.open).toHaveBeenCalledTimes(2);
  });

  it('opens straight on a result’s run: its game is the run’s, with no game to pick', async () => {
    const { sheet, posted, cam } = await mount({ game: 'dune-dash', title: 'Dune Dash', clip: RUN });
    expect(sheet.getAttribute('data-step')).toBe('preview');
    expect(cam.camera.open, 'no camera on the preview').not.toHaveBeenCalled();
    expect(within(sheet).getByTestId('story-clip').getAttribute('aria-label')).toBe('Your run on Dune Dash');
    expect(within(sheet).getByTestId('story-play-tag').textContent).toBe('Play Dune Dash');
    expect(tools(sheet)).toEqual(['Text', 'Sticker', 'Music', 'Tag a game', 'Face']);
    fireEvent.click(within(sheet).getByTestId('story-tool-tag'));
    expect(within(sheet).getByTestId('story-tag-line').textContent).toBe('Your run is on Dune Dash: viewers get its Play button.');
    expect(within(sheet).queryByTestId('story-tag-search')).toBeNull();
    await share(sheet);
    expect(posted[0]).toMatchObject({ game: 'dune-dash', sticker: null, music: null, clip: RUN.blob, clipMs: 18_000 });
    expect(posted[0]?.source, 'a run says no source').toBeUndefined();
    expect(posted[0]?.sound).toBeUndefined();
    expect(posted[0]?.photo).toBeUndefined();
    expect(teaserStartS(33_000), 'the story keeps the run’s last 30 s').toBe(3);
    expect(teaserStartS(9_000)).toBe(0);
  });

  it('"My last run" takes the kept run of any game; Change goes back to the camera', async () => {
    keepRun('dune-dash', RUN, 'Dune Dash');
    const { sheet, posted, cam } = await mount();
    fireEvent.click(within(sheet).getByTestId('story-last-run'));
    expect(sheet.getAttribute('data-step')).toBe('preview');
    expect(within(sheet).getByTestId('story-play-tag').textContent).toBe('Play Dune Dash');
    await act(async () => within(sheet).getByTestId('story-change').click());
    expect(sheet.getAttribute('data-step')).toBe('capture');
    expect(cam.camera.open, 'the camera again').toHaveBeenCalledTimes(2);
    fireEvent.click(within(sheet).getByTestId('story-last-run'));
    await share(sheet);
    expect(posted[0]).toMatchObject({ game: 'dune-dash', clipMs: 18_000 });
  });
});

describe('the story maker: a photo', () => {
  it('the shutter’s tap takes the live view’s frame; shared with NO game, as a photo', async () => {
    const { sheet, props, posted } = await mount();
    const shutter = within(sheet).getByTestId('story-shutter');
    fireEvent.pointerDown(shutter, { pointerId: 1 });
    await act(async () => void fireEvent.pointerUp(shutter, { pointerId: 1 }));
    expect(props.takePhoto).toHaveBeenCalledTimes(1);
    expect(sheet.getAttribute('data-step')).toBe('preview');
    const picture = within(sheet).getByTestId('story-photo') as HTMLImageElement;
    expect(picture.alt).toBe('Your photo');
    expect(within(sheet).getByTestId('story-stage').getAttribute('data-kind')).toBe('photo');
    // A photo: no track and no face bubble; no Play button until a game is tagged; no sticker by default.
    expect(tools(sheet)).toEqual(['Text', 'Sticker', 'Tag a game']);
    expect(within(sheet).queryByTestId('story-play-tag')).toBeNull();
    expect(within(sheet).queryByTestId('teaser-sticker')).toBeNull();
    expect(within(sheet).queryByTestId('story-sound')).toBeNull();
    expect(sheet.textContent).toContain('Checked before anyone sees it. Gone after 24 hours. 5 a day. 4 more stories today.');
    expect(within(sheet).getByTestId('story-share').textContent).toBe('Share story');
    await share(sheet);
    expect(posted).toHaveLength(1);
    expect(posted[0]).toEqual({ game: null, sticker: null, music: null, photo: PHOTO, source: 'photo' });
    expect(within(sheet).getByTestId('story-checking').textContent).toContain('Checking your story…');
    expect(within(sheet).getByTestId('story-checking').textContent).toContain('You’ll see in Activity when it’s live.');
    expect(props.onPosted).toHaveBeenCalledWith(ID);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
    expect(props.onClose).toHaveBeenCalled();
  });

  it('the keyboard’s press on the shutter takes a photo too', async () => {
    const { sheet, props } = await mount();
    await act(async () => void fireEvent.click(within(sheet).getByTestId('story-shutter'), { detail: 0 }));
    expect(props.takePhoto).toHaveBeenCalledTimes(1);
    expect(within(sheet).getByTestId('story-photo')).toBeTruthy();
  });

  it('from the gallery: the picture is made small by the app, never sent as chosen', async () => {
    const { sheet, props, posted } = await mount();
    const input = within(sheet).getByTestId('story-gallery-input') as HTMLInputElement;
    const click = vi.spyOn(input, 'click').mockImplementation(() => undefined);
    fireEvent.click(within(sheet).getByTestId('story-gallery'));
    expect(click).toHaveBeenCalled();
    const chosen = imageFile();
    await act(async () => pick(sheet, 'story-gallery-input', chosen));
    expect(props.makePhoto).toHaveBeenCalledWith(chosen);
    expect(props.importClip).not.toHaveBeenCalled();
    await share(sheet);
    expect(posted[0]?.photo, 'the app’s JPEG, not the file').toBe(PHOTO);
    expect(posted[0]?.source).toBe('photo');
  });

  it('a picture that cannot be used says so and stays on the camera', async () => {
    const { sheet } = await mount({ makePhoto: vi.fn(async (): Promise<StoryPhotoAnswer> => ({ ok: false, problem: 'unreadable' })) });
    await act(async () => pick(sheet, 'story-gallery-input', imageFile()));
    expect(sheet.getAttribute('data-step')).toBe('capture');
    expect(within(sheet).getByTestId('story-problem').textContent).toBe('This picture could not be read on this phone. Try another one.');
    expect(STORY_MAKER_COPY.photoProblem('shape')).toMatch(/too narrow/);
    expect(STORY_MAKER_COPY.photoProblem('too-big')).toMatch(/too big/);
  });
});

describe('the story maker: a video', () => {
  it('from the gallery: through the import, shared as an import with its own sound (16 and over), with or without a game', async () => {
    const { sheet, props, posted } = await mount();
    vi.spyOn(within(sheet).getByTestId('story-gallery-input') as HTMLInputElement, 'click').mockImplementation(() => undefined);
    fireEvent.click(within(sheet).getByTestId('story-gallery'));
    expect(props.prepareImport, 'the session is made in the tap').toHaveBeenCalledWith(true);
    const chosen = videoFile();
    await act(async () => pick(sheet, 'story-gallery-input', chosen));
    expect(props.importClip).toHaveBeenCalledWith((props.prepareImport as ReturnType<typeof vi.fn>).mock.results[0]?.value, chosen, expect.any(HTMLElement));
    expect(props.makePhoto).not.toHaveBeenCalled();
    expect(within(sheet).getByTestId('story-clip').getAttribute('aria-label')).toBe('Your video');
    expect(tools(sheet)).toEqual(['Text', 'Sticker', 'Music', 'Tag a game', 'Face']);
    fireEvent.click(within(sheet).getByTestId('story-tool-music'));
    const tracks = within(sheet).getAllByTestId('story-music');
    expect(tracks).toHaveLength(6);
    fireEvent.click(tracks[0] as HTMLElement);
    await share(sheet);
    expect(posted[0]).toEqual({ game: null, sticker: null, music: tracks[0]?.getAttribute('data-music'), clip: VIDEO.blob, clipMs: 7_000, source: 'import', sound: true });
  });

  it('the shutter HELD records a video (3 to 15 s), which goes through the import like a gallery video', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const { sheet, props, cam, posted } = await mount();
    const shutter = within(sheet).getByTestId('story-shutter');
    fireEvent.pointerDown(shutter, { pointerId: 1 });
    expect(cam.camera.record).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(SHUTTER_HOLD_MS));
    expect(cam.camera.record).toHaveBeenCalledWith(cam.stream, 15_000);
    expect(within(sheet).getByTestId('story-recording').textContent).toBe('0:00');
    expect(shutter.getAttribute('data-recording')).toBe('true');
    expect(sheet.textContent).toContain('Recording. Let go when you are done.');
    expect((shutter as HTMLButtonElement).disabled, 'it must still hear the release').toBe(false);
    fireEvent.pointerUp(shutter, { pointerId: 1 });
    expect(cam.stopRecording).toHaveBeenCalledTimes(1);
    expect(props.takePhoto, 'a hold is not a photo').not.toHaveBeenCalled();
    const recorded = new Blob([new Uint8Array(900)], { type: 'video/webm' });
    await act(async () => cam.finish({ blob: recorded, mime: 'video/webm', ms: 5_200 }));
    expect(props.importClip).toHaveBeenCalledWith(expect.anything(), recorded, expect.any(HTMLElement));
    expect(sheet.getAttribute('data-step')).toBe('preview');
    vi.useRealTimers();
    await share(sheet);
    expect(posted[0]).toMatchObject({ game: null, source: 'import', clip: VIDEO.blob });
  });

  it('a hold shorter than 3 seconds: a plain line, back on the camera, nothing kept', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const { sheet, props, cam } = await mount();
    const shutter = within(sheet).getByTestId('story-shutter');
    fireEvent.pointerDown(shutter, { pointerId: 1 });
    act(() => void vi.advanceTimersByTime(SHUTTER_HOLD_MS));
    fireEvent.pointerUp(shutter, { pointerId: 1 });
    await act(async () => cam.finish({ blob: new Blob(['x']), mime: 'video/webm', ms: 1_400 }));
    expect(props.importClip).not.toHaveBeenCalled();
    expect(sheet.getAttribute('data-step')).toBe('capture');
    expect(within(sheet).getByTestId('story-problem').textContent).toBe('Hold the button for at least 3 seconds to record a video.');
    expect(within(sheet).queryByTestId('story-recording')).toBeNull();
  });

  it('a video that cannot be used says why; one more tap (Safari) prepares again on the file', async () => {
    const answers = [{ ok: false as const, problem: 'short' as const }, { ok: false as const, problem: 'needs-tap' as const }, { ok: true as const, clip: VIDEO }];
    const importClip = vi.fn(async () => answers.shift()!);
    const { sheet, props } = await mount({ importClip });
    await act(async () => pick(sheet, 'story-gallery-input', videoFile()));
    expect(within(sheet).getByTestId('story-problem').textContent).toBe('This video is shorter than 3 seconds. Pick a longer one.');
    const chosen = videoFile();
    await act(async () => pick(sheet, 'story-gallery-input', chosen));
    expect(within(sheet).getByTestId('story-import-wait').textContent).toContain('One more tap to get your video ready.');
    await act(async () => within(sheet).getByTestId('story-import-tap').click());
    expect(props.prepareImport).toHaveBeenLastCalledWith(true, chosen);
    expect(within(sheet).queryByTestId('story-import-wait')).toBeNull();
    expect(within(sheet).getByTestId('story-clip')).toBeTruthy();
  });

  it('tells a video from a picture by its type, or by its name where the phone gives no type', () => {
    expect(isVideoFile({ type: 'video/mp4', name: 'a' })).toBe(true);
    expect(isVideoFile({ type: '', name: 'clip.MOV' })).toBe(true);
    expect(isVideoFile({ type: 'image/jpeg', name: 'looks-like.mp4' })).toBe(false);
    expect(isVideoFile({ type: '', name: 'photo.jpg' })).toBe(false);
  });
});

describe('the story maker: the tools', () => {
  it('Text: a caption of 80 characters at most with its counter, drawn over the story as plain text, and sent', async () => {
    const { sheet, posted } = await mount();
    await photoFromGallery(sheet);
    fireEvent.click(within(sheet).getByTestId('story-tool-text'));
    const input = within(sheet).getByTestId('story-caption-input') as HTMLInputElement;
    expect(within(sheet).getByTestId('story-caption-count').textContent).toBe('0/80');
    fireEvent.change(input, { target: { value: '  Day 3 of   my <b>platformer</b>  ' } });
    expect(within(sheet).getByTestId('story-caption-count').textContent, 'counted as it will be sent: trimmed, spaces folded').toBe('29/80');
    const drawn = within(sheet).getByTestId('story-caption');
    expect(drawn.textContent).toBe('Day 3 of my <b>platformer</b>');
    expect(drawn.children, 'text, never markup').toHaveLength(0);
    // Past the limit: the field keeps the first 80.
    fireEvent.change(input, { target: { value: 'x'.repeat(95) } });
    expect(input.value).toHaveLength(80);
    expect(within(sheet).getByTestId('story-caption-count').textContent).toBe('80/80');
    expect(within(sheet).getByTestId('story-caption-count').getAttribute('data-full')).toBe('true');
    fireEvent.change(input, { target: { value: 'Day 3 of my platformer' } });
    await share(sheet);
    expect(posted[0]).toEqual({ game: null, sticker: null, music: null, photo: PHOTO, source: 'photo', caption: 'Day 3 of my platformer' });
    expect(fitCaption('é'.repeat(90))).toHaveLength(80);
    expect(fitCaption('short')).toBe('short');
  });

  it('a caption the server refuses (422): its line by why, the story kept, sent again with other words', async () => {
    const answers: TeaserPostAnswer[] = [{ ok: false, error: 'caption', why: 'contact' }, { ok: false, error: 'caption', why: 'words' }, { ok: true, id: ID, status: 'queued' }];
    const made = source(answers);
    const { sheet } = await mount({ source: made.src });
    await photoFromGallery(sheet);
    fireEvent.click(within(sheet).getByTestId('story-tool-text'));
    fireEvent.change(within(sheet).getByTestId('story-caption-input'), { target: { value: 'write me at @ada' } });
    fireEvent.click(within(sheet).getByTestId('story-tool-text'));
    expect(within(sheet).queryByTestId('story-caption-input'), 'the tool closed').toBeNull();
    await share(sheet);
    expect(within(sheet).getByTestId('story-problem').textContent).toBe('A caption can’t have links, emails, phone numbers or @names.');
    // The story is still there, with the words open to change.
    expect(within(sheet).getByTestId('story-photo')).toBeTruthy();
    expect((within(sheet).getByTestId('story-caption-input') as HTMLInputElement).value).toBe('write me at @ada');
    expect((within(sheet).getByTestId('story-share') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.change(within(sheet).getByTestId('story-caption-input'), { target: { value: 'rude words' } });
    expect(within(sheet).queryByTestId('story-problem'), 'typing clears the line').toBeNull();
    await share(sheet);
    expect(within(sheet).getByTestId('story-problem').textContent).toBe('Some words in the caption aren’t allowed.');
    fireEvent.change(within(sheet).getByTestId('story-caption-input'), { target: { value: 'my desk today' } });
    await share(sheet);
    expect(within(sheet).getByTestId('story-checking')).toBeTruthy();
    expect(made.posted.map((upload) => upload.caption)).toEqual(['write me at @ada', 'rude words', 'my desk today']);
    expect(made.posted.every((upload) => upload.photo === PHOTO), 'the same story each time').toBe(true);
  });

  it('Sticker: six or none, none by default; "Beat my score" only with a tagged game, and it goes with the game', async () => {
    const { sheet, posted } = await mount();
    await photoFromGallery(sheet);
    fireEvent.click(within(sheet).getByTestId('story-tool-sticker'));
    const chips = within(sheet).getAllByTestId('story-sticker-chip');
    expect(chips.map((chip) => chip.textContent)).toEqual(['New game', 'Beat my score', 'Update', 'Coming soon', 'Devlog', 'Behind the scenes']);
    expect(within(sheet).getByTestId('story-sticker-none').getAttribute('aria-checked')).toBe('true');
    const beat = chips.find((chip) => chip.getAttribute('data-sticker') === 'beat-my-score') as HTMLButtonElement;
    expect(beat.disabled).toBe(true);
    expect(sheet.textContent).toContain('“Beat my score” needs a tagged game.');
    fireEvent.click(chips.find((chip) => chip.getAttribute('data-sticker') === 'devlog') as HTMLElement);
    expect(within(sheet).getByTestId('teaser-sticker').textContent).toBe('Devlog');
    // With a game tagged it can be picked; taking the game away takes it away.
    fireEvent.click(within(sheet).getByTestId('story-tool-tag'));
    fireEvent.click(within(sheet).getByTestId('story-tag-game'));
    fireEvent.click(within(sheet).getByTestId('story-tool-sticker'));
    const beatNow = within(sheet).getAllByTestId('story-sticker-chip').find((chip) => chip.getAttribute('data-sticker') === 'beat-my-score') as HTMLButtonElement;
    expect(beatNow.disabled).toBe(false);
    fireEvent.click(beatNow);
    expect(within(sheet).getByTestId('teaser-sticker').textContent).toBe('Beat my score');
    fireEvent.click(within(sheet).getByTestId('story-tool-tag'));
    fireEvent.click(within(sheet).getByTestId('story-tag-none'));
    expect(within(sheet).queryByTestId('teaser-sticker'), 'no game: no score sticker').toBeNull();
    await share(sheet);
    expect(posted[0]).toMatchObject({ game: null, sticker: null });
  });

  it('Tag a game: optional; the handy games first, then a search over the catalog; a tag adds the Play button', async () => {
    const { sheet, props, posted } = await mount();
    await photoFromGallery(sheet);
    expect(props.games, 'the catalog is read only when the tool opens').not.toHaveBeenCalled();
    await act(async () => within(sheet).getByTestId('story-tool-tag').click());
    expect(props.games).toHaveBeenCalledTimes(1);
    expect(within(sheet).getByTestId('story-tag-line').textContent).toBe('Optional. A tagged game adds a Play button to your story.');
    expect(within(sheet).getAllByTestId('story-tag-game').map((chip) => chip.textContent), 'the shortlist').toEqual(['Meldrop']);
    // Any published game, by a search.
    fireEvent.change(within(sheet).getByTestId('story-tag-search'), { target: { value: 'dune' } });
    expect(within(sheet).getAllByTestId('story-tag-game').map((chip) => chip.textContent)).toEqual(['Dune Dash']);
    fireEvent.change(within(sheet).getByTestId('story-tag-search'), { target: { value: 'zzzz' } });
    expect(within(sheet).getByTestId('story-tag-empty').textContent).toBe('No games for “zzzz”.');
    fireEvent.change(within(sheet).getByTestId('story-tag-search'), { target: { value: 'dune' } });
    fireEvent.click(within(sheet).getByTestId('story-tag-game'));
    expect(within(sheet).getByTestId('story-tag-line').textContent).toBe('Tagged: Dune Dash. Viewers get a Play button.');
    expect(within(sheet).getByTestId('story-play-tag').textContent).toBe('Play Dune Dash');
    expect(within(sheet).getByTestId('story-tool-tag').getAttribute('data-set')).toBe('true');
    // The picked game stays listed (checked) when the search is cleared, before the shortlist.
    fireEvent.change(within(sheet).getByTestId('story-tag-search'), { target: { value: '' } });
    expect(within(sheet).getAllByTestId('story-tag-game').map((chip) => [chip.textContent, chip.getAttribute('aria-checked')])).toEqual([['Dune Dash', 'true'], ['Meldrop', 'false']]);
    await share(sheet);
    expect(posted[0]).toMatchObject({ game: 'dune-dash', source: 'photo' });
  });

  it('Face (16 and over, on a video or a run): the consent once, 3-2-1, then the bubble is sent with its corner', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const storage = memoryStorage();
    const stopped = vi.fn();
    const stream = { getTracks: () => [{ stop: stopped }] } as unknown as MediaStream;
    const openCamera = vi.fn(async () => stream);
    let finish: (value: Recording | null) => void = () => {};
    const record = vi.fn(() => ({ stop: vi.fn(), done: new Promise<Recording | null>((resolve) => (finish = resolve)) }));
    const { sheet, posted } = await mount({ game: 'dune-dash', title: 'Dune Dash', clip: RUN, openCamera, record: record as unknown as StoryMakerProps['record'], storage });
    fireEvent.click(within(sheet).getByTestId('story-tool-face'));
    act(() => within(sheet).getByTestId('story-record-face').click());
    expect(within(sheet).getByTestId('story-consent').textContent).toContain('shown with your story for 24 hours');
    expect(openCamera).not.toHaveBeenCalled();
    await act(async () => within(sheet).getByTestId('story-consent-yes').click());
    expect(readTeaserConsent(storage)).toBe(true);
    expect(within(sheet).getByTestId('story-count').textContent).toBe('3');
    act(() => void vi.advanceTimersByTime(3000));
    expect(record).toHaveBeenCalledWith(stream, 'face', 30_000);
    expect(within(sheet).getByTestId('story-face-recording')).toBeTruthy();
    await act(async () => finish({ blob: new Blob([new Uint8Array(10)], { type: 'video/webm' }), mime: 'video/webm', ms: 14_500 }));
    expect(stopped).toHaveBeenCalled();
    expect(within(sheet).getByTestId('story-face')).toBeTruthy();
    fireEvent.click(within(sheet).getByLabelText('Top right'));
    vi.useRealTimers();
    await share(sheet);
    expect(posted[0]?.face).toMatchObject({ ms: 14_500, corner: 'top-right', mirror: true });
  });
});

describe('the story maker: under 16', () => {
  const TEEN = { ...STATUS, adult: false };

  it('says it plainly, has no caption and no face, never asks for the microphone, and sends a video without its sound', async () => {
    const importClip = vi.fn(async (s: { sound: boolean }) => ({ ok: true as const, clip: { ...VIDEO, sound: s.sound } }));
    const { sheet, props, cam, posted } = await mount({ account: { handle: 'tia', adult: false }, status: TEEN, importClip: importClip as unknown as StoryMakerProps['importClip'] });
    expect(sheet.getAttribute('data-band')).toBe('teen');
    expect(cam.camera.open).toHaveBeenCalledWith('environment', false);
    expect(within(sheet).getByTestId('story-teen-line').textContent).toBe('Under 16: no people in the picture, please. A video’s own sound is taken out.');
    vi.spyOn(within(sheet).getByTestId('story-gallery-input') as HTMLInputElement, 'click').mockImplementation(() => undefined);
    fireEvent.click(within(sheet).getByTestId('story-gallery'));
    expect(props.prepareImport).toHaveBeenCalledWith(false);
    await act(async () => pick(sheet, 'story-gallery-input', videoFile()));
    expect(tools(sheet), 'no Text, no Face').toEqual(['Sticker', 'Music', 'Tag a game']);
    expect(within(sheet).queryByTestId('story-tool-text')).toBeNull();
    expect(within(sheet).queryByTestId('story-tool-face')).toBeNull();
    expect(within(sheet).queryByTestId('story-caption-input')).toBeNull();
    expect(within(sheet).getByTestId('story-teen-line').textContent).toBe('Under 16: no people in the picture, please. A video’s own sound is taken out.');
    expect((within(sheet).getByTestId('story-clip') as HTMLVideoElement).muted).toBe(true);
    await share(sheet);
    expect(posted[0]).toEqual({ game: null, sticker: null, music: null, clip: VIDEO.blob, clipMs: 7_000, source: 'import', sound: false });
  });

  it('a photo: stickers and a tagged game as for everyone, the note, and never a caption sent', async () => {
    const { sheet, posted } = await mount({ account: { handle: 'tia', adult: false }, status: TEEN });
    await photoFromGallery(sheet);
    expect(tools(sheet)).toEqual(['Sticker', 'Tag a game']);
    expect(within(sheet).getByTestId('story-teen-line').textContent).toBe('Under 16: no people in the picture, please.');
    fireEvent.click(within(sheet).getByTestId('story-tool-sticker'));
    fireEvent.click(within(sheet).getAllByTestId('story-sticker-chip')[4] as HTMLElement);
    await share(sheet);
    expect(posted[0]).toEqual({ game: null, sticker: 'devlog', music: null, photo: PHOTO, source: 'photo' });
    expect('caption' in (posted[0] as object)).toBe(false);
  });

  it('the server’s word wins over the device’s: an account it says is under 16 gets the teen maker', async () => {
    const { sheet } = await mount({ account: { handle: 'ada', adult: true }, status: TEEN });
    expect(sheet.getAttribute('data-band')).toBe('teen');
  });
});

describe('the story maker: who, how many, and what went wrong', () => {
  it('five stories shared today: says so, in place of the camera', async () => {
    const { sheet, cam } = await mount({ status: { ...STATUS, today: 5 } });
    const limit = within(sheet).getByTestId('story-limit');
    expect(limit.getAttribute('data-limit')).toBe('limit');
    expect(limit.textContent).toContain('You have shared 5 stories today.');
    expect(cam.camera.permission).not.toHaveBeenCalled();
    expect(within(sheet).queryByTestId('story-gallery')).toBeNull();
    expect(within(sheet).queryByTestId('story-share')).toBeNull();
  });

  it('fifteen uploads tried today: the other line', async () => {
    const { sheet } = await mount({ status: { ...STATUS, today: 2, opens: 15 }, game: 'dune-dash', clip: RUN });
    const limit = within(sheet).getByTestId('story-limit');
    expect(limit.getAttribute('data-limit')).toBe('tries');
    expect(limit.textContent).toContain('Too many tries today. Come back tomorrow.');
    expect(within(sheet).queryByTestId('story-share')).toBeNull();
  });

  it.each([
    ['limit', 'You have shared 5 stories today.'],
    ['tries', 'Too many tries today. Come back tomorrow.'],
  ] as const)('the upload answers %s: its line, and Share is off for today', async (error, line) => {
    const made = source([{ ok: false, error }]);
    const { sheet } = await mount({ source: made.src });
    await photoFromGallery(sheet);
    await share(sheet);
    expect(within(sheet).getByTestId('story-problem').textContent).toBe(line);
    expect((within(sheet).getByTestId('story-share') as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([
    ['not-found', 'This game can’t be tagged.'],
    ['too-big', 'The file is too big.'],
    ['media-type', 'This file can’t be used.'],
    ['unavailable', 'Try again in a moment.'],
    ['shape', 'Something went wrong.'],
  ] as const)('the upload answers %s: "%s", and the story stays to be sent again', async (error, line) => {
    const made = source([{ ok: false, error }, { ok: true, id: ID, status: 'queued' }]);
    const { sheet } = await mount({ source: made.src });
    await photoFromGallery(sheet);
    await share(sheet);
    expect(within(sheet).getByTestId('story-problem').textContent).toBe(line);
    await share(sheet);
    expect(within(sheet).getByTestId('story-checking')).toBeTruthy();
    expect(made.posted).toHaveLength(2);
  });

  it('reads the status itself when none is given; an account that cannot post, or a read that failed, says so', async () => {
    const able = source();
    const first = await mount({ source: able.src, status: undefined });
    expect(able.src.status).toHaveBeenCalledTimes(1);
    expect(within(first.sheet).getByTestId('story-shutter')).toBeTruthy();
    first.unmount();
    const cannot = await mount({ status: { ...STATUS, can: false } });
    expect(within(cannot.sheet).getByTestId('story-none').textContent).toBe('Stories need an account with a name.');
    expect(cannot.cam.camera.permission, 'no camera behind it').not.toHaveBeenCalled();
    cannot.unmount();
    const failed = await mount({ status: null });
    expect(within(failed.sheet).getByTestId('story-none').textContent).toContain('Stories could not be read right now. Try again.');
  });

  it('a status that could not be read is read again by Try again, without closing', async () => {
    const made = source(undefined, null);
    const { sheet } = await mount({ source: made.src, status: undefined });
    expect(within(sheet).getByTestId('story-none')).toBeTruthy();
    vi.mocked(made.src.status).mockResolvedValue(STATUS);
    await act(async () => within(sheet).getByTestId('story-again').click());
    expect(within(sheet).queryByTestId('story-none')).toBeNull();
    expect(within(sheet).getByTestId('story-shutter')).toBeTruthy();
  });

  describe('while it is sent', () => {
    /** A maker whose upload waits for the test to answer it. */
    async function sendingOne(props: Partial<StoryMakerProps> = {}) {
      const made = source();
      let answer: (value: TeaserPostAnswer) => void = () => {};
      made.src.post = vi.fn(() => new Promise<TeaserPostAnswer>((resolve) => (answer = resolve)));
      const onFailed = vi.fn();
      const all = await mount({ source: made.src, onFailed, ...props });
      await photoFromGallery(all.sheet);
      await share(all.sheet);
      return { ...all, onFailed, answer: (value: TeaserPostAnswer) => act(async () => answer(value)) };
    }

    it('the maker closes by Close and by Escape; the upload goes on and still counts as under way', async () => {
      const { sheet, props, answer, unmount, onFailed } = await sendingOne();
      expect((within(sheet).getByTestId('story-close') as HTMLButtonElement).disabled).toBe(false);
      fireEvent.click(within(sheet).getByTestId('story-close'));
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(props.onClose).toHaveBeenCalledTimes(2);
      unmount();
      expect(sending(), 'the app must not load itself again now').toBe(true);
      await answer({ ok: true, id: ID, status: 'queued' });
      expect(props.onPosted, 'the circles are read again').toHaveBeenCalledWith(ID);
      expect(onFailed).not.toHaveBeenCalled();
      expect(sending()).toBe(false);
    });

    it('closed, and then it fails: the app is told why; open, the maker says it itself', async () => {
      const closed = await sendingOne();
      closed.unmount();
      await closed.answer({ ok: false, error: 'too-big' });
      expect(closed.onFailed).toHaveBeenCalledWith('Your story was not shared. The file is too big.');
      expect(closed.props.onPosted).not.toHaveBeenCalled();
      const open = await sendingOne();
      await open.answer({ ok: false, error: 'too-big' });
      expect(within(open.sheet).getByTestId('story-problem').textContent).toBe('The file is too big.');
      expect(open.onFailed).not.toHaveBeenCalled();
    });

    it('closed, and the same run shared again: it waits for the first, one story; changed, it is another', async () => {
      const made = source();
      const answers: Array<(value: TeaserPostAnswer) => void> = [];
      made.src.post = vi.fn(() => new Promise<TeaserPostAnswer>((resolve) => void answers.push(resolve)));
      const run = { source: made.src, game: 'dune-dash', title: 'Dune Dash', clip: RUN };
      const first = await mount(run);
      await share(first.sheet);
      first.unmount();
      const second = await mount(run);
      await share(second.sheet);
      expect(made.src.post).toHaveBeenCalledTimes(1);
      await act(async () => answers[0]!({ ok: true, id: ID, status: 'queued' }));
      expect(within(second.sheet).getByTestId('story-checking')).toBeTruthy();
      expect(second.props.onPosted).toHaveBeenCalledWith(ID);
      second.unmount();
      // Other words are another story; and one that has arrived stands in the way of nothing.
      const third = await mount(run);
      await share(third.sheet);
      third.unmount();
      const fourth = await mount(run);
      fireEvent.click(within(fourth.sheet).getByTestId('story-tool-text'));
      fireEvent.change(within(fourth.sheet).getByTestId('story-caption-input'), { target: { value: 'Again' } });
      await share(fourth.sheet);
      expect(made.src.post).toHaveBeenCalledTimes(3);
      await act(async () => answers.slice(1).forEach((answer) => answer({ ok: true, id: ID, status: 'queued' })));
    });

    it('a long wait says that it goes on, and that the maker can be closed', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const { sheet, answer } = await sendingOne();
      act(() => void vi.advanceTimersByTime(SLOW_SEND_MS - 100));
      expect(within(sheet).queryByTestId('story-slow')).toBeNull();
      act(() => void vi.advanceTimersByTime(200));
      expect(within(sheet).getByTestId('story-slow').textContent).toBe(SLOW_SEND_LINE);
      await answer({ ok: true, id: ID, status: 'queued' });
      expect(within(sheet).queryByTestId('story-slow')).toBeNull();
    });
  });

  describe('an answer lost on the way', () => {
    const LOST: TeaserPostAnswer = { ok: false, error: 'unavailable' };
    const there = (id: string, kind: 'photo' | 'video' = 'photo'): StoryStatusAnswer['recent'][number] => ({ id, kind, game: null, title: null, caption: null, status: 'queued', reason: null, at: '2026-12-28T10:00:00Z' }) as StoryStatusAnswer['recent'][number];
    const OLD = there('11111111-bbbb-4ccc-8ddd-eeeeeeeeeeee');

    it('the story is in all the same: it is found, and not sent a second time', async () => {
      const made = source([LOST], { ...STATUS, recent: [there(ID), OLD] });
      const { sheet, props } = await mount({ source: made.src, status: { ...STATUS, recent: [OLD] } });
      await photoFromGallery(sheet);
      await share(sheet);
      expect(within(sheet).getByTestId('story-checking')).toBeTruthy();
      expect(props.onPosted).toHaveBeenCalledWith(ID);
      expect(made.posted).toHaveLength(1);
    });

    it('the look fails too: the next Share looks again before it sends', async () => {
      const made = source([LOST], null);
      const { sheet, props } = await mount({ source: made.src, status: { ...STATUS, recent: [OLD] } });
      await photoFromGallery(sheet);
      await share(sheet);
      expect(within(sheet).getByTestId('story-problem').textContent).toBe('Try again in a moment.');
      await share(sheet);
      expect(made.posted, 'still not known: not sent again').toHaveLength(1);
      vi.mocked(made.src.status).mockResolvedValue({ ...STATUS, recent: [there(ID), OLD] });
      await share(sheet);
      expect(within(sheet).getByTestId('story-checking')).toBeTruthy();
      expect(props.onPosted).toHaveBeenCalledWith(ID);
      expect(made.posted).toHaveLength(1);
    });

    it('a story that did not arrive is sent again; one of another kind is not taken for it', async () => {
      const made = source([LOST, { ok: true, id: ID, status: 'queued' }], { ...STATUS, recent: [there('22222222-bbbb-4ccc-8ddd-eeeeeeeeeeee', 'video'), OLD] });
      const { sheet } = await mount({ source: made.src, status: { ...STATUS, recent: [OLD] } });
      await photoFromGallery(sheet);
      await share(sheet);
      expect(within(sheet).getByTestId('story-problem')).toBeTruthy();
      await share(sheet);
      expect(made.posted).toHaveLength(2);
      expect(within(sheet).getByTestId('story-checking')).toBeTruthy();
    });
  });

  it('closes on Escape and Close; keys stop at the sheet', async () => {
    const outside = vi.fn();
    window.addEventListener('keydown', outside);
    const { sheet, props } = await mount();
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(outside).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(within(sheet).getByTestId('story-close'));
    expect(props.onClose).toHaveBeenCalledTimes(2);
    window.removeEventListener('keydown', outside);
  });

  it('never says "teaser" to a player', async () => {
    const { sheet } = await mount();
    await photoFromGallery(sheet);
    expect(sheet.textContent).not.toMatch(/teaser/i);
    expect(JSON.stringify(STORY_MAKER_COPY)).not.toMatch(/teaser/i);
  });
});
