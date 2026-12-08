import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Browser, BrowserContext } from '@playwright/test';
import { CLIP_BUDGET_BYTES, CLIP_FROM, CLIP_SIZE, clipFormatOf, clipType, type ClipFormat } from '@sap/shared';
import { CLIP_STILL_BUDGET_BYTES, CLIP_STILL_TYPE, type ClipEntry } from '../clipsSchema';
import { PREVIEW_SECONDS, previewClips } from '../entry';
import { bestWindow, frameDifferences, introSpan, type Span } from './liveliness';
import { catalogPath, sha256, type ClipGame } from './manifest';

/**
 * The recorder (step 22): one take of a catalog game's own preview, from real play, cut to its
 * liveliest window and encoded as the card's clips and still.
 *
 * 1. Host page. Playwright's headless shell opens the web app's `/?record=<id>` (dev builds only,
 *    `apps/web/src/record/RecordPage.tsx`) at 480×854: GameHost frames the game exactly as the feed
 *    does (the engine player with `allow-scripts allow-same-origin`, a build's own page with
 *    `allow-scripts` alone and the opaque bridge), full-bleed, held until the recorder says go; then
 *    the host sends `sap:mode preview` over the bridge. A build that ignores `?mode=` records the same.
 * 2. Clock. Playwright's fake clock (`context.clock`, every frame of the page) is paused before the
 *    preview starts and advanced one frame (40 ms at 25 fps) at a time; after each step the page is
 *    captured (CDP `Page.captureScreenshot`, PNG). Every captured frame is a frame the game drew at
 *    that moment of its own clock: nothing is skipped, sped up or composited, and a busy PC cannot drop
 *    or stretch frames. Seeds are the games' own (fixed), the take length is fixed.
 * 3. Take. Capture starts counting at the game's `sap:event first-frame` (never menus or loading; a
 *    game that never sends it starts one second after it turns `playing`, the card's reveal fallback)
 *    and runs `takeSeconds` (20) from there. The engine's `intro` event marks its title card.
 * 4. Window. Small grey copies of the frames give each frame's difference from the last; the liveliest
 *    window of the clip's length after first-frame, clear of the title card, wins (`liveliness.ts`).
 * 5. Files. The window's frames are encoded twice, H.264 in MP4 (`+faststart`, Main 3.1) and VP9 in
 *    WebM, muted, 480×854, 25 fps, each stepped down in quality until it fits under
 *    `CLIP_BUDGET_BYTES`; the window's first frame is the still (WebP). The encoder is `ffmpeg-static`
 *    (a GPL-3.0 ffmpeg build with libx264, libvpx and libwebp; a dev tool only, never shipped).
 */
export interface RecordOptions {
  /** The web app's dev origin (the record page) and the game origin. */
  web: string;
  /**
   * Step 40: another record page for a game (default `<web>/?record=<id>`): the developer checker's host
   * page records a build that is not in the catalog yet. It must offer the same `window.__sapRecord`.
   */
  pageUrl?: (game: ClipGame) => string;
  /**
   * v1.2 step 1: prepares the take's browser context before the page opens (the creator clip recorder seeds
   * the creator game and its pictures with `context.addInitScript`: the dev record page reads no server).
   */
  setup?: (context: BrowserContext) => Promise<void>;
  /** The catalog folder the clips are written into (`apps/web/public/catalog`). */
  catalogDir: string;
  /** The deck media step: the URL prefix `catalogDir` is served at (`/catalog/` by default; `/catalog/v2/` for the gated decks). */
  base?: string;
  /** Scratch for the raw take (PNG frames), one folder per game, removed after encoding unless `keep`. */
  workDir: string;
  keep?: boolean;
  ffmpeg: string;
  /** The take's length after the first drawn frame. */
  takeSeconds: number;
  fps: number;
  log: (line: string) => void;
}

/** The take's clock starts here every time (the games read elapsed time only; a fixed date keeps `Date` stable too). */
const CLOCK_START = new Date('2026-01-01T00:00:00Z');
/** How long the page may take to load the game and say ready (real time: the clock runs until the take). */
const READY_TIMEOUT_MS = 30_000;
/** How far ahead of the page's clock the recorder pauses it, tried in turn when the machine was too slow for the last. */
const PAUSE_ROOM_MS = [100, 1_000, 5_000] as const;
/** The longest wait for `first-frame` after `sap:mode preview`, in game time. */
const FIRST_FRAME_WAIT_SECONDS = 5;
/** A game that never sends `first-frame` is taken from this long after it turns `playing` (GameCard's `REVEAL_FALLBACK_MS`). */
const REVEAL_FALLBACK_SECONDS = 1;
/** The grey copies the liveliness is measured on. */
const PROBE = { width: 54, height: 96 } as const;
/** Quality ladders, best first: each clip takes the first that fits the budget. */
const LADDERS: Record<ClipFormat['ext'], number[]> = { mp4: [24, 27, 30, 33, 36, 40], webm: [33, 37, 41, 45, 50, 56] };

interface RecordShape {
  state: string;
  events: Array<{ name: string; data: unknown; at: number }>;
  errors: string[];
  go(): void;
}
type RecordWindow = Window & { __sapRecord?: RecordShape };

const frameFile = (dir: string, index: number) => join(dir, `f${String(index).padStart(5, '0')}.png`);

function run(ffmpeg: string, args: string[], what: string): Buffer {
  const result = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', ...args], { maxBuffer: 1 << 30 });
  if (result.status !== 0) throw new Error(`ffmpeg failed on ${what}: ${result.stderr?.toString() ?? result.error?.message ?? 'no output'}`);
  return result.stdout;
}

function encoderArgs(ext: ClipFormat['ext'], quality: number): string[] {
  const common = ['-an', '-pix_fmt', 'yuv420p', '-fflags', '+bitexact', '-map_metadata', '-1'];
  if (ext === 'mp4') return [...common, '-c:v', 'libx264', '-profile:v', 'main', '-level:v', '3.1', '-preset', 'slow', '-tune', 'animation', '-crf', String(quality), '-flags:v', '+bitexact', '-movflags', '+faststart'];
  return [...common, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(quality), '-deadline', 'good', '-cpu-used', '1', '-row-mt', '1', '-flags:v', '+bitexact'];
}

/** Encodes `length` frames from `from` into `out`, stepping the quality down until the file fits the budget. */
function encodeClip(options: RecordOptions, frames: string, span: Span, out: string, format: ClipFormat): { bytes: number; quality: number } {
  mkdirSync(dirname(out), { recursive: true });
  for (const quality of LADDERS[format.ext]) {
    const input = ['-y', '-framerate', String(options.fps), '-start_number', String(span.from), '-i', join(frames, 'f%05d.png'), '-frames:v', String(span.to - span.from), '-r', String(options.fps)];
    run(options.ffmpeg, [...input, ...encoderArgs(format.ext, quality), out], out);
    const bytes = statSync(out).size;
    if (bytes <= CLIP_BUDGET_BYTES) return { bytes, quality };
  }
  throw new Error(`${out} stays over the clip budget of ${CLIP_BUDGET_BYTES} bytes at the lowest quality`);
}

/** The window's first frame as the still: a WebP under its budget. */
function encodeStill(options: RecordOptions, frames: string, at: number, out: string): number {
  for (const quality of [80, 70, 60, 50]) {
    run(options.ffmpeg, ['-y', '-i', frameFile(frames, at), '-frames:v', '1', '-c:v', 'libwebp', '-quality', String(quality), '-compression_level', '6', '-fflags', '+bitexact', '-map_metadata', '-1', out], out);
    const bytes = statSync(out).size;
    if (bytes <= CLIP_STILL_BUDGET_BYTES) return bytes;
  }
  throw new Error(`${out} stays over the still budget of ${CLIP_STILL_BUDGET_BYTES} bytes`);
}

/** Every frame's difference from the one before, on small grey copies. */
function differences(options: RecordOptions, frames: string, count: number): number[] {
  const grey = run(options.ffmpeg, ['-framerate', String(options.fps), '-i', join(frames, 'f%05d.png'), '-frames:v', String(count), '-vf', `scale=${PROBE.width}:${PROBE.height}:flags=area,format=gray`, '-f', 'rawvideo', '-'], 'the grey probe');
  return frameDifferences(new Uint8Array(grey.buffer, grey.byteOffset, grey.length), PROBE.width * PROBE.height);
}

const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;

/** Records one game's take and writes its clips and still into the catalog; returns its manifest entry. */
export async function recordGame(browser: Browser, game: ClipGame, options: RecordOptions): Promise<ClipEntry> {
  const { fps } = options;
  const seconds = game.preview?.seconds ?? PREVIEW_SECONDS.default;
  const length = Math.round(seconds * fps);
  const takeFrames = Math.round(options.takeSeconds * fps);
  const frames = join(options.workDir, game.id);
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });

  const context = await browser.newContext({ viewport: { ...CLIP_SIZE }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'no-preference', serviceWorkers: 'block' });
  let count = 0;
  let firstFrame: number | null = null;
  let playingAt: number | null = null;
  const intros: Span[] = [];
  try {
    await context.clock.install({ time: CLOCK_START });
    await options.setup?.(context);
    const page = await context.newPage();
    await page.goto(options.pageUrl?.(game) ?? `${options.web}/?record=${encodeURIComponent(game.id)}`);
    try {
      await page.waitForFunction(() => ['ready', 'missing', 'error'].includes((window as RecordWindow).__sapRecord?.state ?? ''), undefined, { timeout: READY_TIMEOUT_MS });
    } catch {
      throw new Error(`${game.id}: the record page did not get the game ready in ${READY_TIMEOUT_MS / 1000} s (is ${options.web} the web DEV server? /?record= is a dev route)`);
    }
    const ready = await page.evaluate(() => {
      const log = (window as RecordWindow).__sapRecord;
      return { state: log?.state ?? 'none', errors: log?.errors ?? [] };
    });
    if (ready.state !== 'ready') throw new Error(`${game.id}: the host is ${ready.state}${ready.errors.length ? `: ${ready.errors.join('; ')}` : ''}`);

    // Freeze the clock, then start the preview: from here the game moves only when a frame is stepped.
    // On a busy machine more than 100 ms can pass between reading the page's clock and pausing it, and a pause in the
    // past throws ("Cannot fast-forward to the past", 4 of the 79 mMiner games, 2026-12-08): read it again and leave
    // more room. The game waits for go() meanwhile, so the room changes nothing in the clip.
    for (const room of PAUSE_ROOM_MS) {
      const now = await page.evaluate(() => Date.now());
      try {
        await context.clock.pauseAt(now + room);
        break;
      } catch (error) {
        if (room === PAUSE_ROOM_MS.at(-1) || !/fast-forward to the past/i.test(String(error))) throw error;
      }
    }
    await page.evaluate(() => (window as RecordWindow).__sapRecord?.go());
    const cdp = await context.newCDPSession(page);
    const step = 1000 / fps;
    let seen = 0;
    let clockAt = 0;
    const limit = () => {
      if (firstFrame !== null) return firstFrame + takeFrames;
      if (playingAt !== null && count - playingAt >= Math.round(FIRST_FRAME_WAIT_SECONDS * fps)) return playingAt + Math.round(REVEAL_FALLBACK_SECONDS * fps) + takeFrames;
      return Infinity;
    };
    while (count < limit()) {
      // Whole milliseconds that add up to exact frames (40 ms at 25 fps; 41/42 at 24 fps).
      const target = Math.round((count + 1) * step);
      await context.clock.runFor(target - clockAt);
      clockAt = target;
      const shot = (await cdp.send('Page.captureScreenshot', { format: 'png' })) as { data: string };
      writeFileSync(frameFile(frames, count), Buffer.from(shot.data, 'base64'));
      const update = await page.evaluate((from) => {
        const log = (window as RecordWindow).__sapRecord;
        return { state: log?.state ?? 'none', events: (log?.events ?? []).slice(from) };
      }, seen);
      seen += update.events.length;
      for (const event of update.events) {
        if (event.name === 'first-frame' && firstFrame === null) firstFrame = count;
        const introSeconds = (event.data as { seconds?: unknown } | null)?.seconds;
        if (event.name === 'intro' && typeof introSeconds === 'number') intros.push(introSpan(count, introSeconds, fps));
      }
      if (update.state === 'playing' && playingAt === null) playingAt = count;
      if (update.state === 'error') throw new Error(`${game.id}: the game failed during the take`);
      // A dev server reloads the page when a source file changes: the take would film a fresh load.
      if (playingAt !== null && update.state !== 'playing') throw new Error(`${game.id}: the page left the preview mid-take (state ${update.state}: did the dev server reload it?)`);
      count += 1;
      if (count > takeFrames + Math.round((FIRST_FRAME_WAIT_SECONDS + REVEAL_FALLBACK_SECONDS) * fps) + 10) break;
      if (firstFrame === null && playingAt === null && count > Math.round(FIRST_FRAME_WAIT_SECONDS * fps)) throw new Error(`${game.id}: the game did not start its preview`);
    }
  } finally {
    await context.close();
  }

  const start = firstFrame ?? (playingAt ?? 0) + Math.round(REVEAL_FALLBACK_SECONDS * fps);
  if (firstFrame === null) options.log(`  ! ${game.id} sent no first-frame: the take starts ${REVEAL_FALLBACK_SECONDS} s after it began playing`);
  const diffs = differences(options, frames, count);
  const chosen = bestWindow(diffs, { length, start, blocked: intros });
  if (!chosen) throw new Error(`${game.id}: no ${seconds} s window after the first frame clear of the title card in a ${options.takeSeconds} s take`);

  const files: ClipEntry['files'] = [];
  const quality: string[] = [];
  for (const url of previewClips(game.preview)) {
    const format = clipFormatOf(url);
    if (!format) throw new Error(`${game.id}: ${url} is not a clip format`);
    const out = join(options.catalogDir, catalogPath(url, options.base));
    const encoded = encodeClip(options, frames, chosen, out, format);
    const content = readFileSync(out);
    files.push({ type: clipType(format), url, bytes: content.length, sha256: sha256(content) });
    quality.push(`${format.ext} ${Math.round(encoded.bytes / 1024)} KB (crf ${encoded.quality})`);
  }
  const stillUrl = game.preview?.still;
  if (!stillUrl) throw new Error(`${game.id}: the catalog names no still for the clip`);
  const stillOut = join(options.catalogDir, catalogPath(stillUrl, options.base));
  encodeStill(options, frames, chosen.from, stillOut);
  const still = readFileSync(stillOut);
  if (!options.keep) rmSync(frames, { recursive: true, force: true });

  const entry: ClipEntry = {
    id: game.id,
    files,
    still: { type: CLIP_STILL_TYPE, url: stillUrl, bytes: still.length, sha256: sha256(still) },
    seconds,
    window: { from: round((chosen.from - start) / fps, 2), to: round((chosen.to - start) / fps, 2) },
    liveliness: round(chosen.liveliness, 3),
    recordedAt: new Date().toISOString(),
    from: CLIP_FROM,
    take: { seconds: options.takeSeconds, fps, firstFrame: firstFrame !== null },
  };
  options.log(`  + ${game.id}: ${quality.join(', ')}, still ${Math.round(still.length / 1024)} KB; window ${entry.window.from} to ${entry.window.to} s of the ${options.takeSeconds} s take, liveliness ${entry.liveliness}`);
  return entry;
}
