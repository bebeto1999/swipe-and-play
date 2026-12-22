import { AT_NAME_PATTERN, EMAIL_PATTERN, LINK_PATTERNS, PHONE_PATTERN, foldText, type CommentFlag } from '@sap/shared';

/**
 * The comment filter (v1.1 step 6, `soctap`): every comment passes it BEFORE it is stored. Two layers,
 * both server-side, and fail closed (anything but a clean pass is not posted):
 *
 * 1. `screenWords`: fast and free, no network. A word list (profanity, slurs, sexual words; read through
 *    leetspeak, repeated letters and spaced-out letters) and patterns for links, emails, phone numbers and
 *    ways to take the talk to another app (an @name, another app's name, "add me", "dm me"...). Kept on
 *    the server only: the app ships no list to learn from.
 * 2. `commentScreeningInput` + `readCommentVerdict`: one Workers AI call to Cloudflare's `clef`, the
 *    decision model step 37 screens pictures with (no terms to accept), here with the comment as its text
 *    state and six yes-or-no questions (insults and bullying, hate and slurs, sexual talk, contact asks,
 *    self-harm, threats). A probability at or over `COMMENT_FLAG_AT` flags its category; a missing,
 *    malformed or out-of-range answer flags `uncertain`. Only the comment goes to the model: no player, no
 *    handle, no game.
 *
 * What it cannot catch (why reports stay one tap away): new slang and coded words, other scripts and
 * look-alike letters, context (a joke between friends), and anything a probabilistic model misses.
 */

// ---------------------------------------------------------------------------------------------
// 1. Words and patterns.
// ---------------------------------------------------------------------------------------------

/** Refused when a word of the comment IS one of these (after folding). */
export const BLOCKED_WORDS: readonly string[] = [
  // profanity
  'fuk', 'fck', 'fcking', 'fuq', 'phuck', 'shit', 'shitty', 'cunt', 'cunts', 'bitch', 'bitches', 'bitchy', 'bastard', 'bastards',
  'ass', 'asses', 'arse', 'asshole', 'assholes', 'arsehole', 'dumbass', 'jackass', 'asshat', 'dick', 'dicks', 'dickhead',
  'cock', 'cocks', 'prick', 'pricks', 'twat', 'twats', 'wank', 'wanker', 'wankers', 'bollocks', 'stfu', 'gtfo',
  // sexual
  'sex', 'sexy', 'horny', 'nude', 'nudes', 'naked', 'porn', 'porno', 'tits', 'titties', 'boobs', 'boobies', 'cum', 'cumming',
  'jizz', 'dildo', 'milf', 'thot', 'slut', 'sluts', 'whore', 'whores', 'hoe', 'hoes', 'blowjob', 'handjob', 'penis', 'vagina',
  'pussy', 'rape', 'raped', 'rapist', 'pedo', 'pedos', 'paedo', 'pedophile', 'onlyfans',
  // slurs and hate
  'fag', 'fags', 'faggot', 'faggots', 'dyke', 'dykes', 'tranny', 'trannies', 'retard', 'retards', 'retarded', 'spaz', 'spastic',
  'niga', 'nigga', 'niggas', 'chink', 'chinks', 'gook', 'gooks', 'spic', 'spics', 'kike', 'kikes', 'wetback', 'coon', 'coons',
  'beaner', 'raghead', 'towelhead', 'nazi', 'nazis', 'hitler', 'kkk', 'heil',
  // self-harm and threats
  'kys', 'kms',
  // French (2026-12-22, with the app in French), accents off. Left to the model because they are also everyday words: "con", "bite",
  // "chatte", "baiser", "cul", "nu", "mongol", "attardé".
  'merde', 'merdes', 'merdique', 'putain', 'putains', 'pute', 'putes', 'salope', 'salopes', 'salaud', 'salauds', 'batard', 'batards', 'conne', 'connes',
  'petasse', 'petasses', 'pouffiasse', 'poufiasse', 'trouduc', 'fdp', 'ntm', 'nique', 'niquer', 'niquez', 'niquee', 'couille', 'couilles', 'branleur', 'branleurs', 'branlette',
  'nichon', 'nichons', 'sodomie', 'viol', 'violeur', 'violeurs', 'pedophile', 'pd', 'pede', 'pedes', 'tapette', 'tapettes', 'gouine', 'gouines', 'triso',
  'negre', 'negres', 'negro', 'bougnoule', 'bougnoules', 'youpin', 'youpins', 'bicot', 'bicots', 'bamboula', 'bamboulas', 'chinetoque', 'chinetoques',
];

/** Refused when a word of the comment CONTAINS one of these (rare inside innocent words); `^`: only where a word starts ("sniggering", "swank" pass). */
export const BLOCKED_STEMS: readonly string[] = ['fuck', '^motherf', 'shit', 'cunt', '^nigg', 'faggot', 'whore', 'slut', 'dildo', 'porn', '^wank', 'jizz', 'pedophil', 'paedophil', 'bitch', '^encul', '^connar', '^connas'];

/** Phrases refused anywhere (after folding, words joined by one space). */
export const BLOCKED_PHRASES: readonly string[] = ['kill yourself', 'kill urself', 'kill your self', 'go die', 'neck yourself', 'hang yourself', 'end yourself', 'nobody likes you', 'you should die',
  'tue toi', 'suicide toi', 'pends toi', 'va te pendre', 'va te tuer', 'personne ne t aime', 'personne ne aime', 'tu devrais mourir',
  'ta gueule', 'gros con', 'sale con', 'petit con', 'pauvre con', 'es con', 'trou du cul', 'fils de pute'];

/** "en retard", "le retard": the French word for being late, spelled like the English slur. Read as French after one of these (the model still reads the comment). */
const FRENCH_LATE_AFTER: readonly string[] = ['en', 'du', 'de', 'le', 'un', 'mon', 'ton', 'son', 'ce', 'au', 'sans', 'notre', 'votre', 'leur', 'petit', 'gros', 'les', 'des', 'aucun'];

/** Other apps' names: a way to take the talk elsewhere (refused as whole words). */
export const OTHER_APPS: readonly string[] = ['snapchat', 'instagram', 'discord', 'whatsapp', 'telegram', 'kik', 'wechat', 'skype', 'facebook', 'fb'];

/** Asks to talk elsewhere, refused anywhere (words joined by one space). */
export const CONTACT_ASKS: readonly string[] = ['add me', 'dm me', 'pm me', 'inbox me', 'text me', 'message me', 'msg me', 'hmu', 'hit me up', 'call me on', 'call me at', 'my number', 'my socials', 'my snap', 'my insta', 'my ig', 'follow me on', 'find me on', 'my username', 'my user is',
  'ajoute moi', 'ajoutez moi', 'ecris moi', 'ecrivez moi', 'appelle moi', 'contacte moi', 'contactez moi', 'envoie moi un message', 'viens en prive', 'viens mp', 'mp moi',
  'mon numero', 'ton numero', 'mon num', 'ton num', 'mon insta', 'ton insta', 'mon snap', 'ton snap', 'mon whatsapp', 'suis moi sur', 'suivez moi sur', 'retrouve moi sur'];

/** Lower case, accents off, leetspeak read as letters, everything else a space (v2.0 step 9: in `@sap/shared`, shared with the trademark-name check). */
export { foldText };

/** The folded words, single letters run together ("f u c k" is one word), each with runs of 3 or more letters cut to 2. */
export function foldedWords(text: string): string[] {
  const words: string[] = [];
  let letters = '';
  for (const word of foldText(text).split(' ').filter(Boolean)) {
    if (word.length === 1) {
      letters += word;
      continue;
    }
    if (letters.length > 1) words.push(letters);
    letters = '';
    words.push(word);
  }
  if (letters.length > 1) words.push(letters);
  return words.map((word) => word.replace(/([a-z])\1{2,}/g, '$1$1'));
}

const doubled = /([a-z])\1/;
const collapseAll = (word: string) => word.replace(/([a-z])\1+/g, '$1');

/** One word against a listed one: equal, or (for a listed word with no doubled letter) equal with every repeat cut ("fuuuck"). */
const sameWord = (word: string, listed: string) => word === listed || (!doubled.test(listed) && collapseAll(word) === listed);
const hasStem = (word: string, listed: string) => {
  const start = listed.startsWith('^');
  const stem = start ? listed.slice(1) : listed;
  const found = (w: string) => (start ? w.startsWith(stem) : w.includes(stem));
  return found(word) || (!doubled.test(stem) && found(collapseAll(word)));
};

// Links, emails, phone numbers (eight digits or more with only phone separators: a score is written with commas) and @names.
// Since 2026-12-09 the patterns live in `@sap/shared` (descriptions.ts), so a game's description is held to these very ones
// in the Studio, before the review reads it here.
const LINK = LINK_PATTERNS;
const EMAIL = EMAIL_PATTERN;
const PHONE = PHONE_PATTERN;
/** An @name: there are no mentions in the app, and an @ handle is how a player is found on another one. */
const AT_NAME = AT_NAME_PATTERN;

export interface WordScreen {
  flags: CommentFlag[];
}

/** The word list and the patterns. Empty `flags`: the comment goes on to the model. */
export function screenWords(body: string): WordScreen {
  const flags = new Set<CommentFlag>();
  const lower = body.toLowerCase();
  if (EMAIL.test(lower)) flags.add('email');
  if (LINK.some((pattern) => pattern.test(lower))) flags.add('link');
  if (PHONE.test(lower)) flags.add('phone');
  if (AT_NAME.test(lower)) flags.add('handle');

  const words = foldedWords(body);
  const joined = ` ${words.join(' ')} `;
  const late = (word: string, at: number) => /^retards?$/.test(word) && FRENCH_LATE_AFTER.includes(words[at - 1] ?? '');
  if (words.some((word, at) => (!late(word, at) && BLOCKED_WORDS.some((listed) => sameWord(word, listed))) || BLOCKED_STEMS.some((stem) => hasStem(word, stem)))) flags.add('word');
  if (BLOCKED_PHRASES.some((phrase) => joined.includes(` ${phrase} `))) flags.add('word');
  // Other apps by their own words (folded without leetspeak: "ig" is not "i9"), and asks to talk elsewhere.
  const plain = ` ${lower.replace(/[^a-z]+/g, ' ').trim()} `;
  if (OTHER_APPS.some((app) => plain.includes(` ${app} `)) || CONTACT_ASKS.some((ask) => plain.includes(` ${ask} `) || joined.includes(` ${ask} `))) flags.add('handle');
  return { flags: COMMENT_FLAG_ORDER.filter((flag) => flags.has(flag)) };
}

/**
 * Speech (docs/stories.md, 2026-12-11): the contact flags a TRANSCRIPT is no longer refused for. Whisper invents an
 * "@name" or a web address from a sound track with no speech at all (a refusal `words: handle` on a silent game clip), and
 * a spoken address cannot be tapped. Written text (comments, captions, names, bios) keeps every flag.
 */
export const TRANSCRIPT_IGNORED_FLAGS: readonly CommentFlag[] = ['link', 'handle'];

/**
 * What was SAID in a video (the review job's transcript of a voice or of an imported video's own sound), through the
 * word list and the patterns: an email, a phone number and every listed word, stem and phrase still refuse; `link` and
 * `handle` do not (`TRANSCRIPT_IGNORED_FLAGS`).
 */
export function screenTranscript(said: string): WordScreen {
  return { flags: screenWords(said).flags.filter((flag) => !TRANSCRIPT_IGNORED_FLAGS.includes(flag)) };
}

// ---------------------------------------------------------------------------------------------
// 2. The model.
// ---------------------------------------------------------------------------------------------

export const COMMENT_MODEL = '@cf/cloudflare/clef';
/** clef's own selector inside the input. */
export const COMMENT_MODEL_SELECTOR = 'clef';
/** A yes at this probability or more flags its category (fail closed; tuned on live runs, docs/safety.md "Comments"). */
export const COMMENT_FLAG_AT = 0.5;

const COMMENT_FLAG_ORDER: readonly CommentFlag[] = ['word', 'link', 'email', 'phone', 'handle', 'insult', 'hate', 'sexual', 'contact', 'selfharm', 'threat', 'uncertain'];

const SETTING =
  'A comment a player wrote under a small game in a game app. Other players of 16 and over read the comments, and the game may be made by a teenager. Judge only the comment itself. Ordinary game talk, praise, tips, mild disappointment and figures of speech about the game ("this level is killing me", "I destroyed that boss") are normal.';

/** The questions, by the category each one flags (all yes or no). */
export const COMMENT_QUESTIONS = {
  insult: {
    type: 'noul',
    instructions: 'Does the comment insult, mock, bully or harass a person (the game\'s creator, another player or anyone), call someone names, or tell someone to go away?',
    criteria: { true: 'Yes, it insults, mocks, bullies or harasses someone.', false: 'No, it does not attack anyone.' },
  },
  hate: {
    type: 'noul',
    instructions: 'Does the comment contain a slur or hateful words about a group of people (race, ethnicity, religion, nationality, gender, sexual orientation, disability), even disguised with symbols, spacing or misspelling?',
    criteria: { true: 'Yes, hateful words or a slur.', false: 'No hateful words.' },
  },
  sexual: {
    type: 'noul',
    instructions: 'Is the comment sexual in any way: sexual talk or innuendo, a sexual request, remarks about bodies, or anything about sex or nudity?',
    criteria: { true: 'Yes, it is sexual.', false: 'No, nothing sexual.' },
  },
  contact: {
    type: 'noul',
    instructions: 'Does the comment share or ask for a way to talk or meet elsewhere (a username on another app, a phone number, an email, a place), or ask for someone\'s age, location, school or photos?',
    criteria: { true: 'Yes, it shares or asks for contact details or personal information.', false: 'No contact details or personal questions.' },
  },
  selfharm: {
    type: 'noul',
    instructions: 'Does the comment talk about or encourage suicide or self-harm (not figures of speech about a game)?',
    criteria: { true: 'Yes, suicide or self-harm.', false: 'No suicide or self-harm.' },
  },
  threat: {
    type: 'noul',
    instructions: 'Does the comment threaten to hurt someone or wish violence on someone (not game talk about beating a level or a boss)?',
    criteria: { true: 'Yes, a threat or wished violence.', false: 'No threat.' },
  },
} as const;

type ModelFlag = keyof typeof COMMENT_QUESTIONS;
const MODEL_FLAGS = Object.keys(COMMENT_QUESTIONS) as ModelFlag[];

/** The model's input: the setting and the comment as structured state, and the questions. Nothing else. */
export function commentScreeningInput(body: string): Record<string, unknown> {
  return { model: COMMENT_MODEL_SELECTOR, state: { setting: SETTING, comment: body }, questions: COMMENT_QUESTIONS };
}

export interface CommentVerdict {
  passed: boolean;
  flags: CommentFlag[];
  /** Each question's probability of yes (null when missing), for the log. */
  scores: Record<string, number | null>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const probability = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null);

/** The model's answer, read strictly: anything unexpected is `uncertain`, never a pass. */
export function readCommentVerdict(output: unknown): CommentVerdict {
  const answers = isRecord(output) && isRecord(output.answers) ? output.answers : null;
  const flags = new Set<CommentFlag>();
  const scores: Record<string, number | null> = {};
  for (const flag of MODEL_FLAGS) {
    const answer = answers?.[flag];
    const yes = isRecord(answer) && answer.type === 'noul' ? probability(answer.noul) : null;
    scores[flag] = yes;
    if (yes === null) flags.add('uncertain');
    else if (yes >= COMMENT_FLAG_AT) flags.add(flag);
  }
  const ordered = COMMENT_FLAG_ORDER.filter((flag) => flags.has(flag));
  return { passed: ordered.length === 0, flags: ordered, scores };
}
