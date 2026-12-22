import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { BarsIcon, BinIcon, ClockIcon, FeedIcon, HiddenIcon, StarIcon } from '../feed/icons';
import { GameCover } from './GameCover';
import { COVER_COPY, type GameLook, type GameLooks, type LooksByGame } from './gameLooks';
import type { SubmitAccess } from './submissions';
import { GAME_ACTIONS_COPY, type ActionProblem, type GameActions } from './gameActions';
import { STATUS_COPY, YOUR_GAMES_COPY, adviceFor, numberLines, type Advice, type GameReactions, type ReactionStatus, type Reactions, type ReactionsSource, type TypicalRates } from './reactions';
import '../styles/your-games.css';

/**
 * "Your games" on the Create tab's root, for an account (the owner's polish plan, point 4, 2026-12-09): each of the
 * creator's own games as a glass card, its title (and a tag when it is not live), its five numbers in plain words (saw it,
 * started it, kept playing past 20 s, left within 5 s, played again: the count, its share, and the typical game's share),
 * then one to three lines of advice (`adviceFor`): a tip by the cyan bars, praise by the win star, or by a muted clock when
 * advice comes (too few players met the game yet). The numbers come from `my_games_reactions` (`reactions.ts`); a server without that
 * function leaves the whole section out, a failed load says so with Try again.
 * 2026-12-16 (`gameActions.ts`): with `actions`, each card ends with what its creator may do with it: Hide (a game in the
 * feed) or Show again (a game they hid), and Delete, which asks once, in plain words, that it cannot be undone. A game a
 * report holds or the owner took down offers Delete alone. A hidden game says so under its tag; a deleted one leaves the
 * list, and a line says it went.
 * 2026-12-22 (`GameCover.tsx`): with `looks`, each card starts with the picture players see on the creator's page, and Add
 * a screenshot; for players of 16 and over (`coverAccess`, the photo rule), a younger one is told when it opens.
 */
type State = { status: 'loading' } | { status: 'ready'; answer: Reactions } | { status: 'failed' } | { status: 'missing' };

export interface YourGamesProps {
  source: ReactionsSource;
  /** 2026-12-16: Hide, Show again and Delete on each card; none: the cards show no actions. */
  actions?: GameActions | null;
  /** 2026-12-22: each game's screenshot; none: the cards show no picture. */
  looks?: GameLooks | null;
  /** Who may add a screenshot: the upload rule (16 and over). */
  coverAccess?: SubmitAccess;
}

export function YourGames({ source, actions = null, looks = null, coverAccess = 'unknown' }: YourGamesProps) {
  const headId = useId();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // A game that left the list (deleted, or found gone): the line that says so, focused so a screen reader hears it.
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  // The screenshots come on their own: the numbers never wait for them, and without them the cards are as before.
  const [pictures, setPictures] = useState<LooksByGame | null>(null);
  useEffect(() => {
    if (!looks) return;
    let live = true;
    void looks.load().then((found) => {
      if (live) setPictures(found);
    });
    return () => {
      live = false;
    };
  }, [looks, attempt]);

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

  useEffect(() => {
    if (notice) noticeRef.current?.focus({ preventScroll: true });
  }, [notice]);

  if (state.status === 'missing') return null;
  const answer = state.status === 'ready' ? state.answer : null;

  const update = (game: string, change: ReactionStatus | 'gone') =>
    setState((now) => {
      if (now.status !== 'ready') return now;
      const games = change === 'gone' ? now.answer.games.filter((g) => g.game !== game) : now.answer.games.map((g) => (g.game === game ? { ...g, status: change } : g));
      return { status: 'ready', answer: { ...now.answer, games } };
    });
  const leave = (game: GameReactions, line: string) => {
    const cover = pictures?.get(game.game)?.cover;
    if (cover && looks) void looks.forget(cover);
    update(game.game, 'gone');
    setNotice(line);
  };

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
      {notice ? (
        <p ref={noticeRef} className="your-games__notice" role="status" tabIndex={-1} data-testid="your-games-notice">
          {notice}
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
            <GameCard
              key={game.game}
              game={game}
              typical={answer.typical}
              minPlayers={answer.minPlayers}
              actions={actions}
              look={pictures && (pictures.get(game.game) ?? { cover: null, picture: null })}
              looks={looks}
              coverAccess={coverAccess}
              onCover={(cover) => setPictures((now) => new Map(now ?? []).set(game.game, { picture: now?.get(game.game)?.picture ?? null, cover }))}
              onStatus={(status) => {
                setNotice(null);
                update(game.game, status);
              }}
              onDeleted={() => leave(game, GAME_ACTIONS_COPY.deleted(game.title))}
              onGone={() => leave(game, GAME_ACTIONS_COPY.gone)}
            />
          ))}
        </ol>
      ) : null}
    </section>
  );
}

interface GameCardProps {
  game: GameReactions;
  typical: TypicalRates;
  minPlayers: number;
  actions: GameActions | null;
  look: GameLook | null;
  looks: GameLooks | null;
  coverAccess: SubmitAccess;
  onCover: (cover: string | null) => void;
  onStatus: (status: ReactionStatus) => void;
  onDeleted: () => void;
  onGone: () => void;
}

function GameCard({ game, typical, minPlayers, actions, look, looks, coverAccess, onCover, onStatus, onDeleted, onGone }: GameCardProps) {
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
      {looks && look && coverAccess === 'allowed' && (game.status === 'published' || game.status === 'private' || look.cover) ? <GameCover game={game.game} title={game.title} look={look} looks={looks} onCover={onCover} onGone={onGone} /> : null}
      {looks && look && coverAccess === 'teen' ? <p className="your-games__cover-line" data-testid="your-game-cover-teen">{COVER_COPY.teen}</p> : null}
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
      {actions ? <CardActions game={game} actions={actions} onStatus={onStatus} onDeleted={onDeleted} onGone={onGone} /> : null}
    </li>
  );
}

type Busy = 'hide' | 'show' | 'delete' | null;

/** Hide or Show again, and Delete with its one question; a problem line when one did not work. */
function CardActions({ game, actions, onStatus, onDeleted, onGone }: Pick<GameCardProps, 'game' | 'onStatus' | 'onDeleted' | 'onGone'> & { actions: GameActions }) {
  const confirmId = useId();
  const [busy, setBusy] = useState<Busy>(null);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<ActionProblem | null>(null);
  // Where the focus goes back: the toggle after Hide or Show again (the button changes), Delete after Keep it.
  const [focus, setFocus] = useState<'toggle' | 'delete' | 'keep' | null>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  // Set on every mount: React's StrictMode (dev builds) runs the cleanup once between two mounts.
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  useEffect(() => {
    if (!focus) return;
    const target = focus === 'toggle' ? toggleRef.current ?? deleteRef.current : focus === 'delete' ? deleteRef.current : keepRef.current;
    target?.focus({ preventScroll: true });
    setFocus(null);
  }, [focus, confirming, game.status]);

  const toggle = async (what: 'hide' | 'show') => {
    if (busy) return;
    setBusy(what);
    setProblem(null);
    const result = what === 'hide' ? await actions.hide(game.game) : await actions.show(game.game);
    if (!live.current) return;
    setBusy(null);
    if (result.ok && result.status !== 'deleted') {
      onStatus(result.status);
      setFocus('toggle');
    } else if (!result.ok && result.problem === 'gone') onGone();
    else setProblem(result.ok ? 'failed' : result.problem);
  };

  const remove = async () => {
    if (busy) return;
    setBusy('delete');
    setProblem(null);
    const result = await actions.remove(game.game);
    if (!live.current) return;
    setBusy(null);
    if (result.ok) onDeleted();
    else if (result.problem === 'gone') onGone();
    else setProblem(result.problem);
  };

  const ask = () => {
    setProblem(null);
    setConfirming(true);
    setFocus('keep');
  };
  const cancel = () => {
    if (busy) return;
    setConfirming(false);
    setFocus('delete');
  };
  const onConfirmKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    cancel();
  };

  return (
    <div className="your-games__manage" data-testid="your-game-actions">
      {confirming ? (
        <div className="your-games__confirm" role="group" aria-labelledby={confirmId} data-testid="your-game-confirm" onKeyDown={onConfirmKey}>
          <h5 className="your-games__confirm-title" id={confirmId}>
            {GAME_ACTIONS_COPY.confirmTitle(game.title)}
          </h5>
          <p className="your-games__confirm-line">{GAME_ACTIONS_COPY.confirmLine}</p>
          <div className="your-games__actions">
            <button ref={keepRef} type="button" className="btn btn--ghost your-games__action" data-testid="your-game-keep" onClick={cancel} disabled={busy !== null}>
              {GAME_ACTIONS_COPY.confirmNo}
            </button>
            <button type="button" className="btn btn--ghost your-games__action your-games__danger" data-testid="your-game-delete-yes" onClick={() => void remove()} disabled={busy !== null}>
              {busy === 'delete' ? GAME_ACTIONS_COPY.deleting : GAME_ACTIONS_COPY.confirmYes}
            </button>
          </div>
        </div>
      ) : (
        <div className="your-games__actions">
          {game.status === 'published' ? (
            <button ref={toggleRef} type="button" className="btn btn--ghost your-games__action" data-testid="your-game-hide" onClick={() => void toggle('hide')} disabled={busy !== null}>
              <HiddenIcon width={18} height={18} />
              {busy === 'hide' ? GAME_ACTIONS_COPY.hiding : GAME_ACTIONS_COPY.hide}
            </button>
          ) : null}
          {game.status === 'private' ? (
            <button ref={toggleRef} type="button" className="btn btn--ghost your-games__action" data-testid="your-game-show" onClick={() => void toggle('show')} disabled={busy !== null}>
              <FeedIcon width={18} height={18} />
              {busy === 'show' ? GAME_ACTIONS_COPY.showing : GAME_ACTIONS_COPY.show}
            </button>
          ) : null}
          <button ref={deleteRef} type="button" className="btn btn--ghost your-games__action your-games__danger" data-testid="your-game-delete" onClick={ask} disabled={busy !== null}>
            <BinIcon width={18} height={18} />
            {GAME_ACTIONS_COPY.delete}
          </button>
        </div>
      )}
      {problem ? (
        <p className="create__error" role="alert" data-testid="your-game-problem">
          {GAME_ACTIONS_COPY[problem]}
        </p>
      ) : null}
    </div>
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
