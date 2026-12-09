/**
 * "Ready to publish?" on the publish step (the owner's polish plan, point 3, 2026-12-09): the score and one line of
 * advice per check (@sap/mminer/export/readiness), shown before the creator uploads. ADVICE ONLY: it never disables
 * Publish; the review works the same checklist out again from the build and stores it with the game.
 */
import type { Readiness } from '@sap/mminer/export/readiness';

/** The line under the heading: what the score means for the creator. */
export function readinessLine(r: Readiness): string {
  const left = r.checks.filter((c) => !c.ok).length;
  if (!left) return 'Polished: every check holds.';
  if (r.passed) return `Looks polished. ${left === 1 ? 'One tip' : `${left} tips`} below, if you like.`;
  return `${left} tips below make it play better. You can publish now all the same.`;
}

export function ReadinessCard({ r }: { r: Readiness }) {
  const tone = r.passed ? 'ok' : 'warn';
  return (
    <div class={`mm-card is-${tone}`} style={{ padding: '10px 12px', borderRadius: 12, gap: 6 }} data-testid="readiness" data-score={r.score} data-passed={String(r.passed)}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <b>Ready to publish?</b>
        <span style={{ fontWeight: 700, color: r.passed ? 'var(--green-text)' : 'var(--warn)' }} aria-label={`Score ${r.score} of 100`}>{r.score}/100</span>
      </div>
      <span class="mm-muted" style={{ fontSize: 12, lineHeight: 1.4 }}>{readinessLine(r)}</span>
      <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, lineHeight: 1.4 }}>
        {r.checks.map((c) => (
          <li key={c.id} data-check={c.id} data-ok={String(c.ok)} style={{ display: 'flex', gap: 6 }}>
            <span aria-hidden="true" style={{ flex: 'none', width: 14, color: c.ok ? 'var(--green-text)' : 'var(--warn)' }}>{c.ok ? '✓' : '○'}</span>
            <span>{c.ok ? <span>{c.label}</span> : <><b>{c.label}</b> <span class="mm-muted">{c.advice}</span></>}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
