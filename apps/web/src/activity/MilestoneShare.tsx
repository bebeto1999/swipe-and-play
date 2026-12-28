import { t } from '@sap/shared/i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { APP_NAME, milestoneLine, milestoneNumber, type Milestone } from '@sap/shared';
import { useOwnSheetBack } from '../shell/sheetBack';
import { creatorHref } from '../social/CreatorLine';
import { shareUrl } from '../social/share';
import { makeMilestonePicture, pictureFileName, type MilestonePictureData } from './milestonePicture';

/**
 * Creator milestones (part 4b): the Share sheet of a milestone row, for 16 and over (a younger creator's Share hands on the
 * plain link, no picture with numbers: Activity decides). The primitives' sheet ("Sheets" in design.md): "Share your
 * milestone", the row's words, the picture as it will go (made on the phone: `milestonePicture.ts`), then the one coral
 * action: "Share picture" where the phone's share menu takes files (`navigator.share({files})`: WhatsApp is one of its
 * choices), else "Save picture" (a download) with "Send on WhatsApp" (a wa.me link carrying the words and the game's link)
 * beside it. Cancel, Escape, the phone's Back and the scrim close it. Nothing is sent anywhere by the app itself.
 */
export const MILESTONE_SHARE_COPY = {
  share: t('Share'),
  shareLabel: (line: string) => t`Share: ${line}`,
  title: t('Share your milestone'),
  making: t('Making your picture…'),
  failed: t('The picture couldn’t be made. You can still send the link.'),
  sharePicture: t('Share picture'),
  savePicture: t('Save picture'),
  whatsapp: t('Send on WhatsApp'),
  cancel: t('Cancel'),
  alt: (line: string) => t`Your milestone picture: ${line}`,
} as const;

/** The words that go with the picture or the link, and the link: the game's for plays, the creator's page for followers. */
export function milestoneShareText(milestone: Milestone, handle: string, origin: string = window.location.origin): { text: string; url: string } {
  if (milestone.kind === 'followers') {
    return { text: t`I just reached ${milestoneNumber(milestone.step)} followers on ${APP_NAME}. See my games:`, url: new URL(creatorHref(handle), origin).href };
  }
  return { text: t`My game ${milestone.title ?? ''} just reached ${milestoneNumber(milestone.step)} plays on ${APP_NAME}. Play it:`, url: shareUrl(milestone.game ?? '', origin) };
}

/** WhatsApp's own link with the words and the link filled in (the player picks the chat there). */
export const whatsappHref = (text: string, url: string): string => `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;

/** The phone's file share, when it has one that takes this file. */
export interface FileShareEnv {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
}

export function browserFileShare(nav: Navigator | undefined = typeof navigator === 'undefined' ? undefined : navigator): FileShareEnv {
  return {
    share: typeof nav?.share === 'function' ? (data) => nav.share(data) : undefined,
    canShare: typeof nav?.canShare === 'function' ? (data) => nav.canShare(data) : undefined,
  };
}

/** Whether the share menu takes the picture as a file. */
export function sharesFiles(env: FileShareEnv, file: File): boolean {
  try {
    return Boolean(env.share && env.canShare?.({ files: [file] }));
  } catch {
    return false;
  }
}

export interface MilestoneShareSheetProps {
  data: MilestonePictureData;
  onClose: () => void;
  /** A picture went to the share menu (Activity counts a game's like a share). */
  onShared?: () => void;
  /** Tests pass theirs. */
  env?: FileShareEnv;
  make?: (data: MilestonePictureData) => Promise<Blob>;
}

type Picture = { status: 'making' } | { status: 'failed' } | { status: 'ready'; file: File; url: string };

export function MilestoneShareSheet({ data, onClose, onShared, env: envProp, make = makeMilestonePicture }: MilestoneShareSheetProps) {
  const titleId = useId();
  const leadId = useId();
  const [env] = useState(() => envProp ?? browserFileShare());
  const [picture, setPicture] = useState<Picture>({ status: 'making' });
  const close = useRef(onClose);
  close.current = onClose;
  useOwnSheetBack(() => close.current());
  const first = useRef<HTMLButtonElement>(null);
  const [opener] = useState(() => (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null));
  const line = milestoneLine(data.milestone);
  const { text, url } = milestoneShareText(data.milestone, data.handle);

  // The picture, made once the sheet is up (its object URL let go when the sheet closes).
  useEffect(() => {
    let live = true;
    let made: string | null = null;
    make(data)
      .then((blob) => {
        if (!live) return;
        const file = new File([blob], pictureFileName(data.milestone), { type: 'image/png' });
        made = URL.createObjectURL(blob);
        setPicture({ status: 'ready', file, url: made });
      })
      .catch(() => {
        if (live) setPicture({ status: 'failed' });
      });
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [data, make]);

  useEffect(() => {
    first.current?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  // Keys stop at the sheet; Escape closes it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const ready = picture.status === 'ready' ? picture : null;
  const files = ready ? sharesFiles(env, ready.file) : false;
  const sharePicture = () => {
    if (!ready || !env.share) return;
    // Straight from the tap: the share menu needs the tap's activation (the picture is made already).
    env
      .share({ files: [ready.file], text: `${text} ${url}` })
      .then(() => {
        onShared?.();
        close.current();
      })
      .catch(() => undefined);
  };

  return (
    <div
      className="sheet"
      data-testid="milestone-sheet"
      onClick={(event) => {
        if (event.target === event.currentTarget) close.current();
      }}
    >
      <section className="sheet__panel milestone-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={leadId}>
        <h2 className="sheet__title" id={titleId}>
          {MILESTONE_SHARE_COPY.title}
        </h2>
        <p className="sheet__lead" id={leadId}>
          {line}
        </p>
        <div className="milestone-sheet__picture" data-status={picture.status}>
          {ready ? (
            <img className="milestone-sheet__img" src={ready.url} alt={MILESTONE_SHARE_COPY.alt(line)} data-testid="milestone-picture" />
          ) : (
            <p className="milestone-sheet__note" role="status">
              {picture.status === 'failed' ? MILESTONE_SHARE_COPY.failed : MILESTONE_SHARE_COPY.making}
            </p>
          )}
        </div>
        <div className="milestone-sheet__actions">
          {files ? (
            <button ref={first} type="button" className="btn btn--primary" data-testid="milestone-share-picture" onClick={sharePicture}>
              {MILESTONE_SHARE_COPY.sharePicture}
            </button>
          ) : (
            <>
              {ready ? (
                <a className="btn btn--primary" href={ready.url} download={ready.file.name} data-testid="milestone-save">
                  {MILESTONE_SHARE_COPY.savePicture}
                </a>
              ) : null}
              <a className="btn btn--ghost" href={whatsappHref(text, url)} target="_blank" rel="noopener noreferrer" data-testid="milestone-whatsapp">
                {MILESTONE_SHARE_COPY.whatsapp}
              </a>
            </>
          )}
          <button ref={files ? undefined : first} type="button" className="btn btn--ghost sheet__back" data-testid="milestone-cancel" onClick={() => close.current()}>
            {MILESTONE_SHARE_COPY.cancel}
          </button>
        </div>
      </section>
    </div>
  );
}
