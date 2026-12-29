import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { dressed, KEEPER_URL, keeperEtag, keeperTag, MENDED_RUNTIMES, OWN_FILES_URL, withKeeper, withMendedRuntime, withOwnFiles } from './keeper';

// Part 6 ("Share my run"): the rolling recorder the game origin adds to the feed's game pages.
describe('the keeper on the game origin’s pages', () => {
  it('names a hosted keeper whose bytes match its name', async () => {
    expect(KEEPER_URL).toMatch(/^\/assets\/sap-keep-[0-9a-f]{8}\.js$/);
    const { createHash } = await import('node:crypto');
    const bytes = readFileSync(path.resolve(__dirname, '..', 'public', KEEPER_URL.slice(1)));
    expect(createHash('sha256').update(bytes).digest('hex').slice(0, 8)).toBe(/sap-keep-([0-9a-f]{8})/.exec(KEEPER_URL)![1]);
  });

  it('adds one classic script from this origin before the last </body>, once', () => {
    const page = '<!doctype html>\n<html><body>\n<script src="sap-sdk.js"></script>\n<script src="game.js"></script>\n</body>\n</html>\n';
    const once = withKeeper(page);
    expect(once).toBe(page.replace('</body>', `${keeperTag()}\n</body>`));
    expect(withKeeper(once)).toBe(once);
    expect(withKeeper('<BODY>x</BODY>', '/assets/sap-keep-0123abcd.js')).toBe('<BODY>x<script src="/assets/sap-keep-0123abcd.js"></script>\n</BODY>');
    expect(withKeeper('no body', '/assets/sap-keep-0123abcd.js')).toBe('no body\n<script src="/assets/sap-keep-0123abcd.js"></script>\n');
  });

  it('every catalog build’s page takes it after its own scripts, its files left as they are', () => {
    const dir = path.resolve(__dirname, '..', 'public', 'builds');
    for (const id of ['armymerge', 'pop-parade']) {
      const page = readFileSync(path.join(dir, id, 'index.html'), 'utf8');
      expect(page).not.toContain('sap-keep');
      const served = withKeeper(page);
      expect(served.indexOf(keeperTag())).toBeGreaterThan(page.lastIndexOf('</script>'));
      expect(served.replace(`${keeperTag()}\n`, '')).toBe(page);
    }
  });

  it('marks the ETag with the keeper’s hash, weak or strong', () => {
    expect(keeperEtag('"abc"', '/assets/sap-keep-0123abcd.js')).toBe('"abc-k0123abcd"');
    expect(keeperEtag('W/"abc"', '/assets/sap-keep-0123abcd.js')).toBe('W/"abc-k0123abcd"');
  });
});

// 2026-12-29, iPhones: Safari draws a game's own pictures with WebGL only when they were asked for with CORS.
describe('the helper for a game’s own pictures', () => {
  const file = path.resolve(__dirname, '..', 'public', OWN_FILES_URL.slice(1));
  const code = readFileSync(file, 'utf8');

  it('is hosted under the hash of its content, and comes before every other script of the page, once', async () => {
    const { createHash } = await import('node:crypto');
    expect(createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 8)).toBe(/sap-own-([0-9a-f]{8})/.exec(OWN_FILES_URL)![1]);
    const tag = `<script src="${OWN_FILES_URL}"></script>`;
    const once = withOwnFiles('<!doctype html>\n<html><head lang="en"><script src="a.js"></script></head><body></body></html>');
    expect(once).toBe(`<!doctype html>\n<html><head lang="en">\n${tag}<script src="a.js"></script></head><body></body></html>`);
    expect(withOwnFiles(once)).toBe(once);
    expect(withOwnFiles('<!doctype html><header>x</header><script src="a.js"></script>')).toBe(`<!doctype html><header>x</header>${tag}\n<script src="a.js"></script>`);
    expect(withOwnFiles('no script')).toBe(`no script\n${tag}\n`);
  });

  /** The helper run on a stand-in for the page: what `crossOrigin` a picture has when its address is set. */
  const run = (origin: string) => {
    class Element {
      attributes: Record<string, unknown> = {};
      setAttribute(name: string, value: unknown) {
        this.attributes[name] = value;
      }
    }
    class HTMLImageElement extends Element {
      crossOrigin: string | null = null;
      #src = '';
      get src() {
        return this.#src;
      }
      set src(value: string) {
        this.#src = value;
      }
    }
    const page = 'https://games.example/builds/x/';
    new Function('self', 'document', 'HTMLImageElement', 'Element', code)({ origin }, { baseURI: page, URL: page }, HTMLImageElement, Element);
    return (url: string, set: (img: HTMLImageElement) => void = (img) => void (img.src = url)) => {
      const img = new HTMLImageElement();
      set(img);
      return img;
    };
  };

  it('asks for the page’s own pictures with CORS, and leaves every other one as the game asked', () => {
    const picture = run('null');
    expect(picture('assets/a.webp')).toMatchObject({ crossOrigin: 'anonymous', src: 'assets/a.webp' });
    expect(picture('https://games.example/assets/a.webp').crossOrigin).toBe('anonymous');
    expect(picture('', (img) => img.setAttribute('SRC', '/assets/a.webp')).crossOrigin).toBe('anonymous');
    for (const url of ['https://elsewhere.example/a.png', 'data:image/png;base64,AA', 'blob:null/1', 'http://[']) expect(picture(url).crossOrigin, url).toBeNull();
    expect(
      picture('', (img) => {
        img.crossOrigin = 'use-credentials';
        img.src = 'a.webp';
      }).crossOrigin,
    ).toBe('use-credentials');
    expect(picture('', (img) => img.setAttribute('alt', 'a.webp'))).toMatchObject({ crossOrigin: null, attributes: { alt: 'a.webp' } });
  });

  it('does nothing outside a sandbox', () => {
    expect(run('https://games.example')('assets/a.webp').crossOrigin).toBeNull();
  });
});

// 2026-12-29: on a slow phone the engine turned the sun when it lowered its quality, and two games went nearly black.
describe('the mended engine files', () => {
  const hosted = (hash: string) => readFileSync(path.resolve(__dirname, '..', 'public', 'assets', `mminer-runtime-${hash}.js`));

  it('are hosted under their own hash, differ from the old file in that one piece, and leave the sun alone', async () => {
    const { createHash } = await import('node:crypto');
    for (const [old, mended] of Object.entries(MENDED_RUNTIMES)) {
      expect(createHash('sha256').update(hosted(mended)).digest('hex').slice(0, 8)).toBe(mended);
      const [was, is] = [hosted(old).toString(), hosted(mended).toString()];
      let from = 0;
      while (was[from] === is[from]) from++;
      let end = 0;
      while (was.at(-1 - end) === is.at(-1 - end)) end++;
      const taken = was.slice(from, was.length - end);
      expect(taken.length).toBeLessThan(60);
      expect(was.slice(from - 20, was.length - end + 160)).toMatch(/this\.sunEntity&&\w+\(this\.sunEntity,\w+,this\.quality\).*Quality: /);
      expect(is.slice(from, is.length - end)).not.toMatch(/Angle|sunEntity,/);
      expect(MENDED_RUNTIMES[mended], 'a mended file needs no further one').toBeUndefined();
    }
  });

  it('take the place of the old one in a game’s page, and nothing else changes', () => {
    const page = (hash: string) => `<body><script src="/assets/mminer-runtime-${hash}.js"></script></body>`;
    expect(withMendedRuntime(page('a3465215'))).toBe(page('79c5682e'));
    expect(withMendedRuntime(page('79c5682e'))).toBe(page('79c5682e'));
    expect(withMendedRuntime(page('0123abcd'))).toBe(page('0123abcd'));
    expect(dressed(dressed(page('a3465215')))).toBe(dressed(page('a3465215')));
    expect(dressed(page('a3465215'))).toContain('/assets/mminer-runtime-79c5682e.js');
  });
});
