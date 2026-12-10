import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { createAccounts } from '../identity/account';
import { createGuestStore } from '../identity/guest';
import { createReportsStore } from '../moderation/reports';
import { createChallengesStore } from '../social/challenges';
import type { SocialSource } from '../social/creators';
import { createReactionsStore } from '../social/reactions';
import type { ShareEnv } from '../social/share';
import { testTracker } from '../test/events';
import { createHistoryStore } from './history';
import { PROFILE_GRID_EMPTY, PROFILE_TEEN_LINE, Profile, SHARE_PROFILE } from './Profile';
import type { MyProfile, ProfileSource } from './profileData';

// The Instagram-style profile (the owner's requests of 2026-12-09): the server's page for a signed-in player (photo, name,
// badge and counts 16 and over; the bio for everyone), the trophies, the grid's tabs Games / Liked / Saved, Share profile.

const PHOTO_KEY = `photos/7d1f0c4e-1111-4222-8333-944455556666/${'b'.repeat(64)}.webp`;
const game = (id: string, title: string, creatorHandle?: string): CatalogEntry => ({ id, template: 'tap-timing', title, creator: creatorHandle ?? 'Maker', ...(creatorHandle ? { creatorHandle } : {}), tags: [], length: 'short', url: `/catalog/${id}.json` });
const CATALOG: CatalogEntry[] = [game('mia-run', 'Mia Run', 'mia_plays'), game('mia-hop', 'Mia Hop', 'mia_plays'), game('other', 'Other Game')];

const page = (over: Partial<MyProfile> = {}): MyProfile => ({
  handle: 'mia_plays',
  avatar: 'star-pink',
  adult: true,
  photo: PHOTO_KEY,
  displayName: 'Mia',
  bio: 'I make tiny games.',
  verified: true,
  games: [
    { id: 'mia-run', title: 'Mia Run' },
    { id: 'mia-hop', title: 'Mia Hop' },
  ],
  gamesCount: 2,
  followerCount: 1200,
  followingCount: 0,
  page: true,
  trophies: { handle: 'mia_plays', crowns: 2, bests: 1, podiums: 3, streak: 5 },
  ...over,
});

function source(mine: MyProfile | null): ProfileSource {
  return { mine: vi.fn(async () => mine), saveText: vi.fn(), setPhoto: vi.fn(), clearPhoto: vi.fn() } as unknown as ProfileSource;
}

function social(plays: Record<string, number>): SocialSource {
  return { counts: vi.fn(async (ids: readonly string[]) => new Map(ids.map((id) => [id, { plays: plays[id] ?? 0, likes: 0, saves: 0, shares: 0 }]))) } as unknown as SocialSource;
}

function mount(options: { band?: 'adult' | 'teen'; profile: ProfileSource | null; social?: SocialSource | null; share?: ShareEnv; signedIn?: boolean }) {
  const guest = createGuestStore({ storage: null, randomId: () => 'guest-1' });
  if (options.signedIn !== false) guest.upgrade('acct-1', { name: 'Mia', band: options.band ?? 'adult', handle: 'mia_plays', avatar: 'star-pink' });
  const owner = () => guest.who();
  const reactions = createReactionsStore({ storage: null, owner });
  reactions.set('like', 'other', true);
  const accounts = createAccounts({ client: null, session: null, guest, stores: () => ({}) as never, notes: null });
  render(
    <Profile
      games={CATALOG}
      profile={options.profile}
      social={options.social ?? null}
      share={options.share}
      onIdentity={() => {}}
      history={createHistoryStore({ storage: null, owner })}
      reactions={reactions}
      challenges={createChallengesStore({ storage: null, owner })}
      reports={createReportsStore({ storage: null, owner })}
      events={testTracker()}
      accounts={accounts}
    />,
  );
  return screen.getByTestId('profile');
}

describe('the Instagram-style profile (2026-12-09)', () => {
  it('16 and over: the handle as the head, the photo, Games · Followers · Following, the name with the badge and Creator, the bio, the trophies', async () => {
    const profile = mount({ profile: source(page()), social: social({ 'mia-run': 1520 }) });
    expect(within(profile).getByRole('heading', { level: 2 }).textContent).toBe('mia_plays');
    await within(profile).findByTestId('profile-name');
    expect(profile.querySelector('[data-face="photo"]')?.getAttribute('src')).toContain(PHOTO_KEY);
    const stats = within(profile).getByTestId('profile-stats');
    expect(stats.getAttribute('data-kind')).toBe('page');
    expect([...stats.querySelectorAll('.profile__stat')].map((stat) => [stat.getAttribute('data-stat'), stat.querySelector('dd')?.textContent])).toEqual([
      ['games', '2'],
      ['followers', '1.2K'],
      ['following', '0'],
    ]);
    const name = within(profile).getByTestId('profile-name');
    expect(name.textContent).toContain('Mia');
    expect(name.textContent).toContain('Creator');
    expect(within(name).getByTestId('verified')).toBeTruthy();
    expect(within(profile).getByTestId('profile-bio').textContent).toBe('I make tiny games.');
    const trophies = within(profile).getByTestId('profile-trophies');
    expect([...trophies.querySelectorAll('[data-trophy]')].map((item) => [item.getAttribute('data-trophy'), item.querySelector('dd')?.textContent])).toEqual([
      ['crowns', '2'],
      ['bests', '1'],
      ['podiums', '3'],
      ['streak', '5'],
    ]);
    expect(within(profile).getByTestId('identity-open').textContent).toBe('Edit profile');
    expect(within(profile).getByTestId('profile-share').textContent).toBe(SHARE_PROFILE);
  });

  it('the grid’s tabs: Games are their published games with their plays, Liked and Saved the device’s; arrows move along the tabs', async () => {
    const profile = mount({ profile: source(page()), social: social({ 'mia-run': 1520 }) });
    await within(profile).findByTestId('profile-name');
    const tabs = within(profile).getByRole('tablist', { name: 'Your games' });
    const grid = () => within(profile).getByTestId('profile-grid');
    expect(within(grid()).getAllByTestId('profile-tile').map((tile) => tile.closest('li')?.dataset.game)).toEqual(['mia-run', 'mia-hop']);
    await waitFor(() => expect(within(grid()).getAllByTestId('tile-plays').map((plays) => plays.textContent)).toEqual(['1.5K plays']));
    fireEvent.keyDown(within(tabs).getByRole('tab', { name: 'Games' }), { key: 'ArrowRight' });
    expect(within(tabs).getByRole('tab', { name: 'Liked' }).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(within(tabs).getByRole('tab', { name: 'Liked' }));
    expect(within(grid()).getAllByTestId('profile-tile').map((tile) => tile.closest('li')?.dataset.game)).toEqual(['other']);
    expect(within(grid()).queryByTestId('tile-plays'), 'plays only on their own games').toBeNull();
    fireEvent.click(within(tabs).getByRole('tab', { name: 'Saved' }));
    expect(within(profile).getByTestId('profile-panel-empty').textContent).toBe(PROFILE_GRID_EMPTY.saved);
  });

  it('Share profile hands on the page’s link (copied here, with the note)', async () => {
    const writeText = vi.fn(async () => undefined);
    const profile = mount({ profile: source(page()), share: { writeText } });
    await within(profile).findByTestId('profile-name');
    await act(async () => {
      fireEvent.click(within(profile).getByTestId('profile-share'));
    });
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/?creator=mia_plays`);
    expect(screen.getByTestId('profile-note').textContent).toBe('Link copied');
  });

  it('13 to 15: the drawn avatar, this device’s numbers, no name and no badge, the bio, the trophies without the streak, the lock line', async () => {
    const teen = page({ adult: false, photo: null, displayName: null, verified: false, followerCount: null, followingCount: null, bio: 'Puzzles!', trophies: { handle: 'mia_plays', crowns: 0, bests: 1, podiums: 0, streak: null } });
    const profile = mount({ band: 'teen', profile: source(teen), social: social({ 'mia-run': 99 }) });
    await within(profile).findByTestId('profile-bio');
    expect(profile.querySelector('[data-face="photo"]')).toBeNull();
    expect(profile.querySelector('[data-avatar="star-pink"]')).not.toBeNull();
    expect(within(profile).queryByTestId('profile-name')).toBeNull();
    expect(within(profile).queryByTestId('verified')).toBeNull();
    expect(within(profile).queryByTestId('profile-stats'), 'no history on this device yet: no numbers').toBeNull();
    expect(within(profile).getByTestId('profile-teen-line').textContent).toContain(PROFILE_TEEN_LINE);
    expect(within(profile).getByTestId('profile-trophies').querySelector('[data-trophy="streak"]')).toBeNull();
    expect(within(profile).queryByTestId('tile-plays'), 'never a teen’s plays').toBeNull();
  });

  it('a handle and no game (a best’s holder): Share profile all the same, no Creator tag, the calm Games line; a held page offers no Share; the head is name, badge and bio, "Signed in as" in the foot', async () => {
    const profile = mount({ profile: source(page({ games: [], gamesCount: 0, bio: null, verified: false })) });
    await within(profile).findByTestId('profile-name');
    expect(within(profile).getByTestId('profile-share').textContent).toBe(SHARE_PROFILE);
    expect(profile.querySelector('.profile__tag')).toBeNull();
    expect(within(profile).getByTestId('profile-panel-empty').textContent).toBe(PROFILE_GRID_EMPTY.games);
    expect(within(profile).queryByTestId('profile-private')).toBeNull();
    expect(within(profile).getByTestId('profile-account-line').closest('.profile__foot')).not.toBeNull();
    cleanup();
    const held = mount({ profile: source(page({ games: [], gamesCount: 0, page: false })) });
    await within(held).findByTestId('profile-name');
    expect(within(held).queryByTestId('profile-share')).toBeNull();
  });

  it('a guest asks nothing of the server; without the server’s page the profile is the device’s', async () => {
    const mine = source(page());
    const profile = mount({ signedIn: false, profile: mine });
    expect(mine.mine).not.toHaveBeenCalled();
    expect(within(profile).getByRole('heading', { level: 2 }).textContent).toBe('Your profile');
    expect(within(profile).queryByTestId('profile-share')).toBeNull();
    expect(within(profile).getByTestId('profile-panel-empty').textContent).toBe(PROFILE_GRID_EMPTY.games);
  });
});
