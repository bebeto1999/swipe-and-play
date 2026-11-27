import { describe, expect, it } from 'vitest';
import {
  RECORD_REASONS,
  beatLine,
  holderName,
  nextRung,
  parseGameRecord,
  parseGameRecords,
  parseRecordClaimAnswer,
  parseRecordLadder,
  recordTagText,
  recordTargetLabel,
  rungLine,
  standsLine,
  takesRecord,
  type GameRecord,
} from './records';

const SAM: GameRecord = { game: 'dune-dash', score: 1300, holder: { handle: 'sam', house: false }, mine: false };

describe('the record’s words (v2.0 step 23)', () => {
  it('the tag: Best · @sam · 1,300, Best · you · 1,340, a player without a page, nothing without a score', () => {
    expect(recordTagText(SAM)).toBe('Best · @sam · 1,300');
    expect(recordTagText({ ...SAM, score: 1340, mine: true })).toBe('Best · you · 1,340');
    expect(recordTagText({ ...SAM, holder: { handle: null, house: false } })).toBe('Best · a player · 1,300');
    expect(recordTagText({ ...SAM, holder: { handle: null, house: true } })).toBe('Best · Swipe And Play · 1,300');
    expect(recordTagText({ game: 'x', score: null, holder: null, mine: false })).toBeNull();
    expect(recordTagText(null)).toBeNull();
    expect(holderName({ holder: null, mine: false })).toBe('a player');
    expect(recordTargetLabel(1300)).toBe('Beat the best · 1,300');
  });

  it('a score takes the record above it, or above 0 on an open one', () => {
    expect(takesRecord(SAM, 1301)).toBe(true);
    expect(takesRecord(SAM, 1300)).toBe(false);
    expect(takesRecord({ score: null }, 1)).toBe(true);
    expect(takesRecord({ score: null }, 0)).toBe(false);
    expect(takesRecord(null, 5)).toBe(false);
    expect(takesRecord(SAM, Number.NaN)).toBe(false);
  });

  it('the next rung: top 10, then top 3, then the record; the lines', () => {
    const ladder = { top10: 980, top3: 1200, record: 1300 };
    expect(nextRung(500, ladder, SAM)).toEqual({ rung: 'top10', at: 980 });
    expect(nextRung(1000, ladder, SAM)).toEqual({ rung: 'top3', at: 1200 });
    expect(nextRung(1250, ladder, SAM)).toEqual({ rung: 'record', at: 1300 });
    expect(nextRung(1400, ladder, SAM)).toBeNull();
    expect(nextRung(10, null, SAM)).toEqual({ rung: 'record', at: 1300 });
    // A rung above the record is never offered (a best no replay backed).
    expect(nextRung(10, { top10: 5000 }, SAM)).toEqual({ rung: 'record', at: 1300 });
    expect(rungLine({ rung: 'top10', at: 980 })).toBe('Next rung: top 10 at 980.');
    expect(rungLine({ rung: 'top3', at: 1200 })).toBe('Next rung: top 3 at 1,200.');
    // v2.0 step 25: the record's own rung names no figure (the stands line after it does).
    expect(rungLine({ rung: 'record', at: 1300 })).toBe('Next rung: the record.');
    expect(standsLine(SAM)).toBe('@sam’s 1,300 still stands.');
    expect(standsLine({ ...SAM, holder: null })).toBe('A player’s 1,300 still stands.');
    expect(standsLine({ ...SAM, mine: true })).toBe('Your 1,300 is still the record.');
    expect(beatLine(SAM)).toBe('You beat @sam’s 1,300.');
    expect(beatLine({ ...SAM, mine: true })).toBe('You beat your own 1,300.');
    expect(beatLine({ ...SAM, score: null })).toBe('The first record on this game.');
  });

  it('reads the server’s rows and answers, and nothing else', () => {
    expect(parseGameRecord({ game: 'dune-dash', score: 1300, handle: 'sam', house: false, mine: false })).toEqual(SAM);
    expect(parseGameRecord({ game: 'dune-dash', score: null, handle: null, house: false, mine: false })).toEqual({ game: 'dune-dash', score: null, holder: null, mine: false });
    expect(parseGameRecord({ game: 'dune-dash', score: 1300, handle: 'Not A Handle', mine: true })).toEqual({ ...SAM, holder: { handle: null, house: false }, mine: true });
    expect(parseGameRecord({ game: 'dune-dash', score: 'lots' })).toBeNull();
    expect(parseGameRecord({ score: 3 })).toBeNull();
    expect([...parseGameRecords([{ game: 'a', score: 1 }, null, { game: 'b', score: null }]).keys()]).toEqual(['a', 'b']);
    expect(parseGameRecords('nope').size).toBe(0);
    expect(parseRecordLadder({ players: 25, beaten: 3, record: 1300, top3: 1200, top10: 980 })).toEqual({ record: 1300, top3: 1200, top10: 980 });
    expect(parseRecordLadder({ players: 12, record: 1300 })).toBeNull();
    expect(parseRecordClaimAnswer({ verdict: 'record', record: { game: 'a', score: 5, handle: null, house: false, mine: false } })).toEqual({ ok: true, record: { game: 'a', score: 5, holder: { handle: null, house: false }, mine: true } });
    for (const reason of RECORD_REASONS) expect(parseRecordClaimAnswer({ verdict: 'refused', reason })).toEqual({ ok: false, reason });
    expect(parseRecordClaimAnswer({ verdict: 'refused', reason: 'because' })).toBeNull();
    expect(parseRecordClaimAnswer({ verdict: 'record', record: { game: 'a', score: null } })).toBeNull();
  });
});
