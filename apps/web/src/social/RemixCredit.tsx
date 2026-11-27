import { earlierWords, remixChainWords, remixEarlier, remixLine, type RemixCreditWords } from '@sap/deck/remixWords';
import { RemixIcon } from '../feed/icons';

/**
 * v2.0 step 22 (`e2remix`): a remix's chain of credit where a player sees the game (the feed card under the creator line,
 * Studio's world on a remix, a remixed brick on the shelf): "Remix of Puff Flyer by Swipe And Play", and when the chain is
 * longer "and 2 before"; the whole chain for a screen reader. Names only, as each game's own card shows them (no link, no
 * avatar, no count): a remix never shows a creator more than their own card does (the server reads each name today:
 * someone whose game is down reads "a player").
 */
export function RemixCredit({ remix, noun = 'game', className, testId = 'card-remix' }: { remix: { of: string; chain: readonly RemixCreditWords[] }; noun?: 'game' | 'brick'; className?: string; testId?: string }) {
  const line = remixLine(remix, noun);
  if (!line) return null;
  const earlier = earlierWords(remixEarlier(remix));
  return (
    <p className={`remix-credit${className ? ` ${className}` : ''}`} data-testid={testId} data-of={remix.of} data-chain={remix.chain.length}>
      <RemixIcon width={16} height={16} />
      <span className="remix-credit__line" aria-hidden="true">
        {line}
        {earlier ? <span className="remix-credit__more"> {earlier}</span> : null}
      </span>
      <span className="visually-hidden">{`A remix: ${remixChainWords(remix, noun)}.`}</span>
    </p>
  );
}
