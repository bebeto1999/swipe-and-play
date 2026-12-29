/**
 * Objects: everything in the scene as a tree, and what to add.
 * Tap a row to open it in the Inspector; "…" moves it under another object, duplicates, hides or
 * removes it. The bottom sheet adds lights, cameras, effects, sounds, screens, markers and shapes;
 * characters and models come from the Assets screen.
 */
import { t as tr, tn } from '@sap/shared/i18n';
import { named } from '@/i18n/say';
import { useState } from 'preact/hooks';
import type { ObjectKind, PrimitiveShape, Scene, SceneObject, Vec3 } from '@sap/mminer/core/schema';
import { newObject } from '@sap/mminer/core/defaults';
import { MAX_REPEAT, makeRepeats } from '../repeat';
import { addObject, currentScene, duplicateObject, project, removeObject, scene, select, selected, selectedId, showToast, update, updateObject } from '../store';
import { go } from '../router';
import { Button, Empty, IconButton, Sheet, TopBar } from '../components/ui';
import { Icon, KIND_COLOR, type IconName } from '../components/icons';
import { MusicDoor, musicDoorText } from './Music';

export interface TreeRow { o: SceneObject; depth: number; }

/** Scene objects in tree order: children indented under their parent. Orphans and cycles stay at the top level. */
export function buildTree(objects: SceneObject[]): TreeRow[] {
  const ids = new Set(objects.map((o) => o.id));
  const byParent = new Map<string | null, SceneObject[]>();
  for (const o of objects) {
    const p = o.parent && ids.has(o.parent) && o.parent !== o.id ? o.parent : null;
    const list = byParent.get(p);
    if (list) list.push(o); else byParent.set(p, [o]);
  }
  const rows: TreeRow[] = [];
  const seen = new Set<string>();
  const walk = (parent: string | null, depth: number) => {
    for (const o of byParent.get(parent) ?? []) {
      if (seen.has(o.id)) continue;
      seen.add(o.id);
      rows.push({ o, depth });
      if (depth < 12) walk(o.id, depth + 1);
    }
  };
  walk(null, 0);
  for (const o of objects) if (!seen.has(o.id)) rows.push({ o, depth: 0 });
  return rows;
}

/** Ids of every object under `id` (children, grandchildren…). */
export function descendants(objects: SceneObject[], id: string): Set<string> {
  const out = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const o of objects) if (o.parent && (o.parent === id || out.has(o.parent)) && !out.has(o.id) && o.id !== id) { out.add(o.id); grew = true; }
  }
  return out;
}

/** World position of an object: its local position plus its ancestors' (rotation and scale ignored). */
export function worldPosition(objects: SceneObject[], o: SceneObject): Vec3 {
  const p: Vec3 = [o.position[0], o.position[1], o.position[2]];
  const guard = new Set<string>([o.id]);
  let cur = o;
  while (cur.parent && !guard.has(cur.parent)) {
    guard.add(cur.parent);
    const par = objects.find((x) => x.id === cur.parent);
    if (!par) break;
    p[0] += par.position[0]; p[1] += par.position[1]; p[2] += par.position[2];
    cur = par;
  }
  return p;
}

/** The short label on the right of a row. */
export function kindLabel(o: SceneObject, all: SceneObject[]): string {
  const nameOf = (id: string) => all.find((x) => x.id === id)?.name ?? id;
  switch (o.kind) {
    case 'camera': return o.camera?.main ? (o.camera.follow ? tr`follows ${nameOf(o.camera.follow)}` : tr('fixed angle')) : named('camera', 'kind');
    case 'light': return o.light?.shadows ? tr('shadows on') : named(o.light?.type === 'directional' ? 'sun' : `${o.light?.type ?? 'point'} light`, 'kind');
    case 'model': return named('model', 'kind');
    case 'primitive': {
      const body = o.physics?.body ?? 'none';
      if (body === 'static') return named('collider', 'kind');
      if (body === 'dynamic') return named('physics', 'kind');
      if (body === 'trigger') return named('trigger', 'kind');
      if (body === 'kinematic') return named('moves', 'kind');
      return named(o.render?.primitive ?? 'shape', 'kind');
    }
    case 'character': return named('character', 'kind');
    case 'sprite': return named(o.physics?.body === 'dynamic' ? 'physics' : o.physics?.body === 'trigger' ? 'trigger' : 'sprite', 'kind');
    case 'text': return named('text', 'kind');
    case 'effect': return named('effect', 'kind');
    case 'group': return tr`group · ${descendants(all, o.id).size}`;
    case 'screen': return named('screen', 'kind');
    case 'marker': return named('marker', 'kind');
    case 'sound': return named('sound', 'kind');
    default: return o.kind;
  }
}

/** "Light", "Light 2", "Light 3"… so names stay distinct in rules and scripts. */
export function uniqueName(s: Scene, base: string): string {
  const names = new Set(s.objects.map((o) => o.name));
  if (!names.has(base)) return base;
  for (let i = 2; i < 1000; i++) if (!names.has(`${base} ${i}`)) return `${base} ${i}`;
  return `${base} ${Date.now() % 1000}`;
}

const TILES: Array<{ id: ObjectKind | 'more'; label: string; icon: IconName }> = [
  { id: 'character', label: tr('Character'), icon: 'character' },
  { id: 'model', label: tr('Model'), icon: 'model' },
  { id: 'light', label: tr('Light'), icon: 'light' },
  { id: 'camera', label: tr('Camera'), icon: 'camera' },
  { id: 'effect', label: tr('Effect'), icon: 'effect' },
  { id: 'sound', label: tr('Sound'), icon: 'sound' },
  { id: 'screen', label: tr('Screen'), icon: 'screen' },
  { id: 'marker', label: tr('Marker'), icon: 'marker' },
  { id: 'more', label: tr('More'), icon: 'plus' },
];

const MORE: Array<{ label: string; kind: ObjectKind; shape?: PrimitiveShape; icon: IconName; hint: string }> = [
  { label: tr('Box'), kind: 'primitive', shape: 'box', icon: 'primitive', hint: tr('a solid block') },
  { label: tr('Sphere'), kind: 'primitive', shape: 'sphere', icon: 'primitive', hint: tr('a ball') },
  { label: tr('Capsule'), kind: 'primitive', shape: 'capsule', icon: 'primitive', hint: tr('a pill shape') },
  { label: tr('Cylinder'), kind: 'primitive', shape: 'cylinder', icon: 'primitive', hint: tr('a can or a post') },
  { label: tr('Cone'), kind: 'primitive', shape: 'cone', icon: 'primitive', hint: tr('a point') },
  { label: tr('Plane'), kind: 'primitive', shape: 'plane', icon: 'primitive', hint: tr('a flat floor piece') },
  { label: tr('Sprite'), kind: 'sprite', icon: 'sprite', hint: tr('a flat image, 2D') },
  { label: tr('Text'), kind: 'text', icon: 'text', hint: tr('words in the world') },
  { label: tr('Group'), kind: 'group', icon: 'group', hint: tr('holds other objects') },
];

/** A number box with a word label (Repeat sheet). */
function RepeatField({ label, value, step, onChange }: { label: string; value: number; step: number; onChange: (v: number) => void }) {
  return (
    <label class="mm-field-inline">
      <span style={{ width: 'auto', minWidth: 44, whiteSpace: 'nowrap' }}>{label}</span>
      <input type="number" inputMode="decimal" step={step} value={Math.round(value * 1000) / 1000}
        onChange={(e) => { const v = parseFloat((e.currentTarget as HTMLInputElement).value); if (Number.isFinite(v)) onChange(v); }} />
    </label>
  );
}

export function ObjectsScreen() {
  const p = project.value;
  const s = scene.value;
  const sel = selected.value;
  const [search, setSearch] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [moveFor, setMoveFor] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [repeatFor, setRepeatFor] = useState<string | null>(null);
  const [rep, setRep] = useState({ cols: 5, rows: 1, dx: 1.2, dRow: 1.2 });

  if (!p || !s) return null;

  const all = s.objects;
  let rows = buildTree(all);
  const q = (search ?? '').trim().toLowerCase();
  if (q) rows = rows.filter((r) => r.o.name.toLowerCase().includes(q) || kindLabel(r.o, all).includes(q) || r.o.kind.includes(q) || r.o.tags.some((t) => t.toLowerCase().includes(q))).map((r) => ({ ...r, depth: 0 }));

  const open = (o: SceneObject) => { select(o.id); go('inspect', o.id); };

  const spawnAt = (): Vec3 => {
    if (!sel) return [0, 0, 0];
    const w = worldPosition(all, sel);
    return [w[0] + 1, w[1], w[2]];
  };

  const add = (kind: ObjectKind, label: string, shape?: PrimitiveShape) => {
    const pos = spawnAt();
    const name = uniqueName(s, label);
    const o = newObject(kind, name, pos);
    const mode = s.mode ?? p.mode;
    if (kind === 'primitive' && shape) {
      o.render = { ...(o.render ?? {}), primitive: shape };
      if (shape === 'plane') { o.scale = [4, 1, 4]; o.render.castShadows = false; }
      if (shape === 'sphere' && o.physics) o.physics.shape = 'sphere';
      if (!sel) o.position = [0, shape === 'plane' ? 0.01 : 0.5, 0];
    }
    if (kind === 'sprite' && !sel) o.position = [0, mode === '2d' ? 0 : 0.5, 0];
    if (kind === 'text' && !sel) o.position = [0, 1.5, 0];
    if (kind === 'screen') o.screen = p.screens[0]?.id;
    if (kind === 'camera' && sel) { o.position = [pos[0], pos[1] + 4, pos[2] + 8]; }
    addObject(o);
    setMore(false);
    showToast(tr`${name} added`);
    go('inspect', o.id);
  };

  const onTile = (id: ObjectKind | 'more') => {
    if (id === 'character') { go('assets', 'characters'); return; }
    if (id === 'model') { go('assets', 'models'); return; }
    if (id === 'more') { setMore(!more); return; }
    const tile = TILES.find((t) => t.id === id);
    add(id, tile?.label ?? id);
  };

  const moveUnder = (id: string, parent: string | null) => {
    update((d) => {
      const sc = currentScene(d);
      const o = sc.objects.find((x) => x.id === id);
      if (!o || o.parent === parent) return;
      const w = worldPosition(sc.objects, o);
      const target = parent ? sc.objects.find((x) => x.id === parent) : null;
      const pw: Vec3 = target ? worldPosition(sc.objects, target) : [0, 0, 0];
      o.parent = parent;
      o.position = [w[0] - pw[0], w[1] - pw[1], w[2] - pw[2]];
    });
    const name = all.find((x) => x.id === id)?.name ?? tr('Object');
    showToast(parent ? tr`${name} is now under ${all.find((x) => x.id === parent)?.name ?? tr('it')}` : tr`${name} is at the top level`);
    setMoveFor(null);
  };

  const mode2d = (s.mode ?? p.mode) === '2d';
  const round = (v: number) => Math.round(v * 100) / 100;
  const openRepeat = (o: SceneObject) => {
    const w = Math.abs(o.scale[0]) * (o.sprite?.width ?? 1);
    const h = mode2d ? Math.abs(o.scale[1]) * (o.sprite?.height ?? 1) : Math.abs(o.scale[2]);
    setRep({ cols: 5, rows: 1, dx: round(Math.max(0.2, w + 0.2)), dRow: round(Math.max(0.2, h + 0.2)) });
    setRepeatFor(o.id); setMoveFor(null);
  };
  const repeating = repeatFor ? all.find((x) => x.id === repeatFor) ?? null : null;
  const repeatCount = Math.min(MAX_REPEAT, Math.max(1, Math.floor(rep.cols)) * Math.max(1, Math.floor(rep.rows)) - 1);
  const doRepeat = () => {
    if (!repeating || repeatCount < 1) return;
    const copies = makeRepeats(all, repeating, { ...rep, rowAxis: mode2d ? 1 : 2 });
    update((d) => { currentScene(d).objects.push(...copies); });
    const n = copies.filter((c) => c.parent === repeating.parent).length;
    showToast(`${tn(n, '{n} copy added', '{n} copies added')} (${repeating.name})`);
    setRepeatFor(null);
  };

  const moving = moveFor ? all.find((x) => x.id === moveFor) ?? null : null;
  const blocked = moving ? descendants(all, moving.id) : new Set<string>();
  const candidates = moving ? all.filter((x) => x.id !== moving.id && !blocked.has(x.id)).sort((a, b) => Number(b.kind === 'group') - Number(a.kind === 'group')) : [];

  return (
    <>
      <TopBar title={tr('Objects')} subtitle={`${s.name} · ${tn(all.length, '{n} object', '{n} objects')}`}
        right={<>
          <IconButton icon={search === null ? 'search' : 'close'} label={search === null ? tr('Search objects') : tr('Close search')} onClick={() => setSearch(search === null ? '' : null)} />
          <IconButton icon="play" label={tr('Play test')} variant="surface" size={18} onClick={() => go('play')} />
        </>} />
      {search !== null ? (
        <div style={{ padding: '8px 16px 0', flex: 'none' }}>
          <input autoFocus value={search} placeholder={tr('Search by name, kind or tag')} onInput={(e) => setSearch((e.currentTarget as HTMLInputElement).value)} style={{ width: '100%' }} />
        </div>
      ) : null}
      <div class="mm-body is-tight">
        {rows.length === 0 ? (
          <Empty>{q ? tr`Nothing called "${search}" here.` : tr('Nothing in this scene yet. Add something below.')}</Empty>
        ) : rows.map(({ o, depth }) => {
          const on = selectedId.value === o.id;
          const label = kindLabel(o, all);
          return (
            <div key={o.id}>
              <div class={`mm-list-row${on ? ' is-on' : ''}`} style={{ paddingLeft: 8 + depth * 20, paddingRight: 0, gap: 0 }}>
                <button onClick={() => open(o)} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, textAlign: 'left' }}>
                  <span class="mm-dot" style={{ background: KIND_COLOR[o.kind] ?? '#A6ACB8' }} />
                  <span class="name" style={{ fontWeight: on ? 600 : 400, opacity: o.visible ? 1 : 0.55 }}>{o.name}</span>
                  <span class="kind">{o.visible ? label : tr`hidden · ${label}`}</span>
                  <span style={{ color: 'var(--dim)', display: 'inline-flex' }}><Icon.chevron size={16} /></span>
                </button>
                <IconButton icon="more" label={tr`More for ${o.name}`} size={16} onClick={() => { setMenuFor(menuFor === o.id ? null : o.id); setMoveFor(null); }} />
              </div>
              {menuFor === o.id ? (
                <div class="mm-card mm-fade-in" style={{ margin: '2px 0 6px', marginLeft: 8 + depth * 20, gap: 2 }}>
                  <button class="mm-list-row" onClick={() => { setMenuFor(null); setMoveFor(o.id); }}><Icon.group size={16} /><span class="name">{tr('Move under…')}</span><span class="kind">{o.parent ? tr`in ${all.find((x) => x.id === o.parent)?.name ?? ''}` : tr('top level')}</span></button>
                  <button class="mm-list-row" onClick={() => { setMenuFor(null); const c = duplicateObject(o.id); if (c) showToast(tr`${c.name} added`); }}><Icon.dup size={16} /><span class="name">{tr('Duplicate')}</span></button>
                  <button class="mm-list-row" onClick={() => { setMenuFor(null); openRepeat(o); }}><Icon.dup size={16} /><span class="name">{tr('Repeat…')}</span><span class="kind">{tr('row or grid of copies')}</span></button>
                  <button class="mm-list-row" onClick={() => { setMenuFor(null); updateObject(o.id, (x) => { x.visible = !x.visible; }); }}>{o.visible ? <Icon.eyeOff size={16} /> : <Icon.eye size={16} />}<span class="name">{o.visible ? tr('Hide in play') : tr('Show in play')}</span></button>
                  <button class="mm-list-row" onClick={() => { setMenuFor(null); select(o.id); go('scene'); }}><Icon.scene size={16} /><span class="name">{tr('Show in the scene')}</span></button>
                  <button class="mm-list-row" style={{ color: 'var(--red-text)' }} onClick={() => { setMenuFor(null); const n = descendants(all, o.id).size; if (confirm(n ? tr`Remove ${o.name} and ${tn(n, 'the {n} object under it', 'the {n} objects under it')}?` : tr`Remove ${o.name}?`)) { removeObject(o.id); showToast(`${o.name} removed`); } }}><Icon.trash size={16} /><span class="name">{tr('Remove')}</span></button>
                </div>
              ) : null}
            </div>
          );
        })}
        <div class="mm-hint" style={{ padding: '6px 8px 0' }}>{tr('Tap … to move an object under another one, or into a group.')}</div>
      </div>

      {repeating ? (
        <Sheet>
          <div class="mm-row">
            <div class="grow"><div class="mm-sheet-title">{tr`Repeat "${repeating.name}"`}</div><div class="mm-sheet-sub">{tr('Copies in a row or a grid, starting at the original. Undo removes them all.')}</div></div>
            <Button variant="ghost" size="sm" onClick={() => setRepeatFor(null)}>{tr('Cancel')}</Button>
          </div>
          <div class="mm-grid-2" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            <RepeatField label={tr('Across')} step={1} value={rep.cols} onChange={(v) => setRep({ ...rep, cols: Math.max(1, Math.min(100, Math.round(v))) })} />
            <RepeatField label={tr('Rows')} step={1} value={rep.rows} onChange={(v) => setRep({ ...rep, rows: Math.max(1, Math.min(100, Math.round(v))) })} />
            <RepeatField label={tr('Gap X')} step={0.1} value={rep.dx} onChange={(v) => setRep({ ...rep, dx: v })} />
            <RepeatField label={mode2d ? tr('Gap Y') : tr('Gap Z')} step={0.1} value={rep.dRow} onChange={(v) => setRep({ ...rep, dRow: v })} />
          </div>
          <div class="mm-hint">{mode2d ? tr('Gaps are from one copy\'s middle to the next; use a minus number to go left or down.') : tr('Gaps are from one copy\'s middle to the next; use a minus number to go left or forward.')}{descendants(all, repeating.id).size ? ` ${tr('Objects under it are copied too.')}` : ''}</div>
          <Button variant="primary" block disabled={repeatCount < 1} onClick={doRepeat}>{repeatCount < 1 ? tr('Nothing to add') : tn(repeatCount, 'Add {n} copy', 'Add {n} copies')}</Button>
        </Sheet>
      ) : moving ? (
        <Sheet>
          <div class="mm-row">
            <div class="grow"><div class="mm-sheet-title">{tr`Move "${moving.name}" under…`}</div><div class="mm-sheet-sub">{tr('It keeps its place in the world and follows what it is under.')}</div></div>
            <Button variant="ghost" size="sm" onClick={() => setMoveFor(null)}>{tr('Cancel')}</Button>
          </div>
          <div style={{ maxHeight: '38vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
            <button class={`mm-list-row${moving.parent === null ? ' is-on' : ''}`} onClick={() => moveUnder(moving.id, null)}><span class="mm-dot" style={{ background: '#5A6070' }} /><span class="name">{tr('Top level')}</span><span class="kind">{tr('no parent')}</span></button>
            {candidates.map((c) => (
              <button key={c.id} class={`mm-list-row${moving.parent === c.id ? ' is-on' : ''}`} onClick={() => moveUnder(moving.id, c.id)}>
                <span class="mm-dot" style={{ background: KIND_COLOR[c.kind] ?? '#A6ACB8' }} /><span class="name">{c.name}</span><span class="kind">{c.kind === 'group' ? kindLabel(c, all) : named(c.kind, 'kind')}</span>
              </button>
            ))}
          </div>
        </Sheet>
      ) : (
        <Sheet>
          <div class="mm-row">
            <div class="mm-sheet-title grow">{more ? tr('Shapes and more') : tr('Add to the scene')}</div>
            {more ? <Button variant="ghost" size="sm" onClick={() => setMore(false)}>{tr('Back')}</Button> : sel ? <span class="mm-hint">{tr`next to ${sel.name}`}</span> : null}
          </div>
          {more ? (
            <div class="mm-grid-3">
              {MORE.map((m) => { const I = Icon[m.icon]; return (
                <button key={m.label} title={m.hint} style={{ height: 64, borderRadius: 12, background: 'var(--surface-2)', color: 'var(--text)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 5, fontSize: 11, fontWeight: 600 }} onClick={() => add(m.kind, m.label, m.shape)}>
                  <I size={22} />{m.label}
                </button>
              ); })}
            </div>
          ) : (
            <div class="mm-grid-4">
              {TILES.map((t) => { const I = Icon[t.icon]; return (
                <button key={t.id} style={{ height: 64, borderRadius: 12, background: t.id === 'more' ? 'transparent' : 'var(--surface-2)', border: t.id === 'more' ? '1px dashed var(--line-2)' : 0, color: 'var(--text)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 5, fontSize: 11, fontWeight: 600 }} onClick={() => onTile(t.id)}>
                  <I size={22} />{t.label}
                </button>
              ); })}
              {/* The rest of the last row. */}
              <div style={{ gridColumn: 'span 3', display: 'flex', fontSize: 12, lineHeight: 1.3 }}><MusicDoor>{musicDoorText(p)}</MusicDoor></div>
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}
