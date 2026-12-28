import { language, t, told } from '@sap/shared/i18n';

/**
 * The engine's words where the studio shows them (2026-12-22). The engine speaks English only: its texts also go into games,
 * exports and the AI's notes, so nothing of it is changed; these say it again on the screen. In English they give back
 * what they got.
 */

/** Where a word that means two things stands: `Duck` is a move in the animations and a bird in the library. */
export type WordGroup = 'rule' | 'behaviour' | 'animation' | 'library' | 'sound' | 'look' | 'font' | 'kind';

/** A label of the engine: its French in this group (`Duck⟨library⟩`), else its plain French. */
export function named(text: string, group?: WordGroup): string {
  if (language() === 'en') return text;
  if (group) {
    const key = `${text}⟨${group}⟩`;
    const said = t(key);
    if (said !== key) return said;
  }
  return t(text);
}

/** A size the engine wrote ("2.7 MB", "48 KB") in the maker's language: "2,7 Mo", "48 ko". */
export const sizeText = (text: string): string => (language() === 'fr' ? text.replace('.', ',').replace(/MB$/, 'Mo').replace(/KB$/, 'ko').replace(/ B$/, ' octets') : text);

/** For a search: the word as the engine has it and as the screen says it, so both find it. */
export const bothWords = (text: string | undefined, group?: WordGroup): string => (text ? (language() === 'en' ? text : `${text} ${named(text, group)}`) : '');

/** Sentences that end a list of problems (export/checks.ts). */
const TAILS = ['. It still exports; players need a connection for that part.', '. Those parts stay silent or plain.'] as const;
/** Set words the engine puts inside its sentences; any other value is a name the maker gave, kept as it is. */
const PIECES: ReadonlySet<string> = new Set(['The preview', 'no errors', 'never ended', 'the game', 'no play scene', '(unknown)', 'the jump sound', 'the sound at the start', 'the sound at the end']);

function value(text: string): string {
  if (PIECES.has(text)) return t(text);
  if (/^\d+ [a-z]|^(ended at|never ended|uses|bots:|random|play bots) | · | and \d+ more$|[.!?]$/.test(text)) return said(text);
  if (/, /.test(text) && /\d+ s\b/.test(text)) return text.split(', ').map(value).join(', ');
  return text;
}

function list(text: string): string {
  const more = /^([\s\S]+) and (\d+) more$/.exec(text);
  const items = (more ? more[1] : text).split(' · ').map(said).join(' · ');
  return more ? t`${items} and ${more[2]} more` : items;
}

/** A sentence of the engine's checks, touches, sums or test plays. The names of the maker's objects in it stay theirs. */
export function said(text: string): string {
  if (language() === 'en' || !text) return text;
  for (const tail of TAILS) if (text.endsWith(tail)) return t(`{0}${tail}`).replace('{0}', list(text.slice(0, -tail.length)));
  if (/ · | and \d+ more$/.test(text)) return list(text);
  return told(text, value);
}

/** A test play's summary, sentence by sentence: "No errors. 10 s played. Object moved 1.2 m." */
export function saidTest(text: string): string {
  if (language() === 'en') return text;
  const whole = said(text);
  return whole !== text ? whole : text.split(/(?<=\.) (?=[A-Z0-9])/).map(said).join(' ');
}
