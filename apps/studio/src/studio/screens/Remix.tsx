/**
 * Remix, rethought (the owner, 2026-12-16; the canvas "Remix, rethought", screens 5 to 9): a player puts THEMSELVES in a
 * game they played. The app's Remix button opens #/remix/<game id>; the studio makes the player's own copy (a draft,
 * remix/source.ts) and opens it PAUSED: "tap anything to change it". Four doors: Face (a photo from the front camera at
 * 16 and over, else a drawn face; on the hero or on anything tapped), Voice (up to three sounds of two seconds, 16 and
 * over), Words (the remix's name and a line shown when a run ends; the credit is locked) and Look (a colour filter).
 * "Play it once" plays it; Publish sends it to the review like any game. The credit always names the ORIGINAL game and
 * its creator, and stays.
 */
import { t } from '@sap/shared/i18n';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Asset, Project } from '@sap/mminer/core/schema';
import { newAsset } from '@sap/mminer/core/defaults';
import { collectAssetDataUrls } from '@sap/mminer/export/assets';
import { sapChecks, sapListingChecks } from '@sap/mminer/export/swipeandplay';
import { getBlob, putBlob } from '@sap/mminer/storage/db';
import type { FromRuntime, ToRuntime } from '@sap/mminer/runtime/bridge';
import {
  FACE_TAG, canWearFace, clearFace, faceSticker, fitFace, heroOf, objectById, playScene, remixAdds,
  remixHasYou, setFace, setLine, setLook, setVoice, voiceSlotsFor, type VoiceSlot,
} from '@sap/mminer/remix/remix';
import { REMIX_GONE, REMIX_LINE_MAX, REMIX_LOOKS, remixCreditWords, remixLookFilter, type DrawnFace, type RemixCredit } from '@sap/shared/remix';
import { openCamera, openMicrophone, stopStream } from '@sap/shared/capture';
import { kept, openProject, project, showToast, update } from '../store';
import { freeInTap } from '../freeInTap';
import { go } from '../router';
import { restoreLastProject } from '../session';
import { readyToLeave } from '../leave';
import { accountDb, currentAccount, SIGN_IN_URL, type Account } from '../account';
import { playFrameUrl, playPageUrl } from '../play/frame';
import { track } from '../metrics';
import { captureWords } from '../preview/capture';
import { ASK_SIXTEEN, CONSENT_BOX, CONSENT_TEXT } from '../preview/access';
import { Button, IconButton, TopBar } from '../components/ui';
import { DRAWN_FACES, DRAWN_FACE_NAMES, drawnFacePicture, drawnFaceUrl, faceFromVideo } from '../remix/face';
import { VOICE_SLOT_WORDS, recordVoice } from '../remix/voice';
import { loadRemixProject, readHandle, readHouseSource, readRemixSource, type RemixSource } from '../remix/source';
import { PublishBar, PublishPanel, usePublish } from './Publish';

/** The words of this screen (the canvas's). */
export const REMIX_SCREEN_WORDS = {
  title: t('Remix'),
  loading: t('Making your copy…'),
  paused: t('Paused · tap anything to change it'),
  playing: t('Playing · tap Stop to change it again'),
  credit: (c: RemixCredit) => (c.root ? t`${remixCreditWords(c)}. This credit stays.` : `${REMIX_GONE}.`),
  gone: t('This game is not in the feed right now, so it cannot be remixed.'),
  unreadable: t('This game cannot be remixed: it was not made in the studio.'),
  failed: t('Your copy could not be made. Check your connection and try again.'),
  signIn: t('Sign in to remix games'),
  signInLine: t('Remixes are published from Swipe & Play accounts. Sign in, then press Remix on the game again.'),
  off: t('Remix works inside Swipe & Play. Here, on its own, the studio remixes the house games.'),
  sixteen: t('I am 16 or older'),
  cantWear: t('That one cannot wear a face. Tap the hero, or another thing in the game.'),
  needsYou: t('A remix needs something of you: your face, your voice or your words.'),
  under16Face: t('Under 16, pick a drawn face. Photos are for players 16 and over.'),
  under16Voice: t('Voices are for players 16 and over.'),
  playOnce: t('Play it once'),
  stop: t('Stop'),
  publish: t('Publish'),
} as const;

const CONSENT_KEY = 'mminer:remix-consent';
const consentGiven = (): boolean => { try { return !!globalThis.localStorage?.getItem(CONSENT_KEY); } catch { return false; } };
const giveConsent = () => { try { globalThis.localStorage?.setItem(CONSENT_KEY, String(Date.now())); } catch { /* private mode: asked again next time */ } };

type Phase = 'loading' | 'signin' | 'off' | 'gone' | 'unreadable' | 'failed' | 'ready';
type Sheet = null | 'face' | 'voice' | 'words' | 'look' | 'publish';

/** The object a face goes on when the player taps something: the thing itself, or the thing a face is already on. */
function wearer(p: Project, tapped: string): string | null {
  const hit = objectById(p, tapped);
  if (!hit) return null;
  if (hit.object.tags.includes(FACE_TAG)) return hit.object.parent ?? null;
  return canWearFace(hit.object) ? hit.object.id : null;
}

/** Keeps a picture or a sound in the open remix and returns its new asset (not yet in the project). */
async function keepFile(p: Project, name: string, kind: Asset['kind'], blob: Blob, mime: string, meta: Record<string, unknown>): Promise<Asset> {
  const asset = newAsset(name, kind, 'import', blob.size, meta);
  asset.mime = mime;
  asset.blobKey = `${p.id}/${asset.id}`;
  await putBlob(asset.blobKey, blob);
  return asset;
}

/** Plays one of the remix's own sounds on this page (the start and end sounds: the feed plays them, so the studio does). */
async function playSound(p: Project, assetId: string | undefined): Promise<void> {
  const key = p.assets.find((a) => a.id === assetId)?.blobKey;
  const audio = new Audio();
  freeInTap(audio);
  const blob = key ? await getBlob(key) : undefined;
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  audio.src = url;
  audio.onended = () => URL.revokeObjectURL(url);
  void audio.play().catch(() => URL.revokeObjectURL(url));
}

export function RemixScreen({ gameId }: { gameId: string }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [acct, setAcct] = useState<Account | null>(null);
  const [source, setSource] = useState<RemixSource | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const frameReady = useRef(false);
  const p = project.value;
  const mine = p && p.remix?.of === gameId ? p : null;
  // On its own (no accounts) the studio asks once, as the preview editor does; a "no" stays for this visit.
  const [saidSixteen, setSaidSixteen] = useState<boolean | null>(null);
  const adult = acct?.kind === 'account' ? acct.band === 'adult' : acct?.kind === 'off' ? saidSixteen === true : false;
  const askSixteen = acct?.kind === 'off' && saidSixteen === null ? () => setSaidSixteen(confirm(ASK_SIXTEEN)) : undefined;

  // The copy: the game's row as a player reads it, the build's project, a draft of the player's own.
  useEffect(() => {
    let live = true;
    setPhase('loading');
    void (async () => {
      const db = accountDb();
      const origin = new URL(playFrameUrl()).origin;
      const a: Account = db ? await currentAccount().catch((): Account => ({ kind: 'guest' })) : { kind: 'off' };
      if (!live) return;
      setAcct(a);
      if (a.kind === 'guest') { setPhase('signin'); return; }
      try {
        const sb = db ? await db : null;
        const src = sb ? await readRemixSource(sb, gameId) : await readHouseSource(gameId, { origin, fetch: (u) => fetch(u) });
        if (!live) return;
        if (src === 'gone' && !sb) { setPhase('off'); return; }
        if (!live) return;
        if (src === 'gone') { setPhase('gone'); return; }
        setSource(src);
        // The game that was open: back after a reload, a remix of this game carries on; anything else is settled first
        // (an unsaved draft asks Save or Don't save).
        await restoreLastProject();
        const open = project.peek();
        if (open && open.remix?.of === gameId) { setPhase('ready'); return; }
        if (!(await readyToLeave())) { go(project.peek() ? 'scene' : 'games'); return; }
        const handle = sb && a.kind === 'account' ? await readHandle(sb, a.id).catch(() => null) : null;
        const copy = await loadRemixProject(src, handle, { origin, fetch: (u) => fetch(u), put: putBlob });
        if (!live) return;
        if (copy === 'unreadable') { setPhase('unreadable'); return; }
        openProject(copy, { draft: true, worth: true });
        track('remix_open', { of: src.id });
        setPhase('ready');
      } catch {
        if (live) setPhase('failed');
      }
    })();
    return () => { live = false; };
  }, [gameId, attempt]);

  const send = (m: ToRuntime) => frame.current?.contentWindow?.postMessage(m, '*');
  const loadInFrame = async (q: Project) => {
    const blobs = await collectAssetDataUrls(q, false);
    send({ type: 'load', project: q, options: { sceneId: playScene(q)?.id ?? q.start, blobs, studio: true, splash: false, insetTop: 0 } });
  };

  // The frame: the game paused for changes ("tap anything"), or playing once.
  useEffect(() => {
    if (!mine) return;
    const onMsg = (ev: MessageEvent<FromRuntime & { mminer?: boolean }>) => {
      const m = ev.data;
      if (!m || !m.mminer || ev.source !== frame.current?.contentWindow) return;
      if (m.type === 'ready') { frameReady.current = true; void loadInFrame(project.peek() ?? mine); }
      if (m.type === 'loaded' && !playing) send({ type: 'edit', on: true });
      if (m.type === 'tapObject') {
        const q = project.peek();
        const on = q ? wearer(q, m.objectId) : null;
        if (!on) { showToast(REMIX_SCREEN_WORDS.cantWear); return; }
        setTarget(on);
        setSheet('face');
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [mine?.id, playing]);
  // Every change shows at once.
  useEffect(() => { if (mine && frameReady.current && !playing) void loadInFrame(mine); }, [mine]);

  if (phase !== 'ready' || !mine || !source) {
    return (
      <>
        <TopBar title={REMIX_SCREEN_WORDS.title} left={<IconButton icon="back" label={t('Back')} onClick={() => window.location.assign('/')} />} />
        <div class="mm-body" style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 16 }} data-testid="remix-status" data-phase={phase}>
          {phase === 'loading' ? <div class="mm-hint">{REMIX_SCREEN_WORDS.loading}</div> : null}
          {phase === 'signin' ? (
            <div class="mm-card is-warn" style={{ gap: 8, padding: '12px 14px', borderRadius: 12 }}>
              <b>{REMIX_SCREEN_WORDS.signIn}</b>
              <span class="mm-muted" style={{ lineHeight: 1.4 }}>{REMIX_SCREEN_WORDS.signInLine}</span>
              <div class="mm-row" style={{ gap: 8 }}>
                <a class="mm-btn is-primary" href={SIGN_IN_URL} style={{ flex: 1, justifyContent: 'center' }}>{t('Sign in')}</a>
                <Button variant="ghost" onClick={() => setAttempt((n) => n + 1)}>{t('I signed in')}</Button>
              </div>
            </div>
          ) : null}
          {phase === 'off' ? <div class="mm-card">{REMIX_SCREEN_WORDS.off}</div> : null}
          {phase === 'gone' || phase === 'unreadable' || phase === 'failed' ? (
            <div class="mm-card is-bad" style={{ gap: 8, padding: '12px 14px', borderRadius: 12 }} role="alert">
              <span style={{ lineHeight: 1.4 }}>{REMIX_SCREEN_WORDS[phase]}</span>
              {phase === 'failed' ? <Button variant="ghost" onClick={() => setAttempt((n) => n + 1)}>{t('Try again')}</Button> : null}
            </div>
          ) : null}
        </div>
      </>
    );
  }

  const adds = remixAdds(mine);
  const look = remixLookFilter(mine.remix?.look);
  const leave = async () => { if (await readyToLeave()) window.location.assign('/'); };
  const playOnce = () => {
    if (playing) { setPlaying(false); void loadInFrame(mine); return; }
    setSheet(null);
    setPlaying(true);
    send({ type: 'edit', on: false });
    send({ type: 'resume' });
    void playSound(mine, mine.remix?.sounds?.start);
  };
  const doors: Array<{ id: Exclude<Sheet, null | 'publish'>; label: string; done: boolean }> = [
    { id: 'face', label: t('Face'), done: adds.face },
    { id: 'voice', label: t('Voice'), done: adds.voices > 0 },
    { id: 'words', label: t('Words'), done: adds.line },
    { id: 'look', label: t('Look'), done: adds.look },
  ];

  return (
    <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: 'var(--bg)' }} data-testid="remix">
      <TopBar
        title={REMIX_SCREEN_WORDS.title}
        subtitle={kept.value ? t('Saved') : t('Not saved yet')}
        left={<IconButton icon="back" label={t('Back')} onClick={() => void leave()} />}
        right={<Button variant="primary" size="sm" onClick={() => setSheet('publish')}>{REMIX_SCREEN_WORDS.publish}</Button>}
      />
      <div class="mm-card is-accent" style={{ margin: '0 12px 8px', padding: '8px 12px', borderRadius: 12, lineHeight: 1.4, fontSize: 13 }} data-testid="remix-credit">
        {REMIX_SCREEN_WORDS.credit(source.credit)}
      </div>
      <div style={{ position: 'relative', flex: 1, minHeight: 0, margin: '0 12px', borderRadius: 16, overflow: 'hidden', background: '#000' }}>
        <iframe
          ref={frame}
          title={t('Your remix')}
          src={playPageUrl()}
          sandbox="allow-scripts"
          allow="autoplay"
          style={{ width: '100%', height: '100%', border: 0, display: 'block', filter: look || undefined }}
          data-testid="remix-frame"
        />
      </div>
      {/* Under the game, not over it: a game's own top bar (its level, its score) stays readable. */}
      <div style={{ alignSelf: 'center', marginTop: 8, padding: '5px 12px', borderRadius: 999, background: 'rgba(255,106,77,0.12)', color: '#FF6A4D', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }} data-testid="remix-pill" aria-live="polite">
        {playing ? REMIX_SCREEN_WORDS.playing : REMIX_SCREEN_WORDS.paused}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, padding: '10px 12px 4px' }} data-testid="remix-doors">
        {doors.map((d) => (
          <button
            key={d.id}
            type="button"
            class="mm-btn"
            style={{ flexDirection: 'column', height: 58, borderRadius: 14, gap: 2, fontWeight: 700, ...(d.done ? { borderColor: '#FF6A4D', color: '#FF6A4D' } : {}) }}
            onClick={() => { if (playing) playOnce(); setSheet(d.id); }}
            data-testid={`remix-door-${d.id}`}
            data-done={String(d.done)}
          >
            <span>{d.label}</span>
            <span style={{ fontSize: 11, fontWeight: 500, opacity: 0.8 }}>{d.done ? t('Added ✓') : t('Add')}</span>
          </button>
        ))}
      </div>
      <div style={{ padding: '6px 12px max(12px, env(safe-area-inset-bottom))' }}>
        <Button block variant={playing ? 'ghost' : 'accent'} icon={playing ? 'stop' : 'play'} onClick={playOnce}>{playing ? REMIX_SCREEN_WORDS.stop : REMIX_SCREEN_WORDS.playOnce}</Button>
      </div>
      {sheet ? (
        <div class="mm-modal" onClick={(e) => { if (e.target === e.currentTarget) setSheet(null); }}>
          <div class="mm-sheet mm-modal-sheet mm-fade-in" style={{ maxHeight: '86%', overflowY: 'auto' }} role="dialog" aria-label={doors.find((d) => d.id === sheet)?.label ?? t('Publish your remix')}>
            <div class="mm-handle" />
            {sheet === 'face' ? <FaceSheet p={mine} adult={adult} target={target} onClose={() => setSheet(null)} onSixteen={askSixteen} /> : null}
            {sheet === 'voice' ? <VoiceSheet p={mine} adult={adult} onClose={() => setSheet(null)} onSixteen={askSixteen} /> : null}
            {sheet === 'words' ? <WordsSheet p={mine} credit={source.credit} onClose={() => setSheet(null)} /> : null}
            {sheet === 'look' ? <LookSheet p={mine} onClose={() => setSheet(null)} /> : null}
            {sheet === 'publish' ? <PublishSheet p={mine} /> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SheetHead({ title, sub, onClose }: { title: string; sub?: string; onClose?: () => void }) {
  return (
    <div class="mm-row" style={{ alignItems: 'flex-start', gap: 8 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div class="mm-sheet-title">{title}</div>
        {sub ? <div class="mm-sheet-sub" style={{ lineHeight: 1.4 }}>{sub}</div> : null}
      </div>
      {onClose ? <IconButton icon="close" label={t('Close')} onClick={onClose} /> : null}
    </div>
  );
}

/** The first face or voice asks once: the owner's consent words. */
function Consent({ then }: { then: () => void }) {
  const [ok, setOk] = useState(false);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="remix-consent">
      <p style={{ margin: 0, lineHeight: 1.45 }}>{CONSENT_TEXT}</p>
      <label class="mm-toggle">
        <span>{CONSENT_BOX}</span>
        <input type="checkbox" checked={ok} onChange={(e) => setOk((e.currentTarget as HTMLInputElement).checked)} />
      </label>
      <Button variant="primary" block disabled={!ok} onClick={() => { giveConsent(); then(); }}>{t('Continue')}</Button>
    </div>
  );
}

/** Under 16 (or not asked yet, on its own): the words, and on its own the question once. */
function Sixteen({ words, onSixteen }: { words: string; onSixteen?: (() => void) | undefined }) {
  return (
    <div class="mm-card is-warn" style={{ padding: '8px 10px', borderRadius: 10, lineHeight: 1.4, gap: 8 }}>
      <span>{words}</span>
      {onSixteen ? <Button size="sm" variant="ghost" onClick={onSixteen}>{REMIX_SCREEN_WORDS.sixteen}</Button> : null}
    </div>
  );
}

function FaceSheet({ p, adult, target, onClose, onSixteen }: { p: Project; adult: boolean; target: string | null; onClose: () => void; onSixteen?: (() => void) | undefined }) {
  const on = target ?? faceSticker(p)?.object.parent ?? heroOf(p)?.object.id ?? null;
  const onName = on ? objectById(p, on)?.object.name : null;
  const [mode, setMode] = useState<'pick' | 'consent' | 'camera'>('pick');
  const [busy, setBusy] = useState(false);
  const has = !!p.remix?.face;
  const wear = async (blob: Blob | null, meta: Record<string, unknown>) => {
    if (!blob || !on) { showToast(t('That face could not be made. Try again.'), true); return; }
    setBusy(true);
    try {
      const asset = await keepFile(p, meta.drawn ? 'Drawn face' : 'My face', 'image', blob, blob.type, { ...meta, width: 256, height: 256 });
      update((d) => { d.assets.push(asset); setFace(d, on, asset.id); }, 'remix-face');
      track('remix_face', { drawn: !!meta.drawn });
      setMode('pick');
    } finally { setBusy(false); }
  };
  if (mode === 'consent') return <><SheetHead title={t('Your face')} onClose={onClose} /><Consent then={() => setMode('camera')} /></>;
  if (mode === 'camera') return <><SheetHead title={t('Your face')} sub={t('Put your face in the circle, then take it.')} onClose={() => setMode('pick')} /><FaceCamera onShot={(b) => void wear(b, { face: true })} /></>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="remix-face">
      <SheetHead title={t('Your face')} sub={on ? t`On ${onName ?? t('this')}. Tap anything in the game to put it somewhere else.` : t('Tap the thing in the game that should wear your face.')} onClose={onClose} />
      {adult
        ? <Button variant="primary" block icon="camera" disabled={!on || busy} onClick={() => setMode(consentGiven() ? 'camera' : 'consent')}>{t('Take a photo')}</Button>
        : <Sixteen words={REMIX_SCREEN_WORDS.under16Face} onSixteen={onSixteen} />}
      <div class="mm-label">{t('Or a drawn face')}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 6 }}>
        {DRAWN_FACES.map((f: DrawnFace) => (
          <button key={f} type="button" class="mm-btn" style={{ height: 'auto', padding: 4, borderRadius: 12, flexDirection: 'column', gap: 2, fontSize: 10 }} disabled={!on || busy} onClick={() => void drawnFacePicture(f).then((b) => wear(b, { drawn: true, drawnFace: f }))} aria-label={DRAWN_FACE_NAMES[f]}>
            <img src={drawnFaceUrl(f)} alt="" width={40} height={40} />
            <span>{DRAWN_FACE_NAMES[f]}</span>
          </button>
        ))}
      </div>
      {has && faceSticker(p) ? (
        <div class="mm-row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <Button size="sm" variant="ghost" onClick={() => update((d) => fitFace(d, { grow: 1.15 }), 'remix-fit')}>{t('Bigger')}</Button>
          <Button size="sm" variant="ghost" onClick={() => update((d) => fitFace(d, { grow: 1 / 1.15 }), 'remix-fit')}>{t('Smaller')}</Button>
          <Button size="sm" variant="ghost" onClick={() => update((d) => fitFace(d, { up: 0.12 }), 'remix-fit')}>{t('Up')}</Button>
          <Button size="sm" variant="ghost" onClick={() => update((d) => fitFace(d, { up: -0.12 }), 'remix-fit')}>{t('Down')}</Button>
        </div>
      ) : null}
      {has ? <Button variant="ghost" icon="trash" onClick={() => update((d) => clearFace(d), 'remix-face')}>{t('Take my face off')}</Button> : null}
    </div>
  );
}

/** The front camera with the face circle; "Take it" keeps the circle. */
function FaceCamera({ onShot }: { onShot: (b: Blob | null) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let stream: MediaStream | null = null;
    let live = true;
    void openCamera().then((s) => {
      if (typeof s === 'string') { if (live) setProblem(captureWords(s, 'camera')); return; }
      if (!live) { stopStream(s); return; }
      stream = s;
      if (video.current) { video.current.srcObject = s; void video.current.play().catch(() => undefined); }
    });
    return () => { live = false; stopStream(stream); };
  }, []);
  if (problem) return <div class="mm-card is-bad" role="alert" style={{ padding: '8px 10px', borderRadius: 10 }}>{problem}</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }} data-testid="remix-camera">
      <div style={{ position: 'relative', width: 240, height: 240, borderRadius: '50%', overflow: 'hidden', background: '#111', border: '3px solid #FF6A4D' }}>
        <video ref={video} muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }} />
      </div>
      <Button variant="primary" block onClick={() => { if (video.current) void faceFromVideo(video.current).then(onShot); }}>{t('Take it')}</Button>
      <div class="mm-sheet-sub" style={{ textAlign: 'center' }}>{t('Your photo is checked before anyone sees your remix.')}</div>
    </div>
  );
}

function VoiceSheet({ p, adult, onClose, onSixteen }: { p: Project; adult: boolean; onClose: () => void; onSixteen?: (() => void) | undefined }) {
  const [asked, setAsked] = useState(consentGiven());
  const [recording, setRecording] = useState<VoiceSlot | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const slots = useMemo(() => voiceSlotsFor(p), [p]);
  if (!adult) return <><SheetHead title={t('Your voice')} onClose={onClose} /><Sixteen words={REMIX_SCREEN_WORDS.under16Voice} onSixteen={onSixteen} /></>;
  if (!asked) return <><SheetHead title={t('Your voice')} onClose={onClose} /><Consent then={() => setAsked(true)} /></>;
  const record = async (slot: VoiceSlot) => {
    setProblem(null);
    const mic = await openMicrophone();
    if (typeof mic === 'string') { setProblem(captureWords(mic, 'microphone')); return; }
    const rec = recordVoice(mic);
    if (typeof rec === 'string') { stopStream(mic); setProblem(captureWords(rec, 'microphone')); return; }
    setRecording(slot);
    const wav = await rec.done;
    stopStream(mic);
    setRecording(null);
    if (wav === null) { setProblem(t('Nothing was heard. Speak up close to the phone and try again.')); return; }
    if (typeof wav === 'string') { setProblem(captureWords(wav, 'microphone')); return; }
    const asset = await keepFile(p, `${VOICE_SLOT_WORDS[slot].title} sound`, 'audio', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'audio/wav', { voice: slot });
    update((d) => { d.assets.push(asset); setVoice(d, slot, asset.id); }, `remix-voice-${slot}`);
    track('remix_voice', { slot });
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="remix-voice">
      <SheetHead title={t('Your voice')} sub={t('Up to 3 sounds, 2 seconds each, in your own voice. No songs.')} onClose={onClose} />
      {slots.map((slot) => {
        const have = p.remix?.sounds?.[slot];
        return (
          <div key={slot} class="mm-card" style={{ padding: '10px 12px', borderRadius: 12, gap: 6 }} data-slot={slot}>
            <b>{VOICE_SLOT_WORDS[slot].title}</b>
            <span class="mm-muted" style={{ fontSize: 12, lineHeight: 1.35 }}>{VOICE_SLOT_WORDS[slot].hint}</span>
            <div class="mm-row" style={{ gap: 6 }}>
              <Button size="sm" variant={have ? 'ghost' : 'primary'} icon="mic" disabled={recording !== null} onClick={() => void record(slot)}>
                {recording === slot ? t('Recording… 2 s') : have ? t('Record again') : t('Record')}
              </Button>
              {have ? <Button size="sm" variant="ghost" icon="play" onClick={() => void playSound(p, have)}>{t('Play')}</Button> : null}
              {have ? <Button size="sm" variant="ghost" icon="trash" onClick={() => update((d) => setVoice(d, slot, null), `remix-voice-${slot}`)}>{t('Delete')}</Button> : null}
            </div>
          </div>
        );
      })}
      {problem ? <div class="mm-card is-bad" role="alert" style={{ padding: '8px 10px', borderRadius: 10 }}>{problem}</div> : null}
      <div class="mm-sheet-sub">{t('The game keeps its own sounds where you record none. Every sound is checked before anyone hears it.')}</div>
    </div>
  );
}

function WordsSheet({ p, credit, onClose }: { p: Project; credit: RemixCredit; onClose: () => void }) {
  // As typed (the remix keeps it tidied: one line, no spaces at the ends).
  const [line, setLineText] = useState(p.remix?.line ?? '');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="remix-words">
      <SheetHead title={t('Your words')} onClose={onClose} />
      <label class="mm-field">
        <span class="mm-label">{t('Name')}</span>
        <input value={p.name} maxLength={60} onInput={(e) => { const v = (e.currentTarget as HTMLInputElement).value; update((d) => { d.name = v; }, 'remix-name'); }} />
      </label>
      <label class="mm-field">
        <span class="mm-label">{t('When a run ends, the player reads')}</span>
        <input placeholder={t('Beat me if you can!')} value={line} maxLength={REMIX_LINE_MAX} onInput={(e) => { const v = (e.currentTarget as HTMLInputElement).value; setLineText(v); update((d) => setLine(d, v), 'remix-line'); }} data-testid="remix-line" />
      </label>
      <div class="mm-card" style={{ padding: '8px 10px', borderRadius: 10, lineHeight: 1.4 }} data-testid="remix-credit-locked">
        <b>🔒 {credit.root ? remixCreditWords(credit) : REMIX_GONE}</b>
        <div class="mm-sheet-sub">{t('The credit to the game\'s maker stays on your remix. It cannot be changed.')}</div>
      </div>
    </div>
  );
}

function LookSheet({ p, onClose }: { p: Project; onClose: () => void }) {
  const now = p.remix?.look ?? 'none';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="remix-look">
      <SheetHead title={t('Look')} sub={t('A colour over the whole game.')} onClose={onClose} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        {REMIX_LOOKS.map((l) => (
          <button key={l.id} type="button" class="mm-btn" style={{ height: 64, borderRadius: 12, flexDirection: 'column', gap: 4, ...(now === l.id ? { borderColor: '#FF6A4D', color: '#FF6A4D' } : {}) }} onClick={() => update((d) => setLook(d, l.id), 'remix-look')} aria-pressed={now === l.id}>
            <span style={{ width: 36, height: 20, borderRadius: 6, background: 'linear-gradient(90deg,#3fa9f5,#7ad66d,#f4c04f,#ff6a4d)', filter: l.filter || undefined }} />
            <span style={{ fontSize: 12 }}>{l.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function PublishSheet({ p }: { p: Project }) {
  const listing = useMemo(() => sapListingChecks(p), [p]);
  const blocked = useMemo(() => sapChecks(p).some((c) => c.level === 'error'), [p]);
  const pub = usePublish(p, listing, blocked);
  const you = remixHasYou(p);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="remix-publish">
      <SheetHead title={t('Publish your remix')} sub={t('It is checked like every game before anyone plays it.')} />
      {you ? null : <div class="mm-card is-warn" style={{ padding: '8px 10px', borderRadius: 10, lineHeight: 1.4 }} data-testid="remix-needs-you">{REMIX_SCREEN_WORDS.needsYou}</div>}
      <PublishPanel pub={pub} />
      {you ? <PublishBar pub={pub} /> : null}
    </div>
  );
}
