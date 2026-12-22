/**
 * Screen editor: one HUD, overlay or loading screen; its elements, and a live preview rendered by
 * the runtime's own overlay layer. Route #/screen/<id>.
 */
import { t, tn } from '@sap/shared/i18n';
import { named } from '@/i18n/say';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Project, Screen, ScreenElement, ShowWhen } from '@sap/mminer/core/schema';
import { project, scene as currentScene, update, showToast } from '../store';
import { go } from '../router';
import { Button, Chip, Empty, IconButton, Label, NumberField, Segmented, Toggle, TopBar } from '../components/ui';
import { Icon } from '../components/icons';
import { ELEMENT_NAMES, SCREEN_KIND_NAMES, SHOW_OPS, deleteScreenFrom, elementSummary, newElement, renameScreenIn, scenesShowing } from '../flow/helpers';
import { parseTypedValue } from '../logic/catalog';
import { PREVIEW_H, PREVIEW_W, mountPreview, sceneBackdrop } from '../flow/preview';
import { ActionEditor } from '../flow/ActionEditor';
import { resolveUiTheme } from '@sap/mminer/runtime/ui-themes';

const BACKGROUNDS: Array<{ label: string; value: string }> = [
  { label: t('Dim'), value: 'rgba(20,22,27,0.7)' },
  { label: t('Dark'), value: 'rgba(0,0,0,0.85)' },
  { label: t('Clear'), value: 'rgba(0,0,0,0)' },
];

export function ScreenEditor({ screenId }: { screenId?: string }) {
  const p = project.value;
  const sc = p?.screens.find((s) => s.id === screenId);
  const [adding, setAdding] = useState(false);
  if (!p) return null;
  if (!sc) {
    return (
      <>
        <TopBar title={t('Screen')} left={<IconButton icon="back" label={t('Back to the flow')} onClick={() => go('flow')} />} />
        <div class="mm-body"><Empty>{t('This screen is not in the project any more.')}<Button variant="ghost" size="sm" onClick={() => go('flow')}>{t('Back to the flow')}</Button></Empty></div>
      </>
    );
  }

  const edit = (fn: (s: Screen) => void, label = '') => update((d) => { const x = d.screens.find((y) => y.id === sc.id); if (x) fn(x); }, label);
  const shownIn = scenesShowing(p, sc);
  const subtitle = `${SCREEN_KIND_NAMES[sc.kind]} · ${tn(sc.elements.length, '{n} element', '{n} elements')}${sc.kind === 'hud' ? ` · ${shownIn.length ? t`over ${shownIn.map((s) => s.name).join(', ')}` : t('over no scene yet')}` : ''}`;
  const remove = () => {
    if (!confirm(t`Delete the screen ${sc.name}?`)) return;
    update((d) => { deleteScreenFrom(d, sc.id); });
    showToast(t`${sc.name} deleted`);
    go('flow');
  };
  const addElement = (type: ScreenElement['type']) => {
    const e = newElement(type, p, sc.kind);
    edit((s) => { s.elements.push(e); });
    setAdding(false);
  };

  return (
    <>
      <div class="mm-topbar">
        <IconButton icon="back" label={t('Back to the flow')} onClick={() => go('flow')} />
        <div class="mm-title">
          <input aria-label={t('Screen name')} value={sc.name} style={{ background: 'transparent', border: 0, padding: 0, minHeight: 0, height: 22, fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: 15, width: '100%' }}
            onChange={(e) => { const v = (e.currentTarget as HTMLInputElement).value.trim(); if (v && v !== sc.name) update((d) => renameScreenIn(d, sc.id, v)); }} />
          <span>{subtitle}</span>
        </div>
        <IconButton icon="trash" label={t('Delete screen')} onClick={remove} />
      </div>
      <div class="mm-body">
        <ScreenPreview p={p} sc={sc} />

        <Label>{t('Kind')}</Label>
        <Segmented<Screen['kind']> value={sc.kind} onChange={(k) => edit((s) => { s.kind = k; if (k !== 'hud') { s.background = s.background ?? 'rgba(20,22,27,0.7)'; if (k === 'overlay') s.pausesGame = s.pausesGame ?? true; } })}
          options={[{ value: 'hud', label: t('HUD') }, { value: 'overlay', label: t('Overlay') }, { value: 'loading', label: t('Loading') }]} />
        <div class="mm-hint">{sc.kind === 'hud' ? t('Shown over a scene while it plays. Pick the scenes below.') : sc.kind === 'overlay' ? t('Shown on top of everything by a rule or a button (Show screen).') : t('Shown while a scene loads.')}</div>

        {sc.kind === 'hud' ? (
          <>
            <Label>{t('Shown over')}</Label>
            <div class="mm-chips" style={{ flexWrap: 'wrap' }}>
              {p.scenes.map((s) => { const on = s.hud.includes(sc.id); return <Chip key={s.id} on={on} outline={!on} onClick={() => update((d) => { const x = d.scenes.find((y) => y.id === s.id); if (!x) return; x.hud = on ? x.hud.filter((h) => h !== sc.id) : [...x.hud, sc.id]; })}>{s.name}</Chip>; })}
            </div>
          </>
        ) : null}

        {sc.kind === 'overlay' ? <Toggle label={t('Pauses the game')} hint={t('the scene freezes while it shows')} checked={!!sc.pausesGame} onChange={(v) => edit((s) => { s.pausesGame = v; })} /> : null}
        {sc.kind !== 'hud' ? (
          <>
            <Label>{t('Background')}</Label>
            <div class="mm-row">
              <input class="grow" value={sc.background ?? ''} placeholder="rgba(20,22,27,0.7)" onChange={(e) => edit((s) => { s.background = (e.currentTarget as HTMLInputElement).value.trim() || undefined; })} />
              <span style={{ width: 40, height: 40, borderRadius: 10, border: '1px solid var(--line-2)', background: `linear-gradient(135deg, #8CC1EC, #2E9B62)`, position: 'relative', overflow: 'hidden', flex: 'none' }} aria-hidden="true"><span style={{ position: 'absolute', inset: 0, background: sc.background ?? 'rgba(20,22,27,0.7)' }} /></span>
            </div>
            <div class="mm-chips">{BACKGROUNDS.map((b) => <Chip key={b.value} on={sc.background === b.value} outline={sc.background !== b.value} onClick={() => edit((s) => { s.background = b.value; })}>{b.label}</Chip>)}</div>
          </>
        ) : null}

        <div class="mm-row" style={{ marginTop: 4 }}>
          <Label>{t('Elements')}</Label>
          <span class="grow" />
          <Button size="sm" variant={adding ? 'accent' : 'primary'} icon="plus" onClick={() => setAdding(!adding)}>{t('Element')}</Button>
        </div>
        {adding ? (
          <div class="mm-card mm-fade-in" style={{ gap: 4 }}>
            {([
              ['text', t('Words, with {variables} inside.')],
              ['button', t('Tap to go somewhere or change something.')],
              ['bar', t('A bar that fills with a variable: health, time.')],
              ['image', t('A picture from your assets.')],
              ['spacer', t('A small gap between elements.')],
            ] as Array<[ScreenElement['type'], string]>).map(([type, about]) => (
              <button key={type} class="mm-list-row" onClick={() => addElement(type)}>
                <div class="name"><div style={{ fontWeight: 600 }}>{ELEMENT_NAMES[type]}</div><div class="mm-small mm-muted" style={{ whiteSpace: 'normal' }}>{about}</div></div>
                <Icon.plus size={16} />
              </button>
            ))}
          </div>
        ) : null}
        {sc.elements.length === 0 && !adding ? <Empty>{t('Nothing on this screen yet. Add a text, a button, a bar or an image.')}</Empty> : null}
        {sc.elements.map((el, i) => <ElementCard key={el.id} p={p} sc={sc} el={el} index={i} count={sc.elements.length} />)}
        <div style={{ height: 8 }} />
      </div>
    </>
  );
}

// ---------- live preview ----------

function ScreenPreview({ p, sc }: { p: Project; sc: Screen }) {
  const outer = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const behind = sc.kind === 'hud' ? (scenesShowing(p, sc)[0] ?? currentScene.value) : currentScene.value;
  const key = `${JSON.stringify(sc)}|${JSON.stringify(p.variables)}|${p.assets.length}|${JSON.stringify(p.settings.ui ?? null)}`;

  useEffect(() => {
    const el = outer.current;
    if (!el) return;
    const fit = () => setScale(Math.min(1, el.clientWidth / PREVIEW_W));
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  useEffect(() => {
    const host = mount.current;
    if (!host) return;
    const live = project.value;
    if (!live) return;
    return mountPreview(host, live, sc);
    // Re-mounts whenever the screen or the variables change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <div>
      <div ref={outer} style={{ width: '100%', height: Math.round(PREVIEW_H * scale), position: 'relative', overflow: 'hidden', borderRadius: 12, border: '1px solid var(--line-2)' }}>
        <div style={{ width: PREVIEW_W, height: PREVIEW_H, position: 'absolute', left: 0, top: 0, transform: `scale(${scale})`, transformOrigin: '0 0', overflow: 'hidden', background: sceneBackdrop(behind) }}>
          <div ref={mount} style={{ position: 'absolute', inset: 0 }} />
        </div>
      </div>
      <div class="mm-hint" style={{ marginTop: 4 }}>{t`Preview over ${behind ? behind.name : t('the scene')} · variables show their starting values · buttons work in the play test ·`}{' '}<button class="mm-small" style={{ color: 'var(--primary)', padding: 0, background: 'none', border: 0, cursor: 'pointer' }} onClick={() => go('settings')}>{t`${named(resolveUiTheme(p.settings.ui).preset.name)} style`}</button> {t('(Settings › Game style).')}</div>
    </div>
  );
}

// ---------- one element ----------

const SIZES: Array<{ value: NonNullable<ScreenElement['size']>; label: string }> = [{ value: 'small', label: t('Small') }, { value: 'normal', label: t('Normal') }, { value: 'big', label: t('Big') }, { value: 'huge', label: t('Huge') }];
const ANCHORS: Array<{ value: ScreenElement['anchor']; label: string }> = [{ value: 'top', label: t('Top') }, { value: 'center', label: t('Centre') }, { value: 'bottom', label: t('Bottom') }];
const ALIGNS: Array<{ value: NonNullable<ScreenElement['align']>; label: string }> = [{ value: 'left', label: t('Left') }, { value: 'center', label: t('Centre') }, { value: 'right', label: t('Right') }];

function ElementCard({ p, sc, el, index, count }: { p: Project; sc: Screen; el: ScreenElement; index: number; count: number }) {
  const [open, setOpen] = useState(true);
  const textRef = useRef<HTMLInputElement>(null);
  const edit = (fn: (e: ScreenElement) => void, label = '') => update((d) => { const s = d.screens.find((x) => x.id === sc.id); const e = s?.elements.find((x) => x.id === el.id); if (e) fn(e); }, label);
  const move = (dir: -1 | 1) => update((d) => { const s = d.screens.find((x) => x.id === sc.id); if (!s) return; const i = s.elements.findIndex((x) => x.id === el.id); const j = i + dir; if (i < 0 || j < 0 || j >= s.elements.length) return; const [e] = s.elements.splice(i, 1); s.elements.splice(j, 0, e); });
  const remove = () => update((d) => { const s = d.screens.find((x) => x.id === sc.id); if (s) s.elements = s.elements.filter((x) => x.id !== el.id); });
  const insertVar = (name: string) => {
    const inp = textRef.current;
    const cur = el.text ?? '';
    const start = inp?.selectionStart ?? cur.length;
    const end = inp?.selectionEnd ?? cur.length;
    const token = `{${name}}`;
    const next = cur.slice(0, start) + token + cur.slice(end);
    edit((e) => { e.text = next; });
    requestAnimationFrame(() => { if (inp) { inp.focus(); inp.setSelectionRange(start + token.length, start + token.length); } });
  };
  const images = p.assets.filter((a) => a.kind === 'image');
  const numbers = p.variables.filter((v) => v.type === 'number');

  const textField = (placeholder: string) => (
    <>
      <input ref={textRef} value={el.text ?? ''} placeholder={placeholder} onInput={(e) => { const v = (e.currentTarget as HTMLInputElement).value; edit((x) => { x.text = v; }, `el-text-${el.id}`); }} />
      {el.type === 'text' || el.type === 'button' ? (
        p.variables.length ? (
          <div class="mm-chips">{p.variables.map((v) => <Chip key={v.name} outline onClick={() => insertVar(v.name)}>{`{${v.name}}`}</Chip>)}</div>
        ) : <div class="mm-hint">{t('Add variables in Logic to show them here as {score}.')}</div>
      ) : null}
    </>
  );
  const colourField = (
    <div class="mm-row" style={{ gap: 6 }}>
      <label class="mm-field-inline grow" style={{ gap: 10 }}>
        <span style={{ width: 'auto', minWidth: 60 }}>{t('Colour')}</span>
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(el.color ?? '') ? el.color : '#F2F3F5'} style={{ width: 44, height: 32, padding: 0, border: 0, background: 'transparent', flex: 'none', minHeight: 0 }} onInput={(e) => { const v = (e.currentTarget as HTMLInputElement).value; edit((x) => { x.color = v; }, `el-color-${el.id}`); }} />
        <span class="mm-mono mm-muted" style={{ flex: 1, textAlign: 'right' }}>{el.color ?? t('default')}</span>
      </label>
      {el.color ? <Button size="sm" variant="ghost" onClick={() => edit((x) => { delete x.color; })}>{t('Default')}</Button> : null}
    </div>
  );
  const anchorField = <><Label>{t('Where')}</Label><Segmented value={el.anchor} onChange={(v) => edit((x) => { x.anchor = v; })} options={ANCHORS} /></>;
  const alignField = <Segmented value={el.align ?? 'center'} onChange={(v) => edit((x) => { x.align = v; })} options={ALIGNS} />;

  return (
    <div class="mm-card" style={{ gap: 8 }}>
      <div class="mm-row" style={{ gap: 4 }}>
        <button class="grow" style={{ textAlign: 'left', minWidth: 0 }} onClick={() => setOpen(!open)}>
          <div style={{ fontWeight: 600 }}>{ELEMENT_NAMES[el.type]}</div>
          <div class="mm-small mm-muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{elementSummary(el)} · {(ANCHORS.find((a) => a.value === el.anchor)?.label ?? el.anchor).toLowerCase()}</div>
        </button>
        <button class="mm-icon-btn" style={{ width: 36, height: 36, opacity: index === 0 ? 0.3 : 1 }} disabled={index === 0} aria-label={t('Move up')} title={t('Move up')} onClick={() => move(-1)}><span style={{ display: 'inline-flex', transform: 'rotate(-90deg)' }}><Icon.chevron size={16} /></span></button>
        <button class="mm-icon-btn" style={{ width: 36, height: 36, opacity: index === count - 1 ? 0.3 : 1 }} disabled={index === count - 1} aria-label={t('Move down')} title={t('Move down')} onClick={() => move(1)}><span style={{ display: 'inline-flex', transform: 'rotate(90deg)' }}><Icon.chevron size={16} /></span></button>
        <IconButton icon="trash" label={t('Remove element')} size={16} onClick={() => { if (el.type !== 'spacer' && !confirm(t`Remove this ${ELEMENT_NAMES[el.type].toLowerCase()}?`)) return; remove(); }} />
      </div>
      {open ? (
        <div class="mm-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {el.type === 'text' ? (
            <>
              <Label>{t('Text')}</Label>
              {textField('Score {score}')}
              <Label>{t('Size')}</Label>
              <Segmented value={el.size ?? 'normal'} onChange={(v) => edit((x) => { x.size = v; })} options={SIZES} />
              {colourField}
              {anchorField}
              {alignField}
            </>
          ) : null}
          {el.type === 'button' ? (
            <>
              <Label>{t('Button text')}</Label>
              {textField(t('Play'))}
              <Label>{t('Style')}</Label>
              <Segmented value={el.style ?? 'primary'} onChange={(v) => edit((x) => { x.style = v; })} options={[{ value: 'primary', label: t('Primary (amber)') }, { value: 'ghost', label: t('Ghost (outline)') }]} />
              {colourField}
              {anchorField}
              {alignField}
              <Toggle label={t('Fire on press')} hint={t('runs the moment the finger touches, not when it lifts: for timing games')} checked={!!el.fireOnPress} onChange={(v) => edit((x) => { if (v) x.fireOnPress = true; else delete x.fireOnPress; })} />
              <ActionEditor actions={el.actions ?? []} onChange={(next) => edit((x) => { x.actions = next; })} />
            </>
          ) : null}
          {el.type === 'bar' ? (
            <>
              <Label>{t('Shows the variable')}</Label>
              <select value={el.bind ?? ''} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; edit((x) => { x.bind = v || undefined; }); }}>
                {numbers.length === 0 ? <option value="">{t('No number variables yet')}</option> : <option value="">{t('Pick a variable')}</option>}
                {numbers.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
              </select>
              <Label>{t('Full at')}</Label>
              <select value={el.maxVar ?? ''} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; edit((x) => { if (v) x.maxVar = v; else delete x.maxVar; }); }}>
                <option value="">{t('A fixed number')}</option>
                {numbers.filter((v) => v.name !== el.bind).map((v) => <option key={v.name} value={v.name}>{t`The variable ${v.name}`}</option>)}
                {el.maxVar && !numbers.some((v) => v.name === el.maxVar) ? <option value={el.maxVar}>{t`${el.maxVar} (missing)`}</option> : null}
              </select>
              {!el.maxVar ? <NumberField label={t('Max')} value={el.max ?? 100} step={1} min={1} onChange={(v) => edit((x) => { x.max = v; })} /> : null}
              <Label>{t('Empty at')}</Label>
              <select value={el.minVar ?? ''} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; edit((x) => { if (v) x.minVar = v; else delete x.minVar; }); }}>
                <option value="">{t('A fixed number')}</option>
                {numbers.filter((v) => v.name !== el.bind).map((v) => <option key={v.name} value={v.name}>{t`The variable ${v.name}`}</option>)}
                {el.minVar && !numbers.some((v) => v.name === el.minVar) ? <option value={el.minVar}>{t`${el.minVar} (missing)`}</option> : null}
              </select>
              {!el.minVar ? <NumberField label={t('Min')} value={el.min ?? 0} step={1} onChange={(v) => edit((x) => { if (v) x.min = v; else delete x.min; })} /> : null}
              <div class="mm-hint">{t('The bar is empty at the min and full at the max. A variable keeps it in step, e.g. full at maxHealth.')}</div>
              {colourField}
              {anchorField}
            </>
          ) : null}
          {el.type === 'image' ? (
            <>
              <Label>{t('Image')}</Label>
              {images.length ? (
                <select value={el.image ?? ''} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; edit((x) => { x.image = v || undefined; }); }}>
                  <option value="">{t('Pick an image')}</option>
                  {images.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              ) : <div class="mm-hint">{t('No images yet. Import one in Assets › Import, then pick it here.')}</div>}
              {anchorField}
            </>
          ) : null}
          {el.type === 'spacer' ? anchorField : null}
          <ShowWhenField p={p} value={el.showWhen} onChange={(w) => edit((x) => { if (w) x.showWhen = w; else delete x.showWhen; })} />
        </div>
      ) : null}
    </div>
  );
}

// ---------- show when ----------

/** "Show only when" a variable compares with a value or another variable. Off = always shown. */
function ShowWhenField({ p, value, onChange }: { p: Project; value: ShowWhen | undefined; onChange: (w: ShowWhen | undefined) => void }) {
  const on = !!value;
  const small = { minHeight: 36, padding: '4px 8px' } as const;
  const vars = p.variables;
  const first = vars[0];
  const target = value ? vars.find((v) => v.name === value.name) : undefined;
  const withVar = !!value?.other;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <Toggle label={t('Show only when…')} hint={on ? t('hidden while this is not true') : t('always shown')} checked={on}
        onChange={(v) => onChange(v ? { name: first?.name ?? '', op: first?.type === 'boolean' ? 'eq' : 'gte', value: first?.type === 'boolean' ? true : first?.type === 'number' ? 1 : '' } : undefined)} />
      {value ? (
        <>
          {vars.length === 0 ? <div class="mm-hint">{t('Add a variable in Logic › Variables first.')}</div> : null}
          <div class="mm-row" style={{ gap: 6 }}>
            <select class="grow" style={small} aria-label={t('Variable')} value={value.name} onChange={(e) => { const n = (e.currentTarget as HTMLSelectElement).value; const nv = vars.find((v) => v.name === n); onChange({ ...value, name: n, ...(value.other ? {} : { value: nv?.value ?? value.value }) }); }}>
              {!vars.some((v) => v.name === value.name) ? <option value={value.name}>{value.name || t('Pick a variable')}</option> : null}
              {vars.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
            </select>
            <select style={{ ...small, width: 110, flex: 'none' }} aria-label={t('Compare')} value={value.op} onChange={(e) => onChange({ ...value, op: (e.currentTarget as HTMLSelectElement).value as ShowWhen['op'] })}>
              {SHOW_OPS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div class="mm-row" style={{ gap: 6 }}>
            <div style={{ width: 150, flex: 'none' }}>
              <Segmented value={withVar ? 'var' : 'value'} onChange={(k) => onChange(k === 'var' ? { name: value.name, op: value.op, other: vars.find((v) => v.name !== value.name)?.name ?? value.name } : { name: value.name, op: value.op, value: target?.value ?? 0 })}
                options={[{ value: 'value', label: t('Value') }, { value: 'var', label: t('Variable') }]} />
            </div>
            {withVar ? (
              <select class="grow" style={small} aria-label={t('Other variable')} value={value.other} onChange={(e) => onChange({ ...value, other: (e.currentTarget as HTMLSelectElement).value })}>
                {vars.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
              </select>
            ) : target?.type === 'boolean' ? (
              <select class="grow" style={small} aria-label={t('Value')} value={String(value.value === true || value.value === 'true')} onChange={(e) => onChange({ ...value, value: (e.currentTarget as HTMLSelectElement).value === 'true' })}>
                <option value="true">{t('yes (true)')}</option><option value="false">{t('no (false)')}</option>
              </select>
            ) : (
              <input class="grow" style={small} aria-label={t('Value')} value={value.value === undefined ? '' : String(value.value)} placeholder={target?.type === 'number' ? '0' : t('text')}
                onChange={(e) => onChange({ ...value, value: parseTypedValue((e.currentTarget as HTMLInputElement).value, target?.type) })} />
            )}
          </div>
          <div class="mm-hint">{t('Checked all the time while playing, e.g. show "New best!" when progress is over best. The preview fades it when it would be hidden.')}</div>
        </>
      ) : null}
    </div>
  );
}
