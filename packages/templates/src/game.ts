import { z } from 'zod';
import { IdSchema, VersionSchema, onStep, type TemplateManifest } from './manifest';
import { fail, issuesOf, type Issue, type Validation } from './validation';

export const GameLevelSchema = z.strictObject({
  pattern: IdSchema,
  seed: z.number().int().min(0).optional(),
  /** Speed multiplier for the level; 1 is the pattern's own pace. */
  speed: z.number().min(0.5).max(2).optional(),
});
export const ParamValueSchema = z.union([z.number(), z.boolean(), z.string()]);
export type ParamValue = z.infer<typeof ParamValueSchema>;

/** A game JSON: one template plus the values that make this game. Every loader shares this shape. */
export const GameSchema = z.strictObject({
  id: IdSchema,
  template: IdSchema,
  /** The template version the game was made for; its major must match the manifest's. */
  version: VersionSchema,
  title: z.string().min(1).max(60),
  creator: z.string().min(1).max(40),
  source: z.enum(['engine', 'submitted', 'licensed']),
  tags: z.array(z.string().min(1).max(24)).max(8),
  length: z.enum(['short', 'medium']),
  assets: z.record(IdSchema, z.string().min(1)),
  params: z.record(IdSchema, ParamValueSchema),
  texts: z.record(IdSchema, z.string()),
  levels: z.array(GameLevelSchema).max(32),
});
export type Game = z.infer<typeof GameSchema>;
export type GameLevel = z.infer<typeof GameLevelSchema>;

const major = (version: string) => version.split('.')[0];

/**
 * Checks a game JSON against its template's manifest. On success the value has every
 * missing param and defaulted text filled in, ready for the runtime.
 */
export function validateGame(manifest: TemplateManifest, input: unknown): Validation<Game> {
  const parsed = GameSchema.safeParse(input);
  if (!parsed.success) return fail(issuesOf(parsed.error));
  const game = parsed.data;
  const issues: Issue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });

  if (game.template !== manifest.id) add('template', `made for template "${game.template}", the manifest is "${manifest.id}"`);
  else if (major(game.version) !== major(manifest.version))
    add('version', `made for template ${game.version}, the manifest is ${manifest.version} (the major must match)`);

  const slotIds = new Set(manifest.assetSlots.map((s) => s.id));
  for (const slot of manifest.assetSlots) {
    if (!(slot.id in game.assets) && !slot.optional) add(`assets.${slot.id}`, `missing ${slot.kind} for slot "${slot.label}"`);
  }
  for (const key of Object.keys(game.assets)) if (!slotIds.has(key)) add(`assets.${key}`, 'not an asset slot of this template');

  const textIds = new Set(manifest.textSlots.map((t) => t.id));
  for (const slot of manifest.textSlots) {
    const value = game.texts[slot.id];
    if (value === undefined) {
      if (slot.default === undefined) add(`texts.${slot.id}`, `missing text for "${slot.label}"`);
    } else if (value.length > slot.max) add(`texts.${slot.id}`, `"${slot.label}" is ${value.length} characters, max ${slot.max}`);
  }
  for (const key of Object.keys(game.texts)) if (!textIds.has(key)) add(`texts.${key}`, 'not a text slot of this template');

  const paramIds = new Set(manifest.params.map((p) => p.id));
  for (const p of manifest.params) {
    const value = game.params[p.id];
    if (value === undefined) continue;
    const path = `params.${p.id}`;
    if (p.type === 'number') {
      if (typeof value !== 'number') add(path, `"${p.label}" expects a number`);
      else if (value < p.min || value > p.max) add(path, `"${p.label}" must be between ${p.min} and ${p.max}`);
      else if (!onStep(value, p.min, p.step)) add(path, `"${p.label}" moves in steps of ${p.step}`);
    } else if (p.type === 'boolean') {
      if (typeof value !== 'boolean') add(path, `"${p.label}" expects true or false`);
    } else if (typeof value !== 'string' || !p.choices.some((c) => c.id === value)) {
      add(path, `"${p.label}" must be one of ${p.choices.map((c) => c.id).join(', ')}`);
    }
  }
  for (const key of Object.keys(game.params)) if (!paramIds.has(key)) add(`params.${key}`, 'not a parameter of this template');

  const { min, max } = manifest.levels;
  if (game.levels.length < min || game.levels.length > max) add('levels', `needs between ${min} and ${max} levels, has ${game.levels.length}`);
  const patternIds = new Set(manifest.levelPatterns.map((l) => l.id));
  game.levels.forEach((level, i) => {
    if (!patternIds.has(level.pattern)) add(`levels[${i}].pattern`, `unknown level pattern "${level.pattern}"`);
  });

  return issues.length > 0 ? fail(issues) : { ok: true, value: withDefaults(manifest, game) };
}

/** The game with every missing param and defaulted text filled from the manifest. Does not validate. */
export function withDefaults(manifest: TemplateManifest, game: Game): Game {
  const params: Record<string, ParamValue> = { ...game.params };
  for (const p of manifest.params) if (params[p.id] === undefined) params[p.id] = p.default;
  const texts: Record<string, string> = { ...game.texts };
  for (const t of manifest.textSlots) if (texts[t.id] === undefined && t.default !== undefined) texts[t.id] = t.default;
  return { ...game, params, texts };
}
