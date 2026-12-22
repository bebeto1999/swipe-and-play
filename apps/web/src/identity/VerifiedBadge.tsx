import { t } from '@sap/shared/i18n';
import { CheckIcon } from '../feed/icons';

/**
 * The verified badge the owner gives by hand (`private.set_verified`, 2026-12-09): a cyan disc with a check, beside a name or
 * a handle. Since part 4b ("faces everywhere") it shows wherever a handle does: the profile and a creator's page, Home, the
 * feed card's creator chip, the comments, the best's and the crown's pills, Activity and the "Made by" cards. Its word is for
 * assistive tech ("Verified"); `title` gives it to a pointer.
 */
export const VERIFIED = t('Verified');

export function VerifiedBadge({ className }: { className?: string }) {
  return (
    <span className={`verified${className ? ` ${className}` : ''}`} data-testid="verified" title={VERIFIED}>
      <CheckIcon width={12} height={12} />
      <span className="visually-hidden">{VERIFIED}</span>
    </span>
  );
}
