import { appFollows } from '../social/follows';
import { appEvents } from '../events/app';
import { appReports } from '../moderation/reports';
import { appHistory } from '../profile/history';
import { appWaitingRuns, sendAppWaitingRuns } from '../records/waitingRuns';
import { appChallenges } from '../social/challenges';
import { appReactions } from '../social/reactions';
import { appCloud, syncAccount } from '../supabase/cloud';
import { deleteServerPhotos } from '../supabase/photosApi';
import { deleteServerReviews } from '../supabase/reviewsApi';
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

/** Every file of the account in the media bucket (Delete my data); true when all of them went. */
export async function deleteMyFiles(token: string, fetchImpl?: typeof fetch): Promise<boolean> {
  return (await Promise.all([deleteServerPhotos(token, fetchImpl), deleteServerSubmissions(token, fetchImpl), deleteServerReviews(token, fetchImpl)])).every(Boolean);
}

/**
 * The app's accounts (step 24), made on first use: the app's guest store and stores, the cloud's
 * client and session when Supabase is configured (`available()` is false otherwise: tests, the e2e,
 * the design lint, a build without the env), the cloud's sync seams.
 */
export function appAccounts(): Accounts {
  if (app) return app;
  const cloud = appCloud();
  const runs = { adopt: (guest: string) => appWaitingRuns().adopt(guest), drop: (guest: string) => appWaitingRuns().drop(guest), flush: sendAppWaitingRuns };
  const stores = () => ({ reactions: appReactions(), history: appHistory(), challenges: appChallenges(), reports: appReports(), follows: appFollows(), runs });
  app = createAccounts({
    client: cloud ? () => cloud.client() : null,
    session: cloud?.session ?? null,
    guest: appGuestStore(),
    stores,
    ...(cloud ? { sync: () => syncAccount(cloud, stores()) } : {}),
    events: () => appEvents(),
    notes: sessionStore(),
    // Step 37: Delete my data takes the account's checked pictures out of the media bucket too; step 41: and
    // its uploaded zips; 2026-12-28: and its published games. At once; true only when all three went.
    ...(cloud ? { deletePhotos: deleteMyFiles } : {}),
  });
  return app;
}
