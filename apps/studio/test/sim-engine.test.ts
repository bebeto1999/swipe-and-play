/**
 * Engine features added for the simulation games: the wall clock and offline time (clock.ts,
 * game.now / savedAt / secondsAway / save) and paintable masks over sprites (mask.ts, me.setMask /
 * rubMask / paintMask / maskLeft / clearMask / removeMask / masks).
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as pc from 'playcanvas';
import { MAX_AWAY_SECONDS, SAVED_AT_KEY, awaySeconds, savedAtOf, stampSave } from '@sap/mminer/runtime/clock';
import { MaskLayer, MaskSet, attachMaskApi, type MaskActor } from '@sap/mminer/runtime/mask';
import { Game } from '@sap/mminer/runtime/game';
import { newProject, newVariable } from '@sap/mminer/core/defaults';
import { compileScript } from '@sap/mminer/runtime/scripts';
import { API_DOC } from '../src/ai/api-doc.js';

describe('wall clock and offline time', () => {
  it('stamps a save with the wall clock and reads it back in seconds', () => {
    const d = stampSave({ coins: 5 }, 1_700_000_000_123);
    expect(d.coins).toBe(5);
    expect(d[SAVED_AT_KEY]).toBe(1_700_000_000_123);
    expect(savedAtOf(d)).toBeCloseTo(1_700_000_000.123, 3);
    expect(savedAtOf({ coins: 5 })).toBe(0);
    expect(savedAtOf(null)).toBe(0);
  });

  it('away time: since the save, never negative (clock turned back), capped, 0 without a save', () => {
    expect(awaySeconds(1000, 4600)).toBe(3600);
    expect(awaySeconds(5000, 4600)).toBe(0);
    expect(awaySeconds(0, 4600)).toBe(0);
    expect(awaySeconds(1, 1 + MAX_AWAY_SECONDS * 3)).toBe(MAX_AWAY_SECONDS);
    expect(awaySeconds(1000, 1500, 120)).toBe(120);
  });

  const realStorage = (globalThis as { localStorage?: unknown }).localStorage;
  afterEach(() => { (globalThis as { localStorage?: unknown }).localStorage = realStorage; });

  it('a game saves the time with its saved variables and, opened later, knows how long it was away', () => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
    const p = newProject('Clock test', '2d');
    p.variables = [newVariable('cash', 0, true), newVariable('temp', 0)];
    const g1 = new Game({} as HTMLElement, p, { headless: true });
    (g1 as unknown as { vars: Map<string, unknown> }).vars.set('cash', 42);
    const before = Date.now() / 1000;
    g1.save();
    const raw = JSON.parse(store.get(`mminer:save:${p.id}`)!);
    expect(raw.cash).toBe(42);
    expect(raw.temp).toBeUndefined();
    expect(raw[SAVED_AT_KEY] / 1000).toBeGreaterThanOrEqual(before - 1);
    expect(g1.savedAt).toBeGreaterThanOrEqual(before - 1);
    // Pretend that save was two hours ago, then open the game again.
    raw[SAVED_AT_KEY] -= 2 * 3600 * 1000;
    store.set(`mminer:save:${p.id}`, JSON.stringify(raw));
    const g2 = new Game({} as HTMLElement, p, { headless: true });
    g2.loadSaved();
    expect((g2 as unknown as { vars: Map<string, unknown> }).vars.get('cash')).toBe(42);
    expect(g2.secondsAway).toBeGreaterThan(2 * 3600 - 5);
    expect(g2.secondsAway).toBeLessThan(2 * 3600 + 5);
    const api = (g2 as unknown as { api: { now(): number; secondsAway: number; savedAt: number; save(): void } }).api;
    expect(api.secondsAway).toBe(g2.secondsAway);
    expect(Math.abs(api.now() - Date.now() / 1000)).toBeLessThan(2);
    expect(api.savedAt).toBeCloseTo(raw[SAVED_AT_KEY] / 1000, 2);
    // game.save() from a script writes now and moves savedAt on.
    api.save();
    expect(Math.abs(api.savedAt - Date.now() / 1000)).toBeLessThan(2);
  });

  it('is in the script API doc', () => {
    for (const k of ['game.now()', 'game.secondsAway', 'game.savedAt', 'game.save()', 'me.setMask', 'me.rubMask', 'me.paintMask', 'me.maskLeft']) expect(API_DOC).toContain(k);
    // An AI script may use them (no banned names).
    const c = compileScript({ source: 'behaviour("T", { start(me, game) { const t = game.now(); if (game.secondsAway > 60) game.save(); me.setMask({ color: "#663300" }); me.rubMask(me.position, 0.5); } });', from: 'ai', lang: 'js', name: 'T' });
    expect(c.error).toBeUndefined();
  });
});

describe('paintable masks', () => {
  it('a full layer starts covered everywhere inside its area and nowhere outside', () => {
    const l = new MaskLayer({ cols: 40, rows: 20, areas: [[0.25, 0.25, 0.5, 0.5, 'rect']], cover: 1, noise: 0 }, 2);
    expect(l.left()).toBe(1);
    const at = (u: number, v: number) => l.alpha[Math.floor((1 - v) * l.rows) * l.cols + Math.floor(u * l.cols)];
    expect(at(0.5, 0.5)).toBeCloseTo(1, 5);
    expect(at(0.05, 0.05)).toBe(0);
    expect(at(0.95, 0.5)).toBe(0);
    // An ellipse area: the corners of its box stay clean.
    const e = new MaskLayer({ cols: 40, rows: 40, areas: [[0, 0, 1, 1, 'ellipse']], noise: 0 });
    expect(e.alpha[0]).toBe(0);
    expect(e.alpha[20 * 40 + 20]).toBeGreaterThan(0.9);
  });

  it('cover < 1 leaves clean gaps between blotches, and the same seed gives the same dirt', () => {
    const a = new MaskLayer({ cols: 48, rows: 48, cover: 0.45, noise: 0.8, seed: 5 });
    const b = new MaskLayer({ cols: 48, rows: 48, cover: 0.45, noise: 0.8, seed: 5 });
    const c = new MaskLayer({ cols: 48, rows: 48, cover: 0.45, noise: 0.8, seed: 9 });
    const clean = [...a.alpha].filter((x) => x === 0).length / a.alpha.length;
    expect(clean).toBeGreaterThan(0.15);
    expect(clean).toBeLessThan(0.85);
    expect([...a.alpha]).toEqual([...b.alpha]);
    expect([...a.alpha]).not.toEqual([...c.alpha]);
  });

  it('rubbing takes dirt off in a soft circle, only where the brush is, and reports how much', () => {
    const l = new MaskLayer({ cols: 50, rows: 50, noise: 0 });
    const took = l.brush(0.5, 0.5, 0.1, 0.1, 1, true);
    expect(took).toBeGreaterThan(0.01);
    expect(took).toBeLessThan(0.05);           // a circle of radius 0.1 is ~3% of the square
    expect(l.left()).toBeCloseTo(1 - took, 5);
    const centre = l.alpha[25 * 50 + 25], edge = l.alpha[25 * 50 + 29], far = l.alpha[5 * 50 + 5];
    expect(centre).toBe(0);
    expect(edge).toBeGreaterThan(0);            // the rim is softer
    expect(far).toBe(1);
    // A weak brush needs several passes.
    const w = new MaskLayer({ cols: 20, rows: 20, noise: 0 });
    w.brush(0.5, 0.5, 0.2, 0.2, 0.3, true);
    expect(w.alpha[10 * 20 + 10]).toBeCloseTo(0.7, 1);
    for (let i = 0; i < 4; i++) w.brush(0.5, 0.5, 0.2, 0.2, 0.3, true);
    expect(w.alpha[10 * 20 + 10]).toBe(0);
    // Rubbing a clean spot takes nothing.
    expect(w.brush(0.5, 0.5, 0.05, 0.05, 1, true)).toBe(0);
  });

  it('painting puts the layer back, never past its opacity or outside its areas', () => {
    const l = new MaskLayer({ cols: 30, rows: 30, opacity: 0.6, areas: [[0, 0, 0.5, 1, 'rect']], noise: 0 });
    l.clear();
    expect(l.left()).toBe(0);
    for (let i = 0; i < 5; i++) l.brush(0.25, 0.5, 0.2, 0.2, 1, false);
    expect(Math.max(...l.alpha)).toBeLessThanOrEqual(0.6 + 1e-6);
    l.brush(0.8, 0.5, 0.15, 0.15, 1, false);
    expect(l.alpha[15 * 30 + 24]).toBe(0);      // right half is outside the area
    expect(l.left()).toBeGreaterThan(0);
  });

  it('pixels: tone in RGB, coverage in alpha, first row is the top of the sprite', () => {
    const l = new MaskLayer({ cols: 4, rows: 4, color: '#FF0000', color2: '#FF0000', noise: 0, areas: [[0, 0.5, 1, 0.5, 'rect']] });
    const px = l.pixels();
    expect(px.length).toBe(64);
    expect(px[0]).toBe(255); expect(px[1]).toBe(0);
    expect(px[3]).toBeGreaterThan(200);          // top row (inside the upper-half area)
    expect(px[15 * 4 + 3]).toBe(0);             // bottom row: outside
  });

  it('a mask set brushes in world units on a moved and scaled sprite, picks the top dirty layer, and adds layers up', () => {
    const pos = [3, 2, 0], scl = [2, 2];
    const set = new MaskSet({ width: 2, height: 1, toLocal: (p) => [(p[0] - pos[0]) / scl[0], (p[1] - pos[1]) / scl[1]], scale: () => [scl[0], scl[1]] as [number, number] });
    set.set({ layer: 'rust', noise: 0 });
    set.set({ layer: 'mud', noise: 0 });
    expect(set.names()).toEqual(['rust', 'mud']);
    // The sprite spans x 1..5, y 1..3 in the world. Rub its right end: the mud (top layer) goes first.
    const took = set.brush([4.5, 2, 0], 0.5, 1, true);
    expect(took).toBeGreaterThan(0);
    expect(set.left('mud')).toBeLessThan(1);
    expect(set.left('rust')).toBe(1);
    // Outside the sprite: nothing.
    expect(set.brush([9, 9, 0], 0.5, 1, true)).toBe(0);
    // A named layer is rubbed even under another one.
    set.brush([2, 2, 0], 0.5, 1, true, 'rust');
    expect(set.left('rust')).toBeLessThan(1);
    // Once the mud is gone, an unnamed rub works on the rust.
    set.clear('mud');
    expect(set.get()!.name).toBe('rust');
    expect(set.left()).toBeLessThan(0.5);
    set.remove('rust');
    expect(set.names()).toEqual(['mud']);
  });

  it('attachMaskApi works on a real entity (data only without graphics): world point to sprite spot through its transform', () => {
    const e = new pc.Entity('car');
    e.setPosition(10, 5, 0);
    e.setLocalScale(2, 2, 1);
    const actor = { entity: e, built: { obj: { sprite: { width: 3, height: 1.5 } } } } as unknown as MaskActor & Record<string, (...a: unknown[]) => unknown>;
    attachMaskApi(actor);
    expect(actor.setMask({ layer: 'mud', noise: 0 })).toBe('mud');
    expect((actor as unknown as { masks: string[] }).masks).toEqual(['mud']);
    expect(actor.maskLeft()).toBe(1);
    // Sprite covers x 7..13, y 3.5..6.5. A rub at its middle takes some; one at x 20 none.
    expect(actor.rubMask([10, 5, 0], 1) as number).toBeGreaterThan(0);
    expect(actor.rubMask([20, 5, 0], 1)).toBe(0);
    const left = actor.maskLeft() as number;
    expect(left).toBeLessThan(1);
    // Scrub everything with sweeps.
    for (let x = 7; x <= 13; x += 0.4) for (let y = 3.5; y <= 6.5; y += 0.4) actor.rubMask([x, y, 0], 0.8);
    expect(actor.maskLeft()).toBeLessThan(0.02);
    actor.paintMask([10, 5, 0], 1, 1);
    expect(actor.maskLeft() as number).toBeGreaterThan(0);
    actor.clearMask();
    expect(actor.maskLeft()).toBe(0);
    actor.removeMask('mud');
    expect((actor as unknown as { masks: string[] }).masks).toEqual([]);
    expect(actor.rubMask([10, 5, 0], 1)).toBe(0);
  });
});
