/**
 * The checker's host page (step 40): a stand-in for the feed on the host origin. One full-screen card
 * in a vertical scroller (the feed's own scroll, with a second card below it so a swipe has somewhere to
 * go) holding the build's frame exactly as GameHost makes it for a third-party build: `sandbox` with
 * `allow-scripts` alone (an opaque origin), `allow="accelerometer; gyroscope; autoplay"`, no referrer.
 * It records every message the frame posts (only from that frame's window, as the opaque bridge does)
 * and sends the host messages the checker asks for, with `'*'` to that frame only.
 *
 * `window.__sapCheck` is what the checker drives. `window.__sapRecord` is the clip recorder's interface
 * (`@sap/catalog-form/record`, the shape of the web app's `/?record=` page): with `record=1` the game is
 * held after `sap:ready` until `go()` sends `sap:mode preview`.
 */
export const HOST_PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>sap:check host</title>
    <style>
      html, body { margin: 0; height: 100%; background: #1a0f33; overflow: hidden; }
      #feed { height: 100vh; overflow-y: auto; overscroll-behavior: contain; }
      .card { height: 100vh; position: relative; }
      .card--next { background: #3b1d6e; }
      iframe { display: block; width: 100%; height: 100%; border: 0; }
    </style>
  </head>
  <body>
    <main id="feed" aria-label="Games">
      <section class="card" id="game"></section>
      <section class="card card--next" aria-label="The next card"></section>
    </main>
    <script src="/host.js"></script>
  </body>
</html>
`;

export const HOST_SCRIPT = `(() => {
  'use strict';
  const READY_TIMEOUT_MS = 10000;
  const params = new URLSearchParams(location.search);
  const recording = params.get('record') === '1';
  const feed = document.getElementById('feed');
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('allow', 'accelerometer; gyroscope; autoplay');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.setAttribute('title', params.get('title') || 'game');
  frame.setAttribute('data-testid', 'game-frame');
  const plain = (value) => {
    try {
      return JSON.parse(JSON.stringify(value === undefined ? null : value));
    } catch (error) {
      return { unreadable: String(value) };
    }
  };
  const log = { startedAt: 0, messages: [], sent: [], state: 'loading' };
  const record = { id: params.get('id') || 'game', state: 'loading', source: 'submitted', title: params.get('title'), events: [], errors: [], go: () => send({ type: 'sap:mode', mode: 'preview' }) };
  const setState = (state) => {
    log.state = state;
    record.state = state;
  };
  function send(message) {
    if (!frame.contentWindow) return;
    frame.contentWindow.postMessage(message, '*');
    log.sent.push({ message: plain(message), at: Date.now() });
    if (message.type === 'sap:mode' || message.type === 'sap:restart' || message.type === 'sap:resume') setState('playing');
    if (message.type === 'sap:pause') setState('paused');
  }
  window.addEventListener('message', (event) => {
    if (event.source !== frame.contentWindow) return;
    const data = event.data;
    log.messages.push({ data: plain(data), origin: event.origin, at: Date.now() });
    if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;
    if (data.type === 'sap:ready' && log.state === 'loading') setState('ready');
    if (data.type === 'sap:over') setState('over');
    if (data.type === 'sap:event' && typeof data.name === 'string') record.events.push({ name: data.name, data: plain(data.data), at: performance.now() });
  });
  setTimeout(() => {
    if (log.state !== 'loading') return;
    setState('error');
    record.errors.push('no sap:ready within ' + READY_TIMEOUT_MS / 1000 + ' s');
  }, READY_TIMEOUT_MS);
  window.__sapCheck = {
    log,
    send,
    recording,
    scrollTop: () => feed.scrollTop,
    scrollTo: (top) => {
      feed.scrollTop = top;
    },
    frameBox: () => {
      const box = frame.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    },
  };
  window.__sapRecord = record;
  document.getElementById('game').appendChild(frame);
  log.startedAt = Date.now();
  frame.src = params.get('src');
})();
`;
