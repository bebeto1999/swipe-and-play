import { num, t as tr } from '@sap/shared/i18n';
import { TEASER_OUTPUT } from '@sap/shared/teasers';
import { safeLocalStorage } from '../identity/guest';
import { memo, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import type { Mode } from '@sap/shared/bridge';
import { GAME_WON_TITLE, HOUSE_HANDLE, NEW_RECORD, OVER_WORDS_EVENT, RECORD_FELL_TITLE, type RecordLadder, challengeOutcome, parseOverWords, clipSources, flag, isChallengeTarget, moodLabel, recordGoalLabel, takesRecord, type Challenge, type ChallengeOutcome, type ClipSource, type OverWords, type RewardKind } from '@sap/shared';
import { AdBreak } from '../ads/AdBreak';
import { trackAd, useAds, type Ads } from '../ads/ads';
import type { AdResult } from '../ads/provider';
import { previewUrl, type CatalogEntry, type CatalogPreview } from '../catalog/catalog';
import { mediaCrossOrigin, mediaKeyUrl } from '../media/media';
import { PreviewMedia, PreviewSoundButton, type PreviewFailure } from '../media/PreviewMedia';
import { previewSongOf, usePreviewSong } from '../media/previewSong';
import { playPreview, usePreviewSound, useVideoSound } from '../media/previewSound';
import { appEvents } from '../events/app';
import { createScoreReporter } from '../events/score';
import type { Tracker } from '../events/track';
import { GameHost, type GameHostError, type GameHostHandle, type GameHostState, type GameOverResult, type HostMode } from '../game/GameHost';
import { perf as appPerf, type ExitReason, type Perf, type PreviewKind } from '../perf/perf';
import { appHistory, type HistoryStore, type RunOutcome } from '../profile/history';
import { ActionRail, ShareNoteRegion, remixFrom } from '../social/ActionRail';
import { canRemix, playRemixSound, remixLookFilter } from '../catalog/remix';
import { GAMES_ORIGIN } from '../game/origin';
import { CHALLENGE_A_FRIEND, CHALLENGE_BACK, canChallenge, outcomeLine, sendChallenge, targetLabel } from '../social/challengeLink';
import { appChallenges, type ChallengesStore } from '../social/challenges';
import { appReactions, type ReactionsStore } from '../social/reactions';
import { browserShareEnv, type ShareEnv } from '../social/share';
import { CreatorContext, CreatorLine } from '../social/CreatorLine';
import { CardCaption } from './CardCaption';
import { MadeByEnd, MadeByTitle, useTitleCard } from './MadeBy';
import { RemixLines } from './RemixLines';
import { CrownTag, RecordResult, RecordTag } from '../records/RecordTag';
import { appRecords, type RecordSource } from '../records/source';
import { useCardRecord } from '../records/useCardRecord';
import { appSocial, type ScoreRank, type SocialSource } from '../social/creators';
import { useShareNote } from '../social/useShareNote';
import { HeartBurst, likeBuzz } from '../social/HeartBurst';
import { ReportContext } from '../moderation/useReports';
import { SignInPromptContext } from '../identity/prompt';
import { SignInPrompt } from '../identity/SignInPrompt';
import { appReducesMotion } from '../settings/motion';
import { appSettings, type SettingsStore } from '../settings/prefs';
import { SettingsContext, useSettings } from '../settings/useSettings';
import { NEW_TAG, NEW_TAG_LABEL } from './trial';
import { PICK_TAG, PICK_TAG_LABEL, type CardMark } from './picks';
import { Opening } from './Opening';
import { ChevronIcon, FlagIcon, PauseIcon, PlayIcon, TrophyIcon } from './icons';
import { PlayingContext } from './playing';
import { useTapIntent, type TapPoint } from './tapIntent';
import { appTutorial, useTutorial, type TipId, type TipPlace, type TutorialStore } from './tutorial';
import { TutorialTip } from './TutorialTip';
import { useTall } from './useTall';
import type { TakenClip } from '../game/clip';
import { noteKeepSlow, useKeepClips } from '../moments/keepClip';
import { KEEP_SLOW_EVENT } from '@sap/shared/moments';
import { MOMENT_COPY, MomentComposer } from '../moments/MomentComposer';
import { MomentsContext, useMomentOffer } from '../moments/offer';
import { keepRun, SHARE_TO_STORY, teaserClipOk, TeasersContext } from '../teasers/teaserState';

/** The rail's actions (moved to `social/ActionRail.tsx` in step 29; still exported here). */
export { SIDE_ACTIONS, type SideAction } from '../social/ActionRail';

/**
 * GameCard: one game, one screen (the feed's unit, TikTok's one-item-per-screen). The game runs
 * full-bleed behind the card's chrome through GameHost: in preview on entry, in play after one tap on
 * the screen. The chrome is a tilted paper panel and a rail of side-action stickers (step 29: Like and
 * Save toggles, Share; step 32: Report, which opens the app's report sheet; `social/ActionRail.tsx`).
 * v1.1 step 4 (`soclite`) made the panel about half its height, so the preview sells the game: the title
 * on one line (ellipsis; the whole title stays the card's accessible name), the game's first mood as a
 * lime tag stuck on the panel's top edge, and the creator line (avatar, handle, Follow) ending in the
 * length as a small outlined tag. The standalone card (the grid's and the Saved screen's player) has the
 * same rail, so every way to a game offers the same actions. While playing the chrome fades out of the
 * way and is `inert`; when the game ends the result comes back as a paper sticker.
 *
 * Card v2 (v2.0 step 24, `0o76bzy`, from the Engine UI/UX canvas's A4): the game's sticker sits at the TOP and holds only the
 * game (the title, the length tag, the mood on its edge; a remix's credit line went with the old engine); under it the lime tags (a friend's target,
 * the game's record: step 23's `RecordTag`). The creator (avatar, handle, Follow) is a paper pill at the foot left, so it is
 * plain that a player made the game. The rail at the foot right is icon-only in TikTok's order (Like, Comment, Save,
 * Challenge a friend in Share's place) with More (⋯) for Report (`ActionRail.tsx`; Remix went with the old engine). The first-games tip sits in
 * the free space between the two. The tap layer, the double tap, the tips and the swipe are unchanged.
 *
 * Afterglow (2026-12-07, `docs/afterglow/`): the paper stickers became glass. The top row holds the length and the first mood
 * as glass chips (still the card's "sticker", `card-sticker`) and the record's cyan pill; a friend's challenge is a banner
 * across the top with a green Beat chip under the Tap to play cue in the middle; the creator line and the title (Unbounded,
 * two lines at most) sit at the foot over a dark fade; the result and Paused are dark panels. `styles/feed.css`.

 *
 * Tap to play (v2.0 step 10+, the owner's note): the Play pill is gone, so the preview has its room. A
 * transparent layer over the screen (`tapIntent.ts`) takes the taps while the card shows its preview and
 * again on its end state: one tap plays (in preview) or plays again (after a run, win or loss), a double
 * tap likes (the heart burst where it landed), a swipe is the feed's as ever, so the end state has no
 * Play again and no Next. A single tap waits `DOUBLE_TAP_MS` for a second one before it acts, and the end
 * state takes taps only `REPLAY_GUARD_MS` after the run ended (the taps a player was still making in the
 * game never replay it). The keyboard and a screen reader keep real controls: the quiet Play (and Play
 * again and Next on the result), in the Tab order and announced, out of sight until the keyboard focuses
 * one (then the pill it always was). A new player's first three games carry three tips (`tutorial.ts`,
 * `TutorialTip.tsx`), only outside play.
 *
 * The preview (step 12) is the card's background before the game runs. The poster (`preview.poster`)
 * is the picture from the first paint, under everything. When the game has a clip (`preview.clip`),
 * a muted looping video plays over the poster while the card is active and the host stays HELD
 * until Play: no game loop runs for a clip game in preview, the clip is what the user judges. Without
 * a clip the live engine preview runs as before, revealed over the poster when its first frame
 * arrives (`sap:event first-frame`), so a loading or held frame never flashes its plain ink.
 * `prefers-reduced-motion` and the data-saver hint (`navigator.connection.saveData`) keep a clip
 * game still: the poster alone, no moving video (a tap on it plays as on any preview). How much of the preview was watched goes
 * to the perf ring as `preview-watch` (step 16 lifts it to events). Part 5b (2026-12-09): the data hint is the player's
 * Save data setting (`settings/prefs.ts`, which starts from the connection's word), and a Studio game with its creator's
 * preview video (`entry.previewVideo`, `entry.poster`: bucket keys) plays it the way a clip plays, in `PreviewMedia`: the
 * poster first, looping while the card is active, with sound when the Sound setting is on (2026-12-22) and its small sound toggle, the host HELD until Play; under
 * Save data or less motion the poster and a "Play preview" pill until tapped. Its failures fall back as a clip's do.
 *
 * Step 22: every catalog game has a clip recorded from real play, in two encodings. The video offers
 * them as `<source>` elements, MP4 (H.264) first and WebM (VP9) second (`@sap/shared` `clipSources`,
 * minus what `canPlayType` rules out), and shows the clip's own still (its first frame) as its poster.
 * A clip that cannot load or decode (every source failed, or a media error) falls back to the LIVE
 * engine preview, as a game without a clip has (the board's fallback for a missing or poor clip); a
 * play the browser refuses (`NotAllowedError`: an autoplay policy, a low-power mode) falls back to the
 * poster, since the device declined moving video.
 *
 * Only the active card runs a game: `active={false}` mounts no GameHost (the feed stacks cards and
 * keeps one active), unless the card is `warm` (step 11): the feed's next card mounts its host held
 * (`mode="hold"`: the frame loads and says ready, nothing runs) so that becoming active is one
 * `sap:mode preview` on the same frame, not a load. A card that leaves the screen in preview or
 * over forgets its run and comes back in preview; if it is the next card again it re-warms with a
 * fresh held frame. The loading and error covers belong to the card, not to GameHost.
 *
 * Leaving a game (step 13): the vertical swipe is the feed's in every state, so a card can be
 * swiped away mid-run. It then keeps its host mounted and PAUSED for `GRACE_MS` (the grace: the
 * card is `data-grace`, the game dimmed under "Paused, swipe back to resume", the chrome hidden);
 * a swipe back within it sends `sap:resume` and the game goes on where it was, after it the card
 * resets as a card that left in preview does. A paused game is not running: one game runs at a
 * time. The feed's `paused` prop holds the game still while the scroller is off the card mid-drag
 * (the peek). Escape leaves the game too: the host pauses, the chrome comes back with Resume.
 * A run the hidden page paused (a call, a locked screen, another app; 2026-12-28) waits, darkened, under
 * "Tap to go on": the thumb was elsewhere, so the run goes on with that tap, which lands on the card's own
 * cover and never in the game. Every other pause ends as before.
 *
 * A game that never came (2026-12-28): one attempt per frame, so a card whose game failed gets a fresh
 * frame when it arrives on screen, when the line comes back (a frame that was still loading as the line
 * went too), and on the error's Try again, where the tap that asked for the game still stands.
 *
 * The landing rule (step 14): leaving a game by any route ends in a known place. The swipe (and a
 * feed key) during play lands on the next card: that is the skip. Escape and the edge handle stop
 * the run IN PLACE (phase `paused`: the dimmed game under the Paused sticker with Resume, Play again
 * and Next): the player chose to stop, not to skip; Next or a second Escape pages on, and the card
 * forgets its run at once (no grace: the choice was explicit). After game over the result is a stop
 * of its own (since step 10+ a tap plays again there and a swipe pages on; the keyboard's quiet Next
 * pages on as Next did). The play session's signals go to the perf ring (`play-start`, `replay`,
 * `play-exit` with its reason and flags; see perf.ts): the exit is written exactly once per
 * session, when the run is final: at game over; for a swipe when the grace runs out (a swipe back
 * cancels it); for Escape or the handle when the paused run is dropped (`pendingExit` holds the
 * route until then). The clock excludes every pause: the host's state drives it.
 *
 * Events (step 16): the ring's ranking samples (`preview-watch`, `play-start`, `hold-20s`, `replay`,
 * `play-exit`) reach the event pipeline through `events/fromPerf.ts`; the card itself tracks `score`
 * (debounced, `events/score.ts`, flushed before the run's exit) and gives every exit the run's last
 * score. The preview visit opens when the card turns active and ends when it turns inactive or
 * Play starts the game; a card that leaves the DOM while on screen ends it a tick later, so React's
 * development double mount (StrictMode) does not log a zero-second watch.
 *
 * Friend challenges (step 31, `social/challengeLink.ts`): after a run of a game that keeps score (every
 * engine game; a build once it sent `sap:score`), the result sticker offers "Challenge a friend", which
 * hands a challenge link with this score on through Share's route. With a friend's `challenge` the card
 * shows its target as a lime sticker ("Beat 1,240", and under the live score during the run); each run
 * that ends says whether it beat, tied or missed it, logs the outcome, and offers "Challenge back".
 *
 * Rewarded continue (step 34, `ads/`): when the game declared it (`sap:ready.rewards: ['continue']`, the
 * engine's runner) and the app's ad provider is ready, the result sticker after a game over offers
 * "Watch an ad to continue", once per run. Only a tap on it shows the ad (over the card); watched to the
 * end, the reward reaches the game over the bridge (`sap:reward`) and the run goes on where it ended (a
 * new play session in the ring, no new play in the history). Declined (Play again, Next, a swipe away
 * with the offer up) or closed early: nothing changes. Every run that reaches game over counts toward the
 * app's interstitial policy (a continued run once).
 *
 * Handle mode, the drag games (step 13; a normal choice since 2026-12-22, the owner's report: "the game
 * will start swiping as you drag up or down"): a game played with drags in any direction (`handleMode`
 * in the catalog index, or `sap:ready { needsVerticalInput: true }`) keeps the whole play area; the feed
 * locks its scroller while such a game plays, and the Skip button is the way on: a small labelled tab on
 * the right edge, a little below the middle, where the thumb rests (the first release put it in the top
 * right corner, inside the band every game leaves to the feed; the owner, the same day: "too high to
 * reach". It now hangs over the play area, so it is small: 52 by 60 px). A tap on it does what
 * a swipe does on any other card: the feed lands on the next card, and the game that was left keeps its
 * grace (a swipe back resumes it); the exit is logged as the handle's. With no next card (a card the
 * feed gave no `onNext`) the tap stops the game in place the way Escape does (the Paused sticker). A
 * standalone card has its pause corner instead, as for any other game. The first time in a session such
 * a game starts, a one-line hint says so for `HINT_MS`. The two behaviours never mix inside one game:
 * once a game is in handle mode it stays so for its run.
 */
export type CardPhase = 'loading' | 'preview' | 'playing' | 'paused' | 'over' | 'error';

/** What the feed needs to know about a card: its phase, and whether its game runs in handle mode. */
export interface CardStatus {
  phase: CardPhase;
  handleMode: boolean;
  /** Step 34: a rewarded ad the player asked for is on the card (no interstitial is armed meanwhile). Absent: no. */
  rewarding?: true;
  /** 2026-12-28: this card's game has not come yet (no frame, one that loads, or a tapped game not drawn): the feed lets no other game start to download beside it. Absent: it came, or failed. */
  loading?: true;
}

/** A card that leaves mid-run keeps its game alive, paused, this long: a swipe back within it resumes. */
export const GRACE_MS = 5000;
/** How long the handle hint stays, the one time per session it shows. */
export const HINT_MS = 4000;
export const HINT_SESSION_KEY = 'sap:handle-hint';
export const HANDLE_HINT = tr('Your drags play this game. Tap Skip to move on.');
/** The Skip button's name for a screen reader and its one word on screen. */
export const HANDLE_LABEL = tr('Skip this game');
export const HANDLE_WORD = tr('Skip');
/**
 * v1.1 step 2: a standalone card's way out mid-run (a game opened from Discover, Saved, the profile,
 * Activity or Create's test has no feed swipe, and an iPhone no back button): a small round pause corner
 * at the card's top right, faint while the game plays (never over the engine's lives at the top left, in
 * the top band the SDK keeps for the app), that stops the run in place like the handle: the Paused
 * sticker, with the player's Back and the tab bar again. Logged as the handle's stop (`handle`).
 */
export const PAUSE_LABEL = tr('Pause the game');
export const PAUSED_CUE = tr('Paused, swipe back to resume');
/** 2026-12-28: over a run the hidden page paused, once the page is back. */
export const AWAY_CUE = tr('Tap to go on');
/** The result sticker's tag when the run beat the player's best on this game (step 30). */
export const NEW_BEST = tr('New best');

/**
 * The fix after v2.0 step 25: the result sticker's lines for what the game's own over paper said, now that a card's game draws
 * none (the old engine's `host=card` frame; the words come as `sap:event over-words`): the progress news in the paper's order (the best that stands, an unlock, the level next
 * time). A new best is the head's tag, not a line; since the fix after step 27 the deck's (or v1 template's) win is the head
 * itself (`resultTitle`), not a line.
 */
export function overResultLines(words: OverWords | null): Array<{ kind: string; text: string; loud: boolean }> {
  if (!words) return [];
  const lines: Array<{ kind: string; text: string; loud: boolean }> = [];
  for (const line of words.lines) if (line.kind !== 'new-best') lines.push(line);
  return lines;
}

/**
 * The sticker's head (the fix after v2.0 step 27, the owner's decision): "You did it!" only when the record fell (step 23's
 * box, in the win green); else the game's own win, "You finished it!", in plain ink when the game said the run was won (the
 * deck's last card won, a v1 finish or clear); else "Game over" for a lost run.
 */
export function resultTitle(recordFell: boolean, words: OverWords | null): string {
  if (recordFell) return RECORD_FELL_TITLE;
  return words?.won ? GAME_WON_TITLE : tr('Game over');
}

/** The canvas parity step (A2): the result's figure grouped as the record's words write a score ("1,340"); a fraction stays. */
export function figureOf(score: number): string {
  return Number.isInteger(score) ? num(score) : String(score);
}

/** How wide the figure is in its letters' own size (the display face: a digit 0.78, a mark between them 0.32): a long score is drawn smaller to stay inside the panel (feed.css). */
export const figureFit = (figure: string): CSSProperties => ({ '--figure-em': [...figure].reduce((sum, c) => sum + (/\d/.test(c) ? 0.78 : 0.32), 0).toFixed(2) }) as CSSProperties;

/**
 * v1.1 step 3: the result sticker's line on how many other players beat the score (the server's numbers). A sentence, so
 * its numbers stay whole with en-US grouping ("3 of 1,240"), as the scores are; the rail's short counts ("1.2K") are not for it.
 */
export function rankLine({ players, beaten }: ScoreRank): string {
  if (beaten === 0) return tr`None of ${num(players)} players beat this score.`;
  return tr`${num(beaten)} of ${num(players)} players beat this score.`;
}
/** Step 34: the result sticker's rewarded offer. */
export const WATCH_TO_CONTINUE = tr('Watch an ad to continue');
/**
 * v2.0 step 10+: the end state takes taps (one plays again, two like) only this long after the run ended,
 * so the taps a player was still making in the game when it ended never replay it by accident.
 */
export const REPLAY_GUARD_MS = 600;

/** The two page hints that keep a clip from moving. */
export interface PreviewEnv {
  reducedMotion: boolean;
  saveData: boolean;
  /**
   * `false` turns every clip off: each card previews live, as a game without a clip does (step 22).
   * The dev hook `window.__sapClips = 'off'` sets it (dev builds only): the e2e proofs of the live
   * preview path, the fallback of every clip game, use it.
   */
  clips?: boolean;
}

declare global {
  interface Window {
    /** Dev hook (step 22, dev builds only): `'off'` previews every card live, as if no game had a clip. */
    __sapClips?: string;
  }
}

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Reads the page's motion and data hints. Safe where `matchMedia` or `navigator.connection` is missing.
 * Step 32: the app's own "Reduce motion" setting (the `reduce-motion` class on the root) counts as the
 * system's does. Part 5b: the card takes its data hint from the Save data setting instead (`saveData` here is the
 * connection's word alone; the setting starts from it and keeps the player's choice once they flip it).
 */
export function detectPreviewEnv(win: Window = window): PreviewEnv {
  let reducedMotion = false;
  try {
    reducedMotion = typeof win.matchMedia === 'function' && win.matchMedia(REDUCED_MOTION_QUERY).matches;
  } catch {
    reducedMotion = false;
  }
  if (appReducesMotion(win.document)) reducedMotion = true;
  const connection = (win.navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const clipsOff = import.meta.env.DEV && win.__sapClips === 'off';
  return { reducedMotion, saveData: connection?.saveData === true, ...(clipsOff ? { clips: false } : {}) };
}

/** Every clip URL a preview names: its encodings (`clips`, step 22), else its one `clip`. */
export function clipUrlsOf(preview: CatalogPreview | undefined): string[] {
  if (preview?.clips?.length) return [...preview.clips];
  return preview?.clip ? [preview.clip] : [];
}

/** What this browser says about a clip type (`canPlayType`), or null where there is no media element to ask. */
function mediaProbe(): ((type: string) => string) | undefined {
  try {
    const probe = document.createElement('video');
    return typeof probe.canPlayType === 'function' ? (type) => probe.canPlayType(type) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The card's `<source>` list for an entry (step 22): absolute URLs, MP4 first, WebM second; a format
 * the browser says it cannot play is left out, unless that would leave nothing.
 */
export function cardClipSources(entry: Pick<CatalogEntry, 'url' | 'preview'>, canPlay: ((type: string) => string) | undefined = mediaProbe()): ClipSource[] {
  const urls = clipUrlsOf(entry.preview)
    .map((href) => previewUrl(entry, href))
    .filter((url): url is string => url !== undefined);
  return clipSources(urls, canPlay);
}

/**
 * What the card shows before the game runs: the clip when the game has one and nothing asks for
 * stillness or thrift, the live engine preview when it has none, the poster alone when a clip game
 * must keep still (reduced motion, data saver, or a clip that failed).
 */
export function previewKind(preview: CatalogPreview | undefined, env: PreviewEnv): PreviewKind {
  if (clipUrlsOf(preview).length === 0 || env.clips === false) return 'live';
  return env.reducedMotion || env.saveData ? 'poster' : 'clip';
}

/** A game that never sends `first-frame` (a third-party game may not) is revealed this long after it starts. */
export const REVEAL_FALLBACK_MS = 1000;
/** How long a game may take to answer in the feed: on 3G a big one needs far more than the host’s own 10 s, and the ring says why meanwhile. */
export const CARD_READY_TIMEOUT_MS = 60_000;
/** A house game always sends it, and a big one starts long before it can draw: the loading ring stays until then, at most this long. */
export const HOUSE_REVEAL_FALLBACK_MS = 20_000;
/** A Unity page that said ready before its files were there says so, and again once they are (`unity-games/Shell/shell.js`): `{coming}`. */
export const FILES_EVENT = 'files';

/** The tip over the first run this device can share (2026-12-27): once, remembered on the device. */
export const SHARE_TIP_KEY = 'sap:share-tip';
export const SHARE_TIP = (seconds: number): string => tr`Your last ${seconds} seconds are ready. Tap “Share to my story” to post them.`;
function shareTipSeen(): boolean {
  try {
    return safeLocalStorage()?.getItem(SHARE_TIP_KEY) === '1';
  } catch {
    return true;
  }
}

/** Whether this session has already shown the handle hint. Storage may be unavailable (then the hint shows again, no harm). */
export function handleHintSeen(storage: Storage | null = sessionStore()): boolean {
  try {
    return storage?.getItem(HINT_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function markHandleHintSeen(storage: Storage | null = sessionStore()): void {
  try {
    storage?.setItem(HINT_SESSION_KEY, '1');
  } catch {
    // Private mode or a full store: the hint may show once more.
  }
}

function sessionStore(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export interface GameCardProps {
  entry: CatalogEntry;
  /**
   * 2026-12-09, the polish plan: a chip first in the top row for a player's game, "New" while it is in its trial (point 1,
   * `trial.ts`) or "Players' pick" once players keep playing it (point 5, `picks.ts`).
   */
  mark?: CardMark;
  /** The card on screen. Only the active card mounts GameHost (eager). Default true. */
  active?: boolean;
  /**
   * The next card (step 11): while not active, mount GameHost held (loaded, ready, not running) so
   * activation is instant. Ignored while active.
   */
  warm?: boolean;
  /**
   * 2026-12-28: the card on screen still loads its game: this warm card's own game waits, so two never share a
   * slow line. Its poster and clip come as ever.
   */
  frameWaits?: boolean;
  /**
   * The feed's peek (step 13): the scroller is off the card mid-drag. A game in play holds still
   * (`sap:pause`) until it turns false again (the scroller settled back on the card: `sap:resume`).
   */
  paused?: boolean;
  /** Where load times and watch samples are recorded; the app's ring by default (tests pass their own). */
  perf?: Perf;
  /** Where the card tracks its `score` events (step 16); the app's pipeline by default (tests pass their own). */
  events?: Tracker;
  /** The motion and data hints; read from the page by default (tests pass their own). */
  previewEnv?: PreviewEnv;
  /** Passed through to GameHost (tests). */
  gamesOrigin?: string;
  /** The feed's next-card action (step 10). Without it, Next is a labelled placeholder. */
  onNext?: () => void;
  /** The card's phase and handle mode, whenever either changes (the feed's deliberate exit and its lock, step 13). */
  onStatus?: (status: CardStatus) => void;
  /**
   * A finger went down or up on this card's game frame (step 14): the player page reports its
   * touches as `sap:event finger {down}`, since a touch over a cross-origin frame is invisible to the
   * page; the feed's settle fallback waits for the lift. Called with false when the frame goes.
   */
  onFinger?: (down: boolean) => void;
  /**
   * The card stands alone (step 18: the grid's player) and this goes back to where it was opened
   * from. Escape goes back in every phase (instead of stopping in place), the result and the Paused
   * sticker offer no Next (the player's own Back control is the way out), and a run still open when
   * the card leaves the DOM closes as `back` (not `swipe`); one stopped by the handle keeps `handle`.
   */
  onBack?: () => void;
  /** Where the rail's likes and saves are kept (step 29); the app's store by default (tests pass their own). */
  reactions?: ReactionsStore;
  /** The browser's share and copy abilities for the rail's Share (step 29); the page's own by default (tests). */
  share?: ShareEnv;
  /** Where the card records its runs (step 30: the player's play history and bests); the app's store by default (tests pass their own). */
  history?: HistoryStore;
  /**
   * A friend's challenge on this game (step 31: the link the app opened on, or a row of the profile's
   * Challenges). The card shows its target ("Beat 1,240"); every run that ends says whether it beat,
   * tied or missed it, logs the outcome, and offers Challenge back. Play again keeps it. A challenge for
   * another game is ignored.
   */
  challenge?: Challenge;
  /** Where the challenges sent and played are kept (step 31); the app's store by default (tests pass their own). */
  challenges?: ChallengesStore;
  /** The player's settings (step 32: Sound off mutes the game, a running one included); the app's store by default (tests pass their own). */
  settings?: SettingsStore;
  /** Step 34: the app's ads (the rewarded offer, the interstitial policy's game count); the context's by default, `null`: none. */
  ads?: Ads | null;
  /** Step 34, the design lint's seed (dev and lint builds): the card opens on this result with the Continue offer, no frame loaded. */
  seedOver?: GameOverResult & { prevBest?: number; ladder?: RecordLadder; offerContinue?: boolean };
  /** v2.0 step 23: where the game's record is read and a beaten one claimed; the app's by default (tests pass their own, or null). */
  records?: RecordSource | null;
  /** v1.1 step 3: where "how many players beat your score" is asked; the app's by default (`null`: never; tests pass theirs). */
  social?: SocialSource | null;
  /** v2.0 step 10+: the first-games tips; the app's by default (`null`: none; tests pass theirs). */
  tutorial?: TutorialStore | null;
  className?: string;
}

export const LENGTH_LABEL: Record<CatalogEntry['length'], string> = {
  short: tr('Short game'),
  medium: tr('Medium game'),
};

/**
 * v1.1 step 4: the length as the card shows it, a small outlined tag at the end of the creator line. The
 * rest of `LENGTH_LABEL` follows it visually hidden, so the tag reads "Short game" to a screen reader.
 */
export const LENGTH_TAG: Record<CatalogEntry['length'], string> = {
  short: tr('Short'),
  medium: tr('Medium'),
};

/** v1.1 step 4: the words a screen reader hears before the card's one mood tag ("Mood: Rhythm"). */
export const MOOD_PREFIX = `${tr('Mood:')} `;

/** Afterglow (AfterglowFeed): the words under the preview's play round (drawn for the eye; the quiet Play is the control). */
export const CUE_LINE = tr('Tap to play');
/** Afterglow (AfterglowChallenge): the banner across the top of a card that carries a friend's challenge. */
export const DARE_HEAD = tr('A friend challenged you');
export const dareLine = (target: number, title: string): string => tr`${targetLabel(target)} on ${title}.`;
/** Afterglow (AfterglowChallenge): after the game's name on the result of a run against a friend's challenge. */
export const DARE_RESULT = tr('a friend’s challenge');

const midRun = (mode: Mode, state: GameHostState) => mode === 'play' && (state === 'playing' || state === 'paused');

function phaseOf(active: boolean, held: boolean, inGrace: boolean, exited: boolean, mode: Mode, state: GameHostState): CardPhase {
  if (!active && !held && !inGrace) return 'preview';
  if (state === 'error') return 'error';
  if (state === 'loading') return 'loading';
  if (inGrace) return 'paused'; // off screen, the run kept alive for the swipe back
  if (!active) return 'preview'; // warm and ready: the chrome as it will be seen, the frame waiting behind it
  if (midRun(mode, state)) return exited ? 'paused' : 'playing';
  if (mode === 'play' && state === 'over') return 'over';
  return 'preview';
}

/** The page's hints, read once and followed when the reduced-motion setting changes. */
function usePreviewEnv(given: PreviewEnv | undefined): PreviewEnv {
  const [detected, setDetected] = useState<PreviewEnv>(() => given ?? detectPreviewEnv());
  useEffect(() => {
    if (given || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(REDUCED_MOTION_QUERY);
    const update = () => setDetected(detectPreviewEnv());
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, [given]);
  return given ?? detected;
}

/**
 * Memoised: when the feed's active index changes, only the cards whose `active`, `warm` or `paused`
 * changed re-render (the feed hands every card stable callbacks), which keeps the synchronous
 * commit on `scrollend` short, so the warm card's `sap:mode` goes out sooner.
 */
export const GameCard = memo(function GameCard({ entry, mark, active = true, warm = false, frameWaits = false, paused = false, perf = appPerf, events: eventsProp, previewEnv, gamesOrigin, onNext, onStatus, onFinger, onBack, reactions: reactionsProp, share, history: historyProp, challenge: challengeProp, challenges: challengesProp, settings: settingsProp, ads: adsProp, seedOver, social: socialProp, tutorial: tutorialProp, records: recordsProp, className }: GameCardProps) {
  const events = eventsProp ?? appEvents();
  // v2.0 step 10+: the first-games tips (the card re-renders when a tip is done anywhere).
  const tutorial = tutorialProp === undefined ? appTutorial() : tutorialProp;
  useTutorial(tutorial);
  // Step 34: the app's ads (none without them: no offer, nothing counted).
  const ads = useAds(adsProp);
  const history = historyProp ?? appHistory();
  const reactions = reactionsProp ?? appReactions();
  const challenges = challengesProp ?? appChallenges();
  // Step 32: the player's Sound setting reaches the game (GameHost sends `sap:sound`).
  const appProvided = useContext(SettingsContext);
  // Part 5b: and their Save data setting reaches the preview (the poster until tapped).
  const { sound, saveData } = useSettings(settingsProp ?? appProvided ?? appSettings());
  // Step 32: the app's report sheet (Report on the rail opens it for this game), and who to tell when a run is in play.
  const openReport = useContext(ReportContext);
  const reportPlaying = useContext(PlayingContext);
  const signInOffer = useContext(SignInPromptContext);
  // Step 31: the friend's challenge, when it is this game's.
  const goal = challengeProp && challengeProp.game === entry.id ? challengeProp : undefined;
  // v1.1 step 4: the sticker shows the game's first mood only.
  const mood = entry.tags[0];
  // The card's one note (Share's "Link copied", and the challenges' since step 31).
  const [note, setNote] = useShareNote();
  // How the last run did against the challenge (the result sticker's line), and a send in flight.
  const [challengeResult, setChallengeResult] = useState<ChallengeOutcome | null>(null);
  const challenging = useRef(false);
  // The game sent a live score (`sap:score`) in a run on this card: it keeps score (step 31).
  const scoredLive = useRef(false);
  const titleId = useId();
  const soonId = useId();
  const host = useRef<GameHostHandle>(null);
  const clip = useRef<HTMLVideoElement>(null);
  // Step 34: the design lint's seed opens the card on a result, no frame loaded, until the player acts.
  const [seeded, setSeeded] = useState(seedOver !== undefined);
  const [mode, setMode] = useState<Mode>(seedOver ? 'play' : 'preview');
  const [hostState, setHostState] = useState<GameHostState>(seedOver ? 'over' : 'loading');
  const [score, setScore] = useState<number | null>(seedOver?.score ?? null);
  const [result, setResult] = useState<GameOverResult | null>(seedOver ?? null);
  // v1.1 step 3: how many other players beat this run's score (the server's word, from 20 players), for the result sticker.
  const [rank, setRank] = useState<{ score: number; rank: ScoreRank } | null>(seedOver?.ladder ? { score: seedOver.score, rank: { players: 25, beaten: 3, ladder: seedOver.ladder } } : null);
  const social = socialProp === undefined ? appSocial() : socialProp;
  // v2.0 step 23: the game's best score (the tag, the result's lines), read once the card is on screen.
  const [recordSource] = useState(() => (recordsProp === undefined ? appRecords() : recordsProp));
  const best = useCardRecord(entry.id, recordSource, active);
  const creatorActions = useContext(CreatorContext);
  // Part 6, "Share my run": the frame keeps the run's last seconds (the setting, Save data and the device, for a signed-in
  // account with a handle only: a guest's run is never shared), the clip taken at a game over, and the offer once the
  // server kept the run as worth showing (`moments/offer.ts`).
  const momentActions = useContext(MomentsContext);
  const keepAllowed = useKeepClips();
  const momentAccount = momentActions?.account() ?? null;
  // Stories (docs/stories.md, 2026-12-11; it was "Use for my teaser", on one's own games only): a run of ANY game is kept
  // for the maker's "My last run", and its result offers "Share to my story" next to the moment's offer, to every
  // signed-in account with a handle (unless the server said this account cannot post: under 13, held).
  const teaserActions = useContext(TeasersContext);
  const teaserAccount = teaserActions?.account() ?? null;
  const storyAccount = teaserAccount !== null && teaserAccount.can !== false;
  const keepClips = keepAllowed && (momentAccount !== null || storyAccount);
  const [runClip, setRunClip] = useState<TakenClip | null>(null);
  const clipAsk = useRef(0);
  const [composing, setComposing] = useState(false);
  // 2026-12-11: the result panel never runs under the end card: on a short phone it keeps to its row and scrolls.
  const [resultRef, resultTall] = useTall<HTMLDivElement>();
  // The clip that was posted as a moment: its upload may end after the next run began, whose result is not the one shared.
  const [postedClip, setPostedClip] = useState<TakenClip | null>(null);
  const postedMoment = postedClip !== null && postedClip === runClip;
  const forgetClip = () => {
    clipAsk.current += 1;
    setRunClip(null);
    setComposing(false);
    setPostedClip(null);
  };
  // A card that leaves the screen closes its composer (the clip stays until the next run).
  useEffect(() => {
    if (!active) setComposing(false);
  }, [active]);
  const momentOffer = useMomentOffer({ actions: momentActions, game: entry.id, score: result?.score ?? null, outcome: best.outcome, clip: runClip });
  const teaserOffer = storyAccount && teaserClipOk(runClip);
  const [shareTip, setShareTip] = useState(false);
  useEffect(() => {
    if (!teaserOffer) return setShareTip(false);
    if (shareTipSeen()) return;
    try {
      safeLocalStorage()?.setItem(SHARE_TIP_KEY, '1');
    } catch {
      // A full store: the tip may show once more.
    }
    setShareTip(true);
  }, [teaserOffer]);
  // The design lint's seeded result (`?continue=seed` with `?record=seed`): what the best says of the seeded score.
  useEffect(() => {
    if (!seedOver || !best.record || best.outcome) return;
    // A seeded best can fall (`&record=beaten`: the claim is kept).
    best.onOver(seedOver.score, seedOver.seconds);
    // Once the record is read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [best.record]);
  useEffect(() => {
    if (!social || !result || seedOver) return;
    let live = true;
    const score = result.score;
    social
      .scoreRank(entry.id, score)
      .then((answer) => {
        if (live && answer) setRank({ score, rank: answer });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // Once per result (a new run's result asks again).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, social, entry.id]);
  // Step 34: what the game can grant for a rewarded ad (its `sap:ready`), whether this run's offer was
  // taken, the rewarded break on screen, and whether the run took its continue (counted once).
  const [rewards, setRewards] = useState<RewardKind[]>(seedOver?.offerContinue ? ['continue'] : []);
  const [continueTried, setContinueTried] = useState(false);
  const [rewarding, setRewarding] = useState(false);
  const continued = useRef(false);
  // The run that just ended beat the player's best on this game (step 30): the best it beat, for the result sticker.
  const [beaten, setBeaten] = useState<number | null>(seedOver?.prevBest ?? null);
  // The fix after v2.0 step 25: the game's over paper's words (its win, step 21's progress news), which the card's frame no longer
  // draws (the old engine's `host=card` frame): this sticker carries them.
  const [overWords, setOverWords] = useState<OverWords | null>(null);
  const [error, setError] = useState<GameHostError | null>(null);
  // The game frame has drawn (first-frame, or the fallback): it may show over the poster.
  const [revealed, setRevealed] = useState(false);
  // Its files are still coming although it said ready (a Unity page after 5 s) or is shown by the fallback (2026-12-28).
  const [late, setLate] = useState(false);
  // A clip that failed: `load` (no source could load or decode: the live preview stands in) or
  // `refused` (the browser declined to play it: the poster stands in).
  const [clipFailed, setClipFailed] = useState<'load' | 'refused' | null>(null);
  const [posterFailed, setPosterFailed] = useState(false);
  const [stillFailed, setStillFailed] = useState(false);
  // Bumped when the card leaves the screen (after the grace, if it had one): the host that ran
  // there is replaced by a fresh one (held, if the card is the next one again), never kept mid-run.
  const [generation, setGeneration] = useState(0);
  // Handle mode: known from the index before the game loads, or from its `sap:ready`.
  const [handleMode, setHandleMode] = useState(entry.handleMode === true);
  // The user left the game by the handle or Escape: paused, the chrome back with Resume.
  const [exited, setExited] = useState(false);
  // The card left the screen mid-run: the host stays, paused, until the grace timer or a return.
  const [inGrace, setInGrace] = useState(false);
  // The page was hidden during the run (2026-12-28): the game waits for a tap.
  const [away, setAway] = useState(false);
  const [hint, setHint] = useState(false);
  // The `active` value the run state was last derived from (React's previous-props pattern).
  const [seenActive, setSeenActive] = useState(active);
  // Play again asks the host to restart in an effect, once the pause that may have preceded it is lifted.
  const [restartTick, setRestartTick] = useState(0);
  // The route by which the player stopped the run, while the run may still resume (Escape, the handle,
  // a swipe away in its grace). Written to the ring when the run is final; cleared by a resume.
  const pendingExit = useRef<ExitReason | null>(null);
  // The Skip tab moved the feed on from a running game: like a swipe, the route is forgiven if the player comes back within the grace.
  const tabMove = useRef(false);
  // The latest props and run state, for the cleanups that outlive a render.
  const latest = useRef({ perf, events, history, entry, onNext, onFinger, onBack, mode, hostState, revealed, ads, tutorial });
  latest.current = { perf, events, history, entry, onNext, onFinger, onBack, mode, hostState, revealed, ads, tutorial };
  // Standalone (the grid's player, step 18): Back instead of Next, and an open run closes as `back`.
  const standalone = onBack !== undefined;
  // The run's last reported score (step 16: every exit carries it), and its debounced `score` events.
  const runScore = useRef<number | undefined>(undefined);
  // Global best scores: the seconds the last finished run played as the app measured them (its play-exit), for the claim.
  const runSeconds = useRef<number | null>(null);
  const [scores] = useState(() =>
    createScoreReporter((value) => {
      const { events: tracker, entry: game } = latest.current;
      tracker.track('score', { score: value }, { game: game.id, template: game.template });
    }),
  );
  // The preview visit is open (the card is on screen in preview); a pending end for a card that left the DOM.
  const visitOpen = useRef(false);
  const visitEnd = useRef<ReturnType<typeof setTimeout> | null>(null);

  const detectedEnv = usePreviewEnv(previewEnv);
  // Part 5b: the data hint is the Save data setting (a test's own env stands as given).
  const env = useMemo<PreviewEnv>(() => previewEnv ?? (detectedEnv.saveData === saveData ? detectedEnv : { ...detectedEnv, saveData }), [previewEnv, detectedEnv, saveData]);
  // Part 5b: a Studio game's creator preview (its video and poster on the media origin); the clips' dev hook turns it off too.
  const creatorVideo = entry.previewVideo && env.clips !== false ? mediaKeyUrl(entry.previewVideo) : undefined;
  const creatorPoster = entry.poster ? mediaKeyUrl(entry.poster) : undefined;
  // The player tapped the creator preview's "Play preview" (Save data, less motion); forgotten when the card leaves.
  const [previewAsked, setPreviewAsked] = useState(false);
  const previewStill = env.reducedMotion || env.saveData;
  const wanted: PreviewKind = creatorVideo ? (previewStill && !previewAsked ? 'poster' : 'clip') : previewKind(entry.preview, env);
  const kind: PreviewKind = wanted === 'clip' && clipFailed ? (clipFailed === 'refused' ? 'poster' : 'live') : wanted;
  const kindRef = useRef(kind);
  kindRef.current = kind;
  const posterUrl = posterFailed ? undefined : (previewUrl(entry, entry.preview?.poster) ?? creatorPoster);
  const sources = useMemo(() => (creatorVideo ? [] : cardClipSources(entry)), [entry, creatorVideo]);
  const stillUrl = previewUrl(entry, entry.preview?.still) ?? posterUrl;
  // The card's own picture is the game itself (its clip's still); the drawn poster stands in where there is none or it does not come
  // (2026-12-29: a phone in Low Power Mode refuses the clip, and every card showed the same drawing).
  const pictureUrl = stillFailed ? posterUrl : stillUrl;

  /** The card as it was before any run: preview, the Play pill, a fresh host. */
  const reset = () => {
    setSeeded(false);
    setMode('preview');
    setHostState('loading');
    setScore(null);
    setResult(null);
    setBeaten(null);
    setOverWords(null);
    setChallengeResult(null);
    best.reset();
    forgetClip();
    setError(null);
    setRevealed(false);
    setLate(false);
    setExited(false);
    setInGrace(false);
    setHint(false);
    setContinueTried(false);
    setRewarding(false);
    continued.current = false;
    // A run without its exit (left while it loaded, or failed) was no play.
    perf.playDropped(entry.id);
    setGeneration((g) => g + 1);
  };
  /**
   * A fresh frame for a game that never came, and another try for the clip and poster that failed with it.
   * `keepTap`: a player who tapped Play and still waits for the game keeps the tap (the ring turns on, the run
   * starts when the game is there); else the card is back on its preview.
   */
  const loadAgain = (keepTap: boolean) => {
    if (keepTap && mode === 'play' && !revealed) {
      setHostState('loading');
      setError(null);
      setGeneration((g) => g + 1);
    } else reset();
    setClipFailed((failed) => (failed === 'load' ? null : failed));
    setPosterFailed(false);
  };
  /**
   * The run is final: its exit goes to the ring once (`playExited` ignores a closed session), with the
   * run's last score; a debounced score still pending is tracked first. Step 30: the exit the ring
   * returns (time played without pauses, the last score, the hold) goes into the player's history,
   * once, since a closed session returns none; a run that beat an earlier best is tracked as `best`.
   * Returns what the run did to the history (null when the session was already closed).
   * A game the player left before its first picture (2026-12-28) was no play: no exit, so a slow line is never a "no".
   */
  const finish = (reason: ExitReason, options: { score?: number; replayed?: boolean } = {}): RunOutcome | null => {
    pendingExit.current = null;
    tabMove.current = false;
    scores.flush();
    const score = options.score ?? runScore.current;
    const { perf: ring, history: played, events: tracker, entry: game, revealed: seen } = latest.current;
    if (reason !== 'over' && !seen) {
      ring.playDropped(game.id);
      return null;
    }
    const exit = ring.playExited(game.id, reason, score === undefined ? options : { ...options, score });
    // A run continued after a rewarded break is one run: its parts' seconds add up.
    runSeconds.current = exit ? exit.secondsPlayed + (continued.current ? (runSeconds.current ?? 0) : 0) : null;
    if (!exit) return null;
    const outcome = played.ended(game.id, { seconds: exit.secondsPlayed, score: exit.score, held: exit.heldPast20s, scored: scoredLive.current });
    const best = outcome?.record.best;
    if (outcome?.newBest && best && outcome.prev !== undefined) tracker.track('best', { score: best.score, prev: outcome.prev }, { game: game.id, template: game.template });
    return outcome;
  };
  /** The grace ran out: the exit it held is written and the card forgets its run. */
  const expire = () => {
    if (pendingExit.current) finish(pendingExit.current);
    reset();
  };

  // Leaving the screen, decided in the same render that sees `active` turn (an effect would be a
  // render too late: the host would unmount for a frame and come back fresh). A card in preview
  // or over forgets its run at once (GameHost unmounts, or remounts held) and starts over in
  // preview when it is back, with the Play pill and no stale result. A card mid-run keeps its host
  // paused for the grace, so a swipe back resumes; the reset follows when the grace runs out. A
  // card that has never been active has nothing to forget.
  if (active !== seenActive) {
    setSeenActive(active);
    if (!active) setPreviewAsked(false);
    if (active) {
      setInGrace(false);
      // It failed before it was on screen (a warm card on a line that broke): one more try.
      if (hostState === 'error') loadAgain(false);
    } else if (midRun(mode, hostState)) setInGrace(true);
    else reset();
  }

  const held = !active && warm && !frameWaits && !inGrace;
  const phase = phaseOf(active, held, inGrace, exited, mode, hostState);
  const playing = phase === 'playing';
  // Part 4b: the "Made by" title card, once a visit of the card, as its first run starts playing.
  const titleCard = useTitleCard(active, playing);
  // Started, and the game has not drawn yet: the loading ring over the preview, which plays on (the owner, 2026-12-27).
  const opening = active && !seeded && mode === 'play' && !revealed && (phase === 'loading' || phase === 'playing');
  // The chrome is out of the way while the game opens and plays, and while the card waits off screen in its grace.
  const hidden = playing || inGrace || opening;
  // 2026-12-25: with Save data on, the next card's game waits until its card is on screen (a Unity build is 5 MB).
  // 2026-12-28: and, whatever the line, until the game on screen has come.
  const hostMounted = (active || (warm && !frameWaits && !env.saveData) || inGrace) && !seeded;
  // A frame that goes (the card is no longer the next one) takes its word with it: the frame that follows has said nothing yet.
  const [seenHost, setSeenHost] = useState(hostMounted);
  if (active === seenActive && hostMounted !== seenHost) {
    setSeenHost(hostMounted);
    if (!hostMounted) {
      setHostState('loading');
      setError(null);
      setRevealed(false);
      setLate(false);
    }
  }
  // A clip (or a still) game keeps its host held until Play: the clip is the preview, the game loop is not running.
  // A card in its grace keeps the mode it ran in (`play`), paused, so the swipe back resumes instead of restarting.
  const hostMode: HostMode = !active ? (inGrace ? mode : 'hold') : kind === 'live' || mode === 'play' ? mode : 'hold';
  const hostPaused = paused || exited || inGrace || away;
  // The clip plays while the card is active and the game has not taken over (its first play frame hides it).
  const clipOn = kind === 'clip' && active && phase !== 'error' && !(mode === 'play' && revealed);
  const clipMounted = kind === 'clip' && (active || warm) && sources.length > 0;
  // Part 5b: the creator preview's box, from the first paint of an active or warm card until the game has drawn over it (a
  // failed one is gone: the live preview or the poster stands in, as for a clip).
  const creatorShown = creatorVideo !== undefined && clipFailed === null && kind !== 'live' && (active || warm) && phase !== 'error' && !(mode === 'play' && revealed);
  // 2026-12-22: a preview without its own sound (a house clip, the game's own silent preview) plays over a song: while the
  // card is the one on screen with nothing over it, until Play. Not where previews wait for a tap (Save data, less motion).
  const songPreview = active && (phase === 'preview' || (phase === 'loading' && kind === 'clip')) && mode === 'preview' && !previewStill && !creatorShown && (kind === 'clip' || kind === 'live');
  // 2026-12-25: a clip recorded with the game's own sound (`clipSound`) plays it, and no song.
  const previewSound = usePreviewSound();
  const ownSound = kind === 'clip' && entry.clipSound === true;
  const clipMay = ownSound && songPreview && !paused;
  usePreviewSong(songPreview && !ownSound ? previewSongOf(entry) : null, songPreview && !paused, previewSound);
  useVideoSound(clip, previewSound, clipMay, clipMounted);
  const onCreatorFail = useCallback((reason: PreviewFailure) => setClipFailed((failed) => failed ?? reason), []);

  /** The clip's length for the watch ratio: the file's own when known, else what the catalog says. */
  const clipSeconds = () => {
    const duration = clip.current?.duration;
    return typeof duration === 'number' && Number.isFinite(duration) && duration > 0 ? duration : entry.preview?.seconds;
  };

  // The grace runs out: the exit is written and the card forgets its run. A return within it
  // (`inGrace` back to false) cancels. The feed moved on from the run: a swipe, unless the player
  // had already stopped it in place (then that route stands).
  useEffect(() => {
    if (!inGrace) return;
    pendingExit.current ??= 'swipe';
    const timer = setTimeout(expire, GRACE_MS);
    return () => clearTimeout(timer);
    // `expire` only calls stable setters and reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inGrace]);

  // Back on screen within the grace: the swipe (or the Skip tab's move) is forgiven, the same run goes on (the host resumes).
  useEffect(() => {
    if (!active) return;
    if (pendingExit.current === 'swipe' || tabMove.current) pendingExit.current = null;
    tabMove.current = false;
  }, [active]);

  // The card leaves the DOM (the feed's window moved on, or the feed itself went): a run that is
  // still open closes now, with the route that stopped it, or as a swipe when it was still running
  // (`back` for a standalone card: the grid's player closed over it).
  useEffect(
    () => () => {
      const { mode: lastMode, hostState: lastState, onBack: back } = latest.current;
      const reason = pendingExit.current ?? (midRun(lastMode, lastState) ? (back ? 'back' : 'swipe') : null);
      if (reason) finish(reason);
      else latest.current.perf.playDropped(latest.current.entry.id);
      // v2.0 step 10+: an end state's tip that was up when the card went (an opened game closed) was seen.
      passOverTip();
    },
    // Once per card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Play again: the host restarts once the render that lifted any pause has been committed, so the
  // restart is not paused by the Escape or handle that preceded it.
  useEffect(() => {
    if (restartTick === 0) return;
    host.current?.restart();
  }, [restartTick]);

  // A frame that goes (a fresh generation, or no host) takes its finger with it.
  useEffect(() => {
    if (!hostMounted) return;
    return () => latest.current.onFinger?.(false);
  }, [hostMounted, generation]);

  // The line is back (2026-12-28): a game that failed gets a fresh frame, and so does one that was still loading when the line
  // went (a download that never lost its line is left alone).
  const onLineBack = useRef<(lost: boolean) => void>(() => undefined);
  onLineBack.current = (lost) => {
    if (hostState === 'error') loadAgain(false);
    else if (lost && (hostState === 'loading' || opening)) loadAgain(true);
  };
  useEffect(() => {
    if (!hostMounted) return;
    let lost = navigator.onLine === false;
    const onOffline = () => void (lost = true);
    const onOnline = () => {
      onLineBack.current(lost);
      lost = false;
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [hostMounted, generation]);

  // The held frame's load time (mount to ready), the cost the warm card hides.
  useEffect(() => {
    if (held) perf.warmMounted(entry.id);
  }, [held, generation, entry.id, perf]);

  // The preview's watch time: from the card becoming active until it turns inactive (here) or Play
  // (below). The visit opens and ends on the change of `active`, not in a cleanup, so React's
  // development re-run of the effects keeps it open.
  useEffect(() => {
    if (active) {
      if (visitOpen.current) return;
      visitOpen.current = true;
      perf.previewShown(entry.id, kindRef.current);
      return;
    }
    if (!visitOpen.current) return;
    visitOpen.current = false;
    perf.previewEnded(entry.id, 'left', clipSeconds());
    // One visit per activation; the kind is read when the visit opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, entry.id, perf]);

  // The card leaves the DOM while its visit is open: the visit ends a tick later, unless the card is
  // mounted again at once (React's development double mount), which cancels it.
  useEffect(() => {
    if (visitEnd.current !== null) clearTimeout(visitEnd.current);
    visitEnd.current = null;
    return () => {
      visitEnd.current = setTimeout(() => {
        visitEnd.current = null;
        if (!visitOpen.current) return;
        visitOpen.current = false;
        latest.current.perf.previewEnded(latest.current.entry.id, 'left', latest.current.entry.preview?.seconds);
      }, 0);
    };
  }, []);

  // The clip runs only on the active card, and stops the moment the card leaves or the game draws.
  useEffect(() => {
    const el = clip.current;
    if (!el) return;
    if (clipOn) {
      const attempt = ownSound ? playPreview(el, previewSound, clipMay) : el.play();
      if (attempt && typeof attempt.catch === 'function') {
        attempt.catch((reason: unknown) => {
          // A pause that interrupted the play is not a failure. A refusal (`NotAllowedError`: an autoplay
          // policy, a low-power mode) keeps the card still; anything else (no playable source) is a clip
          // that cannot load. The first failure stands.
          const name = (reason as { name?: unknown } | null)?.name;
          if (name === 'AbortError') return;
          setClipFailed((failed) => failed ?? (name === 'NotAllowedError' ? 'refused' : 'load'));
        });
      }
      return;
    }
    el.pause();
    if (!active) {
      try {
        el.currentTime = 0;
      } catch {
        // Nothing loaded yet: nothing to rewind.
      }
    }
    // The sound's own changes reach a running clip through `useVideoSound`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clipOn, active, clipMounted]);

  // A game that starts but never says first-frame still gets shown.
  useEffect(() => {
    if (revealed || !active || (hostState !== 'playing' && hostState !== 'paused' && hostState !== 'over')) return;
    const house = entry.creatorHandle === HOUSE_HANDLE;
    const timer = setTimeout(
      () => {
        setRevealed(true);
        if (house) setLate(true);
      },
      house ? HOUSE_REVEAL_FALLBACK_MS : REVEAL_FALLBACK_MS,
    );
    return () => clearTimeout(timer);
  }, [revealed, active, hostState, entry.creatorHandle]);

  // The play clock starts with the game's first picture (2026-12-28): the ring's wait is not play.
  useEffect(() => {
    if (mode === 'play' && revealed && hostState === 'playing') perf.playResumed(entry.id);
  }, [mode, revealed, hostState, entry.id, perf]);

  // The feed follows the card's phase and handle mode (the deliberate exit, the lock), and whether its game has come.
  // (Off screen, a card left before its game was drawn, and a warm one that failed, which gets its fresh frame on arrival, still wait for theirs.)
  // A big game on a slow line keeps the line to itself until its files are there: the next one beside it (its own copy of the same
  // Unity code) made the player wait twice as long.
  const coming = !seeded && (!hostMounted || hostState === 'loading' || opening || (late && hostState !== 'error') || (inGrace && !revealed) || (!active && hostState === 'error'));
  useEffect(() => {
    // While it opens (or waits for the tap after a call) the game has no drags to keep: the feed is free, a swipe moves on.
    const keeps = handleMode && !opening && !away;
    onStatus?.({ phase, handleMode: keeps, ...(rewarding ? { rewarding } : {}), ...(coming ? { loading: true } : {}) });
  }, [phase, handleMode, opening, away, rewarding, coming, onStatus]);

  // Step 32: the app learns that this card's run is in play (v1.1: the feed's overlay icons fade in the same paint), and that it stopped.
  const inPlay = active && playing;
  useLayoutEffect(() => {
    if (!reportPlaying || !inPlay) return;
    reportPlaying(entry.id, true);
    return () => reportPlaying(entry.id, false);
  }, [reportPlaying, inPlay, entry.id]);

  // The page goes away during a run (a call, a locked screen, another app; 2026-12-28): the host pauses the game as it always
  // did, and the card now keeps it paused until the player's tap. At once (`flushSync`): a phone may freeze the page right after
  // this event, and the host resumes on its own if it wakes first. Any end of the run, or a stop, ends the wait.
  const inRun = active && playing && !opening;
  useEffect(() => {
    if (!inRun) return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushSync(() => setAway(true));
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      setAway(false);
    };
  }, [inRun]);

  /** Stops the game without leaving the card: the host pauses, the Paused sticker offers Resume, Play again and Next. */
  const leave = useCallback((reason: Extract<ExitReason, 'escape' | 'handle'>) => {
    pendingExit.current = reason;
    setExited(true);
  }, []);
  /** Pages on from the Paused sticker (Next, or a second Escape): the run is dropped for good, the next card is the place. */
  const skip = () => {
    const { onNext: next } = latest.current;
    if (!next) return;
    finish('next');
    reset();
    next();
  };
  const skipRef = useRef(skip);
  skipRef.current = skip;
  /**
   * The Skip button of a drag game (2026-12-22): what a swipe does on any other card. The feed moves on to the
   * next card, this card goes inactive mid-run and keeps its grace, so a swipe back resumes the same run; the
   * exit, written when the grace runs out, is the handle's. With no next card the game stops in place instead.
   */
  const moveOn = () => {
    const next = latest.current.onNext;
    if (!next) {
      leave('handle');
      return;
    }
    tabMove.current = true;
    pendingExit.current = 'handle';
    next();
  };
  // Stopped in place: the Paused sticker is up (not the grace, where the chrome is hidden).
  const stopped = active && phase === 'paused' && !inGrace;

  // Escape stops the game in both modes (the game frame never has focus: it is out of the Tab order);
  // a second Escape, on the Paused sticker, pages on. A standalone card goes back instead, in every phase.
  useEffect(() => {
    if (!active) return;
    if (standalone) {
      const onBackKey = (event: KeyboardEvent) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        latest.current.onBack?.();
      };
      window.addEventListener('keydown', onBackKey);
      return () => window.removeEventListener('keydown', onBackKey);
    }
    if (!playing && !stopped) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (playing) leave('escape');
      else skipRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, playing, stopped, leave, standalone]);

  // The handle hint, the first time in a session a handle-mode game starts playing.
  useEffect(() => {
    if (!active || !handleMode || !playing || opening || handleHintSeen()) return;
    markHandleHintSeen();
    setHint(true);
    const timer = setTimeout(() => setHint(false), HINT_MS);
    return () => {
      clearTimeout(timer);
      setHint(false);
    };
  }, [active, handleMode, playing, opening]);

  // The Skip button shows while a drag game plays in the feed; a standalone card has its pause corner, whatever the game.
  const tabShown = handleMode && playing && active && !standalone;

  // Play and Play again: the first tap switches the preview to a real run (`sap:mode play` goes out
  // through GameHost); later taps restart the run (`sap:restart`). A tap while the game still loads
  // is kept as a wish: GameHost sends `play` on ready.
  // Play again closes the run it replaces (one paused in place keeps its route; one that ended closed at
  // game over) and opens a new session with the `replay` signal.
  const play = () => {
    // The design lint's seeded result is a picture: acting on it starts the card over, as a fresh one.
    if (seeded) {
      passOverTip();
      reset();
      return;
    }
    // Straight from the tap: an iPhone lets the game start its sound only then (2026-12-29).
    if (sound) host.current?.wake();
    const replay = mode === 'play';
    // v2.0 step 10+: a game started from its preview is one more of the player's first games (the play tip
    // is done); a replay is the end state's tip seen and acted on.
    if (replay) passOverTip();
    else tutorial?.played();
    if (pendingExit.current) finish(pendingExit.current, { replayed: true });
    setResult(null);
    setBeaten(null);
    setOverWords(null);
    setChallengeResult(null);
    best.reset();
    forgetClip();
    setScore(0);
    setExited(false);
    setContinueTried(false);
    continued.current = false;
    runScore.current = undefined;
    scores.reset();
    perf.playTapped(entry.id);
    if (mode === 'preview') {
      visitOpen.current = false;
      perf.previewEnded(entry.id, 'play', clipSeconds());
    }
    if (replay) perf.replay(entry.id);
    perf.playStarted(entry.id);
    perf.playPaused(entry.id); // until the game shows (the effect above)
    // Step 30: one more play in the player's history (the time and the score follow at the exit).
    history.started(entry.id);
    if (replay && active) setRestartTick((t) => t + 1);
    else setMode('play');
    // Remix, rethought: the remix's own sound for the start of a run (straight from the tap: a phone lets it play).
    if (sound) playRemixSound(entry, 'start', gamesOrigin ?? GAMES_ORIGIN);
  };
  /** Resume after the handle or Escape: the same run goes on (`sap:resume`), nothing is written. */
  const resume = () => {
    pendingExit.current = null;
    setExited(false);
  };

  // v1.1 step 4: the preview itself is a way to play; v2.0 step 10+: the only one on screen (no Play pill),
  // and the end state's way to play again. The layer is up while the card on screen shows its preview and
  // no run has started (loading counts: a tap then is a wish GameHost keeps until ready), and on the result
  // after a run (win or loss); never in play, a grace, a stop, the rewarded break or an error, where a tap
  // is the game's or the stickers'. Step 6's double tap to like rides the same recogniser (`tapIntent.ts`).
  const onPreview = !seeded && mode === 'preview' && (phase === 'preview' || phase === 'loading');
  const onEnd = phase === 'over' && result !== null;
  const tapUp = active && !hidden && !rewarding && (onPreview || onEnd);
  // The end state takes taps once `REPLAY_GUARD_MS` passed (the layer is up at once: a late tap meant for the
  // game lands on it and is dropped, never on the ended game).
  const [overArmed, setOverArmed] = useState(false);
  const endShown = active && onEnd;
  useEffect(() => {
    if (!endShown) {
      setOverArmed(false);
      return;
    }
    const timer = setTimeout(() => setOverArmed(true), REPLAY_GUARD_MS);
    return () => clearTimeout(timer);
  }, [endShown]);
  const tapLive = tapUp && (onPreview || overArmed);
  // v1.1 step 6 (`soctap`): a double tap likes the game (never unlikes it, as on TikTok), with the heart
  // burst where the second tap landed and a short buzz; it does not start play. A single tap waits
  // `DOUBLE_TAP_MS` for a second one, then plays (v2.0 step 10+: the same on the end state, where it plays
  // again). In play the layer is gone: a double tap there is the game's.
  const tapLayer = useRef<HTMLDivElement>(null);
  const [hearts, setHearts] = useState<Array<{ key: number; x: number; y: number }>>([]);
  const heartKey = useRef(0);
  const likeFromTap = (at: TapPoint) => {
    const change = reactions.set('like', entry.id, true);
    if (change) events.track('like', { undo: flag(false) }, { game: entry.id, template: entry.template });
    // v2.0 step 10+: the double tap is known: its tip never shows.
    tutorial?.done('like');
    likeBuzz(env.reducedMotion);
    if (env.reducedMotion) return;
    const box = tapLayer.current?.getBoundingClientRect();
    const key = (heartKey.current += 1);
    setHearts((now) => [...now.slice(-2), { key, x: at.x - (box?.left ?? 0), y: at.y - (box?.top ?? 0) }]);
  };
  const onScreenTap = useTapIntent(tapLive, { onSingle: () => play(), onDouble: likeFromTap });

  // v2.0 step 10+: the first-games tip due on this card (`tutorial.ts`): the preview's after the card has
  // been on screen `delayMs`, the end state's once it takes taps. Never in play, so never on play time.
  const tipPlace: TipPlace | null = !tutorial || !tapUp ? null : onPreview ? 'preview' : overArmed ? 'over' : null;
  const dueTip = tipPlace ? tutorial!.due(tipPlace) : null;
  const previewTipWanted = dueTip !== null && tipPlace === 'preview';
  const [tipWaited, setTipWaited] = useState(false);
  useEffect(() => {
    if (!previewTipWanted) {
      setTipWaited(false);
      return;
    }
    const timer = setTimeout(() => setTipWaited(true), tutorial?.delayMs ?? 0);
    return () => clearTimeout(timer);
  }, [previewTipWanted, tutorial]);
  const tip: TipId | null = dueTip && (tipPlace === 'over' || tipWaited) ? dueTip : null;
  // An end state's tip that was shown is done once the player moves on from it (plays again or leaves).
  const overTip = useRef<TipId | null>(null);
  useEffect(() => {
    if (tip === 'again' || tip === 'like') overTip.current = tip;
  }, [tip]);
  function passOverTip() {
    const shown = overTip.current;
    overTip.current = null;
    if (shown) latest.current.tutorial?.done(shown);
  }
  useEffect(() => {
    if (!active) passOverTip();
    // passOverTip reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  /**
   * Challenge a friend (or back, step 31): a new challenge to beat this run's score, handed on through
   * Share's route straight from the tap; tracked as `challenge {act: 'sent'}` like a share, kept in the
   * device's sent challenges unless the sheet was dismissed, and the card's note says what happened.
   */
  // v2.0 step 23: the record's tag: the holder's creator page, a challenge against the record (armed, then the run starts),
  // and for the player's own record a friend challenged to beat it (Share's route, as Challenge a friend).
  const openHolder = creatorActions ? (handle: string) => creatorActions.open(handle) : undefined;
  const armRecord = () => {
    best.arm();
    play();
  };
  const challengeRecord = () => {
    const target = best.record?.score;
    if (target == null || challenging.current || !isChallengeTarget(Math.round(target))) return;
    challenging.current = true;
    setNote(null);
    void sendChallenge(entry, Math.round(target), { env: share ?? browserShareEnv(), events, challenges, onNote: setNote }).finally(() => {
      challenging.current = false;
    });
  };
  const recordFell = best.outcome?.kind === 'fell' && best.outcome.claim !== 'refused';
  // The fix after v2.0 step 25: the game's paper's words on the sticker. Its "New best!" is the head's tag (said once, never
  // under New record); the deck's win reads as a line ("You did it!" stays the record's: step 23's box).
  const progressBest = !recordFell && overWords?.lines.some((l) => l.kind === 'new-best') === true;
  const newsLines = overResultLines(overWords);
  const challengeFriend = () => {
    if (!result || challenging.current || !isChallengeTarget(result.score)) return;
    challenging.current = true;
    setNote(null);
    void sendChallenge(entry, result.score, { env: share ?? browserShareEnv(), events, challenges, onNote: setNote }).finally(() => {
      challenging.current = false;
    });
  };
  /**
   * v2.0 step 24, moved into the Share sheet on 2026-12-09: the rail's Challenge a friend. The score to beat is this run's on
   * the result, else the player's best on this game (none yet: the sheet offers the link alone); the sheet's row sends it as a
   * challenge link (Share's route), straight from its tap.
   */
  const challengeTarget = (): number | undefined => {
    const scored = scoredLive.current || history.get(entry.id)?.scored === true;
    const runScore = phase === 'over' && result ? result.score : undefined;
    const bestScore = history.get(entry.id)?.best?.score;
    return canChallenge(entry, runScore, scored) ? runScore : canChallenge(entry, bestScore, scored) ? bestScore : undefined;
  };
  const challengeFromRail = (target: number) => {
    if (challenging.current) return;
    challenging.current = true;
    setNote(null);
    void sendChallenge(entry, target, { env: share ?? browserShareEnv(), events, challenges, onNote: setNote }).finally(() => {
      challenging.current = false;
    });
  };
  // Step 31: this run can be a challenge (a whole score, and a game that keeps score).
  const offerChallenge =phase === 'over' && result !== null && canChallenge(entry, result.score, scoredLive.current || history.get(entry.id)?.scored === true);

  // Step 34: the rewarded offer, once per run: the game declared `continue`, this game over can take it
  // (a finished run cannot), and the app's provider can show an ad now.
  const offerContinue = phase === 'over' && result !== null && mode === 'play' && !continueTried && !rewarding && ads !== null && rewards.includes('continue') && (result.rewards ?? rewards).includes('continue') && ads.provider.ready();
  // The offer was up: when it goes without being taken (Play again, Next, a swipe away, the card leaving), that is `declined`, once.
  const offered = useRef(false);
  const declineLater = useRef<ReturnType<typeof setTimeout> | null>(null);
  const decline = () => {
    if (!offered.current) return;
    offered.current = false;
    const { ads: current, events: tracker, entry: game } = latest.current;
    if (current) trackAd(tracker, current.provider, 'rewarded', 'declined', game);
  };
  useEffect(() => {
    if (offerContinue) offered.current = true;
    else if (!continueTried) decline();
    else offered.current = false; // taken: the break logs the rest
    // `decline` reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerContinue]);
  // The card leaves the DOM with the offer up: declined, a tick later (React's development re-mount cancels it).
  useEffect(() => {
    if (declineLater.current !== null) clearTimeout(declineLater.current);
    declineLater.current = null;
    return () => {
      declineLater.current = setTimeout(() => {
        declineLater.current = null;
        decline();
      }, 0);
    };
    // Once per card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** The player chose to watch: the rewarded break shows over the card. */
  const watchForContinue = () => {
    if (!offerContinue) return;
    setContinueTried(true);
    setRewarding(true);
  };
  /**
   * The rewarded break ended on the ad itself. Watched to its end: the reward reaches the game
   * (`sap:reward`), the run goes on (a new session in the ring, `granted` logged). Closed early: the
   * result stays, without the offer.
   */
  const onRewardResult = (outcome: AdResult) => {
    setRewarding(false);
    if (outcome.outcome !== 'completed' || !ads) return;
    const handle = host.current;
    if (!handle || handle.state !== 'over') return;
    perf.playStarted(entry.id);
    if (!handle.reward('continue')) return;
    continued.current = true;
    trackAd(events, ads.provider, 'rewarded', 'granted', entry);
    setResult(null);
    setBeaten(null);
    setOverWords(null);
    setChallengeResult(null);
    best.reset();
    forgetClip();
  };

  // Afterglow: the Tap to play cue, on the preview (and while its frame still loads behind the poster, before any play).
  const cueUp = phase === 'preview' || (phase === 'loading' && mode !== 'play');
  const classes = ['card', `card--${phase}`];

  if (standalone) classes.push('card--standalone');
  // Covered: the poster stands in for a frame that has not drawn yet (the frame is transparent).
  if (posterUrl && !revealed) classes.push('card--covered');
  if (opening) classes.push('card--opening');
  if (className) classes.push(className);

  return (
    <article
      className={classes.join(' ')}
      data-testid="game-card"
      data-phase={phase}
      data-active={active ? 'true' : 'false'}
      data-warm={held ? 'true' : undefined}
      data-grace={inGrace ? 'true' : undefined}
      data-handle={handleMode ? 'true' : undefined}
      data-preview={kind}
      data-poster={pictureUrl ? 'true' : undefined}
      data-revealed={revealed ? 'true' : undefined}
      data-clip={kind === 'clip' ? (clipOn ? 'playing' : 'paused') : undefined}
      aria-labelledby={titleId}
      aria-busy={phase === 'loading'}
    >
      <div className="card__screen">
        {pictureUrl && !creatorShown ? <img className="card__poster" src={pictureUrl} crossOrigin={mediaCrossOrigin(pictureUrl)} alt="" aria-hidden="true" decoding="async" loading={active || warm ? 'eager' : 'lazy'} draggable={false} onError={() => (pictureUrl === posterUrl ? setPosterFailed(true) : setStillFailed(true))} /> : null}
        {hostMounted ? (
          <GameHost
            readyTimeoutMs={CARD_READY_TIMEOUT_MS}
            key={`${entry.id}:${generation}`}
            ref={host}
            source={entry.source}
            build={entry.build}
            mode={hostMode}
            paused={hostPaused}
            muted={!sound}
            keep={keepClips}
            loading="eager"
            title={entry.title}
            gamesOrigin={gamesOrigin}
            filter={remixLookFilter(entry.remix?.look) || undefined}
            onStateChange={(next) => {
              setHostState(next);
              if (next !== 'error') setError(null);
              if (next === 'ready' && held) perf.warmReady(entry.id);
              // The play clock follows the host: every pause (the peek, the grace, Escape, the handle, a hidden tab) stops it, and an error.
              if (mode === 'play' && (next === 'paused' || next === 'error')) perf.playPaused(entry.id);
              else if (mode === 'play' && next === 'playing' && revealed) perf.playResumed(entry.id);
            }}
            onReady={({ needsVerticalInput, rewards: declared }) => {
              // A game that asks for vertical input runs in handle mode for its whole run; the index may have said so already.
              if (needsVerticalInput) setHandleMode(true);
              // Step 34: what it can grant for a rewarded ad (the result sticker's Continue offer).
              setRewards(declared);
            }}
            onScore={(value) => {
              setScore(value);
              // A score from a game in preview (a self-playing demo) is not the player's.
              if (mode !== 'play') return;
              runScore.current = value;
              scoredLive.current = true;
              scores.report(value);
            }}
            onOver={(over) => {
              setResult(over);
              setScore(over.score);
              // Remix, rethought: the remix's own sound for the end of a run (its maker's voice), with the Sound setting.
              if (mode === 'play' && sound) playRemixSound(entry, 'end', gamesOrigin ?? GAMES_ORIGIN);
              if (mode === 'play') {
                runScore.current = over.score;
                scores.report(over.score);
                // Step 34: a completed game for the interstitial policy (a continued run counted once).
                if (!continued.current) ads?.policy.gameCompleted();
              }
              const outcome = finish('over', { score: over.score });
              // v2.0 step 23: did this run take the best score, or what still stands. The claim goes to claim_best with the seconds
              // the app measured (the play-exit's secondsPlayed, pauses excluded), never the game's own word.
              if (mode === 'play' && Number.isFinite(over.score)) best.onOver(over.score, runSeconds.current ?? 0);
              // Part 6: the run's last seconds from the frame, kept until the next run (the offer reads it once the claim is in).
              if (mode === 'play' && keepClips && Number.isFinite(over.score)) {
                const ask = (clipAsk.current += 1);
                void host.current?.takeClip().then((taken) => {
                  if (clipAsk.current === ask) setRunClip(taken);
                  if (storyAccount && taken) keepRun(entry.id, taken, entry.title);
                });
              }
              setBeaten(outcome?.newBest && outcome.prev !== undefined ? outcome.prev : null);
              // Step 31: a run against a friend's challenge says how it did, once per run.
              if (goal && mode === 'play' && Number.isFinite(over.score)) {
                const how = challengeOutcome(goal.target, over.score);
                challenges.addTry(goal, over.score);
                events.track('challenge', { act: how, target: goal.target, score: over.score }, { game: entry.id, template: entry.template });
                setChallengeResult(how);
              }
            }}
            onEvent={(name, data) => {
              // The fix after step 25: the over paper's words, sent just before the over, for this sticker.
              if (name === OVER_WORDS_EVENT) {
                if (mode === 'play') setOverWords(parseOverWords(data));
              } else if (name === 'first-frame') {
                perf.firstFrame(entry.id, (data as { mode?: unknown } | undefined)?.mode);
                setRevealed(true);
                setLate(false);
              } else if (name === FILES_EVENT) {
                setLate((data as { coming?: unknown } | undefined)?.coming === true);
              } else if (name === 'finger') {
                onFinger?.((data as { down?: unknown } | undefined)?.down === true);
              } else if (name === KEEP_SLOW_EVENT) {
                // Part 6: the frame's keeper stopped for the game's pace: no clips (and no offer) until the app starts again.
                noteKeepSlow();
              }
            }}
            onError={setError}
          />
        ) : null}
        {clipMounted ? (
          // Muted (but for a clip with the game's own sound), looping, inline and metadata-only until it plays: the card's moving background, never a player.
          // Its sources in the card's order (MP4 first): the browser plays the first it can; when the last
          // one fails too, the live preview takes over. React passes a source's `error` on to the video's
          // handler, so the video's own counts only when it is the video's (a media error).
          <video
            ref={clip}
            className="card__clip"
            poster={stillUrl}
            crossOrigin={mediaCrossOrigin(sources[0]?.src)}
            muted
            loop
            playsInline
            preload="metadata"
            disablePictureInPicture
            disableRemotePlayback
            aria-hidden="true"
            tabIndex={-1}
            hidden={!clipOn}
            data-testid="clip"
            onError={(event) => {
              if (event.target === event.currentTarget) setClipFailed((failed) => failed ?? 'load');
            }}
          >
            {sources.map((source, i) => (
              <source key={source.src} src={source.src} type={source.type} onError={i === sources.length - 1 ? () => setClipFailed((failed) => failed ?? 'load') : undefined} />
            ))}
          </video>
        ) : null}
        {creatorShown && creatorVideo ? (
          // Part 5b: the creator's preview (media/PreviewMedia.tsx): its poster, its video while the card is active, its sound
          // toggle or "Play preview" above the tap layer (their taps never start the game), quiet once Play was pressed.
          <PreviewMedia
            className="card__preview"
            video={creatorVideo}
            poster={posterUrl}
            active={active}
            title={entry.title}
            still={previewStill && !previewAsked}
            quiet={mode === 'play' || hidden}
            silent={paused}
            posterLoading={active || warm ? 'eager' : 'lazy'}
            onAsk={() => setPreviewAsked(true)}
            onFail={onCreatorFail}
          />
        ) : null}
        {songPreview ? (
          <div className="card__preview">
            <div className="preview-media__controls">
              <PreviewSoundButton title={entry.title} />
            </div>
          </div>
        ) : null}
        {phase === 'loading' && !posterUrl && kind !== 'clip' && !creatorShown ? (
          <div className="card__cover" aria-hidden="true">
            {opening ? null : <p className="card__note">{tr('Loading the game')}</p>}
          </div>
        ) : null}
        {opening ? <Opening /> : null}
        {phase === 'error' ? (
          <div className="card__cover" role="alert">
            <p className="card__note card__note--error">{error?.kind === 'ready-timeout' ? tr('The game did not answer.') : tr('The game could not load.')}</p>
            <button type="button" className="btn btn--ghost" onClick={() => loadAgain(true)}>
              {tr('Try again')}
            </button>
          </div>
        ) : null}
        {phase === 'paused' ? (
          // The game dimmed under the pause; in the grace, the cue that a swipe back resumes it. 2026-12-11 (the owner's
          // feedback: "on pause the user can swipe to another game"): the dim is the app's own layer over the game's frame and
          // takes the finger (feed.css), so a swipe on a stopped game is the feed's. Before, the touch fell through to the
          // frame, and a game that needs vertical swipes (handle mode, the only games a phone can pause) kept it.
          <div className="card__dim card__dim--paused" aria-hidden="true" data-testid="dim">
            {inGrace ? <p className="card__note card__paused">{PAUSED_CUE}</p> : null}
          </div>
        ) : null}
        {inRun && away ? (
          // 2026-12-28: back from a call or a locked screen: the run waits for this tap (a swipe on it is the feed's).
          <button type="button" className="card__away" data-testid="away" onClick={() => setAway(false)}>
            <span className="card__cue-ring" aria-hidden="true">
              <PlayIcon width={30} height={30} />
            </span>
            <span className="card__cue-line">{AWAY_CUE}</span>
          </button>
        ) : null}
        {phase === 'over' && result ? (
          // The canvas parity step (A2, DEFECT 2): ONE even dim over the whole card under the result sticker, the card's own (the
          // game in the card's frame draws none at its end, `host=card`), so every game dims alike, letterbox and all.
          <div className="card__dim card__dim--over" aria-hidden="true" data-testid="over-dim" />
        ) : null}
        {tapUp ? (
          // v1.1 step 4: a tap on the preview (outside the sticker and the rail, which sit above it) plays; v2.0 step
          // 10+: on the end state it plays again (once armed). Not a control for assistive tech or the keyboard:
          // hidden from both; the card's quiet Play (and Play again, Next) are theirs.
          <div ref={tapLayer} className="card__tap" aria-hidden="true" data-testid="card-tap" data-on={onEnd ? 'over' : 'preview'} data-armed={tapLive ? 'true' : 'false'} onClick={onScreenTap} />
        ) : null}
        {hearts.map((heart) => (
          // v1.1 step 6: the double tap's heart, where the second tap landed (drawn for the eye only).
          <HeartBurst key={heart.key} size="big" at={heart} onDone={() => setHearts((now) => now.filter((h) => h.key !== heart.key))} />
        ))}
      </div>

      {titleCard ? (
        // Part 4b: the "Made by" title card as the run starts (about 1.2 s; it takes no tap, the game starts under it).
        <MadeByTitle entry={entry} />
      ) : null}
      {playing ? (
        // One row in the band the games keep free: the score to beat, then the live score.
        <div className="card__scores">
          {goal ? (
            // Step 31: the friend's target stays in sight during the run.
            <p className="tag card__goal" data-testid="challenge-goal">
              {targetLabel(goal.target)}
            </p>
          ) : best.record && (best.record.score !== null || scoredLive.current) ? (
            // The best shows in every run (the owner, 2026-12-27); past it, it says so.
            <p className="tag card__goal" data-testid="record-goal" data-ahead={best.record.score !== null && score !== null && takesRecord(best.record, score) ? 'true' : undefined}>
              <TrophyIcon width={14} height={14} strokeWidth={2.2} />
              {recordGoalLabel(best.record, score)}
            </p>
          ) : null}
          {score !== null ? (
            <p className="tag card__score" data-testid="score" aria-label={tr('Score')}>
              {score}
            </p>
          ) : null}
        </div>
      ) : null}

      {tabShown ? (
        // Handle mode: the way on while the game keeps every drag, a small tab on the right edge at thumb height (2026-12-22, the owner: the top corner was "too high to reach"). A tap: the next card.
        <button type="button" className="card__handle" aria-label={HANDLE_LABEL} data-testid="handle" onClick={moveOn}>
          <ChevronIcon className="card__handle-icon" width={16} height={16} />
          <span className="card__handle-word">{HANDLE_WORD}</span>
        </button>
      ) : null}
      {standalone && active && playing ? (
        // v1.1 step 2: the opened game's way out mid-run (no feed swipe here): faint, in the top right corner, a stop in place.
        <button type="button" className="corner-icon card__pause" aria-label={PAUSE_LABEL} data-testid="pause-corner" onClick={() => leave('handle')}>
          <PauseIcon width={22} height={22} />
        </button>
      ) : null}
      {hint ? (
        <p className="card__hint" role="status" data-testid="handle-hint">
          <span className="card__note">{HANDLE_HINT}</span>
        </p>
      ) : null}

      <div className="card__chrome" inert={hidden || rewarding}>
        {/* Afterglow (2026-12-07, AfterglowFeed): the top row holds the game's facts as glass chips (the length, the first mood:
            the card's "sticker", data-testid card-sticker) and the record's cyan pill at the right; a friend's challenge is a
            banner across the top instead. In the middle the Tap to play cue (drawn for the eye; the tap layer under it takes the
            tap). At the foot left the creator line and the title in the display face; the rail at the foot right. */}
        <div className="card__top" data-dare={goal ? 'true' : undefined}>
          {goal ? (
            // A friend's challenge (step 31; AfterglowChallenge): a banner across the top, the target in its line.
            <p className="card__dare" data-testid="challenge-banner">
              <span className="card__dare-mark" aria-hidden="true">
                <FlagIcon width={20} height={20} strokeWidth={2.4} />
              </span>
              <span className="card__dare-words">
                <span className="card__dare-head">{DARE_HEAD}</span>
                <span className="card__dare-line">{dareLine(goal.target, entry.title)}</span>
              </span>
            </p>
          ) : null}
          <div className="card__panel" data-testid="card-sticker">
            {mark ? (
              <span className="card__mark" data-testid="card-mark" data-mark={mark}>
                {mark === 'new' ? NEW_TAG : PICK_TAG}
                <span className="visually-hidden">{mark === 'new' ? NEW_TAG_LABEL : PICK_TAG_LABEL}</span>
              </span>
            ) : null}
            <span className="card__length-tag" data-testid="card-length" data-length={entry.length}>
              {LENGTH_TAG[entry.length]}
              <span className="visually-hidden">{LENGTH_LABEL[entry.length].slice(LENGTH_TAG[entry.length].length)}</span>
            </span>
            {mood ? (
              // v1.1 step 4: the first mood only, a glass chip beside the length.
              <p className="tag card__mood" data-testid="card-mood" data-tag={mood}>
                <span className="visually-hidden">{MOOD_PREFIX}</span>
                {moodLabel(mood)}
              </p>
            ) : null}
          </div>
          {best.record && (best.record.score != null || best.record.week?.top.length) && phase !== 'over' ? (
            // v2.0 step 23: the game's best score, the cyan pill at the top right (its menu: the holder's page, Beat, Report this
            // score). Weekly crowns (2026-12-10): this week's first place under it, words only.
            <div className="card__shoulder">
              {best.record.score != null ? <RecordTag record={best.record} onOpenHolder={openHolder} onArm={goal ? undefined : armRecord} onChallenge={challengeRecord} onReport={best.report} className="card__record-tag" /> : null}
              <CrownTag week={best.record.week} />
            </div>
          ) : null}
        </div>
        {cueUp || goal ? (
          // The cue in the middle of the preview: a glass round with the play mark and its words (the first-games tip takes the
          // words' place while it shows); a friend's target under it. Drawn for the eye: the tap layer under it plays, and the
          // keyboard and a screen reader have the quiet Play.
          <div className="card__cue" data-testid="card-cue">
            {cueUp ? (
              <span className="card__cue-ring" aria-hidden="true">
                <PlayIcon width={30} height={30} />
              </span>
            ) : null}
            {cueUp && !(tip && tutorial) ? (
              <span className="card__cue-line" aria-hidden="true">
                {CUE_LINE}
              </span>
            ) : null}
            {cueUp && tip && tutorial ? <TutorialTip tip={tip} standalone={standalone} onSkip={() => tutorial.skip()} /> : null}
            {goal ? (
              <p className="tag card__target" data-testid="challenge-target">
                {targetLabel(goal.target)}
              </p>
            ) : null}
          </div>
        ) : null}
        {/* v2.0 step 10+: the first-games tip: in the cue on a preview (above), at the foot under the result on the end state. */}
        {tip && tutorial && !cueUp ? <TutorialTip tip={tip} standalone={standalone} onSkip={() => tutorial.skip()} /> : null}

        {/* The foot: the creator line (avatar, handle, Follow) and under it the title, up to two lines in the display face (the
            whole title is the card's name, aria-labelledby). */}
        <div className="card__foot">
          <div className="card__creator" data-testid="card-creator">
            <CreatorLine entry={entry} />
          </div>
          <h2 className="card__title" id={titleId}>
            {entry.title}
          </h2>
          {/* 2026-12-09: the game's description under the title, like an Instagram caption ("… more" opens a long one). */}
          <CardCaption text={entry.description} />
          {/* Remix, rethought (2026-12-16): a remix's credit and voice, or the "N remixes" pill (RemixLines.tsx); not over a result. */}
          {phase === 'over' && result ? null : <RemixLines entry={entry} />}
          {/* Part 4b: on the end state the "Made by" end card takes the creator line's place, under the result and beside the
              rail, never over the score or the record (Follow, More from them, Play again). */}
          {/* Part 6: "Share my run" in the end card, in Play again's place, after a run the server kept as a best, a record or a
              top 3 place (then the line that the moment is being checked). */}
          {phase === 'over' && result ? (
            <MadeByEnd
              entry={entry}
              actions={creatorActions}
              onPlayAgain={play}
              {...(canRemix(entry) ? { onRemix: () => remixFrom(entry.id, creatorActions), ...(entry.remix ? { remixCredit: entry.remix.credit?.handle && entry.remix.credit.handle !== HOUSE_HANDLE ? entry.remix.credit.handle : null } : {}) } : {})}
              tip={
                shareTip && teaserOffer && runClip ? (
                  <p className="card__share-tip" data-testid="share-tip">
                    {SHARE_TIP(Math.round(Math.min(runClip.ms, TEASER_OUTPUT.playMs) / 1000))}
                  </p>
                ) : undefined
              }
              lead={
                (momentOffer && runClip) || teaserOffer ? (
                  <>
                    {momentOffer && runClip ? (
                      postedMoment ? (
                        <p className="card__moment-note" role="status" data-testid="moment-sent">
                          {MOMENT_COPY.checking}
                        </p>
                      ) : (
                        <button type="button" className="btn btn--primary card__share-run" data-testid="share-run" aria-haspopup="dialog" onClick={() => setComposing(true)}>
                          {MOMENT_COPY.offer}
                        </button>
                      )
                    ) : null}
                    {/* Stories: this run, for a story (the coral action unless Share my run is beside it). */}
                    {teaserOffer && runClip && teaserActions ? (
                      <button
                        type="button"
                        className={momentOffer && !postedMoment ? 'btn btn--ghost card__share-run card__teaser-run' : 'btn btn--primary card__share-run card__teaser-run'}
                        data-testid="share-to-story"
                        aria-haspopup="dialog"
                        onClick={() => teaserActions.make({ game: entry.id, title: entry.title, clip: runClip })}
                      >
                        {SHARE_TO_STORY}
                      </button>
                    ) : null}
                  </>
                ) : undefined
              }
            />
          ) : null}
        </div>

        {/* v2.0 step 10+: nothing to show but the keyboard's quiet controls: the row costs the chrome no room. */}
        <div className={stopped || (phase === 'over' && result) ? 'card__actions' : 'card__actions card__actions--quiet'}>
          {stopped ? (
            // Stopped in place by Escape or the handle: the same run waits. Resume keeps the landing size; the
            // score so far is the screen's one figure (the result is not up).
            <div className="card__result diecut" role="status" data-testid="paused">
              <h3 className="card__result-title">{tr('Paused')}</h3>
              <p className="card__result-line">
                <strong className="card__figure" style={figureFit(figureOf(score ?? 0))}>
                  {figureOf(score ?? 0)}
                </strong>{' '}
                {tr('points so far')}
              </p>
              <div className="card__result-actions">
                <button type="button" className="btn btn--primary card__play" onClick={resume}>
                  {tr('Resume')}
                </button>
                <button type="button" className="btn btn--ghost" onClick={play}>
                  {tr('Play again')}
                </button>
                {standalone ? null : (
                  <button type="button" className="btn btn--ghost" onClick={skip} aria-disabled={onNext ? undefined : true} aria-describedby={onNext ? undefined : soonId}>
                    {tr('Next')}
                  </button>
                )}
              </div>
            </div>
          ) : phase === 'over' && result ? (
            <div className="card__result diecut" role="status" data-testid="over" data-dare={goal ? 'true' : undefined} data-tall={resultTall ? 'true' : undefined} ref={resultRef}>
              {/* Afterglow (AfterglowResult): the game's name over the head, for the eye (the card's heading names it already). */}
              <p className="card__result-game" aria-hidden="true">
                {goal ? `${entry.title} · ${DARE_RESULT}` : entry.title}
              </p>
              <div className="card__result-head">
                {/* v2.0 step 25: the record fell: "You did it!" in the engine's win green (its own over paper's colour). */}
                {/* The fix after step 27: the game's own win is the head too ("You finished it!", plain ink) when no record fell. */}
                <h3 className={recordFell ? 'card__result-title card__result-title--win' : 'card__result-title'} data-testid="result-title" data-win={recordFell ? 'true' : undefined} data-won={!recordFell && overWords?.won ? 'true' : undefined}>
                  {resultTitle(recordFell, overWords)}
                </h3>
                {recordFell ? (
                  // v2.0 step 23: the run took the game's best score (claim_best keeps it once it makes sense).
                  <p className="tag card__best" data-testid="new-record">
                    {NEW_RECORD}
                  </p>
                ) : beaten !== null || progressBest ? (
                  // Step 30: the run beat the player's own best on this game (never on a first score). The fix after step 25:
                  // or the game's own progression best (its paper's "New best!"), said once.
                  <p className="tag card__best" data-testid="new-best" data-from={beaten !== null ? undefined : 'game'}>
                    {NEW_BEST}
                  </p>
                ) : null}
              </div>
              <p className="card__result-line">
                <strong className="card__figure" style={figureFit(figureOf(result.score))}>
                  {figureOf(result.score)}
                </strong>{' '}
                {tr('points in')} {result.seconds} s
              </p>
              {entry.remix?.line ? (
                // Remix, rethought: the line the remix's maker wrote for the end of a run, in their name.
                <p className="card__remix-said" data-testid="remix-line">
                  <span className="card__remix-quote">“{entry.remix.line}”</span>
                  {entry.creatorHandle ? <span className="card__remix-by"> @{entry.creatorHandle}</span> : null}
                </p>
              ) : null}
              {newsLines.length ? (
                // The fix after step 25: what the game's paper said, here instead (the deck's win, step 21's progress news).
                <ul className="card__news" data-testid="over-news">
                  {newsLines.map((line) => (
                    <li key={line.kind} className={line.loud ? 'card__news-line card__news-line--loud' : 'card__news-line'} data-line={line.kind}>
                      {line.text}
                    </li>
                  ))}
                </ul>
              ) : null}
              {rank && rank.score === result.score && !best.outcome ? (
                // v1.1 step 3: how many other players beat this score (the server's count, from 20 players). v2.0 step 25: only
                // on a result without the record's lines: where a record stands its next rung (from the same leaderboard) is
                // the line, and where it fell a count of players above would contradict "New record".
                <p className="card__rank" data-testid="score-rank">
                  {rankLine(rank.rank)}
                </p>
              ) : null}
              {best.outcome ? <RecordResult outcome={best.outcome} record={best.record} ladder={rank && rank.score === result.score ? rank.rank.ladder : null} onOpenHolder={openHolder} onArm={goal ? undefined : armRecord} onChallenge={challengeRecord} onReport={best.report} /> : null}
              {goal && challengeResult ? (
                // Step 31: how the run did against the friend's challenge.
                <p className="card__challenge" data-testid="challenge-result" data-outcome={challengeResult}>
                  {outcomeLine(challengeResult, goal.target)}
                </p>
              ) : null}
              <div className={offerContinue || offerChallenge ? 'card__result-actions' : 'card__result-actions card__result-actions--quiet'}>
                {/* v2.0 step 10+: no Play again or Next on screen (a tap plays again, a swipe pages on); the keyboard's
                    and a screen reader's quiet pair, seen only when the keyboard focuses one. */}
                <button type="button" className="btn btn--primary card__play card__quiet" onClick={play}>
                  {tr('Play again')}
                </button>
                {standalone ? null : (
                  <button type="button" className="btn btn--ghost card__quiet" onClick={onNext} aria-disabled={onNext ? undefined : true} aria-describedby={onNext ? undefined : soonId}>
                    {tr('Next')}
                  </button>
                )}
                {offerContinue ? (
                  // Step 34: the rewarded offer, the row's width; nothing is shown until the player taps it.
                  <button type="button" className="btn btn--ghost card__span" data-testid="continue-offer" onClick={watchForContinue}>
                    {WATCH_TO_CONTINUE}
                  </button>
                ) : null}
                {offerChallenge ? (
                  // Step 31: this score as a challenge (Challenge back when the run answered one); the row's width.
                  <button type="button" className="btn btn--ghost card__span" data-testid="challenge-send" onClick={challengeFriend}>
                    {goal ? CHALLENGE_BACK : CHALLENGE_A_FRIEND}
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            // v2.0 step 10+: no Play pill (a tap on the screen plays): the keyboard's and a screen reader's quiet Play,
            // the pill again only while the keyboard focuses it.
            <button type="button" className="btn btn--primary card__play card__quiet" onClick={play} disabled={phase === 'error'}>
              {tr('Play')}
            </button>
          )}
        </div>

        <ActionRail entry={entry} reactions={reactions} events={events} shareEnv={share} soonId={soonId} onNote={setNote} challengeTarget={challengeTarget} onChallenge={challengeFromRail} onReport={openReport ? () => openReport(entry) : undefined} reducedMotion={env.reducedMotion} quiet={hidden || rewarding || !active} />
        <ShareNoteRegion note={note} />
        {/* Step 24: the gentle sign-in prompt, on the card whose best or save offered it (the app decides when). */}
        {signInOffer && signInOffer.game === entry.id && active && !hidden ? <SignInPrompt onSignIn={signInOffer.onSignIn} onDismiss={signInOffer.onDismiss} /> : null}
        <p className="visually-hidden" id={soonId}>
          {tr('Coming soon')}
        </p>
      </div>
      {composing && momentOffer && runClip && result && momentActions && momentAccount ? (
        <MomentComposer
          clip={runClip}
          game={entry.id}
          title={entry.title}
          score={result.score}
          claim={momentOffer.claim}
          account={momentAccount}
          source={momentActions.source}
          left={Math.max(0, momentOffer.limit - momentOffer.today - 1)}
          onClose={() => setComposing(false)}
          onPosted={() => setPostedClip(runClip)}
        />
      ) : null}
      {rewarding && ads ? (
        // Step 34: the rewarded break the player asked for, over the whole card (the chrome inert under it).
        <AdBreak kind="rewarded" provider={ads.provider} running={active} events={events} game={entry} autoFocus onShown={() => ads.policy.rewardedShown()} onResult={onRewardResult} className="card__ad card__ad--rewarded" testId="ad-rewarded" />
      ) : null}
    </article>
  );
});
