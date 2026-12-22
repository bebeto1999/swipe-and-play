/**
 * Words to scripts and rules with Claude, through the /api/ai pass-through (claude.ts): the studio
 * writes the prompts and checks the answers. The offline writer steps in when the AI is not set up
 * here or its answer cannot be used; other failures (signed out, the day's AI used up, unreachable)
 * throw an AiError with words for the screen. In Swipe & Play the account's daily allowance is counted
 * there and each answer says what is left (x-ai-left); on its own the studio keeps a daily count on this
 * device (the free plan gets fewer requests than the creator plan).
 */
import { t } from '@sap/shared/i18n';
import type { Project, Rule, Scene, SceneObject, SettingDef } from '@sap/mminer/core/schema';
import { sceneMode } from '@sap/mminer/core/schema';
import { describeRule } from '@sap/mminer/runtime/rules';
import { uid } from '@sap/mminer/core/ids';
import { offlineBehaviour, offlineRules } from './offline';
import { aiAuthHeaders, aiBase, AiError, ask, noteTokensLeft, setAiModel, whenTokensLeft } from './claude';
import { SYSTEM_BEHAVIOUR, SYSTEM_RULES, languageLine } from './prompts';
import { BehaviourOut, RulesOut, toParams } from './schemas';
import type { AiHealth, BehaviourRequest, BehaviourResponse, RulesRequest, RulesResponse, SceneSummary } from './types';
import { aiMode, aiTokensLeft, quotaLeft } from '@/studio/store';
import { getPlan } from '@sap/mminer/core/plan';

export const QUOTA: Record<'free' | 'creator', number> = { free: 20, creator: 400 };

function quotaKey() { return `mminer:quota:${new Date().toISOString().slice(0, 10)}`; }
export function quotaUsed(): number { try { return Number(localStorage.getItem(quotaKey()) ?? 0); } catch { return 0; } }
/** What one behaviour or rules request is charged on the account's allowance (its max_tokens). */
export const WRITE_TOKENS = 16000;
export function quotaRemaining(): number {
  if (aiTokensLeft.value !== null) return Math.floor(aiTokensLeft.value / WRITE_TOKENS);
  return Math.max(0, QUOTA[getPlan()] - quotaUsed());
}
whenTokensLeft((n) => { aiTokensLeft.value = n; quotaLeft.value = quotaRemaining(); });
function spendQuota() { try { localStorage.setItem(quotaKey(), String(quotaUsed() + 1)); } catch { /* ignore */ } quotaLeft.value = quotaRemaining(); }

export async function aiHealth(): Promise<AiHealth> {
  try {
    const r = await fetch(`${aiBase()}/health`, { headers: await aiAuthHeaders(), signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(String(r.status));
    noteTokensLeft(r.headers);
    const h = (await r.json()) as AiHealth;
    setAiModel(h.model);
    aiMode.value = h.mode;
    quotaLeft.value = quotaRemaining();
    return h;
  } catch {
    aiMode.value = 'offline';
    quotaLeft.value = quotaRemaining();
    return { ok: false, mode: 'offline' };
  }
}

export function summariseScene(project: Project, scene: Scene): SceneSummary {
  return {
    name: scene.name, about: scene.about, mode: sceneMode(project, scene),
    objects: scene.objects.map((o) => ({
      name: o.name, kind: o.kind, tags: o.tags, about: o.about, physics: o.physics?.body,
      builtins: o.behaviours.filter((b) => b.kind === 'builtin' && b.on).map((b) => b.ref),
      scripts: o.behaviours.filter((b) => b.kind === 'script' && b.on).map((b) => b.name),
    })),
    variables: project.variables.map((v) => ({ name: v.name, type: v.type, value: v.value })),
    rules: scene.rules.map((r) => describeRule(r)),
  };
}

export function behaviourRequest(project: Project, scene: Scene, object: SceneObject, words: string, previous?: BehaviourRequest['previous']): BehaviourRequest {
  return {
    words,
    object: { id: object.id, name: object.name, kind: object.kind, tags: object.tags, about: object.about, physics: object.physics?.body, behaviours: object.behaviours.map((b) => ({ kind: b.kind, ref: b.ref, name: b.name, settings: b.settings })) },
    scene: summariseScene(project, scene),
    scenes: project.scenes.map((s) => s.name),
    screens: project.screens.map((s) => s.name),
    previous,
  };
}

/** The user message for a behaviour: the object, its scene, the other scenes and screens, a failed try, the words. */
export function behaviourPrompt(req: BehaviourRequest): string {
  return [
    `Object: ${JSON.stringify(req.object)}`,
    `Scene: ${JSON.stringify(req.scene)}`,
    `Scenes: ${JSON.stringify(req.scenes ?? [])}  Screens: ${JSON.stringify(req.screens ?? [])}`,
    req.previous ? `Previous attempt:\n${req.previous.source}\n${req.previous.error ? `It failed with: ${req.previous.error}` : 'The creator asked for a rewrite.'}` : '',
    `The creator wrote: """${req.words}"""`,
    `Write the behaviour for ${req.object.name}.`,
    languageLine(),
  ].filter(Boolean).join('\n\n');
}

/** The user message for rules: the scene, the other scenes and screens, the words. */
export function rulesPrompt(req: RulesRequest): string {
  return `Scene: ${JSON.stringify(req.scene)}\n\nScenes: ${JSON.stringify(req.scenes ?? [])}  Screens: ${JSON.stringify(req.screens ?? [])}\n\nThe creator wrote: """${req.words}"""\n\nWrite the rule(s).${languageLine() && `\n\n${languageLine()}`}`;
}

function normaliseSettings(raw: unknown): SettingDef[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((s): s is SettingDef => !!s && typeof s === 'object' && typeof (s as SettingDef).key === 'string').map((s) => ({
    // Structured answers give null for "no limit": no limit is undefined here.
    key: s.key, label: s.label || s.key, value: s.value ?? 0, min: s.min ?? undefined, max: s.max ?? undefined, step: s.step ?? undefined, unit: s.unit ?? undefined,
  }));
}

export async function writeBehaviour(req: BehaviourRequest): Promise<BehaviourResponse> {
  if (aiMode.value === 'offline') return offlineBehaviour(req);
  if (quotaRemaining() <= 0) {
    const r = offlineBehaviour(req);
    r.notes.unshift(aiTokensLeft.value !== null ? t('Your AI for today is used up; it comes back after midnight UTC. The offline writer stepped in.') : t`Today's AI quota is used up (${QUOTA[getPlan()]} on the ${getPlan()} plan). The offline writer stepped in.`);
    return r;
  }
  try {
    const data = await ask({ system: [{ text: SYSTEM_BEHAVIOUR }], user: behaviourPrompt(req), schema: BehaviourOut, effort: 'high', maxTokens: 16000, signal: AbortSignal.timeout(180000) });
    if (!data.source || typeof data.source !== 'string') throw new Error(t('The AI service returned no script'));
    spendQuota();
    aiMode.value = 'claude';
    return {
      name: data.name || 'New behaviour', steps: Array.isArray(data.steps) ? data.steps.map(String) : [], settings: normaliseSettings(data.settings),
      source: data.source, notes: Array.isArray(data.notes) ? data.notes.map(String) : [], from: 'claude', needsBuiltins: Array.isArray(data.needsBuiltins) ? data.needsBuiltins.map(String) : [], understood: data.understood !== false,
    };
  } catch (e) {
    if (e instanceof AiError && e.kind === 'offline') { aiMode.value = 'offline'; return offlineBehaviour(req); }
    // Signed out, the day's AI used up, the AI unreachable: say so (the creator retries), no stand-in script.
    if (e instanceof AiError) throw e;
    const r = offlineBehaviour(req);
    r.notes.unshift(t`The AI's answer could not be used (${(e as Error).message}). The offline writer stepped in.`);
    return r;
  }
}

export async function writeRules(req: RulesRequest): Promise<RulesResponse> {
  if (aiMode.value === 'offline' || quotaRemaining() <= 0) return offlineRules(req);
  try {
    const data = await ask({ system: [{ text: SYSTEM_RULES }], user: rulesPrompt(req), schema: RulesOut, effort: 'high', maxTokens: 16000, signal: AbortSignal.timeout(120000) });
    const rules = data.rules.map((x) => ({
      name: x.name, ...(x.group ? { group: x.group } : {}),
      when: x.when.map((c) => ({ type: c.type, params: toParams(c.params) })), then: x.then.map((a) => ({ type: a.type, params: toParams(a.params) })),
    }) as unknown as Rule).map((x) => ({ ...x, id: uid('r'), on: true, words: req.words }));
    if (rules.length === 0) throw new Error('no rules returned');
    spendQuota();
    return { rules, steps: Array.isArray(data.steps) ? data.steps.map(String) : [], notes: Array.isArray(data.notes) ? data.notes.map(String) : [], from: 'claude' };
  } catch (e) {
    if (e instanceof AiError && e.kind === 'offline') { aiMode.value = 'offline'; return offlineRules(req); }
    if (e instanceof AiError) throw e;
    const r = offlineRules(req);
    r.notes.unshift(t`The AI's answer could not be used (${(e as Error).message}). The offline writer stepped in.`);
    return r;
  }
}
