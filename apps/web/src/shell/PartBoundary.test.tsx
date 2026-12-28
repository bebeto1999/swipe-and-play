import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PartBoundary } from './PartBoundary';

const Broken = (): never => {
  throw new Error('no file');
};

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => undefined));
afterEach(() => void vi.restoreAllMocks());

describe('PartBoundary (2026-12-28)', () => {
  it('shows what it holds; once that breaks, a line and Try again, which loads the page again', () => {
    const reload = vi.fn();
    const { rerender } = render(<PartBoundary reload={reload}>here</PartBoundary>);
    expect(screen.getByText('here')).toBeDefined();
    rerender(
      <PartBoundary reload={reload}>
        <Broken />
      </PartBoundary>,
    );
    expect(screen.getByRole('alert').textContent).toContain('Could not open this.');
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    act(() => screen.getByRole('button', { name: 'Try again' }).click());
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('over the app it is a sheet that can be closed', () => {
    const onClose = vi.fn();
    render(
      <PartBoundary onClose={onClose}>
        <Broken />
      </PartBoundary>,
    );
    expect(screen.getByRole('alertdialog', { name: 'Could not open this.' })).toBeDefined();
    act(() => screen.getByRole('button', { name: 'Close' }).click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
