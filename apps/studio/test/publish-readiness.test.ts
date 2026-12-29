// @vitest-environment jsdom
/**
 * "Ready to publish?" on the publish step (the owner's polish plan, point 3): the score and the advice show before the
 * creator uploads, and they are advice: Publish stays available whatever the score. Since 2026-12-14 Publish REQUIRES
 * four things, listed ticked or not right above the big button: an account, a game that has an end, a complete
 * listing, the rules ticked. And a project that has a game in the feed UPDATES it ("Update my game") instead of
 * publishing a second one. The account, the play frame, the build, the network and the metrics are faked; the
 * checklist is the engine's own (@sap/mminer/export/readiness).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { newAsset, newProject, newScreen, newVariable } from '@sap/mminer/core/defaults';
import type { Project } from '@sap/mminer/core/schema';
import { estimateFeedBytes, readiness, type Readiness } from '@sap/mminer/export/readiness';

vi.mock('@/studio/account', () => ({
  SIGN_IN_URL: '/',
  currentAccount: async () => ({ kind: 'account', id: 'u-1', band: 'adult' }),
  accessToken: async () => 'token',
}));
vi.mock('@/studio/play/frame', () => ({ warmProject: async () => false }));
vi.mock('@/studio/metrics', () => ({ track: vi.fn() }));
vi.mock('@/studio/store', () => ({ showToast: vi.fn(), toast: { value: null }, kept: { peek: () => true }, keepProject: async () => true }));
vi.mock('@sap/mminer/export/swipeandplay-build', () => ({ buildSapPackage: vi.fn(async () => ({ zip: new Uint8Array([0x50, 0x4b, 3, 4]), filename: 'game-swipeandplay.zip', bytes: 4, files: [], checks: [] })) }));

vi.mock('@/studio/preview/upload', async (original) => ({ ...await original<typeof import('@/studio/preview/upload')>(), sendKeptPreview: vi.fn(async () => 'none') }));

const { PublishBar, PublishPanel, usePublish } = await import('@/studio/screens/Publish');
const { ReadinessCard, readinessLine } = await import('@/studio/screens/Readiness');
const { projectGame, projectReview, rememberGame, rememberReview } = await import('@/studio/publish');
const { sapListingChecks } = await import('@sap/mminer/export/swipeandplay');
const { showToast } = await import('@/studio/store');
const { sendKeptPreview } = await import('@/studio/preview/upload');

let root: HTMLElement;
/** What the fake Swipe & Play answers: the uploads it got, and its answers. */
let uploads: FormData[];
let postAnswer: () => Response;
let listed: unknown[];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
beforeEach(() => {
  root = document.createElement('div');
  document.body.append(root);
  localStorage.clear();
  uploads = [];
  listed = [];
  postAnswer = () => json(202, { review: { id: 'r-new', status: 'queued', reused: false } });
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') { uploads.push(init.body as FormData); return postAnswer(); }
    return json(200, { reviews: listed });
  }));
});
afterEach(() => {
  render(null, root);
  root.remove();
  vi.unstubAllGlobals();
});

/** The Export screen's two parts of Publish, as it mounts them: the panel in the card, the bar at the bottom. */
function Publish({ p, blocked = false }: { p: Project; blocked?: boolean }) {
  const pub = usePublish(p, sapListingChecks(p), blocked);
  return h('div', null, h(PublishPanel, { pub }), h(PublishBar, { pub }));
}

/** A new game with only an end: nothing else that polishes it. */
function ending(name = 'Lantern Leap'): Project {
  const p = newProject(name, '2d');
  p.scenes[0]!.rules.push({ id: 'r1', on: true, when: [{ type: 'tap', params: { target: '*' } }], then: [{ type: 'endRun', params: {} }] });
  p.settings.feed = { category: 'timing' };
  return p;
}

/** A game that holds every check. */
function polished(): Project {
  const p = newProject('Lantern Leap', '2d');
  p.variables.push(newVariable('score', 0));
  const scene = p.scenes[0]!;
  scene.rules.push(
    { id: 'r1', on: true, when: [{ type: 'tap', params: { target: '*' } }], then: [{ type: 'addVar', params: { name: 'score', amount: 1 } }, { type: 'playSound', params: { preset: 'point' } }] },
    { id: 'r2', on: true, when: [{ type: 'varCompare', params: { name: 'score', op: 'gte', value: 10 } }], then: [{ type: 'endRun', params: {} }] },
  );
  const hud = newScreen('HUD', 'hud');
  hud.elements.push({ id: 'e1', type: 'text', text: 'Tap to light a lantern', anchor: 'bottom' });
  p.screens.push(hud);
  scene.hud.push('HUD');
  const cover = newAsset('Lantern cover', 'image', 'import', 40_000);
  p.assets.push(cover);
  p.settings.icon = cover.id;
  p.settings.feed = { category: 'timing' };
  return p;
}

const settle = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

async function show(p: Project, blocked = false) {
  await act(async () => {
    render(h(Publish, { p, blocked }), root);
  });
  // The account check, then the project's reviews, settle on the next turns.
  await settle();
  await settle();
}

const q = (sel: string) => root.querySelector(sel) as HTMLElement | null;
const button = () => q('[data-testid="publish-send"]') as HTMLButtonElement;
const conditions = () => [...root.querySelectorAll('[data-testid="publish-conditions"] li')].map((li) => [(li as HTMLElement).dataset.condition, (li as HTMLElement).dataset.ok]);

async function tickRules(on = true) {
  const rules = q('[data-testid="publish-rules"]') as HTMLInputElement;
  await act(async () => {
    rules.checked = on;
    rules.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function press() {
  await act(async () => { button().click(); });
  await settle();
  await settle();
}

describe('ready to publish, on the publish step', () => {
  it('shows the score and one line of advice for each check that does not hold, before anything is sent', async () => {
    await show(newProject('My game', '2d'));
    const card = q('[data-testid="readiness"]');
    expect(card).not.toBeNull();
    expect(card!.textContent).toContain('Ready to publish?');
    expect(card!.dataset.score).toBe('29');
    expect(card!.dataset.passed).toBe('false');
    expect(card!.textContent).toContain('29/100');
    const items = [...card!.querySelectorAll('li')];
    expect(items.map((li) => li.dataset.check)).toEqual(['light', 'portrait', 'sound', 'ending', 'instructions', 'title', 'cover']);
    expect(items.filter((li) => li.dataset.ok === 'false').map((li) => li.dataset.check)).toEqual(['sound', 'ending', 'instructions', 'title', 'cover']);
    expect(items.find((li) => li.dataset.check === 'title')!.textContent).toMatch(/at least 3 letters/);
    // A new game has no end: that one line is needed to publish; the rest is advice.
    expect(card!.textContent).toContain('Your game needs an end before it can be published. The other 4 tips make it play better.');
    expect(items.filter((li) => li.dataset.required === 'true').map((li) => li.dataset.check)).toEqual(['ending']);
    expect(items.find((li) => li.dataset.check === 'ending')!.textContent).toContain('needed to publish');
    // It sits above the button.
    expect(card!.compareDocumentPosition(button()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('the advice never blocks: with a low score, a game that has an end publishes once the rules are ticked', async () => {
    await show(ending('My game'));
    expect(q('[data-testid="readiness"]')!.dataset.passed).toBe('false');
    expect(q('[data-testid="readiness"]')!.textContent).toContain('You can publish now all the same.');
    expect(q('[data-testid="readiness"] li[data-required="true"]')).toBeNull();
    expect(button().disabled).toBe(true); // the rules are not ticked yet, as before
    await tickRules();
    expect(button().disabled).toBe(false);
    expect(button().textContent).toBe('Publish to Swipe And Play');
  });

  it('a polished game: 100 and passed, the same checklist the review stores', async () => {
    const p = polished();
    await show(p);
    const card = q('[data-testid="readiness"]')!;
    expect(card.dataset.score).toBe('100');
    expect(card.dataset.passed).toBe('true');
    expect(card.textContent).toContain('Polished: every check holds.');
    expect(readiness(p, { bytes: estimateFeedBytes(p) })).toMatchObject({ score: 100, passed: true });
  });

  it('the line when the game has no end: alone, or with the tips that stay advice', () => {
    const check = (id: Readiness['checks'][number]['id'], ok: boolean) => ({ id, ok, label: id, advice: '' });
    expect(readinessLine({ score: 86, passed: true, checks: [check('ending', false), check('cover', true)] }, true)).toBe('Your game needs an end before it can be published.');
    expect(readinessLine({ score: 70, passed: true, checks: [check('ending', false), check('cover', false)] }, true)).toBe('Your game needs an end before it can be published. The other tip makes it play better.');
    // Without the flag the words are as before (a game that ends but keeps no score fails the same line: advice).
    expect(readinessLine({ score: 86, passed: true, checks: [check('ending', false), check('cover', true)] })).toBe('Looks polished. One tip below, if you like.');
  });

  it('the card on its own: a tip count when it passes with tips, the advice only for what does not hold', () => {
    const r: Readiness = {
      score: 86,
      passed: true,
      checks: [
        { id: 'light', ok: true, label: 'Loads light', advice: 'About 1.0 MB to download: it opens fast.' },
        { id: 'cover', ok: false, label: 'Has a cover picture', advice: 'Add a cover picture.' },
      ],
    };
    expect(readinessLine(r)).toBe('Looks polished. One tip below, if you like.');
    render(h(ReadinessCard, { r }), root);
    const items = [...root.querySelectorAll('li')];
    expect(items[0]!.textContent).not.toContain('opens fast');
    expect(items[1]!.textContent).toContain('Add a cover picture.');
    expect(q('[data-testid="readiness"]')!.className).toContain('is-ok');
  });
});

describe('what Publish requires: the checklist above the big button', () => {
  it('lists the four conditions ticked or not; the button waits for every one', async () => {
    // A new game: signed in, but no end, no kind of game, the rules not ticked.
    await show(newProject('My game', '2d'));
    expect(conditions()).toEqual([['account', 'true'], ['end', 'false'], ['listing', 'false'], ['rules', 'false']]);
    expect(q('[data-testid="publish-conditions"]')!.textContent).toContain('Give the game an end');
    expect(q('[data-testid="publish-conditions"]')!.textContent).toContain('Pick what kind of game it is.');
    expect(button().disabled).toBe(true);
    // The rules alone do not open it: the game still has no end.
    await tickRules();
    expect(conditions()).toEqual([['account', 'true'], ['end', 'false'], ['listing', 'false'], ['rules', 'true']]);
    expect(button().disabled).toBe(true);
    expect(uploads).toEqual([]);
    // The checklist sits right above the button; no code name is shown anywhere.
    expect(q('[data-testid="publish-conditions"]')!.compareDocumentPosition(button()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(root.textContent).not.toMatch(/feed\.over|endRun|\(\)/);
  });

  it('a game with an end and a complete listing: every line ticked once the rules are, and the button sends', async () => {
    const p = ending();
    await show(p);
    expect(conditions()).toEqual([['account', 'true'], ['end', 'true'], ['listing', 'true'], ['rules', 'false']]);
    await tickRules();
    expect(conditions().every(([, ok]) => ok === 'true')).toBe(true);
    await press();
    expect(uploads).toHaveLength(1);
    // A first publish names no game to replace.
    expect([...uploads[0]!.keys()].sort()).toEqual(['build', 'rules']);
    expect(projectReview(p.id)).toBe('r-new');
    expect(q('[data-testid="publish-review"]')!.dataset.status).toBe('queued');
    expect(q('[data-testid="publish-review"]')!.dataset.update).toBe('false');
    // Unticking the rules closes it again.
    await tickRules(false);
    expect(button().disabled).toBe(true);
  });

  it('a check that blocks the build keeps the button closed', async () => {
    await show(ending(), true);
    await tickRules();
    expect(conditions()).toEqual([['account', 'true'], ['end', 'true'], ['listing', 'false'], ['rules', 'true']]);
    expect(button().disabled).toBe(true);
  });
});

describe('game updates: publishing again updates the same game', () => {
  const GAME = 'u-0123456789ab';

  it('a first publish that passes is remembered as the project\'s game; the button then reads "Update my game"', async () => {
    const p = ending();
    rememberReview(p.id, 'r-first');
    listed = [{ id: 'r-first', title: p.name, status: 'published', reasons: [], game: GAME, created_at: '', replaces: null }];
    await show(p);
    expect(projectGame(p.id)).toBe(GAME);
    expect(button().textContent).toBe('Update my game');
    expect(q('[data-testid="publish-update"]')!.textContent).toMatch(/replaces your game in the feed with this version.*keeps its likes, comments and best scores/);
    expect(q('[data-testid="publish-review"]')!.textContent).toContain('Published');
    expect(q('[data-testid="publish-play"]')!.getAttribute('href')).toContain(GAME);
  });

  it('sends the game it replaces, shows the update in line, then "Updated" with the same game\'s link', async () => {
    const p = ending();
    rememberGame(p.id, GAME);
    await show(p);
    expect(button().textContent).toBe('Update my game');
    await tickRules();
    postAnswer = () => json(202, { review: { id: 'r-update', status: 'queued', reused: false } });
    await press();
    expect(uploads).toHaveLength(1);
    expect(uploads[0]!.get('replaces')).toBe(GAME);
    expect(projectReview(p.id)).toBe('r-update');
    const card = () => q('[data-testid="publish-review"]')!;
    expect(card().dataset.update).toBe('true');
    expect(card().textContent).toContain('Until it passes, the feed keeps the version it has.');
    expect(q('[data-testid="publish-bar-status"]')!.textContent).toContain('Waiting for review');

    // The review passes: the same exact version sent again answers where it stands.
    listed = [{ id: 'r-update', title: p.name, status: 'published', reasons: [], game: GAME, created_at: '', replaces: GAME }];
    postAnswer = () => json(202, { review: { id: 'r-update', status: 'published', reused: true } });
    await press();
    expect(card().dataset.status).toBe('published');
    expect(card().textContent).toContain('Updated');
    expect(card().textContent).toContain('kept its likes, comments and best scores');
    expect(q('[data-testid="publish-play"]')!.getAttribute('href')).toContain(GAME);
    expect(projectGame(p.id)).toBe(GAME);
    expect(button().textContent).toBe('Update my game');
  });

  it('a refused update keeps the link to the game: the next send is still an update', async () => {
    const p = ending();
    rememberGame(p.id, GAME);
    rememberReview(p.id, 'r-update');
    listed = [{ id: 'r-update', title: p.name, status: 'refused', reasons: [{ reason: 'words', text: 'screen Intro' }], game: null, created_at: '', replaces: GAME }];
    await show(p);
    expect(q('[data-testid="publish-review"]')!.textContent).toContain('Not updated');
    expect(q('[data-testid="publish-review"]')!.textContent).toContain('The feed keeps the version it has.');
    expect(projectGame(p.id)).toBe(GAME);
    await tickRules();
    await press();
    expect(uploads[0]!.get('replaces')).toBe(GAME);
  });

  it('a device that lost the link learns it again from the refused update\'s review', async () => {
    const p = ending();
    rememberReview(p.id, 'r-update');
    listed = [{ id: 'r-update', title: p.name, status: 'refused', reasons: [], game: null, created_at: '', replaces: GAME }];
    await show(p);
    expect(projectGame(p.id)).toBe(GAME);
    expect(button().textContent).toBe('Update my game');
  });

  it('when Swipe And Play says the game is gone: says so, forgets the link, and the button publishes a new game', async () => {
    const p = ending();
    rememberGame(p.id, GAME);
    await show(p);
    await tickRules();
    postAnswer = () => json(409, { error: 'update-gone' });
    await press();
    expect(q('[data-testid="publish-error"]')!.textContent).toMatch(/no longer on Swipe And Play.*publish it as a new game/);
    expect(projectGame(p.id)).toBeNull();
    expect(button().textContent).toBe('Publish to Swipe And Play');
    expect(q('[data-testid="publish-update"]')).toBeNull();
    // Pressing again is a plain publish: no second game was made by surprise, the creator was told first.
    postAnswer = () => json(202, { review: { id: 'r-new', status: 'queued', reused: false } });
    await press();
    expect(uploads).toHaveLength(2);
    expect(uploads[1]!.has('replaces')).toBe(false);
  });

  it('a game that is not in the feed right now: the update is refused calmly and the link stays', async () => {
    const p = ending();
    rememberGame(p.id, GAME);
    await show(p);
    await tickRules();
    postAnswer = () => json(409, { error: 'update-held' });
    await press();
    expect(q('[data-testid="publish-error"]')!.textContent).toMatch(/not in the feed right now/);
    expect(projectGame(p.id)).toBe(GAME);
    expect(button().textContent).toBe('Update my game');
  });
});

describe('leaving while the game is still sending (2026-12-28)', () => {
  const GAME = 'u-0123456789ab';
  /** An upload whose answer comes when the test says so. */
  function slowUpload() {
    let answer!: (r: Response) => void;
    const post = new Promise<Response>((r) => { answer = r; });
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') { uploads.push(init.body as FormData); return post; }
      return json(200, { reviews: listed });
    }));
    return (r: Response) => answer(r);
  }
  const leave = async () => { await act(async () => { render(null, root); }); };
  const error = () => q('[data-testid="publish-error"]')?.textContent;

  it('the review is remembered all the same, and the next publish updates that game instead of making a second one', async () => {
    const p = ending();
    const answer = slowUpload();
    await show(p);
    await tickRules();
    await press();
    expect(uploads).toHaveLength(1);
    await leave();

    // Back before the answer, with a changed game: it waits, nothing more is sent.
    await show(p);
    await tickRules();
    await press();
    expect(uploads).toHaveLength(1);
    expect(error()).toBe('Your last version is still being checked. Try again in a moment.');
    await leave();

    answer(json(202, { review: { id: 'r-1', status: 'queued', reused: false } }));
    await settle();
    expect(projectReview(p.id)).toBe('r-1');

    // The screen opens again while the review waits; it passes; the next publish names its game.
    listed = [{ id: 'r-1', title: p.name, status: 'queued', reasons: [], game: null, created_at: '', replaces: null }];
    await show(p);
    await tickRules();
    await press();
    expect(uploads).toHaveLength(1);
    expect(error()).toBe('Your last version is still being checked. Try again in a moment.');
    listed = [{ id: 'r-1', title: p.name, status: 'published', reasons: [], game: GAME, created_at: '', replaces: null }];
    await press();
    expect(uploads).toHaveLength(2);
    expect(uploads[1]!.get('replaces')).toBe(GAME);
  });

  it('a send that fails after the creator left is told where they are', async () => {
    const answer = slowUpload();
    await show(ending());
    await tickRules();
    await press();
    await leave();
    answer(json(503, { error: 'unavailable' }));
    await settle();
    expect(showToast).toHaveBeenLastCalledWith('Publishing is not answering right now. Try again in a few minutes.', true);
  });

  it('a creator who leaves while the last version is looked up is told that it waits', async () => {
    const p = ending();
    rememberReview(p.id, 'r-1');
    let answer!: (r: Response) => void;
    await show(p);
    await tickRules();
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => { answer = r; })));
    await press();
    await leave();
    answer(json(200, { reviews: [{ id: 'r-1', title: p.name, status: 'queued', reasons: [], game: null, created_at: '', replaces: null }] }));
    await settle();
    expect(showToast).toHaveBeenLastCalledWith('Your last version is still being checked. Try again in a moment.', true);
  });

  it('when the reviews cannot be read, nothing is sent: it could be a second game', async () => {
    const p = ending();
    rememberReview(p.id, 'r-1');
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') { uploads.push(init.body as FormData); return postAnswer(); }
      throw new TypeError('offline');
    }));
    await show(p);
    await tickRules();
    await press();
    expect(uploads).toHaveLength(0);
    expect(error()).toBe('Your game did not send. Check your connection and try again.');
    expect(button().disabled).toBe(false);
  });

  it('a game that is gone is not learnt again from its last review: the next press makes a new game', async () => {
    const p = ending();
    rememberGame(p.id, GAME);
    rememberReview(p.id, 'r-1');
    listed = [{ id: 'r-1', title: p.name, status: 'published', reasons: [], game: GAME, created_at: '', replaces: null }];
    await show(p);
    await tickRules();
    postAnswer = () => json(409, { error: 'update-gone' });
    await press();
    postAnswer = () => json(202, { review: { id: 'r-2', status: 'queued', reused: false } });
    await press();
    expect(uploads).toHaveLength(2);
    expect(uploads[1]!.has('replaces')).toBe(false);
  });

  it('a preview that never arrives does not hold the button: the game is already in line', async () => {
    vi.stubEnv('VITE_SAP_PREVIEW_UPLOAD', '1');
    vi.mocked(sendKeptPreview).mockReturnValueOnce(new Promise<never>(() => undefined));
    const p = ending();
    await show(p);
    await tickRules();
    await press();
    expect(sendKeptPreview).toHaveBeenLastCalledWith(p.id, 'r-new', 'token', 'adult');
    expect(button().textContent).not.toBe('Sending…');
    expect(button().disabled).toBe(false);
    expect(showToast).toHaveBeenLastCalledWith(`${p.name} is in line for review.`);
    vi.unstubAllEnvs();
  });

  it('a preview that arrives while the next version is being sent does not free the button', async () => {
    vi.stubEnv('VITE_SAP_PREVIEW_UPLOAD', '1');
    let previewIn!: (r: 'sent') => void;
    vi.mocked(sendKeptPreview).mockReturnValueOnce(new Promise((r) => { previewIn = r; }));
    const p = ending();
    rememberGame(p.id, GAME);
    await show(p);
    await tickRules();
    await press();
    const answer = slowUpload();
    await press();
    expect(uploads).toHaveLength(2);
    expect(button().textContent).toBe('Sending…');
    previewIn('sent');
    await settle();
    expect(button().textContent).toBe('Sending…');
    expect(button().disabled).toBe(true);
    answer(json(202, { review: { id: 'r-2', status: 'queued', reused: false } }));
    await settle();
    await settle();
    expect(projectReview(p.id)).toBe('r-2');
    expect(button().disabled).toBe(false);
    vi.unstubAllEnvs();
  });

  it('a first preview that arrives after the second version is in line says nothing about it', async () => {
    vi.stubEnv('VITE_SAP_PREVIEW_UPLOAD', '1');
    let previewIn!: (r: 'failed') => void;
    vi.mocked(sendKeptPreview).mockReturnValueOnce(new Promise((r) => { previewIn = r; }));
    const p = ending();
    rememberGame(p.id, GAME);
    await show(p);
    await tickRules();
    await press();
    postAnswer = () => json(202, { review: { id: 'r-2', status: 'queued', reused: false } });
    await press();
    expect(projectReview(p.id)).toBe('r-2');
    previewIn('failed');
    await settle();
    expect(q('[data-testid="publish-preview-note"]')).toBeNull();
    vi.unstubAllEnvs();
  });
});
