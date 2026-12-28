import { expect, it } from 'vitest';
import { headLinks } from './preload';

it('the page opens its lines to the server and the media bucket before any script, without cookies, then asks for the app’s files', () => {
  const links = headLinks(['https://abc.supabase.co', 'https://media.test'], ['assets/boot-1.js']);
  expect(links.map((link) => link.attrs)).toEqual([
    { rel: 'preconnect', crossorigin: true, href: 'https://abc.supabase.co' },
    { rel: 'preconnect', crossorigin: true, href: 'https://media.test' },
    { rel: 'modulepreload', crossorigin: true, href: '/assets/boot-1.js' },
  ]);
  // A build without a server, its media its own files.
  expect(headLinks([null, null], ['assets/boot-1.js']).map((link) => link.attrs.rel)).toEqual(['modulepreload']);
});
