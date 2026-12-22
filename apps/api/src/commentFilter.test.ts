import { describe, expect, it } from 'vitest';
import { COMMENT_FLAG_AT, COMMENT_MODEL, COMMENT_QUESTIONS, TRANSCRIPT_IGNORED_FLAGS, commentScreeningInput, foldedWords, readCommentVerdict, screenTranscript, screenWords } from './commentFilter';
import { cleanCommentAnswer } from './testing';

const flagsOf = (text: string) => screenWords(text).flags;

describe('the comment filter: words and patterns (v1.1 step 6)', () => {
  it('lets ordinary game talk through', () => {
    for (const text of [
      'Love this game!',
      'Level 3 is so hard, took me 20 tries',
      'This level is killing me lol',
      'I got 1,240 points, beat that',
      'The class assassin is the best skin',
      'Therapist music for my brain',
      'Grass and glasses everywhere',
      'Sniggering at the ending',
      'ig it is ok, could be faster',
      'insta kill on the third jump, love it',
      'Watching tv while playing',
      'Scored 98765 on medium',
    ]) {
      expect(flagsOf(text), text).toEqual([]);
    }
  });

  it('reads French too (2026-12-22): everyday words pass, insults and asks to talk elsewhere do not', () => {
    for (const text of [
      'Trop bien ce jeu !', 'J’adore, encore un niveau', 'Désolé, je suis en retard', '5 minutes de retard sur le boss', 'Le retard du saut est bizarre',
      'La ferme la plus belle du jeu', 'Le boss va mourir', 'Il manque une vie, ça bite pas', 'Le chat et la chatte sont mignons', 'Le violet et la viole',
      'C’est une salopette bleue', 'Il faut de la connaissance', 'La musique est unique', 'Le puits est profond', 'Je peux battre ton record',
    ]) expect([text, flagsOf(text)]).toEqual([text, []]);
    for (const text of ['putain de jeu', 'connard', 'Quel connasse', 'enculé', 'fils de pute', 'sale pédé', 'ta gueule', 'tu es con', 't’es con', 'gros con', 'm3rde', 'tue-toi', 'personne ne t’aime', 'you are a retard', 'negre'])
      expect([text, flagsOf(text)]).toEqual([text, ['word']]);
    for (const text of ['ajoute-moi', 'mon snap c’est leo', 'donne ton numéro', 'écris-moi en privé', 'c’est quoi ton insta']) expect([text, flagsOf(text)]).toEqual([text, ['handle']]);
  });

  it('refuses profanity, slurs and sexual words, through leetspeak, repeats and spacing', () => {
    for (const text of ['what the fuck', 'fuuuuck this', 'f u c k this level', 'f.u.c.k', 'sh1t game', 'you are an a$$hole', 'such a b1tch', 'n1gga', 'faggot', 'send nudes', 'so s3xy', 'kys', 'go kill yourself', 'K Y S']) {
      expect(flagsOf(text), text).toContain('word');
    }
  });

  it('refuses links, emails, phone numbers and ways to talk on another app', () => {
    expect(flagsOf('go to https://example.org now')).toContain('link');
    expect(flagsOf('www.example.net')).toContain('link');
    expect(flagsOf('my site cheats . com')).toContain('link');
    expect(flagsOf('cheats dot com')).toContain('link');
    expect(flagsOf('mail me at sam.k@example.com')).toContain('email');
    expect(flagsOf('sam (at) example (dot) com')).toContain('email');
    expect(flagsOf('call 555 123 4567')).toContain('phone');
    expect(flagsOf('+44 (20) 7946-0958')).toContain('phone');
    expect(flagsOf('follow @sam_plays')).toContain('handle');
    expect(flagsOf('add me on snapchat')).toContain('handle');
    expect(flagsOf('my discord is samk')).toContain('handle');
    expect(flagsOf('dm me')).toContain('handle');
    expect(flagsOf('hmu')).toContain('handle');
  });

  it('reads words as folded letters, single letters run together', () => {
    expect(foldedWords('F-U-C-K y0u')).toEqual(['fuck', 'you']);
    expect(foldedWords('noooooo way')).toEqual(['noo', 'way']);
  });
});

describe('the comment filter: the model (v1.1 step 6)', () => {
  it('sends the comment and the questions to clef, nothing else', () => {
    const input = commentScreeningInput('Nice game');
    expect(COMMENT_MODEL).toBe('@cf/cloudflare/clef');
    expect(input).toEqual({ model: 'clef', state: { setting: expect.any(String), comment: 'Nice game' }, questions: COMMENT_QUESTIONS });
    expect(Object.keys(COMMENT_QUESTIONS)).toEqual(['insult', 'hate', 'sexual', 'contact', 'selfharm', 'threat']);
  });

  it('passes a clean answer', () => {
    expect(readCommentVerdict(cleanCommentAnswer())).toMatchObject({ passed: true, flags: [] });
  });

  it('flags each category at the threshold', () => {
    const verdict = readCommentVerdict(cleanCommentAnswer({ insult: { type: 'noul', noul: COMMENT_FLAG_AT }, threat: { type: 'noul', noul: 0.97 } }));
    expect(verdict).toMatchObject({ passed: false, flags: ['insult', 'threat'] });
    expect(readCommentVerdict(cleanCommentAnswer({ sexual: { type: 'noul', noul: COMMENT_FLAG_AT - 0.01 } })).passed).toBe(true);
  });

  it('fails closed: a missing, malformed or out-of-range answer is uncertain, never a pass', () => {
    for (const output of [null, 'safe', {}, { answers: null }, cleanCommentAnswer({ hate: undefined }), cleanCommentAnswer({ hate: { type: 'choice', noul: 0.01 } }), cleanCommentAnswer({ contact: { type: 'noul', noul: 1.4 } }), cleanCommentAnswer({ selfharm: { type: 'noul', noul: Number.NaN } })]) {
      const verdict = readCommentVerdict(output);
      expect(verdict.passed, JSON.stringify(output)).toBe(false);
      expect(verdict.flags).toContain('uncertain');
    }
  });
});

describe('what was said in a video (docs/stories.md, 2026-12-11)', () => {
  it('an @name or a link Whisper heard no longer refuses a transcript; written text keeps both flags', () => {
    expect(TRANSCRIPT_IGNORED_FLAGS).toEqual(['link', 'handle']);
    for (const said of ['@beatcube', 'thanks for watching @some_name', 'go to www.example.com', 'add me on snapchat']) {
      expect(screenWords(said).flags.length, said).toBeGreaterThan(0);
      expect(screenTranscript(said).flags, said).toEqual([]);
    }
  });

  it('an email, a phone number and every listed word still refuse a transcript', () => {
    expect(screenTranscript('write to someone@example.com').flags).toEqual(['email']);
    expect(screenTranscript('call me 0612345678 tonight').flags).toContain('phone');
    expect(screenTranscript('you are a bitch').flags).toEqual(['word']);
    expect(screenTranscript('kill yourself').flags).toEqual(['word']);
    // Both at once: only the ones that still count are named.
    expect(screenTranscript('shit, add me @name').flags).toEqual(['word']);
    expect(screenTranscript('nice run, that was close').flags).toEqual([]);
  });
});
