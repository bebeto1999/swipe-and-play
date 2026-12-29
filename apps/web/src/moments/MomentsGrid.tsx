import { t } from '@sap/shared/i18n';
import { useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { momentReportTarget } from '@sap/shared/moments';
import type { CatalogEntry } from '../catalog/catalog';
import { MomentPost, MOMENT_POST_COPY, momentWatchId } from '../home/MomentPost';
import { MediaWatchContext, type MediaWatch } from '../home/PostMedia';
import { mediaCrossOrigin, mediaKeyUrl } from '../media/media';
import { appReports, creatorReportTarget, type ReportsStore } from '../moderation/reports';
import { useReports } from '../moderation/useReports';
import { SheetBackContext, useOwnSheetBack } from '../shell/sheetBack';
import { MomentsContext, type MomentActions } from './offer';
import type { MomentView } from './momentSource';

/**
 * Part 6: the "Moments" tab on a player's page (their own profile and anyone's creator page): their live moments, newest
 * first, as a grid of posters three a row (`player_moments`, which leaves out what the viewer reported; this device's
 * reports leave at once too). A tap opens the moment in a sheet, drawn as Home's post (the video plays there with its
 * sound; Save data: the poster until tapped), with Play, Like, Share, and Delete on the player's own.
 */
export const MOMENTS_TAB = t('Moments');
/** Over one's own grid, and alone while it is empty: what the tab is and how a run gets there. */
export const MOMENTS_ABOUT_OWN = t('Your great runs, shared to Home. They stay here until you delete them.');
export const MOMENTS_EMPTY_OWN = t('After a great run, tap “Share my run” on the result screen. It goes to Home and stays here.');
export const MOMENTS_EMPTY = t('No moments yet.');
export const MOMENTS_LOADING = t('Finding moments…');
/** The read failed: not the same as having none (2026-12-28). */
export const MOMENTS_FAILED = t('The moments didn’t load.');
export const MOMENTS_AGAIN = t('Try again');
export const MOMENTS_CLOSE = t('Close');

export interface MomentsGridProps {
  handle: string;
  /** The games the app has (a moment's Play opens its game). */
  games: readonly CatalogEntry[];
  own: boolean;
  onPlay: (entry: CatalogEntry) => void;
  moments?: MomentActions | null;
  reports?: ReportsStore;
  now?: () => number;
}

export function MomentsGrid({ handle, games, own, onPlay, moments: momentsProp, reports: reportsProp, now = Date.now }: MomentsGridProps) {
  const fromApp = useContext(MomentsContext);
  const moments = momentsProp === undefined ? fromApp : momentsProp;
  const reports = useReports(reportsProp ?? appReports());
  const sheetBack = useContext(SheetBackContext);
  const [list, setList] = useState<MomentView[] | 'failed' | null>(null);
  const [open, setOpen] = useState<MomentView | null>(null);
  const [tick, setTick] = useState(0);
  const byId = useMemo(() => new Map(games.map((entry) => [entry.id, entry])), [games]);

  useEffect(() => {
    if (!moments) return;
    let on = true;
    moments.source
      .player(handle)
      .then((answer) => {
        if (on) setList(answer ?? 'failed');
      })
      .catch(() => {
        if (on) setList('failed');
      });
    return () => {
      on = false;
    };
  }, [moments, handle, tick]);

  const hidden = new Set(reports.hidden().map(({ game }) => game));
  const shown = (Array.isArray(list) ? list : []).filter((moment) => !hidden.has(momentReportTarget(moment.id)) && !hidden.has(creatorReportTarget(moment.player.handle)));

  if (!moments) return null;
  if (list === null) return <p className="profile__panel-empty">{MOMENTS_LOADING}</p>;
  if (list === 'failed') {
    return (
      <div className="profile__panel-empty moments-grid__failed" role="alert" data-testid="moments-failed">
        <p>{MOMENTS_FAILED}</p>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => {
            setList(null);
            setTick((n) => n + 1);
          }}
        >
          {MOMENTS_AGAIN}
        </button>
      </div>
    );
  }
  return (
    <>
      {own && shown.length ? (
        <p className="moments-grid__about" data-testid="moments-about">
          {MOMENTS_ABOUT_OWN}
        </p>
      ) : null}
      {shown.length ? (
        <ol className="profile__grid moments-grid" role="list" data-testid="moments-grid">
          {shown.map((moment) => (
            <li key={moment.id} className="profile__cell" data-moment={moment.id}>
              <button type="button" className="moments-grid__tile" aria-haspopup="dialog" aria-label={MOMENT_POST_COPY.video(moment.player.handle, moment.title)} onClick={() => setOpen(moment)} data-testid="moment-tile">
                <img className="moments-grid__poster" src={mediaKeyUrl(moment.poster)} crossOrigin={mediaCrossOrigin(mediaKeyUrl(moment.poster))} alt="" loading="lazy" decoding="async" draggable={false} />
                <span className="moments-grid__title" aria-hidden="true">
                  {moment.title}
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="profile__panel-empty" data-testid="moments-empty">
          {own ? MOMENTS_EMPTY_OWN : MOMENTS_EMPTY}
        </p>
      )}
      {open ? (
        <MomentViewer
          moment={open}
          entry={byId.get(open.game)}
          now={now()}
          moments={moments}
          onPlay={(entry) => {
            setOpen(null);
            // The game is an entry of the history too: it opens once the sheet's is gone.
            if (sheetBack) sheetBack.leave(() => onPlay(entry));
            else onPlay(entry);
          }}
          onClose={() => {
            setOpen(null);
            // A like, or a delete, is the server's now: the grid reads again.
            setTick((n) => n + 1);
          }}
        />
      ) : null}
    </>
  );
}

/** One moment in a sheet, as Home's post, its video playing (the one on screen). */
export function MomentViewer({ moment, entry, now, moments, onPlay, onClose }: { moment: MomentView; entry?: CatalogEntry; now: number; moments: MomentActions; onPlay: (entry: CatalogEntry) => void; onClose: () => void }) {
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useOwnSheetBack(() => close.current());
  const closeButton = useRef<HTMLButtonElement>(null);
  const watch = useMemo<MediaWatch>(() => ({ observe: () => () => undefined, active: momentWatchId(moment.id), motion: true }), [moment.id]);
  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const sheet = (
    <div
      className="sheet moment-viewer"
      data-testid="moment-viewer"
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) close.current();
      }}
    >
      <section className="sheet__panel moment-viewer__panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 className="visually-hidden" id={titleId}>
          {MOMENT_POST_COPY.video(moment.player.handle, moment.title)}
        </h2>
        <MediaWatchContext.Provider value={watch}>
          <MomentPost moment={moment} entry={entry} now={now} onPlay={onPlay} moments={moments} />
        </MediaWatchContext.Provider>
        <button ref={closeButton} type="button" className="btn btn--ghost sheet__back" onClick={() => close.current()}>
          {MOMENTS_CLOSE}
        </button>
      </section>
    </div>
  );
  return createPortal(sheet, document.body);
}
