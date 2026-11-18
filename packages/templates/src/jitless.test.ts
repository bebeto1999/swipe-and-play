import { describe, expect, it } from 'vitest';
import { globalConfig, util } from 'zod/v4/core';
import { MANIFESTS, randomGame, validateGame } from './index';

// Step 42: the game origin's CSP forbids eval, and zod's probe for it is reported as a violation even
// though zod catches it (the live smoke test saw it): importing @sap/templates turns the probe off.
describe('zod runs jitless', () => {
  it('is configured before any schema is used, so the eval probe never runs', () => {
    expect(globalConfig.jitless).toBe(true);
    expect(util.allowsEval.value).toBe(false);
  });

  it('still validates games', () => {
    const manifest = MANIFESTS[0];
    if (!manifest) throw new Error('no manifest');
    expect(validateGame(manifest, randomGame(manifest, 7)).ok).toBe(true);
  });
});
