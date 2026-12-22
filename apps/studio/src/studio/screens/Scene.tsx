import { t, tn } from '@sap/shared/i18n';
import { named } from '@/i18n/say';
import { useEffect, useRef } from 'preact/hooks';
import { LOOK_NAMES } from '@sap/mminer/core/defaults';
import type { LookId } from '@sap/mminer/core/schema';
import { EditorViewport } from '../viewport/EditorViewport';
import { project, scene, selected, selectedId, select, tool, snap, saved, update, updateObject, undo, canUndo, setScene, showToast, type Tool } from '../store';
import { go } from '../router';
import { Button, Chip, IconButton, Sheet, TopBar } from '../components/ui';
import { Icon } from '../components/icons';
import { keepProject, kept } from '../store';
import { readyToLeave } from '../leave';
import { captureThumbNow, setThumbSource, snapshotApp } from '../thumbs';
import { ChangeButton, EditWithAiButton } from '../change';

const LOOK_ORDER: LookId[] = ['sunny', 'night', 'neon', 'studio', 'flat'];

let viewportSingleton: EditorViewport | null = null;

export function SceneScreen() {
  const host = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const vp = useRef<EditorViewport | null>(null);
  const p = project.value;
  const s = scene.value;
  const sel = selected.value;

  useEffect(() => {
    if (!host.current) return;
    const v = new EditorViewport(host.current, {
      onSelect: (id) => select(id),
      onTransform: (id, patch, final) => {
        // While the finger moves only the 3D view changes; the project is saved once, when it lifts.
        if (!final) return;
        updateObject(id, (o) => { if (patch.position) o.position = patch.position; if (patch.rotation) o.rotation = patch.rotation; if (patch.scale) o.scale = patch.scale; }, `transform-${id}`);
        window.dispatchEvent(new CustomEvent('mm-coach', { detail: 'moved' }));
      },
      onFrame: ({ selectedScreen }) => {
        const el = tag.current; if (!el) return;
        if (!selectedScreen) { el.style.display = 'none'; return; }
        el.style.display = 'block'; el.style.left = `${selectedScreen.x}px`; el.style.top = `${selectedScreen.y}px`;
      },
    });
    v.mount();
    vp.current = v; viewportSingleton = v;
    setThumbSource(() => snapshotApp(v.app));
    return () => { captureThumbNow(true); setThumbSource(null); v.destroy(); vp.current = null; if (viewportSingleton === v) viewportSingleton = null; };
  }, []);

  useEffect(() => { if (vp.current && p && s) vp.current.setScene(p, s); }, [p, s]);
  useEffect(() => { vp.current?.setSelected(selectedId.value); }, [selectedId.value]);
  useEffect(() => { vp.current?.setTool(tool.value); }, [tool.value]);
  useEffect(() => { vp.current?.setSnap(snap.value); }, [snap.value]);

  if (!p || !s) return null;

  const cycleLook = () => {
    const i = LOOK_ORDER.indexOf(s.look);
    const next = LOOK_ORDER[(i + 1) % LOOK_ORDER.length];
    update((d) => { const sc = d.scenes.find((x) => x.id === s.id); if (sc) sc.look = next; });
    showToast(t`Look · ${named(LOOK_NAMES[next])}`);
  };
  const toggleMode = () => {
    const cur = s.mode ?? p.mode;
    const next = cur === '3d' ? '2d' : '3d';
    update((d) => { const sc = d.scenes.find((x) => x.id === s.id); if (sc) { sc.mode = next; if (next === '2d') { sc.look = 'flat'; } else if (sc.look === 'flat') sc.look = 'sunny'; const cam = sc.objects.find((o) => o.camera?.main); if (cam?.camera) { cam.camera.ortho = next === '2d'; if (next === '2d') { cam.position = [0, 0, 10]; cam.rotation = [0, 0, 0]; } } } });
    showToast(next === '2d' ? t('Scene is now 2D') : t('Scene is now 3D'));
  };
  const tools: Array<{ t: Tool; icon: 'move' | 'rotate' | 'scale' | 'orbit'; label: string }> = [
    { t: 'move', icon: 'move', label: t('Move tool') }, { t: 'rotate', icon: 'rotate', label: t('Rotate tool') }, { t: 'scale', icon: 'scale', label: t('Scale tool') }, { t: 'orbit', icon: 'orbit', label: t('Orbit camera') },
  ];
  const mode = s.mode ?? p.mode;
  const kindLine = sel ? describeKind(sel) : '';

  return (
    <>
      <TopBar title={p.name} subtitle={`${s.name} · ${named(LOOK_NAMES[s.look])} · ${!kept.value ? t('not saved yet') : saved.value === 'saved' ? t('saved') : saved.value === 'saving' ? t('saving…') : t('unsaved')}`}
        left={<IconButton icon="back" label={t('My games')} onClick={() => void readyToLeave().then((ok) => { if (ok) go('games'); })} />}
        right={<>
          {!kept.value ? <Button size="sm" variant="accent" title={t('Save to My projects')} onClick={() => void keepProject()}>{t('Save')}</Button> : null}
          <ChangeButton />
          <IconButton icon="undo" label={t('Undo')} onClick={undo} disabled={!canUndo.value} size={20} />
          <IconButton icon="play" label={t('Play test')} variant="surface" size={18} onClick={() => go('play')} />
          <IconButton icon="export" label={t('Publish or export')} variant="primary" onClick={() => go('export')} />
        </>} />
      <div class="mm-viewport" ref={host}>
        <div ref={tag} class="mm-tag" style={{ display: 'none' }}>{sel?.name}</div>
        <div class="mm-tools">
          {tools.map((x) => <IconButton key={x.t} icon={x.icon} label={x.label} variant={tool.value === x.t ? 'on' : 'dark'} size={20} onClick={() => { tool.value = x.t; }} />)}
        </div>
        <div class="mm-tools-right">
          <button class="mm-btn is-sm" style={{ background: 'var(--bg)', height: 44, borderRadius: 12 }} onClick={toggleMode} title={t('Switch 2D / 3D')}>{mode.toUpperCase()}</button>
          <button class="mm-btn is-sm" style={{ background: 'var(--bg)' }} onClick={cycleLook}>{t`Look · ${named(LOOK_NAMES[s.look])}`}</button>
          <button class="mm-btn is-sm" style={{ background: 'var(--bg)', opacity: snap.value ? 1 : 0.6 }} onClick={() => { snap.value = !snap.value; }}>{t`Snap · ${snap.value ? '0.5 m' : t('off')}`}</button>
        </div>
        <div class="mm-overlay-pill">{mode === '2d' ? t('Drag: pan · pinch: zoom · tap: select') : t('Two fingers: orbit · pinch: zoom · tap: select')}</div>
      </div>
      {sel ? (
        <Sheet>
          <div class="mm-row">
            <div class="grow"><div class="mm-sheet-title">{sel.name}</div><div class="mm-sheet-sub">{kindLine}</div></div>
            <Button variant="ghost" size="sm" onClick={() => go('inspect', sel.id)}>{t('Inspector')}</Button>
          </div>
          {sel.behaviours.length > 0 ? (
            <div class="mm-chips">{sel.behaviours.map((b) => <Chip key={b.id} accent={b.kind === 'script'} muted={!b.on}>{b.kind === 'builtin' ? named(b.name, 'behaviour') : b.name}</Chip>)}</div>
          ) : <div class="mm-hint">{t('No behaviours yet. Describe one in words, or add one from the library in the Inspector.')}</div>}
          <Button variant="primary" size="lg" block icon="sparkle" onClick={() => go('describe', sel.id, 'new')}>{t('Describe a behaviour in words')}</Button>
        </Sheet>
      ) : (
        <Sheet>
          <div class="mm-row">
            <div class="grow">
              <select class="mm-sheet-title" style={{ background: 'transparent', border: 0, padding: 0, minHeight: 0, fontSize: 16, fontFamily: 'var(--font-head)', fontWeight: 700, width: '100%' }} value={s.id} onChange={(e) => setScene((e.currentTarget as HTMLSelectElement).value)}>
                {p.scenes.map((sc) => <option key={sc.id} value={sc.id}>{sc.name}</option>)}
              </select>
              <div class="mm-sheet-sub">{`${tn(s.objects.length, '{n} object', '{n} objects')} · ${tn(s.rules.length, '{n} rule', '{n} rules')} · ${t('tap an object to select it')}`}</div>
            </div>
            <Button variant="ghost" size="sm" icon="plus" onClick={() => go('objects')}>{t('Add')}</Button>
          </div>
          {/* "Edit with AI": Change with AI for a game the AI made, rules from a sentence for one made by hand. */}
          <EditWithAiButton />
        </Sheet>
      )}
    </>
  );
}

export function describeKind(o: { kind: string; character?: { preset: string; asset?: string }; render?: { primitive?: string; asset?: string }; light?: { type: string }; behaviours: unknown[]; physics?: { body: string } }): string {
  const parts: string[] = [];
  if (o.kind === 'character') parts.push(o.character?.asset ? t('Character · imported') : t`Character · ${`${o.character?.preset ?? 'striker'}.glb`}`);
  else if (o.kind === 'primitive') parts.push(`${named(o.render?.primitive ?? 'box', 'kind')}${o.physics && o.physics.body !== 'none' ? ` · ${named(o.physics.body, 'kind')}` : ''}`);
  else if (o.kind === 'model') parts.push(o.render?.asset ? t('Model') : t('Model · no file yet'));
  else if (o.kind === 'light') parts.push(named(`${o.light?.type ?? 'point'} light`, 'kind'));
  else { const kind = named(o.kind, 'kind'); parts.push(kind[0].toUpperCase() + kind.slice(1)); };
  parts.push(tn(o.behaviours.length, '{n} behaviour', '{n} behaviours'));
  return parts.join(' · ');
}

export function focusInScene(id: string) {
  viewportSingleton?.focusOn(id);
}

export { Icon as SceneIcons };
