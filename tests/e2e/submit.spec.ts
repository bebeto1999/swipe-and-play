import { expect, test, type Page, type Request } from '@playwright/test';
import { skipWelcome } from './helpers/welcome';
import { storedZip } from './helpers/zip';

// Step 41: Submit a game on the phone, the web origin's function mocked (`page.route` answers
// /api/submissions; the e2e runs without Supabase, so the dev-only stand-in token
// `window.__sapSubmitToken` lets the page call it). An adult account (its identity seeded as a sign-in leaves
// it) opens Submit a game from Your games, reads its submissions (a creator game in review, a build not
// accepted with the review's reason), is stopped by the form's own checks (every missing field marked, a
// zip without index.html refused before anything is sent), then sends a zipped build with its fields: the
// request carries the token, the fields and the zip; the page says it is in review and the list asks
// again. A refusal (the daily limit) is said plainly. A guest sees the list's line and a sign-in line in
// the form's place. No request leaves localhost.

const BUILD = storedZip([
  ['lantern-leap/index.html', '<!doctype html><html><head><title>Lantern Leap</title></head><body><script src="sap-sdk.js"></script><script src="game.js"></script></body></html>'],
  ['lantern-leap/game.js', 'SAP.ready({ needsVerticalInput: false });'],
]);
const at = '2026-11-19T09:00:00.000Z';
const CREATOR_GAME = { kind: 'game', id: 'c-e2e0000001', title: 'Dune Dash', status: 'review', reason: null, verdict: null, game: 'c-e2e0000001', created_at: at, updated_at: at };
const REJECTED = { kind: 'build', id: '1', title: 'Moon Mortar', status: 'rejected', reason: 'It loads its fonts from another site. Put them in the build and send it again.', verdict: 'fail', game: null, created_at: at, updated_at: at };

async function signedIn(page: Page, band: 'adult' | null) {
  await page.addInitScript((ageBand) => {
    (window as unknown as { __sapSubmitToken?: string }).__sapSubmitToken = 'e2e-token';
    if (!ageBand) return;
    const when = '2026-11-18T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-submit', createdAt: when }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-adult-submitter', createdAt: when, upgradedAt: when, formerGuestId: 'e2e-guest-submit', name: 'Robin', band: ageBand }));
  }, band);
}

/** The function, mocked: GET answers `rows()`, POST records the request and answers `post()`. */
async function mockFunction(page: Page, rows: () => unknown[], post: () => { status: number; body: unknown }) {
  const posts: Request[] = [];
  await page.route('**/api/submissions', async (route) => {
    const request = route.request();
    if (request.headers().authorization !== 'Bearer e2e-token') return route.fulfill({ status: 401, json: { error: 'session' } });
    if (request.method() === 'GET') return route.fulfill({ status: 200, json: { submissions: rows() } });
    posts.push(request);
    const answer = post();
    return route.fulfill({ status: answer.status, json: answer.body });
  });
  return posts;
}

async function openSubmit(page: Page) {
  await page.goto('/?create=1');
  await page.getByTestId('create-submit').click();
  await expect(page.getByTestId('create-home')).toHaveAttribute('data-view', 'submit');
  await expect(page).toHaveURL(/submit=1/);
}

async function fillForm(page: Page) {
  const form = page.getByTestId('submit-form');
  await form.getByTestId('submit-title').fill('Lantern Leap');
  await form.getByRole('button', { name: 'Quick reflexes' }).click();
  await form.getByRole('button', { name: 'Silly' }).click();
  await form.getByRole('button', { name: /Short: a run/ }).click();
  await form.getByRole('button', { name: 'Runner' }).click();
  await form.getByTestId('submit-note').fill('Tap to jump between lanterns.');
  await form.getByTestId('submit-file').setInputFiles({ name: 'lantern-leap.zip', mimeType: 'application/zip', buffer: BUILD });
  await expect(form.getByTestId('submit-file-name')).toHaveText(/^lantern-leap\.zip, 1 KB$/);
  await form.getByTestId('submit-rights').check();
  await form.getByTestId('submit-rules-tick').check();
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('an adult account submits a zipped build: the list, the form’s checks, the upload, in review', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await signedIn(page, 'adult');
  let rows: unknown[] = [CREATOR_GAME, REJECTED];
  const posts = await mockFunction(page, () => rows, () => ({ status: 200, body: { submission: { id: 4, status: 'review', reused: false } } }));
  await openSubmit(page);

  // Your submissions: one list, a creator game and an uploaded build, the reason of a refusal.
  const list = page.getByTestId('submissions');
  await expect(list).toHaveAttribute('data-view', 'ready');
  const listed = list.getByTestId('submission-row');
  await expect(listed).toHaveCount(2);
  await expect(listed.nth(0)).toHaveAttribute('data-kind', 'game');
  await expect(listed.nth(0).getByTestId('submission-status')).toHaveText('In review');
  await expect(listed.nth(0)).toContainText('Made in Create');
  await expect(listed.nth(1).getByTestId('submission-status')).toHaveText('Not accepted');
  await expect(listed.nth(1)).toContainText('It loads its fonts from another site.');

  // The rules and the SDK download, then the form's own checks: nothing is sent while anything is missing.
  await expect(page.getByTestId('submit-rules')).toContainText('If your game uses drags or swipes that go up or down, say so: SAP.ready({ needsVerticalInput: true }).');
  await expect(page.getByTestId('submit-guide')).toHaveAttribute('href', '/sdk/guide.html');
  await expect(page.getByTestId('submit-sdk')).toHaveAttribute('href', '/sdk/sap-sdk.js');
  const sdk = await page.request.get('/sdk/sap-sdk.js');
  expect(sdk.ok()).toBe(true);
  expect(await sdk.text()).toContain('@sap/sdk 1.1.0');
  const form = page.getByTestId('submit-form');
  await form.getByTestId('submit-send').click();
  await expect(form).toHaveAttribute('data-state', 'invalid');
  await expect(form.getByTestId('submit-status')).toHaveText('Fix the marked fields first.');
  await expect(form.locator('[data-testid="submit-field"]:has([data-testid="submit-error"])')).toHaveCount(5);
  await expect(form.getByTestId('submit-title')).toHaveAttribute('aria-invalid', 'true');

  // A zip without an index.html is refused in the browser, before anything is sent.
  await fillForm(page);
  await form.getByTestId('submit-file').setInputFiles({ name: 'game.zip', mimeType: 'application/zip', buffer: storedZip([['play.html', '<!doctype html>']]) });
  await form.getByTestId('submit-send').click();
  await expect(form.getByTestId('submit-error')).toHaveText(/no index\.html at the top of the zip/);
  expect(posts).toHaveLength(0);

  // The real build: sent with the token, its fields and the zip; in review; the list asks again.
  await form.getByTestId('submit-file').setInputFiles({ name: 'lantern-leap.zip', mimeType: 'application/zip', buffer: BUILD });
  rows = [{ kind: 'build', id: '4', title: 'Lantern Leap', status: 'review', reason: null, verdict: null, game: null, created_at: at, updated_at: at }, CREATOR_GAME, REJECTED];
  await form.getByTestId('submit-send').click();
  await expect(form).toHaveAttribute('data-state', 'sent');
  await expect(form.getByTestId('submit-status')).toHaveText('Lantern Leap is in review. We’ll check it and decide soon; it shows up in the list above.');
  expect(posts).toHaveLength(1);
  const sent = posts[0]!;
  expect(sent.method()).toBe('POST');
  expect(sent.headers()['content-type']).toMatch(/^multipart\/form-data; boundary=/);
  const body = sent.postDataBuffer()?.toString('latin1') ?? '';
  for (const field of ['name="title"\r\n\r\nLantern Leap', 'name="moods"\r\n\r\nquick-reflex', 'name="moods"\r\n\r\nsilly', 'name="length"\r\n\r\nshort', 'name="category"\r\n\r\nrunner', 'name="rights"\r\n\r\nyes', 'name="rules"\r\n\r\nyes', 'filename="lantern-leap.zip"']) expect(body, field).toContain(field);
  expect(body).toContain(BUILD.toString('latin1'));
  await expect(list.getByTestId('submission-row')).toHaveCount(3);
  await expect(list.getByTestId('submission-row').first()).toHaveAttribute('data-status', 'review');
  await expect(form.getByTestId('submit-title')).toHaveValue('');

  // Nothing left localhost (the function was the page's route).
  expect(requests.filter((url) => !/^(https?:\/\/localhost:517[34]|data:|blob:)/.test(url))).toEqual([]);
});

test('a refusal is said plainly and the form keeps what was typed', async ({ page }) => {
  await signedIn(page, 'adult');
  await mockFunction(page, () => [], () => ({ status: 429, body: { error: 'limit' } }));
  await openSubmit(page);
  await expect(page.getByTestId('submissions-empty')).toBeVisible();
  await fillForm(page);
  const form = page.getByTestId('submit-form');
  await form.getByTestId('submit-send').click();
  await expect(form).toHaveAttribute('data-state', 'refused');
  await expect(form.getByTestId('submit-status')).toHaveText('You’ve sent three builds today. Send this one tomorrow.');
  await expect(form.getByTestId('submit-title')).toHaveValue('Lantern Leap');
});

test('a guest reads its submissions but uploads nothing until it signs in as 16 or over', async ({ page }) => {
  await signedIn(page, null);
  await mockFunction(page, () => [CREATOR_GAME], () => ({ status: 403, body: { error: 'not-allowed' } }));
  await openSubmit(page);
  await expect(page.getByTestId('submit')).toHaveAttribute('data-access', 'guest');
  await expect(page.getByTestId('submission-row')).toHaveCount(1);
  await expect(page.getByTestId('submit-gate')).toHaveText('Sign in on your profile to upload a game. Uploads are for players 16 and over.');
  await expect(page.getByTestId('submit-form')).toHaveCount(0);
});
