import { IMAGE_LOOK_IDS, type ImageLookId } from '../looks';
import { circle, ellipse, fade, poly, rect, stroke } from '../svg';
import type { Draw } from './kit';
import { TAP_TIMING_IMAGES } from './tap-timing';

/**
 * Quiz's slots (v1.2 step 2). `backdrop` (720x1280, covers the canvas) is the look's scene turned into a
 * quiz-show stage: two spotlights from the top corners, a row of bulbs along the top and a round stage at
 * the foot; the question card and the answers sit over its middle, so the overlay keeps it quiet there.
 * `host` (256 box, drawn about 64 px over the question card) is the look's character on a spotlight disc.
 * Both reuse the tap-timing drawings of the same look under the quiz's own entry names (gradient ids and
 * the seeded marks are the quiz entry's), so they are new pictures of the same world.
 */
const W = 720;
const H = 1280;

function stage(base: Draw): Draw {
  return (p, r, id) => {
    const out = base(p, r, id);
    out.push(poly([[90, 0], [178, 0], [520, 1130], [230, 1130]], p.light, fade(0.11)));
    out.push(poly([[630, 0], [542, 0], [490, 1130], [200, 1130]], p.light, fade(0.11)));
    out.push(rect(0, 0, W, 54, p.ink, 0, fade(0.55)));
    for (let x = 24; x < W; x += 48) out.push(circle(x, 27, 9, (x / 48) % 2 < 1 ? p.accent : p.pop, fade(0.9)));
    out.push(ellipse(W / 2, H - 70, 420, 120, p.ink, fade(0.4)));
    out.push(ellipse(W / 2, H - 92, 380, 92, 'none', stroke(p.accent, 8, 0.7)));
    return out;
  };
}

function host(base: Draw): Draw {
  return (p, r, id) => [circle(128, 132, 124, p.accent, fade(0.28)), circle(128, 132, 124, 'none', stroke(p.light, 6, 0.5)), ...base(p, r, id)];
}

const each = (make: (look: ImageLookId) => Draw): Record<ImageLookId, Draw> => Object.fromEntries(IMAGE_LOOK_IDS.map((look) => [look, make(look)])) as Record<ImageLookId, Draw>;

const backdrop = each((look) => stage(TAP_TIMING_IMAGES.backdrop![look]));
const hostDrawings = each((look) => host(TAP_TIMING_IMAGES.hero![look]));

export const QUIZ_IMAGES: Readonly<Record<string, Record<ImageLookId, Draw>>> = { backdrop, host: hostDrawings };
