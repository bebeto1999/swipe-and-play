import { afterEach, describe, expect, it, vi } from 'vitest';
import { ARRIVAL_PARAM, arrivalOf, browserShareEnv, copyWithSelection, shareEventData, shareGame, shareUrl } from './share';

// Share (step 29): the Web Share API first, the clipboard behind it, a selected field last; the
// browser's abilities are passed in, so each route is tested with fakes.

const GAME = { id: 'dune-dash', title: 'Dune Dash' };
const ORIGIN = 'https://swipe.example';
const LINK = 'https://swipe.example/?g=dune-dash&s=share';
const named = (name: string) => Object.assign(new Error(name), { name });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('share (step 29): the link', () => {
  it('is the game’s deep link on the feed’s origin, marked as a share', () => {
    expect(shareUrl('dune-dash', ORIGIN)).toBe(LINK);
    expect(shareUrl('a b&c', ORIGIN)).toBe('https://swipe.example/?g=a+b%26c&s=share');
    expect(new URL(shareUrl('x')).origin).toBe(window.location.origin);
    expect(ARRIVAL_PARAM).toBe('s');
  });

  it('arrivalOf reads the mark (only a known source)', () => {
    expect(arrivalOf('?g=dune-dash&s=share')).toBe('share');
    expect(arrivalOf('?g=dune-dash')).toBeUndefined();
    expect(arrivalOf('?s=email')).toBeUndefined();
    expect(arrivalOf('')).toBeUndefined();
  });
});

describe('share (step 29): the routes', () => {
  it('Web Share: the sheet gets the title, a line and the link; nothing is copied', async () => {
    const share = vi.fn(async (_data: ShareData) => {});
    const writeText = vi.fn(async () => {});
    const result = await shareGame(GAME, { share, writeText }, ORIGIN);
    expect(result).toEqual({ outcome: 'shared', url: LINK });
    expect(share).toHaveBeenCalledWith({ title: 'Dune Dash', text: 'Play Dune Dash on Swipe And Play', url: LINK });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('a dismissed sheet is cancelled: nothing is copied behind the player’s back', async () => {
    const writeText = vi.fn(async () => {});
    const result = await shareGame(GAME, { share: () => Promise.reject(named('AbortError')), writeText }, ORIGIN);
    expect(result.outcome).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('a sheet that fails otherwise, or refuses the data (canShare), falls back to the copied link', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    expect((await shareGame(GAME, { share: () => Promise.reject(named('NotAllowedError')), writeText }, ORIGIN)).outcome).toBe('copied');
    const share = vi.fn(async () => {});
    expect((await shareGame(GAME, { share, canShare: () => false, writeText }, ORIGIN)).outcome).toBe('copied');
    expect(share).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenLastCalledWith(LINK);
  });

  it('no Web Share (a desktop or the headless browser): the link goes to the clipboard', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    expect(await shareGame(GAME, { writeText }, ORIGIN)).toEqual({ outcome: 'copied', url: LINK });
    expect(writeText).toHaveBeenCalledWith(LINK);
  });

  it('a refused clipboard falls back to the selected field; when that fails too, the link is shown', async () => {
    const copyByHand = vi.fn((_text: string) => true);
    const refused = () => Promise.reject(named('NotAllowedError'));
    expect((await shareGame(GAME, { writeText: refused, copyByHand }, ORIGIN)).outcome).toBe('copied');
    expect(copyByHand).toHaveBeenCalledWith(LINK);
    expect(await shareGame(GAME, { writeText: refused, copyByHand: () => false }, ORIGIN)).toEqual({ outcome: 'failed', url: LINK });
    expect((await shareGame(GAME, {}, ORIGIN)).outcome).toBe('failed');
  });

  it('maps the outcome to the share event: native, native cancelled, link; nothing for a failed copy', () => {
    expect(shareEventData('shared')).toEqual({ via: 'native' });
    expect(shareEventData('cancelled')).toEqual({ via: 'native', cancelled: true });
    expect(shareEventData('copied')).toEqual({ via: 'link' });
    expect(shareEventData('failed')).toBeNull();
  });
});

describe('share (step 29): the browser’s abilities', () => {
  it('reads navigator.share, canShare and the clipboard where they exist', async () => {
    const share = vi.fn(async () => {});
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...window.navigator, share, canShare: () => true, clipboard: { writeText } });
    const env = browserShareEnv({ navigator, document } as unknown as Window);
    await env.share?.({ url: LINK });
    await env.writeText?.(LINK);
    expect(share).toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith(LINK);
    expect(env.canShare?.({ url: LINK })).toBe(true);
  });

  it('jsdom has no Web Share: those stay undefined', () => {
    const env = browserShareEnv();
    expect(env.share).toBeUndefined();
    expect(typeof env.copyByHand).toBe('function');
  });

  it('copyWithSelection copies through a hidden field, removes it and gives focus back', () => {
    const button = document.createElement('button');
    document.body.append(button);
    button.focus();
    const exec = vi.fn((_command: string) => true);
    Object.defineProperty(document, 'execCommand', { value: exec, configurable: true });
    expect(copyWithSelection(LINK)).toBe(true);
    expect(exec).toHaveBeenCalledWith('copy');
    expect(document.querySelector('textarea')).toBeNull();
    expect(document.activeElement).toBe(button);
    exec.mockImplementation(() => {
      throw new Error('denied');
    });
    expect(copyWithSelection(LINK)).toBe(false);
    button.remove();
    delete (document as unknown as { execCommand?: unknown }).execCommand;
  });
});
