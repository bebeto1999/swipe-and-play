import { headersFor } from '@sap/games/headers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXTURES_DIR } from './fixtures';
import { startServers, type CheckServers } from './server';
import { join } from 'node:path';

describe("the checker's two origins", () => {
  let servers: CheckServers;
  beforeAll(async () => {
    servers = await startServers(join(FIXTURES_DIR, 'good'), 'good');
  });
  afterAll(async () => {
    await servers.close();
  });

  it('serves the build at /builds/<id>/ with the deployed game origin headers, the host page as its feed', async () => {
    const page = await fetch(servers.buildUrl);
    expect(page.status).toBe(200);
    expect(page.headers.get('content-type')).toContain('text/html');
    const production = { feedOrigins: [servers.hostOrigin], dev: false, gamesOrigin: servers.gameOrigin, supabaseOrigin: null, mediaOrigin: null };
    for (const [name, value] of Object.entries(headersFor('/builds/good/', production))) expect(page.headers.get(name), name).toBe(value);
    expect(page.headers.get('content-security-policy')).toContain(`frame-ancestors ${servers.hostOrigin}`);
    // Step 41: the builds' own policy (WebAssembly allowed) and CORS, as deployed.
    expect(page.headers.get('content-security-policy')).toContain(`script-src 'self' ${servers.gameOrigin} 'wasm-unsafe-eval';`);
    expect(page.headers.get('access-control-allow-origin')).toBe('*');
    expect(new URL(servers.gameOrigin).host).not.toBe(new URL(servers.hostOrigin).host);
  });

  it('logs what it sent, answers ranges, and serves nothing outside the build', async () => {
    const script = await fetch(`${servers.buildUrl}game.js`, { headers: { Range: 'bytes=0-9' } });
    expect(script.status).toBe(206);
    expect((await script.text()).length).toBe(10);
    // An encoded slash keeps the URL parser from folding the dots: the server must refuse the decoded path.
    expect((await fetch(`${servers.gameOrigin}/builds/good/..%2f..%2fsrc%2fserver.ts`)).status).toBe(403);
    expect((await fetch(`${servers.gameOrigin}/builds/good/../../src/server.ts`)).status).toBe(404);
    expect((await fetch(`${servers.gameOrigin}/catalog/index.json`)).status).toBe(404);
    expect((await fetch(`${servers.buildUrl}nothing.js`)).status).toBe(404);
    expect(servers.served.find((s) => s.path === '/builds/good/game.js')).toMatchObject({ status: 206, bytes: 10 });
  });

  it('the host page frames the build like the feed does', async () => {
    const host = await (await fetch(servers.hostUrl())).text();
    expect(host).toContain('/host.js');
    const script = await (await fetch(`${servers.hostOrigin}/host.js`)).text();
    expect(script).toContain("frame.setAttribute('sandbox', 'allow-scripts')");
    expect(script).toContain("'accelerometer; gyroscope; autoplay'");
    expect(script).toContain('event.source !== frame.contentWindow');
  });
});

describe('the game origin with a shared folder', () => {
  it('serves it at /assets/ with the deployed headers, and nothing outside it', async () => {
    const servers = await startServers(join(FIXTURES_DIR, 'good'), 'good', join(FIXTURES_DIR, 'wasm'));
    try {
      const shared = await fetch(`${servers.gameOrigin}/assets/index.html`);
      expect(shared.status).toBe(200);
      const production = { feedOrigins: [servers.hostOrigin], dev: false, gamesOrigin: servers.gameOrigin, supabaseOrigin: null, mediaOrigin: null };
      for (const [name, value] of Object.entries(headersFor('/assets/index.html', production))) expect(shared.headers.get(name), name).toBe(value);
      expect((await fetch(`${servers.gameOrigin}/assets/..%2f..%2fsrc%2fserver.ts`)).status).toBe(403);
      expect((await fetch(`${servers.buildUrl}game.js`)).status).toBe(200);
      expect(servers.served.find((s) => s.path === '/assets/index.html')).toMatchObject({ status: 200 });
    } finally {
      await servers.close();
    }
    const plain = await startServers(join(FIXTURES_DIR, 'good'), 'good');
    try {
      expect((await fetch(`${plain.gameOrigin}/assets/index.html`)).status).toBe(404);
    } finally {
      await plain.close();
    }
  });
});
