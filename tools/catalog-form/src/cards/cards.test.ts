import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_NAME } from '@sap/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CATALOG_DEFINITIONS } from '../definitions';
import { buildCatalog } from '../form';
import { APP_CARD_GAMES, appCardHtml, gameCardHtml } from './card';
import { CARD_BUDGET_BYTES, cardListText, cardProblems, cardUrl, jpegSize, readCardList, shortHash, type CardGame, type CardList } from './list';

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'apps', 'web', 'public');

describe('the pictures of shared links, as committed', () => {
  const games = buildCatalog(CATALOG_DEFINITIONS).entries;

  it('every game of the catalog has its card, made from the still it has now (else: npm run catalog:cards)', () => {
    expect(cardProblems(PUBLIC_DIR, games)).toEqual([]);
  });

  it('is the list the server reads: a JPEG of 1200 by 630 for the app and for each game, light enough for WhatsApp', () => {
    const list = readCardList(PUBLIC_DIR)!;
    expect(Object.keys(list.games).sort()).toEqual(games.map((g) => g.id).sort());
    for (const [id, card] of [['app', list.app] as const, ...Object.entries(list.games)]) {
      expect(card.file).toMatch(new RegExp(`^/share/${id}\\.[0-9a-f]{8}\\.jpg$`));
      expect([card.width, card.height], id).toEqual([1200, 630]);
      expect(readFileSync(join(PUBLIC_DIR, card.file)).length, id).toBeLessThan(300_000);
    }
  });
});

/** The least that is a JPEG of a size: its start and its frame's header, then `rest`. */
const jpeg = (rest: string, width = 1200, height = 630) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0]), Buffer.from(rest)]);

describe('the check of the cards', () => {
  let dir: string;
  const game = (id: string, title = id): CardGame => ({ id, title, preview: { still: `/catalog/assets/${id}/preview.webp` } }) as CardGame;
  const games = [...APP_CARD_GAMES.map((id) => game(id)), game('mygame', 'My Game')];
  const record = (id: string, still: string) => {
    mkdirSync(join(dir, 'catalog', 'assets', id), { recursive: true });
    writeFileSync(join(dir, 'catalog', 'assets', id, 'preview.webp'), still);
  };
  const keep = (id: string, bytes: Buffer) => {
    const file = cardUrl(id, bytes);
    writeFileSync(join(dir, file), bytes);
    return { file, width: 1200, height: 630 };
  };
  const write = (change: (list: CardList) => void = () => undefined) => {
    const hash = (id: string) => shortHash(Buffer.from(`still of ${id}`));
    const list: CardList = {
      app: { ...keep('app', jpeg('app')), title: APP_NAME, stills: Object.fromEntries(APP_CARD_GAMES.map((id) => [id, hash(id)])) },
      games: Object.fromEntries(games.map((g) => [g.id, { ...keep(g.id, jpeg(g.id)), still: hash(g.id), title: g.title }])),
    };
    change(list);
    writeFileSync(join(dir, 'share', 'cards.json'), cardListText(list));
    return list;
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'sap-cards-'));
    mkdirSync(join(dir, 'share'));
    for (const g of games) record(g.id, `still of ${g.id}`);
    write();
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('says nothing when every game and the app have theirs', () => {
    expect(cardProblems(dir, games)).toEqual([]);
  });

  it('refuses a game without a card, and one whose still or name changed since', () => {
    expect(cardProblems(dir, [...games, { ...game('newgame'), preview: game('mygame').preview! }])).toEqual(['card: newgame: has none (npm run catalog:cards)']);
    record('mygame', 'recorded again');
    expect(cardProblems(dir, games)).toEqual(['card: mygame: was made from an older still (npm run catalog:cards)']);
    record('mygame', 'still of mygame');
    expect(cardProblems(dir, [...games.slice(0, -1), game('mygame', 'New Name')])).toEqual(["card: mygame: shows the game's old name (My Game) (npm run catalog:cards)"]);
  });

  it("refuses the app's own card when a game on it was recorded again or is gone", () => {
    const [first] = APP_CARD_GAMES;
    record(first!, 'recorded again');
    expect(cardProblems(dir, games)).toEqual(["card: the app's own: was made from older stills (npm run catalog:cards)", `card: ${first}: was made from an older still (npm run catalog:cards)`]);
    const left = cardProblems(dir, games.slice(1));
    expect(left[0]).toContain(`shows ${first}, which is no game with a still`);
    expect(left, 'its own card and picture stay behind').toHaveLength(3);
  });

  it('refuses every card once the app has another name: it is written on each', () => {
    write((list) => (list.app.title = 'Old Name'));
    const problems = cardProblems(dir, games);
    expect(problems).toHaveLength(games.length + 1);
    for (const line of problems) expect(line).toContain("shows the app's old name (Old Name)");
  });

  it('refuses a file that is gone, changed under its name, too heavy or no JPEG of the size, and one nobody uses', () => {
    const at = (list: CardList) => join(dir, list.games.mygame!.file);
    rmSync(at(write()));
    expect(cardProblems(dir, games)[0]).toMatch(/mygame: \/share\/mygame\.[0-9a-f]{8}\.jpg is missing/);
    writeFileSync(at(write()), jpeg('other bytes'));
    expect(cardProblems(dir, games)[0]).toContain('holds other bytes than its name says');
    for (const [bytes, why] of [
      [jpeg('x'.repeat(CARD_BUDGET_BYTES)), 'over the budget'],
      [jpeg('x', 600, 315), 'is not a JPEG of 1200 by 630'],
      [Buffer.from('RIFF....WEBPVP8 '), 'is not a JPEG of 1200 by 630'],
    ] as const) {
      const old = at(write());
      write((list) => Object.assign(list.games.mygame!, keep('mygame', bytes)));
      const problems = cardProblems(dir, games);
      expect(problems[0]).toContain(why);
      expect(problems[1], 'the one it replaced').toBe(`stray: share/${old.split(/[\\/]/).pop()}, no card's file (npm run catalog:cards)`);
      rmSync(join(dir, readCardList(dir)!.games.mygame!.file));
    }
  });

  it('refuses a list that cannot be read: nothing is taken for a card', () => {
    for (const text of ['{', '{}', JSON.stringify({ app: { file: 'https://evil.example/x.jpg' }, games: {} })]) {
      writeFileSync(join(dir, 'share', 'cards.json'), text);
      expect(readCardList(dir)).toBeNull();
      expect(cardProblems(dir, games)[0]).toContain('no list of cards that can be read');
    }
  });

  it('writes the same list for the same cards, whatever their order', () => {
    const list = write();
    expect(cardListText({ app: list.app, games: Object.fromEntries(Object.entries(list.games).reverse()) })).toBe(cardListText(list));
  });
});

describe('the cards’ look', () => {
  it('writes a game’s name as text, never as markup, and refuses letters the face lacks', () => {
    const html = gameCardHtml('Clean & <b>Shine</b>', 'data:still', 'data:font');
    expect(html).toContain('Clean &#38; &#60;b&#62;Shine&#60;/b&#62;');
    expect(gameCardHtml('Merge Café', 'data:still', 'data:font')).toContain('>Merge Café<');
    expect(() => gameCardHtml('Łódź', 'data:still', 'data:font')).toThrow('has a letter');
  });

  it('has no word but the names, so one card serves every language', () => {
    const words = (html: string) => html.replace(/<style>.*?<\/style>/s, '').replace(/<[^>]*>/g, ' ').trim().split(/\s{2,}/);
    expect(words(gameCardHtml('Beat Cube', 'data:still', 'data:font'))).toEqual(['Beat Cube', APP_NAME]);
    expect(words(appCardHtml(APP_CARD_GAMES.map(() => 'data:still'), 'data:font'))).toEqual([APP_NAME]);
  });
});

it('reads a JPEG’s size from its own header', () => {
  expect(jpegSize(jpeg('', 321, 654))).toEqual({ width: 321, height: 654 });
  for (const bytes of [Buffer.alloc(0), Buffer.from([0xff, 0xd8]), Buffer.from('GIF89a')]) expect(jpegSize(bytes)).toBeNull();
});
