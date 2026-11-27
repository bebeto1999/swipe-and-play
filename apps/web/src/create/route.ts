/**
 * Where the Create screens live (step 35): `/?create=1` (your games and New game), `&new=1` (pick a
 * template), `&draft=<id>` (the editor), `&draft=<id>&test=1` (the draft full-screen in play mode, like a
 * feed card); step 39: `&stats=<id>` (the game's stats); step 41: `&submit=1` (Submit a game). Reached from the profile's Create pill (the phone's top bar stays two entries wide). Plain
 * TS: the app reads it without loading the editor's chunk (which carries the templates and zod).
 */
export const CREATE_PARAM = 'create';
export const CREATE_NEW_PARAM = 'new';
export const CREATE_DRAFT_PARAM = 'draft';
export const CREATE_TEST_PARAM = 'test';
/** Dev and design-lint builds only: `&seed=<template>` keeps a draft `seed-<template>` (the lint renders the list and the editor). */
export const CREATE_SEED_PARAM = 'seed';
/** Step 36, dev and design-lint builds only: `&photo=seed` opens the editor's photo tool on a drawn picture (an adult account's draft). */
export const PHOTO_SEED_PARAM = 'photo';
/** v1.2 step 1, dev and design-lint builds only: `&publish=seed` gives the seeded drafts each publish state (Checking, Live, Clip ready, Not published). */
export const PUBLISH_SEED_PARAM = 'publish';
/** v1.2 step 4, dev and design-lint builds only: `&paint=seed` keeps a painted runner draft `seed-painted` (two painted levels, rule cards; the lint renders the painter open). */
export const PAINT_SEED_PARAM = 'paint';
/** v1.2 step 5, dev and design-lint builds only: `&part=seed` opens the editor preview's sheet on the draft's first part (the lint renders it). */
export const PART_SEED_PARAM = 'part';
/** v1.2 step 6, dev and design-lint builds only: `&draw=seed` opens the editor's pixel tool on the first picture slot with a drawn sample (the lint renders it). */
export const DRAW_SEED_PARAM = 'draw';
/** v2.0 step 2, dev and design-lint builds only: `&feel=seed` opens the editor's Feel sheet (the feel words over the paused game; the lint renders it). */
export const FEEL_SEED_PARAM = 'feel';
/** Step 39: `&stats=<id>` (a game's stats, from its row in Your games). */
export const CREATE_STATS_PARAM = 'stats';
/** Step 41: `&submit=1` (Submit a game: your submissions, and the upload form for accounts of 16 and over). */
export const CREATE_SUBMIT_PARAM = 'submit';
/** v2.0 step 14: `&studio=1` (Studio behind Your games' More door: its games, a starter deck, a Lite game to open). */
export const STUDIO_PARAM = 'studio';
/** v2.0 step 14: `&studio=1&deck=<id>` (Studio's world on that game; `&test=1` plays it full-screen on the v2 runtime). */
export const STUDIO_DECK_PARAM = 'deck';
/** v2.0 step 14, dev and design-lint builds only: `&tray=seed` opens the hero's sticker tray, `&dials=seed` the dials (the lint renders them). */
export const TRAY_SEED_PARAM = 'tray';
export const DIALS_SEED_PARAM = 'dials';
/** v2.0 step 14b, dev and design-lint builds only: \`&rule=seed\` opens the rule sheet for the hero and the next thing (a pinch), \`&teach=seed\` the hero's teach sheet; since step 17 \`&teach=react\` the teach sheet with Record a reaction picked. */
export const RULE_SEED_PARAM = 'rule';
export const TEACH_SEED_PARAM = 'teach';
/**
 * v2.0 step 14c, dev and design-lint builds only: the deck row's sheets, `&addcard=seed` (Add a card), `&cardsheet=seed` (the
 * first card's sheet), `&rules=seed` (its rule cards), `&moment=seed` (its first rule card's WHEN and THEN), `&modes=seed`
 * (the first moded thing's first mode).
 */
export const DECK_SEED_PARAM = { add: 'addcard', card: 'cardsheet', rules: 'rules', moment: 'moment', mode: 'modes' } as const;
/** v2.0 step 14d, dev and design-lint builds only: `&copy=seed` opens Copy to another game for the hero (with a second seeded game to copy into); `&publish=seed` in Studio's world shows a refused name under Publish. */
export const COPY_SEED_PARAM = 'copy';
/** v2.0 step 14: Studio's home rows as links: `&start=<starter>` makes a game from a starter, `&open=<id>` opens a Lite game (each once, in place). */
/** v2.0 step 15: the Brick Maker's and the brick shelf's dev and lint seeds (`&brick=seed`, `&shelf=seed`). */
export const BRICK_SEED_PARAM = 'brick';
export const SHELF_SEED_PARAM = 'shelf';
/** v2.0 step 16: the Hero tray's dev and lint seed (`&picture=seed`: the hero's picture sheet with a seeded drawing) and the shelf's report (`&shelfreport=seed`, with `&shelf=seed`). */
export const PICTURE_SEED_PARAM = 'picture';
export const SHELF_REPORT_SEED_PARAM = 'shelfreport';
/** v2.0 step 21: the Progress sheet's dev and lint seed (`&progress=seed`). */
export const PROGRESS_SEED_PARAM = 'progress';
/** v2.0 step 21b: the Studio tier sheet's dev and lint seed (`&tier=seed`). */
export const TIER_SEED_PARAM = 'tier';
/** v2.0 step 21c: the Export as HTML5 sheet's dev and lint seed (`&export=seed`). */
export const EXPORT_SEED_PARAM = 'export';
export const STUDIO_START_PARAM = 'start';
export const STUDIO_OPEN_PARAM = 'open';
/** v2.0 step 22: `&remix=<game id>` makes a remix of that game (a card's Remix door), once, in place; `&remixseed=game` or `=brick` (dev and lint builds) a seeded remix of a game or a brick. */
export const STUDIO_REMIX_PARAM = 'remix';
export const REMIX_SEED_PARAM = 'remixseed';
/**
 * v2.0 step 28: Lite as three questions on a Studio draft: `&lite=<deck id>&q=<step>` (`hero`, `play`, `look`, then `try` and
 * `publish`); `&lite=new` opens Lite on the game the root handed over (made as it opens, the address replaced with its id).
 */
export const LITE_PARAM = 'lite';
export const LITE_STEP_PARAM = 'q';
export const LITE_NEW_ID = 'new';
export const LITE_QUESTIONS = ['hero', 'play', 'look'] as const;
export type LiteQuestion = (typeof LITE_QUESTIONS)[number];
export type LiteStep = LiteQuestion | 'try' | 'publish';
export const LITE_STEPS: readonly LiteStep[] = [...LITE_QUESTIONS, 'try', 'publish'];
export const isLiteStep = (value: unknown): value is LiteStep => typeof value === 'string' && (LITE_STEPS as readonly string[]).includes(value);
/** Every parameter the Create screens use (the app drops them all when it leaves). */
export const CREATE_PARAMS = [CREATE_PARAM, CREATE_NEW_PARAM, CREATE_DRAFT_PARAM, CREATE_TEST_PARAM, PHOTO_SEED_PARAM, CREATE_STATS_PARAM, CREATE_SUBMIT_PARAM, PUBLISH_SEED_PARAM, PAINT_SEED_PARAM, PART_SEED_PARAM, DRAW_SEED_PARAM, FEEL_SEED_PARAM, STUDIO_PARAM, STUDIO_DECK_PARAM, TRAY_SEED_PARAM, DIALS_SEED_PARAM, RULE_SEED_PARAM, TEACH_SEED_PARAM, ...Object.values(DECK_SEED_PARAM), COPY_SEED_PARAM, BRICK_SEED_PARAM, SHELF_SEED_PARAM, PICTURE_SEED_PARAM, SHELF_REPORT_SEED_PARAM, PROGRESS_SEED_PARAM, TIER_SEED_PARAM, EXPORT_SEED_PARAM, STUDIO_START_PARAM, STUDIO_OPEN_PARAM, STUDIO_REMIX_PARAM, REMIX_SEED_PARAM, LITE_PARAM, LITE_STEP_PARAM] as const;

export const CREATE_HREF = `/?${CREATE_PARAM}=1`;
/** The profile's entry. */
export const CREATE_ENTRY = 'Create';
export const BACK_TO_PROFILE_FROM_CREATE = 'Back to your profile';

export type CreateView =
  | { kind: 'home' }
  | { kind: 'pick' }
  | { kind: 'edit'; id: string }
  | { kind: 'test'; id: string }
  | { kind: 'stats'; id: string }
  | { kind: 'submit' }
  // v2.0 step 14: Studio (its home, its world on a game, that game played full-screen on the v2 runtime).
  | { kind: 'studio' }
  | { kind: 'studio-edit'; id: string }
  | { kind: 'studio-test'; id: string }
  // v2.0 step 28: Lite as three questions on a Studio draft (its three questions, Play it once, the publish screen).
  | { kind: 'lite'; id: string; step: LiteStep };

/** Whether the URL asks for the Create screens. */
export const createWanted = (search: string): boolean => new URLSearchParams(search).get(CREATE_PARAM) === '1';

/** The Create screen a URL names. */
export function createViewOf(search: string): CreateView {
  const query = new URLSearchParams(search);
  const stats = query.get(CREATE_STATS_PARAM);
  if (stats) return { kind: 'stats', id: stats };
  const lite = query.get(LITE_PARAM);
  if (lite) {
    const step = query.get(LITE_STEP_PARAM);
    return { kind: 'lite', id: lite, step: isLiteStep(step) ? step : 'hero' };
  }
  if (query.get(STUDIO_PARAM) === '1') {
    const deck = query.get(STUDIO_DECK_PARAM);
    if (!deck) return { kind: 'studio' };
    return query.get(CREATE_TEST_PARAM) === '1' ? { kind: 'studio-test', id: deck } : { kind: 'studio-edit', id: deck };
  }
  if (query.get(CREATE_SUBMIT_PARAM) === '1') return { kind: 'submit' };
  const id = query.get(CREATE_DRAFT_PARAM);
  if (id) return query.get(CREATE_TEST_PARAM) === '1' ? { kind: 'test', id } : { kind: 'edit', id };
  return query.get(CREATE_NEW_PARAM) === '1' ? { kind: 'pick' } : { kind: 'home' };
}

/** `href` showing `view` (the other parameters, `debug` say, kept). */
export function createUrl(view: CreateView, href: string): URL {
  const url = new URL(href);
  for (const name of CREATE_PARAMS) url.searchParams.delete(name);
  url.searchParams.set(CREATE_PARAM, '1');
  if (view.kind === 'pick') url.searchParams.set(CREATE_NEW_PARAM, '1');
  if (view.kind === 'edit' || view.kind === 'test') url.searchParams.set(CREATE_DRAFT_PARAM, view.id);
  if (view.kind === 'test') url.searchParams.set(CREATE_TEST_PARAM, '1');
  if (view.kind === 'stats') url.searchParams.set(CREATE_STATS_PARAM, view.id);
  if (view.kind === 'submit') url.searchParams.set(CREATE_SUBMIT_PARAM, '1');
  if (view.kind === 'studio' || view.kind === 'studio-edit' || view.kind === 'studio-test') url.searchParams.set(STUDIO_PARAM, '1');
  if (view.kind === 'studio-edit' || view.kind === 'studio-test') url.searchParams.set(STUDIO_DECK_PARAM, view.id);
  if (view.kind === 'studio-test') url.searchParams.set(CREATE_TEST_PARAM, '1');
  if (view.kind === 'lite') {
    url.searchParams.set(LITE_PARAM, view.id);
    url.searchParams.set(LITE_STEP_PARAM, view.step);
  }
  return url;
}

/** What Publish tells the app beside the game (step 36). */
export interface PublishedInfo {
  /** The game carries a picture that was not checked (a `photo:` path): published on this device only, never sent. */
  photos?: boolean;
  /** v1.2 step 1: the checks passed: live for everyone. */
  live?: boolean;
  /** v1.2 step 1: not checked yet (offline, the server out of reach): it goes when the app can ask. */
  waiting?: boolean;
  /** v1.2 step 1: a guest's game (kept in its own feed; an account publishes for everyone). */
  guest?: boolean;
}

/**
 * The note under the top bar after Publish. Step 36: a game with the creator's own picture says it stays
 * on this device; since step 37 that means a picture the check could not reach (a checked one is sent).
 * v1.2 step 1: live for everyone once the checks passed; a guest's and a waiting game's say what happens next.
 */
export function publishedNote(title: string, info: PublishedInfo = {}): string {
  if (info.photos) return `${title} is in your feed on this device. Its picture wasn’t checked, so it stays here.`;
  if (info.live) return `${title} is live. Everyone can play it now.`;
  if (info.waiting) return `${title} is in your feed. It’s checked and goes live once you’re back online.`;
  if (info.guest) return `${title} is in your feed on this device. Sign in on your profile to publish it for everyone.`;
  return `${title} is in your feed on this device.`;
}
