import { expect, test } from '@playwright/test';

// The locked Sticker theme (design.md) is really on the page: tokens resolve, the self-hosted faces load,
// and the shell fits a phone without sideways scroll.

test('the shell wears the locked theme on a phone', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('[data-testid="game-card"][data-active="true"]')).toBeVisible();
  // Load both faces explicitly: a face nobody has drawn yet (Sofia, before the first body text) stays unloaded.
  await page.evaluate(() => Promise.all([document.fonts.ready, document.fonts.load('16px "Bowlby One SC"'), document.fonts.load('16px "Sofia Sans"')]));

  const probe = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const h1 = document.querySelector('h1');
    const title = document.querySelector('[data-active="true"] .card__title');
    const want = document.createElement('div');
    want.style.background = 'var(--color-paper)';
    want.style.color = 'var(--color-ink)';
    document.body.append(want);
    const wantStyle = getComputedStyle(want);
    const loaded = (family: string) =>
      [...document.fonts].some((f) => f.family.replace(/["']/g, '') === family && f.status === 'loaded');
    const out = {
      paperToken: root.getPropertyValue('--color-paper').trim(),
      bodyBg: getComputedStyle(document.body).backgroundColor,
      wantBg: wantStyle.backgroundColor,
      bodyColor: getComputedStyle(document.body).color,
      wantColor: wantStyle.color,
      h1Font: h1 ? getComputedStyle(h1).fontFamily : '',
      titleFont: title ? getComputedStyle(title).fontFamily : '',
      bowlby: loaded('Bowlby One SC'),
      sofia: loaded('Sofia Sans'),
      overflowX: root.overflowX,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
    want.remove();
    return out;
  });

  expect(probe.paperToken).toMatch(/^oklch\(/);
  expect(probe.bodyBg).toBe(probe.wantBg);
  expect(probe.bodyColor).toBe(probe.wantColor);
  expect(probe.h1Font).toMatch(/Bowlby One SC/);
  expect(probe.titleFont).toMatch(/Bowlby One SC/);
  expect(probe.bowlby, 'Bowlby One SC is self-hosted and loaded').toBe(true);
  expect(probe.sofia, 'Sofia Sans is self-hosted and loaded').toBe(true);
  expect(probe.overflowX).toBe('clip');
  expect(probe.scrollWidth).toBeLessThanOrEqual(probe.innerWidth);
});

test('the tilted card panel stays inside the phone screen', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-testid="game-card"][data-active="true"]')).toBeVisible();
  const box = await page.locator('[data-active="true"] .card__panel').boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
});
