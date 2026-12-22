import { t } from './i18n';
import { foldText } from './fold';
import { ALLOWED_NAMES } from './names-allow';
import { BLOCKED_NAMES, COMPANY_CONTEXT_WORDS, GAME_CONTEXT_WORDS, type NameEntry, type NameKind } from './names-list';

export * from './names-list';
export * from './names-allow';

/**
 * The trademark-name check (v2.0 step 9, `e2names`; `docs/safety.md` "Other games' names"): a creator's titles,
 * names, labels, brick titles and pack names cannot carry the names of known games, characters or studios
 * (`names-list.ts`), unless an allowed phrase covers them (`names-allow.ts`). Plain TS, its own door
 * `@sap/shared/names` (never the package's index, whose every module the main bundle's graph holds), so the device
 * (Lite's Publish and Submit in the lazy Create chunk, Studio later), the publish and submissions functions and the
 * node checkers (`catalog:check`, `packs:check`, `validateDeck`) run the same check while the main bundle and the
 * player carry none of it (the list is plain literals and the index is built lazily, so a bundle that never calls
 * the check drops it); the game origin's player never refuses a game for its name (a publishing rule, not a playing
 * one).
 *
 * How a name is found in a text (`nameWords`): folded as the comment filter folds (`foldText`: case, accents,
 * common leetspeak), apostrophes dropped, a number kept as a word of its own ("Left 4 Dead", "Halo 3"), single
 * letters run together ("f l a p p y"); then any run of whole words that, joined, spells the name joined
 * ("flappybird", "flappy bird", "Fl4ppy Bird!") with at most as many words as the name has, a final plural s either
 * way for a name matched anywhere, and runs of three or more of a letter read as two or one ("Maaario"). A name of
 * three letters or fewer ("GTA") must be the very words. The risky forms (`only` in the list) are a whole title and
 * a name right before a game word (`only: 'title'`), or only the name right before a game word or a number (a
 * company word for a company: `only: 'context'`).
 *
 * Names, not sentences (2026-11-25, the owner delegated the call): the check reads what a game NAMES (its title, a
 * deck's and a brick's title, things' names, counts' labels, card names, Dress labels, pack names and themes, an
 * upload's title), never a SENTENCE (a quiz question or answer, a story page or choice, an Ask or Tell line, a `say`
 * line, a v1 message slot such as the game-over line): a fan quiz asking "Who made Mario?" talks ABOUT a game, it does
 * not pass a game off as one. The callers mark each line (`{text, sentence: true}`), so a caller that forgets the mark
 * gets the stricter check; the safety text filter still reads every sentence.
 */

/**
 * A text to check. `title`: a game's, a deck's, a brick's or a pack's name (the risky forms' "whole title" applies only
 * there). `sentence`: a line that talks about things (a question, an answer, a story page or choice, a `say` line, a
 * message): never checked for names. Neither: a name (a thing's, a label, a card's), checked in every form but the
 * whole title.
 */
export interface NameText {
  text: string;
  title?: boolean;
  sentence?: boolean;
}

export interface NameProblem {
  /** The text as given. */
  text: string;
  /** The listed name (as the list writes it). */
  name: string;
  kind: NameKind;
  by?: string;
  /** The words of the text that matched, folded. */
  found: string;
  /** What the creator reads: "Flappy Bird is the name of a game by .GEARS: pick your own name." */
  message: string;
}

export interface NameCheckOptions {
  /** The list (default `BLOCKED_NAMES`): tests pass their own. */
  list?: ReadonlyArray<NameEntry>;
  /** The allowed phrases (default `ALLOWED_NAMES`). */
  allow?: ReadonlyArray<string>;
}

/** The plain words of the policy, for the creator-facing rules and the docs. */
export const NAME_POLICY = t('How a game plays is free to borrow. Its name, characters, art, sounds and level layouts are not: give your game your own. Your lines may talk about other games; the names you give may not be theirs.');

/** The words of a text as the check reads them. */
export function nameWords(text: string): string[] {
  const lowered = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’‘ʼ`]/g, '');
  const words: string[] = [];
  for (const raw of lowered.split(/[^a-z0-9@$!|€£]+/)) {
    // "!" and "|" read as an i inside a word ("B!rd"), never at its ends ("Jump!").
    const token = raw.replace(/^[!|]+|[!|]+$/g, '');
    if (!token) continue;
    if (/^[0-9]+$/.test(token)) {
      words.push(token);
      continue;
    }
    for (const word of foldText(token).split(' ')) if (word) words.push(word);
  }
  const out: string[] = [];
  let letters = '';
  for (const word of words) {
    if (word.length === 1 && word >= 'a' && word <= 'z') {
      letters += word;
      continue;
    }
    if (letters) out.push(letters);
    letters = '';
    out.push(word);
  }
  if (letters) out.push(letters);
  return out;
}

const runsToTwo = (s: string) => s.replace(/([a-z])\1{2,}/g, '$1$1');
const runsToOne = (s: string) => s.replace(/([a-z])\1{2,}/g, '$1');
/** A final plural s off (not "ss", not a word of three letters or fewer). */
const singular = (s: string) => (s.length > 3 && s.endsWith('s') && !s.endsWith('ss') ? s.slice(0, -1) : s);
/** How an anywhere form is looked up: singular, but a name of three letters or fewer as it is. */
const anywhereKey = (s: string) => (s.length <= 3 ? s : singular(s));

/** One spelling of a listed name, ready to look up. */
interface Form {
  entry: NameEntry;
  /** The spelling as the list writes it (the name, or one of its `also` / `risky`). */
  shown: string;
  /** How many words it has (a match may join fewer, never more). */
  words: number;
  /** Matched only in the risky forms. */
  risky: boolean;
  /** Three letters or fewer joined: the very words only. */
  short: boolean;
}

interface Index {
  /** Anywhere forms by their singular joined key. */
  anywhere: Map<string, Form[]>;
  /** Risky forms by their exact joined key. */
  risky: Map<string, Form[]>;
  /** The longest joined key, in letters (a window past it stops). */
  longest: number;
  /** Allowed phrases by their exact joined key, with their word counts. */
  allowed: Map<string, number>;
}

function add(map: Map<string, Form[]>, key: string, form: Form) {
  const list = map.get(key);
  if (list) list.push(form);
  else map.set(key, [form]);
}

function buildIndex(list: ReadonlyArray<NameEntry>, allow: ReadonlyArray<string>): Index {
  const index: Index = { anywhere: new Map(), risky: new Map(), longest: 0, allowed: new Map() };
  for (const entry of list) {
    const spellings: Array<[string, boolean]> = [[entry.name, entry.only !== undefined], ...(entry.also ?? []).map((a): [string, boolean] => [a, entry.only !== undefined]), ...(entry.risky ?? []).map((r): [string, boolean] => [r, true])];
    for (const [shown, risky] of spellings) {
      const words = nameWords(shown);
      const joined = words.join('');
      if (!joined) continue;
      const form: Form = { entry, shown, words: words.length, risky, short: joined.length <= 3 };
      index.longest = Math.max(index.longest, joined.length + 2);
      if (risky) add(index.risky, joined, form);
      else add(index.anywhere, anywhereKey(joined), form);
    }
  }
  for (const phrase of allow) {
    const words = nameWords(phrase);
    if (words.length) index.allowed.set(words.join(''), Math.max(index.allowed.get(words.join('')) ?? 0, words.length));
  }
  return index;
}

let defaultIndex: Index | null = null;
const indexFor = (options: NameCheckOptions): Index => {
  if (!options.list && !options.allow) return (defaultIndex ??= buildIndex(BLOCKED_NAMES, ALLOWED_NAMES));
  return buildIndex(options.list ?? BLOCKED_NAMES, options.allow ?? ALLOWED_NAMES);
};

const FILLERS = new Set(['the', 'a', 'fan']);
const GAME_CONTEXT = new Set(GAME_CONTEXT_WORDS);
const COMPANY_CONTEXT = new Set(COMPANY_CONTEXT_WORDS);

/** Whether the words right after a match are a game word (a company word for a company): "Portal game", "Halo 3", "Doom the game", "Valve Software". */
function nextToContext(words: readonly string[], end: number, entry: NameEntry): boolean {
  const context = entry.context ? new Set(entry.context) : entry.kind === 'studio' ? COMPANY_CONTEXT : GAME_CONTEXT;
  let at = end + 1;
  const first = words[at];
  if (first === undefined) return false;
  if (entry.kind !== 'studio' && !entry.context && /^[0-9]+$/.test(first)) return true;
  if (context.has(first)) return true;
  if (FILLERS.has(first)) {
    at += 1;
    const second = words[at];
    return second !== undefined && context.has(second);
  }
  return false;
}

interface Hit {
  form: Form;
  start: number;
  end: number;
}

const WHAT: Readonly<Record<NameKind, (entry: NameEntry) => string>> = {
  game: (e) => t`a game by ${e.by ?? t('another studio')}`,
  character: (e) => (e.by ? t`a character from ${e.from ?? t('another game')} by ${e.by}` : t`a character from ${e.from ?? t('another game')}`),
  studio: () => t('a game company'),
};

/** The creator's line for a match: the listed name named, and what to do. */
export function nameMessage(entry: NameEntry, shown: string = entry.name): string {
  const what = WHAT[entry.kind](entry);
  if (nameWords(shown).join(' ') !== nameWords(entry.name).join(' ')) return t`“${shown}” comes from ${entry.name}, ${what}: pick your own name.`;
  return entry.kind === 'character' ? t`${entry.name} is ${what}: pick your own name.` : t`${entry.name} is the name of ${what}: pick your own name.`;
}

/** The listed names one text carries (the longest match where two overlap), each once. */
function hitsIn(text: string, title: boolean, index: Index): Hit[] {
  const words = nameWords(text);
  const found: Hit[] = [];
  const allowed: Array<[number, number]> = [];
  for (let start = 0; start < words.length; start++) {
    let joined = '';
    for (let end = start; end < words.length; end++) {
      joined += words[end];
      if (joined.length > index.longest * 2) break;
      const count = end - start + 1;
      for (const key of new Set([runsToTwo(joined), runsToOne(joined)])) {
        if ((index.allowed.get(key) ?? 0) >= count) allowed.push([start, end]);
        for (const form of index.anywhere.get(anywhereKey(key)) ?? []) {
          if (count > form.words || (form.short && (count !== form.words || key !== joined))) continue;
          found.push({ form, start, end });
        }
        for (const form of index.risky.get(key) ?? []) {
          if (count > form.words) continue;
          const whole = title && start === 0 && end === words.length - 1;
          const wholeWithNumber = title && start === 0 && end === words.length - 2 && /^[0-9]+$/.test(words[words.length - 1] ?? '');
          if ((form.entry.only === 'context' && !form.entry.risky?.includes(form.shown)) || !(whole || wholeWithNumber)) {
            if (!nextToContext(words, end, form.entry)) continue;
          }
          found.push({ form, start, end });
        }
      }
    }
  }
  const kept = found
    .filter((hit) => !allowed.some(([a, b]) => a <= hit.start && hit.end <= b))
    .sort((x, y) => y.end - y.start - (x.end - x.start) || x.start - y.start);
  const out: Hit[] = [];
  for (const hit of kept) {
    if (out.some((o) => o.start <= hit.start && hit.end <= o.end && (o.end - o.start > hit.end - hit.start || o.form.entry === hit.form.entry))) continue;
    out.push(hit);
  }
  return out.sort((x, y) => x.start - y.start);
}

/**
 * Every listed name the texts carry: `[{text, name, kind, by, found, message}]`, in the texts' order, each name
 * once per text. A plain string is checked as a name; `{text, title: true}` also as a whole title; `{text, sentence:
 * true}` is skipped (names, not sentences).
 */
export function nameProblems(texts: ReadonlyArray<string | NameText>, options: NameCheckOptions = {}): NameProblem[] {
  const index = indexFor(options);
  const problems: NameProblem[] = [];
  for (const item of texts) {
    const { text, title = false, sentence = false } = typeof item === 'string' ? { text: item } : item;
    if (sentence || typeof text !== 'string' || !text.trim()) continue;
    const words = nameWords(text);
    const named = new Set<string>();
    for (const hit of hitsIn(text, title, index)) {
      const entry = hit.form.entry;
      if (named.has(entry.name)) continue;
      named.add(entry.name);
      problems.push({ text, name: entry.name, kind: entry.kind, ...(entry.by ? { by: entry.by } : {}), found: words.slice(hit.start, hit.end + 1).join(' '), message: nameMessage(entry, hit.form.shown) });
    }
  }
  return problems;
}

/** An uploaded build's title (Submit a game, step 41): the line when it carries another game's name, else null. The note to the review is never checked: it may say "like Geometry Dash". */
export function submissionTitleProblem(title: string): string | null {
  return nameProblems([{ text: title.trim(), title: true }])[0]?.message ?? null;
}

/** The first problem's line, or null: what a form shows next to a field. */
export function nameProblemLine(texts: ReadonlyArray<string | NameText>, options: NameCheckOptions = {}): string | null {
  return nameProblems(texts, options)[0]?.message ?? null;
}
