import { useEffect, useId, useState } from 'react';
import { SubBack } from '../shell/SubBack';
import { PUBLISH_REASON_LINES } from '../supabase/publishApi';
import type { Creation, SubmissionState } from './creations';
import {
  EMPTY_COPY,
  NOT_ENOUGH,
  STATS_DEFAULT_WINDOW,
  STATS_COUNTED_NOTE,
  STATS_WINDOWS,
  STATUS_LINES,
  WINDOW_LABELS,
  REMIXES_TITLE,
  adviceFor,
  chartOf,
  chartSummary,
  emptyOf,
  figure,
  funnelOf,
  hasNumbers,
  otherNumbers,
  remixesLine,
  statsFor,
  type GameStats,
  type RemixCounts,
  type StatsEmpty,
  type StatsSource,
  type StatsWindow,
} from './gameStats';
import '../styles/stats.css';

/**
 * "Your game's stats" (step 39, `crstats`), reached from a game's row in Your games (`&stats=<id>`): the
 * creator's numbers for that game from the server (`my_game_stats`, the caller's own games only), over the
 * last 7 or 28 days: the headline funnel (saw it, tapped Play, held past 20 s, came back), one or two plain
 * sentences of advice from the numbers, where players left as a bar chart (with the same numbers as a table),
 * and the rest as plain rows. A game the server has no numbers for says why (still a draft, only on this
 * device, in review, not accepted). Nothing here is the screen's one action: no pink.
 */
export const STATS_TITLE = 'Your game’s stats';
export const STATS_ENTRY = 'Stats';
export const STATS_BACK = 'Back to your games';
export const STATS_LOADING = 'Getting the numbers.';
export const STATS_FAILED = 'The numbers could not be loaded. Check your connection and try again.';
export const TRY_AGAIN = 'Try again';
export const PERIOD_LABEL = 'Period';
export const FUNNEL_LABEL = 'From seeing it to coming back';
export const ADVICE_TITLE = 'What to try';
export const CHART_TITLE = 'Where players left';
export const CHART_LINE = 'Runs players left before the end, by the second they left at.';
export const CHART_Y = 'Players who left';
export const CHART_X = 'Seconds into the run';
export const SHOW_TABLE = 'Show as a table';
export const MORE_TITLE = 'More numbers';

/** The title a game goes by here: the server's, else the draft's on this device. */
export function statsTitle(rows: readonly GameStats[], creation?: Creation): string {
  const fromServer = rows[0]?.title;
  if (fromServer) return fromServer;
  const draft = creation?.draft.title;
  return typeof draft === 'string' && draft.trim() ? draft : 'Untitled game';
}

type LoadState = { status: 'loading' } | { status: 'ready'; rows: GameStats[] } | { status: 'failed' };

export interface StatsProps {
  id: string;
  /** The game on this device, when it is here (its draft title and where it stands). */
  creation?: Creation;
  /** The server's numbers (null: none here, the game's empty state). */
  source: StatsSource | null;
  backLabel?: string;
  onBack: () => void;
  initialWindow?: StatsWindow;
  /** v1.2 step 1: to the editor from a game the checks did not publish. */
  onFix?: () => void;
}

/** v1.2 step 1: where publishing stands, on the stats screen too (the tag and one line). */
export const PUBLISH_STATE_COPY: Partial<Record<SubmissionState, { tag: string; line: string }>> = {
  checking: { tag: 'Checking', line: 'The server is checking the title, the words and the pictures.' },
  waiting: { tag: 'Waiting to check', line: 'It is checked and goes live once you’re back online.' },
  live: { tag: 'Live', line: 'Live for everyone. Its clip is recorded soon; until then its card shows the poster and the game itself.' },
  clip: { tag: 'Clip ready', line: 'Live for everyone, with its clip on the card.' },
  refused: { tag: 'Not published', line: 'It did not pass its checks.' },
};
export const FIX_AND_PUBLISH = 'Fix it and publish again';

export function Stats({ id, creation, source, backLabel = STATS_BACK, onBack, initialWindow = STATS_DEFAULT_WINDOW, onFix }: StatsProps) {
  const titleId = useId();
  const [load, setLoad] = useState<LoadState>(() => (source ? { status: 'loading' } : { status: 'ready', rows: [] }));
  const [attempt, setAttempt] = useState(0);
  const [days, setDays] = useState<StatsWindow>(initialWindow);
  // v2.0 step 22: how many games remix this one (the server's count; nothing shown until it answers, or if it cannot).
  const [remixes, setRemixes] = useState<RemixCounts | null>(null);
  const remixesId = useId();
  useEffect(() => {
    if (!source?.remixes) return;
    let live = true;
    source.remixes(id).then(
      (counts) => {
        if (live) setRemixes(counts);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [source, id, attempt]);

  useEffect(() => {
    if (!source) return;
    let live = true;
    setLoad({ status: 'loading' });
    source.game(id).then(
      (rows) => {
        if (live) setLoad({ status: 'ready', rows });
      },
      () => {
        if (live) setLoad({ status: 'failed' });
      },
    );
    return () => {
      live = false;
    };
  }, [source, id, attempt]);

  const rows = load.status === 'ready' ? load.rows : [];
  const title = statsTitle(rows, creation);
  const stats = statsFor(rows, id, days);
  const localState = creation ? (creation.submission?.state === 'refused' ? 'refused' : creation.published ? (creation.submission?.state ?? 'local') : 'draft') : undefined;
  const publishCopy = localState && localState !== 'draft' ? PUBLISH_STATE_COPY[localState] : undefined;
  const refusedLine = creation?.submission?.state === 'refused' ? (creation.submission.message ?? (creation.submission.reason ? PUBLISH_REASON_LINES[creation.submission.reason] : undefined)) : undefined;
  const empty: StatsEmpty | null = load.status !== 'ready' ? null : !rows.length ? emptyOf(localState) : !hasNumbers(rows) ? 'review' : null;
  const view = load.status === 'loading' ? 'loading' : load.status === 'failed' ? 'failed' : empty ? 'empty' : 'numbers';

  return (
    <div className="create__screen">
      <SubBack label={backLabel} onBack={onBack} name="Create" />
      <section className="grid create stats" aria-labelledby={titleId} data-testid="stats" data-view={view} data-game={id} data-window={days}>
        <div className="create__body stats__body">
          <div className="grid__head">
            <h2 className="grid__title" id={titleId} tabIndex={-1}>
              {STATS_TITLE}
            </h2>
            <p className="grid__line" data-testid="stats-game">
              {title}
              {stats && view === 'numbers' ? `. ${STATUS_LINES[stats.status]}` : null}
            </p>
            {publishCopy && localState ? (
              <div className="stats__state" data-testid="stats-state" data-state={localState}>
                <p className="stats__state-line">
                  <span className="tag stats__state-tag">{publishCopy.tag}</span> {refusedLine ?? publishCopy.line}
                </p>
                {localState === 'refused' && onFix && creation?.submission?.reason !== 'removed' ? (
                  <button type="button" className="btn btn--ghost stats__fix" data-testid="stats-fix" onClick={onFix}>
                    {FIX_AND_PUBLISH}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
          {view === 'loading' ? (
            <p className="stats__note" role="status" data-testid="stats-loading">
              {STATS_LOADING}
            </p>
          ) : null}
          {view === 'failed' ? (
            <div className="stats__problem" role="alert" data-testid="stats-failed">
              <p className="stats__problem-line">{STATS_FAILED}</p>
              <button type="button" className="btn btn--ghost stats__retry" data-testid="stats-retry" onClick={() => setAttempt((n) => n + 1)}>
                {TRY_AGAIN}
              </button>
            </div>
          ) : null}
          {view === 'empty' && empty ? (
            <div className="create__empty stats__empty diecut" data-testid="stats-empty" data-reason={empty}>
              <h3 className="stats__empty-title">{EMPTY_COPY[empty].title}</h3>
              <p className="stats__empty-line">{EMPTY_COPY[empty].line}</p>
            </div>
          ) : null}
          {view === 'numbers' && stats ? <Numbers stats={stats} days={days} onDays={setDays} /> : null}
          {remixes ? (
            <section className="stats__section stats__remixes" aria-labelledby={remixesId} data-testid="stats-remixes" data-remixes={remixes.remixes} data-direct={remixes.direct}>
              <h3 className="create__section-title stats__section-title" id={remixesId}>
                {REMIXES_TITLE}
              </h3>
              <p className="stats__advice" data-testid="stats-remixes-line">
                {remixesLine(remixes)}
              </p>
            </section>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function Numbers({ stats, days, onDays }: { stats: GameStats; days: StatsWindow; onDays: (days: StatsWindow) => void }) {
  const adviceId = useId();
  const chartId = useId();
  const moreId = useId();
  const chart = chartOf(stats.exits);
  const summary = chartSummary(chart);
  const advice = adviceFor(stats);
  return (
    <>
      <p className="stats__note" data-testid="stats-counted">
        {STATS_COUNTED_NOTE}
      </p>
      <div className="stats__windows" role="group" aria-label={PERIOD_LABEL} data-testid="stats-windows">
        {STATS_WINDOWS.map((window) => (
          <button key={window} type="button" className="mood stats__window" aria-pressed={window === days} data-window={window} onClick={() => onDays(window)}>
            {WINDOW_LABELS[window]}
          </button>
        ))}
      </div>

      <ol className="stats__funnel diecut" aria-label={FUNNEL_LABEL} data-testid="stats-funnel">
        {funnelOf(stats).map((step) => (
          <li key={step.id} className="stats__step" data-step={step.id} data-testid="funnel-step">
            <span className="stats__figure" data-testid="funnel-count">
              {figure(step.count)}
            </span>
            <span className="stats__label">{step.label}</span>
            {step.line ? (
              <span className={step.line === NOT_ENOUGH ? 'stats__share stats__share--wait' : 'stats__share'} data-testid="funnel-share">
                {step.line}
              </span>
            ) : null}
          </li>
        ))}
      </ol>

      <section className="stats__section" aria-labelledby={adviceId} data-testid="stats-advice">
        <h3 className="create__section-title stats__section-title" id={adviceId}>
          {ADVICE_TITLE}
        </h3>
        {advice.map((line) => (
          <p key={line} className="stats__advice" data-testid="advice-line">
            {line}
          </p>
        ))}
      </section>

      <section className="stats__section" aria-labelledby={chartId}>
        <h3 className="create__section-title stats__section-title" id={chartId}>
          {CHART_TITLE}
        </h3>
        <p className="stats__line">{CHART_LINE}</p>
        <figure className="stats__chart" data-testid="stats-chart" data-max={chart.max}>
          <div className="stats__plot" aria-hidden="true">
            <p className="stats__axis stats__axis--y">{CHART_Y}</p>
            <div className="stats__y-ticks">
              <span className="stats__tick">{figure(chart.max)}</span>
              <span className="stats__tick">0</span>
            </div>
            <svg className="stats__bars" viewBox={`0 0 ${chart.bars.length * 10} 100`} preserveAspectRatio="none" focusable="false">
              {chart.bars.map((bar, i) =>
                bar.left > 0 ? (
                  <rect key={bar.from} className="stats__bar" data-testid="chart-bar" data-bucket={bar.from} data-left={bar.left} x={i * 10 + 0.7} y={100 - bar.share * 100} width={8.6} height={bar.share * 100}>
                    <title>{`${bar.words}: ${figure(bar.left)} left`}</title>
                  </rect>
                ) : null,
              )}
            </svg>
            <ol className="stats__x-ticks">
              {chart.bars.map((bar) => (
                <li key={bar.from} className="stats__tick">
                  {bar.label}
                </li>
              ))}
            </ol>
            <p className="stats__axis stats__axis--x">{CHART_X}</p>
          </div>
          <figcaption className="stats__caption" data-testid="chart-summary">
            {summary}
          </figcaption>
        </figure>
        <details className="stats__details" data-testid="stats-table-toggle">
          <summary className="stats__summary">{SHOW_TABLE}</summary>
          <table className="stats__table" data-testid="stats-table">
            <caption className="stats__table-caption">Runs that ended, by the second they ended at ({WINDOW_LABELS[stats.days].toLowerCase()})</caption>
            <thead>
              <tr>
                <th scope="col">{CHART_X}</th>
                <th scope="col">Left early</th>
                <th scope="col">Game over</th>
              </tr>
            </thead>
            <tbody>
              {chart.bars.map((bar) => (
                <tr key={bar.from} data-bucket={bar.from}>
                  <th scope="row">{bar.words}</th>
                  <td className="num">{figure(bar.left)}</td>
                  <td className="num">{figure(bar.over)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>

      <section className="stats__section" aria-labelledby={moreId}>
        <h3 className="create__section-title stats__section-title" id={moreId}>
          {MORE_TITLE}
        </h3>
        <dl className="stats__more" data-testid="stats-more">
          {otherNumbers(stats).map((line) => (
            <div key={line.id} className="stats__row" data-stat={line.id}>
              <dt className="stats__row-label">{line.label}</dt>
              <dd className={line.value === NOT_ENOUGH ? 'stats__row-value stats__share--wait' : 'stats__row-value'}>{line.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
