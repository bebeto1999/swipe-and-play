/**
 * On-screen touch controls for action games: virtual joysticks, look pads (drag to turn a camera)
 * and round touch buttons, all multi-touch. A script asks for a control by name the first time it
 * needs it (game.joystick("move", { side: "left" })) and reads its live state every frame after
 * that; the control stays until the scene changes. Each finger that lands belongs to the first
 * control that wants it (buttons before sticks and pads, then in the order they were made) until it
 * lifts, so a left thumb can steer while the right one aims or fires.
 *
 * The logic is plain (no DOM, testable headless); when the game gives it a layer it also draws the
 * controls there: a ring and a knob for a stick (a floating stick waits, faint, at its home spot and
 * jumps to where the thumb lands), a lit circle with a label for a button. Pads draw nothing.
 */

/** A zone of the screen as fractions of its width and height: [left, top, right, bottom]. */
export type Zone = [number, number, number, number];
export type ZoneName = 'left' | 'right' | 'full' | 'bottom' | 'top' | 'leftBottom' | 'rightBottom';

/** Named zones. They leave the top 14 % (the HUD row) alone. */
export const ZONES: Record<ZoneName, Zone> = {
  left: [0, 0.14, 0.5, 1],
  right: [0.5, 0.14, 1, 1],
  full: [0, 0.14, 1, 1],
  bottom: [0, 0.45, 1, 1],
  top: [0, 0.14, 1, 0.55],
  leftBottom: [0, 0.45, 0.5, 1],
  rightBottom: [0.5, 0.45, 1, 1],
};

export interface StickOptions {
  /** Where a thumb may land: a named zone or [left, top, right, bottom] fractions (default "left"). */
  side?: ZoneName | Zone;
  /** Home spot (fractions of the screen) where the stick waits; default near the bottom of its zone. */
  x?: number; y?: number;
  /** Ring radius in CSS pixels (default 58). */
  radius?: number;
  /** true (default): the stick jumps to where the thumb lands; false: it stays at its home spot. */
  float?: boolean;
  /** Drawn colour (default white). */
  color?: string;
  /** false: works but is not drawn. "held": only drawn while a thumb is on it. Default true. */
  show?: boolean | 'held';
  /** Small dead zone in the middle, 0..0.5 (default 0.12). */
  deadZone?: number;
}

export interface PadOptions {
  side?: ZoneName | Zone;
  /** Multiplies the drag (default 1). */
  sensitivity?: number;
}

export interface ButtonOptions {
  /** Centre as fractions of the screen (default 0.84, 0.78). */
  x?: number; y?: number;
  /** Radius in CSS pixels (default 40). */
  radius?: number;
  label?: string;
  color?: string;
  show?: boolean;
}

/** A joystick read: x right, y up, both -1..1; power 0..1; angle in degrees (0 = right, 90 = up). */
export interface StickState { x: number; y: number; power: number; angle: number; held: boolean; tapped: boolean }
/** A look pad read: the finger's drag since the last frame in pixels (dx right, dy down). */
export interface PadState { dx: number; dy: number; held: boolean; tapped: boolean }
/** A button read: held while a finger is on it; pressed / released only in the frame it happened. */
export interface ButtonState { held: boolean; pressed: boolean; released: boolean }

interface Finger { id: number; x: number; y: number; sx: number; sy: number; t: number; moved: boolean }

interface StickCtl { kind: 'stick'; name: string; o: Required<Omit<StickOptions, 'x' | 'y'>> & { x: number; y: number }; finger: Finger | null; bx: number; by: number; state: StickState; el?: { base: HTMLElement; knob: HTMLElement } }
interface PadCtl { kind: 'pad'; name: string; o: Required<PadOptions>; finger: Finger | null; state: PadState }
interface ButtonCtl { kind: 'button'; name: string; o: Required<ButtonOptions>; finger: Finger | null; state: ButtonState; el?: HTMLElement }
type Control = StickCtl | PadCtl | ButtonCtl;

const TAP_MS = 260, TAP_PX = 12;

function zoneOf(side: ZoneName | Zone | undefined, fallback: ZoneName): Zone {
  if (Array.isArray(side) && side.length === 4) return side.map((v) => Number(v) || 0) as Zone;
  return ZONES[(side as ZoneName) in ZONES ? (side as ZoneName) : fallback];
}

export class TouchControls {
  private controls: Control[] = [];
  private byName = new Map<string, Control>();
  private fingers = new Map<number, Control>();
  visible = true;
  private drawnVisible = true;

  constructor(
    private size: () => { width: number; height: number },
    public layer: HTMLElement | null = null,
    private now: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  ) {}

  /** The joystick called `name`, made with `opts` the first time. */
  stick(name = 'move', opts: StickOptions = {}): StickState {
    let c = this.byName.get(name);
    if (!c) {
      const side = opts.side ?? 'left';
      const z = zoneOf(side, 'left');
      const o = {
        side, radius: opts.radius ?? 58, float: opts.float ?? true, color: opts.color ?? '#FFFFFF', show: opts.show ?? true, deadZone: Math.max(0, Math.min(0.5, opts.deadZone ?? 0.12)),
        x: opts.x ?? (z[0] + z[2]) / 2, y: opts.y ?? Math.min(z[3] - 0.1, z[1] + (z[3] - z[1]) * 0.78),
      };
      const s: StickCtl = { kind: 'stick', name, o, finger: null, bx: 0, by: 0, state: { x: 0, y: 0, power: 0, angle: 0, held: false, tapped: false } };
      c = this.add(s);
    }
    return c.kind === 'stick' ? c.state : { x: 0, y: 0, power: 0, angle: 0, held: false, tapped: false };
  }

  /** The look pad called `name` (drag anywhere in its zone to turn), made the first time. */
  pad(name = 'look', opts: PadOptions = {}): PadState {
    let c = this.byName.get(name);
    if (!c) c = this.add({ kind: 'pad', name, o: { side: opts.side ?? 'right', sensitivity: opts.sensitivity ?? 1 }, finger: null, state: { dx: 0, dy: 0, held: false, tapped: false } });
    return c.kind === 'pad' ? c.state : { dx: 0, dy: 0, held: false, tapped: false };
  }

  /** The round button called `name`, made the first time. */
  button(name: string, opts: ButtonOptions = {}): ButtonState {
    let c = this.byName.get(name);
    if (!c) c = this.add({ kind: 'button', name, o: { x: opts.x ?? 0.84, y: opts.y ?? 0.78, radius: opts.radius ?? 40, label: opts.label ?? '', color: opts.color ?? '#FF5A3C', show: opts.show ?? true }, finger: null, state: { held: false, pressed: false, released: false } });
    return c.kind === 'button' ? c.state : { held: false, pressed: false, released: false };
  }

  has(name: string) { return this.byName.has(name); }
  get count() { return this.controls.length; }

  private add<T extends Control>(c: T): T {
    this.controls.push(c);
    this.byName.set(c.name, c);
    // Buttons are tried first, so a fire button inside a stick's zone still fires.
    this.controls.sort((a, b) => (a.kind === 'button' ? 0 : 1) - (b.kind === 'button' ? 0 : 1));
    if (this.layer) this.makeEl(c);
    return c;
  }

  private inZone(side: ZoneName | Zone, x: number, y: number, fallback: ZoneName): boolean {
    const { width: w, height: h } = this.size();
    const z = zoneOf(side, fallback);
    return x >= z[0] * w && x <= z[2] * w && y >= z[1] * h && y <= z[3] * h;
  }

  /** A finger went down; returns true when a control took it. */
  down(id: number, x: number, y: number): boolean {
    if (this.fingers.has(id)) this.up(id, x, y);
    if (!this.visible) return false;
    const { width: w, height: h } = this.size();
    const f: Finger = { id, x, y, sx: x, sy: y, t: this.now(), moved: false };
    for (const c of this.controls) {
      if (c.finger) continue;
      if (c.kind === 'button') {
        if (Math.hypot(x - c.o.x * w, y - c.o.y * h) > c.o.radius * 1.3) continue;
        c.finger = f; c.state.held = true; c.state.pressed = true;
      } else if (c.kind === 'stick') {
        if (c.o.float) {
          if (!this.inZone(c.o.side, x, y, 'left')) continue;
          const r = c.o.radius;
          c.bx = Math.max(r + 8, Math.min(w - r - 8, x)); c.by = Math.max(r + 8, Math.min(h - r - 8, y));
        } else {
          const hx = c.o.x * w, hy = c.o.y * h;
          if (Math.hypot(x - hx, y - hy) > c.o.radius * 1.6) continue;
          c.bx = hx; c.by = hy;
        }
        c.finger = f; c.state.held = true;
        this.aim(c, x, y);
      } else {
        if (!this.inZone(c.o.side, x, y, 'right')) continue;
        c.finger = f; c.state.held = true;
      }
      this.fingers.set(id, c);
      return true;
    }
    return false;
  }

  move(id: number, x: number, y: number) {
    const c = this.fingers.get(id);
    if (!c || !c.finger) return;
    const f = c.finger;
    const dx = x - f.x, dy = y - f.y;
    f.x = x; f.y = y;
    if (!f.moved && Math.hypot(x - f.sx, y - f.sy) > TAP_PX) f.moved = true;
    if (c.kind === 'stick') this.aim(c, x, y);
    else if (c.kind === 'pad') { c.state.dx += dx * c.o.sensitivity; c.state.dy += dy * c.o.sensitivity; }
    else if (c.kind === 'button') {
      const { width: w, height: h } = this.size();
      // Sliding well off a button lets go of it.
      if (Math.hypot(x - c.o.x * w, y - c.o.y * h) > c.o.radius * 2.2) this.release(c);
    }
  }

  /** A finger lifted. cancelled: the game feed took the touch (a vertical swipe): no tap, no release. */
  up(id: number, x?: number, y?: number, cancelled = false) {
    const c = this.fingers.get(id);
    if (!c) return;
    if (!cancelled && x !== undefined && y !== undefined) this.move(id, x, y);
    this.release(c, cancelled);
  }

  private release(c: Control, cancelled = false) {
    const f = c.finger;
    if (!f) return;
    this.fingers.delete(f.id);
    c.finger = null;
    const tap = !cancelled && !f.moved && this.now() - f.t < TAP_MS;
    if (c.kind === 'stick') { Object.assign(c.state, { x: 0, y: 0, power: 0, held: false, tapped: tap }); }
    else if (c.kind === 'pad') { c.state.held = false; c.state.tapped = tap; }
    else { c.state.held = false; c.state.released = !cancelled; }
  }

  /** Points a stick at a finger: the base follows a thumb that slides past the ring. */
  private aim(c: StickCtl, x: number, y: number) {
    const r = c.o.radius;
    let ox = x - c.bx, oy = y - c.by;
    const d = Math.hypot(ox, oy);
    if (d > r) {
      if (c.o.float) { c.bx = x - (ox / d) * r; c.by = y - (oy / d) * r; }
      ox = (ox / d) * r; oy = (oy / d) * r;
    }
    const m = Math.min(1, Math.hypot(ox, oy) / r);
    const dz = c.o.deadZone;
    const power = m <= dz ? 0 : (m - dz) / (1 - dz);
    const k = m > 1e-6 ? power / m : 0;
    c.state.x = (ox / r) * k;
    c.state.y = (-oy / r) * k;
    c.state.power = power;
    if (power > 0) c.state.angle = Math.atan2(-oy, ox) * 180 / Math.PI;
  }

  /** Clears what only lasts one frame (pad drags, presses, taps). The game calls it after every frame. */
  endFrame() {
    for (const c of this.controls) {
      if (c.kind === 'pad') { c.state.dx = 0; c.state.dy = 0; c.state.tapped = false; }
      else if (c.kind === 'button') { c.state.pressed = false; c.state.released = false; }
      else c.state.tapped = false;
    }
  }

  /** Lets go of every finger (pause, a menu over the game). */
  releaseAll() { for (const c of this.controls) if (c.finger) this.release(c); }

  /** Removes every control (a new scene). */
  clear() {
    this.controls = []; this.byName.clear(); this.fingers.clear();
    if (this.layer) this.layer.replaceChildren?.();
    this.visible = true;
  }

  // ---------- drawing ----------

  private makeEl(c: Control) {
    const layer = this.layer;
    if (!layer || c.kind === 'pad') return;
    const doc = layer.ownerDocument;
    if (c.kind === 'stick') {
      const base = doc.createElement('div'), knob = doc.createElement('div');
      const r = c.o.radius, col = c.o.color;
      base.style.cssText = `position:absolute;left:0;top:0;width:${r * 2}px;height:${r * 2}px;margin:-${r}px 0 0 -${r}px;border-radius:50%;border:3px solid ${col};background:radial-gradient(circle, rgba(0,0,0,0.05), rgba(0,0,0,0.28));box-sizing:border-box;opacity:.35;pointer-events:none;will-change:transform`;
      const k = Math.round(r * 0.46);
      knob.style.cssText = `position:absolute;left:0;top:0;width:${k * 2}px;height:${k * 2}px;margin:-${k}px 0 0 -${k}px;border-radius:50%;background:${col};box-shadow:0 3px 10px rgba(0,0,0,.35);opacity:.45;pointer-events:none;will-change:transform`;
      layer.append(base, knob);
      c.el = { base, knob };
    } else {
      const b = doc.createElement('div');
      const r = c.o.radius;
      b.textContent = c.o.label;
      b.style.cssText = `position:absolute;left:0;top:0;width:${r * 2}px;height:${r * 2}px;margin:-${r}px 0 0 -${r}px;border-radius:50%;background:${c.o.color};color:#fff;font:800 ${Math.round(r * 0.5)}px system-ui,sans-serif;display:flex;align-items:center;justify-content:center;box-shadow:inset 0 -5px 0 rgba(0,0,0,.25),0 4px 12px rgba(0,0,0,.35);border:3px solid rgba(255,255,255,.85);box-sizing:border-box;opacity:.82;pointer-events:none;user-select:none;will-change:transform`;
      layer.append(b);
      c.el = b;
    }
  }

  /** Moves the drawn controls to their state (cheap: transforms only). */
  render() {
    if (!this.layer) return;
    if (this.drawnVisible !== this.visible) { this.drawnVisible = this.visible; this.layer.style.display = this.visible ? '' : 'none'; }
    if (!this.visible) return;
    const { width: w, height: h } = this.size();
    for (const c of this.controls) {
      if (c.kind === 'stick' && c.el) {
        const held = !!c.finger;
        const show = c.o.show === true || (c.o.show === 'held' && held);
        c.el.base.style.display = c.el.knob.style.display = show ? '' : 'none';
        if (!show) continue;
        const bx = held ? c.bx : c.o.x * w, by = held ? c.by : c.o.y * h;
        const kx = bx + c.state.x * c.o.radius, ky = by - c.state.y * c.o.radius;
        c.el.base.style.transform = `translate(${bx}px,${by}px)`;
        c.el.knob.style.transform = `translate(${kx}px,${ky}px)`;
        c.el.base.style.opacity = held ? '0.75' : '0.3';
        c.el.knob.style.opacity = held ? '0.95' : '0.4';
      } else if (c.kind === 'button' && c.el) {
        c.el.style.display = c.o.show ? 'flex' : 'none';
        c.el.style.transform = `translate(${c.o.x * w}px,${c.o.y * h}px) scale(${c.state.held ? 0.9 : 1})`;
        c.el.style.opacity = c.state.held ? '1' : '0.82';
      }
    }
  }

  setLabel(name: string, label: string) {
    const c = this.byName.get(name);
    if (c?.kind === 'button') { c.o.label = label; if (c.el) c.el.textContent = label; }
  }
}
