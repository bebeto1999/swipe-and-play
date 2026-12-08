import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkBuild } from './check';
import { FIXTURES_DIR } from './fixtures';

// The checker on its fixture builds, in Playwright's headless shell (each check is its own browser).
// The good build, the hold-to-steer build and the vertical-drag build run the full check, the fake-clock
// comparison included.
const statuses = (checks: ReadonlyArray<{ id: string; status: string }>) => Object.fromEntries(checks.map((c) => [c.id, c.status]));

describe('the checker on a good build', () => {
  it('passes every rule and suggests a plain entry', async () => {
    const report = await checkBuild(join(FIXTURES_DIR, 'good'));
    expect(statuses(report.checks)).toEqual({ sandbox: 'pass', portrait: 'pass', touch: 'pass', 'load-time': 'pass', size: 'pass', network: 'pass', audio: 'pass', vertical: 'pass', preview: 'pass', messages: 'pass', pause: 'pass' });
    expect(report.verdict).toBe('pass');
    expect(report.handleMode).toBe(false);
    expect(report.suggested).toEqual({ id: 'good', source: 'submitted', build: '/builds/good/' });
    expect(report.input).toMatchObject({ kind: 'html5', sdk: '1.0.0' });
    expect(report.measured.firstFrameMs).not.toBeNull();
    expect(report.measured.transferBytes).toBeGreaterThan(10_000);
    expect(report.measured.idleRunSeconds).toBeGreaterThan(3);
    expect(report.checks.find((c) => c.id === 'vertical')?.summary).toContain('not claimed or used');
  });
});

describe('the checker on a build that loads like an engine web export (step 41: WebAssembly allowed on /builds/*)', () => {
  it('passes: its module script and its WebAssembly load with CORS and compile under the builds’ policy', async () => {
    const report = await checkBuild(join(FIXTURES_DIR, 'wasm'), { compare: false });
    expect(statuses(report.checks)).toMatchObject({ sandbox: 'pass', touch: 'pass', size: 'pass', network: 'pass', preview: 'pass', messages: 'pass' });
    expect(report.checks.find((c) => c.id === 'sandbox')?.details.join('\n') ?? '').not.toMatch(/wasm|CORS/i);
    expect(report.verdict).not.toBe('fail');
    expect(report.profile.csp).toContain("script-src 'self' 'wasm-unsafe-eval';"); // the policy the build ran under
    expect(report.measured.readyMs).not.toBeNull();
  });
});

describe('the checker on a game that uses vertical drags', () => {
  it('tags handle mode instead of failing, from every signal', async () => {
    const report = await checkBuild(join(FIXTURES_DIR, 'vertical'));
    const vertical = report.checks.find((c) => c.id === 'vertical');
    expect(vertical?.status).toBe('warn');
    expect(vertical?.details.join('\n')).toMatch(/preventDefault on touchstart, touchmove/);
    expect(vertical?.details.join('\n')).toMatch(/moved the feed 0 px.*touch-action: none/);
    expect(vertical?.details.join('\n')).toMatch(/a vertical drag changed the game/);
    expect(report.checks.filter((c) => c.status === 'fail')).toEqual([]);
    expect(report.verdict).toBe('warn');
    expect(report.handleMode).toBe(true);
    expect(report.suggested).toEqual({ id: 'vertical', source: 'submitted', build: '/builds/vertical/', handleMode: true });
  });
});

describe('the checker on a hold-to-steer game that lets vertical pans through', () => {
  it('is not tagged handle mode: the still finger is taken away when the swiping one was', async () => {
    const report = await checkBuild(join(FIXTURES_DIR, 'hold'));
    const vertical = report.checks.find((c) => c.id === 'vertical');
    expect(vertical?.status).toBe('pass');
    expect(vertical?.summary).toContain('not claimed or used');
    expect(report.handleMode).toBe(false);
    expect(report.suggested).toEqual({ id: 'hold', source: 'submitted', build: '/builds/hold/' });
  });
});
