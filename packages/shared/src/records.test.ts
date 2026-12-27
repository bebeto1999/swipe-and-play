import { describe, expect, it } from 'vitest';
import {
  CROWN_WORDS,
  crownAlertLine,
  crownTagText,
  ordinal,
  parsePlayerTrophies,
  parseWeekBoard,
  PLAYER_TROPHIES_RPC,
  RECORD_CLAIMS_PER_DAY,
  takesWeek,
  weekTopPlace,
  WEEK_BOARD_TITLE,
  WEEK_SIGN_IN_LINE,
  weekPlaceLine,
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
  guestBeatLine,
  holderName,
  nextRung,
  NEW_RECORD,
  parseBestReportAnswer,
  parseGameRecord,
  parseGameRecords,
  parseRecordClaimAnswer,
  parseRecordLadder,
  RECORD_GUEST_FIRST_LINE,
  RECORD_RUNG_LINE,
  RECORD_SIGN_IN_LINE,
  recordTagText,
  recordGoalLabel,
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
    expect(recordGoalLabel(SAM, 0)).toBe('Best · 1,300');
    expect(recordGoalLabel(SAM, null)).toBe('Best · 1,300');
    expect(recordGoalLabel(SAM, 1300), 'a tie is not past it').toBe('Best · 1,300');
    expect(recordGoalLabel(SAM, 1301)).toBe('You’re ahead!');
    expect(recordGoalLabel({ ...SAM, mine: true }, 10)).toBe('Your best · 1,300');
    expect(recordGoalLabel({ ...SAM, score: null }, 10)).toBe('Set the best!');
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
    // 2026-12-09: a guest on a game nobody holds yet (every new game now) is not told they set it.
    expect(guestBeatLine({ ...SAM, score: null, holder: null })).toBe(RECORD_GUEST_FIRST_LINE);
    expect(RECORD_GUEST_FIRST_LINE).toBe('Yours would be the first best score here.');
    expect(guestBeatLine(SAM)).toBe('You beat @sam’s 1,300.');
  });

  it('every word a player reads says best score: never record, never verified or checked', () => {
    const words = [NEW_RECORD, RECORD_RUNG_LINE, RECORD_SIGN_IN_LINE, RECORD_GUEST_FIRST_LINE, standsLine({ ...SAM, mine: true }) ?? '', beatLine({ ...SAM, score: null }), recordTagText(SAM) ?? '', recordGoalLabel(SAM, 0), recordGoalLabel(SAM, 9999), recordGoalLabel({ ...SAM, score: null }, 0)];
    for (const text of words) expect(text, text).not.toMatch(/record|verif|check|replay/i);
    expect(NEW_RECORD).toBe('New best score');
  });

  it('reads the server’s rows and answers, and nothing else', () => {
    // A server before 2026-12-09 sends no page: its handle came only with a creator page.
    expect(parseGameRecord({ game: 'dune-dash', score: 1300, handle: 'sam', house: false, mine: false })).toEqual({ ...SAM, holder: { handle: 'sam', page: true, house: false } });
    expect(parseGameRecord({ game: 'dune-dash', score: null, handle: null, house: false, mine: false })).toEqual({ game: 'dune-dash', score: null, holder: null, mine: false });
    expect(parseGameRecord({ game: 'dune-dash', score: 1300, handle: 'Not A Handle', mine: true })).toEqual({ ...SAM, holder: { handle: null, house: false }, mine: true });
    expect(parseGameRecord({ game: 'dune-dash', score: 'lots' })).toBeNull();
    expect(parseGameRecord({ score: 3 })).toBeNull();
    expect([...parseGameRecords([{ game: 'a', score: 1 }, null, { game: 'b', score: null }]).keys()]).toEqual(['a', 'b']);
    expect(parseGameRecords('nope').size).toBe(0);
    // 2026-12-09: any account's handle, with its library avatar and whether a creator page goes with it (with a handle only).
    expect(parseGameRecord({ game: 'dune-dash', score: 1300, handle: 'sam', avatar: 'star-pink', page: true, house: false, mine: false })).toEqual({ ...SAM, holder: { handle: 'sam', avatar: 'star-pink', page: true, house: false } });
    expect(parseGameRecord({ game: 'dune-dash', score: 1300, handle: 'sam', avatar: 'not-an-avatar', page: false, house: false, mine: false })).toEqual(SAM);
    expect(parseGameRecord({ game: 'dune-dash', score: 1300, handle: null, avatar: 'star-pink', page: true, house: false, mine: false })).toEqual({ ...SAM, holder: { handle: null, house: false } });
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

describe('weekly crowns (2026-12-10)', () => {
  const week = {
    week: '2026-12-07',
    top: [
      { place: 2, score: 15, handle: 'cyd', avatar: 'leaf-lime', mine: true },
      { place: 1, score: 20, handle: 'kim', avatar: 'star-pink', mine: false },
      { place: 3, score: 13, handle: null, avatar: 'moon-paper', mine: false },
    ],
    mine: { place: 2, score: 15 },
  };

  it('reads the week from records_for and claim_best: up to 3 places in order, the avatar only with a handle, the viewer’s own place', () => {
    expect(parseWeekBoard(week)).toEqual({
      week: '2026-12-07',
      top: [
        { place: 1, score: 20, handle: 'kim', avatar: 'star-pink', mine: false },
        { place: 2, score: 15, handle: 'cyd', avatar: 'leaf-lime', mine: true },
        { place: 3, score: 13, handle: null, mine: false },
      ],
      mine: { place: 2, score: 15 },
    });
    expect(parseWeekBoard({ week: '2026-12-07', top: [], mine: null })).toEqual({ week: '2026-12-07', top: [], mine: null });
    expect(parseWeekBoard({ week: '2026-12-07', top: [{ place: 4, score: 1, handle: 'kim', mine: false }, { place: 1, score: Number.NaN, mine: false }, 'x'], mine: { place: 0, score: 1 } })).toEqual({ week: '2026-12-07', top: [], mine: null });
    expect(parseWeekBoard({ week: 'monday', top: [] })).toBeNull();
    expect(parseWeekBoard(null)).toBeNull();
    // On a records_for row, and absent from a server before the migration.
    expect(parseGameRecord({ game: 'a', score: 20, handle: 'kim', house: false, mine: false, week })?.week?.top[0]?.handle).toBe('kim');
    expect(parseGameRecord({ game: 'a', score: 20, handle: 'kim', house: false, mine: false })).not.toHaveProperty('week');
  });

  it('reads claim_best’s week verdict, and the week beside a kept best', () => {
    const board = parseWeekBoard(week);
    expect(parseRecordClaimAnswer({ verdict: 'week', week })).toEqual({ ok: true, record: null, week: board });
    expect(parseRecordClaimAnswer({ verdict: 'week' })).toBeNull();
    expect(parseRecordClaimAnswer({ verdict: 'best', best: { game: 'a', score: 25, handle: 'cyd', house: false, mine: true }, week })).toEqual({ ok: true, record: { game: 'a', score: 25, holder: { handle: 'cyd', page: true, house: false }, mine: true, week: board } });
  });

  it('says the crown, the place and the alert in the app’s voice', () => {
    const board = parseWeekBoard(week);
    expect(crownTagText(board)).toBe(`@kim · ${CROWN_WORDS}`);
    expect(crownTagText({ week: '2026-12-07', top: [{ place: 1, score: 3, handle: null, mine: true }], mine: { place: 1, score: 3 } })).toBe('you · this week');
    expect(crownTagText({ week: '2026-12-07', top: [{ place: 1, score: 3, handle: null, mine: false }], mine: null })).toBe('a player · this week');
    expect(crownTagText({ week: '2026-12-07', top: [], mine: null })).toBeNull();
    expect(crownTagText(undefined)).toBeNull();
    expect(WEEK_BOARD_TITLE).toBe('Top 3 this week');
    expect(weekPlaceLine(board)).toBe('You’re 2nd this week.');
    expect(weekPlaceLine({ week: '2026-12-07', top: [], mine: { place: 1, score: 3 } })).toBe('You hold this week’s crown.');
    expect(weekPlaceLine({ week: '2026-12-07', top: [], mine: { place: 12, score: 3 } })).toBe('You’re 12th this week.');
    expect(weekPlaceLine({ week: '2026-12-07', top: [], mine: null })).toBeNull();
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st']);
    expect(WEEK_SIGN_IN_LINE).toBe('Sign in on your profile to get on this week’s board.');
    expect(crownAlertLine('kim', 'Hop')).toBe('@kim took your crown on Hop — take it back');
    expect(crownAlertLine(null, 'Hop')).toBe('A player took your crown on Hop — take it back');
  });

  it('sends a run that beats the viewer’s own best of the week, never before the server keeps weeks', () => {
    const board = parseWeekBoard(week);
    expect(takesWeek(board, 16)).toBe(true);
    expect(takesWeek(board, 15)).toBe(false);
    expect(takesWeek({ week: '2026-12-07', top: [], mine: null }, 1)).toBe(true);
    expect(takesWeek({ week: '2026-12-07', top: [], mine: null }, 0)).toBe(false);
    expect(takesWeek({ week: '2026-12-07', top: [], mine: null }, Number.NaN)).toBe(false);
    expect(takesWeek(undefined, 100)).toBe(false);
    // Where a guest's run would land (the sign-in line only for a top-3 run).
    expect(weekTopPlace(board, 21)).toBe(1);
    expect(weekTopPlace(board, 20)).toBe(2);
    expect(weekTopPlace(board, 14)).toBe(2);
    expect(weekTopPlace(board, 1), 'the viewer’s own place makes room').toBe(3);
    const full = { week: '2026-12-07', top: [20, 15, 13].map((score, at) => ({ place: at + 1, score, handle: null, mine: false })), mine: null };
    expect(weekTopPlace(full, 14)).toBe(3);
    expect(weekTopPlace(full, 13), 'a tie goes to the first').toBeNull();
    expect(weekTopPlace({ week: '2026-12-07', top: [], mine: null }, 1)).toBe(1);
    expect(weekTopPlace(board, 0)).toBeNull();
    expect(weekTopPlace(undefined, 5)).toBeNull();
    expect(RECORD_CLAIMS_PER_DAY).toBe(60);
  });

  it('reads player_trophies: the counts, the streak only when shown, null for nobody', () => {
    expect(PLAYER_TROPHIES_RPC).toBe('player_trophies');
    expect(parsePlayerTrophies({ handle: 'kim', avatar: 'star-pink', crowns: 2, bests: 1, podiums: 5, streak: 3 })).toEqual({ handle: 'kim', avatar: 'star-pink', crowns: 2, bests: 1, podiums: 5, streak: 3 });
    expect(parsePlayerTrophies({ handle: 'tia', avatar: null, crowns: 0, bests: 0, podiums: 0, streak: null })).toEqual({ handle: 'tia', crowns: 0, bests: 0, podiums: 0, streak: null });
    expect(parsePlayerTrophies({ handle: 'kim', crowns: -1, bests: 0, podiums: 0 })).toBeNull();
    expect(parsePlayerTrophies({ handle: 'Not A Handle', crowns: 0, bests: 0, podiums: 0 })).toBeNull();
    expect(parsePlayerTrophies(null)).toBeNull();
  });
});
