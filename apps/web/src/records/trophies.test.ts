import { describe, expect, it, vi } from 'vitest';
import { PLAYER_TROPHIES_RPC } from '@sap/shared';
import { appTrophies, readTrophies } from './trophies';

// Weekly crowns (2026-12-10): the trophies reader (no screen yet).

describe('readTrophies', () => {
  it('asks player_trophies for the handle and reads its answer', async () => {
    const rpc = vi.fn(async () => ({ handle: 'kim', avatar: 'star-pink', crowns: 2, bests: 1, podiums: 4, streak: 6 }));
    expect(await readTrophies(rpc, 'kim')).toEqual({ handle: 'kim', avatar: 'star-pink', crowns: 2, bests: 1, podiums: 4, streak: 6 });
    expect(rpc).toHaveBeenCalledWith(PLAYER_TROPHIES_RPC, { p_handle: 'kim' });
  });

  it('a teen’s answer carries no streak', async () => {
    expect(await readTrophies(async () => ({ handle: 'tia', avatar: 'moon-paper', crowns: 1, bests: 0, podiums: 0, streak: null }), 'tia')).toEqual({ handle: 'tia', avatar: 'moon-paper', crowns: 1, bests: 0, podiums: 0, streak: null });
  });

  it('nobody visible, or no handle: null (and no call for a non-handle)', async () => {
    const rpc = vi.fn(async () => null);
    expect(await readTrophies(rpc, 'nobody_here')).toBeNull();
    expect(await readTrophies(rpc, 'Not A Handle')).toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('rejects when the call fails or the answer does not read', async () => {
    await expect(readTrophies(async () => Promise.reject(new Error('offline')), 'kim')).rejects.toThrow('offline');
    await expect(readTrophies(async () => ({ handle: 'kim', crowns: 'two' }), 'kim')).rejects.toThrow('player_trophies answered something else');
  });

  it('no cloud: no reader', () => {
    expect(appTrophies(null)).toBeNull();
  });
});
