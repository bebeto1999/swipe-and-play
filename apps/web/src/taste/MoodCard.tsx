import { t } from '@sap/shared/i18n';
import { useId, useRef, useState } from 'react';
import { MOODS, MOOD_LABELS, TASTE_MOODS_MAX, TASTE_TIMES, TASTE_TIME_LABELS, type MoodId, type TasteTime } from '@sap/shared';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { toggleMood, toggleTime, trackTaste, type TasteAnswer } from './answer';
import { CheckIcon } from '../feed/icons';

/**
 * The mood card (v1.1 step 5, `socmood`): the step 20 question as a card in the feed, not a gate before
 * it. TikTok gives content first and infers taste; here the recommender learns from the first plays and
 * this card only speeds it up, so a new player meets it as the feed's 4th card (`MOOD_CARD_AFTER`), after
 * three games, and a swipe past it is the skip. Six mood chips (up to three: the rest turn
 * `aria-disabled`), three length chips (one at most; a tap on the picked one takes it back) and one pink
 * "Deal me these". No select, no game frame, no Play pill, no rail.
 *
 * Deal me these logs `taste` once (`{moods, time?}`, a ref guard) and hands the answer on; the feed then
 * re-deals the cards after it (`retasteOrder`, and the ranked feed's next page with the picks). The swipe
 * past it is the feed's to see (`Feed.tsx`): it logs `taste {skipped}` once and drops the card.
 *
 * Afterglow (2026-12-07, docs/afterglow/canvas/AfterglowMood): on the ground, the question in Unbounded and one muted
 * line, then the six moods as glass tiles two a row (picked: light with a tick), "How long have you got?" over three
 * tiles, and the coral Deal me these across the column. Styles: `styles/taste.css`.
 */
export const TASTE_TITLE = t('What’s your mood?');
export const MOOD_CARD_LINE = t('Pick up to three and the next games fit. Or swipe on.');
export const TASTE_TIME_LABEL = t('How long have you got?');
export const DEAL_ME_THESE = t('Deal me these');
/** The step 20 screen's line, kept for anything that still quotes it. */
export const TASTE_LINE = t('Pick up to three and we deal games that fit first.');

export interface MoodCardProps {
  /** The card is the one on screen. */
  active?: boolean;
  /** The answer kept from before (the card opened again from the profile): its picks start pressed. */
  initial?: TasteAnswer | null;
  /** Deal me these: the picks (none picked is an answer too: nothing steers). Called once. */
  onDone: (answer: TasteAnswer) => void;
  /** Where the answer is tracked (`taste`); the app's pipeline by default. */
  events?: Pick<Tracker, 'track'>;
}

export function MoodCard({ active = true, initial, onDone, events }: MoodCardProps) {
  const titleId = useId();
  const lineId = useId();
  const timeId = useId();
  const [moods, setMoods] = useState<MoodId[]>(() => (initial && !initial.skipped ? initial.moods.slice(0, TASTE_MOODS_MAX) : []));
  const [time, setTime] = useState<TasteTime | undefined>(() => (initial && !initial.skipped ? initial.time : undefined));
  const done = useRef(false);
  const full = moods.length >= TASTE_MOODS_MAX;

  const toggle = (mood: MoodId) => {
    const next = toggleMood(moods, mood);
    if (next.length === moods.length && next.every((m, i) => m === moods[i])) return; // full: the tap changes nothing
    setMoods(next);
  };

  const deal = () => {
    if (done.current) return;
    done.current = true;
    const answer: TasteAnswer = time ? { moods, time } : { moods };
    trackTaste(events ?? appEvents(), answer);
    onDone(answer);
  };

  return (
    <section className="card card--mood" aria-labelledby={titleId} data-testid="mood-card" data-active={active ? 'true' : 'false'}>
      <div className="mood-ask">
        <div className="mood-ask__head">
          <h2 className="mood-ask__title" id={titleId}>
            {TASTE_TITLE}
          </h2>
          <p className="mood-ask__line" id={lineId}>
            {MOOD_CARD_LINE}
          </p>
        </div>
        <div className="mood-ask__chips" role="group" aria-labelledby={titleId} aria-describedby={lineId} data-testid="mood-chips">
          {MOODS.map((mood) => {
            const on = moods.includes(mood);
            return (
              <button key={mood} type="button" className="mood mood--tile" data-mood={mood} aria-pressed={on} aria-disabled={full && !on ? true : undefined} onClick={() => toggle(mood)}>
                {MOOD_LABELS[mood]}
                {on ? <CheckIcon width={18} height={18} strokeWidth={2.8} /> : null}
              </button>
            );
          })}
        </div>
        <div className="mood-ask__time" role="group" aria-labelledby={timeId} data-testid="length-chips">
          <p className="mood-ask__label" id={timeId}>
            {TASTE_TIME_LABEL}
          </p>
          <div className="mood-ask__times">
            {TASTE_TIMES.map((value) => (
              <button key={value} type="button" className="mood mood--time" data-time={value} aria-pressed={time === value} onClick={() => setTime((now) => toggleTime(now, value))}>
                {TASTE_TIME_LABELS[value]}
              </button>
            ))}
          </div>
        </div>
        <button type="button" className="btn btn--primary mood-ask__deal" data-testid="mood-deal" onClick={deal}>
          {DEAL_ME_THESE}
        </button>
      </div>
    </section>
  );
}
