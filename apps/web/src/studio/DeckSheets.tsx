import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { CAPS, CARD_KIND_LABELS, SAY_MAX_CHARS, cardHeading, cardRoom, cardSentence, momentSentence, rulesHeading, travelSentence, type Card, type CardKind, type Deck, type Effect } from '@sap/deck';
import { CloseIcon } from '../feed/icons';
import { ADD_KINDS, deckRow, kindLine } from './deckrow';
import { HOW_OFTEN, THEN_GRID, canRepeat, THEN_MORE, draftOf, draftStart, momentOf, pickWhen, thenRows, thenTiles, timelineRows, touchLines, whenRows, whenTiles, type MomentDraft, type ValueRow } from './moments';
import { modeLabel, modeRows, modeSentence, modeSwitches } from './modes';
import type { TrayChoice, TrayRow } from './tray';

/**
 * Studio part 3 (v2.0 step 14c): the deck row under the world (screen D), and the sheets it opens over the world, the tray's
 * build (paper-3, LEVEL, not modal): Add a card, This card (move it, take it out), the rule cards' timeline (screen 6:
 * "Rules · 3 of 12 cards"), a rule card's WHEN and THEN, and a thing's mode (Modes, from its tray).
 */
export const DECK_COPY = {
  deck: 'A game is a deck of cards',
  rowHint: 'Tap a card to see it in the world. Tap it again to move it or take it out.',
  add: 'Add a card',
  addLine: 'Six kinds and Dress, any order. Your things, your counts and your rules travel with you.',
  card: (n: number, kind: string) => `Card ${n}, ${kind}`,
  earlier: 'Move earlier',
  later: 'Move later',
  place: 'Its place in the game',
  takeOut: 'Take it out',
  rulesLine: 'When this, then that. The list is fixed on purpose: every card is tested and safe.',
  noRules: 'No rule cards on this card yet.',
  touches: 'Touch rules on this card',
  touchesLine: 'Pinch two things in the world to make or change one.',
  addRule: 'Add a rule card',
  momentTitle: 'When this, then that',
  momentLine: 'Pick a when and a then. The same list every time, so every game stays safe.',
  when: 'When',
  then: 'Then',
  often: 'How often',
  more: 'More',
  lineLabel: 'The line',
  linePlaceholder: 'Here we go!',
  lineLeft: (n: number) => `${n} left`,
  tryIt: 'Try it',
  trying: 'Trying it for 5 s',
  stick: 'Stick it on',
  takeOff: 'Take it off',
  modes: 'Modes',
  normal: 'Normal',
  modeTitle: (name: string, mode: string) => `${name}’s ${mode} mode`,
  modeLine: 'A mode swaps how it looks, what it is or what it does, until a rule card switches it again.',
  switches: 'What switches it on',
  noSwitch: 'No rule card switches to it yet.',
  addSwitch: 'Add a switch',
  readsAs: 'Reads as:',
  close: 'Close',
  scope: 'Which cards',
  thisCard: 'This card',
  everyCard: 'Every card',
} as const;

const escapeCloses = (onClose: () => void) => (event: KeyboardEvent<HTMLElement>) => {
  if (event.key !== 'Escape') return;
  event.stopPropagation();
  onClose();
};

/** The sheet's head: its title (Bowlby) and the round Close. */
function SheetHead({ id, title, onClose, testId }: { id: string; title: string; onClose: () => void; testId: string }) {
  return (
    <div className="partsheet__head">
      <h3 className="partsheet__title" id={`${id}-title`}>
        {title}
      </h3>
      <button type="button" className="partsheet__close" aria-label={DECK_COPY.close} data-testid={testId} onClick={onClose}>
        <CloseIcon width={20} height={20} />
      </button>
    </div>
  );
}

function Refused({ refused }: { refused: string | null }) {
  return refused ? (
    <p className="create__hint studio__refused" role="status" data-testid="studio-refused">
      {refused}
    </p>
  ) : null;
}

/**
 * Screen D under the world: "A game is a deck of cards", the picked card's heading ("Card 1 of 4 · Run"), the row of small
 * cards with the rule words on the arrows between them, the dashed "+" (Add a card), what travels, and the door to the
 * picked card's rule cards.
 */
export function DeckRow({ deck, picked, open, onPick, onOpenCard, onAdd, onRules }: { deck: Deck; picked: Card; open: string | null; onPick: (id: string) => void; onOpenCard: () => void; onAdd: () => void; onRules: () => void }) {
  const id = useId();
  const row = useMemo(() => deckRow(deck), [deck]);
  const travel = travelSentence(deck);
  const room = cardRoom(deck);
  return (
    <section className="deckrow" aria-labelledby={`${id}-title`} data-testid="deck-row">
      <span className="quick__feel-name" id={`${id}-title`}>
        {DECK_COPY.deck}
      </span>
      <p className="deckrow__heading" data-testid="deck-heading">
        {cardHeading(picked, deck)}
      </p>
      <ol className="deckrow__list" role="list" aria-label={DECK_COPY.deck}>
        {row.map((c) => (
          <li key={c.id} className="deckrow__item">
            <button
              type="button"
              className="deckrow__card"
              aria-pressed={c.id === picked.id}
              aria-expanded={c.id === picked.id ? open === 'card' : undefined}
              aria-label={`${DECK_COPY.card(c.n, c.label)}${c.name ? `: ${c.name}` : ''}`}
              data-testid="deck-card"
              data-card={c.id}
              onClick={() => (c.id === picked.id ? onOpenCard() : onPick(c.id))}
            >
              <span className="deckrow__n" aria-hidden="true">
                {c.n}
              </span>
              <span className="deckrow__kind" aria-hidden="true">
                {c.label}
              </span>
            </button>
            {c.exit !== null ? (
              <span className="deckrow__arrow" data-testid="deck-arrow">
                <span aria-hidden="true">→</span>
                {c.exit ? <span className="deckrow__when">{c.exit}</span> : null}
              </span>
            ) : null}
          </li>
        ))}
        <li className="deckrow__item">
          <button type="button" className="deckrow__card deckrow__add" aria-label={DECK_COPY.add} aria-expanded={open === 'add'} disabled={room.full} data-testid="deck-add" onClick={onAdd}>
            <span className="deckrow__n" aria-hidden="true">
              +
            </span>
            <span className="deckrow__kind" aria-hidden="true">
              Add
            </span>
          </button>
        </li>
      </ol>
      <p className="create__hint">{DECK_COPY.rowHint}</p>
      {travel ? (
        <p className="deckrow__travel" data-testid="deck-travel">
          {travel}
        </p>
      ) : null}
      <button type="button" className="btn btn--ghost deckrow__rules" aria-expanded={open === 'rules'} data-testid="deck-rules" onClick={onRules}>
        {rulesHeading(picked, deck.tier)}
      </button>
    </section>
  );
}

/** "Add a card": the seven kinds as rows (the canvas's six, then Dress), each its line; the room left ("4 of 8 cards"). */
export function AddCardSheet({ deck, refused, onAdd, onClose }: { deck: Deck; refused: string | null; onAdd: (kind: CardKind) => void; onClose: () => void }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const room = cardRoom(deck);
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[data-testid="add-kind"]')?.focus({ preventScroll: true });
  }, []);
  return (
    <section ref={panel} className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="add-sheet" onKeyDown={escapeCloses(onClose)}>
      <SheetHead id={id} title={DECK_COPY.add} onClose={onClose} testId="add-close" />
      <p className="create__hint">{DECK_COPY.addLine}</p>
      <p className="studio__room" data-testid="add-room">
        {room.words}
      </p>
      <div className="teach__lessons" role="group" aria-label={DECK_COPY.add}>
        {ADD_KINDS.map((kind) => (
          <button key={kind} type="button" className="teach__lesson" disabled={room.full} data-testid="add-kind" data-kind={kind} onClick={() => onAdd(kind)}>
            <span className="teach__name">{CARD_KIND_LABELS[kind]}</span>
            <span className="teach__line">{kindLine(kind)}</span>
          </button>
        ))}
      </div>
      <Refused refused={refused} />
    </section>
  );
}

/** The picked card: its heading and its sentence, move it earlier or later, its rule cards, take it out. */
export function CardSheet({ deck, card, refused, onMove, onRules, onTakeOut, onClose }: { deck: Deck; card: Card; refused: string | null; onMove: (by: -1 | 1) => void; onRules: () => void; onTakeOut: () => void; onClose: () => void }) {
  const id = useId();
  const at = deck.cards.indexOf(card);
  return (
    <section className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="card-sheet" data-card={card.id} onKeyDown={escapeCloses(onClose)}>
      <SheetHead id={id} title={cardHeading(card, deck)} onClose={onClose} testId="card-close" />
      <p className="studio__reads" data-testid="card-reads">
        <span className="studio__reads-label">{DECK_COPY.readsAs}</span> {cardSentence(card, deck)}
      </p>
      <div className="tray__row" role="group" aria-labelledby={`${id}-place`}>
        <span className="quick__feel-name" id={`${id}-place`}>
          {DECK_COPY.place}
        </span>
        <div className="quick__row quick__row--wrap">
          <button type="button" className="mood" disabled={at <= 0} data-testid="card-earlier" onClick={() => onMove(-1)}>
            {DECK_COPY.earlier}
          </button>
          <button type="button" className="mood" disabled={at >= deck.cards.length - 1} data-testid="card-later" onClick={() => onMove(1)}>
            {DECK_COPY.later}
          </button>
        </div>
      </div>
      <Refused refused={refused} />
      <div className="studio__stack">
        <button type="button" className="btn btn--ghost" data-testid="card-rules" onClick={onRules}>
          {rulesHeading(card, deck.tier)}
        </button>
        <button type="button" className="btn btn--ghost" disabled={deck.cards.length < 2} data-testid="card-take-out" onClick={onTakeOut}>
          {DECK_COPY.takeOut}
        </button>
      </div>
    </section>
  );
}

/**
 * Screen 6 as a sheet: "Rules · 3 of 12 cards", the card's rule cards on its timeline (the start, 0:15, then the ones that
 * wait), each opening its WHEN and THEN; the touch rules of the things on the card beside them; Add a rule card.
 */
export function RulesSheet({ deck, card, refused, onOpen, onAdd, onClose }: { deck: Deck; card: Card; refused: string | null; onOpen: (index: number) => void; onAdd: () => void; onClose: () => void }) {
  const id = useId();
  const rows = timelineRows(deck, card);
  const touches = touchLines(deck, card);
  const full = (card.moments?.length ?? 0) >= CAPS[deck.tier ?? 'free'].moments;
  return (
    <section className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="rules-sheet" data-card={card.id} onKeyDown={escapeCloses(onClose)}>
      <SheetHead id={id} title={rulesHeading(card, deck.tier)} onClose={onClose} testId="rules-close" />
      <p className="create__hint">{DECK_COPY.rulesLine}</p>
      {rows.length ? (
        <ol className="moment__list" role="list" aria-label={rulesHeading(card, deck.tier)}>
          {rows.map((r) => (
            <li key={r.index}>
              <button type="button" className="moment__row" data-testid="moment-row" data-index={r.index} onClick={() => onOpen(r.index)}>
                <span className="moment__at">{r.at}</span>
                <span className="moment__text">{r.sentence}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="create__empty-line" data-testid="rules-none">
          {DECK_COPY.noRules}
        </p>
      )}
      {touches.length ? (
        <div className="studio__notes" data-testid="rules-touches">
          <span className="quick__feel-name">{DECK_COPY.touches}</span>
          <ul className="studio__note-list">
            {touches.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
          <p className="create__hint">{DECK_COPY.touchesLine}</p>
        </div>
      ) : null}
      <Refused refused={refused} />
      <button type="button" className="btn btn--ghost studio__done" disabled={full} data-testid="rules-add" onClick={onAdd}>
        {DECK_COPY.addRule}
      </button>
    </section>
  );
}

/** A row of value chips under a tile grid, on the paper-2 band (the pressed one ink-filled). */
function Values({ rows, onPick, testId }: { rows: readonly ValueRow[]; onPick: (draft: MomentDraft) => void; testId: string }) {
  return (
    <>
      {rows.map((row) =>
        row.choices.length ? (
          <div key={row.key} className="moment__values" role="group" aria-label={row.label} data-testid={testId} data-row={row.key}>
            <span className="quick__feel-name">{row.label}</span>
            <div className="quick__row quick__row--wrap tray__choices">
              {row.choices.map((c) => (
                <button key={c.key} type="button" className="mood" aria-pressed={c.chosen} data-testid={`${testId}-value`} data-value={c.key} onClick={() => onPick(c.draft)}>
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        ) : null,
      )}
    </>
  );
}

/**
 * A rule card's WHEN and THEN (screen 6): the WHENs as tiles two a row, their values as chips; the THENs (the canvas's six
 * and the box's two first, the rest behind More), their values or the line; once or every time; "Reads as"; Try it (the
 * world plays the card with the rule card come at its first second, five seconds); Stick it on; Take it off for one worn.
 */
export function MomentSheet({ deck, card, index, start, refused, trying, onTry, onStick, onTakeOff, onClose }: { deck: Deck; card: Card; index: number | null; start?: Effect; refused: string | null; trying: boolean; onTry: (draft: MomentDraft) => void; onStick: (draft: MomentDraft) => void; onTakeOff: () => void; onClose: () => void }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const worn = index !== null ? card.moments?.[index] : undefined;
  const [draft, setDraft] = useState<MomentDraft>(() => (worn ? draftOf(worn) : draftStart(deck, card, start)));
  const [more, setMore] = useState(() => (THEN_MORE as readonly string[]).includes(draft.then.do));
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[data-testid="moment-when"][aria-pressed="true"]')?.focus({ preventScroll: true });
  }, []);
  const whens = whenTiles(deck, card);
  const thens = thenTiles(deck, card, draft.when);
  const thenValues = thenRows(deck, card, draft);
  const line = draft.then.do === 'say' ? draft.then.line : '';
  const whole = draft.then.do !== 'say' || line.trim().length > 0;
  const thenTile = (kind: (typeof THEN_GRID)[number], grid: boolean) => {
    const t = thens.find((x) => x.kind === kind);
    if (!t) return null;
    const chosen = draft.then.do === kind;
    return (
      <button key={kind} type="button" className={grid ? 'rule__tile' : 'mood'} aria-pressed={chosen} disabled={!t.effect} data-testid="moment-then" data-effect={kind} onClick={() => t.effect && !chosen && setDraft((d) => ({ ...d, then: t.effect as Effect }))}>
        {t.label}
      </button>
    );
  };
  return (
    <section ref={panel} className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="moment-sheet" data-card={card.id} data-index={index ?? 'new'} onKeyDown={escapeCloses(onClose)}>
      <SheetHead id={id} title={DECK_COPY.momentTitle} onClose={onClose} testId="moment-close" />
      <p className="create__hint">{DECK_COPY.momentLine}</p>
      <span className="quick__feel-name">{DECK_COPY.when}</span>
      <div className="rule__grid" role="group" aria-label={DECK_COPY.when}>
        {whens.map((w) => (
          <button key={w.kind} type="button" className="rule__tile" aria-pressed={draft.when.on === w.kind} disabled={!w.trigger} data-testid="moment-when" data-trigger={w.kind} onClick={() => w.trigger && draft.when.on !== w.kind && setDraft((d) => pickWhen(deck, card, d, w.trigger as NonNullable<typeof w.trigger>))}>
            {w.label}
          </button>
        ))}
      </div>
      <Values rows={whenRows(deck, card, draft)} onPick={setDraft} testId="moment-when-row" />
      <span className="quick__feel-name">{DECK_COPY.then}</span>
      <div className="rule__grid" role="group" aria-label={DECK_COPY.then}>
        {THEN_GRID.map((k) => thenTile(k, true))}
      </div>
      <div className="quick__row quick__row--wrap">
        <button type="button" className="mood rule__more" aria-expanded={more} data-testid="moment-more" onClick={() => setMore((m) => !m)}>
          {DECK_COPY.more}
        </button>
        {more ? THEN_MORE.map((k) => thenTile(k, false)) : null}
      </div>
      {thenValues === 'line' ? (
        <label className="studio__line" data-testid="moment-line">
          <span className="quick__feel-name">{DECK_COPY.lineLabel}</span>
          <input className="create__input" type="text" value={line} maxLength={SAY_MAX_CHARS} placeholder={DECK_COPY.linePlaceholder} onChange={(event) => setDraft((d) => ({ ...d, then: { do: 'say', line: event.target.value } }))} />
          <span className="studio__count">{DECK_COPY.lineLeft(SAY_MAX_CHARS - line.length)}</span>
        </label>
      ) : (
        <Values rows={thenValues} onPick={setDraft} testId="moment-then-row" />
      )}
      {canRepeat(draft.when) ? (
        <div className="tray__row rule__fates" role="group" aria-labelledby={`${id}-often`}>
          <span className="quick__feel-name" id={`${id}-often`}>
            {DECK_COPY.often}
          </span>
          <div className="quick__row quick__row--wrap">
            {HOW_OFTEN.map((o) => (
              <button key={o.key} type="button" className="mood" aria-pressed={draft.every === o.every} data-testid="moment-often" data-often={o.key} onClick={() => setDraft((d) => ({ ...d, every: o.every }))}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <p className="studio__reads" data-testid="moment-reads">
        <span className="studio__reads-label">{DECK_COPY.readsAs}</span> {whole ? momentSentence(momentOf(draft), deck, card) : DECK_COPY.momentTitle}
      </p>
      <Refused refused={refused} />
      <div className="studio__pair">
        <button type="button" className="btn btn--ghost" disabled={trying || !whole} data-testid="moment-try" onClick={() => onTry(draft)}>
          {trying ? DECK_COPY.trying : DECK_COPY.tryIt}
        </button>
        <button type="button" className="btn btn--ghost" disabled={!whole} data-testid="moment-stick" onClick={() => onStick(draft)}>
          {DECK_COPY.stick}
        </button>
      </div>
      {worn ? (
        <button type="button" className="btn btn--ghost studio__done" data-testid="moment-take-off" onClick={onTakeOff}>
          {DECK_COPY.takeOff}
        </button>
      ) : null}
    </section>
  );
}

/** The rows of a mode's sheet, the tray's build: a row its name over its pill, the pill's choices under it. */
function ModeRows({ rows, onPick, onPicture, label }: { rows: readonly TrayRow[]; onPick: (choice: TrayChoice) => void; onPicture?: () => void; label: string }) {
  const id = useId();
  const [open, setOpen] = useState<string | null>(null);
  const choicesOf = (row: TrayRow) => (open?.startsWith(`${row.tray}:`) ? (row.pills.find((p) => `${row.tray}:${p.key}` === open)?.choices ?? []) : null);
  return (
    <div className="tray" role="group" aria-label={label}>
      {rows.map((row) => (
        <div key={row.tray} className="tray__row" role="group" aria-labelledby={`${id}-${row.tray}`} data-testid="mode-row" data-tray={row.tray}>
          <span className="quick__feel-name" id={`${id}-${row.tray}`}>
            {row.label}
          </span>
          <div className="quick__row quick__row--wrap">
            {row.pills.map((pill) =>
              pill.door ? (
                <button key={pill.key} type="button" className="mood tray__pill tray__door" data-testid="mode-picture" data-pill={pill.key} onClick={onPicture}>
                  {pill.label}
                </button>
              ) : (
                <button key={pill.key} type="button" className="mood tray__pill" aria-expanded={open === `${row.tray}:${pill.key}`} data-testid="mode-pill" data-pill={pill.key} onClick={() => setOpen((was) => (was === `${row.tray}:${pill.key}` ? null : `${row.tray}:${pill.key}`))}>
                  {pill.label}
                </button>
              ),
            )}
          </div>
          {choicesOf(row) ? (
            <div className="quick__row quick__row--wrap tray__choices" role="group" aria-label={`${row.label} choices`}>
              {(choicesOf(row) ?? []).map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className="mood"
                  aria-pressed={c.chosen}
                  data-testid="mode-choice"
                  data-choice={c.key}
                  onClick={() => {
                    onPick(c);
                    setOpen(null);
                  }}
                >
                  {c.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/**
 * A thing's mode (Modes): "Frog’s Hat mode", what it swaps (Look, Body, Moves: only the words that fit), "Reads as", the
 * rule cards and touch rules that switch it on (the state machine's arrows), Add a switch (a rule card on the picked card
 * whose THEN is this mode), Take it off.
 */
export function ModeSheet({ deck, thing, mode, refused, onPick, onPicture, onSwitch, onTakeOff, onClose }: { deck: Deck; thing: string; mode: string; refused: string | null; onPick: (choice: TrayChoice) => void; onPicture?: () => void; onSwitch: () => void; onTakeOff: () => void; onClose: () => void }) {
  const id = useId();
  const name = deck.things.find((t) => t.id === thing)?.name ?? thing;
  const rows = modeRows(deck, thing, mode);
  const switches = modeSwitches(deck, thing, mode);
  return (
    <section className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="mode-sheet" data-thing={thing} data-mode={mode} onKeyDown={escapeCloses(onClose)}>
      <SheetHead id={id} title={DECK_COPY.modeTitle(name, modeLabel(mode))} onClose={onClose} testId="mode-close" />
      <p className="create__hint">{DECK_COPY.modeLine}</p>
      <ModeRows rows={rows} onPick={onPick} {...(onPicture ? { onPicture } : {})} label={DECK_COPY.modeTitle(name, modeLabel(mode))} />
      <p className="studio__reads" data-testid="mode-reads">
        <span className="studio__reads-label">{DECK_COPY.readsAs}</span> {modeSentence(deck, thing, mode)}
      </p>
      <div className="studio__notes" data-testid="mode-switches">
        <span className="quick__feel-name">{DECK_COPY.switches}</span>
        {switches.length ? (
          <ul className="studio__note-list">
            {switches.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        ) : (
          <p className="create__hint">{DECK_COPY.noSwitch}</p>
        )}
      </div>
      <Refused refused={refused} />
      <div className="studio__pair">
        <button type="button" className="btn btn--ghost" data-testid="mode-switch" onClick={onSwitch}>
          {DECK_COPY.addSwitch}
        </button>
        <button type="button" className="btn btn--ghost" data-testid="mode-take-off" onClick={onTakeOff}>
          {DECK_COPY.takeOff}
        </button>
      </div>
    </section>
  );
}

/** The tray's Modes section: Normal (the thing as it is), its modes (each opens its sheet), the dashed "+" with the free names. */
export function ModesSection({ modes, add, onMode, onAdd }: { modes: ReadonlyArray<{ id: string; label: string }>; add: readonly TrayChoice[]; onMode: (id: string) => void; onAdd: (choice: TrayChoice) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="tray__row tray__modes" role="group" aria-labelledby={`${id}-modes`} data-testid="tray-modes">
      <span className="quick__feel-name" id={`${id}-modes`}>
        {DECK_COPY.modes}
      </span>
      <div className="quick__row quick__row--wrap">
        <span className="tray__worn" data-testid="tray-normal">
          {DECK_COPY.normal}
        </span>
        {modes.map((m) => (
          <button key={m.id} type="button" className="mood tray__pill" data-testid="tray-mode" data-mode={m.id} onClick={() => onMode(m.id)}>
            {m.label}
          </button>
        ))}
        {add.length ? (
          <button type="button" className="mood tray__add" aria-label={`Add to ${DECK_COPY.modes}`} aria-expanded={open} data-testid="tray-mode-add" onClick={() => setOpen((o) => !o)}>
            +
          </button>
        ) : null}
      </div>
      {open ? (
        <div className="quick__row quick__row--wrap tray__choices" role="group" aria-label={`${DECK_COPY.modes} choices`}>
          {add.map((c) => (
            <button
              key={c.key}
              type="button"
              className="mood"
              aria-pressed={false}
              data-testid="tray-choice"
              data-choice={c.key}
              onClick={() => {
                onAdd(c);
                setOpen(false);
              }}
            >
              {c.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The dials sheet's scope in a deck of several cards: this card's own dials (the default since 14c) or every card's. */
export function DialScope({ scope, onScope }: { scope: 'card' | 'game'; onScope: (scope: 'card' | 'game') => void }) {
  const id = useId();
  return (
    <div className="quick__feel" role="group" aria-labelledby={`${id}-scope`} data-testid="dials-scope">
      <span className="quick__feel-name" id={`${id}-scope`}>
        {DECK_COPY.scope}
      </span>
      <div className="quick__row quick__row--wrap">
        <button type="button" className="mood" aria-pressed={scope === 'card'} data-testid="dials-scope-card" onClick={() => onScope('card')}>
          {DECK_COPY.thisCard}
        </button>
        <button type="button" className="mood" aria-pressed={scope === 'game'} data-testid="dials-scope-game" onClick={() => onScope('game')}>
          {DECK_COPY.everyCard}
        </button>
      </div>
    </div>
  );
}
