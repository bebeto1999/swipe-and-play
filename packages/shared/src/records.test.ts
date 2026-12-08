import { describe, expect, it } from 'vitest';
import {
  BEST_REPORT_ANSWERS,
  BEST_REPORT_ASK,
  BEST_REPORT_FAILED_LINE,
  BEST_REPORT_KEEP,
  BEST_REPORT_LABEL,
  BEST_REPORT_SEND,
  BEST_REPORTS_PER_DAY,
  BEST_RUN_SLACK_MINUTES,
  BEST_RUN_WINDOW_MAX_MINUTES,
  BEST_RUN_WINDOW_MINUTES,
  bestReportLine,
  bestRunWindowMinutes,
  RECORD_REASONS,
  beatLine,
  holderName,
  nextRung,
  NEW_RECORD,
  parseBestReportAnswer,
  parseGameRecord,
  parseGameRecords,
  parseRecordClaimAnswer,
  parseRecordLadder,
  RECORD_RUNG_LINE,
  RECORD_SIGN_IN_LINE,
  recordTagText,
  recordTargetLabel,
  rungLine,
  standsLine,
  takesRecord,
  type GameRecord,
} from './records';

const SAM: GameRecord = { game: 'dune-dash', score: 1300, holder: { handle: 'sam', house: false }, mine: false };

describe('the best score’s words (global best scores, 2026-12-08)', () => {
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

  it('a score takes the best above it, or above 0 on an open one', () => {
    expect(takesRecord(SAM, 1301)).toBe(true);
    expect(takesRecord(SAM, 1300)).toBe(false);
    expect(takesRecord({ score: null }, 1)).toBe(true);
    expect(takesRecord({ score: null }, 0)).toBe(false);
    expect(takesRecord(null, 5)).toBe(false);
    expect(takesRecord(SAM, Number.NaN)).toBe(false);
  });

  it('the next rung: top 10, then top 3, then the best score; the lines', () => {
    const ladder = { top10: 980, top3: 1200, record: 1300 };
    expect(nextRung(500, ladder, SAM)).toEqual({ rung: 'top10', at: 980 });
    expect(nextRung(1000, ladder, SAM)).toEqual({ rung: 'top3', at: 1200 });
    expect(nextRung(1250, ladder, SAM)).toEqual({ rung: 'record', at: 1300 });
    expect(nextRung(1400, ladder, SAM)).toBeNull();
    expect(nextRung(10, null, SAM)).toEqual({ rung: 'record', at: 1300 });
    // A rung above the shown best is never offered.
    expect(nextRung(10, { top10: 5000 }, SAM)).toEqual({ rung: 'record', at: 1300 });
    expect(rungLine({ rung: 'top10', at: 980 })).toBe('Next rung: top 10 at 980.');
    expect(rungLine({ rung: 'top3', at: 1200 })).toBe('Next rung: top 3 at 1,200.');
    // v2.0 step 25: the best's own rung names no figure (the stands line after it does).
    expect(rungLine({ rung: 'record', at: 1300 })).toBe('Next rung: the best score.');
    expect(standsLine(SAM)).toBe('@sam’s 1,300 still stands.');
    expect(standsLine({ ...SAM, holder: null })).toBe('A player’s 1,300 still stands.');
    expect(standsLine({ ...SAM, mine: true })).toBe('Your 1,300 is still the best score.');
    expect(beatLine(SAM)).toBe('You beat @sam’s 1,300.');
    expect(beatLine({ ...SAM, mine: true })).toBe('You beat your own 1,300.');
    expect(beatLine({ ...SAM, score: null })).toBe('You set the first best score on this game.');
  });

  it('every word a player reads says best score: never record, never verified or checked', () => {
    const words = [NEW_RECORD, RECORD_RUNG_LINE, RECORD_SIGN_IN_LINE, standsLine({ ...SAM, mine: true }) ?? '', beatLine({ ...SAM, score: null }), recordTagText(SAM) ?? '', recordTargetLabel(1)];
    for (const text of words) expect(text, text).not.toMatch(/record|verif|check|replay/i);
    expect(NEW_RECORD).toBe('New best score');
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
  });

  it('reads claim_best’s answers: the best kept (mine), held, a refusal’s word; nothing else', () => {
    expect(parseRecordClaimAnswer({ verdict: 'best', best: { game: 'a', score: 5, handle: null, house: false, mine: false } })).toEqual({ ok: true, record: { game: 'a', score: 5, holder: { handle: null, house: false }, mine: true } });
    expect(parseRecordClaimAnswer({ verdict: 'held' })).toEqual({ ok: false, reason: 'held' });
    for (const reason of RECORD_REASONS.filter((r) => r !== 'held')) expect(parseRecordClaimAnswer({ verdict: 'refused', reason })).toEqual({ ok: false, reason });
    expect(parseRecordClaimAnswer({ verdict: 'refused', reason: 'held' }), 'held is its own verdict').toBeNull();
    expect(parseRecordClaimAnswer({ verdict: 'refused', reason: 'replay' }), 'the replay’s words are gone').toBeNull();
    expect(parseRecordClaimAnswer({ verdict: 'record', record: { game: 'a', score: 5 } }), 'the replay era’s answer').toBeNull();
    expect(parseRecordClaimAnswer({ verdict: 'best', best: { game: 'a', score: null } })).toBeNull();
    expect(parseRecordClaimAnswer(null)).toBeNull();
  });

  it('reads report_best’s words, and nothing else; each has its calm line, never record or verified', () => {
    for (const word of BEST_REPORT_ANSWERS) expect(parseBestReportAnswer(word)).toBe(word);
    expect(parseBestReportAnswer('verified')).toBeNull();
    expect(parseBestReportAnswer(3)).toBeNull();
    expect(BEST_REPORT_ANSWERS).toContain('limit');
    expect(bestReportLine('reported')).toBe('Thanks, we’ll take a look.');
    expect(bestReportLine('hidden'), 'a report never says it hid the best').toBe('Thanks, we’ll take a look.');
    expect(bestReportLine('already')).toBe('You’ve reported this score already.');
    const words = [BEST_REPORT_LABEL, BEST_REPORT_ASK, BEST_REPORT_KEEP, BEST_REPORT_SEND, BEST_REPORT_FAILED_LINE, ...BEST_REPORT_ANSWERS.map(bestReportLine)];
    for (const text of words) expect(text, text).not.toMatch(/record|verif|check|replay/i);
    expect(BEST_REPORT_LABEL).toBe('Report this score');
  });

  it('the run’s window: 30 minutes, or the run’s seconds plus 10 minutes, at most 3 hours', () => {
    expect([BEST_RUN_WINDOW_MINUTES, BEST_RUN_SLACK_MINUTES, BEST_RUN_WINDOW_MAX_MINUTES, BEST_REPORTS_PER_DAY]).toEqual([30, 10, 180, 20]);
    expect(bestRunWindowMinutes(10)).toBe(30);
    expect(bestRunWindowMinutes(20 * 60)).toBe(30);
    expect(bestRunWindowMinutes(45 * 60)).toBe(55);
    expect(bestRunWindowMinutes(86_400)).toBe(180);
    expect(bestRunWindowMinutes(Number.NaN)).toBe(30);
  });
});
