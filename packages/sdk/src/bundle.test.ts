import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { bundleSdk, sdkCopies, sdkProblems, SOURCE_FILE } from './bundle';

describe('the drop-in files', () => {
  const files = bundleSdk(readFileSync(SOURCE_FILE, 'utf8'));
  const script = files.find((f) => f.name === 'sap-sdk.js')?.content ?? '';

  it('are current on disk, and so is every build copy of sap-sdk.js (npm run sdk)', () => {
    expect(sdkProblems()).toEqual([]);
    expect(sdkCopies().length).toBeGreaterThan(0);
    // The merge: mMiner Studio's copy is kept with the others (the review rebuilds studio games with this SDK).
    expect(sdkCopies().map((f) => f.replace(/\\/g, '/'))).toContainEqual(expect.stringMatching(/packages\/mminer\/media\/sdk\/sap-sdk\.js$/));
  });

  it('the classic script sets window.SAP once, with no import, require or export', () => {
    expect(script).not.toMatch(/\b(import|require)\s*\(|^export /m);
    const posted: unknown[] = [];
    const parent = { postMessage: (message: unknown) => posted.push(message) };
    const window = { parent, addEventListener: () => undefined, requestAnimationFrame: () => 0, performance: { now: () => 0 } } as Record<string, unknown>;
    const context = { window, globalThis: window, console, setTimeout, URLSearchParams };
    window.window = window;
    runInNewContext(script, context);
    const first = window.SAP as { version: string; ready(): void };
    expect(first.version).toBe('1.0.0');
    runInNewContext(script, context);
    expect(window.SAP).toBe(first);
    first.ready();
    expect(posted).toEqual([{ type: 'sap:ready', needsVerticalInput: false }]);
  });

  it('the types declare the module and the global SAP', () => {
    const types = files.find((f) => f.name === 'sap-sdk.d.ts')?.content ?? '';
    expect(types).toContain('export interface SapSdk');
    expect(types).toContain('var SAP: SapSdk;');
    expect(files.find((f) => f.name === 'sap-sdk.mjs')?.content).toContain('export const SAP');
  });
});
