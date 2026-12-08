import { CloseIcon, HeartIcon, TapIcon } from './icons';
import { SKIP_TIPS, TIP_AGAIN_ALONE, TIP_WORDS, type TipId } from './tutorial';

export interface TutorialTipProps {
  tip: TipId;
  /** An opened game (no feed to swipe): `again` says "Tap to play again" alone. */
  standalone?: boolean;
  onSkip: () => void;
}

/**
 * One first-games tip (v2.0 step 10+, `tutorial.ts`): the white note sticker with the gesture's icon and
 * its words, a little see-through so the game shows behind it, and the corner round's cross beside it to
 * skip the tips for good. Over the card's tap layer, but it takes no tap of its own except the cross:
 * a tap on the words is the screen's (it plays). Drawn for the eye: the gestures it teaches are a
 * finger's, and the keyboard and a screen reader have the card's own controls (hidden from both, the
 * cross out of the Tab order).
 */
export function TutorialTip({ tip, standalone = false, onSkip }: TutorialTipProps) {
  const words = tip === 'again' && standalone ? TIP_AGAIN_ALONE : TIP_WORDS[tip];
  return (
    <div className="card__tip" aria-hidden="true" data-testid="tip" data-tip={tip}>
      <p className="card__note card__tip-line">
        {tip === 'like' ? <HeartIcon width={22} height={22} /> : <TapIcon width={22} height={22} />}
        <span>{words}</span>
      </p>
      <button type="button" className="corner-icon card__tip-skip" tabIndex={-1} aria-label={SKIP_TIPS} data-testid="tip-skip" onClick={onSkip}>
        <CloseIcon width={18} height={18} strokeWidth={2.4} />
      </button>
    </div>
  );
}
