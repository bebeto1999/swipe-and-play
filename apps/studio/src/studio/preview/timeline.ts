/**
 * The preview editor's timeline (part 5a): pure functions that keep an edit inside the owner's limits as the creator
 * edits it, so the editor never holds an edit the contract (`@sap/shared/preview` checkPreviewEdit) would refuse.
 *
 * The limits: the whole preview at most 20 s; the game band at least 5 s AND at least half the preview; face clips
 * (16 and over) before or after the band, or in the bubble inside it; one voice-over inside the preview; one track
 * that never runs out. In the Studio the edit names its media by local ids (a take's, a face clip's, the voice-over's);
 * `uploadEdit` renames them to the upload's names.
 */
import {
  BUBBLE_CORNERS, derivedDuration, PREVIEW_CANVAS, PREVIEW_LIMITS, previewTrack,
  type BubbleCorner, type PreviewEdit, type PreviewFace, type PreviewLayout,
} from '@sap/shared/preview';

const L = PREVIEW_LIMITS;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const whole = (v: number) => Math.round(v);
export const span = (p: { inMs: number; outMs: number }): number => p.outMs - p.inMs;
const copy = (e: PreviewEdit): PreviewEdit => JSON.parse(JSON.stringify(e)) as PreviewEdit;

/** What the timeline needs to know about the media: the take's length and each clip's. */
export interface TimelineMedia {
  takeMs: number;
  /** A face clip's or the voice-over's recorded length, by its local id (0 when it is gone). */
  ms: (id: string) => number;
}

/** The band a new edit starts with: up to 10 s, from 2 s in (past the menu tap) when the take is long enough. */
export const START_BAND_MS = 10_000;
export const START_MUSIC = { id: 'upbeat', volume: 0.6 } as const;

/**
 * A first edit for a take, or null when the take is under 5 s (too short to show). `hasSong`: the game plays a song of its
 * own (Assets, Music), and a take with sound has it in it: then no second song goes over it, and it is heard at its full level.
 */
export function newEdit(take: { id: string; ms: number; sound: boolean }, hasSong = false): PreviewEdit | null {
  const own = hasSong && take.sound;
  const takeMs = Math.min(whole(take.ms), L.takeMaxMs);
  if (takeMs < L.gameMinMs) return null;
  const len = Math.min(START_BAND_MS, takeMs);
  const inMs = Math.max(0, Math.min(2_000, takeMs - len));
  return normalize({
    version: 1,
    layout: 'before-after',
    canvas: { ...PREVIEW_CANVAS },
    durationMs: len,
    game: { media: take.id, inMs, outMs: inMs + len, atMs: 0, fit: 'cover', volume: own ? 1 : take.sound ? 0.5 : 0 },
    face: [],
    bubble: null,
    voiceOver: null,
    music: own ? null : { id: START_MUSIC.id, volume: START_MUSIC.volume, offsetMs: 0 },
  });
}

export const bandMs = (e: PreviewEdit): number => span(e.game);
export const faceTotal = (e: PreviewEdit): number => e.face.reduce((n, f) => n + span(f), 0);
const facesBefore = (e: PreviewEdit) => e.face.filter((f) => f.atMs < e.game.atMs);
const facesAfter = (e: PreviewEdit) => e.face.filter((f) => f.atMs >= e.game.atMs);

/** The shortest band the edit allows: 5 s, and (before and after) as long as the face clips; (bubble) past the last face. */
export function minBand(e: PreviewEdit): number {
  if (e.layout === 'bubble') return Math.max(L.gameMinMs, ...e.face.map((f) => f.atMs + span(f)));
  return Math.max(L.gameMinMs, faceTotal(e));
}

/** The longest band the edit allows: 20 s less the face clips (before and after), never more than the take. */
export function maxBand(e: PreviewEdit, takeMs: number): number {
  return Math.min(takeMs, e.layout === 'bubble' ? L.totalMaxMs : L.totalMaxMs - faceTotal(e));
}

/** How much face time still fits (before and after): the clips never outgrow the band nor push the whole past 20 s. */
export function faceRoom(e: PreviewEdit): number {
  const band = bandMs(e);
  return Math.max(0, Math.min(band, L.totalMaxMs - band) - faceTotal(e));
}

/**
 * Puts every piece where the layout says and trims what does not fit: the pieces end to end from 0 (before and after)
 * or the faces in order inside the band (bubble); the voice-over inside the preview; the song's start so it never runs
 * out. Every operation below ends here.
 */
export function normalize(edit: PreviewEdit): PreviewEdit {
  const e = copy(edit);
  for (const f of e.face) { f.inMs = whole(f.inMs); f.outMs = whole(f.outMs); }
  e.game.inMs = whole(e.game.inMs); e.game.outMs = whole(e.game.outMs);
  if (e.layout === 'bubble') {
    e.bubble = e.bubble ?? { corner: 'top-right' };
    e.game.atMs = 0;
    const band = bandMs(e);
    const faces = [...e.face].sort((a, b) => a.atMs - b.atMs);
    let end = 0;
    const kept: PreviewFace[] = [];
    for (const f of faces) {
      const at = clamp(whole(f.atMs), end, band);
      const len = Math.min(span(f), band - at);
      if (len < L.facePieceMinMs) continue;
      kept.push({ ...f, atMs: at, outMs: f.inMs + len });
      end = at + len;
    }
    e.face = kept.slice(0, L.facePiecesMax);
  } else {
    e.bubble = null;
    // Too much face for the band: the last clips are trimmed first.
    const band = bandMs(e);
    let room = Math.min(band, L.totalMaxMs - band);
    const order = [...facesBefore(e), ...facesAfter(e)];
    const before = new Set(facesBefore(e));
    const fitted: Array<PreviewFace & { before: boolean }> = [];
    for (const f of order) {
      const len = Math.min(span(f), room);
      if (len < L.facePieceMinMs) continue;
      fitted.push({ ...f, outMs: f.inMs + len, before: before.has(f) });
      room -= len;
    }
    let at = 0;
    const laid: PreviewFace[] = [];
    for (const f of fitted.filter((x) => x.before)) { const { before: _b, ...rest } = f; laid.push({ ...rest, atMs: at }); at += span(f); }
    e.game.atMs = at;
    at += band;
    for (const f of fitted.filter((x) => !x.before)) { const { before: _b, ...rest } = f; laid.push({ ...rest, atMs: at }); at += span(f); }
    e.face = laid.slice(0, L.facePiecesMax);
  }
  e.durationMs = derivedDuration(e);
  const v = e.voiceOver;
  if (v) {
    const len = Math.min(span(v), e.durationMs, L.voiceMaxMs);
    if (len < L.facePieceMinMs) e.voiceOver = null;
    else e.voiceOver = { ...v, outMs: v.inMs + len, atMs: clamp(whole(v.atMs), 0, e.durationMs - len) };
  }
  if (e.music) {
    const track = previewTrack(e.music.id);
    if (!track) e.music = null;
    else e.music = { ...e.music, offsetMs: clamp(whole(e.music.offsetMs), 0, Math.max(0, track.durationMs - e.durationMs)) };
  }
  return e;
}

/** Moves the band along the take (its length stays). */
export function moveBand(e: PreviewEdit, inMs: number, takeMs: number): PreviewEdit {
  const len = bandMs(e);
  const start = clamp(whole(inMs), 0, Math.max(0, takeMs - len));
  return normalize({ ...e, game: { ...e.game, inMs: start, outMs: start + len } });
}

/** Stretches the band from one end; it never goes under 5 s, under the faces' share, over 20 s or past the take. */
export function resizeBand(e: PreviewEdit, edge: 'in' | 'out', ms: number, takeMs: number): PreviewEdit {
  const lo = minBand(e), hi = Math.max(lo, maxBand(e, takeMs));
  const g = { ...e.game };
  if (edge === 'in') g.inMs = clamp(whole(ms), Math.max(0, g.outMs - hi), g.outMs - lo);
  else g.outMs = clamp(whole(ms), g.inMs + lo, Math.min(takeMs, g.inMs + hi));
  return normalize({ ...e, game: g });
}

/** Points the band at another take (a new recording), keeping its length where it fits. */
export function useTake(e: PreviewEdit, take: { id: string; ms: number; sound: boolean }): PreviewEdit {
  const len = clamp(bandMs(e), Math.min(L.gameMinMs, take.ms), Math.min(take.ms, maxBand(e, take.ms)));
  const inMs = clamp(e.game.inMs, 0, Math.max(0, take.ms - len));
  return normalize({ ...e, game: { ...e.game, media: take.id, inMs, outMs: inMs + len, volume: take.sound ? (e.game.volume || 0.5) : 0 } });
}

/**
 * Adds a face clip: before or after the band, or in the bubble at `atMs`. Trimmed to the room left; null when there is
 * no room (or 4 clips are there already), so the editor can say so.
 */
export function addFace(e: PreviewEdit, clip: { id: string; ms: number }, where: 'before' | 'after' | { atMs: number }): PreviewEdit | null {
  if (e.face.length >= L.facePiecesMax) return null;
  const clipMs = Math.min(whole(clip.ms), L.faceClipMaxMs);
  if (e.layout === 'bubble') {
    const band = bandMs(e);
    const at = typeof where === 'object' ? clamp(whole(where.atMs), 0, band) : 0;
    const sorted = [...e.face].sort((a, b) => a.atMs - b.atMs);
    // The free stretch the playhead is in (or the next one after it).
    let start = 0, end = band;
    for (const f of sorted) {
      const fEnd = f.atMs + span(f);
      if (fEnd <= at) { start = Math.max(start, fEnd); continue; }
      if (f.atMs <= at) { start = fEnd; continue; }
      end = f.atMs; break;
    }
    const from = Math.max(at, start);
    const len = Math.min(clipMs, end - from);
    if (len < L.facePieceMinMs) return null;
    return normalize({ ...e, face: [...e.face, { media: clip.id, inMs: 0, outMs: len, atMs: from, volume: 1, mirror: true }] });
  }
  const len = Math.min(clipMs, faceRoom(e));
  if (len < L.facePieceMinMs) return null;
  const piece: PreviewFace = { media: clip.id, inMs: 0, outMs: len, atMs: 0, volume: 1, mirror: true };
  const before = facesBefore(e), after = facesAfter(e);
  const lay = where === 'before' ? [...before, piece] : before;
  const rest = where === 'before' ? after : [...after, piece];
  return normalize(relaid(e, lay, rest));
}

/** The edit with these faces before the band and those after, in this order. */
function relaid(e: PreviewEdit, before: PreviewFace[], after: PreviewFace[]): PreviewEdit {
  let at = 0;
  const face: PreviewFace[] = [];
  for (const f of before) { face.push({ ...f, atMs: at }); at += span(f); }
  const gameAt = at;
  at += bandMs(e);
  for (const f of after) { face.push({ ...f, atMs: at }); at += span(f); }
  return { ...e, face, game: { ...e.game, atMs: gameAt } };
}

export function removeFace(e: PreviewEdit, index: number): PreviewEdit {
  return normalize({ ...e, face: e.face.filter((_, i) => i !== index) });
}

/** Removes every piece of a deleted clip. */
export function dropMedia(e: PreviewEdit, id: string): PreviewEdit {
  return normalize({ ...e, face: e.face.filter((f) => f.media !== id), voiceOver: e.voiceOver?.media === id ? null : e.voiceOver });
}

/** Trims a face piece inside its clip; it keeps its place and never outgrows the room. */
export function trimFace(e: PreviewEdit, index: number, inMs: number, outMs: number, clipMs: number): PreviewEdit {
  const f = e.face[index];
  if (!f) return e;
  const others = e.face.filter((_, i) => i !== index);
  let room: number;
  if (e.layout === 'bubble') {
    const next = others.filter((o) => o.atMs > f.atMs).reduce((m, o) => Math.min(m, o.atMs), bandMs(e));
    room = next - f.atMs;
  } else {
    room = Math.min(bandMs(e), L.totalMaxMs - bandMs(e)) - others.reduce((n, o) => n + span(o), 0);
  }
  const start = clamp(whole(inMs), 0, Math.max(0, clipMs - L.facePieceMinMs));
  const end = clamp(whole(outMs), start + L.facePieceMinMs, Math.min(clipMs, start + L.faceClipMaxMs, start + Math.max(L.facePieceMinMs, room)));
  const face = e.face.map((x, i) => (i === index ? { ...x, inMs: start, outMs: end } : x));
  return normalize({ ...e, face });
}

/** Before and after: moves a face piece to the other side of the band. */
export function flipFace(e: PreviewEdit, index: number): PreviewEdit {
  const f = e.face[index];
  if (!f || e.layout === 'bubble') return e;
  const before = facesBefore(e).filter((x) => x !== f), after = facesAfter(e).filter((x) => x !== f);
  return normalize(f.atMs < e.game.atMs ? relaid(e, before, [...after, f]) : relaid(e, [...before, f], after));
}

/** Bubble: moves a face piece along the band; it stops at its neighbours. */
export function moveBubbleFace(e: PreviewEdit, index: number, atMs: number): PreviewEdit {
  const f = e.face[index];
  if (!f || e.layout !== 'bubble') return e;
  const len = span(f);
  const prev = e.face.filter((o, i) => i !== index && o.atMs < f.atMs).reduce((m, o) => Math.max(m, o.atMs + span(o)), 0);
  const next = e.face.filter((o, i) => i !== index && o.atMs > f.atMs).reduce((m, o) => Math.min(m, o.atMs), bandMs(e));
  const at = clamp(whole(atMs), prev, Math.max(prev, next - len));
  return normalize({ ...e, face: e.face.map((x, i) => (i === index ? { ...x, atMs: at } : x)) });
}

/** Switches the layout, keeping the face clips: into the band one after another (bubble), or the first before and the rest after. */
export function setLayout(e: PreviewEdit, layout: PreviewLayout): PreviewEdit {
  if (layout === e.layout) return e;
  const faces = [...e.face].sort((a, b) => a.atMs - b.atMs);
  if (layout === 'bubble') {
    let at = 0;
    const face = faces.map((f) => { const placed = { ...f, atMs: at }; at += span(f); return placed; });
    return normalize({ ...e, layout, face, bubble: e.bubble ?? { corner: 'top-right' }, game: { ...e.game, atMs: 0 } });
  }
  return normalize(relaid({ ...e, layout, bubble: null }, faces.slice(0, 1), faces.slice(1)));
}

export function setCorner(e: PreviewEdit, corner: BubbleCorner): PreviewEdit {
  return e.layout === 'bubble' && BUBBLE_CORNERS.includes(corner) ? { ...e, bubble: { corner } } : e;
}

/** The corner nearest a point of the stage (0..1 across, 0..1 down). */
export function nearestCorner(x: number, y: number): BubbleCorner {
  return `${y < 0.5 ? 'top' : 'bottom'}-${x < 0.5 ? 'left' : 'right'}` as BubbleCorner;
}

export function setMusic(e: PreviewEdit, id: string | null): PreviewEdit {
  if (!id) return { ...e, music: null };
  if (!previewTrack(id)) return e;
  return normalize({ ...e, music: { id, volume: e.music?.volume ?? START_MUSIC.volume, offsetMs: 0 } });
}

export function setMusicOffset(e: PreviewEdit, offsetMs: number): PreviewEdit {
  return e.music ? normalize({ ...e, music: { ...e.music, offsetMs } }) : e;
}

/** How far into the song the preview may start (0 when it has no song). */
export function maxMusicOffset(e: PreviewEdit): number {
  const t = e.music ? previewTrack(e.music.id) : undefined;
  return t ? Math.max(0, t.durationMs - e.durationMs) : 0;
}

/** A level, 0 to 1, for the music, the game's sound, the voice-over or every face clip. */
export function setLevel(e: PreviewEdit, what: 'music' | 'game' | 'voice' | 'face', volume: number): PreviewEdit {
  const v = Math.round(clamp(volume, 0, 1) * 100) / 100;
  if (what === 'music') return e.music ? { ...e, music: { ...e.music, volume: v } } : e;
  if (what === 'game') return { ...e, game: { ...e.game, volume: v } };
  if (what === 'voice') return e.voiceOver ? { ...e, voiceOver: { ...e.voiceOver, volume: v } } : e;
  return { ...e, face: e.face.map((f) => ({ ...f, volume: v })) };
}

/** The voice-over from `atMs` (where the playhead was when it was recorded), trimmed to the preview. */
export function setVoiceOver(e: PreviewEdit, voice: { id: string; ms: number } | null, atMs = 0): PreviewEdit {
  if (!voice) return { ...e, voiceOver: null };
  const at = clamp(whole(atMs), 0, Math.max(0, e.durationMs - L.facePieceMinMs));
  const len = Math.min(whole(voice.ms), e.durationMs - at, L.voiceMaxMs);
  if (len < L.facePieceMinMs) return { ...e, voiceOver: null };
  return normalize({ ...e, voiceOver: { media: voice.id, inMs: 0, outMs: len, atMs: at, volume: e.voiceOver?.volume ?? 1 } });
}

/** Under 16 (or a band not known): no face, no voice, the plain layout. The editor never offers them; this is the guard. */
export function withoutFaceAndVoice(e: PreviewEdit): PreviewEdit {
  return normalize({ ...e, layout: 'before-after', bubble: null, face: [], voiceOver: null });
}

/**
 * The edit as it is sent: media renamed to the upload's names (`game`, `face-0`.., `voice`), each local id to one name.
 * `names` maps a local id to its upload name.
 */
export function uploadEdit(e: PreviewEdit): { edit: PreviewEdit; names: Map<string, string> } {
  const names = new Map<string, string>([[e.game.media, 'game']]);
  for (const f of e.face) if (!names.has(f.media)) names.set(f.media, `face-${[...names.values()].filter((n) => n.startsWith('face-')).length}`);
  if (e.voiceOver) names.set(e.voiceOver.media, 'voice');
  const name = (id: string) => names.get(id) ?? id;
  return {
    edit: {
      ...copy(e),
      game: { ...e.game, media: name(e.game.media) },
      face: e.face.map((f) => ({ ...f, media: name(f.media) })),
      voiceOver: e.voiceOver ? { ...e.voiceOver, media: name(e.voiceOver.media) } : null,
    },
    names,
  };
}

/** Which piece shows at `t` (ms into the preview): the face full screen, or the game with the face in the bubble or not. */
export function pieceAt(e: PreviewEdit, t: number): { screen: 'game' | 'face'; face: PreviewFace | null } {
  const face = e.face.find((f) => t >= f.atMs && t < f.atMs + span(f)) ?? null;
  if (e.layout === 'bubble') return { screen: 'game', face };
  return face ? { screen: 'face', face } : { screen: 'game', face: null };
}

/** m:ss.s for the editor's labels. */
export function clock(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}
