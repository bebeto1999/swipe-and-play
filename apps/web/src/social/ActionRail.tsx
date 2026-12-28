import { t, tn } from '@sap/shared/i18n';
import { useContext, useEffect, useId, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { flag } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import type { Tracker } from '../events/track';
import { CommentIcon, FlagIcon, HeartIcon, MoreIcon, PlaneIcon, RemixIcon, SaveIcon } from '../feed/icons';
import { REMIX_WORDS } from '@sap/shared/remix';
import { canRemix, remixUrl } from '../catalog/remix';
import { CreatorContext } from './CreatorLine';
import { appReducesMotion, systemReducesMotion } from '../settings/motion';
import { MenuBack } from '../shell/sheetBack';
import { COMMENT_COPY, CommentsContext, type CommentCounts, type CommentsActions } from './comments';
import { HeartBurst, likeBuzz } from './HeartBurst';
import type { ReactionKind, ReactionsStore } from './reactions';
import { browserShareEnv, gameShareData, offersShareMenu, shareEventData, shareGame, shareNoteFor, type ShareEnv, type ShareNote } from './share';
import { SHARE_COPY, ShareContext, ShareSheet, type ShareRequest } from './ShareSheet';
import { useReactions } from './useReactions';
import { appCounts, createBatchCache, useGameCounts, type CountsCache } from './counts';
import { formatCount } from './creators';
import { useShareNote } from './useShareNote';

/**
 * The card's side rail (step 9's stickers, made real in step 29; v2.0 step 24, `0o76bzy`, the TikTok rail). The rail is
 * ICON-ONLY; since the owner's request of 2026-12-09 in Instagram's order: Like, Comment (for a viewer of 16 and over, on a
 * game whose comments are on), Share (a paper plane), Save, then a smaller More (⋯) that opens Report. Each sticker's word is
 * its accessible name (`aria-label`); no type sits on the game.
 *
 * Like and Save are toggles (`aria-pressed`), optimistic and instant (the local store answers at once, `reactions.ts`), with
 * a small pop of the icon when one turns on (transform only, gone under reduced motion). v1.1 step 3: the real counts from
 * the server's hourly tables under the icons (`counts.ts`; never an invented number). Since 2026-12-09 from the first event,
 * as Instagram writes them (`formatCount`: 999, 1.2K, 3.4M); a count of 0 shows the icon alone. Each toggle is tracked as
 * `like` or `save` (`undo` when taken back).
 *
 * Share (2026-12-09; it replaces step 24's Challenge a friend in Share's place): its count is the game's shares plus the
 * challenges sent (`game_counts`, for every viewer). It opens the Share sheet (`ShareSheet.tsx`: the app's, else the rail's
 * own), which offers the game's link (`share.ts`: the phone's share menu, else a copied link with a polite note; tracked as
 * `share`) and, when the card has a score to beat (`challengeTarget`: this run's score on the result, else the player's best
 * on the game), Challenge a friend (`onChallenge`: a challenge link through Share's route, tracked as `challenge {act: 'sent'}`).
 *
 * Remix (Remix, rethought, the owner's decisions of 2026-12-16): the rail's FIFTH button, after Save, shown and never
 * hidden, the one round in the remix red (`--color-accent`) with its word under it. On every game made in the studio
 * (`catalog/remix.ts` `canRemix`: a Studio game, or a house game built with it): an account goes to the studio's remix screen
 * (`/studio/#/remix/<id>`), a guest is asked to sign in (the same button and name for both: the feed carries no "Sign in" of its own).
 *
 * More (step 24): a disclosure (`aria-expanded`) that opens a small panel beside the rail (Afterglow: the sheet colour) with
 * Report (step 32: the app's report sheet; without the app's sheet the focusable "Coming soon" placeholder). Report is TWO
 * taps from every card (More, then Report).
 * A tap outside, Escape, or the card going into play closes it.
 *
 * v1.1 step 6 (`soctap`): a like that lands bursts a heart around the icon and buzzes a phone briefly (`HeartBurst.tsx`;
 * neither under reduced motion).
 */
export interface SideAction {
  id: 'like' | 'share' | 'save' | 'remix' | 'more';
  label: string;
  Icon: ComponentType;
}

/** v2.0 step 24: the rail's words (the stickers' accessible names). */
export const RAIL_COPY = {
  share: SHARE_COPY.button,
  more: t('More'),
  moreFor: (title: string) => t`More for ${title}`,
  report: t('Report'),
  remix: REMIX_WORDS.button,
  remixFor: t('Remix this game'),
} as const;

/**
 * The rail, in order (Comment joins after Like for a viewer of 16 and over). Since 2026-12-09, Instagram's: Like, Share, Save,
 * More; since 2026-12-16 Remix after Save on a game that can be remixed.
 */
export const SIDE_ACTIONS: readonly SideAction[] = [
  { id: 'like', label: t('Like'), Icon: HeartIcon },
  { id: 'share', label: RAIL_COPY.share, Icon: PlaneIcon },
  { id: 'save', label: t('Save'), Icon: SaveIcon },
  { id: 'remix', label: RAIL_COPY.remix, Icon: RemixIcon },
  { id: 'more', label: RAIL_COPY.more, Icon: MoreIcon },
];

/** The Remix button's way: an account to the studio's remix screen, a guest to Sign in. */
export function remixFrom(id: string, actions: { account: unknown; signIn(): void } | null, assign: (url: string) => void = (url) => window.location.assign(url)): void {
  if (actions && !actions.account) {
    actions.signIn();
    return;
  }
  assign(remixUrl(id));
}

/** A count under a sticker: the number while it is above 0, else none (the icon alone). */
const shownCount = (value: number | null | undefined): number | null => (typeof value === 'number' && value > 0 ? value : null);

export interface ActionRailProps {
  entry: Pick<CatalogEntry, 'id' | 'title' | 'template'> & Partial<Pick<CatalogEntry, 'source' | 'creator' | 'url' | 'build'>> & { creatorHandle?: string | undefined };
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
   * The card's score to beat (2026-12-09, the Share sheet's Challenge a friend): this run's on the result, else the player's
   * best on the game; undefined (or absent) with none yet, and the sheet offers the link alone.
   */
  challengeTarget?: () => number | undefined;
  /** Sends the challenge against that score (straight from the sheet row's tap: Share's route). */
  onChallenge?: (target: number) => void;
  /** Step 32: opens the report sheet for this game (the app's). Without it Report is the "Coming soon" placeholder. */
  onReport?: () => void;
  /** v1.1 step 3: where the real counts come from; the app's cache by default (tests pass theirs). */
  counts?: CountsCache;
  /** v1.1 step 6: no heart burst and no vibration (the card's motion hint); the page's own by default. */
  reducedMotion?: boolean;
  /** v1.1 step 6: comments for a viewer of 16 and over (the app's context by default; null: none, the rail as for a guest). */
  comments?: CommentsActions | null;
  /** v2.0 step 24: the chrome is out of the way (the game plays, a grace, a break): More closes. */
  quiet?: boolean;
  /** Remix: what the Remix button does (the app's way by default, `remixFrom`; tests pass theirs). */
  onRemix?: () => void;
}

type Pops = Record<ReactionKind, number>;


export function ActionRail({ entry, reactions, events, shareEnv, soonId, onNote, challengeTarget, onChallenge, onReport, counts: countsProp, reducedMotion, comments: commentsProp, quiet = false, onRemix }: ActionRailProps) {
  const creators = useContext(CreatorContext);
  const store = useReactions(reactions);
  const counts = useGameCounts(entry.id, countsProp ?? appCounts());
  const fromApp = useContext(CommentsContext);
  const comments = commentsProp === undefined ? fromApp : commentsProp;
  const talk = useCommentCounts(entry.id, comments);
  // A like that lands: the ring around the icon (re-keyed per like) and a short buzz.
  const [burst, setBurst] = useState(0);
  // Bumped when a reaction turns on: the icon re-mounts and pops once (never on mount).
  const [pops, setPops] = useState<Pops>({ like: 0, save: 0 });
  const [ownNote, setOwnNote] = useShareNote();
  const note = onNote ? null : ownNote;
  const setNote = onNote ?? setOwnNote;
  const sharing = useRef(false);
  const context = { game: entry.id, template: entry.template };
  // 2026-12-09: the Share sheet, the app's (it holds the sheets), else the rail's own (tests, dev routes).
  const openShare = useContext(ShareContext);
  const [ownSheet, setOwnSheet] = useState<ShareRequest | null>(null);
  // v2.0 step 24: More's sticker (Report; branch app-without-engine: Remix went with Studio).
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

  /** Share's route (step 29): the game's link (the sheet's first row). */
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
  /** The rail's Share: the sheet, with Challenge a friend when the card has a score to beat. */
  const openSheet = () => {
    if (sharing.current) return; // the phone's share menu is already open for this card
    const env = shareEnv ?? browserShareEnv();
    const target = onChallenge ? challengeTarget?.() : undefined;
    const request: ShareRequest = {
      title: entry.title,
      native: offersShareMenu(env, gameShareData(entry)),
      share,
      ...(target === undefined || !onChallenge ? {} : { challenge: { score: target, send: () => onChallenge(target) } }),
    };
    if (openShare) openShare(request);
    else setOwnSheet(request);
  };

  // 2026-12-09: every count from the first event, the number only while it is above 0. Shares (plus challenges sent) come
  // with the likes for every viewer; from a server without that migration, the comment counts' (an adult's) as before.
  const shares = shownCount(counts?.shares ?? (comments ? talk?.shares : null));
  const said = shownCount(talk?.comments);
  const items: Array<{ key: string; node: ReactNode }> = [];
  for (const { id, label, Icon } of SIDE_ACTIONS) {
    if (id === 'like' || id === 'save') {
      const on = store.has(id, entry.id);
      const shown = shownCount(counts ? (id === 'like' ? counts.likes : counts.saves) : null);
      items.push({
        key: id,
        node: (
          <button
            type="button"
            className="rail__btn"
            aria-pressed={on}
            aria-label={shown === null ? label : `${label}, ${id === 'like' ? tn(shown, '{n} likes', '{n} likes') : tn(shown, '{n} saves', '{n} saves')}`}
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
              aria-label={said === null ? COMMENT_COPY.button : `${COMMENT_COPY.button}, ${tn(said, '{n} comment', '{n} comments')}`}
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
    if (id === 'remix') {
      // Remix, rethought: the fifth button, in red, its word under it; only on a game made in the studio.
      if (!canRemix(entry)) continue;
      items.push({
        key: id,
        node: (
          <button
            type="button"
            className="rail__btn rail__btn--remix"
            aria-label={RAIL_COPY.remixFor}
            data-action={id}
            data-testid="rail-remix"
            onClick={() => (onRemix ? onRemix() : remixFrom(entry.id, creators))}
          >
            <span className="rail__icon rail__icon--remix">
              <Icon />
            </span>
            <span className="rail__count rail__word" aria-hidden="true">
              {label}
            </span>
          </button>
        ),
      });
      continue;
    }
    if (id === 'share') {
      items.push({
        key: id,
        node: (
          <button
            type="button"
            className="rail__btn"
            aria-haspopup="dialog"
            aria-label={shares === null ? label : `${label}, ${tn(shares, '{n} share', '{n} shares')}`}
            data-action={id}
            data-count={shares === null ? undefined : shares}
            data-testid="rail-share"
            onClick={openSheet}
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
    // More: Report on a small panel beside the rail (Remix went with Studio, branch app-without-engine).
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
              <MenuBack close={() => setMoreOpen(false)} />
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
      <ul className="card__rail" aria-label={t('Actions')} data-more={moreOpen ? 'open' : undefined}>
        {items.map(({ key, node }) => (
          <li key={key}>{node}</li>
        ))}
      </ul>
      {onNote ? null : <ShareNoteRegion note={note} />}
      {ownSheet ? <ShareSheet request={ownSheet} onClose={() => setOwnSheet(null)} /> : null}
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
