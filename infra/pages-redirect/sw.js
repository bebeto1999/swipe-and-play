// The old app's service worker, replaced at the move to https://play.sholagames.com. A phone that had the old app
// fetches this as its update: it takes over at once, deletes the old caches, removes itself and reloads the open
// pages, which index.html then sends to the new address with their path, query and hash.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) await caches.delete(key);
    await self.registration.unregister();
    for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
  })());
});
