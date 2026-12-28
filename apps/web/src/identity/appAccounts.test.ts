import { describe, expect, it, vi } from 'vitest';
import { deleteMyFiles } from './appAccounts';

/** A web origin where the paths in `fails` answer 503. */
const origin = (...fails: string[]) => vi.fn(async (path: string | URL | Request, _init?: RequestInit) => new Response('{}', { status: fails.includes(String(path)) ? 503 : 200 }));

describe('Delete my data: the account’s files (2026-12-28)', () => {
  it('asks for the pictures, the zips and the published games to go, with the session', async () => {
    const fetchImpl = origin();
    expect(await deleteMyFiles('token-1', fetchImpl as unknown as typeof fetch)).toBe(true);
    expect(fetchImpl.mock.calls.map(([path, init]) => [path, init?.method, (init?.headers as Record<string, string>).authorization])).toEqual([
      ['/api/photos', 'DELETE', 'Bearer token-1'],
      ['/api/submissions', 'DELETE', 'Bearer token-1'],
      ['/api/reviews', 'DELETE', 'Bearer token-1'],
    ]);
  });

  it('is done only when all three went', async () => {
    for (const path of ['/api/photos', '/api/submissions', '/api/reviews']) expect(await deleteMyFiles('token-1', origin(path) as unknown as typeof fetch), path).toBe(false);
    expect(await deleteMyFiles('token-1', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))) as unknown as typeof fetch)).toBe(false);
  });
});
