import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { SubBack } from '../shell/SubBack';
import { appReports, reportedCreator, type ReportsStore } from '../moderation/reports';
import { creatorLabel } from '../social/CreatorLine';
import { useReports } from '../moderation/useReports';
import { OFFLINE_READY_LINE, OFFLINE_TITLE, OFFLINE_WAITING_LINE, offlineStatusLine, useOfflineReady } from '../shell/offline';
import { systemReducesMotion } from './motion';
import { appSettings, settingsEventData, type SettingName, type SettingsStore } from './prefs';
import { useSettings } from './useSettings';

/**
 * Settings (step 32, `/?settings=1`): reached from the profile (its head's Settings pill), never from
 * the top bar (it stays two entries wide). In place of the home like Saved and the profile, under the
 * grid player's bar with "Back to your profile". Five plain groups on dashed rules:
 * - Feed: "Personalized feed" (`prefs.ts`: off, the same shuffle for everyone, `feed-order.mode`
 *   `non-personalized`);
 * - Sound: game sound on or off, sent to every game (a running one included);
 * - Motion: "Reduce motion", the app's own animations end at once; when the device already asks for
 *   less motion the switch shows on and says so;
 * - Offline (v1.1 step 1): "Works offline: ready" or "not yet" (the shell's service worker; the
 *   one-time note says it once, this line keeps saying it);
 * - Hidden games: the games reported on this device, each with Unhide (its report stays queued);
 * - Your data: "Clear everything on this device", asked first (a tilted paper sticker, Keep it focused);
 * then a short plain-language note on privacy.
 * v2.0 step 30 (`kq0kpj0`): a Creator group FIRST: "Let others remix my new games" (the remix default of a new
 * game's deck), "Open my games in Studio" (a Lite game's row on Create's root), and the Studio tier line (free
 * for everyone during the beta; `docs/engine-v2/README.md` step 21b). Kept on this device like the rest.
 * Each change is tracked as `settings {key, value}`, nothing else. No pink: nothing here is the one action.
 */
export const SETTINGS_PARAM = 'settings';
/** Dev and design-lint builds only: `/?settings=1&seed=<id>` hides that game first (the lint renders the Unhide list). */
export const SETTINGS_SEED_PARAM = 'seed';
export const SETTINGS_HREF = `/?${SETTINGS_PARAM}=1`;
/** The profile's entry. */
export const SETTINGS_ENTRY = 'Settings';
export const SETTINGS_TITLE = 'Settings';
export const SETTINGS_LINE = 'Kept on this device. Nothing here is sent anywhere.';
export const BACK_TO_PROFILE_FROM_SETTINGS = 'Back to your profile';

/** One switch's words: its name and the line under it. */
export const SETTING_TEXT: Readonly<Record<SettingName, { group: string; name: string; line: string }>> = {
  personalized: { group: 'Feed', name: 'Personalized feed', line: 'Uses your mood picks and the games you’ve seen on this device. Off, you get the same shuffle as everyone.' },
  sound: { group: 'Sound', name: 'Game sound', line: 'Sound effects in every game. Off, games play silently.' },
  reduceMotion: { group: 'Motion', name: 'Reduce motion', line: 'Stops the app’s own animations and smooth scrolling.' },
  // v2.0 step 30: the Creator group.
  remixOpen: { group: 'Creator', name: 'Let others remix my new games', line: 'A new game you make can be remixed by other players once it’s live. Off, each new game starts with “No remix”; Studio’s This game changes it per game.' },
  openInStudio: { group: 'Creator', name: 'Open my games in Studio', line: 'A game made with Lite’s three questions opens in Studio from Create. Off, it opens in Lite; its ⋯ still offers Studio.' },
};
/** v2.0 step 30: the Creator group's head and its tier line (the Studio tier is free for everyone during the beta). */
export const CREATOR_GROUP = 'Creator';
export const STUDIO_TIER_LINE = 'Studio tier: free for everyone during the beta.';
export const STUDIO_TIER_NOTE = 'Every creator gets the whole of Studio: soft shadows, more things and cards, your own drawings. Nothing to buy.';
/** The Motion switch's line when the device already asks for less motion. */
export const SYSTEM_MOTION_LINE = 'Your device already asks for less motion, so it stays reduced.';

export const HIDDEN_TITLE = 'Hidden games';
export const HIDDEN_LINE = 'Games you reported stay off this device. Unhide brings one back; your report still counts.';
export const HIDDEN_EMPTY = 'No hidden games. Report a game from its card and it shows up here.';
export const UNHIDE = 'Unhide';
/** Said (politely) when a game is back. */
export const unhiddenNote = (title: string): string => `${title} is back in your games.`;

export const DATA_TITLE = 'Your data';
export const CLEAR_EVERYTHING = 'Clear everything on this device';
export const CLEAR_EVERYTHING_CONFIRM = {
  title: 'Clear everything on this device?',
  line: 'Your history, likes, saves, challenges, moods, hidden games, settings and the events waiting here go, and you start again as a new guest. This can’t be undone.',
  yes: 'Clear everything',
  no: 'Keep it',
};
export const CLEARING = 'Clearing this device';

export const PRIVACY_TITLE = 'Your privacy';
/** The about note: what is kept, what is sent, what is not done. Plain words, a teen's reading level. */
export const PRIVACY_LINES = [
  'This device keeps a random guest id, your games and scores, likes, saves, challenges, moods, settings and the games you hid. Never your name or email.',
  'Your plays, likes, saves and reports reach our server under that random id; signed in, your games and challenges too. Your email is never shown.',
  'No ad tracking, and no scripts from other companies.',
] as const;

/** Whether the URL asks for Settings. */
export const settingsWanted = (search: string): boolean => new URLSearchParams(search).get(SETTINGS_PARAM) === '1';

export interface SettingsProps {
  /** The bar's way back ("Back to your profile"). */
  backLabel: string;
  onBack: () => void;
  /** Clears everything on this device and starts the app again (the app's; Settings asks first). */
  onClear: () => Promise<void> | void;
  /** The catalog as published (the hidden games' titles); loaded from `/catalog/index.json` without it. */
  games?: CatalogEntry[];
  settings?: SettingsStore;
  reports?: ReportsStore;
  events?: Tracker;
  /** Whether the device asks for less motion; read from the page by default (tests). */
  systemReducedMotion?: boolean;
  /** v1.1 step 1: whether the app opens offline on this device (the app's); read from the page's service worker without it. */
  offline?: boolean;
}

export function Settings({ backLabel, onBack, onClear, games: given, settings: settingsProp, reports: reportsProp, events: eventsProp, systemReducedMotion, offline: offlineProp }: SettingsProps) {
  const store = settingsProp ?? appSettings();
  const current = useSettings(store);
  const reports = useReports(reportsProp ?? appReports());
  const events = eventsProp ?? appEvents();
  const titleId = useId();
  const hiddenId = useId();
  const dataId = useId();
  const privacyId = useId();
  const offlineId = useId();
  const creatorId = useId();
  const offlineFound = useOfflineReady(false);
  const offline = offlineProp ?? offlineFound;
  const confirmId = useId();
  const [games, setGames] = useState<CatalogEntry[] | null>(given ?? null);
  const [systemMotion, setSystemMotion] = useState(() => systemReducedMotion ?? systemReducesMotion());
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [note, setNote] = useState('');
  const keep = useRef<HTMLButtonElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  // The titles of the hidden games come from the catalog (the app's, else loaded here).
  useEffect(() => {
    if (given) {
      setGames(given);
      return;
    }
    const controller = new AbortController();
    loadCatalogIndex(controller.signal)
      .then((index) => setGames(index.games))
      .catch(() => {
        if (!controller.signal.aborted) setGames([]);
      });
    return () => controller.abort();
  }, [given]);

  // The device's own motion setting, followed while the screen is up.
  useEffect(() => {
    if (systemReducedMotion !== undefined || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setSystemMotion(query.matches);
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, [systemReducedMotion]);

  useEffect(() => {
    if (confirming) keep.current?.focus({ preventScroll: true });
  }, [confirming]);

  const flip = (name: SettingName) => {
    const on = !store.get()[name];
    if (store.set(name, on)) events.track('settings', settingsEventData(name, on));
  };

  const byId = new Map((games ?? []).map((game) => [game.id, game]));
  // v1.1 step 3: a creator reported here is listed too ("@handle"), unhidden the same way.
  const hidden = reports.hidden().flatMap(({ game }): Array<Pick<CatalogEntry, 'id' | 'title'>> => {
    const handle = reportedCreator(game);
    if (handle) return [{ id: game, title: creatorLabel(handle) }];
    const entry = byId.get(game);
    return entry ? [entry] : [];
  });

  const unhide = (entry: Pick<CatalogEntry, 'id' | 'title'>) => {
    if (!reports.unhide(entry.id)) return;
    setNote(unhiddenNote(entry.title));
    // The row is gone: the screen's head takes the focus.
    requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
  };

  const cancel = () => {
    setConfirming(false);
    requestAnimationFrame(() => clearButton.current?.focus({ preventScroll: true }));
  };
  const clear = () => {
    setClearing(true);
    void Promise.resolve(onClear()).catch(() => setClearing(false));
  };
  const onConfirmKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    cancel();
  };

  const motionOn = current.reduceMotion || systemMotion;

  return (
    <div className="settings-home" data-testid="settings-home">
      <div className="settings__screen">
        <SubBack label={backLabel} onBack={onBack} name={SETTINGS_ENTRY} />
        <section className="grid settings" aria-labelledby={titleId} data-testid="settings">
          <div className="settings__body">
            <div className="grid__head">
              <h2 ref={title} className="grid__title" id={titleId} tabIndex={-1}>
                {SETTINGS_TITLE}
              </h2>
              <p className="grid__line">{SETTINGS_LINE}</p>
            </div>

            {/* v2.0 step 30: the Creator group first: the remix default, Open my games in Studio, the tier line. */}
            <section className="settings__group" aria-labelledby={creatorId} data-testid="settings-creator">
              <h3 className="settings__group-title" id={creatorId}>
                {CREATOR_GROUP}
              </h3>
              <SettingSwitch name="remixOpen" on={current.remixOpen} onFlip={() => flip('remixOpen')} />
              <SettingSwitch name="openInStudio" on={current.openInStudio} onFlip={() => flip('openInStudio')} />
              <p className="settings__status" data-testid="settings-tier">
                {STUDIO_TIER_LINE}
              </p>
              <p className="settings__line">{STUDIO_TIER_NOTE}</p>
            </section>
            <SettingGroup title={SETTING_TEXT.personalized.group}>
              <SettingSwitch name="personalized" on={current.personalized} onFlip={() => flip('personalized')} />
            </SettingGroup>
            <SettingGroup title={SETTING_TEXT.sound.group}>
              <SettingSwitch name="sound" on={current.sound} onFlip={() => flip('sound')} />
            </SettingGroup>
            <SettingGroup title={SETTING_TEXT.reduceMotion.group}>
              <SettingSwitch name="reduceMotion" on={motionOn} locked={systemMotion} line={systemMotion ? SYSTEM_MOTION_LINE : undefined} onFlip={() => flip('reduceMotion')} />
            </SettingGroup>

            <section className="settings__group" aria-labelledby={offlineId} data-testid="settings-offline">
              <h3 className="settings__group-title" id={offlineId}>
                {OFFLINE_TITLE}
              </h3>
              <p className="settings__status" data-testid="offline-status" data-ready={offline ? 'true' : 'false'}>
                {offlineStatusLine(offline)}
              </p>
              <p className="settings__line">{offline ? OFFLINE_READY_LINE : OFFLINE_WAITING_LINE}</p>
            </section>

            <section className="settings__group" aria-labelledby={hiddenId} data-testid="settings-hidden">
              <h3 className="settings__group-title" id={hiddenId}>
                {HIDDEN_TITLE}
              </h3>
              <p className="settings__line">{HIDDEN_LINE}</p>
              {hidden.length ? (
                <ul className="settings__hidden" role="list" aria-labelledby={hiddenId}>
                  {hidden.map((entry) => (
                    <li key={entry.id} className="settings__hidden-item" data-game={entry.id} data-testid="hidden-game">
                      <span className="settings__hidden-title">{entry.title}</span>
                      <button type="button" className="btn btn--ghost settings__unhide" aria-label={`${UNHIDE} ${entry.title}`} data-testid="unhide" onClick={() => unhide(entry)}>
                        {UNHIDE}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="settings__empty" data-testid="hidden-empty">
                  {games ? HIDDEN_EMPTY : 'Finding your hidden games'}
                </p>
              )}
            </section>

            <section className="settings__group" aria-labelledby={dataId}>
              <h3 className="settings__group-title" id={dataId}>
                {DATA_TITLE}
              </h3>
              {confirming ? (
                <div className="profile__confirm diecut" role="group" aria-labelledby={confirmId} data-testid="settings-confirm" onKeyDown={onConfirmKey}>
                  <h4 className="profile__confirm-title" id={confirmId}>
                    {CLEAR_EVERYTHING_CONFIRM.title}
                  </h4>
                  <p className="profile__confirm-line">{CLEAR_EVERYTHING_CONFIRM.line}</p>
                  <div className="profile__confirm-actions">
                    <button ref={keep} type="button" className="btn btn--ghost" onClick={cancel} disabled={clearing}>
                      {CLEAR_EVERYTHING_CONFIRM.no}
                    </button>
                    <button type="button" className="btn btn--ghost" data-testid="clear-everything-yes" onClick={clear} disabled={clearing}>
                      {clearing ? CLEARING : CLEAR_EVERYTHING_CONFIRM.yes}
                    </button>
                  </div>
                </div>
              ) : (
                <button ref={clearButton} type="button" className="btn btn--ghost settings__clear" data-testid="clear-everything" onClick={() => setConfirming(true)}>
                  {CLEAR_EVERYTHING}
                </button>
              )}
            </section>

            <section className="settings__group settings__about" aria-labelledby={privacyId} data-testid="settings-privacy">
              <h3 className="settings__group-title" id={privacyId}>
                {PRIVACY_TITLE}
              </h3>
              {PRIVACY_LINES.map((line) => (
                <p key={line} className="settings__line">
                  {line}
                </p>
              ))}
            </section>
            <p className="visually-hidden" aria-live="polite" data-testid="settings-note">
              {note}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

function SettingGroup({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="settings__group" aria-labelledby={id}>
      <h3 className="settings__group-title" id={id}>
        {title}
      </h3>
      {children}
    </section>
  );
}

interface SettingSwitchProps {
  name: SettingName;
  on: boolean;
  onFlip: () => void;
  /** The device decides (the system's reduced motion): shown, not changeable. */
  locked?: boolean;
  /** The line under the name, when not the setting's own. */
  line?: string;
}

/** One setting: its name and line, and a switch (`role="switch"`, 56 by 44, the track 32px). */
function SettingSwitch({ name, on, onFlip, locked = false, line }: SettingSwitchProps) {
  const id = useId();
  const lineId = useId();
  const text = SETTING_TEXT[name];
  return (
    <div className="setting" data-setting={name}>
      <div className="setting__text">
        <label className="setting__name" htmlFor={id}>
          {text.name}
        </label>
        <p className="setting__line" id={lineId}>
          {line ?? text.line}
        </p>
      </div>
      <button
        type="button"
        id={id}
        role="switch"
        className="switch"
        aria-checked={on}
        aria-describedby={lineId}
        aria-disabled={locked ? true : undefined}
        data-testid={`setting-${name}`}
        onClick={() => {
          if (!locked) onFlip();
        }}
      >
        <span className="switch__track" aria-hidden="true">
          <span className="switch__knob" />
        </span>
      </button>
    </div>
  );
}
