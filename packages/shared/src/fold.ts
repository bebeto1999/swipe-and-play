/**
 * The text fold the server's comment filter reads words through (v1.1 step 6, `apps/api/src/commentFilter.ts`),
 * moved here in v2.0 step 9 (`e2names`) so the trademark-name check (`names.ts`) on the device, the server and the
 * node checkers folds the same way. Plain TS: lower case, accents off, common leetspeak read as letters
 * ("fl4ppy" is "flappy", "@ngry" is "angry"), everything else a space. The comment filter's word lists stay on the
 * server; only the fold is shared.
 */
export const LEET: Readonly<Record<string, string>> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', $: 's', '!': 'i', '|': 'i', '€': 'e', '£': 'l' };

/** Lower case, accents off, leetspeak read as letters, everything else a space. */
export function foldText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[0134578@$!|€£]/g, (c) => LEET[c] ?? c)
    .replace(/[^a-z]+/g, ' ')
    .trim();
}
