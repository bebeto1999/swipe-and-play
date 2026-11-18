import { describe, expect, it } from 'vitest';
import { ENGINE_SOURCE, GAME_SOURCES, THIRD_PARTY_SOURCES, THIRD_PARTY_TEMPLATE, isBuildPath, isGameSource, isThirdPartySource } from './sources';

describe('game sources (step 21)', () => {
  it('names the three ways a game enters the feed; the third-party ones are all but the engine', () => {
    expect(GAME_SOURCES).toEqual(['engine', 'submitted', 'licensed']);
    expect(ENGINE_SOURCE).toBe('engine');
    expect([...THIRD_PARTY_SOURCES]).toEqual(GAME_SOURCES.filter((s) => s !== ENGINE_SOURCE));
    for (const source of GAME_SOURCES) expect(isGameSource(source)).toBe(true);
    expect(isGameSource('portal')).toBe(false);
    expect(isThirdPartySource('submitted')).toBe(true);
    expect(isThirdPartySource('licensed')).toBe(true);
    expect(isThirdPartySource('engine')).toBe(false);
    expect(isThirdPartySource(undefined), 'absent means engine').toBe(false);
  });

  it('reserves one template key for third-party builds, a valid event id', () => {
    expect(THIRD_PARTY_TEMPLATE).toMatch(/^[a-z0-9][a-z0-9-]*$/);
  });

  it('accepts a build only as a root-relative path on the game origin, never another site or the engine player', () => {
    for (const ok of ['/builds/pop-parade/', '/builds/pop-parade/index.html', '/games/x/?v=2', '/playground/']) expect(isBuildPath(ok), ok).toBe(true);
    for (const bad of ['https://evil.test/', '//evil.test/x', 'builds/x/', '', '/play/', '/play', '/play/?game=x', '/a\\b', '/a b', 'javascript:alert(1)', '/x\n', 42, null]) {
      expect(isBuildPath(bad), String(bad)).toBe(false);
    }
  });
});
