import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { teaserReportTarget, type HomeStories, type StoryCreator, type StoryRow, type StoryStatusAnswer } from '@sap/shared/teasers';
import { createReportsStore, creatorReportTarget } from '../moderation/reports';
import { shownTeasers, useTeasers } from './useTeasers';
import { teaserSeenStore, type TeaserActions } from './teaserState';
import type { TeasersSource } from './teaserSource';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const row = (id: string, until = '2026-12-11T10:00:00Z', mine = false): StoryRow => ({ id, kind: 'video', source: 'run', game: 'g', title: 'G', sticker: null, best: null, caption: null, video: 'v', poster: 'p', picture: null, face: false, at: '2026-12-10T10:00:00Z', until, mine });
const creator = (handle: string, stories: StoryRow[]): StoryCreator => ({ person: { handle, avatar: null, house: false, adult: true, verified: false, photo: null, name: null }, followed: true, rising: false, suggested: false, stories });

describe('the circles’ teasers (Part 2)', () => {
  it('leaves out a teaser past its 24 hours, one reported here, and a creator reported here', () => {
    const home: HomeStories = {
      mine: [row('m1', '2026-12-10T11:00:00Z', true), row('m2', '2026-12-11T11:00:00Z', true)],
      creators: [creator('ana', [row('a1'), row('a2', '2026-12-10T11:59:00Z'), row('a3')]), creator('ben', [row('b1')]), creator('cy', [row('c1')])],
    };
    const hidden = new Set([teaserReportTarget('a3'), creatorReportTarget('ben')]);
    const shown = shownTeasers(home, (target) => hidden.has(target), NOW);
    expect(shown.mine.map((r) => r.id)).toEqual(['m2']);
    expect(shown.creators.map((c) => [c.person.handle, c.stories.map((r) => r.id)])).toEqual([
      ['ana', ['a1']],
      ['cy', ['c1']],
    ]);
  });

  it('reads home_teasers for anyone, my_teaser_status only signed in, and "can" only when the server says so', async () => {
    // Stories: `can` with no game at all (every account with a handle may post).
    const status: StoryStatusAnswer = { can: true, adult: true, today: 0, limit: 5, opens: 0, opensLimit: 15, games: [], recent: [] };
    const source: TeasersSource = {
      home: vi.fn(async () => ({ mine: [], creators: [creator('ana', [row('a1')])] })),
      status: vi.fn(async () => status),
      post: vi.fn(),
      remove: vi.fn(),
    };
    const actions = (signedIn: boolean): TeaserActions => ({ source, account: () => (signedIn ? { handle: 'me', adult: true } : null), make: vi.fn(), view: vi.fn(), seen: teaserSeenStore(null), version: 0 });
    const reports = createReportsStore({ storage: null });
    function Probe({ actions: given }: { actions: TeaserActions | null }) {
      const view = useTeasers(given, reports, () => NOW);
      return <p data-testid="probe">{`${view.ready}|${view.can}|${view.creators.map((c) => c.person.handle).join(',')}`}</p>;
    }
    const { rerender } = render(<Probe actions={actions(false)} />);
    await act(async () => undefined);
    expect(screen.getByTestId('probe').textContent).toBe('true|false|ana');
    expect(source.status).not.toHaveBeenCalled();
    rerender(<Probe actions={actions(true)} />);
    await act(async () => undefined);
    expect(source.status).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('probe').textContent).toBe('true|true|ana');
    rerender(<Probe actions={null} />);
    expect(screen.getByTestId('probe').textContent).toBe('true|false|');
  });

  it('a later read that fails (just after a story was posted) leaves the circles there; another account’s does not', async () => {
    const status: StoryStatusAnswer = { can: true, adult: true, today: 0, limit: 5, opens: 0, opensLimit: 15, games: [], recent: [] };
    const home = vi.fn(async (): Promise<HomeStories | null> => ({ mine: [], creators: [creator('ana', [row('a1')])] }));
    const source: TeasersSource = { home, status: vi.fn(async (): Promise<StoryStatusAnswer | null> => status), post: vi.fn(), remove: vi.fn() };
    const actions = (version: number, signedIn = true): TeaserActions => ({ source, account: () => (signedIn ? { handle: 'me', adult: true } : null), make: vi.fn(), view: vi.fn(), seen: teaserSeenStore(null), version });
    const reports = createReportsStore({ storage: null });
    function Probe({ actions: given }: { actions: TeaserActions }) {
      const view = useTeasers(given, reports, () => NOW);
      return <p data-testid="kept">{`${view.can}|${view.creators.map((c) => c.person.handle).join(',')}`}</p>;
    }
    const { rerender } = render(<Probe actions={actions(0)} />);
    await act(async () => undefined);
    expect(screen.getByTestId('kept').textContent).toBe('true|ana');
    home.mockResolvedValue(null);
    vi.mocked(source.status).mockResolvedValue(null);
    rerender(<Probe actions={actions(1)} />);
    await act(async () => undefined);
    expect(home).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('kept').textContent).toBe('true|ana');
    rerender(<Probe actions={actions(1, false)} />);
    await act(async () => undefined);
    expect(screen.getByTestId('kept').textContent, 'signed out: nothing of the account stays').toBe('false|');
  });
});
