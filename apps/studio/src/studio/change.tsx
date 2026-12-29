/**
 * "Change with AI" (the owner, 2026-12-09: "Games should be editable by the AI maker, in case the user
 * that made a game using the AI has feedback"). A game the AI made keeps the AI's plan beside it
 * (ai/plan-record.ts). The creator says what should change; the plan and their words go to the AI the
 * way a repair does (GameBuildRequest.previous with `change`), then the same test play, screenshots and
 * review rounds as a new build. The changed game replaces the open one's content in ONE undo step,
 * keeping its id, name, saved or draft state and settings (the AI's UI theme comes with the change).
 *
 * Only a game with a kept plan shows the button (the Scene's top bar, the AI maker's ready screen).
 * A game edited by hand since the AI's last version is warned about before anything is sent.
 *
 * The ending (the owner, 2026-12-14: "One of the games that I made using the AI had no end"): a game the
 * AI made before results scenes ended a run in the feed gets its "Run ends on" scene set from its plan
 * when it is opened (mendEnding, once); a change that still leaves the game with no ending says so in
 * plain words, with a button that sends that fix (fixEnding); and the Scene's "Edit with AI" button
 * opens this sheet for a game the AI made (EditWithAiButton).
 */
import { t as tr } from '@sap/shared/i18n';
import { batch, computed, effect, signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Project } from '@sap/mminer/core/schema';
import { endsRuns } from '@sap/mminer/export/swipeandplay';
import { resultsScenes } from '@sap/mminer/runtime/feed';
import { buildsLeft, CHANGE_MAX, makeGame, MakerError, type MakeOptions, type MakeProgress, type MakeResult } from '@/ai/game-maker';
import { planMusic, playSceneOfPlan, resultsScenesOfPlan, type GamePlan } from '@/ai/game-plan';
import { aiHealth } from '@/ai/client';
import { fingerprintOf, loadAiRecord, rememberAiVersion, versionFor, type AiRecord, type AiVersion } from '@/ai/plan-record';
import { aiTokensLeft, project, scene, sceneId, selectedId, showToast, update } from './store';
import { aiReady, explainAiError, STAGE_WORDS, type AiTrouble } from './ai-flow';
import { stayAwake } from './awake';
import { go } from './router';
import { Button, IconButton } from './components/ui';
import { Icon } from './components/icons';
import { SIGN_IN_URL } from './account';
import { track } from './metrics';

// ---------- the open game's record ----------

/** The open game's AI record, or null (not made by the AI, or not loaded yet). */
export const aiRecord = signal<AiRecord | null>(null);
/** "Change with AI" is offered: the open game has a kept plan. */
export const changeShown = computed(() => {
  const p = project.value, r = aiRecord.value;
  return !!p && !!r && r.id === p.id && r.versions.length > 0;
});

let loadedFor: string | null = null;
let loads = 0;
/** The fingerprint of the AI version the open game comes from (the last one it matched). */
let base: string | null = null;
let trackTimer: ReturnType<typeof setTimeout> | null = null;

/** Notes which AI version the open game matches now, if any: after an Undo past a change, the one before. */
function trackBase(): void {
  const p = project.peek(), r = aiRecord.peek();
  if (!p || !r || r.id !== p.id) return;
  const now = fingerprintOf(p);
  if (r.versions.some((v) => v.fingerprint === now)) base = now;
  else base ??= r.versions[r.versions.length - 1].fingerprint;
}

effect(() => {
  const p = project.value;
  const id = p?.id ?? null;
  if (id !== loadedFor) {
    loadedFor = id; base = null; aiRecord.value = null;
    if (id) {
      const n = ++loads;
      void loadAiRecord(id).then((r) => { if (n === loads && project.peek()?.id === id) { aiRecord.value = r; trackBase(); if (r) { mendEnding(r); mendStart(r); } } });
    }
    return;
  }
  // An edit or an Undo: look again once the creator pauses.
  if (!aiRecord.peek()) return;
  if (trackTimer) clearTimeout(trackTimer);
  trackTimer = setTimeout(trackBase, 400);
});

/**
 * A game the AI made before a results scene ended the run in the feed (2026-12-14) has no "Run ends on"
 * scene, so in the feed its runs never ended unless the AI happened to write feed code. Its plan knows the
 * results scene: when such a game is opened and its run would never end (endsRuns), the scene is set from
 * the plan, once, as a normal edit (saved like any other, one Undo step). A game that already ends, or
 * whose "Run ends on" was ever set (even to nothing), is left alone. Outside a feed this changes nothing.
 */
export function mendEnding(r: AiRecord): boolean {
  const p = project.peek();
  if (!p || p.id !== r.id || p.settings.feed?.results?.scenes !== undefined || endsRuns(p)) return false;
  const plan = versionFor(r, p, base).version.plan;
  const ids = resultsScenesOfPlan(plan, p).filter((s) => s.id !== p.start).map((s) => s.id);
  if (!ids.length) return false;
  update((d) => { const feed = (d.settings.feed ??= {}); feed.results = { ...feed.results, scenes: ids }; }, 'ending');
  return true;
}

/**
 * A game the AI made before feed runs started in the play scene (the owner, 2026-12-14: in the feed an AI game
 * should start straight in the game, not on its menu): when it is opened with no "Play in" scene chosen, the
 * plan's play scene is set, once, as a normal edit. A game whose "Play in" was ever set is left alone. Outside
 * a feed this changes nothing: the game still opens on its menu.
 */
export function mendStart(r: AiRecord): boolean {
  const p = project.peek();
  if (!p || p.id !== r.id || p.settings.feed?.play !== undefined) return false;
  const play = playSceneOfPlan(versionFor(r, p, base).version.plan, p);
  if (!play) return false;
  update((d) => { const feed = (d.settings.feed ??= {}); feed.play = { scene: play.id }; }, 'feed-start');
  return true;
}

/** Keeps the AI's plan (and its pitch) with a game it just made or changed; `idea` starts a new record. */
export async function keepAiVersion(p: Project, plan: GamePlan, idea?: AiRecord['idea']): Promise<AiRecord> {
  loads++; // a load still on its way would bring back the record from before
  const r = await rememberAiVersion(p, plan, plan.pitch, idea);
  if (project.peek()?.id === p.id) {
    loadedFor = p.id;
    aiRecord.value = r;
    base = r.versions[r.versions.length - 1].fingerprint;
  }
  return r;
}

// ---------- the change itself ----------

/**
 * The rebuilt game in the open game's place: the AI's content (mode, scenes, screens, variables, assets,
 * scripts, the UI theme) with the open game's id, name, created time, example and other settings
 * (developer mode, the feed listing, the icon; an icon picture the creator added comes along).
 *
 * `music` is what the AI's plan says about it (GamePlan.music). The song of the open game stays, picked by hand or not, and
 * a game without music gets none, unless the plan names another song of ours or says "none": `built` has a song in any
 * case (a new game gets one), so it is not looked at.
 */
export function mergeChange(cur: Project, built: Project, music?: string): Project {
  const next: Project = { ...built, id: cur.id, name: cur.name, createdAt: cur.createdAt, updatedAt: Date.now(), settings: { ...cur.settings } };
  if (cur.example) next.example = cur.example; else delete next.example;
  if (built.settings.ui) next.settings.ui = built.settings.ui; else delete next.settings.ui;
  const said = planMusic({ music });
  if (said === 'none') delete next.settings.music;
  else if (said !== 'keep') next.settings.music = { ...cur.settings.music, song: said };
  // "Run ends on": the rebuilt game has new scenes. A scene the creator chose stays when the new game has one
  // of that name; otherwise the AI's results scene. (Every other feed setting is the creator's and is kept.)
  const chosen = resultsScenes(cur).map((s) => built.scenes.find((b) => b.name === s.name)?.id).filter((id): id is string => !!id);
  const ending = chosen.length ? chosen : built.settings.feed?.results?.scenes ?? [];
  if (ending.length) next.settings.feed = { ...next.settings.feed, results: { ...next.settings.feed?.results, scenes: [...ending] } };
  else if (next.settings.feed?.results?.scenes) { const { scenes: _gone, ...rest } = next.settings.feed.results; next.settings.feed = { ...next.settings.feed, results: rest }; }
  // "Play in" likewise: the creator's scene when the new game has one of that name, else the AI's play scene.
  const before = cur.settings.feed?.play;
  const old = before?.scene ? cur.scenes.find((s) => s.id === before.scene || s.name === before.scene) : undefined;
  const playIn = (old ? built.scenes.find((b) => b.name === old.name)?.id : undefined) ?? built.settings.feed?.play?.scene;
  if (playIn) next.settings.feed = { ...next.settings.feed, play: { ...before, scene: playIn } };
  else if (next.settings.feed?.play) { const { play: _gone, ...rest } = next.settings.feed; next.settings.feed = rest; }
  const icon = cur.settings.icon;
  if (icon && !next.assets.some((a) => a.id === icon)) {
    const picture = cur.assets.find((a) => a.id === icon);
    if (picture) next.assets = [...next.assets, picture]; else delete next.settings.icon;
  }
  return next;
}

/** Puts the changed game in the open one's place as ONE undo step (a saved game autosaves; a draft becomes worth keeping). */
export function applyChange(built: Project, music?: string): void {
  const cur = project.peek();
  if (!cur) return;
  const next = mergeChange(cur, built, music);
  const where = scene.peek()?.name;
  update((d) => {
    Object.assign(d, next);
    if (!next.example) delete d.example;
  });
  const p = project.peek()!;
  batch(() => {
    selectedId.value = null;
    const same = p.scenes.find((s) => s.name === where);
    const richest = [...p.scenes].sort((a, b) => b.objects.length - a.objects.length)[0];
    sceneId.value = (same ?? richest)?.id ?? '';
  });
}

// ---------- the sheet's flow ----------

/** noEnding: the change is in, and the game still has no ending. */
type Phase = 'ask' | 'confirm' | 'working' | 'error' | 'noEnding';
export interface ChangeFlow {
  phase: Phase;
  /** The creator's words. */
  words: string;
  projectId: string;
  name: string;
  progress: MakeProgress | null;
  startedAt: number;
  error: AiTrouble | null;
}
/** The open sheet, or null. */
export const changeFlow = signal<ChangeFlow | null>(null);
/** Tests hand in their own test play and screenshots (the play frame needs a browser). */
export type ChangeMakeOptions = Pick<MakeOptions, 'tester' | 'looker' | 'rounds'>;

let stopper: AbortController | null = null;
let onDone: ((r: MakeResult) => void) | undefined;
let makeWith: ChangeMakeOptions = {};

/** Opens the sheet for the open game (only one with a kept plan). `onDone` runs after the change is in. */
export function openChange(opts: { onDone?: (r: MakeResult) => void; make?: ChangeMakeOptions } = {}): boolean {
  const p = project.peek(), r = aiRecord.peek();
  if (!p || !r || r.id !== p.id || changeFlow.peek()?.phase === 'working') return false;
  onDone = opts.onDone;
  makeWith = opts.make ?? {};
  changeFlow.value = { phase: 'ask', words: '', projectId: p.id, name: p.name, progress: null, startedAt: 0, error: null };
  return true;
}

/**
 * "This game does not end yet": sends the fix through Change with AI, in the creator's kind of words (a game
 * edited by hand since the AI's version still asks first). Opens the sheet when it is not open.
 */
export function fixEnding(opts: { onDone?: (r: MakeResult) => void; make?: ChangeMakeOptions } = {}): boolean {
  const cur = changeFlow.peek();
  if (cur?.phase === 'working') return false;
  if (!cur) { if (!openChange(opts)) return false; }
  else if (opts.onDone) onDone = opts.onDone;
  void sendChange(ENDING_WORDS.request);
  return true;
}

/** Closes the sheet; while the AI works, that stops it and nothing changes. */
export function closeChange(): void {
  const f = changeFlow.peek();
  if (f?.phase === 'working') { stopper?.abort(); showToast(CHANGE_WORDS.stopped); }
  changeFlow.value = null;
}

/** Whether the open game was edited by hand since the AI's version it comes from. */
export function editedSinceAi(): boolean {
  const p = project.peek(), r = aiRecord.peek();
  if (!p || !r || r.id !== p.id) return false;
  trackBase();
  return versionFor(r, p, base).edited;
}

/** Send: a game edited by hand since the AI's version asks first (confirmed: Continue was tapped). */
export async function sendChange(words: string, opts: { confirmed?: boolean } = {}): Promise<void> {
  const f = changeFlow.peek(), p = project.peek(), r = aiRecord.peek();
  const request = words.trim().slice(0, CHANGE_MAX);
  if (!f || f.phase === 'working' || !p || !r || r.id !== p.id || p.id !== f.projectId || !request) return;
  trackBase();
  const { version, edited } = versionFor(r, p, base);
  if (edited && !opts.confirmed) { changeFlow.value = { ...f, phase: 'confirm', words: request }; return; }
  await run(request, version, r);
}

async function run(request: string, version: AiVersion, r: AiRecord): Promise<void> {
  const stop = new AbortController();
  stopper = stop;
  const letSleep = stayAwake();
  changeFlow.value = { ...changeFlow.peek()!, phase: 'working', words: request, progress: { stage: 'design' }, startedAt: Date.now(), error: null };
  const working = () => changeFlow.peek()?.phase === 'working' && !stop.signal.aborted;
  try {
    if (!(await aiReady())) throw new MakerError(tr('The AI is not set up.'), 'offline');
    if (!working()) return; // cancelled before anything was sent
    const result = await makeGame(r.idea.description, r.idea.answers, null, {
      ...makeWith, signal: stop.signal, change: { plan: version.plan, request, song: project.peek()?.settings.music?.song },
      onProgress: (pr) => { const cur = changeFlow.peek(); if (cur?.phase === 'working') changeFlow.value = { ...cur, progress: pr }; },
    });
    if (!working()) return;
    if (project.peek()?.id !== r.id) { changeFlow.value = null; showToast(tr('The change finished after its game was closed, so nothing was changed.'), true); return; }
    applyChange(result.project, result.plan.music);
    await keepAiVersion(project.peek()!, result.plan);
    track('ai_game_changed', { repaired: result.repaired, rounds: result.rounds, score: result.review?.score ?? 0, ok: result.test.ok, ends: !result.noEnding });
    // The change is in. A game that still has no ending is not finished: the sheet stays and says so.
    if (result.noEnding) changeFlow.value = { ...changeFlow.peek()!, phase: 'noEnding', progress: null, error: null };
    else { changeFlow.value = null; showToast(CHANGE_WORDS.done); }
    onDone?.(result);
  } catch (e) {
    const cur = changeFlow.peek();
    if (cur && working()) changeFlow.value = { ...cur, phase: 'error', error: explainAiError(e, 'change') };
  } finally {
    letSleep();
    if (stopper === stop) stopper = null;
    // Swipe & Play settles the answers to what they really used right after their last byte: ask again for what is left.
    if (aiTokensLeft.value !== null) setTimeout(() => { void aiHealth(); }, 1500);
  }
}

// ---------- the button and the sheet ----------

/** The Scene's top bar button: only for a game with a kept plan. */
export function ChangeButton() {
  if (!changeShown.value) return null;
  return <IconButton icon="sparkle" label={CHANGE_WORDS.button} variant="surface" size={20} onClick={() => { openChange(); }} />;
}

/**
 * The Scene's big button, "Edit with AI". A game the AI made opens Change with AI; a game made by hand
 * opens rules from a sentence, the AI editing such a game has.
 */
export function EditWithAiButton() {
  const made = changeShown.value;
  return <Button variant="primary" size="lg" block icon="sparkle" onClick={() => { if (made) openChange(); else go('logic', 'sentence'); }}>{EDIT_WITH_AI}</Button>;
}
export const EDIT_WITH_AI = tr('Edit with AI');

/** A game with no ending, in the creator's words: never code. `request` is what the fix button sends as the change. */
export const ENDING_WORDS = {
  title: tr('This game does not end yet'),
  text: tr('A round never reaches its result, so nobody can finish it or get a score. The AI can fix that.'),
  after: tr('Your change is in, but a round still never reaches its result, so nobody can finish it or get a score. The AI can fix that.'),
  fix: tr('Fix it with AI'),
  later: tr('Not now'),
  request: 'The game does not end yet. Make every round end: when the player loses, and when the player wins, go to the results scene that shows the score with Play again.',
};

export const CHANGE_EXAMPLES = [tr('Make it easier'), tr('Add a timer'), tr('Faster enemies'), tr('Change the colors')];
/** The sheet's words. */
export const CHANGE_WORDS = {
  button: tr('Change with AI'),
  ask: tr('What should change?'),
  replaceTitle: tr('Replace your own changes?'),
  replace: tr('Your own changes since the AI’s last version will be replaced. You can undo afterwards.'),
  done: tr('Changed. Undo brings back the version before.'),
  stopped: tr('Stopped. Nothing was changed.'),
};

const tick = signal(0);

export function ChangeSheet() {
  const f = changeFlow.value;
  const phase = f?.phase;
  useEffect(() => {
    if (!phase) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && phase !== 'working') closeChange(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);
  if (!f) return null;
  return (
    <div class="mm-modal" role="presentation" onClick={(e) => { if (e.target === e.currentTarget && f.phase !== 'working') closeChange(); }}>
      <style>{CSS}</style>
      <div class="mm-sheet mm-modal-sheet mm-fade-in cg-sheet" role="dialog" aria-modal="true" aria-labelledby="cg-title" data-phase={f.phase}>
        <div class="mm-handle" />
        {f.phase === 'ask' ? <Ask f={f} /> : f.phase === 'confirm' ? <Confirm /> : f.phase === 'working' ? <Working f={f} /> : f.phase === 'noEnding' ? <NoEnding /> : <Trouble f={f} />}
      </div>
    </div>
  );
}

function Ask({ f }: { f: ChangeFlow }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [words, setWords] = useState(f.words);
  useEffect(() => { area.current?.focus(); }, []);
  const send = () => { if (words.trim()) void sendChange(words); };
  const add = (x: string) => {
    const t = words.trim().replace(/[.,;]+$/, '');
    setWords(t ? `${t}, ${x[0].toLowerCase()}${x.slice(1)}` : x);
    area.current?.focus();
  };
  const b = buildsLeft(aiTokensLeft.value);
  const left = !b ? '' : b.n === 0 ? ' No AI left for a change today.' : b.sure ? tr` About ${b.n} left today.` : '';
  return (
    <>
      <div class="mm-sheet-title" id="cg-title">{CHANGE_WORDS.ask}</div>
      <div class="mm-sheet-sub">{tr`Say it in your own words. The AI changes ${f.name}, plays it and checks it again.`}</div>
      <textarea ref={area} class="cg-words" rows={3} maxLength={CHANGE_MAX} placeholder={tr('make the enemies slower…')} aria-label={tr('What should change')}
        value={words} onInput={(e) => setWords((e.currentTarget as HTMLTextAreaElement).value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
      <div class="cg-chips">
        {CHANGE_EXAMPLES.map((x) => <button key={x} type="button" class="mm-chip is-outline cg-chip" onClick={() => add(x)}>{x}</button>)}
      </div>
      <Button variant="primary" block icon="sparkle" disabled={!words.trim()} onClick={send}>{tr('Send')}</Button>
      <Button variant="ghost" block onClick={closeChange}>{tr('Cancel')}</Button>
      <div class="cg-note">{tr`It takes about as long as making a game, and uses as much of your AI.${left} You can undo it.`}</div>
    </>
  );
}

function Confirm() {
  const f = changeFlow.value!;
  return (
    <>
      <div class="mm-sheet-title" id="cg-title">{CHANGE_WORDS.replaceTitle}</div>
      <div class="mm-sheet-sub">{CHANGE_WORDS.replace}</div>
      <Button variant="primary" block onClick={() => void sendChange(f.words, { confirmed: true })}>{tr('Continue')}</Button>
      <Button variant="ghost" block onClick={closeChange}>{tr('Cancel')}</Button>
    </>
  );
}

/** The change is in and the game still has no ending: plain words, and the fix one tap away. */
function NoEnding() {
  return (
    <>
      <div class="mm-sheet-title" id="cg-title">{ENDING_WORDS.title}</div>
      <div class="mm-sheet-sub">{ENDING_WORDS.after}</div>
      <Button variant="primary" block icon="sparkle" onClick={() => { fixEnding(); }}>{ENDING_WORDS.fix}</Button>
      <Button variant="ghost" block onClick={closeChange}>{ENDING_WORDS.later}</Button>
    </>
  );
}

function Working({ f }: { f: ChangeFlow }) {
  useEffect(() => {
    const t = setInterval(() => { tick.value++; }, 1000);
    return () => clearInterval(t);
  }, []);
  void tick.value;
  const p = f.progress;
  const stage = p?.stage ?? 'design';
  const round = p?.round ?? 0;
  const ai = p?.ai;
  const words = ai ? `${STAGE_WORDS[ai.stage] ?? tr('Working')}${ai.chars ? tr` · ${Math.round(ai.chars / 100) / 10}k characters` : ''}` : undefined;
  // Polish rounds repeat build, test and look: they all count as the polish step.
  const cur = stage === 'done' ? 4 : stage === 'design' ? 0 : round >= 1 || stage === 'review' || stage === 'ending' ? 3 : stage === 'look' ? 2 : 1;
  const steps: Array<{ label: string; detail?: string }> = [
    { label: tr('Changing the game'), detail: words ?? tr('Reading your words') },
    { label: tr('Building it and test play'), detail: stage === 'test' ? tr('Bots play it to find errors and dead ends') : tr('Objects, art, rules and screens') },
    { label: tr('Looking at it on a phone screen'), detail: p?.detail ?? tr('Screenshots of every scene') },
    { label: tr('Polishing what the AI sees'), detail: stage === 'ending' ? tr`Making sure every round ends${words ? ` · ${words}` : ''}` : tr`Round ${Math.min(2, Math.max(1, round))} of 2${stage === 'review' && words ? ` · ${words}` : ''}` },
  ];
  const secs = Math.max(0, Math.round((Date.now() - f.startedAt) / 1000));
  const mins = Math.floor(secs / 60), rest = secs % 60;
  return (
    <>
      <div class="mm-sheet-title" id="cg-title">{tr`Changing ${f.name}`}</div>
      <div class="mm-sheet-sub">{tr`${mins ? `${mins} min ` : ''}${rest} s · usually 10-15 minutes`}</div>
      <div class="cg-quote">“{f.words}”</div>
      <ol class="cg-steps">
        {steps.map((s, i) => (
          <li key={s.label} class={i < cur ? 'is-done' : i === cur ? 'is-on' : ''}>
            <span class="cg-dot">{i < cur ? <Icon.check size={14} /> : i + 1}</span>
            <span><b>{s.label}</b>{i === cur && s.detail ? <span>{s.detail}</span> : null}</span>
          </li>
        ))}
      </ol>
      <Button variant="ghost" block onClick={closeChange}>{tr('Cancel')}</Button>
      <div class="cg-note">{tr('Keep this page open. Cancel stops it and leaves the game as it was.')}</div>
    </>
  );
}

function Trouble({ f }: { f: ChangeFlow }) {
  const e = f.error;
  if (!e) return null;
  const again = () => void sendChange(f.words, { confirmed: true });
  return (
    <>
      <div class="mm-sheet-title" id="cg-title">{e.title}</div>
      <div class="mm-sheet-sub">{e.text}</div>
      {e.signIn ? (
        <>
          <a class="mm-btn is-primary is-block" href={SIGN_IN_URL}>{tr('Sign in')}</a>
          <Button variant="ghost" block onClick={again}>{tr('I signed in: try again')}</Button>
        </>
      ) : (
        <>
          <Button variant="primary" block onClick={again}>{tr('Try again')}</Button>
          <Button variant="ghost" block onClick={() => { changeFlow.value = { ...f, phase: 'ask', error: null }; }}>{tr('Change my words')}</Button>
        </>
      )}
      <Button variant="ghost" block onClick={closeChange}>{tr('Close')}</Button>
    </>
  );
}

const CSS = `
.cg-sheet { max-height: 92%; overflow-y: auto; }
.cg-words { width: 100%; min-height: 96px; resize: none; font-size: 16px; line-height: 1.4; padding: 12px; border-radius: 14px; }
.cg-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.cg-chip { min-height: 36px; }
.cg-chip:active { transform: scale(0.98); }
.cg-note { font-size: 12px; line-height: 1.4; color: var(--muted); text-align: center; }
.cg-quote { font-size: 13px; line-height: 1.4; color: var(--text-2); font-style: italic; overflow-wrap: anywhere; }
.cg-steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.cg-steps li { display: flex; gap: 10px; align-items: flex-start; padding: 8px 10px; border-radius: 12px; color: var(--dim); font-size: 14px; }
.cg-steps li.is-on { background: var(--glass); color: var(--text); border: 1px solid var(--accent-line); }
.cg-steps li.is-done { color: var(--muted); }
.cg-steps li > span:last-child { display: flex; flex-direction: column; gap: 2px; }
.cg-steps li > span:last-child span { font-size: 12px; color: var(--accent); }
.cg-dot { width: 24px; height: 24px; border-radius: 50%; flex: none; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 800; background: var(--glass-2); }
.cg-steps li.is-on .cg-dot { background: var(--primary); color: var(--on-primary); }
.cg-steps li.is-done .cg-dot { background: var(--green); color: #0B2414; }
`;
