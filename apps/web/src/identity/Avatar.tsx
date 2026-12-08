import type { ReactNode } from 'react';
import { avatarParts, type AvatarGlyph, type AvatarTone } from '@sap/shared';

/**
 * v1.1 step 3: the library avatars, drawn in code (no picture is uploaded for one yet). A glyph on one of Afterglow's
 * four grounds (coral, cyan, green, violet), the glyph in its ink (`currentColor`, AA on its ground): the shared library's
 * tone ids (`@sap/shared` `AVATARS`, append only) map to them here, the colours in `styles/creators.css`
 * (`.avatar--<ground>`). The house account's is the app's mark, a play triangle on the coral. An unknown id (a guest's
 * game) is a plain glass disc.
 */
const GROUNDS: Readonly<Record<AvatarTone, string>> = { pink: 'coral', paper: 'cyan', lime: 'green', ink: 'violet' };

/** The ground a library tone is drawn on (its name for assistive tech too). */
export const avatarGround = (tone: string): string => GROUNDS[tone as AvatarTone] ?? tone;

const GLYPHS: Readonly<Record<AvatarGlyph | 'mark', ReactNode>> = {
  star: <path d="M12 3.2l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.2-5.4 3.2 1.3-6-4.6-4.1 6.1-.6z" />,
  bolt: <path d="M13.5 2.5L5 13.5h6l-1.5 8 8.5-11h-6z" />,
  heart: <path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 4 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.2 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4z" />,
  moon: <path d="M19.5 14.6A8 8 0 1 1 9.4 4.5a6.4 6.4 0 0 0 10.1 10.1z" />,
  drop: <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />,
  leaf: <path d="M4.5 19.5C4.5 10.5 9.5 5 20 4.5c-.5 10.5-6 15.5-15 15.5zm2.1-1.6l7.2-7.2" />,
  note: <path d="M9 17.2a3 3 0 1 1-2-2.8V5.6L19 3.5v10.7a3 3 0 1 1-2-2.8V7.1l-8 1.4z" />,
  flower: (
    <>
      <circle cx="12" cy="6.5" r="3.5" />
      <circle cx="17.5" cy="11" r="3.5" />
      <circle cx="15.4" cy="17.5" r="3.5" />
      <circle cx="8.6" cy="17.5" r="3.5" />
      <circle cx="6.5" cy="11" r="3.5" />
    </>
  ),
  wave: <path d="M2.5 13.5c2.5-3.5 5-3.5 7.5 0s5 3.5 7.5 0c1.4-1.9 2.7-2.7 4-2.8v4c-.8.1-1.6.7-2.4 1.8-3.5 4.7-8.2 4.7-11.7 0-2-2.7-3.4-2.7-4.9-.8z" />,
  diamond: <path d="M12 2.5l8.5 9.5-8.5 9.5-8.5-9.5z" />,
  cloud: <path d="M7 18.5a4.2 4.2 0 0 1-.7-8.4 6 6 0 0 1 11.5-1.1A4.8 4.8 0 0 1 17.5 18.5z" />,
  smile: <path d="M8.5 8a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2zm7 0a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2zM6.6 13.8h10.8a5.4 5.4 0 0 1-10.8 0z" />,
  mark: <path d="M9 6.5v11l9-5.5z" />,
};

export interface AvatarProps {
  /** A library avatar id, the house mark, or none (a plain disc). */
  id: string | null | undefined;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export function Avatar({ id, size = 'sm', className }: AvatarProps) {
  const parts = avatarParts(id);
  return (
    <span className={`avatar avatar--${size} avatar--${parts ? GROUNDS[parts.tone] : 'none'}${className ? ` ${className}` : ''}`} data-avatar={parts ? id : undefined} aria-hidden="true">
      {parts ? (
        <svg viewBox="0 0 24 24" focusable="false">
          {GLYPHS[parts.glyph]}
        </svg>
      ) : null}
    </span>
  );
}
