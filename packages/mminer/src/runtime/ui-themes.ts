/**
 * The game's own UI style (project.settings.ui): eight presets for the HUD, menus, buttons, bars and
 * floating text of a game, plus per-game overrides (primary, accent, text, panel, radius, font).
 *
 * A theme is CSS custom properties on the overlay root plus a block of rules scoped to
 * `.mm-ui[data-mm-theme=<id>]`. Everything works offline: system font stacks, and one embedded
 * pixel font (src/runtime/fonts/pixel-font.ts, ~2.6 KB) for 'retro'. Missing ui = 'clean', which is
 * exactly the look games had before themes.
 */
import type { UiTheme, UiThemeId } from '../core/schema';
import { PIXEL_FONT_FAMILY, PIXEL_FONT_URL } from './fonts/pixel-font';

export const UI_THEME_IDS: UiThemeId[] = ['clean', 'arcade', 'neon', 'candy', 'retro', 'storybook', 'noir', 'sport'];

/** Font stacks a game can pick by key in `ui.font` (anything else is used as a family name, then the theme's). */
export const UI_FONTS: Record<string, { label: string; stack: string }> = {
  system: { label: 'Clean sans', stack: "Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif" },
  grotesk: { label: 'Grotesk', stack: "'Space Grotesk',Inter,system-ui,sans-serif" },
  heavy: { label: 'Heavy', stack: "'Arial Black','Segoe UI Black','Helvetica Neue',system-ui,sans-serif" },
  rounded: { label: 'Rounded', stack: "ui-rounded,'SF Pro Rounded','Arial Rounded MT Bold','Varela Round',Nunito,Quicksand,'Segoe UI',system-ui,sans-serif" },
  serif: { label: 'Book serif', stack: "'Iowan Old Style','Palatino Linotype',Palatino,'Book Antiqua',Georgia,serif" },
  didone: { label: 'Fashion serif', stack: "Didot,'Bodoni 72','Bodoni MT','Playfair Display',Georgia,'Times New Roman',serif" },
  condensed: { label: 'Condensed', stack: "Bahnschrift,'DIN Condensed','DIN Alternate','Roboto Condensed','Arial Narrow',sans-serif-condensed,'Helvetica Neue',sans-serif" },
  pixel: { label: 'Pixel', stack: `'${PIXEL_FONT_FAMILY}','Courier New',ui-monospace,monospace` },
  mono: { label: 'Mono', stack: "ui-monospace,SFMono-Regular,Menlo,Consolas,'Courier New',monospace" },
};

/** How floating text (popText) is drawn on its canvas in a theme. */
export interface PopStyle {
  family: string;
  weight: number;
  italic: boolean;
  upper: boolean;
  /** Outline colour and width (fraction of the font size). */
  stroke: string;
  strokeWidth: number;
  /** Soft glow around the letters: a colour, 'self' (the text's own colour) or '' for none. */
  glow: string;
  /** Hard drop below the letters ('' for none). */
  drop: string;
  /** Colour when the caller gives none. */
  color: string;
}

export interface UiPreset {
  id: UiThemeId;
  name: string;
  blurb: string;
  /** CSS custom properties without the `--mm-` prefix. `bar` and `glow` may say 'primary' or 'accent'. */
  vars: Record<string, string>;
  /** Extra rules; `&` stands for the scoped root `.mm-ui[data-mm-theme=<id>]`. */
  css: string;
  pop: PopStyle;
  /** Needs the embedded pixel font. */
  pixel?: boolean;
}

const CLEAN_SHADOW = '0 1px 2px rgba(0,0,0,.7),0 0 10px rgba(0,0,0,.45)';

/** The 'clean' values: the look every game had before themes (also the fallbacks in the base CSS). */
const BASE_VARS: Record<string, string> = {
  font: 'Inter,system-ui,sans-serif',
  head: "'Space Grotesk',Inter,sans-serif",
  'btn-font': 'Inter,system-ui,sans-serif',
  text: '#F2F3F5',
  primary: '#F2B33D',
  'on-primary': '#14161B',
  accent: '#4C8DFF',
  glow: 'accent',
  bar: 'primary',
  ink: '#14161B',
  radius: '12px',
  'body-w': '600', 'small-w': '500', 'head-w': '700', 'btn-w': '600',
  'body-ls': 'normal', 'head-ls': 'normal', 'btn-ls': 'normal',
  'body-tt': 'none', 'head-tt': 'none', 'btn-tt': 'none', 'head-style': 'normal',
  shadow: CLEAN_SHADOW,
  'head-shadow': CLEAN_SHADOW,
  // Texts the game colours dark (on a light scene) get a light halo instead (not in 'clean').
  'shadow-dark': '0 1px 0 rgba(255,255,255,.6),0 0 8px rgba(255,255,255,.45)',
  'head-shadow-dark': '0 2px 0 rgba(255,255,255,.6),0 0 14px rgba(255,255,255,.5)',
  'fs-small': '12px', fs: '16px', 'fs-big': '26px', 'fs-huge': '44px', 'btn-fs': '15px',
  nums: 'normal',
  'chip-bg': 'rgba(20,22,27,.65)', 'chip-text': '#F2F3F5', 'chip-line': 'rgba(255,255,255,.18)',
  'ghost-line': '#363B46', 'ghost-fill': 'transparent',
  track: 'rgba(255,255,255,.2)', 'bar-h': '10px', 'bar-r': '5px',
  panel: 'transparent', 'panel-text': 'inherit', 'panel-pad': '0', 'panel-r': '0', 'panel-w': 'auto', 'panel-align': 'auto', 'huge-lh': 'normal',
  scrim: 'rgba(20,22,27,0.7)', 'scrim-filter': 'none',
};

const outline = (c: string, w: number, drop = 0) => {
  const d = (w * 0.72).toFixed(1);
  const s = [`${w}px 0 0 ${c}`, `-${w}px 0 0 ${c}`, `0 ${w}px 0 ${c}`, `0 -${w}px 0 ${c}`, `${d}px ${d}px 0 ${c}`, `-${d}px ${d}px 0 ${c}`, `${d}px -${d}px 0 ${c}`, `-${d}px -${d}px 0 ${c}`];
  if (drop) s.push(`0 ${w + drop}px 0 ${c}`);
  return s.join(',');
};

const HAND = '255px 18px 225px 18px/18px 225px 18px 255px';
const STEP = (s: number) => `polygon(0 ${s}px,${s}px ${s}px,${s}px 0,calc(100% - ${s}px) 0,calc(100% - ${s}px) ${s}px,100% ${s}px,100% calc(100% - ${s}px),calc(100% - ${s}px) calc(100% - ${s}px),calc(100% - ${s}px) 100%,${s}px 100%,${s}px calc(100% - ${s}px),0 calc(100% - ${s}px))`;

export const UI_PRESETS: Record<UiThemeId, UiPreset> = {
  clean: {
    id: 'clean', name: 'Clean', blurb: 'Calm, modern, out of the way',
    vars: {},
    css: `
& .mm-ov[data-kind=hud] [data-anchor=top] .mm-btn[data-tint=fill]{border:1px solid transparent}`,
    pop: { family: "'Space Grotesk', Inter, system-ui, sans-serif", weight: 800, italic: false, upper: false, stroke: 'rgba(20,22,27,0.85)', strokeWidth: 0.16, glow: '', drop: '', color: '#FFFFFF' },
  },

  arcade: {
    id: 'arcade', name: 'Arcade', blurb: 'Chunky buttons, fat outlines, big numbers',
    vars: {
      font: UI_FONTS.heavy.stack, head: UI_FONTS.heavy.stack, 'btn-font': UI_FONTS.heavy.stack,
      text: '#FFFFFF', primary: '#FFC21A', 'on-primary': '#FFFFFF', accent: '#2FD3FF', ink: '#1E1240', bar: 'accent', 'ghost-fill': '#33227A',
      radius: '16px', 'body-w': '900', 'small-w': '800', 'head-w': '900', 'btn-w': '900',
      'head-tt': 'uppercase', 'btn-tt': 'uppercase', 'head-ls': '.02em', 'btn-ls': '.03em',
      shadow: outline('#1E1240', 2, 2), 'head-shadow': outline('#1E1240', 3, 4),
      'shadow-dark': `${outline('#FFFFFF', 2)},0 4px 0 rgba(30,18,64,.3)`, 'head-shadow-dark': `${outline('#FFFFFF', 3)},0 7px 0 rgba(30,18,64,.28)`,
      'fs-big': '30px', 'fs-huge': '50px', 'btn-fs': '18px', nums: 'tabular-nums',
      'chip-bg': 'rgba(30,18,64,.78)', 'chip-text': '#FFFFFF', 'chip-line': '#1E1240',
      track: 'rgba(30,18,64,.72)', 'bar-h': '18px', 'bar-r': '10px',
      panel: 'linear-gradient(180deg,#5B3CC4 0%,#3A2391 55%,#2A1870 100%)', 'panel-text': '#FFFFFF', 'panel-pad': '22px 20px 24px', 'panel-r': '26px', 'panel-w': 'min(84vw,330px)', 'panel-align': 'center', 'huge-lh': '1.05',
      scrim: 'radial-gradient(circle at 50% 45%,rgba(40,24,90,.55),rgba(12,6,34,.88))',
    },
    css: `
& .mm-ov .mm-btn{position:relative;border:3px solid var(--mm-ink);text-shadow:${outline('var(--mm-ink)', 2, 1)};color:#fff;
  background:linear-gradient(180deg,color-mix(in srgb,var(--bc) 62%,#fff) 0%,var(--bc) 46%,color-mix(in srgb,var(--bc) 78%,#000) 100%);
  box-shadow:0 6px 0 var(--mm-ink),inset 0 -5px 0 rgba(0,0,0,.2),inset 0 3px 0 rgba(255,255,255,.5);transition:transform .07s,box-shadow .07s;margin-bottom:6px}
& .mm-ov .mm-btn:active{transform:translateY(5px);box-shadow:0 1px 0 var(--mm-ink),inset 0 -3px 0 rgba(0,0,0,.2),inset 0 3px 0 rgba(255,255,255,.4)}
& .mm-ov .mm-btn[data-style=ghost]{background:linear-gradient(180deg,rgba(255,255,255,.2),rgba(255,255,255,0)),var(--mm-ghost-fill);color:#fff}
& .mm-ov .mm-btn[data-style=ghost][data-tint]{color:var(--c)}
& .mm-ov[data-kind=hud] [data-anchor=top] .mm-btn:not([data-tint=fill]){background:var(--mm-chip-bg);border:3px solid var(--mm-ink);color:#fff;box-shadow:0 4px 0 var(--mm-ink),inset 0 2px 0 rgba(255,255,255,.18);border-radius:14px;margin-bottom:4px}
& .mm-ov[data-kind=hud] [data-anchor=top] .mm-btn[data-tint=line]{color:var(--c)}
& .mm-ov .mm-bar{border:3px solid var(--mm-ink);box-shadow:0 3px 0 var(--mm-ink)}
& .mm-ov .mm-bar i{background:linear-gradient(180deg,rgba(255,255,255,.5) 0 34%,rgba(255,255,255,0) 34%),var(--bf,var(--mm-bar));border-radius:6px}
& .mm-ov .mm-text[data-size=huge]{color:var(--mm-title,inherit)}
& .mm-panel{border:4px solid var(--mm-ink);box-shadow:0 8px 0 var(--mm-ink),inset 0 3px 0 rgba(255,255,255,.25),0 22px 40px rgba(0,0,0,.4);animation:mm-arcade-in .32s cubic-bezier(.3,1.5,.5,1) both}
@keyframes mm-arcade-in{from{transform:scale(.82)}to{transform:none}}`,
    pop: { family: UI_FONTS.heavy.stack, weight: 900, italic: false, upper: true, stroke: '#1E1240', strokeWidth: 0.22, glow: '', drop: '#1E1240', color: '#FFE14A' },
  },

  neon: {
    id: 'neon', name: 'Neon', blurb: 'Glowing outlines on the dark',
    vars: {
      font: "'Segoe UI','Helvetica Neue',system-ui,-apple-system,sans-serif", head: "'Segoe UI','Helvetica Neue',system-ui,-apple-system,sans-serif",
      'btn-font': "'Segoe UI','Helvetica Neue',system-ui,-apple-system,sans-serif",
      text: '#F2FCFF', primary: '#FF2E97', 'on-primary': '#FFFFFF', accent: '#00E5FF', ink: '#0A0418', glow: 'accent', bar: 'accent',
      radius: '14px', 'body-w': '600', 'small-w': '600', 'head-w': '300', 'btn-w': '600',
      'body-tt': 'uppercase', 'head-tt': 'uppercase', 'btn-tt': 'uppercase', 'body-ls': '.12em', 'small-ls': '.06em', 'head-ls': '.16em', 'btn-ls': '.2em',
      shadow: '0 0 2px rgba(255,255,255,.9),0 0 8px var(--mm-glow),0 0 18px var(--mm-glow)',
      'head-shadow': '0 0 2px #fff,0 0 10px var(--mm-glow),0 0 24px var(--mm-glow),0 0 44px var(--mm-glow)',
      'fs-small': '11px', fs: '15px', 'fs-big': '28px', 'fs-huge': '46px', 'btn-fs': '14px', nums: 'tabular-nums',
      'chip-bg': 'rgba(10,4,24,.55)', 'chip-text': '#F2FCFF', 'chip-line': 'var(--mm-glow)',
      track: 'rgba(255,255,255,.08)', 'bar-h': '8px', 'bar-r': '4px',
      panel: 'rgba(12,4,28,.72)', 'panel-text': '#F2FCFF', 'panel-pad': '24px 20px', 'panel-r': '20px', 'panel-w': 'min(84vw,320px)', 'panel-align': 'center', 'huge-lh': '1.05',
      scrim: 'rgba(8,2,20,.55)', 'scrim-filter': 'blur(5px) saturate(1.3)',
    },
    css: `
& .mm-ov .mm-btn{background:color-mix(in srgb,var(--bc) 14%,rgba(8,2,20,.55));border:2px solid var(--bc);color:#fff;
  text-shadow:0 0 6px var(--bc),0 0 14px var(--bc);box-shadow:0 0 10px var(--bc),0 0 26px color-mix(in srgb,var(--bc) 45%,transparent),inset 0 0 14px color-mix(in srgb,var(--bc) 45%,transparent);
  transition:background .12s,box-shadow .12s,transform .12s}
& .mm-ov .mm-btn:active{background:color-mix(in srgb,var(--bc) 50%,transparent);box-shadow:0 0 18px var(--bc),0 0 44px var(--bc),inset 0 0 22px var(--bc);transform:scale(.97)}
& .mm-ov .mm-btn[data-style=ghost]{--bc:var(--mm-glow);background:rgba(8,2,20,.45)}
& .mm-ov .mm-btn[data-style=ghost][data-tint]{--bc:var(--c);color:#fff}
& .mm-ov[data-kind=hud] [data-anchor=top] .mm-btn:not([data-tint=fill]){--bc:var(--mm-glow);background:var(--mm-chip-bg);border:1.5px solid var(--bc);color:#fff;box-shadow:0 0 8px var(--bc),inset 0 0 8px color-mix(in srgb,var(--bc) 40%,transparent)}
& .mm-ov[data-kind=hud] [data-anchor=top] .mm-btn[data-tint=line]{--bc:var(--c)}
& .mm-ov .mm-bar{overflow:visible;border:1px solid color-mix(in srgb,var(--mm-glow) 55%,transparent)}
& .mm-ov .mm-bar i{border-radius:4px;background:var(--bf,var(--mm-bar));box-shadow:0 0 8px var(--bf,var(--mm-bar)),0 0 18px var(--bf,var(--mm-bar))}
& .mm-panel{border:1.5px solid color-mix(in srgb,var(--mm-primary) 80%,#fff);box-shadow:0 0 18px color-mix(in srgb,var(--mm-primary) 60%,transparent),inset 0 0 22px color-mix(in srgb,var(--mm-primary) 25%,transparent);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);animation:mm-neon-in .5s steps(1) both}
@keyframes mm-neon-in{0%{opacity:.55}12%{opacity:1}18%{opacity:.6}30%{opacity:1}36%{opacity:.75}44%,100%{opacity:1}}`,
    pop: { family: "'Segoe UI','Helvetica Neue',system-ui,sans-serif", weight: 700, italic: false, upper: true, stroke: 'rgba(255,255,255,0.95)', strokeWidth: 0.05, glow: 'self', drop: '', color: '#7FF6FF' },
  },

  candy: {
    id: 'candy', name: 'Candy', blurb: 'Jelly pills, soft and sweet',
    vars: {
      font: UI_FONTS.rounded.stack, head: UI_FONTS.rounded.stack, 'btn-font': UI_FONTS.rounded.stack,
      text: '#FFFFFF', primary: '#FF5FA2', 'on-primary': '#FFFFFF', accent: '#FFD84D', ink: '#7A2E6B', bar: 'accent',
      radius: '999px', 'body-w': '800', 'small-w': '700', 'head-w': '900', 'btn-w': '900', 'btn-ls': '.02em',
      shadow: '0 2px 0 rgba(122,46,107,.75),0 3px 8px rgba(122,46,107,.45)', 'head-shadow': `${outline('#7A2E6B', 2.5, 3)},0 8px 14px rgba(122,46,107,.4)`,
      'shadow-dark': `${outline('#FFFFFF', 1.5)},0 3px 6px rgba(122,46,107,.3)`, 'head-shadow-dark': `${outline('#FFFFFF', 3, 3)},0 8px 14px rgba(122,46,107,.3)`,
      'fs-big': '30px', 'fs-huge': '50px', 'btn-fs': '18px', nums: 'tabular-nums',
      'chip-bg': 'rgba(255,255,255,.94)', 'chip-text': '#7A2E6B', 'chip-line': 'transparent',
      track: 'rgba(122,46,107,.35)', 'bar-h': '18px', 'bar-r': '999px',
      panel: 'linear-gradient(180deg,#FFF6FB 0%,#FFE1F0 100%)', 'panel-text': '#7A2E6B', 'panel-pad': '24px 22px', 'panel-r': '32px', 'panel-w': 'min(84vw,320px)', 'panel-align': 'center', 'huge-lh': '1.05',
      scrim: 'rgba(90,24,80,.42)', 'scrim-filter': 'blur(6px)',
    },
    css: `
& .mm-ov .mm-btn{position:relative;overflow:hidden;color:#fff;text-shadow:0 2px 0 color-mix(in srgb,var(--bc) 55%,#000);
  background:linear-gradient(180deg,color-mix(in srgb,var(--bc) 55%,#fff) 0%,var(--bc) 50%,color-mix(in srgb,var(--bc) 86%,#000) 100%);
  box-shadow:0 5px 0 color-mix(in srgb,var(--bc) 58%,#000),0 9px 16px rgba(80,20,70,.3);transition:transform .22s cubic-bezier(.3,1.8,.5,1);margin-bottom:5px}
& .mm-ov .mm-btn::before{content:'';position:absolute;left:12%;right:12%;top:3px;height:42%;border-radius:999px;background:linear-gradient(rgba(255,255,255,.75),rgba(255,255,255,.08));pointer-events:none}
& .mm-ov .mm-btn:active{transform:translateY(3px) scale(1.05,.9);transition-duration:.06s}
& .mm-ov .mm-btn[data-style=ghost]{--bc:#FFFFFF;color:#7A2E6B;text-shadow:none}
& .mm-ov .mm-btn[data-style=ghost][data-tint]{color:var(--c)}
& .mm-ov[data-kind=hud] [data-anchor=top] .mm-btn:not([data-tint=fill]){--bc:#FFFFFF;color:var(--mm-chip-text);text-shadow:none;box-shadow:0 4px 0 rgba(122,46,107,.35);margin-bottom:4px}
& .mm-ov[data-kind=hud] [data-anchor=top] .mm-btn[data-tint=line]{color:var(--c)}
& .mm-ov .mm-bar{border:3px solid #fff;box-shadow:0 3px 0 rgba(122,46,107,.35),inset 0 2px 4px rgba(0,0,0,.2)}
& .mm-ov .mm-bar i{border-radius:999px;background:linear-gradient(180deg,rgba(255,255,255,.55) 0 32%,rgba(255,255,255,0) 32%),repeating-linear-gradient(-45deg,rgba(255,255,255,.22) 0 7px,rgba(255,255,255,0) 7px 14px),var(--bf,var(--mm-bar))}
& .mm-ov .mm-slot .mm-text{background:rgba(122,46,107,.42);padding:4px 14px;border-radius:999px;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}
& .mm-ov .mm-slot .mm-text[data-size=huge],& .mm-ov .mm-slot .mm-text[data-size=big]{background:none;padding:0;backdrop-filter:none;-webkit-backdrop-filter:none}
& .mm-ov .mm-slot .mm-text[data-tone=dark]:not([data-size=huge]):not([data-size=big]){background:rgba(255,255,255,.75)}
& .mm-panel{border:4px solid #fff;box-shadow:0 10px 0 rgba(122,46,107,.35),0 22px 44px rgba(60,10,50,.35);animation:mm-candy-in .45s cubic-bezier(.3,1.7,.5,1) both}
& .mm-panel .mm-text{text-shadow:none}
& .mm-panel .mm-text[data-size=big],& .mm-panel .mm-text[data-size=huge]{color:#FF5FA2;text-shadow:0 3px 0 rgba(122,46,107,.25)}
@keyframes mm-candy-in{0%{transform:scale(.78) rotate(-3deg)}100%{transform:none}}`,
    pop: { family: UI_FONTS.rounded.stack, weight: 900, italic: false, upper: false, stroke: '#FFFFFF', strokeWidth: 0.2, glow: '', drop: 'rgba(122,46,107,0.55)', color: '#FF5FA2' },
  },

  retro: {
    id: 'retro', name: 'Retro', blurb: '8-bit pixels, stepped corners',
    pixel: true,
    vars: {
      font: UI_FONTS.pixel.stack, head: UI_FONTS.pixel.stack, 'btn-font': UI_FONTS.pixel.stack,
      text: '#FFFFFF', primary: '#E43B44', 'on-primary': '#FFFFFF', accent: '#FEE761', ink: '#000000', bar: 'accent',
      radius: '0px', 'body-w': '400', 'small-w': '400', 'head-w': '400', 'btn-w': '400',
      'body-tt': 'uppercase', 'head-tt': 'uppercase', 'btn-tt': 'uppercase', 'body-ls': '0', 'head-ls': '0', 'btn-ls': '0',
      shadow: '2px 2px 0 #000', 'head-shadow': '4px 4px 0 #000', nums: 'normal',
      'shadow-dark': '2px 2px 0 rgba(255,255,255,.7)', 'head-shadow-dark': '4px 4px 0 rgba(255,255,255,.7)',
      'fs-small': '12px', fs: '16px', 'fs-big': '24px', 'fs-huge': '40px', 'btn-fs': '16px',
      'chip-bg': 'rgba(0,0,0,.72)', 'chip-text': '#FFFFFF', 'chip-line': '#FFFFFF',
      track: '#000000', 'bar-h': '16px', 'bar-r': '0',
      panel: '#181425', 'panel-text': '#FFFFFF', 'panel-pad': '22px 20px', 'panel-r': '0', 'panel-w': 'min(84vw,320px)', 'panel-align': 'center', 'huge-lh': '1.05',
      scrim: 'repeating-linear-gradient(0deg,rgba(0,0,0,.28) 0 2px,rgba(0,0,0,0) 2px 4px),rgba(16,12,32,.72)',
    },
    css: `
& .mm-ov{font-synthesis:none;-webkit-font-smoothing:none}
& .mm-ov .mm-btn{clip-path:${STEP(4)};background:var(--bc);color:var(--bt);text-shadow:2px 2px 0 rgba(0,0,0,.45);
  box-shadow:inset -4px -4px 0 rgba(0,0,0,.38),inset 4px 4px 0 rgba(255,255,255,.32);transition:none}
& .mm-ov .mm-btn:active{transform:translate(2px,2px);box-shadow:inset 4px 4px 0 rgba(0,0,0,.38),inset -4px -4px 0 rgba(255,255,255,.18)}
& .mm-ov .mm-btn[data-style=ghost]{background:rgba(0,0,0,.6);border:0;color:var(--lt);box-shadow:inset 0 0 0 3px var(--mm-text)}
& .mm-ov .mm-btn[data-style=ghost][data-tint]{box-shadow:inset 0 0 0 3px var(--c)}
& .mm-ov .mm-btn[data-style=ghost]:active{box-shadow:inset 0 0 0 3px var(--mm-accent);color:var(--mm-accent)}
& .mm-ov[data-kind=hud] [data-anchor=top] .mm-btn:not([data-tint=fill]){background:var(--mm-chip-bg);border:0;color:#fff;box-shadow:inset 0 0 0 3px var(--mm-chip-line)}
& .mm-ov[data-kind=hud] [data-anchor=top] .mm-btn[data-tint=line]{color:var(--c);box-shadow:inset 0 0 0 3px var(--c)}
& .mm-ov .mm-bar{border:3px solid #fff;padding:2px;box-shadow:3px 3px 0 #000;box-sizing:content-box}
& .mm-ov .mm-bar i{background:repeating-linear-gradient(90deg,var(--bf,var(--mm-bar)) 0 8px,rgba(0,0,0,0) 8px 10px);transition:width .2s steps(4)}
& .mm-panel{border:4px solid #fff;box-shadow:0 0 0 4px #000,8px 8px 0 4px rgba(0,0,0,.5);animation:mm-retro-in .24s steps(3) both}
@keyframes mm-retro-in{from{transform:translateY(16px)}to{transform:none}}`,
    pop: { family: UI_FONTS.pixel.stack, weight: 400, italic: false, upper: true, stroke: '#000000', strokeWidth: 0.12, glow: '', drop: '#000000', color: '#FEE761' },
  },

  storybook: {
    id: 'storybook', name: 'Storybook', blurb: 'Paper, ink and a serif',
    vars: {
      font: UI_FONTS.serif.stack, head: UI_FONTS.serif.stack, 'btn-font': UI_FONTS.serif.stack,
      text: '#FFF8E7', primary: '#D9573B', 'on-primary': '#FFF8E7', accent: '#F2C14E', ink: '#3B2A1A', bar: 'primary',
      radius: HAND, 'body-w': '700', 'small-w': '600', 'head-w': '700', 'btn-w': '700', 'head-style': 'italic', 'btn-ls': '.01em',
      shadow: `${outline('#3B2A1A', 1.5)},0 2px 8px rgba(59,42,26,.6)`, 'head-shadow': `${outline('#3B2A1A', 2.5, 2)},0 6px 14px rgba(59,42,26,.45)`,
      'shadow-dark': `${outline('#FFF8E7', 1.5)}`, 'head-shadow-dark': `${outline('#FFF8E7', 2.5, 2)}`,
      'fs-small': '13px', fs: '17px', 'fs-big': '30px', 'fs-huge': '50px', 'btn-fs': '18px', nums: 'lining-nums',
      'chip-bg': '#F6ECD6', 'chip-text': '#3B2A1A', 'chip-line': '#3B2A1A',
      track: '#F6ECD6', 'bar-h': '14px', 'bar-r': '9px 14px 8px 12px',
      panel: 'radial-gradient(ellipse at 30% 18%,#FFFBEF 0%,#F6E8C9 62%,#EBD5AA 100%)', 'panel-text': '#3B2A1A', 'panel-pad': '24px 22px', 'panel-r': '22px 34px 26px 30px/30px 24px 34px 22px', 'panel-w': 'min(84vw,330px)', 'panel-align': 'center', 'huge-lh': '1.05',
      scrim: 'radial-gradient(circle at 50% 45%,rgba(60,40,18,.3),rgba(40,26,12,.72))',
    },
    css: `
& .mm-ov .mm-btn{border:2.5px solid var(--mm-ink);font-style:italic;color:var(--bt);text-shadow:0 1px 0 rgba(59,42,26,.4);
  background:radial-gradient(ellipse at 30% 20%,rgba(255,255,255,.28),rgba(255,255,255,0) 60%),var(--bc);box-shadow:3px 4px 0 var(--mm-ink);transition:transform .1s,box-shadow .1s}
& .mm-ov .mm-btn:active{transform:translate(2px,3px) rotate(-1deg);box-shadow:1px 1px 0 var(--mm-ink)}
& .mm-ov .mm-btn[data-style=ghost]{--bc:#F6ECD6;color:var(--mm-ink);text-shadow:none;border-color:var(--mm-ink)}
& .mm-ov .mm-btn[data-style=ghost][data-tint]{color:var(--c);border-color:var(--c)}
& .mm-ov[data-kind=hud] [data-anchor=top] .mm-btn:not([data-tint=fill]){--bc:var(--mm-chip-bg);color:var(--mm-chip-text);text-shadow:none;box-shadow:2px 3px 0 var(--mm-ink)}
& .mm-ov[data-kind=hud] [data-anchor=top] .mm-btn[data-tint=line]{color:var(--c)}
& .mm-ov .mm-bar{border:2.5px solid var(--mm-ink);box-shadow:2px 3px 0 var(--mm-ink)}
& .mm-ov .mm-bar i{background:repeating-linear-gradient(-60deg,rgba(59,42,26,.2) 0 2px,rgba(0,0,0,0) 2px 7px),var(--bf,var(--mm-bar))}
& .mm-panel{border:3px solid var(--mm-ink);box-shadow:6px 8px 0 rgba(59,42,26,.45);animation:mm-book-in .4s cubic-bezier(.2,1.3,.4,1) both}
& .mm-panel .mm-text{text-shadow:none}
& .mm-panel .mm-text[data-size=big],& .mm-panel .mm-text[data-size=huge]{color:var(--mm-primary)}
@keyframes mm-book-in{from{transform:translateY(18px) rotate(-2deg)}to{transform:none}}`,
    pop: { family: UI_FONTS.serif.stack, weight: 700, italic: true, upper: false, stroke: '#3B2A1A', strokeWidth: 0.16, glow: '', drop: '', color: '#FFF1C9' },
  },

  noir: {
    id: 'noir', name: 'Noir', blurb: 'Black, white and one red line',
    vars: {
      font: "'Helvetica Neue',Helvetica,Arial,system-ui,sans-serif", head: UI_FONTS.didone.stack, 'btn-font': "'Helvetica Neue',Helvetica,Arial,system-ui,sans-serif",
      text: '#F5F5F0', primary: '#F5F5F0', 'on-primary': '#0A0A0A', accent: '#E03A3A', ink: '#0A0A0A', bar: 'accent',
      radius: '0px', 'body-w': '500', 'small-w': '500', 'head-w': '400', 'btn-w': '600',
      'body-tt': 'uppercase', 'head-tt': 'uppercase', 'btn-tt': 'uppercase', 'body-ls': '.16em', 'head-ls': '.2em', 'btn-ls': '.28em',
      shadow: '0 1px 2px rgba(0,0,0,.8),0 0 14px rgba(0,0,0,.6)', 'head-shadow': '0 2px 18px rgba(0,0,0,.7)',
      'fs-small': '10px', fs: '13px', 'fs-big': '28px', 'fs-huge': '44px', 'btn-fs': '12px', nums: 'tabular-nums',
      'chip-bg': 'rgba(10,10,10,.45)', 'chip-text': '#F5F5F0', 'chip-line': 'rgba(245,245,240,.5)',
      track: 'rgba(245,245,240,.2)', 'bar-h': '3px', 'bar-r': '0',
      panel: 'rgba(8,8,8,.9)', 'panel-text': '#F5F5F0', 'panel-pad': '30px 24px', 'panel-r': '0', 'panel-w': 'min(84vw,320px)', 'panel-align': 'center', 'huge-lh': '1.05',
      scrim: 'rgba(0,0,0,.66)', 'scrim-filter': 'grayscale(1) blur(3px)',
    },
    css: `
& .mm-ov .mm-btn{min-height:50px;background:var(--bc);color:var(--bt);border:1px solid var(--bc);transition:background .2s,color .2s,letter-spacing .2s}
& .mm-ov .mm-btn:active{background:transparent;color:var(--bc);letter-spacing:.34em}
& .mm-ov .mm-btn[data-style=ghost]{background:transparent;color:var(--lt);border:1px solid color-mix(in srgb,var(--lt) 55%,transparent)}
& .mm-ov .mm-btn[data-style=ghost]:active{background:var(--lt);color:#0A0A0A}
& .mm-ov[data-kind=hud] [data-anchor=top] .mm-btn:not([data-tint=fill]){background:var(--mm-chip-bg);color:var(--mm-chip-text);border:1px solid var(--mm-chip-line)}
& .mm-ov[data-kind=hud] [data-anchor=top] .mm-btn[data-tint=line]{color:var(--c);border-color:var(--c)}
& .mm-ov .mm-text[data-size=huge]::after,& .mm-ov .mm-text[data-size=big]::after{content:'';display:block;width:34px;height:2px;margin:12px auto 0;background:var(--mm-accent);box-shadow:none}
& .mm-ov .mm-slot .mm-text[data-size=big]::after{display:none}
& .mm-ov .mm-bar i{background:var(--bf,var(--mm-bar))}
& .mm-panel{border-top:1px solid rgba(245,245,240,.35);border-bottom:1px solid rgba(245,245,240,.35);box-shadow:0 30px 60px rgba(0,0,0,.6);animation:mm-noir-in .5s ease-out both}
@keyframes mm-noir-in{from{opacity:.6;transform:translateY(8px)}to{opacity:1;transform:none}}`,
    pop: { family: UI_FONTS.didone.stack, weight: 400, italic: false, upper: true, stroke: 'rgba(0,0,0,0.85)', strokeWidth: 0.1, glow: '', drop: '', color: '#F5F5F0' },
  },

  sport: {
    id: 'sport', name: 'Sport', blurb: 'Broadcast scoreboard, slanted and fast',
    vars: {
      font: UI_FONTS.condensed.stack, head: UI_FONTS.condensed.stack, 'btn-font': UI_FONTS.condensed.stack,
      text: '#FFFFFF', primary: '#FFCC00', 'on-primary': '#0B1B3A', accent: '#1F8BFF', ink: '#0B1B3A', bar: 'primary',
      radius: '4px', 'body-w': '700', 'small-w': '700', 'head-w': '800', 'btn-w': '800', 'head-style': 'italic',
      'body-tt': 'uppercase', 'head-tt': 'uppercase', 'btn-tt': 'uppercase', 'body-ls': '.03em', 'head-ls': '.01em', 'btn-ls': '.06em',
      shadow: '0 2px 0 rgba(0,0,0,.45),0 0 8px rgba(0,0,0,.35)', 'head-shadow': '0 3px 0 #0B1B3A,0 6px 18px rgba(0,0,0,.45)',
      'fs-small': '12px', fs: '17px', 'fs-big': '30px', 'fs-huge': '52px', 'btn-fs': '18px', nums: 'tabular-nums',
      'chip-bg': 'linear-gradient(180deg,#1A3570,#0B1B3A)', 'chip-text': '#FFFFFF', 'chip-line': 'rgba(255,255,255,.25)',
      track: 'rgba(11,27,58,.78)', 'bar-h': '12px', 'bar-r': '2px',
      panel: 'linear-gradient(160deg,#1C3A7A 0%,#0B1B3A 72%)', 'panel-text': '#FFFFFF', 'panel-pad': '22px 20px 24px', 'panel-r': '6px', 'panel-w': 'min(84vw,330px)', 'panel-align': 'center', 'huge-lh': '1.05',
      scrim: 'linear-gradient(180deg,rgba(11,27,58,.45),rgba(6,14,32,.85))',
    },
    css: `
& .mm-ov{font-stretch:condensed}
& .mm-ov .mm-btn{font-style:italic;transform:skewX(-10deg);background:linear-gradient(180deg,color-mix(in srgb,var(--bc) 78%,#fff) 0%,var(--bc) 55%,color-mix(in srgb,var(--bc) 85%,#000) 100%);
  color:var(--bt);box-shadow:inset 6px 0 0 var(--mm-accent),0 4px 0 rgba(0,0,0,.35),0 10px 18px rgba(0,0,0,.25);transition:transform .08s,box-shadow .08s}
& .mm-ov .mm-btn:active{transform:skewX(-10deg) translateY(3px) scale(.98);box-shadow:inset 10px 0 0 var(--mm-accent),0 1px 0 rgba(0,0,0,.35)}
& .mm-ov .mm-btn[data-style=ghost]{background:rgba(11,27,58,.78);color:var(--lt);border:2px solid rgba(255,255,255,.85);box-shadow:inset 6px 0 0 var(--mm-accent)}
& .mm-ov .mm-btn[data-style=ghost][data-tint]{border-color:var(--c)}
& .mm-ov[data-kind=hud] [data-anchor=top] .mm-btn:not([data-tint=fill]){background:var(--mm-chip-bg);color:var(--mm-chip-text);border:1px solid var(--mm-chip-line);box-shadow:inset 4px 0 0 var(--mm-accent)}
& .mm-ov[data-kind=hud] [data-anchor=top] .mm-btn[data-tint=line]{color:var(--c);border-color:var(--c)}
& .mm-ov .mm-slot .mm-text{background:linear-gradient(180deg,#1A3570,#0B1B3A);padding:3px 12px 4px;border-radius:3px;transform:skewX(-10deg);box-shadow:inset 0 -3px 0 var(--mm-primary),0 4px 10px rgba(0,0,0,.3);text-shadow:none;max-width:100%}
& .mm-ov .mm-slot .mm-text[data-size=huge]{background:none;box-shadow:none;transform:none;padding:0;text-shadow:var(--mm-head-shadow)}
& .mm-ov .mm-slot .mm-text[data-tone=dark]:not([data-size=huge]){background:linear-gradient(180deg,#FFFFFF,#DDE5F2);text-shadow:none}
& .mm-ov .mm-bar{transform:skewX(-14deg);border:2px solid rgba(255,255,255,.9);box-shadow:0 3px 8px rgba(0,0,0,.35)}
& .mm-ov .mm-bar i{background:repeating-linear-gradient(-60deg,rgba(255,255,255,.18) 0 5px,rgba(255,255,255,0) 5px 10px),var(--bf,var(--mm-bar))}
& .mm-panel{border-top:6px solid var(--mm-primary);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12),0 16px 36px rgba(0,0,0,.5);animation:mm-sport-in .3s cubic-bezier(.2,1,.3,1) both}
@keyframes mm-sport-in{from{transform:translateX(-28px) skewX(-6deg)}to{transform:none}}`,
    pop: { family: UI_FONTS.condensed.stack, weight: 800, italic: true, upper: true, stroke: '#0B1B3A', strokeWidth: 0.18, glow: '', drop: '', color: '#FFCC00' },
  },
};

/** Dark or light text, whichever reads better on a #rrggbb background. */
export function textOn(bg: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(bg.trim());
  if (!m) return '#14161B';
  const n = parseInt(m[1], 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? '#14161B' : '#FFFFFF';
}

/** Mixes two #rrggbb colours (t = 0 → a, 1 → b); `a` back unchanged when either is not #rrggbb. */
export function mixHex(a: string, b: string, t: number): string {
  const pa = /^#?([0-9a-f]{6})$/i.exec(a.trim()), pb = /^#?([0-9a-f]{6})$/i.exec(b.trim());
  if (!pa || !pb) return a;
  const x = parseInt(pa[1], 16), y = parseInt(pb[1], 16);
  const ch = (s: number) => Math.round(((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1).toUpperCase()}`;
}

/** A panel colour picked by the game, shaded the way the theme shades its own panel. */
function shadePanel(id: UiThemeId, c: string): string {
  if (!/^#?[0-9a-f]{6}$/i.test(c.trim())) return c;
  switch (id) {
    case 'arcade': return `linear-gradient(180deg,${mixHex(c, '#FFFFFF', 0.16)} 0%,${c} 55%,${mixHex(c, '#000000', 0.22)} 100%)`;
    case 'candy': return `linear-gradient(180deg,${mixHex(c, '#FFFFFF', 0.55)} 0%,${mixHex(c, '#FFFFFF', 0.2)} 100%)`;
    case 'storybook': return `radial-gradient(ellipse at 30% 18%,${mixHex(c, '#FFFFFF', 0.45)} 0%,${c} 62%,${mixHex(c, '#000000', 0.1)} 100%)`;
    case 'sport': return `linear-gradient(160deg,${mixHex(c, '#FFFFFF', 0.14)} 0%,${mixHex(c, '#000000', 0.25)} 72%)`;
    default: return c;
  }
}

/** 'dark' for a #rrggbb colour dark enough to need a light outline, 'light' otherwise ('' when not #rrggbb). */
export function colorTone(c: string): 'dark' | 'light' | '' {
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return '';
  const n = parseInt(m[1], 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum < 0.36 ? 'dark' : 'light';
}

/** The font stack a `ui.font` value stands for: a key of UI_FONTS, or a family name in front of `fallback`. */
export function fontStack(font: string | undefined, fallback: string): string {
  const f = (font ?? '').trim();
  if (!f) return fallback;
  if (UI_FONTS[f]) return UI_FONTS[f].stack;
  const clean = f.replace(/["';{}<>\\]/g, '');
  return clean ? `"${clean}",${fallback}` : fallback;
}

export interface ResolvedUiTheme {
  id: UiThemeId;
  preset: UiPreset;
  /** CSS custom properties with their `--mm-` names, overrides applied. */
  vars: Record<string, string>;
  pop: PopStyle;
  /** Whether the pixel font is used (theme or override). */
  pixel: boolean;
}

/** The theme of a project's `settings.ui` (missing or unknown = 'clean'), overrides applied. */
export function resolveUiTheme(ui?: Partial<UiTheme> | null): ResolvedUiTheme {
  const id: UiThemeId = ui?.theme && UI_PRESETS[ui.theme] ? ui.theme : 'clean';
  const preset = UI_PRESETS[id];
  const v: Record<string, string> = { ...BASE_VARS, ...preset.vars };
  v['small-ls'] ??= v['body-ls'];
  const hex = (s: unknown) => typeof s === 'string' && s.trim() ? s.trim() : '';
  const primary = hex(ui?.primary), accent = hex(ui?.accent), text = hex(ui?.text), panel = hex(ui?.panel);
  if (primary) { v.primary = primary; v['on-primary'] = textOn(primary); }
  if (accent) v.accent = accent;
  if (text) { v.text = text; if (id === 'clean') v['chip-text'] = text; }
  if (panel) {
    v.panel = shadePanel(id, panel);
    if (id === 'arcade') v['ghost-fill'] = mixHex(panel, '#000000', 0.25);
    if (v['panel-pad'] === '0') { v['panel-pad'] = '22px 20px'; v['panel-w'] = 'min(84vw,320px)'; v['panel-r'] = '18px'; v['panel-align'] = 'center'; }
  }
  if (typeof ui?.radius === 'number' && Number.isFinite(ui.radius)) {
    const r = Math.max(0, Math.min(999, Math.round(ui.radius)));
    v.radius = `${r}px`;
    if (v.panel !== 'transparent') v['panel-r'] = `${Math.min(40, Math.round(r * 1.5))}px`;
    if (id !== 'storybook') v['bar-r'] = `${Math.min(r, 999)}px`;
  }
  if (ui?.font) v.head = fontStack(ui.font, v.head);
  // Keywords: the bar fill and the glow follow the (possibly overridden) primary or accent.
  for (const k of ['bar', 'glow']) if (v[k] === 'primary' || v[k] === 'accent') v[k] = v[v[k]];
  const vars: Record<string, string> = {};
  for (const [k, val] of Object.entries(v)) vars[`--mm-${k}`] = val;
  const pop: PopStyle = { ...preset.pop };
  if (ui?.font) pop.family = fontStack(ui.font, pop.family);
  if (accent && (id === 'arcade' || id === 'neon' || id === 'retro')) pop.color = accent;
  if (primary && (id === 'candy' || id === 'sport')) pop.color = primary;
  const pixel = !!preset.pixel || ui?.font === 'pixel';
  return { id, preset, vars, pop, pixel };
}

/** The rules every theme shares. Without any custom property set they draw the 'clean' look. */
export const BASE_CSS = `
.mm-ov{position:absolute;inset:0;pointer-events:none;font-family:var(--mm-font,Inter,system-ui,sans-serif);color:var(--mm-text,#F2F3F5);display:flex;flex-direction:column;justify-content:space-between;padding:max(10px,env(safe-area-inset-top)) 12px max(12px,env(safe-area-inset-bottom));box-sizing:border-box}
.mm-ov[data-kind=overlay]{pointer-events:auto;justify-content:center;align-items:stretch}
.mm-ov .mm-stack{display:flex;flex-direction:column;gap:10px;align-items:center}
.mm-ov .mm-stack[data-align=left]{align-items:flex-start}.mm-ov .mm-stack[data-align=right]{align-items:flex-end}
.mm-ov .mm-text{font-weight:var(--mm-body-w,600);font-size:var(--mm-fs,16px);text-shadow:var(--mm-shadow,0 1px 2px rgba(0,0,0,.7),0 0 10px rgba(0,0,0,.45));text-align:center;letter-spacing:var(--mm-body-ls,normal);text-transform:var(--mm-body-tt,none);font-variant-numeric:var(--mm-nums,normal)}
.mm-ov .mm-text[data-size=small]{font-size:var(--mm-fs-small,12px);font-weight:var(--mm-small-w,500)}
.mm-ov .mm-text[data-size=big],.mm-ov .mm-text[data-size=huge]{font-family:var(--mm-head,'Space Grotesk',Inter,sans-serif);font-weight:var(--mm-head-w,700);letter-spacing:var(--mm-head-ls,normal);text-transform:var(--mm-head-tt,none);font-style:var(--mm-head-style,normal);text-shadow:var(--mm-head-shadow,0 1px 2px rgba(0,0,0,.7),0 0 10px rgba(0,0,0,.45))}
.mm-ui:not([data-mm-theme=clean]) .mm-ov .mm-text[data-tone=dark]{text-shadow:var(--mm-shadow-dark)}
.mm-ui:not([data-mm-theme=clean]) .mm-ov .mm-text[data-tone=dark]:is([data-size=big],[data-size=huge]){text-shadow:var(--mm-head-shadow-dark)}
.mm-ov .mm-text[data-size=big]{font-size:var(--mm-fs-big,26px)}.mm-ov .mm-text[data-size=huge]{font-size:var(--mm-fs-huge,44px);line-height:var(--mm-huge-lh,normal)}
.mm-ov .mm-btn{--bc:var(--mm-primary,#F2B33D);--bt:var(--mm-on-primary,#14161B);--lc:var(--mm-ghost-line,#363B46);--lt:var(--mm-text,#F2F3F5);pointer-events:auto;min-height:48px;min-width:160px;padding:0 20px;border:0;border-radius:var(--mm-radius,12px);background:var(--bc);color:var(--bt);font-family:var(--mm-btn-font,Inter,system-ui,sans-serif);font-weight:var(--mm-btn-w,600);font-size:var(--mm-btn-fs,15px);letter-spacing:var(--mm-btn-ls,normal);text-transform:var(--mm-btn-tt,none);cursor:pointer;-webkit-tap-highlight-color:transparent}
.mm-ov .mm-btn[data-tint]{--bc:var(--c);--bt:var(--on);--lc:var(--c);--lt:var(--c)}
.mm-ov[data-kind=hud] [data-anchor=top] .mm-btn{min-height:40px;min-width:0;padding:0 14px;font-size:calc(var(--mm-btn-fs,15px) - 2px)}
.mm-ov[data-kind=hud] [data-anchor=top] .mm-btn:not([data-tint=fill]){background:var(--mm-chip-bg,rgba(20,22,27,.65));color:var(--mm-chip-text,#F2F3F5);border:1px solid var(--mm-chip-line,rgba(255,255,255,.18))}
.mm-ov[data-kind=hud] [data-anchor=top] .mm-btn[data-tint=line]{color:var(--c);border-color:var(--c)}
.mm-ov .mm-btn:active{transform:scale(.96)}
.mm-ov .mm-btn[data-size=small]{min-height:40px;min-width:120px;padding:0 14px;font-size:calc(var(--mm-btn-fs,15px) - 2px)}
.mm-ov .mm-btn[data-size=big]{min-height:56px;min-width:220px;font-size:calc(var(--mm-btn-fs,15px) + 2px)}
.mm-ov .mm-slot{min-width:0}.mm-ov .mm-slot .mm-btn{max-width:100%}.mm-ov .mm-slot .mm-btn[data-size=big]{min-width:0;width:100%}
.mm-ov [data-anchor=bottom] .mm-slot[data-al=left] .mm-btn,.mm-ov [data-anchor=bottom] .mm-slot[data-al=right] .mm-btn{min-width:min(160px,100%);padding:0 12px}.mm-ov [data-anchor=bottom] .mm-slot[data-al=left] .mm-btn[data-size=small],.mm-ov [data-anchor=bottom] .mm-slot[data-al=right] .mm-btn[data-size=small]{min-width:min(120px,100%)}
.mm-ui:not([data-mm-theme=clean]) .mm-ov .mm-slot .mm-bar{width:min(52vw,210px);max-width:100%;box-sizing:border-box}
.mm-ui:not([data-mm-theme=clean]) .mm-ov .mm-text[data-size=small]{letter-spacing:var(--mm-small-ls,var(--mm-body-ls,normal))}
.mm-ov .mm-btn[data-style=ghost]{background:transparent;border:1px solid var(--lc);color:var(--lt)}
.mm-ov .mm-bar{width:min(60vw,240px);height:var(--mm-bar-h,10px);border-radius:var(--mm-bar-r,5px);background:var(--mm-track,rgba(255,255,255,.2));overflow:hidden}
.mm-ov .mm-bar i{display:block;height:100%;border-radius:inherit;background:var(--bf,var(--mm-bar,#F2B33D));transition:width .15s}
.mm-ov img{max-width:60vw;max-height:30vh;object-fit:contain}
.mm-ov .mm-spacer{height:12px}
.mm-ov-bg{position:absolute;inset:0;pointer-events:auto}
.mm-ov-bg[data-scrim]{background:var(--mm-scrim,rgba(20,22,27,0.7));-webkit-backdrop-filter:var(--mm-scrim-filter,none);backdrop-filter:var(--mm-scrim-filter,none)}
.mm-panel{background:var(--mm-panel,transparent);color:var(--mm-panel-text,inherit);padding:var(--mm-panel-pad,0);border-radius:var(--mm-panel-r,0);width:var(--mm-panel-w,auto);max-width:100%;box-sizing:border-box;align-self:var(--mm-panel-align,auto)}
`;

/** Scoped root selector of a theme. */
export const themeScope = (id: UiThemeId) => `.mm-ui[data-mm-theme=${id}]`;

/** The @font-face for the embedded pixel font. */
export const PIXEL_FONT_FACE = `@font-face{font-family:'${PIXEL_FONT_FAMILY}';src:url(${PIXEL_FONT_URL}) format('woff');font-display:block}`;

/** The extra rules of one theme (or all of them), scoped to their root. */
export function themeCss(ids: UiThemeId | UiThemeId[] = UI_THEME_IDS): string {
  const list = Array.isArray(ids) ? ids : [ids];
  const pixel = list.some((id) => UI_PRESETS[id]?.pixel);
  return (pixel ? PIXEL_FONT_FACE : '') + list.map((id) => UI_PRESETS[id].css.split('&').join(themeScope(id))).join('\n');
}

/** Puts a theme on an overlay root: the data attribute, the custom properties and what the canvas text needs. */
export function applyUiTheme(root: HTMLElement, ui?: Partial<UiTheme> | null): ResolvedUiTheme {
  const t = resolveUiTheme(ui);
  if (!/(^| )mm-ui( |$)/.test(root.className)) root.className = `${root.className ? `${root.className} ` : ''}mm-ui`;
  root.dataset.mmTheme = t.id;
  // Remove the previous theme's custom properties, then set this one's.
  const st = root.style as CSSStyleDeclaration & Partial<Pick<CSSStyleDeclaration, 'setProperty' | 'removeProperty'>>;
  if (st.setProperty && st.removeProperty) {
    for (const name of Array.from(st)) if (name.startsWith('--mm-')) st.removeProperty(name);
    for (const [k, val] of Object.entries(t.vars)) st.setProperty(k, val);
  }
  root.dataset.mmUi = JSON.stringify(ui ?? {});
  if (t.pixel && typeof document !== 'undefined') void document.fonts?.load?.(`16px '${PIXEL_FONT_FAMILY}'`).catch(() => undefined);
  if (ui?.font && !UI_FONTS[ui.font]) loadWebFont(ui.font);
  return t;
}

/**
 * A family name that is not one of the built-in stacks: asks Google Fonts for it (works online; an
 * offline export falls back to the theme's own stack).
 */
function loadWebFont(family: string) {
  if (typeof document === 'undefined') return;
  const name = family.trim();
  if (!/^[A-Za-z0-9 ]{2,40}$/.test(name)) return;
  const id = `mm-font-${name.replace(/ /g, '-')}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(name).replace(/%20/g, '+')}:wght@400;700;900&display=swap`;
  document.head?.appendChild(link);
}

/** The theme an overlay root inside `container` carries (Fx uses it for floating text). */
export function themeIn(container: HTMLElement): ResolvedUiTheme {
  const el = container.querySelector<HTMLElement>('.mm-ui[data-mm-theme]');
  if (!el) return resolveUiTheme(null);
  let ui: Partial<UiTheme> | null = null;
  try { ui = JSON.parse(el.dataset.mmUi || '{}') as Partial<UiTheme>; } catch { ui = null; }
  return resolveUiTheme(ui && ui.theme ? ui : { theme: el.dataset.mmTheme as UiThemeId });
}

/** A copy of `ui` with `patch` applied; fields set to undefined or '' are removed. 'clean' with nothing else = undefined. */
export function patchUiTheme(ui: UiTheme | undefined, patch: Partial<UiTheme>): UiTheme | undefined {
  const next: Record<string, unknown> = { theme: 'clean', ...(ui ?? {}), ...patch };
  for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === '') delete next[k];
  if (!UI_PRESETS[next.theme as UiThemeId]) next.theme = 'clean';
  const out = next as unknown as UiTheme;
  return Object.keys(out).length === 1 && out.theme === 'clean' ? undefined : out;
}
