/**
 * Touch and mouse input on a canvas: taps, swipes, drags, pinches and keys.
 * Coordinates are CSS pixels relative to the canvas.
 */
export interface Pointer { id: number; x: number; y: number; startX: number; startY: number; startTime: number; moved: boolean; }

export interface InputOptions {
  /**
   * In a game feed: the vertical swipe is the feed's (its scroll). The canvas lets the browser pan
   * vertically (touch-action: pan-y pinch-zoom), nothing captures the finger, and a touch that moves
   * vertically first is dropped (no drag, tap or swipe): the browser turns it into the feed's scroll.
   */
  feedScroll?: boolean;
}
/** In a feed, how far (px) a finger may drift vertically before its touch is the feed's swipe. */
export const FEED_SWIPE_SLOP = 12;

export interface TapEvent { x: number; y: number; }
export interface SwipeEvent { x: number; y: number; dx: number; dy: number; dirX: number; dirY: number; speed: number; distance: number; ms: number; }
export interface DragEvent { x: number; y: number; dx: number; dy: number; totalX: number; totalY: number; pointers: number; }
export interface PinchEvent { scale: number; cx: number; cy: number; }

type Handler<T> = (e: T) => void;

export class InputManager {
  pointers = new Map<number, Pointer>();
  private listeners: Record<string, Set<Handler<unknown>>> = {};
  private lastPinchDist = 0;
  private dragging = false;
  keys = new Set<string>();
  enabled = true;
  /**
   * Real fingers, mouse and keys count (true). A game feed's preview sets it false: the card plays itself
   * (a tap on it is the feed's Play), while simulated fingers (the stand-in player) still go through.
   */
  realInput = true;
  /** Set to true to let the page scroll (editor panels); false in play. */
  private disposers: Array<() => void> = [];

  constructor(public el: HTMLElement, public options: InputOptions = {}) {
    const on = <K extends keyof HTMLElementEventMap>(target: EventTarget, type: K | string, fn: (e: never) => void, opts?: AddEventListenerOptions) => {
      target.addEventListener(type as string, fn as EventListener, opts);
      this.disposers.push(() => target.removeEventListener(type as string, fn as EventListener, opts));
    };
    el.style.touchAction = options.feedScroll ? 'pan-y pinch-zoom' : 'none';
    // Passive: nothing here ever prevents the browser's own handling of a touch.
    on(el, 'pointerdown', (e: PointerEvent) => this.down(e), { passive: true });
    on(el, 'pointermove', (e: PointerEvent) => this.move(e), { passive: true });
    on(el, 'pointerup', (e: PointerEvent) => this.up(e), { passive: true });
    on(el, 'pointercancel', (e: PointerEvent) => this.up(e, true), { passive: true });
    on(el, 'contextmenu', (e: Event) => e.preventDefault());
    on(window, 'keydown', (e: KeyboardEvent) => { if (!this.enabled || !this.realInput) return; if (!this.keys.has(e.key)) { this.keys.add(e.key); this.emit('keydown', { key: e.key }); } });
    on(window, 'keyup', (e: KeyboardEvent) => { this.keys.delete(e.key); this.emit('keyup', { key: e.key }); });
    on(window, 'blur', () => this.keys.clear());
  }

  on<T = unknown>(type: 'tap', fn: Handler<TapEvent>): () => void;
  on<T = unknown>(type: 'swipe', fn: Handler<SwipeEvent>): () => void;
  on<T = unknown>(type: 'drag' | 'dragstart' | 'dragend', fn: Handler<DragEvent>): () => void;
  on<T = unknown>(type: 'pinch', fn: Handler<PinchEvent>): () => void;
  /** 'up' has cancelled: true when the touch was handed to the page (a vertical swipe in a game feed). */
  on<T = unknown>(type: 'down' | 'up' | 'fingermove', fn: Handler<TapEvent & { pointers: number; id?: number; cancelled?: boolean }>): () => void;
  on<T = unknown>(type: 'keydown' | 'keyup', fn: Handler<{ key: string }>): () => void;
  on(type: string, fn: Handler<never>): () => void {
    (this.listeners[type] ??= new Set()).add(fn as Handler<unknown>);
    return () => this.listeners[type]?.delete(fn as Handler<unknown>);
  }

  private emit(type: string, e: unknown) { this.listeners[type]?.forEach((fn) => fn(e)); }

  private local(e: PointerEvent): [number, number] {
    const r = this.el.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  /** The input area's size in CSS pixels. */
  size(): { width: number; height: number } {
    const r = this.el.getBoundingClientRect();
    return { width: r.width || 390, height: r.height || 844 };
  }

  /**
   * A finger that is not a real one (a preview's stand-in player): press, move and release at canvas
   * coordinates. It goes through exactly the same path as a touch.
   */
  simulate(kind: 'down' | 'move' | 'up', id: number, x: number, y: number) {
    if (kind === 'down') this.pressAt(id, x, y);
    else if (kind === 'move') this.moveTo(id, x, y);
    else this.release(id, x, y, false);
  }

  private down(e: PointerEvent) {
    if (!this.enabled || !this.realInput) return;
    const [x, y] = this.local(e);
    // In a feed a touch is never captured, so the browser can hand a vertical swipe to the feed.
    if (!(this.options.feedScroll && e.pointerType === 'touch')) { try { this.el.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
    this.pressAt(e.pointerId, x, y);
  }

  private pressAt(id: number, x: number, y: number) {
    if (!this.enabled) return;
    this.pointers.set(id, { id, x, y, startX: x, startY: y, startTime: performance.now(), moved: false });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.lastPinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
    this.emit('down', { x, y, pointers: this.pointers.size, id });
  }

  private move(e: PointerEvent) {
    if (!this.pointers.has(e.pointerId)) return;
    const [x, y] = this.local(e);
    this.moveTo(e.pointerId, x, y);
  }

  private moveTo(id: number, x: number, y: number) {
    const p = this.pointers.get(id);
    if (!p) return;
    const dx = x - p.x, dy = y - p.y;
    if (!p.moved && Math.hypot(x - p.startX, y - p.startY) > 6) {
      if (this.options.feedScroll && this.pointers.size === 1 && Math.abs(y - p.startY) > Math.abs(x - p.startX)) {
        // In a feed, a single finger that sets off vertically is the feed's swipe: drop it here. A
        // little drift of a resting thumb (hold games) is not: wait until it is clearly a swipe.
        if (Math.abs(y - p.startY) > FEED_SWIPE_SLOP) this.release(id, x, y, true);
        return;
      }
      p.moved = true;
    }
    p.x = x; p.y = y;
    // Every finger's own movement (touch controls, two-thumb play); 'drag' below stays as it was.
    this.emit('fingermove', { x, y, id, pointers: this.pointers.size });
    if (this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.lastPinchDist > 0) this.emit('pinch', { scale: d / this.lastPinchDist, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 });
      this.lastPinchDist = d;
      // Two-finger drag (orbit) uses the average motion of the first pointer only.
      if (id === a.id) this.emit('drag', { x, y, dx, dy, totalX: x - p.startX, totalY: y - p.startY, pointers: 2 });
      return;
    }
    if (p.moved) {
      if (!this.dragging) { this.dragging = true; this.emit('dragstart', { x: p.startX, y: p.startY, dx: 0, dy: 0, totalX: 0, totalY: 0, pointers: 1 }); }
      this.emit('drag', { x, y, dx, dy, totalX: x - p.startX, totalY: y - p.startY, pointers: 1 });
    }
  }

  private up(e: PointerEvent, cancelled = false) {
    if (!this.pointers.has(e.pointerId)) return;
    const [x, y] = this.local(e);
    this.release(e.pointerId, x, y, cancelled);
  }

  private release(id: number, x: number, y: number, cancelled: boolean) {
    const p = this.pointers.get(id);
    if (!p) return;
    this.pointers.delete(id);
    const ms = performance.now() - p.startTime;
    const dx = x - p.startX, dy = y - p.startY;
    const dist = Math.hypot(dx, dy);
    this.emit('up', { x, y, pointers: this.pointers.size, id, ...(cancelled ? { cancelled: true } : {}) });
    if (this.pointers.size > 0) { this.lastPinchDist = 0; return; }
    if (this.dragging) { this.dragging = false; this.emit('dragend', { x, y, dx: 0, dy: 0, totalX: dx, totalY: dy, pointers: 0 }); }
    if (cancelled) return;
    if (!p.moved && ms < 400) { this.emit('tap', { x, y }); return; }
    if (dist > 24 && ms < 900) {
      const speed = dist / Math.max(16, ms) * 1000; // px per second
      this.emit('swipe', { x: p.startX, y: p.startY, dx, dy, dirX: dx / dist, dirY: dy / dist, speed, distance: dist, ms });
    }
  }

  destroy() { for (const d of this.disposers) d(); this.listeners = {}; this.pointers.clear(); }
}
