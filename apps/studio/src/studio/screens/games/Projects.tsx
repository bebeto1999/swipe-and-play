import { t, tn } from '@sap/shared/i18n';
import { useEffect, useState } from 'preact/hooks';
import { deleteProject, duplicateProject, renameProject } from '@sap/mminer/storage/db';
import { copyAiRecord, forgetAiRecord } from '@/ai/plan-record';
import { forgetPreview } from '../../preview/keep';
import { project, showToast, update } from '../../store';
import { go } from '../../router';
import { Button, IconButton, TopBar, Empty } from '../../components/ui';
import { Icon } from '../../components/icons';
import { Picture } from './Picture';
import { SEARCH_FROM, ago, deleteProjectQuestion, searchProjects } from './model';
import { forgetsAfterAWeek } from './safariTab';
import { projectGame } from '../../publish';
import { goCreateWithAI, loadProjectCards, openSaved, type ProjectCardData } from './actions';

export function ProjectList() {
  const [list, setList] = useState<ProjectCardData[] | null>(null);
  const [q, setQ] = useState('');
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);

  const refresh = async () => setList(await loadProjectCards());
  useEffect(() => { void refresh(); }, []);

  const remove = async (s: ProjectCardData) => {
    if (!confirm(deleteProjectQuestion(s.name, projectGame(s.id) !== null))) return;
    await deleteProject(s.id);
    await forgetAiRecord(s.id);
    await forgetPreview(s.id);
    if (project.value?.id === s.id) project.value = null;
    setOpenMenu(null);
    await refresh();
  };
  const duplicate = async (s: ProjectCardData) => {
    const c = await duplicateProject(s.id);
    // The copy is the same game, so the AI can change it too.
    if (c) await copyAiRecord(s.id, c.id);
    setOpenMenu(null);
    if (c) showToast(t`Made "${c.name}"`);
    await refresh();
  };
  const saveName = async () => {
    if (!renaming) return;
    const name = renaming.name.trim();
    if (name) {
      if (project.value?.id === renaming.id) update((d) => { d.name = name; }, 'rename');
      await renameProject(renaming.id, name);
    }
    setRenaming(null); setOpenMenu(null);
    await refresh();
  };

  const shown = list ? searchProjects(list, q) : null;
  return (
    <>
      <TopBar title={t('My projects')} subtitle={list ? t`${list.length} saved on this device` : t('Loading…')} left={<IconButton icon="back" label={t('Back to home')} onClick={() => go('games')} />} />
      <div class="mm-body" style={{ paddingBottom: 24 }}>
        {list && list.length > SEARCH_FROM ? (
          <label class="mm-search">
            <Icon.search size={18} />
            <input type="search" placeholder={t('Find a project')} aria-label={t('Find a project')} value={q} onInput={(e) => setQ((e.currentTarget as HTMLInputElement).value)} />
          </label>
        ) : null}
        {shown === null ? <div class="mm-muted">{t('Loading…')}</div> : list!.length === 0 ? (
          <Empty>
            <Icon.games size={32} />
            <div>{t('No projects yet. Open an example or ask the AI: it becomes yours the moment you change it.')}</div>
            <div class="mm-row" style={{ gap: 8 }}>
              <Button variant="primary" icon="sparkle" onClick={goCreateWithAI}>{t('Make with AI')}</Button>
              <Button variant="ghost" onClick={() => go('games', 'examples')}>{t('Examples')}</Button>
            </div>
          </Empty>
        ) : shown.length === 0 ? (
          <Empty><div>{t`Nothing called “${q}”.`}</div></Empty>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {shown.map((s) => (
              <div key={s.id} class="mm-pcard">
                <div class="mm-pcard-row">
                  <button class="mm-pcard-main" onClick={() => void openSaved(s.id)} aria-label={t`Open ${s.name}`}>
                    <Picture src={s.thumb} color={s.color} name={s.name} mode={s.mode} size="sm" />
                    <span class="mm-pcard-info">
                      <b>{s.name}</b>
                      <span class="mm-pcard-meta">
                        <span class="mm-mode">{s.mode.toUpperCase()}</span>
                        <span>{tn(s.scenes, '{n} scene', '{n} scenes')}</span>
                      </span>
                      <span class="mm-pcard-meta">{t`Saved ${ago(s.updatedAt)}`}</span>
                    </span>
                  </button>
                  <button class="mm-pcard-more" aria-label={t`More for ${s.name}`} aria-expanded={openMenu === s.id}
                    onClick={() => { setOpenMenu(openMenu === s.id ? null : s.id); setRenaming(null); }}>
                    <Icon.more size={22} />
                  </button>
                </div>
                {renaming?.id === s.id ? (
                  <form class="mm-pcard-rename" onSubmit={(e) => { e.preventDefault(); void saveName(); }}>
                    <input aria-label={t('New name')} value={renaming.name} maxLength={60} ref={(el) => el?.focus()}
                      onInput={(e) => setRenaming({ id: s.id, name: (e.currentTarget as HTMLInputElement).value })} />
                    <Button type="submit" variant="primary">{t('Save')}</Button>
                    <Button onClick={() => setRenaming(null)}>{t('Cancel')}</Button>
                  </form>
                ) : openMenu === s.id ? (
                  <div class="mm-pcard-actions">
                    <Button icon="edit" onClick={() => setRenaming({ id: s.id, name: s.name })}>{t('Rename')}</Button>
                    <Button icon="dup" onClick={() => void duplicate(s)}>{t('Duplicate')}</Button>
                    <button class="mm-btn is-danger" onClick={() => void remove(s)}><Icon.trash size={18} />{t('Delete')}</button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
        {list?.length && forgetsAfterAWeek() ? <div class="mm-hint">{t('Safari can delete projects when you stay away for 7 days. Add the app to your Home Screen, or export your game, to keep them.')}</div> : null}
      </div>
    </>
  );
}
