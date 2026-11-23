import { DRAWING_PALETTE, GAME_MOODS_MAX, MOODS, blankDrawing, encodeDrawing, hexRgb, pngOf } from '@sap/shared';
import { describe, expect, it } from 'vitest';
import {
  CONTENT_CONTROLS,
  CREATOR_DRAWING_RULE,
  CREATOR_GAME_MAX_BYTES,
  EDITOR_SECTIONS,
  PARAM_CONTROLS,
  addLevel,
  creatorGameIssues,
  editorForm,
  fieldIssues,
  fieldOf,
  levelRules,
  libraryPathParts,
  moveLevel,
  plainIssue,
  removeLevel,
  sliderSteps,
  snapParam,
  starterGame,
  templateShape,
  validateCreatorGame,
  withDerivedLength,
  withTitle,
  type EditorField,
} from './editor';
import { validateGame, type Game } from './game';
import type { TemplateManifest } from './manifest';
import { MANIFESTS, flick, runner, tapTiming } from './manifests/index';
import { describeIssues } from './validation';

const starter = (m: TemplateManifest, extra: Partial<Game> = {}): Game => ({ ...starterGame(m, { id: `draft-${m.id}`, creator: 'a guest' }), ...extra });
const issuesOf = (m: TemplateManifest, game: unknown, options?: Parameters<typeof validateCreatorGame>[2]) => {
  const v = validateCreatorGame(m, game, options);
  return v.ok ? [] : v.issues;
};
const fieldsOf = (m: TemplateManifest): EditorField[] => editorForm(m).sections.flatMap((s) => s.fields);
const numberParam = (m: TemplateManifest, id: string) => {
  const p = m.params.find((q) => q.id === id);
  if (p?.type !== 'number') throw new Error(`${id} is not a number param`);
  return p;
};

describe('editorForm: the form is generated from each manifest alone', () => {
  it.each(MANIFESTS.map((m) => [m.id, m] as const))('%s: one field per slot, text, param, plus the name, moods and levels, in the manifest order', (_, m) => {
    const form = editorForm(m);
    expect(form.template).toBe(m.id);
    expect(form.inputs).toEqual(m.inputs);
    expect(form.sections.map((s) => s.id)).toEqual(EDITOR_SECTIONS.filter((id) => form.sections.some((s) => s.id === id)));
    const fields = fieldsOf(m);
    expect(fields.filter((f) => f.kind === 'asset').map((f) => f.path)).toEqual(m.assetSlots.map((s) => `assets.${s.id}`));
    expect(fields.filter((f) => f.kind === 'text').map((f) => f.path)).toEqual(m.textSlots.map((t) => `texts.${t.id}`));
    // v1.2 step 3: the variants first ("How it plays", in the manifest's `variants` order), then the other params ("Rules").
    const variants = m.variants ?? [];
    expect(fields.filter((f) => f.kind === 'param').map((f) => f.path)).toEqual([...variants, ...m.params.map((p) => p.id).filter((id) => !variants.includes(id))].map((id) => `params.${id}`));
    expect((form.sections.find((s) => s.id === 'play')?.fields ?? []).map((f) => f.path)).toEqual(variants.map((id) => `params.${id}`));
    expect(fields.filter((f) => f.kind === 'title')).toHaveLength(1);
    expect(fields.filter((f) => f.kind === 'moods')).toHaveLength(1);
    const levels = fields.find((f) => f.kind === 'levels');
    // v1.2 step 2: a text template edits its content instead of its one placeholder level.
    if (m.content) {
      expect(levels).toBeUndefined();
      expect(fields.filter((f) => f.kind === 'content')).toEqual([expect.objectContaining({ path: 'content', control: CONTENT_CONTROLS[m.content.kind], spec: m.content })]);
      expect(form.sections[1]).toMatchObject({ id: 'content', title: m.content.label });
    } else {
      expect(fields.some((f) => f.kind === 'content')).toBe(false);
      expect(levels).toMatchObject({ min: m.levels.min, max: m.levels.max, patterns: m.levelPatterns.map((p) => ({ id: p.id, label: p.label, seconds: p.seconds })) });
    }
    // Pictures and sounds are separate sections; optional slots are not required; text slots with a default are optional.
    const pictures = form.sections.find((s) => s.id === 'pictures')?.fields ?? [];
    const sounds = form.sections.find((s) => s.id === 'sounds')?.fields ?? [];
    expect(pictures.every((f) => f.kind === 'asset' && f.asset === 'image')).toBe(true);
    expect(sounds.every((f) => f.kind === 'asset' && f.asset === 'sound')).toBe(true);
    for (const slot of m.assetSlots) expect(fields.find((f) => f.path === `assets.${slot.id}`)).toMatchObject({ required: slot.optional !== true });
    for (const slot of m.textSlots) expect(fields.find((f) => f.path === `texts.${slot.id}`)).toMatchObject({ max: slot.max, required: slot.default === undefined });
  });

  it('gives every param type a control (the plug-in point): a slider for numbers, a switch for booleans, chips for choices', () => {
    expect(PARAM_CONTROLS).toEqual({ number: 'slider', boolean: 'switch', choice: 'choice' });
    for (const m of MANIFESTS) for (const f of fieldsOf(m)) if (f.kind === 'param') expect(f.control).toBe(PARAM_CONTROLS[f.param.type]);
  });

  it('offers the vocabulary’s moods, at most three, and no input outside the rule', () => {
    const moods = fieldsOf(runner).find((f) => f.kind === 'moods');
    expect(moods).toMatchObject({ max: GAME_MOODS_MAX, options: MOODS });
    for (const m of MANIFESTS) expect(editorForm(m).inputs.every((i) => ['tap', 'hold', 'hdrag', 'tilt'].includes(i))).toBe(true);
  });

  it('takes a new template from its manifest without any change (a fourth template plugs in)', () => {
    // v1.2 step 4: tap-timing's painter and cards name its own params (lanes, holds): this made-up template has neither.
    const { paint: _paint, rules: _rules, ...base } = tapTiming;
    const quiz: TemplateManifest = {
      ...base,
      id: 'quiz',
      name: 'Quiz',
      assetSlots: [{ id: 'card', kind: 'image', label: 'Card', size: { w: 128, h: 128 } }],
      textSlots: [{ id: 'title', label: 'Title', max: 24 }],
      params: [{ id: 'timer', label: 'Seconds per question', type: 'number', min: 5, max: 30, step: 5, default: 10 }],
      levelPatterns: [{ id: 'round', label: 'Round', seconds: 20 }],
    };
    const form = editorForm(quiz);
    expect(fieldsOf(quiz).map((f) => f.path)).toEqual(['title', 'tags', 'assets.card', 'texts.title', 'params.timer', 'levels']);
    expect(form.sections.map((s) => s.id)).toEqual(['about', 'pictures', 'words', 'rules', 'levels']);
    expect(validateGame(quiz, starter(quiz)).ok).toBe(true);
  });
});

describe('starterGame', () => {
  it.each(MANIFESTS.map((m) => [m.id, m] as const))('%s: a valid creator game, every slot a library path of its own slot, the defaults, the minimum levels, short', (_, m) => {
    const game = starter(m);
    const v = validateCreatorGame(m, game);
    expect(v.ok, v.ok ? '' : describeIssues(v.issues)).toBe(true);
    for (const slot of m.assetSlots) expect(libraryPathParts(game.assets[slot.id] ?? '')).toMatchObject({ template: m.id, slot: slot.id });
    expect(game.levels).toHaveLength(m.levels.min);
    expect(game.length).toBe('short');
    expect(game.texts.title).toBe(game.title.slice(0, 24));
    expect(game.tags).toEqual([]);
  });

  it('takes each slot’s first look from the library when it is given', () => {
    const library = { version: 1 as const, license: { kind: 'original' as const, holder: 'x', terms: 'y' }, looks: [], templates: { runner: { runner: [{ id: 'runner/runner/ice', template: 'runner', slot: 'runner', kind: 'image' as const, look: 'ice', tags: ['ice'], url: '/library/runner/runner/ice.svg', bytes: 10 }] } } };
    expect(starterGame(runner, { id: 'a', creator: 'a guest', library }).assets.runner).toBe('/library/runner/runner/ice.svg');
    expect(starterGame(runner, { id: 'a', creator: 'a guest', library }).assets.obstacle).toBe('/library/runner/obstacle/neon.svg');
  });
});

describe('sliders stay within the manifest’s bounds', () => {
  it('snaps a value onto the step grid and clamps it to min and max', () => {
    const speed = numberParam(runner, 'speed'); // 3 to 12 by 0.5
    expect(snapParam(speed, 7.3)).toBe(7.5);
    expect(snapParam(speed, 100)).toBe(12);
    expect(snapParam(speed, -4)).toBe(3);
    expect(snapParam(speed, Number.NaN)).toBe(speed.default);
    const friction = numberParam(flick, 'friction'); // 0.01 to 0.2 by 0.01
    expect(snapParam(friction, 0.07000000001)).toBe(0.07);
    expect(snapParam(friction, 0.1349)).toBe(0.13);
    expect(sliderSteps(speed)).toBe(18);
    expect(sliderSteps(friction)).toBe(19);
  });

  it('every snapped value passes validateGame for every number param of every template', () => {
    for (const m of MANIFESTS) {
      for (const p of m.params) {
        if (p.type !== 'number') continue;
        for (let v = p.min - p.step * 3; v <= p.max + p.step * 3; v += p.step / 3) {
          const game = starter(m, { params: { ...starter(m).params, [p.id]: snapParam(p, v) } });
          expect(validateGame(m, game).ok, `${m.id} ${p.id} ${v}`).toBe(true);
        }
      }
    }
  });
});

describe('level editing within the manifest’s rules', () => {
  const base = starter(runner).levels;

  it('adds at the end up to the maximum, never an unknown pattern', () => {
    let levels = base;
    for (let i = levels.length; i < runner.levels.max; i += 1) levels = addLevel(runner, levels, 'hills', i) ?? levels;
    expect(levels).toHaveLength(runner.levels.max);
    expect(levelRules(runner, levels)).toMatchObject({ canAdd: false, canRemove: true, count: runner.levels.max });
    expect(addLevel(runner, levels, 'flat')).toBeNull();
    expect(addLevel(runner, base, 'lava')).toBeNull();
    expect(addLevel(runner, base, 'gaps', 7)?.at(-1)).toEqual({ pattern: 'gaps', seed: 7 });
  });

  it('removes down to the minimum, never below', () => {
    expect(levelRules(runner, base)).toMatchObject({ canRemove: false, canAdd: true });
    expect(removeLevel(runner, base, 0)).toBeNull();
    const two = addLevel(runner, base, 'gaps') ?? [];
    expect(removeLevel(runner, two, 0)).toEqual([{ pattern: 'gaps' }]);
    expect(removeLevel(runner, two, 5)).toBeNull();
  });

  it('reorders without losing a level’s pattern or seed', () => {
    const levels = [{ pattern: 'flat', seed: 1 }, { pattern: 'hills', seed: 2 }, { pattern: 'gaps', seed: 3 }];
    expect(moveLevel(levels, 2, 0)).toEqual([{ pattern: 'gaps', seed: 3 }, { pattern: 'flat', seed: 1 }, { pattern: 'hills', seed: 2 }]);
    expect(moveLevel(levels, 0, 1)).toEqual([{ pattern: 'hills', seed: 2 }, { pattern: 'flat', seed: 1 }, { pattern: 'gaps', seed: 3 }]);
    expect(moveLevel(levels, 1, 1)).toBeNull();
    expect(moveLevel(levels, 0, 3)).toBeNull();
  });

  it('derives the length from the levels’ pacing, so the length check passes by construction up to 300 s', () => {
    let game = starter(runner);
    for (let i = 0; i < 2; i += 1) game = withDerivedLength(runner, { ...game, levels: addLevel(runner, game.levels, 'hills') ?? game.levels });
    expect(game.length).toBe('medium'); // 20 + 30 + 30 = 80 s
    expect(validateGame(runner, game).ok).toBe(true);
    const long = withDerivedLength(runner, { ...game, levels: Array.from({ length: 8 }, () => ({ pattern: 'gaps' })) });
    expect(long.length).toBe('medium'); // 240 s
    expect(validateGame(runner, long).ok).toBe(true);
  });
});

describe('the title and the start card follow each other until the creator writes the card', () => {
  it('moves the card’s title with the name, cut to its slot', () => {
    const game = withTitle(runner, starter(runner), 'A very long name for a runner game');
    expect(game.title).toBe('A very long name for a runner game');
    expect(game.texts.title).toBe('A very long name for a r');
    const written = { ...game, texts: { ...game.texts, title: 'Run!' } };
    expect(withTitle(runner, written, 'Other').texts.title).toBe('Run!');
  });
});

describe('the creator rules', () => {
  it('refuse a clip, handle mode, a non-engine source, an R2 URL or another slot’s picture', () => {
    const game = starter(runner);
    expect(issuesOf(runner, { ...game, preview: { poster: '/p.svg' } }).map((i) => i.path)).toEqual(['preview']);
    expect(issuesOf(runner, { ...game, handleMode: true }).map((i) => i.path)).toEqual(['handleMode']);
    expect(issuesOf(runner, { ...game, source: 'submitted' }).map((i) => i.path)).toEqual(['source']);
    expect(issuesOf(runner, { ...game, assets: { ...game.assets, runner: 'https://pub-x.r2.dev/library/runner/runner/neon.1234abcd.svg' } }).map((i) => i.path)).toEqual(['assets.runner']);
    expect(issuesOf(runner, { ...game, assets: { ...game.assets, runner: '/library/runner/coin/neon.svg' } }).map((i) => i.path)).toEqual(['assets.runner']);
    expect(issuesOf(runner, { ...game, assets: { ...game.assets, jump: '/library/runner/jump/chip.svg' } }).map((i) => i.path)).toEqual(['assets.jump']);
    expect(issuesOf(runner, { ...game, assets: { ...game.assets, runner: '/library/flick/runner/neon.svg' } }).map((i) => i.path)).toEqual(['assets.runner']);
    expect(creatorGameIssues(runner, game)).toEqual([]);
  });

  it('refuse a game over the size cap', () => {
    const game = starter(runner, { texts: { title: 'x', gameover: 'y'.repeat(CREATOR_GAME_MAX_BYTES) } });
    expect(issuesOf(runner, game)[0]?.message).toMatch(/at most 65536/);
  });

  it('step 36: take a picture slot’s photo: path only when photos are allowed, never in a sound slot, never on the server', () => {
    const game = starter(runner);
    const withPhoto = { ...game, assets: { ...game.assets, runner: 'photo:p-abcdefghij', ground: 'photo:p-0123456789' } };
    // Without the option (the server's rule, the app's sync): refused like any other non-library path.
    expect(issuesOf(runner, withPhoto).map((i) => i.path)).toEqual(['assets.runner', 'assets.ground']);
    expect(issuesOf(runner, withPhoto)[0]?.message).toMatch(/for a creator who may use pictures/);
    // An allowed creator in the editor, or the frame with the pictures handed over: fine.
    expect(validateCreatorGame(runner, withPhoto, { photos: true }).ok).toBe(true);
    // A sound slot never takes a picture; a malformed photo id is not a photo path at all.
    expect(creatorGameIssues(runner, { ...game, assets: { ...game.assets, jump: 'photo:p-abcdefghij' } } as Game, { photos: true }).map((i) => i.path)).toEqual(['assets.jump']);
    expect(creatorGameIssues(runner, { ...game, assets: { ...game.assets, runner: 'photo:../../x' } } as Game, { photos: true }).map((i) => i.path)).toEqual(['assets.runner']);
    // The plain words for a creator who may not use pictures (a teen's draft): the library's.
    expect(fieldIssues(runner, issuesOf(runner, withPhoto))['assets.runner']).toEqual(['Pick one of the library’s pictures for “Runner”.']);
  });

  it('step 37: take a checked picture’s key (photos/<user>/<sha256>.<ext>) under the same rule, and count it among the pictures', () => {
    const game = starter(runner);
    const key = `photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'b'.repeat(64)}.webp`;
    const checked = { ...game, assets: { ...game.assets, runner: key, ground: 'photo:p-0123456789' } };
    expect(validateCreatorGame(runner, checked, { photos: true }).ok).toBe(true);
    expect(issuesOf(runner, checked).map((i) => i.path)).toEqual(['assets.runner', 'assets.ground']);
    expect(creatorGameIssues(runner, { ...game, assets: { ...game.assets, crash: key } } as Game, { photos: true }).map((i) => i.path)).toEqual(['assets.crash']);
    // Not a key: an absolute bucket URL, a leading slash, an upper-case hash.
    for (const bad of [`https://pub-x.r2.dev/${key}`, `/${key}`, key.replace('bbbb', 'BBBB')]) {
      expect(creatorGameIssues(runner, { ...game, assets: { ...game.assets, runner: bad } } as Game, { photos: true }).map((i) => i.path), bad).toEqual(['assets.runner']);
    }
  });

  it('v1.2 step 6: take a drawing without photos when its bytes are a drawing; refuse a photo dressed as one, even with photos', () => {
    const game = starter(runner);
    const key = `photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'c'.repeat(64)}.png`;
    const drawing = blankDrawing(32);
    drawing.pixels[40] = 3;
    const drawn = encodeDrawing(drawing);
    const withDrawing = { ...game, assets: { ...game.assets, runner: key, ground: 'photo:p-0123456789' } };
    // A teen (no photos): both pictures are drawings, so the game passes.
    expect(validateCreatorGame(runner, withDrawing, { drawings: { [key]: drawn, 'photo:p-0123456789': drawn } }).ok).toBe(true);
    // One of them not given as a drawing: refused like a photo.
    expect(issuesOf(runner, withDrawing, { drawings: { [key]: drawn } }).map((i) => i.path)).toEqual(['assets.ground']);
    // A photo dressed as a drawing: too big, off the palette, compressed or not a PNG; refused with photos too.
    const big = encodeDrawing(blankDrawing(128));
    const [r, g, b] = hexRgb(DRAWING_PALETTE[0] as string);
    const offPalette = pngOf({ width: 16, height: 16, colourType: 2 }, Uint8Array.from(Array.from({ length: 16 }, () => [0, ...Array.from({ length: 16 }, () => [r, g, (b + 3) & 255]).flat()]).flat()));
    for (const fake of [big, offPalette, Uint8Array.from([1, 2, 3])]) {
      for (const photos of [false, true]) {
        const issues = creatorGameIssues(runner, { ...game, assets: { ...game.assets, runner: key } } as Game, { photos, drawings: { [key]: fake } });
        expect(issues.map((i) => i.path)).toEqual(['assets.runner']);
        expect(issues[0]?.message).toContain(CREATOR_DRAWING_RULE);
      }
    }
    expect(fieldIssues(runner, issuesOf(runner, { ...game, assets: { ...game.assets, runner: key } }, { drawings: { [key]: big } }))['assets.runner']).toEqual(['Draw “Runner” again, or pick one of the library’s pictures.']);
    // Never a sound slot, drawing or not.
    expect(creatorGameIssues(runner, { ...game, assets: { ...game.assets, jump: key } } as Game, { drawings: { [key]: drawn } }).map((i) => i.path)).toEqual(['assets.jump']);
    // An adult's photo stays exactly as before: photos true, no drawing bytes.
    expect(validateCreatorGame(runner, { ...game, assets: { ...game.assets, runner: key } }, { photos: true }).ok).toBe(true);
  });
});

describe('issues in plain words, next to their field', () => {
  it('maps every issue path to its field', () => {
    expect(fieldOf('title')).toBe('title');
    expect(fieldOf('tags[2]')).toBe('tags');
    expect(fieldOf('levels[1].pattern')).toBe('levels');
    expect(fieldOf('length')).toBe('levels');
    expect(fieldOf('assets.runner')).toBe('assets.runner');
    expect(fieldOf('params.hit-window')).toBe('params.hit-window');
    expect(fieldOf('texts.title')).toBe('texts.title');
    expect(fieldOf('id')).toBe('game');
  });

  it('says what to do for each kind of mistake', () => {
    const game = starter(tapTiming);
    const broken = { ...game, title: '', tags: ['chill', 'aim', 'silly', 'brainy'], assets: { target: game.assets.target }, texts: { title: 'x'.repeat(30) }, params: { ...game.params, bpm: 999, mirror: 'yes', beat: 'wobble' }, levels: [] };
    const v = validateGame(tapTiming, broken);
    expect(v.ok).toBe(false);
    if (v.ok) return;
    const fields = fieldIssues(tapTiming, v.issues, broken);
    expect(fields.title).toEqual(['Give your game a name, up to 60 letters.']);
    // A zod-level failure stops at the schema: the other fields are checked once the shape is right.
    const shaped = { ...broken, title: 'Ok', tags: ['chill'] };
    const w = validateGame(tapTiming, shaped);
    if (w.ok) throw new Error('expected issues');
    const named = fieldIssues(tapTiming, w.issues, shaped);
    expect(named['assets.hero']).toEqual(['Pick a picture for “Hero”.']);
    expect(named['assets.hit']).toEqual(['Pick a sound for “Hit sound”.']);
    expect(named['texts.title']).toEqual(['“Title on the start card” takes up to 24 letters.']);
    expect(named['params.bpm']).toEqual(['“Beats per minute” goes from 60 to 180, in steps of 5.']);
    expect(named['params.mirror']).toEqual(['“Mirror the targets” is on or off.']);
    expect(named['params.beat']).toEqual(['Pick one of the choices for “Beat style”.']);
    expect(named.levels).toEqual(['A tap timing game has 1 to 6 levels.']);
  });

  it('names the levels’ length when they run too long, and the moods when there are too many', () => {
    const long = { ...starter(runner), length: 'medium' as const, levels: Array.from({ length: 8 }, () => ({ pattern: 'gaps', speed: 0.5 })) };
    const v = validateGame(runner, long);
    if (v.ok) throw new Error('expected a length issue');
    expect(fieldIssues(runner, v.issues, long).levels).toEqual(['Your levels run 480 s. A game lasts at most 300 s: remove a level.']);
    expect(plainIssue(runner, { path: 'tags', message: 'at most 3 moods' })).toBe('Pick up to 3 moods from the list.');
  });
});

describe('templateShape: what the server checks (private.template_shape mirrors it)', () => {
  it('lists every slot with its kind, the required ones, texts with their max, params with their bounds, patterns and level bounds', () => {
    expect(templateShape(runner)).toEqual({
      category: 'runner',
      major: '1',
      assets: { runner: 'image', obstacle: 'image', coin: 'image', ground: 'image', jump: 'sound', crash: 'sound', pickup: 'sound', over: 'sound' },
      requiredAssets: ['runner', 'obstacle', 'jump', 'crash'],
      texts: { title: 24, gameover: 24 },
      requiredTexts: ['title'],
      params: {
        speed: { type: 'number', min: 3, max: 12, step: 0.5 },
        gravity: { type: 'number', min: 0.5, max: 2, step: 0.1 },
        coins: { type: 'boolean' },
        theme: { type: 'choice', choices: ['day', 'dusk', 'night'] },
        move: { type: 'choice', choices: ['jump', 'duck', 'double-jump'] },
        obstacles: { type: 'choice', choices: ['crates', 'rows', 'towers'] },
        powerup: { type: 'choice', choices: ['none', 'shield', 'magnet', 'slow'] },
      },
      patterns: { flat: 20, hills: 30, gaps: 30 },
      levels: { min: 1, max: 8 },
      // v1.2 step 3: the variants with their defaults, in order (`private.game_variant` reads them).
      variants: [
        { id: 'move', default: 'jump' },
        { id: 'obstacles', default: 'crates' },
        { id: 'powerup', default: 'none' },
      ],
      // v1.2 step 4: the painter's kinds, grid and limits, and the cards with their ranges and values.
      paint: { kinds: ['crate', 'row', 'tower', 'bar', 'gap', 'wide-gap', 'coins', 'shield', 'magnet', 'slow'], step: 0.5, lead: 2, tail: 0.5, perLevel: 40, max: 160, lanes: false },
      rules: {
        max: 8,
        triggers: { time: { min: 1, max: 300, step: 1 }, score: { min: 5, max: 5000, step: 5 }, coins: { min: 1, max: 100, step: 1 }, level: { min: 1, max: 32, step: 1 } },
        effects: { speed: ['faster', 'slower'], sky: ['day', 'dusk', 'night'], sounds: ['chip', 'soft', 'bubble', 'buzz'], boss: [], power: ['shield', 'magnet', 'slow'] },
        cooldown: { min: 5, max: 120, step: 5 },
      },
    });
    expect(templateShape(tapTiming).paint).toEqual({ kinds: ['note', 'long'], step: 0.25, lead: 1.5, tail: 0.25, perLevel: 64, max: 160, lanes: true });
    expect(templateShape(flick).paint).toBeUndefined();
    expect(Object.keys(templateShape(flick).rules?.effects ?? {})).toEqual(['sky', 'sounds', 'boss', 'wind']);
    for (const m of MANIFESTS.filter((m) => m.content)) expect([templateShape(m).paint, templateShape(m).rules]).toEqual([undefined, undefined]);
  });
});
