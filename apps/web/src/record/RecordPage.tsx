import { t } from '@sap/shared/i18n';
import { useEffect, useState } from 'react';
import { type GameSource } from '@sap/shared';
import { loadCatalogIndex, sourceOf, type CatalogEntry } from '../catalog/catalog';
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

// The merge's step 9: v1.2 step 1's seeded creator game (`window.__sapRecordGame`, an old engine game handed to the
// player page inline with its pictures) went with the old engine: every game recorded here is a catalog build.
declare global {
  interface Window {
    __sapRecord?: RecordLog;
  }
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
 * `hostPage`: the build's page, `sandbox="allow-scripts"`), full-bleed in the viewport with nothing else on screen. The game is HELD (`mode="hold"`:
 * loaded, ready, told nothing) until the recorder calls `window.__sapRecord.go()`; then the host sends
 * `sap:mode preview`, the game's own self-running preview, and every `sap:event` it sends (`first-frame`,
 * `intro`) is logged with `performance.now()` so the recorder knows where gameplay starts and where the
 * title card is up. Nothing here edits, speeds up or overlays the game.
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
    if (games) found(games);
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
          source={entry.source}
          build={entry.build}
          mode={mode}
          loading="eager"
          title={entry.title}
          className="record__host"
          onStateChange={(state) => {
            log.state = state;
          }}
          onEvent={(name, data) => {
            log.events.push({ name, data, at: performance.now() });
          }}
          onError={(error) => {
            log.errors.push(t`${error.kind}: ${error.message}`);
          }}
        />
      ) : null}
    </main>
  );
}
