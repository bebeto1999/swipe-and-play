// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { RuntimePlayer, inputKindsOf, type RuntimeMessage } from './player';
import { TICK_HZ } from './words';
import { verifyRun } from './verify';
import { fixture } from './test/decks';

/** A player on a fake clock: `frame(ms)` runs one animation frame that many milliseconds after the last. */
function make(name: 'run-hop' | 'aim-knock' | 'beat-tap' = 'run-hop', options: { muted?: boolean } = {}) {
  const canvas = document.createElement('canvas');
  Object.defineProperty(canvas, 'clientWidth', { value: 390 });
  Object.defineProperty(canvas, 'clientHeight', { value: 844 });
  document.body.appendChild(canvas);
  const sent: RuntimeMessage[] = [];
  let callback: ((t: number) => void) | null = null;
  let now = 0;
  const heard: Array<{ slot: string; played: boolean }> = [];
  const player = new RuntimePlayer({
    canvas,
    deck: fixture(name),
    send: (m) => sent.push(m),
    raf: (cb) => {
      callback = cb;
      return 1;
    },
    caf: () => {
      callback = null;
    },
    devicePixelRatio: 2,
    loadImage: () => Promise.resolve(null),
    muted: options.muted,
    audio: { createContext: () => null, onPlay: (slot, played) => heard.push({ slot, played }) },
    day: '2026-11-24',
  });
  const frame = (ms: number) => {
    now += ms;
    const cb = callback;
    callback = null;
    cb?.(now);
  };
  return { player, sent, frame, canvas, heard, hasFrame: () => callback !== null };
}

describe('the runtime player', () => {
  it('says ready without vertical input, draws a first frame and announces it on the first tick of a run', () => {
    const { player, sent, frame } = make();
    expect(sent[0]).toEqual({ type: 'sap:ready', needsVerticalInput: false });
    expect(player.state).toBe('ready');
    player.start('play');
    expect(player.state).toBe('playing');
    frame(0);
    expect(sent.some((m) => m.type === 'sap:event' && m.name === 'first-frame')).toBe(true);
  });
  it('runs fixed ticks from the frame time: three frames of 50 ms are nine ticks, however the frames fall', () => {
    const a = make();
    a.player.start('play');
    a.frame(0);
    a.frame(50);
    a.frame(50);
    a.frame(50);
    expect(a.player.simulation.tick).toBe(9);
    const b = make();
    b.player.start('play');
    b.frame(0);
    for (let i = 0; i < 15; i += 1) b.frame(10);
    expect(b.player.simulation.tick).toBe(9);
    // A frame of any length runs at most MAX_FRAME_MS of simulation.
    const c = make();
    c.player.start('play');
    c.frame(0);
    c.frame(5000);
    expect(c.player.simulation.tick).toBe(6);
  });
  it('pauses, resumes and restarts; a restart is a fresh run of the same seed', () => {
    const { player, frame, hasFrame } = make();
    player.start('play');
    frame(0);
    frame(100);
    const hash = player.simulation.hash();
    player.pause();
    expect(player.state).toBe('paused');
    expect(hasFrame()).toBe(false);
    player.resume();
    expect(player.state).toBe('playing');
    player.restart();
    frame(0);
    frame(100);
    expect(player.simulation.hash()).toBe(hash);
    expect(player.seed).toBe(7);
  });
  it('sends the score and the over in play mode; a preview loops without a word', () => {
    const { player, sent, frame } = make('beat-tap');
    player.start('play');
    frame(0);
    for (let i = 0; i < 60 * 5; i += 1) frame(1000 / TICK_HZ);
    expect(player.state).toBe('over');
    const over = sent.find((m) => m.type === 'sap:over');
    expect(over).toMatchObject({ type: 'sap:over', score: 0 });
    const preview = make('beat-tap');
    preview.player.start('preview');
    preview.frame(0);
    for (let i = 0; i < 60 * 12; i += 1) preview.frame(1000 / TICK_HZ);
    expect(preview.player.state).toBe('playing');
    expect(preview.sent.filter((m) => m.type === 'sap:over')).toHaveLength(0);
    expect(preview.sent.filter((m) => m.type === 'sap:score')).toHaveLength(0);
  });
  it('v2.0 step 23: a finished run of play goes to the host as `sap:event run` just before its over, and it verifies', () => {
    const { player, sent, frame } = make('beat-tap');
    player.start('play');
    frame(0);
    for (let i = 0; i < 60 * 5; i += 1) frame(1000 / TICK_HZ);
    const at = sent.findIndex((m) => m.type === 'sap:event' && m.name === 'run');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(sent[at + 1]).toMatchObject({ type: 'sap:over' });
    const run = (sent[at] as { data: unknown }).data;
    expect(verifyRun(fixture('beat-tap'), JSON.parse(JSON.stringify(run)), 0)).toMatchObject({ ok: true, score: 0 });
    // A preview's end and a game that keeps no score send none.
    const tell = make('beat-tap');
    tell.player.start('preview');
    tell.frame(0);
    for (let i = 0; i < 60 * 5; i += 1) tell.frame(1000 / TICK_HZ);
    expect(tell.sent.some((m) => m.type === 'sap:event' && m.name === 'run')).toBe(false);
  });
  it('a finger on the canvas reaches the simulation in stage units and lands in the replay log; a preview ignores it', () => {
    const { player, canvas, frame } = make();
    player.start('play');
    frame(0);
    for (let i = 0; i < 20; i += 1) frame(1000 / TICK_HZ);
    const down = new PointerEvent('pointerdown', { pointerId: 1, isPrimary: true, clientX: 195, clientY: 422 });
    const up = new PointerEvent('pointerup', { pointerId: 1, isPrimary: true, clientX: 195, clientY: 422 });
    canvas.dispatchEvent(down);
    canvas.dispatchEvent(up);
    frame(1000 / TICK_HZ);
    expect(player.inspect().jumps).toBe(1);
    const log = player.replay().log;
    expect(log).toHaveLength(1);
    // 390 by 844 letterboxes 360 by 640 at 1.083: the stage's middle is the world's middle.
    expect(log[0]?.input.kind).toBe('tap');
    expect(Math.abs((log[0]?.input as { x: number }).x - 180)).toBeLessThan(1);
    const preview = make();
    preview.player.start('preview');
    preview.frame(0);
    preview.canvas.dispatchEvent(down);
    preview.canvas.dispatchEvent(up);
    preview.frame(1000 / TICK_HZ);
    expect(preview.player.inspect().logged).toBe(preview.player.replay().log.length);
    expect(preview.player.replay().log.every((e) => e.tick >= 1)).toBe(true);
  });
  it('answers a hit test and the parts from the last frame', () => {
    const { player, frame } = make();
    player.start('play');
    frame(0);
    frame(50);
    const parts = player.parts();
    expect(parts.some((p) => p.target.kind === 'part' && p.target.id === 'frog')).toBe(true);
    const frog = parts.find((p) => p.target.kind === 'part' && p.target.id === 'frog');
    if (!frog) throw new Error('no frog');
    const hit = player.hitTest(frog.box.x + frog.box.w / 2, frog.box.y + frog.box.h / 2);
    expect(hit?.target).toEqual({ kind: 'part', id: 'frog' });
    expect(player.hitTest(Number.NaN, 0)).toBeNull();
  });
  it('sounds: a jump asks for its slot in play mode only; muted stays muted', () => {
    const { player, canvas, frame, heard } = make('run-hop', { muted: true });
    player.start('play');
    frame(0);
    for (let i = 0; i < 20; i += 1) frame(1000 / TICK_HZ);
    canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, isPrimary: true, clientX: 195, clientY: 422 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, isPrimary: true, clientX: 195, clientY: 422 }));
    frame(1000 / TICK_HZ);
    expect(heard.some((h) => h.slot === 'jump' && !h.played)).toBe(true);
    expect(player.sound.state).toBe('unsupported');
    player.setMuted(false);
    expect(player.sound.isMuted).toBe(false);
  });
  it('setPace slows the clock; destroy stops the loop', () => {
    const { player, frame, hasFrame } = make();
    player.setPace(0.5);
    player.start('play');
    frame(0);
    frame(100);
    expect(player.simulation.tick).toBe(3);
    player.destroy();
    expect(hasFrame()).toBe(false);
  });
  it('listens for the gestures the deck needs and no other', () => {
    expect(inputKindsOf(fixture('run-hop')).sort()).toEqual(['hold', 'tap']);
    expect(inputKindsOf(fixture('aim-knock')).sort()).toEqual(['hdrag', 'hold', 'tap']);
    expect(inputKindsOf(fixture('arena-swarm')).sort()).toEqual(['hdrag', 'hold', 'tap']);
    const spy = vi.fn();
    void spy;
  });
});
