/**
 * Parameter fields for conditions and actions: object / variable / scene pickers, numbers, typed
 * values. Each field edits one key of a params record through `set` (undefined removes the key).
 */
import { t as tr } from '@sap/shared/i18n';
import { named, said } from '@/i18n/say';
import { useId, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { ObjectKind, Scene, SceneObject, Screen, Variable } from '@sap/mminer/core/schema';
import { LOOK_NAMES } from '@sap/mminer/core/defaults';
import { ClipPicker } from './ClipPicker';
import { SongPicker } from './SongPicker';
import { Button, Toggle } from '../components/ui';
import { COMPARE_OPS, LOOK_IDS, SOUND_PRESETS, exprProblem, interestingObjects, parseTypedValue, type FieldDef, type ParamValue, type Params } from './catalog';

export interface FieldContext {
  objects: SceneObject[];
  variables: Variable[];
  scenes: Scene[];
  screens: Screen[];
  /** Event objects the rule's trigger provides ($tapped, $a, $b). */
  eventRefs: Array<{ value: string; label: string }>;
  /** Timer names already used in the scene. */
  timers: string[];
}

export type SetParam = (key: string, value: ParamValue | undefined) => void;

interface Option { value: string; label: string; aliases?: string[] }
interface OptionGroup { label?: string; options: Option[] }

const KIND_GROUPS: Array<{ label: string; kinds: ObjectKind[] }> = [
  { label: tr('Characters'), kinds: ['character'] },
  { label: tr('Things'), kinds: ['model', 'primitive', 'sprite', 'text'] },
  { label: tr('Markers'), kinds: ['marker'] },
  { label: tr('Sounds & effects'), kinds: ['sound', 'effect'] },
  { label: tr('Screens'), kinds: ['screen'] },
  { label: tr('Cameras, lights, groups'), kinds: ['camera', 'light', 'group'] },
];

function objectGroups(ctx: FieldContext, field: FieldDef): OptionGroup[] {
  const groups: OptionGroup[] = [];
  const top: Option[] = [];
  if (field.any) top.push({ value: field.any.value, label: tr(field.any.label), aliases: field.any.value === '*' ? ['anywhere', 'anything', ''] : ['*', ''] });
  if (field.optional && !field.any) top.push({ value: '', label: tr('Nothing picked') });
  if (field.event) for (const e of ctx.eventRefs) top.push(e);
  if (top.length) groups.push({ options: top });
  const pool = field.kinds ? ctx.objects.filter((o) => field.kinds!.includes(o.kind)) : ctx.objects;
  const order = field.point ? [KIND_GROUPS[2], ...KIND_GROUPS.filter((g) => g !== KIND_GROUPS[2])] : KIND_GROUPS;
  for (const g of order) {
    const items = pool.filter((o) => g.kinds.includes(o.kind));
    if (items.length) groups.push({ label: g.label, options: items.map((o) => ({ value: o.id, label: o.name, aliases: [o.name, o.name.toLowerCase(), o.name.replace(/\s+/g, '').toLowerCase()] })) });
  }
  if (field.tag) {
    const tags = new Set<string>();
    for (const o of ctx.objects) for (const t of o.tags) tags.add(t);
    if (tags.size) groups.push({ label: tr('Tags'), options: [...tags].sort().map((t) => ({ value: `tag:${t}`, label: tr`Anything tagged ${t}` })) });
  }
  return groups;
}

/** A select over grouped options that also accepts a typed value. */
function Picker({ value, groups, onChange, typed = tr('Type a name…'), empty }: { value: string; groups: OptionGroup[]; onChange: (v: string) => void; typed?: string | null; empty?: string }) {
  const all = groups.flatMap((g) => g.options);
  const match = all.find((o) => o.value === value) ?? all.find((o) => o.aliases?.includes(value));
  const [custom, setCustom] = useState(false);
  const unknown = !match && value !== '';
  if (custom) {
    return (
      <div class="mm-row" style={{ gap: 6 }}>
        <input class="grow" value={value} placeholder={typed ?? ''} autoFocus onInput={(e) => onChange((e.currentTarget as HTMLInputElement).value)} />
        <Button variant="ghost" size="sm" onClick={() => setCustom(false)}>{tr('List')}</Button>
      </div>
    );
  }
  if (all.length === 0 && empty) return <div class="mm-row" style={{ gap: 6 }}><input class="grow" value={value} placeholder={empty} onInput={(e) => onChange((e.currentTarget as HTMLInputElement).value)} /></div>;
  return (
    <select value={match ? match.value : unknown ? value : ''} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; if (v === '__typed') { setCustom(true); return; } onChange(v); }}>
      {!match && !unknown ? <option value="">{tr('Choose…')}</option> : null}
      {unknown ? <option value={value}>{tr`${value} (typed)`}</option> : null}
      {groups.map((g, i) => g.label
        ? <optgroup key={i} label={g.label}>{g.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>
        : g.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>))}
      {typed ? <option value="__typed">{typed}</option> : null}
    </select>
  );
}

function Field({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: ComponentChildren }) {
  return (
    <div class="mm-field" style={wide ? { gridColumn: '1 / -1' } : undefined}>
      <label>{tr(label)}</label>
      {children}
      {hint ? <div class="mm-hint">{tr(hint)}</div> : null}
    </div>
  );
}

function NumberInput({ value, onChange, field }: { value: ParamValue | undefined; onChange: (v: number) => void; field: FieldDef }) {
  const n = typeof value === 'number' ? value : Number(value ?? field.default ?? 0);
  return (
    <div class="mm-row" style={{ gap: 6 }}>
      <input class="grow" type="number" inputMode="decimal" step={field.step ?? 0.1} min={field.min} max={field.max} value={Number.isFinite(n) ? n : 0}
        onChange={(e) => { const v = parseFloat((e.currentTarget as HTMLInputElement).value); if (Number.isFinite(v)) onChange(v); }} />
      {field.unit ? <span class="mm-small mm-muted" style={{ flex: 'none' }}>{field.unit}</span> : null}
    </div>
  );
}

function ValueInput({ params, field, set, ctx }: { params: Params; field: FieldDef; set: SetParam; ctx: FieldContext }) {
  const variable = ctx.variables.find((v) => v.name === params.name);
  const raw = params[field.key];
  const type = variable?.type;
  if (type === 'boolean') {
    return <select value={raw === true || raw === 'true' ? 'true' : 'false'} onChange={(e) => set(field.key, (e.currentTarget as HTMLSelectElement).value === 'true')}><option value="true">{tr('yes (true)')}</option><option value="false">{tr('no (false)')}</option></select>;
  }
  if (type === 'number' || (type === undefined && typeof raw === 'number')) {
    return <input type="number" inputMode="decimal" step={1} value={typeof raw === 'number' ? raw : Number(raw ?? 0) || 0} onChange={(e) => { const v = parseFloat((e.currentTarget as HTMLInputElement).value); if (Number.isFinite(v)) set(field.key, v); }} />;
  }
  return <input value={raw === undefined ? '' : String(raw)} placeholder={tr('a number or some text')} onInput={(e) => set(field.key, parseTypedValue((e.currentTarget as HTMLInputElement).value, type))} />;
}

/** One field of a params record. */
export function ParamField({ field, params, set, ctx }: { field: FieldDef; params: Params; set: SetParam; ctx: FieldContext }) {
  const raw = params[field.key];
  const str = raw === undefined ? '' : String(raw);
  switch (field.kind) {
    case 'object':
      return <Field label={field.label} hint={field.hint} wide={field.wide}><Picker value={str} groups={objectGroups(ctx, field)} onChange={(v) => set(field.key, v)} typed={tr('Type a name or tag:…')} /></Field>;
    case 'variable':
      return (
        <Field label={field.label} hint={field.hint} wide={field.wide}>
          <Picker value={str} groups={[{ options: ctx.variables.map((v) => ({ value: v.name, label: `${v.name} · ${named(v.type, 'kind')}` })) }]} onChange={(v) => set(field.key, v)} typed={tr('Type a new name…')} empty={tr('Name a variable, e.g. score')} />
        </Field>
      );
    case 'value':
      return <Field label={field.label} hint={field.hint} wide={field.wide}><ValueInput params={params} field={field} set={set} ctx={ctx} /></Field>;
    case 'number':
      return <Field label={field.label} hint={field.hint} wide={field.wide}><NumberInput value={raw} field={field} onChange={(v) => set(field.key, v)} /></Field>;
    case 'text':
      return <Field label={field.label} hint={field.hint} wide={field.wide}><input value={str} placeholder={field.placeholder ? tr(field.placeholder) : undefined} onInput={(e) => { const v = (e.currentTarget as HTMLInputElement).value; set(field.key, field.optional && !v ? undefined : v); }} /></Field>;
    case 'key':
      return <Field label={field.label} hint={field.hint} wide={field.wide}><input value={str} placeholder={field.placeholder ? tr(field.placeholder) : undefined} onInput={(e) => set(field.key, (e.currentTarget as HTMLInputElement).value)} /></Field>;
    case 'timer':
      return <Field label={field.label} hint={field.hint} wide={field.wide}><TimerInput value={str} timers={ctx.timers} onChange={(v) => set(field.key, v)} /></Field>;
    case 'amount':
      return <Field label={field.label} hint={field.hint} wide={field.wide}><AmountInput value={str} variables={ctx.variables} onChange={(v) => set(field.key, v)} /></Field>;
    case 'expr': {
      const problem = said(exprProblem(str));
      return (
        <Field label={field.label} hint={problem || field.hint} wide={field.wide}>
          <input class="mm-mono" value={str} placeholder={field.placeholder ? tr(field.placeholder) : undefined} spellcheck={false} autoCapitalize="off" aria-invalid={problem ? 'true' : undefined} style={problem ? { borderColor: 'var(--warn)' } : undefined}
            onInput={(e) => set(field.key, (e.currentTarget as HTMLInputElement).value)} />
          {ctx.variables.length ? <div class="mm-chips">{ctx.variables.filter((v) => v.type !== 'string').map((v) => <button key={v.name} type="button" class="mm-chip is-outline" onClick={() => set(field.key, `${str}${str && !/[\s(+\-*/]$/.test(str) ? ' + ' : ''}${v.name}`)}>{v.name}</button>)}</div> : null}
        </Field>
      );
    }
    case 'select':
      return (
        <Field label={field.label} hint={field.hint} wide={field.wide}>
          <select value={str || String(field.default ?? '')} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; set(field.key, typeof field.default === 'number' ? Number(v) : v); }}>
            {(field.options ?? (field.key === 'op' ? COMPARE_OPS : [])).map((o) => <option key={o.value} value={o.value}>{tr(o.label)}</option>)}
          </select>
        </Field>
      );
    case 'boolean':
      return <div style={field.wide ? { gridColumn: '1 / -1' } : undefined}><Toggle label={tr(field.label)} checked={raw === true || raw === 'true'} onChange={(v) => set(field.key, v)} /></div>;
    case 'scene':
      return (
        <Field label={field.label} hint={field.hint} wide={field.wide}>
          <Picker value={str} groups={[{ options: ctx.scenes.map((s) => ({ value: s.name, label: s.name, aliases: [s.id] })) }]} onChange={(v) => set(field.key, v)} typed={null} />
        </Field>
      );
    case 'screen':
      return (
        <Field label={field.label} hint={ctx.screens.length === 0 ? tr('No screens yet. Make one in Flow, or type its future name.') : field.hint} wide={field.wide}>
          <Picker value={str} groups={[{ options: ctx.screens.map((s) => ({ value: s.name, label: `${s.name} · ${named(s.kind, 'kind')}`, aliases: [s.id] })) }]} onChange={(v) => set(field.key, v)} typed={tr('Type a screen name…')} empty={tr('Screen name')} />
        </Field>
      );
    case 'clip':
      return (
        <Field label={field.label} hint={field.hint} wide>
          <ClipPicker value={str || 'idle'} onChange={(v) => set(field.key, v)} />
        </Field>
      );
    case 'song':
      return (
        <Field label={field.label} hint={field.hint} wide>
          <SongPicker value={str} onChange={(v) => set(field.key, v)} />
        </Field>
      );
    case 'look':
      return (
        <Field label={field.label} hint={field.hint} wide={field.wide}>
          <select value={str || 'sunny'} onChange={(e) => set(field.key, (e.currentTarget as HTMLSelectElement).value)}>{LOOK_IDS.map((l) => <option key={l} value={l}>{named(LOOK_NAMES[l])}</option>)}</select>
        </Field>
      );
    case 'direction': {
      const towards = interestingObjects(ctx.objects).map((o) => ({ value: `towards:${o.id}`, label: tr`Towards ${o.name}`, aliases: [`towards:${o.name}`, `towards:${o.name.toLowerCase()}`] }));
      const groups: OptionGroup[] = [{ options: [{ value: 'forward', label: tr('Forward') }, { value: 'up', label: tr('Straight up') }, { value: 'swipe', label: tr('Along the swipe') }] }];
      if (towards.length) groups.push({ label: tr('Towards'), options: towards });
      return <Field label={field.label} hint={field.hint} wide={field.wide}><Picker value={str || 'forward'} groups={groups} onChange={(v) => set(field.key, v)} typed={null} /></Field>;
    }
    case 'sound': {
      const sounds = ctx.objects.filter((o) => o.kind === 'sound');
      const value = params.target ? String(params.target) : `preset:${String(params.preset ?? 'pop')}`;
      const groups: OptionGroup[] = [{ label: tr('Built-in sounds'), options: SOUND_PRESETS.map((s) => ({ value: `preset:${s}`, label: named(s, 'sound') })) }];
      if (sounds.length) groups.push({ label: tr('Sound objects in the scene'), options: sounds.map((o) => ({ value: o.id, label: o.name, aliases: [o.name, o.name.toLowerCase()] })) });
      return (
        <Field label={field.label} hint={field.hint} wide={field.wide}>
          <Picker value={value} groups={groups} typed={null} onChange={(v) => { if (v.startsWith('preset:')) { set('target', undefined); set('preset', v.slice(7)); } else { set('preset', undefined); set('target', v); } }} />
        </Field>
      );
    }
    default:
      return null;
  }
}

/** A number, or a variable picked from the list (stores the number, or the variable's name). */
function AmountInput({ value, variables, onChange }: { value: string; variables: Variable[]; onChange: (v: ParamValue | undefined) => void }) {
  const id = useId();
  const numbers = variables.filter((v) => v.type === 'number');
  return (
    <>
      <input value={value} list={numbers.length ? id : undefined} placeholder={tr('a number or a variable')} spellcheck={false} autoCapitalize="off"
        onInput={(e) => { const t = (e.currentTarget as HTMLInputElement).value.trim(); onChange(t === '' ? undefined : String(Number(t)) === t ? Number(t) : t); }} />
      {numbers.length ? <datalist id={id}>{numbers.map((v) => <option key={v.name} value={v.name} />)}</datalist> : null}
    </>
  );
}

function TimerInput({ value, timers, onChange }: { value: string; timers: string[]; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <>
      <input value={value} list={timers.length ? id : undefined} placeholder={tr('e.g. serve')} onInput={(e) => onChange((e.currentTarget as HTMLInputElement).value)} />
      {timers.length ? <datalist id={id}>{timers.map((t) => <option key={t} value={t} />)}</datalist> : null}
    </>
  );
}

/** All fields of a condition or action, laid out two per row (wide ones take the row). */
export function ParamFields({ fields, params, set, ctx }: { fields: FieldDef[]; params: Params; set: SetParam; ctx: FieldContext }) {
  if (fields.length === 0) return null;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 8 }}>
      {fields.map((f) => <ParamField key={f.key} field={f} params={params} set={set} ctx={ctx} />)}
    </div>
  );
}
