export interface HeadLink {
  tag: 'link';
  attrs: Record<string, string | true>;
  injectTo: 'head';
}

/**
 * What the built page's head asks for before any script runs (`vite.config.ts`, `sap:preload-app`): the app's own files, and
 * (2026-12-28) an open line to the server and to the media bucket. The first list and the first picture waited for theirs: two
 * trips each, 0.8 s on a slow phone line. None to the game origin: a browser keeps the lines of a frame apart from the page's, so
 * it would not be the one the game takes. `crossorigin`: both are read without cookies, and a line opened otherwise is not used.
 */
export function headLinks(origins: readonly (string | null)[], files: readonly string[]): HeadLink[] {
  const link = (attrs: HeadLink['attrs']): HeadLink => ({ tag: 'link', attrs, injectTo: 'head' });
  return [
    ...origins.filter((origin) => origin !== null).map((href) => link({ rel: 'preconnect', crossorigin: true, href })),
    ...files.map((name) => link({ rel: 'modulepreload', crossorigin: true, href: `/${name}` })),
  ];
}
