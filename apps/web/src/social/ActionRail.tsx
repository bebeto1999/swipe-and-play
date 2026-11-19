import { useRef, useState, type ComponentType } from 'react';
import { flag } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import type { Tracker } from '../events/track';
import { FlagIcon, HeartIcon, SaveIcon, ShareIcon } from '../feed/icons';
import type { ReactionKind, ReactionsStore } from './reactions';
import { browserShareEnv, shareEventData, shareGame, shareNoteFor, type ShareEnv, type ShareNote } from './share';
import { useReactions } from './useReactions';
import { appCounts, useGameCounts, type CountsCache } from './counts';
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
  entry: Pick<CatalogEntry, 'id' | 'title' | 'template'>;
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
}

type Pops = Record<ReactionKind, number>;

export function ActionRail({ entry, reactions, events, shareEnv, soonId, onNote, onReport, counts: countsProp }: ActionRailProps) {
  const store = useReactions(reactions);
  const counts = useGameCounts(entry.id, countsProp ?? appCounts());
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
            return (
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
                  </span>
                  <span className={shown === null ? undefined : 'rail__count'}>{shown === null ? label : formatCount(shown)}</span>
                </button>
              </li>
            );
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
            return (
              <li key={id}>
                <button type="button" className="rail__btn" data-action={id} onClick={share}>
                  <span className="rail__icon">
                    <Icon />
                  </span>
                  <span>{label}</span>
                </button>
              </li>
            );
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

/** The share note: always in the DOM (a polite live region announces what appears in it), a white sticker while it has something to say. */
export function ShareNoteRegion({ note }: { note: ShareNote | null }) {
  return (
    <p className="card__toast" aria-live="polite" data-testid="share-note">
      {note ? <span className="card__note">{note.text}</span> : null}
    </p>
  );
}
