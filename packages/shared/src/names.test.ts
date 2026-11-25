import { describe, expect, it } from 'vitest';
import { ALLOWED_NAMES } from './names-allow';
import { BLOCKED_NAMES, COMPANY_CONTEXT_WORDS, GAME_CONTEXT_WORDS, NAME_KINDS, type NameEntry } from './names-list';
import { NAME_POLICY, nameMessage, nameProblemLine, nameProblems, nameWords, submissionTitleProblem } from './names';
import { foldText } from './fold';

const asTitle = (text: string) => nameProblems([{ text, title: true }]);
const asWords = (text: string) => nameProblems([text]);
const named = (text: string, title = true) => (title ? asTitle(text) : asWords(text)).map((p) => p.name);

/** Everyday words a creator writes all the time: never refused as a thing's name or a line. */
const EVERYDAY_WORDS = [
  'run', 'jump', 'dash', 'hop', 'fly', 'flap', 'bird', 'birds', 'car', 'cars', 'snake', 'snakes', 'cube', 'beat', 'neon', 'glow', 'road', 'hill', 'hills', 'climb', 'sling', 'slingshot',
  'sky', 'moon', 'star', 'stars', 'sun', 'fire', 'ice', 'lava', 'candy', 'frog', 'dog', 'cat', 'king', 'queen', 'castle', 'tower', 'ghost', 'robot', 'ninja', 'pirate', 'dragon', 'monster',
  'zombie', 'zombies', 'alien', 'space', 'rocket', 'galaxy', 'planet', 'ocean', 'reef', 'farm', 'forest', 'jungle', 'desert', 'city', 'night', 'day', 'crash', 'smash', 'pop', 'drop', 'bubble',
  'block', 'tile', 'tiles', 'piano', 'color', 'colour', 'switch', 'stack', 'ball', 'pool', 'race', 'racing', 'racer', 'drive', 'rider', 'bike', 'truck', 'boom', 'beach', 'clash', 'brawl', 'hero',
  'legend', 'legends', 'empire', 'kingdom', 'quest', 'adventure', 'odyssey', 'impact', 'arena', 'valor', 'honor', 'portal', 'halo', 'doom', 'quake', 'limbo', 'destiny', 'fallout', 'persona',
  'contra', 'pong', 'asteroid', 'asteroids', 'township', 'asphalt', 'battlefield', 'starfield', 'bastion', 'uncharted', 'epic', 'riot', 'blizzard', 'valve', 'rockstar', 'voodoo', 'insomniac',
  'supergiant', 'respawn', 'gearbox', 'guerrilla', 'eve', 'alloy', 'rabid', 'sonny', 'sonic', 'hollow', 'knight', 'shovel', 'crown', 'coin', 'coins', 'gem', 'gems', 'key', 'door', 'wall',
  'spring', 'trap', 'egg', 'egg man', 'owl', 'owlet', 'buggy', 'wheel', 'wheels', 'rope', 'cut', 'tom', 'peach', 'link', 'toad', 'daisy', 'red', 'chuck', 'bomb', 'stella', 'steve', 'creeper',
  'sans', 'jinx', 'tracer', 'scorpion', 'ryu', 'ken', 'jake', 'max', 'drake', 'nathan', 'gordon', 'cloud', 'fox', 'kong', 'mega', 'man', 'super', 'boy', 'girl', 'game', 'games', 'studio',
  'studios', 'entertainment', 'software', 'digital', 'mobile', 'online', 'saga', 'deluxe', 'remake', 'clone', 'io', 'free', 'flappy ears',
];

/** Titles teens give their games (the catalog's, the fixtures', the packs' and plenty more): all pass. */
const ORDINARY_TITLES = [
  'Ice Dash', 'Dune Dash', 'Moon Hop', 'Frog Hop', 'Lava Leap', 'Pixel Pup', 'Candy Limbo', 'Rope Drop', 'Neon Metronome', 'Ring Of Fire', 'Bouncy Bongo', 'Disco Drops',
  'Midnight Rooftops', 'Dusk Dino', 'Backyard Hoops', 'Ice Puck Panic', 'Sandcastle Siege', 'Pinball Alley', 'Planet Pop Quiz', 'Snack Smarts', 'Animal Know-It-All', 'The Lighthouse Key',
  'Snow Day Detour', 'Robot On The Roof', 'Tide Lanes', 'Mesa Gusts', 'Midnight Boardwalk', 'Pop Parade', 'Knock the Crates', 'Bee Swarm', 'Pond Quiz', 'Tap the Drum', 'Dress the Frog',
  'Night Lantern', 'Frog Goes to School', 'The Fork in the Path', 'Super Jump', 'Epic Jump', 'Epic Quest', 'Epic Fail', 'Mega Run', 'Space Race', 'Star Catcher', 'Bird Flap', 'Sky Hopper',
  'Rocket Rush', 'Galaxy Dash', 'Zombie Escape', 'Dragon Flight', 'Ninja Jump', 'Monster Smash', 'Cookie Chase', 'Pizza Party', 'Cat Attack', 'Dog Park Dash', 'Car Jump', 'Monster Truck Mayhem',
  'Bumpy Road', 'Snake Arena', 'Snake Game', 'Bird Game', 'Block Builder', 'Cube Runner', 'Neon Beat', 'Rhythm Road', 'Beat Runner', 'Glow Road', 'Slingshot Castle', 'Owl Sling',
  'Tower Topple', 'Wrecking Ball', 'Bubble Pop', 'Bubble Shooter', 'Jelly Jump', 'Fruit Slice', 'Candy Catch', 'Ocean Explorer', 'The Haunted House', 'Escape the Room', 'Soccer Shootout',
  'Basket Toss', 'Penguin Slide', 'Doodle Dash', 'Paper Plane', 'Kite Flyer', 'Balloon Pop', 'The Floor is Lava', 'Run Run Run', 'King of the Hill', 'Castle Crash', 'Pirate Cove',
  'Treasure Hunt', 'Ghost Ship', 'Spooky Forest', 'Magic Garden', 'Wizard Duel', 'Robot Rumble', 'Alien Invasion', 'Meteor Shower', 'Asteroid Belt', 'Asteroid Dodge', 'Planet Hopper',
  'Blizzard Run', 'Snowball Fight', 'Rockstar Roadtrip', 'Rockstar Studio', 'Day of Doom', 'Portal Hopper', 'The Portal', 'Halo Ring', 'The Last Cookie', 'Limbo Dance', 'Royal Rumble',
  'Ping Pong Panic', 'Pong Paddle', 'Sonic Boom Box', 'Steam Valve', 'Tile Tapper', 'Piano Keys', 'Color Swap', 'Space Shooter', 'Tower Defense', 'Match Three', 'Word Search', 'Hangman',
  'Tic Tac Toe', 'Hill Climb Racer', 'Slither Snakes', 'Angry Cats', 'Happy Birds', 'Flying Fish', 'Floppy Fish', 'Dash of Geometry', 'Hill Road', 'Coral Reef', 'Moon Camp', 'Sunny Farm',
  'Creaky Manor', 'Fern Valley', 'Sky Islands', 'Stone Keep', 'Bug Garden', 'Snack Kitchen', 'Night city', 'Desert', 'Ember', 'Ice', 'Jungle', 'Neon', 'Beach', 'Candy', 'Mario Andretti Racer',
  'An epic game', 'King Kong Kid', 'The Space Invaders Are Coming',
];

/** Names step 10's five decks might take (our own): all pass. */
const STEP_10_NAMES = ['Puff Flyer', 'Songbird Flap', 'Hilltop Buggy', 'Bumpy Buggy', 'Owlet Sling', 'Wrecker Owl', 'Glow Snake Arena', 'Neon Trail Snakes', 'Cube Beat Runner', 'Neon Rhythm Run', 'Night Flyer', 'Crate Wrecker'];

describe('the list', () => {
  it('is a few hundred games, characters and studios, each with what its message needs', () => {
    expect(BLOCKED_NAMES.length).toBeGreaterThanOrEqual(300);
    const count = (kind: NameEntry['kind']) => BLOCKED_NAMES.filter((e) => e.kind === kind).length;
    expect(count('game')).toBeGreaterThanOrEqual(150);
    expect(count('character')).toBeGreaterThanOrEqual(60);
    expect(count('studio')).toBeGreaterThanOrEqual(60);
    for (const entry of BLOCKED_NAMES) {
      expect(NAME_KINDS, entry.name).toContain(entry.kind);
      expect(entry.name.trim(), entry.name).toBe(entry.name);
      if (entry.kind !== 'studio') expect(entry.by, entry.name).toBeTruthy();
      if (entry.kind === 'character') expect(entry.from, entry.name).toBeTruthy();
      if (entry.only !== undefined) expect(['title', 'context'], entry.name).toContain(entry.only);
      for (const spelling of [entry.name, ...(entry.also ?? []), ...(entry.risky ?? [])]) expect(nameWords(spelling).join('').length, spelling).toBeGreaterThanOrEqual(2);
      for (const word of entry.context ?? []) expect(nameWords(word), `${entry.name}: ${word}`).toEqual([word]);
    }
  });

  it('lists each name once (folded) and every context word as the check reads it', () => {
    const seen = new Map<string, string>();
    for (const entry of BLOCKED_NAMES) {
      for (const spelling of [entry.name, ...(entry.also ?? []), ...(entry.risky ?? [])]) {
        const key = nameWords(spelling).join('');
        expect(seen.get(key), `${spelling} (${entry.name}) and ${seen.get(key)}`).toBeUndefined();
        seen.set(key, entry.name);
      }
    }
    for (const word of [...GAME_CONTEXT_WORDS, ...COMPANY_CONTEXT_WORDS]) expect(nameWords(word)).toEqual([word]);
  });

  it('carries the five originals of step 10, their characters and their makers', () => {
    const names = new Set(BLOCKED_NAMES.map((e) => e.name));
    for (const name of ['Flappy Bird', 'Hill Climb Racing', 'Angry Birds', 'Slither.io', 'Geometry Dash', 'Newton Bill', 'Mighty Eagle', 'King Pig', 'dotGEARS', 'Fingersoft', 'Rovio', 'Lowtech Studios', 'RobTop']) expect(names, name).toContain(name);
  });

  it('never lists an everyday word to be refused anywhere (an everyday word gets `only` or stays off the list)', () => {
    const everyday = new Set(EVERYDAY_WORDS.map((w) => nameWords(w).join(' ')));
    for (const entry of BLOCKED_NAMES) {
      if (entry.only) continue;
      for (const spelling of [entry.name, ...(entry.also ?? [])]) expect(everyday.has(nameWords(spelling).join(' ')), spelling).toBe(false);
    }
  });
});

describe('folding', () => {
  it('reads case, accents, spacing, apostrophes and common leetspeak as the comment filter does', () => {
    expect(nameWords('Fl4ppy B!rd!')).toEqual(['flappy', 'bird']);
    expect(nameWords('POKÉMON')).toEqual(['pokemon']);
    expect(nameWords('Alto’s  Adventure')).toEqual(['altos', 'adventure']);
    expect(nameWords('f l a p p y bird')).toEqual(['flappy', 'bird']);
    expect(nameWords('Slither.io')).toEqual(['slither', 'io']);
    expect(nameWords('Left 4 Dead')).toEqual(['left', '4', 'dead']);
    expect(nameWords('Jump!')).toEqual(['jump']);
    expect(nameWords('@ngry b1rds')).toEqual(['angry', 'birds']);
    expect(nameWords('   ')).toEqual([]);
    // The same fold as the server's comment filter.
    expect(foldText('Fl4ppy  B1rd')).toBe('flappy bird');
  });

  it('finds a name joined or split, singular or plural, shouted or stretched', () => {
    for (const text of ['Flappy Bird', 'flappybird', 'FLAPPY   BIRD', 'Fl4ppy B!rd!', 'f l a p p y bird', 'Flappy Birds', 'flapppy bird']) expect(named(text), text).toContain('Flappy Bird');
    for (const text of ['Angry Birds', 'angrybirds', 'Angry Bird', '@ngry B1rds']) expect(named(text), text).toContain('Angry Birds');
    for (const text of ['Slither.io', 'slither io', 'SlitherIO', 'slither-io']) expect(named(text), text).toContain('Slither.io');
    for (const text of ['Geometry Dash', 'GeometryDash', 'geometry dash 2']) expect(named(text), text).toContain('Geometry Dash');
    for (const text of ['Hill Climb Racing', 'HillClimb Racing', 'hill climb racing 2']) expect(named(text), text).toContain('Hill Climb Racing');
    expect(named('Maaario')).toContain('Mario');
  });

  it('matches whole words only, and a short name only as the very word', () => {
    expect(named('Marionette Dance')).toEqual([]);
    expect(named('Kirbyville')).toEqual([]);
    expect(named('GTA')).toEqual(['Grand Theft Auto']);
    expect(named('Gtam Run')).toEqual([]);
    expect(named('Crazy games night')).toEqual([]);
    expect(named('Play station')).toEqual([]);
    expect(named('PlayStation Party')).toEqual(['PlayStation']);
  });

  it('never matches a doubled name by squeezing an everyday word (Eve is not Eevee, rabid is not Rabbids, alloy is not Aloy)', () => {
    for (const text of ['Eve', 'Rabid Wolf', 'Alloy Wheel', 'Sonny', 'Hallo']) expect(named(text, false), text).toEqual([]);
  });
});

describe('the risky forms', () => {
  it('refuses a name that is also everyday words only as a whole title or next to a game word', () => {
    for (const text of ['Portal', 'Portal 2', 'Portal game', 'Portal: The Game', 'portal fan game', 'PORTAL II']) expect(named(text), text).toEqual(['Portal']);
    for (const text of ['The Portal', 'Portal Hopper', 'Magic Portal']) expect(named(text), text).toEqual([]);
    expect(named('Portal', false)).toEqual([]);
    expect(named('Step into the portal', false)).toEqual([]);
    expect(named('Among Us')).toEqual(['Among Us']);
    expect(named('A spy among us')).toEqual([]);
    expect(named('Cut the Rope')).toEqual(['Cut the Rope']);
    expect(named('Cut the rope!', false)).toEqual([]);
    expect(named('Halo 3')).toEqual(['Halo']);
    expect(named('Doom the game')).toEqual(['Doom']);
    expect(named('Day of Doom')).toEqual([]);
    // No plural either way for a risky name: Asteroids is the game, Asteroid is a rock.
    expect(named('Asteroids')).toEqual(['Asteroids']);
    expect(named('Asteroid')).toEqual([]);
  });

  it('refuses a company named after an everyday word only next to a company word', () => {
    expect(named('Epic Games')).toEqual(['Epic']);
    expect(named('Epic')).toEqual([]);
    expect(named('An epic game')).toEqual([]);
    expect(named('King Games')).toEqual(['King']);
    expect(named('King')).toEqual([]);
    expect(named('Blizzard Entertainment')).toEqual(['Blizzard']);
    expect(named('Blizzard Run')).toEqual([]);
    expect(named('Rockstar Games')).toEqual(['Rockstar']);
    expect(named('Rockstar Studio')).toEqual([]);
    expect(named('Valve')).toEqual(['Valve']);
    expect(named('Valve Software')).toEqual(['Valve']);
    expect(named('Steam Valve')).toEqual([]);
  });

  it('takes a risky spelling of an anywhere name only in the risky forms ("Hill Climb" of Hill Climb Racing)', () => {
    expect(named('Hill Climb')).toEqual(['Hill Climb Racing']);
    expect(named('Hill Climb 2')).toEqual(['Hill Climb Racing']);
    expect(named('Hill Climb Racer')).toEqual([]);
    expect(named('A steep hill climb', false)).toEqual([]);
  });

  it('lets seven everyday words and first names pass as a bare title, refused only with a number or a game word after them (2026-11-25)', () => {
    const seven = ['Destiny', 'Celeste', 'Persona', 'Limbo', 'Hades', 'Bastion', 'Halo'];
    for (const name of seven) {
      expect(BLOCKED_NAMES.find((e) => e.name === name), name).toMatchObject({ kind: 'game', only: 'context' });
      expect(named(name), name).toEqual([]);
      expect(named(name, false), name).toEqual([]);
      expect(named(`${name} 2`), `${name} 2`).toEqual([name]);
      expect(named(`${name} game`), `${name} game`).toEqual([name]);
      expect(named(`${name} 2`, false), `${name} 2 as a thing's name`).toEqual([name]);
    }
    for (const text of ['Halo 3', 'Destiny 2', 'Destiny game', 'Hades the game', 'Celeste II', 'Limbo clone']) expect(asTitle(text), text).toHaveLength(1);
    for (const text of ['Destiny', 'Halo', 'Celeste', 'My Destiny', 'Halo Ring', 'Limbo Dance']) expect(asTitle(text), text).toEqual([]);
    // Every other title-only entry keeps its rule: the bare title is still the game's name.
    for (const entry of BLOCKED_NAMES.filter((e) => e.only === 'title')) expect(named(entry.name), entry.name).toContain(entry.name);
  });
});

describe('names, not sentences (2026-11-25, the owner delegated the call)', () => {
  it('skips a line marked as a sentence: a fan quiz or a story may mention a game, a console or a character', () => {
    const sentences = ['Who made Mario?', 'Mario', 'Nintendo', 'Xbox', 'Roblox', 'My cousin Mario got an Xbox and plays Roblox all day.', 'You meet Sonic the Hedgehog at the fork.', 'Flappy Bird was the game of 2014', 'Flappy', 'Halo 3'];
    expect(nameProblems(sentences.map((text) => ({ text, sentence: true })))).toEqual([]);
    // The same lines as names are refused.
    expect(named('Mario', false)).toEqual(['Mario']);
    expect(named('Xbox', false)).toEqual(['Xbox']);
    expect(named('Roblox', false)).toEqual(['Roblox']);
    expect(named('My cousin Mario got an Xbox and plays Roblox all day.', false)).toEqual(['Mario', 'Xbox', 'Roblox']);
  });

  it('keeps "Flappy" refused wherever names are checked: a title, a thing’s name, a label', () => {
    expect(named('Flappy Fish')).toEqual(['Flappy Bird']);
    expect(asTitle('Flappy Fish')[0]?.message).toBe('“Flappy” comes from Flappy Bird, a game by .GEARS: pick your own name.');
    expect(named('Flappy', false)).toEqual(['Flappy Bird']);
    expect(named('Flappy feathers', false)).toEqual(['Flappy Bird']);
    expect(nameProblems([{ text: 'Flappy', sentence: true }])).toEqual([]);
  });
});

describe('ordinary titles and words', () => {
  it('lets ordinary teen titles through', () => {
    for (const text of ORDINARY_TITLES) expect(asTitle(text), text).toEqual([]);
  });

  it('lets everyday words through as things’ names and lines', () => {
    for (const text of EVERYDAY_WORDS) expect(asWords(text), text).toEqual([]);
    for (const line of ['Hold on to your hat!', 'The fall guy loses', 'Free fire!', 'Om nom nom', 'The doodle jumps', 'A rainbow sky', 'The dark souls of the manor', 'Grab the metal gear', 'A hollow knight guards the gate', 'Mario Andretti wins', 'Aunt Zelda waves'])
      expect(asWords(line), line).toEqual([]);
  });

  it('lets the names step 10’s five decks might take through', () => {
    for (const text of STEP_10_NAMES) expect(asTitle(text), text).toEqual([]);
  });
});

describe('the five originals, their characters and studios', () => {
  it('are refused with a line that names them and says what to do', () => {
    expect(asTitle('Flappy Bird')[0]?.message).toBe('Flappy Bird is the name of a game by .GEARS: pick your own name.');
    expect(asTitle('Flappy Duck')[0]?.message).toBe('“Flappy” comes from Flappy Bird, a game by .GEARS: pick your own name.');
    expect(asTitle('Hill Climb Racing')[0]?.message).toBe('Hill Climb Racing is the name of a game by Fingersoft: pick your own name.');
    expect(asTitle('Angry Birds Space')[0]?.message).toBe('Angry Birds is the name of a game by Rovio: pick your own name.');
    expect(asTitle('Slither.io')[0]?.message).toBe('Slither.io is the name of a game by Lowtech Studios: pick your own name.');
    expect(asTitle('Geometry Dash')[0]?.message).toBe('Geometry Dash is the name of a game by RobTop Games: pick your own name.');
    expect(asWords('Newton Bill')[0]?.message).toBe('Newton Bill is a character from Hill Climb Racing by Fingersoft: pick your own name.');
    expect(asWords('Mighty Eagle')[0]?.message).toBe('Mighty Eagle is a character from Angry Birds by Rovio: pick your own name.');
    expect(asWords('King Pig')[0]?.name).toBe('King Pig');
    expect(asWords('Made by Rovio')[0]?.message).toBe('Rovio is the name of a game company: pick your own name.');
    for (const studio of ['dotGEARS', 'Fingersoft', 'Lowtech Studios', 'RobTop']) expect(named(studio, false), studio).toEqual([studio]);
  });

  it('report the problem: the text, the name, the kind, the company and the words found', () => {
    expect(nameProblems([{ text: 'Fl4ppy B1rd 2', title: true }])).toEqual([
      { text: 'Fl4ppy B1rd 2', name: 'Flappy Bird', kind: 'game', by: '.GEARS', found: 'flappy bird', message: 'Flappy Bird is the name of a game by .GEARS: pick your own name.' },
    ]);
  });
});

describe('nameProblems', () => {
  it('reports the longest name where two overlap, each name once a text, texts in order', () => {
    expect(named('Super Mario Run')).toEqual(['Super Mario']);
    expect(named('Mario and Luigi')).toEqual(['Mario', 'Luigi']);
    expect(nameProblems(['Mario Mario', 'Sonic the Hedgehog', 'fine']).map((p) => [p.text, p.name])).toEqual([
      ['Mario Mario', 'Mario'],
      ['Sonic the Hedgehog', 'Sonic the Hedgehog'],
    ]);
    expect(nameProblems(['', '  ', 'Frog'])).toEqual([]);
    expect(nameProblemLine([{ text: 'Pikachu Party', title: true }])).toBe('Pikachu is a character from Pokémon by Game Freak and Nintendo: pick your own name.');
    expect(nameProblemLine(['Frog Hop'])).toBeNull();
  });

  it('lets an allowed phrase through, and only the phrase (the owner’s allow list)', () => {
    expect(ALLOWED_NAMES.length).toBeGreaterThan(0);
    expect(named('Mario Andretti')).toEqual([]);
    expect(named('Mario')).toEqual(['Mario']);
    expect(named('Doodle Jump')).toEqual(['Doodle Jump']);
    expect(named('The doodle jumps', false)).toEqual([]);
    // A list and an allow list of one's own (what a test or a later tool passes).
    const list: NameEntry[] = [{ name: 'Glorbo', kind: 'game', by: 'Somebody' }];
    expect(nameProblems(['Glorbo Dash'], { list }).map((p) => p.message)).toEqual(['Glorbo is the name of a game by Somebody: pick your own name.']);
    expect(nameProblems(['Glorbo Dash'], { list, allow: ['glorbo dash'] })).toEqual([]);
    expect(nameProblems(['Mario'], { list })).toEqual([]);
  });

  it('checks an uploaded build’s title (submissionTitleProblem)', () => {
    expect(submissionTitleProblem(' Geometry Dash Remix ')).toBe('Geometry Dash is the name of a game by RobTop Games: pick your own name.');
    expect(submissionTitleProblem('Portal')).toBe('Portal is the name of a game by Valve: pick your own name.');
    expect(submissionTitleProblem('Neon Cube Run')).toBeNull();
  });

  it('words its messages for each kind', () => {
    expect(nameMessage({ name: 'X', kind: 'game', by: 'Y' })).toBe('X is the name of a game by Y: pick your own name.');
    expect(nameMessage({ name: 'X', kind: 'character', from: 'Z', by: 'Y' })).toBe('X is a character from Z by Y: pick your own name.');
    expect(nameMessage({ name: 'X', kind: 'studio' })).toBe('X is the name of a game company: pick your own name.');
    expect(nameMessage({ name: 'X Y', kind: 'game', by: 'Z' }, 'X')).toBe('“X” comes from X Y, a game by Z: pick your own name.');
    expect(NAME_POLICY).toMatch(/free to borrow/);
    expect(NAME_POLICY).toMatch(/lines may talk about other games; the names you give may not be theirs/);
  });
});
