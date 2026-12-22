/** Swipe & Play feed setup for the "action" examples, by example id (see ./index.ts). */
import type { FeedSettings } from '../../core/schema';

export const ACTION_FEED: Record<string, FeedSettings> = {
  // Chapter 1 cut to five rooms (the golem last): falling or beating the golem ends the run; the score
  // is the enemies downed. A tap walks the archer there (sideways drags still steer). The preview's
  // archer dodges, stands still to shoot, picks skills and walks through the gates by itself.
  arrowhero: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'kills',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['aim', 'quick-reflex'],
    category: 'timing',
    palette: ['#24361F', '#79B465', '#2F9E5A', '#6B5640', '#FFD23C', '#FFFFFF'],
  },
  // A short night: three minutes, then a weaker Night Lord; falling or beating it ends the run (the
  // score is the foes downed). A tap walks the hero there (sideways drags still steer). The
  // preview's hero keeps away from the swarm, grabs gems and picks its own upgrades.
  nightswarm: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'kills',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['chill', 'aim'],
    category: 'timing',
    palette: ['#0C1611', '#1F3B2C', '#7A4CFF', '#5BC8FF', '#FFD23C', '#FFFFFF'],
  },
  // Five nights instead of ten (the fifth fiend is the Night Lord): a broken door or the dawn after it
  // ends the run (the rules' End the run in a feed); the score is the nights survived. All taps. The
  // preview's keeper builds, upgrades and mends by itself.
  hauntedkeep: {
    play: { scene: 'Night' },
    preview: { scene: 'Night', autoplay: 'none' },
    score: 'wavesCleared',
    length: 'medium',
    moods: ['brainy', 'chill'],
    category: 'timing',
    palette: ['#05040A', '#3A3A5E', '#6B4FA0', '#E0A050', '#FFD54A', '#E8D9FF'],
  },
  // Three stages chained (Victory goes on while canNext is true); a lost squad or the third giant
  // ends the run; the score is the enemies downed, added up. Sideways drags only. The preview's squad
  // steers itself through the better gates.
  lastsquad: {
    play: { scene: 'Battle', set: { stage: 1 } },
    preview: { scene: 'Battle', set: { stage: 1 }, autoplay: 'none' },
    results: { screens: ['Victory', 'Defeated'], next: 'canNext', level: 'stage', addUp: true },
    score: 'kills',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['quick-reflex', 'silly'],
    category: 'runner',
    palette: ['#7EC3F0', '#9AA3B2', '#3D7BFF', '#FF4D5E', '#FFD23C', '#FFFFFF'],
  },
  // The first two sectors chained (Results goes on while canNext is true); shot down or the second
  // mothership ends the run; the score adds up. In a feed the ship keeps to its row and flies with
  // sideways drags. The preview's pilot dodges and aims along that row by itself.
  skysweep: {
    play: { scene: 'Battle', set: { level: 1 } },
    preview: { scene: 'Battle', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'], next: 'canNext', addUp: true },
    score: 'score',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['quick-reflex', 'aim'],
    category: 'timing',
    palette: ['#07041A', '#1A1446', '#FFB020', '#3DD6FF', '#FF5A7A', '#FFFFFF'],
  },
  // One table (Breakfast Brawl): first to 8 cracks or the clock ends the run (Results); the score is
  // your cracks. Handle mode: the left stick walks forward and the look drag tilts up and down. The
  // preview's egg plays as a bot and the view follows its eyes.
  yolkbattle: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'myScore',
    verticalInput: true,
    length: 'medium',
    moods: ['aim', 'silly'],
    category: 'timing',
    palette: ['#FFE2B8', '#FFF4E6', '#FF9A3C', '#E8464A', '#FFC93C', '#3A1E0A'],
  },
  // One arena (Sandbox Speedway), three minutes: the clock ends the run (Results); the score is your
  // hits. Already feed-safe: only the stick's sideways drag steers, USE is a tap. The preview's kart
  // drives, grabs boxes and fires by itself (no countdown).
  kartclash: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'myHits',
    verticalInput: true, // drag mode (2026-12-22): the feed holds still while it plays, so its drags work in every direction
    length: 'medium',
    moods: ['silly', 'quick-reflex'],
    category: 'timing',
    palette: ['#E8C27A', '#DDB36A', '#FF5A4F', '#5BC8FF', '#FFD23C', '#FFFFFF'],
  },
  // One arena (Training Yard), first to two rounds instead of three: the match's end is the run's
  // (Results); the score is the tanks you destroyed. Handle mode: twin sticks drive and aim in every
  // direction. The preview's tank drives and banks its shots by itself.
  tankbrawl: {
    play: { scene: 'Play', set: { level: 1 } },
    preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
    results: { screens: ['Results'] },
    score: 'kills',
    verticalInput: true,
    length: 'medium',
    moods: ['aim', 'quick-reflex'],
    category: 'timing',
    palette: ['#4A5A3A', '#C8B89A', '#3D8BFF', '#E8464A', '#FFD23C', '#FFFFFF'],
  },
};
