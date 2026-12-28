import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogIndex } from '../catalog/catalog';
import { HostDemo } from './HostDemo';

const INDEX: CatalogIndex = {
  games: [{ id: 'dune-dash', source: 'submitted', template: 'html5', title: 'Dune Dash', creator: 'Studio SAP', tags: ['runner', 'desert'], length: 'short', url: '/catalog/dune-dash.json', build: '/builds/dune-dash/' }],
};

function stubCatalog(index: CatalogIndex = INDEX) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    expect(String(input)).toBe(new URL('/catalog/index.json', window.location.href).toString());
    return new Response(JSON.stringify(index), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('HostDemo', () => {
  it('finds the catalog game and hosts it in preview, Play switching the mode to play', async () => {
    stubCatalog();
    render(<HostDemo search="?host=dune-dash" />);
    expect(await screen.findByRole('heading', { level: 2, name: 'Dune Dash' })).toBeDefined();
    const iframe = screen.getByTitle('Dune Dash') as HTMLIFrameElement;
    expect(new URL(iframe.src).pathname).toBe('/builds/dune-dash/');
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts');
    const play = screen.getByRole('button', { name: 'Play' });
    expect(play.hasAttribute('disabled')).toBe(true);
    expect(screen.getByTestId('host-state').textContent).toBe('Loading');

    const win = iframe.contentWindow;
    if (!win) throw new Error('no window');
    const posted: unknown[] = [];
    vi.spyOn(win, 'postMessage').mockImplementation(((m: unknown) => void posted.push(m)) as typeof win.postMessage);
    // Every game frame is sandboxed with `allow-scripts` alone: it posts with the opaque origin.
    const fromGame = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
    // The frame shows a moment before its listener is there (a busy computer): a real game loads far longer than that.
    await act(async () => void (await Promise.resolve()));
    fromGame({ type: 'sap:ready', needsVerticalInput: false });
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    expect(screen.getByTestId('host-state').textContent).toBe('Playing');
    expect(play.hasAttribute('disabled')).toBe(false);

    act(() => play.click());
    expect(posted.at(-1)).toEqual({ type: 'sap:mode', mode: 'play' });
    fromGame({ type: 'sap:score', score: 21 });
    expect(screen.getByTestId('score').textContent).toBe('21');
    fromGame({ type: 'sap:over', score: 21, seconds: 6.5 });
    expect(screen.getByTestId('over').textContent).toContain('21 points in 6.5 s');
    expect(screen.getByTestId('host-state').textContent).toBe('Game over');

    act(() => screen.getByRole('button', { name: 'Play again' }).click());
    expect(posted.at(-1)).toEqual({ type: 'sap:restart' });

    act(() => screen.getByRole('button', { name: 'Close' }).click());
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
    expect(screen.getByText(/the iframe is gone/i)).toBeDefined();
  });

  it('says so when the id is not in the catalog', async () => {
    stubCatalog();
    render(<HostDemo search="?host=nope" />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('nope'));
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('hosts a custom build on the game origin without reading the catalog', () => {
    const fetchMock = stubCatalog();
    render(<HostDemo search="?host=custom&build=/builds/pop-parade/" />);
    const iframe = screen.getByTitle('Custom game') as HTMLIFrameElement;
    expect(new URL(iframe.src).pathname).toBe('/builds/pop-parade/');
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('frames no custom build off the game origin', () => {
    stubCatalog();
    render(<HostDemo search="?host=custom&build=https://evil.test/x/" />);
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('could not load');
  });
});
