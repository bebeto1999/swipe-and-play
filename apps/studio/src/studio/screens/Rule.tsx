/**
 * Rule: one rule, step by step. A live preview in words, a name and group, the conditions
 * ("When") and the actions ("Then"). Edits stay local until Save.
 */
import { t as tr } from '@sap/shared/i18n';
import { named, said } from '@/i18n/say';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Action, ActionType, Condition, ConditionType, Rule } from '@sap/mminer/core/schema';
import { clone } from '@sap/mminer/core/defaults';
import { uid } from '@sap/mminer/core/ids';
import { describeRule } from '../logic/say';
import { project, scene, update, upsertRule, removeRule, objectName, showToast } from '../store';
import { go } from '../router';
import { Button, Chip, Empty, IconButton, Label, TopBar } from '../components/ui';
import { Icon } from '../components/icons';
import { track } from '../metrics';
import {
  ACTIONS, ACTION_GROUPS, ACTION_TYPES, CHECK_TYPES, CONDITIONS, TRIGGER_TYPES,
  actionFields, eventRefsFor, groupsIn, isTrigger, missingVariables, newAction, newCondition, polishDescription, prettyRef, retypeParams, ruleProblems, suggestedActionType, timerNames,
  type DefaultsContext, type ParamValue,
} from '../logic/catalog';
import { ParamFields, type FieldContext } from '../logic/fields';

const SUGGESTED_GROUPS = ['player', 'scoring', 'scene', 'enemies'];

function blankRule(): Rule {
  return { id: uid('r'), name: '', on: true, when: [], then: [] };
}

export function RuleScreen({ ruleId }: { ruleId?: string }) {
  const p = project.value;
  const s = scene.value;
  const isNew = !ruleId || ruleId === 'new';
  const existing = !isNew ? s?.rules.find((r) => r.id === ruleId) : undefined;

  const [rule, setRule] = useState<Rule>(() => (existing ? clone(existing) : blankRule()));
  const [dirty, setDirty] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  // A different rule in the route: start over from it.
  useEffect(() => { setRule(existing ? clone(existing) : blankRule()); setDirty(false); }, [ruleId]);

  const defaults: DefaultsContext = useMemo(() => ({
    objects: s?.objects ?? [], variables: p?.variables ?? [], sceneNames: p?.scenes.map((x) => x.name) ?? [], screenNames: p?.screens.map((x) => x.name) ?? [],
  }), [p, s]);

  if (!p || !s) return null;
  if (!isNew && !existing) {
    return (
      <>
        <TopBar title={tr('Rule')} left={<IconButton icon="back" label={tr('Back to Logic')} onClick={() => go('logic')} />} />
        <div class="mm-body"><Empty>{tr('This rule is not in the scene any more.')}<Button variant="ghost" size="sm" onClick={() => go('logic')}>{tr('Back to Logic')}</Button></Empty></div>
      </>
    );
  }

  const ctx: FieldContext = { objects: s.objects, variables: p.variables, scenes: p.scenes, screens: p.screens, eventRefs: eventRefsFor(rule), timers: timerNames(s.rules) };
  const edit = (fn: (r: Rule) => void) => { setRule((prev) => { const next = clone(prev); fn(next); return next; }); setDirty(true); };

  const refName = (ref: string) => prettyRef(ref, objectName);
  const preview = polishDescription(describeRule(rule, refName), objectName);
  const problems = ruleProblems(rule).map(said);
  const canSave = rule.when.length > 0 && rule.then.length > 0;
  const groups = groupsIn(s.rules);
  const groupChips = [...groups, ...SUGGESTED_GROUPS.filter((g) => !groups.includes(g))].slice(0, Math.max(4, groups.length));
  const hasTrigger = rule.when.some((c) => isTrigger(c.type));

  const leave = () => { if (!dirty) { go('logic'); return; } setConfirmLeave(true); };

  const save = () => {
    if (!canSave) return;
    const clean: Rule = { ...rule, name: rule.name?.trim() || undefined, group: rule.group?.trim() || undefined };
    // A new name typed into a block becomes a variable, as in a rule written from a sentence: without it the feed shows no score.
    const fresh = missingVariables([clean], p.variables);
    if (fresh.length) update((d) => { d.variables.push(...fresh); });
    upsertRule(clean);
    track('rule_saved', { new: isNew, conditions: clean.when.length, actions: clean.then.length });
    showToast(isNew ? tr('Rule added') : tr('Rule saved'));
    if (isNew) window.dispatchEvent(new CustomEvent('mm-coach', { detail: 'rule' }));
    setDirty(false);
    go('logic');
  };

  const remove = () => {
    if (!existing) return;
    if (!confirm(tr`Delete this rule${existing.name ? ` (${existing.name})` : ''}? This cannot be undone from here, but Undo on the Scene tab brings it back.`)) return;
    removeRule(existing.id);
    showToast(tr('Rule deleted'));
    go('logic');
  };

  const addCondition = () => {
    const type: ConditionType = hasTrigger ? 'varCompare' : 'tap';
    edit((r) => { r.when.push(newCondition(type, defaults)); });
  };
  const addAction = () => edit((r) => { r.then.push(newAction(suggestedActionType(defaults), defaults)); });

  return (
    <>
      <TopBar title={rule.name?.trim() || (isNew ? tr('New rule') : tr('Rule'))} subtitle={tr`${isNew ? tr('Step by step') : tr('Edit')} · in ${s.name}${dirty ? tr(' · unsaved') : ''}`}
        left={<IconButton icon="back" label={tr('Back to Logic')} onClick={leave} />}
        right={existing ? <Button variant="ghost" size="sm" onClick={remove}>{tr('Delete')}</Button> : undefined} />

      {confirmLeave ? (
        <div class="mm-card is-warn mm-fade-in" style={{ margin: '8px 16px 0', gap: 8 }}>
          <div><b style={{ color: 'var(--warn)' }}>{tr('Leave without saving?')}</b> <span class="mm-muted">{tr('Your changes to this rule will be lost.')}</span></div>
          <div class="mm-grid-2">
            <Button variant="ghost" size="sm" onClick={() => setConfirmLeave(false)}>{tr('Keep editing')}</Button>
            <Button variant="primary" size="sm" onClick={() => { setConfirmLeave(false); setDirty(false); go('logic'); }}>{tr('Leave')}</Button>
          </div>
        </div>
      ) : null}

      <div class="mm-body">
        <div class="mm-card is-accent" style={{ gap: 4 }}>
          <Label>{tr('In words')}</Label>
          <div style={{ fontSize: 14, lineHeight: 1.45 }}>{rule.when.length === 0 && rule.then.length === 0 ? <span class="mm-muted">{tr('Add a trigger and an action below. The rule reads back here as you build it.')}</span> : preview}</div>
          {problems.length > 0 ? <div class="mm-hint" style={{ color: 'var(--warn)' }}>{problems.join(' ')}</div> : null}
        </div>

        <div class="mm-grid-2">
          <div class="mm-field">
            <label for="rule-name">{tr('Name')}</label>
            <input id="rule-name" value={rule.name ?? ''} placeholder={tr('e.g. Point for you')} onInput={(e) => { const v = (e.currentTarget as HTMLInputElement).value; edit((r) => { r.name = v; }); }} />
          </div>
          <div class="mm-field">
            <label for="rule-group">{tr('Group')}</label>
            <input id="rule-group" value={rule.group ?? ''} placeholder={tr('for the filter chips')} onInput={(e) => { const v = (e.currentTarget as HTMLInputElement).value; edit((r) => { r.group = v; }); }} />
          </div>
        </div>
        {groupChips.length > 0 ? (
          <div class="mm-chips">
            {groupChips.map((g) => <Chip key={g} on={(rule.group ?? '').trim() === g} outline={(rule.group ?? '').trim() !== g} onClick={() => edit((r) => { r.group = r.group?.trim() === g ? '' : g; })}>{g}</Chip>)}
          </div>
        ) : null}

        <div class="mm-row" style={{ marginTop: 6 }}><Label>{tr('When')}</Label><span class="grow" /><span class="mm-hint">{hasTrigger ? tr('one trigger, any number of checks') : tr('pick a trigger first')}</span></div>
        {rule.when.length === 0 ? <div class="mm-hint">{tr('What starts the rule: a tap, a touch, a landing, a timer… or a check like "score reaches 10".')}</div> : null}
        {rule.when.map((c, i) => (
          <ConditionEditor key={i} index={i} condition={c} ctx={ctx} defaults={defaults} hasTrigger={hasTrigger}
            onChange={(next) => edit((r) => { r.when[i] = next; })}
            onRemove={() => edit((r) => { r.when.splice(i, 1); })} />
        ))}
        <Button variant="ghost" block onClick={addCondition}>{tr('+ Condition')}</Button>

        <div class="mm-row" style={{ marginTop: 6 }}><Label>{tr('Then')}</Label><span class="grow" /><span class="mm-hint">{tr('in this order')}</span></div>
        {rule.then.length === 0 ? <div class="mm-hint">{tr('What happens: change a variable, play a sound, launch something, go to another scene…')}</div> : null}
        {rule.then.map((a, i) => (
          <ActionEditor key={i} index={i} action={a} ctx={ctx} defaults={defaults} count={rule.then.length}
            onChange={(next) => edit((r) => { r.then[i] = next; })}
            onRemove={() => edit((r) => { r.then.splice(i, 1); })}
            onMove={(dir) => edit((r) => { const j = i + dir; if (j < 0 || j >= r.then.length) return; const [item] = r.then.splice(i, 1); r.then.splice(j, 0, item); })} />
        ))}
        <Button variant="ghost" block onClick={addAction}>{tr('+ Action')}</Button>

        <div style={{ height: 4 }} />
        <Button variant="primary" size="lg" block onClick={save} disabled={!canSave}>{isNew ? tr('Add this rule') : tr('Save the rule')}</Button>
        {!canSave ? <div class="mm-hint" style={{ textAlign: 'center' }}>{tr('A rule needs at least one condition and one action.')}</div> : null}
      </div>
    </>
  );
}

function ConditionEditor({ index, condition, ctx, defaults, hasTrigger, onChange, onRemove }: { index: number; condition: Condition; ctx: FieldContext; defaults: DefaultsContext; hasTrigger: boolean; onChange: (c: Condition) => void; onRemove: () => void }) {
  const def = CONDITIONS[condition.type];
  const trigger = isTrigger(condition.type);
  const set = (key: string, value: ParamValue | undefined) => {
    const params = { ...condition.params };
    if (value === undefined) delete params[key]; else params[key] = value;
    onChange({ ...condition, params });
  };
  const retype = (type: ConditionType) => onChange({ type, params: retypeParams(CONDITIONS[type].fields, defaults, condition.params) });
  return (
    <div class="mm-card" style={{ gap: 8 }}>
      <div class="mm-row" style={{ gap: 6 }}>
        <span class={`mm-chip${trigger ? ' is-accent' : ''}`} style={{ padding: '4px 8px', borderRadius: 6 }}>{trigger ? named('Trigger', 'rule') : tr('Check')}</span>
        <select class="grow" aria-label={tr`Condition ${index + 1} type`} value={condition.type} onChange={(e) => retype((e.currentTarget as HTMLSelectElement).value as ConditionType)}>
          <optgroup label={tr('Triggers')}>{TRIGGER_TYPES.map((t) => <option key={t} value={t}>{tr(CONDITIONS[t].label)}</option>)}</optgroup>
          <optgroup label={tr('Checks')}>{CHECK_TYPES.map((t) => <option key={t} value={t}>{tr(CONDITIONS[t].label)}</option>)}</optgroup>
        </select>
        <IconButton icon="trash" label={tr('Remove condition')} size={16} onClick={onRemove} />
      </div>
      <ParamFields fields={def.fields} params={condition.params} set={set} ctx={ctx} />
      {def.hint ? <div class="mm-hint">{tr(def.hint)}</div> : null}
      {!trigger && !hasTrigger && index === 0 ? <div class="mm-hint">{tr('A rule with only checks fires once each time they all become true.')}</div> : null}
    </div>
  );
}

function ActionEditor({ index, action, ctx, defaults, count, onChange, onRemove, onMove }: { index: number; action: Action; ctx: FieldContext; defaults: DefaultsContext; count: number; onChange: (a: Action) => void; onRemove: () => void; onMove: (dir: -1 | 1) => void }) {
  const def = ACTIONS[action.type];
  const set = (key: string, value: ParamValue | undefined) => {
    const params = { ...action.params };
    if (value === undefined) delete params[key]; else params[key] = value;
    onChange({ ...action, params });
  };
  const retype = (type: ActionType) => onChange({ type, params: retypeParams(ACTIONS[type].fields, defaults, action.params) });
  return (
    <div class="mm-card" style={{ gap: 8 }}>
      <div class="mm-row" style={{ gap: 4 }}>
        <span class="mm-muted" style={{ width: 20, flex: 'none', fontSize: 12, fontWeight: 600, textAlign: 'right' }}>{index + 1}.</span>
        <select class="grow" aria-label={tr`Action ${index + 1} type`} value={action.type} onChange={(e) => retype((e.currentTarget as HTMLSelectElement).value as ActionType)}>
          {ACTION_GROUPS.map((g) => <optgroup key={g} label={tr(g)}>{ACTION_TYPES.filter((t) => ACTIONS[t].group === g).map((t) => <option key={t} value={t}>{tr(ACTIONS[t].label)}</option>)}</optgroup>)}
        </select>
        <button class="mm-icon-btn" style={{ width: 36 }} aria-label={tr('Move up')} title={tr('Move up')} disabled={index === 0} onClick={() => onMove(-1)}><span style={{ display: 'inline-flex', transform: 'rotate(-90deg)' }}><Icon.chevron size={16} /></span></button>
        <button class="mm-icon-btn" style={{ width: 36 }} aria-label={tr('Move down')} title={tr('Move down')} disabled={index >= count - 1} onClick={() => onMove(1)}><span style={{ display: 'inline-flex', transform: 'rotate(90deg)' }}><Icon.chevron size={16} /></span></button>
        <IconButton icon="trash" label={tr('Remove action')} size={16} onClick={onRemove} />
      </div>
      <ParamFields fields={actionFields(action)} params={action.params} set={set} ctx={ctx} />
      {def.hint ? <div class="mm-hint">{tr(def.hint)}</div> : null}
    </div>
  );
}
