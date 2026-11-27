import { useContext, useRef, useState, type ComponentType } from 'react';
import { flag } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import type { Tracker } from '../events/track';
import { CommentIcon, FlagIcon, HeartIcon, RemixIcon, SaveIcon, ShareIcon } from '../feed/icons';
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
 * The card's side rail (step 9's stickers, made real in step 29): Like and Save are toggles
 * (`aria-pressed`), optimistic and instant (the local store answers at once, `reactions.ts`), with a
 * small pop of the icon when one turns on (transform only, gone under reduced motion). v1.1 step 3: the
 * real like and save counts from the server's hourly tables under the icons, once a game has 20 plays
 * (`counts.ts`; never an invented number: below that the words stay). Each toggle is tracked as `like` or
 * `save` (`undo` when taken back). Share hands the game on as a deep link (`share.ts`: the share
 * sheet, else a copied link with a polite note) and is tracked as `share` with the route. Report (step
 * 32) opens the app's report sheet for the game (`onReport`); without it (a card outside the app) it
 * stays the focusable "Coming soon" placeholder.
 *
 * v1.1 step 6 (`soctap`): a like that lands bursts a heart around the icon and buzzes a phone briefly
 * (`HeartBurst.tsx`; neither under reduced motion). For a viewer of 16 and over with an account (the app's
 * `CommentsContext`, null for everyone else), a Comment button after Like opens the game's thread, with
 * the real comment count once the game has 20 plays, and Share shows the real share count from 20 plays;
 * a game whose comments are off (its creator is under 16) shows no Comment. For a guest or a teen the rail
 * is exactly step 3's.
 */
export interface SideAction {
  id: 'like' | 'save' | 'share' | 'report';
  label: string;
  Icon: ComponentType;
}

/** The rail, in order. Like, save and share since step 29; report since step 32. */
export const SIDE_ACTIONS: readonly SideAction[] = [
  { id: 'like', label: 'Like', Icon: HeartIcon },
  { id: 'save', label: 'Save', Icon: SaveIcon },
  { id: 'share', label: 'Share', Icon: ShareIcon },
  { id: 'report', label: 'Report', Icon: FlagIcon },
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
  /** Step 32: opens the report sheet for this game (the app's). Without it Report is the "Coming soon" placeholder. */
  onReport?: () => void;
  /** v1.1 step 3: where the real counts come from; the app's cache by default (tests pass theirs). */
  counts?: CountsCache;
  /** v1.1 step 6: no heart burst and no vibration (the card's motion hint); the page's own by default. */
  reducedMotion?: boolean;
  /** v1.1 step 6: comments for a viewer of 16 and over (the app's context by default; null: none, the rail as for a guest). */
  comments?: CommentsActions | null;
  /**
   * v2.0 step 22: the Remix door (the app's `RemixContext` by default, given only behind the catalog gate; null: no door, the
   * rail as before). After Share on an engine game; on a game whose maker said no remix it stays, dimmed, and a tap says why.
   */
  remix?: RemixActions | null;
}

type Pops = Record<ReactionKind, number>;

/** v2.0 step 22: how long the "can't be remixed" note stays (as long as a share note's longest). */
const REMIX_NOTE_MS = 4000;

export function ActionRail({ entry, reactions, events, shareEnv, soonId, onNote, onReport, counts: countsProp, reducedMotion, comments: commentsProp, remix: remixProp }: ActionRailProps) {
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

  return (
    <>
      <ul className="card__rail" aria-label="Actions">
        {SIDE_ACTIONS.map(({ id, label, Icon }) => {
          if (id === 'like' || id === 'save') {
            const on = store.has(id, entry.id);
            const shown = counts ? (id === 'like' ? counts.likes : counts.saves) : null;
            const item = (
              <li key={id}>
                <button
                  type="button"
                  className="rail__btn"
                  aria-pressed={on}
                  aria-label={shown === null ? undefined : `${label}, ${shown.toLocaleString('en-US')} ${id === 'like' ? 'likes' : 'saves'}`}
                  data-action={id}
                  data-count={shown === null ? undefined : shown}
                  onClick={() => react(id)}
                >
                  <span
                    className="rail__icon"
                    key={pops[id]}
                    data-pop={pops[id] > 0 && on ? 'true' : undefined}
                  >
                    <Icon />
                    {id === 'like' && burst > 0 && on ? <HeartBurst key={burst} size="small" onDone={() => setBurst(0)} /> : null}
                  </span>
                  <span className={shown === null ? undefined : 'rail__count'}>{shown === null ? label : formatCount(shown)}</span>
                </button>
              </li>
            );
            if (id !== 'like' || !comments || !talk?.open) return item;
            // v1.1 step 6: Comment after Like, for a viewer of 16 and over, on a game whose comments are on.
            const said = talk.comments;
            return [
              item,
              <li key="comment">
                <button
                  type="button"
                  className="rail__btn"
                  aria-haspopup="dialog"
                  aria-label={said === null ? undefined : `${COMMENT_COPY.button}, ${said.toLocaleString('en-US')} ${said === 1 ? 'comment' : 'comments'}`}
                  data-action="comment"
                  data-count={said === null ? undefined : said}
                  data-testid="rail-comment"
                  onClick={() => comments.open(entry)}
                >
                  <span className="rail__icon">
                    <CommentIcon />
                  </span>
                  <span className={said === null ? undefined : 'rail__count'}>{said === null ? COMMENT_COPY.button : formatCount(said)}</span>
                </button>
              </li>,
            ];
          }
          if (id === 'report' && onReport) {
            return (
              <li key={id}>
                <button type="button" className="rail__btn" aria-haspopup="dialog" data-action={id} onClick={onReport}>
                  <span className="rail__icon">
                    <Icon />
                  </span>
                  <span>{label}</span>
                </button>
              </li>
            );
          }
          if (id === 'share') {
            // v1.1 step 6: the real share count for a viewer of 16 and over, from 20 plays.
            const shares = comments ? (talk?.shares ?? null) : null;
            const shareItem = (
              <li key={id}>
                <button
                  type="button"
                  className="rail__btn"
                  aria-label={shares === null ? undefined : `${label}, ${shares.toLocaleString('en-US')} ${shares === 1 ? 'share' : 'shares'}`}
                  data-action={id}
                  data-count={shares === null ? undefined : shares}
                  onClick={share}
                >
                  <span className="rail__icon">
                    <Icon />
                  </span>
                  <span className={shares === null ? undefined : 'rail__count'}>{shares === null ? label : formatCount(shares)}</span>
                </button>
              </li>
            );
            if (!remix || remixable === null) return shareItem;
            // v2.0 step 22: Remix after Share: Studio opens on the remixer's own copy; a game whose maker said no says so.
            const closed = remixable === 'no';
            return [
              shareItem,
              <li key="remix">
                <button
                  type="button"
                  className="rail__btn"
                  aria-disabled={closed ? 'true' : undefined}
                  aria-label={closed ? REMIX_DOOR_COPY.noLabel : undefined}
                  data-action="remix"
                  data-testid="rail-remix"
                  data-remix={remixable}
                  onClick={() => {
                    if (closed) setNote({ text: REMIX_DOOR_COPY.no, ms: REMIX_NOTE_MS });
                    else remix.open(entry as CatalogEntry);
                  }}
                >
                  <span className="rail__icon">
                    <RemixIcon />
                  </span>
                  <span>{REMIX_DOOR_COPY.label}</span>
                </button>
              </li>,
            ];
          }
          return (
            <li key={id}>
              <button
                type="button"
                className="rail__btn"
                aria-disabled="true"
                aria-describedby={soonId}
                data-action={id}
              >
                <span className="rail__icon">
                  <Icon />
                </span>
                <span>{label}</span>
              </button>
            </li>
          );
        })}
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
