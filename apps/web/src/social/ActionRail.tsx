import { useContext, useEffect, useId, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { flag } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import type { Tracker } from '../events/track';
import { ChallengeIcon, CommentIcon, FlagIcon, HeartIcon, MoreIcon, RemixIcon, SaveIcon } from '../feed/icons';
import { REMIX_DOOR_COPY, RemixContext, remixableOf, type RemixActions } from '../create/remixStart';
import { appReducesMotion, systemReducesMotion } from '../settings/motion';
import { COMMENT_COPY, CommentsContext, type CommentCounts, type CommentsActions } from './comments';
import { HeartBurst, likeBuzz } from './HeartBurst';
import type { ReactionKind, ReactionsStore } from './reactions';
import { browserShareEnv, shareEventData, shareGame, shareNoteFor, type ShareEnv, type ShareNote } from './share';
import { useReactions } from './useReactions';
import { appCounts, createBatchCache, useGameCounts, type CountsCache } from './counts';
import { formatCount } from './creators';
import { useShareNote } from './useShareNote';

/**
 * The card's side rail (step 9's stickers, made real in step 29; v2.0 step 24, `0o76bzy`, the TikTok rail). Since step 24
 * the rail is ICON-ONLY, in TikTok's order: Like, Comment (for a viewer of 16 and over, on a game whose comments are on),
 * Save, and Challenge a friend in Share's place (our share text is already a challenge), then a smaller More (⋯) that opens
 * Remix and Report. Each sticker's word is its accessible name (`aria-label`); no type sits on the game.
 *
 * Like and Save are toggles (`aria-pressed`), optimistic and instant (the local store answers at once, `reactions.ts`), with
 * a small pop of the icon when one turns on (transform only, gone under reduced motion). v1.1 step 3: the real like and save
 * counts from the server's hourly tables under the icons, once a game has 20 plays (`counts.ts`; never an invented number:
 * below that only the icon). Each toggle is tracked as `like` or `save` (`undo` when taken back).
 *
 * Challenge a friend (step 24): the card hands its challenge in (`onChallenge`: this run's score on the result, else the
 * player's best on the game, as a challenge link through Share's route, tracked as `challenge {act: 'sent'}`); when there is
 * no score to beat yet (or the card gives none) it hands the game on as Share did (`share.ts`: the share sheet, else a copied
 * link with a polite note), tracked as `share`. A viewer of 16 and over sees the game's real share count under it from 20 plays.
 *
 * More (step 24): a disclosure (`aria-expanded`) that opens a small paper sticker beside the rail with Remix (v2.0 step 22's
 * door: behind the catalog gate, dimmed with its reason when the maker said no) and Report (step 32: the app's report sheet;
 * without the app's sheet the focusable "Coming soon" placeholder). Report is TWO taps from every card (More, then Report).
 * A tap outside, Escape, or the card going into play closes it.
 *
 * v1.1 step 6 (`soctap`): a like that lands bursts a heart around the icon and buzzes a phone briefly (`HeartBurst.tsx`;
 * neither under reduced motion).
 */
export interface SideAction {
  id: 'like' | 'save' | 'challenge' | 'more';
  label: string;
  Icon: ComponentType;
}

/** v2.0 step 24: the rail's words (the stickers' accessible names). */
export const RAIL_COPY = {
  challenge: 'Challenge a friend',
  more: 'More',
  moreFor: (title: string) => `More for ${title}`,
  report: 'Report',
} as const;

/** The rail, in order (Comment joins after Like for a viewer of 16 and over). Since v2.0 step 24: Like, Save, Challenge a friend, More. */
export const SIDE_ACTIONS: readonly SideAction[] = [
  { id: 'like', label: 'Like', Icon: HeartIcon },
  { id: 'save', label: 'Save', Icon: SaveIcon },
  { id: 'challenge', label: RAIL_COPY.challenge, Icon: ChallengeIcon },
  { id: 'more', label: RAIL_COPY.more, Icon: MoreIcon },
];

export interface ActionRailProps {
  entry: Pick<CatalogEntry, 'id' | 'title' | 'template'> & Partial<Pick<CatalogEntry, 'source' | 'noRemix' | 'creator' | 'url' | 'game'>> & { creatorHandle?: string | undefined };
  reactions: ReactionsStore;
  events: Tracker;
  /** The browser's share and copy abilities; the page's own by default (tests pass fakes). */
  shareEnv?: ShareEnv;
  /** The id of the card's "Coming soon" line (the placeholders describe themselves with it). */
  soonId: string;
  /**
   * Step 31: where Share's note goes when the card shows it (the card's one note, which its challenge
   * actions share). Without it the rail shows its own note under the list, as in step 29.
   */
  onNote?: (note: ShareNote | null) => void;
  /**
   * v2.0 step 24: the card's challenge (straight from the tap). Returns true when it handed a challenge on (a score to beat:
   * this run's, else the player's best); false (or absent) and the rail shares the game's link as Share did.
   */
  onChallenge?: () => boolean;
  /** Step 32: opens the report sheet for this game (the app's). Without it Report is the "Coming soon" placeholder. */
  onReport?: () => void;
  /** v1.1 step 3: where the real counts come from; the app's cache by default (tests pass theirs). */
  counts?: CountsCache;
  /** v1.1 step 6: no heart burst and no vibration (the card's motion hint); the page's own by default. */
  reducedMotion?: boolean;
  /** v1.1 step 6: comments for a viewer of 16 and over (the app's context by default; null: none, the rail as for a guest). */
  comments?: CommentsActions | null;
  /**
   * v2.0 step 22: the Remix door (the app's `RemixContext` by default, given only behind the catalog gate; null: no door).
   * Since step 24 it lives under More; on a game whose maker said no remix it stays, dimmed, and a tap says why.
   */
  remix?: RemixActions | null;
  /** v2.0 step 24: the chrome is out of the way (the game plays, a grace, a break): More closes. */
  quiet?: boolean;
}

type Pops = Record<ReactionKind, number>;

/** v2.0 step 22: how long the "can't be remixed" note stays (as long as a share note's longest). */
const REMIX_NOTE_MS = 4000;

export function ActionRail({ entry, reactions, events, shareEnv, soonId, onNote, onChallenge, onReport, counts: countsProp, reducedMotion, comments: commentsProp, remix: remixProp, quiet = false }: ActionRailProps) {
  const store = useReactions(reactions);
  const counts = useGameCounts(entry.id, countsProp ?? appCounts());
  const fromApp = useContext(CommentsContext);
  const comments = commentsProp === undefined ? fromApp : commentsProp;
  const talk = useCommentCounts(entry.id, comments);
  const remixFromApp = useContext(RemixContext);
  const remix = remixProp === undefined ? remixFromApp : remixProp;
  const remixable = remix ? remixableOf(entry) : null;
  // A like that lands: the ring around the icon (re-keyed per like) and a short buzz.
  const [burst, setBurst] = useState(0);
  // Bumped when a reaction turns on: the icon re-mounts and pops once (never on mount).
  const [pops, setPops] = useState<Pops>({ like: 0, save: 0 });
  const [ownNote, setOwnNote] = useShareNote();
  const note = onNote ? null : ownNote;
  const setNote = onNote ?? setOwnNote;
  const sharing = useRef(false);
  const context = { game: entry.id, template: entry.template };
  // v2.0 step 24: More's sticker (Remix, Report).
  const [moreOpen, setMoreOpen] = useState(false);
  const moreId = useId();
  const moreButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (quiet) setMoreOpen(false);
  }, [quiet]);
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Escape closes More, nothing else (the card's own Escape waits for the next one).
      event.preventDefault();
      setMoreOpen(false);
      moreButton.current?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [moreOpen]);

  const react = (kind: ReactionKind) => {
    const change = reactions.toggle(kind, entry.id);
    events.track(kind, { undo: flag(!change.on) }, context);
    if (change.on) setPops((p) => ({ ...p, [kind]: p[kind] + 1 }));
    if (change.on && kind === 'like') {
      const reduced = reducedMotion ?? (systemReducesMotion() || appReducesMotion());
      likeBuzz(reduced);
      if (!reduced) setBurst((n) => n + 1);
    }
  };

  /** Share's route (step 29): the game's link, when there is no score to challenge with. */
  const share = () => {
    if (sharing.current) return; // a sheet is already open for this card
    sharing.current = true;
    setNote(null);
    // Straight from the tap: the share sheet needs the tap's activation.
    void shareGame(entry, shareEnv ?? browserShareEnv())
      .then(({ outcome, url }) => {
        const data = shareEventData(outcome);
        if (data) events.track('share', data, context);
        const next = shareNoteFor(outcome, url);
        if (next) setNote(next);
      })
      .finally(() => {
        sharing.current = false;
      });
  };
  const challenge = () => {
    if (sharing.current) return;
    if (onChallenge?.()) return;
    share();
  };

  // v1.1 step 6: the real share count for a viewer of 16 and over, from 20 plays (on Challenge, Share's place).
  const shares = comments ? (talk?.shares ?? null) : null;
  const said = talk?.comments ?? null;
  const items: Array<{ key: string; node: ReactNode }> = [];
  for (const { id, label, Icon } of SIDE_ACTIONS) {
    if (id === 'like' || id === 'save') {
      const on = store.has(id, entry.id);
      const shown = counts ? (id === 'like' ? counts.likes : counts.saves) : null;
      items.push({
        key: id,
        node: (
          <button
            type="button"
            className="rail__btn"
            aria-pressed={on}
            aria-label={shown === null ? label : `${label}, ${shown.toLocaleString('en-US')} ${id === 'like' ? 'likes' : 'saves'}`}
            data-action={id}
            data-count={shown === null ? undefined : shown}
            onClick={() => react(id)}
          >
            <span className="rail__icon" key={pops[id]} data-pop={pops[id] > 0 && on ? 'true' : undefined}>
              <Icon />
              {id === 'like' && burst > 0 && on ? <HeartBurst key={burst} size="small" onDone={() => setBurst(0)} /> : null}
            </span>
            {shown === null ? null : (
              <span className="rail__count" aria-hidden="true">
                {formatCount(shown)}
              </span>
            )}
          </button>
        ),
      });
      // v1.1 step 6: Comment after Like, for a viewer of 16 and over, on a game whose comments are on.
      if (id === 'like' && comments && talk?.open) {
        items.push({
          key: 'comment',
          node: (
            <button
              type="button"
              className="rail__btn"
              aria-haspopup="dialog"
              aria-label={said === null ? COMMENT_COPY.button : `${COMMENT_COPY.button}, ${said.toLocaleString('en-US')} ${said === 1 ? 'comment' : 'comments'}`}
              data-action="comment"
              data-count={said === null ? undefined : said}
              data-testid="rail-comment"
              onClick={() => comments.open(entry)}
            >
              <span className="rail__icon">
                <CommentIcon />
              </span>
              {said === null ? null : (
                <span className="rail__count" aria-hidden="true">
                  {formatCount(said)}
                </span>
              )}
            </button>
          ),
        });
      }
      continue;
    }
    if (id === 'challenge') {
      items.push({
        key: id,
        node: (
          <button
            type="button"
            className="rail__btn"
            aria-label={shares === null ? label : `${label}, ${shares.toLocaleString('en-US')} ${shares === 1 ? 'share' : 'shares'}`}
            data-action={id}
            data-count={shares === null ? undefined : shares}
            data-testid="rail-challenge"
            onClick={challenge}
          >
            <span className="rail__icon">
              <Icon />
            </span>
            {shares === null ? null : (
              <span className="rail__count" aria-hidden="true">
                {formatCount(shares)}
              </span>
            )}
          </button>
        ),
      });
      continue;
    }
    // More: Remix and Report on a small paper sticker beside the rail.
    const closed = remixable === 'no';
    items.push({
      key: id,
      node: (
        <div className="rail__more">
          <button
            ref={moreButton}
            type="button"
            className="rail__btn rail__btn--more"
            aria-label={RAIL_COPY.more}
            aria-expanded={moreOpen}
            aria-controls={moreOpen ? moreId : undefined}
            data-action={id}
            data-testid="rail-more"
            onClick={() => setMoreOpen((was) => !was)}
          >
            <span className="rail__icon">
              <Icon />
            </span>
          </button>
          {moreOpen ? (
            <div className="rail__menu diecut" id={moreId} role="group" aria-label={RAIL_COPY.moreFor(entry.title)} data-testid="rail-menu">
              {remix && remixable !== null ? (
                // v2.0 step 22: Studio opens on the remixer's own copy; a game whose maker said no says so.
                <button
                  type="button"
                  className="btn btn--ghost rail__item"
                  aria-disabled={closed ? 'true' : undefined}
                  aria-label={closed ? REMIX_DOOR_COPY.noLabel : undefined}
                  data-action="remix"
                  data-testid="rail-remix"
                  data-remix={remixable}
                  onClick={() => {
                    setMoreOpen(false);
                    if (closed) setNote({ text: REMIX_DOOR_COPY.no, ms: REMIX_NOTE_MS });
                    else remix.open(entry as CatalogEntry);
                  }}
                >
                  <RemixIcon width={20} height={20} />
                  <span>{REMIX_DOOR_COPY.label}</span>
                </button>
              ) : null}
              {onReport ? (
                <button
                  type="button"
                  className="btn btn--ghost rail__item"
                  aria-haspopup="dialog"
                  data-action="report"
                  data-testid="rail-report"
                  onClick={() => {
                    setMoreOpen(false);
                    onReport();
                  }}
                >
                  <FlagIcon width={20} height={20} />
                  <span>{RAIL_COPY.report}</span>
                </button>
              ) : (
                <button type="button" className="btn btn--ghost rail__item" aria-disabled="true" aria-describedby={soonId} data-action="report" data-testid="rail-report">
                  <FlagIcon width={20} height={20} />
                  <span>{RAIL_COPY.report}</span>
                </button>
              )}
            </div>
          ) : null}
        </div>
      ),
    });
  }

  return (
    <>
      {moreOpen ? (
        // A tap anywhere else closes More (and does nothing else: it never plays the game under it).
        <div className="rail__scrim" aria-hidden="true" data-testid="rail-scrim" onClick={() => setMoreOpen(false)} />
      ) : null}
      <ul className="card__rail" aria-label="Actions" data-more={moreOpen ? 'open' : undefined}>
        {items.map(({ key, node }) => (
          <li key={key}>{node}</li>
        ))}
      </ul>
      {onNote ? null : <ShareNoteRegion note={note} />}
    </>
  );
}

/** v1.1 step 6: a game's comment counts, asked only for a viewer who may see comments (else nothing is asked). */
function useCommentCounts(id: string, comments: CommentsActions | null): CommentCounts | null {
  const [none] = useState(() => createBatchCache<CommentCounts>({ fetch: null }));
  const answer = useGameCounts<CommentCounts>(id, comments ? comments.counts : none);
  return comments ? answer : null;
}

/** The share note: always in the DOM (a polite live region announces what appears in it), a white sticker while it has something to say. */
export function ShareNoteRegion({ note }: { note: ShareNote | null }) {
  return (
    <p className="card__toast" aria-live="polite" data-testid="share-note">
      {note ? <span className="card__note">{note.text}</span> : null}
    </p>
  );
}
