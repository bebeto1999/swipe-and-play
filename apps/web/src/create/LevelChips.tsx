import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { addGameLevel, duplicateGameLevel, levelRules, moveGameLevel, nextLevelSeed, removeGameLevel, type Game, type TemplateManifest } from '@sap/templates';
import { PlusIcon } from '../feed/icons';

/**
 * v1.2 step 5 (`credit0`): the levels as a sideways row of chips on the preview side. A tap shows the level (the
 * preview seeks to its start, the form and the painter open on it); a LONG PRESS then a sideways drag moves it
 * (the chip lifts and takes its place under the finger; let go to drop it). Before the long press a sideways
 * move scrolls the row and a vertical one is the page's (the chips are `touch-action: pan-y`: the browser keeps
 * every vertical swipe, nothing is prevented). A chip's menu (the ⋯ beside it) is the way without dragging, for
 * the keyboard and screen readers: Move earlier, Move later, Duplicate, Delete; "Add a level" ends the row and
 * asks which pattern. Every change goes through `@sap/templates` levelEdit.ts, so painted pieces travel with
 * their level and a rule card that names a level number follows it.
 */
export const LEVEL_CHIPS_COPY = {
  row: 'Levels, in play order',
  hint: 'Tap a level to watch it. Press and hold, then slide sideways to move it.',
  chip: (n: number, pattern: string) => `Level ${n}: ${pattern}`,
  more: (n: number) => `More for level ${n}`,
  earlier: 'Move earlier',
  later: 'Move later',
  duplicate: 'Duplicate',
  remove: 'Delete',
  add: 'Add a level',
  addWhich: 'Which kind of level?',
  close: 'Done',
  moved: (n: number, to: number) => `Level ${n} is now level ${to}.`,
} as const;

/** How long a finger rests on a chip before it lifts for a drag. */
export const LONG_PRESS_MS = 400;
/** How far a finger may wander before the press is a scroll instead (CSS pixels). */
export const PRESS_SLOP_PX = 10;

export interface LevelChipsProps {
  manifest: TemplateManifest;
  draft: Game;
  /** The level shown (0-based). */
  selected: number;
  onSelect: (index: number) => void;
  onChange: (next: Game) => void;
}

interface Press {
  index: number;
  pointer: number;
  touch: boolean;
  x0: number;
  y0: number;
  lastX: number;
  timer: ReturnType<typeof setTimeout> | null;
  active: boolean;
  moved: boolean;
}

export function LevelChips({ manifest, draft, selected, onSelect, onChange }: LevelChipsProps) {
  const id = useId();
  const row = useRef<HTMLOListElement>(null);
  const press = useRef<Press | null>(null);
  const swallowClick = useRef(false);
  const [drag, setDrag] = useState<{ index: number; to: number } | null>(null);
  const [menu, setMenu] = useState<number | 'add' | null>(null);
  const [said, setSaid] = useState('');
  const rules = levelRules(manifest, draft.levels);
  const label = (pattern: string) => manifest.levelPatterns.find((p) => p.id === pattern)?.label ?? pattern;

  useEffect(
    () => () => {
      if (press.current?.timer) clearTimeout(press.current.timer);
    },
    [],
  );

  const apply = (next: Game | null, select: number) => {
    if (!next) return;
    onChange(next);
    onSelect(Math.max(0, Math.min(select, next.levels.length - 1)));
  };
  const move = (from: number, to: number) => {
    const next = moveGameLevel(draft, from, to);
    if (!next) return;
    apply(next, to);
    setSaid(LEVEL_CHIPS_COPY.moved(from + 1, to + 1));
  };

  /** Where the dragged chip lands: how many of the other chips' middles lie left of the finger. */
  const dropIndex = (index: number, x: number): number => {
    const chips = [...(row.current?.querySelectorAll<HTMLElement>('[data-testid="level-chip"]') ?? [])];
    let to = 0;
    for (const chip of chips) {
      if (Number(chip.dataset.index) === index) continue;
      const box = chip.getBoundingClientRect();
      if (box.left + box.width / 2 < x) to += 1;
    }
    return to;
  };

  const end = () => {
    const p = press.current;
    if (p?.timer) clearTimeout(p.timer);
    press.current = null;
    setDrag(null);
  };

  const onDown = (event: PointerEvent<HTMLButtonElement>, index: number) => {
    swallowClick.current = false;
    if (event.button !== 0 || draft.levels.length < 2) return;
    const element = event.currentTarget;
    const pointer = event.pointerId;
    const p: Press = { index, pointer, touch: event.pointerType !== 'mouse', x0: event.clientX, y0: event.clientY, lastX: event.clientX, timer: null, active: false, moved: false };
    p.timer = setTimeout(() => {
      if (press.current !== p) return;
      p.timer = null;
      p.active = true;
      try {
        element.setPointerCapture(pointer);
      } catch {
        // the pointer is gone already
      }
      setDrag({ index, to: index });
    }, LONG_PRESS_MS);
    press.current = p;
  };

  const onMove = (event: PointerEvent<HTMLButtonElement>) => {
    const p = press.current;
    if (!p || event.pointerId !== p.pointer) return;
    const dx = event.clientX - p.x0;
    const dy = event.clientY - p.y0;
    if (!p.active) {
      // Before the long press: up or down is the page's scroll, sideways scrolls the row (the chips leave the browser no sideways pan).
      if (Math.abs(dy) > PRESS_SLOP_PX && Math.abs(dy) >= Math.abs(dx)) return end();
      if (Math.abs(dx) > PRESS_SLOP_PX) {
        if (p.timer) clearTimeout(p.timer);
        p.timer = null;
        p.moved = true;
        if (p.touch && row.current) row.current.scrollLeft -= event.clientX - p.lastX;
      }
      p.lastX = event.clientX;
      return;
    }
    // Lifted: the chip takes the place under the finger; near the row's ends the row scrolls on.
    const box = row.current?.getBoundingClientRect();
    if (box && row.current) {
      if (event.clientX < box.left + 32) row.current.scrollLeft -= 12;
      else if (event.clientX > box.right - 32) row.current.scrollLeft += 12;
    }
    const to = dropIndex(p.index, event.clientX);
    setDrag((was) => (was && was.to === to ? was : { index: p.index, to }));
  };

  const onUp = (event: PointerEvent<HTMLButtonElement>) => {
    const p = press.current;
    if (!p || event.pointerId !== p.pointer) return;
    if (p.active) {
      swallowClick.current = true;
      const to = dropIndex(p.index, event.clientX);
      end();
      if (to !== p.index) move(p.index, to);
      return;
    }
    if (p.moved) swallowClick.current = true;
    end();
  };

  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    const was = menu;
    setMenu(null);
    requestAnimationFrame(() => row.current?.querySelector<HTMLElement>(was === 'add' ? '[data-testid="level-chip-add"]' : `[data-index="${was}"] [data-testid="level-chip-menu"]`)?.focus({ preventScroll: true }));
  };

  // The order on screen while a chip is lifted: it sits where it would land (CSS order: the DOM stays, and so does the pointer capture).
  const orderOf = (i: number): number => {
    if (!drag) return i;
    if (i === drag.index) return drag.to;
    const rest = i < drag.index ? i : i - 1;
    return rest < drag.to ? rest : rest + 1;
  };
  const open = typeof menu === 'number' ? menu : null;

  return (
    <div className="levelchips" data-testid="level-chips" data-dragging={drag ? 'true' : undefined}>
      <span className="create__label" id={`${id}-label`}>
        {LEVEL_CHIPS_COPY.row}
      </span>
      <ol ref={row} className="levelchips__row" aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint`}>
        {draft.levels.map((level, i) => (
          <li key={i} className="levelchip" data-testid="level-chip" data-index={i} data-pattern={level.pattern} data-painted={level.pieces !== undefined ? 'true' : undefined} data-lifted={drag?.index === i ? 'true' : undefined} style={drag ? { order: orderOf(i) } : undefined}>
            <button
              type="button"
              className="levelchip__main"
              aria-pressed={i === selected}
              aria-label={LEVEL_CHIPS_COPY.chip(i + 1, label(level.pattern))}
              data-testid="level-chip-main"
              onPointerDown={(event) => onDown(event, i)}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={end}
              onLostPointerCapture={() => press.current?.active && end()}
              onContextMenu={(event) => event.preventDefault()}
              onClick={() => {
                if (swallowClick.current) {
                  swallowClick.current = false;
                  return;
                }
                onSelect(i);
              }}
            >
              <span className="levelchip__n" aria-hidden="true">
                {i + 1}
              </span>
              <span className="levelchip__name" aria-hidden="true">
                {label(level.pattern)}
              </span>
            </button>
            <button type="button" className="levelchip__more" aria-label={LEVEL_CHIPS_COPY.more(i + 1)} aria-expanded={open === i} aria-controls={`${id}-menu`} data-testid="level-chip-menu" onClick={() => setMenu(open === i ? null : i)}>
              <span aria-hidden="true">⋯</span>
            </button>
          </li>
        ))}
        <li className="levelchip levelchip--add" style={drag ? { order: draft.levels.length + 1 } : undefined}>
          <button type="button" className="levelchip__main levelchip__add" aria-expanded={menu === 'add'} aria-controls={`${id}-menu`} aria-disabled={rules.canAdd ? undefined : 'true'} data-testid="level-chip-add" onClick={() => rules.canAdd && setMenu(menu === 'add' ? null : 'add')}>
            <PlusIcon width={18} height={18} />
            {LEVEL_CHIPS_COPY.add}
          </button>
        </li>
      </ol>
      <p className="create__hint" id={`${id}-hint`}>
        {LEVEL_CHIPS_COPY.hint}
      </p>
      <p className="visually-hidden" aria-live="polite">
        {said}
      </p>
      {open !== null && draft.levels[open] ? (
        <div className="levelchips__menu" id={`${id}-menu`} role="group" aria-label={LEVEL_CHIPS_COPY.chip(open + 1, label(draft.levels[open]?.pattern ?? ''))} data-testid="level-menu" onKeyDown={onMenuKey}>
          <button type="button" className="btn btn--ghost create__small" disabled={open === 0} data-testid="level-move-earlier" onClick={() => move(open, open - 1)}>
            {LEVEL_CHIPS_COPY.earlier}
          </button>
          <button type="button" className="btn btn--ghost create__small" disabled={open === draft.levels.length - 1} data-testid="level-move-later" onClick={() => move(open, open + 1)}>
            {LEVEL_CHIPS_COPY.later}
          </button>
          <button
            type="button"
            className="btn btn--ghost create__small"
            disabled={duplicateGameLevel(manifest, draft, open) === null}
            data-testid="level-duplicate"
            onClick={() => {
              apply(duplicateGameLevel(manifest, draft, open), open + 1);
              setMenu(null);
            }}
          >
            {LEVEL_CHIPS_COPY.duplicate}
          </button>
          <button
            type="button"
            className="btn btn--ghost create__small"
            disabled={!rules.canRemove}
            data-testid="level-delete"
            onClick={() => {
              apply(removeGameLevel(manifest, draft, open), Math.min(open, draft.levels.length - 2));
              setMenu(null);
            }}
          >
            {LEVEL_CHIPS_COPY.remove}
          </button>
          <button type="button" className="btn btn--ghost create__small" data-testid="level-menu-close" onClick={() => setMenu(null)}>
            {LEVEL_CHIPS_COPY.close}
          </button>
        </div>
      ) : null}
      {menu === 'add' ? (
        <div className="levelchips__menu" id={`${id}-menu`} role="group" aria-label={LEVEL_CHIPS_COPY.addWhich} data-testid="level-add-menu" onKeyDown={onMenuKey}>
          {manifest.levelPatterns.map((pattern) => (
            <button
              key={pattern.id}
              type="button"
              className="btn btn--ghost create__small"
              data-testid="level-add-pattern"
              data-pattern={pattern.id}
              onClick={() => {
                apply(addGameLevel(manifest, draft, pattern.id, nextLevelSeed(draft.levels)), draft.levels.length);
                setMenu(null);
              }}
            >
              {pattern.label}, {pattern.seconds} s
            </button>
          ))}
          <button type="button" className="btn btn--ghost create__small" data-testid="level-menu-close" onClick={() => setMenu(null)}>
            {LEVEL_CHIPS_COPY.close}
          </button>
        </div>
      ) : null}
    </div>
  );
}
