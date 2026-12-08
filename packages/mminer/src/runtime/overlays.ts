/**
 * Screens over the scene (HUD, pause, loading) rendered as HTML on top of the canvas.
 */
import type { Action, Project, Screen, ScreenElement, ShowWhen } from '../core/schema';
import { compareValues, numOrVar } from './rules';
import { BASE_CSS, applyUiTheme, colorTone, textOn, themeCss } from './ui-themes';

/** The screens' stylesheet for a theme (also written as a file by exports whose CSP forbids inline styles). */
export function overlayCss(themeId: string): string { return BASE_CSS + themeCss(themeId as never); }

/**
 * True when the page already links the screens' stylesheet (every theme) as a file, marked
 * data-mminer-css: the play frame does, its Content-Security-Policy takes no inline styles.
 */
function cssLinkedOnPage(): boolean {
  return typeof document !== 'undefined' && typeof document.querySelector === 'function' && !!document.querySelector('link[data-mminer-css]');
}

/** Sets a CSS custom property (quietly skipped on a DOM without setProperty). */
function setVar(el: HTMLElement, name: string, value: string) { el.style.setProperty?.(name, value); }

/** The default overlay background; screens that keep it get the theme's backdrop instead. */
const DEFAULT_SCRIM = 'rgba(20,22,27,0.7)';

export interface OverlayHost {
  getVar(name: string): number | string | boolean | undefined;
  /** Changes whenever any runtime variable changes (also ones not declared in the project). */
  varsKey?(): string;
  runActions(actions: Action[]): void;
  assetUrl(id: string): Promise<string | undefined>;
  /** Studio preview: elements hidden by "Show when" stay visible, faded, so they can be edited. */
  preview?: boolean;
}

/** Whether a screen element's "Show when" holds (true when it has none or it names no variable). */
export function showWhenHolds(w: ShowWhen | undefined, getVar: (name: string) => number | string | boolean | undefined): boolean {
  if (!w || !w.name) return true;
  const v = getVar(w.name);
  if (v === undefined) return false;
  const other = w.other ? getVar(w.other) : w.value;
  if (w.other && other === undefined) return false;
  return compareValues(v, w.op ?? 'eq', other);
}

/** A button that opens a screen which pauses the game (a pause menu). */
export function opensPauseScreen(e: ScreenElement, project: Pick<Project, 'screens'>): boolean {
  if (e.type !== 'button') return false;
  return (e.actions ?? []).some((a) => {
    if (a.type !== 'showScreen') return false;
    const ref = String(a.params.screen ?? '');
    const sc = project.screens.find((s) => s.id === ref) ?? project.screens.find((s) => s.name === ref);
    return !!sc?.pausesGame;
  });
}

/** How full a bar element is, 0..100: its variable between min (or minVar) and max (or maxVar). */
export function barPercent(e: Pick<ScreenElement, 'bind' | 'max' | 'min' | 'maxVar' | 'minVar'>, getVar: (name: string) => number | string | boolean | undefined): number {
  const v = Number(getVar(e.bind ?? '') ?? 0);
  let max = e.maxVar ? numOrVar(e.maxVar, getVar) : NaN;
  if (!Number.isFinite(max)) max = e.max || 100;
  let min = e.minVar ? numOrVar(e.minVar, getVar) : NaN;
  if (!Number.isFinite(min)) min = e.min ?? 0;
  const span = max - min;
  if (!Number.isFinite(v)) return 0;
  // An empty range (0 of 0 at scene start) shows empty, not full.
  return span === 0 ? (v > max || (v >= max && max !== 0) ? 100 : 0) : Math.max(0, Math.min(100, ((v - min) / span) * 100));
}

export class OverlayLayer {
  root: HTMLElement;
  private screens = new Map<string, HTMLElement>();
  private binders: Array<() => void> = [];
  private lastVarsKey = '';
  /** The layer's stylesheet; null when the page already loads it as a file (a CSP without inline styles). */
  private style: HTMLStyleElement | null = null;
  private themeKey = '';
  private themeId = 'clean';

  /** In a game feed: the feed pauses the game itself, so buttons that open a pausing screen are left out. */
  private readonly inFeed: boolean;

  constructor(public container: HTMLElement, public project: Project, public host: OverlayHost, opts: { cssInFile?: boolean; inFeed?: boolean } = {}) {
    this.inFeed = !!opts.inFeed;
    this.root = document.createElement('div');
    this.root.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
    if (!opts.cssInFile && !cssLinkedOnPage()) {
      this.style = document.createElement('style');
      this.root.appendChild(this.style);
    }
    this.applyTheme();
    container.appendChild(this.root);
  }

  setProject(p: Project) { this.project = p; this.applyTheme(); }

  /** Puts the project's UI theme (settings.ui) on the layer; screens already shown restyle at once. */
  applyTheme() {
    const ui = this.project.settings?.ui;
    const key = JSON.stringify(ui ?? null);
    if (key === this.themeKey) return;
    this.themeKey = key;
    const t = applyUiTheme(this.root, ui);
    if (this.style) this.style.textContent = overlayCss(t.id);
    const changed = t.id !== this.themeId;
    this.themeId = t.id;
    // Elements carry a little per-theme inline styling: redraw what is on screen.
    if (changed && this.screens.size) { const ids = [...this.screens.keys()]; for (const id of ids) this.hide(id); for (const id of ids) this.show(id); }
  }

  isShown(id: string) { return this.screens.has(id); }
  shown(): string[] { return [...this.screens.keys()]; }

  show(idOrName: string) {
    const screen = this.project.screens.find((s) => s.id === idOrName) ?? this.project.screens.find((s) => s.name === idOrName);
    if (!screen || this.screens.has(screen.id)) return screen;
    const el = this.render(screen);
    this.screens.set(screen.id, el);
    this.root.appendChild(el);
    return screen;
  }

  hide(idOrName: string) {
    const screen = this.project.screens.find((s) => s.id === idOrName) ?? this.project.screens.find((s) => s.name === idOrName);
    if (!screen) return;
    const el = this.screens.get(screen.id);
    if (el) { el.remove(); this.screens.delete(screen.id); }
    this.binders = this.binders.filter((b) => (b as unknown as { screen?: string }).screen !== screen.id);
  }

  hideAll() { for (const id of [...this.screens.keys()]) this.hide(id); }

  /** Re-renders bound texts when variables changed. Call each frame. */
  update() {
    const key = this.host.varsKey?.() ?? this.project.variables.map((v) => `${v.name}=${String(this.host.getVar(v.name))}`).join('|');
    if (key === this.lastVarsKey) return;
    this.lastVarsKey = key;
    for (const b of this.binders) b();
  }

  private template(text: string): string {
    return text.replace(/\{([A-Za-z_][\w]*)\}/g, (_, name) => {
      const v = this.host.getVar(name);
      if (v === undefined) return `{${name}}`;
      return typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v);
    });
  }

  private render(screen: Screen): HTMLElement {
    const el = document.createElement('div');
    el.className = 'mm-ov';
    el.dataset.kind = screen.kind;
    el.dataset.screen = screen.id;
    if (screen.kind !== 'hud') {
      const bg = document.createElement('div');
      bg.className = 'mm-ov-bg';
      // The default dim follows the theme (its colour, blur); any other background is the screen's own.
      if (!screen.background || screen.background.replace(/\s/g, '') === DEFAULT_SCRIM) bg.dataset.scrim = '';
      else bg.style.background = screen.background;
      el.appendChild(bg);
    }
    const stacks: Record<string, HTMLElement> = {};
    const slots: Record<string, Record<string, HTMLElement>> = {};
    // Centre bars in a HUD row get a full-width row of their own (below the top row, above the bottom
    // one), so they never run under big left / right texts.
    const barRows: Record<string, HTMLElement> = {};
    const barRow = (anchor: string): HTMLElement => {
      let r = barRows[anchor];
      if (!r) {
        r = document.createElement('div');
        r.className = 'mm-slot mm-bar-row';
        r.style.cssText = 'display:flex;flex-direction:column;gap:8px;align-items:center;width:100%;min-width:0';
        if (anchor === 'bottom') stacks[anchor].insertBefore(r, stacks[anchor].firstChild); else stacks[anchor].appendChild(r);
        barRows[anchor] = r;
      }
      return r;
    };
    for (const anchor of ['top', 'center', 'bottom']) {
      const s = document.createElement('div');
      s.className = 'mm-stack';
      s.dataset.anchor = anchor;
      s.style.position = 'relative';
      stacks[anchor] = s;
      el.appendChild(s);
      if (screen.kind === 'hud' && anchor !== 'center') {
        // A HUD row: left · centre · right slots, each a small column.
        s.style.width = '100%';
        const row = document.createElement('div');
        row.className = 'mm-row3';
        row.style.cssText = 'display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:start;width:100%';
        s.appendChild(row);
        slots[anchor] = {};
        for (const al of ['left', 'center', 'right']) {
          const slot = document.createElement('div');
          slot.className = 'mm-slot';
          slot.style.cssText = `display:flex;flex-direction:column;gap:8px;align-items:${al === 'left' ? 'flex-start' : al === 'right' ? 'flex-end' : 'center'};min-width:0`;
          slot.dataset.al = al;
          slots[anchor][al] = slot;
          row.appendChild(slot);
        }
      }
    }
    if (screen.kind !== 'hud') { stacks.top.style.flex = '1'; stacks.bottom.style.flex = '1'; stacks.top.style.justifyContent = 'flex-start'; stacks.bottom.style.justifyContent = 'flex-end'; }
    for (const e of screen.elements) {
      if (this.inFeed && opensPauseScreen(e, this.project)) continue;
      const node = this.renderElement(e, screen.id);
      if (e.showWhen?.name) {
        const w = e.showWhen;
        const base = node.style.display;
        const bind = () => {
          const on = showWhenHolds(w, (n) => this.host.getVar(n));
          if (this.host.preview) { node.style.opacity = on ? '' : '0.35'; node.title = on ? '' : 'Hidden while playing: its Show when is not true now'; }
          else node.style.display = on ? base : 'none';
        };
        bind();
        Object.assign(bind, { screen: screen.id });
        this.binders.push(bind);
      }
      const anchor = stacks[e.anchor] ? e.anchor : 'center';
      const al = e.align ?? 'center';
      // Long centre texts (a hint line) also get their own row: in the 3-column row they would run under the
      // pause button and squeeze the side labels until they wrap.
      const shown = (e.text ?? '').replace(/{[^}]*}/g, '00').length;
      const longCentre = e.type === 'text' && shown > 18;
      if (slots[anchor] && (e.type === 'bar' || longCentre) && al === 'center') barRow(anchor).appendChild(node);
      else if (slots[anchor]) {
        // Short side labels ("Place 3/4", "Lap 1/3") stay on one line.
        if (e.type === 'text' && al !== 'center' && shown <= 14) { node.style.whiteSpace = 'nowrap'; node.dataset.fit = '1'; }
        slots[anchor][al].appendChild(node);
      }
      else { node.style.alignSelf = al === 'left' ? 'flex-start' : al === 'right' ? 'flex-end' : 'center'; stacks[anchor].appendChild(node); }
    }
    // Menus: the centre column sits on the theme's panel (none in 'clean').
    if (screen.kind === 'overlay' && stacks.center.children.length) stacks.center.className += ' mm-panel';
    return el;
  }

  private renderElement(e: ScreenElement, screenId: string): HTMLElement {
    switch (e.type) {
      case 'text': {
        const t = document.createElement('div');
        t.className = 'mm-text';
        t.dataset.size = e.size ?? 'normal';
        if (e.color) {
          t.style.color = e.color;
          // Dark words (on a light scene) get the theme's light outline instead of its dark one.
          const tone = colorTone(e.color);
          if (tone) t.dataset.tone = tone;
        }
        // One-line side labels (data-fit) shrink just enough to fit their HUD column instead of wrapping.
        const fit = () => {
          if (!t.dataset.fit || !t.parentElement) return;
          t.style.fontSize = '';
          const w = t.parentElement.clientWidth;
          if (w > 0 && t.scrollWidth > w) { const px = parseFloat(getComputedStyle(t).fontSize) || 16; t.style.fontSize = `${Math.max(px * 0.55, ((px * w) / t.scrollWidth) * 0.97)}px`; }
        };
        const bind = () => { t.textContent = this.template(e.text ?? ''); if (t.dataset.fit) requestAnimationFrame(fit); };
        bind();
        Object.assign(bind, { screen: screenId });
        this.binders.push(bind);
        return t;
      }
      case 'button': {
        const b = document.createElement('button');
        b.className = 'mm-btn';
        b.dataset.style = e.style ?? 'primary';
        if (e.size) b.dataset.size = e.size;
        if (e.color) {
          // A tint: the theme draws the button in this colour (fill for primary, line for ghost).
          const ghost = (e.style ?? 'primary') === 'ghost';
          b.dataset.tint = ghost ? 'line' : 'fill';
          setVar(b, '--c', e.color);
          setVar(b, '--on', textOn(e.color));
          // 'clean' keeps the plain inline colours it always had.
          if (this.themeId === 'clean') {
            if (ghost) { b.style.color = e.color; b.style.borderColor = e.color; }
            else { b.style.background = e.color; b.style.color = textOn(e.color); b.style.borderColor = 'transparent'; }
          }
        }
        const label = e.text ?? 'Button';
        if (label.includes('{')) {
          const bind = () => { b.textContent = this.template(label); };
          bind();
          Object.assign(bind, { screen: screenId });
          this.binders.push(bind);
        } else b.textContent = label;
        // Release (click) by default; "Fire on press" runs on the finger going down for timing games.
        // A keyboard press (click with detail 0) always works.
        b.addEventListener('click', (ev) => { ev.stopPropagation(); if (e.fireOnPress && ev.detail !== 0) return; this.host.runActions(e.actions ?? []); });
        b.addEventListener('pointerdown', (ev) => {
          ev.stopPropagation();
          if (e.fireOnPress && ev.button === 0) { ev.preventDefault(); this.host.runActions(e.actions ?? []); }
        });
        return b;
      }
      case 'bar': {
        const wrap = document.createElement('div');
        wrap.className = 'mm-bar';
        const fill = document.createElement('i');
        wrap.appendChild(fill);
        const bind = () => {
          fill.style.width = `${barPercent(e, (n) => this.host.getVar(n))}%`;
          if (e.color) { if (this.themeId === 'clean') fill.style.background = e.color; else setVar(fill, '--bf', e.color); }
        };
        bind();
        Object.assign(bind, { screen: screenId });
        this.binders.push(bind);
        return wrap;
      }
      case 'image': {
        const img = document.createElement('img');
        img.alt = e.text ?? '';
        if (e.image) void this.host.assetUrl(e.image).then((u) => { if (u) img.src = u; });
        return img;
      }
      default: {
        const s = document.createElement('div');
        s.className = 'mm-spacer';
        return s;
      }
    }
  }

  destroy() { this.root.remove(); this.screens.clear(); this.binders = []; }
}
