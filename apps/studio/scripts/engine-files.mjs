/**
 * Vite plugin: the engine's files under the studio's base URL, in dev and preview, and copied into the
 * studio's build.
 *   <base>library/ <base>draco/ <base>sdk/   packages/mminer/media/ (not copied when VITE_MEDIA_BASE moves them)
 *   <base>runtime/                           packages/mminer/dist-runtime/ (npm run build:runtime -w @sap/mminer)
 *   /studio-play/                            packages/mminer/dist-play/, the play frame (dev and preview only:
 *                                            in Swipe & Play it is served by the game origin, VITE_STUDIO_PLAY_URL)
 *   /assets/song-*                           apps/games/public/assets/, our songs (dev and preview only, as above)
 *
 * The local servers wear Swipe & Play's policies, so a page that only works without them shows up here:
 * the play frame gets the game origin's /studio-play/ policy (apps/games/src/csp.ts, studioPlay) in dev and
 * preview, and in preview the studio's pages get STUDIO_CSP (no eval: game code runs in the frame only).
 * Every engine file is CORS-readable: the frame runs sandboxed (an opaque origin), so its module scripts and
 * font are CORS requests, as on the game origin. MMINER_NO_CSP=1 turns the policies off.
 */
import { cpSync, createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff': 'font/woff', '.woff2': 'font/woff2',
};

/**
 * The game origin's policy for /studio-play/* (cspDirectives({ studioPlay: true }) in Swipe & Play's
 * apps/games/src/csp.ts, production), with this server standing in for the feed origins, plus the one
 * directive MOVE.md asks Swipe & Play to add: `sandbox allow-scripts allow-pointer-lock`, so the full-screen
 * tab (a top-level page, no iframe sandbox) gets the same opaque origin as the framed pages.
 */
export const STUDIO_PLAY_CSP = [
  "default-src 'self'", "script-src 'self' 'unsafe-eval'", "style-src 'self'", "img-src 'self' data: blob:",
  "media-src 'self' blob: data:", "connect-src 'self' data: blob:", "font-src 'self'", "worker-src 'none'",
  "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-src 'none'", "frame-ancestors 'self'",
  'sandbox allow-scripts allow-pointer-lock',
].join('; ');

/**
 * The studio's pages (MOVE.md, "The studio's policy"): the feed's policy plus script-src 'self' (the page
 * never evaluates code), blob: and data: where the studio shows the user's own pictures and sounds and
 * loads them into the editor, and the play frame as the only frame.
 */
export const STUDIO_CSP = [
  "script-src 'self'", "connect-src 'self' data: blob:", "img-src 'self' data: blob:", "media-src 'self' data: blob:",
  "frame-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'",
].join('; ');

const policiesOn = () => !/^(1|true|yes|on)$/i.test(process.env.MMINER_NO_CSP ?? '');

/** @param {string} engineDir the engine package's folder @returns {import('vite').Plugin} */
export function engineFiles(engineDir) {
  const media = join(engineDir, 'media');
  const runtime = join(engineDir, 'dist-runtime');
  const play = join(engineDir, 'dist-play');
  const songs = join(engineDir, '..', '..', 'apps', 'games', 'public', 'assets');
  let base = '/';
  let outDir = 'dist';
  let mediaMoved = false;
  const routes = () => [
    [`${base}library/`, join(media, 'library')],
    [`${base}draco/`, join(media, 'draco')],
    [`${base}sdk/`, join(media, 'sdk')],
    [`${base}runtime/`, runtime],
    ['/studio-play/', play],
    ['/assets/song-', songs],
  ];
  /** @type {import('vite').Connect.NextHandleFunction} */
  const serve = (req, res, next) => {
    let url;
    try { url = decodeURIComponent((req.url ?? '').split('?')[0]); } catch { next(); return; }
    for (const [prefix, dir] of routes()) {
      if (url !== prefix.slice(0, -1) && !url.startsWith(prefix)) continue;
      const file = normalize(join(dir, url.slice(prefix.lastIndexOf('/') + 1) || 'index.html'));
      const ok = file.startsWith(dir + sep) && existsSync(file) && statSync(file).isFile();
      if (!ok) { res.statusCode = 404; res.setHeader('Content-Type', 'text/plain'); res.end(`Not found: ${url}`); return; }
      res.setHeader('Content-Type', TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Access-Control-Allow-Origin', '*');
      if (prefix === '/studio-play/' && policiesOn()) {
        // Safari knows no 'self' in a page without an origin: this server by its name too, as the game site does (apps/games/src/csp.ts).
        const here = /^[\w.:[\]-]+$/.test(req.headers.host ?? '') ? ` http://${req.headers.host}` : '';
        res.setHeader('Content-Security-Policy', STUDIO_PLAY_CSP.replaceAll("'self'", `'self'${here}`));
      }
      createReadStream(file).pipe(res);
      return;
    }
    next();
  };
  /** Preview: the studio's own pages and files get the studio's policy. @type {import('vite').Connect.NextHandleFunction} */
  const studioPolicy = (req, res, next) => {
    const url = (req.url ?? '').split('?')[0];
    if (policiesOn() && (url === base.slice(0, -1) || url.startsWith(base))) res.setHeader('Content-Security-Policy', STUDIO_CSP);
    next();
  };
  return {
    name: 'mminer-engine-files',
    configResolved(config) {
      base = config.base.endsWith('/') ? config.base : `${config.base}/`;
      outDir = join(config.root, config.build.outDir);
      mediaMoved = Boolean(config.env.VITE_MEDIA_BASE);
    },
    configureServer(server) { server.middlewares.use(serve); },
    configurePreviewServer(server) { server.middlewares.use(serve); server.middlewares.use(studioPolicy); },
    closeBundle() {
      if (!existsSync(join(runtime, 'mminer-runtime.js'))) {
        throw new Error('The engine runtime is not built: npm run dist -w @sap/mminer (packages/mminer/dist-runtime/mminer-runtime.js).');
      }
      cpSync(runtime, join(outDir, 'runtime'), { recursive: true });
      if (!mediaMoved) for (const d of ['library', 'draco', 'sdk']) cpSync(join(media, d), join(outDir, d), { recursive: true });
    },
  };
}
