import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { storedZip } from '@sap/shared';
import { PREVIEW_MUSIC } from '@sap/shared/preview';
import { Create } from './Create';
import { SUBMIT_COPY, type SendResult, type SubmissionItem, type SubmissionsApi } from './submissions';
import { Submit } from './Submit';

// Step 41: the Submit a game page in jsdom, the function faked as a SubmissionsApi.
const NOW = Date.parse('2026-11-19T12:00:00Z');
const ZIP = storedZip([['index.html', '<!doctype html>'], ['game.js', 'SAP.ready()']]);
const item = (over: Partial<SubmissionItem> = {}): SubmissionItem => ({ kind: 'build', id: '3', title: 'Lantern Leap', status: 'review', reason: null, verdict: null, game: null, createdAt: '2026-11-19T10:00:00Z', updatedAt: '2026-11-19T10:00:00Z', ...over });

function fakeApi(rows: SubmissionItem[] | Error = [], result: SendResult | (() => Promise<SendResult>) = { outcome: 'sent', id: '4', status: 'review', reused: false }) {
  const list = vi.fn(async () => {
    if (rows instanceof Error) throw rows;
    return rows;
  });
  const send = vi.fn(async () => (typeof result === 'function' ? result() : result));
  return { list, send } satisfies SubmissionsApi;
}

async function open(api: SubmissionsApi | null, access: 'allowed' | 'guest' | 'teen' | 'unknown' = 'allowed') {
  const onBack = vi.fn();
  render(<Submit access={access} api={api} onBack={onBack} now={() => NOW} />);
  await act(async () => {});
  return { onBack, root: screen.getByTestId('submit') };
}

async function fill() {
  fireEvent.change(screen.getByTestId('submit-title'), { target: { value: 'Lantern Leap' } });
  fireEvent.click(screen.getByRole('button', { name: 'Quick reflexes' }));
  fireEvent.click(screen.getByRole('button', { name: /Short: a run/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Runner' }));
  fireEvent.change(screen.getByTestId('submit-file'), { target: { files: [new File([ZIP as Uint8Array<ArrayBuffer>], 'lantern-leap.zip', { type: 'application/zip' })] } });
  fireEvent.click(screen.getByTestId('submit-rights'));
  fireEvent.click(screen.getByTestId('submit-rules-tick'));
}

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('Your submissions (step 41: one list for uploaded builds and creator games)', () => {
  it('lists each with where it stands, a rejection with its reason', async () => {
    const api = fakeApi([item(), item({ kind: 'game', id: 'c-1', title: 'Dune Dash', status: 'published', game: 'c-1' }), item({ id: '1', title: 'Moon Mortar', status: 'rejected', reason: 'It loads fonts from another site.', updatedAt: '2026-11-12T10:00:00Z' })]);
    await open(api);
    const rows = screen.getAllByTestId('submission-row');
    expect(rows.map((r) => [r.dataset.kind, r.dataset.status])).toEqual([['build', 'review'], ['game', 'published'], ['build', 'rejected']]);
    expect(within(rows[0]!).getByTestId('submission-status').textContent).toBe('In review');
    expect(rows[0]!.textContent).toContain('Uploaded build. Waiting for the checks and the review. Updated today.');
    expect(rows[1]!.textContent).toContain('Made in Create. Live for players.');
    expect(within(rows[2]!).getByTestId('submission-status').textContent).toBe('Not accepted');
    expect(rows[2]!.textContent).toContain('It loads fonts from another site.');
    expect(rows[2]!.textContent).toMatch(/Updated on /);
  });

  it('lists a game its creator hid, as hidden (2026-12-28)', async () => {
    await open(fakeApi([item({ kind: 'game', id: 'c-1', title: 'Dune Dash', status: 'private', game: 'c-1' })]));
    expect(screen.getByTestId('submission-status').textContent).toBe('Hidden');
    expect(screen.getByTestId('submission-row').textContent).toContain('Made in Create. Only you can see it, until you show it again.');
  });

  it('says when there is nothing yet, when it cannot load (Try again asks again) and when there is no server', async () => {
    await open(fakeApi([]));
    expect(screen.getByTestId('submissions-empty').textContent).toBe(SUBMIT_COPY.mineEmpty);
  });

  it('a failure offers Try again', async () => {
    const api = fakeApi(new Error('offline'));
    await open(api);
    expect(screen.getByTestId('submissions-failed').textContent).toContain(SUBMIT_COPY.mineFailed);
    fireEvent.click(screen.getByTestId('submissions-retry'));
    await act(async () => {});
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('no server: one line', async () => {
    await open(null);
    expect(screen.getByTestId('submissions').dataset.view).toBe('none');
  });
});

describe('the upload (step 41: accounts of 16 and over)', () => {
  it('a guest, a teen and an account not read yet get one line, no form', async () => {
    for (const [access, words] of [['guest', SUBMIT_COPY.guest], ['teen', SUBMIT_COPY.teen], ['unknown', SUBMIT_COPY.unknown]] as const) {
      const { root } = await open(fakeApi(), access);
      expect(within(root).getByTestId('submit-gate').textContent).toBe(words);
      expect(within(root).queryByTestId('submit-form')).toBeNull();
      root.ownerDocument.body.innerHTML = '';
    }
  });

  it('shows the rules and the SDK download for an adult account', async () => {
    await open(fakeApi());
    expect(screen.getByTestId('submit-rules').textContent).toMatch(/drags or swipes that go up or down, say so: SAP\.ready\(\{ needsVerticalInput: true \}\)/);
    expect(screen.getByTestId('submit-sdk').getAttribute('href')).toBe('/sdk/sap-sdk.js');
    expect(screen.getByTestId('submit-guide').getAttribute('href')).toBe('/sdk/guide.html');
  });

  it('marks every missing field and sends nothing', async () => {
    const api = fakeApi();
    await open(api);
    fireEvent.click(screen.getByTestId('submit-send'));
    await act(async () => {});
    const fields = screen.getAllByTestId('submit-field').filter((f) => f.querySelector('[data-testid=submit-error]')).map((f) => f.dataset.field);
    expect(fields).toEqual(['title', 'moods', 'length', 'category', 'build']);
    expect(screen.getAllByTestId('submit-error').map((e) => e.textContent)).toEqual(expect.arrayContaining(['Give your game a title.', 'Pick the zip of your build.', 'Tick that the game is yours to share.', 'Tick that the game follows the rules.']));
    expect(screen.getByTestId('submit-status').textContent).toBe(SUBMIT_COPY.fixFirst);
    expect(screen.getByTestId('submit-form').dataset.state).toBe('invalid');
    expect(screen.getByTestId('submit-title').getAttribute('aria-invalid')).toBe('true');
    expect(api.send).not.toHaveBeenCalled();
  });

  it('refuses a file that is not a zip of a build before sending', async () => {
    const api = fakeApi();
    await open(api);
    await fill();
    fireEvent.change(screen.getByTestId('submit-file'), { target: { files: [new File([storedZip([['play.html', 'x']]) as Uint8Array<ArrayBuffer>], 'game.zip')] } });
    fireEvent.click(screen.getByTestId('submit-send'));
    await act(async () => {});
    expect(screen.getAllByTestId('submit-error').map((e) => e.textContent)).toEqual([expect.stringMatching(/no index\.html/)]);
    expect(api.send).not.toHaveBeenCalled();
  });

  it('sends a filled form: sending, then sent (the list asks again, the form empties)', async () => {
    let finish: (result: SendResult) => void = () => undefined;
    const api = fakeApi([item()], () => new Promise<SendResult>((done) => (finish = done)));
    await open(api);
    await fill();
    expect(screen.getByTestId('submit-file-name').textContent).toMatch(/^lantern-leap\.zip, \d+ KB$/);
    fireEvent.click(screen.getByTestId('submit-send'));
    await act(async () => {});
    expect(screen.getByTestId('submit-form').dataset.state).toBe('sending');
    expect(screen.getByTestId('submit-status').textContent).toBe(SUBMIT_COPY.sending);
    expect(screen.getByTestId('submit-send').getAttribute('aria-disabled')).toBe('true');
    expect(api.send).toHaveBeenCalledWith(expect.objectContaining({ title: 'Lantern Leap', moods: ['quick-reflex'], length: 'short', category: 'runner', rights: true, rules: true, file: expect.any(File) }));
    await act(async () => finish({ outcome: 'sent', id: '4', status: 'review', reused: false }));
    expect(screen.getByTestId('submit-form').dataset.state).toBe('sent');
    expect(screen.getByTestId('submit-status').textContent).toBe(SUBMIT_COPY.sent('Lantern Leap'));
    expect((screen.getByTestId('submit-title') as HTMLInputElement).value).toBe('');
    expect(screen.queryByTestId('submit-file-name')).toBeNull();
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('says why when the server refuses or the send fails', async () => {
    for (const [result, words, state] of [
      [{ outcome: 'refused', reason: 'limit' }, 'You’ve sent three builds today. Send this one tomorrow.', 'refused'],
      [{ outcome: 'refused', reason: 'zip', problem: 'native' }, /not an HTML5 build/, 'refused'],
      [{ outcome: 'failed', why: 'offline' }, SUBMIT_COPY.failed, 'failed'],
    ] as const) {
      await open(fakeApi([], result as SendResult));
      await fill();
      fireEvent.click(screen.getByTestId('submit-send'));
      await act(async () => {});
      expect(screen.getByTestId('submit-form').dataset.state).toBe(state);
      if (typeof words === 'string') expect(screen.getByTestId('submit-status').textContent).toBe(words);
      else expect(screen.getByTestId('submit-status').textContent).toMatch(words);
      expect((screen.getByTestId('submit-title') as HTMLInputElement).value).toBe('Lantern Leap');
      document.body.innerHTML = '';
    }
  });

  it('offers our six songs for the card (2026-12-22): one or none, sent with the note', async () => {
    await open(fakeApi());
    const song = within(screen.getAllByTestId('submit-field').find((field) => field.getAttribute('data-field') === 'song')!);
    const names = song.getAllByRole('button').map((b) => b.textContent);
    expect(names).toEqual(PREVIEW_MUSIC.map((track) => track.name));
    const pressed = () => song.queryAllByRole('button', { pressed: true }).map((b) => b.textContent);
    expect(pressed(), 'none picked: we pick one').toEqual([]);
    fireEvent.click(song.getByRole('button', { name: names[1]! }));
    fireEvent.click(song.getByRole('button', { name: names[2]! }));
    expect(pressed()).toEqual([names[2]]);
    fireEvent.click(song.getByRole('button', { name: names[2]! }));
    expect(pressed(), 'tapped again: none').toEqual([]);
  });

  it('plays the picked song before sending; another song or a second tap stops it', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    await open(fakeApi());
    expect(screen.queryByTestId('submit-song-listen'), 'no song picked: nothing to hear').toBeNull();
    const song = within(screen.getAllByTestId('submit-field').find((field) => field.getAttribute('data-field') === 'song')!);
    const [first, second] = PREVIEW_MUSIC;
    fireEvent.click(song.getByRole('button', { name: first!.name }));
    const listen = () => screen.getByTestId('submit-song-listen');
    expect(listen().textContent).toBe(`Listen to ${first!.name}`);
    fireEvent.click(listen());
    expect((play.mock.contexts[0] as HTMLAudioElement).src).toMatch(new RegExp(`/${first!.file.split('/').pop()}$`));
    expect(listen().textContent).toBe('Stop');
    fireEvent.click(song.getByRole('button', { name: second!.name }));
    expect(pause).toHaveBeenCalledTimes(1);
    expect(listen().textContent).toBe(`Listen to ${second!.name}`);
    fireEvent.click(listen());
    fireEvent.click(listen());
    expect(pause).toHaveBeenCalledTimes(2);
    expect(listen().textContent).toBe(`Listen to ${second!.name}`);
  });

  it('allows three moods at most', async () => {
    await open(fakeApi());
    // Within the moods: 2026-12-22, one of the songs is named Chill too.
    const moods = within(screen.getAllByTestId('submit-field').find((field) => field.getAttribute('data-field') === 'moods')!);
    for (const name of ['Chill', 'Aim', 'Silly', 'Rhythm']) fireEvent.click(moods.getByRole('button', { name }));
    expect(screen.getAllByRole('button', { pressed: true }).map((b) => b.textContent)).toEqual(['Chill', 'Aim', 'Silly']);
    expect(screen.getByRole('button', { name: 'Rhythm' }).getAttribute('aria-disabled')).toBe('true');
  });
});

describe('the entry on the Create root (step 41)', () => {
  it('opens Submit a game (a history entry), and Back pops it', async () => {
    const api = fakeApi([item()]);
    render(<Create backLabel="Back" onBack={() => undefined} submissions={api} submitAccess="allowed" />);
    await act(async () => {});
    const entry = screen.getByTestId('create-submit');
    expect(entry.textContent).toBe(SUBMIT_COPY.entry);
    expect(entry.getAttribute('href')).toContain('submit=1');
    fireEvent.click(entry);
    await act(async () => {});
    expect(screen.getByTestId('create-home').dataset.view).toBe('submit');
    expect(window.location.search).toContain('submit=1');
    expect(screen.getAllByTestId('submission-row')).toHaveLength(1);
    // Back pops the entry this screen pushed (the phone's back works the same).
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole('button', { name: SUBMIT_COPY.back }));
    expect(back).toHaveBeenCalled();
    back.mockRestore();
  });
});
