import { APP_NAME } from '@sap/shared';

/**
 * The pictures of shared links (2026-12-29, the owner: "I want link to show extra info and the game picture not the app icon"):
 * what WhatsApp, Messages, Telegram, Instagram, Discord or Facebook shows above a link to a game. This file is their look, a page
 * of 1200 by 630 that `make.ts` photographs; `list.ts` keeps their list and checks it.
 *
 * A game's card: its own still whole and sharp at the right, the same still blurred as the ground, the game's name in the app's
 * own face, as big as it fits, and the app's name small. No other word, so one card serves every language: the words come from
 * the page's tags. A chat shows the card about 300 pixels wide, a quarter of its size: hence one still, and no small print.
 */
export const CARD_SIZE = { width: 1200, height: 630 } as const;

/**
 * The games on the app's own card (the bare address, and every link without a card of its own): three columns of the feed, each
 * with one game whole and the ones before and after it running out of the picture. Bright games that look nothing alike.
 */
export const APP_CARD_COLUMNS = [
  ['beatcube', 'whooshfish', 'hillclimber'],
  ['foilfiesta', 'crownswap', 'glowcoil'],
  ['ropetroop', 'octogoal', 'zestyloop'],
] as const;
export const APP_CARD_GAMES: readonly string[] = APP_CARD_COLUMNS.flat();

/** Afterglow's own values (`apps/web/src/styles/tokens.css`: bg, text, hairline, shadow; the display face and its spacing). */
const STYLE = `
* { box-sizing: border-box; margin: 0; }
html { background: #0E0A14; }
body { position: relative; width: ${CARD_SIZE.width}px; height: ${CARD_SIZE.height}px; overflow: hidden; background: #0E0A14; color: #F6F1FF; font: 700 34px/1 "Unbounded"; letter-spacing: -0.01em; font-synthesis: none; -webkit-font-smoothing: antialiased; }
.ground { position: absolute; inset: -80px; width: calc(100% + 160px); height: calc(100% + 160px); object-fit: cover; filter: blur(30px) saturate(1.9) brightness(.62); }
.dim { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(14, 10, 20, .45) 0, rgba(14, 10, 20, .4) 55%, rgba(14, 10, 20, 0) 100%); }
.still { position: absolute; right: 28px; top: 16px; width: 336px; height: 598px; border-radius: 28px; box-shadow: 0 0 0 3px rgba(255, 255, 255, .3), 0 16px 48px rgba(0, 0, 0, .55); }
.words { position: absolute; left: 60px; top: 52px; bottom: 48px; display: flex; flex-direction: column; justify-content: center; }
.words h1 { font: inherit; line-height: 1.08; letter-spacing: inherit; text-wrap: balance; text-shadow: 0 4px 24px rgba(0, 0, 0, .45); }
.words p { position: absolute; left: 4px; bottom: 0; white-space: nowrap; text-shadow: 0 2px 12px rgba(0, 0, 0, .5); }
/* The two lights of the app's other shared picture (activity/milestonePicture.ts): coral from the top left, cyan from the bottom right. */
.glow { position: absolute; inset: 0; background: radial-gradient(circle at 0 10%, rgba(255, 106, 77, .5), rgba(14, 10, 20, 0) 640px), radial-gradient(circle at 80% 105%, rgba(126, 224, 255, .4), rgba(14, 10, 20, 0) 760px); }
.column { position: absolute; width: 228px; }
.column img { display: block; width: 228px; height: 405px; margin-bottom: 20px; border-radius: 22px; box-shadow: 0 0 0 2px rgba(255, 255, 255, .26), 0 12px 32px rgba(0, 0, 0, .5); }
.column img:not(:nth-child(2)) { filter: brightness(.55); }
`;

/** The letters of the face's latin file (accents included): a name with another letter would be drawn in some other face. */
const LETTERS = /^[\u0020-\u007e\u00a0-\u00ff\u2013\u2018\u2019\u2026]+$/;

function nameHtml(name: string): string {
  if (!LETTERS.test(name)) throw new Error(`cards: "${name}" has a letter that the display face's latin file lacks`);
  return name.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** How far a name's size goes: from the biggest down until no word breaks and it fits (`fitName`, in the page). */
export const NAME_SIZES = { biggest: 132, smallest: 40 } as const;

const page = (fontUrl: string, body: string): string =>
  `<!doctype html><meta charset="utf-8"><style>@font-face { font-family: "Unbounded"; font-weight: 700; src: url("${fontUrl}") format("woff2"); }${STYLE}</style>${body}`;

/** A game's card. `still` and `fontUrl` are `data:` addresses: the page asks nothing of anyone. */
export function gameCardHtml(title: string, still: string, fontUrl: string): string {
  return page(fontUrl, `<img class="ground" src="${still}"><div class="dim"></div><img class="still" src="${still}"><div class="words" style="width:728px"><h1 data-tall="420">${nameHtml(title)}</h1><p>${nameHtml(APP_NAME)}</p></div>`);
}

/** Where each column's whole game starts, from the top: not in one line, as in a feed on the move. */
const COLUMN_TOPS = [148, 92, 184] as const;

/** The app's own card: its name, and the feed's columns. `stills` are those of `APP_CARD_GAMES`, in that order. */
export function appCardHtml(stills: readonly string[], fontUrl: string): string {
  const columns = COLUMN_TOPS.map((top, i) => `<div class="column" style="left:${460 + i * 246}px;top:${top - 425}px">${stills.slice(i * 3, i * 3 + 3).map((s) => `<img src="${s}">`).join('')}</div>`);
  return page(fontUrl, `<div class="glow"></div>${columns.join('')}<div class="words" style="width:372px"><h1 data-tall="500">${nameHtml(APP_NAME)}</h1></div>`);
}

/**
 * Runs in the page once its font and pictures are there: the name's size, from the biggest down, until every word stands whole on
 * its line and the lines fit the height. Returns the size, or null when even the smallest does not fit.
 */
export function fitName({ biggest, smallest }: { biggest: number; smallest: number }): number | null {
  const name = document.querySelector('h1')!;
  const box = name.parentElement!;
  for (let size = biggest; size >= smallest; size -= 2) {
    name.style.fontSize = `${size}px`;
    if (name.scrollWidth <= box.clientWidth && name.offsetHeight <= Number(name.dataset.tall)) return size;
  }
  return null;
}
