import { describe, expect, it } from 'vitest';
import { badmintonProject } from '@sap/mminer/examples/badminton';
import { clone } from '@sap/mminer/core/defaults';
import {
  applyDefaultTransition, deepCloneScene, deleteSceneFrom, deleteScreenFrom, joinLinks, linksBetween, otherLinks,
  overlaysFor, renameSceneIn, renameScreenIn, sceneSummary, screenSummary, sharedTransition, variablesSetBy,
} from '@/studio/flow/helpers';

describe('flow helpers on the badminton example', () => {
  const p = badmintonProject();
  const [menu, select, match, results] = p.scenes;
  const byName = (n: string) => p.screens.find((s) => s.name === n)!;

  it('finds the links between consecutive scenes', () => {
    expect(linksBetween(p, menu, select)).toEqual(['tap Pick a player']);
    expect(linksBetween(p, menu, match)).toEqual(['tap Play']);
    expect(linksBetween(p, select, match)).toEqual(['timer go ends']);
    expect(joinLinks(linksBetween(p, match, results))).toBe('timer end ends');
    expect(linksBetween(p, results, menu)).toEqual(['tap Menu']);
    expect(linksBetween(p, results, select)).toEqual([]);
  });

  it('counts the Pause overlay for the Match only (its HUD shows it)', () => {
    expect(overlaysFor(p, match).map((s) => s.name)).toEqual(['Pause', 'Loading']);
    expect(overlaysFor(p, menu).map((s) => s.name)).toEqual(['Loading', 'Options']);
    expect(otherLinks(p, match, results)).toEqual(['Quit → Main menu']);
    expect(otherLinks(p, results)).toEqual(['Play again → Match', 'Menu → Main menu']);
  });

  it('summarises scenes and screens', () => {
    expect(variablesSetBy(p, select)).toEqual([]);
    expect(sceneSummary(p, select)).toBe(`Scene · ${select.objects.length} objects, ${select.rules.length} rules · HUD: Character select screen`);
    expect(sceneSummary(p, match)).toBe(`Scene · ${match.objects.length} objects, ${match.rules.length} rules · HUD: Scoreboard`);
    expect(sceneSummary(p, menu)).toBe(`Scene · ${menu.objects.length} objects, ${menu.rules.length} rules · HUD: Main menu screen`);
    expect(screenSummary(byName('Scoreboard'))).toBe('HUD · top, bottom');
    expect(screenSummary(byName('Pause'))).toBe('Resume, Quit');
    expect(screenSummary(byName('Loading'))).toBe('Loading');
  });

  it('deep clones a scene with fresh ids and remapped references', () => {
    const copy = deepCloneScene(match);
    expect(copy.name).toBe('Match copy');
    expect(copy.id).not.toBe(match.id);
    expect(copy.objects.length).toBe(match.objects.length);
    expect(copy.rules.length).toBe(match.rules.length);
    const oldIds = new Set(match.objects.map((o) => o.id));
    for (const o of copy.objects) expect(oldIds.has(o.id)).toBe(false);
    for (const o of copy.objects) for (const b of o.behaviours) expect(match.objects.some((x) => x.behaviours.some((y) => y.id === b.id))).toBe(false);
    for (const r of copy.rules) expect(match.rules.some((x) => x.id === r.id)).toBe(false);
    const trailOld = match.objects.find((o) => o.name === 'Shot trail')!;
    const trailNew = copy.objects.find((o) => o.name === 'Shot trail')!;
    const shuttleNew = copy.objects.find((o) => o.name === 'Shuttle')!;
    expect(trailOld.parent).toBe(match.objects.find((o) => o.name === 'Shuttle')!.id);
    expect(trailNew.parent).toBe(shuttleNew.id);
    const grouped = copy.objects.filter((o) => o.parent === copy.objects.find((x) => x.name === 'Stands and city')!.id);
    expect(grouped.length).toBe(9);
    // The original is untouched.
    expect(match.objects.find((o) => o.name === 'Shot trail')!.parent).toBe(trailOld.parent);
  });

  it('deletes a scene and fixes the start', () => {
    const d = clone(p);
    expect(d.start).toBe(menu.id);
    const gone = deleteSceneFrom(d, menu.id);
    expect(gone?.name).toBe('Main menu');
    expect(d.scenes.length).toBe(3);
    expect(d.start).toBe(select.id);
    // Never the last one.
    const one = clone(p); one.scenes = [one.scenes[0]]; one.start = one.scenes[0].id;
    expect(deleteSceneFrom(one, one.scenes[0].id)).toBeNull();
    expect(one.scenes.length).toBe(1);
  });

  it('deletes a screen and strips it from every HUD list', () => {
    const d = clone(p);
    const sb = d.screens.find((s) => s.name === 'Scoreboard')!;
    expect(d.scenes.find((s) => s.name === 'Match')!.hud).toContain(sb.id);
    deleteScreenFrom(d, sb.id);
    expect(d.screens.some((s) => s.id === sb.id)).toBe(false);
    for (const s of d.scenes) expect(s.hud).not.toContain(sb.id);
  });

  it('renames keep references working', () => {
    const d = clone(p);
    renameSceneIn(d, d.scenes[2].id, 'The match');
    const play = d.screens.find((s) => s.name === 'Main menu screen')!.elements.find((e) => e.text === 'Play')!;
    expect(play.actions!.find((a) => a.type === 'goToScene')!.params.scene).toBe(d.scenes[2].id);
    expect(linksBetween(d, d.scenes[0], d.scenes[2])).toEqual(['tap Play']);
    renameScreenIn(d, d.screens.find((s) => s.name === 'Pause')!.id, 'Paused');
    const pauseBtn = d.screens.find((s) => s.name === 'Scoreboard')!.elements.find((e) => e.type === 'button')!;
    expect(pauseBtn.actions![0].params.screen).toBe(d.screens.find((s) => s.name === 'Paused')!.id);
    expect(overlaysFor(d, d.scenes[2]).map((s) => s.name)).toEqual(['Paused', 'Loading']);
  });

  it('applies a default transition without touching custom ones', () => {
    const d = clone(p);
    expect(sharedTransition(d)).toBe('fade');
    d.scenes[2].transition = 'cut';
    expect(sharedTransition(d)).toBeUndefined();
    delete d.scenes[3].transition;
    applyDefaultTransition(d, 'slide');
    expect(d.scenes.map((s) => s.transition)).toEqual(['fade', 'fade', 'cut', 'slide']);
    const e = clone(p);
    applyDefaultTransition(e, 'slide');
    expect(e.scenes.every((s) => s.transition === 'slide')).toBe(true);
  });
});
