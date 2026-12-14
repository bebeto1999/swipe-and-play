import { teaserStickerText, type TeaserSticker } from '@sap/shared/teasers';
import { ClapperIcon, CodeIcon, CrownIcon } from '../feed/icons';

/**
 * Part 2, "Teasers": the sticker drawn over a teaser's video (never burned into it: the worker makes the video without
 * one, the viewer and the maker draw it). Fixed words only (`TEASER_STICKER_NAMES`); "Beat my score" reads the creator's
 * live best on that game ("Beat my 1,535"), from the circles' read.
 * Stories (2026-12-11): two more, each with its mark as "Beat my score" has its crown: "Devlog" (code's brackets, on the
 * violet of the drawn avatars) and "Behind the scenes" (a clapperboard, light words on the ground's ink).
 */
export function TeaserStickerArt({ sticker, best, size = 'lg' }: { sticker: TeaserSticker | null; best?: number | null; size?: 'sm' | 'lg' }) {
  if (!sticker) return null;
  const mark = size === 'lg' ? 20 : 14;
  return (
    <span className={`teaser-sticker teaser-sticker--${size}`} data-sticker={sticker} data-testid="teaser-sticker">
      {sticker === 'beat-my-score' ? <CrownIcon width={mark} height={mark} strokeWidth={2.2} /> : null}
      {sticker === 'devlog' ? <CodeIcon width={mark} height={mark} strokeWidth={2.6} /> : null}
      {sticker === 'behind-the-scenes' ? <ClapperIcon width={mark} height={mark} strokeWidth={2.2} /> : null}
      <span className="teaser-sticker__words">{teaserStickerText(sticker, best ?? null)}</span>
    </span>
  );
}
