import { useEffect, useState } from 'react';
import { type GameSource } from '@sap/shared';
import { absoluteGameUrl, loadCatalogIndex, sourceOf, type CatalogEntry } from '../catalog/catalog';
import { GameHost, type GameHostState, type HostMode } from '../game/GameHost';
import '../styles/record.css';

/** One message the game sent, stamped with the page's clock (the recorder's fake clock while it records). */
export interface RecordEvent {
  name: string;
  data: unknown;
  at: number;
}

/** What the recorder reads and drives on `window.__sapRecord`. */
export interface RecordLog {
  id: string;
  /** `finding` until the catalog answers, `missing` when it has no such game, then the host's state. */
  state: GameHostState | 'finding' | 'missing';
  source: GameSource | null;
  title: string | null;
  events: RecordEvent[];
  errors: string[];
  /** Ends the hold: the host sends `sap:mode preview` over the bridge, as the feed does on a card without a clip. */
  go(): void;
}

/**
 * v1.2 step 1: a creator game to record that is not in this dev build's catalog (Supabase stays off under
 * automation): the owner's recorder (`npm run clips:watch`) seeds it by init script, with the device copies
 * of its checked pictures (`photos`: key → data URL), and opens `/?record=<its id>`.
 */
export interface RecordGame {
  id: string;
  template: string;
  title: string;
  game: Record<string, unknown>;
  photos?: Record<string, string>;
}

declare global {
  interface Window {
    __sapRecord?: RecordLog;
    __sapRecordGame?: RecordGame;
  }
}

/** The seeded creator game as a catalog entry (inline: GameHost hands it to the player over the bridge). */
export function recordEntry(seed: RecordGame | undefined, id: string): CatalogEntry | null {
  if (!seed || seed.id !== id || typeof seed.game !== 'object' || seed.game === null) return null;
  return { id: seed.id, source: 'engine', template: seed.template, title: seed.title, creator: 'a creator', tags: [], length: 'short', url: '', game: seed.game };
}

export interface RecordPageProps {
  /** The catalog id to record (the App reads it from `?record=`). */
  id: string;
  /** The catalog (tests); fetched from `/catalog/index.json` when absent. */
  games?: ReadonlyArray<CatalogEntry>;
}

/**
 * The page `npm run catalog:clips` records from (step 22): one catalog game framed by GameHost
 * exactly as the feed frames it (the same page, sandbox, `allow` and bridge per source, through
 * `hostPage`), full-bleed in the viewport with nothing else on screen. The game is HELD (`mode="hold"`:
 * loaded, ready, told nothing) until the recorder calls `window.__sapRecord.go()`; then the host sends
 * `sap:mode preview`, the game's own self-running preview, and every `sap:event` it sends (`first-frame`,
 * `intro`) is logged with `performance.now()` so the recorder knows where gameplay starts and where the
 * title card is up. Nothing here edits, speeds up or overlays the game.
 *
 * The deck media step: opened with `&catalog=v2` (the dev server's gate), the catalog is the gated one and a first-party deck
 * records through the v2 player as the feed frames it (`npm run catalog:clips` does this for the decks).
 */
export function RecordPage({ id, games }: RecordPageProps) {
  const [entry, setEntry] = useState<CatalogEntry | null>(null);
  const [mode, setMode] = useState<HostMode>('hold');
  const [log] = useState<RecordLog>(() => ({ id, state: 'finding', source: null, title: null, events: [], errors: [], go: () => undefined }));

  useEffect(() => {
    log.go = () => setMode('preview');
    window.__sapRecord = log;
    return () => {
      if (window.__sapRecord === log) delete window.__sapRecord;
    };
  }, [log]);

  useEffect(() => {
    const controller = new AbortController();
    const found = (list: ReadonlyArray<CatalogEntry>) => {
      const game = list.find((g) => g.id === id) ?? null;
      log.state = game ? 'loading' : 'missing';
      log.source = game ? sourceOf(game) : null;
      log.title = game?.title ?? null;
      setEntry(game);
    };
    // v1.2 step 1: a creator game the recorder seeded (dev only: this page is a dev route).
    const seeded = recordEntry(window.__sapRecordGame, id);
    if (seeded) found([seeded]);
    else if (games) found(games);
    else
      loadCatalogIndex(controller.signal)
        .then((index) => found(index.games))
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          log.state = 'missing';
          log.errors.push(error instanceof Error ? error.message : String(error));
        });
    return () => controller.abort();
  }, [id, games, log]);

  return (
    <main className="record" data-testid="record" data-game={id}>
      {entry ? (
        <GameHost
          {...(entry.game ? { game: entry.game, ...(window.__sapRecordGame?.photos ? { photos: window.__sapRecordGame.photos } : {}) } : { gameUrl: absoluteGameUrl(entry) })}
          source={entry.source}
          build={entry.build}
          mode={mode}
          loading="eager"
          title={entry.title}
          // The deck media step: a gated catalog deck is recorded in the feed card's own frame (`host=card`: a game over in the
          // preview loop draws the card's dim only, never the game's paper), exactly as the card shows its live preview.
          hostResult={entry.trial === true}
          className="record__host"
          onStateChange={(state) => {
            log.state = state;
          }}
          onEvent={(name, data) => {
            log.events.push({ name, data, at: performance.now() });
          }}
          onError={(error) => {
            log.errors.push(`${error.kind}: ${error.message}`);
          }}
        />
      ) : null}
    </main>
  );
}
