/**
 * Screenshots of an AI-made game, so the AI can SEE what it built (src/ai/game-maker.ts sends them to
 * the review step). Each scene runs in the real runtime at phone size (390×844) in a hidden box, in real
 * time so pictures and models finish loading; at the chosen moments the 3D frame is drawn and the HUD
 * (texts, buttons, bars, pictures: DOM on top of the canvas) is painted over it, as a player would see it.
 * Post effects (bloom) are not in the pictures. It also measures the HUD: elements off the screen or on
 * top of each other become findings.
 */
import type { Project, Scene } from '../core/schema';
import { playSceneOf, resultsSceneOf, scoreVariable } from './play-check';
import { waitReal } from './yield';

const W = 390, H = 844;
/** What the feed keeps for itself at the top: a game's texts begin under it there and in the studio's play test, so here too. */
const STRIP = 64;

export interface Shot { label: string; scene: string; dataUrl: string }
export interface ShotReport { shots: Shot[]; findings: string[] }

type Gm = import('../runtime/game').Game;
type Emit = { emit(type: string, e: unknown): void };

const wait = waitReal;

/** A CSS colour the 2D canvas understands (color(srgb r g b / a) is turned into rgba). */
function canvasColor(c: string): string {
  const m = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\)$/.exec(c.trim());
  if (!m) return c.trim();
  const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  return `rgba(${Math.round(+m[1] * 255)}, ${Math.round(+m[2] * 255)}, ${Math.round(+m[3] * 255)}, ${a})`;
}

/** Splits a CSS function's arguments at top-level commas. */
function splitArgs(s: string): string[] {
  const out: string[] = []; let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++; else if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const COLOR_RE = /(rgba?\([^)]*\)|color\([^)]*\)|hsla?\([^)]*\)|#[0-9a-fA-F]{3,8}|transparent)/;
const clear = (c: string) => !c || c === 'transparent' || /^rgba\(.*,\s*0\)$/.test(c) || /\/\s*0\)$/.test(c);

/** The gradients of a background-image, as canvas fills over the box. */
function gradientFills(ctx: CanvasRenderingContext2D, image: string, r: { x: number; y: number; w: number; h: number }): Array<CanvasGradient | string> {
  const fills: Array<CanvasGradient | string> = [];
  const re = /(repeating-)?(linear|radial)-gradient\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(image))) {
    let depth = 1, i = re.lastIndex;
    for (; i < image.length && depth; i++) { if (image[i] === '(') depth++; else if (image[i] === ')') depth--; }
    const args = splitArgs(image.slice(re.lastIndex, i - 1));
    re.lastIndex = i;
    let dir = 180; // CSS default: to bottom
    if (args.length && /^(to\s|-?[\d.]+(deg|turn|rad|grad)\b|circle|ellipse|closest|farthest|at\s)/.test(args[0])) {
      const a = args.shift()!;
      const deg = /(-?[\d.]+)deg/.exec(a);
      if (deg) dir = parseFloat(deg[1]);
      else if (/to right/.test(a)) dir = 90; else if (/to left/.test(a)) dir = 270; else if (/to top/.test(a)) dir = 0;
    }
    const stops = args.map((a, k) => {
      const c = COLOR_RE.exec(a)?.[1] ?? '';
      const pct = /([\d.]+)%\s*$/.exec(a.replace(COLOR_RE, ''));
      return { c: canvasColor(c), at: pct ? parseFloat(pct[1]) / 100 : args.length > 1 ? k / (args.length - 1) : 0 };
    }).filter((x) => x.c);
    if (!stops.length) continue;
    if (m[2] === 'radial') { fills.push(stops[0].c); continue; }
    const rad = ((dir - 90) * Math.PI) / 180, cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    const half = (Math.abs(r.w * Math.cos(rad)) + Math.abs(r.h * Math.sin(rad))) / 2;
    const g = ctx.createLinearGradient(cx - Math.cos(rad) * half, cy - Math.sin(rad) * half, cx + Math.cos(rad) * half, cy + Math.sin(rad) * half);
    let last = 0;
    for (const st of stops) { last = Math.max(last, Math.min(1, st.at)); try { g.addColorStop(last, st.c); } catch { /* a colour the canvas does not know */ } }
    fills.push(g);
  }
  return fills;
}

/** Paints the frame plus the HUD into a JPEG data URL. */
function compose(game: Gm, host: HTMLElement): string {
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d')!;
  try { game.app.render(); } catch { /* a failed render still shows the HUD */ }
  try { ctx.drawImage(game.canvas, 0, 0, W, H); } catch { ctx.fillStyle = '#14161B'; ctx.fillRect(0, 0, W, H); }
  paintHud(ctx, host);
  return out.toDataURL('image/jpeg', 0.72);
}

/**
 * Paints the HUD (DOM over the canvas: menu dims, texts, buttons, bars, pictures) onto a 2D context, in the host's CSS
 * pixels (scale the context first for another size). `image` decides which pictures are drawn: the play recorder
 * (record-play.ts) draws only its own document's pictures, so its canvas stays origin-clean.
 */
export function paintHud(ctx: CanvasRenderingContext2D, host: HTMLElement, opts: { image?: (img: HTMLImageElement) => boolean } = {}): void {
  const base = host.getBoundingClientRect();
  const rel = (r: DOMRect) => ({ x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height });
  const shown = (el: Element) => {
    for (let e: Element | null = el; e && e !== host; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
    }
    return true;
  };
  const round = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  };
  const paintText = (el: HTMLElement, r: { x: number; y: number; w: number; h: number }, centre: boolean) => {
    const cs = getComputedStyle(el);
    const size = parseFloat(cs.fontSize) || 16;
    ctx.font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = centre || cs.textAlign === 'center' ? 'center' : cs.textAlign === 'right' ? 'right' : 'left';
    const text = (el.innerText || el.textContent || '').trim();
    if (!text) return;
    // Wrap to the element's own width, as the browser did.
    const lines: string[] = [];
    for (const para of text.split('\n')) {
      let line = '';
      for (const word of para.split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (ctx.measureText(next).width > r.w + 2 && line) { lines.push(line); line = word; } else line = next;
      }
      lines.push(line);
    }
    const lh = parseFloat(cs.lineHeight) || size * 1.2;
    const x = ctx.textAlign === 'center' ? r.x + r.w / 2 : ctx.textAlign === 'right' ? r.x + r.w : r.x;
    let y = r.y + r.h / 2 - ((lines.length - 1) * lh) / 2;
    for (const l of lines) {
      ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, size / 7); ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.strokeText(l, x, y);
      ctx.fillStyle = cs.color; ctx.fillText(l, x, y);
      y += lh;
    }
  };
  /** Paints an element's box as CSS draws it: a hard drop shadow (the 3D "lip"), colour, gradients, border. Returns whether anything showed. */
  const paintBox = (el: HTMLElement, r: { x: number; y: number; w: number; h: number }): boolean => {
    const cs = getComputedStyle(el);
    const rad = Math.min(r.h / 2, r.w / 2, parseFloat(cs.borderTopLeftRadius) || 0);
    let painted = false;
    const bg = cs.backgroundColor, img = cs.backgroundImage && cs.backgroundImage !== 'none' ? cs.backgroundImage : '';
    if (!clear(bg) || img) {
      for (const sh of splitArgs(cs.boxShadow === 'none' ? '' : cs.boxShadow)) {
        if (/inset/.test(sh)) continue;
        const c = COLOR_RE.exec(sh)?.[1];
        const n = sh.replace(COLOR_RE, '').trim().split(/\s+/).map(parseFloat);
        if (!c || n.length < 2 || (n[2] ?? 0) > 3 || (n[0] === 0 && n[1] === 0)) continue;
        ctx.fillStyle = canvasColor(c); round(r.x + n[0], r.y + n[1], r.w, r.h, rad); ctx.fill();
      }
    }
    if (!clear(bg)) { ctx.fillStyle = canvasColor(bg); round(r.x, r.y, r.w, r.h, rad); ctx.fill(); painted = true; }
    if (img) for (const f of gradientFills(ctx, img, r).reverse()) { ctx.fillStyle = f; round(r.x, r.y, r.w, r.h, rad); ctx.fill(); painted = true; }
    const bw = parseFloat(cs.borderTopWidth) || 0;
    if (bw > 0 && cs.borderTopStyle !== 'none' && !clear(cs.borderTopColor)) {
      ctx.lineWidth = bw; ctx.strokeStyle = canvasColor(cs.borderTopColor);
      round(r.x + bw / 2, r.y + bw / 2, r.w - bw, r.h - bw, Math.max(0, rad - bw / 2)); ctx.stroke(); painted = true;
    }
    return painted;
  };
  // Menu dims first, then everything on top in document order.
  for (const bg of host.querySelectorAll<HTMLElement>('.mm-ov-bg')) {
    if (!shown(bg)) continue;
    const r = rel(bg.getBoundingClientRect());
    ctx.fillStyle = getComputedStyle(bg).backgroundColor || 'rgba(0,0,0,0.4)';
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
  for (const el of host.querySelectorAll<HTMLElement>('.mm-ov .mm-text, .mm-ov .mm-btn, .mm-ov .mm-bar, .mm-ov img')) {
    if (!shown(el)) continue;
    const r = rel(el.getBoundingClientRect());
    if (r.w < 1 || r.h < 1) continue;
    const cs = getComputedStyle(el);
    if (el.classList.contains('mm-btn')) {
      if (!paintBox(el, r)) { ctx.fillStyle = 'rgba(0,0,0,0.35)'; round(r.x, r.y, r.w, r.h, Math.min(r.h / 2, 12)); ctx.fill(); }
      paintText(el, r, true);
    } else if (el.classList.contains('mm-bar')) {
      if (!paintBox(el, r)) { ctx.fillStyle = 'rgba(255,255,255,0.25)'; round(r.x, r.y, r.w, r.h, r.h / 2); ctx.fill(); }
      const fill = el.firstElementChild as HTMLElement | null;
      if (fill) { const fr = rel(fill.getBoundingClientRect()); if (fr.w > 0.5 && !paintBox(fill, fr)) { ctx.fillStyle = '#FFD34D'; round(fr.x, fr.y, fr.w, fr.h, fr.h / 2); ctx.fill(); } }
    } else if (el instanceof HTMLImageElement) {
      if (el.complete && el.naturalWidth && (opts.image?.(el) ?? true)) try { ctx.drawImage(el, r.x, r.y, r.w, r.h); } catch { /* tainted */ }
    } else { paintBox(el, r); paintText(el, r, false); }
  }
}

/** HUD elements off the screen or covering each other. */
function layoutFindings(host: HTMLElement, scene: string): string[] {
  const base = host.getBoundingClientRect();
  const els = [...host.querySelectorAll<HTMLElement>('.mm-ov .mm-text, .mm-ov .mm-btn, .mm-ov .mm-bar')].filter((el) => {
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getBoundingClientRect().width > 0 && (el.textContent?.trim() || !el.classList.contains('mm-text'));
  });
  const boxes = els.map((el) => {
    const r = el.getBoundingClientRect();
    // Text boxes can be wider than their words: measure the words.
    const range = document.createRange(); range.selectNodeContents(el);
    const t = el.classList.contains('mm-text') ? range.getBoundingClientRect() : r;
    return { el, name: (el.textContent ?? '').trim().slice(0, 30) || (el.classList.contains('mm-bar') ? 'a bar' : 'a button'), x: t.left - base.left, y: t.top - base.top, w: t.width, h: t.height };
  });
  const out: string[] = [];
  for (const b of boxes) {
    if (b.x < -2 || b.y < -2 || b.x + b.w > W + 2 || b.y + b.h > H + 2) out.push(`HUD: "${b.name}" in ${scene} runs off the phone screen (x ${Math.round(b.x)}..${Math.round(b.x + b.w)} of 0..${W}).`);
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
    const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ix <= 0 || iy <= 0) continue;
    if (ix * iy > 0.2 * Math.min(a.w * a.h, b.w * b.h)) out.push(`HUD: "${a.name}" and "${b.name}" in ${scene} sit on top of each other.`);
  }
  return out;
}

/** Plays a scene for real and takes pictures at the given seconds. */
async function shootScene(project: Project, scene: Scene, moments: Array<{ at: number; label: string }>, opts: { bot?: boolean; vars?: Record<string, number | string | boolean>; blobs?: Record<string, string> } = {}): Promise<ShotReport> {
  const { Game } = await import('../runtime/game');
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${W}px;height:${H}px;pointer-events:none`;
  document.body.appendChild(host);
  const game: Gm = new Game(host, project, { headless: true, sceneId: scene.id, blobs: opts.blobs, insetTop: STRIP });
  const shots: Shot[] = [];
  const findings = new Set<string>();
  const key = `mminer:save:${project.id}`;
  let saved: string | null = null;
  try { saved = localStorage.getItem(key); } catch { /* no storage */ }
  try {
    await game.start();
    if (opts.vars) for (const [k, v] of Object.entries(opts.vars)) game.vars.set(k, v);
    const inp = game.input as unknown as Emit;
    const dt = 1 / 60;
    let t = 0, next = 0, gestureAt = 0.8;
    const began = performance.now();
    const last = moments[moments.length - 1]?.at ?? 1;
    // Pictures and models load in real time: give them a moment before the first picture.
    await wait(700);
    while (next < moments.length && performance.now() - began < Math.max((last + 20) * 1000, 60000) && !game.destroyed) {
      if (opts.bot && t >= gestureAt && game.sceneId === scene.id) {
        const x = 50 + Math.random() * (W - 100), y = H * (0.3 + Math.random() * 0.5);
        if (Math.random() < 0.5) {
          inp.emit('down', { x, y, pointers: 1, id: 1 }); inp.emit('up', { x, y, pointers: 0, id: 1 }); inp.emit('tap', { x, y });
        } else {
          const dir = [[1, 0], [-1, 0], [0, -1], [0, 1]][Math.floor(Math.random() * 4)];
          inp.emit('down', { x, y, pointers: 1, id: 1 });
          inp.emit('drag', { x: x + dir[0] * 120, y: y + dir[1] * 120, dx: dir[0] * 120, dy: dir[1] * 120, totalX: dir[0] * 120, totalY: dir[1] * 120, pointers: 1 });
          inp.emit('up', { x: x + dir[0] * 120, y: y + dir[1] * 120, pointers: 0, id: 1 });
          inp.emit('swipe', { x, y, dx: dir[0] * 120, dy: dir[1] * 120, dirX: dir[0], dirY: dir[1], speed: 1000, distance: 120, ms: 120 });
        }
        gestureAt = t + 0.6 + Math.random() * 0.6;
      }
      // Two steps per wait keeps game time near real time even when timers are coarse.
      game.tick(dt); game.tick(dt); t += 2 * dt;
      if (t >= moments[next].at) {
        const name = game.scene?.name ?? scene.name;
        shots.push({ label: moments[next].label + (name !== scene.name ? ` (now in ${name})` : ''), scene: name, dataUrl: compose(game, host) });
        for (const f of layoutFindings(host, name)) findings.add(f);
        next++;
      }
      await wait(30);
    }
  } finally {
    try { game.destroy(); } catch { /* ignore */ }
    host.remove();
    try { if (saved === null) localStorage.removeItem(key); else localStorage.setItem(key, saved); } catch { /* no storage */ }
  }
  return { shots, findings: [...findings] };
}

/**
 * The pictures the review step looks at: the start screen, the play scene just after it opens and after
 * some play, and the results screen with a typical score.
 */
/** `blobs`: asset id to data URL, for art the frame cannot fetch itself. */
export async function captureGame(project: Project, blobs?: Record<string, string>): Promise<ShotReport> {
  const shots: Shot[] = [];
  const findings: string[] = [];
  const add = (r: ShotReport) => { shots.push(...r.shots); findings.push(...r.findings); };
  const start = project.scenes.find((s) => s.id === project.start) ?? project.scenes[0];
  const play = playSceneOf(project);
  const safe = async (f: () => Promise<ShotReport>) => { try { add(await f()); } catch (e) { findings.push(`Screenshots: a scene could not be shown (${(e as Error).message}).`); } };
  if (start && start !== play) await safe(() => shootScene(project, start, [{ at: 1.2, label: `Start screen "${start.name}"` }], { blobs }));
  if (play) await safe(() => shootScene(project, play, [{ at: 1.0, label: `Play scene "${play.name}" just after it opens` }, { at: 6, label: `Play scene "${play.name}" after 6 s of random taps and swipes` }], { bot: true, blobs }));
  const results = play ? resultsSceneOf(project, play) : undefined;
  if (results) {
    const score = scoreVariable(project);
    await safe(() => shootScene(project, results, [{ at: 1.2, label: `Results screen "${results.name}" with a typical score` }], { vars: score ? { [score]: 120 } : {}, blobs }));
  }
  return { shots, findings: [...new Set(findings)] };
}
