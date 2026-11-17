import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { APP_NAME, TAGLINE } from '@sap/shared';
import { App } from './App';

describe('App shell', () => {
  it('renders a top bar with the wordmark and a stage with the tagline', () => {
    render(<App />);
    const shell = screen.getByTestId('shell');
    const topbar = within(shell).getByRole('banner');
    expect(within(topbar).getByRole('heading', { level: 1, name: APP_NAME })).toBeDefined();
    const stage = within(shell).getByRole('main');
    expect(within(stage).getByText(TAGLINE)).toBeDefined();
  });

  it('sets the tagline as the one raised pink fill of the screen (design.md: Sticker)', () => {
    render(<App />);
    const tagline = screen.getByText(TAGLINE);
    expect(tagline.className.split(' ')).toEqual(expect.arrayContaining(['tagline', 'diecut', 'fill']));
    expect(document.querySelectorAll('.fill')).toHaveLength(1);
  });

  it('does not claim offline readiness before the service worker reports it', () => {
    render(<App />);
    expect(screen.queryByText(/offline/i)).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
