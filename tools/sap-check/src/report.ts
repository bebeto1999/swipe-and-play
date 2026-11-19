import type { Report } from './check';

const MARK = { pass: 'PASS', warn: 'WARN', fail: 'FAIL' } as const;

const size = (bytes: number) => (bytes >= 1024 * 1024 ? `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB` : `${Math.round(bytes / 1024)} KB`);

/** The human-readable report: one line per check, its details indented, the verdict and the suggested entry fields. */
export function formatReport(report: Report): string {
  const lines: string[] = [];
  const input = report.input;
  lines.push(`sap:check ${report.version}: ${input.path}`);
  if (input.kind === 'html5') {
    lines.push(`  an HTML5 build (${input.from}, ${input.files} files, ${size(input.bytes ?? 0)}) as /builds/${report.id}/; engine: ${input.engine ?? 'not recognised'}; SDK: ${input.sdk ? `sap-sdk.js ${input.sdk}` : 'no sap-sdk.js file (the raw protocol, or bundled)'}`);
    lines.push(`  run on the ${report.profile.device}, ${report.profile.viewport.width}x${report.profile.viewport.height}, sandbox="${report.profile.sandbox}", the game origin's Content-Security-Policy`);
  }
  lines.push('');
  const width = Math.max(...report.checks.map((c) => c.title.length));
  for (const check of report.checks) {
    lines.push(`  ${MARK[check.status]}  ${check.title.padEnd(width)}  ${check.summary}`);
    for (const detail of check.details) lines.push(`        ${' '.repeat(width)}  - ${detail}`);
  }
  lines.push('');
  const warns = report.checks.filter((c) => c.status === 'warn').length;
  const fails = report.checks.filter((c) => c.status === 'fail').length;
  lines.push(`Verdict: ${MARK[report.verdict]}${fails ? ` (${fails} failed${warns ? `, ${warns} warning${warns === 1 ? '' : 's'}` : ''})` : warns ? ` (${warns} warning${warns === 1 ? '' : 's'})` : ''}`);
  if (report.input.kind === 'html5') {
    const m = report.measured;
    lines.push(`Measured: ready ${m.readyMs ?? 'never'} ms, first frame ${m.firstFrameMs ?? 'not sent'} ms, ${size(m.transferBytes)} transferred, a run without input ${m.idleRunSeconds === null ? `did not end in ${report.profile.idleSeconds} s` : `ended after ${m.idleRunSeconds} s`}`);
  }
  if (report.handleMode) lines.push('Handle mode: the game needs vertical swipes; its catalog entry gets handleMode: true.');
  if (report.suggested) lines.push(`Suggested catalog entry fields: ${JSON.stringify(report.suggested)} (title, creator, moods, category and length are yours: npm run sap:package)`);
  lines.push(`Wrapping: ${report.wrapping}`);
  return `${lines.join('\n')}\n`;
}
