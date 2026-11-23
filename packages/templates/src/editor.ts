import { GAME_MOODS_MAX, MOODS, PHOTOS_PER_GAME_MAX, drawingProblem, isPhotoPath, isScreenedPhotoPath, type MoodId } from '@sap/shared';
import { RULE_COOLDOWN, RULE_EFFECT_VALUES, RULE_EFFECT_LABELS, RULE_TRIGGER_LABELS, RULE_TRIGGER_RANGES, type RuleSpec } from './cards';
import { starterContent, type ContentKind, type ContentSpec } from './content';
import { PAINT_KIND_INFO, type PaintSpec } from './paint';
import { plainContentIssue } from './contentEdit';
import { validateGame, type Game, type GameLevel, type ParamValue } from './game';
import type { InputKind, Param, TemplateManifest } from './manifest';
import { LIBRARY_EXTENSIONS, libraryUrl, slotEntries, type Library, type LibraryKind } from './library';
import { fail, type Issue, type Validation } from './validation';
import { isVariantParam } from './variant';
import { checkLength, expectedRunSeconds, lengthFor, MEDIUM_MAX_SECONDS } from './vocabulary';

/**
 * The game editor's model (step 35, `engmakr`): everything the creator's form needs, generated from a
 * template manifest and nothing else, so a new template, a new param type or a new kind of slot reaches
 * the editor, the AI draft agent (step 38) and the test harness from the manifest without rework.
 *
 * - `editorForm(manifest)`: the form as sections of fields (name and moods, pictures, sounds, words,
 *   rules, levels). Each manifest list becomes one kind of field; `PARAM_CONTROLS` maps every param type
 *   the schema allows to a control (a slider for numbers, a switch for booleans, chips for choices).
 *   That map is THE plug-in point for richer controls: a new param type in `ParamSchema` does not compile
 *   until it has a control here, and the web editor renders controls by this name.
 * - The creator rules (`creatorGameIssues`, `validateCreatorGame`): what every game made in the editor
 *   obeys beyond `validateGame` (an engine game, no creator-supplied clip, no handle mode, every asset a
 *   library path for its own slot, at most `CREATOR_GAME_MAX_BYTES`). The web editor, the game frame's
 *   inline route and the server's `submit_game` check the same rules (the SQL mirrors `templateShape`).
 * - Editing helpers that keep a draft valid by construction: `snapParam` (a slider's value on the
 *   manifest's grid, within min and max), the level list's rules (`levelRules`, `addLevel`,
 *   `removeLevel`, `moveLevel`: never fewer than `levels.min`, never more than `levels.max`), the title
 *   that the start card's `title` text follows (`withTitle`), the length the levels' pacing gives
 *   (`withDerivedLength`) and a valid starting draft (`starterGame`).
 * - Plain words for every issue, keyed by the field they belong to (`fieldIssues`).
 *
 * No free-form logic: a game is a template plus values (the board's engine decision, templates only in
 * version 1). Per-level settings (a level's speed) and new templates plug in here later.
 */

/** A creator game's JSON is at most this big (the server's `games.definition` cap). */
export const CREATOR_GAME_MAX_BYTES = 64 * 1024;
/** The asset rule, in the words the issues use. */
export const CREATOR_ASSET_RULE = 'a picture or sound of the built-in library for this slot (/library/<template>/<slot>/<look>.svg or .wav)';

/** The control each param type gets. The plug-in point for richer controls (see the module comment). */
export type ParamControl = 'slider' | 'switch' | 'choice';
export const PARAM_CONTROLS: { readonly [T in Param['type']]: ParamControl } = { number: 'slider', boolean: 'switch', choice: 'choice' };

/**
 * v1.2 step 2: the control each kind of content gets (`content.ts`): a quiz's questions as a list of
 * question cards (answers, the right one marked), a story's scenes as a list of scene cards with their
 * choices and a map of the graph. Like `PARAM_CONTROLS`, the plug-in point: a new content kind does not
 * compile until it has a control here, and the web editor renders the control by this name.
 */
export type ContentControl = 'question-list' | 'scene-list';
export const CONTENT_CONTROLS: { readonly [K in ContentKind]: ContentControl } = { quiz: 'question-list', story: 'scene-list' };

type NumberParam = Extract<Param, { type: 'number' }>;

export interface LevelPatternChoice {
  id: string;
  label: string;
  seconds: number;
}

export type EditorField =
  | { kind: 'title'; path: 'title'; label: string; max: number }
  | { kind: 'moods'; path: 'tags'; label: string; max: number; options: readonly MoodId[] }
  | { kind: 'asset'; path: string; id: string; label: string; asset: LibraryKind; required: boolean; size?: { w: number; h: number } }
  | { kind: 'text'; path: string; id: string; label: string; max: number; required: boolean; fallback?: string }
  | { kind: 'param'; path: string; id: string; label: string; control: ParamControl; param: Param }
  | { kind: 'levels'; path: 'levels'; label: string; min: number; max: number; patterns: readonly LevelPatternChoice[] }
  | { kind: 'content'; path: 'content'; label: string; control: ContentControl; spec: ContentSpec }
  /** v1.2 step 4: the level painter (`paint.ts`), behind the editor's "Advanced: paint the level" entry. */
  | { kind: 'paint'; path: 'paint'; label: string; spec: PaintSpec }
  /** v1.2 step 4: the rule cards (`cards.ts`), behind the same entry. */
  | { kind: 'rules'; path: 'rules'; label: string; spec: RuleSpec };

export type EditorFieldKind = EditorField['kind'];

/**
 * v1.2 step 2 added `content` (a text template's questions or scenes), right after the name: it is what such a game is about.
 * v1.2 step 3 added `play` ("How it plays"): the template's variant params (`manifest.variants`), before the pictures,
 * because they change what the player's thumb does; the other params stay in `rules`.
 */
export const EDITOR_SECTIONS = ['about', 'content', 'play', 'pictures', 'sounds', 'words', 'rules', 'levels'] as const;
export type EditorSectionId = (typeof EDITOR_SECTIONS)[number];
export const EDITOR_SECTION_TITLES: Readonly<Record<EditorSectionId, string>> = {
  about: 'Name and moods',
  content: 'Content',
  play: 'How it plays',
  pictures: 'Pictures',
  sounds: 'Sounds',
  words: 'Words',
  rules: 'Rules',
  levels: 'Levels',
};

export interface EditorSection {
  id: EditorSectionId;
  title: string;
  fields: EditorField[];
}

export interface EditorForm {
  template: string;
  /** The template's name and one line on what it makes. */
  name: string;
  description: string;
  /** What players do (the input rule lives in the manifest: nothing vertical can be offered). */
  inputs: readonly InputKind[];
  /** In order; a section with no field is left out. */
  sections: EditorSection[];
}

/** The longest game title (`GameSchema.title`). */
export const TITLE_MAX = 60;

/** The editor's form for a template, generated from its manifest alone. */
export function editorForm(manifest: TemplateManifest): EditorForm {
  const fields: Record<EditorSectionId, EditorField[]> = { about: [], content: [], play: [], pictures: [], sounds: [], words: [], rules: [], levels: [] };
  fields.about.push({ kind: 'title', path: 'title', label: 'Name of your game', max: TITLE_MAX });
  fields.about.push({ kind: 'moods', path: 'tags', label: `Moods (up to ${GAME_MOODS_MAX})`, max: GAME_MOODS_MAX, options: MOODS });
  for (const slot of manifest.assetSlots) {
    const field: EditorField = { kind: 'asset', path: `assets.${slot.id}`, id: slot.id, label: slot.label, asset: slot.kind, required: slot.optional !== true, ...(slot.size ? { size: slot.size } : {}) };
    (slot.kind === 'image' ? fields.pictures : fields.sounds).push(field);
  }
  for (const slot of manifest.textSlots) {
    fields.words.push({ kind: 'text', path: `texts.${slot.id}`, id: slot.id, label: slot.label, max: slot.max, required: slot.default === undefined, ...(slot.default !== undefined ? { fallback: slot.default } : {}) });
  }
  // v1.2 step 3: the variants in the manifest's `variants` order under "How it plays", the rest under "Rules".
  for (const id of manifest.variants ?? []) {
    const param = manifest.params.find((p) => p.id === id);
    if (param) fields.play.push({ kind: 'param', path: `params.${param.id}`, id: param.id, label: param.label, control: PARAM_CONTROLS[param.type], param });
  }
  for (const param of manifest.params) {
    if (isVariantParam(manifest, param.id)) continue;
    fields.rules.push({ kind: 'param', path: `params.${param.id}`, id: param.id, label: param.label, control: PARAM_CONTROLS[param.type], param });
  }
  // v1.2 step 2: a text template's content is its own section; its one placeholder level is not edited.
  if (manifest.content) {
    const spec = manifest.content;
    fields.content.push({ kind: 'content', path: 'content', label: spec.kind === 'quiz' ? 'Questions, asked in this order' : 'Scenes, the first one starts the story', control: CONTENT_CONTROLS[spec.kind], spec });
  } else fields.levels.push({
    kind: 'levels',
    path: 'levels',
    label: 'Levels, played in this order',
    min: manifest.levels.min,
    max: manifest.levels.max,
    patterns: manifest.levelPatterns.map((p) => ({ id: p.id, label: p.label, seconds: p.seconds })),
  });
  // v1.2 step 4: the advanced tools, after the level list (the web editor keeps them behind one entry).
  if (manifest.paint && !manifest.content) fields.levels.push({ kind: 'paint', path: 'paint', label: 'Paint the level', spec: manifest.paint });
  if (manifest.rules && !manifest.content) fields.levels.push({ kind: 'rules', path: 'rules', label: 'Rule cards', spec: manifest.rules });
  return {
    template: manifest.id,
    name: manifest.name,
    description: manifest.description,
    inputs: manifest.inputs,
    sections: EDITOR_SECTIONS.filter((id) => fields[id].length > 0).map((id) => ({ id, title: id === 'content' && manifest.content ? manifest.content.label : EDITOR_SECTION_TITLES[id], fields: fields[id] })),
  };
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** A number param's value as a slider can hold it: within min and max, on the manifest's step grid. */
export function snapParam(param: NumberParam, value: number): number {
  if (!Number.isFinite(value)) return param.default;
  const clamped = Math.min(param.max, Math.max(param.min, value));
  const steps = Math.round((clamped - param.min) / param.step);
  return Math.min(param.max, Math.max(param.min, round6(param.min + steps * param.step)));
}

/** How many steps a number param's slider has (its positions are one more). */
export const sliderSteps = (param: NumberParam): number => Math.round((param.max - param.min) / param.step);

/**
 * v1.2 step 3: the calm line under a param's control: the chosen choice's own hint, else the param's; null when
 * the manifest gives neither.
 */
export function paramHint(param: Param, value: ParamValue): string | null {
  if (param.type === 'choice') return param.choices.find((c) => c.id === value)?.hint ?? param.hint ?? null;
  return param.hint ?? null;
}

/** A param's value in a game (its default when the game leaves it out). */
export function paramValue(param: Param, game: Pick<Game, 'params'>): ParamValue {
  return game.params[param.id] ?? param.default;
}

export interface LevelRules {
  min: number;
  max: number;
  count: number;
  canAdd: boolean;
  canRemove: boolean;
}

/** What the level list may do next, within the manifest's `levels` bounds. */
export function levelRules(manifest: Pick<TemplateManifest, 'levels'>, levels: readonly GameLevel[]): LevelRules {
  const { min, max } = manifest.levels;
  return { min, max, count: levels.length, canAdd: levels.length < max, canRemove: levels.length > min };
}

/** The list with a level on `pattern` added at the end; null at the maximum or for a pattern the template lacks. */
export function addLevel(manifest: Pick<TemplateManifest, 'levels' | 'levelPatterns'>, levels: readonly GameLevel[], pattern: string, seed?: number): GameLevel[] | null {
  if (!levelRules(manifest, levels).canAdd || !manifest.levelPatterns.some((p) => p.id === pattern)) return null;
  const level: GameLevel = seed === undefined ? { pattern } : { pattern, seed: Math.max(0, Math.floor(seed)) };
  return [...levels, level];
}

/** The list without level `index`; null at the minimum or out of range. */
export function removeLevel(manifest: Pick<TemplateManifest, 'levels'>, levels: readonly GameLevel[], index: number): GameLevel[] | null {
  if (!levelRules(manifest, levels).canRemove || index < 0 || index >= levels.length) return null;
  return levels.filter((_, i) => i !== index);
}

/** The list with level `from` moved to `to` (each level keeps its pattern and seed); null out of range or in place. */
export function moveLevel(levels: readonly GameLevel[], from: number, to: number): GameLevel[] | null {
  if (from === to || from < 0 || to < 0 || from >= levels.length || to >= levels.length) return null;
  const next = [...levels];
  const [moved] = next.splice(from, 1);
  if (!moved) return null;
  next.splice(to, 0, moved);
  return next;
}

/** The text slot that shows the game's name on its start card: it follows the title until the creator writes it. */
export const TITLE_TEXT_SLOT = 'title';

/** The game named `title`; the start card's `title` text follows when it showed the old name (or nothing). */
export function withTitle(manifest: Pick<TemplateManifest, 'textSlots'>, game: Game, title: string): Game {
  const slot = manifest.textSlots.find((t) => t.id === TITLE_TEXT_SLOT);
  if (!slot) return { ...game, title };
  const shown = game.texts[TITLE_TEXT_SLOT];
  const followed = shown === undefined || shown === game.title.slice(0, slot.max);
  return followed ? { ...game, title, texts: { ...game.texts, [TITLE_TEXT_SLOT]: title.slice(0, slot.max) } } : { ...game, title };
}

/** The game with the length its levels run (`short` up to 60 s, else `medium`): the creator never picks it. v1.2 step 2: a text template's content paces it. */
export function withDerivedLength(manifest: Pick<TemplateManifest, 'levelPatterns'> & Partial<Pick<TemplateManifest, 'content' | 'params'>>, game: Game): Game {
  const length = lengthFor(expectedRunSeconds(manifest, game.levels, game)) ?? 'medium';
  return game.length === length ? game : { ...game, length };
}

/** The looks a starter draft takes when the library is not at hand (every slot of every template has them). */
export const STARTER_LOOKS: Readonly<Record<LibraryKind, string>> = { image: 'neon', sound: 'chip' };

export interface StarterOptions {
  /** The draft's id (`IdSchema`: lower-case letters, digits and dashes, starting with a letter). */
  id: string;
  /** The name on the card: an account's first name, or "a guest". */
  creator: string;
  title?: string;
  /** The library manifest: each slot takes its first look. Without it, `STARTER_LOOKS`. */
  library?: Library | null;
  /** The first level's seed. */
  seed?: number;
}

/** A valid first draft of `manifest`: every slot filled from the library, the defaults, one level. */
export function starterGame(manifest: TemplateManifest, options: StarterOptions): Game {
  const assets: Record<string, string> = {};
  for (const slot of manifest.assetSlots) {
    const first = options.library ? slotEntries(options.library, manifest.id, slot.id)[0] : undefined;
    assets[slot.id] = first?.url ?? libraryUrl(manifest.id, slot.id, STARTER_LOOKS[slot.kind], slot.kind);
  }
  const title = (options.title ?? `My ${manifest.name.toLowerCase()} game`).slice(0, TITLE_MAX);
  const texts: Record<string, string> = {};
  for (const slot of manifest.textSlots) if (slot.default === undefined) texts[slot.id] = slot.id === TITLE_TEXT_SLOT ? title.slice(0, slot.max) : slot.label.slice(0, slot.max);
  const params: Record<string, ParamValue> = {};
  for (const param of manifest.params) params[param.id] = param.default;
  const first = manifest.levelPatterns[0];
  const levels: GameLevel[] = Array.from({ length: Math.max(1, manifest.levels.min) }, (_, i) => ({ pattern: first?.id ?? 'level', seed: (options.seed ?? 1) + i }));
  const game: Game = {
    id: options.id,
    template: manifest.id,
    version: manifest.version,
    title,
    creator: options.creator,
    source: 'engine',
    tags: [],
    length: 'short',
    assets,
    params,
    texts,
    levels,
    // v1.2 step 2: a text template starts with placeholder questions or a three-scene story.
    ...(manifest.content ? { content: starterContent(manifest.content) } : {}),
  };
  return withDerivedLength(manifest, game);
}

const LIBRARY_PATH = /^\/library\/([a-z][a-z0-9-]*)\/([a-z][a-z0-9-]*)\/([a-z][a-z0-9-]*)\.([a-z0-9]+)$/;

/** The parts of a library path (`/library/runner/coin/neon.svg`), or null for anything else. */
export function libraryPathParts(path: string): { template: string; slot: string; look: string; ext: string } | null {
  const match = LIBRARY_PATH.exec(path);
  if (!match) return null;
  const [, template = '', slot = '', look = '', ext = ''] = match;
  return { template, slot, look, ext };
}

/** A game's JSON size in bytes (UTF-8). */
export const gameBytes = (input: unknown): number => new TextEncoder().encode(JSON.stringify(input) ?? '').length;

/**
 * Step 36: what the creator rules let in beyond the library. `photos`: a picture slot may hold the
 * creator's own picture by its LOCAL path (`photo:<id>`, `@sap/shared` photo.ts), which only this device
 * can resolve: the editor passes it for a creator allowed to use pictures (a signed-in account of 16 and
 * over), the game frame's inline route for a game whose pictures came with it. Never a sound slot. Step 37:
 * `photos` also lets a picture slot hold a CHECKED picture by its bucket key (`photos/<user>/<sha256>.<ext>`,
 * `@sap/shared` `isScreenedPhotoPath`); the server's `submit_game` takes such a key only from its owner
 * and only with an approved screening (`photo_checks`), never a `photo:` path.
 */
export interface CreatorRuleOptions {
  photos?: boolean;
  /**
   * v1.2 step 6 (`crdraw0`): own pictures that are DRAWINGS, the PNG bytes of each by the path the game names it
   * with (`photo:<id>` on the device, its `photos/...` key once checked). Without `photos` (a creator of 13 to 15,
   * or the server for anyone under 16) a picture slot may hold an own picture only when its bytes are here and are a
   * drawing (`@sap/shared` `drawingProblem`: the tool's PNG, at most 64 by 64, every pixel a library palette
   * colour or transparent); with `photos` a path given here must be a drawing too (a photo dressed as one is refused).
   */
  drawings?: Readonly<Record<string, Uint8Array>>;
}

/** Step 36: the photo rule, in the words the issues use (step 37: checked pictures too). */
export const CREATOR_PHOTO_RULE = 'your own picture (photo:<id> on this device, or photos/<user>/<sha256> once checked) is for a creator who may use pictures, in a picture slot';
/** v1.2 step 6: the drawing rule, in the words the issues use. */
export const CREATOR_DRAWING_RULE = 'a drawing: the drawing tool’s PNG, at most 64 by 64 pixels, every pixel a library palette colour or transparent';

/**
 * What a creator game obeys beyond `validateGame`: an engine game; no `preview` (a clip is recorded from
 * real play, never supplied: docs/supabase.md); no `handleMode` (no template offers vertical input, so a
 * creator game never needs it); every asset a library path of its own template, slot and kind (drafts and
 * submissions store paths, never R2 URLs: the media manifest resolves them at play time), or, with
 * `options.photos` (step 36), a picture slot holding the creator's own picture by its `photo:` path.
 */
export function creatorGameIssues(manifest: TemplateManifest, game: Game, options: CreatorRuleOptions = {}): Issue[] {
  const issues: Issue[] = [];
  if (game.source !== 'engine') issues.push({ path: 'source', message: 'a game made in the editor is an engine game' });
  if (game.preview !== undefined) issues.push({ path: 'preview', message: 'a creator never supplies a clip: the preview is recorded from real play' });
  if (game.handleMode !== undefined) issues.push({ path: 'handleMode', message: 'an engine game never needs vertical input' });
  let photos = 0;
  for (const slot of manifest.assetSlots) {
    const path = game.assets[slot.id];
    if (path === undefined) continue;
    if (isPhotoPath(path) || isScreenedPhotoPath(path)) {
      photos += 1;
      // v1.2 step 6: a drawing's bytes, when given, decide (a photo dressed as a drawing is refused even with `photos`).
      const drawing = options.drawings && Object.hasOwn(options.drawings, path) ? options.drawings[path] : undefined;
      const problem = drawing ? drawingProblem(drawing) : null;
      if (slot.kind !== 'image' || (!options.photos && !drawing)) issues.push({ path: `assets.${slot.id}`, message: `is not ${CREATOR_ASSET_RULE} (${CREATOR_PHOTO_RULE})` });
      else if (problem) issues.push({ path: `assets.${slot.id}`, message: `is not ${CREATOR_DRAWING_RULE} (${problem})` });
      continue;
    }
    const parts = libraryPathParts(path);
    if (!parts || parts.template !== game.template || parts.slot !== slot.id || parts.ext !== LIBRARY_EXTENSIONS[slot.kind]) {
      issues.push({ path: `assets.${slot.id}`, message: `is not ${CREATOR_ASSET_RULE}` });
    }
  }
  if (photos > PHOTOS_PER_GAME_MAX) issues.push({ path: 'assets', message: `at most ${PHOTOS_PER_GAME_MAX} of your own pictures` });
  return issues;
}

/**
 * `validateGame`, the size cap and the creator rules: what the editor, the game frame and the server
 * accept. Step 36: `options.photos` lets a picture slot hold a `photo:` path (`CreatorRuleOptions`).
 */
export function validateCreatorGame(manifest: TemplateManifest, input: unknown, options: CreatorRuleOptions = {}): Validation<Game> {
  const bytes = gameBytes(input);
  if (bytes > CREATOR_GAME_MAX_BYTES) return fail([{ path: '', message: `the game is ${bytes} bytes, at most ${CREATOR_GAME_MAX_BYTES}` }]);
  const checked = validateGame(manifest, input);
  if (!checked.ok) return checked;
  const issues = creatorGameIssues(manifest, checked.value, options);
  return issues.length ? fail(issues) : checked;
}

/** The field an issue belongs to: its path up to the slot, `levels` for the levels and the length, `game` for the rest. */
export function fieldOf(path: string): string {
  if (path === 'title' || path === 'tags' || path.startsWith('tags[')) return path === 'title' ? 'title' : 'tags';
  // v1.2 step 4: a painted level's pieces belong to the painter, the cards to their list.
  if (path === 'levels.pieces' || /^levels\[\d+\]\.pieces/.test(path)) return 'paint';
  if (path === 'rules' || path.startsWith('rules[') || path.startsWith('rules.')) return 'rules';
  if (path === 'length' || path === 'levels' || path.startsWith('levels[') || path.startsWith('levels.')) return 'levels';
  if (path === 'content' || path.startsWith('content.') || path.startsWith('content[')) return 'content';
  const slot = /^(assets|texts|params)\.([a-z][a-z0-9-]*)/.exec(path);
  if (slot) return `${slot[1]}.${slot[2]}`;
  return 'game';
}

const quoted = (label: string) => `“${label}”`;

/** One issue in plain words, for the field it belongs to. `game` gives the length message its numbers. */
export function plainIssue(manifest: TemplateManifest, issue: Issue, game?: Pick<Game, 'levels'>): string {
  const field = fieldOf(issue.path);
  if (field === 'content') return plainContentIssue(manifest, issue);
  if (field === 'paint') return plainPaintIssue(manifest, issue);
  if (field === 'rules') return plainRuleIssue(manifest, issue);
  if (field === 'title') return `Give your game a name, up to ${TITLE_MAX} letters.`;
  if (field === 'tags') return `Pick up to ${GAME_MOODS_MAX} moods from the list.`;
  if (field === 'levels') {
    if (issue.path === 'length') {
      const seconds = game ? expectedRunSeconds(manifest, game.levels) : null;
      return `${seconds !== null ? `Your levels run ${seconds} s. ` : ''}A game lasts at most ${MEDIUM_MAX_SECONDS} s: remove a level.`;
    }
    if (issue.path === 'levels') return `A ${manifest.name.toLowerCase()} game has ${manifest.levels.min} to ${manifest.levels.max} levels.`;
    return 'Pick each level from the list.';
  }
  const [group, id] = field.split('.') as [string, string | undefined];
  if (group === 'assets') {
    const slot = manifest.assetSlots.find((s) => s.id === id);
    if (!slot) return 'This template has no such picture or sound.';
    const what = slot.kind === 'image' ? 'picture' : 'sound';
    // v1.2 step 6: a drawing the rules refuse (it never comes from the tool: say what to do, not why).
    if (issue.message.includes(CREATOR_DRAWING_RULE)) return `Draw ${quoted(slot.label)} again, or pick one of the library’s pictures.`;
    return /missing/.test(issue.message) ?`Pick a ${what} for ${quoted(slot.label)}.` : `Pick one of the library’s ${what}s for ${quoted(slot.label)}.`;
  }
  if (group === 'texts') {
    const slot = manifest.textSlots.find((t) => t.id === id);
    if (!slot) return 'This template has no such words.';
    return /missing/.test(issue.message) ? `Write the ${quoted(slot.label)}.` : `${quoted(slot.label)} takes up to ${slot.max} letters.`;
  }
  if (group === 'params') {
    const param = manifest.params.find((p) => p.id === id);
    if (!param) return 'This template has no such rule.';
    if (param.type === 'number') return `${quoted(param.label)} goes from ${param.min} to ${param.max}, in steps of ${param.step}.`;
    if (param.type === 'boolean') return `${quoted(param.label)} is on or off.`;
    return `Pick one of the choices for ${quoted(param.label)}.`;
  }
  return issue.path ? `${issue.path}: ${issue.message}` : issue.message;
}

/** v1.2 step 4: a painted level's issue in plain words. */
function plainPaintIssue(manifest: TemplateManifest, issue: Issue): string {
  const spec = manifest.paint;
  const level = /^levels\[(\d+)\]/.exec(issue.path);
  const where = level ? `Level ${Number(level[1]) + 1}` : 'Your levels';
  if (!spec) return `${where}: this template has no painted levels.`;
  if (issue.path === 'levels.pieces') return `A game holds at most ${spec.max} painted things: remove some.`;
  if (/\.pieces$/.test(issue.path)) return `${where} holds at most ${spec.perLevel} things: remove some.`;
  if (/\.kind$/.test(issue.path)) return `${where}: pick each thing from the painter's list (${spec.kinds.map((k) => PAINT_KIND_INFO[k.id].label).join(', ')}).`;
  if (/two things/.test(issue.message)) return `${where}: two things on one spot. Remove one.`;
  if (/\.lane$/.test(issue.path)) return `${where}: a thing is on a lane this game does not have.`;
  return `${where}: a thing sits off the timeline. Place it again.`;
}

/** v1.2 step 4: a rule card's issue in plain words. */
function plainRuleIssue(manifest: TemplateManifest, issue: Issue): string {
  const spec = manifest.rules;
  if (!spec) return 'This template takes no rule cards.';
  const card = /^rules\[(\d+)\]\.?(\w*)/.exec(issue.path);
  if (!card) return `A game holds at most ${spec.max} rule cards.`;
  const n = Number(card[1]) + 1;
  const part = card[2];
  if (part === 'when') return `Card ${n}: pick when it happens (${spec.triggers.map((t) => RULE_TRIGGER_LABELS[t].toLowerCase()).join(', ')}).`;
  if (part === 'value') return /levels/.test(issue.message) ? `Card ${n} waits for a level the game does not have: ${issue.message}.` : `Card ${n}: pick its number again (${issue.message}).`;
  if (part === 'effect') return `Card ${n}: pick what it does (${spec.effects.map((e) => RULE_EFFECT_LABELS[e].toLowerCase()).join(', ')}).`;
  if (part === 'to') return `Card ${n}: pick how (${issue.message}).`;
  if (part === 'cooldown') return `Card ${n}: it repeats every ${RULE_COOLDOWN.min} to ${RULE_COOLDOWN.max} s, or once.`;
  return `Card ${n} is not whole: remove it and make it again.`;
}

/** Every issue in plain words, grouped by the field it belongs to (each message once). */
export function fieldIssues(manifest: TemplateManifest, issues: readonly Issue[], game?: Pick<Game, 'levels'>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of issues) {
    // v1.2 step 2: a text template has no levels field; its pacing is its content's.
    const raw = fieldOf(issue.path);
    const field = raw === 'levels' && manifest.content ? 'content' : raw;
    const message = field === 'content' && raw === 'levels' ? `${manifest.content?.label ?? 'It'} run too long: at most ${MEDIUM_MAX_SECONDS} s.` : plainIssue(manifest, issue, game);
    const list = (out[field] ??= []);
    if (!list.includes(message)) list.push(message);
  }
  return out;
}

/** The length check of a draft, for the line under the levels (the levels' pacing against the length they give). */
export function draftLength(manifest: Pick<TemplateManifest, 'levelPatterns'> & Partial<Pick<TemplateManifest, 'content' | 'params'>>, game: Pick<Game, 'levels' | 'length'> & Partial<Pick<Game, 'content' | 'params'>>) {
  return checkLength(manifest, game);
}

/**
 * A template's shape as the server checks a submitted game (step 35's `private.template_shape` in SQL
 * mirrors this, and a unit test keeps the two equal): the category, the version's major, every slot
 * (and the required ones), text (its max, and the required ones), param (its bounds) and level pattern
 * (its seconds at speed 1) the template has, and the level bounds.
 */
export interface TemplateShape {
  category: string;
  major: string;
  assets: Record<string, LibraryKind>;
  requiredAssets: string[];
  texts: Record<string, number>;
  requiredTexts: string[];
  params: Record<string, { type: 'number'; min: number; max: number; step: number } | { type: 'boolean' } | { type: 'choice'; choices: string[] }>;
  patterns: Record<string, number>;
  levels: { min: number; max: number };
  /** v1.2 step 2: a text template's content limits (`private.creator_game_issue` checks the content by them); absent for the others. */
  content?: ShapeContent;
  /**
   * v1.2 step 3: the template's variant params in order, each with its default: `private.game_variant` makes a
   * game's variant word from them (`variantOf`), the generated `public.games.variant`; absent without variants.
   */
  variants?: Array<{ id: string; default: string | boolean }>;
  /**
   * v1.2 step 4: what a painted level may hold (`paint.ts`): the kinds, the grid, the first spot and how far
   * before a level's end the last one is, the limits, whether a piece takes a lane; absent without a painter.
   */
  paint?: { kinds: string[]; step: number; lead: number; tail: number; perLevel: number; max: number; lanes: boolean };
  /** v1.2 step 4: the rule cards the template takes (`cards.ts`): triggers with their ranges, effects with their values, the most a game holds, the cooldown's range. */
  rules?: { max: number; triggers: Record<string, { min: number; max: number; step: number }>; effects: Record<string, string[]>; cooldown: { min: number; max: number; step: number } };
}

/** A content spec as the server reads it, with the timer param's default (a game may leave the param out). */
export type ShapeContent = ContentSpec & { timerDefault: number };

export function templateShape(manifest: TemplateManifest): TemplateShape {
  const params: TemplateShape['params'] = {};
  for (const p of manifest.params) {
    params[p.id] = p.type === 'number' ? { type: 'number', min: p.min, max: p.max, step: p.step } : p.type === 'boolean' ? { type: 'boolean' } : { type: 'choice', choices: p.choices.map((c) => c.id) };
  }
  return {
    category: manifest.category,
    major: manifest.version.split('.')[0] ?? '0',
    assets: Object.fromEntries(manifest.assetSlots.map((s) => [s.id, s.kind])),
    requiredAssets: manifest.assetSlots.filter((s) => s.optional !== true).map((s) => s.id),
    texts: Object.fromEntries(manifest.textSlots.map((t) => [t.id, t.max])),
    requiredTexts: manifest.textSlots.filter((t) => t.default === undefined).map((t) => t.id),
    params,
    patterns: Object.fromEntries(manifest.levelPatterns.map((p) => [p.id, p.seconds])),
    levels: { ...manifest.levels },
    ...(manifest.content ? { content: shapeContent(manifest) } : {}),
    ...(manifest.variants?.length ? { variants: shapeVariants(manifest) } : {}),
    ...(manifest.paint ? { paint: shapePaint(manifest.paint) } : {}),
    ...(manifest.rules ? { rules: shapeRules(manifest.rules) } : {}),
  };
}

function shapePaint(spec: PaintSpec): NonNullable<TemplateShape['paint']> {
  return { kinds: spec.kinds.map((k) => k.id), step: spec.step, lead: spec.lead, tail: spec.tail, perLevel: spec.perLevel, max: spec.max, lanes: spec.lanes !== undefined };
}

function shapeRules(spec: RuleSpec): NonNullable<TemplateShape['rules']> {
  return {
    max: spec.max,
    triggers: Object.fromEntries(spec.triggers.map((t) => [t, { ...RULE_TRIGGER_RANGES[t] }])),
    effects: Object.fromEntries(spec.effects.map((e) => [e, [...RULE_EFFECT_VALUES[e]]])),
    cooldown: { ...RULE_COOLDOWN },
  };
}

function shapeVariants(manifest: TemplateManifest): Array<{ id: string; default: string | boolean }> {
  return (manifest.variants ?? []).flatMap((id) => {
    const param = manifest.params.find((p) => p.id === id);
    return param && param.type !== 'number' ? [{ id, default: param.default }] : [];
  });
}

function shapeContent(manifest: TemplateManifest): ShapeContent | undefined {
  const spec = manifest.content;
  if (!spec) return undefined;
  const timer = manifest.params.find((p) => p.id === spec.timer);
  return { ...spec, timerDefault: timer?.type === 'number' ? timer.default : 0 };
}
