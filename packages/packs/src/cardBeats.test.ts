import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LOOP_SECONDS, loopNotes } from './sounds';

/**
 * v2.0 step 18 (`crtmpl2`): a Beat deck is timing to MUSIC: every note of its beats reaches the hit line on a note of its
 * pack's loop. The loop starts with the card (`Sounds.restartMusic`), a note reaches the line `BEAT_LEAD_SECONDS` (2 s,
 * `@sap/runtime`) after its tap's time, and the loop is `LOOP_SECONDS` long at 120 a minute: so `(t + 2000) mod 4000` is the
 * onset of one of the loop's notes (`loopNotes(pack)`, the same notes `synthSounds` renders into `loop.wav`).
 */
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const LEAD_MS = 2000;
// v2.0 step 20c: and the catalog's mixed decks with a Beat card (`fixtures/catalog/`).
const BEAT_DECKS = ['cards/dumpling-drums', 'cards/keep-the-fire', 'cards/rooftop-records', 'catalog/candy-parade'];

describe('the Beat decks play on their pack’s music (step 18)', () => {
  for (const name of BEAT_DECKS) {
    it(`${name}: every note lands on a note of the loop`, () => {
      const deck = JSON.parse(readFileSync(`${ROOT}packages/deck/fixtures/${name}.json`, 'utf8')) as { pack: string; beats: Array<{ id: string; taps: Array<{ t: number }> }> };
      const onsets = new Set(loopNotes(deck.pack).map((n) => Math.round(n.at * 1000)));
      expect(onsets.size).toBeGreaterThan(8);
      for (const beat of deck.beats) {
        expect(beat.taps.length, beat.id).toBeGreaterThan(15);
        for (const tap of beat.taps) expect(onsets.has((tap.t + LEAD_MS) % (LOOP_SECONDS * 1000)), `${beat.id} ${tap.t}`).toBe(true);
      }
    });
  }
});
