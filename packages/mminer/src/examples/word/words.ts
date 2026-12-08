/**
 * The built-in English word list of the Word & brain section, as a shared module: common,
 * family-friendly words of 3 to 7 letters (src/examples/word/words-data.ts, hand-curated, no download
 * at runtime) plus a separate pool of five-letter answers.
 *
 * Games embed only what they need in their scripts, as one compact space-separated string:
 * Five Letters takes the five-letter words, Word Wheel only the words each level's letters can make.
 */
import { ANSWERS_5, WORDS_3, WORDS_4, WORDS_5, WORDS_6, WORDS_7 } from './words-data';

const split = (s: string): string[] => s.split(' ').filter(Boolean);

/** Words by length (3..7), lower case, sorted. */
export const WORDS_BY_LENGTH: Record<number, string[]> = {
  3: split(WORDS_3), 4: split(WORDS_4), 5: split(WORDS_5), 6: split(WORDS_6), 7: split(WORDS_7),
};

/** Every word of the list, shortest first. */
export const ALL_WORDS: string[] = [3, 4, 5, 6, 7].flatMap((n) => WORDS_BY_LENGTH[n]);
export const WORD_SET: ReadonlySet<string> = new Set(ALL_WORDS);

/** Five-letter answers (everyday words, no plurals or past tenses); all of them are in WORDS_BY_LENGTH[5]. */
export const ANSWERS: string[] = split(ANSWERS_5);

export function isWord(w: string): boolean { return WORD_SET.has(w.toLowerCase()); }

/** Letter counts of a word. */
function counts(w: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const ch of w) m.set(ch, (m.get(ch) ?? 0) + 1);
  return m;
}

/** Whether `word` can be spelled with the given letters (each letter used at most as often as it is there). */
export function canMake(word: string, letters: string): boolean {
  const have = counts(letters.toLowerCase());
  for (const [ch, n] of counts(word.toLowerCase())) if ((have.get(ch) ?? 0) < n) return false;
  return true;
}

/** All list words of at least `min` letters that the letters can spell, longest first, then A-Z. */
export function wordsFrom(letters: string, min = 3): string[] {
  const max = Math.min(7, letters.length);
  const out: string[] = [];
  for (let n = max; n >= min; n--) for (const w of WORDS_BY_LENGTH[n] ?? []) if (canMake(w, letters)) out.push(w);
  return out;
}

/** A list as one compact string for a script (space separated). */
export function packWords(list: string[]): string { return list.join(' '); }
