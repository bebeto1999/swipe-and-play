import type { ImageLookId } from '../looks';
import { circle, ellipse, fade, line, path, poly, rect, rotate, stroke } from '../svg';
import type { Draw } from './kit';

/**
 * Flick's slots. `puck` (128 box, drawn 28 px and spun as it flies: round, readable at any angle);
 * `goal` (160, drawn about 64 px, centred on the point the puck must drop through: the opening sits
 * on the box's middle); `wall` (64x256) is stretched over each wall's own shape, its long axis along
 * the wall's (the engine turns it for a lying wall), so it is made of bands that survive stretching.
 */
const puck: Record<ImageLookId, Draw> = {
  neon: (p) => [circle(64, 64, 58, p.ink), circle(64, 64, 50, 'none', stroke(p.trim, 8)), circle(64, 64, 30, 'none', stroke(p.body, 7)), circle(64, 64, 11, p.accent)],
  // A terracotta disc with a zigzag band.
  desert: (p) => [
    circle(64, 64, 58, p.trim),
    path(`M${Array.from({ length: 16 }, (_, i) => {
      const a = (i * 22.5 * Math.PI) / 180;
      const rr = i % 2 ? 30 : 42;
      return `${Math.round((64 + rr * Math.cos(a)) * 10) / 10} ${Math.round((64 + rr * Math.sin(a)) * 10) / 10}`;
    }).join(' L')} Z`, 'none', stroke(p.light, 5)),
    circle(64, 64, 12, p.accent),
    circle(44, 40, 9, p.light, fade(0.45)),
  ],
  // A vinyl record.
  'night-city': (p) => [
    circle(64, 64, 58, p.ink),
    ...[48, 40, 32].map((rr) => circle(64, 64, rr, 'none', stroke(p.light, 2, 0.18))),
    circle(64, 64, 22, p.accent),
    circle(64, 64, 4, p.sky2),
    path('M30 30 A48 48 0 0 1 64 16', 'none', stroke(p.light, 4, 0.35)),
  ],
  // A beach ball.
  beach: (p) => [
    circle(64, 64, 58, p.light),
    ...[p.body, p.trim, p.accent].map((color, i) => {
      const a0 = ((-90 + i * 120) * Math.PI) / 180;
      const a1 = a0 + Math.PI / 3;
      const at = (a: number) => `${Math.round((64 + 58 * Math.cos(a)) * 100) / 100} ${Math.round((64 + 58 * Math.sin(a)) * 100) / 100}`;
      return path(`M64 64 L${at(a0)} A58 58 0 0 1 ${at(a1)} Z`, color);
    }),
    circle(64, 64, 58, 'none', stroke(p.ink, 3, 0.25)),
    circle(64, 64, 9, p.light),
  ],
  // A hockey puck.
  ice: (p) => [circle(64, 64, 58, '#16212c'), circle(64, 64, 46, 'none', stroke(p.light, 3, 0.25)), ellipse(52, 40, 26, 12, p.light, fade(0.25)), rect(40, 58, 48, 12, p.pop, 6)],
  // A frosted doughnut with sprinkles.
  candy: (p, r) => {
    const colors = [p.trim, p.accent, p.light, p.pop];
    return [
      path('M64 6 A58 58 0 1 1 63.9 6 Z M64 46 A18 18 0 1 0 64.1 46 Z', '#e8b06a', { 'fill-rule': 'evenodd' }),
      path('M64 16 Q96 12 108 44 Q118 70 104 92 Q88 116 60 112 Q30 112 20 84 Q10 54 30 30 Q44 16 64 16 Z M64 42 A22 22 0 1 0 64.1 42 Z', p.body, { 'fill-rule': 'evenodd' }),
      ...Array.from({ length: 12 }, (_, i) => {
        const a = (i * 30 + r() * 12) * (Math.PI / 180);
        const x = 64 + 34 * Math.cos(a);
        const y = 64 + 34 * Math.sin(a);
        return rect(x, y, 10, 4, colors[i % colors.length] ?? p.light, 2, { transform: rotate(r() * 180, x, y) });
      }),
    ];
  },
  // A cooling lava ball.
  ember: (p) => [circle(64, 64, 58, p.ground2), path('M20 50 L50 60 L64 30 M50 60 L60 100 M64 30 L96 48 L108 80 M96 48 L84 76 L60 100', 'none', stroke(p.accent, 6)), circle(64, 64, 58, 'none', stroke(p.body, 4, 0.5))],
  // A coconut.
  jungle: (p) => [
    circle(64, 64, 58, p.ground),
    ...Array.from({ length: 8 }, (_, i) => line(64 + 50 * Math.cos(i * 0.8), 64 + 50 * Math.sin(i * 0.8), 64 + 30 * Math.cos(i * 0.8 + 0.3), 64 + 30 * Math.sin(i * 0.8 + 0.3), p.ground2, 3)),
    circle(52, 50, 7, p.ink, fade(0.7)),
    circle(76, 50, 7, p.ink, fade(0.7)),
    circle(64, 72, 7, p.ink, fade(0.7)),
  ],
};

/** The goal's opening: an ellipse on the box's middle row, rim colour and inside colour. */
const mouth = (rim: string, inside: string) => [ellipse(80, 80, 54, 14, inside), ellipse(80, 80, 54, 14, 'none', stroke(rim, 7))];

const goal: Record<ImageLookId, Draw> = {
  // A neon hoop with a backboard and a net.
  neon: (p) => [
    rect(36, 8, 88, 58, p.ink, 8),
    rect(36, 8, 88, 58, 'none', 8, stroke(p.trim, 5)),
    rect(62, 28, 36, 26, 'none', 4, stroke(p.body, 4)),
    ...[30, 50, 70, 90, 110, 130].map((x) => line(x, 86, 80 + (x - 80) * 0.55, 146, p.light, 3, fade(0.7))),
    path('M50 146 Q80 156 110 146', 'none', stroke(p.light, 3, 0.7)),
    ellipse(80, 80, 54, 14, 'none', stroke(p.body, 8)),
  ],
  // A clay pot.
  desert: (p) => [path('M30 82 Q16 128 48 150 L112 150 Q144 128 130 82 Z', p.trim), path('M38 112 Q80 124 122 112', 'none', stroke(p.accent, 6)), ...mouth(p.ground2, p.ink)],
  // A street bin with its lid off.
  'night-city': (p) => [
    rect(34, 82, 92, 70, p.body2, 6),
    ...[54, 80, 106].map((x) => line(x, 92, x, 144, p.ink, 4, fade(0.4))),
    rect(30, 22, 100, 14, p.body, 6, { transform: rotate(-16, 80, 30) }),
    ...mouth(p.body, p.ink),
  ],
  // A sand pail with a handle.
  beach: (p) => [poly([[28, 82], [132, 82], [118, 152], [42, 152]], p.body), path('M28 82 Q80 10 132 82', 'none', stroke(p.trim, 6)), rect(40, 118, 80, 10, p.light, 5, fade(0.6)), ...mouth(p.light, p.ink)],
  // A hockey net seen from above.
  ice: (p) => [
    path('M26 80 Q26 150 80 150 Q134 150 134 80', p.light, fade(0.5)),
    ...[44, 62, 80, 98, 116].map((x) => line(x, 88, x, 146, p.ink, 2, fade(0.35))),
    ...[104, 124].map((y) => line(30, y, 130, y, p.ink, 2, fade(0.35))),
    ...mouth(p.pop, p.body2),
  ],
  // A sweet jar.
  candy: (p) => [
    rect(30, 80, 100, 72, p.light, 18, fade(0.55)),
    ...[[54, 128, p.body], [80, 136, p.trim], [104, 126, p.accent], [66, 112, p.pop], [94, 108, p.body]].map(([x, y, c]) => circle(Number(x), Number(y), 11, String(c))),
    rect(30, 80, 100, 72, 'none', 18, stroke(p.light, 4)),
    ...mouth(p.body, p.ink),
  ],
  // A cauldron over flames.
  ember: (p) => [
    path('M60 150 Q70 128 80 150 Q90 126 100 150 Z', p.trim),
    path('M28 82 Q20 140 80 140 Q140 140 132 82 Z', p.ink),
    rect(36, 136, 10, 16, p.ink, 4),
    rect(114, 136, 10, 16, p.ink, 4),
    ...mouth(p.ground2, p.accent),
  ],
  // A woven basket.
  jungle: (p) => [
    path('M30 82 Q34 150 80 150 Q126 150 130 82 Z', p.ground),
    ...[100, 118, 136].map((y) => path(`M36 ${y} Q80 ${y + 10} 124 ${y}`, 'none', stroke(p.ground2, 4))),
    ...[56, 80, 104].map((x) => line(x, 92, x, 146, p.ground2, 3, fade(0.6))),
    ellipse(30, 70, 16, 7, p.body, { transform: rotate(-30, 30, 70) }),
    ...mouth(p.ground2, p.ink),
  ],
};

const WW = 64;
const WH = 256;

const wall: Record<ImageLookId, Draw> = {
  // A dark bar with neon edges.
  neon: (p) => [rect(0, 0, WW, WH, p.ink), rect(0, 0, 8, WH, p.trim), rect(56, 0, 8, WH, p.trim), rect(28, 0, 8, WH, p.body, 0, fade(0.6))],
  // Sandstone layers.
  desert: (p) => [rect(0, 0, WW, WH, p.ground), ...Array.from({ length: 8 }, (_, i) => rect(0, i * 32, WW, 14, i % 2 ? p.trim : p.ground2, 0, fade(0.7)))],
  // Bricks.
  'night-city': (p) => {
    const out = [rect(0, 0, WW, WH, p.ground2)];
    for (let y = 0; y < WH; y += 32) {
      const offset = (y / 32) % 2 === 0 ? 0 : -WW / 2;
      for (let x = offset; x < WW; x += WW) out.push(rect(x + 2, y + 2, WW - 4, 28, p.body2, 3));
    }
    return out;
  },
  // Driftwood planks.
  beach: (p) => [rect(0, 0, WW, WH, p.ground2), line(32, 0, 32, WH, p.ink, 3, fade(0.45)), ...[0, 1].flatMap((i) => [line(10 + i * 32, 20, 10 + i * 32, 236, p.ink, 2, fade(0.2)), circle(16 + i * 32, 16, 3, p.ink, fade(0.6)), circle(16 + i * 32, 240, 3, p.ink, fade(0.6))])],
  // An ice pillar.
  ice: (p) => [rect(0, 0, WW, WH, p.trim), rect(0, 0, 10, WH, p.body, 0, fade(0.35)), rect(14, 0, 8, WH, p.light, 0, fade(0.6)), rect(40, 0, 4, WH, p.light, 0, fade(0.5))],
  // A candy cane stripe.
  candy: (p) => [rect(0, 0, WW, WH, p.light), ...Array.from({ length: 9 }, (_, i) => poly([[0, i * 32 - 8], [WW, i * 32 - 40], [WW, i * 32 - 22], [0, i * 32 + 10]], p.body))],
  // A basalt column with glowing seams.
  ember: (p) => [rect(0, 0, WW, WH, p.ground2), ...[60, 130, 200].map((y) => path(`M0 ${y} L20 ${y - 8} L44 ${y + 6} L64 ${y - 4}`, 'none', stroke(p.accent, 4, 0.75))), rect(0, 0, 6, WH, p.ink, 0, fade(0.5))],
  // A bamboo cane.
  jungle: (p) => [rect(0, 0, WW, WH, p.body), ...[64, 128, 192].map((y) => rect(0, y - 3, WW, 8, p.body2)), rect(12, 0, 8, WH, p.light, 0, fade(0.3))],
};

export const FLICK_IMAGES: Readonly<Record<string, Record<ImageLookId, Draw>>> = { puck, goal, wall };
