/** What the play test says around "Record my play" (the preview editor, part 5a). */
import type { RecordProblem } from '@sap/mminer/runtime/bridge';

const secs = (ms: number) => `${Math.round(ms / 1000)} s`;

export const RECORD_WORDS = {
  start: 'Record my play',
  stop: 'Stop recording',
  hint: 'Tap Rec, play your game, then tap it again. Up to 60 seconds.',
  notYet: 'Wait for the game to start, then tap Rec.',
  paused: 'Resume the game first, then tap Rec.',
  kept: (ms: number) => `Take kept (${secs(ms)}). Pick the best part in Make a preview.`,
  notKept: 'The take could not be kept on this device. Free some space and try again.',
};

export function recordProblemWords(p: RecordProblem): string {
  switch (p) {
    case 'unsupported': return 'This browser can\'t record your play. Try another browser.';
    case 'no-game': return 'Start the game first, then tap Rec.';
    case 'tainted': return 'Part of this game can\'t be recorded, so no take was made.';
    default: return 'The recording did not finish. Try again.';
  }
}
