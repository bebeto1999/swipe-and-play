import type { JSX } from 'preact';

type P = { size?: number; stroke?: number };

const base = (size: number, stroke: number, fill = 'none'): JSX.SVGAttributes<SVGSVGElement> => ({
  width: size, height: size, viewBox: '0 0 24 24', fill, stroke: fill === 'none' ? 'currentColor' : 'none',
  'stroke-width': stroke, 'stroke-linecap': 'round' as const, 'stroke-linejoin': 'round' as const, 'aria-hidden': true,
} as unknown as JSX.SVGAttributes<SVGSVGElement>);

export const Icon = {
  back: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M15 5l-7 7 7 7" /></svg>,
  chevron: ({ size = 16, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M9 5l7 7-7 7" /></svg>,
  undo: ({ size = 20, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 010 12h-3" /></svg>,
  redo: ({ size = 20, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M15 14l5-5-5-5" /><path d="M20 9H10a6 6 0 000 12h3" /></svg>,
  play: ({ size = 18 }: P) => <svg {...base(size, 2, 'currentColor')}><path d="M7 4l13 8-13 8z" /></svg>,
  pause: ({ size = 18 }: P) => <svg {...base(size, 2, 'currentColor')}><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></svg>,
  stop: ({ size = 18 }: P) => <svg {...base(size, 2, 'currentColor')}><rect x="5" y="5" width="14" height="14" rx="2" /></svg>,
  export: ({ size = 20, stroke = 2.2 }: P) => <svg {...base(size, stroke)}><path d="M12 4v11M7 10l5 5 5-5" /><path d="M4 19h16" /></svg>,
  move: ({ size = 20, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3" /></svg>,
  rotate: ({ size = 20, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M20 12a8 8 0 11-3-6.2" /><path d="M20 4v5h-5" /></svg>,
  scale: ({ size = 20, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M4 20L20 4M20 4h-6M20 4v6M4 20h6M4 20v-6" /></svg>,
  orbit: ({ size = 20, stroke = 2 }: P) => <svg {...base(size, stroke)}><circle cx="12" cy="12" r="4" /><ellipse cx="12" cy="12" rx="10" ry="4" /></svg>,
  sparkle: ({ size = 18, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></svg>,
  scene: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M12 2l9 5v10l-9 5-9-5V7z" /><path d="M12 12l9-5M12 12v10M12 12L3 7" /></svg>,
  objects: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M4 6h16M8 12h12M12 18h8" /></svg>,
  logic: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M13 3L5 14h6l-1 7 8-11h-6l1-7z" /></svg>,
  assets: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="8" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /><rect x="13" y="13" width="8" height="8" rx="2" /></svg>,
  flow: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><circle cx="6" cy="6" r="3" /><circle cx="18" cy="18" r="3" /><circle cx="18" cy="6" r="3" /><path d="M9 6h6M6 9v3a3 3 0 003 3h6" /></svg>,
  search: ({ size = 20, stroke = 2 }: P) => <svg {...base(size, stroke)}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>,
  more: ({ size = 20 }: P) => <svg {...base(size, 2, 'currentColor')}><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>,
  plus: ({ size = 20, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M12 5v14M5 12h14" /></svg>,
  close: ({ size = 20, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M6 6l12 12M18 6L6 18" /></svg>,
  check: ({ size = 18, stroke = 2.5 }: P) => <svg {...base(size, stroke)}><path d="M5 12l5 5 9-10" /></svg>,
  info: ({ size = 18, stroke = 2.5 }: P) => <svg {...base(size, stroke)}><path d="M12 7v6M12 17v.5" /></svg>,
  warn: ({ size = 18, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M12 3l10 18H2z" /><path d="M12 10v4M12 17v.5" /></svg>,
  trash: ({ size = 18, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>,
  character: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><circle cx="12" cy="6" r="3" /><path d="M6 21v-4a6 6 0 0112 0v4" /></svg>,
  model: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M12 2l9 5v10l-9 5-9-5V7z" /><path d="M12 12l9-5M12 12v10M12 12L3 7" /></svg>,
  light: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></svg>,
  camera: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><rect x="3" y="7" width="13" height="10" rx="2" /><path d="M16 11l5-3v8l-5-3z" /></svg>,
  effect: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z" /></svg>,
  sound: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M4 10v4h4l5 4V6L8 10z" /><path d="M16 9a4 4 0 010 6" /></svg>,
  screen: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 12h8M12 8v8" /></svg>,
  marker: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M12 21s-6-5.5-6-11a6 6 0 0112 0c0 5.5-6 11-6 11z" /><circle cx="12" cy="10" r="2" /></svg>,
  primitive: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><rect x="4" y="4" width="16" height="16" rx="2" /></svg>,
  sprite: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 15l5-4 4 3 3-2 6 4" /></svg>,
  text: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M5 6h14M12 6v13" /></svg>,
  group: ({ size = 22, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M3 7l9-4 9 4-9 4z" /><path d="M3 12l9 4 9-4M3 17l9 4 9-4" /></svg>,
  mic: ({ size = 16, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M12 3v10M8 9l4 4 4-4" /><rect x="5" y="15" width="14" height="6" rx="2" /></svg>,
  code: ({ size = 18, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16" /></svg>,
  settings: ({ size = 20, stroke = 2 }: P) => <svg {...base(size, stroke)}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" /></svg>,
  help: ({ size = 20, stroke = 2 }: P) => <svg {...base(size, stroke)}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 115 0c0 1.5-2.5 2-2.5 3.5M12 17v.5" /></svg>,
  games: ({ size = 20, stroke = 2 }: P) => <svg {...base(size, stroke)}><rect x="3" y="6" width="18" height="12" rx="4" /><path d="M8 10v4M6 12h4M15 11h.01M17 13h.01" /></svg>,
  cameraPhoto: ({ size = 20, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3" /></svg>,
  import: ({ size = 20, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M12 15V4M7 9l5-5 5 5" /><path d="M4 19h16" /></svg>,
  edit: ({ size = 18, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M4 20h4l10-10-4-4L4 16z" /><path d="M13 7l4 4" /></svg>,
  eye: ({ size = 18, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>,
  eyeOff: ({ size = 18, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M3 3l18 18M10 5.2A10 10 0 0122 12a15 15 0 01-3 3.6M6 6.5A14 14 0 002 12s4 7 10 7a9 9 0 004-1" /></svg>,
  link: ({ size = 18, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" /></svg>,
  folder: ({ size = 18, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z" /></svg>,
  dup: ({ size = 18, stroke = 2 }: P) => <svg {...base(size, stroke)}><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2" /></svg>,
  slow: ({ size = 18, stroke = 2 }: P) => <svg {...base(size, stroke)}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
  collider: ({ size = 18, stroke = 2 }: P) => <svg {...base(size, stroke)}><rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3 3" /></svg>,
  vars: ({ size = 18, stroke = 2 }: P) => <svg {...base(size, stroke)}><path d="M4 6h16M4 12h10M4 18h7" /></svg>,
};

export type IconName = keyof typeof Icon;

export const KIND_ICON: Record<string, IconName> = {
  character: 'character', model: 'model', primitive: 'primitive', sprite: 'sprite', text: 'text',
  light: 'light', camera: 'camera', effect: 'effect', sound: 'sound', screen: 'screen', marker: 'marker', group: 'group',
};

export const KIND_COLOR: Record<string, string> = {
  character: '#F2B33D', model: '#58A77D', primitive: '#58A77D', sprite: '#58A77D', text: '#F2F3F5',
  light: '#FFD27A', camera: '#A6ACB8', effect: '#BDF3FA', sound: '#A6ACB8', screen: '#4C8DFF', marker: '#E05A5A', group: '#A6ACB8',
};
