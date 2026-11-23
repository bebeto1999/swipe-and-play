import { DRAWING_COLOUR_KEYS, DRAWING_LOOKS } from '@sap/shared';
import { describe, expect, it } from 'vitest';
import { IMAGE_LOOK_IDS, IMAGE_LOOKS } from './looks';

describe('the drawing tool’s palette (v1.2 step 6)', () => {
  it('is exactly the library’s picture looks and their colours, in the same order', () => {
    expect(DRAWING_LOOKS.map((look) => look.id)).toEqual([...IMAGE_LOOK_IDS]);
    for (const look of DRAWING_LOOKS) {
      const library = IMAGE_LOOKS[look.id as (typeof IMAGE_LOOK_IDS)[number]];
      expect(look.label).toBe(library.label);
      expect(look.colours).toEqual(DRAWING_COLOUR_KEYS.map((key) => library.palette[key].toLowerCase()));
    }
  });
});
