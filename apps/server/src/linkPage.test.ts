import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createChallenge, encodeChallenge } from '@sap/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LinkFacts } from './linkFacts';
import { createLinkPages, escapeHtml, readsLinks, type LinkPagesOptions } from './linkPage';
import { loadSite, serveSite, serveStatic, type Site } from './static';

const ORIGIN = 'https://play.sholagames.com';
const MADE = 'u-0123456789ab';
const PNG = `photos/11111111-2222-4333-8444-555555555555/${'a'.repeat(64)}.png`;
/** What reads links names itself; a player's browser says what it asks for. */
const READER = { 'user-agent': 'WhatsApp/2.23.20.0' };
const PLAYER = { 'user-agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36', 'sec-fetch-dest': 'document' };

let dir = '';
let site: Site;

function write(file: string, content: string) {
  const full = path.join(dir, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, content);
}

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'sap-links-'));
  write('index.html', '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="description" content="Swipe. Play. No more choosing." />\n    <title>Swipe And Play</title>\n    <script type="module" src="/assets/index-1.js"></script>\n  </head>\n  <body><div id="root"></div></body>\n</html>');
  write('studio/index.html', '<title>Studio</title>');
  write('assets/index-1.js', 'x');
  write(
    'catalog/index.json',
    JSON.stringify({
      games: [
        { id: 'beatcube', title: 'Beat Cube', description: 'Pop the balloons as they float up, before three of them get away.' },
        { id: 'plain', title: 'Plain' },
        { id: 'nocard', title: 'No Card', description: 'Lines.' },
      ],
    }),
  );
  for (const name of ['app.11111111.jpg', 'beatcube.22222222.jpg']) write(`share/${name}`, 'jpg');
  const card = (file: string) => ({ file, width: 1200, height: 630, still: '0a1b2c3d' });
  write('share/cards.json', JSON.stringify({ app: { file: '/share/app.11111111.jpg', width: 1200, height: 630 }, games: { beatcube: card('/share/beatcube.22222222.jpg'), nocard: card('/share/gone.33333333.jpg'), plain: card('https://evil.test/x.jpg') } }));
  write('_headers', ['/*', "  Content-Security-Policy: default-src 'self'", '  X-Robots-Tag: noindex', '  ! Access-Control-Allow-Origin', '/', '  Cache-Control: no-cache', '/share/*.jpg', '  Cache-Control: public, max-age=31536000, immutable'].join('\n'));
  site = loadSite(dir);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const nothing: LinkFacts = { game: async () => null, best: async () => null, creator: async () => false };
const pages = (over: Partial<LinkPagesOptions> = {}) => createLinkPages({ site, origin: ORIGIN, mediaOrigin: 'https://media.test', facts: nothing, ...over });
const ask = (address: string, over: Partial<LinkPagesOptions> = {}, init: RequestInit = {}) => serveSite(site, new Request(`${ORIGIN}${address}`, { headers: READER, ...init }), pages(over).page);

const plain = (text: string) => text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&');
/** The tags of a page by their name, and its title. */
async function tagsOf(answer: Promise<Response>): Promise<Record<string, string>> {
  const html = await (await answer).text();
  const out: Record<string, string> = { title: plain(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '') };
  for (const [, name = '', content = ''] of html.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]*)" \/>/g)) {
    expect(out[name], `${name} twice`).toBeUndefined();
    out[name] = plain(content);
  }
  return out;
}
const challenge = (game: string, target: number) => encodeChallenge(createChallenge({ game, target, id: 'Ab3_x-', now: 1_766_000_000_000 }));

describe('what a shared link shows (2026-12-29)', () => {
  it('a game’s link: its name, its line, its own picture and the best score to beat', async () => {
    const best = { ...nothing, best: async () => ({ score: 5005, handle: 'sam' }) };
    expect(await tagsOf(ask('/?g=beatcube&s=share', { facts: best }))).toEqual({
      title: 'Beat Cube · Swipe And Play',
      description: 'Best score: 5,005 by @sam. Pop the balloons as they float up, before three of them get away.',
      'og:type': 'website',
      'og:site_name': 'Swipe And Play',
      'og:locale': 'en_US',
      'og:title': 'Beat Cube',
      'og:description': 'Best score: 5,005 by @sam. Pop the balloons as they float up, before three of them get away.',
      'og:url': `${ORIGIN}/?g=beatcube&s=share`,
      'og:image': `${ORIGIN}/share/beatcube.22222222.jpg`,
      'og:image:type': 'image/jpeg',
      'og:image:width': '1200',
      'og:image:height': '630',
      'og:image:alt': 'A picture from the game Beat Cube',
      'twitter:card': 'summary_large_image',
      'twitter:title': 'Beat Cube',
      'twitter:description': 'Best score: 5,005 by @sam. Pop the balloons as they float up, before three of them get away.',
      'twitter:image': `${ORIGIN}/share/beatcube.22222222.jpg`,
      'twitter:image:alt': 'A picture from the game Beat Cube',
    });
    // Nobody named: "a player"; nobody holds it, or no answer: the line alone.
    expect((await tagsOf(ask('/?g=beatcube', { facts: { ...nothing, best: async () => ({ score: 7, handle: null }) } })))['og:description']).toMatch(/^Best score: 7 by a player\. Pop/);
    expect((await tagsOf(ask('/?g=beatcube')))['og:description']).toMatch(/^Pop the balloons/);
    // Copied from the address bar, the Feed's own address is the same link.
    expect((await tagsOf(ask('/?feed=1&g=beatcube&order=x')))['og:url']).toBe(`${ORIGIN}/?g=beatcube&s=share`);
  });

  it('a challenge: the score to beat; a token that does not read, or is another game’s, leaves the game', async () => {
    const token = challenge('beatcube', 5005);
    const tags = await tagsOf(ask(`/?g=beatcube&c=${token}&s=challenge`, { facts: { ...nothing, best: () => Promise.reject(new Error('never asked')) } }));
    expect(tags['og:title']).toBe('Beat 5,005 on Beat Cube');
    expect(tags['og:url']).toBe(`${ORIGIN}/?g=beatcube&c=${token}&s=challenge`);
    expect(tags['og:image']).toBe(`${ORIGIN}/share/beatcube.22222222.jpg`);
    for (const bad of [token.replace('5005', '9999'), challenge('plain', 5005), '%22%3E%3Cscript%3E', 'v1.x']) {
      const other = await tagsOf(ask(`/?g=beatcube&c=${bad}&s=challenge`));
      expect(other['og:title'], bad).toBe('Beat Cube');
      expect(other['og:url'], bad).toBe(`${ORIGIN}/?g=beatcube&s=share`);
    }
  });

  it('in French when the link says so: the words, the house’s line, the numbers; a creator’s own words stay', async () => {
    const facts: LinkFacts = { ...nothing, best: async () => ({ score: 5005, handle: null }), game: async () => ({ title: 'Mia Run', line: 'Run and jump.', picture: null }), creator: async () => true };
    const game = await tagsOf(ask('/?g=beatcube&s=share&l=fr', { facts }));
    expect(game['og:description']).toBe('Record\u00a0: 5\u00a0005, par un joueur. Éclate les ballons qui montent, avant que trois ne s’échappent.');
    expect(game['og:locale']).toBe('fr_FR');
    expect(game['og:url']).toBe(`${ORIGIN}/?g=beatcube&s=share&l=fr`);
    expect(game['og:image:alt']).toBe('Une image du jeu Beat Cube');
    expect((await tagsOf(ask(`/?g=beatcube&c=${challenge('beatcube', 5005)}&s=challenge&l=fr`)))['og:title']).toBe('Bats le score de 5\u00a0005 sur Beat Cube');
    expect((await tagsOf(ask(`/?g=${MADE}&s=share&l=fr`, { facts })))['og:description']).toBe('Record\u00a0: 5\u00a0005, par un joueur. Run and jump.');
    const player = await tagsOf(ask('/?creator=mia&l=fr', { facts }));
    expect([player['og:title'], player['og:description']]).toEqual(['@mia sur Swipe And Play', 'Découvre les jeux de @mia sur Swipe And Play']);
    expect((await tagsOf(ask('/?l=fr')))['og:description']).toBe('Glisse. Joue. Fini de choisir.');
    // English without it, whatever the reader's own language.
    expect((await tagsOf(ask('/?g=beatcube', {}, { headers: { ...READER, 'accept-language': 'fr-FR' } })))['og:locale']).toBe('en_US');
    expect((await tagsOf(ask('/?g=beatcube&l=xx')))['og:url']).toBe(`${ORIGIN}/?g=beatcube&s=share`);
  });

  it('a creator’s game: its name and its own picture where previews can show it, else the app’s', async () => {
    const made = (picture: string | null): Partial<LinkPagesOptions> => ({ facts: { ...nothing, game: async () => ({ title: 'Mia’s Run', line: null, picture }) } });
    const tags = await tagsOf(ask(`/?g=${MADE}&s=share`, made(PNG)));
    expect(tags['og:title']).toBe('Mia’s Run');
    expect(tags['og:description']).toBe('Play Mia’s Run on Swipe And Play');
    expect(tags['og:image']).toBe(`https://media.test/${PNG}`);
    expect(tags['og:image:type']).toBe('image/png');
    expect(tags['og:image:width']).toBeUndefined();
    for (const over of [made(null), { ...made(PNG), mediaOrigin: null }]) {
      const other = await tagsOf(ask(`/?g=${MADE}&s=share`, over));
      expect(other['og:image']).toBe(`${ORIGIN}/share/app.11111111.jpg`);
      expect(other['og:image:alt']).toBe('A few of the games on Swipe And Play');
    }
  });

  it('a game or a player that is not there shows the app, under the app’s own address', async () => {
    for (const address of ['/', '/?g=nothing-here', `/?g=${MADE}&s=share`, `/?g=${MADE}&c=${challenge(MADE, 9)}`, '/?creator=gone_away', '/?creator=%3Cb%3E', '/?g=%22%3E%3Cimg%20src=x%3E', '/?profile=1', '/@mia', '/any/where?x="><script>']) {
      const tags = await tagsOf(ask(address));
      expect(tags.title, address).toBe('Swipe And Play');
      expect(tags['og:title'], address).toBe('Swipe And Play');
      expect(tags['og:description'], address).toBe('Swipe. Play. No more choosing.');
      expect(tags['og:url'], address).toBe(`${ORIGIN}/`);
      expect(tags['og:image'], address).toBe(`${ORIGIN}/share/app.11111111.jpg`);
    }
  });

  it('a player’s page that is there, and the house’s own', async () => {
    const tags = await tagsOf(ask('/?creator=mia&g=beatcube', { facts: { ...nothing, creator: async () => true } }));
    expect([tags.title, tags['og:title'], tags['og:description'], tags['og:url']]).toEqual(['@mia on Swipe And Play', '@mia on Swipe And Play', 'See @mia’s games on Swipe And Play', `${ORIGIN}/?creator=mia`]);
    expect((await tagsOf(ask('/?creator=swipeandplay')))['og:title']).toBe('Swipe And Play');
  });

  it('a slow or failed answer: the general words after the wait, and the link keeps its own address', async () => {
    const never = () => new Promise<never>(() => undefined);
    const started = performance.now();
    const slow = await tagsOf(ask(`/?g=${MADE}&s=share`, { facts: { game: never, best: never, creator: never }, waitMs: 40 }));
    expect(performance.now() - started).toBeLessThan(400);
    expect(slow['og:title']).toBe('Swipe And Play');
    expect(slow['og:url']).toBe(`${ORIGIN}/?g=${MADE}&s=share`);
    const unknown = { game: async () => undefined, best: async () => undefined, creator: async () => undefined };
    expect((await tagsOf(ask('/?creator=mia', { facts: unknown })))['og:url']).toBe(`${ORIGIN}/?creator=mia`);
    const fails = () => Promise.reject(new Error('down'));
    expect((await tagsOf(ask(`/?g=${MADE}`, { facts: { game: fails, best: fails, creator: fails } })))['og:title']).toBe('Swipe And Play');
    // A slow best score takes only itself away.
    expect((await tagsOf(ask('/?g=beatcube', { facts: { ...nothing, best: never }, waitMs: 40 })))['og:title']).toBe('Beat Cube');
  });

  it('a player waits for nothing: Supabase is not asked, and the tab keeps the app’s name', async () => {
    const asked: string[] = [];
    const facts: LinkFacts = { game: async (id) => (asked.push(id), null), best: async (id) => (asked.push(id), null), creator: async (id) => (asked.push(id), false) };
    const tags = await tagsOf(ask('/?g=beatcube&s=share', { facts }, { headers: PLAYER }));
    expect([tags.title, tags['og:title']]).toEqual(['Swipe And Play', 'Beat Cube']);
    await ask(`/?g=${MADE}`, { facts }, { headers: PLAYER });
    await ask('/?creator=mia', { facts }, { headers: PLAYER });
    expect(asked).toEqual([]);
  });

  it('asks only for a game or a player there can be, the game before its best score', async () => {
    const asked: string[] = [];
    const facts: LinkFacts = { game: async (id) => (asked.push(`game ${id}`), null), best: async (id) => (asked.push(`best ${id}`), null), creator: async (id) => (asked.push(`creator ${id}`), false) };
    for (const address of ['/?g=nothing-here', '/?g=constructor', '/?g=__proto__', '/?g=../../etc', `/?g=${'x'.repeat(10_000)}`, '/?g=BEATCUBE', `/?creator=${'x'.repeat(10_000)}`, '/?creator=Mia', '/']) {
      expect((await tagsOf(ask(address, { facts })))['og:url'], address.slice(0, 40)).toBe(`${ORIGIN}/`);
    }
    expect(asked).toEqual([]);
    await ask(`/?g=${MADE}`, { facts });
    await ask('/?g=beatcube&g=plain', { facts });
    expect(asked).toEqual([`game ${MADE}`, `best ${MADE}`, 'best beatcube']);
  });

  it('tells what reads links from who opens them', () => {
    const is = (agent: string, dest?: string) => readsLinks(new Headers({ 'user-agent': agent, ...(dest ? { 'sec-fetch-dest': dest } : {}) }));
    const messages = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0';
    for (const agent of ['WhatsApp/2.23.20.0', 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'TelegramBot (like TwitterBot)', 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)', 'Slackbot-LinkExpanding 1.0', 'SkypeUriPreview Preview/0.5', messages, 'curl/8']) expect(is(agent), agent).toBe(true);
    expect(is(messages, 'document')).toBe(true);
    const chrome = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
    expect(is(chrome, 'document')).toBe(false);
    expect(is(`${chrome} Telegram-Android/11.4`, 'document')).toBe(false);
    expect(is(chrome.replace('Android 14', 'Android 9; CUBOT X19'), 'document')).toBe(false);
    // An iPhone before Safari named its asks.
    expect(is('Mozilla/5.0 (iPhone; CPU iPhone OS 15_7 like Mac OS X) AppleWebKit/605.1.15 Version/15.6 Mobile/15E148 Safari/604.1')).toBe(false);
  });

  it('escapes other people’s words, and never the visitor’s own come back', async () => {
    const title = `"><script>alert('1')</script>&amp; $& $\` \u202eevil`;
    const facts: LinkFacts = { ...nothing, game: async () => ({ title, line: 'two\nlines </title>', picture: null }) };
    const answer = await ask(`/?g=${MADE}&s=share&x="><script>bad()</script>#y`, { facts });
    const html = await answer.text();
    expect(html).not.toMatch(/<script>|bad\(\)|\u202e/);
    expect(html).toContain('<meta property="og:title" content="&quot;&gt;&lt;script&gt;alert(&#39;1&#39;)&lt;/script&gt;&amp;amp; $&amp; $` evil" />');
    expect(html).toContain('content="two lines &lt;/title&gt;"');
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(escapeHtml(' a\u0000\u2028b\t ')).toBe('a b');
    // Another host asked for: the addresses are our own all the same.
    const other = await serveSite(site, new Request('https://evil.test/?g=beatcube', { headers: READER }), pages().page);
    expect(await other.text()).not.toContain('evil.test');
  });

  it('is the built page otherwise: its body, its headers, one description', async () => {
    const answer = await ask('/?g=beatcube');
    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(answer.headers.get('content-security-policy')).toBe("default-src 'self'");
    expect(answer.headers.get('x-robots-tag')).toBe('noindex');
    expect(answer.headers.get('cache-control')).toBe('no-cache');
    expect(answer.headers.has('access-control-allow-origin')).toBe(false);
    expect(answer.headers.has('last-modified')).toBe(false);
    expect((await ask('/some/where')).headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
    const html = await answer.text();
    const built = await serveStatic(site, new Request(`${ORIGIN}/`)).text();
    const without = (text: string) => text.replace(/\s*<(?:meta (?:name|property)="(?:description|og:|twitter:)[^>]*|title>[^<]*<\/title)>/g, '');
    expect(without(html)).toBe(without(built));
    expect(Number(answer.headers.get('content-length'))).toBe(Buffer.byteLength(html));
    // Everything else is served as it was.
    expect(await (await ask('/studio/')).text()).toBe('<title>Studio</title>');
    expect(await (await ask('/assets/index-1.js?g=beatcube')).text()).toBe('x');
    expect((await ask('/', {}, { method: 'POST' })).status).toBe(405);
    expect((await ask('/index.html?g=beatcube')).headers.get('location')).toBe('/?g=beatcube');
  });

  it('has an ETag of its own for every link: 304 for the same tags only, HEAD as GET without its body', async () => {
    let score = 10;
    const facts: LinkFacts = { ...nothing, best: async () => ({ score, handle: 'sam' }) };
    const { page } = pages({ facts });
    const get = (address: string, headers: Record<string, string> = {}, method = 'GET') => serveSite(site, new Request(`${ORIGIN}${address}`, { method, headers: { ...READER, ...headers } }), page);
    const first = await get('/?g=beatcube');
    const etag = first.headers.get('etag') ?? '';
    expect(etag).toMatch(/^"[0-9a-f-]+"$/);
    expect((await get('/')).headers.get('etag')).not.toBe(etag);
    expect(serveStatic(site, new Request(`${ORIGIN}/`)).headers.get('etag')).not.toBe(etag);
    const again = await get('/?g=beatcube', { 'if-none-match': `W/${etag}` });
    expect([again.status, again.body, again.headers.get('etag'), again.headers.get('cache-control')]).toEqual([304, null, etag, 'no-cache']);
    expect((await get('/', { 'if-none-match': etag })).status).toBe(200);
    score = 11;
    expect((await get('/?g=beatcube', { 'if-none-match': etag })).status).toBe(200);
    const head = await get('/?g=beatcube', {}, 'HEAD');
    const whole = await get('/?g=beatcube', { range: 'bytes=0-99' });
    expect([head.status, head.body]).toEqual([200, null]);
    expect(whole.status).toBe(200);
    expect(head.headers.get('etag')).toBe(whole.headers.get('etag'));
    expect(head.headers.get('content-length')).toBe(String((await whole.arrayBuffer()).byteLength));
  });

  it('the page the service worker keeps for the whole app names no game', async () => {
    // Workbox asks for /index.html?__WB_REVISION__=<hash> and follows the redirect.
    const kept = await tagsOf(ask('/?__WB_REVISION__=0a1b', {}, { headers: { ...PLAYER, 'sec-fetch-dest': 'empty' } }));
    expect(kept).toEqual(await tagsOf(ask('/', {}, { headers: PLAYER })));
    expect(kept['og:url']).toBe(`${ORIGIN}/`);
  });

  it('robots.txt lets in what reads links, and still nobody else', () => {
    const groups = readFileSync(path.join(__dirname, '..', '..', 'web', 'public', 'robots.txt'), 'utf8').replace(/^#.*\n/gm, '').trim().split(/\n\s*\n/);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toBe('User-agent: *\nDisallow: /');
    expect(groups[1]?.split('\n').at(-1)).toBe('Disallow:');
    for (const name of ['facebookexternalhit', 'WhatsApp', 'Twitterbot', 'TelegramBot', 'Discordbot', 'Slackbot', 'LinkedInBot']) expect(groups[1]).toContain(`User-agent: ${name}\n`);
    expect(groups[1]).not.toMatch(/google|bing|\*/i);
  });

  it('without its pictures: the app’s for a game, none without that; a list that does not read is no list', async () => {
    expect((await tagsOf(ask('/?g=nocard')))['og:image']).toBe(`${ORIGIN}/share/app.11111111.jpg`);
    expect((await tagsOf(ask('/?g=plain')))['og:image']).toBe(`${ORIGIN}/share/app.11111111.jpg`);
    expect(pages().pictures).toEqual({ games: 1, of: 3, app: true });
    const bare = { ...site, files: new Map(site.files) };
    bare.files.delete('/share/cards.json');
    const tags = await tagsOf(ask('/?g=beatcube', { site: bare }));
    expect(tags['og:title']).toBe('Beat Cube');
    expect(tags['og:image']).toBeUndefined();
    expect(tags['twitter:card']).toBe('summary');
    expect((await ask('/share/beatcube.22222222.jpg')).headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    // A picture of another release is not the app's page under a picture's name.
    const gone = await ask('/share/beatcube.00000000.jpg');
    expect([gone.status, gone.headers.get('cache-control')]).toEqual([404, 'no-store']);
  });
});
