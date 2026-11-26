import type { StoryContent } from '@sap/templates';
import type { Card, Count, Thing, TellPage } from '../src/schema';
import { artOf, header, packOf, type ConvertInput, type ConvertNote, type Converted } from './common';

/**
 * Story (v2.0 step 13): one Tell card, a page per scene (the same ids, words and choices, the same graph), the scene's
 * character the page's `who` (a ghost thing each: the hero and the friend), a good ending a good one, any other ending
 * `other` (it ends the game, as v1's does). The first scene's place stands behind the card.
 */
export function story(input: ConvertInput): Converted {
  const { game, manifest } = input;
  const notes: ConvertNote[] = [];
  const content = game.content?.kind === 'story' ? (game.content as StoryContent) : { kind: 'story' as const, scenes: [] };
  const spec = manifest.content?.kind === 'story' ? manifest.content : null;
  const characters = (spec?.characters ?? ['hero', 'friend']).filter((id) => content.scenes.some((s) => s.who === id));
  const first = content.scenes[0];
  const places = first?.place && game.assets[first.place] ? [first.place] : [];
  const things: Thing[] = [
    ...places.map((id): Thing => ({ id: `place-${id}`.slice(0, 24), name: id.charAt(0).toUpperCase() + id.slice(1), look: { art: artOf(game, id, 'pack:layer-far'), size: 'huge' }, body: { is: 'ghost' } })),
    ...characters.map((id): Thing => ({ id, name: id === 'hero' ? 'Hero' : id === 'friend' ? 'Friend' : id.charAt(0).toUpperCase() + id.slice(1), look: { art: artOf(game, id, 'pack:hero'), size: 'big' }, body: { is: 'ghost' } })),
  ];
  const pages: TellPage[] = content.scenes.map((scene) => ({
    id: scene.id,
    text: scene.text,
    ...(scene.who && characters.includes(scene.who) ? { who: scene.who } : {}),
    ...(scene.ending ? { ending: scene.ending === 'good' ? 'good' : 'other' } : { choices: (scene.choices ?? []).map((c) => ({ text: c.text, to: c.to })) }),
  }));
  const counts: Count[] = [{ id: 'score', label: 'Score', start: 0, role: 'score' }];
  const card: Card = {
    id: 'story',
    kind: 'tell',
    name: 'The story',
    pages,
    put: [...places.map((id) => ({ of: `place-${id}`.slice(0, 24), x: 100, y: 60 })), ...characters.slice(0, 1).map((id) => ({ of: id, x: 132, y: 200 }))],
  };
  if (new Set(content.scenes.map((s) => s.place)).size > 1) notes.push({ key: 'story.places', text: 'Every page shows the first scene’s place (v1: each scene its own).' });
  const timer = typeof game.params.timer === 'number' ? game.params.timer : 0;
  if (timer > 0) notes.push({ key: 'story.timer', text: `The choices wait for the player (v1 chose for them after ${timer} s).` });
  notes.push({ key: 'story.score', text: 'A story scores nothing (v1: 10 a scene and 50 for a good ending).' });
  return { deck: { ...header(game, { pack: packOf(game, ['hero', 'friend', 'outside']) }), counts, things, cards: [card] }, notes };
}
