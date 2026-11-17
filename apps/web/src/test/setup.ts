import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Unmount every rendered tree between tests (globals are off, so Testing Library can't do it itself).
afterEach(() => {
  cleanup();
});
