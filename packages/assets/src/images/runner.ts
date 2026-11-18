import type { ImageLookId } from '../looks';
import { circle, ellipse, fade, line, path, poly, rect, rotate, starPoints, stroke } from '../svg';
import type { Draw } from './kit';

/**
 * Runner's slots. `runner` (128 box, drawn 46 px) faces right, feet near the bottom; `obstacle`
 * (96, fitted into a 30 px crate) stands on its base; `coin` (64, drawn 24 px and spun); `ground`
 * (720x160) is tiled along the track at its own aspect, so its left and right edges must meet:
 * every mark stays clear of the edges or repeats on a period that divides 720.
 */
const legs = (ink: string, shoe: string) => [rect(40, 92, 16, 28, ink, 7), rect(68, 88, 16, 32, ink, 7), rect(36, 112, 26, 10, shoe, 5), rect(64, 112, 26, 10, shoe, 5)];

const runner: Record<ImageLookId, Draw> = {
  // A robot runner with a visor and a chest light.
  neon: (p) => [
    ...legs(p.ink, p.trim),
    line(44, 20, 38, 6, p.ink, 4),
    circle(38, 6, 5, p.accent),
    rect(26, 18, 76, 78, p.body, 20),
    rect(26, 18, 76, 78, 'none', 20, stroke(p.trim, 4, 0.6)),
    rect(56, 34, 44, 22, p.ink, 11),
    circle(88, 45, 6, p.trim),
    circle(48, 72, 7, p.accent),
  ],
  // A fox with a white-tipped tail.
  desert: (p) => [
    path('M40 70 Q4 66 6 34 Q22 52 44 56 Z', p.trim),
    path('M6 34 Q4 46 16 50 Q10 40 6 34 Z', p.light),
    ...legs(p.ink, p.ink),
    ellipse(60, 72, 34, 28, p.trim),
    poly([[74, 30], [80, 4], [94, 26]], p.trim),
    poly([[94, 30], [106, 8], [110, 34]], p.trim),
    circle(90, 44, 24, p.trim),
    poly([[100, 44], [124, 54], [100, 62]], p.light),
    circle(122, 54, 4, p.ink),
    circle(96, 40, 5, p.ink),
    ellipse(62, 82, 18, 12, p.light, fade(0.85)),
  ],
  // A ninja with a headband trailing behind.
  'night-city': (p) => [
    ...legs(p.ink, p.ink),
    path('M34 34 Q14 30 4 40 Q16 26 4 20 Q22 22 36 28 Z', p.accent),
    rect(30, 16, 70, 82, p.body2, 22),
    rect(30, 30, 70, 10, p.accent, 4),
    rect(58, 44, 42, 16, p.light, 8),
    circle(86, 52, 5, p.ink),
    circle(72, 52, 4, p.ink),
    rect(36, 70, 30, 6, p.body, 3),
  ],
  // A round surfer with a cap and sunglasses.
  beach: (p) => [
    ...legs(p.ink, p.trim),
    circle(62, 58, 40, p.body),
    path('M26 46 Q30 12 64 12 Q96 12 98 42 Z', p.trim),
    rect(80, 34, 40, 10, p.trim, 5),
    rect(64, 46, 40, 14, p.ink, 7),
    path('M70 76 Q84 86 96 74', 'none', stroke(p.ink, 4)),
    ellipse(48, 74, 10, 6, p.accent, fade(0.6)),
  ],
  // A penguin, side on, with an orange beak.
  ice: (p) => [
    ellipse(44, 118, 16, 6, p.accent),
    ellipse(76, 118, 16, 6, p.accent),
    ellipse(62, 64, 38, 50, p.body),
    ellipse(72, 72, 24, 36, p.light),
    ellipse(42, 70, 10, 26, p.body2, { transform: rotate(16, 42, 70) }),
    circle(82, 36, 6, p.ink),
    circle(84, 34, 2, p.light),
    poly([[92, 40], [116, 48], [92, 54]], p.accent),
    rect(34, 52, 60, 10, p.pop, 5),
  ],
  // A gingerbread figure with icing.
  candy: (p) => [
    rect(36, 86, 18, 34, '#c27a3e', 9),
    rect(68, 86, 18, 34, '#c27a3e', 9),
    rect(14, 52, 30, 16, '#c27a3e', 8, { transform: rotate(-20, 30, 60) }),
    rect(80, 52, 30, 16, '#c27a3e', 8, { transform: rotate(20, 94, 60) }),
    rect(34, 46, 54, 52, '#c27a3e', 18),
    circle(62, 30, 24, '#c27a3e'),
    circle(70, 26, 3.5, p.ink),
    circle(56, 26, 3.5, p.ink),
    path('M54 36 Q62 42 72 36', 'none', stroke(p.light, 3)),
    circle(61, 62, 5, p.body),
    circle(61, 80, 5, p.trim),
    path('M38 112 h12 M70 112 h12', 'none', stroke(p.light, 3)),
  ],
  // A little dragon with a flame-tipped tail.
  ember: (p) => [
    path('M34 76 Q8 80 6 56 Q16 66 34 64 Z', p.body2),
    path('M6 56 Q0 44 10 36 Q8 48 14 52 Z', p.trim),
    ...legs(p.body2, p.ink),
    poly([[48, 50], [30, 18], [70, 44]], p.accent),
    ellipse(60, 72, 34, 28, p.body),
    circle(88, 44, 24, p.body),
    rect(96, 44, 26, 18, p.body, 9),
    poly([[80, 24], [86, 6], [94, 24]], p.trim),
    circle(94, 38, 5, p.ink),
    circle(116, 50, 2.5, p.ink),
    ellipse(62, 80, 18, 12, p.trim, fade(0.6)),
  ],
  // A dinosaur with back spikes and a big eye.
  jungle: (p) => [
    path('M36 80 Q6 82 2 66 Q18 70 38 66 Z', p.body),
    ...legs(p.body2, p.body2),
    ...[0, 1, 2, 3].map((i) => poly([[30 + i * 14, 50 - i * 3], [37 + i * 14, 34 - i * 3], [44 + i * 14, 50 - i * 3]], p.trim)),
    ellipse(58, 74, 34, 28, p.body),
    rect(64, 22, 58, 44, p.body, 20),
    circle(100, 38, 9, p.light),
    circle(103, 38, 5, p.ink),
    path('M86 58 h28', 'none', stroke(p.body2, 4)),
    rect(84, 72, 14, 6, p.body2, 3),
    ellipse(58, 84, 18, 12, p.light, fade(0.35)),
  ],
};

const obstacle: Record<ImageLookId, Draw> = {
  // A glowing striped barrier.
  neon: (p) => [
    rect(6, 18, 84, 74, p.ink, 10),
    ...[0, 1, 2].map((i) => poly([[14 + i * 22, 84], [32 + i * 22, 26], [46 + i * 22, 26], [28 + i * 22, 84]], i % 2 ? p.trim : p.body)),
    rect(6, 18, 84, 74, 'none', 10, stroke(p.trim, 5, 0.8)),
  ],
  // A cactus.
  desert: (p) => [
    rect(36, 6, 24, 88, p.body, 12),
    rect(10, 30, 16, 36, p.body, 8),
    rect(10, 54, 34, 14, p.body, 7),
    rect(70, 20, 16, 36, p.body, 8),
    rect(52, 44, 34, 14, p.body, 7),
    line(48, 14, 48, 88, p.body2, 3),
    rect(26, 86, 44, 10, p.ground2, 4),
  ],
  // A traffic cone.
  'night-city': (p) => [
    poly([[48, 4], [78, 86], [18, 86]], p.pop),
    poly([[38, 32], [58, 32], [64, 50], [32, 50]], p.light),
    poly([[28, 64], [68, 64], [72, 76], [24, 76]], p.light),
    rect(8, 82, 80, 12, p.ink, 4),
  ],
  // A sandcastle with a flag.
  beach: (p) => [
    rect(10, 50, 76, 44, p.ground2, 4),
    ...[10, 38, 66].map((x) => rect(x, 30, 20, 24, p.ground2, 2)),
    ...[10, 38, 66].map((x) => rect(x + 6, 24, 8, 8, p.ground2)),
    path('M38 94 v-18 a10 10 0 0 1 20 0 v18 Z', p.ink, fade(0.6)),
    line(48, 30, 48, 4, p.ink, 3),
    poly([[48, 4], [70, 10], [48, 16]], p.body),
  ],
  // An ice block with a crack.
  ice: (p) => [
    rect(6, 12, 84, 82, p.trim, 12),
    rect(6, 12, 84, 82, 'none', 12, stroke(p.light, 4, 0.8)),
    poly([[16, 22], [46, 22], [16, 52]], p.light, fade(0.7)),
    path('M60 30 L52 50 L64 58 L54 82', 'none', stroke(p.body2, 3, 0.6)),
  ],
  // A cupcake.
  candy: (p) => [
    poly([[16, 52], [80, 52], [72, 94], [24, 94]], p.trim),
    ...[30, 44, 58].map((x) => line(x, 56, x - 2, 92, p.light, 3, fade(0.7))),
    circle(30, 46, 18, p.light),
    circle(66, 46, 18, p.light),
    circle(48, 32, 22, p.light),
    circle(48, 12, 9, p.pop),
    rect(30, 36, 8, 3, p.body, 1.5),
    rect(56, 30, 8, 3, p.accent, 1.5),
  ],
  // A rock split by lava.
  ember: (p) => [
    poly([[6, 94], [14, 40], [40, 10], [72, 18], [90, 56], [90, 94]], p.ground2),
    poly([[14, 40], [40, 10], [50, 30], [30, 52]], p.light, fade(0.12)),
    path('M40 12 L44 40 L30 60 L38 94 M44 40 L70 56 L80 94', 'none', stroke(p.accent, 5)),
    path('M44 40 L70 56', 'none', stroke(p.trim, 2)),
  ],
  // A mossy stump.
  jungle: (p) => [
    rect(14, 28, 68, 66, p.ground, 10),
    ellipse(48, 28, 34, 10, '#d9a066'),
    ellipse(48, 28, 20, 5, 'none', stroke(p.ground, 2, 0.6)),
    line(30, 44, 30, 88, p.ground2, 3),
    line(62, 40, 62, 90, p.ground2, 3),
    ellipse(22, 22, 14, 7, p.body, { transform: rotate(-30, 22, 22) }),
    ellipse(76, 18, 14, 7, p.body, { transform: rotate(30, 76, 18) }),
  ],
};

const coin: Record<ImageLookId, Draw> = {
  neon: (p) => [poly(starPoints(32, 32, 28, 6, undefined, 0), p.accent), poly(starPoints(32, 32, 16, 6, undefined, 0), p.ink), poly(starPoints(32, 32, 28, 6, undefined, 0), 'none', stroke(p.trim, 3, 0.7))],
  desert: (p) => [circle(32, 32, 28, p.accent), circle(32, 32, 20, 'none', stroke(p.trim, 3)), circle(32, 32, 8, p.trim), circle(24, 22, 5, p.light, fade(0.7))],
  'night-city': (p) => [poly(starPoints(32, 34, 30, 5, 13), p.trim), circle(32, 34, 7, p.light, fade(0.7))],
  // A scallop shell.
  beach: (p) => [path('M32 58 L6 26 Q32 -6 58 26 Z', p.light), ...[14, 23, 32, 41, 50].map((x) => line(32, 56, x, 16, p.body, 3, fade(0.7))), rect(24, 52, 16, 8, p.body, 3)],
  // A cut crystal.
  ice: (p) => [poly([[32, 4], [58, 24], [32, 60], [6, 24]], p.trim), poly([[32, 4], [44, 24], [32, 60], [20, 24]], p.light, fade(0.7)), line(6, 24, 58, 24, p.light, 2)],
  // A wrapped sweet.
  candy: (p) => [poly([[2, 18], [18, 32], [2, 46]], p.trim), poly([[62, 18], [46, 32], [62, 46]], p.trim), circle(32, 32, 18, p.body), path('M22 32 Q32 18 42 32 Q32 46 22 32', 'none', stroke(p.light, 3))],
  ember: (p) => [poly([[32, 2], [56, 26], [32, 62], [8, 26]], p.accent), poly([[32, 12], [44, 26], [32, 48], [20, 26]], p.trim)],
  // A banana.
  jungle: (p) => [path('M10 18 Q12 54 54 50 Q56 44 50 44 Q22 44 18 14 Z', p.trim), line(14, 16, 10, 8, p.ground, 4), circle(50, 46, 3, p.ground)],
};

const GW = 720;
const GH = 160;

const ground: Record<ImageLookId, Draw> = {
  // A dark grid floor with a glowing edge.
  neon: (p) => [
    rect(0, 0, GW, GH, p.ground),
    ...Array.from({ length: 15 }, (_, i) => line(24 + i * 48, 16, 24 + i * 48, GH, p.body, 2, fade(0.4))),
    ...[56, 96, 136].map((y) => line(0, y, GW, y, p.body, 2, fade(0.3))),
    rect(0, 0, GW, 10, p.trim),
    rect(0, 10, GW, 8, p.trim, 0, fade(0.3)),
  ],
  // Sand with ripples and pebbles.
  desert: (p, r) => [
    rect(0, 0, GW, GH, p.ground),
    rect(0, 0, GW, 12, p.ground2),
    ...[44, 84, 124].map((y) => path(`M0 ${y} ${Array.from({ length: 8 }, () => 'q22.5 -10 45 0 t45 0').join(' ')}`, 'none', stroke(p.ground2, 4, 0.6))),
    ...Array.from({ length: 16 }, () => ellipse(30 + r() * 660, 30 + r() * 120, 4 + r() * 6, 3 + r() * 3, p.ink, fade(0.15))),
  ],
  // A rooftop: a ledge, tiles and vents.
  'night-city': (p, r) => [
    rect(0, 0, GW, GH, p.ground),
    rect(0, 0, GW, 18, p.ground2),
    rect(0, 18, GW, 4, p.trim, 0, fade(0.35)),
    ...Array.from({ length: 12 }, (_, i) => line(30 + i * 60, 22, 30 + i * 60, GH, p.ink, 2, fade(0.35))),
    ...[70, 115].map((y) => line(0, y, GW, y, p.ink, 2, fade(0.35))),
    ...Array.from({ length: 4 }, () => {
      const x = 40 + r() * 620;
      return rect(x, 40 + r() * 60, 36, 22, p.ground2, 4);
    }),
  ],
  // Wet sand with foam and shells.
  beach: (p, r) => [
    rect(0, 0, GW, GH, p.ground),
    rect(0, 0, GW, 14, p.trim, 0, fade(0.55)),
    path(`M0 18 ${Array.from({ length: 6 }, () => 'q30 -10 60 0 t60 0').join(' ')}`, 'none', stroke(p.light, 6, 0.85)),
    ...Array.from({ length: 14 }, () => circle(30 + r() * 660, 44 + r() * 100, 3 + r() * 5, p.ground2, fade(0.8))),
    ...Array.from({ length: 4 }, () => {
      const x = 40 + r() * 640;
      const y = 60 + r() * 80;
      return path(`M${num2(x)} ${num2(y)} l-10 -12 q10 -12 20 0 Z`, p.body, fade(0.8));
    }),
  ],
  // Packed ice under a lumpy snow cover.
  ice: (p, r) => [
    rect(0, 0, GW, GH, p.ground2),
    rect(0, 0, GW, 24, p.light),
    ...Array.from({ length: 12 }, (_, i) => circle(30 + i * 60, 22, 18, p.light)),
    ...Array.from({ length: 6 }, () => {
      const x = 40 + r() * 600;
      const y = 60 + r() * 60;
      return path(`M${num2(x)} ${num2(y)} l20 14 l-6 18 l22 10`, 'none', stroke(p.light, 3, 0.7));
    }),
    ...Array.from({ length: 10 }, () => circle(20 + r() * 680, 50 + r() * 100, 3, p.light, fade(0.6))),
  ],
  // Chocolate under dripping icing and sprinkles.
  candy: (p, r) => {
    const colors = [p.trim, p.accent, p.body, p.pop];
    return [
      rect(0, 0, GW, GH, p.ground),
      rect(0, 0, GW, 24, p.light),
      ...Array.from({ length: 10 }, () => rect(30 + r() * 640, 16, 18, 22 + r() * 26, p.light, 9)),
      ...Array.from({ length: 30 }, (_, i) => {
        const x = 20 + r() * 680;
        const y = 70 + r() * 80;
        return rect(x, y, 12, 4, colors[i % colors.length] ?? p.light, 2, { transform: rotate(r() * 180, x, y) });
      }),
    ];
  },
  // Dark rock with lava veins.
  ember: (p, r) => [
    rect(0, 0, GW, GH, p.ground),
    rect(0, 0, GW, 14, p.ground2),
    ...Array.from({ length: 5 }, (_, i) => {
      const x = 30 + i * 130 + r() * 50;
      return path(`M${num2(x)} 14 l30 36 l-14 30 l40 40`, 'none', stroke(p.accent, 5, 0.8));
    }),
    ...Array.from({ length: 12 }, () => circle(20 + r() * 680, 30 + r() * 120, 2 + r() * 3, p.trim, fade(0.7))),
  ],
  // Soil under grass, with roots and stones.
  jungle: (p, r) => [
    rect(0, 0, GW, GH, p.ground),
    rect(0, 0, GW, 22, p.body),
    ...Array.from({ length: 36 }, (_, i) => {
      const x = 10 + i * 20;
      return path(`M${x} 20 q${num2(r() * 6 - 3)} -12 ${num2(r() * 8 - 4)} -18`, 'none', stroke(i % 2 ? p.body : p.body2, 4));
    }),
    ...Array.from({ length: 4 }, () => {
      const x = 40 + r() * 600;
      return path(`M${num2(x)} 22 q20 40 0 70 q-10 20 10 40`, 'none', stroke(p.ground2, 4, 0.8));
    }),
    ...Array.from({ length: 10 }, () => ellipse(30 + r() * 660, 50 + r() * 100, 6 + r() * 8, 4 + r() * 4, p.ground2, fade(0.9))),
  ],
};

const num2 = (v: number) => Math.round(v * 100) / 100;

export const RUNNER_IMAGES: Readonly<Record<string, Record<ImageLookId, Draw>>> = { runner, obstacle, coin, ground };
