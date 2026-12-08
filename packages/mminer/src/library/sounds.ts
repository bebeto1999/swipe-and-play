import type { SynthPreset } from '../core/schema';

export interface LibrarySound { id: SynthPreset; name: string; blurb: string; loops?: boolean; }

/** The synth presets: made by code at play time, so they ship in every export for free. */
export const SOUNDS: LibrarySound[] = [
  { id: 'point', name: 'Point', blurb: 'Two rising notes. A point scored.' },
  { id: 'hit', name: 'Hit', blurb: 'A sharp thwack. Racket, bat or bump.' },
  { id: 'whoosh', name: 'Whoosh', blurb: 'Air rushing past. Swings and dashes.' },
  { id: 'cheer', name: 'Cheer', blurb: 'A crowd cheering for a second.' },
  { id: 'click', name: 'Click', blurb: 'A tiny tick. Buttons and menus.' },
  { id: 'fail', name: 'Fail', blurb: 'A falling buzz. Missed or lost.' },
  { id: 'jump', name: 'Jump', blurb: 'A quick rising boing.' },
  { id: 'coin', name: 'Coin', blurb: 'Two bright blips. Pickups.' },
  { id: 'crowd', name: 'Crowd', blurb: 'A soft crowd hum. Loops well as a background.', loops: true },
  { id: 'pop', name: 'Pop', blurb: 'A bubble pop. Spawns and taps.' },
  { id: 'smash', name: 'Smash', blurb: 'A heavy crack with a low boom. Big hits.' },
  { id: 'place', name: 'Place', blurb: 'A soft wooden clack. Placing a piece.' },
  { id: 'clear', name: 'Clear', blurb: 'A rising sparkle. A line cleared.' },
  { id: 'combo', name: 'Combo', blurb: 'A fast bright run. Several at once.' },
  { id: 'over', name: 'Game over', blurb: 'Four falling notes.' },
  { id: 'select', name: 'Select', blurb: 'A light double blip. Picking something.' },
  { id: 'whistle', name: 'Whistle', blurb: "A referee's whistle. Start and end of a point." },
];

export function librarySound(id: string): LibrarySound | undefined {
  return SOUNDS.find((s) => s.id === id);
}
