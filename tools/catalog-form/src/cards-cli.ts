import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { APP_NAME } from '@sap/shared';
import { APP_CARD_GAMES, CARD_SIZE } from './cards/card';
import { CARD_DIR, CARD_LIST_FILE, cardListText, cardProblems, cardSummary, cardUrl, cardsDue, readCardList, shortHash, stillPath, type CardList } from './cards/list';
import { cardMaker } from './cards/make';
import { CATALOG_DEFINITIONS } from './definitions';
import { buildCatalog } from './form';

// `npm run catalog:cards [-- --force] [-- id ...]` (2026-12-29): makes the pictures a chat shows above a shared link, one for
// every game of the catalog and one for the app, in apps/web/public/share, with their list (cards.json). Only the ones that
// are due: a new game, a still recorded again (npm run catalog:clips), a new name; --force makes the named ones (or all of
// them) again, after a change of their look (cards/card.ts). Commit what it writes: `npm run catalog:check`, and so the
// deploy, refuses a game without its card. The browser is Microsoft Edge, unseen and silent (SAP_CARDS_CHANNEL names another).
const PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'apps', 'web', 'public');
const args = process.argv.slice(2).filter((a) => a !== '--');
const force = args.includes('--force');
const ids = args.filter((a) => !a.startsWith('--'));
const games = buildCatalog(CATALOG_DEFINITIONS).entries;
for (const id of ids) {
  if (id !== 'app' && !games.some((g) => g.id === id)) {
    console.error(`catalog:cards: "${id}" is not a catalog game (or app, for the app's own card)`);
    process.exit(2);
  }
}

const due = cardsDue(PUBLIC_DIR, games);
const asked = (id: string) => ids.length === 0 || ids.includes(id);
const wanted = games.filter((g) => asked(g.id) && (force || due.games.has(g.id)));
const old = readCardList(PUBLIC_DIR);
// A list always holds the app's own card: the first run makes it whatever was asked.
const wantApp = !old || (asked('app') && (force || due.app !== null));
const list: CardList = {
  app: old?.app ?? { file: '', width: 0, height: 0, title: '', stills: {} },
  games: Object.fromEntries(Object.entries(old?.games ?? {}).filter(([id]) => games.some((g) => g.id === id))),
};

const still = (id: string): Uint8Array => {
  const path = stillPath(PUBLIC_DIR, games.find((g) => g.id === id));
  if (!path) throw new Error(`catalog:cards: ${id} has no still: npm run catalog:clips records it`);
  return readFileSync(path);
};
const keep = (id: string, bytes: Uint8Array) => {
  const file = cardUrl(id, bytes);
  writeFileSync(join(PUBLIC_DIR, ...file.split('/')), bytes);
  console.log(`  ${file} ${Math.round(bytes.length / 1024)} KB`);
  return { file, ...CARD_SIZE };
};

if (wanted.length > 0 || wantApp) {
  mkdirSync(join(PUBLIC_DIR, CARD_DIR), { recursive: true });
  const font = readFileSync(createRequire(import.meta.url).resolve('@fontsource/unbounded/files/unbounded-latin-700-normal.woff2'));
  const browser = await chromium.launch({ channel: process.env.SAP_CARDS_CHANNEL ?? 'msedge', args: ['--mute-audio'] });
  try {
    const maker = await cardMaker(browser, font);
    for (const game of wanted) {
      const picture = still(game.id);
      list.games[game.id] = { ...keep(game.id, await maker.game(game.title, picture)), still: shortHash(picture), title: game.title };
    }
    if (wantApp) {
      const pictures = APP_CARD_GAMES.map(still);
      list.app = { ...keep('app', await maker.app(pictures)), title: APP_NAME, stills: Object.fromEntries(APP_CARD_GAMES.map((id, i) => [id, shortHash(pictures[i]!)])) };
    }
    await maker.close();
  } finally {
    await browser.close();
  }
}
// The list, then the files it no longer names: a card's old picture, a game that is gone.
writeFileSync(join(PUBLIC_DIR, CARD_DIR, CARD_LIST_FILE), cardListText(list));
for (const name of cardsDue(PUBLIC_DIR, games).stray) rmSync(join(PUBLIC_DIR, CARD_DIR, name));
const problems = cardProblems(PUBLIC_DIR, games);
console.log(`catalog:cards: ${wanted.length + (wantApp ? 1 : 0)} made; ${problems.length === 0 ? cardSummary(PUBLIC_DIR) : `${problems.length} still due:\n${problems.join('\n')}`}`);
if (problems.length > 0 && ids.length === 0) process.exitCode = 1;
