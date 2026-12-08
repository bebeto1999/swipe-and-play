/**
 * Dev page: draws a stick figure from samplePose for every clip in the animation library.
 * Open http://localhost:5273/scripts/anim-preview.html while `npm run dev` runs.
 * URL params: ?cat=Dance&id=dance-robot&mode=sheet&page=0&rows=10
 */
import { samplePose, type AnimClip, type Pose } from '../src/runtime/anim/clip';
import { ANIM_LIBRARY, ANIM_CATEGORIES } from '../src/runtime/anim/library';

type V = [number, number, number];
type M = number[]; // 3x3 row-major

const D = Math.PI / 180;
const mul = (a: M, b: M): M => {
  const o = new Array(9).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) o[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c];
  return o;
};
const app = (m: M, v: V): V => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
// Rotations matching the clip conventions (x = character's left, y = up, z = forward).
const Rx = (d: number): M => { const c = Math.cos(d * D), s = Math.sin(d * D); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const Ry = (d: number): M => { const c = Math.cos(d * D), s = Math.sin(d * D); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const Rz = (d: number): M => { const c = Math.cos(d * D), s = Math.sin(d * D); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const chain = (...ms: M[]) => ms.reduce(mul);

interface Skel { segs: Array<[V, V, string, number]>; head: V; nose: V; j: Record<string, V> }

function skeleton(p: Pose, withProp: boolean): Skel {
  const g = (k: keyof Pose) => p[k] ?? 0;
  const Rh = chain(Ry(g('hipsTurn')), Rx(g('hipsPitch')), Rz(-g('hipsRoll')));
  const H: V = [g('hipsX'), 0.95 + g('hipsY'), 0];
  const W = add(H, app(Rh, [0, 0.1, 0]));
  const Rc = chain(Rh, Ry(g('torsoTurn')), Rx(g('torsoPitch')), Rz(-g('torsoRoll')));
  const N = add(W, app(Rc, [0, 0.45, 0]));
  const Rn = chain(Rc, Ry(g('headTurn')), Rx(g('headPitch')), Rz(-g('headRoll')));
  const head = add(N, app(Rn, [0, 0.12, 0]));
  const nose = add(head, app(Rn, [0, 0, 0.12]));
  const segs: Skel['segs'] = [[H, W, '#E6E8EE', 3], [W, N, '#E6E8EE', 4]];
  const j: Record<string, V> = { hips: H, neck: N, head, mouth: add(head, app(Rn, [0, -0.05, 0.09])), chest: add(W, app(Rc, [0, 0.3, 0.1])) };
  const L = '#F2B33D', R = '#4DA3FF';
  for (const side of [1, -1]) {
    const col = side > 0 ? L : R;
    const sfx = side > 0 ? 'L' : 'R';
    const jn = (n: string, p: V) => { j[n + sfx] = p; };
    const v = (n: string) => g((n + sfx) as keyof Pose);
    // arm
    const S = add(W, app(Rc, [0.18 * side, 0.42, 0]));
    const base = chain(Rc, Rx(v('arm')), Rz(v('armOut') * side));
    const E = add(S, app(base, [0, -1, 0]), 0.3);
    const fore = chain(base, Ry(v('armTwist') * side), Rx(-v('elbow')));
    const Hd = add(E, app(fore, [0, -1, 0]), 0.28);
    segs.push([N, S, col, 3], [S, E, col, 4], [E, Hd, col, 4]);
    jn('shoulder', S); jn('elbow', E); jn('hand', Hd);
    if (withProp && side < 0) {
      const pr = chain(base, Ry(v('armTwist') * side), Rx(-v('elbow') - 90 - g('prop')));
      segs.push([Hd, add(Hd, app(pr, [0, -1, 0]), 0.6), '#9BE38A', 3]);
    }
    // leg
    const Hp = add(H, app(Rh, [0.09 * side, 0, 0]));
    const lb = chain(Rh, Rx(v('leg')), Rz(v('legOut') * side));
    const Kn = add(Hp, app(lb, [0, -1, 0]), 0.45);
    const sh = chain(lb, Rx(v('knee')));
    const A = add(Kn, app(sh, [0, -1, 0]), 0.45);
    const T = add(A, app(chain(sh, Rx(-v('foot'))), [0, 0, 1]), 0.16);
    segs.push([H, Hp, col, 3], [Hp, Kn, col, 5], [Kn, A, col, 5], [A, T, col, 4]);
    jn('knee', Kn); jn('ankle', A); jn('toe', T);
  }
  return { segs, head, nose, j };
}

// Console helpers for checking poses numerically: __anim.joints('salute', 0.5).handR
(window as unknown as Record<string, unknown>).__anim = {
  lib: ANIM_LIBRARY,
  joints(id: string, u: number) {
    const c = ANIM_LIBRARY.find((a) => a.id === id)!;
    const s = skeleton(samplePose(c, u * c.duration), false).j;
    return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.map((x) => Math.round(x * 100) / 100)]));
  },
  jointsOf(p: Pose) { return skeleton(p, false).j; },
  sample: samplePose,
};

function drawFigure(ctx: CanvasRenderingContext2D, p: Pose, withProp: boolean, view: 'front' | 'side', cx: number, gy: number, scale: number) {
  const sk = skeleton(p, withProp);
  const pr = (v: V): [number, number] => [cx + (view === 'front' ? v[0] : v[2]) * scale, gy - v[1] * scale];
  ctx.strokeStyle = '#3A404C'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(cx - 1.0 * scale, gy); ctx.lineTo(cx + 1.0 * scale, gy); ctx.stroke();
  // In side view draw the far (left) side first.
  const segs = view === 'side' ? [...sk.segs].sort((a, b) => (a[2] === '#F2B33D' ? -1 : 0) - (b[2] === '#F2B33D' ? -1 : 0)) : sk.segs;
  ctx.lineCap = 'round';
  for (const [a, b, col, w] of segs) {
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, w * scale / 160);
    const [x1, y1] = pr(a), [x2, y2] = pr(b);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  const [hx, hy] = pr(sk.head), [nx, ny] = pr(sk.nose);
  ctx.fillStyle = '#E6E8EE';
  ctx.beginPath(); ctx.arc(hx, hy, 0.1 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#FF5D73'; ctx.lineWidth = Math.max(1, 3 * scale / 160);
  ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(nx, ny); ctx.stroke();
}

// ---- UI ----
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const catSel = $<HTMLSelectElement>('cat');
const q = $<HTMLInputElement>('q');
const list = $('list');
const cv = $<HTMLCanvasElement>('cv');
const ctx = cv.getContext('2d')!;
const scrub = $<HTMLInputElement>('scrub');
const info = $('info');
const sheet = $('sheet');
let mode: 'player' | 'sheet' = params.get('mode') === 'sheet' ? 'sheet' : 'player';
let playing = true;
let t0 = performance.now();
let clipT = 0;

catSel.innerHTML = `<option value="">All (${ANIM_LIBRARY.length})</option>` +
  Object.entries(ANIM_CATEGORIES).map(([c, ids]) => `<option value="${c}">${c} (${ids.length})</option>`).join('');
catSel.value = params.get('cat') ?? '';
q.value = params.get('q') ?? '';

let filtered: AnimClip[] = [];
let sel = 0;

function refilter() {
  const c = catSel.value, s = q.value.trim().toLowerCase();
  filtered = ANIM_LIBRARY.filter((a) => (!c || a.category === c) &&
    (!s || a.id.includes(s) || a.name.toLowerCase().includes(s) || a.tags.some((t) => t.includes(s))));
  const want = params.get('id');
  const i = want ? filtered.findIndex((a) => a.id === want) : -1;
  sel = i >= 0 ? i : Math.min(sel, Math.max(0, filtered.length - 1));
  list.innerHTML = filtered.map((a, i) => `<div data-i="${i}" class="${i === sel ? 'sel' : ''}">${a.name} <small>${a.id}</small></div>`).join('');
  render();
}

function choose(i: number) {
  if (!filtered.length) return;
  sel = (i + filtered.length) % filtered.length;
  params.delete('id');
  for (const el of list.children) el.classList.toggle('sel', Number((el as HTMLElement).dataset.i) === sel);
  (list.children[sel] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' });
  t0 = performance.now(); clipT = 0;
  render();
}

function render() {
  $('player').style.display = mode === 'player' ? '' : 'none';
  list.style.display = mode === 'player' ? '' : 'none';
  sheet.style.display = mode === 'sheet' ? '' : 'none';
  $('mode').textContent = mode === 'sheet' ? 'Player' : 'Sheet';
  if (mode === 'sheet') drawSheet();
  const a = filtered[sel];
  if (a) info.innerHTML = `<b>${a.name}</b> · ${a.category} · ${a.id}<br>${a.about}<br>` +
    `${a.duration}s · ${a.loop ? 'loop' : 'one-shot'}${a.speed ? ` · ${a.speed} m/s` : ''}${a.prop ? ` · prop: ${a.prop}` : ''} · ${a.keys.length} keys${a.waves ? ` · ${a.waves.length} waves` : ''}<br>tags: ${a.tags.join(', ')}`;
}

function drawSheet() {
  const rows = Number(params.get('rows') ?? 10);
  const page = Number(params.get('page') ?? 0);
  const part = filtered.slice(page * rows, page * rows + rows);
  sheet.innerHTML = '';
  const frames = Number(params.get('frames') ?? 8);
  const views = (params.get('view') ?? 'side,front').split(',') as Array<'side' | 'front'>;
  const fw = Number(params.get('fw') ?? 76), sc = fw * 0.55, h = sc * 2.6;
  for (const a of part) {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<div class="lab"><b>${a.name}</b>${a.id}<br>${a.duration}s ${a.loop ? 'loop' : 'once'}</div>`;
    const c = document.createElement('canvas');
    const gap = 14;
    c.width = (fw * frames + gap) * views.length; c.height = h;
    const x = c.getContext('2d')!;
    for (let i = 0; i < frames; i++) {
      const u = a.loop ? i / frames : i / (frames - 1);
      const p = samplePose(a, u * a.duration);
      views.forEach((v, j) => drawFigure(x, p, !!a.prop && a.prop !== 'none', v, (fw * frames + gap) * j + fw * i + fw / 2, h - 10, sc));
    }
    row.appendChild(c);
    sheet.appendChild(row);
  }
}

function frame(now: number) {
  requestAnimationFrame(frame);
  if (mode !== 'player') return;
  const a = filtered[sel];
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (!a) return;
  const spd = Number(($<HTMLSelectElement>('spd')).value);
  if (playing) {
    clipT += ((now - t0) / 1000) * spd;
    if (!a.loop && clipT > a.duration + 0.6) clipT = 0;
    scrub.value = String(Math.round(((clipT % a.duration) / a.duration) * 1000));
  }
  t0 = now;
  const tt = a.loop ? clipT : Math.min(clipT, a.duration);
  const p = samplePose(a, tt);
  const prop = !!a.prop && a.prop !== 'none';
  drawFigure(ctx, p, prop, 'front', 190, 360, 150);
  drawFigure(ctx, p, prop, 'side', 570, 360, 150);
  ctx.fillStyle = '#7C8392'; ctx.font = '12px Inter, sans-serif';
  ctx.fillText('front', 20, 24); ctx.fillText('side', 400, 24);
  ctx.fillText(`t = ${(tt % a.duration).toFixed(2)}s`, 20, 404);
}

list.addEventListener('click', (e) => {
  const d = (e.target as HTMLElement).closest('div[data-i]') as HTMLElement | null;
  if (d) choose(Number(d.dataset.i));
});
catSel.addEventListener('change', () => { sel = 0; params.delete('id'); refilter(); });
q.addEventListener('input', () => { sel = 0; params.delete('id'); refilter(); });
$('prev').onclick = () => choose(sel - 1);
$('next').onclick = () => choose(sel + 1);
$('play').onclick = () => { playing = !playing; $('play').textContent = playing ? 'Pause' : 'Play'; };
$('mode').onclick = () => { mode = mode === 'sheet' ? 'player' : 'sheet'; render(); };
scrub.addEventListener('input', () => {
  const a = filtered[sel]; if (!a) return;
  playing = false; $('play').textContent = 'Play';
  clipT = (Number(scrub.value) / 1000) * a.duration;
});
addEventListener('keydown', (e) => {
  if (e.target === q) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowRight') choose(sel + 1);
  if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') choose(sel - 1);
  if (e.key === ' ') { e.preventDefault(); $('play').click(); }
});

refilter();
requestAnimationFrame(frame);
