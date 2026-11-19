import { createContext } from 'react';

/**
 * Which games are being played right now (step 32): every card on screen tells the app when its run
 * is in play and when it stops (`GameCard`, active and in phase `playing`), so the shell can step out
 * of the game's way. Since v1.1 step 1: the feed's overlay icons (Saved, Profile) fade with the card's
 * chrome, the one-time offline note waits (and a game that starts takes it away), and the sign-in
 * prompt goes. (Step 32's use, hiding the "Offline ready" tag of the top bar, went with the tag.)
 * Without a provider the cards tell no one.
 */
export type PlayingReport = (game: string, playing: boolean) => void;
export const PlayingContext = createContext<PlayingReport | null>(null);
