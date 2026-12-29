import { t as tr } from '@sap/shared/i18n';
import { tn } from '@sap/shared/i18n';
import { mediaBase } from '@sap/mminer/library/media';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { QualityTier } from '@sap/mminer/core/schema';
import type { FromRuntime, LogEntry, ToRuntime } from '@sap/mminer/runtime/bridge';
import { collectAssetDataUrls } from '@sap/mminer/export/assets';
import { project, sceneId, select, setScene, showToast, saveNow } from '../store';
import { go, route } from '../router';
import { Button, Chip, IconButton } from '../components/ui';
import { Icon } from '../components/icons';
import { track } from '../metrics';
import { openFullScreen, playPageUrl } from '../play/frame';
import { keepTake } from '../preview/keep';
import { RECORD_WORDS, recordProblemWords } from '../preview/record-words';

const TIERS: QualityTier[] = ['low', 'medium', 'high'];

/** Where the last play test started; Play from the start / this scene remembers it per session. */
let startFrom: 'scene' | 'start' = 'scene';

export function PlayScreen() {
  const frame = useRef<HTMLIFrameElement>(null);
  const [status, setStatus] = useState<'loading' | 'running' | 'paused' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [fps, setFps] = useState<{ fps: number; tier: QualityTier } | null>(null);
  const [vars, setVars] = useState<Record<string, number | string | boolean>>({});
  const [menu, setMenu] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [showVars, setShowVars] = useState(false);
  const [slow, setSlow] = useState(false);
  const [colliders, setColliders] = useState(false);
  const [editing, setEditing] = useState(false);
  // "Record my play" (the preview editor): the frame records the game; the take is kept beside the project.
  const [rec, setRec] = useState<'off' | 'starting' | 'on' | 'saving'>('off');
  const [recAt, setRecAt] = useState(0);
  const [recNow, setRecNow] = useState(0);
  const forPreview = route.value.id === 'record';
  // The play frame (Swipe & Play's game origin): the game's code never runs on the studio's page.
  const src = playPageUrl();
  const lastObject = useRef<string | null>(null);
  const p = project.value;

  const send = (m: ToRuntime) => frame.current?.contentWindow?.postMessage(m, '*');

  useEffect(() => {
    if (!p) return;
    const onMsg = async (ev: MessageEvent<FromRuntime & { mminer?: boolean }>) => {
      const m = ev.data;
      if (!m || !m.mminer || ev.source !== frame.current?.contentWindow) return;
      switch (m.type) {
        case 'ready': {
          const blobs = await collectAssetDataUrls(p, false);
          // The play frame has an opaque origin, so the Draco decoder needs absolute URLs.
          const needsDraco = p.assets.some((a) => a.kind === 'model' && a.meta.draco === true);
          const base = new URL(`${mediaBase()}draco/`, location.href).href;
          const draco = needsDraco ? { jsUrl: `${base}draco_decoder_gltf.js`, wasmUrl: `${base}draco_decoder_gltf.wasm` } : undefined;
          const first = startFrom === 'start' ? p.start : sceneId.value;
          send({ type: 'load', project: p, options: { sceneId: first, blobs, draco, studio: true, splash: false, showColliders: colliders, slowMotion: slow ? 0.3 : 1, insetTop: 64 } });
          break;
        }
        case 'loaded': setStatus((st) => (st === 'loading' ? 'running' : st)); track('play'); window.dispatchEvent(new CustomEvent('mm-coach', { detail: 'played' })); break;
        case 'log': setLogs((l) => [...l.slice(-120), m.entry]); if (m.entry.object) lastObject.current = m.entry.object; break;
        case 'fps': setFps({ fps: m.fps, tier: m.tier }); break;
        case 'vars': setVars(m.vars); break;
        case 'tapObject': {
          const sc = p.scenes.find((s) => s.objects.some((o) => o.id === m.objectId));
          if (sc) setScene(sc.id);
          select(m.objectId);
          go('inspect', m.objectId);
          break;
        }
        case 'error': setError(m.message); setStatus('error'); break;
        case 'recording':
          if (m.on) { setRec('on'); setRecAt(Date.now()); setRecNow(Date.now()); }
          else { setRec('off'); if (m.problem) showToast(recordProblemWords(m.problem), true); }
          break;
        case 'take': {
          setRec('saving');
          try {
            const { take } = await keepTake(p.id, { blob: m.blob, mime: m.mime, ms: m.ms, width: m.width, height: m.height, sound: m.sound });
            track('preview_take', { ms: take.ms, bytes: take.bytes, sound: take.sound });
            showToast(RECORD_WORDS.kept(take.ms));
            if (route.peek().id === 'record') go('preview');
          } catch { showToast(RECORD_WORDS.notKept, true); }
          setRec('off');
          break;
        }
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [p]);

  // The timer while recording. Leaving the play test while recording stops it, and that take is not kept.
  useEffect(() => {
    if (rec !== 'on') return;
    const t = setInterval(() => setRecNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [rec]);
  useEffect(() => () => { frame.current?.contentWindow?.postMessage({ type: 'record', on: false }, '*'); }, []);

  if (!p) return null;
  const errors = logs.filter((l) => l.kind === 'error');

  const togglePause = () => {
    if (status === 'paused') { send({ type: 'resume' }); setStatus('running'); }
    else { send({ type: 'pause' }); setStatus('paused'); }
  };
  const toggleEdit = () => {
    const on = !editing;
    setEditing(on);
    send({ type: 'edit', on });
    if (on) setMenu(false);
  };
  const toggleRecord = () => {
    if (rec === 'on') { send({ type: 'record', on: false }); return; }
    if (rec !== 'off') return;
    if (status !== 'running') { showToast(status === 'paused' ? RECORD_WORDS.paused : RECORD_WORDS.notYet, true); return; }
    setRec('starting');
    send({ type: 'record', on: true });
    // A frame that never answers (an old play frame without the recorder): give up quietly.
    setTimeout(() => setRec((r) => { if (r === 'starting') { showToast(recordProblemWords('unsupported'), true); return 'off'; } return r; }), 4000);
  };
  const recSeconds = Math.max(0, Math.floor((recNow - recAt) / 1000));

  const restart = (from: 'scene' | 'start') => {
    startFrom = from;
    send({ type: 'goToScene', sceneId: from === 'start' ? p.start : sceneId.value, fresh: true });
    setMenu(false);
    showToast(from === 'start' ? tr('Playing from the start') : tr('Playing this scene again'));
  };
  const fixInWords = () => {
    const id = lastObject.current ?? p.scenes.find((s) => s.id === sceneId.value)?.objects.find((o) => o.behaviours.some((b) => b.kind === 'script'))?.id;
    if (id) { select(id); go('describe', id, 'new'); } else go('logic', 'sentence');
  };

  const bar = { background: 'rgba(20,22,27,0.82)', pointerEvents: 'auto' as const };

  return (
    <div style={{ position: 'relative', flex: 1, minHeight: 0, background: 'var(--bg)' }}>
      <div style={{ position: 'absolute', inset: 0 }}>
        {src ? <iframe ref={frame} title={tr('Play test')} sandbox="allow-scripts allow-pointer-lock" allow="autoplay" src={src} style={{ width: '100%', height: '100%', border: 0, display: 'block', background: '#0E0A14' }} /> : null}
      </div>
      {status === 'loading' ? <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', pointerEvents: 'none' }}>{tr('Starting the game…')}</div> : null}

      {/* Top bar: the only studio chrome over the game. */}
      <div style={{ position: 'absolute', left: 8, right: 8, top: 8, display: 'flex', gap: 6, alignItems: 'center', pointerEvents: 'none' }}>
        <span style={bar} class="mm-icon-btn"><IconButton icon="stop" label={tr('Stop and go back to the editor')} size={16} onClick={() => go('scene')} /></span>
        <span style={bar} class="mm-icon-btn"><IconButton icon={status === 'paused' ? 'play' : 'pause'} label={status === 'paused' ? tr('Resume') : tr('Pause')} size={16} onClick={togglePause} /></span>
        <button class="mm-btn is-sm" aria-pressed={editing} aria-label={editing ? tr('Editing') : tr('Edit')} style={{ ...bar, height: 44, borderRadius: 12, background: editing ? 'var(--primary)' : bar.background, color: editing ? 'var(--on-primary)' : undefined }} onClick={toggleEdit}>
          <Icon.edit size={16} /><span class="mm-wide-only">{editing ? tr('Editing') : tr('Edit')}</span>
        </button>
        <button class="mm-btn is-sm" aria-pressed={rec === 'on'} aria-label={rec === 'on' ? RECORD_WORDS.stop : RECORD_WORDS.start} data-testid="record-play"
          style={{ ...bar, height: 44, borderRadius: 12, gap: 6, background: rec === 'on' ? 'var(--red, #E5484D)' : bar.background, color: rec === 'on' ? '#fff' : undefined }}
          disabled={rec === 'starting' || rec === 'saving'} onClick={toggleRecord}>
          <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: rec === 'on' ? 2 : 6, background: rec === 'on' ? '#fff' : '#E5484D', flex: 'none' }} />
          {rec === 'on' ? `0:${String(recSeconds).padStart(2, '0')}` : rec === 'saving' ? tr('Saving…') : tr('Rec')}
        </button>
        <span style={{ flex: 1 }} />
        {errors.length > 0 ? <button class="mm-btn is-xs" style={{ ...bar, color: 'var(--red-text)' }} onClick={() => { setShowLog(true); setMenu(false); }}>{tn(errors.length, '{n} error', '{n} errors')}</button> : null}
        <button class="mm-btn is-sm" style={{ ...bar, flexDirection: 'column', gap: 0, lineHeight: 1.1, height: 44, minWidth: 56 }} onClick={() => { if (!fps) return; const next = TIERS[(TIERS.indexOf(fps.tier) + 1) % TIERS.length]; send({ type: 'quality', tier: next }); showToast(tr`Quality: ${tr(next)}`); }}>
          <span>{fps ? `${fps.fps} fps` : tr('… fps')}</span><span class="mm-small mm-muted" style={{ textTransform: 'capitalize' }}>{fps ? tr(fps.tier) : tr('auto')}</span>
        </button>
        <span style={bar} class="mm-icon-btn"><IconButton icon="more" label={tr('More')} size={18} onClick={() => setMenu(!menu)} /></span>
      </div>

      {forPreview && rec === 'off' && !editing ? (
        <div class="mm-fade-in" data-testid="record-hint" style={{ position: 'absolute', left: 8, right: 8, bottom: 12, padding: '8px 12px', borderRadius: 12, background: 'rgba(20,22,27,0.9)', color: 'var(--text)', fontSize: 13, lineHeight: 1.4, pointerEvents: 'none', textAlign: 'center' }}>
          {RECORD_WORDS.hint}
        </div>
      ) : null}
      {editing ? (
        <div class="mm-fade-in" style={{ position: 'absolute', left: 8, right: 8, bottom: 12, padding: '8px 12px', borderRadius: 12, background: 'var(--primary)', color: 'var(--on-primary)', fontWeight: 600, fontSize: 13, pointerEvents: 'none', textAlign: 'center' }}>
          {tr('Game paused. Tap anything to change it.')}
        </div>
      ) : null}

      {error ? <div class="mm-card is-bad" style={{ position: 'absolute', left: 8, right: 8, top: 60 }}><b>{tr('This game could not start.')}</b><span class="mm-muted mm-small">{error}</span></div> : null}

      {/* Debug panels: hidden unless asked for. */}
      {showLog || showVars ? (
        <div style={{ position: 'absolute', left: 8, right: 8, bottom: 8, display: 'flex', flexDirection: 'column', gap: 6, pointerEvents: 'none' }}>
          {showLog ? (
            <div class="mm-card mm-fade-in" style={{ background: 'rgba(20,22,27,0.9)', pointerEvents: 'auto', gap: 2, maxHeight: 180, overflowY: 'auto' }}>
              <div class="mm-row"><span class="mm-label grow">{tr('Rules and scripts')}</span><button class="mm-btn is-xs" onClick={() => setShowLog(false)}>{tr('Hide')}</button></div>
              {logs.length === 0 ? <div class="mm-mono mm-muted">{tr('Nothing has fired yet.')}</div> : logs.slice(-8).map((l, i) => (
                <div key={i} class="mm-mono" style={{ color: l.kind === 'error' ? 'var(--red-text)' : l.kind === 'rule' ? 'var(--accent)' : undefined }}><span class="mm-muted">{l.at.toFixed(1)}s</span> {l.text}</div>
              ))}
            </div>
          ) : null}
          {showVars ? (
            <div class="mm-card mm-fade-in" style={{ background: 'rgba(20,22,27,0.9)', pointerEvents: 'auto', gap: 6 }}>
              <div class="mm-row"><span class="mm-label grow">{tr('Variables')}</span><button class="mm-btn is-xs" onClick={() => setShowVars(false)}>{tr('Hide')}</button></div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {Object.entries(vars).length === 0 ? <span class="mm-muted mm-small">{tr('No variables yet.')}</span> : Object.entries(vars).map(([k, v]) => <Chip key={k}>{k} <span class="mm-muted">{String(v)}</span></Chip>)}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {menu ? (
        <div class="mm-sheet mm-fade-in" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 5 }}>
          <div class="mm-handle" />
          <div class="mm-row"><div class="mm-sheet-title grow">{tr('Play test')}</div><button class="mm-btn is-xs" onClick={() => setMenu(false)}>{tr('Close')}</button></div>
          <div class="mm-grid-2">
            <Button variant="ghost" size="sm" onClick={() => restart('start')}>{tr('Play from the start')}</Button>
            <Button variant="ghost" size="sm" onClick={() => restart('scene')}>{tr('Play this scene')}</Button>
          </div>
          <div class="mm-chips" style={{ flexWrap: 'wrap' }}>
            <Chip on={showLog} outline={!showLog} onClick={() => setShowLog(!showLog)}>{tr('Rules log')}</Chip>
            <Chip on={showVars} outline={!showVars} onClick={() => setShowVars(!showVars)}>{tr('Variables')}</Chip>
            <Chip on={slow} outline={!slow} onClick={() => { const n = !slow; setSlow(n); send({ type: 'slowMotion', factor: n ? 0.3 : 1 }); }}>{tr('Slow motion')}</Chip>
            <Chip on={colliders} outline={!colliders} onClick={() => { const n = !colliders; setColliders(n); send({ type: 'colliders', on: n }); }}>{tr('Show colliders')}</Chip>
            <Chip outline onClick={() => { void saveNow(); const first = startFrom === 'start' ? p.start : sceneId.value; if (!openFullScreen(p, collectAssetDataUrls(p, false).then((blobs) => ({ sceneId: first, blobs, splash: false, showColliders: colliders })))) showToast(tr('The browser blocked the new tab'), true); }}>{tr('Full screen')}</Chip>
          </div>
          <div class="mm-grid-2">
            <Button variant="primary" icon="sparkle" onClick={fixInWords}>{tr('Fix something in words')}</Button>
            <Button variant="ghost" onClick={() => go('scene')}>{tr('Stop, back to editor')}</Button>
          </div>
          <div class="mm-hint">{tr('Edit pauses the game: tap any object to open it. Swipes and taps reach the game otherwise.')}</div>
        </div>
      ) : null}
    </div>
  );
}
