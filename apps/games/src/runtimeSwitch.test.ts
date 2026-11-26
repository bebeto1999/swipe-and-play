import { describe, expect, it } from 'vitest';
import { convertedOn } from './runtimeSwitch';

describe('the v2 switch (v2.0 step 13): off unless the build says so, or a dev page asks', () => {
  const q = (s: string) => new URLSearchParams(s);
  it('is off in a production build, whatever the page asks', () => {
    expect(convertedOn({ flag: undefined, dev: false, query: q('') })).toBe(false);
    expect(convertedOn({ flag: undefined, dev: false, query: q('v2=1') })).toBe(false);
    expect(convertedOn({ flag: '0', dev: false, query: q('v2=1') })).toBe(false);
  });
  it('is on in a build made with VITE_SAP_V2_CONVERTED=1 (the owner’s go-live)', () => {
    expect(convertedOn({ flag: '1', dev: false, query: q('') })).toBe(true);
  });
  it('a dev page turns it on with ?v2=1, and only with it', () => {
    expect(convertedOn({ flag: undefined, dev: true, query: q('v2=1') })).toBe(true);
    expect(convertedOn({ flag: undefined, dev: true, query: q('') })).toBe(false);
    expect(convertedOn({ flag: undefined, dev: true, query: q('v2=0') })).toBe(false);
  });
});
