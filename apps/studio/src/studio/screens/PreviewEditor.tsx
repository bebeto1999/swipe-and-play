/**
 * Make a preview (part 5a, the owner's decisions of 2026-12-09): the short video players see on the game's card.
 * Opened from Export's Swipe & Play card; optional (skip it and the card keeps the game's own preview).
 *
 * Touch first, 375x812 portrait. A live preview on top, then three lanes:
 *   - Face (16 and over): clips of up to 10 s before or after the game band, or in the face bubble over the game;
 *   - Game: THE BAND, the stretch of the play take that is shown (drag it, stretch it from its handles);
 *   - Sound: one song from the library (level, where it starts), the game's own sound, the face clips' voice and a
 *     voice-over (16 and over).
 * The limits hold as you edit (timeline.ts): at most 20 s; the band at least 5 s and at least half. Undo, Done and
 * Cancel; Done keeps the edit beside the project (keep.ts), so a reload keeps it. Under 16 the face and voice controls
 * do not show at all.
 */
import { t as tr } from '@sap/shared/i18n';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { songById, songsNamedIn } from '@sap/mminer/library/songs';
import { PREVIEW_LIMITS, PREVIEW_MUSIC, checkPreviewEdit, previewProblemText, type PreviewEdit, type PreviewLayout } from '@sap/shared/preview';
import { project, showToast } from '../store';
import { go } from '../router';
import { track } from '../metrics';
import { currentAccount, type Account } from '../account';
import { Button, IconButton, Segmented, TopBar } from '../components/ui';
import { Icon } from '../components/icons';
import {
  addFace, bandMs, clock, flipFace, maxBand, maxMusicOffset, minBand, moveBand, moveBubbleFace, nearestCorner, newEdit, normalize,
  removeFace, resizeBand, setCorner, setLayout, setLevel, setMusic, setMusicOffset, setVoiceOver, span, trimFace, useTake, withoutFaceAndVoice,
} from '../preview/timeline';
import {
  deleteFace, deleteFaceAndVoice, giveConsent, keepFace, keepVoice, loadPreview, mediaBlob, mediaMs, saveEdit, type MediaRef, type PreviewRecord,
} from '../preview/keep';
import { ASK_SIXTEEN, CONSENT_BOX, CONSENT_TEXT, bandFor, faceAndVoiceShown, previewAccess, type PreviewAccess } from '../preview/access';
import { bubbleBox, PreviewPlayer, type StageMedia } from '../preview/player';
import { captureWords, FACE_MAX_MS, openCamera, openMicrophone, recordStream, stopStream, type Recording } from '../preview/capture';

const L = PREVIEW_LIMITS;
const UNDO_MAX = 50;

export const PREVIEW_WORDS = {
  title: tr('Make a preview'),
  empty: tr('First, record your play. Play your game for up to a minute, then pick the best part here.'),
  record: tr('Record my play'),
  recordAgain: tr('Record again'),
  short: tr('That take is under 5 seconds. Record a longer one.'),
  band: (ms: number, takeMs: number) => tr`${clock(ms)} of your ${clock(takeMs)} take`,
  whole: tr('Show the whole screen'),
  layoutBefore: tr('Before and after'),
  layoutBubble: tr('Face bubble'),
  faceBefore: tr('Before the game'),
  faceAfter: tr('After the game'),
  faceHere: tr('Add my face here'),
  noRoom: tr('No room for another face clip. Your game needs at least half of the preview.'),
  faceGone: tr('Delete my face and voice'),
  faceGoneAsk: tr('Delete every face clip and the voice-over from this device?'),
  voiceOver: tr('Record a voice-over'),
  voiceAgain: tr('Record it again'),
  leaveAsk: tr('Leave without keeping this preview?'),
  kept: tr('Preview kept. It goes with your game when you publish.'),
  keptLocal: tr('Preview kept on this device.'),
};

/**
 * The preview being made when "Record again" was pressed: recording is another screen, so the editor goes away and comes
 * back. It is kept here and not with Done's edits: a preview that was never finished must not be sent by Publish.
 */
let recordingFor: { project: string; edit: PreviewEdit; takes: string[] } | null = null;

const TAKE_LABEL = (i: number, ms: number) => tr`Take ${i + 1} · ${clock(ms)}`;

export function PreviewEditorScreen() {
  const p = project.value;
  const [record, setRecord] = useState<PreviewRecord | null>(null);
  const [edit, setEditState] = useState<PreviewEdit | null>(null);
  const [history, setHistory] = useState<PreviewEdit[]>([]);
  const [account, setAccount] = useState<Account | null>(null);
  const [saidSixteen, setSaidSixteen] = useState(false);
  const [sheet, setSheet] = useState<null | { kind: 'consent'; then: 'face' | 'voice'; where?: FaceWhere } | { kind: 'face'; where: FaceWhere } | { kind: 'voice' }>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const urlsMade = useRef<string[]>([]);
  const startEdit = useRef<string>('');
  /** Whether the edit on screen came back from "Record again": the X asks before it is lost, as it did before. */
  const cameBack = useRef(false);
  const stage = useRef<HTMLDivElement>(null);
  const player = useRef<PreviewPlayer | null>(null);

  // The record, the account's band, and a first edit from the newest take.
  useEffect(() => {
    if (!p) return;
    let alive = true;
    void (async () => {
      const [r, a] = await Promise.all([loadPreview(p.id), currentAccount().catch((): Account => ({ kind: 'account', id: '', band: null }))]);
      if (!alive) return;
      setAccount(a);
      setRecord(r);
      const access = previewAccess(a);
      // Consent is only ever given after the "16 or older" answer, so a kept consent is that answer.
      if (access === 'ask' && r.consentAt) setSaidSixteen(true);
      const newest = r.takes[r.takes.length - 1];
      const before = recordingFor?.project === p.id ? recordingFor : null;
      recordingFor = null;
      // Back from "Record again": the preview as it was, on the new recording; as it was, too, when none came or it is too short.
      const made = before && newest && !before.takes.includes(newest.id) ? newest : null;
      if (made && made.ms < L.gameMinMs) showToast(PREVIEW_WORDS.short, true);
      const again = !before ? null
        : made && made.ms >= L.gameMinMs ? useTake(before.edit, made)
        : r.takes.some((t) => t.id === before.edit.game.media) ? before.edit : null;
      cameBack.current = again !== null;
      let e = again ? again : r.edit && r.takes.some((t) => t.id === r.edit?.game.media) ? normalize(r.edit) : newest ? newEdit(newest, songsNamedIn(p).some((id) => songById(id))) : null;
      if (e && access === 'game-only') e = withoutFaceAndVoice(e);
      if (e) e = dropMissing(e, r);
      startEdit.current = r.edit ? JSON.stringify(r.edit) : '';
      setEditState(e);
    })();
    return () => { alive = false; };
  }, [p?.id]);

  // Blob URLs for every recording the record keeps.
  useEffect(() => {
    if (!record) return;
    let alive = true;
    const made: string[] = [];
    void (async () => {
      const next = new Map(urls);
      for (const m of [...record.takes, ...record.faces, ...(record.voice ? [record.voice] : [])]) {
        if (next.has(m.id)) continue;
        const b = await mediaBlob(m);
        if (!b) continue;
        const u = URL.createObjectURL(b);
        made.push(u);
        urlsMade.current.push(u);
        next.set(m.id, u);
      }
      if (alive) setUrls(next);
      else for (const u of made) URL.revokeObjectURL(u);
    })();
    return () => { alive = false; };
  }, [record]);
  useEffect(() => () => { for (const u of urlsMade.current) URL.revokeObjectURL(u); }, []);

  // The live preview.
  const mediaList = useMemo<StageMedia[]>(() => {
    if (!record) return [];
    const list: StageMedia[] = [];
    for (const t of record.takes) { const u = urls.get(t.id); if (u) list.push({ id: t.id, url: u, kind: 'game' }); }
    for (const f of record.faces) { const u = urls.get(f.id); if (u) list.push({ id: f.id, url: u, kind: 'face' }); }
    if (record.voice) { const u = urls.get(record.voice.id); if (u) list.push({ id: record.voice.id, url: u, kind: 'voice' }); }
    return list;
  }, [record, urls]);
  useEffect(() => {
    if (!stage.current || !edit) return;
    if (!player.current) {
      player.current = new PreviewPlayer(stage.current, edit, mediaList);
      player.current.onTime = (t, on) => { setTime(t); setPlaying(on); };
    } else for (const m of mediaList) player.current.addMedia(m);
  }, [mediaList, !!edit]);
  useEffect(() => { if (edit) player.current?.setEdit(edit); }, [edit]);
  useEffect(() => () => { player.current?.destroy(); player.current = null; }, []);

  if (!p) return null;
  const access: PreviewAccess | null = account ? previewAccess(account) : null;
  const faces = access ? faceAndVoiceShown(access, saidSixteen) || access === 'ask' : false;
  const band = account ? bandFor(account, saidSixteen) : null;
  const take = record && edit ? record.takes.find((t) => t.id === edit.game.media) ?? null : null;

  /** Every change goes through here: one undo step each (a drag pushes once, when it starts). */
  const change = (next: PreviewEdit | null, opts: { push?: boolean } = {}) => {
    if (!next || !edit) return;
    if (opts.push !== false) setHistory((h) => [...h.slice(-(UNDO_MAX - 1)), edit]);
    setEditState(next);
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory(history.slice(0, -1));
    // A clip deleted since then stays deleted: its pieces do not come back.
    setEditState(record ? dropMissing(prev, record) : prev);
  };

  const done = async () => {
    if (!edit) { go('export'); return; }
    player.current?.pause();
    const own = record ? dropMissing(edit, record) : edit;
    const local = faceAndVoiceShown(access ?? 'game-only', saidSixteen) ? own : withoutFaceAndVoice(own);
    const checked = checkPreviewEdit(local, { band: local.face.length || local.voiceOver ? 'adult' : band });
    if (!checked.ok) { showToast(tr(previewProblemText(checked.problems[0]!.code)), true); return; }
    await saveEdit(p.id, local);
    track('preview_made', { ms: local.durationMs, layout: local.layout, faces: local.face.length, voice: !!local.voiceOver, music: local.music?.id ?? null });
    showToast(PREVIEW_WORDS.kept);
    go('export');
  };
  const cancel = () => {
    player.current?.pause();
    const changed = edit && JSON.stringify(edit) !== startEdit.current && (history.length > 0 || cameBack.current);
    if (changed && !confirm(PREVIEW_WORDS.leaveAsk)) return;
    go('export');
  };

  /** 16 and over before a face or voice control does anything; on its own the studio asks once. */
  const sixteen = (): boolean => {
    if (access === 'full') return true;
    if (access !== 'ask') return false;
    if (saidSixteen) return true;
    if (!confirm(ASK_SIXTEEN)) { setAccount({ kind: 'account', id: '', band: 'teen' }); return false; }
    setSaidSixteen(true);
    return true;
  };
  const askFace = (where: FaceWhere) => {
    if (!sixteen() || !record) return;
    setSheet(record.consentAt ? { kind: 'face', where } : { kind: 'consent', then: 'face', where });
  };
  const askVoice = () => {
    if (!sixteen() || !record) return;
    player.current?.pause();
    setSheet(record.consentAt ? { kind: 'voice' } : { kind: 'consent', then: 'voice' });
  };

  const onFace = async (clip: Recording | null, where: FaceWhere) => {
    setSheet(null);
    if (!clip || !edit) return;
    const { record: r, face } = await keepFace(p.id, clip, edit.face.map((f) => f.media));
    setRecord(r);
    const next = addFace(edit, face, where === 'here' ? { atMs: Math.max(0, time - edit.game.atMs) } : where);
    if (!next) { showToast(PREVIEW_WORDS.noRoom, true); return; }
    change(next);
  };
  const onVoice = async (voice: Recording | null, atMs: number) => {
    setSheet(null);
    if (!voice || !edit) return;
    const { record: r, voice: ref } = await keepVoice(p.id, voice);
    setRecord(r);
    change(setVoiceOver(edit, ref, atMs));
  };
  const forgetFaces = async () => {
    if (!confirm(PREVIEW_WORDS.faceGoneAsk) || !edit) return;
    player.current?.pause();
    const r = await deleteFaceAndVoice(p.id);
    setRecord(r);
    change(normalize({ ...edit, face: [], voiceOver: null, layout: 'before-after', bubble: null }));
    setSelected(null);
    showToast(tr('Your face clips and voice-over are deleted from this device.'));
  };
  const deletePiece = async (i: number) => {
    if (!edit) return;
    const piece = edit.face[i];
    const next = removeFace(edit, i);
    change(next);
    setSelected(null);
    // The clip itself goes once no piece uses it.
    if (piece && !next.face.some((f) => f.media === piece.media)) setRecord(await deleteFace(p.id, piece.media));
  };

  const togglePlay = () => {
    const pl = player.current;
    if (!pl) return;
    if (pl.playing) pl.pause(); else pl.play(time >= (edit?.durationMs ?? 0) ? 0 : time);
  };

  // ---------- empty states ----------
  if (!record || !account) {
    return <><TopBar title={PREVIEW_WORDS.title} left={<IconButton icon="close" label={tr('Cancel')} onClick={() => go('export')} />} /><div class="mm-body"><div class="mm-empty">{tr('Opening…')}</div></div></>;
  }
  if (!edit || !take) {
    const newest = record.takes[record.takes.length - 1];
    return (
      <>
        <TopBar title={PREVIEW_WORDS.title} left={<IconButton icon="close" label={tr('Cancel')} onClick={() => go('export')} />} />
        <div class="mm-body" style={{ justifyContent: 'center', padding: 16, gap: 12 }} data-testid="preview-empty">
          <div class="mm-card" style={{ gap: 10, padding: '16px 14px' }}>
            <b>{newest ? PREVIEW_WORDS.short : PREVIEW_WORDS.empty}</b>
            <span class="mm-muted" style={{ lineHeight: 1.4, fontSize: 13 }}>{tr('Skip this and your card plays the game\'s own preview.')}</span>
            <Button variant="primary" icon="play" block onClick={() => go('play', 'record')}>{PREVIEW_WORDS.record}</Button>
          </div>
        </div>
      </>
    );
  }

  const takeIndex = record.takes.findIndex((t) => t.id === take.id);
  const pieceSel = selected !== null ? edit.face[selected] ?? null : null;
  const showFaces = faces && access !== 'game-only';

  return (
    <>
      <TopBar title={PREVIEW_WORDS.title} subtitle={tr`${clock(edit.durationMs)} · up to 0:20`}
        left={<IconButton icon="close" label={tr('Cancel')} onClick={cancel} />}
        right={<>
          <IconButton icon="undo" label={tr('Undo')} onClick={undo} disabled={history.length === 0} />
          <button class="mm-btn is-primary is-sm" onClick={() => void done()} data-testid="preview-done">{tr('Done')}</button>
        </>} />
      <div class="mm-body" style={{ gap: 10, padding: '10px 14px 16px' }} data-testid="preview-editor">

        {/* The live preview and its transport. */}
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end' }}>
          <div ref={stage} data-testid="preview-stage" data-layout={edit.layout}
            style={{ position: 'relative', width: 162, flex: 'none', aspectRatio: '480 / 854', borderRadius: 12, overflow: 'hidden', background: '#000', touchAction: 'none' }}>
            {edit.layout === 'bubble' && edit.bubble ? <BubbleHandle edit={edit} onCorner={(c) => change(setCorner(edit, c))} /> : null}
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button class="mm-btn is-accent" style={{ height: 48, borderRadius: 14 }} onClick={togglePlay} data-testid="preview-play">
              {playing ? <Icon.pause size={20} /> : <Icon.play size={20} />}{playing ? tr('Pause') : tr('Play')}
            </button>
            <span class="mm-mono mm-muted" style={{ fontSize: 12, textAlign: 'center' }} data-testid="preview-time">{clock(time)} / {clock(edit.durationMs)}</span>
            <Sequence edit={edit} time={time} onSeek={(ms) => player.current?.seek(ms)} />
            {showFaces ? (
              <Segmented<PreviewLayout> value={edit.layout} options={[{ value: 'before-after', label: PREVIEW_WORDS.layoutBefore }, { value: 'bubble', label: PREVIEW_WORDS.layoutBubble }]}
                onChange={(v) => { if (v === 'bubble' && !sixteen()) return; change(setLayout(edit, v)); setSelected(null); }} />
            ) : null}
          </div>
        </div>

        {/* Face lane: 16 and over only. */}
        {showFaces ? (
          <Lane title={tr('Face')} hint={edit.layout === 'bubble' ? tr('in the bubble, over your game') : tr('before or after your game')}>
            <FaceLane edit={edit} selected={selected} onSelect={setSelected}
              onMove={(i, atMs, first) => change(moveBubbleFace(edit, i, atMs), { push: first })} />
            <div class="mm-row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {edit.layout === 'bubble' ? (
                <Button size="sm" variant="ghost" icon="cameraPhoto" onClick={() => askFace('here')} disabled={edit.face.length >= L.facePiecesMax}>{`${PREVIEW_WORDS.faceHere} (${clock(Math.max(0, time - edit.game.atMs))})`}</Button>
              ) : (<>
                <Button size="sm" variant="ghost" icon="cameraPhoto" onClick={() => askFace('before')} disabled={edit.face.length >= L.facePiecesMax}>{PREVIEW_WORDS.faceBefore}</Button>
                <Button size="sm" variant="ghost" icon="cameraPhoto" onClick={() => askFace('after')} disabled={edit.face.length >= L.facePiecesMax}>{PREVIEW_WORDS.faceAfter}</Button>
              </>)}
            </div>
            {pieceSel && selected !== null ? (
              <div class="mm-card" style={{ gap: 8, padding: '8px 10px' }} data-testid="face-piece">
                <TrimRow label={tr('Clip')} inMs={pieceSel.inMs} outMs={pieceSel.outMs} max={mediaMs(record, pieceSel.media)}
                  onChange={(a, b, first) => change(trimFace(edit, selected, a, b, mediaMs(record, pieceSel.media)), { push: first })} />
                <div class="mm-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  {edit.layout === 'before-after' ? <Button size="xs" variant="ghost" onClick={() => change(flipFace(edit, selected))}>{pieceSel.atMs < edit.game.atMs ? tr('Move after the game') : tr('Move before the game')}</Button> : null}
                  <Button size="xs" variant="ghost" onClick={() => change(normalize({ ...edit, face: edit.face.map((f, i) => (i === selected ? { ...f, mirror: !f.mirror } : f)) }))}>{pieceSel.mirror ? tr('Mirrored') : tr('Not mirrored')}</Button>
                  <Button size="xs" variant="ghost" icon="trash" onClick={() => void deletePiece(selected)}>{tr('Delete')}</Button>
                </div>
              </div>
            ) : null}
          </Lane>
        ) : null}

        {/* Game lane: the band. */}
        <Lane title={tr('Game')} hint={PREVIEW_WORDS.band(bandMs(edit), take.ms)}>
          {record.takes.length > 1 ? (
            <Segmented<string> value={take.id} options={record.takes.map((t, i) => ({ value: t.id, label: TAKE_LABEL(i, t.ms) }))}
              onChange={(id) => { const t = record.takes.find((x) => x.id === id); if (t) change(useTake(edit, t)); }} />
          ) : null}
          <BandStrip edit={edit} takeMs={take.ms}
            onMove={(inMs, first) => change(moveBand(edit, inMs, take.ms), { push: first })}
            onResize={(side, ms, first) => change(resizeBand(edit, side, ms, take.ms), { push: first })} />
          <div class="mm-row" style={{ justifyContent: 'space-between', fontSize: 11 }}>
            <span class="mm-muted">{tr`at least ${clock(minBand(edit))}`}</span>
            <span class="mm-muted">{tr`at most ${clock(maxBand(edit, take.ms))}`}</span>
          </div>
          <div class="mm-row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button class={`mm-chip${edit.game.fit === 'contain' ? ' is-on' : ' is-outline'}`} aria-pressed={edit.game.fit === 'contain'}
              onClick={() => change({ ...edit, game: { ...edit.game, fit: edit.game.fit === 'contain' ? 'cover' : 'contain' } })}>{PREVIEW_WORDS.whole}</button>
            <Button size="xs" variant="ghost" icon="play" onClick={() => { recordingFor = { project: p.id, edit, takes: record.takes.map((t) => t.id) }; go('play', 'record'); }}>{PREVIEW_WORDS.recordAgain}</Button>
            {takeIndex >= 0 && record.takes.length > 1 ? <span class="mm-muted" style={{ fontSize: 11 }}>{tr`The last ${record.takes.length} takes are kept.`}</span> : null}
          </div>
        </Lane>

        {/* Sound lane. */}
        <Lane title={tr('Sound')} hint={tr('one song, your voice and the game')}>
          <div class="mm-chips" style={{ flexWrap: 'wrap' }} data-testid="music">
            <button class={`mm-chip${!edit.music ? ' is-on' : ' is-outline'}`} aria-pressed={!edit.music} onClick={() => change(setMusic(edit, null))}>{tr('No song')}</button>
            {PREVIEW_MUSIC.map((m) => <button key={m.id} class={`mm-chip${edit.music?.id === m.id ? ' is-on' : ' is-outline'}`} aria-pressed={edit.music?.id === m.id} onClick={() => change(setMusic(edit, m.id))}>{m.name}</button>)}
          </div>
          {edit.music ? (<>
            <Slider label={tr('Song')} value={edit.music.volume} text={`${Math.round(edit.music.volume * 100)}%`} onChange={(v, first) => change(setLevel(edit, 'music', v), { push: first })} />
            <Slider label={tr('Song starts at')} min={0} max={Math.max(1, maxMusicOffset(edit))} step={100} value={edit.music.offsetMs} text={clock(edit.music.offsetMs)}
              onChange={(v, first) => change(setMusicOffset(edit, v), { push: first })} disabled={maxMusicOffset(edit) === 0} />
          </>) : null}
          {take.sound ? <Slider label={tr('Game sound')} value={edit.game.volume} text={`${Math.round(edit.game.volume * 100)}%`} onChange={(v, first) => change(setLevel(edit, 'game', v), { push: first })} /> : <span class="mm-muted" style={{ fontSize: 11 }}>{tr('This take has no game sound.')}</span>}
          {showFaces && edit.face.length ? <Slider label={tr('Voice in face clips')} value={edit.face[0]!.volume} text={`${Math.round(edit.face[0]!.volume * 100)}%`} onChange={(v, first) => change(setLevel(edit, 'face', v), { push: first })} /> : null}
          {showFaces ? (
            edit.voiceOver ? (<>
              <Slider label={tr`Voice-over from ${clock(edit.voiceOver.atMs)}`} value={edit.voiceOver.volume} text={`${Math.round(edit.voiceOver.volume * 100)}%`} onChange={(v, first) => change(setLevel(edit, 'voice', v), { push: first })} />
              <div class="mm-row" style={{ gap: 6 }}>
                <Button size="xs" variant="ghost" icon="mic" onClick={askVoice}>{PREVIEW_WORDS.voiceAgain}</Button>
                <Button size="xs" variant="ghost" icon="trash" onClick={() => change(setVoiceOver(edit, null))}>{tr('Remove')}</Button>
              </div>
            </>) : <Button size="sm" variant="ghost" icon="mic" onClick={askVoice}>{tr`${PREVIEW_WORDS.voiceOver} from ${clock(time)}`}</Button>
          ) : null}
        </Lane>

        {showFaces && (record.faces.length || record.voice) ? (
          <button class="mm-btn is-xs" style={{ alignSelf: 'center', color: 'var(--red-text)' }} onClick={() => void forgetFaces()}>{PREVIEW_WORDS.faceGone}</button>
        ) : null}
        <div class="mm-hint" style={{ lineHeight: 1.4 }}>{tr('Your recordings stay on this device. The preview is checked when you publish, then made into one video.')}</div>
      </div>

      {sheet?.kind === 'consent' ? (
        <ConsentSheet onCancel={() => setSheet(null)} onAgree={async () => {
          setRecord(await giveConsent(p.id));
          setSheet(sheet.then === 'face' ? { kind: 'face', where: sheet.where ?? 'before' } : { kind: 'voice' });
        }} />
      ) : null}
      {sheet?.kind === 'face' ? <FaceRecorder onDone={(clip) => void onFace(clip, sheet.where)} /> : null}
      {sheet?.kind === 'voice' ? <VoiceRecorder player={player.current} from={time >= edit.durationMs - L.facePieceMinMs ? 0 : time} onDone={(v, at) => void onVoice(v, at)} /> : null}
    </>
  );
}

type FaceWhere = 'before' | 'after' | 'here';

/** Pieces whose recording is gone are dropped (a deleted clip, a take that was let go). */
function dropMissing(e: PreviewEdit, r: PreviewRecord): PreviewEdit {
  const has = (id: string) => mediaMs(r, id) > 0;
  return normalize({ ...e, face: e.face.filter((f) => has(f.media)), voiceOver: e.voiceOver && has(e.voiceOver.media) ? e.voiceOver : null });
}

function Lane({ title, hint, children }: { title: string; hint?: string; children: preact.ComponentChildren }) {
  return (
    <section class="mm-card" style={{ gap: 8, padding: '10px 12px' }} aria-label={title}>
      <div class="mm-row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <b style={{ fontSize: 14 }}>{title}</b>
        {hint ? <span class="mm-muted" style={{ fontSize: 11 }}>{hint}</span> : null}
      </div>
      {children}
    </section>
  );
}

/** A slider whose drag is one undo step (the first move pushes). */
function Slider({ label, value, text, onChange, min = 0, max = 1, step = 0.05, disabled }: { label: string; value: number; text: string; onChange: (v: number, first: boolean) => void; min?: number; max?: number; step?: number; disabled?: boolean }) {
  const dragging = useRef(false);
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 12, opacity: disabled ? 0.5 : 1 }}>
      <span class="mm-row" style={{ justifyContent: 'space-between' }}><span>{label}</span><b>{text}</b></span>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} style={{ width: '100%', minHeight: 32 }}
        onInput={(e) => { onChange(parseFloat((e.currentTarget as HTMLInputElement).value), !dragging.current); dragging.current = true; }}
        onChange={() => { dragging.current = false; }} />
    </label>
  );
}

/** The output in order: face pieces and the band, with the playhead; tap to go there. */
function Sequence({ edit, time, onSeek }: { edit: PreviewEdit; time: number; onSeek: (ms: number) => void }) {
  const total = Math.max(1, edit.durationMs);
  const bar = useRef<HTMLDivElement>(null);
  const seekAt = (clientX: number) => { const r = bar.current?.getBoundingClientRect(); if (r) onSeek(((clientX - r.left) / r.width) * total); };
  const blocks = edit.layout === 'bubble'
    ? [{ at: 0, len: total, kind: 'game' as const }]
    : [...edit.face.map((f) => ({ at: f.atMs, len: span(f), kind: 'face' as const })), { at: edit.game.atMs, len: span(edit.game), kind: 'game' as const }];
  return (
    <div ref={bar} role="slider" aria-label={tr('Where the preview is')} aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.round(time)} tabIndex={0}
      data-testid="preview-sequence"
      style={{ position: 'relative', height: 28, borderRadius: 8, overflow: 'hidden', background: 'var(--surface-2)', touchAction: 'none', cursor: 'pointer' }}
      onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); seekAt(e.clientX); }}
      onPointerMove={(e) => { if (e.buttons) seekAt(e.clientX); }}
      onKeyDown={(e) => { if (e.key === 'ArrowRight') onSeek(time + 500); if (e.key === 'ArrowLeft') onSeek(time - 500); }}>
      {blocks.map((b, i) => (
        <div key={i} style={{ position: 'absolute', top: 3, bottom: 3, left: `${(b.at / total) * 100}%`, width: `calc(${(b.len / total) * 100}% - 2px)`, borderRadius: 5, background: b.kind === 'game' ? 'var(--primary)' : 'var(--accent)', opacity: 0.9 }} />
      ))}
      {edit.layout === 'bubble' ? edit.face.map((f, i) => (
        <div key={`b${i}`} style={{ position: 'absolute', top: 3, height: 8, left: `${(f.atMs / total) * 100}%`, width: `${(span(f) / total) * 100}%`, borderRadius: 4, background: 'var(--accent)' }} />
      )) : null}
      {edit.voiceOver ? <div style={{ position: 'absolute', bottom: 3, height: 4, left: `${(edit.voiceOver.atMs / total) * 100}%`, width: `${(span(edit.voiceOver) / total) * 100}%`, borderRadius: 2, background: '#fff', opacity: 0.8 }} /> : null}
      <div style={{ position: 'absolute', top: 0, bottom: 0, width: 2, left: `calc(${(Math.min(time, total) / total) * 100}% - 1px)`, background: '#fff' }} />
    </div>
  );
}

/** Drags a pointer along an element: (dx as a share of its width, first move). */
function useDrag(onDrag: (share: number, first: boolean, kind: string) => void) {
  const start = useRef<{ x: number; w: number; kind: string; moved: boolean } | null>(null);
  return {
    down: (kind: string) => (e: PointerEvent) => {
      e.stopPropagation();
      const host = (e.currentTarget as HTMLElement).closest('[data-drag-host]') as HTMLElement | null;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      start.current = { x: e.clientX, w: host?.getBoundingClientRect().width ?? 300, kind, moved: false };
    },
    move: (e: PointerEvent) => {
      const s = start.current;
      if (!s) return;
      const share = (e.clientX - s.x) / Math.max(1, s.w);
      onDrag(share, !s.moved, s.kind);
      s.moved = true;
    },
    up: () => { start.current = null; },
  };
}

/** The take with its band: drag the band to move it, its handles to stretch it. */
function BandStrip({ edit, takeMs, onMove, onResize }: { edit: PreviewEdit; takeMs: number; onMove: (inMs: number, first: boolean) => void; onResize: (side: 'in' | 'out', ms: number, first: boolean) => void }) {
  const from = useRef(edit.game);
  const drag = useDrag((share, first, kind) => {
    if (first) from.current = edit.game;
    const dms = share * takeMs;
    if (kind === 'band') onMove(from.current.inMs + dms, first);
    else if (kind === 'in') onResize('in', from.current.inMs + dms, first);
    else onResize('out', from.current.outMs + dms, first);
  });
  const left = (edit.game.inMs / takeMs) * 100, width = (span(edit.game) / takeMs) * 100;
  const handle = (side: 'in' | 'out') => (
    <div role="slider" aria-label={side === 'in' ? tr('Band start') : tr('Band end')} aria-valuenow={side === 'in' ? edit.game.inMs : edit.game.outMs} aria-valuemin={0} aria-valuemax={takeMs} tabIndex={0}
      data-testid={`band-${side}`}
      onPointerDown={drag.down(side)} onPointerMove={drag.move} onPointerUp={drag.up} onPointerCancel={drag.up}
      onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 250 : e.key === 'ArrowLeft' ? -250 : 0; if (d) onResize(side, (side === 'in' ? edit.game.inMs : edit.game.outMs) + d, true); }}
      style={{ position: 'absolute', top: -4, bottom: -4, width: 28, ...(side === 'in' ? { left: -14 } : { right: -14 }), display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'none', cursor: 'ew-resize', zIndex: 2 }}>
      <span style={{ width: 8, height: 30, borderRadius: 4, background: '#fff', boxShadow: '0 0 0 2px var(--primary)' }} />
    </div>
  );
  return (
    <div data-drag-host data-testid="band-strip" style={{ position: 'relative', height: 44, margin: '4px 14px', borderRadius: 8, background: 'repeating-linear-gradient(90deg, var(--surface-2) 0 10px, var(--line) 10px 11px)' }}>
      <div data-testid="band" role="slider" aria-label={tr('The game band')} aria-valuenow={edit.game.inMs} aria-valuemin={0} aria-valuemax={takeMs} tabIndex={0}
        onPointerDown={drag.down('band')} onPointerMove={drag.move} onPointerUp={drag.up} onPointerCancel={drag.up}
        onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 250 : e.key === 'ArrowLeft' ? -250 : 0; if (d) onMove(edit.game.inMs + d, true); }}
        style={{ position: 'absolute', top: 0, bottom: 0, left: `${left}%`, width: `${width}%`, borderRadius: 8, background: 'color-mix(in srgb, var(--primary) 55%, transparent)', border: '2px solid var(--primary)', touchAction: 'none', cursor: 'grab' }}>
        <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: 'var(--on-primary)', pointerEvents: 'none' }}>{clock(span(edit.game))}</span>
        {handle('in')}{handle('out')}
      </div>
    </div>
  );
}

/** The face pieces on their lane; in the bubble layout each one slides along the band. */
function FaceLane({ edit, selected, onSelect, onMove }: { edit: PreviewEdit; selected: number | null; onSelect: (i: number | null) => void; onMove: (i: number, atMs: number, first: boolean) => void }) {
  const total = Math.max(1, edit.layout === 'bubble' ? bandMs(edit) : edit.durationMs);
  const from = useRef(0);
  const which = useRef(0);
  const drag = useDrag((share, first) => { if (first) from.current = edit.face[which.current]?.atMs ?? 0; onMove(which.current, from.current + share * total, first); });
  if (!edit.face.length) return <span class="mm-muted" style={{ fontSize: 12 }}>{tr('No face clips yet. They\'re optional.')}</span>;
  return (
    <div data-drag-host data-testid="face-lane" style={{ position: 'relative', height: 36, borderRadius: 8, background: 'var(--surface-2)' }}>
      {edit.layout === 'before-after' ? <div style={{ position: 'absolute', top: 4, bottom: 4, left: `${(edit.game.atMs / total) * 100}%`, width: `${(bandMs(edit) / total) * 100}%`, borderRadius: 6, border: '1px dashed var(--line-2)' }} /> : null}
      {edit.face.map((f, i) => (
        <button key={i} data-testid="face-piece-chip" aria-pressed={selected === i} aria-label={tr`Face clip ${i + 1}, ${clock(span(f))}`}
          onClick={() => onSelect(selected === i ? null : i)}
          onPointerDown={edit.layout === 'bubble' ? (e) => { which.current = i; drag.down('face')(e); } : undefined}
          onPointerMove={edit.layout === 'bubble' ? drag.move : undefined} onPointerUp={edit.layout === 'bubble' ? drag.up : undefined}
          style={{ position: 'absolute', top: 3, bottom: 3, left: `${(f.atMs / total) * 100}%`, width: `${(span(f) / total) * 100}%`, minWidth: 24, borderRadius: 6, background: 'var(--accent)', color: 'var(--bg)', fontSize: 10, fontWeight: 700, outline: selected === i ? '2px solid #fff' : 'none', touchAction: 'none' }}>
          {clock(span(f))}
        </button>
      ))}
    </div>
  );
}

/** Start and end of a piece inside its clip. */
function TrimRow({ label, inMs, outMs, max, onChange }: { label: string; inMs: number; outMs: number; max: number; onChange: (inMs: number, outMs: number, first: boolean) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <Slider label={tr`${label} starts at`} min={0} max={Math.max(1, max)} step={100} value={inMs} text={clock(inMs)} onChange={(v, first) => onChange(v, v + (outMs - inMs), first)} />
      <Slider label={tr`${label} length`} min={L.facePieceMinMs} max={Math.max(L.facePieceMinMs + 1, Math.min(L.faceClipMaxMs, max - inMs))} step={100} value={outMs - inMs} text={clock(outMs - inMs)} onChange={(v, first) => onChange(inMs, inMs + v, first)} />
    </div>
  );
}

/** The face bubble on the stage: drag it to one of the four corners. */
function BubbleHandle({ edit, onCorner }: { edit: PreviewEdit; onCorner: (c: ReturnType<typeof nearestCorner>) => void }) {
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const box = bubbleBox(edit.bubble!.corner);
  const pos = (e: PointerEvent) => {
    const host = (e.currentTarget as HTMLElement).parentElement!.getBoundingClientRect();
    return { x: (e.clientX - host.left) / host.width, y: (e.clientY - host.top) / host.height };
  };
  const style = drag
    ? { left: `calc(${drag.x * 100}% - ${box.size * 50}%)`, top: `calc(${drag.y * 100}% - ${box.size * 50 * (480 / 854)}%)` }
    : { left: `${box.left * 100}%`, top: `${box.top * 100}%` };
  return (
    <div role="button" aria-label={tr`Face bubble, ${edit.bubble!.corner.replace('-', ' ')}. Drag it to a corner.`} data-testid="bubble" data-corner={edit.bubble!.corner} tabIndex={0}
      onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setDrag(pos(e)); }}
      onPointerMove={(e) => { if (drag) setDrag(pos(e)); }}
      onPointerUp={(e) => { if (drag) { const p = pos(e); onCorner(nearestCorner(p.x, p.y)); } setDrag(null); }}
      onPointerCancel={() => setDrag(null)}
      onKeyDown={(e) => { const order = ['top-left', 'top-right', 'bottom-right', 'bottom-left'] as const; if (e.key === 'Enter' || e.key === ' ') onCorner(order[(order.indexOf(edit.bubble!.corner) + 1) % 4]!); }}
      style={{ position: 'absolute', ...style, width: `${box.size * 100}%`, aspectRatio: '1', borderRadius: '50%', border: '2px dashed rgba(255,255,255,0.85)', zIndex: 3, touchAction: 'none', cursor: 'grab' }} />
  );
}

/** Before the first face or voice: the owner's words and a box to tick. */
function ConsentSheet({ onAgree, onCancel }: { onAgree: () => void; onCancel: () => void }) {
  const [ok, setOk] = useState(false);
  return (
    <div class="mm-sheet mm-fade-in" style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 20 }} role="dialog" aria-label={tr('Your face and voice')} data-testid="preview-consent">
      <div class="mm-handle" />
      <div class="mm-sheet-title">{tr('Your face and voice')}</div>
      <p style={{ margin: 0, lineHeight: 1.45 }}>{CONSENT_TEXT}</p>
      <label class="mm-toggle" style={{ border: 0, background: 'transparent', padding: 0, minHeight: 40 }}>
        <span>{CONSENT_BOX}</span>
        <input type="checkbox" checked={ok} onChange={(e) => setOk((e.currentTarget as HTMLInputElement).checked)} data-testid="consent-box" />
      </label>
      <div class="mm-grid-2">
        <Button variant="ghost" onClick={onCancel}>{tr('Not now')}</Button>
        <Button variant="primary" disabled={!ok} onClick={onAgree}>{tr('Continue')}</Button>
      </div>
    </div>
  );
}

/** The front camera, mirrored as you look, a 3-2-1 countdown, up to 10 s, then Retake or Use this. */
function FaceRecorder({ onDone }: { onDone: (clip: Recording | null) => void }) {
  const live = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<{ stop: () => void } | null>(null);
  const [phase, setPhase] = useState<'opening' | 'ready' | 'count' | 'recording' | 'review'>('opening');
  const [count, setCount] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [clip, setClip] = useState<Recording | null>(null);
  const [clipUrl, setClipUrl] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void openCamera().then((s) => {
      if (!alive) { if (typeof s !== 'string') stopStream(s); return; }
      if (typeof s === 'string') { showToast(captureWords(s, 'camera'), true); onDone(null); return; }
      stream.current = s;
      if (live.current) { live.current.srcObject = s; void live.current.play().catch(() => undefined); }
      setPhase('ready');
    });
    return () => { alive = false; rec.current?.stop(); stopStream(stream.current); };
  }, []);
  useEffect(() => () => { if (clipUrl) URL.revokeObjectURL(clipUrl); }, [clipUrl]);

  const start = () => {
    setPhase('count'); setCount(3);
    let n = 3;
    const t = setInterval(() => {
      n -= 1;
      if (n > 0) { setCount(n); return; }
      clearInterval(t);
      const s = stream.current;
      if (!s) return;
      const r = recordStream(s, 'face', FACE_MAX_MS);
      if (typeof r === 'string') { showToast(captureWords(r, 'camera'), true); setPhase('ready'); return; }
      rec.current = r;
      setPhase('recording');
      const t0 = performance.now();
      const tick = setInterval(() => setElapsed(performance.now() - t0), 100);
      void r.done.then((c) => {
        clearInterval(tick); rec.current = null;
        if (!c) { setPhase('ready'); showToast(tr('Nothing was recorded. Try again.'), true); return; }
        setClip(c); setClipUrl(URL.createObjectURL(c.blob)); setPhase('review');
      });
    }, 800);
  };
  const retake = () => { setClip(null); if (clipUrl) URL.revokeObjectURL(clipUrl); setClipUrl(null); setElapsed(0); setPhase('ready'); };

  return (
    <div class="mm-fade-in" role="dialog" aria-label={tr('Record your face')} data-testid="face-recorder"
      style={{ position: 'fixed', inset: 0, zIndex: 20, background: '#000', display: 'flex', flexDirection: 'column' }}>
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        <video ref={live} muted playsInline style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)', visibility: phase === 'review' ? 'hidden' : 'visible' }} />
        {phase === 'review' && clipUrl ? <video src={clipUrl} autoPlay loop playsInline controls={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }} data-testid="face-review" /> : null}
        {phase === 'count' ? <div aria-live="assertive" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 96, fontWeight: 800, color: '#fff', textShadow: '0 2px 12px rgba(0,0,0,.6)' }}>{count}</div> : null}
        {phase === 'recording' ? (
          <div style={{ position: 'absolute', left: 16, right: 16, top: 16, height: 6, borderRadius: 3, background: 'rgba(255,255,255,.3)' }}>
            <div style={{ width: `${Math.min(100, (elapsed / FACE_MAX_MS) * 100)}%`, height: '100%', borderRadius: 3, background: '#E5484D' }} />
          </div>
        ) : null}
        {phase === 'opening' ? <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>{tr('Opening the camera…')}</div> : null}
      </div>
      <div style={{ flex: 'none', padding: '14px 16px calc(14px + env(safe-area-inset-bottom))', display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'center', background: '#111' }}>
        {phase === 'review' ? (<>
          <Button variant="ghost" onClick={retake}>{tr('Retake')}</Button>
          <Button variant="primary" onClick={() => onDone(clip)}>{tr('Use this')}</Button>
        </>) : (<>
          <Button variant="ghost" onClick={() => { rec.current?.stop(); onDone(null); }}>{tr('Cancel')}</Button>
          {phase === 'recording'
            ? <button class="mm-btn is-primary" style={{ height: 56, borderRadius: 28, padding: '0 22px' }} onClick={() => rec.current?.stop()} data-testid="face-stop">{tr`Stop · ${Math.ceil((FACE_MAX_MS - elapsed) / 1000)} s`}</button>
            : <button class="mm-btn is-primary" style={{ height: 56, borderRadius: 28, padding: '0 22px' }} disabled={phase !== 'ready'} onClick={start} data-testid="face-record">{tr('Record up to 10 s')}</button>}
        </>)}
      </div>
    </div>
  );
}

/** Records the microphone while the preview plays (without its sound, so only your voice is recorded). */
function VoiceRecorder({ player, from, onDone }: { player: PreviewPlayer | null; from: number; onDone: (voice: Recording | null, atMs: number) => void }) {
  const [phase, setPhase] = useState<'opening' | 'count' | 'recording'>('opening');
  const [count, setCount] = useState(3);
  const rec = useRef<{ stop: () => void } | null>(null);
  const stream = useRef<MediaStream | null>(null);
  useEffect(() => {
    let alive = true;
    void openMicrophone().then((s) => {
      if (!alive) { if (typeof s !== 'string') stopStream(s); return; }
      if (typeof s === 'string') { showToast(captureWords(s, 'microphone'), true); onDone(null, from); return; }
      stream.current = s;
      setPhase('count');
      let n = 3;
      const t = setInterval(() => {
        n -= 1;
        if (n > 0) { setCount(n); return; }
        clearInterval(t);
        const r = recordStream(s, 'voice', L.voiceMaxMs);
        if (typeof r === 'string') { showToast(captureWords(r, 'microphone'), true); onDone(null, from); return; }
        rec.current = r;
        setPhase('recording');
        if (player) {
          player.silent = true;
          const prev = player.onTime;
          player.onTime = (ms, on) => { prev(ms, on); if (!on) r.stop(); };
          player.play(from);
          void r.done.then(() => { player.onTime = prev; player.silent = false; player.pause(); });
        }
        void r.done.then((v) => { stopStream(s); onDone(v, from); });
      }, 800);
    });
    return () => { alive = false; rec.current?.stop(); stopStream(stream.current); if (player) player.silent = false; };
  }, []);
  return (
    <div class="mm-sheet mm-fade-in" style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 20 }} role="dialog" aria-label={tr('Voice-over')} data-testid="voice-recorder">
      <div class="mm-handle" />
      <div class="mm-sheet-title">{phase === 'recording' ? tr('Recording your voice…') : phase === 'count' ? tr`Starting in ${count}` : tr('Opening the microphone…')}</div>
      <span class="mm-muted" style={{ lineHeight: 1.4, fontSize: 13 }}>{tr('The preview plays without sound while you talk. Headphones help.')}</span>
      <Button variant="primary" icon="stop" onClick={() => { if (rec.current) rec.current.stop(); else onDone(null, from); }}>{phase === 'recording' ? tr('Stop') : tr('Cancel')}</Button>
    </div>
  );
}
