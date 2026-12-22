import { describe, expect, it } from 'vitest';
import { reportOf } from './check';
import { BUDGET, judge, judgeAudio, judgeLoadTime, judgeMessages, judgeNetwork, judgePause, judgePortrait, judgePreview, judgeSandbox, judgeSize, judgeTouch, judgeVertical, verdictOf, verticalReasons } from './judge';
import type { Observations } from './observe';

const GAME = 'http://127.0.0.1:5000';
const HOST = 'http://localhost:5001';
const T0 = 1_000_000;

/** A build that did everything right, as the browser half would report it; each test breaks one thing. */
function observed(over: Partial<Observations> = {}): Observations {
  const at = (ms: number) => T0 + ms;
  return {
    buildUrl: `${GAME}/builds/demo/`,
    gameOrigin: GAME,
    hostOrigin: HOST,
    sandbox: 'allow-scripts',
    startedAt: T0,
    readyAt: at(80),
    previewAt: at(90),
    firstFrameAt: at(120),
    playAt: at(3000),
    tapAt: at(3600),
    swipe: { from: at(4100), to: at(4800) },
    overAt: at(9000),
    messages: [
      { data: { type: 'sap:ready', needsVerticalInput: false }, origin: 'null', at: at(80) },
      { data: { type: 'sap:event', name: 'first-frame', data: { mode: 'preview' } }, origin: 'null', at: at(120) },
      { data: { type: 'sap:score', score: 1 }, origin: 'null', at: at(3600) },
      { data: { type: 'sap:over', score: 1, seconds: 5.9 }, origin: 'null', at: at(9000) },
    ],
    sent: [],
    probe: { errors: [], csp: [], prevented: [], invoked: [{ type: 'pointerdown', at: at(3600) }], sound: [], locks: [] },
    layout: { origin: 'null', width: 412, height: 915, scrollWidth: 412, scrollHeight: 915, main: { tag: 'canvas', width: 412, height: 915 } },
    tapInvoked: 2,
    handlers: 0,
    shots: { previewMoves: true, pauseHolds: true },
    vertical: { feedScrolled: 351, prevented: [], touchAction: { target: 'canvas#stage', values: ['pan-y pinch-zoom', 'auto'], panY: true }, compare: { ran: true, deterministic: true, changed: false } },
    requests: [
      { url: `${HOST}/?src=x`, type: 'document', fromBuild: false, at: at(0) },
      { url: `${GAME}/builds/demo/`, type: 'document', fromBuild: true, at: at(5) },
      { url: `${GAME}/builds/demo/game.js`, type: 'script', fromBuild: true, at: at(20) },
    ],
    websockets: [],
    served: [
      { path: '/builds/demo/', status: 200, bytes: 600, type: 'text/html', at: at(5) },
      { path: '/builds/demo/game.js', status: 200, bytes: 9000, type: 'text/javascript', at: at(20) },
    ],
    consoleErrors: [],
    notes: [],
    ...over,
  };
}

describe('a good build', () => {
  it('passes every rule', () => {
    const checks = judge(observed());
    expect(checks.map((c) => [c.id, c.status])).toEqual([
      ['sandbox', 'pass'],
      ['portrait', 'pass'],
      ['touch', 'pass'],
      ['load-time', 'pass'],
      ['size', 'pass'],
      ['network', 'pass'],
      ['audio', 'pass'],
      ['vertical', 'pass'],
      ['preview', 'pass'],
      ['messages', 'pass'],
      ['pause', 'pass'],
    ]);
    expect(verdictOf(checks)).toBe('pass');
  });
});

describe('(a) sandbox', () => {
  it('fails without sap:ready, on uncaught errors and on what the policy refused', () => {
    expect(judgeSandbox(observed({ readyAt: null })).status).toBe('fail');
    expect(judgeSandbox(observed({ probe: { ...observed().probe, errors: [{ message: 'SecurityError: localStorage', at: T0 }] } })).details[0]).toContain('localStorage');
    const wasm = judgeSandbox(observed({ probe: { ...observed().probe, csp: [{ directive: 'script-src', blocked: 'wasm-eval', at: T0 }] } }));
    expect(wasm.status).toBe('fail');
    expect(wasm.details[0]).toContain('WebAssembly');
    expect(judgeSandbox(observed({ consoleErrors: ["Access to fetch at 'x' from origin 'null' has been blocked by CORS policy"] })).status).toBe('fail');
  });

  it('fails a frame that was not the feed sandbox, warns on missing files', () => {
    expect(judgeSandbox(observed({ sandbox: 'allow-scripts allow-same-origin' })).status).toBe('fail');
    const missing = judgeSandbox(observed({ served: [...observed().served, { path: '/builds/demo/music.ogg', status: 404, bytes: 0, type: '', at: T0 }] }));
    expect(missing.status).toBe('warn');
    expect(missing.details).toEqual(['/builds/demo/music.ogg']);
  });
});

describe('(b) portrait', () => {
  it('fails a page wider than the frame and warns on a landscape canvas', () => {
    const layout = observed().layout!;
    expect(judgePortrait(observed({ layout: { ...layout, scrollWidth: 800 } })).status).toBe('fail');
    const landscape = judgePortrait(observed({ layout: { ...layout, main: { tag: 'canvas', width: 412, height: 232 } } }));
    expect(landscape.status).toBe('warn');
    expect(landscape.details[0]).toContain('landscape');
  });
});

describe('(c) touch and the load budget', () => {
  it('fails when a tap reaches nothing, passes on on… handlers', () => {
    expect(judgeTouch(observed({ tapInvoked: 0 })).status).toBe('fail');
    expect(judgeTouch(observed({ tapInvoked: 0, handlers: 1 })).status).toBe('pass');
  });

  it('measures load to the first frame (or to ready), warns over the budget', () => {
    expect(judgeLoadTime(observed()).summary).toContain('120 ms');
    expect(judgeLoadTime(observed({ firstFrameAt: null })).summary).toContain('80 ms to sap:ready');
    expect(judgeLoadTime(observed({ firstFrameAt: T0 + BUDGET.firstFrameMs + 1 })).status).toBe('warn');
    expect(judgeLoadTime(observed({ readyAt: null })).status).toBe('fail');
  });

  it('fails a transfer over the size budget', () => {
    expect(judgeSize(observed()).status).toBe('pass');
    expect(judgeSize(observed({ served: [{ path: '/builds/demo/big.bin', status: 200, bytes: BUDGET.transferBytes + 1, type: '', at: T0 }] })).status).toBe('fail');
  });
});

describe('(d) network', () => {
  it('fails any request to another origin, the feed origin and blocked ones included', () => {
    expect(judgeNetwork(observed({ requests: [...observed().requests, { url: 'https://cdn.example.com/lib.js', type: 'script', fromBuild: true, at: T0 }] })).status).toBe('fail');
    expect(judgeNetwork(observed({ requests: [...observed().requests, { url: `${HOST}/catalog/index.json`, type: 'fetch', fromBuild: true, at: T0 }] })).status).toBe('fail');
    expect(judgeNetwork(observed({ probe: { ...observed().probe, csp: [{ directive: 'connect-src', blocked: 'https://ads.example.net/x', at: T0 }] } })).details[0]).toBe('https://ads.example.net/x');
    expect(judgeNetwork(observed({ websockets: ['wss://chat.example.org/'] })).status).toBe('fail');
    expect(judgeNetwork(observed({ requests: [...observed().requests, { url: 'data:image/png;base64,AA', type: 'image', fromBuild: true, at: T0 }] })).status).toBe('pass');
  });

  it('warns on own-origin requests outside the build folder', () => {
    expect(judgeNetwork(observed({ served: [...observed().served, { path: '/favicon.ico', status: 404, bytes: 0, type: '', at: T0 }] })).status).toBe('warn');
  });
});

describe('(e) audio', () => {
  it('fails a sound before Play, allows sounds after it and muted plays', () => {
    const before = { kind: 'webaudio' as const, at: T0 + 200, muted: false };
    expect(judgeAudio(observed({ probe: { ...observed().probe, sound: [before] } })).status).toBe('fail');
    expect(judgeAudio(observed({ probe: { ...observed().probe, sound: [{ ...before, muted: true }, { ...before, at: T0 + 4000 }] } })).summary).toContain('1 sound after Play');
  });
});

describe('(f) vertical swipes', () => {
  it('passes a game that lets the swipe through', () => {
    expect(verticalReasons(observed())).toEqual([]);
  });

  it('tags drag mode (a warning, never a failure) on preventDefault, a kept gesture or a changed state that the game did not declare', () => {
    const vertical = observed().vertical;
    const cases: Array<Partial<Observations>> = [
      { vertical: { ...vertical, prevented: [{ type: 'touchmove', at: T0 }] } },
      { vertical: { ...vertical, feedScrolled: 0, touchAction: { target: 'canvas', values: ['none', 'auto'], panY: false } } },
      { vertical: { ...vertical, compare: { ran: true, deterministic: true, changed: true } } },
    ];
    for (const c of cases) {
      const check = judgeVertical(observed(c));
      expect(check.status).toBe('warn');
      expect(check.summary).toContain('handleMode: true');
      expect(check.details.join('\n')).toContain('SAP.ready({ needsVerticalInput: true })');
    }
    expect(judgeVertical(observed(cases[1])).details[0]).toContain('touch-action: none');
  });

  it('a game that declares drag mode passes (a normal choice since 2026-12-22), with advice when its page still pans', () => {
    const vertical = observed().vertical;
    const said = [{ data: { type: 'sap:ready', needsVerticalInput: true }, origin: 'null', at: T0 }];
    // It keeps the gesture, as a drag game should: in order, tagged, told where the Skip tab is.
    const kept = judgeVertical(observed({ messages: said, vertical: { ...vertical, feedScrolled: 0, touchAction: { target: 'html', values: ['none'], panY: false } } }));
    expect(kept.status).toBe('pass');
    expect(kept.summary).toContain('handleMode: true');
    expect(kept.details.join('\n')).toContain('Skip tab, on the right edge');
    expect(kept.details.join('\n')).not.toContain('still moved the page');
    // It declares it, yet a swipe over it pans the page (an older SDK, the raw protocol): the browser would take its drags.
    const pans = judgeVertical(observed({ messages: said }));
    expect(pans.status).toBe('pass');
    expect(pans.details.join('\n')).toMatch(/still moved the page \(\d+ px\): set touch-action: none/);
    expect(verticalReasons(observed({ messages: said }))).toHaveLength(1);
  });

  it('says when the state comparison could not be made', () => {
    const vertical = observed().vertical;
    const check = judgeVertical(observed({ vertical: { ...vertical, compare: { ran: true, deterministic: false, changed: null, note: 'two runs differ' } } }));
    expect(check.status).toBe('pass');
    expect(check.details[0]).toContain('two runs differ');
  });

  it('the report carries the tag into the suggested entry fields', () => {
    const input = { kind: 'html5' as const, dir: '.', from: 'folder' as const, path: 'demo', files: 2, bytes: 9600, engine: null, sdk: '1.1.0', dispose: () => undefined };
    const vertical = observed().vertical;
    const report = reportOf(input, 'demo', observed({ vertical: { ...vertical, prevented: [{ type: 'touchmove', at: T0 }] } }), new Date(T0));
    expect(report.verdict).toBe('warn');
    expect(report.handleMode).toBe(true);
    expect(report.suggested).toEqual({ id: 'demo', source: 'submitted', build: '/builds/demo/', handleMode: true });
    expect(reportOf(input, 'demo', observed({ readyAt: null }), new Date(T0)).suggested).toBeNull();
  });
});

describe('(g) preview', () => {
  it('fails a still preview and one that ends itself, warns on a score in preview', () => {
    expect(judgePreview(observed({ shots: { previewMoves: false, pauseHolds: true } })).status).toBe('fail');
    const messages = observed().messages;
    expect(judgePreview(observed({ messages: [...messages, { data: { type: 'sap:over', score: 0, seconds: 1 }, origin: 'null', at: T0 + 500 }] })).status).toBe('fail');
    expect(judgePreview(observed({ messages: [...messages, { data: { type: 'sap:score', score: 3 }, origin: 'null', at: T0 + 500 }] })).status).toBe('warn');
  });
});

describe('(h) score and over messages', () => {
  it('fails malformed messages, NaN and negative scores', () => {
    const base = observed().messages;
    expect(judgeMessages(observed({ messages: [...base, { data: { type: 'sap:score', score: '5' }, origin: 'null', at: T0 } ] })).status).toBe('fail');
    expect(judgeMessages(observed({ messages: [...base, { data: { type: 'sap:score', score: null }, origin: 'null', at: T0 } ] })).status).toBe('fail');
    expect(judgeMessages(observed({ messages: [...base, { data: { type: 'sap:over', score: -1, seconds: 2 }, origin: 'null', at: T0 } ] })).status).toBe('fail');
    expect(judgeMessages(observed({ messages: [...base, { data: { type: 'sap:dance' }, origin: 'null', at: T0 } ] })).status).toBe('fail');
  });

  it('warns when no game over came, or the over contradicts the run', () => {
    const base = observed().messages;
    expect(judgeMessages(observed({ messages: base.slice(0, 3), overAt: null })).status).toBe('warn');
    expect(judgeMessages(observed({ messages: [...base.slice(0, 3), { data: { type: 'sap:over', score: 0, seconds: 5 }, origin: 'null', at: T0 + 9000 }] })).details[0]).toContain('after a live score of 1');
    expect(judgeMessages(observed({ messages: [...base.slice(0, 3), { data: { type: 'sap:over', score: 1, seconds: 60 }, origin: 'null', at: T0 + 9000 }] })).status).toBe('warn');
  });
});

describe('pause', () => {
  it('warns when the game keeps moving after sap:pause', () => {
    expect(judgePause(observed({ shots: { previewMoves: true, pauseHolds: false } })).status).toBe('warn');
    expect(judgePause(observed({ shots: { previewMoves: true, pauseHolds: null } })).summary).toContain('not checked');
  });
});
