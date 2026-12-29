import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TakenClip } from '../game/clip';
import { SLOW_SEND_LINE, SLOW_SEND_MS, sending } from '../shell/sending';
import { MOMENT_CONSENT_KEY, MOMENT_COPY, MomentComposer, clipStartS, readMomentConsent } from './MomentComposer';
import type { MomentUpload, MomentsSource } from './momentSource';
import { MomentsContext } from './offer';

// Part 6: the composer alone, with a fake camera and recorder (the real ones: the e2e's fake devices in Chromium).

const CLIP: TakenClip = { blob: new Blob([new Uint8Array(100)], { type: 'video/webm' }), ms: 14_000, type: 'video/webm', width: 480, height: 854, sound: true };
const CLAIM = { kind: 'crown' as const, caption: "took this week's crown on Paint Grab" };

function source(answer: Awaited<ReturnType<MomentsSource['post']>> = { ok: true, id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', status: 'queued', caption: CLAIM.caption }) {
  const posted: MomentUpload[] = [];
  const src: MomentsSource = {
    status: vi.fn(async () => null),
    post: vi.fn(async (upload: MomentUpload) => {
      posted.push(upload);
      return answer;
    }),
    remove: vi.fn(async () => true),
    like: vi.fn(async () => null),
    share: vi.fn(async () => null),
    player: vi.fn(async () => null),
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
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('MomentComposer (part 6)', () => {
  it('plays the clip from its last 10 s; the caption is the server’s; no free text anywhere', () => {
    const { src } = source();
    render(<MomentComposer clip={CLIP} game="paint-grab" title="Paint Grab" score={4210} claim={CLAIM} account={{ handle: 'moussa', adult: true }} source={src} left={2} onClose={() => {}} onPosted={() => {}} />);
    const sheet = screen.getByTestId('moment-composer');
    expect(within(sheet).getByRole('dialog', { name: 'Share my run' })).toBeTruthy();
    expect(within(sheet).getByTestId('moment-caption').textContent).toBe("@moussa took this week's crown on Paint Grab");
    expect(sheet.querySelector('input[type="text"], textarea')).toBeNull();
    expect(within(sheet).getByText('2 more moments today.')).toBeTruthy();
    expect(clipStartS(14_000)).toBe(4);
    expect(clipStartS(8_000)).toBe(0);
  });

  it('16 and over: consent the first time, a 3-2-1 countdown, the face while the clip plays once; Retake; the corner; Post sends both', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const storage = memoryStorage();
    const { src, posted } = source();
    const stopped = vi.fn();
    const stream = { getTracks: () => [{ stop: stopped }] } as unknown as MediaStream;
    const openCamera = vi.fn(async () => stream);
    let finish: (value: { blob: Blob; mime: string; ms: number } | null) => void = () => {};
    const record = vi.fn(() => ({ stop: vi.fn(), done: new Promise<{ blob: Blob; mime: string; ms: number } | null>((resolve) => (finish = resolve)) }));
    const onPosted = vi.fn();
    render(<MomentComposer clip={CLIP} game="paint-grab" title="Paint Grab" score={4210} claim={CLAIM} account={{ handle: 'moussa', adult: true }} source={src} onClose={() => {}} onPosted={onPosted} openCamera={openCamera} record={record} storage={storage} />);
    const sheet = screen.getByTestId('moment-composer');
    act(() => within(sheet).getByTestId('moment-react').click());
    // The consent first: nothing opens until it is given.
    expect(within(sheet).getByTestId('moment-consent').textContent).toContain(MOMENT_COPY.consent);
    expect(openCamera).not.toHaveBeenCalled();
    await act(async () => within(sheet).getByTestId('moment-consent-yes').click());
    expect(readMomentConsent(storage)).toBe(true);
    expect(openCamera).toHaveBeenCalledTimes(1);
    expect(within(sheet).getByTestId('moment-count').textContent).toBe('3');
    expect(within(sheet).getByTestId('moment-camera').classList.contains('moment__bubble--mirror')).toBe(true);
    act(() => void vi.advanceTimersByTime(1000));
    expect(within(sheet).getByTestId('moment-count').textContent).toBe('2');
    act(() => void vi.advanceTimersByTime(2000));
    expect(record).toHaveBeenCalledWith(stream, 'face', 10_000);
    expect(within(sheet).getByTestId('moment-recording')).toBeTruthy();
    // The clip ended: the recording stops and the face is kept.
    await act(async () => finish({ blob: new Blob([new Uint8Array(10)], { type: 'video/webm' }), mime: 'video/webm', ms: 9_800 }));
    expect(stopped).toHaveBeenCalled();
    expect(within(sheet).getByTestId('moment-face')).toBeTruthy();
    fireEvent.click(within(sheet).getByLabelText('Bottom left'));
    expect(within(sheet).getByTestId('moment-face').getAttribute('data-corner')).toBe('bottom-left');
    // Retake asks no consent again.
    await act(async () => within(sheet).getByTestId('moment-retake').click());
    expect(within(sheet).queryByTestId('moment-consent')).toBeNull();
    expect(openCamera).toHaveBeenCalledTimes(2);
    act(() => void vi.advanceTimersByTime(3000));
    await act(async () => finish({ blob: new Blob([new Uint8Array(12)], { type: 'video/webm' }), mime: 'video/webm', ms: 10_000 }));
    vi.useRealTimers();
    await act(async () => within(sheet).getByTestId('moment-post').click());
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ game: 'paint-grab', score: 4210, kind: 'crown', clipMs: 14_000, face: { ms: 10_000, corner: 'bottom-left', mirror: true } });
    expect(within(sheet).getByTestId('moment-checking').textContent).toContain('Checking your moment…');
    expect(onPosted).toHaveBeenCalledWith('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
  });

  it('says why when the camera is not allowed, and why a post was refused, calmly', async () => {
    const storage = memoryStorage();
    storage.setItem(MOMENT_CONSENT_KEY, '1');
    const { src } = source({ ok: false, error: 'limit' });
    render(<MomentComposer clip={CLIP} game="paint-grab" title="Paint Grab" score={4210} claim={CLAIM} account={{ handle: 'moussa', adult: true }} source={src} onClose={() => {}} onPosted={() => {}} openCamera={async () => 'denied'} storage={storage} />);
    const sheet = screen.getByTestId('moment-composer');
    await act(async () => within(sheet).getByTestId('moment-react').click());
    expect(within(sheet).getByTestId('moment-problem').textContent).toBe(MOMENT_COPY.camera('denied'));
    await act(async () => within(sheet).getByTestId('moment-post').click());
    expect(within(sheet).getByTestId('moment-problem').textContent).toBe('You have shared 3 moments today. Try again tomorrow.');
    expect(within(sheet).queryByTestId('moment-checking')).toBeNull();
  });

  it('under 16: no reaction controls, and never a face', async () => {
    const { src, posted } = source();
    render(<MomentComposer clip={CLIP} game="paint-grab" title="Paint Grab" score={4210} claim={CLAIM} account={{ handle: 'kid_k', adult: false }} source={src} onClose={() => {}} onPosted={() => {}} />);
    const sheet = screen.getByTestId('moment-composer');
    expect(within(sheet).queryByTestId('moment-react')).toBeNull();
    expect(within(sheet).queryByText(/reaction|camera|voice/i)).toBeNull();
    await act(async () => within(sheet).getByTestId('moment-post').click());
    expect(posted[0]!.face).toBeUndefined();
  });

  describe('while it is sent', () => {
    type Answer = Awaited<ReturnType<MomentsSource['post']>>;
    const OK: Answer = { ok: true, id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', status: 'queued', caption: CLAIM.caption };
    async function sendingOne() {
      const { src } = source();
      let answer: (value: Answer) => void = () => {};
      src.post = vi.fn(() => new Promise<Answer>((resolve) => (answer = resolve)));
      const onClose = vi.fn();
      const onPosted = vi.fn();
      const failed = vi.fn();
      const { unmount } = render(
        <MomentsContext.Provider value={{ source: src, account: () => null, failed }}>
          <MomentComposer clip={CLIP} game="paint-grab" title="Paint Grab" score={4210} claim={CLAIM} account={{ handle: 'moussa', adult: true }} source={src} onClose={onClose} onPosted={onPosted} />
        </MomentsContext.Provider>,
      );
      const sheet = screen.getByTestId('moment-composer');
      await act(async () => within(sheet).getByTestId('moment-post').click());
      return { sheet, onClose, onPosted, failed, unmount, answer: (value: Answer) => act(async () => answer(value)) };
    }

    it('Close, Escape and the scrim close it; the upload goes on, and the card hears that it is in', async () => {
      const { sheet, onClose, onPosted, failed, unmount, answer } = await sendingOne();
      expect(within(sheet).queryByRole('button', { name: 'Cancel' }), 'nothing is cancelled any more').toBeNull();
      act(() => within(sheet).getByRole('button', { name: 'Close' }).click());
      fireEvent.keyDown(document.body, { key: 'Escape' });
      fireEvent.click(sheet);
      expect(onClose).toHaveBeenCalledTimes(3);
      unmount();
      expect(sending()).toBe(true);
      await answer(OK);
      expect(onPosted).toHaveBeenCalledWith('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
      expect(failed).not.toHaveBeenCalled();
      expect(sending()).toBe(false);
    });

    it('closed, and then it fails: the app is told why', async () => {
      const lost = await sendingOne();
      lost.unmount();
      await lost.answer({ ok: false, error: 'limit' });
      expect(lost.failed).toHaveBeenCalledWith('Your moment was not shared. You have shared 3 moments today. Try again tomorrow.');
      expect(lost.onPosted).not.toHaveBeenCalled();
      const twice = await sendingOne();
      twice.unmount();
      await twice.answer({ ok: false, error: 'posted' });
      expect(twice.failed, 'it is in already: not "not shared"').toHaveBeenCalledWith('You already shared this run.');
    });

    it('a long wait says that it goes on, and that the sheet can be closed', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const { sheet, answer } = await sendingOne();
      expect(within(sheet).queryByTestId('moment-slow')).toBeNull();
      act(() => void vi.advanceTimersByTime(SLOW_SEND_MS + 100));
      expect(within(sheet).getByTestId('moment-slow').textContent).toBe(SLOW_SEND_LINE);
      await answer(OK);
      expect(within(sheet).queryByTestId('moment-slow')).toBeNull();
    });
  });

  it('Escape and Cancel close it; keys never reach the feed under it', () => {
    const { src } = source();
    const onClose = vi.fn();
    const heard = vi.fn();
    document.addEventListener('keydown', heard);
    render(<MomentComposer clip={CLIP} game="paint-grab" title="Paint Grab" score={4210} claim={CLAIM} account={{ handle: 'moussa', adult: true }} source={src} onClose={onClose} onPosted={() => {}} />);
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    expect(heard).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => within(screen.getByTestId('moment-composer')).getByRole('button', { name: 'Cancel' }).click());
    expect(onClose).toHaveBeenCalledTimes(2);
    document.removeEventListener('keydown', heard);
  });
});
