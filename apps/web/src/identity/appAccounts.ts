import { appCreations } from '../create/creations';
import { appEvents } from '../events/app';
import { appReports } from '../moderation/reports';
import { appHistory } from '../profile/history';
import { appChallenges } from '../social/challenges';
import { appReactions } from '../social/reactions';
import { appCloud, syncAccount } from '../supabase/cloud';
import { deleteServerPhotos } from '../supabase/photosApi';
import { createAccounts, type Accounts } from './account';
import { appGuestStore } from './guest';

let app: Accounts | null = null;

const sessionStore = (): Storage | null => {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null;
  } catch {
    return null;
  }
};

/**
 * The app's accounts (step 24), made on first use: the app's guest store and stores, the cloud's
 * client and session when Supabase is configured (`available()` is false otherwise: tests, the e2e,
 * the design lint, a build without the env), the cloud's sync seams.
 */
export function appAccounts(): Accounts {
  if (app) return app;
  const cloud = appCloud();
  const stores = () => ({ reactions: appReactions(), history: appHistory(), challenges: appChallenges(), reports: appReports(), creations: appCreations() });
  app = createAccounts({
    client: cloud ? () => cloud.client() : null,
    session: cloud?.session ?? null,
    guest: appGuestStore(),
    stores,
    ...(cloud ? { sync: () => syncAccount(cloud, stores()) } : {}),
    events: () => appEvents(),
    notes: sessionStore(),
    // Step 37: Delete my data takes the account's checked pictures out of the media bucket too.
    ...(cloud ? { deletePhotos: (token: string) => deleteServerPhotos(token) } : {}),
  });
  return app;
}
