import { useState } from 'react';
import { mediaCrossOrigin } from '../media/media';
import { profilePhotoUrl } from '../profile/profileData';
import { Avatar, type AvatarProps } from './Avatar';

/**
 * A player's face (the Instagram-style profile, 2026-12-09): their screened photo when they are 16 or over and have one, else
 * the drawn avatar, at the Avatar's sizes (sm 28, md 44, lg 72, xl 84). A photo that does not load falls back to the drawing.
 * Decorative like the Avatar (the name beside it says who): `aria-hidden`.
 *
 * Drop-in for the drawn avatar wherever a player shows (the record holder, the comment sheet's faces): `adult` must be the
 * server's word for that player (a teen's page never sends a photo; the prop keeps a stray one off too).
 */
export interface FaceProps extends AvatarProps {
  /** The photo's key (`photos/<id>/<sha256>.<ext>`), or none. */
  photo?: string | null;
  /** The player is 16 or over: only then does a photo show. */
  adult?: boolean;
}

export function Face({ id, photo, adult = false, size = 'sm', className }: FaceProps) {
  const url = adult ? profilePhotoUrl(photo) : null;
  const [failed, setFailed] = useState<string | null>(null);
  if (url && failed !== url) {
    return (
      <img
        key={url}
        className={`avatar avatar--${size} face__photo${className ? ` ${className}` : ''}`}
        src={url}
        crossOrigin={mediaCrossOrigin(url)}
        alt=""
        aria-hidden="true"
        decoding="async"
        draggable={false}
        data-face="photo"
        onError={() => setFailed(url)}
      />
    );
  }
  return <Avatar id={id} size={size} className={className} />;
}
