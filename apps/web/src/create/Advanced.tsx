import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  PAINT_KIND_INFO,
  RULE_COOLDOWN_CHOICES,
  RULE_EFFECT_LABELS,
  RULE_EFFECT_VALUES,
  RULE_TRIGGER_LABELS,
  RULE_TRIGGER_UNITS,
  RULE_VALUE_DEFAULTS,
  RULE_VALUE_LABELS,
  addRuleCard,
  changePiece,
  clearPainting,
  historyOf,
  historyPush,
  historyRedo,
  historyUndo,
  isCompleteCard,
  levelStart,
  paintRules,
  paintTimeline,
  paintWarnings,
  pieceAt,
  pieceLeftOut,
  placePiece,
  removePiece,
  removeRuleCard,
  ruleCardRules,
  ruleSentence,
  ruleWarnings,
  triggerRange,
  type Game,
  type GameLevel,
  type History,
  type PaintKind,
  type RuleCard,
  type RuleEffect,
  type RuleTrigger,
  type TemplateManifest,
} from '@sap/templates';
import { KindIcon, UndoIcon } from './paintIcons';

/**
 * v1.2 step 4 (`crlevel`): the editor's advanced tools, behind one ghost entry under the levels ("Advanced: paint
 * the level"), so a beginner never meets them: the LEVEL PAINTER (a level's timeline, one row per lane, scrolled
 * sideways by a horizontal drag; tap a spot to place the palette's thing, tap a thing to remove or change it;
 * undo and redo; "Watch from" scrubs the live preview to any second of the level, the engine fast-forwarding
 * there; "Play from here" hands the preview to the creator's thumb from that second) and the RULE CARDS (a list
 * of whole cards and a composer: when, its number, then what, how, once or again; added only when whole). Calm
 * warnings (a piece a variant leaves out, spots too close to clear, a card that waits past the run) sit under
 * each in ink-2: things to look at, never a refusal. Every change goes through the pure helpers of
 * `@sap/templates` paintEdit.ts (refused: null), so the draft stays valid by construction.
 */
export const PAINT_COPY = {
  entry: 'Advanced: paint the level',
  entryCards: 'Advanced: rule cards',
  entryLine: 'Place things on a timeline and add rule cards. Everything above stays as it is.',
  painter: 'Paint the level',
  levelPick: 'Level to paint',
  palette: 'Place',
  built: (n: number, pattern: string, seconds: number) => `Level ${n}: ${pattern}, ${seconds} s, built for you. Tap a spot to paint it yourself.`,
  painted: (n: number, seconds: number, count: number) => `Level ${n}: ${seconds} s, painted with ${count} ${count === 1 ? 'thing' : 'things'}. Swipe the timeline sideways.`,
  watch: 'Watch from',
  playFrom: 'Play from here',
  stop: 'Back to watching',
  undo: 'Undo',
  redo: 'Redo',
  clear: 'Build it for me again',
  remove: 'Remove',
  makeIt: (label: string) => `Make it a ${label.toLowerCase()}`,
  selected: (label: string, at: number) => `${label} at ${at} s.`,
  full: (perLevel: number) => `This level holds ${perLevel} things: remove one to place another.`,
  cards: 'Rule cards',
  cardsLine: (max: number) => `When something happens in the run, something changes. Up to ${max} cards.`,
  when: 'When',
  then: 'Then',
  fires: 'Fires',
  once: 'Once',
  every: (s: number) => `Every ${s} s`,
  addCard: 'Add this card',
  unfinished: 'Pick when, then what happens, to add the card.',
  cardsFull: (max: number) => `A game holds ${max} cards: remove one to add another.`,
  removeCard: (n: number) => `Remove card ${n}`,
} as const;

/** How long after a placement the preview starts before it (seconds): the creator watches the thing come. */
export const WATCH_LEAD = 2;
/** The scrub waits this long after the last move of the slider before the preview seeks. */
export const SCRUB_DEBOUNCE_MS = 200;

type Snapshot = Pick<Game, 'levels' | 'rules'>;

export interface AdvancedProps {
  manifest: TemplateManifest;
  draft: Game;
  /** Plain words of what is wrong with the painted levels and the cards (`fieldIssues` under `paint` and `rules`). */
  errors?: { paint?: string[]; rules?: string[] };
  onChange: (next: Game) => void;
  /** The preview to this second of the run (null: from its start). */
  onWatch: (seconds: number | null) => void;
  /** The preview as a run for the creator's thumb from this second (null: back to watching). */
  onPlay: (seconds: number | null) => void;
  /** The preview runs for the creator now. */
  playing: boolean;
  /** Open at first (the draft already has painted levels or cards). */
  defaultOpen?: boolean;
  /**
   * v1.2 step 5: the level shown, kept by the editor (its level chips and the form's list show the same one), and
   * how the painter's own level chips change it. Absent: the painter keeps its own.
   */
  level?: number;
  onLevel?: (index: number) => void;
  /**
   * v1.2 step 5: the editor's one undo and redo over the whole draft (every view's changes). Absent (the painter on
   * its own): the painter keeps its own history of the levels and the cards, as in step 4.
   */
  history?: { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void };
}

export function Advanced({ manifest, draft, errors, onChange, onWatch, onPlay, playing, defaultOpen = false, level, onLevel, history: shared }: AdvancedProps) {
  const [open, setOpen] = useState(defaultOpen || Boolean(errors?.paint?.length || errors?.rules?.length));
  const id = useId();
  const latest = useRef(draft);
  latest.current = draft;
  const [history, setHistory] = useState<History<Snapshot>>(() => historyOf({ levels: draft.levels, ...(draft.rules ? { rules: draft.rules } : {}) }));
  const invalid = Boolean(errors?.paint?.length || errors?.rules?.length);
  useEffect(() => {
    if (invalid) setOpen(true);
  }, [invalid]);

  /** A painter or card change, kept for undo (the editor's history when it shares one). */
  const apply = (next: Snapshot) => {
    const current = latest.current;
    if (!shared) setHistory((was) => historyPush({ ...was, present: { levels: current.levels, ...(current.rules ? { rules: current.rules } : {}) } }, next));
    const game: Game = { ...current, levels: next.levels };
    if (next.rules) game.rules = next.rules;
    else delete game.rules;
    onChange(game);
  };
  const restore = (to: Snapshot) => {
    const game: Game = { ...latest.current, levels: to.levels };
    if (to.rules) game.rules = to.rules;
    else delete game.rules;
    onChange(game);
  };
  const undo = () => {
    if (shared) return shared.undo();
    const back = historyUndo(history);
    if (back === history) return;
    setHistory(back);
    restore(back.present);
  };
  const redo = () => {
    if (shared) return shared.redo();
    const forth = historyRedo(history);
    if (forth === history) return;
    setHistory(forth);
    restore(forth.present);
  };

  const close = () => {
    setOpen(false);
    onPlay(null);
    onWatch(null);
  };

  return (
    <div className="create__advanced" data-testid="advanced" data-open={open ? 'true' : 'false'}>
      <button
        type="button"
        className="btn btn--ghost create__advanced-entry"
        aria-expanded={open}
        aria-controls={`${id}-tools`}
        data-testid="advanced-open"
        onClick={() => (open ? close() : setOpen(true))}
      >
        {manifest.paint ? PAINT_COPY.entry : PAINT_COPY.entryCards}
      </button>
      {open ? (
        <div className="create__advanced-tools" id={`${id}-tools`}>
          <p className="create__hint">{PAINT_COPY.entryLine}</p>
          {manifest.paint ? (
            <Painter
              manifest={manifest}
              draft={draft}
              errors={errors?.paint}
              apply={apply}
              onWatch={onWatch}
              onPlay={onPlay}
              playing={playing}
              canUndo={shared ? shared.canUndo : history.past.length > 0}
              canRedo={shared ? shared.canRedo : history.future.length > 0}
              level={level}
              onLevel={onLevel}
              undo={undo}
              redo={redo}
            />
          ) : null}
          {manifest.rules ? <RuleCards manifest={manifest} draft={draft} errors={errors?.rules} apply={apply} /> : null}
        </div>
      ) : null}
    </div>
  );
}

interface PainterProps {
  manifest: TemplateManifest;
  draft: Game;
  errors?: string[];
  apply: (next: Snapshot) => void;
  onWatch: (seconds: number | null) => void;
  onPlay: (seconds: number | null) => void;
  playing: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  /** v1.2 step 5: the level shown, kept by the editor (absent: the painter's own). */
  level?: number;
  onLevel?: (index: number) => void;
}

const spotKey = (at: number, lane: number) => `${at}:${lane}`;

function Painter({ manifest, draft, errors, apply, onWatch, onPlay, playing, canUndo, canRedo, undo, redo, level: shownLevel, onLevel }: PainterProps) {
  const id = useId();
  const spec = manifest.paint;
  const [ownLevel, setLevelIndex] = useState(0);
  const levelIndex = shownLevel ?? ownLevel;
  const index = Math.min(levelIndex, Math.max(0, draft.levels.length - 1));
  const timeline = paintTimeline(manifest, draft, index);
  // The palette: the kinds the game's variants play (a kind that needs another variant is left out of it).
  const palette = useMemo(() => (spec?.kinds ?? []).filter((k) => pieceLeftOut(manifest, draft.params, { kind: k.id }) === null).map((k) => k.id), [spec, manifest, draft.params]);
  const [kind, setKind] = useState<PaintKind | null>(palette[0] ?? null);
  const chosen: PaintKind | null = kind && palette.includes(kind) ? kind : (palette[0] ?? null);
  const [selected, setSelected] = useState<{ at: number; lane: number } | null>(null);
  const [watchAt, setWatchAt] = useState(0);
  // v1.2 step 5: another level shown from elsewhere (the editor's level chips): nothing stays selected on this one.
  const [seenLevel, setSeenLevel] = useState(index);
  if (seenLevel !== index) {
    setSeenLevel(index);
    setSelected(null);
    setWatchAt(0);
  }
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const warnings = useMemo(() => paintWarnings(manifest, draft), [manifest, draft]);
  if (!spec || !timeline) return null;

  const level = draft.levels[index] as GameLevel | undefined;
  const start = levelStart(manifest, draft, index);
  const rules = paintRules(manifest, draft, index);
  const warnAt = new Map(warnings.filter((w) => w.level === index).map((w) => [spotKey(w.at, w.lane ?? 0), w]));
  const pattern = manifest.levelPatterns.find((p) => p.id === level?.pattern)?.label ?? level?.pattern ?? '';
  const lanes = Array.from({ length: timeline.lanes }, (_, i) => i);
  const seconds = Math.round(timeline.seconds * 10) / 10;

  const watch = (at: number, now = false) => {
    setWatchAt(at);
    if (timer.current) clearTimeout(timer.current);
    const go = () => onWatch(at > 0 ? start + at : index > 0 ? start : null);
    if (now) go();
    else timer.current = setTimeout(go, SCRUB_DEBOUNCE_MS);
  };

  const tapSpot = (at: number, lane: number) => {
    const here = pieceAt(level, at, lane);
    if (here) {
      setSelected({ at, lane });
      return;
    }
    setSelected(null);
    if (!chosen) return;
    const levels = placePiece(manifest, draft, index, timeline.lanes > 1 || spec.lanes ? { at, kind: chosen, lane } : { at, kind: chosen });
    if (!levels) return;
    apply({ levels, ...(draft.rules ? { rules: draft.rules } : {}) });
    // The preview runs to just before the new thing, so the creator watches it come.
    watch(Math.max(0, at - WATCH_LEAD), true);
  };

  const selectedPiece = selected ? pieceAt(level, selected.at, selected.lane) : undefined;
  const keepRules = draft.rules ? { rules: draft.rules } : {};

  return (
    <section className="paint" aria-labelledby={`${id}-title`} data-testid="painter" data-level={index} data-invalid={errors?.length ? 'true' : undefined}>
      <h4 className="create__sub-title" id={`${id}-title`}>
        {PAINT_COPY.painter}
      </h4>
      {draft.levels.length > 1 ? (
        <div className="create__chipset" role="group" aria-label={PAINT_COPY.levelPick}>
          {draft.levels.map((l, i) => (
            <button
              key={i}
              type="button"
              className="mood"
              aria-pressed={i === index}
              data-testid="paint-level"
              data-painted={l.pieces !== undefined ? 'true' : 'false'}
              onClick={() => {
                setLevelIndex(i);
                setSelected(null);
                setWatchAt(0);
                if (onLevel) onLevel(i);
                else onWatch(i > 0 ? levelStart(manifest, draft, i) : null);
              }}
            >
              Level {i + 1}
            </button>
          ))}
        </div>
      ) : null}
      <p className="create__hint" data-testid="paint-line">
        {timeline.painted ? PAINT_COPY.painted(index + 1, seconds, timeline.pieces.length) : PAINT_COPY.built(index + 1, pattern, seconds)}
      </p>

      <div className="paint__palette" role="group" aria-label={PAINT_COPY.palette}>
        {palette.map((k) => (
          <button key={k} type="button" className="create__chip create__chip--sound paint__kind" aria-pressed={chosen === k} data-testid="paint-kind" data-kind={k} onClick={() => setKind(k)}>
            <KindIcon kind={k} />
            {PAINT_KIND_INFO[k].label}
          </button>
        ))}
      </div>
      {chosen ? <p className="create__hint paint__kind-hint">{PAINT_KIND_INFO[chosen].hint}</p> : null}

      <div className="paint__track" role="group" aria-label={`Timeline of level ${index + 1}, ${seconds} s`} data-testid="paint-track" data-lanes={timeline.lanes}>
        <div className="paint__ruler" aria-hidden="true">
          {timeline.spots.map((at) => (
            <span key={at} className="paint__tick" data-whole={Number.isInteger(at) ? 'true' : undefined}>
              {Number.isInteger(at) ? `${at} s` : ''}
            </span>
          ))}
        </div>
        {lanes.map((lane) => (
          <div key={lane} className="paint__lane" data-lane={lane}>
            {timeline.spots.map((at) => {
              const piece = pieceAt(level, at, lane);
              const warn = warnAt.get(spotKey(at, lane));
              const where = timeline.lanes > 1 ? `${at} s, lane ${lane + 1}` : `${at} s`;
              const isSelected = selected?.at === at && selected.lane === lane;
              return (
                <button
                  key={at}
                  type="button"
                  className="paint__spot"
                  aria-label={piece ? `${where}: ${PAINT_KIND_INFO[piece.kind].label}` : `${where}: empty`}
                  aria-pressed={piece ? isSelected : undefined}
                  data-testid="paint-spot"
                  data-at={at}
                  data-lane={lane}
                  data-kind={piece?.kind}
                  data-warn={warn ? warn.kind : undefined}
                  onClick={() => tapSpot(at, lane)}
                >
                  {piece ? <KindIcon kind={piece.kind} /> : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {selectedPiece && selected ? (
        <div className="paint__selected diecut" role="group" aria-label={PAINT_COPY.selected(PAINT_KIND_INFO[selectedPiece.kind].label, selected.at)} data-testid="paint-selected">
          <p className="paint__selected-line">{PAINT_COPY.selected(PAINT_KIND_INFO[selectedPiece.kind].label, selected.at)}</p>
          <div className="paint__selected-actions">
            <button
              type="button"
              className="btn btn--ghost create__small"
              data-testid="paint-remove"
              onClick={() => {
                const levels = removePiece(draft, index, selected.at, selected.lane);
                setSelected(null);
                if (levels) apply({ levels, ...keepRules });
              }}
            >
              {PAINT_COPY.remove}
            </button>
            {chosen && chosen !== selectedPiece.kind ? (
              <button
                type="button"
                className="btn btn--ghost create__small"
                data-testid="paint-change"
                onClick={() => {
                  const levels = changePiece(manifest, draft, index, selected.at, selected.lane, chosen);
                  if (levels) apply({ levels, ...keepRules });
                }}
              >
                {PAINT_COPY.makeIt(PAINT_KIND_INFO[chosen].label)}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {rules && !rules.canPlace ? <p className="create__hint">{PAINT_COPY.full(rules.perLevel)}</p> : null}

      <div className="create__slider paint__watch">
        <label className="create__label" htmlFor={`${id}-watch`}>
          {PAINT_COPY.watch}
        </label>
        <input
          id={`${id}-watch`}
          className="create__range"
          type="range"
          min={0}
          max={Math.max(spec.step, timeline.spots.at(-1) ?? seconds)}
          step={spec.step}
          value={watchAt}
          data-testid="paint-watch"
          aria-valuetext={`${watchAt} s`}
          onChange={(event) => watch(Number(event.target.value))}
        />
        <output className="create__value" htmlFor={`${id}-watch`} data-testid="paint-watch-value">
          {watchAt} s
        </output>
      </div>

      <div className="paint__tools">
        <button type="button" className="btn btn--ghost create__small" disabled={!canUndo} data-testid="paint-undo" onClick={undo}>
          <UndoIcon />
          {PAINT_COPY.undo}
        </button>
        <button type="button" className="btn btn--ghost create__small" disabled={!canRedo} data-testid="paint-redo" onClick={redo}>
          <UndoIcon className="paint__redo" />
          {PAINT_COPY.redo}
        </button>
        <button type="button" className="btn btn--ghost create__small" aria-pressed={playing} data-testid="play-from-here" onClick={() => onPlay(playing ? null : start + watchAt)}>
          {playing ? PAINT_COPY.stop : PAINT_COPY.playFrom}
        </button>
        {timeline.painted ? (
          <button
            type="button"
            className="btn btn--ghost create__small"
            data-testid="paint-clear"
            onClick={() => {
              const levels = clearPainting(draft, index);
              setSelected(null);
              if (levels) apply({ levels, ...keepRules });
            }}
          >
            {PAINT_COPY.clear}
          </button>
        ) : null}
      </div>

      {warnings.length ? (
        <ul className="paint__warnings" data-testid="paint-warnings">
          {warnings.map((w) => (
            <li key={`${w.level}:${w.at}:${w.lane ?? 0}:${w.kind}`} className="create__note" data-level={w.level} data-kind={w.kind}>
              {draft.levels.length > 1 ? `Level ${w.level + 1}. ` : ''}
              {w.message}
            </li>
          ))}
        </ul>
      ) : null}
      {errors?.length ? (
        <p className="create__error" data-testid="field-error" data-field="paint">
          {errors.join(' ')}
        </p>
      ) : null}
    </section>
  );
}

interface RuleCardsProps {
  manifest: TemplateManifest;
  draft: Game;
  errors?: string[];
  apply: (next: Snapshot) => void;
}

function RuleCards({ manifest, draft, errors, apply }: RuleCardsProps) {
  const id = useId();
  const spec = manifest.rules;
  const [card, setCard] = useState<Partial<RuleCard>>({});
  if (!spec) return null;
  const rules = ruleCardRules(manifest, draft);
  const warnings = ruleWarnings(manifest, draft);
  const cards = draft.rules ?? [];
  const whole = isCompleteCard(spec, card, draft.levels.length);
  const range = card.when ? triggerRange(card.when, draft.levels.length) : null;
  const values = card.effect ? RULE_EFFECT_VALUES[card.effect] : [];

  const pickWhen = (when: RuleTrigger) => {
    const r = triggerRange(when, draft.levels.length);
    const value = Math.min(r.max, Math.max(r.min, RULE_VALUE_DEFAULTS[when]));
    const { cooldown: _c, ...rest } = card;
    setCard(when === 'level' ? { ...rest, when, value } : { ...card, when, value });
  };
  const pickEffect = (effect: RuleEffect) => {
    const { to: _t, ...rest } = card;
    const first = RULE_EFFECT_VALUES[effect][0];
    setCard(first === undefined ? { ...rest, effect } : { ...rest, effect, to: first });
  };
  const add = () => {
    const next = addRuleCard(manifest, draft, card);
    if (!next) return;
    apply({ levels: draft.levels, rules: next });
    setCard({});
  };

  return (
    <section className="cards" aria-labelledby={`${id}-title`} data-testid="rule-cards" data-invalid={errors?.length ? 'true' : undefined}>
      <h4 className="create__sub-title" id={`${id}-title`}>
        {PAINT_COPY.cards}
      </h4>
      <p className="create__hint">{PAINT_COPY.cardsLine(spec.max)}</p>
      {cards.length ? (
        <ol className="cards__list">
          {cards.map((c, i) => (
            <li key={`${i}:${c.when}:${c.value}:${c.effect}:${c.to ?? ''}`} className="cards__card" data-testid="rule-card" data-when={c.when} data-effect={c.effect}>
              <span className="cards__number" aria-hidden="true">
                {i + 1}
              </span>
              <span className="cards__sentence">{ruleSentence(c)}</span>
              <button
                type="button"
                className="btn btn--ghost create__small"
                aria-label={PAINT_COPY.removeCard(i + 1)}
                data-testid="remove-rule"
                onClick={() => {
                  const next = removeRuleCard(draft, i);
                  if (next !== null) apply({ levels: draft.levels, ...(next ? { rules: next } : {}) });
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ol>
      ) : null}

      {rules?.canAdd ? (
        <div className="cards__composer" data-testid="rule-composer">
          <span className="create__label" id={`${id}-when`}>
            {PAINT_COPY.when}
          </span>
          <div className="create__chipset" role="group" aria-labelledby={`${id}-when`}>
            {spec.triggers.map((t) => (
              <button key={t} type="button" className="mood" aria-pressed={card.when === t} data-testid="rule-when" data-when={t} onClick={() => pickWhen(t)}>
                {RULE_TRIGGER_LABELS[t]}
              </button>
            ))}
          </div>
          {card.when && range ? (
            card.when === 'level' ? (
              <div className="create__chipset" role="group" aria-label="Which level">
                {Array.from({ length: range.max - range.min + 1 }, (_, i) => range.min + i).map((n) => (
                  <button key={n} type="button" className="mood" aria-pressed={card.value === n} data-testid="rule-level" data-level={n} onClick={() => setCard({ ...card, value: n })}>
                    Level {n}
                  </button>
                ))}
              </div>
            ) : (
              <div className="create__slider">
                <input
                  className="create__range"
                  type="range"
                  aria-label={`${RULE_TRIGGER_LABELS[card.when]} (${RULE_TRIGGER_UNITS[card.when]})`}
                  min={range.min}
                  max={range.max}
                  step={range.step}
                  value={card.value ?? range.min}
                  data-testid="rule-value"
                  onChange={(event) => setCard({ ...card, value: Number(event.target.value) })}
                />
                <output className="create__value" data-testid="rule-value-text">
                  {card.value} {RULE_TRIGGER_UNITS[card.when]}
                </output>
              </div>
            )
          ) : null}
          <span className="create__label" id={`${id}-then`}>
            {PAINT_COPY.then}
          </span>
          <div className="create__chipset" role="group" aria-labelledby={`${id}-then`}>
            {spec.effects.map((e) => (
              <button key={e} type="button" className="mood" aria-pressed={card.effect === e} data-testid="rule-effect" data-effect={e} onClick={() => pickEffect(e)}>
                {RULE_EFFECT_LABELS[e]}
              </button>
            ))}
          </div>
          {values.length ? (
            <div className="create__chipset" role="group" aria-label={card.effect ? RULE_EFFECT_LABELS[card.effect] : ''}>
              {values.map((v) => (
                <button key={v} type="button" className="mood" aria-pressed={card.to === v} data-testid="rule-to" data-to={v} onClick={() => setCard({ ...card, to: v })}>
                  {RULE_VALUE_LABELS[v] ?? v}
                </button>
              ))}
            </div>
          ) : null}
          {card.when && card.when !== 'level' ? (
            <>
              <span className="create__label" id={`${id}-fires`}>
                {PAINT_COPY.fires}
              </span>
              <div className="create__chipset" role="group" aria-labelledby={`${id}-fires`}>
                <button type="button" className="mood" aria-pressed={card.cooldown === undefined} data-testid="rule-cooldown" data-cooldown="once" onClick={() => setCard(withoutCooldown(card))}>
                  {PAINT_COPY.once}
                </button>
                {RULE_COOLDOWN_CHOICES.map((s) => (
                  <button key={s} type="button" className="mood" aria-pressed={card.cooldown === s} data-testid="rule-cooldown" data-cooldown={s} onClick={() => setCard({ ...card, cooldown: s })}>
                    {PAINT_COPY.every(s)}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          <p className="create__hint" data-testid="rule-sentence" aria-live="polite">
            {whole ? ruleSentence(card as RuleCard) : PAINT_COPY.unfinished}
          </p>
          <button type="button" className="btn btn--ghost cards__add" aria-disabled={whole ? undefined : 'true'} data-testid="add-rule" onClick={add}>
            {PAINT_COPY.addCard}
          </button>
        </div>
      ) : (
        <p className="create__hint">{PAINT_COPY.cardsFull(spec.max)}</p>
      )}
      {warnings.length ? (
        <ul className="paint__warnings" data-testid="rule-warnings">
          {warnings.map((w) => (
            <li key={w.index} className="create__note">
              {w.message}
            </li>
          ))}
        </ul>
      ) : null}
      {errors?.length ? (
        <p className="create__error" data-testid="field-error" data-field="rules">
          {errors.join(' ')}
        </p>
      ) : null}
    </section>
  );
}

function withoutCooldown(card: Partial<RuleCard>): Partial<RuleCard> {
  const { cooldown: _c, ...rest } = card;
  return rest;
}

/** How many calm warnings the advanced tools show (the publish band's one line counts them). */
export function advancedWarnings(manifest: TemplateManifest, draft: Game): number {
  return paintWarnings(manifest, draft).length + ruleWarnings(manifest, draft).length;
}
