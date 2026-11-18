import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { APP_NAME } from '@sap/shared';
import { absoluteGameUrl, loadCatalogIndex, type CatalogEntry } from './catalog/catalog';
import { Feed, initialIndex } from './feed/Feed';
import { gamePrefetcher } from './feed/prefetch';
import { HostDemo } from './game/HostDemo';
import { getGuest } from './identity/guest';
import { SignInSheet } from './identity/SignInSheet';
import { SIGN_IN, WELCOME_PARAM, Welcome, markWelcomed, welcomeWanted } from './welcome/Welcome';

/** Where the wordmark goes: the welcome again (the About entry). */
export const ABOUT_HREF = `/?${WELCOME_PARAM}=1`;

const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

// The app shell in the locked Sticker theme (design.md): a top bar (the wordmark, which opens the
// welcome; a compact Sign in on the right; the offline tag) and a stage. On `/` the stage is the
// welcome on first open (step 15: until the visitor chooses Play as guest, or with `?welcome=1`),
// then the feed, a vertical snap scroller of full-screen game cards over the catalog (`/?g=<id>`
// opens on a game and skips the welcome; `/?debug=1` adds the player's input log to the games for
// the e2e proofs). `/?host=<catalog id>` keeps the game host demo (a dev route) on a scrolling stage.
// Sign in opens a placeholder sheet over either screen (accounts arrive with step 24).
export function App() {
  const { offlineReady } = useRegisterSW();
  const search = window.location.search;
  const query = new URLSearchParams(search);
  const hostDemo = query.has('host');
  const debug = query.get('debug') === '1';
  const [welcome, setWelcome] = useState(() => !hostDemo && welcomeWanted(search));
  const [signIn, setSignIn] = useState(false);
  // The catalog, loaded while the welcome is up so Play lands on a ready first card.
  const [catalog, setCatalog] = useState<CatalogEntry[]>();
  // Play as guest asked for focus on the first card's Play once the feed shows.
  const focusPlay = useRef(false);

  // A guest from the first visit (identity/guest.ts): a random id, nothing personal.
  useEffect(() => {
    getGuest();
  }, []);

  // While the welcome is up: the catalog index and the first game's JSON and assets, into memory and
  // the HTTP cache. The feed then mounts on the loaded list and its first frame loads from the cache.
  useEffect(() => {
    if (!welcome || catalog) return;
    const controller = new AbortController();
    loadCatalogIndex(controller.signal)
      .then((index) => {
        if (controller.signal.aborted) return;
        const first = index.games[initialIndex(index.games, window.location.search)];
        if (first) void gamePrefetcher.prefetch(absoluteGameUrl(first));
        setCatalog(index.games);
      })
      .catch(() => {
        // The feed loads the catalog itself and says so when it cannot.
      });
    return () => controller.abort();
  }, [welcome, catalog]);

  // Back and forward between the feed and the welcome the wordmark opened.
  useEffect(() => {
    if (hostDemo) return;
    const onPop = () => setWelcome(new URLSearchParams(window.location.search).get(WELCOME_PARAM) === '1');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [hostDemo]);

  // After Play as guest: keyboard and screen reader users land on the first card's Play (when the
  // catalog was ready behind the welcome; otherwise the feed is still finding it and focus stays put).
  useEffect(() => {
    if (welcome || !focusPlay.current) return;
    focusPlay.current = false;
    document.querySelector<HTMLElement>('[data-active="true"] .card__play')?.focus({ preventScroll: true });
  }, [welcome]);

  const playAsGuest = () => {
    markWelcomed();
    getGuest();
    const url = new URL(window.location.href);
    if (url.searchParams.has(WELCOME_PARAM)) {
      url.searchParams.delete(WELCOME_PARAM);
      window.history.replaceState(window.history.state, '', url);
    }
    focusPlay.current = true;
    setWelcome(false);
  };

  const openAbout = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return; // a new tab or window opens the link itself
    event.preventDefault();
    if (welcome) return;
    const url = new URL(window.location.href);
    url.searchParams.set(WELCOME_PARAM, '1');
    window.history.pushState(window.history.state, '', url);
    setWelcome(true);
  };

  const shellClass = hostDemo ? 'app' : welcome ? 'app app--welcome' : 'app app--feed';
  const stageClass = hostDemo ? 'stage' : welcome ? 'stage stage--welcome' : 'stage stage--feed';

  return (
    <div className={shellClass} data-testid="shell">
      <header className="topbar" inert={signIn}>
        <h1 className="wordmark">
          <a className="wordmark__link" href={ABOUT_HREF} title={`About ${APP_NAME}`} aria-current={welcome ? 'page' : undefined} onClick={openAbout}>
            {APP_NAME}
          </a>
        </h1>
        <div className="topbar__end">
          {offlineReady[0] ? (
            <p className="tag" role="status">
              Offline ready
            </p>
          ) : null}
          {welcome || hostDemo ? null : (
            <button type="button" className="btn btn--ghost topbar__sign-in" aria-haspopup="dialog" onClick={() => setSignIn(true)}>
              {SIGN_IN}
            </button>
          )}
        </div>
      </header>
      <main className={stageClass} inert={signIn}>
        {hostDemo ? <HostDemo search={search} /> : welcome ? <Welcome onPlay={playAsGuest} onSignIn={() => setSignIn(true)} /> : <Feed debug={debug} games={catalog} paused={signIn} />}
      </main>
      {signIn ? <SignInSheet onClose={() => setSignIn(false)} /> : null}
    </div>
  );
}
