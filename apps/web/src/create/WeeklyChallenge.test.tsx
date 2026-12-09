import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CHALLENGES, CHALLENGE_COPY, WeeklyChallenge, challengeOf } from './WeeklyChallenge';

const at = (day: string, hour = 12) => Date.parse(`${day}T${String(hour).padStart(2, '0')}:00:00Z`);

describe('the weekly challenge (2026-12-09, polish point 5)', () => {
  it('one challenge a week, Monday to Sunday UTC, the same on every device', () => {
    const monday = challengeOf(at('2026-12-07', 0));
    expect(monday.daysLeft).toBe(7);
    expect(challengeOf(at('2026-12-09')).challenge).toBe(monday.challenge);
    const sunday = challengeOf(at('2026-12-13', 23));
    expect(sunday.challenge).toBe(monday.challenge);
    expect(sunday.daysLeft).toBe(1);
    const next = challengeOf(at('2026-12-14', 0));
    expect(next.week).toBe(monday.week + 1);
    expect(next.challenge).not.toBe(monday.challenge);
  });

  it('goes round every challenge before one comes back', () => {
    const seen = new Set(Array.from({ length: CHALLENGES.length }, (_, i) => challengeOf(at('2026-12-07') + i * 7 * 86_400_000).challenge.title));
    expect(seen.size).toBe(CHALLENGES.length);
  });

  it('shows the name, the days left, the tip and who judges', () => {
    render(<WeeklyChallenge now={at('2026-12-12')} />);
    const { challenge } = challengeOf(at('2026-12-12'));
    expect(screen.getByRole('heading', { name: CHALLENGE_COPY.title })).toBeTruthy();
    expect(screen.getByTestId('weekly-challenge-name').textContent).toBe(challenge.title);
    expect(screen.getByText('2 days left')).toBeTruthy();
    expect(screen.getByText(challenge.tip)).toBeTruthy();
    expect(screen.getByText(CHALLENGE_COPY.judges)).toBeTruthy();
  });
});
