// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { GameSection } from './GameSheets';
import { REMIX_COPY } from './remix';

// v2.0 step 22 (`e2remix`): This game's Remixes flag (the brick sheets' are in the e2e `remix-brick.spec.ts`).
describe('the "no remix" flag under This game', () => {
  it('open by default; a pick is one edit, the line says what it means', () => {
    const onRemixFlag = vi.fn();
    const { rerender } = render(<GameSection open={null} onProgress={() => undefined} onTier={() => undefined} onExport={() => undefined} noRemix={false} onRemixFlag={onRemixFlag} />);
    const flag = screen.getByTestId('studio-remix-flag');
    expect(flag.getAttribute('data-no')).toBe('false');
    expect(screen.getByTestId('studio-remix-flag-line').textContent).toBe(REMIX_COPY.flagOpenLine);
    fireEvent.click(flag.querySelector('[data-key="no"]') as HTMLElement);
    expect(onRemixFlag).toHaveBeenCalledWith(true);
    rerender(<GameSection open={null} onProgress={() => undefined} onTier={() => undefined} onExport={() => undefined} noRemix onRemixFlag={onRemixFlag} />);
    expect(screen.getByTestId('studio-remix-flag-line').textContent).toBe(REMIX_COPY.flagNoLine);
    expect(flag.querySelector('[data-key="no"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('no flag where there is no edit to make', () => {
    render(<GameSection open={null} onProgress={() => undefined} onTier={() => undefined} onExport={() => undefined} />);
    expect(screen.queryByTestId('studio-remix-flag')).toBeNull();
  });
});
