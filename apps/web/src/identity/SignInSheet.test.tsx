import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createReportsStore } from '../moderation/reports';
import { createHistoryStore } from '../profile/history';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { createAccounts, type Accounts, type StartResult } from './account';
import { AGE_GATE_KEY } from './age';
import { createGuestStore } from './guest';
import { browserIntent } from '../shell/install';
import { COPY_THE_LINK, IN_APP_COPIED, IN_APP_LINE, AGE_QUESTION, CONTINUE_WITH_GOOGLE, KEEP_PLAYING, OPENING_GOOGLE, PICK_AGE_FIRST, SIGN_IN_BACK, SIGN_IN_FAILED, SIGN_IN_GIVES, SIGN_IN_TITLE, SIGN_IN_UNAVAILABLE, SignInSheet, UNDER_13_LINE } from './SignInSheet';

/** Accounts without Supabase (the e2e's and the lint's), with `start` replaceable. */
function accountsWith(start?: (bracket: string) => Promise<StartResult>, available = false): Accounts {
  const guest = createGuestStore({ storage: null });
  const stores = { reactions: createReactionsStore({ storage: null }), history: createHistoryStore({ storage: null }), challenges: createChallengesStore({ storage: null }), reports: createReportsStore({ storage: null }) };
  const real = createAccounts({ client: null, session: null, guest, stores: () => stores, notes: null });
  return { ...real, available: () => available, ...(start ? { start: start as Accounts['start'] } : {}) };
}

const dialog = () => screen.getByRole('dialog', { name: SIGN_IN_TITLE });
const age = (label: string) => within(dialog()).getByRole('button', { name: label });

afterEach(() => {
  window.localStorage.clear();
});

describe('the Sign in screen in another app’s browser (2026-12-30)', () => {
  it('leads to the phone’s browser instead of Google’s error page, and copies the link', async () => {
    const start = vi.fn(async (): Promise<StartResult> => ({ outcome: 'leaving', url: 'https://auth.test/' }));
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<SignInSheet onClose={() => {}} accounts={accountsWith(start, true)} inApp />);
    expect(within(dialog()).getByTestId('sign-in-in-app').textContent).toBe(IN_APP_LINE);
    expect(within(dialog()).queryByRole('button', { name: CONTINUE_WITH_GOOGLE })).toBeNull();
    await act(async () => void fireEvent.click(within(dialog()).getByRole('button', { name: COPY_THE_LINK })));
    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(within(dialog()).getByRole('status').textContent).toBe(IN_APP_COPIED);
    expect(start).not.toHaveBeenCalled();
  });

  it('Android gets an address that opens the browser, without how the visit arrived; an iPhone does not', () => {
    const link = 'https://play.example/?g=beatcube&s=ig-dakar#/profile';
    expect(browserIntent(link, { userAgent: 'Mozilla/5.0 (Linux; Android 14) Instagram 300' })).toBe(
      'intent://play.example/?g=beatcube#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end',
    );
    expect(browserIntent(link, { userAgent: 'Mozilla/5.0 (iPhone) Instagram 300' })).toBeNull();
    expect(browserIntent('http://localhost:5183/', { userAgent: 'Android' }), 'only a page of the web').toBeNull();
  });
});

describe('the Sign in screen (step 24)', () => {
  it('says what an account gives, asks the age in three neutral chips, offers Continue with Google and Not now (focused)', () => {
    const onClose = vi.fn();
    render(<SignInSheet onClose={onClose} accounts={accountsWith()} />);
    for (const give of SIGN_IN_GIVES) expect(within(dialog()).getByText(give)).toBeDefined();
    const group = within(dialog()).getByRole('group', { name: AGE_QUESTION });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Under 13', '13 to 15', '16 or over']);
    expect(within(group).getAllByRole('button').every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true);
    const google = within(dialog()).getByRole('button', { name: CONTINUE_WITH_GOOGLE });
    expect(google.getAttribute('aria-disabled'), 'until an age is picked').toBe('true');
    expect(document.activeElement).toBe(within(dialog()).getByRole('button', { name: SIGN_IN_BACK }));
    expect(within(dialog()).queryByText(/phone/i), 'no phone sign-in yet').toBeNull();
    fireEvent.click(within(dialog()).getByRole('button', { name: SIGN_IN_BACK }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Continue without an age asks for it first; a chip is a single choice', async () => {
    const start = vi.fn(async (): Promise<StartResult> => ({ outcome: 'leaving', url: 'https://auth.test/' }));
    render(<SignInSheet onClose={() => {}} accounts={accountsWith(start, true)} />);
    fireEvent.click(within(dialog()).getByRole('button', { name: CONTINUE_WITH_GOOGLE }));
    expect(within(dialog()).getByRole('alert').textContent).toBe(PICK_AGE_FIRST);
    expect(start).not.toHaveBeenCalled();
    fireEvent.click(age('13 to 15'));
    fireEvent.click(age('16 or over'));
    expect(age('13 to 15').getAttribute('aria-pressed')).toBe('false');
    expect(age('16 or over').getAttribute('aria-pressed')).toBe('true');
    expect(within(dialog()).queryByRole('alert'), 'the picked age clears the line').toBeNull();
    await act(async () => void fireEvent.click(within(dialog()).getByRole('button', { name: CONTINUE_WITH_GOOGLE })));
    expect(start).toHaveBeenCalledWith('16-plus');
    expect(within(dialog()).getByTestId('sign-in-google').textContent).toBe(OPENING_GOOGLE);
    expect(age('Under 13').hasAttribute('disabled'), 'the answer is in').toBe(true);
  });

  it('the phone’s Back from Google’s page can show the sheet as it was left: the button is ready again (2026-12-28)', async () => {
    const start = vi.fn(async (): Promise<StartResult> => ({ outcome: 'leaving', url: 'https://auth.test/' }));
    render(<SignInSheet onClose={() => {}} accounts={accountsWith(start, true)} />);
    fireEvent.click(age('16 or over'));
    const google = () => within(dialog()).getByTestId('sign-in-google');
    await act(async () => void fireEvent.click(google()));
    const shown = (persisted: boolean) => act(() => void window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted })));
    shown(false);
    expect(google().textContent, 'a page that only just loaded').toBe(OPENING_GOOGLE);
    shown(true);
    expect(google().textContent).toBe(CONTINUE_WITH_GOOGLE);
    await act(async () => void fireEvent.click(google()));
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('under 13: no account, said plainly; the device remembers, so the screen says only that next time', async () => {
    const onClose = vi.fn();
    const first = render(<SignInSheet onClose={onClose} accounts={accountsWith()} />);
    fireEvent.click(age('Under 13'));
    await act(async () => void fireEvent.click(within(dialog()).getByRole('button', { name: CONTINUE_WITH_GOOGLE })));
    expect(within(dialog()).getByTestId('sign-in-under-13').textContent).toBe(UNDER_13_LINE);
    expect(within(dialog()).queryByRole('button', { name: CONTINUE_WITH_GOOGLE })).toBeNull();
    expect(document.activeElement).toBe(within(dialog()).getByRole('button', { name: KEEP_PLAYING }));
    expect(window.localStorage.getItem(AGE_GATE_KEY)).not.toBeNull();
    first.unmount();

    render(<SignInSheet onClose={onClose} accounts={accountsWith()} />);
    expect(within(dialog()).queryByRole('group', { name: AGE_QUESTION }), 'no second try').toBeNull();
    fireEvent.click(within(dialog()).getByRole('button', { name: KEEP_PLAYING }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('where sign-in cannot work (no Supabase here) or Google cannot be reached: one line, still a guest, try again', async () => {
    const unavailable = render(<SignInSheet onClose={() => {}} accounts={accountsWith()} />);
    fireEvent.click(age('16 or over'));
    fireEvent.click(within(dialog()).getByRole('button', { name: CONTINUE_WITH_GOOGLE }));
    expect(within(dialog()).getByRole('alert').textContent).toBe(SIGN_IN_UNAVAILABLE);
    unavailable.unmount();

    const start = vi.fn(async (): Promise<StartResult> => ({ outcome: 'failed', message: 'Failed to fetch' }));
    render(<SignInSheet onClose={() => {}} accounts={accountsWith(start, true)} />);
    fireEvent.click(age('13 to 15'));
    fireEvent.click(within(dialog()).getByRole('button', { name: CONTINUE_WITH_GOOGLE }));
    await waitFor(() => expect(within(dialog()).getByRole('alert').textContent).toBe(SIGN_IN_FAILED));
    expect(within(dialog()).getByTestId('sign-in-google').textContent).toBe(CONTINUE_WITH_GOOGLE);
    expect(start).toHaveBeenCalledWith('13-15');
  });
});
