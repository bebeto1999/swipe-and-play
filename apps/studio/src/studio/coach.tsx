/**
 * The guided first game: four small moves on an example project, then a nudge to export.
 *
 * Shows over the studio when the open project came from an example and the guide has not been
 * finished or skipped for it. Screens report progress with
 * `window.dispatchEvent(new CustomEvent('mm-coach', { detail }))`: 'moved' after a gizmo drag,
 * 'described' when a behaviour is kept, 'rule' when a rule is added, 'played' when a play test loads.
 * Progress is kept per project in meta 'coach' as { [projectId]: { step, done, got } }.
 */
import { t as tr } from '@sap/shared/i18n';
import { useEffect } from 'preact/hooks';
import { signal } from '@preact/signals';
import type { SceneObject } from '@sap/mminer/core/schema';
import { getMeta, setMeta } from '@sap/mminer/storage/db';
import { project, scene, select } from './store';
import { go, route, TAB_SCREENS } from './router';
import { Button } from './components/ui';
import { Icon } from './components/icons';

export type CoachEvent = 'moved' | 'described' | 'rule' | 'played';

export interface CoachEntry {
  /** Index of the current task (0..3); 4 when all four are done. */
  step: number;
  /** Finished or skipped: the card stays hidden for this project. */
  done: boolean;
  /** Events already received, in any order. */
  got?: CoachEvent[];
}

type CoachMeta = Record<string, CoachEntry>;

const META_KEY = 'coach';

interface Step { event: CoachEvent; text: string; show: () => void; }

const VISUAL_KINDS = new Set(['sprite', 'primitive', 'model', 'character']);

/** The object a newcomer is most likely meant to touch: the player, else a character, else anything visible with behaviours. */
function heroObject(): SceneObject | null {
  const s = scene.value;
  if (!s) return null;
  const lower = (o: SceneObject) => o.tags.map((t) => t.toLowerCase());
  const shown = s.objects.filter((o) => o.visible !== false);
  return shown.find((o) => lower(o).includes('player'))
    ?? shown.find((o) => o.name.toLowerCase() === 'player')
    ?? shown.find((o) => o.kind === 'character')
    ?? shown.find((o) => VISUAL_KINDS.has(o.kind) && o.behaviours.length > 0)
    ?? shown.find((o) => VISUAL_KINDS.has(o.kind))
    ?? null;
}

export const COACH_STEPS: Step[] = [
  {
    event: 'moved',
    get text() { const o = heroObject(); return tr`Tap ${o && o.name.toLowerCase() !== 'player' ? o.name : tr('the Player')} in the scene and drag it`; },
    show: () => { const o = heroObject(); if (o) select(o.id); go('scene'); },
  },
  {
    event: 'described',
    text: tr('Describe a behaviour in words'),
    show: () => { const o = heroObject(); if (o) { select(o.id); go('describe', o.id, 'new'); } else go('scene'); },
  },
  {
    event: 'rule',
    text: tr('Add a rule, step by step or from a sentence'),
    show: () => go('logic', 'sentence'),
  },
  {
    event: 'played',
    text: tr('Play it'),
    show: () => go('play'),
  },
];

/** Live state for the open project: null entry until the meta has loaded. */
export const coachState = signal<{ projectId: string | null; entry: CoachEntry | null }>({ projectId: null, entry: null });
const collapsed = signal(true);
let metaAll: CoachMeta = {};

function stepOf(got: CoachEvent[]): number {
  const i = COACH_STEPS.findIndex((s) => !got.includes(s.event));
  return i < 0 ? COACH_STEPS.length : i;
}

async function loadFor(projectId: string) {
  try { metaAll = await getMeta<CoachMeta>(META_KEY, {}); } catch { metaAll = {}; }
  if (project.value?.id !== projectId) return;
  const stored = metaAll[projectId];
  const got = stored?.got ?? [];
  const entry: CoachEntry = stored ? { step: stored.done ? stored.step : stepOf(got), done: stored.done, got } : { step: 0, done: false, got: [] };
  coachState.value = { projectId, entry };
}

function persist(projectId: string, entry: CoachEntry) {
  metaAll = { ...metaAll, [projectId]: entry };
  coachState.value = { projectId, entry };
  void setMeta(META_KEY, metaAll).catch(() => undefined);
}

/** Feeds one progress event to the guide. Exported so tests and other screens can call it directly. */
export function coachEvent(detail: string) {
  const { projectId, entry } = coachState.value;
  if (!projectId || !entry || entry.done) return;
  const ev = detail as CoachEvent;
  if (!COACH_STEPS.some((s) => s.event === ev)) return;
  const got = entry.got ?? [];
  if (got.includes(ev)) return;
  const next = [...got, ev];
  persist(projectId, { step: stepOf(next), done: false, got: next });
}

function finish(projectId: string, entry: CoachEntry) {
  persist(projectId, { ...entry, done: true });
}

export function Coach() {
  const p = project.value;
  const r = route.value;
  const projectId = p?.id ?? null;

  useEffect(() => {
    collapsed.value = false;
    if (!projectId) { coachState.value = { projectId: null, entry: null }; return; }
    void loadFor(projectId);
  }, [projectId]);

  useEffect(() => {
    const onEvent = (e: Event) => coachEvent(String((e as CustomEvent).detail ?? ''));
    window.addEventListener('mm-coach', onEvent);
    return () => window.removeEventListener('mm-coach', onEvent);
  }, []);

  if (!p || !p.example) return null;
  const st = coachState.value;
  if (st.projectId !== p.id || !st.entry || st.entry.done) return null;
  if (r.screen === 'play' || r.screen === 'games') return null;

  const entry = st.entry;
  const got = entry.got ?? [];
  const stepIndex = stepOf(got);
  const total = COACH_STEPS.length;
  const finished = stepIndex >= total;
  const onTab = TAB_SCREENS.includes(r.screen);
  // In the page flow, just above the tab bar: the screen above shrinks instead of being covered.
  const style = { position: 'relative' as const, left: 'auto', right: 'auto', bottom: 'auto', margin: '6px 8px 6px', flex: 'none', boxShadow: 'none' };
  const pct = `${Math.round((Math.min(stepIndex, total) / total) * 100)}%`;

  if (finished) {
    return (
      <div class="mm-coach mm-fade-in" style={style} role="status">
        <div class="mm-row">
          <span style={{ color: 'var(--accent)', display: 'inline-flex' }}><Icon.sparkle size={18} /></span>
          <div class="grow" style={{ fontWeight: 600 }}>{tr('Nice: your first game is yours.')}</div>
        </div>
        <div class="mm-muted" style={{ fontSize: 12 }}>{tr('Export it as HTML whenever you like. It runs on any phone, offline, from one file.')}</div>
        <div class="mm-row">
          <Button variant="primary" size="sm" icon="export" onClick={() => { finish(p.id, entry); go('export'); }}>{tr('Export')}</Button>
          <Button variant="ghost" size="sm" onClick={() => finish(p.id, entry)}>{tr('Close')}</Button>
        </div>
      </div>
    );
  }

  const step = COACH_STEPS[stepIndex];
  const label = tr`${stepIndex + 1} of ${total} · ${step.text}`;

  if (!onTab || collapsed.value) {
    return (
      <div class="mm-coach mm-fade-in" style={{ ...style, flexDirection: 'row', alignItems: 'center', padding: '8px 12px' }} role="status">
        <span style={{ color: 'var(--accent)', display: 'inline-flex', flex: 'none' }}><Icon.sparkle size={16} /></span>
        <div class="grow" style={{ minWidth: 0, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</div>
        <Button variant="primary" size="xs" onClick={step.show}>{tr('Show me')}</Button>
        {onTab ? <Button variant="ghost" size="xs" onClick={() => { collapsed.value = false; }}>{tr('More')}</Button> : null}
      </div>
    );
  }

  return (
    <div class="mm-coach mm-fade-in" style={style} role="status" aria-label={tr('Your first game guide')}>
      <div class="mm-row">
        <span style={{ color: 'var(--accent)', display: 'inline-flex', flex: 'none' }}><Icon.sparkle size={18} /></span>
        <div class="grow" style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: 14 }}>{tr('Your first game in four moves')}</div>
        <Button variant="ghost" size="xs" onClick={() => finish(p.id, entry)}>{tr('Skip the guide')}</Button>
      </div>
      <div class="mm-progress" aria-label={tr`${stepIndex} of ${total} done`}><i style={{ width: pct }} /></div>
      <div style={{ fontSize: 13, fontWeight: 600 }}>{label}</div>
      <div class="mm-row">
        <Button variant="primary" size="sm" onClick={step.show}>{tr('Show me')}</Button>
        <Button variant="ghost" size="sm" onClick={() => coachEvent(step.event)} title={tr('Mark this move as done')}>{tr('Done')}</Button>
        <span class="grow" />
        <Button variant="ghost" size="xs" onClick={() => { collapsed.value = true; }}>{tr('Hide')}</Button>
      </div>
    </div>
  );
}
