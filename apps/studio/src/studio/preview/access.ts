/**
 * Who may put a face or a voice in a preview (the owner, 2026-12-09): creators of 16 and over. Under 16 the editor
 * offers gameplay and library music only; the face and voice controls do not show at all. The band is the
 * account's (`profiles.age_band`, read by account.ts), the same rule as the face photo (`cameraAccess`):
 *   - an account whose profile says 16 and over: everything;
 *   - a teen, a guest, or an account whose band could not be read: gameplay and music only;
 *   - the studio on its own (no accounts, nothing is ever sent): it asks "Are you 16 or older?" first, as the camera does.
 * The server checks the band again from the database (never the studio's word) before it takes a face or a voice.
 */
import { t } from '@sap/shared/i18n';
import type { PreviewBand } from '@sap/shared/preview';
import { cameraAccess, type Account } from '../account';

export type PreviewAccess = 'full' | 'ask' | 'game-only';

export function previewAccess(a: Account): PreviewAccess {
  const c = cameraAccess(a);
  return c === 'allowed' ? 'full' : c === 'ask' ? 'ask' : 'game-only';
}

/** Whether the face and voice controls show: 16 and over, or the studio on its own after a yes. */
export const faceAndVoiceShown = (access: PreviewAccess, saidSixteen: boolean): boolean => access === 'full' || (access === 'ask' && saidSixteen);

/** The band the edit is checked with on this device. */
export function bandFor(a: Account, saidSixteen: boolean): PreviewBand {
  if (a.kind === 'account') return a.band;
  if (a.kind === 'off') return saidSixteen ? 'adult' : null;
  return null;
}

export const ASK_SIXTEEN = t('Faces and voices are for ages 16 and over. Are you 16 or older?');
/** The consent the creator ticks before the first face or voice recording (the owner's words). */
export const CONSENT_TEXT = t('Your face and voice will be checked and shown with your game. You can delete them any time.');
export const CONSENT_BOX = t('I understand');
