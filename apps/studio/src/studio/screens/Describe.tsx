import { t as tr } from '@sap/shared/i18n';
import { named, saidTest } from '@/i18n/say';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { BehaviourRef, Script, SettingDef } from '@sap/mminer/core/schema';
import { clone, newBehaviour, newScript } from '@sap/mminer/core/defaults';
import { builtinDefaults, BUILTINS } from '@sap/mminer/runtime/builtins';
import type { ScriptTestResult } from '@sap/mminer/runtime/test';
import { scriptInfoOf, scriptTest } from '../play/frame';
import { aiHealth, behaviourRequest, writeBehaviour } from '@/ai/client';
import type { BehaviourResponse } from '@/ai/types';
import { project, scene, sceneId, select, update, undo, canUndo, aiMode, quotaLeft, showToast } from '../store';
import { go } from '../router';
import { Button, Chip, IconButton, Label, Range, StatusCard, TopBar } from '../components/ui';
import { track } from '../metrics';
import { accountsOn } from '../account';

type Phase = 'idle' | 'writing' | 'testing' | 'ready';

export function DescribeScreen({ objectId, scriptId }: { objectId: string; scriptId?: string }) {
  const p = project.value;
  const s = scene.value;
  const o = s?.objects.find((x) => x.id === objectId);
  const existing = scriptId && scriptId !== 'new' ? p?.scripts.find((x) => x.id === scriptId) : undefined;
  const existingRef = existing ? o?.behaviours.find((b) => b.kind === 'script' && b.ref === existing.id) : undefined;

  const [words, setWords] = useState(existing?.words ?? '');
  const [phase, setPhase] = useState<Phase>(existing ? 'ready' : 'idle');
  const [result, setResult] = useState<BehaviourResponse | null>(existing ? { name: existing.name, steps: existing.steps ?? [], settings: existing.settings, source: existing.source, notes: existing.notes ?? [], from: 'claude' } : null);
  const [values, setValues] = useState<Record<string, number | string | boolean>>(existingRef?.settings ?? {});
  const [test, setTest] = useState<ScriptTestResult | null>(null);
  const [tuneOpen, setTuneOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [rewrites, setRewrites] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const recog = useRef<{ stop(): void } | null>(null);

  useEffect(() => { if (!existing) area.current?.focus(); }, []);
  // One bad moment of the line turns the AI off for the whole visit: it is looked for again here, as the hint below says.
  useEffect(() => { if (aiMode.peek() === 'offline') void aiHealth(); }, []);

  if (!p || !s || !o) return <><TopBar title={tr('Describe a behaviour')} left={<IconButton icon="back" label={tr('Back')} onClick={() => go('scene')} />} /><div class="mm-body"><div class="mm-empty">{tr('Select an object first.')}</div></div></>;

  const neededBuiltins = (r: BehaviourResponse) => (r.needsBuiltins ?? []).filter((b) => BUILTINS[b] && !o.behaviours.some((x) => x.kind === 'builtin' && x.ref === b));

  const write = async () => {
    const text = words.trim();
    if (!text) { area.current?.focus(); return; }
    setPhase('writing'); setError(null); setTest(null);
    track('ai_asked', { offline: aiMode.value === 'offline' });
    const previous = result && rewrites > 0 ? { source: result.source, words: existing?.words } : undefined;
    let r: Awaited<ReturnType<typeof writeBehaviour>>;
    try { r = await writeBehaviour(behaviourRequest(p, s, o, text, previous)); } catch (e) {
      // Signed out, the day's AI used up, or the AI unreachable: say so and keep the words for a retry.
      showToast((e as Error).message, true);
      setPhase(result ? 'ready' : 'idle');
      return;
    }
    // Make sure it compiles under the AI policy; retry once with the error if not.
    let compiled = await checkAi(r.source, r.name);
    if (compiled.error && r.from === 'claude') {
      try {
        r = await writeBehaviour(behaviourRequest(p, s, o, text, { source: r.source, error: compiled.error }));
        compiled = await checkAi(r.source, r.name);
      } catch { /* the fix could not be asked for: show the first try and its error */ }
    }
    if (compiled.error) setError(compiled.error);
    setResult(r);
    const initial: Record<string, number | string | boolean> = {};
    for (const st of r.settings) initial[st.key] = st.value;
    setValues(initial);
    setPhase('testing');
    try {
      const t = await runHeadless(r, initial);
      setTest(t);
      if (!t.ok && r.from === 'claude' && t.errors.length > 0 && !compiled.error) {
        // One retry with the runtime error, then show whatever we have.
        const r2 = await writeBehaviour(behaviourRequest(p, s, o, text, { source: r.source, error: t.errors[0] }));
        const c2 = await checkAi(r2.source, r2.name);
        if (!c2.error) {
          const init2: Record<string, number | string | boolean> = {}; for (const st of r2.settings) init2[st.key] = st.value;
          const t2 = await runHeadless(r2, init2);
          if (t2.ok || t2.errors.length < t.errors.length) { setResult(r2); setValues(init2); setTest(t2); }
        }
      }
    } catch (e) { setTest({ ok: false, errors: [(e as Error).message], frames: 0, moved: 0, hits: 0, serves: 0, logs: [], summary: tr('The test play could not run.') }); }
    setPhase('ready');
    if (result) setRewrites((n) => n + 1);
  };

  /** Compiles an AI behaviour under the AI policy, in the play frame. */
  async function checkAi(source: string, name: string): Promise<{ error?: string }> {
    try { return await scriptInfoOf({ source, from: 'ai', lang: 'js', name }); } catch (e) { return { error: tr`It could not be checked: ${(e as Error).message}` }; }
  }

  async function runHeadless(r: BehaviourResponse, vals: Record<string, number | string | boolean>): Promise<ScriptTestResult> {
    const draft = clone(p!);
    const sc = draft.scenes.find((x) => x.id === s!.id)!;
    const obj = sc.objects.find((x) => x.id === o!.id)!;
    const script = existing ? { ...clone(existing), source: r.source, name: r.name, settings: r.settings } : newScript(r.name, 'ai', r.source);
    script.settings = r.settings;
    if (!existing) draft.scripts.push(script); else draft.scripts = draft.scripts.map((x) => (x.id === script.id ? script : x));
    for (const b of neededBuiltins(r)) obj.behaviours.push(newBehaviour('builtin', b, BUILTINS[b].label, builtinDefaults(b)));
    const ref = obj.behaviours.find((b) => b.kind === 'script' && b.ref === script.id);
    if (ref) ref.settings = vals; else obj.behaviours.push(newBehaviour('script', script.id, script.name, vals));
    return scriptTest(draft, sc.id, obj.id, 20);
  }

  const keep = () => {
    if (!result) return;
    const r = result;
    update((d) => {
      const sc = d.scenes.find((x) => x.id === s.id)!;
      const obj = sc.objects.find((x) => x.id === o.id)!;
      let script: Script;
      if (existing) {
        script = d.scripts.find((x) => x.id === existing.id)!;
        script.source = r.source; script.name = r.name; script.words = words.trim() || script.words; script.steps = r.steps; script.settings = r.settings; script.notes = r.notes; script.updatedAt = Date.now();
      } else {
        script = newScript(r.name, 'ai', r.source);
        script.words = words.trim(); script.steps = r.steps; script.settings = r.settings; script.notes = r.notes;
        d.scripts.push(script);
      }
      if (test) script.test = { ok: test.ok, summary: test.summary, at: Date.now() };
      for (const b of neededBuiltins(r)) obj.behaviours.push(newBehaviour('builtin', b, BUILTINS[b].label, builtinDefaults(b)));
      const ref = obj.behaviours.find((b) => b.kind === 'script' && b.ref === script.id) as BehaviourRef | undefined;
      if (ref) { ref.settings = { ...values }; ref.name = script.name; ref.on = true; }
      else obj.behaviours.push(newBehaviour('script', script.id, script.name, { ...values }));
    });
    track('ai_kept', { rewrites, offline: r.from === 'offline' });
    window.dispatchEvent(new CustomEvent('mm-coach', { detail: 'described' }));
    showToast(tr`${r.name} is on ${o.name}`);
    select(o.id);
    go('inspect', o.id);
  };

  const say = () => {
    const W = window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike; SpeechRecognition?: new () => SpeechRecognitionLike };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) { showToast(tr('Voice input is not available in this browser'), true); return; }
    if (listening) { recog.current?.stop(); setListening(false); return; }
    const rec = new Ctor();
    rec.lang = navigator.language || 'en-US'; rec.interimResults = true; rec.continuous = false;
    rec.onresult = (e) => { let t = ''; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; setWords(t); };
    rec.onend = () => setListening(false);
    rec.onerror = () => { setListening(false); showToast(tr('Could not hear you'), true); };
    recog.current = rec; setListening(true); rec.start();
  };

  const busy = phase === 'writing' || phase === 'testing';
  const numericSettings = (result?.settings ?? []).filter((st): st is SettingDef => typeof (values[st.key] ?? st.value) === 'number');

  return (
    <>
      <TopBar title={result?.name ?? tr('New behaviour')} subtitle={tr`Behaviour on ${o.name} · ${result ? (result.from === 'offline' ? tr('written offline') : tr('written by mMiner')) : tr('in your words')}`}
        left={<IconButton icon="back" label={tr('Back to the inspector')} onClick={() => go('inspect', o.id)} />}
        right={<Button variant="ghost" size="sm" onClick={undo} disabled={!canUndo.value}>{tr('Undo')}</Button>} />
      <div class="mm-body">
        <label class="mm-label" for="words">{tr('In your words')}</label>
        <textarea id="words" ref={area} rows={4} value={words} placeholder={tr`e.g. ${o.name} runs to where the shuttle will land and hits it back to the far corner. Sometimes it misses.`}
          style={{ borderColor: 'var(--accent-line)', fontSize: 14, lineHeight: 1.45, padding: 12, resize: 'none' }}
          onInput={(e) => setWords((e.currentTarget as HTMLTextAreaElement).value)} />
        <div class="mm-grid-2">
          <Button variant="primary" onClick={() => void write()} disabled={busy || !words.trim()}>{busy ? (phase === 'writing' ? tr('Writing…') : tr('Testing…')) : result ? tr('Rewrite the script') : tr('Write the script')}</Button>
          <Button variant="ghost" icon="mic" onClick={say}>{listening ? tr('Listening…') : tr('Say it instead')}</Button>
        </div>
        <div class="mm-hint">{aiMode.value === 'offline' ? (accountsOn() ? tr('The AI is not answering. Until it does, the offline writer matches common sentences.') : tr('No AI service connected: the offline writer matches common sentences. Add an API key in .env for full writing.')) : aiMode.value === 'claude' ? tr`AI writing is on · ${quotaLeft.value ?? '…'} left today` : tr('Checking the AI service…')}</div>

        {result ? (
          <>
            <Label>{tr('What mMiner understood')}</Label>
            <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, lineHeight: 1.4 }}>
              {result.steps.map((st, i) => <li key={i}>{st}</li>)}
            </ol>
            {result.settings.length > 0 ? (
              <div class="mm-chips">
                {result.settings.map((st) => <Chip key={st.key} accent onClick={() => setTuneOpen(!tuneOpen)}>{st.label} {typeof values[st.key] === 'boolean' ? (values[st.key] ? tr('on') : tr('off')) : `${values[st.key] ?? st.value}${st.unit ? ` ${st.unit}` : ''}`}</Chip>)}
                <Chip muted onClick={() => setTuneOpen(!tuneOpen)}>{tr('Settings it exposed · tap to tune')}</Chip>
              </div>
            ) : null}
            {tuneOpen ? (
              <div class="mm-card mm-fade-in" style={{ gap: 6 }}>
                {numericSettings.map((st) => <Range key={st.key} label={st.label} value={Number(values[st.key] ?? st.value)} min={st.min ?? 0} max={st.max ?? Math.max(10, Number(st.value) * 2)} step={st.step ?? 0.05} unit={st.unit} onChange={(v) => setValues({ ...values, [st.key]: v })} />)}
                {numericSettings.length === 0 ? <div class="mm-hint">{tr('Nothing numeric to tune.')}</div> : null}
              </div>
            ) : null}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {phase === 'testing' ? <StatusCard kind="warn" title={tr('Testing.')} text={tr('Playing 20 seconds headlessly to check for errors.')} /> : null}
              {error ? <StatusCard kind="bad" title={tr('The script does not compile.')} text={saidTest(error)} /> : null}
              {test && !error ? <StatusCard kind={test.ok ? 'ok' : 'bad'} title={test.ok ? tr('Script runs.') : tr('Script has errors.')} text={test.ok ? saidTest(test.summary) : `${saidTest(test.errors[0] ?? '')} ${saidTest(test.summary)}`} /> : null}
              {result.notes.map((n, i) => <StatusCard key={i} kind="warn" title={tr('One thing to know.')} text={n} />)}
              {neededBuiltins(result).length > 0 ? <StatusCard kind="warn" title={tr('Needs a built-in.')} text={tr`${neededBuiltins(result).map((b) => named(BUILTINS[b].label, 'behaviour')).join(', ')} will be added to ${o.name} when you keep it.`} /> : null}
            </div>
            <div class="mm-card" style={{ background: '#120D19', padding: 0, overflow: 'hidden' }}>
              <div class="mm-row" style={{ padding: '6px 6px 6px 12px' }}><span class="mm-label">{tr('The script · optional')}</span><span class="grow" /><Button variant="ghost" size="xs" icon="code" onClick={() => { track('ai_edit_code'); if (existing) go('code', existing.id); else { keepSilently(); } }}>{tr('Edit code')}</Button></div>
              <pre class="mm-mono" style={{ margin: 0, padding: '0 12px 10px', maxHeight: 220, overflow: 'auto' }}>{result.source}</pre>
            </div>
            <Button variant="primary" size="lg" block onClick={keep} disabled={busy || !!error}>{tr`Keep it on ${o.name}`}</Button>
          </>
        ) : phase === 'writing' ? <StatusCard kind="warn" title={tr('Writing.')} text={tr('mMiner is writing the script against the engine API.')} /> : (
          <div class="mm-card" style={{ gap: 8 }}>
            <div style={{ fontWeight: 600 }}>{tr('Things people write')}</div>
            {EXAMPLE_SENTENCES(o.name).map((ex) => <button key={ex} class="mm-list-row" style={{ minHeight: 40, padding: '6px 8px' }} onClick={() => setWords(ex)}><span class="name" style={{ whiteSpace: 'normal' }}>{ex}</span></button>)}
          </div>
        )}
      </div>
    </>
  );

  function keepSilently() {
    if (!result) return;
    const r = result;
    let newId = '';
    update((d) => {
      const sc = d.scenes.find((x) => x.id === s!.id)!;
      const obj = sc.objects.find((x) => x.id === o!.id)!;
      const script = newScript(r.name, 'ai', r.source);
      script.words = words.trim(); script.steps = r.steps; script.settings = r.settings; script.notes = r.notes;
      d.scripts.push(script);
      for (const b of neededBuiltins(r)) obj.behaviours.push(newBehaviour('builtin', b, BUILTINS[b].label, builtinDefaults(b)));
      obj.behaviours.push(newBehaviour('script', script.id, script.name, { ...values }));
      newId = script.id;
    });
    go('code', newId);
  }
}

const EXAMPLE_SENTENCES = (name: string) => [
  tr`${name} runs to where the shuttle will land and hits it to the far corner. Sometimes it misses.`,
  tr`${name} follows the player and stops one metre away.`,
  tr`${name} spins slowly all the time.`,
  tr`When tapped, ${name} jumps and plays a sound.`,
  tr`${name} gets slower when the rally lasts more than 12 hits.`,
  tr`Every 2 seconds, ${name} spawns a Coin nearby.`,
];

interface SpeechRecognitionLike {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null; onerror: (() => void) | null;
  start(): void; stop(): void;
}

export { sceneId };
