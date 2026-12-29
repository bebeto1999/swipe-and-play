/**
 * "Ready to publish?": how polished a feed game looks, as ADVICE. The owner's polish plan, point 3
 * (2026-12-09): polished games without forcing creators. Nothing here stops a build, a publish or the
 * review, with ONE exception since 2026-12-14 (the owner: "you can only publish if all the conditions are
 * filled"): a game whose run never ends (endsRuns, the first half of the `ending` check) cannot be
 * published from the Studio and is refused by the review. Broken or unsafe games are refused by the
 * review's own checks (sap-verify.ts, the words, the pictures), exactly as before.
 *
 * Written once and used by both sides: the studio's publish step shows it before the creator uploads
 * (apps/studio Publish.tsx, `estimateFeedBytes` for the size), and the review job on the owner's server
 * computes it again from the build it checked (tools/review review.ts, the build's real bytes) and
 * stores `readinessRecord(...)` with the published game (public.games.readiness).
 *
 * Only what the project or the build says for sure. The checks, in order:
 *   light         the build and the game's own song download in under READY_MAX_BYTES (5 MB, without the shared engine);
 *   portrait      made for a phone held upright: orientation portrait or any (not landscape);
 *   sound         any sound: a song of ours, an audio file or a sound object, a Play a sound action, a built-in
 *                 behaviour that plays one (SOUND_BUILTINS), or a script calling game.sound() / note();
 *   ending        a run ends (a results scene or screen of the feed settings, End the run,
 *                 game.feed.over(): endsRuns) AND it keeps a score (a score variable, game.feed.score()
 *                 or a score given to over / End the run). Its advice is in plain words, never code;
 *   instructions  the play scene says what to do: a phrase that starts with an action word ("Tap to
 *                 jump"), or the title, in its HUD, a screen its start shows, its world text, a start
 *                 pop-up or a string of its scripts;
 *   title         a real title: at least 3 letters, not a default ("My game", "Untitled", "... copy");
 *   cover         a cover picture: the game's icon names one of its images.
 * Left out because the build cannot tell for sure: whether the game is fun or fair, how long a run
 * really lasts, whether it runs smoothly on a phone, and words a script puts together while it runs
 * (a game that shows its instructions only so is told to add a line: advice, never a block).
 *
 * Score: the share of checks that hold, 0 to 100 (each check weighs the same). Passed: a score of at
 * least READY_PASS_SCORE (70): with the seven checks, five of them.
 */
import type { Project, Rule, Scene, Screen } from '../core/schema';
import { feedStarts, scoreVarOf } from '../runtime/feed';
import { songInfo } from '../library/song-info';
import { songById, songsNamedIn } from '../library/songs';
import { usedAssetIds } from './assets';
import { stringLiterals } from './sap-review';
import { jsonBytes } from './sizes';
import { endsRuns, noEndingText } from './swipeandplay';

export const READINESS_IDS = ['light', 'portrait', 'sound', 'ending', 'instructions', 'title', 'cover'] as const;
export type ReadinessId = (typeof READINESS_IDS)[number];

export interface ReadinessCheck {
  id: ReadinessId;
  ok: boolean;
  /** What the check is about, as the checklist names it ("Loads light"). */
  label: string;
  /** One plain line: what is good, or what to do. */
  advice: string;
}

export interface Readiness {
  /** 0 to 100: the share of checks that hold. */
  score: number;
  /** score >= READY_PASS_SCORE. */
  passed: boolean;
  checks: ReadinessCheck[];
}

/** What the review stores with a published game (public.games.readiness): no words, only ids. */
export interface ReadinessRecord {
  score: number;
  passed: boolean;
  checks: Array<{ id: string; ok: boolean }>;
}

/** What a feed build and its song may weigh and still load light (the shared engine left out: the feed caches it). */
export const READY_MAX_BYTES = 5 * 1024 * 1024;
/** The lowest score that passes. */
export const READY_PASS_SCORE = 70;
/** The shortest real title (letters and digits). */
export const READY_TITLE_MIN = 3;
/** Names the studio gives a game before its creator does (compared lower case, spaces collapsed). */
export const DEFAULT_TITLES: readonly string[] = ['game', 'my game', 'my 2d game', 'my 3d game', 'new game', 'untitled', 'untitled game', 'test', 'test game'];

/**
 * The built-in behaviours that play a sound by themselves (runtime/builtins.ts and builtins-more.ts:
 * game.sound() in their code). test/readiness.test.ts keeps this list equal to the engine's.
 */
export const SOUND_BUILTINS: ReadonlySet<string> = new Set([
  'projectile', 'tapJump', 'lifetime', 'health', 'damager', 'collectible', 'bouncePad', 'laneSwipe', 'swipeDash', 'timedAction', 'hitReact', 'countdown',
  'shooter', 'kickable', 'breakable', 'tapAction', 'teleporter', 'checkpoint', 'goal', 'gridStep', 'gravityFlip', 'flapFly', 'firstPerson',
]);

/**
 * Words that tell a player what to do. Score, best, level, time and the like are left out: a HUD shows
 * them without saying what to do.
 */
const ACTION_WORDS = new Set([
  'tap', 'click', 'swipe', 'drag', 'hold', 'press', 'touch', 'slide', 'flick', 'release', 'let', 'pull', 'aim', 'shoot', 'throw', 'dodge',
  'avoid', 'catch', 'collect', 'match', 'jump', 'hop', 'steer', 'stack', 'pop', 'move', 'tilt', 'draw', 'guess', 'find', 'reach', 'keep',
  'help', "don't", 'dont', 'try', 'pick', 'choose', 'answer', 'merge', 'join', 'connect', 'cross', 'escape', 'survive', 'protect', 'defend',
  'build', 'grab', 'kick', 'fly', 'flap', 'rotate', 'spin', 'push', 'sort', 'fill', 'place', 'drop', 'land', 'get', 'make', 'save', 'stop',
  'clear', 'swap', 'follow', 'launch', 'bounce', 'roll', 'climb', 'break', 'smash', 'serve', 'remember', 'select', 'turn', 'ease', 'hit',
]);

const lower = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const mb = (bytes: number) => `${(Math.max(0.1, Math.round((bytes / 1048576) * 10) / 10)).toFixed(1)} MB`;

const lettersOf = (s: string) => lower(s.replace(/[^\p{L}\p{N}]+/gu, ' '));

/**
 * Whether one line a player reads says what to do: the title itself, or a phrase of two words or more
 * (apart by spaces: "fly-hover" or "JUMP_V" is a name) that starts with an action word ("Tap to jump",
 * "Drag anywhere to steer · let go to shoot"). The `{variable}` parts are left out, so "Score {score}"
 * or "Keep {hp}/20" say nothing.
 */
export function saysWhatToDo(text: unknown, title = ''): boolean {
  if (typeof text !== 'string') return false;
  const plain = text.replace(/\{[^}]*\}/g, ' ');
  if (lettersOf(title) && lettersOf(plain) === lettersOf(title)) return true;
  return plain.split(/[·•|\n.!?;:]+/).some((part) => {
    const words = part.trim().split(/\s+/).filter((w) => /\p{L}/u.test(w));
    return words.length >= 2 && ACTION_WORDS.has(words[0].toLowerCase().replace(/[^\p{L}']/gu, ''));
  });
}

/** Whether a title is the creator's own: at least READY_TITLE_MIN letters or digits, not a default, not "<name> copy". */
export function isRealTitle(title: string): boolean {
  const t = lower(title);
  if ((t.match(/[\p{L}\p{N}]/gu) ?? []).length < READY_TITLE_MIN) return false;
  if (DEFAULT_TITLES.includes(t) || / copy$/.test(t)) return false;
  return !/^(my (2d |3d )?game|untitled|new game) ?\d*$/.test(t);
}

const findScene = (p: Project, ref: string): Scene | undefined => p.scenes.find((s) => s.id === ref) ?? p.scenes.find((s) => s.name === ref);
const findScreen = (p: Project, ref: string): Screen | undefined => p.screens.find((s) => s.id === ref) ?? p.screens.find((s) => s.name === ref);
const scriptCode = (p: Project) => p.scripts.map((s) => `${s.source}\n${s.compiled ?? ''}`);
const actions = (rules: readonly Rule[]) => rules.flatMap((r) => r.then);

/** Any sound the game can make. */
export function hasSound(p: Project): boolean {
  if (songsNamedIn(p).some((id) => songById(id))) return true;
  const used = usedAssetIds(p);
  if (p.assets.some((a) => a.kind === 'audio' && used.has(a.id))) return true;
  for (const s of p.scenes) {
    if (s.objects.some((o) => !!o.sound || o.behaviours.some((b) => b.kind === 'builtin' && SOUND_BUILTINS.has(b.ref)))) return true;
    if (actions(s.rules).some((a) => a.type === 'playSound')) return true;
  }
  if (p.screens.some((sc) => sc.elements.some((e) => (e.actions ?? []).some((a) => a.type === 'playSound')))) return true;
  return scriptCode(p).some((code) => /\.\s*(?:sound|note)\s*\(/.test(code));
}

/** A score the feed can show: a score variable, game.feed.score(), or a score given to over() or End the run. */
export function keepsScore(p: Project): boolean {
  if (scoreVarOf(p)) return true;
  if (p.scenes.some((s) => actions(s.rules).some((a) => a.type === 'endRun' && !!a.params.score))) return true;
  return scriptCode(p).some((code) => /\bfeed\s*\.\s*score\s*\(/.test(code) || /\bfeed\s*\.\s*over\s*\(\s*[^)\s]/.test(code));
}

/** The lines a player can read when a run starts: the play scene's HUD, screens its start shows, world text, start pop-ups, its scripts' strings. */
export function startTexts(p: Project): string[] {
  const scene = findScene(p, feedStarts(p).play.scene);
  if (!scene) return [];
  const out: string[] = [];
  const screens = new Set<Screen>();
  const addScreen = (ref: unknown) => { const sc = typeof ref === 'string' ? findScreen(p, ref) : undefined; if (sc) screens.add(sc); };
  for (const ref of scene.hud) addScreen(ref);
  for (const r of scene.rules) {
    if (!r.when.some((c) => c.type === 'sceneStart')) continue;
    for (const a of r.then) {
      if (a.type === 'showScreen') addScreen(a.params.screen);
      if (a.type === 'popText' && typeof a.params.text === 'string') out.push(a.params.text);
    }
  }
  const scripts = new Set<string>();
  for (const o of scene.objects) {
    if (o.text?.text && !o.text.bind) out.push(o.text.text);
    if (o.kind === 'screen') addScreen(o.screen);
    for (const b of o.behaviours) if (b.kind === 'script') scripts.add(b.ref);
  }
  for (const sc of screens) for (const e of sc.elements) if (e.type === 'text' && e.text) out.push(e.text);
  // The strings of the play scene's scripts (popText, labels they draw), never a name the game uses as a reference.
  const names = referenceNames(p);
  for (const s of p.scripts) {
    if (!scripts.has(s.id)) continue;
    for (const text of [...stringLiterals(s.source), ...(s.compiled ? stringLiterals(s.compiled) : [])]) if (!names.has(text.trim())) out.push(text);
  }
  return out;
}

/** The names a project refers to things by (objects, tags, scenes, screens, variables, assets, scripts): never words for players. */
function referenceNames(p: Project): Set<string> {
  const names = new Set<string>();
  for (const s of p.scenes) {
    names.add(s.name);
    for (const o of s.objects) { names.add(o.name); for (const t of o.tags) names.add(t); }
  }
  for (const x of [...p.screens, ...p.variables, ...p.assets, ...p.scripts]) names.add(x.name);
  return names;
}

/** The build's bytes as the studio can tell before building it: the files the game uses and its data, not the shared engine. */
export function estimateFeedBytes(p: Project): number {
  const used = usedAssetIds(p);
  const assets = p.assets.reduce((n, a) => n + (used.has(a.id) ? a.bytes || 0 : 0), 0);
  const scripts = p.scripts.reduce((n, s) => n + (s.compiled ?? s.source).length, 0);
  return assets + jsonBytes(p) + scripts;
}

export interface ReadinessOptions {
  /** The build's bytes: measured by the review, `estimateFeedBytes` in the studio. The song is not in the build; `readiness` adds it. */
  bytes: number;
}

/** The checklist for a project (the review passes the project read out of the build). Pure. */
export function readiness(p: Project, opts: ReadinessOptions): Readiness {
  const title = (p.name || '').trim();
  const ends = endsRuns(p);
  const score = keepsScore(p);
  const iconAsset = p.settings.icon ? p.assets.find((a) => a.id === p.settings.icon) : undefined;
  const bytes = opts.bytes + (songInfo(p.settings.music?.song)?.bytes ?? 0);
  const checks: ReadinessCheck[] = [
    bytes <= READY_MAX_BYTES
      ? { id: 'light', ok: true, label: 'Loads light', advice: `About ${mb(bytes)} to download: it opens fast.` }
      : { id: 'light', ok: false, label: 'Loads light', advice: `About ${mb(bytes)} to download: under ${mb(READY_MAX_BYTES)} opens fast on a phone. Use smaller pictures and sounds, or remove what the game does not use.` },
    p.settings.orientation !== 'landscape'
      ? { id: 'portrait', ok: true, label: 'Made for a phone held upright', advice: 'Made for a phone held upright, as the feed is.' }
      : { id: 'portrait', ok: false, label: 'Made for a phone held upright', advice: 'Set the game to portrait in Settings: the feed is a phone held upright, so a landscape game plays small.' },
    hasSound(p)
      ? { id: 'sound', ok: true, label: 'Has sound', advice: 'It has sound.' }
      : { id: 'sound', ok: false, label: 'Has sound', advice: 'Choose a song (Music in Assets), or add a sound on taps, hits or points (Play a sound in Logic): it makes the game feel alive.' },
    ends && score
      ? { id: 'ending', ok: true, label: 'Has an ending and a score', advice: 'A run ends with a score the feed can show.' }
      : { id: 'ending', ok: false, label: 'Has an ending and a score', advice: !ends && !score
        ? `${noEndingText(p)} And keep a score: a number variable called score.`
        : !ends
          ? noEndingText(p)
          : 'Keep a score: a number variable called score lets the feed show how a run went.' },
    startTexts(p).some((t) => saysWhatToDo(t, title))
      ? { id: 'instructions', ok: true, label: 'Says what to do', advice: 'The start says what to do.' }
      : { id: 'instructions', ok: false, label: 'Says what to do', advice: 'Say what to do when a run starts: a short line on the play screen, such as "Tap to jump".' },
    isRealTitle(title)
      ? { id: 'title', ok: true, label: 'Has a real title', advice: `Its title is ${title}.` }
      : { id: 'title', ok: false, label: 'Has a real title', advice: `Give it a title of its own, at least ${READY_TITLE_MIN} letters (not "My game").` },
    iconAsset?.kind === 'image'
      ? { id: 'cover', ok: true, label: 'Has a cover picture', advice: `${iconAsset.name} is its cover picture.` }
      : { id: 'cover', ok: false, label: 'Has a cover picture', advice: 'Add a cover picture: make one from the first letter (the icon check above), or pick one of your images.' },
  ];
  const held = checks.filter((c) => c.ok).length;
  const points = Math.round((held / checks.length) * 100);
  return { score: points, passed: points >= READY_PASS_SCORE, checks };
}

/** What the review stores: the score, passed and each check's id and ok (the words stay in the studio). */
export function readinessRecord(r: Readiness): ReadinessRecord {
  return { score: r.score, passed: r.passed, checks: r.checks.map((c) => ({ id: c.id, ok: c.ok })) };
}
