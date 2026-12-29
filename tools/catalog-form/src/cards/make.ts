import type { Browser, Page } from '@playwright/test';
import { APP_CARD_GAMES, CARD_SIZE, NAME_SIZES, appCardHtml, fitName, gameCardHtml } from './card';
import { CARD_BUDGET_BYTES } from './list';

/**
 * A card photographed (`card.ts` draws it): the page is opened in a browser, waits for its font and its pictures, gives the
 * name the biggest size that fits, and is kept as a JPEG, the best quality within the budget first. Another
 * version of the browser may leave other bytes, so a card is made when it is due (`cardsDue`), never compared with a fresh one.
 */
const QUALITIES = [86, 80, 72, 64, 56] as const;

async function photograph(page: Page, html: string, what: string): Promise<Buffer> {
  await page.setContent(html);
  await page.evaluate(async () => {
    if ((await document.fonts.load('700 100px "Unbounded"')).length === 0) throw new Error('the font did not load');
    await Promise.all([...document.images].map((image) => image.decode()));
  });
  if ((await page.evaluate(fitName, NAME_SIZES)) === null) throw new Error(`cards: the name on ${what} does not fit, even small`);
  for (const quality of QUALITIES) {
    const bytes = await page.screenshot({ type: 'jpeg', quality });
    if (bytes.length <= CARD_BUDGET_BYTES) return bytes;
  }
  throw new Error(`cards: ${what} stays over ${CARD_BUDGET_BYTES} bytes at the lowest quality`);
}

export interface CardMaker {
  game(title: string, still: Uint8Array): Promise<Buffer>;
  /** The stills of `APP_CARD_GAMES`, in that order. */
  app(stills: readonly Uint8Array[]): Promise<Buffer>;
  close(): Promise<void>;
}

const dataUrl = (type: string, bytes: Uint8Array) => `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;

export async function cardMaker(browser: Browser, font: Uint8Array): Promise<CardMaker> {
  const context = await browser.newContext({ viewport: { ...CARD_SIZE }, deviceScaleFactor: 1, colorScheme: 'dark' });
  // A new page for each: one that drew another card before leaves the edges a hair different, and the card another name.
  const make = async (html: string, what: string): Promise<Buffer> => {
    const page = await context.newPage();
    try {
      return await photograph(page, html, what);
    } finally {
      await page.close();
    }
  };
  const fontUrl = dataUrl('font/woff2', font);
  return {
    game: (title, still) => make(gameCardHtml(title, dataUrl('image/webp', still), fontUrl), title),
    app: (stills) => {
      if (stills.length !== APP_CARD_GAMES.length) throw new Error('cards: the app\'s card wants the stills of APP_CARD_GAMES');
      return make(appCardHtml(stills.map((s) => dataUrl('image/webp', s)), fontUrl), 'the app\'s card');
    },
    close: () => context.close(),
  };
}
