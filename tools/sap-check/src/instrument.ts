/**
 * What the checker watches inside the build's frame (step 40). `instrument` is an init script: Playwright
 * runs it in every frame of the page before the frame's own scripts (CDP, so the game origin's CSP does
 * not apply to it), and it records into `window.__sapProbe` of the build's frame:
 *
 * - `errors`: uncaught errors and unhandled rejections; `csp`: Content-Security-Policy violations;
 * - `prevented`: `preventDefault()` on a cancelable touchstart, touchmove, pointerdown, pointermove,
 *   mousedown or mousemove (the game claiming a gesture the browser would otherwise pan with);
 * - `invoked`: every run of a touch, pointer, mouse or click listener the game added (the SDK's own
 *   listeners, marked `__sapSdk`, are not counted);
 * - `sound`: every attempt to make a sound (`HTMLMediaElement.play` unmuted, a Web Audio source started,
 *   a media element found playing by itself) with the time;
 * - `locks`: screen orientation locks it asked for;
 * - `cancels()`: how many times the browser took a finger away from the frame (`pointercancel`: a pan the
 *   browser started, or a touch the checker cancelled), so the comparison runs can line up their fingers.
 *
 * With a `seed` it also replaces `Math.random` by a seeded generator, so two runs on Playwright's fake
 * clock can be compared frame for frame. It must stay self-contained: Playwright sends its source text.
 */
export interface ProbeArgs {
  seed: number | null;
}

export interface ProbeError {
  message: string;
  source?: string;
  at: number;
}

export interface ProbeViolation {
  directive: string;
  blocked: string;
  at: number;
}

export interface ProbeSound {
  kind: 'media' | 'webaudio' | 'autoplay';
  at: number;
  muted: boolean;
}

export interface ProbeLayout {
  origin: string;
  width: number;
  height: number;
  scrollWidth: number;
  scrollHeight: number;
  /** The largest canvas (or video, image, svg) on the page, its box in CSS pixels. */
  main: { tag: string; width: number; height: number } | null;
}

export interface ProbeTouchAction {
  target: string;
  values: string[];
  panY: boolean;
}

export interface ProbeData {
  errors: ProbeError[];
  csp: ProbeViolation[];
  prevented: Array<{ type: string; at: number }>;
  invoked: Array<{ type: string; at: number }>;
  sound: ProbeSound[];
  locks: string[];
}

export interface Probe extends ProbeData {
  layout(): ProbeLayout;
  touchActionAt(x: number, y: number): ProbeTouchAction;
  handlers(): number;
  cancels(): number;
}

export function instrument(args: ProbeArgs): void {
  // Only inside frames (the build's); the host page is the top document.
  if (window === window.top) return;
  const scope = window as unknown as { __sapProbe?: Probe };
  if (scope.__sapProbe) return;
  const now = () => Date.now();
  const data: ProbeData = { errors: [], csp: [], prevented: [], invoked: [], sound: [], locks: [] };

  if (args.seed !== null) {
    let state = args.seed >>> 0;
    Math.random = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  window.addEventListener('error', (event) => {
    const target = event.target as Element | null;
    if (target && target !== (window as unknown as Element) && 'tagName' in target) {
      const url = (target as HTMLImageElement).src || (target as HTMLLinkElement).href || '';
      data.errors.push({ message: `a ${target.tagName.toLowerCase()} failed to load${url ? `: ${url}` : ''}`, at: now() });
      return;
    }
    data.errors.push({ message: event.message || String(event.error), source: event.filename ? `${event.filename}:${event.lineno}` : undefined, at: now() });
  }, true);
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason as { message?: string } | undefined;
    data.errors.push({ message: `unhandled rejection: ${reason?.message ?? String(event.reason)}`, at: now() });
  });
  document.addEventListener('securitypolicyviolation', (event) => {
    data.csp.push({ directive: event.effectiveDirective || event.violatedDirective, blocked: event.blockedURI, at: now() });
  });
  // Added before the listener wrapper below, so it is never counted as the game's own.
  let cancels = 0;
  window.addEventListener('pointercancel', () => (cancels += 1), { capture: true, passive: true });

  const INPUT = new Set(['touchstart', 'touchmove', 'touchend', 'touchcancel', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup', 'click']);
  const CLAIMS = new Set(['touchstart', 'touchmove', 'pointerdown', 'pointermove', 'mousedown', 'mousemove']);
  const preventDefault = Event.prototype.preventDefault;
  Event.prototype.preventDefault = function (this: Event) {
    if (CLAIMS.has(this.type) && this.cancelable) data.prevented.push({ type: this.type, at: now() });
    return preventDefault.call(this);
  };

  type Listener = EventListenerOrEventListenerObject & { __sapSdk?: boolean };
  const wrapped = new WeakMap<object, Map<string, EventListener>>();
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, listener: Listener | null, options?: boolean | AddEventListenerOptions) {
    if (!listener || !INPUT.has(type) || listener.__sapSdk) return add.call(this, type, listener, options);
    let byType = wrapped.get(listener);
    if (!byType) {
      byType = new Map();
      wrapped.set(listener, byType);
    }
    let wrapper = byType.get(type);
    if (!wrapper) {
      wrapper = function (this: unknown, event: Event) {
        data.invoked.push({ type, at: now() });
        return typeof listener === 'function' ? listener.call(this, event) : listener.handleEvent(event);
      };
      byType.set(type, wrapper);
    }
    return add.call(this, type, wrapper, options);
  };
  EventTarget.prototype.removeEventListener = function (this: EventTarget, type: string, listener: Listener | null, options?: boolean | EventListenerOptions) {
    const wrapper = listener ? wrapped.get(listener)?.get(type) : undefined;
    return remove.call(this, type, wrapper ?? listener, options);
  };

  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    data.sound.push({ kind: 'media', at: now(), muted: this.muted || this.volume === 0 });
    return play.call(this);
  };
  const Scheduled = (window as unknown as { AudioScheduledSourceNode?: { prototype: { start: (...args: unknown[]) => void } } }).AudioScheduledSourceNode;
  if (Scheduled) {
    const start = Scheduled.prototype.start;
    Scheduled.prototype.start = function (this: unknown, ...rest: unknown[]) {
      data.sound.push({ kind: 'webaudio', at: now(), muted: false });
      return start.apply(this, rest);
    };
  }
  const seen = new WeakSet<Element>();
  setInterval(() => {
    for (const element of Array.from(document.querySelectorAll('audio, video'))) {
      const media = element as HTMLMediaElement;
      if (!media.paused && !media.muted && media.volume > 0 && !seen.has(media)) {
        seen.add(media);
        data.sound.push({ kind: 'autoplay', at: now(), muted: false });
      }
    }
  }, 100);
  const orientation = (screen as unknown as { orientation?: { lock?: (o: string) => Promise<void> } }).orientation;
  if (orientation?.lock) {
    const lock = orientation.lock.bind(orientation);
    orientation.lock = (wanted: string) => {
      data.locks.push(wanted);
      return lock(wanted);
    };
  }

  const PAN_Y = (value: string) => value === 'auto' || value === 'manipulation' || value.includes('pan-y') || (value.includes('pan-up') && value.includes('pan-down'));
  const probe: Probe = {
    ...data,
    layout() {
      const doc = document.documentElement;
      const body = document.body;
      let main: ProbeLayout['main'] = null;
      for (const element of Array.from(document.querySelectorAll('canvas, video, img, svg, iframe'))) {
        const box = element.getBoundingClientRect();
        if (!main || box.width * box.height > main.width * main.height) main = { tag: element.tagName.toLowerCase(), width: Math.round(box.width), height: Math.round(box.height) };
      }
      return {
        origin: self.origin,
        width: window.innerWidth,
        height: window.innerHeight,
        scrollWidth: Math.max(doc.scrollWidth, body?.scrollWidth ?? 0),
        scrollHeight: Math.max(doc.scrollHeight, body?.scrollHeight ?? 0),
        main,
      };
    },
    touchActionAt(x: number, y: number) {
      let element: Element | null = document.elementFromPoint(x, y);
      const target = element ? `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}` : 'nothing';
      const values: string[] = [];
      while (element) {
        values.push(getComputedStyle(element).touchAction || 'auto');
        element = element.parentElement;
      }
      return { target, values, panY: values.every(PAN_Y) };
    },
    handlers() {
      const props = ['ontouchstart', 'ontouchend', 'onpointerdown', 'onpointerup', 'onmousedown', 'onmouseup', 'onclick'];
      const targets: unknown[] = [window, document, ...Array.from(document.querySelectorAll('*')).slice(0, 5000)];
      return targets.filter((target) => props.some((prop) => typeof (target as Record<string, unknown>)[prop] === 'function')).length;
    },
    cancels() {
      return cancels;
    },
  };
  // The arrays are shared: what the wrappers push is what the checker reads.
  scope.__sapProbe = probe;
}
