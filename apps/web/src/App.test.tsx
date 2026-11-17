import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { APP_NAME, TAGLINE } from '@sap/shared';
import { App } from './App';

describe('App shell', () => {
  it('renders the shell with the app name and tagline', () => {
    render(<App />);
    const shell = screen.getByTestId('shell');
    expect(shell.tagName).toBe('MAIN');
    expect(screen.getByRole('heading', { level: 1, name: APP_NAME })).toBeDefined();
    expect(screen.getByText(TAGLINE)).toBeDefined();
  });

  it('does not claim offline readiness before the service worker reports it', () => {
    render(<App />);
    expect(screen.queryByText(/offline/i)).toBeNull();
  });
});
