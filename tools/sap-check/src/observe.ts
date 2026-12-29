import { chromium, devices, type Browser, type BrowserContext, type CDPSession, type Frame, type Page } from '@playwright/test';
import { instrument, type Probe, type ProbeData, type ProbeLayout, type ProbeTouchAction } from './instrument';
import { startServers, type CheckServers, type Served } from './server';

/**
 * The browser half of the checker (step 40): one headless run of the build on the Pixel 7 profile
 * (412×915, touch, Chrome's mobile user agent) in the host page's sandboxed frame, plus three short runs
 * on Playwright's fake clock for the vertical-drag comparison. It only OBSERVES; `judge.ts` turns the
 * observations into verdicts, so each rule is unit-testable without a browser.
 *
 * The main run, in order: load and wait for `sap:ready` (10 s, the feed's own ready timeout), send
 * `sap:mode preview` and watch the demo (does it move, does it score or end), measure the layout, send
 * `sap:mode play`, tap the middle of the frame, swipe up over it with a real finger (does the feed
 * scroll, did the game call preventDefault), pause and resume, then wait for the run to end on its own
 * (up to `IDLE_SECONDS`). Every request, message and sound attempt is timed against the moment the play
 * mode was sent: before it, nothing may make a sound.
 */
export const VIEWPORT = { width: 412, height: 915 } as const;
export const READY_TIMEOUT_MS = 10_000;
/** How long the checker lets a run go without input after the tap and the swipe, waiting for `sap:over`. */
export const IDLE_SECONDS = 12;
/** The fake clock's step in the comparison runs (25 fps, as the clip recorder). */
const STEP_MS = 40;
const CLOCK_START = new Date('2026-01-01T00:00:00Z');
const SEED = 4242;
/** A multiple of the fake clock's 16 ms animation frame and of the 40 ms step. */
const PAUSE_GRID_MS = 2000;

export interface Message {
  data: unknown;
  origin: string;
  at: number;
}

export interface NetworkRequest {
  url: string;
  type: string;
  /** Sent by the build's frame (not the host page). */
  fromBuild: boolean;
  failed?: string;
  at: number;
}

export interface Shots {
  previewMoves: boolean | null;
  pauseHolds: boolean | null;
}

export interface VerticalObservation {
  /** How far the feed scrolled under the swipe (CSS px). */
  feedScrolled: number;
  /** preventDefault calls on a cancelable touch or pointer event during the swipe. */
  prevented: Array<{ type: string; at: number }>;
  touchAction: ProbeTouchAction | null;
  /** The fake-clock comparison: did a vertical drag change the screen against a still finger? null when not run. */
  compare: { ran: boolean; deterministic: boolean | null; changed: boolean | null; note?: string };
}

export interface Observations {
  buildUrl: string;
  gameOrigin: string;
  hostOrigin: string;
  sandbox: string;
  startedAt: number;
  readyAt: number | null;
  previewAt: number | null;
  firstFrameAt: number | null;
  playAt: number | null;
  tapAt: number | null;
  swipe: { from: number; to: number } | null;
  overAt: number | null;
  /** Every message the frame posted (raw data). */
  messages: Message[];
  sent: Array<{ message: unknown; at: number }>;
  probe: ProbeData;
  layout: ProbeLayout | null;
  tapInvoked: number;
  handlers: number;
  shots: Shots;
  vertical: VerticalObservation;
  requests: NetworkRequest[];
  websockets: string[];
  served: Served[];
  consoleErrors: string[];
  /** The checker's own trouble (a step that could not run), never the game's. */
  notes: string[];
}

const EMPTY_PROBE: ProbeData = { errors: [], csp: [], prevented: [], invoked: [], sound: [], locks: [] };

interface HostWindow {
  __sapCheck: {
    log: { startedAt: number; messages: Message[]; sent: Array<{ message: unknown; at: number }>; state: string };
    send(message: unknown): void;
    scrollTop(): number;
    scrollTo(top: number): void;
    frameBox(): { x: number; y: number; width: number; height: number };
  };
}
type ProbeWindow = Window & { __sapProbe?: Probe };

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export async function launch(): Promise<Browser> {
  // The feed delegates autoplay to the frame (`allow="autoplay"`) after the player's first tap: the
  // checker plays the worst case, where nothing in the browser stops a sound a game starts by itself.
  return chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
}

async function newContext(browser: Browser): Promise<BrowserContext> {
  return browser.newContext({ ...devices['Pixel 7'], viewport: { ...VIEWPORT }, screen: { ...VIEWPORT }, serviceWorkers: 'block' });
}

const hostLog = (page: Page) => page.evaluate(() => (window as unknown as HostWindow).__sapCheck.log);
const send = (page: Page, message: unknown) => page.evaluate((m) => (window as unknown as HostWindow).__sapCheck.send(m), message);
const frameBox = (page: Page) => page.evaluate(() => (window as unknown as HostWindow).__sapCheck.frameBox());

async function findFrame(page: Page, url: string, timeoutMs: number): Promise<Frame | null> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const frame = page.frames().find((f) => f.url().startsWith(url));
    if (frame) return frame;
    await wait(50);
  }
  return null;
}

async function untilMessage(page: Page, test: (data: Record<string, unknown>) => boolean, timeoutMs: number, from = 0): Promise<Message | null> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const log = await hostLog(page);
    const found = log.messages.slice(from).find((m) => typeof m.data === 'object' && m.data !== null && test(m.data as Record<string, unknown>));
    if (found) return found;
    if (Date.now() >= until) return null;
    await wait(50);
  }
}

const isType = (type: string) => (data: Record<string, unknown>) => data.type === type;

async function readProbe(frame: Frame | null): Promise<ProbeData> {
  if (!frame) return EMPTY_PROBE;
  try {
    return await frame.evaluate(() => {
      const probe = (window as ProbeWindow).__sapProbe;
      if (!probe) return null;
      return { errors: probe.errors, csp: probe.csp, prevented: probe.prevented, invoked: probe.invoked, sound: probe.sound, locks: probe.locks };
    }) ?? EMPTY_PROBE;
  } catch {
    return EMPTY_PROBE;
  }
}

async function shot(cdp: CDPSession, box: { x: number; y: number; width: number; height: number }): Promise<Buffer> {
  // Half the device's pixels are plenty to tell two pictures apart, and twice as quick to encode.
  const result = (await cdp.send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 0.5 } })) as { data: string };
  return Buffer.from(result.data, 'base64');
}

type TouchType = 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel';
const touch = (cdp: CDPSession, type: TouchType, at?: { x: number; y: number }) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: Math.round(at.x), y: Math.round(at.y), radiusX: 2.5, radiusY: 2.5, force: 1, id: 1 }] : [] });

export interface ObserveOptions {
  /** Skip the fake-clock runs of the vertical-drag comparison (faster; the other signals stay). */
  compare?: boolean;
  /** A folder the game origin serves at `/assets/` beside the build (files builds share). */
  shared?: string | null;
  log?: (line: string) => void;
}

/** Serves the build and observes it. */
export async function observeBuild(dir: string, id: string, options: ObserveOptions = {}): Promise<Observations> {
  const servers = await startServers(dir, id, options.shared ?? null);
  const browser = await launch();
  try {
    const observed = await mainRun(browser, servers, options);
    if (options.compare !== false && observed.readyAt !== null) observed.vertical.compare = await compareRuns(browser, servers, options);
    else observed.vertical.compare = { ran: false, deterministic: null, changed: null, note: observed.readyAt === null ? 'the game never said ready' : 'skipped' };
    return observed;
  } finally {
    await browser.close();
    await servers.close();
  }
}

async function mainRun(browser: Browser, servers: CheckServers, options: ObserveOptions): Promise<Observations> {
  const log = options.log ?? (() => undefined);
  const context = await newContext(browser);
  await context.addInitScript(instrument, { seed: null });
  const requests: NetworkRequest[] = [];
  const websockets: string[] = [];
  const consoleErrors: string[] = [];
  const notes: string[] = [];
  const page = await context.newPage();
  const fromBuild = (frame: Frame | null) => !!frame && frame !== page.mainFrame();
  context.on('request', (request) => {
    let frame: Frame | null = null;
    try {
      frame = request.frame();
    } catch {
      frame = null;
    }
    requests.push({ url: request.url(), type: request.resourceType(), fromBuild: fromBuild(frame), at: Date.now() });
  });
  context.on('requestfailed', (request) => {
    const entry = [...requests].reverse().find((r) => r.url === request.url() && !r.failed);
    if (entry) entry.failed = request.failure()?.errorText ?? 'failed';
  });
  page.on('websocket', (socket) => websockets.push(socket.url()));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });

  await page.goto(servers.hostUrl());
  const startedAt = (await hostLog(page)).startedAt;
  const frame = await findFrame(page, servers.buildUrl, READY_TIMEOUT_MS);
  const sandbox = (await page.locator('iframe').getAttribute('sandbox')) ?? '';
  const cdp = await context.newCDPSession(page);
  const ready = await untilMessage(page, isType('sap:ready'), READY_TIMEOUT_MS);
  log(ready ? `  ready after ${ready.at - startedAt} ms` : '  no sap:ready');

  const observed: Observations = {
    buildUrl: servers.buildUrl,
    gameOrigin: servers.gameOrigin,
    hostOrigin: servers.hostOrigin,
    sandbox,
    startedAt,
    readyAt: ready?.at ?? null,
    previewAt: null,
    firstFrameAt: null,
    playAt: null,
    tapAt: null,
    swipe: null,
    overAt: null,
    messages: [],
    sent: [],
    probe: EMPTY_PROBE,
    layout: null,
    tapInvoked: 0,
    handlers: 0,
    shots: { previewMoves: null, pauseHolds: null },
    vertical: { feedScrolled: 0, prevented: [], touchAction: null, compare: { ran: false, deterministic: null, changed: null } },
    requests,
    websockets,
    served: servers.served,
    consoleErrors,
    notes,
  };

  if (ready && frame) {
    const box = await frameBox(page);
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

    // Preview: the demo must play itself, silent, never scoring or ending.
    const before = (await hostLog(page)).messages.length;
    await send(page, { type: 'sap:mode', mode: 'preview' });
    observed.previewAt = Date.now();
    const first = await untilMessage(page, (d) => d.type === 'sap:event' && d.name === 'first-frame', 3000, before);
    observed.firstFrameAt = first?.at ?? null;
    await wait(700);
    const a = await shot(cdp, box);
    await wait(1000);
    const b = await shot(cdp, box);
    observed.shots.previewMoves = !a.equals(b);
    await wait(500);
    observed.layout = await frame.evaluate(() => (window as ProbeWindow).__sapProbe?.layout() ?? null).catch(() => null);
    log(`  preview ${observed.shots.previewMoves ? 'moves' : 'is still'}`);

    // Play: a tap in the middle.
    await send(page, { type: 'sap:mode', mode: 'play' });
    observed.playAt = Date.now();
    await wait(600);
    const invokedBefore = (await readProbe(frame)).invoked.length;
    observed.tapAt = Date.now();
    await touch(cdp, 'touchStart', middle);
    await wait(40);
    await touch(cdp, 'touchEnd');
    await wait(400);
    observed.tapInvoked = (await readProbe(frame)).invoked.length - invokedBefore;
    observed.handlers = await frame.evaluate(() => (window as ProbeWindow).__sapProbe?.handlers() ?? 0).catch(() => 0);

    // A vertical swipe over the game, as a player leaving it: does the feed get it?
    const from = { x: middle.x, y: box.y + box.height * 0.7 };
    const distance = box.height * 0.4;
    observed.vertical.touchAction = await frame.evaluate(({ x, y }) => (window as ProbeWindow).__sapProbe?.touchActionAt(x, y) ?? null, { x: from.x - box.x, y: from.y - box.y }).catch(() => null);
    const scrolledBefore = await page.evaluate(() => (window as unknown as HostWindow).__sapCheck.scrollTop());
    const swipeFrom = Date.now();
    await touch(cdp, 'touchStart', from);
    for (let i = 1; i <= 12; i += 1) {
      await touch(cdp, 'touchMove', { x: from.x, y: from.y - (distance * i) / 12 });
      await wait(20);
    }
    await touch(cdp, 'touchEnd');
    await wait(500);
    const swipeTo = Date.now();
    observed.swipe = { from: swipeFrom, to: swipeTo };
    observed.vertical.feedScrolled = Math.round((await page.evaluate(() => (window as unknown as HostWindow).__sapCheck.scrollTop())) - scrolledBefore);
    observed.vertical.prevented = (await readProbe(frame)).prevented.filter((p) => p.at >= swipeFrom && p.at <= swipeTo);
    await page.evaluate(() => (window as unknown as HostWindow).__sapCheck.scrollTo(0));
    await wait(200);
    log(`  vertical swipe: the feed moved ${observed.vertical.feedScrolled} px, ${observed.vertical.prevented.length} preventDefault`);

    // Pause and resume: a paused game holds still.
    const overYet = await untilMessage(page, isType('sap:over'), 0);
    if (!overYet) {
      await send(page, { type: 'sap:pause' });
      await wait(300);
      const c = await shot(cdp, box);
      await wait(600);
      const d = await shot(cdp, box);
      observed.shots.pauseHolds = c.equals(d);
      await send(page, { type: 'sap:resume' });
    }

    // The run, left alone, until it ends (or the checker stops waiting).
    const over = overYet ?? (await untilMessage(page, isType('sap:over'), Math.max(0, IDLE_SECONDS * 1000 - (Date.now() - observed.playAt))));
    observed.overAt = over?.at ?? null;
    log(over ? `  game over ${Math.round((over.at - observed.playAt) / 100) / 10} s into the run` : `  no game over within ${IDLE_SECONDS} s`);
    await wait(300);
  } else if (!frame) notes.push('the build page never loaded in the frame');

  const final = await hostLog(page);
  observed.messages = final.messages;
  observed.sent = final.sent;
  observed.probe = await readProbe(frame);
  // The transfer is this run's alone (the comparison runs load the build again).
  observed.served = [...servers.served];
  await context.close();
  return observed;
}

/**
 * Short runs on Playwright's fake clock with `Math.random` seeded, so a run is a function of its input:
 * a real vertical swipe once, then twice a still finger that is taken away (touchcancel) at the step
 * where the browser took the swiping finger away (pointercancel, what the game sees when the feed starts
 * to pan; Chrome does it at the first move when the game lets vertical pans through). A game where
 * holding steers then holds for the same time in all three runs, so only the drag itself can tell them
 * apart. When the browser never took the swiping finger (the game claimed the gesture), the still finger
 * stays down for the whole gesture. If the two still runs end on the same picture and the swipe run does
 * not, the drag changed the game; a second swipe that ends on the still picture says the first one's
 * difference was not the drag's (a cancel that came late, a frame that landed differently).
 */
async function compareRuns(browser: Browser, servers: CheckServers, options: ObserveOptions): Promise<VerticalObservation['compare']> {
  const swiped = await frozenRun(browser, servers, 'swipe');
  if (!swiped) return { ran: false, deterministic: null, changed: null, note: 'the swipe run did not start' };
  const still = await frozenRun(browser, servers, 'still', swiped.cancelStep);
  const again = await frozenRun(browser, servers, 'still', swiped.cancelStep);
  if (!still || !again) return { ran: false, deterministic: null, changed: null, note: 'a comparison run did not start' };
  if (!still.shot.equals(again.shot)) {
    options.log?.('  comparison: two identical runs differ (the game is not deterministic under a fixed clock and seed)');
    return { ran: true, deterministic: false, changed: null, note: 'two identical runs ended on different pictures (time or randomness outside the fixed clock and seed)' };
  }
  let changed = !swiped.shot.equals(still.shot);
  if (changed) {
    const twice = await frozenRun(browser, servers, 'swipe');
    if (twice?.shot.equals(still.shot)) changed = false;
  }
  const finger = swiped.cancelStep === null ? 'the game kept the finger' : `the browser took the finger at move ${swiped.cancelStep}`;
  options.log?.(`  comparison: the vertical drag ${changed ? 'changed' : 'did not change'} the game (${finger})`);
  return { ran: true, deterministic: true, changed };
}

/** The frame's count of fingers the browser took away (`pointercancel`), 0 when it cannot be read. */
const cancelsIn = (frame: Frame | null): Promise<number> =>
  frame ? frame.evaluate(() => (window as ProbeWindow).__sapProbe?.cancels() ?? 0).catch(() => 0) : Promise.resolve(0);

/** How long a swipe run waits, in real time, for the browser's cancel after a move before the clock steps on. */
const CANCEL_WAIT_MS = 150;

interface FrozenRun {
  shot: Buffer;
  /** The move (1 to 8) at which the finger was taken away, null when it stayed down to the end. */
  cancelStep: number | null;
}

async function frozenRun(browser: Browser, servers: CheckServers, gesture: 'still' | 'swipe', cancelAt: number | null = null): Promise<FrozenRun | null> {
  const context = await newContext(browser);
  try {
    await context.addInitScript(instrument, { seed: SEED });
    await context.clock.install({ time: CLOCK_START });
    const page = await context.newPage();
    await page.goto(servers.hostUrl());
    const ready = await untilMessage(page, isType('sap:ready'), READY_TIMEOUT_MS);
    if (!ready) return null;
    const frame = await findFrame(page, servers.buildUrl, READY_TIMEOUT_MS);
    // Pause on a fixed grid from the clock's start: the fake animation frames come every 16 ms from the
    // install, so the run's frames line up the same way whatever the real load took.
    const now = await page.evaluate(() => Date.now());
    const since = now - CLOCK_START.getTime();
    await context.clock.pauseAt(CLOCK_START.getTime() + Math.ceil((since + 50) / PAUSE_GRID_MS) * PAUSE_GRID_MS);
    const cdp = await context.newCDPSession(page);
    const box = await frameBox(page);
    const step = async (count: number) => {
      for (let i = 0; i < count; i += 1) await context.clock.runFor(STEP_MS);
    };
    await send(page, { type: 'sap:mode', mode: 'play' });
    await step(25);
    const from = { x: box.x + box.width / 2, y: box.y + box.height * 0.7 };
    const distance = box.height * 0.4;
    const before = await cancelsIn(frame);
    let cancelStep: number | null = null;
    await touch(cdp, 'touchStart', from);
    for (let i = 1; i <= 8; i += 1) {
      if (gesture === 'swipe') {
        await touch(cdp, 'touchMove', { x: from.x, y: from.y - (distance * i) / 8 });
        // The browser's cancel can trail the move's dispatch: wait for it in real time (the game's clock
        // is paused), so it lands before the same frame in every run.
        if (cancelStep === null) {
          const until = Date.now() + CANCEL_WAIT_MS;
          while (cancelStep === null && Date.now() < until) {
            if ((await cancelsIn(frame)) > before) cancelStep = i;
            else await wait(15);
          }
        }
      } else if (i === cancelAt) {
        await touch(cdp, 'touchCancel');
        cancelStep = i;
      }
      await step(1);
    }
    if (gesture === 'swipe') await touch(cdp, 'touchEnd');
    else if (cancelStep === null) await touch(cdp, 'touchCancel');
    // The game is frozen between steps: let the feed's scroll come to rest in real time, put it back.
    await wait(500);
    await page.evaluate(() => (window as unknown as HostWindow).__sapCheck.scrollTo(0));
    await wait(100);
    await step(15);
    return { shot: await shot(cdp, box), cancelStep };
  } catch {
    return null;
  } finally {
    await context.close();
  }
}
