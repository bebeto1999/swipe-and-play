/**
 * Variables: the game's shared numbers, words and yes/no flags. Rules read and change them,
 * screens show them, and the ones marked "saved" survive between plays on the player's device.
 */
import { t as tr, tn } from '@sap/shared/i18n';
import type { Variable } from '@sap/mminer/core/schema';
import { newVariable } from '@sap/mminer/core/defaults';
import { project, update, showToast } from '../store';
import { go } from '../router';
import { Button, Empty, IconButton, Segmented, Toggle, TopBar } from '../components/ui';
import { Icon } from '../components/icons';
import { coerceValue, isValidVariableName, renameVariableEverywhere, uniqueVariableName, variableUses } from '../logic/catalog';

/** "3 rules and 1 screen". */
const usesText = (uses: { rules: number; screens: number }): string =>
  uses.screens ? tr`${tn(uses.rules, '{n} rule', '{n} rules')} and ${tn(uses.screens, '{n} screen', '{n} screens')}` : tn(uses.rules, '{n} rule', '{n} rules');

export function VariablesScreen() {
  const p = project.value;
  if (!p) return null;
  const vars = p.variables;

  const add = () => {
    const name = uniqueVariableName(vars);
    update((d) => { d.variables.push(newVariable(name, 0)); });
    showToast(tr`${name} added`);
  };

  return (
    <>
      <TopBar title={tr('Variables')} subtitle={tr`${vars.length} in ${p.name} · shared by every scene`}
        left={<IconButton icon="back" label={tr('Back to Logic')} onClick={() => go('logic')} />}
        right={<Button variant="ghost" size="sm" icon="plus" onClick={add}>{tr('Variable')}</Button>} />
      <div class="mm-body">
        {vars.length === 0 ? (
          <Empty>
            <Icon.vars size={26} />
            <div style={{ fontWeight: 600, color: 'var(--text)' }}>{tr('No variables yet')}</div>
            <div>{tr('A variable is a number, some text or a yes/no that the whole game shares: score, lives, level. Rules change them, screens show them with {name}.')}</div>
          </Empty>
        ) : null}
        {vars.map((v, i) => <VariableCard key={i} index={i} v={v} />)}
        <Button variant="ghost" size="lg" block icon="plus" onClick={add}>{tr('Variable')}</Button>
        <div class="mm-hint">{tr('Names use letters, digits and _ and cannot start with a digit. "Saved" variables keep their value between plays; the "Save progress" action writes them.')}</div>
      </div>
    </>
  );
}

function VariableCard({ index, v }: { index: number; v: Variable }) {
  const p = project.value!;
  const uses = variableUses(p, v.name);
  const edit = (fn: (x: Variable) => void, label = '') => update((d) => { const x = d.variables[index]; if (x && x.name === v.name) fn(x); }, label);

  const rename = (raw: string) => {
    const name = raw.trim();
    if (name === v.name) return;
    if (!isValidVariableName(name)) { showToast(tr('Names use letters, digits and _ and cannot start with a digit'), true); return; }
    if (p.variables.some((x, j) => j !== index && x.name.toLowerCase() === name.toLowerCase())) { showToast(tr`There is already a variable called ${name}`, true); return; }
    update((d) => renameVariableEverywhere(d, v.name, name));
    if (uses.rules + uses.screens > 0) showToast(tr`Renamed in ${usesText(uses)}`);
  };

  const setType = (type: Variable['type']) => edit((x) => { x.type = type; x.value = coerceValue(x.value, type); });

  const remove = () => {
    const used = uses.rules + uses.screens;
    const what = used > 0 ? ` ${tr`It is used in ${usesText(uses)}; those will stop working until you change them.`}` : '';
    if (!confirm(tr`Delete ${v.name}?${what}`)) return;
    update((d) => { d.variables = d.variables.filter((x) => x.name !== v.name); });
    showToast(tr`${v.name} deleted`);
  };

  const usedText = uses.rules + uses.screens === 0 ? tr('Not used yet') : tr`Used in ${usesText(uses)}`;

  return (
    <div class="mm-card" style={{ gap: 8 }}>
      <div class="mm-row" style={{ gap: 6 }}>
        <input class="grow" aria-label={tr('Variable name')} value={v.name} style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }} spellcheck={false} autoCapitalize="off" autoCorrect="off"
          onChange={(e) => { const el = e.currentTarget as HTMLInputElement; rename(el.value); el.value = project.value?.variables[index]?.name ?? v.name; }} />
        <IconButton icon="trash" label={tr`Delete ${v.name}`} size={16} onClick={remove} />
      </div>
      <Segmented<Variable['type']> value={v.type} onChange={setType} options={[{ value: 'number', label: tr('Number') }, { value: 'string', label: tr('Text') }, { value: 'boolean', label: tr('Yes / no') }]} />
      <div class="mm-field">
        <label>{tr('Starting value')}</label>
        {v.type === 'number' ? (
          <input type="number" inputMode="decimal" step={1} value={typeof v.value === 'number' ? v.value : Number(v.value) || 0}
            onChange={(e) => { const n = parseFloat((e.currentTarget as HTMLInputElement).value); if (Number.isFinite(n)) edit((x) => { x.value = n; }, `var-${index}-value`); }} />
        ) : v.type === 'boolean' ? (
          <Segmented<'yes' | 'no'> value={v.value === true ? 'yes' : 'no'} onChange={(k) => edit((x) => { x.value = k === 'yes'; })} options={[{ value: 'yes', label: tr('Yes') }, { value: 'no', label: tr('No') }]} />
        ) : (
          <input value={String(v.value ?? '')} placeholder={tr('some text')} onChange={(e) => { const t = (e.currentTarget as HTMLInputElement).value; edit((x) => { x.value = t; }, `var-${index}-value`); }} />
        )}
      </div>
      <Toggle label={tr('Saved on the player\'s device')} hint={tr('keeps its value between plays')} checked={v.saved} onChange={(on) => edit((x) => { x.saved = on; })} />
      <div class="mm-hint">{usedText}</div>
    </div>
  );
}
