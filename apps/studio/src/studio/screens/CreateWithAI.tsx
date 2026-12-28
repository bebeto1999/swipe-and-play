/**
 * Make a game with AI (#/create): a one-line idea → a few tappable questions → "here's the plan"
 * → the AI designs it, the studio assembles it, test-plays it with bots and takes phone-size
 * screenshots, the AI looks at them and polishes the game (up to two rounds, the best version is
 * kept) → the new game opens with a Play button. It needs the AI service: without it, it says so
 * plainly and builds nothing (no template fallback).
 *
 * A game that still has no ending after the maker's extra round is not called finished: the ready screen
 * says "This game does not end yet" in plain words, with a button that sends the fix through Change with AI.
 *
 * The flow state lives in module signals, so a build keeps going if the creator looks at another screen of the studio. It
 * does not outlive the page: the answer streams to it, so the phone's screen is kept on meanwhile (awake.ts).
 */
import { t as tr, tn } from '@sap/shared/i18n';
import { said, saidTest } from '@/i18n/say';
import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { buildsLeft, clarify, makeGame, MakerError, type MakeProgress, type MakeResult } from '@/ai/game-maker';
import type { GameOutline } from '@/ai/game-plan';
import type { ClarifyAnswer, ClarifyQuestion } from '@/ai/game-types';
import { aiHealth } from '@/ai/client';
import { aiMode, aiTokensLeft, project, setScene, showToast } from '../store';
import { openGameById } from '../session';
import { openDraft } from './games/actions';
import { go } from '../router';
import { IconButton, TopBar } from '../components/ui';
import { Icon } from '../components/icons';
import { track } from '../metrics';
import { accountsOn, SIGN_IN_URL } from '../account';
import { AI_SILENT, aiReady, explainAiError, STAGE_WORDS } from '../ai-flow';
import { stayAwake } from '../awake';
import { changeShown, ENDING_WORDS, fixEnding, keepAiVersion, openChange } from '../change';

type Phase = 'idea' | 'thinking' | 'questions' | 'outline' | 'building' | 'ready' | 'error';
type Pic = { label: string; dataUrl: string };

interface Flow {
  phase: Phase;
  description: string;
  understood: string;
  questions: ClarifyQuestion[];
  step: number;
  answers: ClarifyAnswer[];
  outline: GameOutline | null;
  progress: MakeProgress | null;
  startedAt: number;
  /** What the ready screen shows (kept small so it survives a reload). */
  summary: {
    name: string; pitch: string; ok: boolean; testOk: boolean; testSummary: string; problems: string[]; repaired: boolean;
    score: number | null; verdict: string; rounds: number; shots: Pic[];
    /** The game still has no ending (MakeResult.noEnding); absent in a summary kept from before. */
    noEnding?: boolean;
  } | null;
  projectId: string | null;
  /** The latest screenshots while building (not saved: they come back with the next step). */
  shots: Pic[];
  /** signIn: inside Swipe & Play, the card links to the app's sign-in. */
  error: { title: string; text: string; retry: 'idea' | 'outline' | 'build'; signIn?: boolean } | null;
}

const fresh = (): Flow => ({ phase: 'idea', description: '', understood: '', questions: [], step: 0, answers: [], outline: null, progress: null, startedAt: 0, summary: null, projectId: null, shots: [], error: null });

// The flow survives a page reload (a phone app switch, a dev reload) through sessionStorage.
const KEY = 'mminer:create-flow';
function restore(): Flow {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return fresh();
    const f = { ...fresh(), ...(JSON.parse(raw) as Partial<Flow>) };
    delete (f as Partial<Flow> & { job?: unknown }).job; // from before builds streamed
    // A question round that was mid-flight is simply asked again.
    if (f.phase === 'thinking') f.phase = f.questions.length ? 'questions' : 'idea';
    // A build streams its answer to this page, so a reload stopped it: say so, and offer it again.
    if (f.phase === 'building') {
      f.phase = 'error';
      f.error = { title: tr('The build stopped'), text: tr('The page reloaded while the AI was making the game, so it stopped. Your idea and answers are kept: build it again.'), retry: 'outline' };
    }
    return f;
  } catch { return fresh(); }
}
const flow = signal<Flow>(restore());
const set = (patch: Partial<Flow>) => {
  flow.value = { ...flow.value, ...patch };
  try { sessionStorage.setItem(KEY, JSON.stringify({ ...flow.value, progress: null, shots: [] })); } catch { /* private mode or full: no resume */ }
};
let running = false;
/** Stops the build's AI stream when the creator leaves it. */
let stopper: AbortController | null = null;
const tick = signal(0);

const EXAMPLES = [
  { emoji: '🎣', text: tr('a fishing game') },
  { emoji: '🏎️', text: tr('a racing game for my little brother') },
  { emoji: '🌻', text: tr('a cosy farm game') },
  { emoji: '🚀', text: tr('a space shooter with a boss') },
  { emoji: '🧺', text: tr('catch the falling fruit') },
  { emoji: '🧠', text: tr('a quiz game with maths') },
];

const explain = (e: unknown): Flow['error'] => explainAiError(e, 'build');

/** What the ready screen shows of a made (or changed) game. */
function summaryOf(result: MakeResult, name: string): NonNullable<Flow['summary']> {
  const left = [...(result.review?.problems ?? []), ...result.test.errors, ...(result.test.findings ?? [])];
  return {
    name, pitch: result.plan.pitch, ok: result.test.ok && result.issues.length === 0, testOk: result.test.ok, testSummary: result.test.summary,
    problems: [...new Set(left)].slice(0, 12), repaired: result.repaired,
    score: result.review ? result.review.score : null, verdict: result.review?.verdict ?? '', rounds: result.rounds,
    shots: result.shots.slice(0, 4).map((s) => ({ label: s.label, dataUrl: s.dataUrl })),
    noEnding: result.noEnding,
  };
}

async function ask(description: string, answers: ClarifyAnswer[], mustDecide: boolean) {
  set({ phase: 'thinking', error: null });
  try {
    if (!(await aiReady())) throw new MakerError(tr('The AI is not set up.'), 'offline');
    const r = await clarify(description, answers, mustDecide);
    if (flow.value.phase !== 'thinking') return;
    if (r.ready && r.outline) { set({ phase: 'outline', outline: r.outline, understood: r.understood || flow.value.understood }); return; }
    if (r.ready) { await ask(description, answers, true); return; }
    set({ phase: 'questions', questions: r.questions, step: 0, answers: [], understood: r.understood });
  } catch (e) {
    set({ phase: 'error', error: explain(e) });
  }
}

function start(description: string) {
  const d = description.trim();
  if (!d) return;
  set({ ...fresh(), description: d });
  track('ai_game_start', {});
  void ask(d, [], false);
}

function answer(q: ClarifyQuestion, optionId: string | null) {
  const f = flow.value;
  const opt = q.options.find((o) => o.id === (optionId ?? q.recommended));
  const a: ClarifyAnswer = optionId ? { id: q.id, question: q.question, optionId, answer: opt?.label ?? optionId } : { id: q.id, question: q.question, optionId: q.recommended, answer: opt?.label ?? '', skipped: true };
  const answers = [...f.answers.filter((x) => x.id !== q.id), a];
  if (f.step + 1 < f.questions.length) { set({ answers, step: f.step + 1 }); return; }
  set({ answers });
  void ask(f.description, answers, true);
}

async function build() {
  const f = flow.value;
  if (running) return;
  running = true;
  stopper = new AbortController();
  const letSleep = stayAwake();
  set({ phase: 'building', progress: { stage: 'design' }, startedAt: Date.now(), error: null, summary: null, shots: [] });
  try {
    if (!(await aiReady())) throw new MakerError(tr('The AI is not set up.'), 'offline');
    const result = await makeGame(f.description, f.answers, f.outline, {
      signal: stopper.signal,
      onProgress: (p) => {
        if (flow.value.phase !== 'building') return;
        flow.value = { ...flow.value, progress: p, ...(p.shots?.length ? { shots: p.shots.map((s) => ({ label: s.label, dataUrl: s.dataUrl })) } : {}) };
      },
    });
    if (flow.value.phase !== 'building') return;
    result.project.name = result.project.name || f.outline?.title || 'My game';
    // A draft worth asking about: it reaches My projects when the creator saves it.
    openDraft(result.project, true);
    // Its plan stays with it (beside the project, never in it), so "Change with AI" can work from it.
    await keepAiVersion(result.project, result.plan, { description: f.description, answers: f.answers });
    set({ phase: 'ready', projectId: result.project.id, summary: summaryOf(result, result.project.name) });
    track('ai_game_made', { repaired: result.repaired, rounds: result.rounds, score: result.review?.score ?? 0, issues: result.issues.length, ok: result.test.ok });
    showToast(result.noEnding ? tr`${result.project.name} is built, but it does not end yet.` : tr`${result.project.name} is ready. Tap Play to try it.`);
    if ('vibrate' in navigator) try { navigator.vibrate(30); } catch { /* ignore */ }
  } catch (e) {
    // Stopped by the creator: the screen has already gone back to the outline.
    if (flow.value.phase === 'building') set({ phase: 'error', error: explain(e) });
  } finally {
    letSleep();
    running = false;
    stopper = null;
    // Swipe & Play settles the build's answers to what they really used right after their last byte: ask again for what is left.
    if (aiTokensLeft.value !== null) setTimeout(() => { void aiHealth(); }, 1500);
  }
}

// ---------- the screen ----------

export function CreateWithAIScreen() {
  const f = flow.value;
  useEffect(() => {
    void (async () => {
      if (aiMode.value === 'unknown' || aiMode.value === 'offline') await aiHealth();
      // Back after a reload: reopen the finished game.
      const cur = flow.value;
      if (cur.phase === 'ready' && cur.projectId && !project.value) await openGameById(cur.projectId);
    })();
  }, []);
  useEffect(() => {
    if (f.phase !== 'building') return;
    const t = setInterval(() => { tick.value++; }, 1000);
    return () => clearInterval(t);
  }, [f.phase]);

  const back = () => {
    if (f.phase === 'questions' && f.step > 0) { set({ step: f.step - 1 }); return; }
    if (f.phase === 'questions' || f.phase === 'outline' || f.phase === 'error' || f.phase === 'thinking') { set({ phase: 'idea' }); return; }
    if (f.phase === 'building') { if (!confirm(tr('Stop building this game?'))) return; set({ phase: 'outline' }); stopper?.abort(); return; }
    go('games');
  };
  const b = buildsLeft(aiTokensLeft.value);
  const builds = !b ? '' : b.n === 0 ? tr(' · no builds left today') : !b.sure ? tr(' · enough AI for a build today') : tn(b.n, ' · about {n} build left today', ' · about {n} builds left today');
  const mode = aiMode.value === 'claude' ? tr`AI · Claude${builds}` : aiMode.value === 'unknown' ? tr('Checking the AI…') : tr('AI offline');

  return (
    <>
      <style>{CSS}</style>
      <TopBar title={tr('Make a game with AI')} subtitle={mode} left={<IconButton icon="back" label={tr('Back')} onClick={back} />}
        right={f.phase !== 'idea' && f.phase !== 'building' ? <IconButton icon="close" label={tr('Start over')} onClick={() => set(fresh())} /> : undefined} />
      <div class="mm-body cw-body">
        {f.phase === 'idea' ? <Idea /> : null}
        {f.phase === 'thinking' ? <Thinking text={f.answers.length ? tr('Putting your plan together…') : tr('Reading your idea…')} sub={f.description} /> : null}
        {f.phase === 'questions' ? <Questions /> : null}
        {f.phase === 'outline' ? <Outline /> : null}
        {f.phase === 'building' ? <Building /> : null}
        {f.phase === 'ready' ? <Ready /> : null}
        {f.phase === 'error' ? <ErrorCard /> : null}
      </div>
    </>
  );
}

function Idea() {
  const f = flow.value;
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { area.current?.focus(); }, []);
  const submit = () => start(area.current?.value ?? '');
  return (
    <div class="cw-stack mm-fade-in">
      <div class="cw-hero">
        <span class="cw-hero-ico"><Icon.sparkle size={30} /></span>
        <h1>{tr('What game do you want to make?')}</h1>
        <p>{tr('One line is enough. I\'ll ask a couple of quick questions, build the whole game, play it, look at it on a phone screen and polish it.')}</p>
      </div>
      {aiMode.value === 'offline' ? (
        <div class="cw-offline-note" role="status">
          <b>{tr('The AI is offline')}</b>
          <span>{accountsOn() ? AI_SILENT : tr('The game maker needs the AI service running on the computer that runs mMiner (npm run dev, with the Anthropic key in .env).')}</span>
          <button class="cw-ghost" onClick={() => void aiHealth()}>{tr('Check again')}</button>
        </div>
      ) : null}
      <div class="cw-prompt">
        <textarea ref={area} rows={3} maxLength={1500} placeholder={tr('make me a fishing game…')} defaultValue={f.description}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }} />
        <button class="cw-go" onClick={submit} aria-label={tr('Next')}><Icon.chevron size={22} /></button>
      </div>
      <div class="cw-label">{tr('Try one')}</div>
      <div class="cw-chips">
        {EXAMPLES.map((x) => <button key={x.text} class="cw-chip" onClick={() => start(x.text)}><span>{x.emoji}</span>{x.text}</button>)}
      </div>
    </div>
  );
}

function Thinking({ text, sub }: { text: string; sub?: string }) {
  return (
    <div class="cw-center mm-fade-in">
      <div class="cw-orb"><Icon.sparkle size={34} /></div>
      <b class="cw-big">{text}</b>
      {sub ? <span class="mm-muted cw-quote">“{sub}”</span> : null}
    </div>
  );
}

function Questions() {
  const f = flow.value;
  const q = f.questions[f.step];
  if (!q) return null;
  const chosen = f.answers.find((a) => a.id === q.id);
  return (
    <div class="cw-stack mm-fade-in" key={q.id}>
      {f.understood && f.step === 0 ? <div class="cw-understood"><Icon.sparkle size={16} /> {f.understood}</div> : null}
      <div class="cw-dots" aria-label={tr`Question ${f.step + 1} of ${f.questions.length}`}>
        {f.questions.map((_, i) => <i key={i} class={i < f.step ? 'is-done' : i === f.step ? 'is-on' : ''} />)}
        <span>{tr`${f.step + 1} of ${f.questions.length}`}</span>
      </div>
      <h2 class="cw-q">{q.question}</h2>
      {q.why ? <p class="cw-why">{q.why}</p> : null}
      <div class="cw-options" role="list">
        {q.options.map((o) => (
          <button key={o.id} role="listitem" class={`cw-option${chosen?.optionId === o.id && !chosen?.skipped ? ' is-on' : ''}`} onClick={() => answer(q, o.id)}>
            <span class="cw-emoji" aria-hidden="true">{o.emoji ?? '✨'}</span>
            <span class="cw-opt-text"><b>{o.label}</b>{o.detail ? <span>{o.detail}</span> : null}</span>
            {o.id === q.recommended ? <span class="cw-rec">{tr('Recommended')}</span> : null}
          </button>
        ))}
      </div>
      <button class="cw-skip" onClick={() => answer(q, null)}>{tr('Skip, you decide')}</button>
    </div>
  );
}

function Outline() {
  const f = flow.value;
  const o = f.outline;
  if (!o) return null;
  const roleIcon = (r: string) => (r === 'menu' ? '🏠' : r === 'play' ? '🎮' : r === 'results' ? '🏆' : '🎬');
  return (
    <div class="cw-stack mm-fade-in">
      <div class="cw-label">{tr('Here\'s the plan')}</div>
      <div class="cw-plan">
        <div class="cw-plan-head">
          <span class="cw-badge">{o.mode === '3d' ? '3D' : '2D'}</span>
          <h2>{o.title}</h2>
          <p>{o.pitch}</p>
        </div>
        {o.howToPlay.length ? (
          <div class="cw-section">
            <b>{tr('How to play')}</b>
            <ol>{o.howToPlay.map((h) => <li key={h}>{h}</li>)}</ol>
          </div>
        ) : null}
        {o.scenes.length ? (
          <div class="cw-section">
            <b>{tr('Scenes')}</b>
            <div class="cw-scenes">
              {o.scenes.map((s, i) => <span key={s.name} class="cw-scene">{i > 0 ? <i>›</i> : null}<span>{roleIcon(s.role)} {s.name}</span></span>)}
            </div>
          </div>
        ) : null}
        {o.features.length ? (
          <div class="cw-section">
            <b>{tr('Highlights')}</b>
            <ul>{o.features.map((h) => <li key={h}>{h}</li>)}</ul>
          </div>
        ) : null}
      </div>
      <button class="cw-build" onClick={() => void build()}><Icon.sparkle size={20} /> {tr('Build it')}</button>
      <div class="cw-row">
        {f.questions.length ? <button class="cw-ghost" onClick={() => set({ phase: 'questions', step: 0 })}>{tr('Change answers')}</button> : null}
        <button class="cw-ghost" onClick={() => set({ phase: 'idea' })}>{tr('New idea')}</button>
      </div>
      <p class="cw-note">{tr('The AI takes its time to do it well: it designs the game, plays it, looks at it on a phone screen and polishes it. Usually 10-15 minutes. You can change everything afterwards.')}</p>
    </div>
  );
}

function Shots({ shots, big }: { shots: Pic[]; big?: boolean }) {
  if (!shots.length) return null;
  return (
    <div class={`cw-shots${big ? ' is-big' : ''}`}>
      {shots.map((s) => <figure key={s.label}><img src={s.dataUrl} alt={s.label} /><figcaption>{s.label.replace(/ ".*?"/, '').replace(/ after 6 s of random taps and swipes/, ', playing')}</figcaption></figure>)}
    </div>
  );
}

function Building() {
  const f = flow.value;
  void tick.value;
  const p = f.progress;
  const stage = p?.stage ?? 'design';
  const round = p?.round ?? 0;
  const secs = Math.round((Date.now() - f.startedAt) / 1000);
  const ai = p?.ai;
  const words = ai ? `${STAGE_WORDS[ai.stage] ?? tr('Working')}${ai.chars ? tr` · ${Math.round(ai.chars / 100) / 10}k characters` : ''}` : undefined;
  // Polish rounds repeat build, test and look: they all count as the polish step.
  const cur = stage === 'done' ? 4 : stage === 'design' ? 0 : round >= 1 || stage === 'review' || stage === 'ending' ? 3 : stage === 'look' ? 2 : 1;
  const polishDetail = stage === 'ending'
    ? tr`Making sure every round ends${words ? ` · ${words}` : ''}`
    : stage === 'review'
    ? tr`Round ${round} of 2 · ${words ?? tr('Looking at the screenshots')}`
    : tr`Round ${Math.min(2, round)} of 2 · ${stage === 'assemble' ? tr('Building the improved version') : stage === 'test' ? tr('Bots play the improved version') : tr('New screenshots')}`;
  const steps: Array<{ label: string; detail?: string }> = [
    { label: tr('Designing the game'), detail: words ?? tr('Thinking it through') },
    { label: tr('Building it and test play'), detail: stage === 'test' ? tr('Bots play it to find errors and dead ends') : tr('Objects, art, rules and screens') },
    { label: tr('Looking at it on a phone screen'), detail: p?.detail ?? tr('Screenshots of every scene') },
    { label: tr('Polishing what the AI sees'), detail: polishDetail },
    { label: tr('Ready to play') },
  ];
  const mins = Math.floor(secs / 60), rest = secs % 60;
  return (
    <div class="cw-stack mm-fade-in">
      <div class="cw-center" style={{ paddingTop: 8 }}>
        <div class="cw-orb is-busy"><Icon.sparkle size={34} /></div>
        <b class="cw-big">{tr`Building ${f.outline?.title ?? tr('your game')}`}</b>
        <span class="mm-muted">{tr`${mins ? `${mins} min ` : ''}${rest} s · usually 10-15 minutes`}</span>
      </div>
      <ol class="cw-steps">
        {steps.map((s, i) => (
          <li key={s.label} class={i < cur ? 'is-done' : i === cur ? 'is-on' : ''}>
            <span class="cw-step-dot">{i < cur ? <Icon.check size={14} /> : i + 1}</span>
            <span><b>{s.label}</b>{i === cur && s.detail ? <span>{s.detail}</span> : null}</span>
          </li>
        ))}
      </ol>
      {f.shots.length && cur >= 2 ? <><div class="cw-label">{tr('What the AI sees')}</div><Shots shots={f.shots} /></> : null}
      <p class="cw-note">{tr('Keep Swipe & Play open until your game is ready. You can look at other screens of the game maker meanwhile.')}</p>
    </div>
  );
}

function Ready() {
  const f = flow.value;
  const r = f.summary;
  if (!r) return null;
  const open = async (where: 'play' | 'scene') => {
    let p = project.value;
    if (!p || p.id !== f.projectId) { const loaded = f.projectId ? await openGameById(f.projectId) : undefined; if (!loaded) { showToast(tr('That game is gone'), true); return; } p = loaded; }
    if (where === 'play') setScene(p.start);
    go(where);
  };
  const good = !r.noEnding && (r.score !== null ? r.score >= 7 && r.testOk : r.ok);
  const refresh = (res: MakeResult) => set({ summary: summaryOf(res, project.peek()?.name ?? r.name) });
  const canChange = changeShown.value && project.value?.id === f.projectId;
  return (
    <div class="cw-stack mm-fade-in">
      <div class="cw-center">
        <div class={`cw-orb ${r.noEnding ? 'is-bad' : 'is-done'}`}>{r.noEnding ? <Icon.warn size={30} /> : <Icon.check size={34} />}</div>
        <b class="cw-big">{r.noEnding ? ENDING_WORDS.title : tr`${r.name} is ready`}</b>
        <span class="mm-muted">{r.pitch}</span>
      </div>
      {r.noEnding ? (
        <div class="cw-report is-warn" role="status" data-ending="missing">
          <b>{tr`${r.name} is built, but it is not finished`}</b>
          <span>{ENDING_WORDS.text}</span>
          {canChange ? <button class="cw-build" onClick={() => { fixEnding({ onDone: refresh }); }}><Icon.sparkle size={20} /> {ENDING_WORDS.fix}</button> : null}
        </div>
      ) : null}
      <button class="cw-build" onClick={() => void open('play')}><Icon.play size={20} /> {tr('Play')}</button>
      <button class="cw-ghost is-wide" onClick={() => void open('scene')}><Icon.edit size={18} /> {tr('Open in the studio')}</button>
      {canChange ? (
        <button class="cw-ghost is-wide" onClick={() => openChange({ onDone: refresh })}>
          <Icon.sparkle size={18} /> {tr('Change with AI')}
        </button>
      ) : null}
      <Shots shots={r.shots} big />
      <div class={`cw-report ${good ? 'is-ok' : 'is-warn'}`}>
        <b>{r.score !== null ? <>{tr`The AI rates it ${r.score}/10`}</> : r.testOk ? tr('Test play passed') : tr('Builds, but the test play found errors')}</b>
        {r.verdict ? <span>{r.verdict}</span> : null}
        <span>{saidTest(r.testSummary)}{r.rounds ? ` ${(r.rounds === 1 ? tr('Reviewed once from screenshots') : tn(r.rounds, 'Reviewed {n} times from screenshots', 'Reviewed {n} times from screenshots'))}${r.repaired ? tr('; the polished version was kept.') : '.'}` : ''}</span>
        {r.problems.length ? (
          <details>
            <summary>{tr`Still worth improving (${r.problems.length})`}</summary>
            <ul>{r.problems.map((x) => <li key={x}>{said(x)}</li>)}</ul>
          </details>
        ) : null}
      </div>
      <button class="cw-skip" onClick={() => set(fresh())}>{tr('Make another game')}</button>
    </div>
  );
}

function ErrorCard() {
  const f = flow.value;
  const e = f.error;
  if (!e) return null;
  const retry = () => {
    if (e.retry === 'idea') { set({ phase: 'idea' }); return; }
    if (f.outline) { void build(); return; }
    if (f.description) start(f.description); else set({ phase: 'idea' });
  };
  return (
    <div class="cw-stack mm-fade-in">
      <div class="cw-center">
        <div class="cw-orb is-bad"><Icon.warn size={30} /></div>
        <b class="cw-big">{e.title}</b>
        <span class="mm-muted" style={{ maxWidth: 320 }}>{e.text}</span>
      </div>
      {e.signIn ? (
        <>
          <a class="cw-build" href={SIGN_IN_URL}>{tr('Sign in')}</a>
          <button class="cw-ghost is-wide" onClick={retry}>{tr('I signed in: try again')}</button>
        </>
      ) : (
        <>
          <button class="cw-build" onClick={retry}>{tr('Try again')}</button>
          <button class="cw-ghost is-wide" onClick={() => set({ phase: 'idea' })}>{tr('Change the idea')}</button>
        </>
      )}
    </div>
  );
}

const CSS = `
.cw-body { padding: 16px 16px 24px; }
.cw-stack { display: flex; flex-direction: column; gap: 12px; }
.cw-hero { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 8px 2px 4px; }
.cw-hero-ico { width: 56px; height: 56px; border-radius: 16px; display: flex; align-items: center; justify-content: center; color: var(--on-primary); background: linear-gradient(135deg, #FF6A4D, #FF8A5B 55%, #FF5C8A); box-shadow: 0 10px 28px rgba(255,106,77,0.3); }
.cw-hero h1 { margin: 6px 0 0; font-family: var(--font-head); font-size: 26px; line-height: 1.15; letter-spacing: -0.01em; }
.cw-hero p { margin: 0; color: var(--muted); font-size: 14px; line-height: 1.45; }
.cw-prompt { position: relative; }
.cw-prompt textarea { width: 100%; min-height: 110px; resize: none; font-size: 17px; line-height: 1.4; padding: 14px 60px 14px 14px; border-radius: 18px; background: var(--glass); border: 1.5px solid var(--glass-line); }
.cw-prompt textarea:focus { border-color: var(--primary); box-shadow: 0 0 0 4px rgba(255,106,77,0.14); }
.cw-go { position: absolute; right: 10px; bottom: 12px; width: 44px; height: 44px; border-radius: 999px; background: var(--primary); color: var(--on-primary); display: flex; align-items: center; justify-content: center; }
.cw-label { font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); margin-top: 4px; }
.cw-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.cw-chip { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 12px; border-radius: 999px; background: var(--glass); border: 1px solid var(--glass-line); font-size: 13px; font-weight: 700; }
.cw-chip:active { background: var(--glass-2); transform: scale(0.98); }
.cw-chip span { font-size: 16px; }
.cw-offline-note { display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border-radius: 14px; background: var(--red-bg); border: 1px solid var(--red-line); font-size: 13px; line-height: 1.4; }
.cw-offline-note b { color: var(--red-text); }
.cw-offline-note span { color: var(--muted); }
.cw-offline-note .cw-ghost { flex: none; align-self: flex-start; min-height: 38px; padding: 0 14px; margin-top: 2px; }
.cw-center { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8px; padding: 28px 8px 8px; }
.cw-big { font-family: var(--font-head); font-size: 21px; line-height: 1.2; }
.cw-quote { font-style: italic; max-width: 320px; }
.cw-orb { width: 76px; height: 76px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--on-primary); background: radial-gradient(circle at 35% 30%, #FFC2A8, #FF6A4D 58%, #C2364F); box-shadow: 0 0 0 10px rgba(255,106,77,0.10), 0 14px 34px rgba(255,106,77,0.3); animation: cwPulse 1.6s ease-in-out infinite; margin-bottom: 6px; }
.cw-orb.is-busy { animation: cwPulse 1.2s ease-in-out infinite; }
.cw-orb.is-done { animation: none; background: radial-gradient(circle at 35% 30%, #CFF7DA, #6EDC8C 65%); box-shadow: 0 0 0 10px rgba(110,220,140,0.12); color: #0B2414; }
.cw-orb.is-bad { animation: none; background: radial-gradient(circle at 35% 30%, #FFC2C8, #FF5C6C 65%); box-shadow: 0 0 0 10px rgba(255,92,108,0.12); color: #2A0A0E; }
@keyframes cwPulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.07); } }
@media (prefers-reduced-motion: reduce) { .cw-orb, .cw-orb.is-busy { animation: none; } }
.cw-understood { display: flex; gap: 8px; align-items: flex-start; padding: 10px 12px; border-radius: 12px; background: var(--accent-bg); color: var(--accent); font-size: 13px; line-height: 1.4; }
.cw-understood svg { flex: none; margin-top: 1px; }
.cw-dots { display: flex; align-items: center; gap: 6px; }
.cw-dots i { width: 22px; height: 6px; border-radius: 3px; background: var(--glass-2); }
.cw-dots i.is-on { background: var(--primary); width: 34px; }
.cw-dots i.is-done { background: var(--accent-line); }
.cw-dots span { margin-left: auto; font-size: 12px; color: var(--muted); }
.cw-q { margin: 4px 0 0; font-family: var(--font-head); font-size: 22px; line-height: 1.2; }
.cw-why { margin: -4px 0 2px; color: var(--muted); font-size: 13px; }
.cw-options { display: flex; flex-direction: column; gap: 10px; }
.cw-option { position: relative; display: flex; align-items: center; gap: 12px; min-height: 68px; padding: 12px 14px; border-radius: var(--radius-card); background: var(--glass); border: 1.5px solid var(--line-2); text-align: left; transition: transform .08s ease, border-color .15s ease; }
.cw-option:active { transform: scale(0.985); }
.cw-option.is-on { border-color: var(--primary); background: rgba(255,106,77,0.10); }
.cw-emoji { width: 44px; height: 44px; border-radius: 12px; background: var(--glass-2); display: flex; align-items: center; justify-content: center; font-size: 24px; flex: none; }
.cw-opt-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
.cw-opt-text b { font-size: 15px; }
.cw-opt-text span { font-size: 12px; color: var(--muted); line-height: 1.35; }
.cw-rec { position: absolute; top: -8px; right: 12px; padding: 2px 9px; border-radius: 999px; background: var(--primary); color: var(--on-primary); font-size: 10px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; }
.cw-skip { align-self: center; min-height: 44px; padding: 0 16px; color: var(--muted); font-size: 13px; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
.cw-plan { border-radius: var(--radius-card); background: var(--glass); border: 1px solid var(--line-2); overflow: hidden; }
.cw-plan-head { position: relative; padding: 18px 16px 16px; background: linear-gradient(135deg, rgba(255,106,77,0.22), rgba(139,111,232,0.18)); border-bottom: 1px solid var(--line-2); }
.cw-plan-head h2 { margin: 0 0 6px; font-family: var(--font-head); font-size: 26px; line-height: 1.1; padding-right: 44px; }
.cw-plan-head p { margin: 0; font-size: 14px; line-height: 1.45; color: var(--text-2); }
.cw-badge { position: absolute; right: 14px; top: 16px; padding: 3px 9px; border-radius: 999px; background: rgba(14,10,20,0.8); color: var(--accent); font-size: 11px; font-weight: 800; }
.cw-section { padding: 12px 16px; display: flex; flex-direction: column; gap: 6px; border-top: 1px solid var(--line); }
.cw-section:first-of-type { border-top: 0; }
.cw-section > b { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
.cw-section ol, .cw-section ul { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 4px; font-size: 14px; line-height: 1.4; }
.cw-scenes { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; }
.cw-scene { display: inline-flex; align-items: center; gap: 6px; }
.cw-scene > span { padding: 6px 12px; border-radius: 999px; background: var(--glass-2); }
.cw-scene i { color: var(--dim); font-style: normal; }
.cw-build { min-height: 56px; border-radius: 999px; background: var(--primary); color: var(--on-primary); font-weight: 800; font-size: 16px; display: flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 10px 26px rgba(255,106,77,0.28); }
.cw-build:active { transform: scale(0.99); }
a.cw-build { text-decoration: none; }
.cw-row { display: flex; gap: 8px; }
.cw-ghost { flex: 1; min-height: 48px; border-radius: 999px; border: 1px solid var(--glass-line); font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 8px; }
.cw-ghost.is-wide { width: 100%; }
.cw-note { margin: 0; text-align: center; font-size: 12px; color: var(--muted); }
.cw-steps { list-style: none; margin: 4px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.cw-steps li { display: flex; gap: 12px; align-items: flex-start; padding: 10px 12px; border-radius: 14px; color: var(--dim); }
.cw-steps li.is-on { background: var(--glass); color: var(--text); border: 1px solid var(--accent-line); }
.cw-steps li.is-done { color: var(--muted); }
.cw-steps li > span:last-child { display: flex; flex-direction: column; gap: 2px; }
.cw-steps li > span:last-child span { font-size: 12px; color: var(--accent); }
.cw-step-dot { width: 26px; height: 26px; border-radius: 50%; flex: none; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 800; background: var(--glass-2); }
.cw-steps li.is-on .cw-step-dot { background: var(--primary); color: var(--on-primary); animation: cwPulse 1.2s ease-in-out infinite; }
.cw-steps li.is-done .cw-step-dot { background: var(--green); color: #0B2414; }
.cw-report { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-radius: 14px; font-size: 13px; line-height: 1.4; }
.cw-report.is-ok { background: var(--green-bg); border: 1px solid var(--green-line); }
.cw-report.is-ok b { color: var(--green-text); }
.cw-report.is-warn { background: var(--warn-bg); border: 1px solid var(--warn-line); }
.cw-report.is-warn b { color: var(--warn); }
.cw-report span { color: var(--muted); }
.cw-report details { margin-top: 4px; }
.cw-report summary { cursor: pointer; color: var(--text); font-weight: 600; min-height: 32px; display: flex; align-items: center; }
.cw-report ul { margin: 4px 0 0; padding-left: 18px; color: var(--muted); font-size: 12px; display: flex; flex-direction: column; gap: 3px; }
.cw-shots { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.cw-shots.is-big { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.cw-shots figure { margin: 0; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.cw-shots img { width: 100%; aspect-ratio: 390 / 844; object-fit: cover; border-radius: 10px; border: 1px solid var(--line-2); background: var(--surface); display: block; }
.cw-shots figcaption { font-size: 10px; color: var(--muted); line-height: 1.25; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`;
