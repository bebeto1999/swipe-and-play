import { describe, expect, it } from 'vitest';
import {
  DESCRIPTION_LINES_MAX, DESCRIPTION_MAX, DESCRIPTION_PROBLEM_TEXT, contactFlags, descriptionLength, descriptionOf, descriptionProblems, fitDescription,
  tidyDescription,
} from './descriptions';

describe('game descriptions: the rule', () => {
  it('one or two lines, 120 characters at most', () => {
    expect(DESCRIPTION_MAX).toBe(120);
    expect(DESCRIPTION_LINES_MAX).toBe(2);
    expect(descriptionProblems('')).toEqual([]);
    expect(descriptionProblems('Tap to hop over the logs.')).toEqual([]);
    expect(descriptionProblems('x'.repeat(120))).toEqual([]);
    expect(descriptionProblems('x'.repeat(121))).toEqual(['long']);
    expect(descriptionProblems('Line one\nline two')).toEqual([]);
    expect(descriptionProblems('One\nTwo\nThree')).toEqual(['lines']);
  });

  it('counts characters as Postgres does: an emoji is one', () => {
    expect(descriptionLength('🔥🔥')).toBe(2);
    expect(descriptionProblems('🔥'.repeat(120))).toEqual([]);
    expect(descriptionProblems('🔥'.repeat(121))).toEqual(['long']);
    expect(descriptionProblems('👍🏽 ❤️')).toEqual([]);
  });

  it('refuses hidden characters but the line break', () => {
    expect(descriptionProblems('Tab\there')).toEqual(['hidden']);
    expect(descriptionProblems('Bell\u0007')).toEqual(['hidden']);
    expect(descriptionProblems('Return\r\nhere')).toEqual(['hidden']);
    expect(descriptionProblems('C1 \u0085 control')).toEqual(['hidden']);
  });

  it('refuses links, emails, phone numbers and @names, as the comment filter reads them', () => {
    expect(descriptionProblems('Play more at https://example.org')).toEqual(['link']);
    expect(descriptionProblems('See www.example.org')).toEqual(['link']);
    expect(descriptionProblems('My site: mygames.com')).toEqual(['link']);
    expect(descriptionProblems('mygames dot com')).toEqual(['link']);
    expect(descriptionProblems('Write to me at kid@example.org')).toEqual(['link', 'email']);
    expect(descriptionProblems('Write to kid (at) mail (dot) org')).toEqual(['link', 'email']);
    expect(descriptionProblems('Call 555 123 4567')).toEqual(['phone']);
    expect(descriptionProblems('Text +44 7700 900123')).toEqual(['phone']);
    expect(contactFlags('HTTP://SHOUTY.ORG')).toEqual(['link']);
    expect(descriptionProblems('Made by @sam_plays')).toEqual(['handle']);
    expect(descriptionProblems('@sam')).toEqual(['handle']);
  });

  it('lets ordinary game words through: scores, numbers, punctuation and emoji', () => {
    for (const text of [
      'Beat 1,000,000 points and climb to Mega Meld.',
      'Tap, hold, let go. Three lives, 24 boards!',
      'Merge twins up to 2048.',
      'Drop it. Stack it. Don’t let the tower fall 🍔',
      'Level 12: the floor is lava.\nGood luck!',
    ]) expect(descriptionProblems(text), text).toEqual([]);
  });

  it('every problem has words for the creator', () => {
    for (const problem of ['long', 'lines', 'hidden', 'link', 'email', 'phone', 'handle'] as const) expect(DESCRIPTION_PROBLEM_TEXT[problem]).toMatch(/^The description /);
  });
});

describe('game descriptions: tidy, read and fit', () => {
  it('tidies line ends, spaces and blank lines, and never cuts', () => {
    expect(tidyDescription('  Hop   the\tlogs.  ')).toBe('Hop the logs.');
    expect(tidyDescription('One\r\n\r\n  Two  \n\n')).toBe('One\nTwo');
    expect(tidyDescription('One\rTwo')).toBe('One\nTwo');
    expect(tidyDescription('   \n  ')).toBe('');
    expect(tidyDescription('x'.repeat(200))).toHaveLength(200);
  });

  it('reads a kept value: text that passes, tidied; anything else is null', () => {
    expect(descriptionOf('Hop the logs.')).toBe('Hop the logs.');
    expect(descriptionOf('  Hop the logs. ')).toBe('Hop the logs.');
    expect(descriptionOf('Line one\nline two')).toBe('Line one\nline two');
    for (const bad of [null, undefined, 42, {}, ['Hop'], '', '   ', 'x'.repeat(121), 'A\nB\nC', 'mygames.com', 'Bell\u0007']) expect(descriptionOf(bad), String(bad)).toBeNull();
  });

  it('fits a pitch: two lines at most, cut at a word with an ellipsis', () => {
    expect(fitDescription('Hop across the river on logs before the clock runs out.')).toBe('Hop across the river on logs before the clock runs out.');
    expect(fitDescription('One\nTwo\nThree')).toBe('One\nTwo');
    const long = 'Steer a tiny glowing comet through a field of asteroids, collect stardust to grow your tail, and dodge the black holes that pull you in.';
    const fit = fitDescription(long);
    expect(descriptionLength(fit)).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(fit.endsWith('…')).toBe(true);
    expect(fit).toBe('Steer a tiny glowing comet through a field of asteroids, collect stardust to grow your tail, and dodge the black holes…');
    expect(descriptionProblems(fit)).toEqual([]);
    expect(descriptionLength(fitDescription('x'.repeat(300)))).toBe(DESCRIPTION_MAX);
  });

  it('gives no pre-fill for a pitch with a way to reach someone', () => {
    expect(fitDescription('Find more at mygames.com')).toBe('');
    expect(fitDescription('')).toBe('');
  });
});
