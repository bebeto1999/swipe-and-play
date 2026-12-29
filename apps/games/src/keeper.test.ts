import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { dressed, KEEPER_URL, keeperEtag, keeperTag, MENDED_RUNTIMES, OWN_FILES_URL, withKeeper, withMendedRuntime, withOwnFiles } from './keeper';

const { mend } = await import(/* @vite-ignore */ new URL('../../../scripts/mend-runtimes.mjs', import.meta.url).href);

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

  it('are hosted under their own hash, are the old file with those pieces changed', async () => {
    const { createHash } = await import('node:crypto');
    for (const [old, mended] of Object.entries(MENDED_RUNTIMES)) {
      expect(createHash('sha256').update(hosted(mended)).digest('hex').slice(0, 8)).toBe(mended);
      // The old file with the script's own changes and nothing else (scripts/mend-runtimes.mjs).
      expect(hosted(mended).toString() === mend(hosted(old).toString())).toBe(true);
      expect(MENDED_RUNTIMES[mended], 'a mended file needs no further one').toBeUndefined();
    }
  });

  it('take the place of the old one in a game’s page, and nothing else changes', () => {
    const page = (hash: string) => `<body><script src="/assets/mminer-runtime-${hash}.js"></script></body>`;
    expect(withMendedRuntime(page('a3465215'))).toBe(page('06778845'));
    expect(withMendedRuntime(page('06778845'))).toBe(page('06778845'));
    expect(withMendedRuntime(page('0123abcd'))).toBe(page('0123abcd'));
    expect(dressed(dressed(page('a3465215')))).toBe(dressed(page('a3465215')));
    expect(dressed(page('a3465215'))).toContain('/assets/mminer-runtime-06778845.js');
  });
});

// 2026-12-29, iPhones: a page may start sound only in a tap, and the tap on Play is not in the game's page. The app's message sent in that tap counts.
describe('the helper asks for sound as Play is tapped', () => {
  const code = readFileSync(path.resolve(__dirname, '..', 'public', OWN_FILES_URL.slice(1)), 'utf8');
  /**
   * A page under WebKit's rule (AudioContext.cpp): `resume()` needs a tap in this very page; `suspend()` also takes the tap that came with a message, and
   * frees the context for good. From Safari 27.3 (`later`) both are carried out after the message, when only a sound that was started in the tap and
   * has just ended still speaks for it.
   */
  const page = ({ vendor = 'Apple Computer, Inc.', origin = 'null', later = false } = {}) => {
    let message = false;
    let ended = -Infinity;
    const forMedia = () => message || performance.now() - ended < 1000;
    class AudioContext {
      now = 'suspended';
      locked = true;
      line: Promise<void> = Promise.resolve();
      constructor(readonly options?: { sampleRate?: number }) {}
      get state() {
        return this.now;
      }
      do(what: () => void) {
        if (later) this.line = this.line.then(() => new Promise<void>((done) => setTimeout(done))).then(what);
        else what();
      }
      async resume() {
        this.do(() => void (this.locked || (this.now = 'running')));
      }
      async suspend() {
        this.do(() => {
          if (this.locked && !forMedia()) return;
          this.locked = false;
          this.now = 'suspended';
        });
      }
    }
    class Audio {
      onended: (() => void) | null = null;
      constructor(readonly src: string) {}
      async play() {
        if (!forMedia()) throw new Error('NotAllowedError');
        setTimeout(() => {
          ended = performance.now();
          this.onended?.();
        }, 20);
      }
    }
    class Element { setAttribute() { /* not looked at here */ } }
    class HTMLImageElement extends Element { get src() { return ''; } set src(_: string) { /* not looked at here */ } }
    const parent = {};
    const handlers: ((event: unknown) => void)[] = [];
    const window: Record<string, unknown> = { origin, AudioContext, webkitAudioContext: AudioContext };
    const names = ['self', 'navigator', 'parent', 'addEventListener', 'HTMLImageElement', 'Element', 'document', 'Audio', 'URL'];
    new Function(...names, code)(window, { vendor }, parent, (_: string, handler: (event: unknown) => void) => handlers.push(handler), HTMLImageElement, Element, {}, Audio, { createObjectURL: () => 'blob:quiet' });
    const say = (data: unknown, tapped: boolean, source: unknown = parent) => {
      message = tapped;
      for (const handler of handlers) handler({ source, data });
      message = false;
    };
    const make = (options?: object) => new (window.AudioContext as new (options?: object) => InstanceType<typeof AudioContext>)(options);
    return { say, make, AudioContext, listens: handlers.length > 0 };
  };
  const aWhile = () => new Promise((done) => setTimeout(done, 120));

  for (const later of [false, true]) {
    it(`what the game has made and the first two it will make may play from then on (${later ? 'Safari 27.3' : 'before'})`, async () => {
      const { say, make, AudioContext } = page({ later });
      const early = make();
      say({ type: 'sap:wake' }, true);
      await aWhile();
      expect(early.state).toBe('running');
      const music = make();
      expect(music).toBeInstanceOf(AudioContext);
      void music.resume();
      await aWhile();
      expect(music.state).toBe('running');
      const late = make();
      void late.resume();
      await aWhile();
      expect(late.state, 'one too many: it waits for a finger in the game').toBe('suspended');
    });

    it(`sound the game put to sleep stays asleep until the game wakes it, and then it may (${later ? 'Safari 27.3' : 'before'})`, async () => {
      const { say, make } = page({ later });
      const [held, woken] = [make(), make()];
      void held.suspend();
      void woken.suspend();
      say({ type: 'sap:wake' }, true);
      void woken.resume();
      await aWhile();
      expect([held.state, woken.state]).toEqual(['suspended', 'running']);
      void held.resume();
      await aWhile();
      expect(held.state).toBe('running');
    });
  }

  it('takes the word of the app alone, and a context of a special rate is made as asked', async () => {
    const { say, make } = page();
    say({ type: 'sap:wake' }, true, {});
    say({ type: 'sap:sound', on: true }, true);
    const before = make();
    void before.resume();
    expect(before.state).toBe('suspended');
    say({ type: 'sap:wake' }, true);
    const odd = make({ sampleRate: 8000 });
    expect(odd.options).toEqual({ sampleRate: 8000 });
  });

  it('leaves every other browser and a page outside the sandbox alone', () => {
    for (const other of [page({ vendor: 'Google Inc.' }), page({ origin: 'https://games.example' })]) expect(other.listens).toBe(false);
  });
});
