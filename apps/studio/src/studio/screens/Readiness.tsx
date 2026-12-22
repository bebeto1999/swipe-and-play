/**
 * "Ready to publish?" on the publish step (the owner's polish plan, point 3, 2026-12-09): the score and one line of
 * advice per check (@sap/mminer/export/readiness), shown before the creator uploads. ADVICE: the review works the
 * same checklist out again from the build and stores it with the game. One point of it is REQUIRED since 2026-12-14
 * (the owner: "you can only publish if all the conditions are filled"): the game has an end. The Export screen's
 * checklist holds Publish back for it (publish.ts `publishConditions`) and the review refuses a game without one;
 * `needsEnd` marks that line here. Every other line (sound, a score, instructions, a title, a cover) never holds
 * Publish back.
 */
import { t, tn } from '@sap/shared/i18n';
import { said } from '@/i18n/say';
import type { Readiness } from '@sap/mminer/export/readiness';

/** The line under the heading: what the score means for the creator (`needsEnd`: the game has no end yet). */
export function readinessLine(r: Readiness, needsEnd = false): string {
  const left = r.checks.filter((c) => !c.ok).length;
  if (needsEnd) {
    const tips = Math.max(0, left - 1);
    return `${t('Your game needs an end before it can be published.')}${tips ? ` ${tips === 1 ? t('The other tip makes it play better.') : tn(tips, 'The other {n} tip makes it play better.', 'The other {n} tips make it play better.')}` : ''}`;
  }
  if (!left) return t('Polished: every check holds.');
  if (r.passed) return left === 1 ? t('Looks polished. One tip below, if you like.') : tn(left, 'Looks polished. {n} tip below, if you like.', 'Looks polished. {n} tips below, if you like.');
  return tn(left, '{n} tip below makes it play better. You can publish now all the same.', '{n} tips below make it play better. You can publish now all the same.');
}

export function ReadinessCard({ r, needsEnd = false }: { r: Readiness; needsEnd?: boolean }) {
  const tone = r.passed ? 'ok' : 'warn';
  return (
    <div class={`mm-card is-${tone}`} style={{ padding: '10px 12px', borderRadius: 12, gap: 6 }} data-testid="readiness" data-score={r.score} data-passed={String(r.passed)}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <b>{t('Ready to publish?')}</b>
        <span style={{ fontWeight: 700, color: r.passed ? 'var(--green-text)' : 'var(--warn)' }} aria-label={t`Score ${r.score} of 100`}>{r.score}/100</span>
      </div>
      <span class="mm-muted" style={{ fontSize: 12, lineHeight: 1.4 }}>{readinessLine(r, needsEnd)}</span>
      <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, lineHeight: 1.4 }}>
        {r.checks.map((c) => {
          const required = needsEnd && c.id === 'ending' && !c.ok;
          return (
            <li key={c.id} data-check={c.id} data-ok={String(c.ok)} data-required={required ? 'true' : undefined} style={{ display: 'flex', gap: 6 }}>
              <span aria-hidden="true" style={{ flex: 'none', width: 14, color: c.ok ? 'var(--green-text)' : required ? 'var(--red-text)' : 'var(--warn)' }}>{c.ok ? '✓' : '○'}</span>
              <span>{c.ok ? <span>{said(c.label)}</span> : <><b>{said(c.label)}</b>{required ? <b style={{ color: 'var(--red-text)' }}> {t('· needed to publish')}</b> : null} <span class="mm-muted">{said(c.advice)}</span></>}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
