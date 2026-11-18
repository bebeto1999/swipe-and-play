import { INPUT_KINDS } from '@sap/shared';
import { z } from 'zod';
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

const ParamBase = { id: IdSchema, label: Label };
export const NumberParamSchema = z.strictObject({
  ...ParamBase,
  type: z.literal('number'),
  min: z.number(),
  max: z.number(),
  step: z.number().positive(),
  default: z.number(),
});
export const BooleanParamSchema = z.strictObject({ ...ParamBase, type: z.literal('boolean'), default: z.boolean() });
export const ChoiceParamSchema = z.strictObject({
  ...ParamBase,
  type: z.literal('choice'),
  choices: z.array(z.strictObject({ id: IdSchema, label: Label })).min(2).max(12),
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
  })
  .superRefine((m, ctx) => {
    uniqueIds(m.inputs.map((id) => ({ id })), 'inputs', ctx);
    uniqueIds(m.assetSlots, 'assetSlots', ctx);
    uniqueIds(m.textSlots, 'textSlots', ctx);
    uniqueIds(m.params, 'params', ctx);
    uniqueIds(m.levelPatterns, 'levelPatterns', ctx);
    if (m.levels.min > m.levels.max) ctx.addIssue({ code: 'custom', message: 'levels.max is below levels.min', path: ['levels', 'max'] });
    m.textSlots.forEach((t, i) => {
      if (t.default !== undefined && t.default.length > t.max)
        ctx.addIssue({ code: 'custom', message: `default is longer than max (${t.max})`, path: ['textSlots', i, 'default'] });
    });
    m.params.forEach((p, i) => {
      if (p.type === 'number') {
        if (!(p.min < p.max)) ctx.addIssue({ code: 'custom', message: 'min must be below max', path: ['params', i, 'min'] });
        else if (p.default < p.min || p.default > p.max)
          ctx.addIssue({ code: 'custom', message: `default must be between ${p.min} and ${p.max}`, path: ['params', i, 'default'] });
        else if (!onStep(p.default, p.min, p.step))
          ctx.addIssue({ code: 'custom', message: `default is not on the ${p.step} step grid`, path: ['params', i, 'default'] });
      } else if (p.type === 'choice') {
        uniqueIds(p.choices, `params[${i}].choices`, ctx);
        if (!p.choices.some((c) => c.id === p.default))
          ctx.addIssue({ code: 'custom', message: 'default is not one of the choices', path: ['params', i, 'default'] });
      }
    });
  });
export type TemplateManifest = z.infer<typeof TemplateManifestSchema>;
