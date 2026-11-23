import { INPUT_KINDS } from '@sap/shared';
import { z } from 'zod';
import { RuleSpecSchema } from './cards';
import { ContentSpecSchema } from './content';
import { feelLabelIssues } from './feel';
import { PaintSpecSchema } from './paint';
import { CategorySchema } from './vocabulary';

/**
 * Inputs a template may ask of the player: the input rule's list, defined once in `@sap/shared`
 * and re-exported here so the schema, the engine and the editor agree. Vertical gestures are left
 * out on purpose: the feed owns vertical swipe in every state (board rule vswp7rl, decision eanykym).
 */
export { INPUT_KINDS };
export const InputKindSchema = z.enum(INPUT_KINDS, {
  error: (issue) =>
    `${typeof issue.input === 'string' ? `"${issue.input}"` : 'that'} is not an input a game may use; ` +
    `vertical swipe and vertical drag are the feed's (allowed: ${INPUT_KINDS.join(', ')})`,
});
export type InputKind = z.infer<typeof InputKindSchema>;

export const IdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,39}$/, 'an id is lower-case letters, digits and dashes, starting with a letter');
export const VersionSchema = z.string().regex(/^\d+\.\d+\.\d+$/, 'a version looks like 1.0.0');
const Label = z.string().min(1).max(40);

export const AssetSlotSchema = z.strictObject({
  id: IdSchema,
  kind: z.enum(['image', 'sound']),
  label: Label,
  /** Image slots: the pixel box the picture is fitted into. */
  size: z.strictObject({ w: z.number().int().min(8).max(4096), h: z.number().int().min(8).max(4096) }).optional(),
  /** The game runs without it (the runtime has a stand-in). Missing means required. */
  optional: z.boolean().optional(),
});

export const TextSlotSchema = z.strictObject({
  id: IdSchema,
  label: Label,
  max: z.number().int().min(1).max(200),
  /** Used when the game leaves the slot empty. Without one the slot is required. */
  default: z.string().optional(),
});

/** v1.2 step 3: one calm line under a control saying what it changes for the player ("Players tap the lower half to duck."). */
const Hint = z.string().min(1).max(100);
const ParamBase = { id: IdSchema, label: Label, hint: Hint.optional() };
/**
 * v1.2 step 5 (`credit0`): a number a creator FEELS rather than reads (a run speed, a gravity, a timer) may carry
 * two to four words, each naming one value inside the param's range ("Chill" 4.5, "Normal" 6, "Hectic" 9), in
 * ascending order of value (`feel.ts`). The editor's preview side shows them as chips; any other value reads
 * "Custom". The game still stores the number: nothing about a game, its checks or the server changes.
 */
export const FeelLabelSchema = z.strictObject({ label: z.string().min(1).max(16), value: z.number() });
export const NumberParamSchema = z.strictObject({
  ...ParamBase,
  type: z.literal('number'),
  min: z.number(),
  max: z.number(),
  step: z.number().positive(),
  default: z.number(),
  feel: z.array(FeelLabelSchema).min(2).max(4).optional(),
});

/**
 * v1.2 step 5 (`credit0`): a part of the scene a creator can tap in the editor's preview that is not a picture
 * slot (every image slot is one by itself): a CHOICE param the template draws as a part of the scene (the
 * runner's sky is its Time of day, flick's table its surface), named by the word the creator sees. The engine's
 * hit test answers its `id`; the editor opens the param's choices.
 */
export const ScenePartSchema = z.strictObject({ id: IdSchema, label: Label, param: IdSchema });
export const BooleanParamSchema = z.strictObject({ ...ParamBase, type: z.literal('boolean'), default: z.boolean() });
export const ChoiceParamSchema = z.strictObject({
  ...ParamBase,
  type: z.literal('choice'),
  /** v1.2 step 3: a choice may say what it does for the player (`hint`): the editor shows the chosen one's under the chips. */
  choices: z.array(z.strictObject({ id: IdSchema, label: Label, hint: Hint.optional() })).min(2).max(12),
  default: IdSchema,
});
export const ParamSchema = z.discriminatedUnion('type', [NumberParamSchema, BooleanParamSchema, ChoiceParamSchema]);
export type Param = z.infer<typeof ParamSchema>;

export const LevelPatternSchema = z.strictObject({
  id: IdSchema,
  label: Label,
  /** How long one level on this pattern lasts at speed 1. */
  seconds: z.number().int().min(5).max(120),
});

/** True when `value` sits on the grid `min + k * step` (within float noise). */
export function onStep(value: number, min: number, step: number): boolean {
  const k = (value - min) / step;
  return Math.abs(k - Math.round(k)) < 1e-6;
}

type Ctx = { addIssue: (issue: { code: 'custom'; message: string; path: PropertyKey[] }) => void };

function uniqueIds(list: ReadonlyArray<{ id: string }>, key: string, ctx: Ctx) {
  const seen = new Set<string>();
  list.forEach((item, i) => {
    if (seen.has(item.id)) ctx.addIssue({ code: 'custom', message: `duplicate id "${item.id}"`, path: [key, i, 'id'] });
    seen.add(item.id);
  });
}

export const TemplateManifestSchema = z
  .strictObject({
    id: IdSchema,
    name: z.string().min(1).max(40),
    version: VersionSchema,
    description: z.string().min(1).max(200),
    /** What kind of game the template makes (step 20): every game of the template is in it; games never type one. */
    category: CategorySchema,
    inputs: z.array(InputKindSchema).min(1).max(INPUT_KINDS.length),
    assetSlots: z.array(AssetSlotSchema).max(16),
    textSlots: z.array(TextSlotSchema).max(16),
    params: z.array(ParamSchema).max(24),
    levelPatterns: z.array(LevelPatternSchema).min(1).max(16),
    levels: z.strictObject({ min: z.number().int().min(1), max: z.number().int().max(32) }),
    /**
     * v1.2 step 2: the list-shaped words of a text-driven template (a quiz's questions, a story's scenes)
     * and their limits (`content.ts`). Absent for the action templates.
     */
    content: ContentSpecSchema.optional(),
    /**
     * v1.2 step 3 (`crvarnt`): the template's VARIANTS, the params (choices and switches) that change what the
     * thumb does, not only the look: a runner's move, a tap game's lanes. Each is an ordinary param with a default
     * that plays exactly as the template did before it existed, so the editor, `randomGame`, the test harness,
     * the server's shape and the AI draft read it like any param; listed here, the editor shows them first
     * ("How it plays") and a game's variant (`variantOf`: the values off their defaults) is what the feed's
     * diversity rule counts beside the template.
     */
    variants: z.array(IdSchema).max(8).optional(),
    /**
     * v1.2 step 4 (`crlevel`): what a level of this template may have painted on its timeline instead of
     * being built from its pattern (`paint.ts`): the kinds, the grid, the limits. Absent: no painter.
     */
    paint: PaintSpecSchema.optional(),
    /** v1.2 step 4: the rule cards the template takes (`cards.ts`): its triggers, effects and how many. Absent: none. */
    rules: RuleSpecSchema.optional(),
    /** v1.2 step 5: the scene's tappable parts beside the picture slots (`ScenePartSchema`). Absent: the picture slots alone. */
    parts: z.array(ScenePartSchema).max(8).optional(),
  })
  .superRefine((m, ctx) => {
    uniqueIds(m.inputs.map((id) => ({ id })), 'inputs', ctx);
    uniqueIds(m.assetSlots, 'assetSlots', ctx);
    uniqueIds(m.textSlots, 'textSlots', ctx);
    uniqueIds(m.params, 'params', ctx);
    uniqueIds(m.levelPatterns, 'levelPatterns', ctx);
    if (m.variants) {
      uniqueIds(m.variants.map((id) => ({ id })), 'variants', ctx);
      m.variants.forEach((id, i) => {
        const param = m.params.find((p) => p.id === id);
        if (!param) ctx.addIssue({ code: 'custom', message: `"${id}" is not a param of this template`, path: ['variants', i] });
        else if (param.type === 'number') ctx.addIssue({ code: 'custom', message: `"${id}" is a number: a variant is a choice or a switch`, path: ['variants', i] });
      });
    }
    if (m.paint) {
      const p = m.paint;
      uniqueIds(p.kinds, 'paint.kinds', ctx);
      p.kinds.forEach((kind, i) => {
        if (!kind.needs) return;
        const needs = kind.needs;
        const param = m.params.find((q) => q.id === needs.param);
        const fits = param?.type === 'choice' ? param.choices.some((c) => c.id === needs.value) : param?.type === 'boolean' && typeof needs.value === 'boolean';
        if (!fits) ctx.addIssue({ code: 'custom', message: `needs names "${needs.param}", not a choice or switch of this template with that value`, path: ['paint', 'kinds', i, 'needs'] });
      });
      const lanes = p.lanes;
      if (lanes) {
        const param = m.params.find((q) => q.id === lanes.param);
        if (param?.type !== 'choice' || param.choices.some((c) => lanes.counts[c.id] === undefined))
          ctx.addIssue({ code: 'custom', message: `lanes names "${lanes.param}": a choice param with a count for each choice`, path: ['paint', 'lanes'] });
      }
      if (p.lead + p.tail >= Math.min(...m.levelPatterns.map((l) => l.seconds)))
        ctx.addIssue({ code: 'custom', message: 'paint.lead and paint.tail leave no spot in the shortest level', path: ['paint', 'lead'] });
    }
    if (m.rules) {
      uniqueIds(m.rules.triggers.map((id) => ({ id })), 'rules.triggers', ctx);
      uniqueIds(m.rules.effects.map((id) => ({ id })), 'rules.effects', ctx);
    }
    if (m.levels.min > m.levels.max) ctx.addIssue({ code: 'custom', message: 'levels.max is below levels.min', path: ['levels', 'max'] });
    m.textSlots.forEach((t, i) => {
      if (t.default !== undefined && t.default.length > t.max)
        ctx.addIssue({ code: 'custom', message: `default is longer than max (${t.max})`, path: ['textSlots', i, 'default'] });
    });
    if (m.content) {
      const c = m.content;
      const ranges: Array<[string, { min: number; max: number }]> = c.kind === 'quiz' ? [['questions', c.questions], ['answers', c.answers]] : [['scenes', c.scenes], ['choices', c.choices], ['endings', c.endings]];
      for (const [key, r] of ranges) if (r.min > r.max) ctx.addIssue({ code: 'custom', message: `content.${key}.max is below its min`, path: ['content', key, 'max'] });
      const timer = m.params.find((p) => p.id === c.timer);
      if (timer?.type !== 'number') ctx.addIssue({ code: 'custom', message: `content.timer names "${c.timer}", not a number param`, path: ['content', 'timer'] });
      if (c.kind === 'story') {
        const images = new Set(m.assetSlots.filter((slot) => slot.kind === 'image').map((slot) => slot.id));
        const listed = new Set<string>();
        (['places', 'characters'] as const).forEach((key) => {
          c[key].forEach((id, i) => {
            if (!images.has(id)) ctx.addIssue({ code: 'custom', message: `"${id}" is not an image slot`, path: ['content', key, i] });
            if (listed.has(id)) ctx.addIssue({ code: 'custom', message: `"${id}" is listed twice`, path: ['content', key, i] });
            listed.add(id);
          });
        });
      }
    }
    if (m.parts) {
      uniqueIds(m.parts, 'parts', ctx);
      m.parts.forEach((part, i) => {
        if (m.assetSlots.some((slot) => slot.id === part.id)) ctx.addIssue({ code: 'custom', message: `"${part.id}" is already an asset slot`, path: ['parts', i, 'id'] });
        const param = m.params.find((q) => q.id === part.param);
        if (param?.type !== 'choice') ctx.addIssue({ code: 'custom', message: `"${part.param}" is not a choice param of this template`, path: ['parts', i, 'param'] });
      });
    }
    m.params.forEach((p, i) => {
      if (p.type === 'number') {
        if (!(p.min < p.max)) ctx.addIssue({ code: 'custom', message: 'min must be below max', path: ['params', i, 'min'] });
        else if (p.default < p.min || p.default > p.max)
          ctx.addIssue({ code: 'custom', message: `default must be between ${p.min} and ${p.max}`, path: ['params', i, 'default'] });
        else if (!onStep(p.default, p.min, p.step))
          ctx.addIssue({ code: 'custom', message: `default is not on the ${p.step} step grid`, path: ['params', i, 'default'] });
        // v1.2 step 5: the feel words, each inside the range and on its grid, in ascending order, no word twice.
        if (p.feel) for (const issue of feelLabelIssues(p)) ctx.addIssue({ code: 'custom', message: issue.message, path: ['params', i, 'feel', ...issue.at] });
      } else if (p.type === 'choice') {
        uniqueIds(p.choices, `params[${i}].choices`, ctx);
        if (!p.choices.some((c) => c.id === p.default))
          ctx.addIssue({ code: 'custom', message: 'default is not one of the choices', path: ['params', i, 'default'] });
      }
    });
  });
export type TemplateManifest = z.infer<typeof TemplateManifestSchema>;
