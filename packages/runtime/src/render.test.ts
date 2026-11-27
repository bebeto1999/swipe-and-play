// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { Renderer, canvasSpan, stageTransform, toStage } from './render';
import { fixture, run, started } from './test/decks';

describe('the stage', () => {
  it('letterboxes the world into the canvas, centred, and converts pixels back to stage units', () => {
    const phone = stageTransform(390, 844);
    expect(phone.scale).toBeCloseTo(390 / 360);
    expect(phone.ox).toBe(0);
    expect(phone.oy).toBeCloseTo((844 - 640 * (390 / 360)) / 2);
    const wide = stageTransform(1000, 640);
    expect(wide.scale).toBe(1);
    expect(wide.ox).toBe(320);
    expect(toStage(wide, 320 + 180, 320)).toEqual({ x: 180, y: 320 });
    expect(toStage(phone, 195, phone.oy + 320 * phone.scale)).toEqual({ x: 180, y: 320 });
  });

  it('v2.0 step 14b: spans the backdrop over the side bars of a world wider than 9:16 (Studio’s), never narrower than the stage', () => {
    // Studio's world on a Pixel 7: 412 by 655 letterboxes at 1.023 with side bars of 21.8 px (21.3 stage units each).
    const studio = stageTransform(412, 655);
    const span = canvasSpan(studio, 412);
    expect(span.left).toBeCloseTo(-studio.ox / studio.scale);
    expect(span.left).toBeLessThan(-20);
    expect(span.right - span.left).toBeCloseTo(412 / studio.scale);
    // A phone taller than 9:16 (the feed's card) has no side bars: the stage's own width.
    expect(canvasSpan(stageTransform(390, 844), 390)).toEqual({ left: 0, right: 360 });
  });
});

describe('the renderer', () => {
  const canvas = () => {
    const c = document.createElement('canvas');
    const g = c.getContext('2d');
    if (!g) throw new Error('no context');
    return g;
  };
  it('draws every fixture at every card kind without a throw and records the things it drew', () => {
    for (const name of ['run-hop', 'aim-knock', 'arena-swarm', 'beat-tap', 'ask-jump', 'tell-fork', 'dress-frog', 'mixed-frog'] as const) {
      const sim = started(fixture(name));
      run(sim, 30);
      const r = new Renderer({ deck: sim.deck, loadImage: () => Promise.resolve(null) });
      r.draw(canvas(), sim.snapshot(), 0.5, 390, 844);
      const parts = r.all();
      expect(parts.length, name).toBeGreaterThan(0);
      for (const p of parts) {
        expect(p.box.w, name).toBeGreaterThanOrEqual(0);
        expect(Number.isFinite(p.box.x), name).toBe(true);
      }
    }
  });
  it('v2.0 step 25: at game over the HUD steps aside (the over paper carries the score), so the card’s sticker never meets it', () => {
    const sim = started(fixture('run-hop'));
    run(sim, 30);
    const texts = (over: boolean) => {
      const g = canvas();
      const said: string[] = [];
      (g as unknown as { fillText: (t: string) => void }).fillText = (t: string) => void said.push(t);
      const snap = sim.snapshot();
      const r = new Renderer({ deck: sim.deck, loadImage: () => Promise.resolve(null) });
      r.draw(g, over ? { ...snap, over: { won: false, score: 7 } } : { ...snap, counts: snap.counts.map((c) => (c.role === 'score' ? { ...c, value: 7 } : c)) }, 0, 390, 844);
      return said;
    };
    expect(texts(false), 'the score sticker while it plays').toContain('7');
    const atOver = texts(true);
    expect(atOver).toContain('Game over');
    expect(atOver).toContain('Score 7');
    expect(atOver, 'no score sticker over the top of the screen').not.toContain('7');
  });
  it('the hit record answers in CSS pixels, topmost first, and the overlays are parts too', () => {
    const sim = started(fixture('tell-fork'));
    const r = new Renderer({ deck: sim.deck, loadImage: () => Promise.resolve(null) });
    r.draw(canvas(), sim.snapshot(), 0, 360, 640);
    const choice = r.all().find((p) => p.target.kind === 'scene');
    expect(choice?.target).toEqual({ kind: 'scene', index: 0, choice: 0 });
    if (!choice) throw new Error('no choice');
    expect(r.hitAt(choice.box.x + 5, choice.box.y + 5)?.target).toEqual(choice.target);
    expect(r.hitAt(-50, -50)).toBeNull();
  });
  it('asks for a picture once per art ref and only for a URL or a resolver’s answer', async () => {
    const sim = started(fixture('run-hop'));
    const asked: string[] = [];
    const r = new Renderer({
      deck: sim.deck,
      loadImage: (url) => {
        asked.push(url);
        return Promise.resolve(null);
      },
      resolveArt: (ref) => (ref === 'pack:hero' ? 'https://example.test/hero.png' : null),
    });
    r.draw(canvas(), sim.snapshot(), 0, 360, 640);
    r.draw(canvas(), sim.snapshot(), 0, 360, 640);
    await Promise.resolve();
    expect(asked).toEqual(['https://example.test/hero.png']);
  });
  it('v2.0 step 16: a drawing (at most 64 px a side) is drawn crisp, a bigger picture smooth; the pictures loaded are counted', async () => {
    const sim = started(fixture('run-hop'));
    const pictures: Record<string, { width: number; height: number }> = { 'photo:p-drawing001': { width: 32, height: 32 }, 'library/x.svg': { width: 256, height: 256 } };
    const deck = structuredClone(sim.deck);
    deck.things = deck.things.map((t) => (t.id === 'frog' ? { ...t, look: { ...t.look, art: 'photo:p-drawing001' } } : t.id === 'ground' ? { ...t, look: { ...t.look, art: 'library/x.svg' } } : t));
    const r = new Renderer({ deck, loadImage: (url) => Promise.resolve((pictures[url] ?? null) as unknown as HTMLImageElement), resolveArt: (ref) => ref });
    const g = canvas();
    let smoothing = true;
    Object.defineProperty(g, 'imageSmoothingEnabled', { get: () => smoothing, set: (on: boolean) => void (smoothing = on), configurable: true });
    const seen: Array<[number, boolean]> = [];
    const draw = g.drawImage.bind(g) as (...args: unknown[]) => void;
    g.drawImage = ((...args: unknown[]) => {
      const img = args[0] as { width: number };
      if (Object.values(pictures).includes(img as never)) seen.push([img.width, g.imageSmoothingEnabled]);
      else draw(...args);
    }) as typeof g.drawImage;
    r.draw(g, sim.snapshot(), 0, 360, 640);
    await Promise.resolve();
    await Promise.resolve();
    expect(r.picturesLoaded).toBe(2);
    r.draw(g, sim.snapshot(), 0, 360, 640);
    expect(seen).toContainEqual([32, false]);
    expect(seen).toContainEqual([256, true]);
    expect(g.imageSmoothingEnabled).toBe(true);
  });

  it('v2.0 step 18: a Beat card’s notes wear their lane’s thing (its picture, never a disc); its first placed thing hops on a hit', async () => {
    const base = fixture('beat-tap');
    const deck = structuredClone(base);
    deck.things.push({ id: 'berry', name: 'Berry', look: { art: 'berry.png', size: 'small' }, body: { is: 'still' } });
    const card = deck.cards[0];
    if (card?.kind !== 'beat') throw new Error('no beat');
    card.notes = ['berry'];
    const berry = { width: 40, height: 40 };
    const sim = started(deck);
    const r = new Renderer({ deck, loadImage: (url) => Promise.resolve((url === 'berry.png' ? berry : null) as unknown as HTMLImageElement), resolveArt: (ref) => ref });
    const g = canvas();
    let berries = 0;
    const draw = g.drawImage.bind(g) as (...args: unknown[]) => void;
    g.drawImage = ((...args: unknown[]) => {
      if (args[0] === berry) berries += 1;
      else draw(...args);
    }) as typeof g.drawImage;
    // The first note (at 0.5 s of the beat) comes into view: the picture is asked for, then drawn as the note.
    run(sim, 30);
    r.draw(g, sim.snapshot(), 0, 360, 640);
    await Promise.resolve();
    await Promise.resolve();
    r.draw(g, sim.snapshot(), 0, 360, 640);
    expect(berries).toBeGreaterThan(0);
    // The drum stands still until a note is hit on the line, then hops (display only: the simulation never moves it).
    const drumY = () => r.all().find((p) => p.target.kind === 'part' && p.target.id === 'drum')?.box.y ?? NaN;
    const still = drumY();
    const hitAt = Math.round((0.5 + 2) * 60);
    run(sim, hitAt - sim.tick - 1);
    sim.input({ kind: 'tap', x: 180, y: 500 });
    run(sim, 4);
    expect(sim.inspect()['count:score']).toBe(1);
    r.draw(g, sim.snapshot(), 0, 360, 640);
    expect(drumY()).toBeLessThan(still - 4);
    run(sim, 40);
    r.draw(g, sim.snapshot(), 0, 360, 640);
    expect(drumY()).toBeCloseTo(still, 5);
  });

  it('v2.0 step 18b: an Ask answer that shows a thing wears its picture; a Tell page’s speaker is drawn as a portrait', async () => {
    const picture = { width: 40, height: 40 };
    const drawn = (deck: ReturnType<typeof fixture>) => {
      const sim = started(deck);
      run(sim, 2);
      const r = new Renderer({ deck, loadImage: (url) => Promise.resolve((url === 'pic.png' ? picture : null) as unknown as HTMLImageElement), resolveArt: (ref) => ref });
      const g = canvas();
      let n = 0;
      const draw = g.drawImage.bind(g) as (...args: unknown[]) => void;
      g.drawImage = ((...args: unknown[]) => {
        if (args[0] === picture) n += 1;
        else draw(...args);
      }) as typeof g.drawImage;
      return async () => {
        r.draw(g, sim.snapshot(), 0, 360, 640);
        await Promise.resolve();
        await Promise.resolve();
        r.draw(g, sim.snapshot(), 0, 360, 640);
        return n;
      };
    };
    const quiz = structuredClone(fixture('ask-jump'));
    quiz.things.push({ id: 'pic', name: 'Picture', look: { art: 'pic.png', size: 'small' }, body: { is: 'still' } });
    const ask = quiz.cards[0];
    if (ask?.kind !== 'ask') throw new Error('no ask');
    ask.questions[0]!.shows = ['pic', 'pic', 'pic'];
    expect(await drawn(quiz)()).toBeGreaterThanOrEqual(3);
    const story = structuredClone(fixture('tell-fork'));
    story.things[0] = { ...story.things[0]!, look: { art: 'pic.png' } };
    // The frog itself (in the world) and its portrait on the page.
    expect(await drawn(story)()).toBeGreaterThanOrEqual(2);
  });
});
