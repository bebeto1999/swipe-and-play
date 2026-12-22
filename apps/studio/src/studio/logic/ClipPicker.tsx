/**
 * A searchable picker over every animation clip (the 11 classic names, the engine's own poses and
 * the animation library): words, category chips, then a short list. Used by the Rule editor's
 * playAnim / animationEnd clip field and the Inspector's Animations section.
 */
import { t } from '@sap/shared/i18n';
import { bothWords, named } from '@/i18n/say';
import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { clipCategories, findClip, searchClips, type ClipInfo } from '@sap/mminer/runtime/anim';
import { Chip } from '../components/ui';
import { Icon } from '../components/icons';

const PAGE = 30;

/** The list part: search, category chips, rows. `row` renders the right side of a row (buttons). */
export function ClipBrowser({ value, onPick, row, extraTop }: {
  value?: string;
  onPick: (c: ClipInfo) => void;
  row?: (c: ClipInfo) => ComponentChildren;
  extraTop?: string[];
}) {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('All');
  const [limit, setLimit] = useState(PAGE);
  const cats = clipCategories();
  const category = cat === 'All' ? undefined : cat;
  // The engine's search knows its own words; the ones on the screen find the clip too.
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const known = new Set(searchClips({ text: query, category }).map((c) => c.id));
  const found = searchClips({ category }).filter((c) => known.has(c.id) || words.every((w) => `${bothWords(c.name, 'animation')} ${bothWords(c.category, 'animation')}`.toLowerCase().includes(w)));
  const shown = found.slice(0, limit);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, height: 40, padding: '0 12px', borderRadius: 12, background: 'var(--surface-2, var(--bg))', border: '1px solid var(--line-2)' }}>
        <span style={{ color: 'var(--muted)', display: 'inline-flex' }}><Icon.search size={16} /></span>
        <input value={query} placeholder={t`Search ${found.length} animations`} spellcheck={false} autoCapitalize="off"
          onInput={(e) => { setQuery((e.currentTarget as HTMLInputElement).value); setLimit(PAGE); }}
          style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', padding: 0, minHeight: 0, height: '100%' }} />
      </label>
      <div class="mm-chips" style={{ flexWrap: 'nowrap', overflowX: 'auto', paddingBottom: 2 }}>
        {['All', ...(extraTop ?? []), ...cats.map((c) => c.category)].map((c) => <Chip key={c} on={cat === c} outline={cat !== c} onClick={() => { setCat(c); setLimit(PAGE); }}>{named(c, 'animation')}</Chip>)}
      </div>
      {shown.length === 0 ? <div class="mm-hint">{t('No animation matches. Try fewer words.')}</div> : null}
      {shown.map((c) => (
        <div key={c.id} class="mm-list-row" style={{ minHeight: 44, gap: 8, background: c.id === value ? 'rgba(242,179,61,0.12)' : undefined, borderRadius: 10 }}>
          <button class="name" style={{ textAlign: 'left', flex: 1, minWidth: 0, background: 'transparent', border: 0, padding: 0, color: 'inherit' }} onClick={() => onPick(c)}>
            <div style={{ fontWeight: 600 }}>{named(c.name, 'animation')} <span class="mm-small mm-muted" style={{ fontWeight: 400 }}>· {named(c.category, 'animation')}{c.loop ? '' : t(' · once')}</span></div>
            <div class="mm-small mm-muted mm-mono" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.id}</div>
          </button>
          {row ? row(c) : null}
        </div>
      ))}
      {found.length > shown.length ? <button class="mm-btn is-ghost is-sm is-block" onClick={() => setLimit(limit + PAGE * 2)}>{t`Show more (${found.length - shown.length})`}</button> : null}
    </div>
  );
}

/** A compact field: shows the picked clip; tapping opens the browser below it. */
export function ClipPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const clip = findClip(value);
  return (
    // contain: the chip row scrolls sideways instead of widening the rule editor's two-column grid.
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, contain: 'inline-size', width: '100%' }}>
      <button type="button" class="mm-list-row" style={{ minHeight: 40, border: '1px solid var(--line-2)', borderRadius: 12, padding: '0 12px', justifyContent: 'space-between' }} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span style={{ textAlign: 'left', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {clip ? <><b>{named(clip.name, 'animation')}</b> <span class="mm-small mm-muted">· {named(clip.category, 'animation')}</span></> : value ? <span>{value} <span class="mm-small mm-muted">{t('(not in the library: the model\'s own clip?)')}</span></span> : <span class="mm-muted">{t('Choose an animation…')}</span>}
        </span>
        <span class="mm-small mm-muted" style={{ flex: 'none' }}>{open ? t('Close') : t('Change')}</span>
      </button>
      {open ? (
        <div class="mm-card mm-fade-in" style={{ gap: 6, padding: 10 }}>
          <ClipBrowser value={value} onPick={(c) => { onChange(c.id); setOpen(false); }} />
          <div class="mm-row" style={{ gap: 6 }}>
            <input class="grow" value={value} placeholder={t('or type a clip name (a model\'s own clip)')} spellcheck={false} autoCapitalize="off" onChange={(e) => onChange((e.currentTarget as HTMLInputElement).value.trim())} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
