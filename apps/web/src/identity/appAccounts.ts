import { appCreations } from '../create/creations';
import { appFollows } from '../social/follows';
import { appEvents } from '../events/app';
import { appReports } from '../moderation/reports';
import { appHistory } from '../profile/history';
import { appChallenges } from '../social/challenges';
import { appReactions } from '../social/reactions';
import { appCloud, syncAccount } from '../supabase/cloud';
import { deleteServerPhotos } from '../supabase/photosApi';
import { deleteServerSubmissions } from '../supabase/submissionsApi';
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
  const stores = () => ({ reactions: appReactions(), history: appHistory(), challenges: appChallenges(), reports: appReports(), creations: appCreations(), follows: appFollows() });
  app = createAccounts({
    client: cloud ? () => cloud.client() : null,
    session: cloud?.session ?? null,
    guest: appGuestStore(),
    stores,
    ...(cloud ? { sync: () => syncAccount(cloud, stores()) } : {}),
    events: () => appEvents(),
    notes: sessionStore(),
    // Step 37: Delete my data takes the account's checked pictures out of the media bucket too; step 41: and
    // its uploaded zips (both best effort, at once; the answer is the pictures').
    ...(cloud ? { deletePhotos: async (token: string) => (await Promise.all([deleteServerPhotos(token), deleteServerSubmissions(token)]))[0] } : {}),
  });
  return app;
}
