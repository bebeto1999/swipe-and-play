import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { RecordPage } from './RecordPage';

// The clip recorder's host page (step 22) in jsdom: the game side is played by dispatching
// MessageEvents whose `source` is the iframe's window and whose origin is the opaque `'null'` (the GameHost.test pattern).

const GAMES: CatalogEntry[] = [
  { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: ['silly'], length: 'short', url: '/catalog/dune-dash.json', build: '/builds/dune-dash/' },
  { id: 'pop-parade', source: 'submitted', template: 'html5', title: 'Pop Parade', creator: 'Kite Lab', tags: ['silly'], length: 'short', url: '/catalog/pop-parade.json', build: '/builds/pop-parade/' },
];

function mount(id: string) {
  const utils = render(<RecordPage id={id} games={GAMES} />);
  const iframe = document.querySelector('iframe');
  const win = iframe?.contentWindow ?? null;
  const posted: unknown[] = [];
  if (win) vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message)) as typeof win.postMessage);
  const fromGame = (data: unknown, origin = 'null') =>
    act(() => {
      if (!win) throw new Error('no frame');
      window.dispatchEvent(new MessageEvent('message', { data, origin, source: win }));
    });
  return { ...utils, iframe, posted, fromGame };
}

afterEach(() => {
  vi.restoreAllMocks();
  delete window.__sapRecord;
});

describe('RecordPage (step 22)', () => {
  it('frames an entry without a source as the feed does (its build, scripts alone), full-bleed and alone, held until the recorder says go', () => {
    const { iframe, posted, fromGame } = mount('dune-dash');
    expect(screen.getByTestId('record').getAttribute('data-game')).toBe('dune-dash');
    expect(iframe?.getAttribute('sandbox')).toBe('allow-scripts');
    expect(iframe?.getAttribute('src')).toContain('/builds/dune-dash/');
    expect(document.querySelectorAll('button, a, h1, h2, img, video'), 'nothing but the game on screen').toHaveLength(0);
    const log = window.__sapRecord!;
    expect(log).toMatchObject({ id: 'dune-dash', state: 'loading', source: 'engine', title: 'Dune Dash', events: [] });
    fromGame({ type: 'sap:ready', needsVerticalInput: false });
    expect(log.state).toBe('ready');
    expect(posted, 'held: told nothing').toEqual([]);

    act(() => log.go());
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    fromGame({ type: 'sap:event', name: 'first-frame', data: { mode: 'preview' } });
    fromGame({ type: 'sap:event', name: 'intro', data: { mode: 'preview', seconds: 2.6 } });
    expect(log.events.map((e) => [e.name, e.data])).toEqual([
      ['first-frame', { mode: 'preview' }],
      ['intro', { mode: 'preview', seconds: 2.6 }],
    ]);
    expect(log.events.every((e) => typeof e.at === 'number')).toBe(true);
  });

  it('frames a third-party build with the stricter sandbox and the opaque bridge', () => {
    const { iframe, posted, fromGame } = mount('pop-parade');
    expect(iframe?.getAttribute('sandbox')).toBe('allow-scripts');
    expect(iframe?.getAttribute('src')).toContain('/builds/pop-parade/');
    fromGame({ type: 'sap:ready', needsVerticalInput: false }, 'null');
    expect(window.__sapRecord?.state).toBe('ready');
    act(() => window.__sapRecord!.go());
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    expect(window.__sapRecord?.source).toBe('submitted');
  });

  it('says so when the catalog has no such game, and frames nothing', () => {
    mount('nope');
    expect(window.__sapRecord?.state).toBe('missing');
    expect(document.querySelector('iframe')).toBeNull();
  });
});
