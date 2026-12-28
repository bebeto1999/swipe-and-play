import { t } from '@sap/shared/i18n';
import { LANGUAGES, LANGUAGE_NAMES, type LanguageChoice } from '@sap/shared/i18n';
import { useEffect, useId, useRef, useState, type ComponentType, type KeyboardEvent, type ReactNode, type SVGProps } from 'react';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import type { StudioCatalog } from '../catalog/studioGames';
import { useStudioGames } from '../catalog/useStudioGames';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { BinIcon, ClockIcon, CloseIcon, DataIcon, DownloadIcon, FeedIcon, HiddenIcon, LanguageIcon, LockIcon, MotionIcon, OfflineIcon, PencilIcon, SearchIcon, ShieldIcon, SoundIcon, StarIcon } from '../feed/icons';
import { KEEP_BLOCK_LINE, KEEP_SLOW_LINE, keepBlock, keepCapable, useKeepSlowed } from '../moments/keepClip';
import { chooseLanguage, deviceSays, languageChoice } from '../i18n/start';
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
 * grid player's bar with "Back to your profile". The groups:
 * - Feed: "Personalized feed" (`prefs.ts`: off, the same shuffle for everyone, `feed-order.mode`
 *   `non-personalized`);
 * - Sound: game sound on or off, sent to every game (a running one included);
 * - Motion: "Reduce motion", the app's own animations end at once; when the device already asks for
 *   less motion the switch shows on and says so;
 * - Offline (v1.1 step 1): "Opens offline: ready" or "not yet" (the shell's service worker; the
 *   one-time note says it once, this line keeps saying it);
 * - Hidden games: the games reported on this device, each with Unhide (its report stays queued);
 * - Your data: "Clear everything on this device", asked first (a tilted paper sticker, Keep it focused);
 * then a short plain-language note on privacy.
 * v2.0 step 30 (`kq0kpj0`): a Creator group FIRST: "Open my games in Studio" (a Lite game's row on Create's root) and
 * the Studio tier line (free for everyone during the beta; `docs/engine-v2/README.md` step 21b). Kept on this device like
 * the rest. Its "Let others remix my new games" went with the old engine (the merge's step 9).
 * Each change is tracked as `settings {key, value}`, nothing else. No pink: nothing here is the one action.
 * Afterglow (2026-12-07, docs/afterglow AfterglowSettings): the round back and the head in one row, a search that filters
 * the rows by their name and line (nothing found: one muted line), and the same settings grouped into glass lists on
 * hairlines (Your games, Playing, Offline, Hidden games, Your data, Your privacy): each row an icon, its name and line,
 * and a switch, an Unhide or nothing. Settings the artboard draws that the app does not have yet are not drawn.
 * Part 5b (2026-12-09): "Save data" last in Playing: previews show their poster until tapped (`prefs.ts`: on by itself
 * with the browser's data saver or a 2G or 3G link, until the player flips it).
 * Part 6 (2026-12-10): "Keep my last 10 seconds" after it: the game's frame keeps the run's last seconds so a great run can
 * be shared. Shown off and locked, with why, where the device cannot or while Save data is on.
 * 2026-12-22: "Language" first: Auto (the device's own), English, Français. A pick is kept on this device (`sap:language`,
 * `i18n/start.ts`) and the app opens again on this screen in that language. Not tracked.
 */
export const SETTINGS_PARAM = 'settings';
/** Dev and design-lint builds only: `/?settings=1&seed=<id>` hides that game first (the lint renders the Unhide list). */
export const SETTINGS_SEED_PARAM = 'seed';
export const SETTINGS_HREF = `/?${SETTINGS_PARAM}=1`;
/** The profile's entry. */
export const SETTINGS_ENTRY = t('Settings');
export const SETTINGS_TITLE = t('Settings');
/** True of every switch: where it is kept. Never "nothing is sent": a flip is one of the app's events (`settings {key, value}`). */
export const SETTINGS_LINE = t('Kept on this device.');
export const BACK_TO_PROFILE_FROM_SETTINGS = t('Back to your profile');

/** One switch's words: its name and the line under it. */
export const SETTING_TEXT: Readonly<Record<SettingName, { group: string; name: string; line: string }>> = {
  personalized: { group: t('Playing'), name: t('Personalized feed'), line: t('Uses your mood picks and the games you’ve seen on this device. Off, you get the same shuffle as everyone.') },
  sound: { group: t('Playing'), name: t('Game sound'), line: t('In games, previews and stories. Off, everything plays silently.') },
  reduceMotion: { group: t('Playing'), name: t('Reduce motion'), line: t('Stops the app’s own animations and smooth scrolling.') },
  // Part 5b: previews wait for a tap.
  saveData: { group: t('Playing'), name: t('Save data'), line: t('Game previews show a still picture until you tap them. Starts on when your connection is slow or saving data.') },
  // Part 6: the rolling clip for "Share my run".
  keepClip: { group: t('Playing'), name: t('Keep my last 30 seconds'), line: t('After a game, tap “Share to my story” on the result screen (you need an account). Some phones keep a little less. Nothing is sent unless you share it.') },
  // v2.0 step 30: the Creator group.
  openInStudio: { group: t('Your games'), name: 'Open my games in Studio', line: 'A game made with Lite’s three questions opens in Studio from Create. Off, it opens in Lite; its ⋯ still offers Studio.' },
};
/** v2.0 step 30: the Creator group's head (Afterglow: "Your games") and its tier line (the Studio tier is free for everyone during the beta). */
export const CREATOR_GROUP = t('Your games');
/**
 * 2026-12-07: the makers (Studio, Lite) left the app with the old engine (`docs/merge-mminer.md`), so the Creator
 * group is not drawn: its rows would set things nothing reads. The settings stay kept (`prefs.ts`); the group comes
 * back, reworded, with the new engine's studio.
 */
export const CREATOR_GROUP_SHOWN = false;
/** Afterglow: the head of the feed, sound and motion switches. */
export const PLAYING_GROUP = t('Playing');
export const STUDIO_TIER_LINE = 'Studio tier: free for everyone during the beta.';
export const STUDIO_TIER_NOTE = 'Every creator gets the whole of Studio: soft shadows, more things and cards, your own drawings. Nothing to buy.';
/** 2026-12-22: the app's language (each language by its own name, so a player finds the one they read). */
export const LANGUAGE_GROUP = t('Language');
export const LANGUAGE_AUTO = t('Auto');
export const LANGUAGE_LABEL = t('Language of the app');
export const languageLine = (device: string): string => t`For the app and the game maker. Games keep their own language. Auto follows your device: ${device}.`;
/** The Motion switch's line when the device already asks for less motion. */
export const SYSTEM_MOTION_LINE = t('Your device already asks for less motion, so it stays reduced.');

export const HIDDEN_TITLE = t('Hidden games');
export const HIDDEN_LINE = t('Games you reported stay off this device. Unhide brings one back; your report still counts.');
export const HIDDEN_EMPTY = t('No hidden games. Report a game from its card and it shows up here.');
export const UNHIDE = t('Unhide');
/** Said (politely) when a game is back. */
export const unhiddenNote = (title: string): string => t`${title} is back in your games.`;

export const DATA_TITLE = t('Your data');
export const CLEAR_EVERYTHING = t('Clear everything on this device');
export const CLEAR_EVERYTHING_CONFIRM = {
  title: t('Clear everything on this device?'),
  line: t('Your history, likes, saves, challenges, moods, hidden games, settings and the events waiting here go, and you start again as a new guest. This can’t be undone.'),
  yes: t('Clear everything'),
  no: t('Keep it'),
};
export const CLEARING = t('Clearing this device');

export const PRIVACY_TITLE = t('Your privacy');
/** The about note: what is kept, what is sent, what is not done. Plain words, a teen's reading level. */
export const PRIVACY_LINES = [
  t('This device keeps a random guest id, your games and scores, likes, saves, challenges, moods, settings and the games you hid. Never your name or email.'),
  t('Your plays, likes, saves and reports reach our server under that random id; signed in, your games and challenges too. Your email is never shown.'),
  t('No ad tracking, and no scripts from other companies.'),
] as const;

/** Whether the URL asks for Settings. */
export const settingsWanted = (search: string): boolean => new URLSearchParams(search).get(SETTINGS_PARAM) === '1';

/** Afterglow: the search over the rows (its field's name, its clear button, the line when nothing matches). */
export const SETTINGS_SEARCH = t('Search settings');
export const SETTINGS_SEARCH_CLEAR = t('Clear the search');
export const settingsNoMatch = (query: string): string => t`No settings match “${query}”.`;

/** Words compared without case, accents or curly quotes: on a phone "reduire" is typed for "Réduire". */
const fold = (text: string): string => text.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'");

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
  /** The merge with mMiner: where a hidden Studio game the catalog does not carry is fetched by id (its title); the app's by default (`null`: none). */
  studio?: StudioCatalog | null;
  /** Part 6: whether this device can keep clips (`moments/keepClip.ts`); read from the page by default (tests). */
  keepCapable?: boolean;
  /** 2026-12-22: the language picked on this device, and what a pick does (kept, then the app opens again); tests. */
  language?: LanguageChoice;
  onLanguage?: (choice: LanguageChoice) => void;
}

export function Settings({ backLabel, onBack, onClear, games: given, settings: settingsProp, reports: reportsProp, events: eventsProp, systemReducedMotion, offline: offlineProp, studio, keepCapable: keepCapableProp, language: languageProp, onLanguage = chooseLanguage }: SettingsProps) {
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
  const searchId = useId();
  const [query, setQuery] = useState('');
  const searchField = useRef<HTMLInputElement>(null);
  const [games, setGames] = useState<CatalogEntry[] | null>(given ?? null);
  const [systemMotion, setSystemMotion] = useState(() => systemReducedMotion ?? systemReducesMotion());
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState<LanguageChoice>(() => languageProp ?? languageChoice());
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

  // The merge with mMiner: a hidden Studio game older than the newest the catalog carries is fetched by id for its title.
  const reported = reports.hidden();
  const listed = useStudioGames(games, reported.map(({ game }) => game), studio);
  const byId = new Map((listed ?? []).map((game) => [game.id, game]));
  // v1.1 step 3: a creator reported here is listed too ("@handle"), unhidden the same way.
  const hidden = reported.flatMap(({ game }): Array<Pick<CatalogEntry, 'id' | 'title'>> => {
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
  const motionLine = systemMotion ? SYSTEM_MOTION_LINE : SETTING_TEXT.reduceMotion.line;

  // The search: a row shows when its group's name, its own name or its line holds the words.
  const q = fold(query.trim());
  const has = (...words: string[]) => !q || words.some((word) => fold(word).includes(q));
  const show = (group: string, ...words: string[]) => has(group) || has(...words);
  const studioShown = show(CREATOR_GROUP, SETTING_TEXT.openInStudio.name, SETTING_TEXT.openInStudio.line);
  const tierShown = show(CREATOR_GROUP, STUDIO_TIER_LINE, STUDIO_TIER_NOTE);
  const personalShown = show(PLAYING_GROUP, SETTING_TEXT.personalized.name, SETTING_TEXT.personalized.line);
  const soundShown = show(PLAYING_GROUP, SETTING_TEXT.sound.name, SETTING_TEXT.sound.line);
  const motionShown = show(PLAYING_GROUP, SETTING_TEXT.reduceMotion.name, motionLine);
  const dataSaverShown = show(PLAYING_GROUP, SETTING_TEXT.saveData.name, SETTING_TEXT.saveData.line);
  // Part 6: off and locked where the device cannot keep clips, or while Save data is on.
  const keepBlocked = keepBlock(keepCapableProp ?? keepCapable(), current.saveData);
  // The adaptive stop: on, but paused for this session (the games ran slowly while keeping).
  const keepSlow = useKeepSlowed() && current.keepClip && !keepBlocked;
  const keepLine = keepBlocked ? KEEP_BLOCK_LINE[keepBlocked] : keepSlow ? KEEP_SLOW_LINE : SETTING_TEXT.keepClip.line;
  const keepShown = show(PLAYING_GROUP, SETTING_TEXT.keepClip.name, keepLine);
  const offlineShown = show(OFFLINE_TITLE, offlineStatusLine(offline), offline ? OFFLINE_READY_LINE : OFFLINE_WAITING_LINE);
  const hiddenAll = has(HIDDEN_TITLE, HIDDEN_LINE);
  const hiddenShown = hiddenAll ? hidden : hidden.filter((entry) => has(entry.title));
  const hiddenGroupShown = hiddenAll || hiddenShown.length > 0;
  const dataShown = confirming || show(DATA_TITLE, CLEAR_EVERYTHING);
  const privacyShown = has(PRIVACY_TITLE) ? PRIVACY_LINES : PRIVACY_LINES.filter((line) => has(line));
  const languageSaid = languageLine(LANGUAGE_NAMES[deviceSays()]);
  const languageShown = show(LANGUAGE_GROUP, LANGUAGE_LABEL, languageSaid, ...Object.values(LANGUAGE_NAMES));
  const creatorShown = CREATOR_GROUP_SHOWN && (studioShown || tierShown);
  const playingShown = personalShown || soundShown || motionShown || dataSaverShown || keepShown;
  const nothing = !languageShown && !creatorShown && !playingShown && !offlineShown && !hiddenGroupShown && !dataShown && privacyShown.length === 0;

  const clearSearch = () => {
    setQuery('');
    searchField.current?.focus({ preventScroll: true });
  };

  return (
    <div className="settings-home" data-testid="settings-home">
      <div className="settings__screen">
        <div className="settings__top">
          <SubBack label={backLabel} onBack={onBack} name={SETTINGS_ENTRY} />
          <h2 ref={title} className="settings__title" id={titleId} tabIndex={-1}>
            {SETTINGS_TITLE}
          </h2>
        </div>
        <section className="settings" aria-labelledby={titleId} data-testid="settings">
          <div className="settings__body">
            <p className="settings__intro">{SETTINGS_LINE}</p>

            {/* Afterglow: the search filters the rows below by their name and line. */}
            <div className="settings__search" role="search">
              <label className="visually-hidden" htmlFor={searchId}>
                {SETTINGS_SEARCH}
              </label>
              <SearchIcon className="settings__search-icon" width={18} height={18} />
              <input
                ref={searchField}
                id={searchId}
                className="settings__search-input"
                type="search"
                placeholder={SETTINGS_SEARCH}
                autoComplete="off"
                enterKeyHint="search"
                value={query}
                data-testid="settings-search"
                onChange={(event) => setQuery(event.target.value)}
              />
              {query ? (
                <button type="button" className="settings__search-clear" aria-label={SETTINGS_SEARCH_CLEAR} data-testid="settings-search-clear" onClick={clearSearch}>
                  <CloseIcon width={18} height={18} />
                </button>
              ) : null}
            </div>
            <p className="settings__none" role="status" data-testid="settings-none">
              {q && nothing ? settingsNoMatch(query.trim()) : ''}
            </p>

            {/* v2.0 step 30: the Creator group first ("Your games"): Open my games in Studio, the tier line. */}
            {creatorShown ? (
              <section className="settings__group" aria-labelledby={creatorId} data-testid="settings-creator">
                <h3 className="settings__group-title" id={creatorId}>
                  {CREATOR_GROUP}
                </h3>
                <ul className="settings__list" role="list">
                  {studioShown ? <SettingSwitch name="openInStudio" icon={PencilIcon} on={current.openInStudio} onFlip={() => flip('openInStudio')} /> : null}
                  {tierShown ? (
                    <SettingRow icon={StarIcon}>
                      <span className="settings__text">
                        <span className="settings__name" data-testid="settings-tier">
                          {STUDIO_TIER_LINE}
                        </span>
                        <span className="settings__line">{STUDIO_TIER_NOTE}</span>
                      </span>
                    </SettingRow>
                  ) : null}
                </ul>
              </section>
            ) : null}

            {languageShown ? (
              <SettingGroup title={LANGUAGE_GROUP}>
                <SettingRow icon={LanguageIcon} testId="settings-language">
                  <div className="settings__text settings__language">
                    <span className="settings__line">{languageSaid}</span>
                    <div className="settings__languages" role="group" aria-label={LANGUAGE_LABEL}>
                      {(['auto', ...LANGUAGES] as const).map((choice) => (
                        <button
                          key={choice}
                          type="button"
                          className="chip"
                          lang={choice === 'auto' ? undefined : choice}
                          aria-pressed={picked === choice}
                          data-testid={`language-${choice}`}
                          onClick={() => {
                            if (picked === choice) return;
                            setPicked(choice);
                            onLanguage(choice);
                          }}
                        >
                          {choice === 'auto' ? LANGUAGE_AUTO : LANGUAGE_NAMES[choice]}
                        </button>
                      ))}
                    </div>
                  </div>
                </SettingRow>
              </SettingGroup>
            ) : null}

            {playingShown ? (
              <SettingGroup title={PLAYING_GROUP}>
                {personalShown ? <SettingSwitch name="personalized" icon={FeedIcon} on={current.personalized} onFlip={() => flip('personalized')} /> : null}
                {soundShown ? <SettingSwitch name="sound" icon={SoundIcon} on={current.sound} onFlip={() => flip('sound')} /> : null}
                {motionShown ? <SettingSwitch name="reduceMotion" icon={MotionIcon} on={motionOn} locked={systemMotion} line={systemMotion ? SYSTEM_MOTION_LINE : undefined} onFlip={() => flip('reduceMotion')} /> : null}
                {dataSaverShown ? <SettingSwitch name="saveData" icon={DownloadIcon} on={current.saveData} onFlip={() => flip('saveData')} /> : null}
                {keepShown ? <SettingSwitch name="keepClip" icon={ClockIcon} on={current.keepClip && !keepBlocked} locked={keepBlocked !== null} line={keepBlocked || keepSlow ? keepLine : undefined} onFlip={() => flip('keepClip')} /> : null}
              </SettingGroup>
            ) : null}

            {offlineShown ? (
              <section className="settings__group" aria-labelledby={offlineId} data-testid="settings-offline">
                <h3 className="settings__group-title" id={offlineId}>
                  {OFFLINE_TITLE}
                </h3>
                <ul className="settings__list" role="list">
                  <SettingRow icon={OfflineIcon}>
                    <span className="settings__text">
                      <span className="settings__name" data-testid="offline-status" data-ready={offline ? 'true' : 'false'}>
                        {offlineStatusLine(offline)}
                      </span>
                      <span className="settings__line">{offline ? OFFLINE_READY_LINE : OFFLINE_WAITING_LINE}</span>
                    </span>
                  </SettingRow>
                </ul>
              </section>
            ) : null}

            {hiddenGroupShown ? (
              <section className="settings__group" aria-labelledby={hiddenId} data-testid="settings-hidden">
                <h3 className="settings__group-title" id={hiddenId}>
                  {HIDDEN_TITLE}
                </h3>
                <ul className="settings__list" role="list" aria-labelledby={hiddenId}>
                  {hiddenShown.length ? (
                    hiddenShown.map((entry) => (
                      <SettingRow key={entry.id} icon={HiddenIcon} game={entry.id} testId="hidden-game">
                        <span className="settings__text">
                          <span className="settings__name settings__name--title">{entry.title}</span>
                        </span>
                        <button type="button" className="settings__quiet" aria-label={`${UNHIDE} ${entry.title}`} data-testid="unhide" onClick={() => unhide(entry)}>
                          {UNHIDE}
                        </button>
                      </SettingRow>
                    ))
                  ) : (
                    <SettingRow icon={HiddenIcon}>
                      <span className="settings__text">
                        <span className="settings__line settings__line--alone" data-testid="hidden-empty">
                          {games ? HIDDEN_EMPTY : t('Finding your hidden games')}
                        </span>
                      </span>
                    </SettingRow>
                  )}
                </ul>
                <p className="settings__note">{HIDDEN_LINE}</p>
              </section>
            ) : null}

            {dataShown ? (
              <section className="settings__group" aria-labelledby={dataId}>
                <h3 className="settings__group-title" id={dataId}>
                  {DATA_TITLE}
                </h3>
                {confirming ? (
                  <div className="settings__confirm" role="group" aria-labelledby={confirmId} data-testid="settings-confirm" onKeyDown={onConfirmKey}>
                    <h4 className="settings__confirm-title" id={confirmId}>
                      {CLEAR_EVERYTHING_CONFIRM.title}
                    </h4>
                    <p className="settings__confirm-line">{CLEAR_EVERYTHING_CONFIRM.line}</p>
                    <div className="settings__confirm-actions">
                      <button ref={keep} type="button" className="btn btn--ghost" onClick={cancel} disabled={clearing}>
                        {CLEAR_EVERYTHING_CONFIRM.no}
                      </button>
                      <button type="button" className="btn btn--ghost settings__danger" data-testid="clear-everything-yes" onClick={clear} disabled={clearing}>
                        {clearing ? CLEARING : CLEAR_EVERYTHING_CONFIRM.yes}
                      </button>
                    </div>
                  </div>
                ) : (
                  <ul className="settings__list" role="list">
                    <li className="settings__item">
                      <button ref={clearButton} type="button" className="settings__row settings__action" data-testid="clear-everything" onClick={() => setConfirming(true)}>
                        <span className="settings__icon">
                          <BinIcon width={20} height={20} />
                        </span>
                        <span className="settings__name">{CLEAR_EVERYTHING}</span>
                      </button>
                    </li>
                  </ul>
                )}
              </section>
            ) : null}

            {privacyShown.length ? (
              <section className="settings__group settings__about" aria-labelledby={privacyId} data-testid="settings-privacy">
                <h3 className="settings__group-title" id={privacyId}>
                  {PRIVACY_TITLE}
                </h3>
                <ul className="settings__list" role="list">
                  {privacyShown.map((line) => (
                    <SettingRow key={line} icon={PRIVACY_ICONS[PRIVACY_LINES.indexOf(line)] ?? ShieldIcon}>
                      <p className="settings__text settings__words">{line}</p>
                    </SettingRow>
                  ))}
                </ul>
              </section>
            ) : null}
            <p className="visually-hidden" aria-live="polite" data-testid="settings-note">
              {note}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

type SettingIcon = ComponentType<Omit<SVGProps<SVGSVGElement>, 'children'>>;

/** The privacy lines' icons: what this device keeps, what reaches the server, what is never done. */
const PRIVACY_ICONS: readonly SettingIcon[] = [DataIcon, LockIcon, ShieldIcon];

function SettingGroup({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="settings__group" aria-labelledby={id}>
      <h3 className="settings__group-title" id={id}>
        {title}
      </h3>
      <ul className="settings__list" role="list">
        {children}
      </ul>
    </section>
  );
}

/** One row of a glass list: the 24px icon, then the row's words and control. */
function SettingRow({ icon: Icon, game, testId, setting, children }: { icon: SettingIcon; game?: string; testId?: string; setting?: SettingName; children: ReactNode }) {
  return (
    <li className="settings__item settings__row" data-game={game} data-testid={testId} data-setting={setting}>
      <span className="settings__icon">
        <Icon width={20} height={20} />
      </span>
      {children}
    </li>
  );
}

interface SettingSwitchProps {
  name: SettingName;
  icon: SettingIcon;
  on: boolean;
  onFlip: () => void;
  /** The device decides (the system's reduced motion): shown, not changeable. */
  locked?: boolean;
  /** The line under the name, when not the setting's own. */
  line?: string;
}

/** One setting: its icon, its name and line, and a switch (`role="switch"`, 56 by 44, the track 52 by 32). */
function SettingSwitch({ name, icon, on, onFlip, locked = false, line }: SettingSwitchProps) {
  const id = useId();
  const lineId = useId();
  const text = SETTING_TEXT[name];
  return (
    <SettingRow icon={icon} setting={name}>
      <span className="settings__text">
        <label className="settings__name" htmlFor={id}>
          {text.name}
        </label>
        <span className="settings__line" id={lineId}>
          {line ?? text.line}
        </span>
      </span>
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
    </SettingRow>
  );
}
