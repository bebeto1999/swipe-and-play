import { act, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import type { StudioCatalog } from '../catalog/studioGames';
import { createReportsStore } from '../moderation/reports';
import { testTracker } from '../test/events';
import { createSettingsStore } from './prefs';
import { Settings, unhiddenNote } from './Settings';

// The merge with mMiner (2026-12-08): a published Studio game hidden here that the loaded catalog does not carry (older than
// the newest) still lists under Hidden games with its title (and Unhide): Settings fetches it by id; without Supabase it stays out.

const OLD = 'u-0000000000ee';
const CATALOG: CatalogEntry[] = [{ id: 'pop-parade', source: 'submitted', template: 'html5', title: 'Pop Parade', creator: 'Swipe And Play', tags: [], length: 'short', url: '/catalog/pop-parade.json', build: '/builds/pop-parade/' }];
const old: CatalogEntry = { id: OLD, source: 'submitted', template: 'html5', category: 'timing', title: 'Old But Gold', creator: 'mia_plays', creatorHandle: 'mia_plays', tags: [], length: 'short', url: `http://games.test/u/${OLD}/`, build: `/u/${OLD}/`, added: '2026-11-01', studio: true };

function mount(studio: StudioCatalog | null) {
  const reports = createReportsStore({ storage: null, owner: () => 'guest-under-test' });
  reports.report('pop-parade', 'broken');
  reports.report(OLD, 'broken');
  render(<Settings backLabel="Back to your profile" onBack={vi.fn()} onClear={vi.fn()} games={CATALOG} studio={studio} settings={createSettingsStore({ storage: null })} reports={reports} events={testTracker()} systemReducedMotion={false} />);
  return { reports, shown: () => screen.queryAllByTestId('hidden-game').map((row) => row.getAttribute('data-game')) };
}

describe('Settings with Studio games', () => {
  it('lists a hidden Studio game the catalog does not carry, fetched by id, with its title and Unhide', async () => {
    const byIds = vi.fn(async (ids: readonly string[]) => (ids.includes(OLD) ? [old] : []));
    const { reports, shown } = mount({ newest: vi.fn(async () => []), byIds });
    await waitFor(() => expect(shown()).toContain(OLD));
    expect(byIds).toHaveBeenCalledWith([OLD]);
    expect(shown()).toHaveLength(2);
    const row = screen.getAllByTestId('hidden-game').find((r) => r.getAttribute('data-game') === OLD) as HTMLElement;
    act(() => within(row).getByRole('button', { name: 'Unhide Old But Gold' }).click());
    expect(shown()).toEqual(['pop-parade']);
    expect(screen.getByTestId('settings-note').textContent).toBe(unhiddenNote('Old But Gold'));
    expect(reports.hidden().map(({ game }) => game)).toEqual(['pop-parade']);
  });

  it('without Supabase the hidden Studio game waits out (the catalog’s own games only)', async () => {
    const { shown } = mount(null);
    await waitFor(() => expect(shown()).toEqual(['pop-parade']));
    expect(screen.queryByText('Old But Gold')).toBeNull();
  });
});
