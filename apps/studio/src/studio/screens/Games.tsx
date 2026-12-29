import { t } from '@sap/shared/i18n';
import { useEffect, useState } from 'preact/hooks';
import { route, go } from '../router';
import { Button, IconButton, TopBar } from '../components/ui';
import { Icon } from '../components/icons';
import { Picture, publicUrl } from './games/Picture';
import { ExampleGallery } from './games/Gallery';
import { EXAMPLE_LIST } from './games/examples';
import { ProjectList } from './games/Projects';
import { createEmpty, goCreateWithAI, loadProjectCards, openSaved, type ProjectCardData } from './games/actions';
import { ago } from './games/model';
import { accountsOn, BACK_TO_APP } from '../account';
import { leaveStudio } from '../leave';
import { kept, project } from '../store';

/**
 * First screen. Home shows three entries: Make a game with AI (#/create), Examples (#/games/examples,
 * a picture gallery) and My projects (#/games/projects), plus Continue and New 3D / 2D game.
 */
export function GamesScreen() {
  const sub = route.value.screen === 'games' ? route.value.id : undefined;
  if (sub === 'examples') return <ExampleGallery />;
  if (sub === 'projects') return <ProjectList />;
  return <Home />;
}

function Home() {
  const [list, setList] = useState<ProjectCardData[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void loadProjectCards().then(setList); }, []);

  const withPics = EXAMPLE_LIST.filter((e) => e.image);
  // Newest examples with a picture first.
  const mosaic = [...withPics.slice().reverse(), ...EXAMPLE_LIST.filter((e) => !e.image)].slice(0, 4);
  const recent = list?.[0];
  // An unsaved draft still open (back here without leaving it, or after a reload): continue it first.
  const draft = project.value && !kept.value ? project.value : null;
  const draftEx = draft?.example ? EXAMPLE_LIST.find((e) => e.id === draft.example) : undefined;
  const create = async (mode: '3d' | '2d') => { setBusy(true); try { await createEmpty(mode); } finally { setBusy(false); } };

  return (
    <>
      {/* The owner, 2026-12-09: the back arrow returns to Swipe & Play's Create tab (the open game settled first). */}
      <TopBar title={t('mMiner')} subtitle={t('Make phone games on your phone')} left={<IconButton icon="back" label={BACK_TO_APP} onClick={() => void leaveStudio()} />} right={<><IconButton icon="help" label={t('Help')} onClick={() => go('help')} /><IconButton icon="settings" label={t('Settings')} onClick={() => go('settings')} /></>} />
      <div class="mm-body mm-home">
        <button class="mm-ai-box" onClick={goCreateWithAI}>
          <span class="mm-ai-ico"><Icon.sparkle size={28} /></span>
          <span style={{ flex: 1, minWidth: 0, position: 'relative', zIndex: 1 }}>
            <b>{t('Make a game with AI')}</b>
            <span>{t('Say what you want to play. AI builds it, you change anything.')}</span>
          </span>
          <Icon.chevron size={20} />
        </button>

        <div class="mm-boxes">
          <button class="mm-box" onClick={() => go('games', 'examples')} aria-label={t`Examples: ${EXAMPLE_LIST.length} games to open and change`}>
            <span class="mm-box-art" aria-hidden="true">
              {mosaic.map((e) => <Picture key={e.id} src={publicUrl(e.image)} color={e.color} name={e.name} mode={e.mode} size="sm" />)}
            </span>
            <span class="mm-box-text">
              <b>{t('Examples')} <Icon.chevron size={16} /></b>
              <span>{t`${EXAMPLE_LIST.length} games to open and change`}</span>
            </span>
          </button>
          <button class="mm-box" onClick={() => go('games', 'projects')} aria-label={t`My projects: ${list ? t`${list.length} saved` : t('loading')}`}>
            {list && list.length ? (
              <span class={`mm-box-art${list.length === 1 ? ' is-full' : list.length < 4 ? ' is-pair' : ''}`} aria-hidden="true">
                {list.slice(0, list.length < 4 ? 2 : 4).map((p) => <Picture key={p.id} src={p.thumb} color={p.color} name={p.name} mode={p.mode} size={list.length === 1 ? 'md' : 'sm'} />)}
              </span>
            ) : (
              <span class="mm-box-art is-one" aria-hidden="true"><Icon.folder size={40} /></span>
            )}
            <span class="mm-box-text">
              <b>{t('My projects')} <Icon.chevron size={16} /></b>
              <span>{list === null ? t('Loading…') : list.length === 0 ? t('Nothing saved yet') : t`${list.length} saved · last ${ago(list[0].updatedAt)}`}</span>
            </span>
          </button>
        </div>

        {draft ? (
          <>
            <div class="mm-label">{t('Continue')}</div>
            <button class="mm-continue" onClick={() => go('scene')} aria-label={t`Continue ${draft.name}, not saved yet`}>
              <Picture src={publicUrl(draftEx?.image)} color={draftEx?.color ?? '#5B7CFA'} name={draft.name} mode={draft.mode} size="sm" />
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <b style={{ fontFamily: 'var(--font-head)', fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{draft.name}</b>
                <span class="mm-muted" style={{ fontSize: 12 }}>{t`${draft.mode.toUpperCase()} · not saved yet`}</span>
              </span>
              <span class="mm-icon-btn is-surface" aria-hidden="true"><Icon.play size={16} /></span>
            </button>
          </>
        ) : recent ? (
          <>
            <div class="mm-label">{t('Continue')}</div>
            <button class="mm-continue" onClick={() => void openSaved(recent.id)} aria-label={t`Continue ${recent.name}`}>
              <Picture src={recent.thumb} color={recent.color} name={recent.name} mode={recent.mode} size="sm" />
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <b style={{ fontFamily: 'var(--font-head)', fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{recent.name}</b>
                <span class="mm-muted" style={{ fontSize: 12 }}>{t`${recent.mode.toUpperCase()} · saved ${ago(recent.updatedAt)}`}</span>
              </span>
              <span class="mm-icon-btn is-surface" aria-hidden="true"><Icon.play size={16} /></span>
            </button>
          </>
        ) : null}

        <div class="mm-label">{t('Start empty')}</div>
        <div class="mm-grid-2">
          <Button variant="ghost" icon="scene" disabled={busy} onClick={() => void create('3d')}>{t('New 3D game')}</Button>
          <Button variant="ghost" icon="sprite" disabled={busy} onClick={() => void create('2d')}>{t('New 2D game')}</Button>
        </div>
        <div class="mm-hint">{accountsOn()
          ? t('Save a game to keep it in My projects, in this browser. Publish sends a game to the Swipe & Play review; Export gives you an HTML file you own.')
          : t('Save a game to keep it in My projects, in this browser, until you export it. No account, no upload. Export gives you an HTML file you own.')}</div>
      </div>
    </>
  );
}
