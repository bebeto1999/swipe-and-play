/**
 * The app's languages (the owner, 2026-12-22: "adaptable in French, set by the player's device, changed in Settings").
 *
 * English is the source: every sentence is written in English in the code and passed through `t`. Another language is a
 * word list (`Words`: the English sentence, its translation), loaded before the app's own modules run (`apps/web`
 * `i18n/start.ts`, `apps/studio` `i18n.ts`), so constants made at import are already in the player's language. A
 * sentence the list does not have is shown in English: nothing ever breaks for a missing word.
 *
 *   t('Play again')                     the list's 'Play again'
 *   t`Beat my ${score} on ${title}`     the list's 'Beat my {0} on {1}'
 *   tn(n, '{n} like', '{n} likes')      one or many, by the language's own rule (French: 0 and 1 are "one")
 *   told('Pick a song from the list.')  words that came from the server in English: matched whole, or by a pattern
 *   mark('Every few seconds')           marks a sentence of a table that stays English (the AI reads it too): said with `t` where it shows
 *
 * What players write (names, comments, captions, titles) never goes through any of these. The server and the tests
 * never set a language, so everything they say stays English; only the words of a shared link's preview, which the server
 * writes in the sharer's language, are asked for with `sayIn` (`linkCard.ts`).
 *
 * Plain TS, no imports: the web app, the studio, the review job and the tests share it.
 */

export const LANGUAGES = ['en', 'fr'] as const;
export type Language = (typeof LANGUAGES)[number];
/** What the player picked: `auto` follows the device. */
export type LanguageChoice = 'auto' | Language;
/** Each language by its own name (never translated: a player looks for the one they read). */
export const LANGUAGE_NAMES: Readonly<Record<Language, string>> = { en: 'English', fr: 'Français' };
/** Where the pick is kept on the device; the studio (same origin) reads the same record. */
export const LANGUAGE_KEY = 'sap:language';

export type Words = Readonly<Record<string, string>>;

export const isLanguage = (value: unknown): value is Language => typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);

/** The device's language, from its list in order ("fr-SN", "en-GB"...): the first the app speaks, else English. */
export function deviceLanguage(preferred: readonly string[] | undefined): Language {
  for (const tag of preferred ?? []) {
    const base = String(tag).toLowerCase().split(/[-_]/, 1)[0];
    if (isLanguage(base)) return base;
  }
  return 'en';
}

/** A stored pick read back; anything else is `auto`. */
export const parseLanguageChoice = (raw: string | null | undefined): LanguageChoice => (isLanguage(raw) ? raw : 'auto');

export const languageFor = (choice: LanguageChoice, preferred: readonly string[] | undefined): Language => (choice === 'auto' ? deviceLanguage(preferred) : choice);

let current: Language = 'en';
let words: Words | null = null;
let patterns: Array<{ test: RegExp; order: number[]; text: string }> | null = null;
let toldCache = new Map<string, string>();

/** Sets the language and its word list (null for English). Call it before the screens' modules load. */
export function setLanguage(language: Language, list: Words | null = null): void {
  current = language;
  words = language === 'en' ? null : list;
  patterns = null;
  toldCache = new Map();
}

export const language = (): Language => current;

const localeOf = (language: Language): string => (language === 'fr' ? 'fr-FR' : 'en-US');
/** The locale numbers and dates are written in (English as it always was). */
export const locale = (): string => localeOf(current);

const fill = (text: string, values: readonly unknown[]): string => text.replace(/\{(\d+)\}/g, (whole, i: string) => (Number(i) < values.length ? String(values[Number(i)]) : whole));

/** The sentence of a call to `t` in a word list (null: English), its values filled in. */
function saidIn(list: Words | null, text: string | TemplateStringsArray, values: readonly unknown[]): string {
  if (typeof text === 'string') return list?.[text] ?? text;
  const key = text.reduce((all, part, i) => (i === 0 ? part : `${all}{${i - 1}}${part}`), '');
  return fill(list?.[key] ?? key, values);
}

/** A sentence in the player's language; as a template tag, its values are `{0}`, `{1}`... in the word list. */
export function t(text: string): string;
export function t(parts: TemplateStringsArray, ...values: unknown[]): string;
export function t(text: string | TemplateStringsArray, ...values: unknown[]): string {
  return saidIn(words, text, values);
}

/** Marks a sentence for the word list and leaves it in English: a table other code reads, said with `t` where it is shown. */
export const mark = (text: string): string => text;

const numberIn = (place: string, value: number, options?: Intl.NumberFormatOptions): string => value.toLocaleString(place, options).replace(/\u202f/g, '\u00a0');
/** A whole number as the language writes it: 1,240 or 1 240 (a plain no-break space: the app's faces have no narrow one). */
export const num = (value: number, options?: Intl.NumberFormatOptions): string => numberIn(locale(), value, options);

/** `t` and `num` of one language, whatever the app's own is. */
export interface Say {
  t: typeof t;
  num: typeof num;
}

/**
 * A language spoken beside the app's (2026-12-29): the server makes the page of a French link and of an English one in the
 * same breath, so it never sets a language (`setLanguage` is one for the whole process): it asks for the words of each.
 */
export function sayIn(language: Language, list: Words | null = null): Say {
  const own = language === 'en' ? null : list;
  return {
    t: (text: string | TemplateStringsArray, ...values: unknown[]) => saidIn(own, text, values),
    num: (value, options) => numberIn(localeOf(language), value, options),
  };
}

/** One or many, with `{n}` as the number: English counts 1 as one; French 0 and 1 too. */
export function tn(n: number, one: string, many: string): string {
  const single = current === 'fr' ? Math.abs(n) < 2 : n === 1;
  const key = single ? one : many;
  // French says 0 with the singular, where the English singular may have the 1 written in it ("View 1 reply").
  return (words?.[key] ?? key).replace(/\{n\}/g, num(n));
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function patternList(): NonNullable<typeof patterns> {
  if (patterns) return patterns;
  patterns = [];
  for (const [key, text] of Object.entries(words ?? {})) {
    if (!/\{(\d+|n)\}/.test(key)) continue;
    const order: number[] = [];
    let source = '';
    let bare = 0;
    for (const piece of key.split(/(\{(?:\d+|n)\})/)) {
      const slot = /^\{(\d+|n)\}$/.exec(piece);
      if (slot) {
        order.push(slot[1] === 'n' ? -1 : Number(slot[1]));
        source += '([\\s\\S]+?)';
      } else {
        bare += piece.replace(/[^A-Za-z]/g, '').length;
        source += escape(piece);
      }
    }
    // A pattern that is nearly all values would match anything.
    if (bare >= 3) patterns.push({ test: new RegExp(`^${source}$`), order, text });
  }
  // The most words first: "Your story about {0} is live" before "Your story {0}".
  patterns.sort((a, b) => b.test.source.length - a.test.source.length);
  return patterns;
}

/**
 * Words that came ready-made in English (the server's answers, the review's findings, the engine's labels): the list's
 * own sentence, or the first pattern it fits, its values said by `value` (by default: the same way when the list has them;
 * the studio keeps the names of a maker's objects as they are, `i18n/say.ts`).
 */
export function told(text: string, value?: (text: string) => string): string {
  if (!words || !text) return text;
  const known = words[text];
  if (known !== undefined) return known;
  const cached = value ? undefined : toldCache.get(text);
  if (cached !== undefined) return cached;
  let out = text;
  if (/[A-Za-z]{3}/.test(text)) {
    for (const { test, order, text: said } of patternList()) {
      const match = test.exec(text);
      if (!match) continue;
      out = said.replace(/\{(\d+|n)\}/g, (_, slot: string) => {
        const said = match[order.indexOf(slot === 'n' ? -1 : Number(slot)) + 1] ?? '';
        return value ? value(said) : words?.[said] ?? said;
      });
      break;
    }
  }
  if (value) return out;
  if (toldCache.size > 2000) toldCache = new Map();
  toldCache.set(text, out);
  return out;
}

/**
 * A word list as written by hand, made ready: French puts a space before ? ! : ; and inside « », and that space must
 * never be where a line breaks.
 */
export const readyWords = (list: Words): Words =>
  Object.freeze(Object.fromEntries(Object.entries(list).map(([key, text]) => [key, text.replace(/ ([?!:;»])/g, '\u00a0$1').replace(/« /g, '«\u00a0')])));
