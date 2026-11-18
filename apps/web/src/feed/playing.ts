import { createContext } from 'react';

/**
 * Which games are being played right now (step 32): every card on screen tells the app when its run
 * is in play and when it stops (`GameCard`, active and in phase `playing`), so the shell can step out
 * of the game's way: the "Offline ready" tag, information for the idle shell, hides while a game
 * plays (it hung over the live score at the top right). Without a provider the cards tell no one.
 */
export type PlayingReport = (game: string, playing: boolean) => void;
export const PlayingContext = createContext<PlayingReport | null>(null);

/** Whether the offline tag shows: the app is ready offline and no game is being played. */
export const offlineTagShown = (offlineReady: boolean, playing: boolean): boolean => offlineReady && !playing;
