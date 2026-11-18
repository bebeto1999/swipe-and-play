import { useEffect, useId, useRef, useState } from 'react';
import { MOODS, MOOD_LABELS, TASTE_MOODS_MAX, TASTE_TIMES, TASTE_TIME_LABELS, isTasteTime, type MoodId, type Taste as PlayerTaste, type TasteTime } from '@sap/shared';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { toggleMood, trackTaste, type TasteAnswer } from './answer';

/**
 * Taste (step 20, `k7tucep`; the prototype's "taste" screen, "Mood and session"): the one short
 * question after the welcome's Play as guest, for a new player. Up to three moods as chips (toggle
 * buttons, `aria-pressed`; the others turn `aria-disabled` once three are picked) and how long the
 * player has (a native select: a couple of minutes, about ten minutes, longer, or not sure), then the
 * pink Start playing and a Skip link. Optional: Skip is one tap and lands on the feed, and nothing here
 * ever blocks play. The answer seeds the feed's opening (`feed/order.ts` `tasteCost`) and is logged
 * once as `taste` (`{moods, time, skipped}`); the app keeps it on the device (`answer.ts`).
 *
 * Built like the welcome on the sheet: a tilted paper sticker carrying the question, and level beneath
 * it the answers (chips, the select) and the actions (the pink pill across the column, Skip under it);
 * the controls sit level because a tilted surface makes them read taller than they are (gate 39b).
 */
export const TASTE_TITLE = 'What’s your mood?';
export const TASTE_LINE = 'Pick up to three and we deal games that fit first.';
export const TASTE_TIME_LABEL = 'How long have you got?';
/** The select's first option: the player did not say (the feed then prefers no length). */
export const TASTE_TIME_UNSAID = 'Not sure';
export const START_PLAYING = 'Start playing';
export const SKIP_TASTE = 'Skip';

export interface TasteProps {
  /** The answer kept from an earlier visit (the screen opened again from the welcome): its picks start pressed. */
  initial?: TasteAnswer | null;
  /** Start playing (the picks) or Skip (nothing picked): the app keeps the answer and shows the home. Called once. */
  onDone: (answer: TasteAnswer) => void;
  /** Every change of the picks, before Start: the app warms the first card the picks would deal. */
  onChange?: (taste: PlayerTaste) => void;
  /** Where the answer is tracked (`taste`); the app's pipeline by default. */
  events?: Tracker;
}

export function Taste({ initial, onDone, onChange, events }: TasteProps) {
  const titleId = useId();
  const lineId = useId();
  const timeId = useId();
  const [moods, setMoods] = useState<MoodId[]>(() => (initial && !initial.skipped ? initial.moods.slice(0, TASTE_MOODS_MAX) : []));
  const [time, setTime] = useState<TasteTime | undefined>(() => (initial && !initial.skipped ? initial.time : undefined));
  const firstChip = useRef<HTMLButtonElement>(null);
  const done = useRef(false);
  const full = moods.length >= TASTE_MOODS_MAX;

  // The screen replaces the welcome's pill under the player's finger: focus goes to the first chip.
  useEffect(() => {
    firstChip.current?.focus({ preventScroll: true });
  }, []);

  const changed = (nextMoods: MoodId[], nextTime: TasteTime | undefined) => onChange?.(nextTime ? { moods: nextMoods, time: nextTime } : { moods: nextMoods });

  const toggle = (mood: MoodId) => {
    const next = toggleMood(moods, mood);
    if (next.length === moods.length && next.every((m, i) => m === moods[i])) return; // full: the tap changes nothing
    setMoods(next);
    changed(next, time);
  };

  const pickTime = (value: string) => {
    const next = isTasteTime(value) ? value : undefined;
    setTime(next);
    changed(moods, next);
  };

  const finish = (answer: TasteAnswer) => {
    if (done.current) return;
    done.current = true;
    trackTaste(events ?? appEvents(), answer);
    onDone(answer);
  };

  return (
    <section className="taste" aria-labelledby={titleId} data-testid="taste">
      <div className="taste__sticker diecut">
        <h2 className="taste__title" id={titleId}>
          {TASTE_TITLE}
        </h2>
        <p className="taste__line" id={lineId}>
          {TASTE_LINE}
        </p>
      </div>
      <div className="taste__moods" role="group" aria-labelledby={titleId} aria-describedby={lineId} data-testid="taste-moods">
        {MOODS.map((mood, i) => {
          const on = moods.includes(mood);
          return (
            <button
              key={mood}
              ref={i === 0 ? firstChip : undefined}
              type="button"
              className="mood"
              data-mood={mood}
              aria-pressed={on}
              aria-disabled={full && !on ? true : undefined}
              onClick={() => toggle(mood)}
            >
              {MOOD_LABELS[mood]}
            </button>
          );
        })}
      </div>
      <div className="taste__time">
        <label className="taste__label" htmlFor={timeId}>
          {TASTE_TIME_LABEL}
        </label>
        <select className="taste__select" id={timeId} value={time ?? ''} onChange={(event) => pickTime(event.target.value)}>
          <option value="">{TASTE_TIME_UNSAID}</option>
          {TASTE_TIMES.map((value) => (
            <option key={value} value={value}>
              {TASTE_TIME_LABELS[value]}
            </option>
          ))}
        </select>
      </div>
      <div className="taste__actions">
        <button type="button" className="btn btn--primary taste__start" onClick={() => finish(time ? { moods, time } : { moods })}>
          {START_PLAYING}
        </button>
        <button type="button" className="taste__skip" onClick={() => finish({ moods: [], skipped: true })}>
          {SKIP_TASTE}
        </button>
      </div>
    </section>
  );
}
