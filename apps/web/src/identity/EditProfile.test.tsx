import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SocialSource } from '../social/creators';
import { NAME_REFUSED, PHOTO_COPY, PHOTO_PROBLEMS, PROFILE_TEEN_LOCK, TEXT_PROBLEMS, typedProblem } from '../profile/EditProfileFields';
import type { MyProfile, ProfileSource } from '../profile/profileData';
import { memoryKeyValue } from '../test/supabase';
import { createAccounts } from './account';
import { CreatorIdentitySheet } from './CreatorIdentitySheet';
import { createGuestStore } from './guest';

// The Instagram-style profile (2026-12-09): the handle sheet is "Edit profile" once a handle is picked, with the photo (16
// and over), the name (16 and over) and the bio (everyone), each checked as typed; Save writes only what changed.

const PHOTO_KEY = `photos/7d1f0c4e-1111-4222-8333-944455556666/${'c'.repeat(64)}.webp`;

function signedIn(band: 'adult' | 'teen') {
  const storage = memoryKeyValue();
  const guest = createGuestStore({ storage, randomId: () => 'guest-1' });
  guest.upgrade('acct-1', { name: 'Mia', band, handle: 'mia_plays', avatar: 'star-pink' });
  return createAccounts({ client: null, session: null, guest, stores: () => ({}) as never, storage });
}

const mine = (over: Partial<MyProfile> = {}): MyProfile => ({
  handle: 'mia_plays',
  avatar: 'star-pink',
  adult: true,
  photo: PHOTO_KEY,
  displayName: 'Mia',
  bio: 'Hi',
  verified: false,
  games: [],
  gamesCount: 0,
  followerCount: 0,
  followingCount: 0,
  page: false,
  trophies: null,
  ...over,
});

function source(page: MyProfile, over: Partial<ProfileSource> = {}): ProfileSource {
  return {
    mine: vi.fn(async () => page),
    saveText: vi.fn(async (name: string | null, bio: string | null) => ({ ok: true as const, name, bio })),
    setPhoto: vi.fn(async () => ({ ok: true as const, key: PHOTO_KEY })),
    clearPhoto: vi.fn(async () => true),
    ...over,
  } as ProfileSource;
}

function social(): SocialSource {
  return { checkHandle: vi.fn(async () => null), setIdentity: vi.fn(async (handle: string, avatar: string) => ({ ok: true as const, handle, avatar })) } as unknown as SocialSource;
}

describe('the Edit profile sheet (2026-12-09)', () => {
  it('16 and over: the title, the photo row, the name and the bio with their counters; Save sends only the texts when the handle did not change', async () => {
    const profile = source(mine());
    const server = social();
    const onClose = vi.fn();
    render(<CreatorIdentitySheet accounts={signedIn('adult')} social={server} profile={profile} onClose={onClose} />);
    const sheet = screen.getByTestId('identity-sheet');
    expect(within(sheet).getByRole('heading', { level: 2 }).textContent).toBe('Edit profile');
    const name = await within(sheet).findByTestId<HTMLInputElement>('name-input');
    expect(name.value).toBe('Mia');
    expect(within(sheet).getByTestId('edit-photo')).toBeTruthy();
    expect(within(sheet).getByTestId('photo-remove')).toBeTruthy();
    expect(within(sheet).getByTestId('name-problem').textContent).toContain('3/30');
    fireEvent.change(within(sheet).getByTestId('bio-input'), { target: { value: 'I make tiny games.\nMostly cats.' } });
    expect(within(sheet).getByTestId('bio-problem').textContent).toContain('31/150');
    await act(async () => {
      fireEvent.click(within(sheet).getByTestId('identity-save'));
    });
    expect(server.setIdentity).not.toHaveBeenCalled();
    expect(profile.saveText).toHaveBeenCalledWith('Mia', 'I make tiny games.\nMostly cats.');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('the rule as the player types: a link in the bio and a too-long name block Save, in plain words', async () => {
    render(<CreatorIdentitySheet accounts={signedIn('adult')} social={social()} profile={source(mine())} onClose={() => undefined} />);
    const sheet = screen.getByTestId('identity-sheet');
    fireEvent.change(await within(sheet).findByTestId('name-input'), { target: { value: 'x'.repeat(31) } });
    expect(within(sheet).getByTestId('name-problem').textContent).toContain(typedProblem('name', 'x'.repeat(31)) ?? 'missing');
    fireEvent.change(within(sheet).getByTestId('bio-input'), { target: { value: 'see www.example.com' } });
    expect(within(sheet).getByTestId('bio-problem').textContent).toMatch(/link/);
    expect(within(sheet).getByTestId('identity-save').hasAttribute('disabled') || within(sheet).getByTestId('identity-save').getAttribute('aria-disabled') === 'true').toBe(true);
  });

  it('a refusal keeps the sheet open on the field it names; a limit says so calmly', async () => {
    const onClose = vi.fn();
    const saveText = vi.fn().mockResolvedValueOnce({ ok: false, problem: 'refused', field: 'name' }).mockResolvedValueOnce({ ok: false, problem: 'limit' });
    render(<CreatorIdentitySheet accounts={signedIn('adult')} social={social()} profile={source(mine(), { saveText })} onClose={onClose} />);
    const sheet = screen.getByTestId('identity-sheet');
    fireEvent.change(await within(sheet).findByTestId('name-input'), { target: { value: 'Mia Plays' } });
    await act(async () => {
      fireEvent.click(within(sheet).getByTestId('identity-save'));
    });
    expect(within(sheet).getByTestId('name-problem').textContent).toContain(NAME_REFUSED);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.change(within(sheet).getByTestId('name-input'), { target: { value: 'Mia P' } });
    await act(async () => {
      fireEvent.click(within(sheet).getByTestId('identity-save'));
    });
    expect(within(sheet).getByTestId('profile-text-problem').textContent).toBe(TEXT_PROBLEMS.limit);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Remove photo takes it off; a refused photo is said calmly and nothing changes', async () => {
    const profile = source(mine(), { setPhoto: vi.fn(async () => ({ ok: false as const, problem: 'refused' as const })) });
    render(<CreatorIdentitySheet accounts={signedIn('adult')} social={social()} profile={profile} onClose={() => undefined} />);
    const sheet = screen.getByTestId('identity-sheet');
    const remove = await within(sheet).findByTestId('photo-remove');
    await act(async () => {
      fireEvent.click(remove);
    });
    expect(profile.clearPhoto).toHaveBeenCalledTimes(1);
    expect(within(sheet).getByTestId('photo-status').textContent).toBe(PHOTO_COPY.removed);
    expect(within(sheet).queryByTestId('photo-remove')).toBeNull();
    // A file that is not a picture never reaches the check.
    const file = new File(['not a picture'], 'notes.txt', { type: 'text/plain' });
    await act(async () => {
      fireEvent.change(within(sheet).getByTestId('photo-file'), { target: { files: [file] } });
    });
    await waitFor(() => expect(within(sheet).getByTestId('photo-status').textContent).toBe(PHOTO_PROBLEMS['not-a-picture']));
    expect(profile.setPhoto).not.toHaveBeenCalled();
  });

  it('13 to 15: no photo and no name, the lock line, the bio; Save sends no name', async () => {
    const profile = source(mine({ adult: false, photo: null, displayName: null, followerCount: null, followingCount: null, bio: null }));
    render(<CreatorIdentitySheet accounts={signedIn('teen')} social={social()} profile={profile} onClose={() => undefined} />);
    const sheet = screen.getByTestId('identity-sheet');
    expect((await within(sheet).findByTestId('edit-teen-lock')).textContent).toBe(PROFILE_TEEN_LOCK);
    expect(within(sheet).queryByTestId('edit-photo')).toBeNull();
    expect(within(sheet).queryByTestId('name-input')).toBeNull();
    fireEvent.change(within(sheet).getByTestId('bio-input'), { target: { value: 'Puzzles!' } });
    await act(async () => {
      fireEvent.click(within(sheet).getByTestId('identity-save'));
    });
    expect(profile.saveText).toHaveBeenCalledWith(null, 'Puzzles!');
  });
});
