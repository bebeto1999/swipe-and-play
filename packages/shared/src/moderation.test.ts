import { describe, expect, it } from 'vitest';
import { REPORT_NOTE_MAX, REPORT_REASONS, REPORT_REASON_LABELS, SETTING_KEYS, isReportReason, reportNote, settingValue } from './moderation';

describe('moderation (step 32)', () => {
  it('names six report reasons, each with a plain label', () => {
    expect(REPORT_REASONS).toEqual(['broken', 'scary', 'hateful', 'sexual', 'copied', 'other']);
    for (const reason of REPORT_REASONS) expect(REPORT_REASON_LABELS[reason].length).toBeGreaterThan(3);
    expect(REPORT_REASON_LABELS.other).toBe('Something else');
    expect(isReportReason('scary')).toBe(true);
    expect(isReportReason('boring')).toBe(false);
    expect(isReportReason(3)).toBe(false);
  });

  it('keeps a note trimmed and at most 200 characters; an empty one is none', () => {
    expect(REPORT_NOTE_MAX).toBe(200);
    expect(reportNote('  it froze  ')).toBe('it froze');
    expect(reportNote('x'.repeat(250))).toHaveLength(REPORT_NOTE_MAX);
    expect(reportNote('   ')).toBeUndefined();
    expect(reportNote(undefined)).toBeUndefined();
    expect(reportNote(null)).toBeUndefined();
  });

  it('names the settings the event may carry, as on or off', () => {
    expect(SETTING_KEYS).toEqual(['personalized', 'sound', 'reduce-motion', 'remix-open', 'open-in-studio', 'save-data', 'keep-clip']);
    expect(settingValue(true)).toBe('on');
    expect(settingValue(false)).toBe('off');
  });
});
