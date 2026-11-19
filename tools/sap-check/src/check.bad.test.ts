import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkBuild } from './check';
import { FIXTURES_DIR, TOO_BIG_ZIP } from './fixtures';
import { formatReport } from './report';

// The checker on the fixture builds that break one rule each (the fake-clock comparison skipped: the
// vertical check is not what they test). Each check opens its own headless browser.
const failing = (checks: ReadonlyArray<{ id: string; status: string }>) => checks.filter((c) => c.status === 'fail').map((c) => c.id);

describe('the checker on builds that break a rule', () => {
  it('fails a build that calls other origins (blocked by the policy, still reported)', async () => {
    const report = await checkBuild(join(FIXTURES_DIR, 'external'), { compare: false });
    expect(failing(report.checks)).toEqual(['network']);
    expect(report.checks.find((c) => c.id === 'network')?.details).toEqual(expect.arrayContaining(['https://tracker.example.com/pixel.gif?game=fixture', 'https://analytics.example.net/collect']));
    expect(report.verdict).toBe('fail');
    expect(report.suggested).toBeNull();
  });

  it('fails a build that plays audio before Play', async () => {
    const report = await checkBuild(join(FIXTURES_DIR, 'autoplay'), { compare: false });
    expect(failing(report.checks)).toEqual(['audio']);
    expect(report.checks.find((c) => c.id === 'audio')?.details[0]).toContain('Web Audio source started');
  });

  it('fails a zipped build over the size budget (and reads a zip, and the raw protocol without the SDK)', async () => {
    const report = await checkBuild(TOO_BIG_ZIP, { compare: false });
    expect(report.id).toBe('too-big');
    expect(report.input).toMatchObject({ kind: 'html5', from: 'zip', sdk: null });
    expect(failing(report.checks)).toEqual(['size']);
    expect(report.measured.transferBytes).toBeGreaterThan(16 * 1024 * 1024);
    expect(report.checks.find((c) => c.id === 'messages')?.status).toBe('pass');
  });

  it('points a native game to a web export', async () => {
    for (const path of [join(FIXTURES_DIR, 'native'), join(FIXTURES_DIR, 'native', 'MyGame.exe')]) {
      const report = await checkBuild(path);
      expect(report.verdict).toBe('fail');
      expect(report.input).toMatchObject({ kind: 'native', native: 'windows' });
      expect(report.guidance).toContain('Export it to the web first');
      expect(formatReport(report)).toContain('Unity: File > Build Settings > WebGL');
    }
  });
});
