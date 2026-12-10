import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TeaserStatusAnswer } from '@sap/shared/teasers';
import type { TakenClip } from '../game/clip';
import { TEASER_MAKER_COPY, TeaserMaker, readTeaserConsent, teaserStartS } from './TeaserMaker';
import { forgetRunsForTests, keepRun } from './teaserState';
import type { TeaserUpload, TeasersSource } from './teaserSource';

// Part 2: the maker alone, with a fake camera and recorder (the real ones: the e2e's fake devices in Chromium).

const CLIP: TakenClip = { blob: new Blob([new Uint8Array(100)], { type: 'video/webm' }), ms: 18_000, type: 'video/webm', width: 480, height: 854, sound: true };
const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const STATUS: TeaserStatusAnswer = {
  can: true,
  adult: true,
  today: 1,
  limit: 3,
  games: [
    { id: 'sg-meldrop', title: 'Meldrop' },
    { id: 'sg-hop', title: 'Hop' },
  ],
  recent: [],
};

function source(answer: Awaited<ReturnType<TeasersSource['post']>> = { ok: true, id: ID, status: 'queued' }) {
  const posted: TeaserUpload[] = [];
  const src: TeasersSource = {
    home: vi.fn(async () => null),
    status: vi.fn(async () => STATUS),
    post: vi.fn(async (upload: TeaserUpload) => {
      posted.push(upload);
      return answer;
    }),
    remove: vi.fn(async () => true),
  };
  return { src, posted };
}

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 } as Storage;
}

beforeEach(() => {
  if (!URL.createObjectURL) Object.defineProperty(URL, 'createObjectURL', { value: () => 'blob:test', configurable: true });
  if (!URL.revokeObjectURL) Object.defineProperty(URL, 'revokeObjectURL', { value: () => undefined, configurable: true });
});
afterEach(() => {
  forgetRunsForTests();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the teaser maker (Part 2)', () => {
  it('starts on the result’s run of its game: the sticker drawn over it, the four tools, the rules, then Share teaser posts it', async () => {
    const { src, posted } = source();
    const onPosted = vi.fn();
    render(<TeaserMaker source={src} account={{ handle: 'fatima', adult: true }} game="sg-meldrop" clip={CLIP} onClose={() => {}} onPlayToRecord={() => {}} onPosted={onPosted} />);
    await act(async () => undefined);
    const sheet = screen.getByTestId('teaser-maker');
    expect(screen.getByRole('dialog', { name: TEASER_MAKER_COPY.title })).toBeTruthy();
    expect((within(sheet).getByTestId('teaser-game') as HTMLSelectElement).value).toBe('sg-meldrop');
    expect(within(sheet).getByTestId('teaser-clip')).toBeTruthy();
    expect(within(sheet).getByTestId('teaser-sticker').textContent).toBe('New game');
    expect(within(sheet).getAllByRole('tab').map((t) => t.textContent)).toEqual([TEASER_MAKER_COPY.run, TEASER_MAKER_COPY.face, TEASER_MAKER_COPY.music, TEASER_MAKER_COPY.sticker]);
    expect(within(sheet).getByText(/Checked before anyone sees it\. Gone after 24 hours\. 3 a day\. 2 more teasers today\./)).toBeTruthy();
    // Beat my score, and a track.
    fireEvent.click(within(sheet).getAllByTestId('teaser-sticker-chip').find((c) => c.getAttribute('data-sticker') === 'beat-my-score') as HTMLElement);
    expect(within(sheet).getByTestId('teaser-sticker').textContent).toBe('Beat my score');
    fireEvent.click(within(sheet).getByTestId('teaser-tool-music'));
    const tracks = within(sheet).getAllByTestId('teaser-music');
    expect(tracks).toHaveLength(6);
    fireEvent.click(tracks[0] as HTMLElement);
    await act(async () => within(sheet).getByTestId('teaser-share').click());
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ game: 'sg-meldrop', sticker: 'beat-my-score', music: tracks[0]?.getAttribute('data-music'), clipMs: 18_000 });
    expect(posted[0]?.face).toBeUndefined();
    expect(within(sheet).getByTestId('teaser-checking').textContent).toContain(TEASER_MAKER_COPY.checking);
    expect(onPosted).toHaveBeenCalledWith(ID);
  });

  it('under 16: "Face from 16" greyed, the teen line, and never a face sent', async () => {
    const { src, posted } = source();
    render(<TeaserMaker source={src} account={{ handle: 'tia', adult: false }} game="sg-meldrop" clip={CLIP} status={{ ...STATUS, adult: false, games: [{ id: 'sg-meldrop', title: 'Meldrop' }] }} onClose={() => {}} onPlayToRecord={() => {}} onPosted={() => {}} />);
    const sheet = screen.getByTestId('teaser-maker');
    expect(sheet.getAttribute('data-band')).toBe('teen');
    const teen = within(sheet).getByTestId('teaser-face-teen') as HTMLButtonElement;
    expect(teen.disabled).toBe(true);
    expect(teen.textContent).toBe(TEASER_MAKER_COPY.faceTeen);
    expect(within(sheet).queryByTestId('teaser-tool-face')).toBeNull();
    expect(within(sheet).getByTestId('teaser-teen-line').textContent).toBe(TEASER_MAKER_COPY.teen);
    expect(within(sheet).getByTestId('teaser-game').textContent, 'one game: its name, no picker').toBe('Meldrop');
    await act(async () => within(sheet).getByTestId('teaser-share').click());
    expect(posted[0]?.face).toBeUndefined();
  });

  it('with no run of that game: Play to record; the session’s last run of a game is offered when picked', async () => {
    const { src } = source();
    const onPlayToRecord = vi.fn();
    keepRun('sg-hop', CLIP);
    render(<TeaserMaker source={src} account={{ handle: 'fatima', adult: true }} status={STATUS} onClose={() => {}} onPlayToRecord={onPlayToRecord} onPosted={() => {}} />);
    const sheet = screen.getByTestId('teaser-maker');
    expect(within(sheet).getByTestId('teaser-no-run').textContent).toContain('Play Meldrop, then come back');
    expect((within(sheet).getByTestId('teaser-share') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(sheet).getByTestId('teaser-play-to-record'));
    expect(onPlayToRecord).toHaveBeenCalledWith('sg-meldrop');
    fireEvent.change(within(sheet).getByTestId('teaser-game'), { target: { value: 'sg-hop' } });
    expect(within(sheet).getByTestId('teaser-clip')).toBeTruthy();
    expect((within(sheet).getByTestId('teaser-share') as HTMLButtonElement).disabled).toBe(false);
  });

  it('records the face and voice from 16 after the consent, while the run plays once, at most 15 s', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const storage = memoryStorage();
    const { src, posted } = source();
    const stopped = vi.fn();
    const stream = { getTracks: () => [{ stop: stopped }] } as unknown as MediaStream;
    const openCamera = vi.fn(async () => stream);
    let finish: (value: { blob: Blob; mime: string; ms: number } | null) => void = () => {};
    const record = vi.fn(() => ({ stop: vi.fn(), done: new Promise<{ blob: Blob; mime: string; ms: number } | null>((resolve) => (finish = resolve)) }));
    render(<TeaserMaker source={src} account={{ handle: 'fatima', adult: true }} game="sg-meldrop" clip={CLIP} status={STATUS} onClose={() => {}} onPlayToRecord={() => {}} onPosted={() => {}} openCamera={openCamera} record={record} storage={storage} />);
    const sheet = screen.getByTestId('teaser-maker');
    fireEvent.click(within(sheet).getByTestId('teaser-tool-face'));
    act(() => within(sheet).getByTestId('teaser-record-face').click());
    expect(within(sheet).getByTestId('teaser-consent').textContent).toContain(TEASER_MAKER_COPY.consent);
    expect(openCamera).not.toHaveBeenCalled();
    await act(async () => within(sheet).getByTestId('teaser-consent-yes').click());
    expect(readTeaserConsent(storage)).toBe(true);
    expect(within(sheet).getByTestId('teaser-count').textContent).toBe('3');
    act(() => void vi.advanceTimersByTime(3000));
    expect(record).toHaveBeenCalledWith(stream, 'face', 15_000);
    expect(within(sheet).getByTestId('teaser-recording')).toBeTruthy();
    await act(async () => finish({ blob: new Blob([new Uint8Array(10)], { type: 'video/webm' }), mime: 'video/webm', ms: 14_500 }));
    expect(stopped).toHaveBeenCalled();
    expect(within(sheet).getByTestId('teaser-face')).toBeTruthy();
    fireEvent.click(within(sheet).getByLabelText('Top right'));
    vi.useRealTimers();
    await act(async () => within(sheet).getByTestId('teaser-share').click());
    expect(posted[0]?.face).toMatchObject({ ms: 14_500, corner: 'top-right', mirror: true });
  });

  it('says a refusal calmly and stays; no games: says how to get one; the day’s 3 used: Share is off', async () => {
    const { src } = source({ ok: false, error: 'limit' });
    const { unmount } = render(<TeaserMaker source={src} account={{ handle: 'fatima', adult: true }} game="sg-meldrop" clip={CLIP} status={STATUS} onClose={() => {}} onPlayToRecord={() => {}} onPosted={() => {}} />);
    await act(async () => screen.getByTestId('teaser-share').click());
    expect(screen.getByTestId('teaser-problem').textContent).toMatch(/3 teasers today/);
    unmount();
    const none = render(<TeaserMaker source={src} account={{ handle: 'fatima', adult: true }} status={{ ...STATUS, can: false, games: [] }} onClose={() => {}} onPlayToRecord={() => {}} onPosted={() => {}} />);
    expect(screen.getByTestId('teaser-none').textContent).toBe(TEASER_MAKER_COPY.none);
    none.unmount();
    render(<TeaserMaker source={src} account={{ handle: 'fatima', adult: true }} game="sg-meldrop" clip={CLIP} status={{ ...STATUS, today: 3 }} onClose={() => {}} onPlayToRecord={() => {}} onPosted={() => {}} />);
    expect((screen.getByTestId('teaser-share') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/No more teasers today\./)).toBeTruthy();
  });

  it('closes on Escape and Close; keys stop at the sheet; the teaser keeps the run’s last 15 s', () => {
    const { src } = source();
    const onClose = vi.fn();
    const outside = vi.fn();
    window.addEventListener('keydown', outside);
    render(<TeaserMaker source={src} account={{ handle: 'fatima', adult: true }} game="sg-meldrop" clip={CLIP} status={STATUS} onClose={onClose} onPlayToRecord={() => {}} onPosted={() => {}} />);
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(outside).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('teaser-maker-close'));
    expect(onClose).toHaveBeenCalledTimes(2);
    window.removeEventListener('keydown', outside);
    expect(teaserStartS(18_000)).toBe(3);
    expect(teaserStartS(9_000)).toBe(0);
  });
});

describe('the teaser maker: a video from the phone (Part 3)', () => {
  const VIDEO: TakenClip = { blob: new Blob([new Uint8Array(80)], { type: 'video/webm' }), ms: 7_000, type: 'video/webm', width: 480, height: 854, sound: true };
  const file = () => new File([new Uint8Array(4000)], 'holiday.mov', { type: 'video/quicktime' });
  const session = (sound: boolean, from?: Blob | null) => ({ sound, video: document.createElement('video'), audio: null, url: from ? 'blob:from' : null });
  const pick = (sheet: HTMLElement, chosen: File) => fireEvent.change(within(sheet).getByTestId('teaser-import-input'), { target: { files: [chosen] } });

  it('offers "From my phone" beside Play to record; the picked video takes the run’s place, its first 15 s; Share sends it as an import with its sound', async () => {
    const { src, posted } = source();
    const prepare = vi.fn(session);
    const importClip = vi.fn(async () => ({ ok: true as const, clip: VIDEO }));
    render(<TeaserMaker source={src} account={{ handle: 'fatima', adult: true }} status={STATUS} onClose={() => {}} onPlayToRecord={() => {}} onPosted={() => {}} prepareImport={prepare} importClip={importClip} />);
    const sheet = screen.getByTestId('teaser-maker');
    const input = within(sheet).getByTestId('teaser-import-input') as HTMLInputElement;
    expect(input.type).toBe('file');
    expect(input.accept).toBe('video/*');
    const click = vi.spyOn(input, 'click').mockImplementation(() => undefined);
    // The empty stage: both ways.
    expect(within(sheet).getByTestId('teaser-import-empty').textContent).toBe(TEASER_MAKER_COPY.fromPhone);
    fireEvent.click(within(sheet).getByTestId('teaser-import-empty'));
    expect(prepare).toHaveBeenCalledWith(true);
    expect(click).toHaveBeenCalled();
    const chosen = file();
    await act(async () => pick(sheet, chosen));
    expect(importClip).toHaveBeenCalledWith(prepare.mock.results[0]?.value, chosen, expect.any(HTMLElement));
    expect(within(sheet).getByTestId('teaser-clip').getAttribute('aria-label')).toBe('Your video');
    expect(within(sheet).getByTestId('teaser-stage').getAttribute('data-source')).toBe('import');
    expect(within(sheet).getByTestId('teaser-run-line').textContent).toBe(TEASER_MAKER_COPY.importLine(7, true));
    expect(within(sheet).getByTestId('teaser-import').textContent).toBe(TEASER_MAKER_COPY.fromPhone);
    await act(async () => within(sheet).getByTestId('teaser-share').click());
    expect(posted[0]).toMatchObject({ game: 'sg-meldrop', clip: VIDEO.blob, clipMs: 7_000, source: 'import', sound: true });
  });

  it('under 16: the video without its own sound, said so, and never claimed', async () => {
    const { src, posted } = source();
    const prepare = vi.fn(session);
    const importClip = vi.fn(async (s: { sound: boolean }) => ({ ok: true as const, clip: { ...VIDEO, sound: s.sound } }));
    render(<TeaserMaker source={src} account={{ handle: 'tia', adult: false }} status={{ ...STATUS, adult: false }} onClose={() => {}} onPlayToRecord={() => {}} onPosted={() => {}} prepareImport={prepare} importClip={importClip} />);
    const sheet = screen.getByTestId('teaser-maker');
    vi.spyOn(within(sheet).getByTestId('teaser-import-input') as HTMLInputElement, 'click').mockImplementation(() => undefined);
    fireEvent.click(within(sheet).getByTestId('teaser-import-empty'));
    expect(prepare).toHaveBeenCalledWith(false);
    await act(async () => pick(sheet, file()));
    expect(within(sheet).getByTestId('teaser-run-line').textContent).toBe(TEASER_MAKER_COPY.importLine(7, false));
    expect((within(sheet).getByTestId('teaser-clip') as HTMLVideoElement).muted).toBe(true);
    await act(async () => within(sheet).getByTestId('teaser-share').click());
    expect(posted[0]).toMatchObject({ source: 'import', sound: false });
  });

  it('a video shorter than 3 s: a plain line, nothing kept; Remove video goes back to the run', async () => {
    const { src, posted } = source();
    let answer: Awaited<ReturnType<NonNullable<Parameters<typeof TeaserMaker>[0]['importClip']>>> = { ok: false, problem: 'short' };
    const importClip = vi.fn(async () => answer);
    render(<TeaserMaker source={src} account={{ handle: 'fatima', adult: true }} game="sg-meldrop" clip={CLIP} status={STATUS} onClose={() => {}} onPlayToRecord={() => {}} onPosted={() => {}} prepareImport={vi.fn(session)} importClip={importClip} />);
    const sheet = screen.getByTestId('teaser-maker');
    fireEvent.click(within(sheet).getByTestId('teaser-tool-run'));
    vi.spyOn(within(sheet).getByTestId('teaser-import-input') as HTMLInputElement, 'click').mockImplementation(() => undefined);
    fireEvent.click(within(sheet).getByTestId('teaser-import'));
    await act(async () => pick(sheet, file()));
    expect(within(sheet).getByTestId('teaser-problem').textContent).toBe('This video is shorter than 3 seconds. Pick a longer one.');
    expect(within(sheet).getByTestId('teaser-run-line').textContent).toBe(TEASER_MAKER_COPY.runLine('Meldrop', 15));
    answer = { ok: true, clip: VIDEO };
    fireEvent.click(within(sheet).getByTestId('teaser-import'));
    await act(async () => pick(sheet, file()));
    expect(within(sheet).getByTestId('teaser-run-line').textContent).toBe(TEASER_MAKER_COPY.importLine(7, true));
    fireEvent.click(within(sheet).getByTestId('teaser-import-remove'));
    expect(within(sheet).getByTestId('teaser-run-line').textContent).toBe(TEASER_MAKER_COPY.runLine('Meldrop', 15));
    await act(async () => within(sheet).getByTestId('teaser-share').click());
    expect(posted[0]?.source).toBeUndefined();
    expect(posted[0]?.clipMs).toBe(18_000);
  });

  it('when the phone wants one more tap (Safari), "Get my video ready" prepares again on the file, in that tap', async () => {
    const { src } = source();
    const prepare = vi.fn(session);
    const answers = [{ ok: false as const, problem: 'needs-tap' as const }, { ok: true as const, clip: VIDEO }];
    const importClip = vi.fn(async () => answers.shift()!);
    render(<TeaserMaker source={src} account={{ handle: 'fatima', adult: true }} status={STATUS} onClose={() => {}} onPlayToRecord={() => {}} onPosted={() => {}} prepareImport={prepare} importClip={importClip} />);
    const sheet = screen.getByTestId('teaser-maker');
    vi.spyOn(within(sheet).getByTestId('teaser-import-input') as HTMLInputElement, 'click').mockImplementation(() => undefined);
    fireEvent.click(within(sheet).getByTestId('teaser-import-empty'));
    const chosen = file();
    await act(async () => pick(sheet, chosen));
    expect(within(sheet).getByTestId('teaser-import-wait').textContent).toContain(TEASER_MAKER_COPY.importTapLine);
    await act(async () => within(sheet).getByTestId('teaser-import-tap').click());
    expect(prepare).toHaveBeenLastCalledWith(true, chosen);
    expect(importClip).toHaveBeenCalledTimes(2);
    expect(within(sheet).queryByTestId('teaser-import-wait')).toBeNull();
    expect(within(sheet).getByTestId('teaser-clip')).toBeTruthy();
  });
});
