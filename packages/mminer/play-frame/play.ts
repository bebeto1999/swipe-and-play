/**
 * The studio's play test. The runtime waits for a `load` message from the page that framed this one
 * (or, full screen, the studio tab that opened it), then runs the game: see src/runtime/standalone.ts.
 * Served by Swipe & Play's game origin at /studio-play/, in a sandboxed iframe (allow-scripts only),
 * the one place where a studio game's code runs.
 *
 * "Record my play" (the preview editor, part 5a) lives on this page only, never in the runtime bundle that
 * exports and hosted builds carry: `{type: 'record', on}` from the studio starts or stops a recording of the
 * running game (src/play/record-play.ts); the page answers `{mminer, type: 'recording', on, problem?}` and, when
 * a take is done, `{mminer, type: 'take', blob, mime, ms, width, height, sound}`.
 */
import './frame.css';
import '../src/runtime/standalone';
import type { FromRuntime, ToRuntime } from '../src/runtime/bridge';
import { startRecording } from '../src/play/record-play';

const studioHost = (): Window | null => (window.parent !== window ? window.parent : ((window.opener as Window | null) ?? null));
const tell = (m: FromRuntime) => { try { studioHost()?.postMessage({ mminer: true, ...m }, '*'); } catch { /* the studio went away */ } };

let recording: { stop: () => void } | null = null;

window.addEventListener('message', (ev: MessageEvent<ToRuntime>) => {
  const host = studioHost();
  if (!host || ev.source !== host) return;
  const m = ev.data;
  if (!m || typeof m !== 'object' || m.type !== 'record') return;
  if (!m.on) { recording?.stop(); return; }
  if (recording) return;
  const game = window.mminer?.game ?? null;
  if (!game) { tell({ type: 'recording', on: false, problem: 'no-game' }); return; }
  const started = startRecording(game, {
    maxMs: m.maxMs,
    stillPlaying: () => window.mminer?.game === game,
    onDone: (take, problem) => {
      recording = null;
      if (take) tell({ type: 'take', ...take });
      else tell({ type: 'recording', on: false, problem: problem ?? 'failed' });
    },
  });
  if ('problem' in started) { tell({ type: 'recording', on: false, problem: started.problem }); return; }
  recording = started;
  tell({ type: 'recording', on: true });
});
