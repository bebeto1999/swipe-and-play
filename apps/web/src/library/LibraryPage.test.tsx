import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIBRARY_JSON_URL, LibraryPage, gallerySummary, loadGalleryLibrary, sizeLabel, type GalleryLibrary } from './LibraryPage';

// The library as `npm run library` wrote it (apps/web/public/library): the gallery must show all of it.
const ON_DISK = JSON.parse(readFileSync(join(__dirname, '..', '..', 'public', 'library', 'library.json'), 'utf8')) as GalleryLibrary;

const SMALL: GalleryLibrary = {
  license: { holder: 'Swipe And Play', terms: 'Original work of the Swipe And Play project.' },
  looks: [
    { id: 'neon', kind: 'image', label: 'Neon' },
    { id: 'chip', kind: 'sound', label: 'Chiptune' },
  ],
  templates: {
    'tap-timing': {
      hero: [{ id: 'tap-timing/hero/neon', template: 'tap-timing', slot: 'hero', kind: 'image', look: 'neon', tags: ['neon'], url: '/library/tap-timing/hero/neon.svg', width: 256, height: 256, bytes: 1300 }],
      hit: [{ id: 'tap-timing/hit/chip', template: 'tap-timing', slot: 'hit', kind: 'sound', look: 'chip', tags: ['chiptune'], url: '/library/tap-timing/hit/chip.wav', seconds: 0.11, bytes: 1804 }],
    },
  },
};

afterEach(() => vi.restoreAllMocks());

describe('the library gallery (step 19, dev builds)', () => {
  it('shows every entry of the library on disk, template by template and slot by slot', async () => {
    render(<LibraryPage load={async () => ON_DISK} />);
    const entries = await screen.findAllByTestId('library-entry');
    const summary = gallerySummary(ON_DISK);
    expect(entries).toHaveLength(summary.entries);
    expect(summary.entries).toBeGreaterThanOrEqual(100);
    expect(screen.getAllByTestId('library-template').map((s) => s.dataset.template)).toEqual(['tap-timing', 'runner', 'flick', 'quiz', 'story']);
    expect(screen.getAllByTestId('library-play')).toHaveLength(summary.sounds);
    expect(screen.getAllByRole('img')).toHaveLength(summary.images);
    expect(screen.getByTestId('library-summary').textContent).toContain(`${summary.entries} entries`);
    for (const entry of entries) expect(entry.querySelector('img, button'), entry.dataset.look).not.toBeNull();
  });

  it('draws a picture at its own size and plays a sound on its button', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    render(<LibraryPage load={async () => SMALL} />);
    const hero = await screen.findByRole('img', { name: 'Neon hero' });
    expect(hero.getAttribute('src')).toBe('/library/tap-timing/hero/neon.svg');
    expect(hero.getAttribute('width')).toBe('256');
    const slot = screen.getAllByTestId('library-slot').find((s) => s.dataset.assetSlot === 'hit')!;
    expect(within(slot).getByText(/1\.8 KB, 0\.11 s/)).toBeDefined();
    const button = within(slot).getByRole('button', { name: 'Play Chiptune' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    await act(async () => button.click());
    expect(play).toHaveBeenCalledTimes(1);
    expect((play.mock.contexts[0] as HTMLAudioElement).src).toContain('/library/tap-timing/hit/chip.wav');
    expect(button.getAttribute('aria-pressed')).toBe('true');
  });

  it('says so when the library cannot be read', async () => {
    render(<LibraryPage load={async () => Promise.reject(new Error('library.json: HTTP 404'))} />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/HTTP 404.*npm run library/);
  });

  it('loads the manifest from the library path and refuses something that is not one', async () => {
    const fetchImpl = vi.fn(async (_url: string) => new Response(JSON.stringify(SMALL), { status: 200 }));
    expect(await loadGalleryLibrary(fetchImpl as unknown as typeof fetch)).toEqual(SMALL);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(LIBRARY_JSON_URL);
    const notOne = vi.fn(async () => new Response('{}', { status: 200 }));
    await expect(loadGalleryLibrary(notOne as unknown as typeof fetch)).rejects.toThrow(/no templates/);
    expect(sizeLabel(900)).toBe('900 B');
    expect(sizeLabel(12_700)).toBe('12.4 KB');
  });
});
