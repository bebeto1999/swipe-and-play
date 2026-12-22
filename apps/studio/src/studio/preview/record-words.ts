/** What the play test says around "Record my play" (the preview editor, part 5a). */
import { t } from '@sap/shared/i18n';
import type { RecordProblem } from '@sap/mminer/runtime/bridge';

const secs = (ms: number) => `${Math.round(ms / 1000)} s`;

export const RECORD_WORDS = {
  start: t('Record my play'),
  stop: t('Stop recording'),
  hint: t('Tap Rec, play your game, then tap it again. Up to 60 seconds.'),
  notYet: t('Wait for the game to start, then tap Rec.'),
  paused: t('Resume the game first, then tap Rec.'),
  kept: (ms: number) => t`Take kept (${secs(ms)}). Pick the best part in Make a preview.`,
  notKept: t('The take could not be kept on this device. Free some space and try again.'),
};

export function recordProblemWords(p: RecordProblem): string {
  switch (p) {
    case 'unsupported': return t('This browser can\'t record your play. Try another browser.');
    case 'no-game': return t('Start the game first, then tap Rec.');
    case 'tainted': return t('Part of this game can\'t be recorded, so no take was made.');
    default: return t('The recording did not finish. Try again.');
  }
}
