/**
 * Code screen (developer mode).
 *
 *   #/code                      scripts and shaders of the game, new script / new shader
 *   #/code/<scriptId>           edit an AI or developer script (js or ts)
 *   #/code/new/<objectId>       create a developer script on that object, then open it
 *   #/code/shader               create a shader asset, then open it
 *   #/code/shader/<assetId>     edit a shader asset (vertex + fragment GLSL)
 */
import { t as tr, tn } from '@sap/shared/i18n';
import { said, saidTest } from '@/i18n/say';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { EditorState } from '@codemirror/state';
import type { Project, Script } from '@sap/mminer/core/schema';
import { clone, newAsset, newBehaviour, newScript } from '@sap/mminer/core/defaults';
import { SCRIPT_TEMPLATE, findImports } from '@sap/mminer/runtime/scripts';
import type { ScriptTestResult } from '@sap/mminer/runtime/test';
import type { ScriptCheck } from '@sap/mminer/play/check-script';
import { project, scene, setScene, update, upsertAsset, upsertScript, showToast } from '../store';
import { go, route } from '../router';
import { Button, Chip, Empty, IconButton, Label, Segmented, Sheet, StatusCard, TopBar } from '../components/ui';
import { Icon } from '../components/icons';
import { track } from '../metrics';
import { createEditor, type CodeEditor } from '../code/editor';
import { QUICK_KEYS, apiSnippets } from '../code/snippets';
import { checkScriptInFrame, scriptTest } from '../play/frame';
import { deriveSettings, settingsFrom } from '../code/settings';
import { DEFAULT_FRAGMENT, DEFAULT_VERTEX, SHADER_CONTRACT, checkGlsl, type GlslCheck } from '../code/glsl';

const EDITOR_BOX = { flex: 1, minHeight: 0, margin: '8px 16px 0', borderRadius: 12, border: '1px solid rgba(255,255,255,0.12)', background: '#120D19', overflow: 'hidden', display: 'flex', flexDirection: 'column' } as const;

export function CodeScreen({ scriptId }: { scriptId?: string }) {
  const sub = route.value.sub;
  const p = project.value;
  if (!p) return <><TopBar title={tr('Code')} left={<IconButton icon="back" label={tr('Back')} onClick={() => go('games')} />} /><div class="mm-body"><Empty>{tr('Open a game first.')}</Empty></div></>;
  if (!scriptId) return <CodeIndex />;
  if (scriptId === 'new') return <NewScript objectId={sub} />;
  if (scriptId === 'shader') return sub ? <ShaderEditor key={sub} assetId={sub} /> : <NewShader />;
  return <ScriptEditor key={scriptId} scriptId={scriptId} />;
}

// ---------- helpers ----------

/** The first object that carries this script, preferring the scene being edited. */
function hostOf(p: Project, scriptId: string, preferScene?: string | null): { sceneId: string; objectId: string } | null {
  const scenes = [...p.scenes].sort((a, b) => (a.id === preferScene ? -1 : b.id === preferScene ? 1 : 0));
  for (const s of scenes) for (const o of s.objects) if (o.behaviours.some((b) => b.kind === 'script' && b.ref === scriptId)) return { sceneId: s.id, objectId: o.id };
  return null;
}

/** Replaces the current history entry so Back never returns to a "create" route. */
function replaceRoute(hash: string) { location.replace(hash); }

function Creating({ title }: { title: string }) {
  return <><TopBar title={title} subtitle={tr('One moment')} /><div class="mm-body"><Empty>{tr('Creating…')}</Empty></div></>;
}

// ---------- #/code ----------

function CodeIndex() {
  const p = project.value!;
  const shaders = p.assets.filter((a) => a.kind === 'shader');
  return (
    <>
      <TopBar title={tr('Code')} subtitle={tr('Scripts and shaders in this game')} left={<IconButton icon="back" label={tr('Back to Logic')} onClick={() => go('logic')} />} />
      <div class="mm-body">
        <Label>{tr('Scripts')}</Label>
        {p.scripts.length === 0 ? <div class="mm-hint">{tr('No scripts yet. Describe a behaviour on an object, or start one from code.')}</div> : null}
        {p.scripts.map((s) => (
          <button key={s.id} class="mm-list-row" onClick={() => go('code', s.id)}>
            <Icon.code size={16} /><span class="name">{s.name}</span><span class="kind">{s.from === 'developer' ? tr('Developer') : tr('AI')} · {s.lang}</span><Icon.chevron size={14} />
          </button>
        ))}
        <Label>{tr('Shaders')}</Label>
        {shaders.length === 0 ? <div class="mm-hint">{tr('No shaders yet. A shader replaces the look of a primitive with your own GLSL.')}</div> : null}
        {shaders.map((a) => (
          <button key={a.id} class="mm-list-row" onClick={() => go('code', 'shader', a.id)}>
            <Icon.effect size={16} /><span class="name">{a.name}</span><span class="kind">{tr('Shader')}</span><Icon.chevron size={14} />
          </button>
        ))}
        <div class="mm-grid-2" style={{ marginTop: 6 }}>
          <Button variant="ghost" size="lg" onClick={() => go('code', 'new')}>{tr('+ New script')}</Button>
          <Button variant="ghost" size="lg" onClick={() => go('code', 'shader')}>{tr('+ New shader')}</Button>
        </div>
        <div class="mm-hint">{tr('A script made here is not on an object yet. Open the object in the Inspector to put it there, or start from the object with "+ From code".')}</div>
      </div>
    </>
  );
}

// ---------- #/code/new/<objectId> ----------

function NewScript({ objectId }: { objectId?: string }) {
  useEffect(() => {
    const s = newScript('My behaviour', 'developer', SCRIPT_TEMPLATE);
    s.imports = [];
    // The settings come from running the template's top level, in the play frame.
    void deriveSettings(s).then((settings) => {
      s.settings = settings;
      let attached = false;
      update((d) => {
        d.scripts.push(s);
        d.settings.developer = true;
        if (objectId) {
          for (const sc of d.scenes) {
            const o = sc.objects.find((x) => x.id === objectId);
            if (o) { o.behaviours.push(newBehaviour('script', s.id, s.name, {})); attached = true; break; }
          }
        }
      });
      track('script_created', { from: 'developer', attached });
      if (objectId && !attached) showToast(tr('That object is gone; the script was made on its own'), true);
      replaceRoute(`#/code/${encodeURIComponent(s.id)}`);
    });
  }, []);
  return <Creating title={tr('New developer script')} />;
}

// ---------- #/code/shader ----------

function NewShader() {
  useEffect(() => {
    const a = newAsset('My shader', 'shader', 'library', 0, { vertex: DEFAULT_VERTEX, fragment: DEFAULT_FRAGMENT, uniforms: {} });
    update((d) => { d.assets.push(a); d.settings.developer = true; });
    track('shader_created');
    replaceRoute(`#/code/shader/${encodeURIComponent(a.id)}`);
  }, []);
  return <Creating title={tr('New shader')} />;
}

// ---------- #/code/<scriptId> ----------

function ScriptEditor({ scriptId }: { scriptId: string }) {
  const p = project.value!;
  const script = p.scripts.find((s) => s.id === scriptId);
  const host = script ? hostOf(p, script.id, scene.value?.id) : null;
  const hostScene = host ? p.scenes.find((s) => s.id === host.sceneId) : undefined;
  const hostObj = host ? hostScene?.objects.find((o) => o.id === host.objectId) : undefined;

  const holder = useRef<HTMLDivElement>(null);
  const editor = useRef<CodeEditor | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lang, setLang] = useState<'js' | 'ts'>(script?.lang ?? 'js');
  const [dirty, setDirty] = useState(false);
  const [check, setCheck] = useState<ScriptCheck | null>(null);
  const [test, setTest] = useState<ScriptTestResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [apiOpen, setApiOpen] = useState(false);
  const [libNote, setLibNote] = useState<string | null>(null);
  // Refs so the debounce closure sees the latest values.
  const langRef = useRef(lang); langRef.current = lang;
  const fromRef = useRef<Script['from']>(script?.from ?? 'developer'); fromRef.current = script?.from ?? 'developer';
  const nameRef = useRef(script?.name ?? ''); nameRef.current = script?.name ?? '';

  // The check runs the script's top level, so it happens in the play frame (see play/frame.ts).
  const checkSeq = useRef(0);
  const runCheck = async (): Promise<ScriptCheck | null> => {
    const ed = editor.current;
    if (!ed) return null;
    const source = ed.getText();
    const from = fromRef.current;
    const seq = ++checkSeq.current;
    let c: ScriptCheck;
    try {
      c = await checkScriptInFrame({ from, lang: langRef.current, source, name: nameRef.current, imports: from === 'developer' ? findImports(source) : undefined });
    } catch (e) {
      c = { ok: false, error: tr`The script could not be checked: ${(e as Error).message}`, behaviours: [], settings: {} };
    }
    if (seq === checkSeq.current) setCheck(c);
    return c;
  };
  const scheduleCheck = () => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(runCheck, 600); };

  useEffect(() => {
    if (!holder.current || !script) return;
    const ed = createEditor(holder.current, {
      doc: script.source, lang: script.lang,
      onChange: () => { setDirty(true); setTest(null); scheduleCheck(); },
    });
    editor.current = ed;
    track('code_opened', { from: script.from, lang: script.lang });
    void runCheck();
    return () => { if (timer.current) clearTimeout(timer.current); ed.destroy(); editor.current = null; };
  }, [scriptId]);

  if (!script) {
    return <><TopBar title={tr('Script')} left={<IconButton icon="back" label={tr('Back to Logic')} onClick={() => go('logic')} />} /><div class="mm-body"><Empty>{tr('This script is not in the game any more.')}</Empty></div></>;
  }

  const back = () => {
    if (host) { if (host.sceneId !== scene.value?.id) setScene(host.sceneId); go('inspect', host.objectId); }
    else go('logic');
  };

  const save = async (): Promise<{ script: Script; check: ScriptCheck } | null> => {
    const ed = editor.current;
    if (!ed) return null;
    const source = ed.getText();
    const c = (await runCheck())!;
    const next: Script = { ...script, source, lang, compiled: lang === 'ts' ? c.compiled : undefined, updatedAt: Date.now() };
    if (next.from === 'developer') next.imports = findImports(source); else delete next.imports;
    if (c.ok) next.settings = settingsFrom(c.settings, script.settings);
    update((d) => {
      const i = d.scripts.findIndex((s) => s.id === next.id);
      if (i >= 0) d.scripts[i] = next; else d.scripts.push(next);
      for (const sc of d.scenes) for (const o of sc.objects) for (const b of o.behaviours) if (b.kind === 'script' && b.ref === next.id) b.name = next.name;
      if (next.from === 'developer') d.settings.developer = true;
    });
    setDirty(false);
    track('code_saved', { from: next.from, lang: next.lang, ok: c.ok });
    showToast(c.ok ? tr`${next.name} saved` : tr`${next.name} saved, with errors`, !c.ok);
    return { script: next, check: c };
  };

  const runTest = async () => {
    const saved = await save();
    if (!saved) return;
    if (!saved.check.ok) { showToast(tr('Fix the errors first'), true); return; }
    setTesting(true); setTest(null);
    let r: ScriptTestResult;
    try {
      const draft = clone(project.value!);
      const h = hostOf(draft, saved.script.id, scene.value?.id);
      const sid = h?.sceneId ?? scene.value?.id ?? draft.start;
      r = await scriptTest(draft, sid, h?.objectId ?? null, 10);
      if (!h) r = { ...r, summary: `${r.summary} The script is not on any object, so only the scene was played.` };
    } catch (e) {
      r = { ok: false, errors: [(e as Error).message], frames: 0, moved: 0, hits: 0, serves: 0, logs: [], summary: tr('The test play could not run.') };
    }
    setTest(r);
    setTesting(false);
    const latest = project.value?.scripts.find((s) => s.id === saved.script.id);
    if (latest) upsertScript({ ...latest, test: { ok: r.ok, summary: r.summary, at: Date.now() } });
    track('code_tested', { ok: r.ok });
  };

  const switchToDeveloper = () => {
    update((d) => {
      const s = d.scripts.find((x) => x.id === script.id);
      if (s) { s.from = 'developer'; s.imports = findImports(s.source); s.updatedAt = Date.now(); }
      d.settings.developer = true;
    });
    track('script_to_developer');
    showToast(tr('Now a developer script: unrestricted, flagged at export'));
    setTimeout(runCheck, 0);
  };

  const rename = () => {
    const n = prompt(tr('Script name'), script.name)?.trim();
    if (!n || n === script.name) return;
    update((d) => {
      const s = d.scripts.find((x) => x.id === script.id);
      if (s) s.name = n;
      for (const sc of d.scenes) for (const o of sc.objects) for (const b of o.behaviours) if (b.kind === 'script' && b.ref === script.id) b.name = n;
    });
    setTimeout(runCheck, 0);
  };

  const changeLang = (v: 'js' | 'ts') => {
    if (v === lang) return;
    setLang(v);
    editor.current?.setLang(v);
    setDirty(true);
    setTimeout(runCheck, 0);
  };

  const insertTemplate = () => {
    const ed = editor.current;
    if (!ed) return;
    if (ed.isEmpty() || confirm(tr('Replace the code with the template?'))) { ed.setText(SCRIPT_TEMPLATE); ed.focus(); }
  };

  const subtitle = `${script.from === 'ai' ? tr('AI script') : tr('Developer script')} · ${lang}${dirty ? tr(' · unsaved') : ''}`;
  const settingCount = check?.ok ? Object.keys(check.settings).length : 0;

  return (
    <>
      <TopBar title={script.name} subtitle={subtitle}
        left={<IconButton icon="back" label={host ? tr('Back to the inspector') : tr('Back to Logic')} onClick={back} />}
        right={<>
          <IconButton icon="edit" label={tr('Rename')} size={18} onClick={rename} />
          <Button variant="ghost" size="sm" onClick={() => void runTest()} disabled={testing}>{tr('Test')}</Button>
          <Button variant="primary" size="sm" onClick={() => save()}>{tr('Save')}</Button>
        </>} />
      <div class="mm-row" style={{ padding: '8px 16px 0', flex: 'none' }}>
        <div style={{ width: 110, flex: 'none' }}><Segmented<'js' | 'ts'> value={lang} onChange={changeLang} options={[{ value: 'js', label: 'js' }, { value: 'ts', label: 'ts' }]} /></div>
        <div class="grow mm-hint" style={{ lineHeight: 1.35 }}>
          {hostObj ? <>{tr('On')} <b style={{ color: 'var(--text)' }}>{hostObj.name}</b>{hostScene && p.scenes.length > 1 ? ` · ${hostScene.name}` : ''}</> : tr('Not on any object yet')}
          {script.from === 'developer' ? tr(' · unrestricted, flagged at export') : tr(' · engine API only')}
        </div>
      </div>
      <div ref={holder} style={EDITOR_BOX} />
      <div style={{ flex: 'none', padding: '8px 16px 0', display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 150, overflowY: 'auto' }}>
        {testing ? <StatusCard kind="warn" title={tr('Testing.')} text={tr('Playing 10 seconds headlessly to check for errors.')} /> : null}
        {!testing && test ? <StatusCard kind={test.ok ? 'ok' : 'bad'} title={test.ok ? tr('Test play ran.') : tr('Test play had errors.')} text={test.ok ? saidTest(test.summary) : `${saidTest(test.errors[0] ?? '')} ${saidTest(test.summary)}`} /> : null}
        {!testing && !test && check?.policy ? (
          <>
            <StatusCard kind="bad" title={tr('AI scripts may only use the engine API.')} text={tr`Switch to a developer script to use anything else. (${said(check.policy)})`} />
            <Button variant="accent" size="sm" block onClick={switchToDeveloper}>{tr('Switch to developer script')}</Button>
          </>
        ) : null}
        {!testing && !test && !check?.policy && check?.error ? <StatusCard kind="bad" title={tr('Does not compile.')} text={check.error} /> : null}
        {!testing && !test && check?.ok ? <StatusCard kind="ok" title={tr('Compiles.')} text={`${check.behaviours[0]} · ${tn(settingCount, '{n} setting', '{n} settings')}${check.behaviours.length > 1 ? tr` · ${check.behaviours.length} behaviours, the one named like the script runs` : ''}`} /> : null}
        {libNote ? <StatusCard kind="warn" title={tr('Library.')} text={libNote} /> : null}
      </div>
      <Toolbar editor={() => editor.current} extra={<>
        <Button size="sm" variant="ghost" onClick={() => setApiOpen(true)}>{tr('API')}</Button>
        <Button size="sm" variant="ghost" onClick={insertTemplate}>{tr('Template')}</Button>
      </>} />
      {apiOpen ? <ApiSheet onInsert={(t) => { editor.current?.insert(t); setApiOpen(false); }} onClose={() => setApiOpen(false)} /> : null}
    </>
  );
}

// ---------- #/code/shader/<assetId> ----------

type ShaderTab = 'vertex' | 'fragment';

function uniformsToText(u: unknown): string {
  if (!u || typeof u !== 'object') return '';
  return Object.entries(u as Record<string, unknown>).map(([k, v]) => `${k} = ${Array.isArray(v) ? v.join(' ') : String(v)}`).join('\n');
}

function parseUniforms(text: string): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*([A-Za-z_]\w*)\s*[=:]\s*(.+)$/);
    if (!m) continue;
    const nums = m[2].split(/[\s,]+/).filter(Boolean).map(Number);
    if (nums.length > 0 && nums.length <= 16 && nums.every((n) => Number.isFinite(n))) out[m[1]] = nums;
  }
  return out;
}

function ShaderEditor({ assetId }: { assetId: string }) {
  const p = project.value!;
  const asset = p.assets.find((a) => a.id === assetId && a.kind === 'shader');
  const holder = useRef<HTMLDivElement>(null);
  const editor = useRef<CodeEditor | null>(null);
  const hidden = useRef<EditorState | null>(null);
  const texts = useRef<Record<ShaderTab, string>>({ vertex: '', fragment: '' });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [tab, setTab] = useState<ShaderTab>('fragment');
  const tabRef = useRef(tab); tabRef.current = tab;
  const [dirty, setDirty] = useState(false);
  const [check, setCheck] = useState<GlslCheck | null | undefined>(undefined);
  const [inputsOpen, setInputsOpen] = useState(false);
  const [uniformText, setUniformText] = useState(() => uniformsToText(asset?.meta.uniforms));

  const runCheck = () => setCheck(checkGlsl(texts.current.vertex, texts.current.fragment));

  useEffect(() => {
    if (!holder.current || !asset) return;
    const meta = asset.meta as { vertex?: unknown; fragment?: unknown };
    texts.current = {
      vertex: typeof meta.vertex === 'string' ? meta.vertex : DEFAULT_VERTEX,
      fragment: typeof meta.fragment === 'string' ? meta.fragment : DEFAULT_FRAGMENT,
    };
    const ed = createEditor(holder.current, {
      doc: texts.current.fragment, lang: 'glsl',
      onChange: (t) => { texts.current[tabRef.current] = t; setDirty(true); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(runCheck, 600); },
    });
    editor.current = ed;
    hidden.current = ed.createState(texts.current.vertex, 'glsl');
    track('shader_opened');
    runCheck();
    return () => { if (timer.current) clearTimeout(timer.current); ed.destroy(); editor.current = null; };
  }, [assetId]);

  if (!asset) {
    return <><TopBar title={tr('Shader')} left={<IconButton icon="back" label={tr('Back to Assets')} onClick={() => go('assets')} />} /><div class="mm-body"><Empty>{tr('This shader is not in the game any more.')}</Empty></div></>;
  }

  const users = p.scenes.reduce((n, s) => n + s.objects.filter((o) => o.render?.material?.shader === asset.id).length, 0);

  const switchTab = (t: ShaderTab) => {
    const ed = editor.current;
    if (t === tab || !ed || !hidden.current) return;
    hidden.current = ed.swapState(hidden.current);
    setTab(t);
  };

  const save = () => {
    upsertAsset({ ...asset, meta: { ...asset.meta, vertex: texts.current.vertex, fragment: texts.current.fragment, uniforms: parseUniforms(uniformText) } });
    setDirty(false);
    track('shader_saved');
    showToast(users > 0 ? tr`${asset.name} saved` : tr`${asset.name} saved. Pick it in Inspector › Look › Shader on a primitive`);
  };

  const rename = () => {
    const n = prompt(tr('Shader name'), asset.name)?.trim();
    if (n && n !== asset.name) upsertAsset({ ...asset, name: n });
  };

  return (
    <>
      <TopBar title={asset.name} subtitle={tr`Shader · GLSL${dirty ? tr(' · unsaved') : ''}`}
        left={<IconButton icon="back" label={tr('Back to Assets')} onClick={() => go('assets')} />}
        right={<>
          <IconButton icon="edit" label={tr('Rename')} size={18} onClick={rename} />
          <Button variant="primary" size="sm" onClick={save}>{tr('Save')}</Button>
        </>} />
      <div class="mm-row" style={{ padding: '8px 16px 0', flex: 'none' }}>
        <div style={{ width: 170, flex: 'none' }}><Segmented<ShaderTab> value={tab} onChange={switchTab} options={[{ value: 'vertex', label: tr('Vertex') }, { value: 'fragment', label: tr('Fragment') }]} /></div>
        <div class="grow mm-hint" style={{ lineHeight: 1.35 }}>{users > 0 ? tn(users, 'On {n} object', 'On {n} objects') : tr('Not on any object yet')}{tr(' · uTime moves it')}</div>
      </div>
      <div ref={holder} style={EDITOR_BOX} />
      <div style={{ flex: 'none', padding: '8px 16px 0', display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 150, overflowY: 'auto' }}>
        {check === null ? <StatusCard kind="warn" title={tr('No WebGL2 here.')} text={tr('The shader is checked when it plays.')} /> : null}
        {check && check.ok ? <StatusCard kind="ok" title={tr('Shader compiles.')} text={tr('Pick this shader in Inspector › Look › Shader on a primitive.')} /> : null}
        {check && !check.ok ? <StatusCard kind="bad" title={tr('Shader error.')} text={check.errors.join(' · ')} /> : null}
      </div>
      <Toolbar editor={() => editor.current} extra={<Button size="sm" variant="ghost" onClick={() => setInputsOpen(true)}>{tr('Inputs')}</Button>} />
      {inputsOpen ? (
        <Overlay onClose={() => setInputsOpen(false)}>
          <div class="mm-row"><div class="mm-sheet-title grow">{tr('What a shader can use')}</div><IconButton icon="close" label={tr('Close')} onClick={() => setInputsOpen(false)} /></div>
          <Label>{tr('Attributes (vertex shader)')}</Label>
          <div class="mm-mono">{SHADER_CONTRACT.attributes.join('\n')}</div>
          <Label>{tr('Uniforms the engine fills')}</Label>
          <div class="mm-mono">{SHADER_CONTRACT.uniforms.join('\n')}</div>
          <Label>{tr('Output')}</Label>
          <div class="mm-mono">{SHADER_CONTRACT.output} = vec4(r, g, b, a);{'\n'}{tr('No #version or precision line: the engine adds them.')}</div>
          <Label>{tr('Your numbers (set once, one per line)')}</Label>
          <textarea rows={3} value={uniformText} placeholder={'uColor = 1 0.5 0\nuSpeed = 2'} style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }} onInput={(e) => { setUniformText((e.currentTarget as HTMLTextAreaElement).value); setDirty(true); }} />
          <div class="mm-hint">{tr('Declare them in the shader as uniform float / vec2 / vec3 / vec4 with the same name. Saved with the shader.')}</div>
          <Button variant="primary" block onClick={() => setInputsOpen(false)}>{tr('Done')}</Button>
        </Overlay>
      ) : null}
    </>
  );
}

// ---------- shared pieces ----------

function Toolbar({ editor, extra }: { editor: () => CodeEditor | null; extra?: preact.ComponentChildren }) {
  const keepFocus = (e: Event) => e.preventDefault();
  return (
    <div style={{ flex: 'none', borderTop: '1px solid var(--line)', background: 'var(--bg)', padding: '6px 8px calc(6px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div class="mm-chips" style={{ paddingBottom: 0 }}>
        {QUICK_KEYS.map((k) => (
          <button key={k.label} class="mm-chip" style={{ minWidth: 38, height: 36, justifyContent: 'center', fontFamily: 'var(--font-mono)', fontSize: 13, padding: '0 10px' }}
            onMouseDown={keepFocus} onClick={() => editor()?.insert(k.insert)}>{k.label}</button>
        ))}
      </div>
      <div class="mm-row" style={{ gap: 6 }}>
        <IconButton icon="undo" label={tr('Undo')} variant="surface" size={18} onClick={() => editor()?.undo()} />
        <IconButton icon="redo" label={tr('Redo')} variant="surface" size={18} onClick={() => editor()?.redo()} />
        <Button size="sm" onClick={() => editor()?.indent()}>{tr('Indent')}</Button>
        <span class="grow" />
        {extra}
      </div>
    </div>
  );
}

function Overlay({ children, onClose }: { children: preact.ComponentChildren; onClose: () => void }) {
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 20, background: 'rgba(0,0,0,0.45)', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ maxHeight: '78%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <Sheet style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto' }}>{children}</Sheet>
      </div>
    </div>
  );
}

function ApiSheet({ onInsert, onClose }: { onInsert: (text: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const groups = apiSnippets();
  return (
    <Overlay onClose={onClose}>
      <div class="mm-row"><div class="mm-sheet-title grow">{tr('Engine API')}</div><IconButton icon="close" label={tr('Close')} onClick={onClose} /></div>
      <input placeholder={tr('Search: runTo, score, sound…')} value={q} onInput={(e) => setQ((e.currentTarget as HTMLInputElement).value)} />
      <div class="mm-hint">{tr('Tap a snippet to put it at the cursor. Inside handlers, settings are this.name.')}</div>
      {groups.map((g) => {
        const rows = g.rows.filter((r) => !needle || r.text.toLowerCase().includes(needle));
        if (rows.length === 0) return null;
        return (
          <div key={g.title} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Label>{g.title}</Label>
            {rows.map((r) => (
              <div key={r.text} class="mm-card" style={{ gap: 6, padding: '8px 10px', background: '#120D19' }}>
                <div class="mm-mono" style={{ color: 'var(--muted)' }}>{r.text}</div>
                <div class="mm-chips" style={{ flexWrap: 'wrap' }}>
                  {r.inserts.map((ins) => <Chip key={ins} accent onClick={() => onInsert(ins)}><span style={{ fontFamily: 'var(--font-mono)', fontWeight: 500 }}>{ins.split('\n')[0].replace(/\s*\{$/, '')}</span></Chip>)}
                </div>
              </div>
            ))}
          </div>
        );
      })}
      {groups.every((g) => g.rows.every((r) => needle && !r.text.toLowerCase().includes(needle))) ? <Empty>{tr`Nothing matches "${q}".`}</Empty> : null}
    </Overlay>
  );
}
