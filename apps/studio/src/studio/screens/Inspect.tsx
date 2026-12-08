import { useState } from 'preact/hooks';
import type { BehaviourRef, CharacterPreset, PrimitiveShape, SceneObject, SynthPreset } from '@sap/mminer/core/schema';
import { newBehaviour } from '@sap/mminer/core/defaults';
import { BUILTINS, builtinsFor, builtinDefaults } from '@sap/mminer/runtime/builtins';
import { BEHAVIOUR_CATEGORIES, BEHAVIOUR_PRESETS } from '@sap/mminer/runtime/behaviour-presets';
import { PRESETS } from '@sap/mminer/runtime/characters';
import { libraryCharacter } from '@sap/mminer/library/characters';
import { project, scene, select, updateObject, removeObject, duplicateObject, updateBehaviour, removeBehaviour, attachBehaviour, showToast } from '../store';
import { go } from '../router';
import { Button, Chip, IconButton, Label, NumberField, Range, Segmented, Toggle, TopBar } from '../components/ui';
import { Icon, KIND_COLOR, KIND_ICON } from '../components/icons';
import { describeKind, focusInScene } from './Scene';
import { track } from '../metrics';
import { AnimPreview, AnimationsSection } from './inspect-anim';

type Tab = 'transform' | 'behaviours' | 'physics' | 'look';

export function InspectScreen({ id }: { id: string }) {
  const p = project.value;
  const s = scene.value;
  const o = s?.objects.find((x) => x.id === id);
  const [tab, setTab] = useState<Tab>('behaviours');
  const [library, setLibrary] = useState(false);
  const [menu, setMenu] = useState(false);
  const [tuning, setTuning] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ clip: string; nonce: number }>({ clip: '', nonce: 0 });

  if (!p || !s || !o) return <><TopBar title="Nothing selected" left={<IconButton icon="back" label="Back to the scene" onClick={() => go('scene')} />} /><div class="mm-body"><div class="mm-empty">This object is not in the scene any more.</div></div></>;

  const edit = (fn: (x: SceneObject) => void, label = '') => updateObject(o.id, fn, label);
  const rename = () => { const n = prompt('Name', o.name); if (n && n.trim()) edit((x) => { x.name = n.trim(); }); };
  const KindIcon = Icon[KIND_ICON[o.kind] ?? 'primitive'];

  return (
    <>
      <TopBar title={o.name} subtitle={`${o.kind[0].toUpperCase() + o.kind.slice(1)} · in ${s.name}`}
        left={<IconButton icon="back" label="Back to the scene" onClick={() => { select(o.id); go('scene'); }} />}
        right={<>
          <Button variant="ghost" size="sm" onClick={() => { const c = duplicateObject(o.id); if (c) go('inspect', c.id); }}>Duplicate</Button>
          <IconButton icon="more" label="More" onClick={() => setMenu(!menu)} />
        </>} />
      {menu ? (
        <div class="mm-card mm-fade-in" style={{ margin: '8px 16px 0', gap: 2 }}>
          <button class="mm-list-row" onClick={() => { setMenu(false); rename(); }}><Icon.edit size={16} /><span class="name">Rename</span></button>
          <button class="mm-list-row" onClick={() => { setMenu(false); select(o.id); go('scene'); setTimeout(() => focusInScene(o.id), 50); }}><Icon.scene size={16} /><span class="name">Show in the scene</span></button>
          <button class="mm-list-row" onClick={() => { setMenu(false); edit((x) => { x.visible = !x.visible; }); }}>{o.visible ? <Icon.eyeOff size={16} /> : <Icon.eye size={16} />}<span class="name">{o.visible ? 'Hide in play' : 'Show in play'}</span></button>
          <button class="mm-list-row" onClick={() => { setMenu(false); edit((x) => { x.locked = !x.locked; }); }}><Icon.link size={16} /><span class="name">{o.locked ? 'Unlock' : 'Lock'}</span></button>
          <button class="mm-list-row" style={{ color: 'var(--red-text)' }} onClick={() => { setMenu(false); if (confirm(`Remove ${o.name}?`)) { removeObject(o.id); go('scene'); } }}><Icon.trash size={16} /><span class="name">Remove from the scene</span></button>
        </div>
      ) : null}
      {preview.clip ? <AnimPreview obj={o} clip={preview.clip} nonce={preview.nonce} /> : <div style={{ height: 110, flex: 'none', position: 'relative', overflow: 'hidden', background: 'linear-gradient(#8CC1EC 0 45%, #2E9B62 45% 100%)' }}>
        <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 44, height: 44, borderRadius: 12, background: KIND_COLOR[o.kind] ?? '#A6ACB8', color: '#14161B', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><KindIcon size={24} /></div>
        <div style={{ position: 'absolute', left: 10, bottom: 8, padding: '4px 8px', borderRadius: 8, background: 'rgba(20,22,27,0.85)', fontSize: 11, color: 'var(--muted)' }}>{describeKind(o)}</div>
        <button class="mm-btn is-xs" style={{ position: 'absolute', right: 8, bottom: 8, background: 'rgba(20,22,27,0.85)' }} onClick={() => { select(o.id); go('scene'); setTimeout(() => focusInScene(o.id), 50); }}>Show in scene</button>
      </div>}
      <div style={{ padding: '10px 16px 0' }}>
        <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'transform', label: 'Transform' }, { value: 'behaviours', label: 'Behaviours' }, { value: 'physics', label: 'Physics' }, { value: 'look', label: 'Look' }]} />
      </div>
      <div class="mm-body">
        {tab === 'transform' ? <TransformTab o={o} edit={edit} /> : null}
        {tab === 'behaviours' ? (
          <>
            {o.behaviours.length === 0 ? <div class="mm-empty">No behaviours yet.</div> : null}
            {o.behaviours.map((b) => <BehaviourCard key={b.id} o={o} b={b} tuning={tuning === b.id} onTune={() => setTuning(tuning === b.id ? null : b.id)} />)}
            <div class="mm-grid-2" style={{ marginTop: 4 }}>
              <Button variant="ghost" size="lg" onClick={() => setLibrary(!library)}>+ From library</Button>
              <Button variant="primary" size="lg" icon="sparkle" onClick={() => go('describe', o.id, 'new')}>+ In my words</Button>
            </div>
            {p.settings.developer ? <Button variant="ghost" size="sm" block icon="code" onClick={() => go('code', 'new', o.id)}>+ From code (developer script)</Button> : null}
            {library ? <BehaviourLibrary o={o} onClose={() => setLibrary(false)} /> : null}
          </>
        ) : null}
        {tab === 'physics' ? <PhysicsTab o={o} edit={edit} mode={s.mode ?? p.mode} /> : null}
        {tab === 'look' ? <LookTab o={o} edit={edit} /> : null}
        {tab === 'look' && (o.kind === 'character' || o.kind === 'model') ? <AnimationsSection o={o} previewing={preview.clip} onPreview={(clip) => setPreview({ clip, nonce: preview.nonce + 1 })} /> : null}
      </div>
    </>
  );
}

const KINDS_CHIP = 'Engine kinds';

/** The behaviour library: 500 named presets (and the raw engine kinds), searchable by words and category. */
function BehaviourLibrary({ o, onClose }: { o: SceneObject; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('All');
  const [limit, setLimit] = useState(40);
  const fits = (base: string) => { const d = BUILTINS[base]; return !!d && (d.applies === 'any' || d.applies.includes(o.kind)); };
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (...texts: string[]) => words.every((w) => texts.some((t) => t.toLowerCase().includes(w)));
  const presets = BEHAVIOUR_PRESETS.filter((p) => fits(p.base) && (cat === 'All' || cat === p.category) && hit(p.name, p.about, p.category, BUILTINS[p.base].label, ...p.tags));
  const kinds = cat === 'All' || cat === KINDS_CHIP ? builtinsFor(o.kind).filter((d) => hit(d.label, d.about, d.id)) : [];
  const cats = BEHAVIOUR_CATEGORIES.filter((c) => BEHAVIOUR_PRESETS.some((p) => p.category === c && fits(p.base)));
  const add = (base: string, name: string, settings: Record<string, number | string | boolean>) => {
    attachBehaviour(o.id, newBehaviour('builtin', base, name, { ...builtinDefaults(base), ...settings }));
    onClose(); showToast(`${name} added`); track('behaviour_library', { base });
  };
  const shown = cat === KINDS_CHIP ? [] : presets.slice(0, limit);
  return (
    <div class="mm-card mm-fade-in" style={{ gap: 6 }}>
      <div class="mm-row" style={{ justifyContent: 'space-between' }}><Label>Behaviour library for a {o.kind}</Label><IconButton icon="close" label="Close the library" size={16} onClick={onClose} /></div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, height: 44, padding: '0 12px', borderRadius: 12, background: 'var(--surface-2, var(--bg))', border: '1px solid var(--line-2)' }}>
        <span style={{ color: 'var(--muted)', display: 'inline-flex' }}><Icon.search size={16} /></span>
        <input value={query} placeholder={`Search ${presets.length + kinds.length} behaviours`} onInput={(e) => { setQuery((e.currentTarget as HTMLInputElement).value); setLimit(40); }} style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', padding: 0, minHeight: 0, height: '100%' }} />
      </label>
      <div class="mm-chips" style={{ flexWrap: 'nowrap', overflowX: 'auto', paddingBottom: 2 }}>
        {['All', ...cats, KINDS_CHIP].map((c) => <Chip key={c} on={cat === c} outline={cat !== c} onClick={() => { setCat(c); setLimit(40); }}>{c}</Chip>)}
      </div>
      {shown.length === 0 && kinds.length === 0 ? <div class="mm-hint">Nothing matches. Try other words, or "In my words" to have one written.</div> : null}
      {shown.map((p) => (
        <button key={p.id} class="mm-list-row" style={{ minHeight: 44 }} onClick={() => add(p.base, p.name, p.settings)}>
          <div class="name"><div style={{ fontWeight: 600 }}>{p.name} <span class="mm-small mm-muted" style={{ fontWeight: 400 }}>· {p.category}</span></div><div class="mm-small mm-muted" style={{ whiteSpace: 'normal' }}>{p.about}</div></div>
          <Icon.plus size={16} />
        </button>
      ))}
      {presets.length > shown.length && cat !== KINDS_CHIP ? <Button variant="ghost" size="sm" block onClick={() => setLimit(limit + 60)}>Show more ({presets.length - shown.length})</Button> : null}
      {kinds.length > 0 ? (
        <>
          <Label>Engine kinds (all settings at their defaults)</Label>
          {kinds.map((def) => (
            <button key={def.id} class="mm-list-row" style={{ minHeight: 44 }} onClick={() => add(def.id, def.label, {})}>
              <div class="name"><div style={{ fontWeight: 600 }}>{def.label}</div><div class="mm-small mm-muted" style={{ whiteSpace: 'normal' }}>{def.about}</div></div>
              <Icon.plus size={16} />
            </button>
          ))}
        </>
      ) : null}
    </div>
  );
}

function TransformTab({ o, edit }: { o: SceneObject; edit: (fn: (x: SceneObject) => void, label?: string) => void }) {
  const vec = (key: 'position' | 'rotation' | 'scale', step: number) => (
    <div class="mm-grid-3">
      {(['X', 'Y', 'Z'] as const).map((axis, i) => <NumberField key={axis} label={axis} step={step} value={o[key][i]} onChange={(v) => edit((x) => { x[key][i] = v; }, `num-${key}`)} />)}
    </div>
  );
  return (
    <>
      <Label>Position</Label>{vec('position', 0.1)}
      <Label>Rotation</Label>{vec('rotation', 5)}
      <Label>Scale</Label>{vec('scale', 0.1)}
      <Label>Name</Label>
      <input value={o.name} onChange={(e) => { const v = (e.currentTarget as HTMLInputElement).value.trim(); if (v) edit((x) => { x.name = v; }); }} />
      <Label>Tags</Label>
      <input value={o.tags.join(', ')} placeholder="player, enemy, coin" onChange={(e) => edit((x) => { x.tags = (e.currentTarget as HTMLInputElement).value.split(',').map((t) => t.trim()).filter(Boolean); })} />
      <Label>Tell mMiner about this object</Label>
      <textarea rows={2} value={o.about ?? ''} placeholder="e.g. the player's racket, the far wall, the coin the player collects" onChange={(e) => edit((x) => { x.about = (e.currentTarget as HTMLTextAreaElement).value; })} />
      <div class="mm-hint">The AI reads the name, tags and this text when it writes behaviours.</div>
    </>
  );
}

function BehaviourCard({ o, b, tuning, onTune }: { o: SceneObject; b: BehaviourRef; tuning: boolean; onTune: () => void }) {
  const p = project.value!;
  const script = b.kind === 'script' ? p.scripts.find((s) => s.id === b.ref) : null;
  const def = b.kind === 'builtin' ? BUILTINS[b.ref] : null;
  const preset = b.kind === 'builtin' ? BEHAVIOUR_PRESETS.find((x) => x.base === b.ref && x.name === b.name) : undefined;
  const settingsDefs = b.kind === 'builtin' ? (def?.settings ?? []) : (script?.settings ?? []);
  const chips = settingsDefs.filter((s) => typeof (b.settings[s.key] ?? s.value) === 'number' || typeof (b.settings[s.key] ?? s.value) === 'boolean').slice(0, 4);
  const value = (key: string, fallback: number | string | boolean) => b.settings[key] ?? fallback;
  return (
    <div class={`mm-card${b.kind === 'script' ? ' is-accent' : ''}`}>
      <div class="mm-row">
        <button class="grow" style={{ textAlign: 'left' }} onClick={() => { if (b.kind === 'script') go('describe', o.id, b.ref); else onTune(); }}>
          <div style={{ fontWeight: 600 }}>{b.name}</div>
          <div class="mm-small" style={{ color: b.kind === 'script' ? 'var(--accent)' : 'var(--muted)' }}>{b.kind === 'script' ? (script?.from === 'developer' ? 'Developer script' : 'AI script') : 'Built in'} · {b.on ? 'on' : 'off'}</div>
        </button>
        <input type="checkbox" checked={b.on} style={{ width: 22, height: 22, minHeight: 0, accentColor: 'var(--primary)' }} onChange={(e) => updateBehaviour(o.id, b.id, (x) => { x.on = (e.currentTarget as HTMLInputElement).checked; })} />
        <IconButton icon="trash" label="Remove behaviour" size={16} onClick={() => { if (confirm(`Remove ${b.name} from ${o.name}?`)) removeBehaviour(o.id, b.id); }} />
      </div>
      {b.kind === 'script' && script?.steps?.length ? <div class="mm-small mm-muted">{script.steps[0]}</div> : def ? <div class="mm-small mm-muted">{preset?.about ?? def.about}</div> : null}
      {chips.length > 0 ? (
        <div class="mm-chips">
          {chips.map((s) => <Chip key={s.key} accent={b.kind === 'script'} onClick={onTune}>{s.label} {typeof value(s.key, s.value) === 'boolean' ? (value(s.key, s.value) ? 'on' : 'off') : `${value(s.key, s.value)}${s.unit ? ` ${s.unit}` : ''}`}</Chip>)}
          {settingsDefs.length > chips.length ? <Chip muted onClick={onTune}>+{settingsDefs.length - chips.length}</Chip> : null}
        </div>
      ) : null}
      {tuning ? (
        <div class="mm-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {settingsDefs.length === 0 ? <div class="mm-hint">Nothing to tune.</div> : null}
          {settingsDefs.map((s) => {
            const v = value(s.key, s.value);
            if (typeof v === 'boolean') return <Toggle key={s.key} label={s.label} checked={v} onChange={(nv) => updateBehaviour(o.id, b.id, (x) => { x.settings[s.key] = nv; })} />;
            const opts = (s as { options?: string[] }).options;
            if (typeof v === 'string' && opts?.length) return <div key={s.key} class="mm-field"><label>{s.label}</label><select value={v} onChange={(e) => updateBehaviour(o.id, b.id, (x) => { x.settings[s.key] = (e.currentTarget as HTMLSelectElement).value; })}>{(opts.includes(v) ? opts : [v, ...opts]).map((op) => <option key={op} value={op}>{op}</option>)}</select></div>;
            if (typeof v === 'string') return <div key={s.key} class="mm-field"><label>{s.label}</label><input value={v} onChange={(e) => updateBehaviour(o.id, b.id, (x) => { x.settings[s.key] = (e.currentTarget as HTMLInputElement).value; })} /></div>;
            return <Range key={s.key} label={s.label} value={v} min={s.min ?? 0} max={s.max ?? Math.max(10, v * 2)} step={s.step ?? 0.1} unit={s.unit} onChange={(nv) => updateBehaviour(o.id, b.id, (x) => { x.settings[s.key] = nv; }, `tune-${b.id}-${s.key}`)} />;
          })}
          {b.kind === 'script' ? <Button variant="ghost" size="sm" icon="code" onClick={() => { track('ai_edit_code'); go('code', b.ref); }}>Edit code</Button> : null}
        </div>
      ) : null}
    </div>
  );
}

function PhysicsTab({ o, edit, mode }: { o: SceneObject; edit: (fn: (x: SceneObject) => void, label?: string) => void; mode: '3d' | '2d' }) {
  const ph = o.physics ?? { body: 'none' as const, shape: 'box' as const, mass: 1, bounce: 0.3, friction: 0.5, drag: 0, gravityScale: 1 };
  const set = (fn: (x: NonNullable<SceneObject['physics']>) => void, label = '') => edit((x) => { x.physics = x.physics ?? { body: 'none', shape: 'box', mass: 1, bounce: 0.3, friction: 0.5, drag: 0, gravityScale: 1 }; fn(x.physics); }, label);
  return (
    <>
      <Label>Body</Label>
      <Segmented value={ph.body} onChange={(v) => set((x) => { x.body = v; })} options={[{ value: 'none', label: 'None' }, { value: 'static', label: 'Static' }, { value: 'dynamic', label: 'Dynamic' }, { value: 'kinematic', label: 'Moves' }, { value: 'trigger', label: 'Trigger' }]} />
      <div class="mm-hint">Static blocks things. Dynamic falls and bounces. Moves is pushed by code only. Trigger only reports what enters it.</div>
      {ph.body !== 'none' ? (
        <>
          <Label>Shape</Label>
          <Segmented value={ph.shape} onChange={(v) => set((x) => { x.shape = v; })} options={[{ value: 'box', label: 'Box' }, { value: 'sphere', label: 'Sphere' }, { value: 'capsule', label: 'Capsule' }]} />
          {ph.shape !== 'box' ? <Range label="Radius" value={ph.radius ?? 0.5} min={0.05} max={5} step={0.05} unit="m" onChange={(v) => set((x) => { x.radius = v; }, 'radius')} /> : null}
          {ph.body === 'dynamic' ? (
            <>
              <Range label="Mass" value={ph.mass} min={0.01} max={50} step={0.01} unit="kg" onChange={(v) => set((x) => { x.mass = v; }, 'mass')} />
              <Range label="Bounce" value={ph.bounce} min={0} max={1} step={0.05} onChange={(v) => set((x) => { x.bounce = v; }, 'bounce')} />
              <Range label="Friction" value={ph.friction} min={0} max={1} step={0.05} onChange={(v) => set((x) => { x.friction = v; }, 'friction')} />
              <Range label="Air drag" value={ph.drag} min={0} max={4} step={0.1} onChange={(v) => set((x) => { x.drag = v; }, 'drag')} />
              <Range label="Gravity" value={ph.gravityScale} min={0} max={3} step={0.1} unit="x" onChange={(v) => set((x) => { x.gravityScale = v; }, 'grav')} />
              <Toggle label="Can tumble" hint="turns and spins when hit off-centre" checked={!!ph.tumble} onChange={(v) => set((x) => { x.tumble = v || undefined; })} />
              {ph.tumble || ph.hinge ? <Range label="Spin slowdown" value={ph.spinDamping ?? 0.4} min={0} max={5} step={0.1} onChange={(v) => set((x) => { x.spinDamping = v; }, 'spinDamp')} /> : null}
              <Toggle label="Hang on a hinge" hint="swings around a pin" checked={!!ph.hinge} onChange={(v) => set((x) => { x.hinge = v ? (mode === '2d' ? [-Math.abs(o.scale[0]) / 2 * 0.8, 0, 0] : [0, Math.abs(o.scale[1]) / 2, 0]) : undefined; })} />
              {ph.hinge ? (
                <>
                  <div class="mm-hint">Pin point in metres from the object's middle (its own frame). Scripts can call me.unpin() to let it drop.</div>
                  <div class="mm-grid-3" style={mode === '2d' ? { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } : undefined}>
                    {(mode === '2d' ? ['X', 'Y'] : ['X', 'Y', 'Z']).map((axis, i) => <NumberField key={axis} label={axis} step={0.05} value={ph.hinge![i]} onChange={(v) => set((x) => { if (x.hinge) x.hinge[i] = v; }, `hinge-${i}`)} />)}
                  </div>
                </>
              ) : null}
            </>
          ) : null}
          {mode === '2d' ? <Toggle label="Stay on the 2D plane" checked={!!ph.lockZ} onChange={(v) => set((x) => { x.lockZ = v; })} /> : null}
        </>
      ) : null}
      <Label>Taps</Label>
      <Toggle label="Ignore taps" hint="taps go through to what is behind" checked={!!o.ignoreTaps} onChange={(v) => edit((x) => { x.ignoreTaps = v || undefined; })} />
    </>
  );
}

const SHAPES: PrimitiveShape[] = ['box', 'sphere', 'capsule', 'cylinder', 'cone', 'plane', 'torus'];
const SYNTHS: SynthPreset[] = ['point', 'hit', 'whoosh', 'cheer', 'click', 'fail', 'jump', 'coin', 'crowd', 'pop', 'smash', 'place', 'clear', 'combo', 'over', 'select', 'whistle'];

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <label class="mm-field-inline" style={{ gap: 10 }}><span style={{ width: 'auto', minWidth: 60 }}>{label}</span><input type="color" value={value} style={{ width: 44, height: 32, padding: 0, border: 0, background: 'transparent', flex: 'none', minHeight: 0 }} onInput={(e) => onChange((e.currentTarget as HTMLInputElement).value)} /><span class="mm-mono mm-muted" style={{ flex: 1, textAlign: 'right' }}>{value}</span></label>;
}

function LookTab({ o, edit }: { o: SceneObject; edit: (fn: (x: SceneObject) => void, label?: string) => void }) {
  const p = project.value!;
  const images = p.assets.filter((a) => a.kind === 'image');
  return (
    <>
      <Toggle label="Visible when playing" checked={o.visible} onChange={(v) => edit((x) => { x.visible = v; })} />
      {o.kind === 'primitive' ? (
        <>
          <Label>Shape</Label>
          <div class="mm-chips">{SHAPES.map((sh) => <Chip key={sh} on={o.render?.primitive === sh} outline={o.render?.primitive !== sh} onClick={() => edit((x) => { x.render = { ...(x.render ?? {}), primitive: sh }; })}>{sh}</Chip>)}</div>
          <ColorField label="Colour" value={o.render?.material?.color ?? '#B8BEC9'} onChange={(v) => edit((x) => { x.render = { ...(x.render ?? {}), material: { ...(x.render?.material ?? {}), color: v } }; }, 'color')} />
          <ColorField label="Glow" value={o.render?.material?.emissive ?? '#000000'} onChange={(v) => edit((x) => { x.render = { ...(x.render ?? {}), material: { ...(x.render?.material ?? {}), emissive: v } }; }, 'emissive')} />
          <Range label="Metal" value={o.render?.material?.metalness ?? 0} min={0} max={1} step={0.05} onChange={(v) => edit((x) => { x.render!.material = { ...(x.render?.material ?? {}), metalness: v }; }, 'metal')} />
          <Range label="Shine" value={o.render?.material?.gloss ?? 0.4} min={0} max={1} step={0.05} onChange={(v) => edit((x) => { x.render!.material = { ...(x.render?.material ?? {}), gloss: v }; }, 'gloss')} />
          <Range label="Opacity" value={o.render?.material?.opacity ?? 1} min={0.05} max={1} step={0.05} onChange={(v) => edit((x) => { x.render!.material = { ...(x.render?.material ?? {}), opacity: v }; }, 'opacity')} />
          {images.length > 0 ? <div class="mm-field"><label>Texture</label><select value={o.render?.material?.texture ?? ''} onChange={(e) => edit((x) => { x.render!.material = { ...(x.render?.material ?? {}), texture: (e.currentTarget as HTMLSelectElement).value || undefined }; })}><option value="">None</option>{images.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div> : null}
          <Toggle label="Casts shadows" checked={o.render?.castShadows ?? true} onChange={(v) => edit((x) => { x.render = { ...(x.render ?? {}), castShadows: v }; })} />
          <Toggle label="Batch with look-alikes" hint="many copies that look the same draw much faster (crowds, coins, bullets)" checked={!!o.render?.batch} onChange={(v) => edit((x) => { x.render = { ...(x.render ?? {}), batch: v || undefined }; })} />
          {p.settings.developer ? (
            <div class="mm-field"><label>Shader (developer)</label>
              <select value={o.render?.material?.shader ?? ''} onChange={(e) => edit((x) => { x.render!.material = { ...(x.render?.material ?? {}), shader: (e.currentTarget as HTMLSelectElement).value || undefined }; })}>
                <option value="">Standard material</option>
                {p.assets.filter((a) => a.kind === 'shader').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
              <div class="mm-row"><Button variant="ghost" size="xs" icon="code" onClick={() => go('code', 'shader')}>+ New shader</Button>{o.render?.material?.shader ? <Button variant="ghost" size="xs" onClick={() => go('code', 'shader', o.render!.material!.shader!)}>Edit shader</Button> : null}</div>
            </div>
          ) : null}
        </>
      ) : null}
      {o.kind === 'character' && o.character ? (
        <>
          <Label>Character</Label>
          <div class="mm-chips">{(Object.keys(PRESETS) as CharacterPreset[]).map((k) => <Chip key={k} on={o.character!.preset === k} outline={o.character!.preset !== k} onClick={() => edit((x) => { x.character!.preset = k; const lib = libraryCharacter(k); if (lib) x.character!.colors = { ...x.character!.colors, ...lib.colors }; })}>{PRESETS[k].label}</Chip>)}</div>
          <ColorField label="Skin" value={o.character.colors.skin} onChange={(v) => edit((x) => { x.character!.colors.skin = v; }, 'skin')} />
          <ColorField label="Shirt" value={o.character.colors.shirt} onChange={(v) => edit((x) => { x.character!.colors.shirt = v; }, 'shirt')} />
          <ColorField label="Pants" value={o.character.colors.pants} onChange={(v) => edit((x) => { x.character!.colors.pants = v; }, 'pants')} />
          <ColorField label="Hair" value={o.character.colors.hair ?? '#3B2A1E'} onChange={(v) => edit((x) => { x.character!.colors.hair = v; }, 'hair')} />
          <Range label="Height" value={o.character.height} min={0.8} max={2.6} step={0.05} unit="m" onChange={(v) => edit((x) => { x.character!.height = v; }, 'height')} />
          <Label>Holds</Label>
          <Segmented value={o.character.prop ?? 'none'} onChange={(v) => edit((x) => { x.character!.prop = v; })} options={[{ value: 'none', label: 'Nothing' }, { value: 'racket', label: 'Racket' }, { value: 'bat', label: 'Bat' }, { value: 'sword', label: 'Sword' }]} />
          {images.length > 0 ? <div class="mm-field"><label>Face photo</label><select value={o.character.face ?? ''} onChange={(e) => edit((x) => { x.character!.face = (e.currentTarget as HTMLSelectElement).value || undefined; })}><option value="">None</option>{images.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div> : <div class="mm-hint">Take a photo in Assets › Your face on a character to put a face here.</div>}
        </>
      ) : null}
      {o.kind === 'light' && o.light ? (
        <>
          <Label>Light</Label>
          <Segmented value={o.light.type} onChange={(v) => edit((x) => { x.light!.type = v; })} options={[{ value: 'directional', label: 'Sun' }, { value: 'point', label: 'Point' }, { value: 'spot', label: 'Spot' }]} />
          <ColorField label="Colour" value={o.light.color} onChange={(v) => edit((x) => { x.light!.color = v; }, 'lcolor')} />
          <Range label="Intensity" value={o.light.intensity} min={0} max={6} step={0.1} onChange={(v) => edit((x) => { x.light!.intensity = v; }, 'lint')} />
          {o.light.type !== 'directional' ? <Range label="Range" value={o.light.range ?? 10} min={1} max={80} step={0.5} unit="m" onChange={(v) => edit((x) => { x.light!.range = v; }, 'lrange')} /> : null}
          <Toggle label="Shadows" checked={o.light.shadows} onChange={(v) => edit((x) => { x.light!.shadows = v; })} />
        </>
      ) : null}
      {o.kind === 'camera' && o.camera ? (
        <>
          <Label>Camera</Label>
          <Toggle label="Main camera" hint="the game starts looking through it" checked={o.camera.main} onChange={(v) => edit((x) => { if (v) for (const other of scene.value!.objects) { /* unset in draft below */ } x.camera!.main = v; })} />
          <Toggle label="Flat (2D) projection" checked={o.camera.ortho} onChange={(v) => edit((x) => { x.camera!.ortho = v; })} />
          {o.camera.ortho ? <Range label="View height" value={o.camera.orthoHeight} min={1} max={40} step={0.5} unit="m" onChange={(v) => edit((x) => { x.camera!.orthoHeight = v; }, 'oh')} /> : <Range label="Field of view" value={o.camera.fov} min={20} max={110} step={1} unit="°" onChange={(v) => edit((x) => { x.camera!.fov = v; }, 'fov')} />}
          <div class="mm-field"><label>Follows</label><select value={o.camera.follow ?? ''} onChange={(e) => edit((x) => { x.camera!.follow = (e.currentTarget as HTMLSelectElement).value || undefined; })}><option value="">Nothing (fixed)</option>{scene.value!.objects.filter((x) => x.id !== o.id && x.kind !== 'camera' && x.kind !== 'light').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
          {o.camera.follow ? (
            <>
              <Toggle label="Follow left / right (X)" checked={o.camera.followX !== false} onChange={(v) => edit((x) => { x.camera!.followX = v ? undefined : false; })} />
              <Toggle label="Follow up / down (Y)" hint="off: a side-scroller camera that never climbs" checked={o.camera.followY !== false} onChange={(v) => edit((x) => { x.camera!.followY = v ? undefined : false; })} />
              <Toggle label="Follow forward / back (Z)" checked={o.camera.followZ !== false} onChange={(v) => edit((x) => { x.camera!.followZ = v ? undefined : false; })} />
            </>
          ) : null}
        </>
      ) : null}
      {o.kind === 'sprite' && o.sprite ? (
        <>
          <Label>Sprite</Label>
          <div class="mm-grid-2"><NumberField label="W" value={o.sprite.width} step={0.1} onChange={(v) => edit((x) => { x.sprite!.width = v; }, 'sw')} /><NumberField label="H" value={o.sprite.height} step={0.1} onChange={(v) => edit((x) => { x.sprite!.height = v; }, 'sh')} /></div>
          <ColorField label="Tint" value={o.sprite.color ?? '#FFFFFF'} onChange={(v) => edit((x) => { x.sprite!.color = v; }, 'scol')} />
          <div class="mm-field"><label>Image</label><select value={o.sprite.asset ?? ''} onChange={(e) => edit((x) => { x.sprite!.asset = (e.currentTarget as HTMLSelectElement).value || undefined; })}><option value="">Plain colour</option>{p.assets.filter((a) => a.kind === 'image' || a.kind === 'spritesheet').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
          {o.sprite.asset && p.assets.find((a) => a.id === o.sprite!.asset)?.kind === 'spritesheet' ? <><NumberField label="#" value={o.sprite.frames ?? 1} step={1} onChange={(v) => edit((x) => { x.sprite!.frames = Math.max(1, Math.round(v)); })} /><NumberField label="fps" value={o.sprite.fps ?? 8} step={1} onChange={(v) => edit((x) => { x.sprite!.fps = v; })} /></> : null}
          <Toggle label="Flip" checked={!!o.sprite.flipX} onChange={(v) => edit((x) => { x.sprite!.flipX = v; })} />
          <Toggle label="Lit by scene lights" hint="darker in dark scenes, brighter near lamps; off: always full brightness" checked={!!o.sprite.lit} onChange={(v) => edit((x) => { x.sprite!.lit = v || undefined; })} />
          {!o.sprite.clips?.length && (o.sprite.frames ?? 1) <= 1 ? <Toggle label="Batch with look-alikes" hint="many copies of the same image draw much faster" checked={!!o.sprite.batch} onChange={(v) => edit((x) => { x.sprite!.batch = v || undefined; })} /> : null}
        </>
      ) : null}
      {o.kind === 'text' && o.text ? (
        <>
          <Label>Text</Label>
          <input value={o.text.text} onChange={(e) => edit((x) => { x.text!.text = (e.currentTarget as HTMLInputElement).value; })} />
          <div class="mm-hint">Put a variable in curly brackets, like Score: {'{score}'}, and it updates while playing.</div>
          <Range label="Size" value={o.text.size} min={0.1} max={5} step={0.05} unit="m" onChange={(v) => edit((x) => { x.text!.size = v; }, 'tsize')} />
          <ColorField label="Colour" value={o.text.color} onChange={(v) => edit((x) => { x.text!.color = v; }, 'tcol')} />
        </>
      ) : null}
      {o.kind === 'effect' && o.effect ? (
        <>
          <Label>Effect</Label>
          <div class="mm-chips">{(['trail', 'burst', 'confetti', 'sparkle', 'smoke'] as const).map((t) => <Chip key={t} on={o.effect!.type === t} outline={o.effect!.type !== t} onClick={() => edit((x) => { x.effect!.type = t; })}>{t}</Chip>)}</div>
          <ColorField label="Colour" value={o.effect.color} onChange={(v) => edit((x) => { x.effect!.color = v; }, 'ecol')} />
          <ColorField label="Fade to" value={o.effect.color2 ?? o.effect.color} onChange={(v) => edit((x) => { x.effect!.color2 = v; }, 'ecol2')} />
          <Range label="Amount" value={o.effect.type === 'burst' || o.effect.type === 'confetti' ? o.effect.count : o.effect.rate} min={1} max={200} step={1} onChange={(v) => edit((x) => { if (x.effect!.type === 'burst' || x.effect!.type === 'confetti') x.effect!.count = v; else x.effect!.rate = v; }, 'eamt')} />
          <Range label="Size" value={o.effect.size} min={0.01} max={1} step={0.01} unit="m" onChange={(v) => edit((x) => { x.effect!.size = v; }, 'esize')} />
          <Range label="Life" value={o.effect.life} min={0.1} max={5} step={0.1} unit="s" onChange={(v) => edit((x) => { x.effect!.life = v; }, 'elife')} />
          <Range label="Speed" value={o.effect.speed} min={0} max={10} step={0.1} onChange={(v) => edit((x) => { x.effect!.speed = v; }, 'espd')} />
          <Toggle label="Plays from the start" checked={o.effect.autoplay} onChange={(v) => edit((x) => { x.effect!.autoplay = v; })} />
        </>
      ) : null}
      {o.kind === 'sound' && o.sound ? (
        <>
          <Label>Sound</Label>
          <div class="mm-field"><label>Source</label><select value={o.sound.asset ?? `preset:${o.sound.preset ?? 'point'}`} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; edit((x) => { if (v.startsWith('preset:')) { x.sound!.asset = undefined; x.sound!.preset = v.slice(7) as SynthPreset; } else { x.sound!.asset = v; } }); }}>
            <optgroup label="Built-in sounds">{SYNTHS.map((s) => <option key={s} value={`preset:${s}`}>{s}</option>)}</optgroup>
            {p.assets.filter((a) => a.kind === 'audio').length > 0 ? <optgroup label="Imported">{p.assets.filter((a) => a.kind === 'audio').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup> : null}
          </select></div>
          <Range label="Volume" value={o.sound.volume} min={0} max={1} step={0.05} onChange={(v) => edit((x) => { x.sound!.volume = v; }, 'vol')} />
          <Toggle label="Loop" checked={o.sound.loop} onChange={(v) => edit((x) => { x.sound!.loop = v; })} />
          <Toggle label="Plays from the start" checked={o.sound.autoplay} onChange={(v) => edit((x) => { x.sound!.autoplay = v; })} />
        </>
      ) : null}
      {o.kind === 'marker' && o.marker ? (
        <>
          <Label>Marker tag</Label>
          <input value={o.marker.tag} onChange={(e) => edit((x) => { x.marker!.tag = (e.currentTarget as HTMLInputElement).value.trim(); })} />
          <div class="mm-hint">Rules and scripts find markers by tag: serve-player, spawn, home-opponent…</div>
        </>
      ) : null}
      {o.kind === 'model' ? (
        <>
          <Label>Model file</Label>
          <select value={o.render?.asset ?? ''} onChange={(e) => edit((x) => { x.render = { ...(x.render ?? {}), asset: (e.currentTarget as HTMLSelectElement).value || undefined }; })}><option value="">None yet</option>{p.assets.filter((a) => a.kind === 'model').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <ColorField label="Tint" value={o.render?.material?.color ?? '#FFFFFF'} onChange={(v) => edit((x) => { x.render = { ...(x.render ?? {}), material: { ...(x.render?.material ?? {}), color: v } }; }, 'mtint')} />
          <div class="mm-hint">Import a glTF (.glb) in Assets › Import.</div>
        </>
      ) : null}
    </>
  );
}
