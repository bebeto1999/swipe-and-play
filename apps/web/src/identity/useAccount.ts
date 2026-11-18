import { useSyncExternalStore } from 'react';
import type { Accounts } from './account';

/** Re-renders on every change of the accounts (the identity, the status, the note) and returns them. */
export function useAccount(accounts: Accounts): Accounts {
  useSyncExternalStore(accounts.subscribe, accounts.version, accounts.version);
  return accounts;
}
