/**
 * The game maker's studio side: asks the AI clarifying questions, gets a game plan, builds it into a
 * project, test-plays it (errors + play bots), takes phone-size screenshots of every scene and sends
 * them with the findings to the AI's review step, which scores the game and returns an improved plan.
 * Up to two polish rounds; the best version is kept. There is no template fallback: without the AI it
 * says so and builds nothing.
 *
 * A game with no ending is never handed over as finished (the owner, 2026-12-14): a version whose runs
 * cannot reach the results scene, or would never end in the feed, gets one more round aimed at exactly
 * that; a version that ends is preferred over one that does not; and when it still has no ending the
 * result says so (MakeResult.noEnding), for the studio to tell the creator in plain words.
 *
 * The studio writes every prompt itself (prompts.ts) and talks to Claude through the thin /api/ai
 * pass-through (claude.ts): each step is one streamed answer, read and checked here.
 */
import { t as tr } from '@sap/shared/i18n';
import type { Project } from '@sap/mminer/core/schema';
import { addMissingPolish, polishName } from '@sap/mminer/library/polish';
import { aiMode, aiTokensLeft } from '@/studio/store';
import { API_DOC } from './api-doc.js';
import { capabilitySheet } from './capabilities';
import { AiError, aiAuthHeaders, aiBase, ask, noteTokensLeft, type AiProgress, type SystemPart, aiCharged } from './claude';
import { buildProjectFromPlan, NO_ENDING, planMusic, type BuildResult, type GameOutline, type GamePlan } from './game-plan';
import { endsRuns } from '@sap/mminer/export/swipeandplay';
import { answersText, languageLine, OPEN_PICKS, REVIEW_RULES, SYSTEM_BUILD, SYSTEM_CLARIFY } from './prompts';
import { ClarifyOut, DecideOut, GamePlanOut, ReviewOut } from './schemas';
import type { Shot, ShotReport } from '@sap/mminer/play/snapshots';
import { captureGame, playCheck, scriptTest, warmProject, warmScripts } from '@/studio/play/frame';
import type { ClarifyAnswer, ClarifyQuestion, ClarifyRequest, ClarifyResponse, GameBuildRequest } from './game-types';

/**
 * Token budgets (max_tokens) of a build's big requests. Swipe & Play reserves a request's max_tokens on the
 * account's day when it starts, so the plan needs PLAN_TOKENS free to begin; each answer then costs what
 * it really used (chargeOf), which the studio remembers per build (buildCosts) to say how many fit.
 */
export const PLAN_TOKENS = 100000;
export const REVIEW_TOKENS = 100000;
export const CLARIFY_TOKENS = 16000;

const COSTS_KEY = 'mminer:ai-build-costs';
/** What the last few finished builds really cost (newest last). */
export function buildCosts(): number[] {
  try { const v = JSON.parse(localStorage.getItem(COSTS_KEY) ?? '[]'); return Array.isArray(v) ? v.filter((n) => typeof n === 'number' && n > 0) : []; } catch { return []; }
}
function noteBuildCost(n: number): void {
  if (!(n > 0)) return;
  try { localStorage.setItem(COSTS_KEY, JSON.stringify([...buildCosts(), n].slice(-5))); } catch { /* ignore */ }
}
/**
 * How many builds today's AI is good for, from the tokens left: none below PLAN_TOKENS (the plan could
 * not start), otherwise at least one, and with past builds' real cost known, about left / that cost.
 * null when the count is not known (no x-ai-left).
 */
export function buildsLeft(left: number | null, costs = buildCosts()): { n: number; sure: boolean } | null {
  if (left === null) return null;
  if (left < PLAN_TOKENS) return { n: 0, sure: true };
  if (!costs.length) return { n: 1, sure: false };
  const typical = [...costs].sort((a, b) => a - b)[Math.floor(costs.length / 2)];
  return { n: Math.max(1, Math.floor(left / typical)), sure: true };
}

let sheet: string | null = null;
function capabilities(): string { return (sheet ??= capabilitySheet()); }

// ---------- request shapes ----------

export function clarifyRequest(description: string, answers: ClarifyAnswer[], mustDecide: boolean): ClarifyRequest {
  return { description: description.trim(), answers, mustDecide, capabilities: capabilities() };
}

export function buildRequest(description: string, answers: ClarifyAnswer[], outline: GameOutline | null, previous?: GameBuildRequest['previous']): GameBuildRequest {
  return { description: description.trim(), answers, outline, capabilities: capabilities(), ...(previous ? { previous } : {}) };
}

// ---------- response parsing ----------

const s = (v: unknown, d = '') => (typeof v === 'string' ? v : d);

export function parseClarify(raw: unknown, from: ClarifyResponse['from'] = 'claude'): ClarifyResponse {
  const r = (raw ?? {}) as Record<string, unknown>;
  const questions: ClarifyQuestion[] = (Array.isArray(r.questions) ? r.questions : []).slice(0, 3).map((q: Record<string, unknown>, i: number) => {
    const options = (Array.isArray(q.options) ? q.options : []).slice(0, 4).map((o: Record<string, unknown>, j: number) => ({
      id: s(o.id) || `o${j + 1}`, label: s(o.label) || tr`Option ${j + 1}`, ...(s(o.detail) ? { detail: s(o.detail) } : {}), ...(s(o.emoji) ? { emoji: s(o.emoji) } : {}),
    }));
    const rec = options.some((o) => o.id === q.recommended) ? s(q.recommended) : options[0]?.id ?? '';
    return { id: s(q.id) || `q${i + 1}`, question: s(q.question) || tr('Which do you prefer?'), ...(s(q.why) ? { why: s(q.why) } : {}), options, recommended: rec };
  }).filter((q) => q.options.length >= 2);
  const o = r.outline as GameOutline | null | undefined;
  const outline: GameOutline | null = o && typeof o === 'object' && s(o.title)
    ? { title: s(o.title), pitch: s(o.pitch), mode: o.mode === '3d' ? '3d' : '2d', howToPlay: Array.isArray(o.howToPlay) ? o.howToPlay.map(String) : [], scenes: Array.isArray(o.scenes) ? o.scenes.map((x) => ({ name: s(x?.name), role: x?.role ?? 'other', about: s(x?.about) })) : [], features: Array.isArray(o.features) ? o.features.map(String) : [] }
    : null;
  const ready = r.ready === true || (questions.length === 0);
  return { ready, understood: s(r.understood), questions: ready ? [] : questions, outline, from };
}

export function parsePlanResponse(raw: unknown): GamePlan {
  const r = (raw ?? {}) as { plan?: GamePlan };
  const plan = r.plan;
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.scenes) || plan.scenes.length === 0) throw new Error('The AI sent back a plan without scenes.');
  return plan;
}

// ---------- talking to Claude (through the /api/ai pass-through, claude.ts) ----------

export class MakerError extends Error {
  /** code: the pass-through's refusal code (limit: no AI left today; busy: too many requests running). */
  constructor(message: string, public kind: 'offline' | 'signin' | 'quota' | 'refused' | 'server' | 'network' = 'server', public code = '') { super(message); }
}

/** A plain-language MakerError for whatever went wrong on the way to Claude (the pass-through's own words where it gave them). */
function makerError(e: unknown): MakerError {
  if (e instanceof MakerError) return e;
  if (e instanceof AiError) {
    if (e.kind === 'offline') { aiMode.value = 'offline'; return new MakerError(tr('The AI is not set up here.'), 'offline'); }
    if (e.kind === 'refused') return new MakerError(tr('The AI declined this description. Try describing the game differently.'), 'refused');
    return new MakerError(e.message, e.kind === 'too-long' ? 'server' : e.kind, e.code);
  }
  return new MakerError((e as Error)?.message ?? tr('Something went wrong.'));
}

/** The AI answers only when the pass-through said it is set up (aiMode 'claude'). */
export function usingAi(): boolean { return aiMode.value === 'claude'; }

function needAi(): void {
  if (aiMode.value === 'offline') throw new MakerError(tr('The AI is not set up on this computer.'), 'offline');
}

/** The capability sheet as the second, cached system block (none when empty). */
function sheetPart(text: string | undefined): SystemPart[] {
  const t = typeof text === 'string' ? text.slice(0, 120000) : '';
  return t ? [{ text: t, cache: true }] : [];
}

/** What the clarify step asks: the idea, an open-request pick (no answers yet), the answers, ask or decide. */
export function clarifyPrompt(req: ClarifyRequest, pick = OPEN_PICKS[Math.floor(Math.random() * OPEN_PICKS.length)]): string {
  // Open requests ("make a game") would otherwise always get the same recommended genre.
  const openPick = (req.answers ?? []).length ? '' : `Open-request pick (use it only if the idea names no kind of game): ${pick}\n\n`;
  return `The creator's idea: """${req.description.slice(0, 4000)}"""\n\n${openPick}Answers so far:\n${answersText(req.answers)}\n\n${req.mustDecide ? 'Do not ask anything more: decide the rest yourself (take your recommended option wherever they let you decide, and the most likely reading of the idea) and give the outline.' : 'Ask, or say you are ready and give the outline.'}${languageLine() && `\n\n${languageLine()}`}`;
}

/** The longest change request sent (the sheet's text box holds as much). */
export const CHANGE_MAX = 1500;

/** The start of a plan as JSON. Its music goes back as "keep", so an AI that only copies the plan never changes the song; which song it is stands below. */
function planText(plan: GamePlan, song: string | undefined, max: number): string {
  return `${JSON.stringify({ ...plan, music: 'keep' }).slice(0, max)}\n\nThe song in the game now: ${song ?? 'none'}. Leave music as "keep" unless the creator asks for other music.`;
}

/** What the build step asks: the idea, the answers, the outline, and a previous plan with its problems or the creator's change. */
export function buildPrompt(req: GameBuildRequest): string {
  const prev = req.previous;
  const plan = prev ? planText(prev.plan, prev.song, 200000) : '';
  return [
    `The creator's idea: """${req.description.slice(0, 4000)}"""`,
    `Their answers:\n${answersText(req.answers)}`,
    req.outline ? `The outline you agreed on:\n${JSON.stringify(req.outline)}` : '',
    prev?.change
      ? `Your current plan (the game as it is now):\n${plan}\n\nThe creator played it and asks for this change:\n"""${prev.change.slice(0, CHANGE_MAX)}"""\n\nReturn the whole plan with that change made. Keep everything else as it is.`
      : prev ? `Your previous plan:\n${plan}\n\nProblems the studio found when it built and test-played it:\n${(prev.problems ?? []).map((p) => `- ${p}`).join('\n')}\n\nReturn the whole corrected plan.` : 'Write the complete game plan.',
    languageLine(),
  ].filter(Boolean).join('\n\n');
}

export async function clarify(description: string, answers: ClarifyAnswer[], mustDecide: boolean): Promise<ClarifyResponse> {
  const left = aiTokensLeft.value;
  if (left !== null && left < CLARIFY_TOKENS) throw new MakerError(tr('Your AI for today is used up. It comes back after midnight UTC.'), 'quota', 'limit');
  needAi();
  const req = clarifyRequest(description, answers, mustDecide);
  if (!req.description) throw new MakerError(tr('Describe the game first.'));
  const system: SystemPart[] = [{ text: SYSTEM_CLARIFY + API_DOC }, ...sheetPart(req.capabilities)];
  const user = clarifyPrompt(req);
  try {
    if (mustDecide) {
      const out = await ask({ system, user, schema: DecideOut, effort: 'medium', maxTokens: CLARIFY_TOKENS });
      return parseClarify({ ready: true, understood: out.understood, questions: [], outline: out.outline }, 'claude');
    }
    return parseClarify(await ask({ system, user, schema: ClarifyOut, effort: 'medium', maxTokens: CLARIFY_TOKENS }), 'claude');
  } catch (e) { throw makerError(e); }
}

/** Asks for the game plan in one streamed answer; a plan that ran out of room is asked for once more, compact. */
export async function buildPlanOnline(req: GameBuildRequest, onProgress?: (p: AiProgress) => void, signal?: AbortSignal): Promise<GamePlan> {
  const system: SystemPart[] = [{ text: SYSTEM_BUILD + API_DOC }, ...sheetPart(req.capabilities)];
  const user = buildPrompt(req);
  try {
    let out: unknown;
    try {
      out = await ask({ system, user, schema: GamePlanOut, effort: 'high', maxTokens: PLAN_TOKENS, structured: false, onProgress, signal });
    } catch (e) {
      if (!(e instanceof AiError && e.kind === 'too-long')) throw e;
      // The plan ran out of room: once more, compact (templates and spawners instead of many copies, less thinking).
      onProgress?.({ stage: 'compact', chars: 0, seconds: 0 });
      const compact = `${user}\n\nYour last plan was too long and got cut off. Write a COMPACT plan this time: at most 40 objects per scene (hidden templates + spawners instead of many copies; one object per repeated row/lane), short "about" texts, at most 2 short scripts, only the rules the game needs.`;
      out = await ask({ system, user: compact, schema: GamePlanOut, effort: 'medium', maxTokens: 64000, structured: false, onProgress, signal });
    }
    return parsePlanResponse({ plan: out });
  } catch (e) { throw makerError(e); }
}

// ---------- build, check, test, repair ----------

/** errors: things that threw or logged errors. findings: behaviour problems the play bots found (see play-check.ts). */
export interface TestReport { ok: boolean; errors: string[]; summary: string; findings?: string[] }
/** bots: also let the play bots play (AI-made games; offline templates are trusted). */
export type Tester = (project: Project, opts?: { bots?: boolean }) => Promise<TestReport>;

/**
 * Plays the start scene and the play scene headless for a few seconds each and collects errors, then
 * lets two bots play the play scene (idle and random gestures) to find behaviour problems: the player
 * falling or out of view, score while the player is gone, no way to lose or end, copies piling up,
 * star thresholds out of line, Play again keeping the score.
 */
export async function headlessTest(project: Project, opts: { bots?: boolean } = {}): Promise<TestReport> {
  const { playSceneOf } = await import('@sap/mminer/play/play-check');
  const play = playSceneOf(project) ?? project.scenes[0];
  const errors: string[] = [];
  const parts: string[] = [];
  for (const [scene, secs] of [[project.scenes.find((s) => s.id === project.start) ?? project.scenes[0], 1.5], [play, 8]] as const) {
    if (!scene) continue;
    const r = await scriptTest(project, scene.id, null, secs);
    for (const e of r.errors) errors.push(`${scene.name}: ${e}`);
    parts.push(`${scene.name} ${Math.round(r.frames / 60)} s`);
    if (scene === play) break;
  }
  let findings: string[] = [];
  if (opts.bots !== false) {
    try {
      const check = await playCheck(project);
      findings = check.findings;
      parts.push(check.summary);
    } catch (e) {
      parts.push(`play bots could not run (${(e as Error).message})`);
    }
  }
  return {
    ok: errors.length === 0, errors: [...new Set(errors)].slice(0, 8), findings: [...new Set(findings)].slice(0, 8),
    // In English: the AI reads it too (`facts`); the screens say it with `saidTest`.
    summary: `${parts.join(', ')} played, ${errors.length ? `${errors.length} errors` : 'no errors'}${findings.length ? `, ${findings.length} play problems` : ''}.`,
  };
}

// ---------- look at it: screenshots + the AI's review ----------

/** The AI's verdict on one version of the game. */
export interface Review { score: number; verdict: string; problems: string[]; /** What the improved plan changes (when the review returned one). */ improvements?: string }
export type Looker = (project: Project) => Promise<ShotReport>;

export interface ReviewRequest {
  description: string; answers: ClarifyAnswer[]; outline: GameOutline | null; plan: GamePlan; problems: string[];
  shots: Array<{ label: string; dataUrl: string }>; facts: string; round: number; capabilities: string;
  /** The creator's change request ("Change with AI"): the version under review should have it. */
  change?: string;
  /** The song in the version under review (GameBuildRequest.previous). */
  song?: string;
}

/** What the review step sees: the idea, the plan under review, the studio's findings, then each screenshot after its label. */
export function reviewContent(req: ReviewRequest): Array<Record<string, unknown>> {
  const content: Array<Record<string, unknown>> = [
    { type: 'text', text: [
      `The creator's idea: """${String(req.description).slice(0, 4000)}"""`,
      `Their answers:\n${answersText(req.answers)}`,
      req.outline ? `The outline you agreed on:\n${JSON.stringify(req.outline)}` : '',
      req.change ? `The creator played the game and asked for this change, which this version should have (keep it in any improved plan):\n"""${String(req.change).slice(0, CHANGE_MAX)}"""` : '',
      `Your current plan (review round ${Number(req.round) || 1}):\n${planText(req.plan, req.song, 220000)}`,
      `What the studio found when it built, test-played (bots) and measured the game:\n${(req.problems.length ? req.problems : ['nothing']).map((p) => `- ${p}`).join('\n')}`,
      req.facts ? `How the test play went: ${String(req.facts).slice(0, 2000)}` : '',
      'Screenshots follow, each after its label.',
    ].filter(Boolean).join('\n\n') },
  ];
  for (const s of req.shots.slice(0, 8)) {
    const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(String(s?.dataUrl ?? ''));
    if (!m) continue;
    content.push({ type: 'text', text: `Screenshot: ${String(s.label ?? '').slice(0, 200)}` });
    content.push({ type: 'image', source: { type: 'base64', media_type: `image/${m[1]}`, data: m[2] } });
  }
  content.push({ type: 'text', text: 'Review it now: score, verdict, problems, and the whole improved plan unless it is already excellent.' });
  return content;
}

/** Sends one version (plan, findings, screenshots) to the review step; returns the verdict and maybe a better plan. */
export async function reviewOnline(req: ReviewRequest, onProgress?: (p: AiProgress) => void, signal?: AbortSignal): Promise<{ review: Review; plan: GamePlan | null }> {
  // Before any of the answer arrives the AI is studying the screenshots; after that it writes the improved game.
  const progress = onProgress && ((p: AiProgress) => onProgress({ ...p, stage: p.stage === 'writing' || p.stage === 'thinking' ? (p.chars > 0 ? 'polishing' : 'looking') : p.stage }));
  let r: Partial<Review> & { changed?: boolean; plan?: unknown };
  try {
    r = await ask({ system: [{ text: SYSTEM_BUILD + REVIEW_RULES + API_DOC }, ...sheetPart(req.capabilities)], user: reviewContent(req), schema: ReviewOut, effort: 'high', maxTokens: REVIEW_TOKENS, structured: false, onProgress: progress, signal }) as typeof r;
  } catch (e) { throw makerError(e); }
  const review: Review = { score: Math.max(0, Math.min(10, Number(r.score) || 0)), verdict: String(r.verdict ?? ''), ...(r.improvements ? { improvements: String(r.improvements) } : {}), problems: Array.isArray(r.problems) ? r.problems.map(String).slice(0, 20) : [] };
  let plan: GamePlan | null = null;
  if (r.changed && r.plan) { try { plan = parsePlanResponse({ plan: r.plan }); } catch { plan = null; } }
  return { review, plan };
}

// ---------- build, test, look, polish ----------

/** ending: the extra round for a game that still has no ending. */
export type MakeStage = 'design' | 'assemble' | 'test' | 'look' | 'review' | 'ending' | 'done';
export interface MakeProgress { stage: MakeStage; round?: number; detail?: string; /** The AI's answer streaming in (design and review). */ ai?: AiProgress; shots?: Shot[] }

/** One built version of the game and what the checks and the AI said about it. */
interface Version {
  plan: GamePlan; built: BuildResult; test: TestReport; shots: Shot[]; layout: string[];
  review?: Review; parent?: Version;
  /** Made by the extra round for a game with no ending, from `parent`. */
  endingFix?: boolean;
}

export interface MakeResult extends BuildResult {
  plan: GamePlan;
  test: TestReport;
  /** The AI's verdict on the kept version (or, for the last polish, on the version it improved). */
  review: Review | null;
  /** Phone-size pictures of the kept version. */
  shots: Shot[];
  /** How many times the AI reviewed the game. */
  rounds: number;
  /** True when a polished version was kept (not the first build). */
  repaired: boolean;
  /**
   * The kept game still has no ending (hasNoEnding), even after the extra round for it: the studio says
   * "This game does not end yet" and offers the fix through Change with AI. False for a game that ends.
   */
  noEnding: boolean;
  from: 'claude';
}

export interface MakeOptions {
  onProgress?: (p: MakeProgress) => void;
  tester?: Tester;
  looker?: Looker;
  signal?: AbortSignal;
  /** Most review rounds (default 2). */
  rounds?: number;
  /** "Change with AI": the plan the game was made from, the creator's words for what should change, and the song the game has now. */
  change?: { plan: GamePlan; request: string; song?: string };
}

/**
 * Whether a built game has no ending: nothing goes to its results scene (the builder's issue), or its run
 * would never end in the feed (endsRuns: the same check the publish step and the review use).
 */
export function hasNoEnding(built: BuildResult): boolean {
  return built.issues.some((i) => i.includes(NO_ENDING)) || !endsRuns(built.project);
}

/** What the AI is told about a game with no ending: first in a review's findings, and the whole point of the extra round. */
export const ENDING_PROBLEM = 'MUST FIX: the game has no ending. Every run must reach the results scene, whether the player wins or loses: keep one scene with the role "results" (score, best, Play again), and give the play scene a rule (or its script a game.goToScene call) that goes to it when the round is lost (lives or time run out) and when it is won, so a careless player gets there within about a minute. Fix exactly this and keep everything else as it is.';

/** The findings for the extra round: the must-fix, then what the build and the play bots said about the ending. */
function endingProblems(v: Version): string[] {
  const about = [...v.built.issues, ...(v.test.findings ?? [])].filter((p) => p.includes(NO_ENDING) || /results scene|ever reached|never ended|Give the round an end/i.test(p));
  return [ENDING_PROBLEM, ...new Set(about)];
}

/**
 * Whether the extra round fits in today's AI: it reserves PLAN_TOKENS like any plan. An answer's own header
 * still counts its reservation, so when that looks too little the settled figure is asked for once.
 */
async function roomForPlan(): Promise<boolean> {
  if (aiTokensLeft.value === null || aiTokensLeft.value >= PLAN_TOKENS) return true;
  try {
    await new Promise((r) => setTimeout(r, 1200));
    const r = await fetch(`${aiBase()}/health`, { headers: await aiAuthHeaders(), signal: AbortSignal.timeout(6000) });
    if (r.ok) noteTokensLeft(r.headers);
  } catch { /* what the last answer said stands */ }
  return aiTokensLeft.value === null || aiTokensLeft.value >= PLAN_TOKENS;
}

const problemsOf = (v: Version) => [...(hasNoEnding(v.built) ? [ENDING_PROBLEM] : []), ...v.built.issues, ...v.test.errors.map((e) => `Test play error: ${e}`), ...(v.test.findings ?? []), ...v.layout];
/** Mechanical badness: errors count most, then everything else the studio measured. */
const badness = (v: Version) => v.test.errors.length * 5 + problemsOf(v).length;

export async function makeGame(description: string, answers: ClarifyAnswer[], outline: GameOutline | null, opts: MakeOptions = {}): Promise<MakeResult> {
  needAi();
  // Swipe & Play reserves the plan's max_tokens when it starts: with less left today it would be refused.
  const left = aiTokensLeft.value;
  if (left !== null && left < PLAN_TOKENS) throw new MakerError(tr`Your AI for today is used up for building: a ${opts.change ? 'change' : 'build'} needs ${PLAN_TOKENS.toLocaleString('en')} tokens free to start and ${left.toLocaleString('en')} are left. It comes back after midnight UTC.`, 'quota', 'limit');
  const spentBefore = aiCharged();
  const say = opts.onProgress ?? (() => undefined);
  const tester = opts.tester ?? headlessTest;
  const looker: Looker = opts.looker ?? captureGame;
  const maxRounds = opts.rounds ?? 2;

  /**
   * One version of the game. `before` is the music of the version it improves, which stays unless the plan names other
   * music: in a change "keep", the creator's own; in a new game the song its first version got, also under a new title.
   */
  const evaluate = async (answer: GamePlan, round: number, before = 'keep'): Promise<Version> => {
    const said = planMusic(answer);
    let plan: GamePlan = { ...answer, music: said === 'keep' ? before : said };
    say({ stage: 'assemble', round });
    // The plan's scripts are checked by running them, in the play frame: get its answers first, then build
    // (and once more if the build had scripts the plan did not show as such).
    try { await warmScripts((plan.scripts ?? []).map((s) => ({ from: 'ai' as const, lang: 'js' as const, source: String(s?.source ?? ''), name: String(s?.name ?? '') }))); } catch { /* the test play below reports a frame that does not answer */ }
    let built = buildProjectFromPlan(plan);
    try { if (await warmProject(built.project)) built = buildProjectFromPlan(plan); } catch { /* as above */ }
    if (!opts.change) plan = { ...plan, music: built.project.settings.music?.song ?? 'none' };
    // The platform's share of the polish: sounds, sparkles, a gentle shake, a soft start and end, a ramp
    // (whatever the plan left out), before the game is tested, so the bots play the polished game.
    const polished = addMissingPolish(built.project);
    if (polished.length) built.fixes.push(`Polish added: ${polished.map(polishName).join(', ')}.`);
    say({ stage: 'test', round, detail: tr('Errors, then two bots play it') });
    const test = await safeTest(tester, built.project, true);
    say({ stage: 'look', round, detail: tr('Phone-size pictures of every scene') });
    let shots: Shot[] = [], layout: string[] = [];
    try { const r = await looker(built.project); shots = r.shots; layout = r.findings; } catch (e) { layout = [`Screenshots could not be taken (${(e as Error).message}).`]; }
    say({ stage: 'look', round, shots });
    return { plan, built, test, shots, layout };
  };

  /** The song of a version, for the AI. */
  const songOf = (v: Version) => (v.plan.music === 'keep' ? opts.change?.song : v.plan.music);

  // 1. The design (for a change: the plan the game was made from, with the creator's change made).
  const change = opts.change ? opts.change.request.trim().slice(0, CHANGE_MAX) : '';
  if (opts.change && !change) throw new MakerError(tr('Say what should change first.'));
  say({ stage: 'design' });
  const previous = opts.change ? { plan: opts.change.plan, problems: [], change, song: opts.change.song } : undefined;
  const plan = await buildPlanOnline(buildRequest(description, answers, outline, previous), (ai) => say({ stage: 'design', ai }), opts.signal);
  let current: Version = await evaluate(plan, 0);
  const versions: Version[] = [current];
  let rounds = 0;

  // 2. Look and polish: the AI sees the pictures and the findings, scores the game, returns a better plan.
  for (let round = 1; round <= maxRounds; round++) {
    if (opts.signal?.aborted) break;
    say({ stage: 'review', round, detail: tr`Looking at ${current.shots.length} screenshots`, shots: current.shots });
    let out: { review: Review; plan: GamePlan | null };
    try {
      const problems = problemsOf(current).slice(0, 30);
      const shots = current.shots;
      out = await reviewOnline({
        description: description.trim(), answers, outline, plan: current.plan, problems,
        shots: shots.map((s) => ({ label: s.label, dataUrl: s.dataUrl })),
        facts: current.test.summary, round, capabilities: capabilities(), song: songOf(current), ...(change ? { change } : {}),
      }, (ai) => say({ stage: 'review', round, ai, shots }), opts.signal);
    } catch (e) {
      if (e instanceof MakerError && (e.kind === 'refused' || e.kind === 'offline')) throw e;
      if (opts.signal?.aborted) throw new MakerError(tr('Stopped.'), 'network');
      break; // a failed review still leaves the game as it is
    }
    rounds++;
    current.review = out.review;
    if (!out.plan || out.review.score >= 9) break;
    const next = await evaluate(out.plan, round, current.plan.music);
    // A polish that broke the game (more errors, or far more problems) is dropped.
    if (next.test.errors.length > current.test.errors.length || badness(next) > badness(current) + 4) break;
    next.parent = current;
    versions.push(next);
    current = next;
  }

  // 3. Keep the best: the highest review score; an unscored last polish counts as its parent's score + 1
  //    (the AI improved what it saw), as long as the checks did not get worse.
  //    A version that ends always goes before one that does not.
  //    The extra round's version is the same game with an ending: it counts as the version it mended.
  const scoreOf = (v: Version): number => v.review?.score ?? (v.endingFix && v.parent ? scoreOf(v.parent) : v.parent?.review ? v.parent.review.score + (badness(v) <= badness(v.parent) ? 1 : -1) : 0);
  const pick = (): Version => {
    const ending = versions.filter((v) => !hasNoEnding(v.built));
    const from = ending.length ? ending : versions;
    let top = from[0];
    for (const v of from) if (scoreOf(v) > scoreOf(top) || (scoreOf(v) === scoreOf(top) && badness(v) < badness(top))) top = v;
    return top;
  };
  let best = pick();

  // 4. A game with no ending is not finished: one more round, aimed at exactly that (the repair request: the
  //    plan and its problems). It needs a plan's worth of AI left today; a round that fails, or a fix that
  //    breaks the game, leaves the game as it is, and the result says it does not end yet.
  if (hasNoEnding(best.built) && !opts.signal?.aborted && await roomForPlan()) {
    const round = rounds + 1;
    say({ stage: 'ending', round, detail: tr('Making sure every run ends') });
    try {
      const fixedPlan = await buildPlanOnline(buildRequest(description, answers, outline, { plan: best.plan, problems: endingProblems(best), song: songOf(best) }), (ai) => say({ stage: 'ending', round, ai }), opts.signal);
      const fixed = await evaluate(fixedPlan, round, best.plan.music);
      if (fixed.test.errors.length <= best.test.errors.length) {
        fixed.parent = best;
        fixed.endingFix = true;
        versions.push(fixed);
        best = pick();
      }
    } catch (e) {
      if (opts.signal?.aborted) throw new MakerError(tr('Stopped.'), 'network');
      void e; // anything else (the AI busy or gone, the day used up, a broken answer): the game stays as it is, and says so
    }
  }
  // An unscored last polish fixed what its parent's review listed: keep the verdict, not those problems.
  // The extra round's version is the game it mended, with an ending: what was said about that one stands.
  const reviewOf = (v: Version): Review | null => v.review
    ?? (v.endingFix && v.parent ? reviewOf(v.parent)
      : v.parent?.review ? { score: Math.min(10, scoreOf(v)), verdict: v.parent.review.improvements || v.parent.review.verdict, problems: [] } : null);
  const review = reviewOf(best);
  noteBuildCost(aiCharged() - spentBefore);
  say({ stage: 'done', shots: best.shots });
  return { ...best.built, plan: best.plan, test: best.test, review, shots: best.shots, rounds, repaired: best !== versions[0], noEnding: hasNoEnding(best.built), from: 'claude' };
}

async function safeTest(tester: Tester, project: Project, bots: boolean): Promise<TestReport> {
  try { return await tester(project, { bots }); } catch (e) { return { ok: false, errors: [(e as Error).message], summary: 'The test play could not run.' }; }
}
