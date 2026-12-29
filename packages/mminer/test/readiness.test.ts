/**
 * "Ready to publish?" (src/export/readiness.ts), the owner's polish plan point 3: advice, never a block.
 * Each check holds or not on a small project, the score and passed rule, the record the review stores,
 * the built-ins that play a sound kept equal to the engine's, and every engine example passes.
 */
import { describe, expect, it } from 'vitest';
import { newAsset, newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../src/core/defaults';
import type { Project } from '../src/core/schema';
import { BUILTINS } from '../src/runtime/builtins';
import { EXAMPLES } from '../src/examples';
import { songInfo } from '../src/library/song-info';
import { SONGS } from '../src/library/songs';
import {
  READINESS_IDS, READY_MAX_BYTES, READY_PASS_SCORE, SOUND_BUILTINS, estimateFeedBytes, hasSound, isRealTitle, keepsScore, readiness,
  readinessRecord, saysWhatToDo, startTexts,
} from '../src/export/readiness';

const okOf = (p: Project, bytes = 1024) => Object.fromEntries(readiness(p, { bytes }).checks.map((c) => [c.id, c.ok]));

/** A small game that holds every check: a title, portrait, a sound, an end and a score, a line that says what to do, a cover. */
function polished(): Project {
  const p = newProject('Lantern Leap', '2d');
  p.variables.push(newVariable('score', 0));
  const scene = p.scenes[0]!;
  scene.rules.push(
    { id: 'r1', on: true, when: [{ type: 'tap', params: { target: '*' } }], then: [{ type: 'addVar', params: { name: 'score', amount: 1 } }, { type: 'playSound', params: { preset: 'point' } }] },
    { id: 'r2', on: true, when: [{ type: 'varCompare', params: { name: 'score', op: 'gte', value: 10 } }], then: [{ type: 'endRun', params: {} }] },
  );
  const hud = newScreen('HUD', 'hud');
  hud.elements.push({ id: 'e1', type: 'text', text: '{score}', anchor: 'top' }, { id: 'e2', type: 'text', text: 'Tap to light a lantern', anchor: 'bottom' });
  p.screens.push(hud);
  scene.hud.push('HUD');
  const cover = newAsset('Lantern cover', 'image', 'import', 40_000, { width: 512, height: 512 });
  p.assets.push(cover);
  p.settings.icon = cover.id;
  return p;
}

describe('ready to publish', () => {
  it('a polished game holds every check: 100 and passed, the checks in their order, each with a label and one line of advice', () => {
    const r = readiness(polished(), { bytes: 2 * 1024 * 1024 });
    expect(r.checks.map((c) => c.id)).toEqual([...READINESS_IDS]);
    expect(r.checks.every((c) => c.ok)).toBe(true);
    expect(r).toMatchObject({ score: 100, passed: true });
    for (const c of r.checks) {
      expect(c.label.length).toBeGreaterThan(3);
      expect(c.advice).not.toMatch(/\n/);
    }
    expect(r.checks.find((c) => c.id === 'light')!.advice).toContain('2.0 MB');
  });

  it('a new project is light and upright, and is told what is missing: not passed', () => {
    const r = readiness(newProject('My game', '2d'), { bytes: 200_000 });
    expect(Object.fromEntries(r.checks.map((c) => [c.id, c.ok]))).toEqual({ light: true, portrait: true, sound: false, ending: false, instructions: false, title: false, cover: false });
    expect(r).toMatchObject({ score: 29, passed: false });
    expect(r.checks.find((c) => c.id === 'ending')!.advice).toMatch(/never ends in the feed.*keep a score/);
    expect(r.checks.find((c) => c.id === 'title')!.advice).toMatch(/My game/);
  });

  it('scores the share of checks that hold; passes from READY_PASS_SCORE (five of the seven)', () => {
    expect(READY_PASS_SCORE).toBe(70);
    const p = polished();
    p.settings.icon = undefined;
    p.settings.orientation = 'landscape';
    expect(readiness(p, { bytes: 1 })).toMatchObject({ score: 71, passed: true });
    p.name = 'Game';
    expect(readiness(p, { bytes: 1 })).toMatchObject({ score: 57, passed: false });
  });

  it('light: the build up to READY_MAX_BYTES', () => {
    expect(okOf(polished(), READY_MAX_BYTES).light).toBe(true);
    const heavy = readiness(polished(), { bytes: READY_MAX_BYTES + 1 });
    expect(heavy.checks[0]).toMatchObject({ id: 'light', ok: false });
    expect(heavy.checks[0]!.advice).toMatch(/smaller pictures/);
  });

  it('light counts the game\'s own song, which is not in the build, the same in the studio and the review', () => {
    const p = polished();
    p.settings.music = { song: SONGS[0]!.id };
    const song = songInfo(SONGS[0]!.id)!.bytes;
    expect(okOf(p, READY_MAX_BYTES - song).light).toBe(true);
    expect(okOf(p, READY_MAX_BYTES - song + 1).light).toBe(false);
    p.settings.music = { song: 'no-such-song' };
    expect(okOf(p, READY_MAX_BYTES).light).toBe(true);
  });

  it('portrait: anything but landscape', () => {
    const p = polished();
    p.settings.orientation = 'any';
    expect(okOf(p).portrait).toBe(true);
    p.settings.orientation = 'landscape';
    expect(okOf(p).portrait).toBe(false);
  });

  it('sound: a song, an audio file, a sound object, Play a sound, a built-in that plays one, or a script', () => {
    const silent = () => {
      const p = polished();
      p.scenes[0]!.rules[0]!.then = p.scenes[0]!.rules[0]!.then.filter((a) => a.type !== 'playSound');
      return p;
    };
    expect(hasSound(silent())).toBe(false);
    const withMusic = silent();
    withMusic.settings.music = { song: SONGS[0]!.id };
    expect(hasSound(withMusic)).toBe(true);
    withMusic.settings.music = { song: 'no-such-song' };
    expect(hasSound(withMusic)).toBe(false);
    withMusic.scenes[0]!.rules[0]!.then.push({ type: 'playMusic', params: { song: SONGS[1]!.id } });
    expect(hasSound(withMusic)).toBe(true);
    const withObject = silent();
    const speaker = newObject('sound', 'Music');
    speaker.sound = { volume: 1, loop: true, autoplay: true, preset: 'cheer' };
    withObject.scenes[0]!.objects.push(speaker);
    expect(hasSound(withObject)).toBe(true);
    const withBuiltin = silent();
    const hero = newObject('sprite', 'Hero');
    hero.behaviours.push(newBehaviour('builtin', 'tapJump', 'Tap to jump'));
    withBuiltin.scenes[0]!.objects.push(hero);
    expect(hasSound(withBuiltin)).toBe(true);
    const withScript = silent();
    withScript.scripts.push(newScript('Beep', 'ai', 'behaviour("Beep", { update() { this.game.note("C4", 0.1); } });'));
    expect(hasSound(withScript)).toBe(true);
    const withButton = silent();
    withButton.screens[0]!.elements.push({ id: 'b', type: 'button', text: 'Go', anchor: 'bottom', actions: [{ type: 'playSound', params: { preset: 'click' } }] });
    expect(hasSound(withButton)).toBe(true);
  });

  it('the built-ins that play a sound are exactly the engine\'s (add a new one to SOUND_BUILTINS)', () => {
    const engine = Object.entries(BUILTINS).filter(([, def]) => /\.(?:sound|note)\(/.test(def.create.toString())).map(([id]) => id).sort();
    expect([...SOUND_BUILTINS].sort()).toEqual(engine);
  });

  it('ending: a run that ends AND a score', () => {
    const p = polished();
    expect(okOf(p).ending).toBe(true);
    p.scenes[0]!.rules.pop();
    expect(okOf(p).ending).toBe(false);
    // Plain words for the creator, never code ("Run ends on" is the Export screen's picker).
    expect(readiness(p, { bytes: 1 }).checks.find((c) => c.id === 'ending')!.advice).toBe('Your game never ends in the feed. Under "Run ends on", choose the scene that shows the result.');
    p.scripts.push(newScript('End', 'ai', 'behaviour("End", { update() { if (this.game.get("score") > 9) this.game.feed.over(); } });'));
    expect(okOf(p).ending).toBe(true);
    p.variables = [];
    expect(keepsScore(p)).toBe(false);
    expect(readiness(p, { bytes: 1 }).checks.find((c) => c.id === 'ending')!.advice).toMatch(/^Keep a score/);
    p.scripts[0]!.source = 'behaviour("End", { update() { this.game.feed.over(this.n); } });';
    expect(keepsScore(p)).toBe(true);
  });

  it('instructions: a line on the play scene that says what to do (HUD, start screens, world text, start pop-ups, its scripts)', () => {
    const p = polished();
    expect(startTexts(p)).toContain('Tap to light a lantern');
    p.screens[0]!.elements.pop();
    expect(okOf(p).instructions).toBe(false);
    const sign = newObject('text', 'Sign');
    sign.text = { text: 'Drag anywhere to steer', size: 1, color: '#fff' };
    p.scenes[0]!.objects.push(sign);
    expect(okOf(p).instructions).toBe(true);
    p.scenes[0]!.objects.pop();
    const guide = newScript('Guide', 'ai', 'behaviour("Guide", { start() { this.game.popText("Hold to charge, let go to jump", this.entity); this.entity.play("fly-hover"); } });');
    p.scripts.push(guide);
    expect(okOf(p).instructions).toBe(false); // a script no object of the play scene runs
    const host = newObject('group', 'Host');
    host.behaviours.push(newBehaviour('script', guide.id, 'Guide'));
    p.scenes[0]!.objects.push(host);
    expect(okOf(p).instructions).toBe(true);
  });

  it('says what to do: a phrase that starts with an action word, or the title; never a number, a name or a label', () => {
    for (const line of ['Tap to jump', 'Drag anywhere to steer · let go to shoot', 'Swipe ← → to switch', 'HOLD  ▶  RIGHT', 'Score {score} · tap to flip']) expect(saysWhatToDo(line), line).toBe(true);
    for (const line of ['Score {score}', 'Best {best}', 'Keep {hp}/20', 'Level {level}', 'fly-hover', 'JUMP_V', 'Tap', 'Colours do not match', '', null]) expect(saysWhatToDo(line), String(line)).toBe(false);
    expect(saysWhatToDo('LANTERN LEAP!', 'Lantern Leap')).toBe(true);
  });

  it('title: at least 3 letters, not a default name nor a copy', () => {
    for (const t of ['Lantern Leap', 'Zap', 'Mi Juego 2']) expect(isRealTitle(t), t).toBe(true);
    for (const t of ['My game', 'my 2D game', ' Untitled ', 'New game 3', 'Game', 'Go', 'Lantern Leap copy', '!!!']) expect(isRealTitle(t), t).toBe(false);
  });

  it('cover: the icon names one of the game\'s images', () => {
    const p = polished();
    expect(okOf(p).cover).toBe(true);
    p.settings.icon = 'gone';
    expect(okOf(p).cover).toBe(false);
    const sound = newAsset('Ding', 'audio', 'import', 10);
    p.assets.push(sound);
    p.settings.icon = sound.id;
    expect(okOf(p).cover).toBe(false);
  });

  it('the record the review stores: score, passed, and each check\'s id and ok, no words', () => {
    const rec = readinessRecord(readiness(newProject('My game'), { bytes: 1 }));
    expect(Object.keys(rec).sort()).toEqual(['checks', 'passed', 'score']);
    expect(rec.checks).toEqual(READINESS_IDS.map((id) => ({ id, ok: expect.any(Boolean) })));
    expect(JSON.stringify(rec).length).toBeLessThan(400);
  });

  it('the studio\'s estimate counts the files the game uses and its data, not the shared engine', () => {
    const p = polished();
    const base = estimateFeedBytes(p);
    expect(base).toBeGreaterThan(40_000);
    p.assets.push(newAsset('Unused song', 'audio', 'import', 3_000_000));
    expect(estimateFeedBytes(p)).toBeLessThan(base + 1000);
  });

  it('every engine example passes (made as the studio opens it)', () => {
    for (const e of EXAMPLES) {
      const p = e.make();
      const r = readiness(p, { bytes: estimateFeedBytes(p) });
      expect(r.passed, `${e.id}: ${r.checks.filter((c) => !c.ok).map((c) => c.id).join(', ')}`).toBe(true);
    }
  });
});
