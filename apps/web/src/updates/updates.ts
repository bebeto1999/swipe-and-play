import { language, locale as appLocale, t } from '@sap/shared/i18n';
import { safeLocalStorage, type KeyValueStore } from '../identity/guest';

/**
 * What's new (the owner, 2026-12-22: "after each update user who connect will get a notification page about the update
 * they can read or close"). The list of updates players should hear about, NEWEST FIRST, in the app's own code: an update
 * and its note ship together, and the note shows on the first open of the release that carries it.
 *
 * THE RULE FOR EVERY RELEASE: add one entry at the top before it goes live. Keep it short and in plain words a player
 * understands: a title of a few words and one to four lines that say what changed FOR THEM (never how it was built).
 * `id` is the date and a slug, never reused or changed once live (it is what a device remembers having seen). Ids sort
 * by time as plain text (the date first), and "newer" means a greater id: a second update on one day takes a slug that
 * sorts after the first (`2026-12-22-b-...`). `updates.test.ts` keeps the list in order.
 *
 * Who sees it: a player who has used the app on this device before (the welcome is done, or an account is signed in),
 * once per update, on the first open after it: every entry newer than the last one this device saw, at most
 * `UPDATES_SHOWN_MAX`. A first-time visitor sees none: the device silently notes the newest one, so the notes start
 * with the next update. Closing it (Got it, the close corner, Escape, the scrim) marks it seen.
 */
export interface UpdateNote {
  /** `YYYY-MM-DD-slug`: unique, stable once live. */
  id: string;
  /** The release day, `YYYY-MM-DD`. */
  date: string;
  /** A few words. */
  title: string;
  /** One to four short lines: what changed for the player. */
  lines: readonly string[];
}

export const UPDATES: readonly UpdateNote[] = [
  {
    id: '2026-12-30-b-dakar-rapide',
    date: '2026-12-30',
    title: t('Dakar Rapide is here'),
    lines: [t('Dakar Rapide is a new game: drive a painted car rapide through a toy Dakar, pick up clients and drop them off fast and smoothly.'), t('Buy fuel in time: when the tank is empty, the run is over.')],
  },
  {
    id: '2026-12-30-a-sign-in-from-instagram',
    date: '2026-12-30',
    title: t('Signing in from Instagram and TikTok'),
    lines: [t('Google can’t sign you in inside Instagram or TikTok. The sign-in page now leads you to your phone’s browser, where it works.')],
  },
  {
    id: '2026-12-29-l-biscuits-clean-golden',
    date: '2026-12-29',
    title: t('Biscuits, a big clean and a golden hour'),
    lines: [
      t('In Tile Trio, you clear three piles of biscuits on a picnic cloth. Matches that follow closely pay more and more.'),
      t('In Clean & Shine, each kind of dirt needs its own tool. Your bucket only empties while you rub.'),
      t('In Block Drop, you place 45 pieces in one day. In the golden hour at the end, full lines pay double.'),
      t('All three have new sounds and music. Points count in a new way, so their best scores start again.'),
    ],
  },
  {
    id: '2026-12-29-k-words-sand-news',
    date: '2026-12-29',
    title: t('Words in the sand, numbers in the news'),
    lines: [
      t('In Word Wheel, you draw words from stone to stone in a sand garden. Every run has three new wheels.'),
      t('In Five Letters, the first word you find is the clue to a second one, which counts double.'),
      t('In Number Place, a number that finishes two or three lines at once pays much more. Three mistakes end the run.'),
    ],
  },
  {
    id: '2026-12-29-j-juice-tiles-train',
    date: '2026-12-29',
    title: t('Juice jars, ivory tiles and a train ride'),
    lines: [
      t('In Pour Sort, you sort four shelves of juice in one run. Every pour you save is worth points.'),
      t('In Mahjong Match, quick pairs lift a paper lamp that multiplies your points. The clock is gone.'),
      t('In Patience, every deal can be won. You have three rides through the pack, by the window of a train.'),
      t('All three have new sounds and music. Points count in a new way, so their best scores start again.'),
    ],
  },
  {
    id: '2026-12-29-i-numbers-brain-quiz',
    date: '2026-12-29',
    title: t('Numbers, brain tests and a quiz show'),
    lines: [
      t('Double Up has no clock any more. Make 256, 512 or 1024 and your smallest tiles all move up one step.'),
      t('In Brain Bits, one run now holds all five tests, from colours to melody, with one score for all of them.'),
      t('In Quiz Duel, you face eight animals, one after another. The last question of each duel counts double.'),
      t('All three have new sounds and music. Points count in a new way, so their best scores start again.'),
    ],
  },
  {
    id: '2026-12-29-h-songs-for-your-games',
    date: '2026-12-29',
    title: t('Songs for the games you make'),
    lines: [
      t('In the game maker, open Assets, then Music. Tap a song to hear it, and put it in your game.'),
      t('Calm, fast, funky or sung: nearly 50 songs of our own, free to use in your games.'),
      t('New rules follow the beat: an enemy every four beats, or extra points for a tap right on the beat.'),
      t('A game you published before keeps its sound. To give it a song, choose one and publish it again.'),
    ],
  },
  {
    id: '2026-12-29-g-farm-fruit-traffic',
    date: '2026-12-29',
    title: t('A farm, a fruit jar and a fast road'),
    lines: [
      t('In Sunny Farm, sweep over many ripe plots in one go: the longer the sweep, the more you earn.'),
      t('In Fruit Drop, land a fruit right on its twin for triple points, and keep the golden fruit going.'),
      t('In Traffic Rush, pass the cars closely to fill the turbo, and drive from day into night.'),
      t('All three have new sounds and music. Points count in a new way, so their best scores start again.'),
    ],
  },
  {
    id: '2026-12-29-f-shelf-runner-outpost',
    date: '2026-12-29',
    title: t('Three more old games, all new'),
    lines: [
      t('In Shelf Sort, you pack bottles in threes. Quick threes in a row pay more, until the sun has set.'),
      t('In Sky Runner, you jump through a silent film, with a second jump in the air and two spare hats.'),
      t('In Snow Outpost, you keep a camp warm for seven cold nights and look for people lost in the snow.'),
      t('All three have new sounds and music. Points count in a new way, so their best scores start again.'),
    ],
  },
  {
    id: '2026-12-29-e-links',
    date: '2026-12-29',
    title: t('Your links show the game'),
    lines: [
      t('Send a game to a friend: the link now shows its picture, its name and the best score to beat.'),
      t('A challenge link shows the score your friend has to beat.'),
    ],
  },
  {
    id: '2026-12-29-d-iphone-sound',
    date: '2026-12-29',
    title: t('Better on iPhone'),
    lines: [
      t('Many games played without their sound effects on iPhone. The sound now starts as you tap Play.'),
      t('Stories with a photo show their picture again, and a story opens sooner.'),
      t('In the game maker, saving works again after a pause, and your photos stay light.'),
    ],
  },
  {
    id: '2026-12-29-c-iphone',
    date: '2026-12-29',
    title: t('Games now play on iPhone'),
    lines: [t('On iPhones, games stopped with “The game could not load.” That is mended, for every game.'), t('Pictures that were missing in some games on iPhone are back.')],
  },
  {
    id: '2026-12-29-b-hop-stack-helix',
    date: '2026-12-29',
    title: t('Three old games, made new again'),
    lines: [
      t('In Hop Road, a chalk cat hops over roads, rivers and rails, with two lives to spare.'),
      t('In Stack Tower, set a stone exactly and the joint turns to gold. Every tenth stone is a keystone.'),
      t('In Helix Fall, you guide a drop of water down a plant, from flower to flower.'),
      t('All three have new sounds and music. Points count in a new way, so their best scores start again.'),
    ],
  },
  {
    id: '2026-12-29-a-faster',
    date: '2026-12-29',
    title: t('Faster and smoother'),
    lines: [
      t('Games open sooner, most of all on a slow connection.'),
      t('Big scores and long names now fit on small phones.'),
      t('When a game cannot load, you can swipe on to the next one.'),
      t('The sound button of a preview sits a little lower, clear of the other buttons.'),
    ],
  },
  {
    id: '2026-12-28-d-three-new-looks',
    date: '2026-12-28',
    title: t('Three more games have a whole new look'),
    lines: [
      t('Swing Hook is now one long flight from lantern to lantern, with a great wave behind you.'),
      t('Paint Grab gives you three brushes, and the last seconds count double.'),
      t('In Army Merge, battles go on until you lose one. Buy and merge while they fight.'),
      t('All three have new sounds and music. Turn your sound on!'),
    ],
  },
  {
    id: '2026-12-28-c-foil-fiesta',
    date: '2026-12-28',
    title: t('Foil Fiesta is here, two games look new'),
    lines: [
      t('Foil Fiesta is a new game: pop one balloon and watch the whole ribbon burst.'),
      t('Snake Arena and Hoop Flick have a whole new look, new sounds and more to do in a run.'),
      t('35 of our older games are tidier on small phones: scores and texts are easier to read.'),
      t('In Spice Spill, your first stroke now counts wherever you start behind the pepper.'),
    ],
  },
  {
    id: '2026-12-28-b-spice-spill',
    date: '2026-12-28',
    title: t('Spice Spill is here, two games look new'),
    lines: [
      t('Spice Spill is a new game: sweep, flick or go slowly to sort the spilled spices.'),
      t('Arrow Hero and Pizza Rush have a whole new look and new sounds.'),
      t('In Arrow Hero, one run now takes you through all three chapters.'),
      t('Colour Match, Quiz Duel and Meldrop have better music.'),
    ],
  },
  {
    id: '2026-12-28-a-music-and-steadier',
    date: '2026-12-28',
    title: t('New music and sounds, a steadier app'),
    lines: [
      t('New music in 38 games, and 29 games have new sounds of their own. Turn your sound on!'),
      t('A best score you make without internet is now kept, and sent when you are back online.'),
      t('An update no longer interrupts your game. After a call, tap to go on where you were.'),
      t('The phone’s Back button now closes stories, comments and other open windows.'),
    ],
  },
  {
    id: '2026-12-27-h-thirty-seconds',
    date: '2026-12-27',
    title: t('Share your last 30 seconds'),
    lines: [
      t('After a game, tap “Share to my story” on the result screen. A story can now show 30 seconds of your run.'),
      t('Moments on your profile are the great runs you share to Home. They stay until you delete them.'),
      t('On Home, the red button now says whose score you are up against.'),
    ],
  },
  {
    id: '2026-12-27-g-bright-sounds',
    date: '2026-12-27',
    title: t('New sounds in 42 games'),
    lines: [
      t('Pops, coins, jumps and cheers sound brighter in many of our games. Turn your sound on!'),
    ],
  },
  {
    id: '2026-12-27-f-beat-cube-journey',
    date: '2026-12-27',
    title: t('Beat Cube is now a journey'),
    lines: [
      t('Seven songs, seven worlds, no end. Jump on the drums and run over the words of the song.'),
    ],
  },
  {
    id: '2026-12-27-e-bopalong-without-an-end',
    date: '2026-12-27',
    title: t('Bopalong never stops'),
    lines: [
      t('Seven new songs, one straight into the next. The ball lands on what you hear.'),
    ],
  },
  {
    id: '2026-12-27-d-quartetto-band',
    date: '2026-12-27',
    title: t('Quartetto has a new band'),
    lines: [
      t('The same famous tunes, now with piano, harp, strings and four new singing voices.'),
    ],
  },
  {
    id: '2026-12-27-c-record-in-sight',
    date: '2026-12-27',
    title: t('The record, always in sight'),
    lines: [
      t('The best score to beat now shows while you play, in every game.'),
      t('A loading ring shows when a game is on its way.'),
    ],
  },
  {
    id: '2026-12-27-b-tunes-and-touches',
    date: '2026-12-27',
    title: t('Old tunes back, new touches'),
    lines: [
      t('Quartetto plays its famous old tunes again, and every tile is a note.'),
      t('Block Drop, Hole Muncher and Merge Café have new, brighter sounds.'),
    ],
  },
  {
    id: '2026-12-27-a-new-music',
    date: '2026-12-27',
    title: t('New songs and new music'),
    lines: [
      t('New songs with a voice in Beat Cube and Bopalong. Play to the beat!'),
      t('New music in 20 more games, from surf rock to café jazz.'),
      t('Music follows your sound button, and never plays when sound is off.'),
    ],
  },
  {
    id: '2026-12-26-zzzzzzz-glass-gold-mine',
    date: '2026-12-26',
    title: t('Glass, gold and a deep mine'),
    lines: [
      t('Brick Blitz: keep a ball of light in the air and bring down windows of glass.'),
      t('Pin Pull: tap the pins in the right order to pour the gold, not the lava.'),
      t('Idle Mine: steer the drill, follow the veins and keep your lamp lit.'),
    ],
  },
  {
    id: '2026-12-26-zzzzzz-light-ink-paper',
    date: '2026-12-26',
    title: t('Three more games, each a new world'),
    lines: [
      t('Neon Wave: hold and let go to fly a spark up a canyon of light.'),
      t('Beat Cube: tap to the beat and run across a printed music poster.'),
      t('Burger Stack: drop the right layers to feed the paper animals of a pop-up book.'),
    ],
  },
  {
    id: '2026-12-26-zzzzz-driving-remakes',
    date: '2026-12-26',
    title: t('Three driving games, made new'),
    lines: [
      t('Hill Climber: bounce a jeep over the hills and flip it in the air to win fuel.'),
      t('Stunt Bike: a hen, a motorbike and thirty jumps. Slide your thumb to flip.'),
      t('Drive Over: hold to drive a tiny truck across a living blueprint, let go to stop.'),
    ],
  },
  {
    id: '2026-12-26-zzzz-three-more-remakes',
    date: '2026-12-26',
    title: t('Three more old games, made new'),
    lines: [
      t('Sneaky Level: a puppet walks through a toy theatre full of tricks. One tap jumps.'),
      t('Gridiron Drive: throw to a free catcher, then dodge your way to a touchdown.'),
      t('Haunted Keep: melt ghosts with one warm light, but do not wake the little king.'),
    ],
  },
  {
    id: '2026-12-26-zzz-three-remakes',
    date: '2026-12-26',
    title: t('Three old games, made new'),
    lines: [
      t('Colour Match: paint patchwork monsters until each one is a single colour. Its scores start again from zero.'),
      t('Night Swarm: walk through a dark garden with a lantern, and stay alive until dawn.'),
      t('Tank Brawl: wind-up tanks on a toy table. Bounce your shells for double points.'),
    ],
  },
  {
    id: '2026-12-26-zz-crown-swap-quartetto-bopalong',
    date: '2026-12-26',
    title: t('Sweets, songs and a hopping ball'),
    lines: [
      t('Crown Swap is remade: royal sweets, big chain reactions and a hungry pudding king. Your best score stays.'),
      t('Quartetto: tap falling tiles and four animals sing famous old tunes.'),
      t('Bopalong: guide a ball that hops from drum to drum with the music.'),
    ],
  },
  {
    id: '2026-12-26-z-eight-games-leave',
    date: '2026-12-26',
    title: t('Eight games leave'),
    lines: [
      t('Midnight Parcel, Colour Cards, Big Head Soccer, Beat Steps, Drop Shot, Kart Clash, Pop Defence and Yolk Battle have left the app.'),
      t('We are remaking some of the older games, with a new look and better play.'),
    ],
  },
  {
    id: '2026-12-26-ten-new-games',
    date: '2026-12-26',
    title: t('Ten new games in 3D'),
    lines: [
      t('Octogoal and Rope Troop: beat an octopus goalkeeper, and jump rope with a whole gang.'),
      t('Skydip, Whooshfish and Topple Train: hold, let go, and time it right.'),
      t('Snowplop, Snug Pot and Clatterline: roll a snowman, shape clay and lay dominoes.'),
      t('Zesty Loop and Tick Trot: peel one long ribbon, and ride wind-up toys.'),
    ],
  },
  {
    id: '2026-12-25-t-four-new-games',
    date: '2026-12-25',
    title: t('Four new games in 3D'),
    lines: [
      t('Glowcoil: steer a snake of light around a tiny planet.'),
      t('Slippy Derby: race down a giant water slide.'),
      t('Chop Hop: flip the knife and slice everything.'),
      t('Noodle Pup: stretch a very long dog.'),
    ],
  },
  {
    id: '2026-12-25-scores-to-beat-first',
    date: '2026-12-25',
    title: t('Scores to beat come first'),
    lines: [t('Crowns up for grabs now opens Home, above the Game of the day.')],
  },
  {
    id: '2026-12-25-scores-to-beat',
    date: '2026-12-25',
    title: t('Scores to beat, up front'),
    lines: [
      t('Crowns up for grabs moved up Home, with big cards. Swipe sideways to see each game and the score to beat.'),
      t('Tap Beat it and take the crown.'),
    ],
  },
  {
    id: '2026-12-22-the-app-in-french',
    date: '2026-12-22',
    title: t('The app now speaks French'),
    lines: [
      t('Swipe And Play opens in French on a phone set to French.'),
      t('The game maker speaks French too. A game keeps the language its creator made it in.'),
      t('You can change the language any time: Profile, Settings, Language.'),
    ],
  },
  {
    id: '2026-12-22-sound-and-new-games',
    date: '2026-12-22',
    title: t('Sound on, and new games first'),
    lines: [
      t('Previews and stories now play with sound. The sound button on each one turns it off, and so does Settings.'),
      t('New games from Swipe And Play now show first, on Home and in the feed.'),
      t('You make games? Pick a song for your card, and add your own screenshot to each game in Create.'),
    ],
  },
  {
    id: '2026-12-22-skip-in-reach',
    date: '2026-12-22',
    title: t('Skip is easier to reach'),
    lines: [t('The Skip button moved from the top corner to the right edge, where your thumb reaches it.')],
  },
  {
    id: '2026-12-22-drag-games',
    date: '2026-12-22',
    title: t('Drag games stay put'),
    lines: [
      t('In games you play by dragging, the feed now stays still. Drag up, down or anywhere: it all goes to the game.'),
      t('To leave one of those games, tap Skip on the right edge.'),
      t('Tap games work as before: swipe up for the next one.'),
    ],
  },
];

/** The newest update's id a device has seen (or passed by, as a first-time visitor). */
export const UPDATES_SEEN_KEY = 'sap:updates-seen';
/** At most this many updates on one notice (a player away for long reads the newest ones). */
export const UPDATES_SHOWN_MAX = 3;

const read = (storage: KeyValueStore | null): string | null => {
  try {
    return storage?.getItem(UPDATES_SEEN_KEY) ?? null;
  } catch {
    return null;
  }
};

/** The updates newer than `seen` (an id, or any text that sorts like one), newest first; all of them when nothing was seen. Capped. */
export function updatesSince(seen: string | null, updates: readonly UpdateNote[] = UPDATES): UpdateNote[] {
  return updates.filter((update) => seen === null || update.id > seen).slice(0, UPDATES_SHOWN_MAX);
}

/** Notes that every update so far has been seen on this device. False when nothing could be kept. */
export function markUpdatesSeen(storage: KeyValueStore | null = safeLocalStorage(), updates: readonly UpdateNote[] = UPDATES): boolean {
  const newest = updates[0];
  if (!newest || !storage) return false;
  try {
    storage.setItem(UPDATES_SEEN_KEY, newest.id);
    return true;
  } catch {
    return false;
  }
}

export interface UpdatesToShowOptions {
  /** The device has used the app before (the welcome done, or signed in): only then is there something "new". */
  returning: boolean;
  /** The page's `localStorage` when omitted; null for none (nothing shows: a notice that cannot be put away would return on every open). */
  storage?: KeyValueStore | null;
  updates?: readonly UpdateNote[];
}

/**
 * What the notice shows at this open: nothing for a first-time visitor (the newest update is noted as seen, silently),
 * nothing without storage, else the updates this device has not seen.
 */
export function updatesToShow({ returning, storage = safeLocalStorage(), updates = UPDATES }: UpdatesToShowOptions): UpdateNote[] {
  if (!storage || updates.length === 0) return [];
  const seen = read(storage);
  if (seen === null && !returning) {
    markUpdatesSeen(storage, updates);
    return [];
  }
  return updatesSince(seen, updates);
}

let override: readonly UpdateNote[] | undefined;

/** The app's update notes: `UPDATES`, or what a test put in their place (`setAppUpdates`). */
export function appUpdates(): readonly UpdateNote[] {
  return override ?? UPDATES;
}

/** Tests: other notes for the app (`undefined` puts the real list back). Under Vitest the app has none (`test/setup.ts`). */
export function setAppUpdates(next: readonly UpdateNote[] | undefined): void {
  override = next;
}

/** `2026-12-22` as "22 December 2026" (the same on every device: no time zone moves the day). */
export function updateDay(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(day.getTime())) return date;
  return day.toLocaleDateString(language() === 'en' ? 'en-GB' : appLocale(), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
