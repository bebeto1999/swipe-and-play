import { createContext, useContext, useLayoutEffect } from 'react';

/**
 * Immersive screens (v1.1 step 1): the app shell drops its top bar while a game owns the whole screen.
 * The feed is one by itself (App knows); a game opened over a list (the grid's, Saved's, the profile's
 * player, Create's Test on this phone: `grid/GamePlayer.tsx`) says so through this context while it is
 * mounted, in a layout effect, so the bar goes in the same paint as the player comes. Without a
 * provider (a component rendered alone) nothing happens.
 */
export type ImmersiveReport = (on: boolean) => void;
export const ImmersiveContext = createContext<ImmersiveReport | null>(null);

/** Tells the shell that this component owns the whole screen while it is mounted. */
export function useImmersive(): void {
  const report = useContext(ImmersiveContext);
  useLayoutEffect(() => {
    if (!report) return;
    report(true);
    return () => report(false);
  }, [report]);
}
