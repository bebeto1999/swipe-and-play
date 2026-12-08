/**
 * Midnight Parcel: a collection of twelve touch mini-games strung on one short story. Kiko, a
 * night courier in neon Lumen City, has twelve minutes to deliver a birthday parcel to Grandma Ume
 * before midnight; each chapter is one minute and one 15-50 second mini-game with a one-line
 * instruction, a clock, a 3-star result and a story card before it.
 *
 * Collection-only micro-games: tap marbles out of a jar, flick bugs off a sleeping cat, puff candles
 * out with fast upward swipes, sail a boat with swiped gusts, balance on a wire by holding left /
 * right, and a finale boss fought with taps, puffs and flicks. Short tasters of mechanics that also
 * exist as full games: steer with a spinning wheel, tap arrows to the beat, trace a heart maze, fly a
 * tunnel, a vertical shooter, and leading a line of followers over gaps.
 *
 * Built the way a studio user would: one scene per mini-game (Ch1..Ch12) plus Title, Map (chapter
 * select with stars and locks), Story (the card between chapters) and Ending. Every chapter scene
 * has the same "Chapter director" script (instruction banner, clock, win / lose moment, stars,
 * best score, unlocking, story chaining) beside its own mini-game script; they talk through
 * variables. Screens: one chapter HUD, one Result overlay whose parts show by "Show when", Pause,
 * and one screen each for the title, map, story card and ending. Stars and best scores are saved.
 */
import { newBehaviour, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import { uid } from '../../core/ids';
import type { Project, Scene, SceneObject, ScreenElement, Vec3 } from '../../core/schema';
import {
  C, CHAPTER_COUNT, DIRECTOR_SOURCE, ENDING_SOURCE, MAP_SOURCE, NEON_POST, PRELUDE, TITLE_SOURCE, act, disc, group, kiko, nightSky, packArt,
  parcel, pic, picFill, quad, rule, skyline, storySource, when, words, type Art, type ChapterDef,
} from './common';
import { CH1, CH2, CH3, CH4, CH5, CH6 } from './games-a';
import { CH7, CH8, CH9, CH10, CH11, CH12 } from './games-b';

export const CHAPTERS: ChapterDef[] = [CH1, CH2, CH3, CH4, CH5, CH6, CH7, CH8, CH9, CH10, CH11, CH12];

/**
 * A run in a game feed (Swipe & Play): these chapters in a row, the touch games played with taps and
 * holds (a vertical swipe is the feed's). The plain game is the story of all twelve.
 */
export const FEED_CHAIN = [1, 5, 7, 11];

/** The "Feed run" script: does nothing outside a feed's real run. */
export const FEED_RUN_SOURCE = `// Feed run: in a game feed (Swipe & Play) a run is a few chapters in a row (FEED_CHAIN). It keeps the
// run's score (runScore: the chapters before plus this one's score), and when a chapter is won with more
// to come it reports a level and moves on to the next chapter before the Result screen. A loss, or the
// last chapter of the chain, ends the run at the Result screen (the feed's results screen).
const CHAIN = ${JSON.stringify(FEED_CHAIN)};
behaviour("Feed run", {
  settings: {},
  start(me, game) { this.next = false; },
  update(me, game, dt) {
    if (!game.feed || game.feed.mode !== "play") return;
    const stage = Math.max(1, Math.round(Number(game.get("feedStage") || 1)));
    const total = Number(game.get("feedBank") || 0) + Number(game.get("score") || 0);
    if (total !== game.get("runScore")) game.set("runScore", total);
    if (this.next || game.get("outcome") !== "win" || stage >= CHAIN.length) return;
    this.next = true;
    game.feed.level(stage);
    // On to the next chapter while the win moment plays (the Result screen would come at 1.5 s).
    game.wait(1.15, () => {
      game.set("feedBank", Number(game.get("feedBank") || 0) + Number(game.get("score") || 0));
      game.set("feedStage", stage + 1);
      game.goToScene("Ch" + CHAIN[stage]);
    });
  },
});
`;

/** The full source of a chapter's script: the shared prelude, then the mini-game. */
export const chapterSource = (c: ChapterDef) => PRELUDE + c.source;

const el = (e: Omit<ScreenElement, 'id'>): ScreenElement => ({ id: uid('e'), ...e });

function nightScene(name: string, art: Art, bg: ChapterDef['bg'] = 'space'): Scene {
  const s = newScene(name, '2d');
  s.look = 'flat';
  s.lookOverrides = { sky: C.night, horizon: C.night };
  s.gravity = 0;
  s.floorY = null;
  s.post = { ...NEON_POST };
  s.transition = 'fade';
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 0, 10];
  cam.camera = { fov: 50, ortho: true, orthoHeight: 8, near: 0.1, far: 60, clearColor: C.night, main: true };
  cam.about = 'A flat view 16 m tall (about 7.4 m across on a phone), centred on 0, 0.';
  s.objects = s.objects.filter((o) => o.kind !== 'light');
  if (bg !== 'none') s.objects.push(picFill('Backdrop', art.img(bg === 'space' ? 'bg-space' : 'bg-night-blocks'), [0, 0, -5], 9.6, 17.1, { ignoreTaps: true, about: 'The night backdrop.' }));
  return s;
}

/** The instruction / result banner the director pops in and out. */
function banner(): SceneObject[] {
  return [
    quad('Banner band', [0, 1.1, 2], 9, 1.7, C.violet, { hidden: true, ignoreTaps: true, about: 'The band behind the instruction and result banner.' }),
    words('Banner', 'GO!', [0, 1.3, 2.1], 0.95, C.white, { hidden: true, ignoreTaps: true, about: 'The big instruction / result word.' }),
    words('Banner sub', '', [0, 0.6, 2.1], 0.34, C.white, { hidden: true, ignoreTaps: true }),
  ];
}

export function midnightParcelProject(): Project {
  const p = newProject('Midnight Parcel', '2d');
  p.example = 'collection';
  p.scenes = [];
  p.assets = [];
  p.settings.ui = { theme: 'neon', primary: C.pink, accent: C.cyan, text: '#F4F1FF', panel: 'rgba(16,10,44,0.86)', radius: 18 };
  const art = packArt(p);

  // ---- variables ----
  p.variables = [
    newVariable('chapter', 1, true), newVariable('story', true), newVariable('unlocked', 1, true), newVariable('totalStars', 0),
    ...CHAPTERS.map((c) => newVariable(`s${c.n}`, 0, true)), ...CHAPTERS.map((c) => newVariable(`b${c.n}`, 0, true)),
    newVariable('phase', 'intro'), newVariable('result', 0), newVariable('why', ''), newVariable('outcome', ''), newVariable('nav', ''),
    newVariable('score', 0), newVariable('best', 0), newVariable('newBest', false), newVariable('stars', 0), newVariable('starText', ''),
    newVariable('liveStars', 3), newVariable('fails', 0), newVariable('autoNote', ''),
    newVariable('timeLeft', 20), newVariable('timeMax', 20), newVariable('secs', 20), newVariable('chTitle', ''), newVariable('chClock', ''), newVariable('goal', ''),
    newVariable('cardClock', ''), newVariable('cardTitle', ''), newVariable('cardText', ''), newVariable('cardHint', ''),
    newVariable('bossHp', 24), newVariable('bossMax', 24), newVariable('parcelHp', 4),
    // A game feed's run (FEED_CHAIN): which chapter of the chain, the score banked before it, the run's score.
    newVariable('feedStage', 1), newVariable('feedBank', 0), newVariable('runScore', 0),
  ];

  // ---- scripts ----
  const director = newScript('Chapter director', 'developer', DIRECTOR_SOURCE);
  director.steps = [
    'Shows the chapter\'s one-line instruction on a banner, then GO: the mini-game starts ("phase" = play).',
    'Runs the clock (timeLeft / timeMax for the HUD bar). Out of time: a survival chapter is won with the stars it earned, any other is lost.',
    'When the mini-game sets "result" (1-3 stars, or -1 with a reason in "why"): the win or lose moment, stars and best score saved, the next chapter unlocked, the Result screen.',
    'Losing twice in a row offers a Skip. In story mode a win rolls on to the next story card by itself.',
  ];
  director.settings = [
    { key: 'chapter', label: 'Chapter number', value: 1, min: 1, max: CHAPTER_COUNT, step: 1 },
    { key: 'time', label: 'Seconds on the clock', value: 20, min: 5, max: 120, step: 1, unit: 's' },
    { key: 'survive', label: 'Win by lasting the clock', value: false },
    { key: 'intro', label: 'Instruction', value: 'GO!' },
    { key: 'name', label: 'Chapter name', value: 'Chapter' },
    { key: 'clock', label: 'Story clock', value: '11:48 PM' },
  ];
  const cards = CHAPTERS.map((c) => ({ clock: c.clock, title: `Chapter ${c.n} · ${c.name}`, text: c.card }));
  const story = newScript('Story card', 'developer', storySource(cards));
  story.steps = ['Reads "chapter" and shows its clock, title and story line; the clock\'s minute hand ticks one minute on.', 'Kiko runs over the rooftops while you read; a tap starts the chapter (scene Ch1..Ch12).'];
  const map = newScript('Chapter map', 'developer', MAP_SOURCE);
  map.steps = ['Colours each stop by its stars (gold = 3, cyan = cleared, pink = to play, dark = locked) and writes the stars under it.', 'Kiko stands on the next stop to play. Tap an open stop to play it; a locked one shakes.'];
  const title = newScript('Title show', 'developer', TITLE_SOURCE);
  title.steps = ['Kiko runs over the rooftops; sparkles pop in the sky.', 'Adds up the stars and sets the chapter "Play story" continues from.'];
  const ending = newScript('Ending show', 'developer', ENDING_SOURCE);
  ending.steps = ['Fireworks over the city; Kiko jumps for joy.', 'Adds up all stars for the screen.'];
  const games = CHAPTERS.map((c) => {
    const s = newScript(c.scriptName, 'developer', chapterSource(c));
    s.steps = c.steps;
    return s;
  });
  const feedRun = newScript('Feed run', 'developer', FEED_RUN_SOURCE);
  feedRun.steps = ["Only in a game feed's run: keeps the run's score over the chapters of the chain.", 'A chapter won with more to come moves on to the next one; a loss or the last chapter ends the run.'];
  p.scripts = [director, story, map, title, ending, ...games, feedRun];

  // ---- screens ----
  const hud = newScreen('Chapter HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{chClock}', anchor: 'top', align: 'left', size: 'small', color: C.amber }),
    el({ type: 'text', text: '{chTitle}', anchor: 'top', align: 'left' }),
    el({ type: 'bar', bind: 'timeLeft', maxVar: 'timeMax', anchor: 'top', align: 'center', color: C.cyan }),
    el({ type: 'text', text: '{goal}', anchor: 'top', align: 'center', size: 'small', color: '#BFF8FF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '{secs}s', anchor: 'top', align: 'right', size: 'small', color: C.amber }),
  ];
  const bossHud = newScreen('Boss HUD', 'hud');
  bossHud.elements = [
    el({ type: 'text', text: 'GRUMBLE CLOUD', anchor: 'bottom', size: 'small', color: '#CFC2FF' }),
    el({ type: 'bar', bind: 'bossHp', maxVar: 'bossMax', anchor: 'bottom', color: C.pink }),
  ];
  const won = { name: 'outcome', op: 'eq', value: 'win' } as const;
  const lost = { name: 'outcome', op: 'eq', value: 'lose' } as const;
  const result = newScreen('Result', 'overlay');
  result.pausesGame = false;
  result.background = 'rgba(11,8,32,0.78)';
  result.elements = [
    el({ type: 'text', text: '{chClock} · {chTitle}', anchor: 'center', size: 'small', color: '#CFC2FF' }),
    el({ type: 'text', text: 'CLEAR!', anchor: 'center', size: 'huge', color: C.lime, showWhen: won }),
    el({ type: 'text', text: 'SO CLOSE!', anchor: 'center', size: 'huge', color: C.pink, showWhen: lost }),
    el({ type: 'text', text: '{starText}', anchor: 'center', size: 'huge', color: C.amber, showWhen: won }),
    el({ type: 'text', text: '{why}', anchor: 'center', showWhen: lost }),
    el({ type: 'text', text: 'Score {score} · best {best}', anchor: 'center', showWhen: won }),
    el({ type: 'text', text: 'NEW BEST!', anchor: 'center', size: 'small', color: C.amber, showWhen: { name: 'newBest', op: 'eq', value: true } }),
    el({ type: 'button', text: 'Next chapter ▶', anchor: 'center', size: 'big', showWhen: { name: 'nav', op: 'eq', value: 'next' }, actions: [act('hideScreen', { screen: 'Result' }), act('playSound', { preset: 'select' }), act('addVar', { name: 'chapter', value: 1 }), act('goToScene', { scene: 'Story' })] }),
    el({ type: 'button', text: 'Midnight ▶', anchor: 'center', size: 'big', showWhen: { name: 'nav', op: 'eq', value: 'finale' }, actions: [act('hideScreen', { screen: 'Result' }), act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Ending' })] }),
    el({ type: 'button', text: 'Try again', anchor: 'center', size: 'big', showWhen: lost, actions: [act('hideScreen', { screen: 'Result' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Skip ▶', anchor: 'center', style: 'ghost', showWhen: { name: 'nav', op: 'eq', value: 'skip' }, actions: [act('hideScreen', { screen: 'Result' }), act('addVar', { name: 'chapter', value: 1 }), act('goToScene', { scene: 'Story' })] }),
    el({ type: 'button', text: 'Replay', anchor: 'center', style: 'ghost', showWhen: won, actions: [act('hideScreen', { screen: 'Result' }), act('restartScene')] }),
    el({ type: 'button', text: 'Chapters', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Result' }), act('goToScene', { scene: 'Map' })] }),
    el({ type: 'text', text: '{autoNote}', anchor: 'center', size: 'small', color: '#BFF8FF', showWhen: won }),
  ];
  const pause = newScreen('Pause', 'overlay');
  pause.pausesGame = true;
  pause.background = 'rgba(11,8,32,0.84)';
  pause.elements = [
    el({ type: 'text', text: 'Paused', anchor: 'center', size: 'huge' }),
    el({ type: 'text', text: '{chClock} · {chTitle}', anchor: 'center', size: 'small', color: '#CFC2FF' }),
    el({ type: 'button', text: 'Resume', anchor: 'center', size: 'big', actions: [act('hideScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: 'Restart', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] }),
    el({ type: 'button', text: 'Chapters', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Map' })] }),
  ];
  const titleScreen = newScreen('Title screen', 'hud');
  titleScreen.elements = [
    el({ type: 'text', text: '12 MINUTES TO MIDNIGHT', anchor: 'top', size: 'small', color: C.cyan }),
    el({ type: 'text', text: 'MIDNIGHT', anchor: 'top', size: 'huge' }),
    el({ type: 'text', text: 'PARCEL', anchor: 'top', size: 'huge', color: C.pink }),
    el({ type: 'button', text: '▶  Play story', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('setVar', { name: 'story', value: true }), act('goToScene', { scene: 'Story' })] }),
    el({ type: 'button', text: 'Chapters', anchor: 'bottom', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('goToScene', { scene: 'Map' })] }),
    el({ type: 'text', text: '★ {totalStars} / 36 · 12 touch mini-games', anchor: 'bottom', size: 'small', color: C.amber }),
  ];
  const mapScreen = newScreen('Map screen', 'hud');
  mapScreen.elements = [
    el({ type: 'button', text: '‹ Title', anchor: 'top', align: 'left', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('goToScene', { scene: 'Title' })] }),
    el({ type: 'text', text: 'LUMEN CITY', anchor: 'top', align: 'center', size: 'big' }),
    el({ type: 'text', text: 'Tap a stop to play it', anchor: 'top', align: 'center', size: 'small', color: '#CFC2FF' }),
    el({ type: 'text', text: '★ {totalStars}/36', anchor: 'top', align: 'right', color: C.amber }),
    el({ type: 'button', text: '▶  Story from stop {chapter}', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('setVar', { name: 'story', value: true }), act('goToScene', { scene: 'Story' })] }),
  ];
  const storyScreen = newScreen('Story screen', 'hud');
  storyScreen.elements = [
    el({ type: 'text', text: '{cardClock}', anchor: 'top', align: 'center', size: 'huge', color: C.amber }),
    el({ type: 'text', text: '{cardTitle}', anchor: 'top', align: 'center', size: 'big' }),
    el({ type: 'text', text: '{cardText}', anchor: 'bottom', color: '#E9E3FF' }),
    el({ type: 'text', text: '{cardHint}', anchor: 'bottom', size: 'big', color: C.cyan }),
  ];
  const endingScreen = newScreen('Ending screen', 'hud');
  endingScreen.elements = [
    el({ type: 'text', text: '12:00 AM', anchor: 'top', size: 'huge', color: C.amber }),
    el({ type: 'text', text: 'DELIVERED!', anchor: 'top', size: 'huge', color: C.lime }),
    el({ type: 'text', text: 'Happy 90th birthday, Grandma Ume!', anchor: 'top' }),
    el({ type: 'text', text: '★ {totalStars} / 36 stars', anchor: 'bottom', size: 'big', color: C.amber }),
    el({ type: 'button', text: 'Chapters', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Map' })] }),
    el({ type: 'button', text: 'Title', anchor: 'bottom', style: 'ghost', actions: [act('goToScene', { scene: 'Title' })] }),
  ];
  p.screens = [hud, bossHud, result, pause, titleScreen, mapScreen, storyScreen, endingScreen];

  // ---- chapters ----
  const chapterScenes = CHAPTERS.map((c, i) => {
    const s = nightScene(`Ch${c.n}`, art, c.bg);
    s.about = `Chapter ${c.n}, "${c.name}" (${c.clock}): ${c.gesture}. ${c.steps.join(' ')}`;
    const dir = group('Director', [0, 0, 0], { about: 'Runs the chapter frame: instruction, clock, result, stars, saving, story chain.' });
    dir.behaviours = [newBehaviour('script', director.id, director.name, { chapter: c.n, time: c.time, survive: c.survive, intro: c.intro, name: c.name, clock: c.clock })];
    const objs = c.build(art);
    const gameObj = objs.find((o) => o.name === 'Game');
    if (!gameObj) throw new Error(`Chapter ${c.n} has no Game object`);
    gameObj.behaviours = [newBehaviour('script', games[i].id, games[i].name, {})];
    s.objects.push(...objs, ...banner(), dir);
    if (FEED_CHAIN.includes(c.n)) s.objects.push(group('Feed run', [0, 0, 0], { about: "Runs a game feed's chain of chapters (does nothing outside a feed).", behaviours: [newBehaviour('script', feedRun.id, feedRun.name, {})] }));
    if (c.n === 11) s.objects.find((o) => o.camera?.main)!.position = [0.5, 0, 10];
    s.hud = c.n === 12 ? [hud.id, bossHud.id] : [hud.id];
    s.rules = [rule('Save the result', 'chapter', [when('varChanged', { name: 'outcome' })], [act('save')], 'Stars and best score are kept the moment the chapter ends.')];
    return s;
  });

  // ---- title ----
  const titleScene = nightScene('Title', art);
  titleScene.about = 'The title: Kiko runs over the rooftops under the moon.';
  const tsky = group('Title skyline', [0, 0, 0], { ignoreTaps: true });
  titleScene.objects.push(...nightSky('Title', 3, [-2.2, 3.4, -4.6]), tsky);
  for (const s of skyline('Title', -3.8, -2, 4, { from: -6, to: 40, tall: 5 })) { s.parent = tsky.id; titleScene.objects.push(s); }
  titleScene.objects.push(
    quad('Roof line', [0, -4.4, -0.5], 12, 1.2, '#140C33', { ignoreTaps: true }),
    quad('Roof glow', [0, -3.82, -0.45], 12, 0.06, C.pink, { ignoreTaps: true }),
    kiko('Kiko', art, [0, -3.15, 0.5], 1.3, { about: 'Kiko the night courier.' }),
  );
  const logo = parcel('Logo parcel', [0, 1.4, 0.4], 1.6);
  titleScene.objects.push(...logo);
  titleScene.objects.push(group('Show', [0, 0, 0], { behaviours: [newBehaviour('script', title.id, title.name, {})] }));
  titleScene.hud = [titleScreen.id];

  // ---- map ----
  const mapScene = nightScene('Map', art, 'blocks');
  mapScene.about = 'The chapter select: twelve stops snake up through the city to Grandma\'s house.';
  const spots: Vec3[] = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) spots.push([(r % 2 ? 1 - c : c - 1) * 2.3, -5.0 + r * 2.55, 0]);
  for (let i = 0; i + 1 < spots.length; i++) {
    const [ax, ay] = spots[i], [bx, by] = spots[i + 1];
    const len = Math.hypot(bx - ax, by - ay), rot = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    mapScene.objects.push(quad(`Road ${i + 1}`, [(ax + bx) / 2, (ay + by) / 2, -0.3], len, 0.18, '#3B2E7A', { rot, ignoreTaps: true, batch: true }));
  }
  mapScene.objects.push(disc('Stop glow', [spots[0][0], spots[0][1], -0.05], 0.55, C.amber, { ignoreTaps: true, opacity: 0.45 }));
  CHAPTERS.forEach((c, i) => {
    const [x, y] = spots[i];
    const g = group(`Stop ${c.n}`, [x, y, 0], { about: `Map stop for chapter ${c.n}, ${c.name}.` });
    mapScene.objects.push(g,
      disc(`Stop ${c.n} ring`, [0, 0, 0], 0.55, '#FFFFFF', { parent: g.id }),
      disc(`Stop ${c.n} face`, [0, 0, 0.01], 0.46, C.pink, { parent: g.id }),
      words(`Stop ${c.n} number`, String(c.n), [0, 0, 0.03], 0.5, C.white, { parent: g.id }),
      pic(`Stop ${c.n} lock`, art.img('interface-lock'), [0, 0, 0.04], 0.5, { parent: g.id, hidden: true }),
      words(`Stop ${c.n} stars`, '', [0, -0.75, 0.03], 0.32, C.amber, { parent: g.id }),
      words(`Stop ${c.n} name`, c.name, [0, -1.05, 0.03], 0.24, '#CFC2FF', { parent: g.id }),
    );
  });
  const house = group('Grandma house', [0, 4.7, -0.2], { ignoreTaps: true, about: 'Grandma Ume\'s house: the end of the road.' });
  mapScene.objects.push(house,
    quad('House body', [0, 0, 0], 1.6, 1.1, '#5B2DD6', { parent: house.id }),
    quad('House roof', [0, 0.62, -0.01], 1.25, 1.25, C.pink, { parent: house.id, rot: 45 }),
    quad('House window', [-0.35, 0.05, 0.01], 0.38, 0.38, C.amber, { parent: house.id }),
    quad('House door', [0.35, -0.2, 0.01], 0.36, 0.7, '#2A1B5E', { parent: house.id }),
    words('House sign', 'GRANDMA UME', [0, -0.85, 0.02], 0.26, C.amber, { parent: house.id }),
    kiko('Map Kiko', art, [spots[0][0], spots[0][1] + 0.95, 0.6], 0.95, { ignoreTaps: true }, 'idle'),
    group('Map', [0, 0, 0], { behaviours: [newBehaviour('script', map.id, map.name, {})] }),
  );
  mapScene.hud = [mapScreen.id];

  // ---- story card ----
  const storyScene = nightScene('Story', art);
  storyScene.about = 'The card between chapters: a neon clock one minute closer to midnight, Kiko running over the rooftops, the story line.';
  const card = group('Card', [0, 1.7, 0], { ignoreTaps: true, about: 'The clock face; its hands show the chapter\'s minute.' });
  storyScene.objects.push(...nightSky('Story', 8, null), card,
    disc('Clock glow', [0, 0, -0.03], 1.95, '#3A1D7A', { parent: card.id }),
    disc('Clock rim', [0, 0, -0.02], 1.72, C.pink, { parent: card.id }),
    disc('Clock face', [0, 0, -0.01], 1.56, '#160D3C', { parent: card.id }));
  for (let h = 0; h < 12; h++) {
    const a = (h / 12) * Math.PI * 2;
    storyScene.objects.push(quad(`Tick ${h + 1}`, [Math.sin(a) * 1.32, Math.cos(a) * 1.32, 0], h % 3 ? 0.07 : 0.12, h % 3 ? 0.2 : 0.32, h === 0 ? C.amber : '#BFF8FF', { parent: card.id, rot: (-h * 30), batch: true }));
  }
  const hourHand = group('Hour hand', [0, 0, 0.01], { parent: card.id });
  const minuteHand = group('Minute hand', [0, 0, 0.02], { parent: card.id });
  storyScene.objects.push(hourHand, quad('Hour hand bar', [0, 0.38, 0], 0.14, 0.8, C.white, { parent: hourHand.id }),
    minuteHand, quad('Minute hand bar', [0, 0.6, 0], 0.09, 1.25, C.cyan, { parent: minuteHand.id }),
    disc('Clock pin', [0, 0, 0.03], 0.1, C.amber, { parent: card.id }));
  const ssky = group('Card skyline', [0, 0, 0], { ignoreTaps: true });
  storyScene.objects.push(ssky);
  for (const s of skyline('Card', -3.2, -2, 9, { from: -6, to: 34, tall: 3.2 })) { s.parent = ssky.id; storyScene.objects.push(s); }
  const runner = kiko('Kiko', art, [-0.4, -2.55, 0.5], 1.3, { ignoreTaps: true });
  storyScene.objects.push(
    quad('Card roof', [0, -3.7, -0.5], 12, 1.0, '#140C33', { ignoreTaps: true }),
    quad('Card roof glow', [0, -3.22, -0.45], 12, 0.06, C.cyan, { ignoreTaps: true }),
    quad('Card text panel', [0, -6.1, 0.8], 9, 4.2, '#0B0820', { ignoreTaps: true }),
    runner,
    ...parcel('Card parcel', [0.42, 0.02, 0.05], 0.42, { parent: runner.id, ignoreTaps: true }),
    group('Story', [0, 0, 0], { behaviours: [newBehaviour('script', story.id, story.name, { minutesFrom: 48 })] }),
  );
  storyScene.hud = [storyScreen.id];

  // ---- ending ----
  const endScene = nightScene('Ending', art);
  endScene.about = 'Midnight: the parcel is delivered. Fireworks over the city.';
  endScene.objects.push(...nightSky('End', 5, [2.5, 3.3, -4.6]), ...skyline('End', -4.6, -2, 7, { tall: 5, windows: 0.4 }));
  const win = group('Grandma window', [0, -2.4, -0.4], { ignoreTaps: true });
  endScene.objects.push(win,
    quad('Window frame', [0, 0, 0], 3.0, 2.4, '#5B2DD6', { parent: win.id }),
    quad('Window light', [0, 0, 0.01], 2.6, 2.0, '#FFE3A0', { parent: win.id }),
    quad('Window bar', [0, 0, 0.02], 0.1, 2.0, '#5B2DD6', { parent: win.id }),
    words('Window 90', '90', [0, 0.1, 0.03], 1.1, C.pink, { parent: win.id }),
    quad('Street', [0, -5.2, -0.3], 12, 2.4, '#140C33', { ignoreTaps: true }),
    quad('Street glow', [0, -4.02, -0.28], 12, 0.06, C.amber, { ignoreTaps: true }),
    kiko('Kiko', art, [-1.3, -3.35, 0.5], 1.4, { ignoreTaps: true }, 'jump'),
    ...parcel('Ending parcel', [0.9, -3.55, 0.5], 1.0, { ignoreTaps: true }),
  );
  for (let i = 0; i < 5; i++) {
    const x = -2.8 + i * 1.4;
    endScene.objects.push(quad(`Balloon string ${i + 1}`, [x, 0.55, -0.35], 0.03, 1.4, '#FFFFFF', { ignoreTaps: true, batch: true }),
      disc(`Balloon ${i + 1}`, [x, 1.5, -0.3], 0.42, [C.pink, C.cyan, C.amber, C.lime, C.purple][i], { ignoreTaps: true }));
  }
  endScene.objects.push(group('Show', [0, 0, 0], { behaviours: [newBehaviour('script', ending.id, ending.name, {})] }));
  endScene.hud = [endingScreen.id];
  endScene.rules = [rule('Save', 'ending', [when('sceneStart')], [act('save')])];

  p.scenes = [titleScene, mapScene, storyScene, ...chapterScenes, endScene];
  p.start = titleScene.id;
  return p;
}
