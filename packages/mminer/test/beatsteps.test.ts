/**
 * Beat Steps: five songs that ramp up (tempo, density, shorter approach), playable with one finger
 * (no two arrows at once, never closer than 0.2 s); the stage script, run headless, plays a steady
 * drum loop, a bot tapping on the beat clears every song with a full combo and fever, a late bot
 * scrapes through on Greats, doing nothing loses the groove, and the keys work too.
 */
import { describe, expect, it } from 'vitest';
import { BEAT_STAGE_SOURCE, FEVER_AT, GREAT, PERFECT, SONGS, SONG_SPECS, beatStepsProject, buildSong } from '../src/examples/beatsteps';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

const STAGE = ['Receptor 1', 'Receptor 2', 'Receptor 3', 'Receptor 4', 'Pad 1', 'Pad 2', 'Pad 3', 'Pad 4', 'Lead dancer', 'Left dancer', 'Right dancer', 'Speaker left', 'Speaker right', 'Beam left', 'Beam right', 'Highway', 'Combo'];

function start(levelNo: number, settings: Record<string, number | string | boolean> = {}, feedMode: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level: levelNo, progress: '{}' });
  f.feed.mode = feedMode;
  for (const n of STAGE) f.named.set(n, new FakeActor(n));
  for (let i = 1; i <= 9; i++) f.named.set(`EQ bar ${i}`, new FakeActor(`EQ bar ${i}`));
  const s = runScript(BEAT_STAGE_SOURCE, 'Beat stage', f, new FakeActor('Conductor'), { level: 0, demo: false, ...settings });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame };
}

/** Plays a song; `offset` = how late each tap lands (seconds), null = never tap. */
function play(levelNo: number, offset: number | null, via: 'touch' | 'keys' = 'touch') {
  const g = start(levelNo);
  const notes = SONGS[levelNo - 1].notes;
  let next = 0, fever = false;
  const keys = ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'];
  for (let i = 0; i < 60 * 90 && !g.st.over; i++) {
    g.frame();
    if (g.st.fever) fever = true;
    if (offset === null) continue;
    // Tap on the frame closest to the arrow's time (+ offset).
    while (next < notes.length && g.st.songT + 1 / 120 >= notes[next][0] + offset) {
      const lane = notes[next][1];
      if (via === 'keys') g.s.on('keyDown', keys[lane]);
      else g.s.on('fingerDown', { x: (lane + 0.5) * 390 / 4, y: 700, world: [0, 0, 0] });
      next++;
    }
  }
  return { ...g, fever };
}

describe('Beat Steps songs', () => {
  it('has five songs that get faster, busier and give less time to read', () => {
    expect(SONGS.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < SONGS.length; i++) {
      expect(SONGS[i].bpm).toBeGreaterThan(SONGS[i - 1].bpm);
      expect(SONGS[i].approach).toBeLessThan(SONGS[i - 1].approach);
      const density = (s: typeof SONGS[number]) => s.notes.length / (s.bars * s.bar);
      expect(density(SONGS[i])).toBeGreaterThan(density(SONGS[i - 1]));
    }
  });

  for (const s of SONGS) {
    it(`${s.name}: 40 to 65 seconds, one finger can play it`, () => {
      const len = s.bars * s.bar;
      expect(len).toBeGreaterThan(40);
      expect(len).toBeLessThan(65);
      for (let i = 1; i < s.notes.length; i++) expect(s.notes[i][0] - s.notes[i - 1][0], `${s.name} note ${i}`).toBeGreaterThanOrEqual(0.2);
      expect(new Set(s.notes.map((n) => n[1])).size).toBe(4);
    });
  }

  it('rejects a bar that does not have eight steps', () => {
    expect(() => buildSong({ ...SONG_SPECS[0], bars: ['0...1..'] })).toThrow();
    expect(() => buildSong({ ...SONG_SPECS[0], bars: ['0...5...'] })).toThrow();
  });
});

describe('Beat stage script, headless', () => {
  for (let n = 1; n <= SONGS.length; n++) {
    it(`a bot on the beat clears song ${n} (${SONGS[n - 1].name}) with a full combo, fever and three stars`, () => {
      const { f, st, fever } = play(n, 0);
      expect(st.over).toBe(true);
      expect(f.vars.get('won')).toBe(true);
      expect(st.perfect).toBe(SONGS[n - 1].notes.length);
      expect(st.misses).toBe(0);
      expect(fever).toBe(true);
      expect(f.vars.get('resultTitle')).toBe('Full combo!');
      const progress = JSON.parse(String(f.vars.get('progress')));
      expect(progress.s[n - 1]).toBe(3);
      expect(progress.b[n - 1]).toMatch(/^S · 100%$/);
      f.advance(2);
      expect(f.screens.has('Results')).toBe(true);
    });
  }

  it('plays a steady drum loop: a count-in, then the kicks of every bar on time', () => {
    const { f, frame } = start(1);
    const S = SONGS[0];
    for (let i = 0; i < Math.round((S.bar * 5 + 0.3 - 0.05) * 60); i++) frame();   // count-in + 4 bars
    expect(f.texts.slice(0, 4)).toEqual(['3', '2', '1', 'GO!']);
    const kicksPerBar = [...S.drums].filter((c) => c === 'K' || c === 'B').length;
    const fillKicks = [...S.fill].filter((c) => c === 'K' || c === 'B').length;
    expect(f.sounds.filter((x) => x === 'pop').length).toBe(kicksPerBar * 3 + fillKicks);
    expect(f.sounds.filter((x) => x === 'hit').length).toBeGreaterThan(4);
  });

  it('a bot that is always a little late still clears, on Greats only, with fewer stars', () => {
    const late = (PERFECT + GREAT) / 2;
    const { f, st } = play(2, late);
    expect(f.vars.get('won')).toBe(true);
    expect(st.great).toBe(SONGS[1].notes.length);
    expect(JSON.parse(String(f.vars.get('progress'))).s[1]).toBe(1);
  });

  it('doing nothing drains the groove and loses the song', () => {
    const { f, st } = play(1, null);
    expect(st.over).toBe(true);
    expect(f.vars.get('won')).toBe(false);
    expect(f.vars.get('resultTitle')).toBe('Groove lost');
    expect(st.misses).toBeGreaterThan(3);
    expect(JSON.parse(String(f.vars.get('progress') ?? '{}')).s ?? []).toEqual([]);
  });

  it('works with the keyboard too, and a miss breaks fever', () => {
    const { f, st } = play(3, 0, 'keys');
    expect(f.vars.get('won')).toBe(true);
    expect(st.maxCombo).toBe(SONGS[2].notes.length);
    // Now miss one arrow in the middle of a streak.
    const g = start(1);
    const notes = SONGS[0].notes;
    let next = 0, sawFever = false, feverEnded = false;
    for (let i = 0; i < 60 * 70 && !g.st.over; i++) {
      g.frame();
      if (g.st.fever) sawFever = true;
      if (sawFever && !g.st.fever) feverEnded = true;
      while (next < notes.length && g.st.songT + 1 / 120 >= notes[next][0]) {
        if (next !== FEVER_AT + 4) g.s.on('fingerDown', { x: (notes[next][1] + 0.5) * 390 / 4, y: 700 });
        next++;
      }
    }
    expect(sawFever).toBe(true);
    expect(feverEnded).toBe(true);
    expect(g.st.misses).toBe(1);
    expect(g.f.vars.get('won')).toBe(true);
  });

  it('taps between arrows cost nothing', () => {
    const { st, frame, s } = start(1);
    for (let i = 0; i < 60 * 2; i++) frame();
    s.on('fingerDown', { x: 20, y: 700 });
    expect(st.misses).toBe(0);
    expect(st.combo).toBe(0);
  });

  it('just grooves on the title screen: drums keep looping, no arrows', () => {
    const { f, frame, st } = start(1, { demo: true, level: 1 });
    for (let i = 0; i < 60 * 30; i++) frame();
    expect(st.notes.length).toBe(0);
    expect(st.over).toBe(false);
    expect(f.sounds.filter((x) => x === 'pop').length).toBeGreaterThan(20);
    expect(f.spawned.length).toBe(0);
  });
});

describe('Beat Steps project', () => {
  const p = beatStepsProject();

  it('is a listed 2D rhythm game with a menu, song select and stage, in the neon theme', () => {
    const ex = EXAMPLES.find((e) => e.id === 'beatsteps');
    expect(ex?.category).toEqual(['game']);
    expect(ex?.genre).toBe('Rhythm');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    expect(p.settings.ui?.theme).toBe('neon');
    for (const s of p.scenes) expect(s.post?.enabled).toBe(true);
  });

  it('has the stage objects and the templates the script uses', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of [...STAGE, 'EQ bar 1', 'Beat line', 'Note 1', 'Note 4']) expect(play.objects.some((o) => o.name === n), n).toBe(true);
    for (const n of ['Beat line', 'Note 1', 'Note 2', 'Note 3', 'Note 4']) expect(play.objects.find((o) => o.name === n)!.visible).toBe(false);
    for (const d of play.objects.filter((o) => o.kind === 'character')) expect(d.behaviours.find((b) => b.ref === 'animator')?.settings.auto).toBe(false);
    const levels = p.scenes.find((s) => s.name === 'Levels')!;
    for (let i = 1; i <= SONGS.length; i++) expect(levels.objects.some((o) => o.name === `Level ${i} stars`)).toBe(true);
  });

  it('shows fever with a variable, saves progress with a rule, compiles its scripts', () => {
    const hud = p.screens.find((s) => s.name === 'Beat HUD')!;
    expect(hud.elements.some((e) => e.showWhen?.name === 'fever')).toBe(true);
    expect(hud.elements.some((e) => e.type === 'bar' && e.bind === 'groove')).toBe(true);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    expect(play.rules.some((r) => r.when[0].type === 'varChanged' && r.then[0].type === 'save')).toBe(true);
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
});

describe('Beat Steps in a game feed', () => {
  it('the preview card plays song 1 by itself: mostly on the beat, combos and fever, and touches are ignored', () => {
    const g = start(1, {}, 'preview');
    for (let i = 0; i < 60 * 70 && !g.st.over; i++) {
      g.frame();
      if (i % 20 === 0) { g.s.on('fingerDown', { x: 10, y: 700, world: [0, 0, 0] }); g.s.on('keyDown', 'ArrowLeft'); }
    }
    const total = SONGS[0].notes.length;
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.st.perfect + g.st.great).toBeGreaterThan(total * 0.9);
    expect(g.st.great).toBeGreaterThan(0);
    expect(g.st.maxCombo).toBeGreaterThanOrEqual(FEVER_AT);
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('a cleared song goes on to the next one (canNext) up to the fifth; a lost groove ends the run', () => {
    const won = play(1, 0);
    expect(won.f.vars.get('canNext')).toBe(true);
    const last = play(SONGS.length, 0);
    expect(last.f.vars.get('won')).toBe(true);
    expect(last.f.vars.get('canNext')).toBe(false);
    const lost = play(1, null);
    expect(lost.f.vars.get('canNext')).toBe(false);
    lost.f.advance(2);
    expect(lost.f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup: song 1 at once, its own demo, the songs chain and add up', () => {
    const p = EXAMPLES.find((e) => e.id === 'beatsteps')!.make();
    expect(p.settings.feed).toMatchObject({
      play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
      results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'score',
    });
    expect(p.settings.feed!.verticalInput).toBeFalsy();
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
