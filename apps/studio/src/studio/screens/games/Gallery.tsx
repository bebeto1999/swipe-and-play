import { t } from '@sap/shared/i18n';
import { named } from '@/i18n/say';
import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import type { Example } from '@sap/mminer/examples/types';
import { go } from '../../router';
import { IconButton, TopBar, Empty } from '../../components/ui';
import { Icon } from '../../components/icons';
import { Picture, publicUrl } from './Picture';
import { GALLERY_FILTERS, filterCounts, filterExamples, groupBySection, sectionOf, type GalleryFilter, type ModeFilter } from './model';
import { SECTIONS } from '@sap/mminer/examples/types';
import { EXAMPLES_FAILED, openExample } from './actions';
import { EXAMPLE_LIST, loadExamples, loadExamplesAgain } from './examples';

/** The chosen section, 2D/3D and search survive going into an example and back. */
const section = signal<GalleryFilter>('all');
const mode = signal<ModeFilter>('any');
const query = signal('');

const MODES: Array<{ id: ModeFilter; label: string }> = [{ id: 'any', label: '2D + 3D' }, { id: '2d', label: '2D' }, { id: '3d', label: '3D' }];

export function ExampleGallery() {
  const [busy, setBusy] = useState<string | null>(null);
  const [examples, setExamples] = useState<Example[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = (get: () => Promise<Example[]>) => { setFailed(false); void get().then(setExamples, () => setFailed(true)); };
  useEffect(() => load(loadExamples), []);
  const bar = <TopBar title={t('Examples')} subtitle={t`${EXAMPLE_LIST.length} games to play and make yours`} left={<IconButton icon="back" label={t('Back to home')} onClick={() => go('games')} />} />;
  if (!examples) {
    return <>{bar}<Empty>{failed
      ? <><div role="alert">{EXAMPLES_FAILED}</div><button class="mm-filter" onClick={() => load(loadExamplesAgain)}>{t('Try again')}</button></>
      : <div role="status">{t('Loading…')}</div>}</Empty></>;
  }
  const q = { mode: mode.value, q: query.value };
  const counts = filterCounts(examples, q);
  const list = filterExamples(examples, { ...q, section: section.value });
  // Chips for sections that have examples at all (whatever the other filters say).
  const chips = GALLERY_FILTERS.filter((c) => c.id === 'all' || examples.some((e) => sectionOf(e) === c.id));
  const grouped = section.value === 'all' && !query.value.trim();
  const reset = () => { section.value = 'all'; mode.value = 'any'; query.value = ''; };

  const open = async (id: string) => {
    if (busy) return;
    setBusy(id);
    try { await openExample(id); } finally { setBusy(null); }
  };

  const card = (ex: Example, showSection: boolean) => {
    const sec = SECTIONS.find((s) => s.id === sectionOf(ex));
    return (
      <button key={ex.id} class="mm-gcard" onClick={() => void open(ex.id)} disabled={!!busy && busy !== ex.id}
        aria-label={`${ex.name}, ${ex.mode.toUpperCase()}${ex.genre ? ` ${named(ex.genre, 'library')}` : ''}, ${named(sec?.label ?? '', 'library')}. ${named(ex.blurb, 'library')}`}>
        <span class="mm-gcard-pic">
          <Picture src={publicUrl(ex.image)} color={ex.color} name={ex.name} mode={ex.mode} size="lg" />
          <span class="mm-badge is-left">{ex.mode.toUpperCase()}</span>
          {ex.category?.includes('collection') ? <span class="mm-badge is-right">{t('Collection')}</span> : null}
          {busy === ex.id ? <span class="mm-gcard-busy">{t('Opening…')}</span> : null}
        </span>
        <span class="mm-gcard-text">
          <span class="mm-gcard-genre">{showSection && sec ? `${sec.emoji} ${named(sec.label, 'library')}` : named(ex.genre ?? sec?.label ?? '', 'library')}</span>
          <b>{ex.name}</b>
          <span class="mm-gcard-blurb">{named(ex.blurb, 'library')}</span>
        </span>
      </button>
    );
  };

  return (
    <>
      {bar}
      <div class="mm-gallery-head">
        <div class="mm-gallery-tools">
          <label class="mm-search mm-gallery-search">
            <Icon.search size={16} />
            <input type="search" placeholder={t('Search examples')} value={query.value} aria-label={t('Search examples')} onInput={(e) => { query.value = (e.currentTarget as HTMLInputElement).value; }} />
          </label>
          <div class="mm-seg" role="radiogroup" aria-label={t('2D or 3D')}>
            {MODES.map((m) => (
              <button key={m.id} role="radio" aria-checked={mode.value === m.id} class={mode.value === m.id ? 'is-on' : ''} onClick={() => { mode.value = m.id; }}>{m.label}</button>
            ))}
          </div>
        </div>
        <div class="mm-filters" role="toolbar" aria-label={t('Categories')}>
          {chips.map((f) => (
            <button key={f.id} class={`mm-filter${section.value === f.id ? ' is-on' : ''}`} aria-pressed={section.value === f.id} onClick={() => { section.value = f.id; }}>
              {f.emoji ? <span aria-hidden="true">{f.emoji}</span> : null}{f.label}<small>{counts[f.id]}</small>
            </button>
          ))}
        </div>
      </div>
      <div class="mm-body" style={{ paddingTop: 14, paddingBottom: 24 }}>
        {list.length === 0 ? (
          <Empty><div>{t('No examples match.')}</div><button class="mm-filter" onClick={reset}>{t('Show all')}</button></Empty>
        ) : grouped ? (
          groupBySection(list).map((g) => (
            <section key={g.section.id} class="mm-gsection">
              <button class="mm-gsection-head" onClick={() => { section.value = g.section.id; }} aria-label={t`Show only ${named(g.section.label, 'library')}`}>
                <span class="mm-gsection-emoji" aria-hidden="true">{g.section.emoji}</span>
                <span class="mm-gsection-text"><b>{named(g.section.label, 'library')}</b><small>{named(g.section.about, 'library')}</small></span>
                <span class="mm-gsection-count">{g.items.length}<Icon.chevron size={14} /></span>
              </button>
              <div class="mm-gallery">{g.items.map((ex) => card(ex, false))}</div>
            </section>
          ))
        ) : (
          <>
            {section.value !== 'all' ? <p class="mm-gsection-about">{named(SECTIONS.find((s) => s.id === section.value)?.about ?? '', 'library')}</p> : null}
            <div class="mm-gallery">{list.map((ex) => card(ex, section.value === 'all'))}</div>
          </>
        )}
      </div>
    </>
  );
}
