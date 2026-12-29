import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..', '..', '..');

interface Settings {
  host: string;
  root: string;
  port: number;
  origin: string;
  keep: number;
  envDir: string;
  placeholder: boolean;
}
interface Step {
  command: string;
  args: string[];
  stdin?: string;
}
/** scripts/deploy-server.mjs, loaded as a module: its main runs only when node runs the file itself. */
interface DeployServer {
  serverSettings(deploy: unknown, options?: { dryRun?: boolean }): { settings?: Settings; problems?: string[]; warnings: string[] };
  missingOnGames(origin: string, files: string[], stamp: string, get?: (url: string) => Promise<Response>): Promise<string[]>;
  releaseStamp(date: Date, commit: string): string;
  releaseEnv(values: Record<string, string | number>): string;
  remotePlan(settings: Settings, stamp: string, options?: { tty?: boolean }): { upload: Step; activate: Step; health: string };
  showCommand(step: Step): string;
  tarChunks(dir: string): Iterable<Buffer>;
  tarSummary(dir: string): { bytes: number; sha256: string };
  assembleRelease(target: string, inputs: Record<string, unknown>): { files: number; bytes: number };
  describePlan(settings: Settings, stamp: string, plan: ReturnType<DeployServer['remotePlan']>): string[];
  filesNaming(dir: string, origin: string): string[];
  gamesAllowFraming(headers: string, origin: string): boolean;
}

let script: DeployServer;
const deployJson = JSON.parse(readFileSync(path.join(ROOT, 'infra', 'deploy.json'), 'utf8')) as { server: Record<string, unknown>; web: { origin: string } };
const withOrigin = (origin: string, more: Record<string, unknown> = {}) => ({ ...deployJson, server: { ...deployJson.server, origin, ...more } });
let dir = '';

beforeAll(async () => {
  script = (await import(pathToFileURL(path.join(ROOT, 'scripts', 'deploy-server.mjs')).href)) as DeployServer;
  dir = mkdtempSync(path.join(tmpdir(), 'sap-release-'));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('infra/deploy.json\'s server block', () => {
  it('holds the server, the folder, the port and the owner\'s subdomain (play, 2026-12-08); a placeholder only a dry run accepts', () => {
    expect(deployJson.web.origin).toBe('https://swipeandplay.pages.dev');
    const real = script.serverSettings(deployJson);
    expect(real.settings).toEqual({ host: 'sholagames-server', root: '~/sites/swipeandplay', port: 8081, origin: 'https://play.sholagames.com', keep: 5, envDir: '/etc/swipeandplay', placeholder: false });
    const placeholder = withOrigin('https://<sub>.sholagames.com');
    const dry = script.serverSettings(placeholder, { dryRun: true });
    expect(dry.settings?.placeholder).toBe(true);
    expect(dry.warnings[0]).toMatch(/placeholder/);
    const refused = script.serverSettings(placeholder);
    expect(refused.settings).toBeUndefined();
    expect(refused.problems?.[0]).toMatch(/still the placeholder/);
  });

  it('accepts a picked subdomain and refuses what would harm the owner\'s server', () => {
    expect(script.serverSettings(withOrigin('https://play.sholagames.com')).settings?.origin).toBe('https://play.sholagames.com');
    const refused = (deploy: unknown) => script.serverSettings(deploy).problems ?? [];
    expect(refused(withOrigin('https://www.sholagames.com'))).toHaveLength(1);
    expect(refused(withOrigin('https://ssh.sholagames.com'))).toHaveLength(1);
    expect(refused(withOrigin('https://sholagames.com'))).toHaveLength(1);
    expect(refused(withOrigin('http://play.sholagames.com'))).toHaveLength(1);
    expect(refused(withOrigin('https://play.sholagames.com', { port: 8080 }))[0]).toMatch(/main site/);
    expect(refused(withOrigin('https://play.sholagames.com', { host: '-oProxyCommand=x' }))[0]).toMatch(/ssh host/);
    expect(refused(withOrigin('https://play.sholagames.com', { path: '~/sites/a b; rm -rf /' }))[0]).toMatch(/server.path/);
    expect(refused(withOrigin('https://play.sholagames.com', { path: '~/../etc' }))[0]).toMatch(/server.path/);
  });
});

describe('the games go up first', () => {
  const named = (text: string, name: string, kind: string) => `${name}-${createHash('sha256').update(text).digest('hex').slice(0, 8)}.${kind}`;
  const engine = named('the engine', 'mminer-runtime', 'js');
  const song = named('a song', 'song-hay-wagon', 'mp3');
  const page = () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } });

  it('names no file when the game origin has them all, and asks past every cache', async () => {
    const asked: string[] = [];
    const missing = await script.missingOnGames('https://games.example', [engine, song], '20261229-080000-abc', async (url) => {
      asked.push(url);
      return new Response(url.includes('song-') ? 'a song' : 'the engine');
    });
    expect(missing).toEqual([]);
    expect(asked.sort()).toEqual([engine, song].map((f) => `https://games.example/assets/${f}?check=20261229-080000-abc`).sort());
  });

  it('names a file that is not there, one that is a web page in its place, and one with other bytes', async () => {
    const other = named('another song', 'song-kite-weather', 'mp3');
    const missing = await script.missingOnGames('https://games.example', [engine, song, other], 's', async (url) => (
      url.includes(engine) ? new Response('gone', { status: 404 }) : url.includes(song) ? page() : new Response('not that song')
    ));
    expect(missing).toEqual([engine, song, other]);
  });

  it('asks once more when the line fails, and counts a file it cannot reach as missing', async () => {
    let calls = 0;
    const once = async () => { if (++calls === 1) throw new TypeError('fetch failed'); return new Response('a song'); };
    expect(await script.missingOnGames('https://games.example', [song], 's', once)).toEqual([]);
    expect(await script.missingOnGames('https://games.example', [song], 's', async () => { throw new TypeError('fetch failed'); })).toEqual([song]);
  });
});

describe('the release', () => {
  it('is named by its time and commit, and its .env holds quoted public values only', () => {
    expect(script.releaseStamp(new Date('2026-12-08T15:30:12.345Z'), '22c5385aa1b2c3d4e5f6')).toBe('20261208-153012-22c5385');
    expect(script.releaseStamp(new Date('2026-12-08T15:30:12Z'), '')).toBe('20261208-153012');
    expect(script.releaseEnv({ SAP_RELEASE: '20261208-153012', SAP_PORT: 8081 })).toBe(
      '# Written by scripts/deploy-server.mjs for this release: public values only. The secrets are in the env files on the server.\nSAP_RELEASE="20261208-153012"\nSAP_PORT="8081"\n',
    );
    expect(() => script.releaseEnv({ X: 'a$b' })).toThrow(/shell/);
    expect(() => script.releaseEnv({ lower: 'a' })).toThrow(/not a name/);
  });

  it('names in compose.yml and activate.sh only what the release writes', () => {
    const compose = readFileSync(path.join(ROOT, 'infra', 'server', 'compose.yml'), 'utf8');
    const activate = readFileSync(path.join(ROOT, 'infra', 'server', 'activate.sh'), 'utf8');
    const written = ['SAP_RELEASE', 'SAP_PORT', 'SAP_ENV_DIR', 'SAP_KEEP', 'SAP_WEB_ORIGIN', 'SAP_GAMES_ORIGIN', 'SAP_MEDIA_ORIGIN', 'SUPABASE_URL', 'R2_BUCKET'];
    for (const name of new Set([...compose.matchAll(/\$\{([A-Z0-9_]+)/g)].map((m) => m[1]))) expect(written, `compose.yml ${name}`).toContain(name);
    for (const name of ['SAP_RELEASE', 'SAP_PORT', 'SAP_ENV_DIR', 'SAP_KEEP']) expect(activate).toContain(name);
    // The web container on the loopback only, the review with no port, both restarted, both locked down.
    expect(compose).toMatch(/- "127\.0\.0\.1:\$\{SAP_PORT:-8081\}:8080"/);
    expect(compose.match(/ports:/g)).toHaveLength(1);
    expect(compose).toContain('restart: unless-stopped');
    expect(compose).toContain('${SAP_ENV_DIR:-/etc/swipeandplay}/web.env');
    expect(compose).toContain('${SAP_ENV_DIR:-/etc/swipeandplay}/review.env');
    expect(compose).toMatch(/^name: swipeandplay$/m);
    // Its commands (not its comments) never reach the tunnel, the firewall or SSH.
    const commands = activate.split('\n').filter((line) => !line.trim().startsWith('#')).join('\n');
    expect(commands).not.toMatch(/cloudflared|ufw|sshd|\/etc\/ssh|systemctl/);
    // 2026-12-28: both images built before anything stops, and web swapped alone, never waiting for the review's last job.
    expect(commands).toMatch(/compose current build && compose current up -d web && compose current up -d --remove-orphans && answers/);
  });

  it('runs two remote steps: the upload into releases/<stamp>, then its activate.sh', () => {
    const settings = script.serverSettings(withOrigin('https://play.sholagames.com')).settings as Settings;
    const plan = script.remotePlan(settings, '20261208-153012-22c5385');
    expect(plan.upload).toEqual({
      command: 'ssh',
      args: [
        'sholagames-server',
        'set -eu; rm -rf ~/sites/swipeandplay/releases/.incoming-*; mkdir -p ~/sites/swipeandplay/releases/.incoming-20261208-153012-22c5385; tar -xf - -C ~/sites/swipeandplay/releases/.incoming-20261208-153012-22c5385; mv ~/sites/swipeandplay/releases/.incoming-20261208-153012-22c5385 ~/sites/swipeandplay/releases/20261208-153012-22c5385',
      ],
      stdin: 'the release as a tar stream',
    });
    expect(plan.activate).toEqual({ command: 'ssh', args: ['-t', 'sholagames-server', 'bash ~/sites/swipeandplay/releases/20261208-153012-22c5385/activate.sh'] });
    expect(script.remotePlan(settings, 's', { tty: false }).activate.args[0]).toBe('sholagames-server');
    expect(plan.health).toBe('http://127.0.0.1:8081/healthz');
    expect(script.showCommand(plan.activate)).toBe("ssh -t sholagames-server 'bash ~/sites/swipeandplay/releases/20261208-153012-22c5385/activate.sh'");
  });
});

describe('the release folder', () => {
  it('holds the compose file, activate.sh, the .env, both build contexts and the templates, with Unix line ends', () => {
    const work = mkdtempSync(path.join(tmpdir(), 'sap-assemble-'));
    try {
      mkdirSync(path.join(work, 'site', 'assets'), { recursive: true });
      writeFileSync(path.join(work, 'site', 'index.html'), '<title>app</title>');
      writeFileSync(path.join(work, 'site', 'assets', 'a-1.js'), 'x');
      writeFileSync(path.join(work, 'server.mjs'), 'server');
      writeFileSync(path.join(work, 'review-worker.mjs'), 'review');
      // Part 5b: the bundle step puts the preview music beside the bundle.
      mkdirSync(path.join(work, 'preview-music'));
      writeFileSync(path.join(work, 'preview-music', 'upbeat.mp3'), 'mp3');
      const settings = script.serverSettings(withOrigin('https://play.sholagames.com')).settings as Settings;
      const target = path.join(work, 'release');
      const size = script.assembleRelease(target, {
        stamp: '20261208-153012-22c5385',
        commit: '22c5385',
        settings,
        gamesOrigin: 'https://swipeandplay-games.pages.dev',
        mediaOrigin: 'https://media.example',
        supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co',
        bucket: 'swipeandplay-media',
        webDist: path.join(work, 'site'),
        serverBundle: path.join(work, 'server.mjs'),
        reviewBundle: path.join(work, 'review-worker.mjs'),
      });
      const files = ['compose.yml', 'activate.sh', '.env', 'release.json', 'env/web.env.example', 'env/review.env.example', 'web/Dockerfile', 'web/.dockerignore', 'web/dist/server.mjs', 'web/site/index.html', 'web/site/assets/a-1.js', 'review/Dockerfile', 'review/.dockerignore', 'review/dist/review-worker.mjs', 'review/dist/preview-music/upbeat.mp3'];
      expect(size.files).toBe(files.length);
      for (const file of files) expect(readFileSync(path.join(target, ...file.split('/')), 'utf8').includes('\r\n'), file).toBe(false);
      const env = readFileSync(path.join(target, '.env'), 'utf8');
      for (const line of ['SAP_RELEASE="20261208-153012-22c5385"', 'SAP_PORT="8081"', 'SAP_ENV_DIR="/etc/swipeandplay"', 'SAP_KEEP="5"', 'SAP_WEB_ORIGIN="https://play.sholagames.com"', 'SAP_GAMES_ORIGIN="https://swipeandplay-games.pages.dev"', 'SAP_MEDIA_ORIGIN="https://media.example"', 'SUPABASE_URL="https://abcdefghijklmnopqrst.supabase.co"', 'R2_BUCKET="swipeandplay-media"']) expect(env).toContain(line);
      // The two Dockerfiles copy what the release puts beside them.
      expect(readFileSync(path.join(target, 'web', 'Dockerfile'), 'utf8')).toMatch(/COPY dist\/server\.mjs .*\nCOPY site\/ /);
      expect(readFileSync(path.join(target, 'review', 'Dockerfile'), 'utf8')).toContain('COPY dist/review-worker.mjs ');
      expect(readFileSync(path.join(target, 'review', 'Dockerfile'), 'utf8')).toContain('COPY dist/preview-music/ ./preview-music/');
      expect(readFileSync(path.join(target, 'review', '.dockerignore'), 'utf8')).toContain('!dist/preview-music/*.mp3');
      const lines = script.describePlan(settings, '20261208-153012-22c5385', script.remotePlan(settings, '20261208-153012-22c5385'));
      expect(lines[0]).toContain("ssh sholagames-server 'set -eu; rm -rf ~/sites/swipeandplay/releases/.incoming-*;");
      expect(lines[1]).toBe("  2. activate  ssh -t sholagames-server 'bash ~/sites/swipeandplay/releases/20261208-153012-22c5385/activate.sh'");
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
});

describe('the tar stream', () => {
  const long = `web/site/studio/library/${'very-long-folder-name/'.repeat(5)}a-file-with-a-long-name.json`;
  const deeper = `web/site/${'x'.repeat(120)}/b.txt`;
  const single = `web/${'y'.repeat(110)}.txt`;
  beforeAll(() => {
    for (const [file, content] of [
      ['activate.sh', '#!/usr/bin/env bash\necho hi\n'],
      ['.env', 'SAP_RELEASE="x"\n'],
      ['web/dist/server.mjs', 'console.log(1)'],
      [long, '{"a":1}'],
      [deeper, 'deep'],
      [single, 'pax'],
      ['web/site/empty.txt', ''],
    ] as const) {
      mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      writeFileSync(path.join(dir, file), content);
    }
  });

  /** The entries of a tar: name (PAX path when given), type, mode, size, content. */
  function readTar(tar: Buffer) {
    const entries: { name: string; type: string; mode: number; size: number; content: string }[] = [];
    let offset = 0;
    let paxPath: string | null = null;
    while (offset < tar.length) {
      const header = tar.subarray(offset, offset + 512);
      if (header.every((byte) => byte === 0)) break;
      const field = (start: number, length: number) => header.subarray(start, start + length).toString('utf8').replace(/\0.*$/s, '');
      let sum = 0;
      for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : header[i] ?? 0;
      expect(parseInt(field(148, 8).trim(), 8)).toBe(sum);
      expect(field(257, 6)).toBe('ustar');
      const size = parseInt(field(124, 12), 8);
      const type = field(156, 1);
      const content = tar.subarray(offset + 512, offset + 512 + size).toString('utf8');
      const prefix = field(345, 155);
      const name = prefix ? `${prefix}/${field(0, 100)}` : field(0, 100);
      if (type === 'x') paxPath = /\d+ path=(.*)\n/.exec(content)?.[1] ?? null;
      else {
        entries.push({ name: paxPath ?? name, type, mode: parseInt(field(100, 8), 8), size, content });
        paxPath = null;
      }
      offset += 512 + Math.ceil(size / 512) * 512;
    }
    return { entries, rest: tar.subarray(offset) };
  }

  it('writes every folder and file with its name (long ones through ustar\'s prefix or PAX), mode and bytes', () => {
    const tar = Buffer.concat([...script.tarChunks(dir)]);
    expect(tar.length % 512).toBe(0);
    const { entries, rest } = readTar(tar);
    expect(rest.length).toBe(1024);
    expect(rest.every((byte) => byte === 0)).toBe(true);
    const byName = new Map(entries.map((entry) => [entry.name, entry]));
    expect(byName.get('activate.sh')).toMatchObject({ type: '0', mode: 0o755, content: '#!/usr/bin/env bash\necho hi\n' });
    expect(byName.get('.env')).toMatchObject({ type: '0', mode: 0o644 });
    expect(byName.get('web/')).toMatchObject({ type: '5', mode: 0o755, size: 0 });
    expect(byName.get(long)).toMatchObject({ content: '{"a":1}' });
    expect(byName.get(deeper)).toMatchObject({ content: 'deep' });
    expect(byName.get(single)).toMatchObject({ content: 'pax' });
    expect(byName.get('web/site/empty.txt')).toMatchObject({ size: 0, content: '' });
    expect(script.tarSummary(dir)).toEqual({ bytes: tar.length, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
  });

  const tarTool = spawnSync('tar', ['--version'], { encoding: 'utf8' }).status === 0;
  it.skipIf(!tarTool)('is read back whole by the system\'s tar', () => {
    const work = mkdtempSync(path.join(tmpdir(), 'sap-untar-'));
    try {
      writeFileSync(path.join(work, 'release.tar'), Buffer.concat([...script.tarChunks(dir)]));
      mkdirSync(path.join(work, 'out'));
      const result = spawnSync('tar', ['-xf', 'release.tar', '-C', 'out'], { cwd: work, encoding: 'utf8' });
      expect(result.status, result.stderr).toBe(0);
      expect(readFileSync(path.join(work, 'out', ...long.split('/')), 'utf8')).toBe('{"a":1}');
      expect(readFileSync(path.join(work, 'out', ...deeper.split('/')), 'utf8')).toBe('deep');
      expect(readFileSync(path.join(work, 'out', ...single.split('/')), 'utf8')).toBe('pax');
      expect(readFileSync(path.join(work, 'out', 'activate.sh'), 'utf8')).toBe('#!/usr/bin/env bash\necho hi\n');
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
});

describe('the build\'s checks', () => {
  it('finds a built file that names the Pages origin', () => {
    const site = mkdtempSync(path.join(tmpdir(), 'sap-built-'));
    try {
      mkdirSync(path.join(site, 'assets'));
      writeFileSync(path.join(site, 'index.html'), '<title>app</title>');
      writeFileSync(path.join(site, 'assets', 'a.js'), 'fetch("https://swipeandplay.pages.dev/x")');
      writeFileSync(path.join(site, 'assets', 'b.png'), 'https://swipeandplay.pages.dev');
      expect(script.filesNaming(site, 'https://swipeandplay.pages.dev')).toEqual(['assets/a.js']);
    } finally {
      rmSync(site, { recursive: true, force: true });
    }
  });

  it('tells whether the game origin lets the new address frame its games', () => {
    const headers = "/*\n  Content-Security-Policy: frame-ancestors https://swipeandplay.pages.dev https://play.sholagames.com; object-src 'none'\n/studio-play/*\n  Content-Security-Policy: frame-ancestors https://swipeandplay.pages.dev\n/x\n  Content-Security-Policy: frame-ancestors 'none'\n";
    expect(script.gamesAllowFraming(headers, 'https://swipeandplay.pages.dev')).toBe(true);
    expect(script.gamesAllowFraming(headers, 'https://play.sholagames.com')).toBe(false);
    expect(script.gamesAllowFraming(headers.replace('/studio-play/*\n  Content-Security-Policy: frame-ancestors https://swipeandplay.pages.dev\n', ''), 'https://play.sholagames.com')).toBe(true);
  });
});
