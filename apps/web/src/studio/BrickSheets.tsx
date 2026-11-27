import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { TITLE_MAX_CHARS, type Brick, type Card, type Deck } from '@sap/deck';
import { REPORT_REASONS, type ReportReason } from '@sap/shared';
import { CloseIcon } from '../feed/icons';
import { BRICK_WORDS, brickChoices, brickSentence, brickTitleOf, creditLine, makeBrick, type BrickCredit } from './brick';
import { SHELF_COPY, brickProblem, newBrickId, publishBrick, reportBrick, reportedIds, shelfLine, type BrickShelf, type BrickSync, type ShelfBrick, type ShelfEntry } from './shelf';
import { REMIX_COPY, asBrickRemix, type BrickRemixSource } from './remix';
import { RemixCredit } from '../social/RemixCredit';

/**
 * Brick Maker and the brick shelf on Studio's world (v2.0 step 15, `e2brick`; the look in `design.md` "Studio"): under the
 * world's chips a "Bricks" group (Make a brick · Drop in a brick, and the game's credits), and the two sheets it opens over
 * the world, the tray's build (paper-3, LEVEL, not modal):
 *
 * - Make a brick: the game's things as chips (pick one or more), the card's rule cards as the timeline's rows (one that goes
 *   to a card or starts a spawner stays in the game, faded), what comes along, Name it, "Reads as", and one ghost, "Put it
 *   on the shelf" (the names and the brick's check on the phone; then on this device's shelf at once, and for an account on
 *   the shelf for everyone through the publish function's brick branch);
 * - Drop in a brick: "Your bricks" (this device's, each with where it stands) and "On the shelf" (everyone's, with whose it
 *   is); a pick drops it into the game on the card the world shows, as one edit; a brick from the shelf is credited. Since
 *   v2.0 step 16 a brick on the shelf that is not the creator's own has a Report button beside it: the reasons as chips,
 *   Send report, and the brick is off this device's shelf at once (the server's first report pulls it for everyone).
 */
export const BRICK_COPY = {
  group: 'Bricks',
  groupLine: 'A brick is a few things with their stickers and rule cards, kept to drop into any game.',
  make: 'Make a brick',
  drop: 'Drop in a brick',
  credits: (line: string) => `Made with ${line}.`,
  makeLine: 'Pick what goes in it. Their stickers, rules and modes come along.',
  things: 'Things',
  moments: 'Rule cards on this card',
  noMoments: 'This card has no rule cards.',
  staysLine: 'Faded rule cards go to a card or start a spawner, so they stay in this game.',
  along: (names: string) => `Comes along: ${names}.`,
  left: (n: number) => `${n === 1 ? 'One rule' : `${n} rules`} that ${n === 1 ? 'needs' : 'need'} a card ${n === 1 ? 'stays' : 'stay'} in this game.`,
  nameIt: 'Name it',
  readsAs: 'Reads as:',
  put: 'Put it on the shelf',
  checking: 'Checking…',
  made: (title: string) => `${title} is made.`,
  seeShelf: 'See the shelf',
  done: 'Done',
  close: 'Close',
  shelf: 'The brick shelf',
  shelfLine: (card: string) => `Pick a brick to drop into this game. It lands on ${card}.`,
  yours: 'Your bricks',
  noYours: 'None yet. Make one from things in any of your games.',
  everyone: 'On the shelf',
  looking: 'Looking at the shelf…',
  noShelf: 'Nothing from anyone else on the shelf yet.',
  offline: 'The shelf for everyone can’t be reached right now. Your own bricks still drop in.',
  closed: 'Bricks other people put on the shelf show up here.',
  by: (creator: string) => `by ${creator}`,
  dropped: (title: string, card: string) => `${title} is in this game now, on ${card}.`,
  // v2.0 step 16: reporting a brick of the shelf for everyone.
  report: 'Report',
  reportName: (title: string) => `Report ${title}`,
  reportTitle: (title: string) => `Report ${title}?`,
  reportLine: 'It comes off the shelf for everyone while it’s looked at. Nobody sees who reported it.',
  reportWhy: 'What’s wrong with it?',
  reportSend: 'Send report',
  reportCancel: 'Cancel',
  reportPick: 'Pick what’s wrong first.',
  reported: (title: string) => `Thanks. ${title} is off the shelf while it’s looked at.`,
  reportWaiting: (title: string) => `Thanks. ${title} is off your shelf. The report goes when you’re online and open Studio again.`,
  // v2.0 step 22: remixing a brick from the shelf.
  remix: 'Remix',
  remixName: (title: string) => `Remix ${title}`,
  remixNo: (title: string) => `Its maker keeps ${title} as it is: it can’t be remixed. You can still drop it in.`,
  remixing: (title: string, creator: string) => `Remixing ${title} by ${creator}: it’s in this game now. Change it, then Make a brick to put your version on the shelf.`,
  remixMakeLine: 'Your version goes on the shelf with their name on it.',
} as const;

/** v2.0 step 16: the report sheet's reasons in a brick's words (a brick is not a game: "Copies someone else’s work"). */
export const BRICK_REPORT_LABELS: Readonly<Record<ReportReason, string>> = {
  broken: 'Broken or won’t drop in',
  scary: 'Scary or violent',
  hateful: 'Rude or hateful',
  sexual: 'Sexual',
  copied: 'Copies someone else’s work',
  other: 'Something else',
};

const escapeCloses = (onClose: () => void) => (event: KeyboardEvent<HTMLElement>) => {
  if (event.key !== 'Escape') return;
  event.stopPropagation();
  onClose();
};

function SheetHead({ id, title, onClose, testId }: { id: string; title: string; onClose: () => void; testId: string }) {
  return (
    <div className="partsheet__head">
      <h3 className="partsheet__title" id={`${id}-title`}>
        {title}
      </h3>
      <button type="button" className="partsheet__close" aria-label={BRICK_COPY.close} data-testid={testId} onClick={onClose}>
        <CloseIcon width={20} height={20} />
      </button>
    </div>
  );
}

/** Under the world's chips: Make a brick · Drop in a brick, and the game's credits for the bricks it took parts from. */
export function BricksSection({ deck, open, onMake, onDrop, remixing = null }: { deck: Deck; open: string | null; onMake: () => void; onDrop: () => void; remixing?: BrickRemixSource | null }) {
  const id = useId();
  const credits = creditLine(deck);
  return (
    <div className="quick__group studio__bricks" role="group" aria-labelledby={id} data-testid="studio-bricks">
      <span className="quick__feel-name" id={id}>
        {BRICK_COPY.group}
      </span>
      <p className="create__hint">{BRICK_COPY.groupLine}</p>
      <div className="studio__pair">
        <button type="button" className="btn btn--ghost" aria-expanded={open === 'brick'} data-testid="brick-make" onClick={onMake}>
          {BRICK_COPY.make}
        </button>
        <button type="button" className="btn btn--ghost" aria-expanded={open === 'shelf'} data-testid="brick-drop" onClick={onDrop}>
          {BRICK_COPY.drop}
        </button>
      </div>
      {credits ? (
        <p className="studio__credits" data-testid="brick-credits">
          {BRICK_COPY.credits(credits)}
        </p>
      ) : null}
      {remixing ? (
        // v2.0 step 22: a shelf brick being remixed in this game (until its remix goes on the shelf).
        <p className="create__hint" data-testid="brick-remixing" data-brick={remixing.id}>
          {BRICK_COPY.remixing(remixing.title, remixing.creator)}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Make a brick: pick things and rule cards on the card the world shows, name it, put it on the shelf. `start` is what is
 * picked when it opens (the dev and lint seed).
 */
export function BrickSheet({ deck, card, shelf, sync, creator, start, random, onSeeShelf, onClose, remixOf = null, onMade }: { deck: Deck; card: Card; shelf: BrickShelf; sync: BrickSync | null; creator: string; start?: { things: string[]; moments: number[] }; random?: () => number; onSeeShelf: () => void; onClose: () => void; remixOf?: BrickRemixSource | null; onMade?: (brick: Brick) => void }) {
  const id = useId();
  const nameId = useId();
  const panel = useRef<HTMLElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const choices = useMemo(() => brickChoices(deck, card), [deck, card]);
  const [things, setThings] = useState<string[]>(() => start?.things ?? []);
  const [moments, setMoments] = useState<number[]>(() => start?.moments ?? []);
  const [named, setNamed] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [made, setMade] = useState<ShelfEntry | null>(null);
  // v2.0 step 22: the brick's own "no remix" (open by default).
  const [noRemix, setNoRemix] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    panel.current?.querySelector<HTMLElement>('[data-testid="brick-thing"]')?.focus({ preventScroll: true });
    return () => void (mounted.current = false);
  }, []);
  const name = named ?? (things.length ? brickTitleOf(deck, things) : '');
  const draft = useMemo(() => (things.length ? makeBrick(deck, card, { things, moments }, { id: 'b-preview', title: name, creator }) : null), [deck, card, things, moments, name, creator]);
  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  const pick = (change: () => void) => {
    change();
    setRefused(null);
    setMade(null);
  };

  const put = async () => {
    if (checking) return;
    const result = makeBrick(deck, card, { things, moments }, { id: newBrickId(random), title: name, creator });
    if (!result.ok) return setRefused(result.message);
    // v2.0 step 22: a remix of a shelf brick is credited to it; the maker's own "no remix" goes with it.
    const credited = remixOf ? asBrickRemix(result.brick, remixOf) : result.brick;
    const brick: Brick = noRemix ? { ...credited, noRemix: true } : credited;
    // On the phone first (nothing kept or sent on a refusal): another game's name, the brick's whole check.
    const problem = brickProblem(brick);
    if (problem) {
      setRefused(problem.message);
      if (problem.reason === 'title') nameInput.current?.focus({ preventScroll: true });
      return;
    }
    setRefused(null);
    shelf.add(brick);
    onMade?.(brick);
    setChecking(true);
    setMade(shelf.get(brick.brick) ?? null);
    const done = await publishBrick(shelf, brick.brick, sync);
    if (!mounted.current) return;
    setChecking(false);
    setMade(done ?? null);
  };

  return (
    <section ref={panel} className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="brick-sheet" data-card={card.id} onKeyDown={escapeCloses(onClose)}>
      <SheetHead id={id} title={BRICK_COPY.make} onClose={onClose} testId="brick-close" />
      <p className="create__hint">{BRICK_COPY.makeLine}</p>
      {remixOf ? (
        <div className="studio__remix" data-testid="brick-remix-of">
          <RemixCredit remix={{ of: remixOf.id, chain: [...(remixOf.remix?.chain ?? []), { id: remixOf.id, creator: remixOf.creator, title: remixOf.title }] }} noun="brick" testId="brick-remix-credit" />
          <p className="create__hint">{BRICK_COPY.remixMakeLine}</p>
        </div>
      ) : null}
      <div className="tray__row" role="group" aria-labelledby={`${id}-things`}>
        <span className="quick__feel-name" id={`${id}-things`}>
          {BRICK_COPY.things}
        </span>
        <div className="quick__row quick__row--wrap">
          {choices.things.map((t) => (
            <button key={t.id} type="button" className="mood" aria-pressed={things.includes(t.id)} data-testid="brick-thing" data-thing={t.id} onClick={() => pick(() => setThings((was) => toggle(was, t.id)))}>
              {t.name}
            </button>
          ))}
        </div>
      </div>
      <div className="tray__row" role="group" aria-labelledby={`${id}-moments`}>
        <span className="quick__feel-name" id={`${id}-moments`}>
          {BRICK_COPY.moments}
        </span>
        {choices.moments.length ? (
          <ol className="moment__list" role="list" aria-labelledby={`${id}-moments`}>
            {choices.moments.map((m) => (
              <li key={m.index}>
                <button type="button" className="moment__row" aria-pressed={moments.includes(m.index)} disabled={!m.fits} data-testid="brick-moment" data-index={m.index} onClick={() => pick(() => setMoments((was) => toggle(was, m.index)))}>
                  <span className="moment__at">{m.at}</span>
                  <span className="moment__text">{m.sentence}</span>
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="create__empty-line">{BRICK_COPY.noMoments}</p>
        )}
        {choices.moments.some((m) => !m.fits) ? <p className="create__hint">{BRICK_COPY.staysLine}</p> : null}
      </div>
      {draft?.ok && (draft.along.length || draft.left) ? (
        <p className="create__hint" data-testid="brick-along">
          {[draft.along.length ? BRICK_COPY.along(draft.along.join(', ')) : '', draft.left ? BRICK_COPY.left(draft.left) : ''].filter(Boolean).join(' ')}
        </p>
      ) : null}
      <div className="create__field create__field--text" data-testid="field" data-field="brick-title">
        <label className="create__label" htmlFor={nameId}>
          {BRICK_COPY.nameIt}
        </label>
        <input
          ref={nameInput}
          id={nameId}
          className="create__input"
          type="text"
          value={name}
          maxLength={TITLE_MAX_CHARS}
          autoComplete="off"
          data-testid="brick-name"
          onChange={(event) => {
            setNamed(event.target.value);
            setRefused(null);
            setMade(null);
          }}
        />
      </div>
      <p className="studio__reads" data-testid="brick-reads">
        <span className="studio__reads-label">{BRICK_COPY.readsAs}</span> {draft?.ok ? `${brickSentence(draft.brick)}.` : BRICK_WORDS.pickOne}
      </p>
      <div className="quick__feel" role="group" aria-labelledby={`${id}-remix`} data-testid="brick-remix-flag" data-no={noRemix ? 'true' : 'false'}>
        <span className="quick__feel-name" id={`${id}-remix`}>
          {REMIX_COPY.flag}
        </span>
        <div className="quick__row quick__row--wrap">
          <button type="button" className="mood" aria-pressed={!noRemix} data-key="open" onClick={() => pick(() => setNoRemix(false))}>
            {REMIX_COPY.flagOpen}
          </button>
          <button type="button" className="mood" aria-pressed={noRemix} data-key="no" onClick={() => pick(() => setNoRemix(true))}>
            {REMIX_COPY.flagNo}
          </button>
        </div>
      </div>
      {refused ? (
        <p className="create__hint studio__refused" role="status" data-testid="studio-refused">
          {refused}
        </p>
      ) : null}
      {made ? (
        <p className="studio__reads" role="status" data-testid="brick-made" data-state={made.submission?.state ?? 'device'}>
          {checking ? `${BRICK_COPY.made(made.brick.title)} ${SHELF_COPY.checking}` : made.submission?.state === 'live' ? shelfLine(made) : `${BRICK_COPY.made(made.brick.title)} ${shelfLine(made)}`}
        </p>
      ) : null}
      {made && !checking ? (
        <div className="studio__pair">
          <button type="button" className="btn btn--ghost" data-testid="brick-see-shelf" onClick={onSeeShelf}>
            {BRICK_COPY.seeShelf}
          </button>
          <button type="button" className="btn btn--ghost" data-testid="brick-done" onClick={onClose}>
            {BRICK_COPY.done}
          </button>
        </div>
      ) : (
        <button type="button" className="btn btn--ghost studio__done" aria-disabled={checking || !things.length ? 'true' : undefined} data-testid="brick-put" data-state={checking ? 'checking' : undefined} onClick={() => void (things.length ? put() : setRefused(BRICK_WORDS.pickOne))}>
          {checking ? BRICK_COPY.checking : BRICK_COPY.put}
        </button>
      )}
    </section>
  );
}

/** What the shelf for everyone holds when the sheet asks: loading, the rows, none to ask (no server), or out of reach. */
type Everyone = { state: 'looking' } | { state: 'ready'; bricks: ShelfBrick[] } | { state: 'closed' } | { state: 'offline' };

/** Drop in a brick: this device's bricks, then the shelf for everyone; a pick drops it on the card the world shows. */
export function ShelfSheet({ cardName, shelf, sync, me, refused, dropped, onDrop, onClose, seedReport, onRemix }: { cardName: string; shelf: BrickShelf; sync: BrickSync | null; me?: string; refused: string | null; dropped: { title: string } | null; onDrop: (brick: Brick, credit: BrickCredit | null) => void; onClose: () => void; seedReport?: boolean; onRemix?: (row: ShelfBrick) => void }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const yours = shelf.list();
  // v2.0 step 16: the brick being reported (its reasons open under its row), and the last report's line.
  const [reporting, setReporting] = useState<{ id: string; reason: ReportReason | null; ask: boolean } | null>(null);
  const [reported, setReported] = useState<{ title: string; state: 'sent' | 'waiting' } | null>(null);
  const [hidden, setHidden] = useState(() => reportedIds(shelf));
  // v2.0 step 22: a brick whose maker said no remix, tapped: why (nothing opens).
  const [noRemix, setNoRemix] = useState<string | null>(null);
  const [everyone, setEveryone] = useState<Everyone>(() => (sync ? { state: 'looking' } : { state: 'closed' }));
  useEffect(() => {
    if (!sync) return;
    let live = true;
    sync.shelf().then(
      (bricks) => live && setEveryone({ state: 'ready', bricks }),
      () => live && setEveryone({ state: 'offline' }),
    );
    return () => void (live = false);
  }, [sync]);
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[data-testid="shelf-brick"], [data-testid="shelf-close"]')?.focus({ preventScroll: true });
  }, []);
  const own = new Set(yours.map((e) => e.id));
  const others = everyone.state === 'ready' ? everyone.bricks.filter((b) => !own.has(b.brick.brick) && !hidden.has(b.brick.brick)) : [];
  // The lint's and dev's seed (`&shelfreport=seed`): the first brick of someone else's opens its report.
  const seeded = useRef(false);
  useEffect(() => {
    if (!seedReport || seeded.current || !others[0]) return;
    seeded.current = true;
    setReporting({ id: others[0].brick.brick, reason: null, ask: false });
  }, [seedReport, others]);
  const canReport = (row: ShelfBrick) => !!sync?.report && row.creator !== me;
  const send = async (row: ShelfBrick) => {
    if (!reporting || reporting.id !== row.brick.brick) return;
    if (!reporting.reason) return setReporting({ ...reporting, ask: true });
    const reason = reporting.reason;
    setHidden((was) => new Set([...was, row.brick.brick]));
    setReporting(null);
    const done = await reportBrick(shelf, row.brick.brick, reason, sync);
    setReported({ title: row.brick.title, state: done.state });
  };
  return (
    <section ref={panel} className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="shelf-sheet" onKeyDown={escapeCloses(onClose)}>
      <SheetHead id={id} title={BRICK_COPY.shelf} onClose={onClose} testId="shelf-close" />
      <p className="create__hint">{BRICK_COPY.shelfLine(cardName)}</p>
      <div className="tray__row" role="group" aria-labelledby={`${id}-yours`}>
        <span className="quick__feel-name" id={`${id}-yours`}>
          {BRICK_COPY.yours}
        </span>
        {yours.length ? (
          <div className="teach__lessons">
            {yours.map((entry) => (
              <button key={entry.id} type="button" className="teach__lesson" data-testid="shelf-brick" data-brick={entry.id} data-from="yours" onClick={() => onDrop(entry.brick, null)}>
                <span className="teach__name">{entry.brick.title}</span>
                <span className="teach__line">
                  {brickSentence(entry.brick)} · {SHELF_COPY.states[entry.submission?.state ?? 'local']}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="create__empty-line" data-testid="shelf-none">
            {BRICK_COPY.noYours}
          </p>
        )}
      </div>
      <div className="tray__row" role="group" aria-labelledby={`${id}-everyone`} data-testid="shelf-everyone" data-state={everyone.state}>
        <span className="quick__feel-name" id={`${id}-everyone`}>
          {BRICK_COPY.everyone}
        </span>
        {others.length ? (
          <div className="teach__lessons">
            {others.map((row) => {
              const open = reporting?.id === row.brick.brick ? reporting : null;
              return (
                <div key={row.brick.brick} className="shelf__item" data-testid="shelf-item" data-brick={row.brick.brick}>
                  <div className="shelf__row">
                    <button type="button" className="teach__lesson" data-testid="shelf-brick" data-brick={row.brick.brick} data-from="shelf" onClick={() => onDrop(row.brick, { id: row.brick.brick, title: row.brick.title, creator: row.creator })}>
                      <span className="teach__name">{row.brick.title}</span>
                      <span className="teach__line">
                        {brickSentence(row.brick)} · {BRICK_COPY.by(row.creator)}
                      </span>
                    </button>
                    {onRemix && row.creator !== me ? (
                      <button
                        type="button"
                        className="btn btn--ghost shelf__report"
                        aria-label={BRICK_COPY.remixName(row.brick.title)}
                        aria-disabled={row.brick.noRemix ? 'true' : undefined}
                        data-testid="shelf-remix"
                        data-brick={row.brick.brick}
                        data-remix={row.brick.noRemix ? 'no' : 'yes'}
                        onClick={() => (row.brick.noRemix ? setNoRemix(row.brick.brick) : onRemix(row))}
                      >
                        {BRICK_COPY.remix}
                      </button>
                    ) : null}
                    {canReport(row) ? (
                      <button type="button" className="btn btn--ghost shelf__report" aria-label={BRICK_COPY.reportName(row.brick.title)} aria-expanded={!!open} data-testid="shelf-report" data-brick={row.brick.brick} onClick={() => setReporting((was) => (was?.id === row.brick.brick ? null : { id: row.brick.brick, reason: null, ask: false }))}>
                        {BRICK_COPY.report}
                      </button>
                    ) : null}
                  </div>
                  {row.brick.remix ? <RemixCredit remix={row.brick.remix} noun="brick" testId="shelf-remix-credit" /> : null}
                  {noRemix === row.brick.brick ? (
                    <p className="create__hint" role="status" data-testid="shelf-remix-no">
                      {BRICK_COPY.remixNo(row.brick.title)}
                    </p>
                  ) : null}
                  {open ? (
                    <div className="shelf__report-box" role="group" aria-labelledby={`${id}-report`} data-testid="shelf-report-box" data-brick={row.brick.brick}>
                      <p className="shelf__report-title" id={`${id}-report`}>
                        {BRICK_COPY.reportTitle(row.brick.title)}
                      </p>
                      <p className="create__hint">{BRICK_COPY.reportLine}</p>
                      <span className="quick__feel-name">{BRICK_COPY.reportWhy}</span>
                      <div className="quick__row quick__row--wrap" role="group" aria-label={BRICK_COPY.reportWhy}>
                        {REPORT_REASONS.map((reason) => (
                          <button key={reason} type="button" className="mood" aria-pressed={open.reason === reason} data-testid="shelf-report-reason" data-reason={reason} onClick={() => setReporting({ id: row.brick.brick, reason, ask: false })}>
                            {BRICK_REPORT_LABELS[reason]}
                          </button>
                        ))}
                      </div>
                      {open.ask ? (
                        <p className="create__hint studio__refused" role="status" data-testid="shelf-report-ask">
                          {BRICK_COPY.reportPick}
                        </p>
                      ) : null}
                      <div className="studio__pair">
                        <button type="button" className="btn btn--ghost" aria-disabled={open.reason ? undefined : 'true'} data-testid="shelf-report-send" onClick={() => void send(row)}>
                          {BRICK_COPY.reportSend}
                        </button>
                        <button type="button" className="btn btn--ghost" data-testid="shelf-report-cancel" onClick={() => setReporting(null)}>
                          {BRICK_COPY.reportCancel}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="create__empty-line">{everyone.state === 'looking' ? BRICK_COPY.looking : everyone.state === 'offline' ? BRICK_COPY.offline : everyone.state === 'closed' ? BRICK_COPY.closed : BRICK_COPY.noShelf}</p>
        )}
      </div>
      {refused ? (
        <p className="create__hint studio__refused" role="status" data-testid="studio-refused">
          {refused}
        </p>
      ) : null}
      {dropped ? (
        <p className="studio__reads" role="status" data-testid="shelf-dropped">
          {BRICK_COPY.dropped(dropped.title, cardName)}
        </p>
      ) : null}
      {reported ? (
        <p className="studio__reads" role="status" data-testid="shelf-reported" data-state={reported.state}>
          {reported.state === 'sent' ? BRICK_COPY.reported(reported.title) : BRICK_COPY.reportWaiting(reported.title)}
        </p>
      ) : null}
      <button type="button" className="btn btn--ghost studio__done" data-testid="shelf-done" onClick={onClose}>
        {BRICK_COPY.done}
      </button>
    </section>
  );
}
