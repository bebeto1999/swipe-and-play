import { isGameMessage } from '@sap/shared/bridge';
import type { Observations } from './observe';
import { IDLE_SECONDS, READY_TIMEOUT_MS, VIEWPORT } from './observe';

/**
 * The checker's rules (step 40), pure: observations in, one verdict per check out. The board's list:
 * (a) sandbox, (b) portrait, (c) touch and the load budget, (d) no external calls, (e) no autoplay
 * audio, (f) vertical-swipe use (drag mode: fine when the game says so, a warning and the tag when it does not), (g) the preview plays itself,
 * (h) well-formed score and over; plus pause (the peek holds a game still). Thresholds in `BUDGET`.
 */
export type Status = 'pass' | 'warn' | 'fail';
export type CheckId = 'sandbox' | 'portrait' | 'touch' | 'load-time' | 'size' | 'network' | 'audio' | 'vertical' | 'preview' | 'messages' | 'pause';

export interface CheckResult {
  id: CheckId;
  title: string;
  status: Status;
  summary: string;
  details: string[];
}

export const BUDGET = {
  /** Load to the first drawn frame of the preview (or to `sap:ready` when the build sends no first-frame), on the checking machine. */
  firstFrameMs: 3000,
  /** The feed shows its error card when no `sap:ready` comes within this. */
  readyMs: READY_TIMEOUT_MS,
  /** Everything the build downloads in its first run (the game origin's responses). */
  transferBytes: 15 * 1024 * 1024,
  /** A swipe that moves the feed less than this was taken by the game. */
  feedMovedPx: 40,
  /** Sideways overflow tolerated (rounding). */
  overflowPx: 1,
} as const;

export const CHECK_TITLES: Record<CheckId, string> = {
  sandbox: 'Sandbox',
  portrait: 'Portrait',
  touch: 'Touch',
  'load-time': 'Load time',
  size: 'Size',
  network: 'Network',
  audio: 'Audio',
  vertical: 'Vertical swipe',
  preview: 'Preview',
  messages: 'Messages',
  pause: 'Pause',
};

type GameData = Record<string, unknown>;
const record = (value: unknown): value is GameData => typeof value === 'object' && value !== null;
const sapMessages = (o: Observations) => o.messages.filter((m) => record(m.data) && typeof m.data.type === 'string' && m.data.type.startsWith('sap:'));
const ofType = (o: Observations, type: string) => sapMessages(o).filter((m) => (m.data as GameData).type === type);
const seconds = (ms: number) => `${Math.round(ms / 100) / 10} s`;
const kb = (bytes: number) => (bytes >= 1024 * 1024 ? `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB` : `${Math.round(bytes / 1024)} KB`);
const result = (id: CheckId, status: Status, summary: string, details: string[] = []): CheckResult => ({ id, title: CHECK_TITLES[id], status, summary, details });
const notChecked = (id: CheckId) => result(id, 'warn', 'not checked: the game never said ready');
const origin = (url: string) => {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
};
const local = (url: string) => /^(data|blob|about|chrome|devtools):/.test(url);

/** What a CSP violation means for a developer. */
function explainViolation(directive: string, blocked: string): string {
  if (blocked === 'wasm-eval') return `${directive}: the game compiles WebAssembly where the game origin's policy does not allow it (since step 41 only the build pages under /builds/ have 'wasm-unsafe-eval'; see docs/sdk.md)`;
  if (blocked === 'eval') return `${directive}: eval or new Function (not allowed: build without them)`;
  if (blocked === 'inline') return `${directive}: an inline script or style (not allowed: move it into a file of the build)`;
  if (directive.startsWith('worker-src')) return `${directive}: a Web Worker (not allowed on the game origin; Construct: set "Use worker" to No)`;
  return `${directive} refused ${blocked}`;
}

export function judgeSandbox(o: Observations): CheckResult {
  const details: string[] = [];
  if (o.sandbox !== 'allow-scripts') details.push(`the frame's sandbox was "${o.sandbox}" (expected "allow-scripts")`);
  if (o.layout && o.layout.origin !== 'null') details.push(`the build ran with origin ${o.layout.origin}, not the opaque origin of a sandbox without allow-same-origin`);
  if (o.readyAt === null) return result('sandbox', 'fail', `no sap:ready within ${seconds(READY_TIMEOUT_MS)}: the feed would show its error card (call SAP.ready() once the game can start)`, [...details, ...o.probe.errors.slice(0, 5).map((e) => `error: ${e.message}`), ...o.notes]);
  const errors = o.probe.errors.map((e) => `error: ${e.message}${e.source ? ` (${e.source})` : ''}`);
  const violations = o.probe.csp.filter((v) => !/^https?:/.test(v.blocked) || origin(v.blocked) === o.gameOrigin).map((v) => `blocked by the game origin's policy: ${explainViolation(v.directive, v.blocked)}`);
  const cors = o.consoleErrors.filter((line) => /CORS|Access-Control-Allow-Origin|Cross-Origin/i.test(line)).map((line) => `CORS: ${line.slice(0, 200)} (the build's page has an opaque origin: module scripts, fetch and XHR of its own files are CORS requests, which the game origin answers on /assets/* only; load scripts with classic <script> tags)`);
  const problems = [...errors, ...violations, ...cors];
  if (problems.length) return result('sandbox', 'fail', `the game hit ${problems.length} error${problems.length === 1 ? '' : 's'} in the sandbox`, [...details, ...problems.slice(0, 10)]);
  if (details.length) return result('sandbox', 'fail', 'the frame was not the feed’s sandbox', details);
  const missing = o.served.filter((s) => s.status === 404).map((s) => s.path);
  if (missing.length) return result('sandbox', 'warn', `loads in the sandbox, but ${missing.length} file${missing.length === 1 ? ' is' : 's are'} missing (404)`, missing.slice(0, 10));
  // Console lines about blocked requests to other origins are the network check's.
  const quiet = o.consoleErrors.filter((line) => !/Content Security Policy|Refused to connect/i.test(line));
  return result('sandbox', 'pass', 'loads in sandbox="allow-scripts" (an opaque origin, no allow-same-origin) without errors', quiet.slice(0, 5).map((line) => `console: ${line.slice(0, 200)}`));
}

export function judgePortrait(o: Observations): CheckResult {
  if (o.readyAt === null) return notChecked('portrait');
  const layout = o.layout;
  if (!layout) return result('portrait', 'warn', 'not measured: the frame could not be read');
  const size = `${VIEWPORT.width}×${VIEWPORT.height}`;
  if (layout.scrollWidth > layout.width + BUDGET.overflowPx) return result('portrait', 'fail', `wider than the ${size} frame: ${layout.scrollWidth - layout.width} px scroll sideways`, ['make the page fit the frame: no fixed widths, `overflow-x: clip` on the root, size the canvas to the window']);
  const warnings: string[] = [];
  const main = layout.main;
  if (main && main.width > main.height * 1.05) warnings.push(`the game's ${main.tag} is landscape (${main.width}×${main.height}): it shows letterboxed in a portrait card; design for portrait (9:16)`);
  else if (main && main.height < layout.height * 0.6) warnings.push(`the game's ${main.tag} fills ${Math.round((main.height / layout.height) * 100)}% of the frame's height`);
  if (o.probe.locks.some((lock) => lock.startsWith('landscape'))) warnings.push('it asks to lock the screen to landscape');
  if (warnings.length) return result('portrait', 'warn', `fits ${size} without sideways scroll, but`, warnings);
  return result('portrait', 'pass', `fits ${size} with no sideways scroll${main ? `; its ${main.tag} is ${main.width}×${main.height}` : ''}`);
}

export function judgeTouch(o: Observations): CheckResult {
  if (o.playAt === null) return notChecked('touch');
  if (o.tapInvoked > 0) return result('touch', 'pass', `a tap in play mode reached the game's own listeners (${o.tapInvoked} call${o.tapInvoked === 1 ? '' : 's'})`);
  if (o.handlers > 0) return result('touch', 'pass', `the game has touch or click handlers (on… properties on ${o.handlers} element${o.handlers === 1 ? '' : 's'})`);
  return result('touch', 'fail', 'a tap in the middle of the game reached no touch, pointer, mouse or click listener of the game', ['listen for pointer or touch events (passive, see docs/sdk.md); a keyboard-only game cannot be played on a phone']);
}

export function judgeLoadTime(o: Observations): CheckResult {
  if (o.readyAt === null) return result('load-time', 'fail', `no sap:ready within ${seconds(BUDGET.readyMs)}`);
  const readyMs = o.readyAt - o.startedAt;
  const firstMs = o.firstFrameAt === null ? null : o.firstFrameAt - o.startedAt;
  const measured = firstMs ?? readyMs;
  const what = firstMs === null ? 'to sap:ready (no first-frame event: the SDK sends it for you after each start)' : 'to the preview’s first frame';
  const details = [`sap:ready after ${readyMs} ms${firstMs === null ? '' : `, first frame after ${firstMs} ms`}`];
  if (measured <= BUDGET.firstFrameMs) return result('load-time', 'pass', `${measured} ms ${what} (budget ${BUDGET.firstFrameMs} ms on this machine)`, details);
  return result('load-time', 'warn', `${measured} ms ${what}: over the ${BUDGET.firstFrameMs} ms budget (players swipe on; the warm next card hides some of it)`, details);
}

export function judgeSize(o: Observations): CheckResult {
  const bytes = o.served.filter((s) => s.status === 200 || s.status === 206).reduce((sum, s) => sum + s.bytes, 0);
  const files = new Set(o.served.filter((s) => s.status === 200 || s.status === 206).map((s) => s.path)).size;
  const summary = `${kb(bytes)} in ${files} file${files === 1 ? '' : 's'} downloaded in the first run (budget ${kb(BUDGET.transferBytes)})`;
  if (bytes > BUDGET.transferBytes) return result('size', 'fail', `too big: ${summary}`, ['compress textures and audio, load later levels on demand']);
  return result('size', 'pass', summary);
}

export function judgeNetwork(o: Observations): CheckResult {
  const outside = new Set<string>();
  for (const request of o.requests) {
    if (local(request.url)) continue;
    const at = origin(request.url);
    if (at === o.gameOrigin) continue;
    if (at === o.hostOrigin && !request.fromBuild) continue;
    outside.add(request.url);
  }
  for (const violation of o.probe.csp) if (/^https?:/.test(violation.blocked) && origin(violation.blocked) !== o.gameOrigin) outside.add(violation.blocked);
  for (const socket of o.websockets) outside.add(socket);
  if (outside.size) {
    const list = [...outside];
    return result('network', 'fail', `${list.length} request${list.length === 1 ? '' : 's'} to another origin (none is allowed: analytics, ads, fonts and CDNs included)`, [...list.slice(0, 8), ...(list.length > 8 ? [`and ${list.length - 8} more`] : []), 'put every file the game needs in its build; the feed owns analytics and ads']);
  }
  const strays = o.served.filter((s) => s.status === 404 && !s.path.startsWith(o.buildUrl.slice(o.gameOrigin.length)));
  const own = o.requests.filter((r) => r.fromBuild && origin(r.url) === o.gameOrigin).length;
  if (strays.length) return result('network', 'warn', `no request left the game origin, but ${strays.length} asked outside the build's folder`, strays.slice(0, 5).map((s) => `${s.path}: use paths relative to index.html`));
  return result('network', 'pass', `no request left the game origin (${own} request${own === 1 ? '' : 's'}, all the build's own files)`);
}

export function judgeAudio(o: Observations): CheckResult {
  const cutoff = o.playAt ?? Number.POSITIVE_INFINITY;
  const early = o.probe.sound.filter((s) => !s.muted && s.at < cutoff);
  const later = o.probe.sound.filter((s) => !s.muted && s.at >= cutoff).length;
  if (early.length) {
    return result('audio', 'fail', 'made a sound before the player pressed Play', [
      ...early.slice(0, 5).map((s) => `${s.kind === 'webaudio' ? 'a Web Audio source started' : s.kind === 'media' ? 'an audio or video element played unmuted' : 'a media element played by itself (autoplay)'} ${seconds(s.at - o.startedAt)} after the page started loading`),
      'start sound only in play mode (SAP.onMode), never on load or in the preview',
    ]);
  }
  return result('audio', 'pass', `silent through loading and the preview${later ? ` (${later} sound${later === 1 ? '' : 's'} after Play)` : ''}`);
}

/** Whether the game needs vertical input, and why (the checker tags it drag mode, `handleMode: true`, instead of failing). */
export function verticalReasons(o: Observations): string[] {
  const reasons: string[] = [];
  const ready = ofType(o, 'sap:ready')[0]?.data as GameData | undefined;
  if (ready?.needsVerticalInput === true) reasons.push('the game declares it (sap:ready needsVerticalInput: true)');
  if (o.swipe === null) return reasons;
  const types = [...new Set(o.vertical.prevented.map((p) => p.type))];
  if (types.length) reasons.push(`it called preventDefault on ${types.join(', ')} during a vertical swipe`);
  if (o.vertical.feedScrolled < BUDGET.feedMovedPx) {
    const action = o.vertical.touchAction;
    const why = action && !action.panY ? ` (touch-action: ${action.values.find((v) => v !== 'auto') ?? action.values.join(' ')} on ${action.target})` : '';
    reasons.push(`a vertical swipe over it moved the feed ${o.vertical.feedScrolled} px: the game kept the gesture${why}`);
  }
  if (o.vertical.compare.changed === true) reasons.push('a vertical drag changed the game (against a still finger, on a fixed clock and seed)');
  return reasons;
}

export function judgeVertical(o: Observations): CheckResult {
  if (o.playAt === null) return notChecked('vertical');
  const reasons = verticalReasons(o);
  const compare = o.vertical.compare;
  const note = compare.ran && compare.deterministic === false ? [`the state comparison was not possible: ${compare.note ?? 'the game is not deterministic'}`] : !compare.ran && compare.note && compare.note !== 'skipped' ? [`the state comparison did not run: ${compare.note}`] : [];
  // Drag mode (a normal choice since 2026-12-22): a game that says so is in order.
  const declared = (ofType(o, 'sap:ready')[0]?.data as GameData | undefined)?.needsVerticalInput === true;
  if (declared) {
    const pans = o.swipe !== null && o.vertical.feedScrolled >= BUDGET.feedMovedPx;
    return result('vertical', 'pass', 'plays in drag mode (handleMode: true): the game says it uses up and down drags', [
      'while it plays the feed holds still and every touch is the game’s; the player moves on with the feed’s Skip tab, on the right edge a little below the middle (keep the top 64 px free of buttons: SAP.safeArea(); keep small buttons away from the tab, 52 by 60 px centred at 62% of the height)',
      ...(pans ? [`a vertical swipe over it still moved the page (${o.vertical.feedScrolled} px): set touch-action: none on the page (SAP.ready does it from SDK 1.1.0) so the browser never takes a drag from the game`] : []),
      ...note,
    ]);
  }
  if (reasons.length) {
    return result('vertical', 'warn', 'keeps up and down swipes without saying so: tagged drag mode (handleMode: true), not a failure', [
      ...reasons,
      'say it: SAP.ready({ needsVerticalInput: true }); the feed then holds still while it plays and the player moves on with the Skip button. If the game does not need vertical input, let vertical pans through (touch-action: pan-y pinch-zoom, passive listeners) and a swipe moves to the next game',
      ...note,
    ]);
  }
  return result('vertical', 'pass', `a vertical swipe over the game scrolled the feed (${o.vertical.feedScrolled} px) and was not claimed${compare.changed === false ? ' or used' : ''}`, note);
}

export function judgePreview(o: Observations): CheckResult {
  if (o.previewAt === null) return notChecked('preview');
  const end = o.playAt ?? Number.POSITIVE_INFINITY;
  const inPreview = sapMessages(o).filter((m) => m.at >= (o.previewAt ?? 0) && m.at < end);
  const overs = inPreview.filter((m) => (m.data as GameData).type === 'sap:over').length;
  const scores = inPreview.filter((m) => (m.data as GameData).type === 'sap:score').length;
  if (overs) return result('preview', 'fail', 'the preview ended itself (sap:over in preview mode): the preview must loop forever, silent, never scoring or ending');
  if (o.shots.previewMoves === false) return result('preview', 'fail', 'the preview stood still for a second: in preview mode the game must play itself (a demo player), as the card shows it when no clip plays and the clip is recorded from it');
  if (scores) return result('preview', 'warn', `plays itself, but sent ${scores} score${scores === 1 ? '' : 's'} in preview mode (the SDK drops them; a raw-protocol game should not send them)`);
  return result('preview', 'pass', 'plays itself in preview mode, never scoring or ending');
}

export function judgeMessages(o: Observations): CheckResult {
  const malformed: string[] = [];
  const all = sapMessages(o);
  for (const message of all) {
    const data = message.data as GameData;
    if (!isGameMessage(data)) malformed.push(`${JSON.stringify(data).slice(0, 120)}: not a valid ${String(data.type)} message`);
    else if ((data.type === 'sap:score' || data.type === 'sap:over') && !(Number.isFinite(data.score) && (data.score as number) >= 0)) malformed.push(`${String(data.type)} with score ${String(data.score)} (a finite number, 0 or more)`);
    else if (data.type === 'sap:over' && !(Number.isFinite(data.seconds) && (data.seconds as number) >= 0)) malformed.push(`sap:over with seconds ${String(data.seconds)} (a finite number, 0 or more)`);
  }
  if (malformed.length) return result('messages', 'fail', `${malformed.length} malformed bridge message${malformed.length === 1 ? '' : 's'}`, malformed.slice(0, 8));
  const scores = ofType(o, 'sap:score').length;
  const overs = ofType(o, 'sap:over');
  const others = o.messages.length - all.length;
  const notes = others ? [`${others} message${others === 1 ? '' : 's'} without a sap: type (the feed ignores them)`] : [];
  if (overs.length === 0) return result('messages', 'warn', `${scores} score message${scores === 1 ? '' : 's'} well formed; no game over in ${IDLE_SECONDS} s without input, so sap:over was not checked`, notes);
  const over = overs[overs.length - 1]?.data as GameData;
  const lastScore = ofType(o, 'sap:score')
    .filter((m) => m.at <= (overs[overs.length - 1]?.at ?? 0))
    .map((m) => (m.data as GameData).score as number)
    .pop();
  const warnings: string[] = [];
  if (lastScore !== undefined && (over.score as number) < lastScore) warnings.push(`sap:over says ${String(over.score)} after a live score of ${lastScore}`);
  if (o.playAt !== null && o.overAt !== null && (over.seconds as number) > (o.overAt - o.playAt) / 1000 + 2) warnings.push(`sap:over says ${String(over.seconds)} s for a run of ${seconds(o.overAt - o.playAt)}`);
  if (warnings.length) return result('messages', 'warn', 'well formed, but', [...warnings, ...notes]);
  return result('messages', 'pass', `${scores} score and ${overs.length} over message${overs.length === 1 ? '' : 's'}, all well formed (sap:over ${String(over.score)} point${over.score === 1 ? '' : 's'} in ${String(over.seconds)} s)`, notes);
}

export function judgePause(o: Observations): CheckResult {
  if (o.playAt === null) return notChecked('pause');
  if (o.shots.pauseHolds === null) return result('pause', 'warn', 'not checked: the run ended before the pause');
  if (!o.shots.pauseHolds) return result('pause', 'warn', 'kept moving after sap:pause (the feed pauses a game while the player peeks at the next card; stop the loop in SAP.onPause)');
  return result('pause', 'pass', 'held still on sap:pause and went on at sap:resume');
}

export const JUDGES: ReadonlyArray<(o: Observations) => CheckResult> = [judgeSandbox, judgePortrait, judgeTouch, judgeLoadTime, judgeSize, judgeNetwork, judgeAudio, judgeVertical, judgePreview, judgeMessages, judgePause];

export function judge(o: Observations): CheckResult[] {
  return JUDGES.map((rule) => rule(o));
}

export function verdictOf(checks: ReadonlyArray<CheckResult>): Status {
  if (checks.some((c) => c.status === 'fail')) return 'fail';
  return checks.some((c) => c.status === 'warn') ? 'warn' : 'pass';
}
