/**
 * The shapes the AI answers in (zod). Structured outputs use them directly (behaviour, rules,
 * clarify); the game plan and the review are asked for as plain JSON described by the same schema
 * (the full schema compiles to a grammar the API refuses as too large), and the plan builder
 * (game-plan.ts) validates and repairs those.
 */
import { z } from 'zod';

export const Setting = z.object({
  key: z.string(), label: z.string(), value: z.union([z.number(), z.string(), z.boolean()]),
  min: z.number().nullable(), max: z.number().nullable(), step: z.number().nullable(), unit: z.string().nullable(),
});

export const BehaviourOut = z.object({
  name: z.string().describe('Short behaviour name, 2-4 words, as the creator would say it'),
  steps: z.array(z.string()).describe('What the script does, as 3-6 plain sentences a non-programmer understands'),
  settings: z.array(Setting).describe('The numbers the script exposes through settings: {…} with a label, min, max, step and unit'),
  source: z.string().describe('The complete JavaScript: exactly one behaviour("name", {...}) call'),
  notes: z.array(z.string()).describe('Things the creator should know: assumptions, missing animations or objects, limits'),
  needsBuiltins: z.array(z.string()).describe("Built-ins the object must have for this script: 'mover' for runTo/walkTo, 'animator' for play, 'projectile', 'court'"),
  understood: z.boolean().describe('false if the sentence could not be turned into a behaviour'),
});

// Structured outputs only allow declared fields, so an open params map would always come back empty.
// The model lists params as key/value pairs; toParams turns them back into the project's params object.
export const Param = z.object({ key: z.string(), value: z.union([z.string(), z.number(), z.boolean()]) });
export const Condition = z.object({ type: z.string(), params: z.array(Param).describe('Params of this type as key/value pairs, e.g. [{"key":"target","value":"Coin"}]') });
export const Action = z.object({ type: z.string(), params: z.array(Param).describe('Params of this type as key/value pairs, e.g. [{"key":"name","value":"score"},{"key":"value","value":1}]') });
export const toParams = (list: Array<{ key: string; value: unknown }> | undefined): Record<string, unknown> => Object.fromEntries((list ?? []).filter((p) => p && p.key).map((p) => [p.key, p.value]));
export const RulesOut = z.object({
  rules: z.array(z.object({ name: z.string(), group: z.string().nullable(), when: z.array(Condition), then: z.array(Action) })),
  steps: z.array(z.string()),
  notes: z.array(z.string()),
});

export const Option = z.object({ id: z.string(), label: z.string().describe('2-5 words a child understands'), detail: z.string().describe('one short line'), emoji: z.string().describe('one emoji') });
export const Question = z.object({ id: z.string(), question: z.string().describe('short, friendly, no jargon'), why: z.string().describe('one short line: why this matters'), options: z.array(Option).describe('3 or 4 options'), recommended: z.string().describe('id of the option you recommend') });
export const OutlineScene = z.object({ name: z.string(), role: z.enum(['menu', 'play', 'results', 'other']), about: z.string() });
export const Outline = z.object({
  title: z.string().describe('an original game name, 1-3 words'), pitch: z.string().describe('one sentence'), mode: z.enum(['2d', '3d']),
  howToPlay: z.array(z.string()).describe('2-4 very short lines'), scenes: z.array(OutlineScene), features: z.array(z.string()).describe('2-4 short highlights'),
});
export const ClarifyOut = z.object({
  ready: z.boolean().describe('true when the description is clear enough to build without questions'),
  understood: z.string().describe('the request restated in one friendly sentence'),
  questions: z.array(Question).describe('empty when ready; else 1-3 questions'),
  outline: Outline.nullable().describe('the game you will build, when ready; null when asking'),
});
export const DecideOut = z.object({ understood: z.string(), outline: Outline });

// Kept deliberately plain (strings instead of enums and unions): a richer schema compiles to a grammar
// the API refuses as too large. The studio's builder validates and converts every field anyway.
export const Value = z.string().describe('a value as text: 3, -1, 0.5, true, "Fish"');
export const Pair = z.object({ key: z.string(), value: Value });
export const Step = z.object({ type: z.string(), params: z.array(Pair).describe('params as {key, value} pairs, keys exactly as in the capability sheet') });
export const PlanBehaviour = z.object({ id: z.string().describe('a behaviour library preset id or a built-in kind'), settings: z.array(Pair).describe('only settings you change') });
export const Vec = z.array(z.number()).describe('[x, y, z]');
export const PlanObject = z.object({
  name: z.string().describe('unique in its scene; rules use it'),
  kind: z.string().describe('primitive | sprite | model | character | text | effect | marker | light | sound'),
  asset: z.string().describe('asset id from the sheet ("" = none)'),
  shape: z.string().describe('primitives: box | sphere | capsule | cylinder | cone | plane | torus'),
  position: Vec, size: Vec.describe('primitive: scale; sprite: [width, height, 0] (width 0 keeps the picture ratio); model: [h, h, h] height; text: [0, letter height, 0]'),
  rotation: Vec.describe('degrees, [] = none'),
  color: z.string().describe('hex like #FF7AB6, "" = default'),
  text: z.string().describe('text objects: what it says ({var} stays live); sound objects: synth preset; else ""'),
  effect: z.string().describe('effect objects: trail | burst | confetti | sparkle | smoke'),
  markerTag: z.string().describe('marker objects: their tag'),
  physics: z.string().describe('none | static | dynamic | kinematic | trigger'),
  collider: z.string().describe('auto | box | sphere | capsule'),
  bounce: z.number().describe('0..1, -1 = default'),
  gravityScale: z.number().describe('1 = normal'),
  visible: z.boolean().describe('false = a template for spawners / spawn'),
  ignoreTaps: z.boolean(),
  tags: z.array(z.string()),
  about: z.string(),
  parent: z.string().describe('name of the object it is attached to, "" = none'),
  behaviours: z.array(PlanBehaviour),
});
export const PlanRule = z.object({ name: z.string(), group: z.string(), when: z.array(Step).describe('ONE trigger first, then optional checks'), then: z.array(Step) });
export const PlanScene = z.object({
  name: z.string(), role: z.string().describe('menu | play | results | other'), about: z.string(),
  look: z.string().describe('sunny | night | neon | studio | flat'), background: z.string().describe('sky / clear colour hex'),
  post: z.string().describe('none | soft | glow | neon | cinematic | retro'), gravity: z.number(), floor: z.boolean().describe('3D: a ground plane at y 0; 2D: an invisible floor at y 0'),
  camera: z.object({ position: Vec, lookAt: Vec.describe('3D only, [] in 2D'), orthoHeight: z.number().describe('2D half height, 0 = default 6'), follow: z.string().describe('object to follow, "" = still'), followAxis: z.string().describe('x | y | both') }),
  hud: z.array(z.string()).describe('names of hud screens shown in this scene'),
  objects: z.array(PlanObject), rules: z.array(PlanRule),
});
export const PlanElement = z.object({
  type: z.string().describe('text | button | bar | image | spacer'), text: z.string(), bind: z.string().describe('bars: variable'), max: z.number(), maxVar: z.string(), image: z.string().describe('image: pack image id'),
  anchor: z.string().describe('top | center | bottom'), align: z.string().describe('left | center | right'), size: z.string().describe('small | normal | big | huge'), color: z.string(), style: z.string().describe('primary | ghost'), fireOnPress: z.boolean(),
  showWhen: z.object({ name: z.string().describe('"" = always shown'), op: z.string().describe('eq | ne | lt | lte | gt | gte'), value: Value.describe('a value, or another variable name') }),
  actions: z.array(Step).describe('buttons: rule actions'),
});
export const PlanScreen = z.object({ name: z.string(), kind: z.string().describe('hud | overlay'), pausesGame: z.boolean(), background: z.string().describe('overlays: rgba() dim colour'), elements: z.array(PlanElement) });
export const PlanScript = z.object({
  name: z.string().describe('the same name as in behaviour("Name", ...)'), scene: z.string(), attachTo: z.array(z.string()).describe('object names'), about: z.string(), source: z.string(),
  settings: z.array(z.object({ key: z.string(), label: z.string(), value: Value, min: z.number(), max: z.number(), step: z.number(), unit: z.string() })),
});
export const GamePlanOut = z.object({
  title: z.string(), pitch: z.string(), howToPlay: z.array(z.string()), mode: z.string().describe('2d | 3d'),
  ui: z.object({ theme: z.string().describe('clean | arcade | neon | candy | retro | storybook | noir | sport'), primary: z.string(), accent: z.string() }),
  music: z.string().describe('a song id from the sheet\'s Songs, "" = choose for me, "none" = no music, "keep" = leave the music of the game as it is'),
  variables: z.array(z.object({ name: z.string(), value: Value.describe('initial value: a number, true/false, or text'), saved: z.boolean() })),
  screens: z.array(PlanScreen), scenes: z.array(PlanScene), scripts: z.array(PlanScript).describe('0-2 scripts, only for a core mechanic built-ins and rules cannot do'),
  notes: z.array(z.string()),
});
/** The review step: a verdict on what the screenshots and checks show, and (when worth it) the whole improved plan. */
export const ReviewOut = z.object({
  score: z.number().describe('1-10: how good this game is on a phone right now, judged from the screenshots and the checks'),
  verdict: z.string().describe('one or two plain sentences for the creator about THIS version: what works and what is still weak (not your fixes)'),
  problems: z.array(z.string()).describe('every concrete problem in THIS version that you see or that the studio found, most important first; describe the problem, not the fix'),
  changed: z.boolean().describe('true when plan holds the improved game'),
  improvements: z.string().describe('when changed: one or two plain sentences for the creator on what the improved plan changes; else ""'),
  plan: GamePlanOut.nullable().describe('the WHOLE improved plan, or null when nothing important needs fixing'),
});
