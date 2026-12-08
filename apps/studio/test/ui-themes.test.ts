import { describe, expect, it } from 'vitest';
import type { Project, Screen, UiTheme, UiThemeId } from '@sap/mminer/core/schema';
import { newProject } from '@sap/mminer/core/defaults';
import { BASE_CSS, PIXEL_FONT_FACE, UI_FONTS, UI_PRESETS, UI_THEME_IDS, colorTone, fontStack, mixHex, patchUiTheme, resolveUiTheme, textOn, themeCss } from '@sap/mminer/runtime/ui-themes';
import { PIXEL_FONT_URL } from '@sap/mminer/runtime/fonts/pixel-font';
import { OverlayLayer } from '@sap/mminer/runtime/overlays';
import { themeSampleProject } from '../src/studio/flow/preview';
import { buildSyncZip, readSyncZip } from '@sap/mminer/export/sync';

describe('UI themes: resolution', () => {
  it('a project without ui (or an unknown theme) is clean, with the values games always had', () => {
    for (const ui of [undefined, null, {} as Partial<UiTheme>, { theme: 'bogus' as UiThemeId }]) {
      const t = resolveUiTheme(ui);
      expect(t.id).toBe('clean');
      expect(t.vars['--mm-primary']).toBe('#F2B33D');
      expect(t.vars['--mm-on-primary']).toBe('#14161B');
      expect(t.vars['--mm-text']).toBe('#F2F3F5');
      expect(t.vars['--mm-radius']).toBe('12px');
      expect(t.vars['--mm-font']).toBe('Inter,system-ui,sans-serif');
      expect(t.vars['--mm-head']).toBe("'Space Grotesk',Inter,sans-serif");
      expect(t.vars['--mm-scrim']).toBe('rgba(20,22,27,0.7)');
      expect(t.vars['--mm-panel']).toBe('transparent');
      expect(t.vars['--mm-panel-pad']).toBe('0');
      expect(t.vars['--mm-panel-align']).toBe('auto');
      expect(t.vars['--mm-bar']).toBe('#F2B33D');
      expect(t.pop).toMatchObject({ weight: 800, strokeWidth: 0.16, color: '#FFFFFF', glow: '', drop: '' });
      expect(t.pixel).toBe(false);
    }
  });

  it('the base CSS falls back to the clean look when no custom property is set', () => {
    for (const bit of ['var(--mm-primary,#F2B33D)', 'var(--mm-text,#F2F3F5)', 'var(--mm-radius,12px)', 'var(--mm-scrim,rgba(20,22,27,0.7))', 'var(--mm-ghost-line,#363B46)']) expect(BASE_CSS).toContain(bit);
    // Theme-only extras never reach 'clean'.
    expect(BASE_CSS).toContain('.mm-ui:not([data-mm-theme=clean])');
  });

  it('every preset sets the same custom properties and its own look', () => {
    const keys = Object.keys(resolveUiTheme(null).vars).sort();
    const looks = new Set<string>();
    for (const id of UI_THEME_IDS) {
      const t = resolveUiTheme({ theme: id });
      expect(t.id).toBe(id);
      expect(Object.keys(t.vars).sort()).toEqual(keys);
      for (const v of Object.values(t.vars)) expect(v).not.toMatch(/^(primary|accent)$/); // keywords resolved
      looks.add([t.vars['--mm-font'], t.vars['--mm-head'], t.vars['--mm-primary'], t.vars['--mm-radius'], t.vars['--mm-panel']].join('|'));
      const css = themeCss(id);
      expect(css).not.toContain('&');
      if (id !== 'clean') {
        expect(css).toContain(`.mm-ui[data-mm-theme=${id}] .mm-ov .mm-btn`);
        expect(css).toContain(':active');
        expect(css).toContain('.mm-panel');
        expect(t.vars['--mm-panel']).not.toBe('transparent');
      }
      expect(UI_PRESETS[id].name).toBeTruthy();
      expect(UI_PRESETS[id].blurb).toBeTruthy();
    }
    expect(looks.size).toBe(UI_THEME_IDS.length);
    // Only scoped rules: one theme's CSS never names another theme.
    expect(themeCss('neon')).not.toContain('data-mm-theme=candy');
  });

  it('retro carries the embedded pixel font (a small WOFF data URL); others do not', () => {
    expect(PIXEL_FONT_URL.startsWith('data:font/woff;base64,')).toBe(true);
    const bytes = Buffer.from(PIXEL_FONT_URL.split(',')[1], 'base64');
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('wOFF');
    expect(bytes.length).toBeLessThan(6000);
    expect(themeCss('retro')).toContain(PIXEL_FONT_FACE);
    expect(themeCss('arcade')).not.toContain('@font-face');
    expect(resolveUiTheme({ theme: 'retro' }).pixel).toBe(true);
    expect(resolveUiTheme({ theme: 'retro' }).pop.family).toContain('mMiner Pixel');
    expect(resolveUiTheme({ theme: 'clean', font: 'pixel' }).pixel).toBe(true);
  });

  it('overrides: colours, roundness, panel and font', () => {
    const t = resolveUiTheme({ theme: 'arcade', primary: '#3D7BFF', accent: '#22CC88', text: '#FFEEDD', radius: 6, font: 'serif' });
    expect(t.vars['--mm-primary']).toBe('#3D7BFF');
    expect(t.vars['--mm-on-primary']).toBe(textOn('#3D7BFF'));
    expect(t.vars['--mm-accent']).toBe('#22CC88');
    expect(t.vars['--mm-bar']).toBe('#22CC88'); // arcade bars follow the accent
    expect(t.vars['--mm-text']).toBe('#FFEEDD');
    expect(t.vars['--mm-radius']).toBe('6px');
    expect(t.vars['--mm-panel-r']).toBe('9px');
    expect(t.vars['--mm-head']).toBe(UI_FONTS.serif.stack);
    expect(t.pop.family).toBe(UI_FONTS.serif.stack);
    expect(t.pop.color).toBe('#22CC88');
    // Neon glows in its accent; clean bars follow the primary.
    expect(resolveUiTheme({ theme: 'neon', accent: '#00FF66' }).vars['--mm-glow']).toBe('#00FF66');
    expect(resolveUiTheme({ theme: 'clean', primary: '#E04040' }).vars['--mm-bar']).toBe('#E04040');
    // A panel colour is shaded like the theme's own panel; on clean it turns the panel on.
    expect(resolveUiTheme({ theme: 'arcade', panel: '#C0612C' }).vars['--mm-panel']).toMatch(/^linear-gradient\(180deg,#[0-9A-F]{6} 0%,#C0612C 55%/);
    expect(resolveUiTheme({ theme: 'arcade', panel: '#C0612C' }).vars['--mm-ghost-fill']).toBe(mixHex('#C0612C', '#000000', 0.25));
    const c = resolveUiTheme({ theme: 'clean', panel: 'rgba(0,0,0,.8)' });
    expect(c.vars['--mm-panel']).toBe('rgba(0,0,0,.8)');
    expect(c.vars['--mm-panel-pad']).not.toBe('0');
    expect(c.vars['--mm-panel-align']).toBe('center');
  });

  it('font names: built-in keys, family names (sanitised) in front of the theme stack', () => {
    expect(fontStack('rounded', 'x')).toBe(UI_FONTS.rounded.stack);
    expect(fontStack('Lobster', 'serif')).toBe('"Lobster",serif');
    expect(fontStack('Bad"; } body{', 'serif')).toBe('"Bad  body",serif');
    expect(fontStack('', 'serif')).toBe('serif');
  });

  it('colour helpers', () => {
    expect(colorTone('#2A160A')).toBe('dark');
    expect(colorTone('#22B8F0')).toBe('light');
    expect(colorTone('#FFFFFF')).toBe('light');
    expect(colorTone('red')).toBe('');
    expect(mixHex('#000000', '#FFFFFF', 0.5)).toBe('#808080');
    expect(mixHex('nope', '#FFFFFF', 0.5)).toBe('nope');
  });
});

describe('UI themes: settings round trip', () => {
  it('patchUiTheme keeps what is set, drops cleared fields, and stores a bare clean style as nothing', () => {
    let ui = patchUiTheme(undefined, { theme: 'candy' });
    expect(ui).toEqual({ theme: 'candy' });
    ui = patchUiTheme(ui, { primary: '#FF8A1F', radius: 20 });
    expect(ui).toEqual({ theme: 'candy', primary: '#FF8A1F', radius: 20 });
    ui = patchUiTheme(ui, { theme: 'neon' });
    expect(ui).toEqual({ theme: 'neon', primary: '#FF8A1F', radius: 20 }); // overrides survive a theme switch
    ui = patchUiTheme(ui, { primary: undefined, radius: undefined, font: '' });
    expect(ui).toEqual({ theme: 'neon' });
    expect(patchUiTheme(ui, { theme: 'clean' })).toBeUndefined();
    expect(patchUiTheme({ theme: 'clean' }, { accent: '#123456' })).toEqual({ theme: 'clean', accent: '#123456' });
    expect(patchUiTheme(undefined, { theme: 'nope' as UiThemeId })).toBeUndefined();
  });

  it('the style survives JSON and the project zip', async () => {
    const p = newProject('Styled', '2d');
    p.settings.ui = { theme: 'storybook', primary: '#4E9A3E', radius: 8, font: 'Lobster' };
    const back = JSON.parse(JSON.stringify(p)) as Project;
    expect(back.settings.ui).toEqual(p.settings.ui);
    const zip = await buildSyncZip(p);
    const read = await readSyncZip(zip.bytes);
    expect(read.project.settings.ui).toEqual(p.settings.ui);
    expect(resolveUiTheme(read.project.settings.ui).vars).toEqual(resolveUiTheme(p.settings.ui).vars);
  });

  it('the Settings samples are small projects in the chosen style', () => {
    const menu = themeSampleProject({ theme: 'sport' }, 'menu');
    expect(menu.screen.kind).toBe('overlay');
    expect(menu.project.settings.ui).toEqual({ theme: 'sport' });
    expect(menu.screen.elements.map((e) => e.type)).toEqual(['text', 'text', 'bar', 'button', 'button']);
    const hud = themeSampleProject(undefined, 'hud');
    expect(hud.screen.kind).toBe('hud');
    expect(hud.screen.elements.some((e) => e.type === 'bar') && hud.screen.elements.some((e) => e.type === 'button')).toBe(true);
  });
});

// ---- OverlayLayer on a tiny fake DOM (no jsdom in this project) ----

class FakeStyle {
  [k: string]: unknown;
  setProperty(k: string, v: string) { this[k] = v; }
  removeProperty(k: string) { delete this[k]; }
}
class FakeEl {
  children: FakeEl[] = [];
  style: FakeStyle | Record<string, string>;
  dataset: Record<string, string> = {};
  textContent = '';
  className = '';
  title = '';
  parent: FakeEl | null = null;
  constructor(public tag: string, withSetProperty: boolean) { this.style = withSetProperty ? new FakeStyle() : {}; }
  appendChild(c: FakeEl) { c.parent = this; this.children.push(c); return c; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((x) => x !== this); }
  addEventListener() { /* not needed */ }
  all(): FakeEl[] { return [this, ...this.children.flatMap((c) => c.all())]; }
}

function mount(project: Partial<Project>, screen: Screen, withSetProperty = true) {
  const g = globalThis as unknown as { document?: unknown };
  const prev = g.document;
  g.document = { createElement: (t: string) => new FakeEl(t, withSetProperty) };
  try {
    const container = new FakeEl('div', withSetProperty);
    const layer = new OverlayLayer(container as unknown as HTMLElement, { screens: [screen], variables: [], ...project } as unknown as Project, {
      getVar: () => 50, runActions: () => undefined, assetUrl: async () => undefined,
    });
    layer.show(screen.id);
    return { layer, container, root: layer.root as unknown as FakeEl, restore: () => { g.document = prev; } };
  } catch (e) { g.document = prev; throw e; }
}

describe('UI themes: the overlay layer', () => {
  const screen: Screen = {
    id: 's', name: 'Pause', kind: 'overlay', background: 'rgba(20,22,27,0.7)', elements: [
      { id: 't', type: 'text', text: 'Paused', anchor: 'center', size: 'big', color: '#2A160A' },
      { id: 'b', type: 'button', text: 'Go', anchor: 'center', color: '#2244AA' },
      { id: 'g', type: 'button', text: 'Menu', anchor: 'center', style: 'ghost' },
      { id: 'r', type: 'bar', bind: 'hp', max: 100, anchor: 'center', color: '#FF0000' },
    ],
  };

  it('an old project (no settings.ui) renders clean, with its inline colours as before', () => {
    const m = mount({}, screen);
    try {
      expect(m.root.dataset.mmTheme).toBe('clean');
      expect(m.root.className).toBe('mm-ui');
      const style = m.root.children.find((c) => c.tag === 'style')!;
      expect(style.textContent.startsWith(BASE_CSS)).toBe(true);
      const btn = m.container.all().find((e) => e.tag === 'button')!;
      expect(btn.style.background).toBe('#2244AA');
      expect(btn.style.color).toBe('#FFFFFF');
      expect(btn.dataset.tint).toBe('fill');
      const fill = m.container.all().find((e) => e.tag === 'i')!;
      expect(fill.style.background).toBe('#FF0000');
      // The default dim is the theme's scrim; menus stand on a panel (transparent in clean).
      const bg = m.container.all().find((e) => e.className === 'mm-ov-bg')!;
      expect(bg.dataset.scrim).toBe('');
      expect(m.container.all().some((e) => e.className.includes('mm-panel'))).toBe(true);
      expect((m.root.style as Record<string, string>)['--mm-primary']).toBe('#F2B33D');
    } finally { m.restore(); }
  });

  it('a themed project sets its custom properties and tints through them; switching theme redraws', () => {
    const p = { settings: { ui: { theme: 'neon', accent: '#00FF66' } } } as unknown as Project;
    const m = mount(p, screen);
    try {
      expect(m.root.dataset.mmTheme).toBe('neon');
      expect((m.root.style as Record<string, string>)['--mm-glow']).toBe('#00FF66');
      const style = m.root.children.find((c) => c.tag === 'style')!;
      expect(style.textContent).toContain('.mm-ui[data-mm-theme=neon]');
      let btn = m.container.all().find((e) => e.tag === 'button')!;
      expect(btn.style.background).toBeUndefined();
      expect((btn.style as Record<string, string>)['--c']).toBe('#2244AA');
      expect(m.container.all().find((e) => e.className === 'mm-text')!.dataset.tone).toBe('dark');
      m.layer.setProject({ screens: [screen], variables: [], settings: { ui: { theme: 'clean' } } } as unknown as Project);
      expect(m.root.dataset.mmTheme).toBe('clean');
      btn = m.container.all().find((e) => e.tag === 'button')!;
      expect(btn.style.background).toBe('#2244AA');
      expect((m.root.style as Record<string, string>)['--mm-glow']).toBe('#4C8DFF');
    } finally { m.restore(); }
  });

  it('works on a DOM without CSS custom property support', () => {
    const m = mount({ settings: { ui: { theme: 'retro' } } } as unknown as Project, screen, false);
    try { expect(m.root.dataset.mmTheme).toBe('retro'); } finally { m.restore(); }
  });
});

describe('UI themes: the examples', () => {
  const games: Array<[string, string, UiThemeId]> = [
    ['badminton', 'badmintonProject', 'sport'], ['blockburst', 'blockBurstProject', 'arcade'], ['runner', 'runnerProject', 'candy'],
    ['puzzle', 'puzzleProject', 'candy'], ['grainsort', 'grainSortProject', 'storybook'], ['unscrew', 'unscrewProject', 'candy'],
    ['mergekeep', 'mergeKeepProject', 'storybook'], ['hauntedkeep', 'hauntedKeepProject', 'retro'], ['neonwave', 'neonWaveProject', 'neon'],
    ['dropshot', 'dropShotProject', 'sport'], ['holemuncher', 'holeMuncherProject', 'arcade'], ['lastsquad', 'lastSquadProject', 'arcade'],
  ];
  type Mod = Record<string, () => Project>;
  const load: Record<string, () => Promise<unknown>> = {
    badminton: () => import('@sap/mminer/examples/badminton'), blockburst: () => import('@sap/mminer/examples/blockburst'),
    runner: () => import('@sap/mminer/examples/runner'), puzzle: () => import('@sap/mminer/examples/puzzle'),
    grainsort: () => import('@sap/mminer/examples/grainsort'), unscrew: () => import('@sap/mminer/examples/unscrew'),
    mergekeep: () => import('@sap/mminer/examples/mergekeep'), hauntedkeep: () => import('@sap/mminer/examples/hauntedkeep'),
    neonwave: () => import('@sap/mminer/examples/neonwave'), dropshot: () => import('@sap/mminer/examples/dropshot'),
    holemuncher: () => import('@sap/mminer/examples/holemuncher'), lastsquad: () => import('@sap/mminer/examples/lastsquad'),
  };
  it.each(games)('%s has its own UI style', async (file, fn, theme) => {
    const mod = await load[file]!() as Mod;
    const p = mod[fn]();
    expect(p.settings.ui?.theme).toBe(theme);
    const t = resolveUiTheme(p.settings.ui);
    for (const k of ['primary', 'accent', 'panel'] as const) { const v = p.settings.ui?.[k]; if (v) expect(v).toMatch(/^#[0-9A-F]{6}$/i); }
    expect(t.id).toBe(theme);
  });
});
