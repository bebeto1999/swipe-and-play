import type { ImageLookId, Palette } from '../looks';
import { circle, defs, ellipse, fade, group, line, path, poly, rect, rgrad, rotate, starPoints, stroke, vgrad } from '../svg';
import type { Draw } from './kit';
import { eyes, smile } from './kit';

/**
 * Tap Timing's slots. `hero` (256 box, drawn about 70 px on a phone) is the character the notes
 * land on; `target` (128, about 50 px) is a note riding the track; `backdrop` (720x1280, covers the
 * canvas) is the scene. The track runs across at 60% height, so backdrops keep that band quiet.
 */
const hero: Record<ImageLookId, Draw> = {
  // A robot: rounded head, a visor with two glowing eyes, an antenna.
  neon: (p) => [
    rect(40, 116, 14, 40, p.trim, 7),
    rect(202, 116, 14, 40, p.trim, 7),
    rect(52, 64, 152, 150, p.body, 44),
    rect(52, 64, 152, 150, 'none', 44, stroke(p.trim, 8, 0.55)),
    rect(72, 104, 112, 48, p.ink, 24),
    circle(104, 128, 22, p.trim, fade(0.3)),
    circle(152, 128, 22, p.trim, fade(0.3)),
    circle(104, 128, 12, p.trim),
    circle(152, 128, 12, p.trim),
    path('M100 180 Q128 198 156 180', 'none', stroke(p.ink, 8)),
    line(128, 64, 128, 30, p.ink, 6),
    circle(128, 26, 13, p.accent),
  ],
  // A cactus in a pot with a flower on top.
  desert: (p) => [
    rect(42, 88, 30, 74, p.body, 15),
    rect(42, 136, 64, 26, p.body, 13),
    rect(184, 68, 30, 74, p.body, 15),
    rect(150, 116, 64, 26, p.body, 13),
    rect(90, 44, 76, 182, p.body, 38),
    line(110, 70, 110, 200, p.body2, 5, fade(0.6)),
    line(146, 70, 146, 200, p.body2, 5, fade(0.6)),
    ...eyes(128, 112, 18, 10, p.ink, p.light),
    smile(128, 140, 16, p.ink, 6),
    ...[0, 72, 144, 216, 288].map((a) => circle(128 + 14 * Math.cos((a * Math.PI) / 180), 40 + 14 * Math.sin((a * Math.PI) / 180), 11, p.pop)),
    circle(128, 40, 8, p.accent),
    rect(76, 212, 104, 36, p.trim, 10),
    rect(70, 206, 116, 14, p.trim, 7, { stroke: p.ink, 'stroke-width': 3, 'stroke-opacity': 0.2 }),
  ],
  // A cat: round head, pointed ears, slit eyes, whiskers.
  'night-city': (p) => [
    poly([[56, 110], [74, 30], [122, 82]], p.body),
    poly([[200, 110], [182, 30], [134, 82]], p.body),
    poly([[72, 92], [80, 52], [104, 80]], p.accent, fade(0.7)),
    poly([[184, 92], [176, 52], [152, 80]], p.accent, fade(0.7)),
    circle(128, 144, 86, p.body),
    ellipse(128, 176, 48, 34, p.light, fade(0.18)),
    ellipse(96, 132, 19, 23, p.trim),
    ellipse(160, 132, 19, 23, p.trim),
    ellipse(96, 132, 5, 17, p.ink),
    ellipse(160, 132, 5, 17, p.ink),
    poly([[118, 160], [138, 160], [128, 172]], p.accent),
    path('M114 180 Q128 192 142 180', 'none', stroke(p.ink, 5)),
    line(40, 160, 92, 168, p.light, 3, fade(0.6)),
    line(40, 182, 92, 176, p.light, 3, fade(0.6)),
    line(216, 160, 164, 168, p.light, 3, fade(0.6)),
    line(216, 182, 164, 176, p.light, 3, fade(0.6)),
  ],
  // A crab: wide shell, eyes on stalks, two big claws.
  beach: (p) => [
    ...[-1, 1].flatMap((s) => [0, 1, 2].map((i) => line(128 + s * (56 + i * 14), 178, 128 + s * (88 + i * 18), 222 - i * 4, p.body2, 10))),
    line(76, 150, 46, 112, p.body2, 12),
    line(180, 150, 210, 112, p.body2, 12),
    circle(40, 96, 30, p.body),
    circle(216, 96, 30, p.body),
    poly([[30, 66], [44, 92], [62, 70]], p.sky, fade(0.9)),
    poly([[226, 66], [212, 92], [194, 70]], p.sky, fade(0.9)),
    ellipse(128, 164, 92, 62, p.body),
    ellipse(128, 150, 70, 34, p.light, fade(0.15)),
    line(108, 112, 100, 66, p.body2, 8),
    line(148, 112, 156, 66, p.body2, 8),
    circle(100, 60, 18, p.light),
    circle(156, 60, 18, p.light),
    circle(104, 62, 8, p.ink),
    circle(152, 62, 8, p.ink),
    smile(128, 172, 22, p.ink, 7),
    circle(84, 186, 8, p.body2, fade(0.6)),
    circle(172, 186, 8, p.body2, fade(0.6)),
  ],
  // A penguin with a scarf.
  ice: (p) => [
    ellipse(48, 150, 18, 46, p.body2, { transform: rotate(18, 48, 150) }),
    ellipse(208, 150, 18, 46, p.body2, { transform: rotate(-18, 208, 150) }),
    ellipse(128, 138, 82, 102, p.body),
    ellipse(128, 164, 56, 76, p.light),
    ...eyes(128, 98, 20, 10, p.ink, p.light),
    poly([[114, 116], [142, 116], [128, 136]], p.accent),
    rect(62, 124, 132, 18, p.pop, 9),
    rect(150, 132, 18, 46, p.pop, 7),
    ellipse(100, 238, 24, 10, p.accent),
    ellipse(156, 238, 24, 10, p.accent),
  ],
  // A gumdrop with sugar dots and a cherry.
  candy: (p, r) => [
    path('M44 228 Q40 72 128 62 Q216 72 212 228 Z', p.body),
    ...Array.from({ length: 16 }, () => circle(64 + r() * 128, 92 + r() * 120, 3 + r() * 3, p.light, fade(0.75))),
    ...eyes(128, 150, 26, 11, p.ink, p.light),
    smile(128, 178, 18, p.ink, 6),
    circle(84, 172, 12, p.accent, fade(0.7)),
    circle(172, 172, 12, p.accent, fade(0.7)),
    path('M128 56 Q134 30 154 22', 'none', stroke(p.trim, 5)),
    circle(124, 52, 18, p.pop),
    circle(118, 46, 5, p.light, fade(0.7)),
  ],
  // A flame with a hot core.
  ember: (p, r) => [
    path('M128 18 C170 78 214 108 202 170 C194 222 162 246 128 246 C94 246 62 222 54 170 C42 108 86 78 128 18 Z', p.body),
    path('M128 84 C152 120 176 140 170 182 C166 214 150 230 128 230 C106 230 90 214 86 182 C80 140 104 120 128 84 Z', p.trim),
    ...eyes(128, 170, 22, 11, p.ink, p.light),
    smile(128, 198, 16, p.ink, 6),
    ...Array.from({ length: 6 }, (_, i) => circle(40 + i * 36 + r() * 10, 24 + r() * 40, 3 + r() * 4, p.accent, fade(0.8))),
  ],
  // A frog: wide face, eyes on top, a big smile.
  jungle: (p) => [
    ellipse(128, 164, 104, 76, p.body),
    circle(80, 96, 36, p.body),
    circle(176, 96, 36, p.body),
    circle(80, 96, 23, p.light),
    circle(176, 96, 23, p.light),
    circle(84, 100, 11, p.ink),
    circle(172, 100, 11, p.ink),
    ellipse(128, 196, 60, 30, p.light, fade(0.3)),
    path('M68 160 Q128 214 188 160', 'none', stroke(p.ink, 8)),
    circle(58, 172, 13, p.accent, fade(0.65)),
    circle(198, 172, 13, p.accent, fade(0.65)),
    circle(112, 130, 7, p.body2, fade(0.7)),
    circle(150, 124, 5, p.body2, fade(0.7)),
  ],
};

const target: Record<ImageLookId, Draw> = {
  neon: (p) => [
    circle(64, 64, 58, 'none', stroke(p.trim, 6, 0.3)),
    circle(64, 64, 50, p.ink),
    circle(64, 64, 50, 'none', stroke(p.trim, 8)),
    circle(64, 64, 30, 'none', stroke(p.body, 7)),
    circle(64, 64, 12, p.accent),
  ],
  // A sun: rays round a disc.
  desert: (p) => [
    ...Array.from({ length: 8 }, (_, i) => rect(58, 6, 12, 30, p.trim, 6, { transform: rotate(i * 45, 64, 64) })),
    circle(64, 64, 36, p.accent),
    circle(64, 64, 36, 'none', stroke(p.trim, 5)),
    circle(52, 52, 8, p.light, fade(0.7)),
  ],
  // A glowing star.
  'night-city': (p) => [
    circle(64, 64, 56, p.trim, fade(0.18)),
    poly(starPoints(64, 66, 54, 5, 24), p.trim),
    poly(starPoints(64, 66, 30, 5, 13), p.light, fade(0.6)),
  ],
  // A starfish with dots.
  beach: (p) => [
    poly(starPoints(64, 68, 58, 5, 26), p.body, { stroke: p.body2, 'stroke-width': 6, 'stroke-linejoin': 'round' }),
    ...starPoints(64, 68, 34, 5).map(([x, y]) => circle(x, y, 5, p.light, fade(0.8))),
    circle(64, 68, 9, p.accent),
  ],
  // A snowflake on a frosty disc.
  ice: (p) => [
    circle(64, 64, 56, p.trim, fade(0.45)),
    ...Array.from({ length: 6 }, (_, i) =>
      group(rotate(i * 60, 64, 64), [line(64, 64, 64, 14, p.light, 7), line(64, 30, 52, 20, p.light, 5), line(64, 30, 76, 20, p.light, 5)].join('')),
    ),
    circle(64, 64, 10, p.body),
  ],
  // A lollipop swirl.
  candy: (p) => [
    circle(64, 64, 56, p.body),
    path(spiral(64, 64, 4, 44, 2.25), 'none', stroke(p.light, 8)),
    circle(44, 40, 7, p.light, fade(0.7)),
  ],
  // A fireball with a tail.
  ember: (p) => [
    path('M64 8 C84 34 112 46 108 76 C104 104 86 118 64 118 C42 118 24 104 20 76 C16 46 44 34 64 8 Z', p.accent),
    circle(64, 78, 36, p.body),
    circle(64, 82, 20, p.trim),
    circle(58, 74, 7, p.pop, fade(0.8)),
  ],
  // An orange with a leaf.
  jungle: (p) => [
    circle(64, 70, 50, p.accent),
    circle(64, 70, 50, 'none', stroke(p.body2, 3, 0.3)),
    ellipse(80, 20, 22, 10, p.body, { transform: rotate(-30, 80, 20) }),
    line(64, 22, 66, 34, p.body2, 5),
    circle(48, 54, 10, p.light, fade(0.45)),
  ],
};

const W = 720;
const H = 1280;

const backdrop: Record<ImageLookId, Draw> = {
  // Synthwave: a striped sun on the horizon and a perspective grid floor.
  neon: (p, r, id) => {
    const sky = id('sky');
    const sun = id('sun');
    const out = [defs(vgrad(sky, p.sky, p.sky2), vgrad(sun, p.pop, p.body)), rect(0, 0, W, H, `url(#${sky})`)];
    for (let i = 0; i < 40; i += 1) out.push(circle(r() * W, r() * 560, 1 + r() * 2.5, p.light, fade(0.3 + r() * 0.5)));
    out.push(circle(360, 500, 190, `url(#${sun})`));
    for (let i = 0; i < 6; i += 1) out.push(rect(150, 520 + i * 26, 420, 6 + i * 3, p.sky2));
    out.push(rect(0, 700, W, H - 700, p.ink));
    for (let i = -9; i <= 9; i += 1) out.push(line(360 + i * 18, 700, 360 + i * 140, H, p.body, 3, fade(0.55)));
    for (let k = 0; k < 9; k += 1) {
      const y = 700 + (H - 700) * ((k + 1) / 9) ** 2;
      out.push(line(0, y, W, y, p.body, 3, fade(0.55)));
    }
    out.push(rect(0, 696, W, 6, p.trim, 0, fade(0.8)));
    return out;
  },
  // Dunes under a big sun, mesas and cacti.
  desert: (p, r, id) => {
    const sky = id('sky');
    const out = [defs(vgrad(sky, p.sky, p.sky2)), rect(0, 0, W, H, `url(#${sky})`), circle(520, 330, 120, p.accent, fade(0.9))];
    out.push(poly([[0, 640], [80, 520], [220, 520], [280, 640]], p.trim, fade(0.55)));
    out.push(poly([[420, 640], [470, 470], [600, 470], [680, 640]], p.trim, fade(0.45)));
    out.push(path(`M0 620 Q180 540 360 620 T720 600 V${H} H0 Z`, p.ground));
    out.push(path(`M0 980 Q200 900 420 980 T720 960 V${H} H0 Z`, p.ground2));
    for (const [x, y, s] of [[110, 600, 1], [610, 590, 0.8], [520, 1000, 1.3]] as const) {
      out.push(rect(x - 14 * s, y - 120 * s, 28 * s, 124 * s, p.body2, 14 * s));
      out.push(rect(x - 44 * s, y - 90 * s, 18 * s, 50 * s, p.body2, 9 * s), rect(x - 44 * s, y - 56 * s, 40 * s, 16 * s, p.body2, 8 * s));
      out.push(rect(x + 26 * s, y - 104 * s, 18 * s, 50 * s, p.body2, 9 * s), rect(x + 6 * s, y - 70 * s, 40 * s, 16 * s, p.body2, 8 * s));
    }
    for (let i = 0; i < 24; i += 1) out.push(ellipse(r() * W, 1020 + r() * 240, 6 + r() * 10, 3 + r() * 4, p.ink, fade(0.12)));
    return out;
  },
  // A skyline at night: a moon, stars, two rows of towers with lit windows.
  'night-city': (p, r, id) => {
    const sky = id('sky');
    const out = [defs(vgrad(sky, p.sky, p.sky2)), rect(0, 0, W, H, `url(#${sky})`)];
    for (let i = 0; i < 50; i += 1) out.push(circle(r() * W, r() * 620, 1 + r() * 2, p.light, fade(0.3 + r() * 0.6)));
    out.push(circle(560, 220, 80, p.light, fade(0.92)), circle(536, 200, 14, p.sky2, fade(0.25)), circle(586, 246, 10, p.sky2, fade(0.25)));
    let x = -20;
    while (x < W) {
      const w = 70 + r() * 70;
      const h = 260 + r() * 300;
      out.push(rect(x, 880 - h, w, h + 400, p.body2, 0, fade(0.75)));
      x += w + 6;
    }
    x = -10;
    while (x < W) {
      const w = 90 + r() * 80;
      const h = 160 + r() * 240;
      const top = 1000 - h;
      out.push(rect(x, top, w, H - top, p.ink));
      for (let wy = top + 24; wy < top + Math.min(h, 220); wy += 34) {
        for (let wx = x + 14; wx < x + w - 20; wx += 26) if (r() < 0.45) out.push(rect(wx, wy, 12, 18, p.trim, 2, fade(0.55 + r() * 0.4)));
      }
      x += w + 10;
    }
    out.push(rect(40, 1060, 160, 30, p.accent, 15, fade(0.85)));
    return out;
  },
  // Sky, sea, sand, a palm and the sun.
  beach: (p, r, id) => {
    const sky = id('sky');
    const out = [defs(vgrad(sky, p.light, p.sky)), rect(0, 0, W, H, `url(#${sky})`), circle(170, 300, 100, p.accent, fade(0.9))];
    for (const [cx, cy] of [[480, 220], [560, 380]] as const) out.push(ellipse(cx, cy, 90, 26, p.light, fade(0.9)), ellipse(cx + 40, cy - 18, 50, 24, p.light, fade(0.9)));
    out.push(rect(0, 620, W, 360, p.sky2));
    for (let i = 0; i < 7; i += 1) out.push(path(`M${num2(r() * 600)} ${660 + i * 44} q30 -12 60 0 t60 0`, 'none', stroke(p.light, 5, 0.6)));
    out.push(path(`M0 940 Q360 880 720 940 V${H} H0 Z`, p.ground));
    out.push(path('M560 1150 Q540 900 600 640', 'none', stroke(p.ground2, 26)));
    for (const a of [-160, -120, -60, -20, 20]) out.push(ellipse(600, 640, 120, 26, p.trim, { transform: `${rotate(a, 600, 640)} translate(110 0)` }));
    for (let i = 0; i < 14; i += 1) out.push(circle(r() * W, 1020 + r() * 240, 4 + r() * 6, p.light, fade(0.6)));
    return out;
  },
  // Snowy peaks, icebergs and falling snow.
  ice: (p, r, id) => {
    const sky = id('sky');
    const out = [defs(vgrad(sky, p.sky, p.sky2)), rect(0, 0, W, H, `url(#${sky})`)];
    out.push(poly([[0, 700], [160, 380], [320, 700]], p.trim, fade(0.55)), poly([[260, 700], [470, 300], [700, 700]], p.trim, fade(0.7)));
    out.push(poly([[110, 480], [160, 380], [210, 480], [175, 460], [150, 490]], p.light), poly([[410, 420], [470, 300], [530, 420], [490, 400], [455, 430]], p.light));
    out.push(rect(0, 700, W, H - 700, p.ground));
    out.push(poly([[40, 1000], [120, 900], [230, 920], [280, 1000]], p.light), poly([[40, 1000], [120, 900], [140, 1000]], p.trim, fade(0.35)));
    out.push(poly([[460, 1120], [560, 1010], [690, 1040], [720, 1120]], p.light), poly([[460, 1120], [560, 1010], [580, 1120]], p.trim, fade(0.35)));
    for (let i = 0; i < 70; i += 1) out.push(circle(r() * W, r() * H, 2 + r() * 4, p.light, fade(0.5 + r() * 0.4)));
    return out;
  },
  // Pink sky, striped hills, lollipops and sprinkles.
  candy: (p, r, id) => {
    const sky = id('sky');
    const out = [defs(vgrad(sky, p.sky, p.sky2)), rect(0, 0, W, H, `url(#${sky})`)];
    for (const [cx, cy] of [[160, 200], [540, 320]] as const) out.push(circle(cx, cy, 50, p.light), circle(cx + 50, cy + 10, 40, p.light), circle(cx - 50, cy + 14, 36, p.light));
    for (const [x, h, c] of [[110, 420, p.trim], [600, 360, p.accent]] as const) {
      out.push(rect(x - 6, 980 - h, 12, h, p.light, 6), circle(x, 980 - h, 56, c), circle(x, 980 - h, 34, 'none', stroke(p.light, 8)));
    }
    out.push(ellipse(160, 1100, 340, 220, p.body), ellipse(600, 1160, 300, 200, p.body2));
    for (let i = 0; i < 6; i += 1) out.push(line(-60 + i * 90, 920, 40 + i * 90, 1280, p.light, 16, fade(0.35)));
    const colors = [p.trim, p.accent, p.pop, p.light];
    for (let i = 0; i < 46; i += 1) {
      const x = r() * W;
      const y = r() * H;
      out.push(rect(x, y, 18, 6, colors[i % colors.length] ?? p.light, 3, { transform: rotate(r() * 180, x, y), opacity: 0.8 }));
    }
    return out;
  },
  // A dark sky glowing red, a volcano with lava, rising embers.
  ember: (p, r, id) => {
    const sky = id('sky');
    const glow = id('glow');
    const out = [defs(vgrad(sky, p.sky, p.sky2), rgrad(glow, p.trim, p.sky2)), rect(0, 0, W, H, `url(#${sky})`)];
    out.push(circle(360, 470, 220, `url(#${glow})`, fade(0.45)));
    out.push(poly([[60, 900], [300, 470], [420, 470], [680, 900]], p.ink));
    out.push(path('M330 474 Q320 600 280 700 Q262 760 300 900 L340 900 Q300 760 330 680 Q360 600 370 474 Z', p.body));
    out.push(poly([[0, 900], [140, 760], [260, 900]], p.ground2), poly([[460, 900], [600, 740], [720, 860], [720, 900]], p.ground2));
    out.push(rect(0, 900, W, H - 900, p.ground));
    for (let i = 0; i < 6; i += 1) out.push(path(`M${num2(r() * 700)} ${1000 + i * 46} q40 -8 80 0 t80 0`, 'none', stroke(p.accent, 6, 0.5)));
    for (let i = 0; i < 50; i += 1) out.push(circle(r() * W, r() * 900, 2 + r() * 4, i % 2 ? p.trim : p.accent, fade(0.4 + r() * 0.5)));
    return out;
  },
  // Layered leaves, vines and flowers.
  jungle: (p, r, id) => {
    const sky = id('sky');
    const out = [defs(vgrad(sky, p.sky, p.sky2)), rect(0, 0, W, H, `url(#${sky})`)];
    for (let i = 0; i < 5; i += 1) out.push(path(`M${80 + i * 140} 0 Q${110 + i * 140} 300 ${70 + i * 140} 560`, 'none', stroke(p.body2, 8, 0.7)));
    for (let i = 0; i < 34; i += 1) {
      const x = r() * W;
      const y = i < 17 ? r() * 420 : 900 + r() * 380;
      out.push(ellipse(x, y, 70 + r() * 50, 24 + r() * 14, i % 3 === 0 ? p.body : p.body2, { transform: rotate(r() * 180, x, y), opacity: 0.85 }));
    }
    for (let i = 0; i < 8; i += 1) {
      const x = r() * W;
      const y = 920 + r() * 320;
      out.push(circle(x, y, 12, p.pop), circle(x, y, 5, p.trim));
    }
    return out;
  },
};

const num2 = (v: number) => Math.round(v * 100) / 100;

/** A spiral path from radius `r0` to `r1` over `turns` turns around (cx, cy). */
function spiral(cx: number, cy: number, r0: number, r1: number, turns: number): string {
  const steps = Math.round(turns * 16);
  const points: string[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const k = i / steps;
    const a = k * turns * 2 * Math.PI;
    const rr = r0 + (r1 - r0) * k;
    points.push(`${num2(cx + rr * Math.cos(a))} ${num2(cy + rr * Math.sin(a))}`);
  }
  return `M${points.join(' L')}`;
}

export const TAP_TIMING_IMAGES: Readonly<Record<string, Record<ImageLookId, Draw>>> = { hero, target, backdrop };
export type { Palette };
