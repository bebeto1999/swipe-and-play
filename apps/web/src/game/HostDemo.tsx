import { useEffect, useRef, useState } from 'react';
import type { Mode } from '@sap/shared/bridge';
import { THIRD_PARTY_TEMPLATE } from '@sap/shared';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import { GameHost, type GameHostError, type GameHostHandle, type GameHostState, type GameOverResult } from './GameHost';

/**
 * The host demo: a dev route (`/?host=<catalog id>`, `/?host=custom&build=<path on the game origin>`) that
 * runs one catalog game inside GameHost, previewing on entry and switching to play on the Play tap,
 * the way the feed card will in step 9. It shows the host's state, the score and the game-over
 * result, and can close (unmount) the host. Not a product screen; the card replaces it.
 * Branch app-without-engine (2026-12-08): `custom` takes a build's page (`build=`), no more an engine game JSON (`game=`).
 */
export interface HostDemoProps {
  /** The page's query string (`location.search`), injected so tests can vary it. */
  search: string;
}

type Lookup = { status: 'loading' } | { status: 'missing'; id: string } | { status: 'failed'; message: string } | { status: 'found'; entry: CatalogEntry };

const STATE_LABEL: Record<GameHostState, string> = {
  loading: 'Loading',
  ready: 'Ready',
  playing: 'Playing',
  paused: 'Paused',
  over: 'Game over',
  error: 'Did not load',
};

export function HostDemo({ search }: HostDemoProps) {
  const query = new URLSearchParams(search);
  const id = query.get('host') ?? '';
  const customBuild = query.get('build');

  const [lookup, setLookup] = useState<Lookup>({ status: 'loading' });
  const [mode, setMode] = useState<Mode>('preview');
  const [paused, setPaused] = useState(false);
  const [open, setOpen] = useState(true);
  const [state, setState] = useState<GameHostState>('loading');
  const [score, setScore] = useState<number | null>(null);
  const [over, setOver] = useState<GameOverResult | null>(null);
  const [error, setError] = useState<GameHostError | null>(null);
  const host = useRef<GameHostHandle>(null);

  useEffect(() => {
    if (customBuild) {
      const entry: CatalogEntry = { id: id || 'custom', source: 'submitted', template: THIRD_PARTY_TEMPLATE, title: 'Custom game', creator: 'you', tags: [], length: 'short', url: '', build: customBuild };
      setLookup({ status: 'found', entry });
      return;
    }
    const controller = new AbortController();
    loadCatalogIndex(controller.signal)
      .then((index) => {
        const entry = index.games.find((g) => g.id === id);
        setLookup(entry ? { status: 'found', entry } : { status: 'missing', id });
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setLookup({ status: 'failed', message: reason instanceof Error ? reason.message : String(reason) });
      });
    return () => controller.abort();
  }, [id, customBuild]);

  if (lookup.status === 'loading') return <p className="host-demo__meta">Finding the game…</p>;
  if (lookup.status === 'missing') {
    return (
      <p className="host-demo__alert" role="alert">
        No game called “{lookup.id}” in the catalog.
      </p>
    );
  }
  if (lookup.status === 'failed') {
    return (
      <p className="host-demo__alert" role="alert">
        The catalog could not be read: {lookup.message}
      </p>
    );
  }

  const { entry } = lookup;
  const play = () => {
    setOver(null);
    setScore(0);
    setPaused(false);
    if (mode === 'play') host.current?.restart();
    else setMode('play');
  };
  const reopen = () => {
    setOpen(true);
    setMode('preview');
    setPaused(false);
    setScore(null);
    setOver(null);
    setError(null);
    setState('loading');
  };
  const onStateChange = (next: GameHostState) => {
    setState(next);
    if (next !== 'error') setError(null);
  };
  const playing = state === 'playing' || state === 'paused';

  return (
    <section className="host-demo" aria-label="Game host demo">
      <div className="host-demo__head">
        <h2>{entry.title}</h2>
        <p className="host-demo__meta">
          by {entry.creator} · {entry.source && entry.source !== 'engine' ? `${entry.source} build` : entry.template}
        </p>
        {entry.tags.length ? (
          <ul className="host-demo__tags" aria-label="Tags">
            {entry.tags.map((tag) => (
              <li key={tag} className="tag">
                {tag}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="host-demo__stage diecut">
        {open ? (
          <GameHost
            ref={host}
            source={entry.source}
            build={entry.build}
            mode={mode}
            paused={paused}
            title={entry.title}
            onStateChange={onStateChange}
            onScore={setScore}
            onOver={(result) => {
              setOver(result);
              setScore(result.score);
            }}
            onError={setError}
          />
        ) : (
          <div className="host-demo__cover">
            <p>Closed. The iframe is gone.</p>
          </div>
        )}
        {open && state === 'loading' ? (
          <div className="host-demo__cover" aria-hidden="true">
            <p>Loading the game…</p>
          </div>
        ) : null}
        {open && state === 'error' ? (
          <div className="host-demo__cover host-demo__cover--error" role="alert">
            <p>{error?.kind === 'ready-timeout' ? 'The game did not answer.' : 'The game could not load.'}</p>
          </div>
        ) : null}
      </div>

      <div className="host-demo__bar">
        {open ? (
          <>
            <button type="button" className="btn btn--primary" onClick={play} disabled={state === 'loading' || state === 'error'}>
              {mode === 'play' && (state === 'over' || playing) ? 'Play again' : 'Play'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setPaused((p) => !p)} disabled={!playing}>
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setOpen(false)}>
              Close
            </button>
          </>
        ) : (
          <button type="button" className="btn btn--primary" onClick={reopen}>
            Open again
          </button>
        )}
        {open ? (
          <p className="tag" data-testid="host-state">
            {STATE_LABEL[state]}
          </p>
        ) : null}
        {score !== null ? (
          <p className="host-demo__score" data-testid="score" aria-label="Score">
            {score}
          </p>
        ) : null}
      </div>
      {over ? (
        <p role="status" data-testid="over">
          Game over: {over.score} points in {over.seconds} s.
        </p>
      ) : null}
      <p className="host-demo__hint">Swipe up over the game: the page scrolls, the game plays on. Tap Play to switch the preview to a real run.</p>
    </section>
  );
}
