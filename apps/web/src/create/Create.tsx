import { t } from '@sap/shared/i18n';
import { useEffect, useMemo, useState } from 'react';
import type { Accounts } from '../identity/account';
import type { AgeBand } from '../identity/age';
import { appAccounts } from '../identity/appAccounts';
import { appGuestStore } from '../identity/guest';
import { useAccount } from '../identity/useAccount';
import { deeperState } from '../shell/history';
import { appCloud } from '../supabase/cloud';
import { appReactionsSource } from './appReactions';
import { CreateRoot, LIKED_MAX } from './CreateRoot';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import { canRemix } from '../catalog/remix';
import { isStudioGameId } from '../catalog/studioGames';
import { appReactions } from '../social/reactions';
import { appStudioCatalog } from '../supabase/studioGamesSource';
import type { ReactionsSource } from './reactions';
import { appGameActions } from './appGameActions';
import { appGameLooks } from './appGameLooks';
import type { GameActions } from './gameActions';
import type { GameLooks } from './gameLooks';
import { createUrl, createViewOf, createWanted, type CreateView } from './route';
import { Submit } from './Submit';
import { appSubmissionsApi, readAccountBand, submitAccess, type SubmissionsApi, type SubmitAccess } from './submissions';
import '../styles/create.css';

/**
 * The Create screens (step 35), a lazy chunk: since v1.1 step 2 the tab bar's + Create tab.
 * - The root (`/?create=1`, `CreateRoot.tsx`).
 * - Submit a game (`&submit=1`, step 41, `Submit.tsx`): your submissions, and the upload form for accounts of 16 and over.
 *
 * Branch app-without-engine (2026-12-07): the makers (the template editor and its Test on this phone, Pick a template,
 * Lite, Studio, a game's stats) went with the engine, by the owner's decision; this is the seam where the new engine's
 * makers plug back in (a `CreateView` and a screen each).
 *
 * Moves between the screens are history entries (the phone's back works): a screen this module pushed carries where it
 * came from (`sapCreateFrom`), so its Back pops the entry; on a page opened at that address it replaces it instead.
 */
export const BACK_TO_GAMES = t('Back to Create');

interface FromState {
  sapCreateFrom?: CreateView;
}
const sameView = (a: CreateView | undefined, b: CreateView): boolean => !!a && a.kind === b.kind;

export interface CreateProps {
  /** A way back from the root (its name); with `onBack`. v1.1 step 2: the app passes none (the root is the + Create tab's). */
  backLabel?: string;
  onBack?: () => void;
  /** Step 36: the accounts (the app's by default): who may upload follows the account's age band. */
  accounts?: Accounts;
  /** Dev and design-lint builds: the submissions' seed (no server). */
  seedAllowed?: boolean;
  /** Step 41: the submissions function (the app's, `appSubmissionsApi()`, by default; null: none here). */
  submissions?: SubmissionsApi | null;
  /** Step 41, tests: who may upload, instead of the account's view. */
  submitAccess?: SubmitAccess;
  /** The merge: opens the app's Sign in (a guest's way to the game maker). */
  onSignIn?: () => void;
  /** The polish plan, point 4: an account's numbers and advice (the app's, `appReactionsSource()`, by default; null: none here). */
  reactions?: ReactionsSource | null;
  /** 2026-12-16: Hide, Show again and Delete on Your games' cards; omitted, the app's (`appGameActions`). */
  gameActions?: GameActions | null;
  /** 2026-12-22: the screenshots on Your games' cards; omitted, the app's (`appGameLooks`). */
  gameLooks?: GameLooks | null;
  now?: () => number;
  /**
   * Remix, rethought (2026-12-16): the games the player liked that can be remixed ("Remix a game you liked"); the app's by
   * default (`useLikedRemixable`: the likes on this device, the catalog's games); tests pass theirs.
   */
  liked?: readonly CatalogEntry[];
}

export function Create({ backLabel, onBack, seedAllowed = false, now = Date.now, accounts: accountsProp, submissions: submissionsProp, submitAccess: submitAccessProp, onSignIn, reactions: reactionsProp, gameActions: gameActionsProp, gameLooks: gameLooksProp, liked: likedProp }: CreateProps) {
  const [view, setView] = useState<CreateView>(() => createViewOf(window.location.search));

  // Who may upload: a signed-in account whose profile says 16 and over. The band the device keeps is read again from
  // the server when Create opens (another device may have answered younger; the owner may have corrected it), and kept.
  const accounts = useAccount(useMemo(() => accountsProp ?? appAccounts(), [accountsProp]));
  const account = accounts.view();
  const accountId = account.kind === 'account' ? account.id : null;
  const [serverBand, setServerBand] = useState<AgeBand | null>(null);
  useEffect(() => {
    const cloud = appCloud();
    if (!accountId || !cloud || submitAccessProp) return;
    let live = true;
    void (async () => {
      const user = await cloud.session.ready();
      if (user.id !== accountId) return;
      const band = await readAccountBand(await cloud.client(), accountId);
      if (!live || !band) return;
      appGuestStore().upgrade(accountId, { band });
      setServerBand(band);
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [accountId, submitAccessProp]);

  // Step 41: the submissions function, and who may upload.
  const [submissions] = useState<SubmissionsApi | null>(() => (submissionsProp === undefined ? appSubmissionsApi({ seedAllowed }) : submissionsProp));
  // The polish plan, point 4: the account's numbers and advice on the root.
  const [reactions] = useState<ReactionsSource | null>(() => (reactionsProp === undefined ? appReactionsSource({ seedAllowed }) : reactionsProp));
  // 2026-12-16: what the creator may do with each of those games.
  const [gameActions] = useState<GameActions | null>(() => (gameActionsProp === undefined ? appGameActions({ seedAllowed }) : gameActionsProp));
  const [gameLooks] = useState<GameLooks | null>(() => (gameLooksProp === undefined ? appGameLooks({ seedAllowed }) : gameLooksProp));
  const likedFound = useLikedRemixable(likedProp === undefined && account.kind === 'account');
  const liked = likedProp ?? likedFound;
  const uploadAccess: SubmitAccess = submitAccessProp ?? submitAccess(account.kind === 'account' && serverBand ? { ...account, band: serverBand } : account);

  // Back and forward between the Create screens.
  useEffect(() => {
    const onPop = () => {
      if (createWanted(window.location.search)) setView(createViewOf(window.location.search));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const go = (next: CreateView, how: 'push' | 'replace') => {
    const url = createUrl(next, window.location.href);
    // v1.1 step 2: one entry deeper (`shell/history.ts`), so a tab switch knows how far back the tab's root is.
    if (how === 'push') window.history.pushState(deeperState(window.history.state, { sapCreateFrom: view } satisfies FromState), '', url);
    else window.history.replaceState(window.history.state, '', url);
    setView(next);
  };
  /** Back to `to`: our own entry pops; a page opened here goes there in place. */
  const back = (to: CreateView) => {
    const from = (window.history.state as FromState | null)?.sapCreateFrom;
    if (sameView(from, to)) window.history.back();
    else go(to, 'replace');
  };

  return (
    <div className="create-home" data-testid="create-home" data-view={view.kind}>
      {view.kind === 'home' ? (
        <CreateRoot
          backLabel={backLabel ?? BACK_TO_GAMES}
          {...(onBack ? { onBack } : {})}
          onSubmit={() => go({ kind: 'submit' }, 'push')}
          maker={account.kind === 'account' ? 'account' : 'guest'}
          {...(onSignIn ? { onSignIn } : {})}
          reactions={reactions}
          gameActions={gameActions}
          gameLooks={gameLooks}
          coverAccess={uploadAccess}
          liked={liked}
        />
      ) : null}
      {view.kind === 'submit' ? <Submit access={uploadAccess} api={submissions} onBack={() => back({ kind: 'home' })} now={now} /> : null}
    </div>
  );
}

/**
 * Remix, rethought: the games the player liked (this device's likes, an account's synced ones, newest first) that can be
 * remixed, from the catalog (the house games and the newest Studio games; an older liked Studio game is read by its id).
 * Asked only when `on` (an account on Create's root); none while the catalog loads or when it cannot be read.
 */
export function useLikedRemixable(on: boolean): CatalogEntry[] {
  const [games, setGames] = useState<CatalogEntry[]>([]);
  useEffect(() => {
    if (!on) return;
    const ids = appReactions()
      .list('like')
      .map((like) => like.game);
    if (!ids.length) return;
    const controller = new AbortController();
    void (async () => {
      const index = await loadCatalogIndex(controller.signal);
      const byId = new Map(index.games.map((game) => [game.id, game]));
      const missing = ids.filter((id) => !byId.has(id) && isStudioGameId(id)).slice(0, LIKED_MAX * 2);
      if (missing.length) for (const game of (await appStudioCatalog()?.byIds(missing)) ?? []) byId.set(game.id, game);
      if (controller.signal.aborted) return;
      setGames(ids.flatMap((id) => (byId.get(id) && canRemix(byId.get(id)!) ? [byId.get(id)!] : [])).slice(0, LIKED_MAX));
    })().catch(() => undefined);
    return () => controller.abort();
  }, [on]);
  return games;
}
