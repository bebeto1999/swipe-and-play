import { describe, expect, it } from 'vitest';
import { starterGame } from './editor';
import type { TemplateManifest } from './manifest';
import { MANIFESTS, flick, quiz, runner, story, tapTiming } from './manifests/index';
import { editorParts, partOf } from './parts';
import { validateManifest } from './validation';

const keys = (m: TemplateManifest) => editorParts(m, starterGame(m, { id: 'parts', creator: 'a guest' })).map((p) => p.key);

describe('the tappable parts of a game (v1.2 step 5), from the manifest alone', () => {
  it('every image slot, the scene parts, the title, and a text template’s items; never a sound slot', () => {
    expect(keys(runner)).toEqual(['slot:runner', 'slot:obstacle', 'slot:coin', 'slot:ground', 'part:sky', 'part:power', 'text:title']);
    expect(keys(tapTiming)).toEqual(['slot:hero', 'slot:target', 'slot:backdrop', 'text:title']);
    expect(keys(flick)).toEqual(['slot:puck', 'slot:goal', 'slot:wall', 'part:table', 'text:title']);
    const quizParts = keys(quiz);
    expect(quizParts.slice(0, 3)).toEqual(['slot:backdrop', 'slot:host', 'text:title']);
    expect(quizParts.slice(3).every((k) => /^question:\d+$/.test(k))).toBe(true);
    const storyParts = keys(story);
    expect(storyParts.slice(0, 6)).toEqual(['slot:outside', 'slot:inside', 'slot:night', 'slot:hero', 'slot:friend', 'text:title']);
    expect(storyParts.slice(6)).toEqual(['scene:0', 'scene:1', 'scene:2']);
    for (const m of MANIFESTS) for (const part of editorParts(m)) expect(part.label.length, `${m.id} ${part.key}`).toBeGreaterThan(0);
  });

  it('a scene part names a choice param; the schema refuses one that does not, or one named like a slot', () => {
    const sky = editorParts(runner).find((p) => p.key === 'part:sky');
    expect(sky).toMatchObject({ kind: 'part', label: 'Sky', param: 'theme' });
    const wrong = structuredClone(runner);
    wrong.parts = [{ id: 'sky', label: 'Sky', param: 'speed' }];
    expect(validateManifest(wrong).ok).toBe(false);
    const clash = structuredClone(runner);
    clash.parts = [{ id: 'coin', label: 'Coins', param: 'theme' }];
    expect(validateManifest(clash).ok).toBe(false);
    const twice = structuredClone(runner);
    twice.parts = [{ id: 'sky', label: 'Sky', param: 'theme' }, { id: 'sky', label: 'Sky', param: 'theme' }];
    expect(validateManifest(twice).ok).toBe(false);
  });

  it('partOf: an answer opens its question, a choice its scene; an unknown target opens nothing', () => {
    const game = starterGame(quiz, { id: 'parts', creator: 'a guest' });
    expect(partOf(quiz, game, { kind: 'question', index: 1, answer: 2 })?.key).toBe('question:1');
    expect(partOf(quiz, game, { kind: 'question', index: 99 })).toBeNull();
    expect(partOf(runner, undefined, { kind: 'slot', id: 'jump' })).toBeNull();
    expect(partOf(runner, undefined, { kind: 'slot', id: 'runner' })?.label).toBe('Runner');
    const tale = starterGame(story, { id: 'parts', creator: 'a guest' });
    expect(partOf(story, tale, { kind: 'scene', index: 0, choice: 1 })?.key).toBe('scene:0');
  });
});
