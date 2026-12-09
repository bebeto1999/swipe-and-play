import { useEffect, useId, useState } from 'react';
import { BarsIcon, ClockIcon, StarIcon } from '../feed/icons';
import { STATUS_COPY, YOUR_GAMES_COPY, adviceFor, numberLines, type Advice, type GameReactions, type Reactions, type ReactionsSource, type TypicalRates } from './reactions';
import '../styles/your-games.css';

/**
 * "Your games" on the Create tab's root, for an account (the owner's polish plan, point 4, 2026-12-09): each of the
 * creator's own games as a glass card, its title (and a tag when it is not live), its five numbers in plain words (saw it,
 * started it, kept playing past 20 s, left within 5 s, played again: the count, its share, and the typical game's share),
 * then one to three lines of advice (`adviceFor`): a tip by the cyan bars, praise by the win star, or by a muted clock when
 * advice comes (too few players met the game yet). The numbers come from `my_games_reactions` (`reactions.ts`); a server without that
 * function leaves the whole section out, a failed load says so with Try again.
 */
type State = { status: 'loading' } | { status: 'ready'; answer: Reactions } | { status: 'failed' } | { status: 'missing' };

export interface YourGamesProps {
  source: ReactionsSource;
}

export function YourGames({ source }: YourGamesProps) {
  const headId = useId();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    source.load().then(
      (answer) => {
        if (live) setState(answer ? { status: 'ready', answer } : { status: 'missing' });
      },
      () => {
        if (live) setState({ status: 'failed' });
      },
    );
    return () => {
      live = false;
    };
  }, [source, attempt]);

  if (state.status === 'missing') return null;
  const answer = state.status === 'ready' ? state.answer : null;

  return (
    <section className="create__section your-games" aria-labelledby={headId} data-testid="your-games" data-view={state.status}>
      <h3 className="create__section-title" id={headId}>
        {YOUR_GAMES_COPY.title}
      </h3>
      {answer && answer.games.length ? (
        <p className="create__hint" data-testid="your-games-line">
          {answer.typical.from === 'games' ? YOUR_GAMES_COPY.line(answer.days) : YOUR_GAMES_COPY.lineDefaults(answer.days)}
        </p>
      ) : null}
      {state.status === 'loading' ? (
        <p className="create__hint" role="status" data-testid="your-games-loading">
          {YOUR_GAMES_COPY.loading}
        </p>
      ) : null}
      {state.status === 'failed' ? (
        <div className="your-games__problem" role="alert" data-testid="your-games-failed">
          <p className="create__error">{YOUR_GAMES_COPY.failed}</p>
          <button type="button" className="btn btn--ghost your-games__retry" data-testid="your-games-retry" onClick={() => setAttempt((n) => n + 1)}>
            {YOUR_GAMES_COPY.tryAgain}
          </button>
        </div>
      ) : null}
      {answer && !answer.games.length ? (
        <p className="create__empty-line" data-testid="your-games-empty">
          {YOUR_GAMES_COPY.empty}
        </p>
      ) : null}
      {answer && answer.games.length ? (
        <ol className="your-games__list" role="list" aria-labelledby={headId}>
          {answer.games.map((game) => (
            <GameCard key={game.game} game={game} typical={answer.typical} minPlayers={answer.minPlayers} />
          ))}
        </ol>
      ) : null}
    </section>
  );
}

function GameCard({ game, typical, minPlayers }: { game: GameReactions; typical: TypicalRates; minPlayers: number }) {
  const status = game.status === 'published' ? null : STATUS_COPY[game.status];
  const advice = adviceFor(game, typical, minPlayers);
  return (
    <li className="your-games__game" data-testid="your-game" data-game={game.game} data-status={game.status}>
      <div className="your-games__head">
        <h4 className="your-games__title">
          {game.title}
        </h4>
        {status ? (
          <span className="tag tag--outline your-games__tag" data-testid="your-game-status">
            {status.tag}
          </span>
        ) : null}
      </div>
      {status ? <p className="your-games__status-line">{status.line}</p> : null}
      <dl className="your-games__numbers">
        {numberLines(game, typical).map((line) => (
          <div key={line.id} className="your-games__number" data-testid="your-game-number" data-number={line.id}>
            <dt className="your-games__label">{line.label}</dt>
            <dd className="your-games__value">
              <span className="your-games__count">{line.count}</span>
              {line.share ? <span className="your-games__share">{line.share}</span> : null}
              {line.typical ? <span className="your-games__typical">{line.typical}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
      <h5 className="visually-hidden">{YOUR_GAMES_COPY.adviceTitle}</h5>
      <ul className="your-games__tips" role="list">
        {advice.map((item) => (
          <AdviceLine key={item.id} item={item} />
        ))}
      </ul>
    </li>
  );
}

function AdviceLine({ item }: { item: Advice }) {
  return (
    <li className={`your-games__tip your-games__tip--${item.tone}`} data-testid="your-game-advice" data-advice={item.id} data-tone={item.tone}>
      <span className="your-games__tip-icon" aria-hidden="true">
        {item.tone === 'praise' ? <StarIcon width={16} height={16} /> : item.tone === 'wait' ? <ClockIcon width={16} height={16} /> : <BarsIcon width={16} height={16} />}
      </span>
      <span className="your-games__tip-text">{item.text}</span>
    </li>
  );
}
