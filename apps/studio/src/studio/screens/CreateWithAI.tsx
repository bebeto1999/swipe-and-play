/**
 * Make a game with AI (#/create): a one-line idea → a few tappable questions → "here's the plan"
 * → the AI designs it, the studio assembles it, test-plays it with bots and takes phone-size
 * screenshots, the AI looks at them and polishes the game (up to two rounds, the best version is
 * kept) → the new game opens with a Play button. It needs the AI service: without it, it says so
 * plainly and builds nothing (no template fallback).
 *
 * The flow state lives in module signals, so a build keeps going if the creator looks elsewhere.
 */
import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { buildsLeft, clarify, makeGame, MakerError, type MakeProgress } from '@/ai/game-maker';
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
import { accessToken, accountsOn, SIGN_IN_URL } from '../account';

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
      f.error = { title: 'The build stopped', text: 'The page reloaded while the AI was making the game, so it stopped. Your idea and answers are kept: build it again.', retry: 'outline' };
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
  { emoji: '🎣', text: 'a fishing game' },
  { emoji: '🏎️', text: 'a racing game for my little brother' },
  { emoji: '🌻', text: 'a cosy farm game' },
  { emoji: '🚀', text: 'a space shooter with a boss' },
  { emoji: '🧺', text: 'catch the falling fruit' },
  { emoji: '🧠', text: 'a quiz game with maths' },
];

const STAGE_WORDS: Record<string, string> = {
  thinking: 'Thinking it through', writing: 'Sketching the game', variables: 'Setting up score and lives', screens: 'Drawing the menus and HUD',
  scenes: 'Placing the scenes and objects', rules: 'Wiring up the rules', scripts: 'Writing the core mechanic', notes: 'Finishing touches', done: 'Finished',
  compact: 'Making the plan more compact', looking: 'Studying the screenshots', polishing: 'Writing the improved game',
};

function explain(e: unknown): Flow['error'] {
  const err = e instanceof MakerError ? e : new MakerError((e as Error)?.message ?? 'Something went wrong.');
  switch (err.kind) {
    case 'offline': return { title: 'The AI is not running', text: 'The game maker needs the AI, and it is not set up here yet (on your own computer: the Anthropic key in .env and the AI pass-through started with npm run dev). Try again once it is.', retry: 'outline' };
    case 'network': return { title: 'Could not reach the AI', text: 'The AI did not answer, or its answer broke off. Check that you are online (on your own computer: that npm run dev is running), then try again.', retry: 'outline' };
    // The pass-through's own words: the account's (or the app's) AI for today used up, or too many requests running.
    case 'quota': return { title: err.code === 'limit' ? 'No AI left today' : 'The AI is busy', text: err.message || 'Too many requests right now. Wait a minute and try again.', retry: 'outline' };
    case 'signin': return accountsOn()
      ? { title: 'Sign in to use the AI maker', text: err.message || 'The AI maker is for Swipe & Play accounts. Sign in on Swipe & Play, then come back to build: your idea and answers are kept in this tab.', retry: 'outline', signIn: true }
      : { title: 'Sign in again', text: err.message || 'Your sign-in ran out. Sign in again, then build the game: your idea and answers are kept.', retry: 'outline' };
    case 'refused': return { title: 'The AI would not build that', text: 'Try describing the game in a different way, with what the player does and how they win.', retry: 'idea' };
    default: return { title: 'The build did not finish', text: `${err.message} Nothing was changed. Try again; a second go usually works.`, retry: 'outline' };
  }
}

/** Asks the server again whether the AI is there (it may have been started since). */
async function aiReady(): Promise<boolean> {
  // Inside Swipe & Play only accounts use the AI (a guest's request would come back 401 session).
  if (accountsOn() && !(await accessToken().catch(() => null))) throw new MakerError('', 'signin');
  if (aiMode.value !== 'claude') await aiHealth();
  return (aiMode.value as string) === 'claude';
}

async function ask(description: string, answers: ClarifyAnswer[], mustDecide: boolean) {
  set({ phase: 'thinking', error: null });
  try {
    if (!(await aiReady())) throw new MakerError('The AI is not set up.', 'offline');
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
  set({ phase: 'building', progress: { stage: 'design' }, startedAt: Date.now(), error: null, summary: null, shots: [] });
  try {
    if (!(await aiReady())) throw new MakerError('The AI is not set up.', 'offline');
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
    const left = [...(result.review?.problems ?? []), ...result.test.errors, ...(result.test.findings ?? [])];
    set({
      phase: 'ready', projectId: result.project.id,
      summary: {
        name: result.project.name, pitch: result.plan.pitch, ok: result.test.ok && result.issues.length === 0, testOk: result.test.ok, testSummary: result.test.summary,
        problems: [...new Set(left)].slice(0, 12), repaired: result.repaired,
        score: result.review ? result.review.score : null, verdict: result.review?.verdict ?? '', rounds: result.rounds,
        shots: result.shots.slice(0, 4).map((s) => ({ label: s.label, dataUrl: s.dataUrl })),
      },
    });
    track('ai_game_made', { repaired: result.repaired, rounds: result.rounds, score: result.review?.score ?? 0, issues: result.issues.length, ok: result.test.ok });
    showToast(`${result.project.name} is ready. Tap Play to try it.`);
    if ('vibrate' in navigator) try { navigator.vibrate(30); } catch { /* ignore */ }
  } catch (e) {
    // Stopped by the creator: the screen has already gone back to the outline.
    if (flow.value.phase === 'building') set({ phase: 'error', error: explain(e) });
  } finally {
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
    if (f.phase === 'building') { if (!confirm('Stop building this game?')) return; set({ phase: 'outline' }); stopper?.abort(); return; }
    go('games');
  };
  const b = buildsLeft(aiTokensLeft.value);
  const builds = !b ? '' : b.n === 0 ? ' · no builds left today' : !b.sure ? ' · enough AI for a build today' : ` · about ${b.n} build${b.n === 1 ? '' : 's'} left today`;
  const mode = aiMode.value === 'claude' ? `AI · Claude${builds}` : aiMode.value === 'unknown' ? 'Checking the AI…' : 'AI offline';

  return (
    <>
      <style>{CSS}</style>
      <TopBar title="Make a game with AI" subtitle={mode} left={<IconButton icon="back" label="Back" onClick={back} />}
        right={f.phase !== 'idea' && f.phase !== 'building' ? <IconButton icon="close" label="Start over" onClick={() => set(fresh())} /> : undefined} />
      <div class="mm-body cw-body">
        {f.phase === 'idea' ? <Idea /> : null}
        {f.phase === 'thinking' ? <Thinking text={f.answers.length ? 'Putting your plan together…' : 'Reading your idea…'} sub={f.description} /> : null}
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
        <h1>What game do you want to make?</h1>
        <p>One line is enough. I'll ask a couple of quick questions, build the whole game, play it, look at it on a phone screen and polish it.</p>
      </div>
      {aiMode.value === 'offline' ? (
        <div class="cw-offline-note" role="status">
          <b>The AI is offline</b>
          <span>The game maker needs the AI service running on the computer that runs mMiner (npm run dev, with the Anthropic key in .env).</span>
          <button class="cw-ghost" onClick={() => void aiHealth()}>Check again</button>
        </div>
      ) : null}
      <div class="cw-prompt">
        <textarea ref={area} rows={3} maxLength={1500} placeholder="make me a fishing game…" defaultValue={f.description}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }} />
        <button class="cw-go" onClick={submit} aria-label="Next"><Icon.chevron size={22} /></button>
      </div>
      <div class="cw-label">Try one</div>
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
      <div class="cw-dots" aria-label={`Question ${f.step + 1} of ${f.questions.length}`}>
        {f.questions.map((_, i) => <i key={i} class={i < f.step ? 'is-done' : i === f.step ? 'is-on' : ''} />)}
        <span>{f.step + 1} of {f.questions.length}</span>
      </div>
      <h2 class="cw-q">{q.question}</h2>
      {q.why ? <p class="cw-why">{q.why}</p> : null}
      <div class="cw-options" role="list">
        {q.options.map((o) => (
          <button key={o.id} role="listitem" class={`cw-option${chosen?.optionId === o.id && !chosen?.skipped ? ' is-on' : ''}`} onClick={() => answer(q, o.id)}>
            <span class="cw-emoji" aria-hidden="true">{o.emoji ?? '✨'}</span>
            <span class="cw-opt-text"><b>{o.label}</b>{o.detail ? <span>{o.detail}</span> : null}</span>
            {o.id === q.recommended ? <span class="cw-rec">Recommended</span> : null}
          </button>
        ))}
      </div>
      <button class="cw-skip" onClick={() => answer(q, null)}>Skip, you decide</button>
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
      <div class="cw-label">Here's the plan</div>
      <div class="cw-plan">
        <div class="cw-plan-head">
          <span class="cw-badge">{o.mode === '3d' ? '3D' : '2D'}</span>
          <h2>{o.title}</h2>
          <p>{o.pitch}</p>
        </div>
        {o.howToPlay.length ? (
          <div class="cw-section">
            <b>How to play</b>
            <ol>{o.howToPlay.map((h) => <li key={h}>{h}</li>)}</ol>
          </div>
        ) : null}
        {o.scenes.length ? (
          <div class="cw-section">
            <b>Scenes</b>
            <div class="cw-scenes">
              {o.scenes.map((s, i) => <span key={s.name} class="cw-scene">{i > 0 ? <i>›</i> : null}<span>{roleIcon(s.role)} {s.name}</span></span>)}
            </div>
          </div>
        ) : null}
        {o.features.length ? (
          <div class="cw-section">
            <b>Highlights</b>
            <ul>{o.features.map((h) => <li key={h}>{h}</li>)}</ul>
          </div>
        ) : null}
      </div>
      <button class="cw-build" onClick={() => void build()}><Icon.sparkle size={20} /> Build it</button>
      <div class="cw-row">
        {f.questions.length ? <button class="cw-ghost" onClick={() => set({ phase: 'questions', step: 0 })}>Change answers</button> : null}
        <button class="cw-ghost" onClick={() => set({ phase: 'idea' })}>New idea</button>
      </div>
      <p class="cw-note">The AI takes its time to do it well: it designs the game, plays it, looks at it on a phone screen and polishes it. Usually 10-15 minutes. You can change everything afterwards.</p>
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
  const words = ai ? `${STAGE_WORDS[ai.stage] ?? 'Working'}${ai.chars ? ` · ${Math.round(ai.chars / 100) / 10}k characters` : ''}` : undefined;
  // Polish rounds repeat build, test and look: they all count as the polish step.
  const cur = stage === 'done' ? 4 : stage === 'design' ? 0 : round >= 1 || stage === 'review' ? 3 : stage === 'look' ? 2 : 1;
  const polishDetail = stage === 'review'
    ? `Round ${round} of 2 · ${words ?? 'Looking at the screenshots'}`
    : `Round ${round} of 2 · ${stage === 'assemble' ? 'Building the improved version' : stage === 'test' ? 'Bots play the improved version' : 'New screenshots'}`;
  const steps: Array<{ label: string; detail?: string }> = [
    { label: 'Designing the game', detail: words ?? 'Thinking it through' },
    { label: 'Building it and test play', detail: stage === 'test' ? 'Bots play it to find errors and dead ends' : 'Objects, art, rules and screens' },
    { label: 'Looking at it on a phone screen', detail: p?.detail ?? 'Screenshots of every scene' },
    { label: 'Polishing what the AI sees', detail: polishDetail },
    { label: 'Ready to play' },
  ];
  const mins = Math.floor(secs / 60), rest = secs % 60;
  return (
    <div class="cw-stack mm-fade-in">
      <div class="cw-center" style={{ paddingTop: 8 }}>
        <div class="cw-orb is-busy"><Icon.sparkle size={34} /></div>
        <b class="cw-big">Building {f.outline?.title ?? 'your game'}</b>
        <span class="mm-muted">{mins ? `${mins} min ` : ''}{rest} s · usually 10-15 minutes</span>
      </div>
      <ol class="cw-steps">
        {steps.map((s, i) => (
          <li key={s.label} class={i < cur ? 'is-done' : i === cur ? 'is-on' : ''}>
            <span class="cw-step-dot">{i < cur ? <Icon.check size={14} /> : i + 1}</span>
            <span><b>{s.label}</b>{i === cur && s.detail ? <span>{s.detail}</span> : null}</span>
          </li>
        ))}
      </ol>
      {f.shots.length && cur >= 2 ? <><div class="cw-label">What the AI sees</div><Shots shots={f.shots} /></> : null}
      <p class="cw-note">You can leave this screen; the build keeps going.</p>
    </div>
  );
}

function Ready() {
  const f = flow.value;
  const r = f.summary;
  if (!r) return null;
  const open = async (where: 'play' | 'scene') => {
    let p = project.value;
    if (!p || p.id !== f.projectId) { const loaded = f.projectId ? await openGameById(f.projectId) : undefined; if (!loaded) { showToast('That game is gone', true); return; } p = loaded; }
    if (where === 'play') setScene(p.start);
    go(where);
  };
  const good = r.score !== null ? r.score >= 7 && r.testOk : r.ok;
  return (
    <div class="cw-stack mm-fade-in">
      <div class="cw-center">
        <div class="cw-orb is-done"><Icon.check size={34} /></div>
        <b class="cw-big">{r.name} is ready</b>
        <span class="mm-muted">{r.pitch}</span>
      </div>
      <button class="cw-build" onClick={() => void open('play')}><Icon.play size={20} /> Play</button>
      <button class="cw-ghost is-wide" onClick={() => void open('scene')}><Icon.edit size={18} /> Open in the studio</button>
      <Shots shots={r.shots} big />
      <div class={`cw-report ${good ? 'is-ok' : 'is-warn'}`}>
        <b>{r.score !== null ? <>The AI rates it {r.score}/10</> : r.testOk ? 'Test play passed' : 'Builds, but the test play found errors'}</b>
        {r.verdict ? <span>{r.verdict}</span> : null}
        <span>{r.testSummary}{r.rounds ? ` Reviewed ${r.rounds === 1 ? 'once' : `${r.rounds} times`} from screenshots${r.repaired ? '; the polished version was kept.' : '.'}` : ''}</span>
        {r.problems.length ? (
          <details>
            <summary>Still worth improving ({r.problems.length})</summary>
            <ul>{r.problems.map((x) => <li key={x}>{x}</li>)}</ul>
          </details>
        ) : null}
      </div>
      <button class="cw-skip" onClick={() => set(fresh())}>Make another game</button>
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
          <a class="cw-build" href={SIGN_IN_URL}>Sign in</a>
          <button class="cw-ghost is-wide" onClick={retry}>I signed in: try again</button>
        </>
      ) : (
        <>
          <button class="cw-build" onClick={retry}>Try again</button>
          <button class="cw-ghost is-wide" onClick={() => set({ phase: 'idea' })}>Change the idea</button>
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
