/**
 * Game flow: the scenes as a chain with the links between them, the screens over any scene,
 * and what is saved on the player's device. Design canvas: 7 · Flow.
 */
import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { LOOKS, LOOK_NAMES, newScene, newScreen } from '@sap/mminer/core/defaults';
import type { LookId, Project, Scene, Screen, Transition } from '@sap/mminer/core/schema';
import { project, scene as currentScene, setScene, update, showToast } from '../store';
import { go } from '../router';
import { Button, Chip, IconButton, Label, Segmented, TopBar } from '../components/ui';
import { Icon } from '../components/icons';
import {
  SCREEN_KIND_NAMES, TRANSITIONS, TRANSITION_NAMES, applyDefaultTransition, deepCloneScene, deleteSceneFrom, freeSceneName, freeScreenName,
  joinLinks, linksBetween, moveScene, otherLinks, renameSceneIn, savedVariables, sceneSummary, screenSummary, sharedTransition,
} from '../flow/helpers';
import { groundColor } from '../flow/preview';

const LOOK_ORDER: LookId[] = ['sunny', 'night', 'neon', 'studio', 'flat'];

export function FlowScreen() {
  const p = project.value;
  const cur = currentScene.value;
  const [settings, setSettings] = useState(false);
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  if (!p) return null;

  const start = p.scenes.find((s) => s.id === p.start) ?? p.scenes[0];
  const saved = savedVariables(p);

  const addScene = () => {
    const s = newScene(freeSceneName(p), p.mode === '2d' ? '2d' : undefined);
    update((d) => { d.scenes.push(s); });
    setScene(s.id);
    showToast(`${s.name} added`);
  };
  const addScreen = (kind: Screen['kind']) => {
    const s = newScreen(freeScreenName(p, kind), kind);
    update((d) => { d.screens.push(s); });
    setAdding(false);
    go('screen', s.id);
  };

  return (
    <>
      <TopBar title="Game flow" subtitle={`${p.scenes.length} scene${p.scenes.length === 1 ? '' : 's'} · ${p.screens.length} screen${p.screens.length === 1 ? '' : 's'} · starts at ${start?.name ?? '?'}`}
        right={<>
          <Button variant="ghost" size="sm" onClick={() => setSettings(!settings)}>Settings</Button>
          <IconButton icon="play" label="Play test" variant="surface" size={18} onClick={() => go('play')} />
        </>} />
      <div class="mm-body" style={{ padding: '14px 16px', gap: 0 }}>
        {settings ? <FlowSettings p={p} onClose={() => setSettings(false)} /> : null}

        {p.scenes.map((s, i) => {
          const next = p.scenes[i + 1];
          const links = next ? linksBetween(p, s, next) : [];
          return (
            <div key={s.id}>
              <SceneCard p={p} s={s} isStart={s.id === p.start} isCurrent={s.id === cur?.id} next={next}
                menuOpen={menu === s.id} onMenu={() => setMenu(menu === s.id ? null : s.id)} />
              {menu === s.id ? <SceneMenu p={p} s={s} index={i} onClose={() => setMenu(null)} /> : null}
              {next ? (
                <button class="mm-row" style={{ minHeight: 26, padding: '0 0 0 33px', gap: 8, width: '100%', textAlign: 'left', alignItems: 'stretch' }} onClick={() => setOpen(open === i ? null : i)} title={joinLinks(links) || 'No link yet'}>
                  <div style={{ width: 2, background: 'var(--dim)', flex: 'none', minHeight: 26 }} />
                  <span class="mm-small" style={{ flex: 1, minWidth: 0, color: links.length ? 'var(--muted)' : 'var(--dim)', alignSelf: 'center', whiteSpace: open === i ? 'normal' : 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', padding: '4px 0' }}>
                    {links.length ? joinLinks(links) : 'no link yet'}
                  </span>
                </button>
              ) : null}
            </div>
          );
        })}

        <div style={{ marginTop: 14 }}><Label>Screens over any scene</Label></div>
        {p.screens.length === 0 ? <div class="mm-hint" style={{ marginTop: 6 }}>No screens yet. A HUD shows the score, an overlay pauses the game, a loading screen shows your logo.</div> : null}
        <div class="mm-grid-3" style={{ marginTop: 6 }}>
          {p.screens.map((s) => (
            <button key={s.id} class="mm-card" style={{ padding: 10, gap: 2, textAlign: 'left', alignItems: 'stretch' }} onClick={() => go('screen', s.id)}>
              <span style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name}</span>
              <span class="mm-small mm-muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{screenSummary(s)}</span>
            </button>
          ))}
        </div>

        <div class="mm-grid-2" style={{ marginTop: 12 }}>
          <Button variant="ghost" size="lg" block onClick={addScene}>+ Scene</Button>
          <Button variant={adding ? 'accent' : 'ghost'} size="lg" block onClick={() => setAdding(!adding)}>+ Screen</Button>
        </div>
        {adding ? (
          <div class="mm-card mm-fade-in" style={{ marginTop: 8, gap: 4 }}>
            <Label>What kind of screen?</Label>
            {([
              ['hud', 'Over a scene while it plays: score, timer, a pause button.'],
              ['overlay', 'On top of everything, pausing the game: pause, game over, a shop.'],
              ['loading', 'Shown while a scene loads: your title or logo.'],
            ] as Array<[Screen['kind'], string]>).map(([kind, about]) => (
              <button key={kind} class="mm-list-row" onClick={() => addScreen(kind)}>
                <div class="name"><div style={{ fontWeight: 600 }}>{SCREEN_KIND_NAMES[kind]}</div><div class="mm-small mm-muted" style={{ whiteSpace: 'normal' }}>{about}</div></div>
                <Icon.plus size={16} />
              </button>
            ))}
          </div>
        ) : null}

        <button class="mm-card" style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, textAlign: 'left' }} onClick={() => go('variables')}>
          <span>Saved data on the player's device</span>
          {saved.length ? (
            <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>{saved.map((v) => <Chip key={v} muted>{v}</Chip>)}</span>
          ) : <span class="mm-muted" style={{ fontWeight: 600 }}>none yet</span>}
        </button>
        <div class="mm-hint" style={{ marginTop: 6 }}>Variables marked "saved" keep their value between plays. Tap to manage them.</div>
      </div>
    </>
  );
}

// ---------- the scene card ----------

function SceneThumb({ s }: { s: Scene }) {
  const look = LOOKS[s.look] ?? LOOKS.sunny;
  const sky = s.lookOverrides?.sky ?? look.sky;
  const horizon = s.lookOverrides?.horizon ?? look.horizon;
  const flat = s.mode === '2d' || s.look === 'flat';
  return (
    <div style={{ width: 44, height: 44, borderRadius: 8, flex: 'none', position: 'relative', overflow: 'hidden', background: `linear-gradient(${sky}, ${horizon})` }} aria-hidden="true">
      {!flat ? (
        <>
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 16, background: groundColor(s) }} />
          <div style={{ position: 'absolute', left: 8, right: 8, bottom: 7, height: 2, background: 'rgba(255,255,255,0.55)', borderRadius: 1 }} />
        </>
      ) : (
        <div style={{ position: 'absolute', left: 14, top: 14, width: 16, height: 16, borderRadius: 4, background: 'var(--primary)' }} />
      )}
    </div>
  );
}

function SceneCard({ p, s, isStart, isCurrent, next, menuOpen, onMenu }: { p: Project; s: Scene; isStart: boolean; isCurrent: boolean; next?: Scene; menuOpen: boolean; onMenu: () => void }) {
  const also = otherLinks(p, s, next);
  return (
    <div class="mm-row" style={{
      borderRadius: 14, background: isCurrent ? 'var(--surface-2)' : 'var(--surface)', border: `1px solid ${isCurrent ? 'var(--primary)' : 'var(--line-2)'}`,
      boxShadow: isCurrent ? '0 0 0 1px var(--primary)' : undefined, padding: '12px 4px 12px 12px', gap: 12, alignItems: 'center',
    }}>
      <button class="mm-row grow" style={{ gap: 12, textAlign: 'left', minWidth: 0 }} onClick={() => { setScene(s.id); go('scene'); }}>
        <SceneThumb s={s} />
        <div class="grow" style={{ minWidth: 0 }}>
          <div class="mm-row" style={{ gap: 6 }}>
            <span style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name}</span>
            {isStart ? <span style={{ padding: '2px 6px', borderRadius: 5, background: 'var(--accent-bg)', color: 'var(--accent)', fontSize: 10, fontWeight: 600, flex: 'none' }}>START</span> : null}
          </div>
          <div class="mm-small" style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sceneSummary(p, s)}</div>
          {also.length ? <div class="mm-small" style={{ color: 'var(--dim)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={also.join(' · ')}>{also.join(' · ')}</div> : null}
        </div>
      </button>
      <IconButton icon="more" label={`More for ${s.name}`} variant={menuOpen ? 'surface' : undefined} size={18} onClick={onMenu} />
    </div>
  );
}

function SceneMenu({ p, s, index, onClose }: { p: Project; s: Scene; index: number; onClose: () => void }) {
  const huds = p.screens.filter((x) => x.kind === 'hud');
  const edit = (fn: (sc: Scene, d: Project) => void) => update((d) => { const sc = d.scenes.find((x) => x.id === s.id); if (sc) fn(sc, d); });
  const rename = () => {
    const n = prompt('Scene name', s.name);
    if (n && n.trim() && n.trim() !== s.name) update((d) => renameSceneIn(d, s.id, n.trim()));
  };
  const duplicate = () => {
    const copy = deepCloneScene(s);
    update((d) => { const i = d.scenes.findIndex((x) => x.id === s.id); d.scenes.splice(i + 1, 0, copy); });
    showToast(`${copy.name} added after ${s.name}`);
    onClose();
  };
  const remove = () => {
    if (p.scenes.length <= 1) { showToast('A game needs at least one scene', true); return; }
    if (!confirm(`Delete the scene ${s.name}? Its objects and rules go with it.`)) return;
    const wasCurrent = currentScene.value?.id === s.id;
    update((d) => { deleteSceneFrom(d, s.id); });
    const remaining = project.value?.scenes[0];
    if (wasCurrent && remaining) setScene(remaining.id);
    showToast(`${s.name} deleted`);
    onClose();
  };
  const row = (label: string, icon: JSX.Element, onClick: () => void, opts: { disabled?: boolean; danger?: boolean } = {}) => (
    <button class="mm-list-row" style={{ opacity: opts.disabled ? 0.4 : 1, color: opts.danger ? 'var(--red-text)' : undefined, minHeight: 40 }} disabled={opts.disabled} onClick={onClick}>{icon}<span class="name">{label}</span></button>
  );
  return (
    <div class="mm-card mm-fade-in" style={{ margin: '6px 0 0 16px', gap: 2 }}>
      {row('Rename', <Icon.edit size={16} />, () => { rename(); onClose(); })}
      {row('Duplicate', <Icon.dup size={16} />, duplicate)}
      {row(s.id === p.start ? 'Starts the game' : 'Set as start', <Icon.play size={14} />, () => { update((d) => { d.start = s.id; }); showToast(`The game starts at ${s.name}`); onClose(); }, { disabled: s.id === p.start })}
      <div class="mm-grid-2" style={{ padding: '2px 0' }}>
        <Button size="sm" variant="ghost" disabled={index === 0} onClick={() => update((d) => moveScene(d, s.id, -1))}>Move up</Button>
        <Button size="sm" variant="ghost" disabled={index === p.scenes.length - 1} onClick={() => update((d) => moveScene(d, s.id, 1))}>Move down</Button>
      </div>
      <div style={{ padding: '6px 8px 2px' }}><Label>Transition into it</Label></div>
      <div style={{ padding: '0 8px' }}>
        <Segmented<Transition> value={(s.transition ?? '') as Transition} onChange={(t) => edit((sc) => { sc.transition = t; })} options={TRANSITIONS.map((t) => ({ value: t, label: TRANSITION_NAMES[t] }))} />
      </div>
      <div style={{ padding: '8px 8px 2px' }}><Label>HUD screens</Label></div>
      <div style={{ padding: '0 8px' }}>
        {huds.length === 0 ? <div class="mm-hint">No HUD screens yet. Add one with "+ Screen".</div> : (
          <div class="mm-chips" style={{ flexWrap: 'wrap' }}>
            {huds.map((h) => { const on = s.hud.includes(h.id); return <Chip key={h.id} on={on} outline={!on} onClick={() => edit((sc) => { sc.hud = on ? sc.hud.filter((x) => x !== h.id) : [...sc.hud, h.id]; })}>{h.name}</Chip>; })}
          </div>
        )}
      </div>
      <div style={{ padding: '8px 8px 2px' }}><Label>Look</Label></div>
      <div style={{ padding: '0 8px 6px' }}>
        <select value={s.look} onChange={(e) => { const look = (e.currentTarget as HTMLSelectElement).value as LookId; edit((sc) => { sc.look = look; }); }}>
          {LOOK_ORDER.map((l) => <option key={l} value={l}>{LOOK_NAMES[l]}</option>)}
        </select>
      </div>
      {row(p.scenes.length <= 1 ? 'Delete (the last scene stays)' : 'Delete scene', <Icon.trash size={16} />, remove, { disabled: p.scenes.length <= 1, danger: true })}
    </div>
  );
}

// ---------- settings ----------

function FlowSettings({ p, onClose }: { p: Project; onClose: () => void }) {
  const shared = sharedTransition(p);
  return (
    <div class="mm-card mm-fade-in is-accent" style={{ marginBottom: 12, gap: 8 }}>
      <div class="mm-row"><span class="mm-sheet-title grow" style={{ fontSize: 14 }}>Flow settings</span><IconButton icon="close" label="Close settings" size={18} onClick={onClose} /></div>
      <Label>The game starts at</Label>
      <select value={p.start} onChange={(e) => { const id = (e.currentTarget as HTMLSelectElement).value; update((d) => { d.start = id; }); }}>
        {p.scenes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <Label>Default transition</Label>
      <Segmented<Transition> value={(shared ?? '') as Transition} onChange={(t) => { update((d) => applyDefaultTransition(d, t)); showToast(`Scenes ${shared ? 'now ' : ''}${TRANSITION_NAMES[t].toLowerCase()} in`); }} options={TRANSITIONS.map((t) => ({ value: t, label: TRANSITION_NAMES[t] }))} />
      <div class="mm-hint">{shared ? `Every scene uses ${shared}.` : 'Scenes differ.'} A scene with its own transition (from its … menu) keeps it.</div>
      <Label>Project mode</Label>
      <div class="mm-row" style={{ minHeight: 40, padding: '0 12px', borderRadius: 10, background: 'var(--surface-2)' }}>
        <b style={{ fontFamily: 'var(--font-head)' }}>{p.mode === '2d' ? '2D' : '3D'}</b>
        <span class="mm-small mm-muted grow">New scenes start like this. Switch one scene with the 2D / 3D button in the Scene tab.</span>
      </div>
    </div>
  );
}
