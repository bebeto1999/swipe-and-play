import { signal, computed } from '@preact/signals';

export type Screen =
  | 'games' | 'scene' | 'inspect' | 'describe' | 'logic' | 'objects' | 'assets' | 'flow' | 'play' | 'export'
  | 'code' | 'help' | 'settings' | 'rule' | 'screen' | 'variables' | 'create' | 'polish' | 'preview'
  /** Remix (2026-12-16): #/remix/<game id>, from the app's Remix button. */
  | 'remix';

export interface Route { screen: Screen; id?: string; sub?: string; }

function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const screen = (parts[0] || 'games') as Screen;
  return { screen, id: parts[1] ? decodeURIComponent(parts[1]) : undefined, sub: parts[2] ? decodeURIComponent(parts[2]) : undefined };
}

export const route = signal<Route>(parse(typeof location !== 'undefined' ? location.hash : ''));
export const screen = computed(() => route.value.screen);

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => { route.value = parse(location.hash); });
}

export function go(screen: Screen, id?: string, sub?: string) {
  const h = `#/${screen}${id ? `/${encodeURIComponent(id)}` : ''}${sub ? `/${encodeURIComponent(sub)}` : ''}`;
  if (location.hash === h) { route.value = parse(h); return; }
  location.hash = h;
}

export function back(fallback: Screen = 'scene') {
  if (history.length > 1) history.back(); else go(fallback);
}

export const TAB_SCREENS: Screen[] = ['scene', 'objects', 'logic', 'assets', 'flow'];
