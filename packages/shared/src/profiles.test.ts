import { describe, expect, it } from 'vitest';
import { PROFILE_BIO_MAX, PROFILE_NAME_MAX, PROFILE_TEXT_FLAGS, bioOf, bioProblems, profileNameOf, profileNameProblems, profileTextLength, profileTextProblemLine, tidyBio, tidyProfileName } from './profiles';

describe('the profile name and bio (2026-12-09)', () => {
  it('tidies a name to one line and a bio to trimmed lines without blank ones, never cutting', () => {
    expect(tidyProfileName('  Ana \n  Silva  ')).toBe('Ana Silva');
    expect(tidyBio('  Speedrunner.  \r\n\n  Tap   games   all day ')).toBe('Speedrunner.\nTap games all day');
    expect(tidyBio('x'.repeat(200))).toHaveLength(200);
    expect(tidyProfileName(null)).toBe('');
  });

  it('allows up to 30 characters for a name and 150 on four lines for a bio, counting an emoji as one', () => {
    expect(profileNameProblems('a'.repeat(PROFILE_NAME_MAX))).toEqual([]);
    expect(profileNameProblems('a'.repeat(PROFILE_NAME_MAX + 1))).toEqual(['long']);
    expect(profileTextLength('🎮🎮')).toBe(2);
    expect(bioProblems('🎮'.repeat(PROFILE_BIO_MAX))).toEqual([]);
    expect(bioProblems('b'.repeat(PROFILE_BIO_MAX + 1))).toEqual(['long']);
    expect(bioProblems('one\ntwo\nthree\nfour')).toEqual([]);
    expect(bioProblems('one\ntwo\nthree\nfour\nfive')).toEqual(['lines']);
    expect(profileNameProblems('')).toEqual([]);
    expect(bioProblems('')).toEqual([]);
  });

  it('refuses links, emails, phone numbers, @names and hidden characters in both', () => {
    expect(bioProblems('see www.example.com')).toEqual(['link']);
    expect(bioProblems('mail me at sam@example.com')).toContain('email');
    expect(bioProblems('call 77 123 45 67')).toEqual(['phone']);
    expect(bioProblems('follow @sam_plays')).toEqual(['handle']);
    expect(profileNameProblems('Sam\u0007')).toEqual(['hidden']);
    expect(profileNameProblems('Sam\nSilva')).toEqual(['hidden']);
    expect(bioProblems('Top score 1,234,567')).toEqual([]);
  });

  it('reads a kept value only when it is tidy and clean', () => {
    expect(profileNameOf('Ana Silva')).toBe('Ana Silva');
    expect(profileNameOf(' Ana')).toBeNull();
    expect(profileNameOf(7)).toBeNull();
    expect(bioOf('Hi\nThere')).toBe('Hi\nThere');
    expect(bioOf('hi @you')).toBeNull();
    expect(bioOf('')).toBeNull();
  });

  it('names a line for every problem and keeps the comments’ flags, no names check (a name is a person’s: Mario Rossi passes)', () => {
    expect(profileTextProblemLine('name', 'long')).toBe('Your name is too long: 30 characters at most.');
    expect(profileTextProblemLine('bio', 'lines')).toBe('Your bio has more than 4 lines.');
    expect(PROFILE_TEXT_FLAGS).not.toContain('name' as never);
    expect(PROFILE_TEXT_FLAGS).toContain('handle');
    for (const name of ['Mario Rossi', 'Moussa Diop', 'Awa Ndiaye']) {
      expect(profileNameProblems(name), name).toEqual([]);
      expect(profileNameOf(name), name).toBe(name);
    }
  });
});
