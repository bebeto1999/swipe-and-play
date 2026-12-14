import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AVATARS, HANDLE_PROBLEM_WORDS } from '@sap/shared';
import type { SocialSource } from '../social/creators';
import { createAccounts } from './account';
import { CreatorIdentitySheet, IDENTITY_FAILED } from './CreatorIdentitySheet';
import { createGuestStore } from './guest';
import { memoryKeyValue } from '../test/supabase';

// v1.1 step 3: the handle and avatar an account picks (right after its first sign-in, or from the profile).

function signedIn() {
  const storage = memoryKeyValue();
  const guest = createGuestStore({ storage, randomId: () => 'guest-1' });
  guest.upgrade('acct-1', { name: 'Mia', band: 'teen' });
  const accounts = createAccounts({ client: null, session: null, guest, stores: () => ({}) as never, storage });
  return { accounts, guest };
}

function social(over: Partial<SocialSource> = {}): SocialSource {
  return {
    creatorPage: vi.fn(),
    counts: vi.fn(),
    scoreRank: vi.fn(),
    creatorGames: vi.fn(),
    checkHandle: vi.fn(async () => null),
    setIdentity: vi.fn(async (handle: string, avatar: string) => ({ ok: true as const, handle, avatar })),
    myIdentity: vi.fn(async () => null),
    ...over,
  } as SocialSource;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('the handle picker', () => {
  it('normalizes what is typed and says what is wrong in plain words, a too-short one only on Save', async () => {
    const { accounts } = signedIn();
    render(<CreatorIdentitySheet accounts={accounts} social={null} onClose={() => undefined} />);
    const input = screen.getByTestId('handle-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '@Mia Plays' } });
    expect(input.value).toBe('mia_plays');
    expect(screen.getByTestId('identity-preview').textContent).toContain('@mia_plays');
    fireEvent.change(input, { target: { value: 'admin' } });
    expect(screen.getByTestId('handle-problem').textContent).toBe(HANDLE_PROBLEM_WORDS.reserved);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(input, { target: { value: 'mi' } });
    expect(screen.getByTestId('handle-problem').textContent).not.toBe(HANDLE_PROBLEM_WORDS.short);
    fireEvent.click(screen.getByTestId('identity-save'));
    expect(screen.getByTestId('handle-problem').textContent).toBe(HANDLE_PROBLEM_WORDS.short);
  });

  it('asks the server whether the handle is free as the player types', async () => {
    vi.useFakeTimers();
    const { accounts } = signedIn();
    const server = social({ checkHandle: vi.fn(async () => 'taken' as const) });
    render(<CreatorIdentitySheet accounts={accounts} social={server} onClose={() => undefined} checkMs={50} />);
    fireEvent.change(screen.getByTestId('handle-input'), { target: { value: 'ben_b' } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });
    expect(server.checkHandle).toHaveBeenCalledWith('ben_b');
    expect(screen.getByTestId('handle-problem').textContent).toBe(HANDLE_PROBLEM_WORDS.taken);
    expect(screen.getByTestId('identity-save').getAttribute('aria-disabled')).toBe('true');
  });
});

describe('the avatar picker', () => {
  it('is one radio group of the twelve library avatars (no photo, whatever the age); the arrows move the pick', () => {
    const { accounts } = signedIn();
    render(<CreatorIdentitySheet accounts={accounts} social={null} onClose={() => undefined} />);
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('data-avatar'))).toEqual([...AVATARS]);
    expect(radios.filter((r) => r.getAttribute('aria-checked') === 'true')).toHaveLength(1);
    expect(screen.queryByText(/photo/i)).toBeNull();
    fireEvent.click(radios[3]!);
    expect(radios[3]!.getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(radios[3]!, { key: 'ArrowRight' });
    expect(radios[4]!.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(radios[4]);
  });
});

describe('Save', () => {
  it('sends the pick to the server and keeps what it took on the device', async () => {
    const { accounts, guest } = signedIn();
    const server = social();
    const onClose = vi.fn();
    render(<CreatorIdentitySheet accounts={accounts} social={server} onClose={onClose} />);
    fireEvent.change(screen.getByTestId('handle-input'), { target: { value: 'mia_plays' } });
    fireEvent.click(screen.getAllByRole('radio')[1]!);
    await act(async () => {
      fireEvent.click(screen.getByTestId('identity-save'));
    });
    expect(server.setIdentity).toHaveBeenCalledWith('mia_plays', AVATARS[1]);
    expect(onClose).toHaveBeenCalled();
    expect(guest.current()).toMatchObject({ kind: 'account', handle: 'mia_plays', avatar: AVATARS[1] });
    expect(accounts.view()).toMatchObject({ handle: 'mia_plays', avatar: AVATARS[1] });
  });

  it('the handle the account already holds is not judged again: the house account can still change its avatar', async () => {
    const { accounts } = signedIn();
    // Given by the owner on the server (never typed here): a reserved word, which nobody else can take.
    accounts.setCreatorIdentity('swipeandplay', AVATARS[0]!);
    const server = social();
    const onClose = vi.fn();
    render(<CreatorIdentitySheet accounts={accounts} social={server} onClose={onClose} />);
    const input = screen.getByTestId('handle-input') as HTMLInputElement;
    expect(input.value).toBe('swipeandplay');
    fireEvent.click(screen.getAllByRole('radio')[2]!);
    await act(async () => {
      fireEvent.click(screen.getByTestId('identity-save'));
    });
    expect(screen.getByTestId('handle-problem').textContent).not.toBe(HANDLE_PROBLEM_WORDS.reserved);
    expect(server.setIdentity).toHaveBeenCalledWith('swipeandplay', AVATARS[2]);
    expect(server.checkHandle).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    // Typed away and back, it is still theirs; another reserved word is refused as for anyone.
    fireEvent.change(input, { target: { value: 'admin' } });
    expect(screen.getByTestId('handle-problem').textContent).toBe(HANDLE_PROBLEM_WORDS.reserved);
    fireEvent.change(input, { target: { value: 'swipeandplay' } });
    expect(screen.getByTestId('handle-problem').textContent).not.toBe(HANDLE_PROBLEM_WORDS.reserved);
    expect(input.getAttribute('aria-invalid')).not.toBe('true');
  });

  it('a handle taken meanwhile stays on the sheet with the server’s word; a failure says so', async () => {
    const { accounts, guest } = signedIn();
    const server = social({ setIdentity: vi.fn().mockResolvedValueOnce({ ok: false, problem: 'taken' }).mockResolvedValueOnce({ ok: false, problem: 'failed' }) });
    const onClose = vi.fn();
    render(<CreatorIdentitySheet accounts={accounts} social={server} onClose={onClose} />);
    fireEvent.change(screen.getByTestId('handle-input'), { target: { value: 'mia_plays' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('identity-save'));
    });
    expect(screen.getByTestId('handle-problem').textContent).toBe(HANDLE_PROBLEM_WORDS.taken);
    fireEvent.change(screen.getByTestId('handle-input'), { target: { value: 'mia_plays2' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('identity-save'));
    });
    expect(screen.getByTestId('identity-problem').textContent).toBe(IDENTITY_FAILED);
    expect(onClose).not.toHaveBeenCalled();
    expect(guest.current()).not.toHaveProperty('handle');
  });

  it('without a server the pick stays on this device only; Not now and Escape close', () => {
    const { accounts } = signedIn();
    const onClose = vi.fn();
    render(<CreatorIdentitySheet accounts={accounts} social={null} onClose={onClose} />);
    fireEvent.change(screen.getByTestId('handle-input'), { target: { value: 'mia_plays' } });
    fireEvent.click(screen.getByTestId('identity-save'));
    expect(accounts.view()).toMatchObject({ handle: 'mia_plays' });
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByTestId('identity-later'));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
