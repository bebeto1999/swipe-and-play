/**
 * Logic: the rules and scripts of the scene. Rules read as "When … Then …" cards; a sentence at
 * the bottom turns into rules through the AI client (offline writer when no service is up).
 */
import { t as tr, tn } from '@sap/shared/i18n';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Rule } from '@sap/mminer/core/schema';
import { describeAction, describeCondition } from '../logic/say';
import { summariseScene, writeRules } from '@/ai/client';
import { project, scene, upsertRule, update, objectName, showToast, aiMode } from '../store';
import { go } from '../router';
import { Button, Empty, IconButton, StatusCard, TopBar } from '../components/ui';
import { Icon } from '../components/icons';
import { track } from '../metrics';
import { groupsIn, missingVariables, objectsInRule, polishDescription, prettyRef } from '../logic/catalog';
import { polishReport } from '@sap/mminer/library/polish';

type FilterKey = 'all' | 'scripts' | `group:${string}` | `obj:${string}`;

interface ScriptCard { key: string; objectId: string; objectName: string; scriptId: string; name: string; from: 'ai' | 'developer'; on: boolean }

const refName = (ref: string) => prettyRef(ref, objectName);
const words = (text: string) => polishDescription(text, objectName);

function filterFromRoute(filter: string | undefined, groups: string[], objects: Array<{ id: string; name: string }>): FilterKey {
  if (!filter || filter === 'sentence' || filter === 'all') return 'all';
  if (filter === 'scripts') return 'scripts';
  const lower = filter.toLowerCase();
  const g = groups.find((x) => x.toLowerCase() === lower);
  if (g) return `group:${g}`;
  const o = objects.find((x) => x.id === filter || x.name.toLowerCase() === lower);
  if (o) return `obj:${o.id}`;
  return 'all';
}

export function LogicScreen({ filter }: { filter?: string }) {
  const p = project.value;
  const s = scene.value;
  const input = useRef<HTMLInputElement>(null);
  const [sentence, setSentence] = useState('');
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const [active, setActive] = useState<FilterKey>('all');

  const rules = s?.rules ?? [];
  const objects = s?.objects ?? [];
  const groups = groupsIn(rules);
  const mentioned = (() => {
    const seen = new Set<string>();
    const out: Array<{ id: string; name: string }> = [];
    for (const r of rules) for (const o of objectsInRule(r, objects)) if (!seen.has(o.id)) { seen.add(o.id); out.push({ id: o.id, name: o.name }); }
    return out;
  })();
  const scripts: ScriptCard[] = [];
  if (p && s) for (const o of s.objects) for (const b of o.behaviours) if (b.kind === 'script') {
    const script = p.scripts.find((x) => x.id === b.ref);
    scripts.push({ key: `${o.id}:${b.id}`, objectId: o.id, objectName: o.name, scriptId: b.ref, name: script?.name ?? b.name, from: script?.from ?? 'ai', on: b.on });
  }

  // The route picks a chip, or asks for the sentence box.
  useEffect(() => {
    setActive(filterFromRoute(filter, groups, mentioned));
    if (filter === 'sentence') setTimeout(() => input.current?.focus(), 60);
  }, [filter, s?.id]);

  if (!p || !s) return null;

  const focusSentence = () => { input.current?.focus(); input.current?.scrollIntoView({ block: 'nearest' }); };

  const visibleRules = active === 'all' ? rules
    : active === 'scripts' ? []
    : active.startsWith('group:') ? rules.filter((r) => (r.group ?? '') === active.slice(6))
    : rules.filter((r) => objectsInRule(r, objects).some((o) => `obj:${o.id}` === active));
  const visibleScripts = active === 'all' || active === 'scripts' ? scripts
    : active.startsWith('obj:') ? scripts.filter((sc) => `obj:${sc.objectId}` === active)
    : [];

  const toggleRule = (rule: Rule, on: boolean) => {
    update((d) => { const sc = d.scenes.find((x) => x.id === s.id); const r = sc?.rules.find((x) => x.id === rule.id); if (r) r.on = on; });
  };

  const submit = async () => {
    const text = sentence.trim();
    if (!text || busy) { if (!text) focusSentence(); return; }
    setBusy(true); setNotes([]);
    try {
      const res = await writeRules({ words: text, scene: summariseScene(p, s), scenes: p.scenes.map((x) => x.name), screens: p.screens.map((x) => x.name) });
      const added = res.rules.filter((r) => r && Array.isArray(r.when) && Array.isArray(r.then));
      const fresh = missingVariables(added, p.variables);
      if (fresh.length) update((d) => { d.variables.push(...fresh); });
      for (const r of added) upsertRule({ ...r, on: r.on !== false, words: r.words ?? text });
      track('rules_from_sentence', { count: added.length, offline: res.from === 'offline' });
      if (added.length > 0) {
        showToast(tn(added.length, '{n} rule added', '{n} rules added'));
        setSentence('');
        setActive('all');
        window.dispatchEvent(new CustomEvent('mm-coach', { detail: 'rule' }));
      } else {
        showToast(tr('No rule came out of that sentence'), true);
      }
      setNotes(res.notes.filter(Boolean));
    } catch (e) {
      showToast(tr`Could not write rules: ${(e as Error).message}`, true);
    } finally {
      setBusy(false);
    }
  };

  const chips: Array<{ key: FilterKey; label: string }> = [
    { key: 'all', label: tr('All') },
    ...groups.map((g) => ({ key: `group:${g}` as FilterKey, label: g[0].toUpperCase() + g.slice(1) })),
    ...mentioned.map((o) => ({ key: `obj:${o.id}` as FilterKey, label: o.name })),
    { key: 'scripts', label: tr('Scripts') },
  ];
  const activeLabel = chips.find((c) => c.key === active)?.label ?? tr('All');
  const polishMissing = polishReport(p).filter((t) => t.state === 'missing').length;

  return (
    <>
      <TopBar title={tr('Logic')} subtitle={`${s.name} · ${tn(rules.length, '{n} rule', '{n} rules')}, ${tn(scripts.length, '{n} script', '{n} scripts')}`}
        right={<>
          <Button variant="ghost" size="sm" onClick={() => go('variables')}>{tr('Variables')}</Button>
          <Button variant="ghost" size="sm" icon="sparkle" title={polishMissing ? tn(polishMissing, '{n} polish touch can be added', '{n} polish touches can be added') : tr('How the game feels')} onClick={() => go('polish')}>{polishMissing ? tr`Polish ${polishMissing}` : tr('Polish')}</Button>
          <IconButton icon="play" label={tr('Play test')} variant="surface" size={18} onClick={() => go('play')} />
        </>} />

      <div class="mm-chips" style={{ flex: 'none', padding: '10px 16px 0' }}>
        {chips.map((c) => (
          <button key={c.key} class={`mm-chip ${active === c.key ? 'is-on' : 'is-outline'}`} style={{ height: 36, padding: '0 12px', borderRadius: 10 }} onClick={() => setActive(c.key)}>{c.label}</button>
        ))}
      </div>

      <div class="mm-body" style={{ gap: 8 }}>
        {rules.length === 0 && active !== 'scripts' ? (
          <Empty>
            <Icon.logic size={28} />
            <div style={{ fontWeight: 600, color: 'var(--text)' }}>{tr('No rules yet')}</div>
            <div>{tr('Rules are "when this, do that": when the ball lands, add a point; when the player taps, jump. Build one step by step, or write a sentence and mMiner turns it into rules.')}</div>
            <div class="mm-grid-2" style={{ width: '100%', marginTop: 4 }}>
              <Button variant="ghost" size="lg" onClick={() => go('rule', 'new')}>{tr('+ Rule, step by step')}</Button>
              <Button variant="primary" size="lg" onClick={focusSentence}>{tr('+ Rules from a sentence')}</Button>
            </div>
          </Empty>
        ) : null}

        {visibleRules.map((r) => <RuleCard key={r.id} rule={r} onToggle={(on) => toggleRule(r, on)} />)}

        {rules.length > 0 && visibleRules.length === 0 && active !== 'scripts' && visibleScripts.length === 0 ? <Empty>{tr`No rules for ${activeLabel}.`}</Empty> : null}

        {visibleScripts.map((sc) => (
          <div key={sc.key} class="mm-card is-accent" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: sc.on ? 1 : 0.6 }}>
            <button style={{ flex: 1, textAlign: 'left', minWidth: 0, minHeight: 36 }} onClick={() => openScript(sc)}>
              <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sc.objectName} · {sc.name}</div>
              <div class="mm-small mm-muted">{sc.from === 'developer' ? tr('Developer script') : tr('AI script · from your words')}{sc.on ? '' : tr(' · off')}</div>
            </button>
            <Button variant="accent" size="sm" onClick={() => openScript(sc)}>{tr('Open')}</Button>
          </div>
        ))}

        {active === 'scripts' && scripts.length === 0 ? (
          <Empty>
            <div style={{ fontWeight: 600, color: 'var(--text)' }}>{tr('No scripts in this scene')}</div>
            <div>{tr('Select an object in the Scene tab and describe a behaviour in your words. It becomes a script that shows up here.')}</div>
            <Button variant="ghost" size="sm" onClick={() => go('scene')}>{tr('Go to the scene')}</Button>
          </Empty>
        ) : null}
      </div>

      <div style={{ flex: 'none', padding: '8px 16px 12px', display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid var(--line)' }}>
        {busy ? <StatusCard kind="warn" title={tr('Writing.')} text={tr('mMiner is turning your sentence into rules.')} /> : null}
        {!busy && notes.length > 0 ? (
          <div class="mm-card is-warn" style={{ gap: 6 }}>
            <div class="mm-row"><b style={{ color: 'var(--accent)' }}>{tr('About those rules')}</b><span class="grow" /><IconButton icon="close" label={tr('Dismiss')} size={16} onClick={() => setNotes([])} /></div>
            {notes.map((n, i) => <div key={i} class="mm-small mm-muted">{n}</div>)}
          </div>
        ) : null}
        {rules.length > 0 || active === 'scripts' ? (
          <div class="mm-grid-2">
            <Button variant="ghost" size="lg" onClick={() => go('rule', 'new')}>{tr('+ Rule, step by step')}</Button>
            <Button variant="primary" size="lg" onClick={focusSentence}>{tr('+ Rules from a sentence')}</Button>
          </div>
        ) : null}
        <label class="mm-field-inline" style={{ gap: 8, borderRadius: 12 }}>
          <i style={{ display: 'inline-flex', color: 'var(--accent)', flex: 'none' }}><Icon.sparkle size={18} /></i>
          <input ref={input} value={sentence} disabled={busy} placeholder={tr('e.g. when the rally passes 20 hits, the crowd starts clapping')} style={{ fontWeight: 400, fontSize: 13 }}
            onInput={(e) => setSentence((e.currentTarget as HTMLInputElement).value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void submit(); } }} />
          {sentence.trim() || busy ? <Button variant="accent" size="xs" disabled={busy} onClick={() => void submit()}>{busy ? tr('Writing…') : tr('Write')}</Button> : null}
        </label>
        <div class="mm-hint">{aiMode.value === 'offline' ? tr('Offline writer: short "when …, then …" sentences with object names work best.') : tr('Say when it happens and what should change. Enter adds the rules.')}</div>
      </div>
    </>
  );

  function openScript(sc: ScriptCard) {
    if (sc.from === 'developer') go('code', sc.scriptId);
    else go('describe', sc.objectId, sc.scriptId);
  }
}

function RuleCard({ rule, onToggle }: { rule: Rule; onToggle: (on: boolean) => void }) {
  const dim = rule.on ? 1 : 0.45;
  const chip = (text: string, accent: boolean, i: number) => (
    <span key={i} class={`mm-chip${accent ? ' is-accent' : ''}`} style={{ padding: '4px 8px', borderRadius: 6, whiteSpace: 'normal', textAlign: 'left', maxWidth: '100%' }}>{text}</span>
  );
  return (
    <div class="mm-card" role="button" tabIndex={0} title={rule.name} style={{ cursor: 'pointer' }}
      onClick={() => go('rule', rule.id)}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go('rule', rule.id); } }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
        <span class="mm-muted" style={{ fontSize: 12, width: 38, flex: 'none', paddingTop: 5 }}>{tr('When')}</span>
        <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4, flex: 1, minWidth: 0, opacity: dim }}>
          {rule.when.length === 0 ? chip(tr('nothing yet'), false, 0) : rule.when.map((c, i) => chip(words(describeCondition(c, refName)), false, i))}
        </span>
        <input type="checkbox" aria-label={rule.on ? tr('Rule is on') : tr('Rule is off')} title={rule.on ? tr('On') : tr('Off')} checked={rule.on}
          style={{ width: 22, height: 22, minHeight: 0, margin: '2px 0 0', accentColor: 'var(--primary)', flex: 'none' }}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => { e.stopPropagation(); onToggle((e.currentTarget as HTMLInputElement).checked); }} />
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
        <span class="mm-muted" style={{ fontSize: 12, width: 38, flex: 'none', paddingTop: 5 }}>{tr('Then')}</span>
        <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4, flex: 1, minWidth: 0, opacity: dim }}>
          {rule.then.length === 0 ? chip(tr('nothing yet'), true, 0) : rule.then.map((a, i) => chip(words(describeAction(a, refName)), true, i))}
        </span>
      </div>
    </div>
  );
}
