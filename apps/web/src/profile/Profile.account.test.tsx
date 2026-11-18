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
import { CLEAR_CONFIRM, CLEAR_CONFIRM_ACCOUNT_LINE, CLEAR_HISTORY, DELETE_CONFIRM, DELETE_FAILED, DELETE_MY_DATA, PROFILE_PRIVATE, Profile, SIGN_OUT, accountLine } from './Profile';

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
  it('greets the account by its first name, or not at all; Sign out in Sign in’s place', () => {
    const signOut = vi.fn(async (): Promise<LeaveResult> => ({ ok: true, saved: true }));
    signedIn('Ana', { signOut });
    expect(screen.getByTestId('profile-private').textContent).toBe(accountLine('Ana'));
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: SIGN_OUT }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('without a name: the line says signed in and nothing else; no email anywhere', () => {
    signedIn(undefined);
    expect(screen.getByTestId('profile-private').textContent).toBe(accountLine());
    expect(screen.getByTestId('profile-private').textContent).not.toBe(PROFILE_PRIVATE);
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
