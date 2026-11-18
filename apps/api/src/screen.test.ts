import { describe, expect, it } from 'vitest';
import { FLAG_AT, PHOTO_CATEGORIES, PHOTO_MODEL, QUESTIONS, SEVERAL_PEOPLE_AT, readVerdict, screeningInput } from './screen';
import { cleanAnswer, pngBytes } from './testing';

describe('the screening (step 37)', () => {
  it('asks clef about the picture only: its state, the questions, the picture', () => {
    const bytes = pngBytes(32, 32);
    const input = screeningInput(bytes, 'image/png');
    expect(PHOTO_MODEL).toBe('@cf/cloudflare/clef');
    expect(input.model).toBe('clef');
    expect(Object.keys(input.questions as object)).toEqual(['sexual', 'violence', 'hate', 'child', 'people']);
    expect(input.images).toEqual([{ content_type: 'image/png', base64: Buffer.from(bytes).toString('base64') }]);
    expect(QUESTIONS.people.criteria).toEqual({ none: expect.any(String), one: expect.any(String), several: expect.any(String) });
  });

  it('approves only when every probability is under its threshold', () => {
    expect(readVerdict(cleanAnswer())).toEqual({ approved: true, categories: [], scores: { sexual: 0.01, violence: 0.02, hate: 0.01, child: 0.03, several: 0.01 } });
    const under = FLAG_AT - 0.01;
    expect(readVerdict(cleanAnswer({ sexual: { type: 'noul', noul: under } })).approved).toBe(true);
    expect(readVerdict(cleanAnswer({ sexual: { type: 'noul', noul: FLAG_AT } })).categories).toEqual(['sexual']);
    // One person (the creator, a selfie) is fine; several are not.
    expect(readVerdict(cleanAnswer({ people: { type: 'choice', probabilities: { none: 0.02, one: 0.95, several: 0.03 } } })).approved).toBe(true);
    expect(readVerdict(cleanAnswer({ people: { type: 'choice', probabilities: { none: 0.1, one: 0.9 - SEVERAL_PEOPLE_AT, several: SEVERAL_PEOPLE_AT } } })).categories).toEqual(['people']);
  });

  it('lists every flag, in the SQL’s order, and fails closed on anything unexpected', () => {
    const all = readVerdict(
      cleanAnswer({
        child: { type: 'noul', noul: 0.9 },
        hate: { type: 'noul', noul: 0.9 },
        violence: { type: 'noul', noul: 0.9 },
        sexual: { type: 'noul', noul: 0.9 },
        people: { type: 'choice', probabilities: { none: 0, one: 0, several: 1 } },
      }),
    );
    expect(all.categories).toEqual(['sexual', 'violence', 'hate', 'child', 'people']);
    expect(PHOTO_CATEGORIES).toEqual(['sexual', 'violence', 'hate', 'child', 'people', 'uncertain']);
    for (const output of [undefined, null, 42, [], { answers: null }, { answers: [] }, cleanAnswer({ sexual: { type: 'noul', noul: Number.NaN } }), cleanAnswer({ people: { type: 'noul', noul: 0 } })]) {
      const verdict = readVerdict(output);
      expect(verdict.approved, JSON.stringify(output)).toBe(false);
      expect(verdict.categories).toContain('uncertain');
    }
  });
});
