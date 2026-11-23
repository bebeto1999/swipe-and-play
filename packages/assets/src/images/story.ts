import { IMAGE_LOOK_IDS, type ImageLookId } from '../looks';
import { circle, defs, ellipse, fade, group, line, path, poly, rect, stroke, vgrad } from '../svg';
import type { Draw } from './kit';
import { RUNNER_IMAGES } from './runner';
import { TAP_TIMING_IMAGES } from './tap-timing';

/**
 * Choice Story's slots (v1.2 step 2): three places and two characters, the sets and the cast a creator's
 * scenes pick from. Places (720x1280, cover the canvas; the text box and the choices sit over the lower
 * half, the character in the middle): `outside` is the look's landscape (the tap-timing backdrop of the
 * same look), `inside` a room in the look's colours with a window onto its sky, `night` the look's hills
 * under a moon and stars. Characters (256 box, drawn about 150 px above the text box): `hero` is the look's
 * tap-timing character, `friend` its runner, scaled up. Reused drawings are drawn under the story's own
 * entry names (gradient ids and seeded marks are the story entry's).
 */
const W = 720;
const H = 1280;

const room: Draw = (p, r, id) => {
  const wall = id('wall');
  const sky = id('sky');
  const out = [defs(vgrad(wall, p.sky2, p.ink), vgrad(sky, p.sky, p.accent)), rect(0, 0, W, H, `url(#${wall})`)];
  for (let x = 30; x < W; x += 60) out.push(rect(x, 0, 6, 900, p.light, 0, fade(0.06)));
  // The window onto the look's sky, with curtains.
  out.push(rect(400, 200, 250, 320, p.light, 10), rect(414, 214, 222, 292, `url(#${sky})`, 6));
  for (let i = 0; i < 6; i += 1) out.push(circle(430 + r() * 190, 230 + r() * 120, 2 + r() * 3, p.light, fade(0.7)));
  out.push(rect(520, 214, 10, 292, p.light), rect(414, 352, 222, 10, p.light));
  out.push(path('M384 184 Q420 360 392 540 L440 540 Q470 360 430 184 Z', p.body), path('M666 184 Q630 360 658 540 L610 540 Q580 360 620 184 Z', p.body));
  out.push(rect(370, 176, 310, 16, p.trim, 8));
  // A door, a framed picture and a lamp.
  out.push(rect(70, 430, 210, 480, p.body2, 16), rect(92, 456, 166, 190, p.light, 10, fade(0.12)), rect(92, 672, 166, 210, p.light, 10, fade(0.12)), circle(250, 680, 12, p.accent));
  out.push(rect(310, 290, 64, 84, p.trim, 6), rect(318, 298, 48, 68, p.pop, 4), circle(342, 324, 10, p.light, fade(0.7)));
  out.push(line(320, 900, 320, 720, p.ink, 6), poly([[282, 720], [358, 720], [340, 660], [300, 660]], p.accent), circle(320, 700, 70, p.accent, fade(0.18)));
  // The floor, its planks and a rug; a plant in the corner.
  out.push(rect(0, 900, W, H - 900, p.ground));
  for (let y = 940; y < H; y += 58) out.push(line(0, y, W, y, p.ground2, 4, fade(0.7)));
  out.push(ellipse(370, 1110, 270, 76, p.trim), ellipse(370, 1110, 230, 56, 'none', stroke(p.light, 6, 0.6)));
  out.push(rect(600, 820, 70, 90, p.trim, 10));
  for (const a of [-50, -20, 10, 40]) out.push(ellipse(635, 780, 20, 62, p.body, { transform: `rotate(${a} 635 830)` }));
  return out;
};

const night: Draw = (p, r, id) => {
  const sky = id('sky');
  const out = [defs(vgrad(sky, p.ink, p.sky2)), rect(0, 0, W, H, `url(#${sky})`)];
  for (let i = 0; i < 70; i += 1) out.push(circle(r() * W, r() * 760, 1 + r() * 2.6, p.light, fade(0.35 + r() * 0.6)));
  out.push(circle(520, 260, 96, p.light, fade(0.95)), circle(490, 236, 18, p.sky2, fade(0.22)), circle(552, 292, 12, p.sky2, fade(0.22)), circle(546, 222, 8, p.sky2, fade(0.22)));
  out.push(path(`M0 760 Q200 640 400 760 T720 720 V${H} H0 Z`, p.ground2, fade(0.85)));
  for (const [x, y, s] of [[90, 760, 1], [160, 740, 0.7], [610, 730, 0.9], [660, 750, 0.6]] as const) out.push(poly([[x - 40 * s, y], [x, y - 150 * s], [x + 40 * s, y]], p.ink, fade(0.85)));
  out.push(path(`M0 900 Q260 820 520 900 T720 880 V${H} H0 Z`, p.ground));
  out.push(path(`M0 1080 Q300 1010 720 1080 V${H} H0 Z`, p.ink, fade(0.35)));
  for (let i = 0; i < 16; i += 1) out.push(circle(r() * W, 820 + r() * 420, 3 + r() * 3, p.accent, fade(0.4 + r() * 0.5)));
  return out;
};

const each = (make: (look: ImageLookId) => Draw): Record<ImageLookId, Draw> => Object.fromEntries(IMAGE_LOOK_IDS.map((look) => [look, make(look)])) as Record<ImageLookId, Draw>;

const outside = each((look) => TAP_TIMING_IMAGES.backdrop![look]);
const inside = each(() => room);
const nightDrawings = each(() => night);
const hero = each((look) => TAP_TIMING_IMAGES.hero![look]);
const friend = each((look) => {
  const runner = RUNNER_IMAGES.runner![look];
  return (p, r, id) => [group('scale(2)', runner(p, r, id).join(''))];
});

export const STORY_IMAGES: Readonly<Record<string, Record<ImageLookId, Draw>>> = { outside, inside, night: nightDrawings, hero, friend };
