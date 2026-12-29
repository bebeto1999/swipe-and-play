import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { APP_NAME, HOUSE_HANDLE, STUDIO_GAME_ID_PATTERN } from '@sap/shared';
import { readyWords, sayIn, type Language, type Say } from '@sap/shared/i18n';
import { appCard, challengeCard, creatorCard, gameCard, type LinkBest, type LinkCard, type LinkGame } from '@sap/shared/link-card';
import { linkAddress, readLink, type AppLink } from '@sap/shared/links';
import { FR } from '@sap/web/src/i18n/fr';
import type { LinkFacts } from './linkFacts';
import { DEFAULT_CACHE_CONTROL, etagMatches, type AppPage, type Site, type SiteFile } from './static';

/**
 * What a shared link shows in a chat or a post (the owner, 2026-12-29: "i want link to show extra info and the game picture
 * not the app icon"). WhatsApp, Messages, Telegram, Instagram, Facebook, Discord and the like read the link's page once
 * and make their preview from the tags in its head (Open Graph, Twitter's card), running none of its scripts. The app is
 * one page for every address, so its host writes the tags for the address that was asked (docs/server.md "What a shared
 * link shows"): the app's page as built, with the tags of that link in the place of its title.
 *
 * - The words: `@sap/shared` `linkCard.ts`, in the language the link carries (`links.ts`).
 * - The pictures: the cards of `/share/cards.json` (made with the catalog, `npm run catalog:cards`), read once at start. A game
 *   without its card shows the app's; without that one, the preview has no picture.
 * - Never the visitor's own words: a link is read into what it names (a game of the catalog, a sound challenge, a player's
 *   handle) and the address in the tags is made again from that, on our own origin. Titles and names are other people's
 *   words: everything is escaped.
 * - A player opening the page waits for nothing: the tags say what the site's own files know. Only what reads links for a
 *   preview (`readsLinks`) gets what Supabase knows, a creator's game or the best score, and waits `FACTS_WAIT_MS`
 *   for it at most; without an answer, the general words.
 * - The page has its own ETag (the file's and the tags'), so a kept copy is only ever used again for the same tags. The
 *   service worker keeps the page of `/`, which names no game (`apps/web/vite.config.ts`).
 */

/** How long what reads a link waits for Supabase. */
export const FACTS_WAIT_MS = 800;

/** A picture of `cards.json`, or a creator's own (its size not known). */
interface Picture {
  file: string;
  width?: number;
  height?: number;
}

interface Cards {
  app: Picture | null;
  games: Map<string, Picture>;
}

export interface LinkPagesOptions {
  site: Site;
  /** The site's own address (`https://play.sholagames.com`): every address in the tags is on it. */
  origin: string;
  /** Where the media bucket is read (a creator's own picture); null: the app's picture stands in. */
  mediaOrigin?: string | null;
  /** Null without Supabase: creators' games get the general words, and no best score is named. */
  facts?: LinkFacts | null;
  waitMs?: number;
}

export interface LinkPages {
  page: AppPage;
  /** How many games of the catalog have their picture (logged at start). */
  pictures: { games: number; of: number; app: boolean };
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/**
 * Text for the page's head, whoever wrote it: on one line, nothing hidden in it (control characters, and the marks that
 * turn the direction of what follows), every character that means something in HTML written as its entity.
 */
export const escapeHtml = (text: string): string =>
  text
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, '')
    .trim()
    .replace(/[&<>"']/g, (sign) => ENTITIES[sign] as string);

/**
 * Whether what asks makes a preview of the link, not a player opening it. Every browser names what it asks a page for
 * (`Sec-Fetch-Dest`: Chrome since 2020, Firefox 2021, Safari 2023); what reads links does not, but for Messages on an iPhone,
 * which may ask with the phone's own browser and gives itself Facebook's and Twitter's names. An older iPhone is a player.
 */
export function readsLinks(headers: Headers): boolean {
  const agent = headers.get('user-agent') ?? '';
  // (A Cubot is a phone.)
  if (/(?<!cu)bot\b|facebookexternalhit|whatsapp\/|uripreview/i.test(agent)) return true;
  return !headers.has('sec-fetch-dest') && !/iPhone|iPad/.test(agent);
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isSide = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 4096;

function readJson(site: Site, name: string): unknown {
  const file = site.files.get(name)?.file;
  if (!file) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as unknown;
  } catch {
    return null;
  }
}

/** `/share/cards.json`: only the pictures that are in the site as well. */
export function readCards(site: Site): Cards {
  const list = readJson(site, '/share/cards.json');
  const picture = (value: unknown): Picture | null => {
    if (!isRecord(value) || typeof value.file !== 'string' || !/^\/share\/[\w.-]+\.(?:jpe?g|png)$/.test(value.file) || !site.files.has(value.file)) return null;
    return { file: value.file, ...(isSide(value.width) && isSide(value.height) ? { width: value.width, height: value.height } : {}) };
  };
  const games = new Map<string, Picture>();
  if (!isRecord(list)) return { app: null, games };
  for (const [id, value] of Object.entries(isRecord(list.games) ? list.games : {})) {
    const card = picture(value);
    if (card) games.set(id, card);
  }
  return { app: picture(list.app), games };
}

/** The catalog's own games by id, their names and lines (the same file the app reads). */
export function readHouseGames(site: Site): Map<string, LinkGame> {
  const index = readJson(site, '/catalog/index.json');
  const games = new Map<string, LinkGame>();
  for (const game of isRecord(index) && Array.isArray(index.games) ? (index.games as unknown[]) : []) {
    if (!isRecord(game) || typeof game.id !== 'string' || typeof game.title !== 'string') continue;
    games.set(game.id, { title: game.title, line: typeof game.description === 'string' ? game.description : null, house: true });
  }
  return games;
}

/** What a link shows: its words, its picture (null: the app's), and the address it is known by. */
interface Shown {
  card: LinkCard;
  picture: Picture | null;
  link: AppLink;
}

const LOCALES: Record<Language, string> = { en: 'en_US', fr: 'fr_FR' };

/** `answer`, or undefined when it fails or once `ms` have passed (it goes on: `linkFacts.ts` keeps it for the next one). */
function within<T>(answer: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms);
  });
  return Promise.race([answer.catch(() => undefined), late]).finally(() => clearTimeout(timer));
}

export function createLinkPages(options: LinkPagesOptions): LinkPages {
  const { site, facts = null } = options;
  const origin = new URL(options.origin).origin;
  const media = options.mediaOrigin ? new URL(options.mediaOrigin).origin : null;
  const waitMs = options.waitMs ?? FACTS_WAIT_MS;
  const cards = readCards(site);
  const house = readHouseGames(site);
  const says: Record<Language, Say> = { en: sayIn('en'), fr: sayIn('fr', readyWords(FR)) };

  // The built page around the place of its title; its own description goes, the tags bring the link's.
  const html = readFileSync((site.files.get('/index.html') as SiteFile).file, 'utf8').replace(/[ \t]*<meta name="description"[^>]*>\r?\n?/, '');
  const [title = ''] = /<title>[^<]*<\/title>/.exec(html) ?? [];
  const at = title ? html.indexOf(title) : -1;
  const before = html.slice(0, at);
  const after = html.slice(at + title.length);

  const general = (say: Say, link: AppLink = { kind: 'app' }): Shown => ({ card: appCard(say), picture: null, link });
  const shownGame = (say: Say, link: AppLink, game: LinkGame, picture: Picture | null, best: LinkBest | null): Shown => ({
    card: link.kind === 'challenge' ? challengeCard(say, game, link.challenge.target) : gameCard(say, game, best),
    picture,
    link,
  });

  /**
   * What a link shows, at once when the site's own files say it all. `known`: Supabase, for what reads links only. A game or a
   * player that is not there shows the app under the app's own address; one that is only not known now keeps its own
   * address, or Facebook would take that link for the app's from then on.
   */
  const show = (link: AppLink, say: Say, known: LinkFacts | null): Shown | Promise<Shown> => {
    if (link.kind === 'app') return general(say);
    if (link.kind === 'creator') {
      if (link.handle === HOUSE_HANDLE) return { card: creatorCard(say, link.handle), picture: null, link };
      if (!known) return general(say, link);
      return within(known.creator(link.handle), waitMs).then((there) => (there ? { card: creatorCard(say, link.handle), picture: null, link } : general(say, there === false ? undefined : link)));
    }
    const id = link.kind === 'challenge' ? link.challenge.game : link.game;
    // Asked for a game there can be only, not for any word a link has as its game. A challenge has its own score to beat: the
    // best score stays out of it.
    const best = () => (known && link.kind === 'game' ? within(known.best(id), waitMs) : null);
    const own = house.get(id);
    if (own) {
      const picture = cards.games.get(id) ?? null;
      const record = best();
      return record ? record.then((score) => shownGame(say, link, own, picture, score ?? null)) : shownGame(say, link, own, picture, null);
    }
    if (!STUDIO_GAME_ID_PATTERN.test(id)) return general(say);
    if (!known) return general(say, link);
    // The game first: only so many questions go out at once, and its name matters more than its best score.
    return Promise.all([within(known.game(id), waitMs), best()]).then(([game, score]) => {
      if (!game) return general(say, game === null ? undefined : link);
      return shownGame(say, link, { title: game.title, line: game.line, house: false }, media && game.picture ? { file: `${media}/${game.picture}` } : null, score ?? null);
    });
  };

  const tags = ({ card, picture, link }: Shown, language: Language, say: Say, reader: boolean): string => {
    const image = picture ?? cards.app;
    const alt = picture ? card.alt : appCard(say).alt;
    const name = card.title.includes(APP_NAME) ? card.title : `${card.title} · ${APP_NAME}`;
    const property = (key: string, value: string | number) => `<meta property="${key}" content="${escapeHtml(String(value))}" />`;
    const named = (key: string, value: string) => `<meta name="${key}" content="${escapeHtml(value)}" />`;
    return [
      // The app never writes its title: a player's tab keeps the app's name, whatever game it is on by then.
      reader ? `<title>${escapeHtml(name)}</title>` : title,
      named('description', card.line),
      property('og:type', 'website'),
      property('og:site_name', APP_NAME),
      property('og:locale', LOCALES[language]),
      property('og:title', card.title),
      property('og:description', card.line),
      property('og:url', linkAddress(link, origin, language)),
      ...(image
        ? [
            property('og:image', new URL(image.file, origin).href),
            property('og:image:type', /\.png$/.test(image.file) ? 'image/png' : 'image/jpeg'),
            ...(image.width && image.height ? [property('og:image:width', image.width), property('og:image:height', image.height)] : []),
            property('og:image:alt', alt),
          ]
        : []),
      named('twitter:card', image ? 'summary_large_image' : 'summary'),
      named('twitter:title', card.title),
      named('twitter:description', card.line),
      ...(image ? [named('twitter:image', new URL(image.file, origin).href), named('twitter:image:alt', alt)] : []),
    ].join('\n    ');
  };

  const answer = (request: Request, entry: SiteFile, head: string): Response => {
    const etag = `${entry.etag.slice(0, -1)}-${createHash('sha256').update(head).digest('hex').slice(0, 16)}"`;
    // No Last-Modified (a best score changes when the file does not) and no ranges: the page is made whole each time.
    const headers = new Headers({ 'content-type': entry.type, etag, 'cache-control': DEFAULT_CACHE_CONTROL });
    if (etagMatches(request.headers.get('if-none-match'), etag)) return new Response(null, { status: 304, headers });
    const body = Buffer.from(before + head + after, 'utf8');
    headers.set('content-length', String(body.length));
    return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers });
  };

  return {
    pictures: { games: [...house.keys()].filter((id) => cards.games.has(id)).length, of: house.size, app: cards.app !== null },
    page(request, url, entry) {
      // A page without a title has no place for the tags: as it was built.
      if (at < 0) return null;
      const { link, language } = readLink(url.searchParams);
      const say = says[language];
      const reader = readsLinks(request.headers);
      const shown = show(link, say, reader ? facts : null);
      return shown instanceof Promise ? shown.then((known) => answer(request, entry, tags(known, language, say, reader))) : answer(request, entry, tags(shown, language, say, reader));
    },
  };
}
