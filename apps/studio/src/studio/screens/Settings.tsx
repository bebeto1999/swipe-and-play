/**
 * Settings: the open game (name, budget, orientation, developer mode, export JSON, delete), the
 * plan switch (no payment in this build), and project sync to a folder on a computer.
 */
import { t as tr, tn } from '@sap/shared/i18n';
import { named } from '@/i18n/say';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { PostSettings, PostTonemap, ProjectSettings, UiTheme } from '@sap/mminer/core/schema';
import { UI_FONTS, UI_PRESETS, UI_THEME_IDS, patchUiTheme, resolveUiTheme } from '@sap/mminer/runtime/ui-themes';
import { PREVIEW_W, mountPreview, mountThemeSample, sceneBackdrop, type ThemeSampleKind } from '../flow/preview';
import { POST_DEFAULTS, POST_PRESETS } from '@sap/mminer/core/defaults';
import { deleteProject, saveProject } from '@sap/mminer/storage/db';
import { forgetAiRecord } from '@/ai/plan-record';
import { forgetPreview } from '../preview/keep';
import { bytesToBlob, downloadBlob } from '@sap/mminer/export/bundle';
import { slugify } from '@sap/mminer/export/sizes';
import { buildSyncZip, canUseFolders, forgetFolder, pickFolder, pullFromFolder, pushToFolder, readSyncZip, recallFolder, rememberFolder, type FolderHandle } from '@sap/mminer/export/sync';
import { project, scene, update, closeProject, openProject, saveNow, showToast } from '../store';
import { go } from '../router';
import { getPlan, setPlan, PLAN_FEATURES, type Plan } from '@sap/mminer/core/plan';
import { Button, Chip, IconButton, Label, NumberField, Range, Toggle, TopBar } from '../components/ui';
import { Icon } from '../components/icons';

export function SettingsScreen() {
  const p = project.value;
  const [plan, setPlanState] = useState<Plan>(getPlan());

  const switchPlan = (next: Plan) => {
    if (next === plan) return;
    setPlan(next);
    setPlanState(next);
    if (next === 'free' && p) update((d) => { d.settings.splash = true; d.settings.storePackage = false; });
    showToast(next === 'creator' ? tr('Creator plan: no splash, store packages, 400 AI behaviours a day.') : tr('Free plan: the splash is back on and store packages are off.'));
  };

  return (
    <>
      <TopBar title={tr('Settings')} subtitle={p ? tr`${p.name} · plan, developer mode, your data` : tr('Plan and your data')} left={<IconButton icon="back" label={tr('Back')} onClick={() => go(p ? 'scene' : 'games')} />}
        right={<IconButton icon="help" label={tr('Help')} onClick={() => go('help')} />} />
      <div class="mm-body">
        {p ? <ProjectSection /> : <div class="mm-card mm-muted">{tr('Open a game to change its name, budget, orientation and developer mode.')}</div>}
        {p ? <GameStyleSection /> : null}
        {p ? <PostSection /> : null}

        <Label>{tr('Plan')}</Label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(Object.keys(PLAN_FEATURES) as Plan[]).map((id) => {
            const f = PLAN_FEATURES[id];
            const current = id === plan;
            return (
              <div key={id} class={`mm-card${current ? ' is-accent' : ''}`} style={{ gap: 6, borderWidth: current ? 2 : 1 }}>
                <div class="mm-row">
                  <div class="grow">
                    <span style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: 15 }}>{tr(f.label)}</span>
                    <span class="mm-muted"> · {tr(f.price)}</span>
                  </div>
                  {current ? <Chip accent>{tr('Current')}</Chip> : <Button size="xs" variant="ghost" onClick={() => switchPlan(id)}>{tr('Switch')}</Button>}
                </div>
                <div class="mm-muted" style={{ lineHeight: 1.4 }}>{tr(f.blurb)}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', fontSize: 11, color: 'var(--muted)' }}>
                  <span>{f.splash ? tr('"Made with mMiner" splash') : tr('No splash')}</span>
                  <span>{f.store ? tr('Store packages') : tr('HTML export only')}</span>
                  <span>{tn(f.aiPerDay, '{n} AI behaviour a day', '{n} AI behaviours a day')}</span>
                </div>
              </div>
            );
          })}
        </div>
        <div class="mm-hint">{tr('No payment in this build: the switch shows what each plan changes.')}</div>

        {p ? <SyncSection /> : null}

        <div class="mm-hint" style={{ marginTop: 8 }}>{tr`mMiner ${'0.1.0'} · Help › About for licences.`}</div>
      </div>
    </>
  );
}

function ProjectSection() {
  const p = project.value!;
  const set = (fn: (s: ProjectSettings) => void, label = '') => update((d) => fn(d.settings), label);
  const exportJson = () => {
    downloadBlob(`${slugify(p.name)}.json`, new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }));
    showToast(tr`${slugify(p.name)}.json downloaded`);
  };
  const remove = async () => {
    if (!confirm(tr`Delete "${p.name}" from this device? Exported files stay. This cannot be undone.`)) return;
    await deleteProject(p.id);
    await forgetAiRecord(p.id);
    await forgetPreview(p.id);
    closeProject();
    go('games');
    showToast(tr`${p.name} deleted`);
  };
  return (
    <>
      <Label>{tr('This game')}</Label>
      <div class="mm-field">
        <label>{tr('Name')}</label>
        <input value={p.name} onChange={(e) => { const v = (e.currentTarget as HTMLInputElement).value.trim(); if (v) update((d) => { d.name = v; }); }} />
      </div>
      <div class="mm-row">
        <div class="mm-field grow">
          <label>{tr('Mode')}</label>
          <div class="mm-row" style={{ height: 40 }}><Chip>{p.mode === '2d' ? '2D' : '3D'}</Chip><span class="mm-hint">{tr('set when the game was made; a scene can override it')}</span></div>
        </div>
      </div>
      <div class="mm-grid-2">
        <div class="mm-field">
          <label>{tr('Export budget')}</label>
          <NumberField label={tr('MB')} value={p.settings.budgetMB} step={1} min={1} max={500} onChange={(v) => set((s) => { s.budgetMB = Math.max(1, Math.round(v)); }, 'budget')} />
        </div>
        <div class="mm-field">
          <label>{tr('Orientation')}</label>
          <select value={p.settings.orientation} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value as ProjectSettings['orientation']; set((s) => { s.orientation = v; }); }}>
            <option value="portrait">{tr('Portrait')}</option>
            <option value="landscape">{tr('Landscape')}</option>
            <option value="any">{tr('Any')}</option>
          </select>
        </div>
      </div>
      <Toggle label={tr('Developer mode')} hint={tr('Code tab, script files, imports')} checked={p.settings.developer} onChange={(v) => { set((s) => { s.developer = v; }); showToast(v ? tr('Developer mode on: Code is under Logic.') : tr('Developer mode off')); }} />
      <div class="mm-grid-2">
        <Button variant="ghost" icon="export" onClick={exportJson}>{tr('Export project JSON')}</Button>
        <button class="mm-btn is-ghost" style={{ color: 'var(--red-text)' }} onClick={() => void remove()}><Icon.trash size={18} />{tr('Delete this game')}</button>
      </div>
    </>
  );
}

// ---------- game style (settings.ui) ----------

/** Changes the open game's UI theme; an all-default 'clean' style is stored as no `ui` at all. */
function setUi(patch: Partial<UiTheme>, label = '') {
  update((d) => {
    const next = patchUiTheme(d.settings.ui, patch);
    if (next) d.settings.ui = next; else delete d.settings.ui;
  }, label ? `ui-${label}` : '');
}

/** Keeps `scale` = the box's width / `frameW` while the box resizes. */
function useFitScale(frameW: number, max = 4): [preact.RefObject<HTMLDivElement>, number] {
  const outer = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = outer.current;
    if (!el) return;
    const fit = () => setScale(Math.min(max, el.clientWidth / frameW) || 0.5);
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [frameW, max]);
  return [outer, scale];
}

/** A live theme sample (the runtime's own overlay layer) scaled to the width of its box. */
function ThemeSample({ ui, kind, backdrop, frameW, frameH }: { ui: UiTheme | undefined; kind: ThemeSampleKind; backdrop: string; frameW: number; frameH: number }) {
  const [outer, scale] = useFitScale(frameW);
  const mount = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(ui ?? null) + kind;
  useEffect(() => {
    const host = mount.current;
    if (!host) return;
    return mountThemeSample(host, ui, kind);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <div ref={outer} style={{ width: '100%', height: Math.round(frameH * scale), position: 'relative', overflow: 'hidden', borderRadius: 10, pointerEvents: 'none' }} aria-hidden="true">
      <div style={{ width: frameW, height: frameH, position: 'absolute', left: 0, top: 0, transform: `scale(${scale})`, transformOrigin: '0 0', background: backdrop }}>
        <div ref={mount} style={{ position: 'absolute', inset: 0 }} />
      </div>
    </div>
  );
}

/** One of the game's own screens in its theme, scaled to the column. */
function ProjectScreenSample({ screenId, backdrop }: { screenId: string; backdrop: string }) {
  const p = project.value!;
  const H = 420;
  const [outer, scale] = useFitScale(PREVIEW_W, 1);
  const mount = useRef<HTMLDivElement>(null);
  const sc = p.screens.find((x) => x.id === screenId);
  const key = `${screenId}|${JSON.stringify(p.settings.ui ?? null)}|${JSON.stringify(sc ?? null)}`;
  useEffect(() => {
    const host = mount.current;
    const live = project.value;
    const s = live?.screens.find((x) => x.id === screenId);
    if (!host || !live || !s) return;
    return mountPreview(host, live, s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <div ref={outer} style={{ width: '100%', height: Math.round(H * scale), position: 'relative', overflow: 'hidden', borderRadius: 12, border: '1px solid var(--line-2)' }}>
      <div style={{ width: PREVIEW_W, height: H, position: 'absolute', left: 0, top: 0, transform: `scale(${scale})`, transformOrigin: '0 0', overflow: 'hidden', background: backdrop }}>
        <div ref={mount} style={{ position: 'absolute', inset: 0 }} />
      </div>
    </div>
  );
}

const COLOUR_FIELDS: Array<{ key: 'primary' | 'accent' | 'text' | 'panel'; label: string; hint: string }> = [
  { key: 'primary', label: tr('Primary'), hint: tr('buttons') },
  { key: 'accent', label: tr('Accent'), hint: tr('bars, glows') },
  { key: 'text', label: tr('Text'), hint: tr('words over the game') },
  { key: 'panel', label: tr('Panel'), hint: tr('behind menus') },
];

/** Settings › Game style: the eight UI themes with live samples, colour overrides, corners and heading font. */
function GameStyleSection() {
  const p = project.value!;
  const ui = p.settings.ui;
  const t = resolveUiTheme(ui);
  const backdrop = sceneBackdrop(scene.value ?? p.scenes[0]);
  const [view, setView] = useState<string>('menu');
  const ownScreens = p.screens.filter((x) => x.elements.length).slice(0, 8);
  const hexOf = (v: string | undefined, fallback: string) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
  const themeDefault = (k: string) => resolveUiTheme({ theme: t.id }).vars[`--mm-${k}`] ?? '';
  const radiusNow = typeof ui?.radius === 'number' ? ui.radius : Math.min(40, parseInt(themeDefault('radius'), 10) || 0);
  const overridden = !!(ui && (ui.primary || ui.accent || ui.text || ui.panel || typeof ui.radius === 'number' || ui.font));
  const fontKnown = !ui?.font || !!UI_FONTS[ui.font];
  const sample = view === 'menu' || view === 'hud' || !p.screens.some((x) => x.id === view);
  return (
    <>
      <Label>{tr('Game style')}</Label>
      <div class="mm-hint" style={{ marginTop: -4 }}>{tr('How this game\'s HUD, menus, buttons and bars look in Play and in exports.')}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        {UI_THEME_IDS.map((id) => {
          const on = id === t.id;
          const pr = UI_PRESETS[id];
          return (
            <button key={id} class={`mm-card${on ? ' is-accent' : ''}`} aria-pressed={on} aria-label={tr`${named(pr.name)} style`} onClick={() => setUi({ theme: id })}
              style={{ padding: 6, gap: 6, borderWidth: on ? 2 : 1, textAlign: 'left', cursor: 'pointer', color: 'inherit', font: 'inherit' }}>
              <ThemeSample ui={{ ...(ui ?? {}), theme: id }} kind="hud" backdrop={backdrop} frameW={300} frameH={210} />
              <div style={{ padding: '0 4px 2px' }}>
                <div style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: 13 }}>{named(pr.name)}{on ? ' ✓' : ''}</div>
                <div class="mm-small mm-muted" style={{ whiteSpace: 'normal', lineHeight: 1.3 }}>{named(pr.blurb)}</div>
              </div>
            </button>
          );
        })}
      </div>

      <div class="mm-card" style={{ gap: 10 }}>
        <div class="mm-chips" style={{ flexWrap: 'wrap' }}>
          <Chip on={view === 'menu'} outline={view !== 'menu'} onClick={() => setView('menu')}>{tr('Menu sample')}</Chip>
          <Chip on={view === 'hud'} outline={view !== 'hud'} onClick={() => setView('hud')}>{tr('HUD sample')}</Chip>
          {ownScreens.map((x) => <Chip key={x.id} on={view === x.id} outline={view !== x.id} onClick={() => setView(x.id)}>{x.name}</Chip>)}
        </div>
        {sample
          ? <div style={{ borderRadius: 12, border: '1px solid var(--line-2)', overflow: 'hidden' }}><ThemeSample ui={ui} kind={view === 'hud' ? 'hud' : 'menu'} backdrop={backdrop} frameW={PREVIEW_W} frameH={view === 'hud' ? 300 : 420} /></div>
          : <ProjectScreenSample screenId={view} backdrop={backdrop} />}

        {COLOUR_FIELDS.map((f) => {
          const cur = ui?.[f.key];
          return (
            <div key={f.key} class="mm-row" style={{ gap: 8 }}>
              <label class="mm-field-inline grow" style={{ gap: 10 }}>
                <span style={{ width: 'auto', minWidth: 64 }}>{f.label}</span>
                <input type="color" aria-label={tr`${f.label} colour`} value={hexOf(cur, hexOf(themeDefault(f.key), '#20242C'))} style={{ width: 44, height: 32, padding: 0, border: 0, background: 'transparent', flex: 'none', minHeight: 0 }}
                  onInput={(e) => { const v = (e.currentTarget as HTMLInputElement).value; setUi({ [f.key]: v }, f.key); }} />
                <span class="mm-muted" style={{ width: 'auto', fontSize: 11 }}>{cur ? cur.toUpperCase() : tr`theme · ${f.hint}`}</span>
              </label>
              {cur ? <Button size="xs" variant="ghost" onClick={() => setUi({ [f.key]: undefined })}>{tr('Theme')}</Button> : null}
            </div>
          );
        })}
        <div class="mm-row" style={{ gap: 8, alignItems: 'flex-end' }}>
          <div class="grow"><Range label={typeof ui?.radius === 'number' ? tr('Corner roundness') : tr('Corner roundness (theme)')} value={radiusNow} min={0} max={40} step={1} unit="px" onChange={(v) => setUi({ radius: v }, 'radius')} /></div>
          {typeof ui?.radius === 'number' ? <Button size="xs" variant="ghost" onClick={() => setUi({ radius: undefined })}>{tr('Theme')}</Button> : null}
        </div>
        <div class="mm-field">
          <label>{tr('Heading font')}</label>
          <select value={fontKnown ? (ui?.font ?? '') : '__custom'} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; if (v !== '__custom') setUi({ font: v || undefined }); }}>
            <option value="">{tr('The theme\'s own')}</option>
            {Object.entries(UI_FONTS).map(([k, f]) => <option key={k} value={k}>{named(f.label, 'font')}</option>)}
            {!fontKnown ? <option value="__custom">{ui?.font}</option> : null}
          </select>
          <input placeholder={tr('or a font name, e.g. Lobster (online only)')} value={fontKnown ? '' : ui?.font ?? ''} style={{ marginTop: 6 }}
            onChange={(e) => { const v = (e.currentTarget as HTMLInputElement).value.trim(); setUi({ font: v || undefined }); }} />
        </div>
        {overridden ? <Button size="sm" variant="ghost" onClick={() => setUi({ primary: undefined, accent: undefined, text: undefined, panel: undefined, radius: undefined, font: undefined })}>{tr`Back to ${named(t.preset.name)} as designed`}</Button> : null}
      </div>
      <div class="mm-hint">{tr('A button or text with its own colour (Screen editor) keeps it; the theme sets the shape, font and glow around it. A font name other than the built-in ones loads from Google Fonts when online and falls back to the theme\'s font offline.')}</div>
    </>
  );
}

const TONEMAP_OPTIONS: Array<{ value: PostTonemap | ''; label: string }> = [
  { value: '', label: tr('The look\'s') }, { value: 'aces', label: tr('ACES') }, { value: 'filmic', label: tr('Filmic') },
  { value: 'neutral', label: tr('Neutral') }, { value: 'agx', label: tr('AgX') }, { value: 'linear', label: tr('Linear') },
];

/** Post effects for one scene: bloom, vignette, colour grading. Off by default; phones pay for them. */
function PostSection() {
  const p = project.value!;
  const current = scene.value;
  const [sceneId, setSceneId] = useState<string>(current?.id ?? p.scenes[0]?.id ?? '');
  const s = p.scenes.find((x) => x.id === sceneId) ?? current ?? p.scenes[0];
  if (!s) return null;
  const post: PostSettings = { ...POST_DEFAULTS, ...(s.post ?? {}) };
  const set = (fn: (x: PostSettings) => void, label = '') => update((d) => {
    const sc = d.scenes.find((x) => x.id === s.id); if (!sc) return;
    const next = { ...POST_DEFAULTS, ...(sc.post ?? {}) };
    fn(next);
    sc.post = next;
  }, label ? `post-${s.id}-${label}` : '');
  const presetOn = (id: keyof typeof POST_PRESETS) => post.enabled && Object.entries(POST_PRESETS[id].settings).every(([k, v]) => (post as unknown as Record<string, unknown>)[k] === v);
  return (
    <>
      <Label>{tr('Post effects')}</Label>
      <div class="mm-card" style={{ gap: 10 }}>
        {p.scenes.length > 1 ? (
          <div class="mm-chips" style={{ flexWrap: 'wrap' }}>
            {p.scenes.map((x) => <Chip key={x.id} on={x.id === s.id} outline={x.id !== s.id} onClick={() => setSceneId(x.id)}>{x.name}{x.post?.enabled ? ' ✦' : ''}</Chip>)}
          </div>
        ) : null}
        <Toggle label={tr`Post effects in ${s.name}`} hint={tr('glow, vignette, colour')} checked={post.enabled} onChange={(v) => set((x) => { x.enabled = v; })} />
        {post.enabled ? (
          <>
            <div class="mm-chips" style={{ flexWrap: 'wrap' }}>
              {(Object.keys(POST_PRESETS) as Array<keyof typeof POST_PRESETS>).map((id) => (
                <Chip key={id} on={presetOn(id)} outline={!presetOn(id)} onClick={() => set((x) => { const t = x.tonemap; Object.assign(x, POST_PRESETS[id].settings); if (!POST_PRESETS[id].settings.tonemap) x.tonemap = t; })}>{named(POST_PRESETS[id].name)}</Chip>
              ))}
            </div>
            <Range label={tr('Bloom')} value={post.bloom} min={0} max={1.5} step={0.05} onChange={(v) => set((x) => { x.bloom = v; }, 'bloom')} />
            <Range label={tr('Glow above brightness')} value={post.bloomThreshold} min={0} max={2} step={0.05} onChange={(v) => set((x) => { x.bloomThreshold = v; }, 'thr')} />
            <Range label={tr('Vignette')} value={post.vignette} min={0} max={1} step={0.05} onChange={(v) => set((x) => { x.vignette = v; }, 'vig')} />
            <Range label={tr('Saturation')} value={post.saturation} min={0} max={2} step={0.05} unit="x" onChange={(v) => set((x) => { x.saturation = v; }, 'sat')} />
            <Range label={tr('Contrast')} value={post.contrast} min={0.5} max={1.6} step={0.05} unit="x" onChange={(v) => set((x) => { x.contrast = v; }, 'con')} />
            <Range label={tr('Brightness')} value={post.brightness} min={0.5} max={1.6} step={0.05} unit="x" onChange={(v) => set((x) => { x.brightness = v; }, 'bri')} />
            <Range label={tr('Colour fringes')} value={post.fringing} min={0} max={1} step={0.05} onChange={(v) => set((x) => { x.fringing = v; }, 'fri')} />
            <Range label={tr('Sharpen')} value={post.sharpen} min={0} max={1} step={0.05} onChange={(v) => set((x) => { x.sharpen = v; }, 'sha')} />
            <div class="mm-field">
              <label>{tr('Tone mapping')}</label>
              <select value={post.tonemap ?? ''} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value as PostTonemap | ''; set((x) => { if (v) x.tonemap = v; else delete x.tonemap; }); }}>
                {TONEMAP_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
          </>
        ) : null}
      </div>
      <div class="mm-hint">{tr('Shows in Play and in exports. Bloom glows from bright and emissive colours. Slow phones keep only the colour and vignette.')}</div>
    </>
  );
}

function SyncSection() {
  const p = project.value!;
  const [folder, setFolder] = useState<FolderHandle | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const folders = canUseFolders();

  useEffect(() => {
    let alive = true;
    if (folders) void recallFolder(p.id).then((h) => { if (alive) setFolder(h); });
    return () => { alive = false; };
  }, [p.id, folders]);

  const run = async (label: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { showToast(`${label}: ${(e as Error).message}`, true); } finally { setBusy(false); }
  };

  const chooseAndPush = () => run(tr('Save to folder'), async () => {
    const h = await pickFolder();
    if (!h) return;
    await saveNow();
    const r = await pushToFolder(h, project.value ?? p);
    await rememberFolder(p.id, h);
    setFolder(h);
    showToast(tr`${r.files} files written to ${r.folder}`);
  });

  const push = () => run(tr('Push to folder'), async () => {
    if (!folder) return;
    await saveNow();
    const r = await pushToFolder(folder, project.value ?? p);
    showToast(tr`${r.files} files written to ${r.folder}`);
  });

  const pull = () => run(tr('Pull from folder'), async () => {
    if (!folder) return;
    if (!confirm(tr`Replace the open game with the files in "${folder.name}"? Your edits since the last push are lost unless they are in the folder.`)) return;
    const r = await pullFromFolder(folder, project.value ?? p);
    openProject(r.project);
    await saveProject(r.project);
    showToast(tr`Pulled: ${tn(r.scriptsChanged.length, '{n} script changed', '{n} scripts changed')}, ${tn(r.assetsLoaded, '{n} file loaded', '{n} files loaded')}.`);
  });

  const forget = () => run(tr('Folder'), async () => { await forgetFolder(p.id); setFolder(null); });

  const downloadZip = () => run(tr('Download as zip'), async () => {
    await saveNow();
    const z = await buildSyncZip(project.value ?? p);
    downloadBlob(z.filename, bytesToBlob(z.bytes, 'application/zip'));
    showToast(tr`${z.filename} downloaded`);
  });

  const importZip = (file: File) => run(tr('Import zip'), async () => {
    const r = await readSyncZip(new Uint8Array(await file.arrayBuffer()));
    const same = r.project.id === p.id;
    if (!confirm(same ? tr`Replace the open game with "${file.name}"?` : tr`Open "${r.project.name}" from ${file.name}? It becomes a game on this device.`)) return;
    openProject(r.project);
    await saveProject(r.project);
    showToast(tr`Imported: ${tn(r.scriptsChanged.length, '{n} script changed', '{n} scripts changed')}, ${tn(r.assetsLoaded, '{n} file loaded', '{n} files loaded')}.`);
  });

  return (
    <>
      <Label>{tr('Project sync')}</Label>
      {folders ? (
        folder ? (
          <div class="mm-card" style={{ gap: 8 }}>
            <div class="mm-row"><span style={{ color: 'var(--primary)', display: 'inline-flex' }}><Icon.folder size={18} /></span><span class="grow"><b>{folder.name}</b><span class="mm-muted"> {tr('· folder on this computer')}</span></span><button class="mm-small mm-muted" onClick={() => void forget()}>{tr('Change')}</button></div>
            <div class="mm-grid-2">
              <Button variant="primary" icon="export" disabled={busy} onClick={() => void push()}>{tr('Push to folder')}</Button>
              <Button variant="ghost" icon="import" disabled={busy} onClick={() => void pull()}>{tr('Pull from folder')}</Button>
            </div>
          </div>
        ) : (
          <Button variant="ghost" block icon="folder" disabled={busy} onClick={() => void chooseAndPush()}>{tr('Save to a folder on this computer')}</Button>
        )
      ) : (
        <div class="mm-grid-2">
          <Button variant="ghost" icon="export" disabled={busy} onClick={() => void downloadZip()}>{tr('Download as zip')}</Button>
          <Button variant="ghost" icon="import" disabled={busy} onClick={() => fileInput.current?.click()}>{tr('Import zip')}</Button>
          <input ref={fileInput} type="file" accept=".zip,application/zip" style={{ display: 'none' }} onChange={(e) => { const f = (e.currentTarget as HTMLInputElement).files?.[0]; (e.currentTarget as HTMLInputElement).value = ''; if (f) importZip(f); }} />
        </div>
      )}
      <div class="mm-hint">{tr('The folder is plain files: open it in VS Code, put it in Git. Pull brings your edits back.')}</div>
      {!folders ? <div class="mm-hint">{tr('This browser cannot open folders, so the same files travel as a zip. Chrome or Edge on a computer can write straight to a folder.')}</div> : null}
    </>
  );
}
