/**
 * The AI and the music of a game: a new game gets one of our songs that suits it, a change leaves the creator's music alone
 * unless they ask for other music, and the AI knows the songs, the beat rules and game.music. Claude is the fake
 * pass-through (test/helpers/fake-claude.ts).
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SONG_INFO, songInfo, songsFor, tempoWord } from '@sap/mminer/library/song-info';
import { SONGS, songById } from '@sap/mminer/library/songs';
import type { GamePlan } from '@/ai/game-plan';

// The router and the session read location.hash: a stand-in for Node.
(globalThis as { location?: { hash: string } }).location ??= { hash: '' };

const { buildProjectFromPlan, planMusic, planRule, step } = await import('@/ai/game-plan');
const { offlineChoice, offlinePlan, OFFLINE_GENRES } = await import('@/ai/offline-games');
const { makeGame } = await import('@/ai/game-maker');
const { capabilitySheet } = await import('@/ai/capabilities');
const { songLines, SYSTEM_BEHAVIOUR, SYSTEM_RULES } = await import('@/ai/prompts');
const { API_DOC } = await import('@/ai/api-doc.js');
const { GamePlanOut } = await import('@/ai/schemas');
const { deleteProject, listProjects } = await import('@sap/mminer/storage/db');
const store = await import('@/studio/store');
const change = await import('@/studio/change');
const { openDraft } = await import('@/studio/screens/games/actions');
const { stubClaude, systemText } = await import('./helpers/fake-claude');
type Posted = import('./helpers/fake-claude').Posted;

const RACE = 'gecko-grand-prix', PICNIC = 'picnic-blanket', SUNG = 'whole-wide-town';
const { music: _none, ...before } = offlinePlan(offlineChoice('a fishing game', []));
/** A plan from before there was music: the field is missing. */
const oldPlan: GamePlan = before;
const says = (music: string): GamePlan => ({ ...oldPlan, music });
const musicOf = (plan: GamePlan) => buildProjectFromPlan(plan).project.settings.music;

it('is written against songs we have', () => {
  expect([RACE, PICNIC, SUNG].map((id) => songById(id)?.id)).toEqual([RACE, PICNIC, SUNG]);
  expect(songInfo(SUNG)?.voice).toBe(true);
});

describe('the song of a new game', () => {
  it('is the one the plan names, by its id or its name', () => {
    expect(musicOf(says(RACE))).toEqual({ song: RACE });
    expect(musicOf(says('Gecko Grand Prix'))).toEqual({ song: RACE });
    expect(musicOf(says(SUNG))).toEqual({ song: SUNG });
  });

  it('is one that suits the game when the plan names none of ours, and none only for "none"', () => {
    const fits = songsFor(buildProjectFromPlan(oldPlan).project, 1)[0].id;
    for (const plan of [oldPlan, says(''), says('keep'), says('bohemian-rhapsody'), { ...oldPlan, music: 7 } as unknown as GamePlan]) expect(musicOf(plan), String(plan.music)).toEqual({ song: fits });
    expect(musicOf(says('none'))).toBeUndefined();
    expect(musicOf(says(' None '))).toBeUndefined();
  });

  it('is the same for the same title and never a sung one', () => {
    const songs = Array.from({ length: 60 }, (_, i) => musicOf({ ...oldPlan, title: `Game ${i}` })!.song);
    expect(songs).toEqual(Array.from({ length: 60 }, (_, i) => musicOf({ ...oldPlan, title: `Game ${i}` })!.song));
    expect(new Set(songs).size).toBeGreaterThan(1);
    expect(songs.filter((id) => songInfo(id)?.voice !== false)).toEqual([]);
  });

  it('comes with every offline game', () => {
    for (const genre of OFFLINE_GENRES) expect(songById(musicOf(offlinePlan({ genre, goal: 'endless', mood: 'cute', kid: false }))?.song), genre).toBeDefined();
  });

  it('is read from a plan as one of three answers', () => {
    expect([RACE, 'Picnic Blanket', 'none', 'keep', '', 'no-such-song', undefined].map((music) => planMusic({ music }))).toEqual([RACE, PICNIC, 'none', 'keep', 'keep', 'keep', 'keep']);
  });
});

describe('the beat and the music in the rules of a plan', () => {
  const built = (rules: ReturnType<typeof planRule>[]) => {
    const plan = { ...oldPlan, scenes: oldPlan.scenes.map((s) => (s.role === 'play' ? { ...s, rules: [...s.rules, ...rules] } : s)) };
    const { project, issues } = buildProjectFromPlan(plan);
    return { issues, rule: (name: string) => project.scenes.flatMap((s) => s.rules).find((r) => r.name === name) };
  };
  const pop = step('playSound', { preset: 'pop' });

  it('keeps them as the engine reads them', () => {
    const { rule, issues } = built([
      planRule('Pump', [step('beat', { every: '4' })], [pop]),
      planRule('Odd', [step('beat', { every: 8 })], [pop]),
      planRule('Plain', [step('beat')], [pop]),
      planRule('Hit', [step('tap'), step('onBeat', { window: 'strict' })], [step('playMusic', { song: 'Gecko Grand Prix' }), step('stopMusic', { seconds: 2 })]),
    ]);
    expect(rule('Pump')?.when).toEqual([{ type: 'beat', params: { every: 4 } }]);
    expect(rule('Odd')?.when[0].params.every).toBe(4);
    expect(rule('Plain')?.when[0].params.every).toBe(1);
    expect(rule('Hit')?.when[1]).toEqual({ type: 'onBeat', params: { window: 'strict' } });
    expect(rule('Hit')?.then).toEqual([{ type: 'playMusic', params: { song: RACE, restart: false } }, { type: 'stopMusic', params: { seconds: 2 } }]);
    expect(issues.filter((i) => /Pump|Odd|Plain|Hit/.test(i))).toEqual([]);
  });

  it('tells the AI about a song we do not have and a check with nothing to judge', () => {
    const { rule, issues } = built([
      planRule('Unknown', [step('sceneStart')], [pop, step('playMusic', { song: 'bohemian-rhapsody' })]),
      planRule('Nameless', [step('sceneStart')], [pop, step('playMusic')]),
      planRule('Alone', [step('onBeat')], [pop]),
    ]);
    expect(rule('Unknown')?.then.map((a) => a.type)).toEqual(['playSound']);
    expect(rule('Nameless')?.then.map((a) => a.type)).toEqual(['playSound']);
    expect(rule('Alone')).toBeUndefined();
    expect(issues.filter((i) => /Unknown/.test(i)).join()).toMatch(/no song called "bohemian-rhapsody"/);
    expect(issues.filter((i) => /Nameless/.test(i)).join()).toMatch(/playMusic needs "song"/);
    expect(issues.filter((i) => /Alone/.test(i)).join()).toMatch(/needs a trigger/);
  });

  it('warns when a rule on the beat makes things faster without end', () => {
    const faster = (every: number) => built([planRule('Faster', [step('beat', { every })], [step('setSpeedScale', { target: 'tag:fish', factor: 1.05 })])]).issues.filter((i) => /multiplies by 1.05/.test(i));
    expect(faster(1).join()).toMatch(/every 0.5 s with nothing to stop it/);
    // Every 16 beats: about one and a half times as fast after a minute.
    expect(faster(16)).toEqual([]);
  });
});

describe('what the AI knows', () => {
  it('has every song once, by mood, the sung ones on a line of their own', () => {
    const lines = songLines();
    for (const s of SONGS) expect(lines.filter((l) => l.includes(`${s.id} (`)), s.id).toHaveLength(1);
    const sung = lines.filter((l) => l.includes('only when the creator asks for singing'));
    expect(sung).toHaveLength(1);
    expect(SONG_INFO.filter((s) => sung[0].includes(`${s.id} (`)).map((s) => s.id)).toEqual(SONG_INFO.filter((s) => s.voice).map((s) => s.id));
    const race = songInfo(RACE)!;
    const line = lines.find((l) => l.includes(`${RACE} (`))!;
    expect(line.startsWith(`- ${race.moods[0]}: `)).toBe(true);
    expect(line).toContain(`${RACE} (${race.genre}, ${tempoWord(race.bpm)}`);
  });

  it('gives the songs to everyone who can name one: the game maker, the rule writer, the script writer', () => {
    for (const text of [capabilitySheet(), SYSTEM_RULES, SYSTEM_BEHAVIOUR]) for (const line of songLines()) expect(text).toContain(line);
    expect(capabilitySheet()).toContain('- beat {every:0.5|1|2|4|16}');
    expect(capabilitySheet()).toContain('- onBeat {window:easy|normal|strict}');
    for (const word of ['beat {every', 'onBeat {window', 'playMusic {song', 'stopMusic {seconds']) expect(SYSTEM_RULES).toContain(word);
    for (const word of ['game.music.play(', 'game.music.stop(', 'game.music.beat', 'game.music.bpm']) expect(API_DOC).toContain(word);
  });

  it('names only songs we have in the script guide', () => {
    const named = [...API_DOC.matchAll(/game\.music\.play\("([^"]+)"\)/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((id) => !songById(id))).toEqual([]);
  });

  it('is asked for the music in the plan, and the whole sheet still fits in a request', () => {
    expect(Object.keys(GamePlanOut.shape)).toContain('music');
    // game-maker.ts cuts the sheet at 120,000 characters.
    expect(capabilitySheet().length).toBeLessThan(115000);
  });
});

// ---------- the maker and Change with AI ----------

const isReview = (p: Posted) => /REVIEWER and POLISHER/.test(systemText(p.body));
const userText = (p: Posted) => {
  const c = (p.body.messages as Array<{ content: unknown }>)[0].content;
  return typeof c === 'string' ? c : (c as Array<{ type: string; text?: string }>).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
};
/** The AI answers `design`; its review returns `polished`, or is happy. */
function fakeServer(design: GamePlan, polished: GamePlan | null = null) {
  return stubClaude((_body, p) => ({
    text: JSON.stringify(!isReview(p) ? design : { score: polished ? 6 : 9, verdict: '', problems: [], changed: !!polished, plan: polished, improvements: '' }),
  }));
}
const make = {
  tester: async () => ({ ok: true, errors: [] as string[], summary: 'played', findings: [] as string[] }),
  looker: async () => ({ shots: [{ label: 'Play', scene: 'Play', dataUrl: 'data:image/jpeg;base64,AAAA' }], findings: [] as string[] }),
  rounds: 1,
};

beforeEach(async () => {
  store.aiMode.value = 'claude';
  change.closeChange();
  store.closeProject();
  for (const s of await listProjects()) await deleteProject(s.id);
});
afterEach(() => {
  change.closeChange();
  vi.unstubAllGlobals();
  store.aiMode.value = 'unknown';
  store.aiTokensLeft.value = null;
});

describe('a new game with its polish round', () => {
  it('keeps its song when the polished plan leaves the music, also under a new title', async () => {
    for (const design of [says(PICNIC), says('')]) {
      const first = musicOf(design)!.song;
      // A title whose own song would be another one.
      const title = Array.from({ length: 200 }, (_, i) => `Fish ${i}`).find((t) => musicOf({ ...oldPlan, title: t })!.song !== first)!;
      for (const music of ['keep', '', 'no-such-song', undefined]) {
        fakeServer(design, { ...oldPlan, title, music });
        const r = await makeGame('a fishing game', [], null, make);
        expect(r.project.name).toBe(title);
        expect(r.project.settings.music, `${design.music} then ${music}`).toEqual({ song: first });
        expect(r.plan.music).toBe(first);
      }
    }
  }, 60000);

  it('takes the song or the silence the polished plan names, and tells the AI which song it has', async () => {
    const posted = fakeServer(says(PICNIC), says(RACE));
    expect((await makeGame('a fishing game', [], null, make)).project.settings.music).toEqual({ song: RACE });
    const review = userText(posted.find(isReview)!);
    expect(review).toContain(`The song in the game now: ${PICNIC}.`);
    expect(review).toContain('"music":"keep"');
    fakeServer(says(PICNIC), says('none'));
    expect((await makeGame('a fishing game', [], null, make)).project.settings.music).toBeUndefined();
  }, 60000);

  it('keeps no music when the first plan said so', async () => {
    const posted = fakeServer(says('none'), says('keep'));
    expect((await makeGame('a fishing game without music', [], null, make)).project.settings.music).toBeUndefined();
    expect(userText(posted.find(isReview)!)).toContain('The song in the game now: none.');
  }, 30000);

  it('keeps its song in the extra round for a game that never ends', async () => {
    const endless = JSON.parse(JSON.stringify(says(PICNIC))) as GamePlan;
    const goes = (s: { type: string }) => s.type === 'goToScene';
    for (const x of endless.scenes) x.rules = x.rules.map((r) => ({ ...r, then: r.then.filter((a) => !goes(a)) }));
    for (const x of endless.screens) x.elements = x.elements.map((e) => ({ ...e, actions: (e.actions ?? []).filter((a) => !goes(a)) }));
    endless.scripts = [];
    const title = Array.from({ length: 200 }, (_, i) => `Fish ${i}`).find((t) => musicOf({ ...oldPlan, title: t })!.song !== PICNIC)!;
    const isMend = (p: Posted) => userText(p).includes('MUST FIX: the game has no ending');
    const posted = stubClaude((_body, p) => ({ text: JSON.stringify(isReview(p) ? { score: 9, verdict: '', problems: [], changed: false, plan: null, improvements: '' } : isMend(p) ? { ...oldPlan, title, music: 'keep' } : endless) }));
    const r = await makeGame('a fishing game', [], null, make);
    expect(r.project.name).toBe(title);
    expect(r.project.settings.music).toEqual({ song: PICNIC });
    expect(userText(posted.at(-1)!)).toContain(`The song in the game now: ${PICNIC}.`);
  }, 30000);
});

describe('Change with AI and the music', () => {
  /** An open game the AI made from `plan`, with the music the creator set since (null: they took it out). */
  async function openGame(plan: GamePlan, music?: { song: string; volume?: number } | null) {
    const p = buildProjectFromPlan(plan).project;
    openDraft(p, true);
    await change.keepAiVersion(p, plan, { description: 'a fishing game', answers: [] });
    if (music !== undefined) store.update((d) => { if (music) d.settings.music = music; else delete d.settings.music; });
  }
  async function ask(request: string, answer: GamePlan, polished: GamePlan | null = null) {
    const posted = fakeServer(answer, polished);
    change.openChange({ make });
    await change.sendChange(request);
    expect(change.changeFlow.peek()).toBeNull();
    return posted;
  }
  const now = () => store.project.peek()!.settings.music;
  const recoloured = (music?: string): GamePlan => ({ ...oldPlan, ui: { ...oldPlan.ui, primary: '#123456' }, music });

  it('leaves a song picked by hand, whatever a plan about something else says', async () => {
    for (const music of [undefined, 'keep', '', 'no-such-song']) {
      await openGame(oldPlan, { song: RACE, volume: 0.6 });
      const posted = await ask('Change the colors', recoloured(music));
      expect(store.project.peek()!.settings.ui?.primary).toBe('#123456');
      expect(now(), String(music)).toEqual({ song: RACE, volume: 0.6 });
      expect(userText(posted[0])).toContain(`The song in the game now: ${RACE}.`);
      expect(userText(posted[0])).toContain('"music":"keep"');
    }
  }, 60000);

  it('does not send the plan’s own song back, so a copied plan changes nothing', async () => {
    await openGame(says(PICNIC), { song: RACE });
    const posted = await ask('Change the colors', recoloured('keep'), recoloured('keep'));
    for (const p of posted) expect(userText(p)).not.toContain(PICNIC);
    expect(now()).toEqual({ song: RACE });
  }, 30000);

  it('changes to the song the creator asks for, also the one the AI chose first, at the level they set', async () => {
    await openGame(says(PICNIC), { song: RACE, volume: 0.25 });
    await ask('Bring back the first song', says(PICNIC));
    expect(now()).toEqual({ song: PICNIC, volume: 0.25 });
    // One Undo brings back their own.
    store.undo();
    expect(now()).toEqual({ song: RACE, volume: 0.25 });
  }, 30000);

  it('keeps the new song when the polish round leaves the music, and takes it when only that round names it', async () => {
    await openGame(oldPlan, { song: PICNIC });
    const posted = await ask('Faster music', says(RACE), recoloured('keep'));
    expect(userText(posted.find(isReview)!)).toContain(`The song in the game now: ${RACE}.`);
    expect(now()).toEqual({ song: RACE });
    await openGame(oldPlan, { song: PICNIC });
    const late = await ask('Faster music', recoloured('keep'), says(RACE));
    expect(userText(late.find(isReview)!)).toContain(`The song in the game now: ${PICNIC}.`);
    expect(now()).toEqual({ song: RACE });
  }, 60000);

  it('takes the music out when asked, and gives none to a game without music', async () => {
    await openGame(says(PICNIC));
    await ask('No music please', says('none'));
    expect(now()).toBeUndefined();
    expect('music' in store.project.peek()!.settings).toBe(false);
    for (const music of [undefined, 'keep', '']) {
      await openGame(oldPlan, null);
      const posted = await ask('Change the colors', recoloured(music));
      expect(userText(posted[0])).toContain('The song in the game now: none.');
      expect(now(), String(music)).toBeUndefined();
    }
  }, 60000);
});
