import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { InstallOffer } from './InstallOffer';
import { INSTALL_BUTTON, INSTALL_IOS_LINE, INSTALL_IOS_OK, INSTALL_LATER, INSTALL_LATER_KEY, INSTALL_LINE } from './install';

function memory() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
}

/** Plays `n` games: each starts (playing) and ends (back to the feed). */
function playGames(rerender: (ui: React.ReactElement) => void, ui: (playing: boolean) => React.ReactElement, n: number) {
  for (let i = 0; i < n; i++) {
    rerender(ui(true));
    rerender(ui(false));
  }
}

describe('the install offer (2026-12-09)', () => {
  it('comes after the second game, between games, and goes while a game plays', () => {
    const storage = memory();
    const ui = (playing: boolean) => <InstallOffer playing={playing} blocked={false} chance="prompt" storage={storage} install={vi.fn(async () => true)} />;
    const { rerender } = render(ui(false));
    expect(screen.queryByTestId('install-offer')).toBeNull();
    playGames(rerender, ui, 1);
    expect(screen.queryByTestId('install-offer'), 'one game is not enough').toBeNull();
    playGames(rerender, ui, 1);
    const offer = screen.getByRole('region', { name: 'Install Swipe And Play' });
    expect(offer.textContent).toContain(INSTALL_LINE);
    rerender(ui(true));
    expect(screen.queryByTestId('install-offer'), 'never during play').toBeNull();
    rerender(ui(false));
    expect(screen.getByTestId('install-offer')).toBeTruthy();
  });

  it('Install opens the browser’s prompt and the offer goes', async () => {
    const install = vi.fn(async () => true);
    const ui = (playing: boolean) => <InstallOffer playing={playing} blocked={false} chance="prompt" storage={memory()} install={install} afterGames={0} />;
    render(ui(false));
    fireEvent.click(screen.getByRole('button', { name: INSTALL_BUTTON }));
    expect(install).toHaveBeenCalledOnce();
    expect(screen.queryByTestId('install-offer')).toBeNull();
  });

  it('Not now puts it away on the device', () => {
    const storage = memory();
    const { unmount } = render(<InstallOffer playing={false} blocked={false} chance="prompt" storage={storage} afterGames={0} />);
    fireEvent.click(screen.getByRole('button', { name: INSTALL_LATER }));
    expect(screen.queryByTestId('install-offer')).toBeNull();
    expect(storage.getItem(INSTALL_LATER_KEY)).not.toBeNull();
    unmount();
    render(<InstallOffer playing={false} blocked={false} chance="prompt" storage={storage} afterGames={0} />);
    expect(screen.queryByTestId('install-offer'), 'not on the next page load either').toBeNull();
  });

  it('on an iPhone it says the two taps, with Got it', () => {
    render(<InstallOffer playing={false} blocked={false} chance="ios" storage={memory()} afterGames={0} />);
    expect(screen.getByTestId('install-offer').textContent).toContain(INSTALL_IOS_LINE);
    expect(screen.queryByRole('button', { name: INSTALL_BUTTON })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: INSTALL_IOS_OK }));
    expect(screen.queryByTestId('install-offer')).toBeNull();
  });

  it('never with nothing to offer, on the welcome or under a sheet', () => {
    const { rerender } = render(<InstallOffer playing={false} blocked={false} chance={null} storage={memory()} afterGames={0} />);
    expect(screen.queryByTestId('install-offer')).toBeNull();
    rerender(<InstallOffer playing={false} blocked chance="prompt" storage={memory()} afterGames={0} />);
    expect(screen.queryByTestId('install-offer')).toBeNull();
  });
});
