import { expect, test, type Page } from '@playwright/test';
import { skipWelcome } from './helpers/welcome';

// The Afterglow theme (approved 2026-12-07, design.md, docs/afterglow/) is really on the page: the ground and the
// type resolve to their tokens, the self-hosted faces load (Unbounded for heads, Manrope for everything else), and
// the shell fits a phone without sideways scroll. The first open is the welcome (step 15); a returning visitor opens
// on the feed.

/** The resolved theme on the page: body colours against the tokens, the faces, the overflow, and the font of `head`. */
async function probe(page: Page, head: string) {
  // Load both faces explicitly: a face nobody has drawn yet stays unloaded.
  await page.evaluate(() => Promise.all([document.fonts.ready, document.fonts.load('700 16px "Unbounded"'), document.fonts.load('500 16px "Manrope"')]));
  return page.evaluate((selector) => {
    const root = getComputedStyle(document.documentElement);
    const h1 = document.querySelector('h1');
    const title = document.querySelector(selector);
    const want = document.createElement('div');
    want.style.background = 'var(--color-bg)';
    want.style.color = 'var(--color-text)';
    document.body.append(want);
    const wantStyle = getComputedStyle(want);
    const loaded = (family: string) => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === family && f.status === 'loaded');
    const out = {
      bgToken: root.getPropertyValue('--color-bg').trim(),
      bodyBg: getComputedStyle(document.body).backgroundColor,
      wantBg: wantStyle.backgroundColor,
      bodyColor: getComputedStyle(document.body).color,
      wantColor: wantStyle.color,
      h1Font: h1 ? getComputedStyle(h1).fontFamily : '',
      titleFont: title ? getComputedStyle(title).fontFamily : '',
      unbounded: loaded('Unbounded'),
      manrope: loaded('Manrope'),
      overflowX: root.overflowX,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
    want.remove();
    return out;
  }, head);
}

function expectTheme(seen: Awaited<ReturnType<typeof probe>>) {
  expect(seen.bgToken.toUpperCase()).toBe('#0E0A14');
  expect(seen.bodyBg).toBe(seen.wantBg);
  expect(seen.bodyColor).toBe(seen.wantColor);
  expect(seen.h1Font).toMatch(/Unbounded/);
  expect(seen.titleFont).toMatch(/Unbounded/);
  expect(seen.unbounded, 'Unbounded is self-hosted and loaded').toBe(true);
  expect(seen.manrope, 'Manrope is self-hosted and loaded').toBe(true);
  expect(seen.overflowX).toBe('clip');
  expect(seen.scrollWidth).toBeLessThanOrEqual(seen.innerWidth);
}

test('the welcome wears Afterglow on a phone: Unbounded heads, the one coral pill with dark Manrope type', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('welcome')).toBeVisible();
  expectTheme(await probe(page, '.welcome__title'));

  const pills = await page.evaluate(() => {
    const want = document.createElement('div');
    want.style.background = 'var(--color-accent)';
    want.style.color = 'var(--color-accent-ink)';
    document.body.append(want);
    const wanted = getComputedStyle(want);
    const fills = [...document.querySelectorAll('button')].filter((b) => getComputedStyle(b).backgroundColor === wanted.backgroundColor);
    const out = { fills: fills.map((b) => b.textContent), color: fills[0] ? getComputedStyle(fills[0]).color : '', want: wanted.color, font: fills[0] ? getComputedStyle(fills[0]).fontFamily : '' };
    want.remove();
    return out;
  });
  expect(pills.fills, 'one coral fill on the welcome').toEqual(['Play as guest']);
  expect(pills.color).toBe(pills.want);
  expect(pills.font, 'buttons in Manrope, never the display face').toMatch(/^"?Manrope/);
});

test('the feed wears it too: the card title in Unbounded, nothing sideways', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('/');
  await expect(page.locator('[data-testid="game-card"][data-active="true"]')).toBeVisible();
  expectTheme(await probe(page, '[data-active="true"] .card__title'));
});

test('the card’s top chips stay inside the phone screen', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('/');
  await expect(page.locator('[data-testid="game-card"][data-active="true"]')).toBeVisible();
  const box = await page.locator('[data-active="true"] .card__panel').boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
});
