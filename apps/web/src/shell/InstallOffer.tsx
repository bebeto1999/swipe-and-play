import { useEffect, useRef, useState } from 'react';
import type { KeyValueStore } from '../identity/guest';
import {
  INSTALL_AFTER_GAMES,
  INSTALL_BUTTON,
  INSTALL_IOS_LINE,
  INSTALL_IOS_OK,
  INSTALL_LABEL,
  INSTALL_LATER,
  INSTALL_LINE,
  INSTALL_TITLE,
  installPutAway,
  promptInstall,
  snoozeInstall,
  useInstallChance,
  type InstallChance,
} from './install';

/**
 * The install offer (`install.ts`, 2026-12-09): a panel over the foot of the screen, above the tab bar, with the app's
 * icon, "Get the app", one line and two buttons: Install (coral: the browser's own prompt) and Not now. On iOS the line
 * says the two taps and the one button is Got it. It comes after the player's `afterGames`th game of this page load,
 * between games, and goes the moment a game starts; a sheet or the welcome keeps it away (`blocked`).
 */
export interface InstallOfferProps {
  /** A game is in play right now (the app's `PlayingContext` set). */
  playing: boolean;
  /** Not now: the welcome, a sheet over the app, a tool route. */
  blocked: boolean;
  /** Tests: what the device can be offered (the live chance when omitted). */
  chance?: InstallChance;
  /** Where "put away" is kept: the page's `localStorage` when omitted, null for memory only (tests). */
  storage?: KeyValueStore | null;
  /** Games before the offer (tests). */
  afterGames?: number;
  /** Tests: the browser's prompt (`promptInstall` when omitted). */
  install?: () => Promise<boolean>;
}

export function InstallOffer({ playing, blocked, chance: given, storage, afterGames = INSTALL_AFTER_GAMES, install }: InstallOfferProps) {
  const live = useInstallChance();
  const chance = given === undefined ? live : given;
  const [games, setGames] = useState(0);
  const [closed, setClosed] = useState(() => installPutAway(storage));
  const wasPlaying = useRef(playing);

  // A game that starts counts once.
  useEffect(() => {
    if (playing && !wasPlaying.current) setGames((n) => n + 1);
    wasPlaying.current = playing;
  }, [playing]);

  if (closed || !chance || games < afterGames || playing || blocked) return null;

  const later = () => {
    snoozeInstall(storage);
    setClosed(true);
  };
  const accept = async () => {
    setClosed(true);
    await (install ?? (() => promptInstall(storage)))();
  };

  return (
    <section className="install-offer" role="region" aria-label={INSTALL_LABEL} data-testid="install-offer" data-chance={chance}>
      <img className="install-offer__icon" src="/icons/icon-192.png" alt="" width={48} height={48} />
      <div className="install-offer__text">
        <p className="install-offer__title">{INSTALL_TITLE}</p>
        <p className="install-offer__line">{chance === 'ios' ? INSTALL_IOS_LINE : INSTALL_LINE}</p>
      </div>
      <div className="install-offer__actions">
        {chance === 'prompt' ? (
          <>
            <button type="button" className="install-offer__later" onClick={later}>
              {INSTALL_LATER}
            </button>
            <button type="button" className="install-offer__install" onClick={() => void accept()}>
              {INSTALL_BUTTON}
            </button>
          </>
        ) : (
          <button type="button" className="install-offer__install" onClick={later}>
            {INSTALL_IOS_OK}
          </button>
        )}
      </div>
    </section>
  );
}
