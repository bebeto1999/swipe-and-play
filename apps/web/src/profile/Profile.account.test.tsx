import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { createAccounts, type Accounts, type LeaveResult } from '../identity/account';
import { createGuestStore } from '../identity/guest';
import { createReportsStore } from '../moderation/reports';
import { BACK_TO_FEED } from '../saved/Saved';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { testTracker } from '../test/events';
import { createHistoryStore } from './history';
import { CLEAR_CONFIRM, CLEAR_CONFIRM_ACCOUNT_LINE, CLEAR_HISTORY, DELETE_CONFIRM, DELETE_FAILED, DELETE_MY_DATA, EDIT_HANDLE, NO_HANDLE_LINE, PICK_HANDLE, PROFILE_PRIVATE, Profile, SIGN_OUT, accountLine } from './Profile';
import { CreatorContext } from '../social/CreatorLine';
import { createFollowsStore } from '../social/follows';

// Step 24: the profile of a signed-in account: its first name (or nothing; never the email), Sign
// out, and Delete my data behind a confirmation.

const CATALOG: CatalogEntry[] = [{ id: 'game-1', template: 'tap-timing', title: 'Game 1', creator: 'Maker', tags: [], length: 'short', url: '/catalog/game-1.json' }];

function signedIn(name: string | undefined, overrides: Partial<Accounts> = {}) {
  const guest = createGuestStore({ storage: null, randomId: () => 'guest-1' });
  guest.upgrade('acct-1', name ? { name } : {});
  const owner = () => guest.who();
  const stores = { reactions: createReactionsStore({ storage: null, owner }), history: createHistoryStore({ storage: null, owner }), challenges: createChallengesStore({ storage: null, owner }), reports: createReportsStore({ storage: null, owner }) };
  const real = createAccounts({ client: null, session: null, guest, stores: () => stores, notes: null });
  const accounts: Accounts = { ...real, ...overrides };
  stores.history.started('game-1');
  stores.history.ended('game-1', { seconds: 30, score: 9, held: true });
  render(<Profile games={CATALOG} backLabel={BACK_TO_FEED} onBack={() => {}} onSignIn={() => {}} history={stores.history} reactions={stores.reactions} challenges={stores.challenges} reports={stores.reports} events={testTracker()} accounts={accounts} />);
  return { accounts, stores };
}

describe('Profile, signed in (step 24)', () => {
  it('greets the account by its first name, or not at all, in the foot by Sign out (not in the head); Sign out in Sign in’s place', () => {
    const signOut = vi.fn(async (): Promise<LeaveResult> => ({ ok: true, saved: true }));
    signedIn('Ana', { signOut });
    const line = screen.getByTestId('profile-account-line');
    expect(line.textContent).toBe(accountLine('Ana'));
    expect(line.closest('.profile__foot')).not.toBeNull();
    expect(line.parentElement?.querySelector('[data-testid="sign-out"]')).not.toBeNull();
    expect(screen.queryByTestId('profile-private')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: SIGN_OUT }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('without a name: the line says signed in and nothing else; no email anywhere', () => {
    signedIn(undefined);
    expect(screen.getByTestId('profile-account-line').textContent).toBe(accountLine());
    expect(document.body.textContent).not.toContain(PROFILE_PRIVATE);
    expect(document.body.textContent).not.toMatch(/@/);
  });

  it('Clear my history says it reaches every device of the account', () => {
    signedIn('Ana');
    fireEvent.click(screen.getByRole('button', { name: CLEAR_HISTORY }));
    const confirm = screen.getByTestId('profile-confirm');
    expect(within(confirm).getByText(CLEAR_CONFIRM_ACCOUNT_LINE)).toBeDefined();
    expect(within(confirm).queryByText(CLEAR_CONFIRM.line)).toBeNull();
  });

  it('Delete my data asks first (Keep it focused), then deletes; a failure says so and keeps the question open', async () => {
    let ok = false;
    const deleteMyData = vi.fn(async (): Promise<LeaveResult> => (ok ? { ok: true } : { ok: false, message: 'Failed to fetch' }));
    signedIn('Ana', { deleteMyData });
    const ask = screen.getByTestId('delete-my-data');
    expect(ask.textContent).toBe(DELETE_MY_DATA);
    fireEvent.click(ask);
    const confirm = screen.getByTestId('delete-confirm');
    expect(within(confirm).getByRole('heading', { level: 3 }).textContent).toBe(DELETE_CONFIRM.title);
    expect(document.activeElement).toBe(within(confirm).getByRole('button', { name: DELETE_CONFIRM.no }));
    await act(async () => void fireEvent.click(screen.getByTestId('delete-yes')));
    expect(deleteMyData).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('delete-problem').textContent).toBe(DELETE_FAILED);
    ok = true;
    await act(async () => void fireEvent.click(screen.getByTestId('delete-yes')));
    expect(deleteMyData).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('delete-problem')).toBeNull();
    // Keep it closes the question and gives focus back to the pill that asked.
    fireEvent.click(within(screen.getByTestId('delete-confirm')).getByRole('button', { name: DELETE_CONFIRM.no }));
    await act(async () => void (await new Promise((resolve) => requestAnimationFrame(resolve))));
    expect(document.activeElement).toBe(screen.getByTestId('delete-my-data'));
  });
});

describe('Profile, signed in: the creator identity (v1.1 step 3)', () => {
  it('an account without a handle is offered one; with one, its avatar, @handle, Edit and its creator page', () => {
    const guest = createGuestStore({ storage: null, randomId: () => 'guest-1' });
    guest.upgrade('acct-1', { name: 'Mia' });
    const accounts = createAccounts({ client: null, session: null, guest, stores: () => ({}) as never, notes: null });
    const onIdentity = vi.fn();
    const open = vi.fn();
    const owner = () => guest.who();
    render(
      <CreatorContext.Provider value={{ follows: createFollowsStore({ storage: null, owner }), account: {}, open, signIn: () => {} }}>
        <Profile games={CATALOG} onIdentity={onIdentity} history={createHistoryStore({ storage: null, owner })} reactions={createReactionsStore({ storage: null, owner })} challenges={createChallengesStore({ storage: null, owner })} reports={createReportsStore({ storage: null, owner })} events={testTracker()} accounts={accounts} />
      </CreatorContext.Provider>,
    );
    const row = screen.getByTestId('profile-identity');
    expect(row.textContent).toContain(NO_HANDLE_LINE);
    fireEvent.click(within(row).getByRole('button', { name: PICK_HANDLE }));
    expect(onIdentity).toHaveBeenCalledTimes(1);
    expect(within(row).queryByTestId('own-creator-page')).toBeNull();
    act(() => accounts.setCreatorIdentity('mia_plays', 'star-pink'));
    expect(row.textContent).toContain('@mia_plays');
    expect(row.querySelector('[data-avatar="star-pink"]')).not.toBeNull();
    expect(within(row).getByTestId('identity-open').textContent).toContain(EDIT_HANDLE);
    fireEvent.click(within(row).getByTestId('own-creator-page'));
    expect(open).toHaveBeenCalledWith('mia_plays');
  });

  it('a guest has no handle and no identity row', () => {
    const owner = () => 'guest-1';
    render(<Profile games={CATALOG} onIdentity={() => {}} history={createHistoryStore({ storage: null, owner })} reactions={createReactionsStore({ storage: null, owner })} challenges={createChallengesStore({ storage: null, owner })} reports={createReportsStore({ storage: null, owner })} events={testTracker()} accounts={createAccounts({ client: null, session: null, guest: createGuestStore({ storage: null, randomId: () => 'guest-1' }), stores: () => ({}) as never, notes: null })} />);
    expect(screen.queryByTestId('profile-identity')).toBeNull();
  });
});
