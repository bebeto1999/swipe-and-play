/**
 * A small editor for the actions of a screen button: type select plus the parameters that type needs.
 * Scenes, screens and variables are picked from the project; new picks store ids.
 */
import { t as tr } from '@sap/shared/i18n';
import { named } from '@/i18n/say';
import type { Action, ActionType } from '@sap/mminer/core/schema';
import { findScene } from '@sap/mminer/core/schema';
import { describeAction } from '../logic/say';
import { SongPicker } from '../logic/SongPicker';
import { project, objectName } from '../store';
import { Button, IconButton, Segmented } from '../components/ui';
import { Icon } from '../components/icons';
import { SCREEN_KIND_NAMES, TRANSITION_NAMES, screenByRef } from './helpers';

export const BUTTON_ACTIONS: Array<{ value: ActionType; label: string }> = [
  { value: 'goToScene', label: tr('Go to scene') },
  { value: 'showScreen', label: tr('Show screen') },
  { value: 'hideScreen', label: tr('Hide screen') },
  { value: 'setVar', label: tr('Set variable') },
  { value: 'addVar', label: tr('Add to variable') },
  { value: 'toggleVar', label: tr('Toggle variable') },
  { value: 'playSound', label: tr('Play sound') },
  { value: 'playMusic', label: tr('Change the music') },
  { value: 'stopMusic', label: tr('Stop the music') },
  { value: 'save', label: tr('Save progress') },
  { value: 'restartScene', label: tr('Restart the scene') },
  { value: 'resume', label: tr('Resume') },
  { value: 'pause', label: tr('Pause') },
  { value: 'log', label: tr('Log') },
];

export const SOUND_PRESETS = ['point', 'hit', 'whoosh', 'cheer', 'click', 'fail', 'jump', 'coin', 'pop', 'smash', 'place', 'clear', 'combo', 'over', 'select', 'whistle'] as const;

/** Default parameters for a freshly picked action type. */
export function defaultParams(type: ActionType): Action['params'] {
  const p = project.value;
  const vars = p?.variables ?? [];
  switch (type) {
    case 'goToScene': return { scene: p?.scenes[0]?.id ?? '' };
    case 'showScreen': case 'hideScreen': return { screen: (p?.screens.find((s) => s.kind === 'overlay') ?? p?.screens[0])?.id ?? '' };
    case 'setVar': { const v = vars[0]; return { name: v?.name ?? '', value: v ? v.value : 0 }; }
    case 'addVar': return { name: vars.find((v) => v.type === 'number')?.name ?? '', value: 1 };
    case 'toggleVar': return { name: vars.find((v) => v.type === 'boolean')?.name ?? vars[0]?.name ?? '' };
    case 'playSound': return { preset: 'click', volume: 0.8 };
    case 'playMusic': return { song: '' };
    case 'stopMusic': return { seconds: 1 };
    case 'log': return { text: '' };
    default: return {};
  }
}

export function ActionEditor({ actions, onChange, label = tr('When tapped') }: { actions: Action[]; onChange: (next: Action[]) => void; label?: string }) {
  const set = (i: number, a: Action) => { const next = actions.slice(); next[i] = a; onChange(next); };
  const move = (i: number, dir: -1 | 1) => { const j = i + dir; if (j < 0 || j >= actions.length) return; const next = actions.slice(); const [a] = next.splice(i, 1); next.splice(j, 0, a); onChange(next); };
  const remove = (i: number) => onChange(actions.filter((_, k) => k !== i));
  const add = () => onChange([...actions, { type: 'goToScene', params: defaultParams('goToScene') }]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div class="mm-row"><span class="mm-label grow">{label}</span><Button size="xs" variant="ghost" icon="plus" onClick={add}>{tr('Action')}</Button></div>
      {actions.length === 0 ? <div class="mm-hint">{tr('This button does nothing yet. Add an action: go to a scene, show a screen, set a variable…')}</div> : null}
      {actions.map((a, i) => (
        <ActionRow key={i} action={a} first={i === 0} last={i === actions.length - 1}
          onChange={(x) => set(i, x)} onUp={() => move(i, -1)} onDown={() => move(i, 1)} onRemove={() => remove(i)} />
      ))}
    </div>
  );
}

function ActionRow({ action, first, last, onChange, onUp, onDown, onRemove }: { action: Action; first: boolean; last: boolean; onChange: (a: Action) => void; onUp: () => void; onDown: () => void; onRemove: () => void }) {
  const p = project.value!;
  const known = BUTTON_ACTIONS.some((x) => x.value === action.type);
  const setParams = (patch: Action['params']) => onChange({ ...action, params: { ...action.params, ...patch } });
  const setParam = (k: string, v: string | number | boolean) => setParams({ [k]: v });
  const param = (k: string, d = '') => String(action.params[k] ?? d);
  const changeType = (t: ActionType) => onChange({ type: t, params: defaultParams(t) });
  return (
    <div style={{ borderRadius: 10, background: 'var(--surface-2)', padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div class="mm-row" style={{ gap: 4 }}>
        <select class="grow" style={{ minHeight: 36, padding: '4px 8px', background: 'var(--surface)' }} value={action.type} onChange={(e) => changeType((e.currentTarget as HTMLSelectElement).value as ActionType)}>
          {BUTTON_ACTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          {!known ? <option value={action.type}>{describeAction(action, objectName)}</option> : null}
        </select>
        <button class="mm-icon-btn" style={{ width: 32, height: 32, opacity: first ? 0.3 : 1 }} disabled={first} aria-label={tr('Move up')} title={tr('Move up')} onClick={onUp}><span style={{ display: 'inline-flex', transform: 'rotate(-90deg)' }}><Icon.chevron size={16} /></span></button>
        <button class="mm-icon-btn" style={{ width: 32, height: 32, opacity: last ? 0.3 : 1 }} disabled={last} aria-label={tr('Move down')} title={tr('Move down')} onClick={onDown}><span style={{ display: 'inline-flex', transform: 'rotate(90deg)' }}><Icon.chevron size={16} /></span></button>
        <IconButton icon="trash" label={tr('Remove action')} size={16} onClick={onRemove} />
      </div>
      <Params action={action} param={param} setParam={setParam} setParams={setParams} />
      {!known ? <div class="mm-hint">{tr('This action came from a rule or the example; pick a type above to replace it.')}</div> : null}
    </div>
  );
}

function Params({ action, param, setParam, setParams }: { action: Action; param: (k: string, d?: string) => string; setParam: (k: string, v: string | number | boolean) => void; setParams: (patch: Action['params']) => void }) {
  const p = project.value!;
  const sel = (e: Event) => (e.currentTarget as HTMLSelectElement).value;
  const small = { minHeight: 36, padding: '4px 8px', background: 'var(--surface)' } as const;
  switch (action.type) {
    case 'goToScene': {
      const current = findScene(p, param('scene'))?.id ?? '';
      const to = p.scenes.find((s) => s.id === current);
      return (
        <div class="mm-row" style={{ gap: 6 }}>
          <select class="grow" style={small} value={current} onChange={(e) => setParam('scene', sel(e))}>
            {!current ? <option value="">{tr('Pick a scene')}</option> : null}
            {p.scenes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          {to ? <span class="mm-small mm-muted" style={{ flex: 'none' }} title={tr('The scene\'s own transition, from its … menu in Flow')}>{tr`${TRANSITION_NAMES[to.transition ?? 'cut'].toLowerCase()} in`}</span> : null}
        </div>
      );
    }
    case 'showScreen': case 'hideScreen': {
      const current = screenByRef(p, param('screen'))?.id ?? '';
      return (
        <select style={small} value={current} onChange={(e) => setParam('screen', sel(e))}>
          {!current ? <option value="">{tr('Pick a screen')}</option> : null}
          {p.screens.map((s) => <option key={s.id} value={s.id}>{s.name} · {SCREEN_KIND_NAMES[s.kind]}</option>)}
        </select>
      );
    }
    case 'setVar': {
      const v = p.variables.find((x) => x.name === param('name'));
      return (
        <div class="mm-row" style={{ gap: 6 }}>
          <VarSelect value={param('name')} onChange={(n) => { const nv = p.variables.find((x) => x.name === n); setParams(nv && typeof action.params.value !== typeof nv.value ? { name: n, value: nv.value } : { name: n }); }} />
          {v?.type === 'boolean' ? (
            <div style={{ width: 150, flex: 'none' }}><Segmented value={String(action.params.value) === 'true' ? 'true' : 'false'} onChange={(x) => setParam('value', x === 'true')} options={[{ value: 'true', label: 'true' }, { value: 'false', label: 'false' }]} /></div>
          ) : v?.type === 'number' ? (
            <input type="number" inputMode="decimal" style={{ ...small, width: 100, flex: 'none' }} value={Number(action.params.value ?? 0)} onChange={(e) => { const n = parseFloat((e.currentTarget as HTMLInputElement).value); if (Number.isFinite(n)) setParam('value', n); }} />
          ) : (
            <input style={{ ...small, width: 130, flex: 'none' }} placeholder={tr('value')} value={param('value')} onChange={(e) => setParam('value', (e.currentTarget as HTMLInputElement).value)} />
          )}
        </div>
      );
    }
    case 'addVar':
      return (
        <div class="mm-row" style={{ gap: 6 }}>
          <VarSelect value={param('name')} only="number" onChange={(n) => setParam('name', n)} />
          <input type="number" inputMode="decimal" style={{ ...small, width: 100, flex: 'none' }} value={Number(action.params.value ?? 1)} onChange={(e) => { const n = parseFloat((e.currentTarget as HTMLInputElement).value); if (Number.isFinite(n)) setParam('value', n); }} />
        </div>
      );
    case 'toggleVar':
      return <VarSelect value={param('name')} only="boolean" onChange={(n) => setParam('name', n)} />;
    case 'playSound':
      return (
        <div class="mm-row" style={{ gap: 6 }}>
          <select class="grow" style={small} value={param('preset', 'click')} onChange={(e) => setParam('preset', sel(e))}>
            {SOUND_PRESETS.map((s) => <option key={s} value={s}>{named(s, 'sound')}</option>)}
            {!SOUND_PRESETS.includes(param('preset', 'click') as typeof SOUND_PRESETS[number]) ? <option value={param('preset')}>{param('preset') || param('target')}</option> : null}
          </select>
          <label class="mm-row" style={{ gap: 4, flex: 'none' }}><span class="mm-small mm-muted">{tr('vol')}</span><input type="number" inputMode="decimal" step={0.1} min={0} max={1} style={{ ...small, width: 64 }} value={Number(action.params.volume ?? 0.8)} onChange={(e) => { const n = parseFloat((e.currentTarget as HTMLInputElement).value); if (Number.isFinite(n)) setParam('volume', Math.max(0, Math.min(1, n))); }} /></label>
        </div>
      );
    case 'playMusic':
      return <SongPicker value={param('song')} onChange={(id) => setParam('song', id)} />;
    case 'log':
      return <input style={small} placeholder={tr('Text for the play log')} value={param('text')} onChange={(e) => setParam('text', (e.currentTarget as HTMLInputElement).value)} />;
    default:
      return null;
  }
}

function VarSelect({ value, only, onChange }: { value: string; only?: 'number' | 'boolean' | 'string'; onChange: (name: string) => void }) {
  const p = project.value!;
  const vars = p.variables.filter((v) => !only || v.type === only);
  const known = vars.some((v) => v.name === value);
  return (
    <select class="grow" style={{ minHeight: 36, padding: '4px 8px', background: 'var(--surface)' }} value={value} onChange={(e) => onChange((e.currentTarget as HTMLSelectElement).value)}>
      {vars.length === 0 ? <option value="">{tr`No ${only ?? ''} variables yet`}</option> : null}
      {!known && value ? <option value={value}>{tr`${value} (missing)`}</option> : null}
      {!known && !value && vars.length ? <option value="">{tr('Pick a variable')}</option> : null}
      {vars.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
    </select>
  );
}
