import { t } from '@sap/shared/i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { PROFILE_BIO_MAX, PROFILE_NAME_MAX, bioProblems, profileNameProblems, profileTextLength, profileTextProblemLine, tidyBio, tidyProfileName } from '@sap/shared';
import { LockIcon } from '../feed/icons';
import { preparePhoto } from './photoPrep';
import { profileChanged, type PhotoProblem, type ProfileSource, type SaveTextProblem } from './profileData';

/**
 * The Edit profile sheet's own fields (the Instagram-style profile, 2026-12-09), under the handle and the avatar the sheet
 * already had (`identity/CreatorIdentitySheet.tsx`):
 *
 * - The photo (16 and over): Take a photo (the camera) or Choose a photo (the library); the picture is cut to its middle
 *   square and made small on the device (`photoPrep.ts`), shown, and sent only on "Use this photo": the photo check screens it
 *   (as every picture), then it is the profile photo. The verdict is said calmly under it. Remove photo takes it off the page.
 * - The name (16 and over), up to 30 characters, and the bio (everyone), up to 150 characters on four lines, each with its
 *   counter; the rule is `@sap/shared` profiles.ts, checked as the player types; the words are checked on Save, on the server.
 * - 13 to 15: the bio only, and one lock line on the rest.
 */
export const EDIT_PROFILE_TITLE = t('Edit profile');
export const EDIT_PROFILE_LINE = t('Your photo, name and bio show on your page. Your handle and avatar show on your games.');
/** 13 to 15: the bio is theirs; the photo and the name wait. */
export const EDIT_PROFILE_LINE_TEEN = t('Your bio shows on your page. Your handle and avatar show on your games.');
export const PHOTO_LABEL = t('Photo');
export const NAME_LABEL = t('Name');
export const BIO_LABEL = t('Bio');
export const PROFILE_TEEN_LOCK = t('A photo and your name open at 16.');
export const PHOTO_COPY = {
  take: t('Take a photo'),
  pick: t('Choose a photo'),
  use: t('Use this photo'),
  cancel: t('Cancel'),
  remove: t('Remove photo'),
  preparing: t('Getting your photo ready'),
  checking: t('Checking your photo'),
  saved: t('Your photo is on your page.'),
  removed: t('Your photo is off your page.'),
  ready: t('This is how it will look. Every photo is checked before it shows.'),
} as const;
export const PHOTO_PROBLEMS: Readonly<Record<PhotoProblem | 'too-small', string>> = {
  refused: t('This photo can’t be used. Try another one.'),
  'too-big': t('That picture didn’t work. Try another one.'),
  'too-small': t('That picture is too small. Try another one.'),
  'not-a-picture': t('That file isn’t a picture we can use. Try another one.'),
  limit: t('That’s enough photos for today. Try again tomorrow.'),
  'not-allowed': t('Photos are for players of 16 and over.'),
  session: t('Sign in again to change your photo.'),
  unavailable: t('Couldn’t check your photo right now. Try again in a moment.'),
  offline: t('Couldn’t check your photo right now. Try again in a moment.'),
};
export const TEXT_PROBLEMS: Readonly<Record<SaveTextProblem, string>> = {
  refused: t('That can’t be used. Change it and try again.'),
  limit: t('That’s enough changes for today. Try again tomorrow.'),
  'not-allowed': t('A name is for players of 16 and over.'),
  fields: t('Check your name and bio and try again.'),
  session: t('Sign in again to save your profile.'),
  unavailable: t('Couldn’t save it right now. Try again in a moment.'),
  offline: t('Couldn’t save it. Check your connection and try again.'),
};
export const NAME_REFUSED = t('That name can’t be used. Try another.');
export const BIO_REFUSED = t('That bio can’t be used. Change it and try again.');

type PhotoState =
  | { kind: 'idle' }
  | { kind: 'preparing' }
  | { kind: 'pending'; blob: Blob; url: string }
  | { kind: 'checking'; url: string }
  | { kind: 'saved' }
  | { kind: 'removed' }
  | { kind: 'problem'; problem: PhotoProblem | 'too-small' };

export interface PhotoFieldProps {
  source: ProfileSource;
  /** The photo's key on the page now. */
  photo: string | null;
  disabled?: boolean;
}

const objectUrl = (blob: Blob): string => (typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : '');
const revoke = (url: string) => {
  if (url && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
};

/** The photo row: the face, Take a photo, Choose a photo, Remove photo; a picked picture waits for "Use this photo". */
export function PhotoField({ source, photo, disabled = false }: PhotoFieldProps) {
  const labelId = useId();
  const [state, setState] = useState<PhotoState>({ kind: 'idle' });
  const [current, setCurrent] = useState<string | null>(photo);
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const shown = state.kind === 'pending' || state.kind === 'checking' ? state.url : null;
  useEffect(() => setCurrent(photo), [photo]);
  useEffect(() => () => {
    if (shown) revoke(shown);
  }, [shown]);

  const busy = disabled || state.kind === 'preparing' || state.kind === 'checking';
  const pick = async (input: HTMLInputElement | null) => {
    const file = input?.files?.[0];
    if (input) input.value = '';
    if (!file) return;
    setState({ kind: 'preparing' });
    const prepared = await preparePhoto(file);
    if (!prepared.ok) {
      setState({ kind: 'problem', problem: prepared.problem });
      return;
    }
    setState({ kind: 'pending', blob: prepared.blob, url: objectUrl(prepared.blob) });
  };
  const use = async () => {
    if (state.kind !== 'pending') return;
    const { blob, url } = state;
    setState({ kind: 'checking', url });
    const result = await source.setPhoto(blob);
    if (result.ok) {
      setCurrent(result.key);
      setState({ kind: 'saved' });
      profileChanged();
      return;
    }
    setState({ kind: 'problem', problem: result.problem });
  };
  const remove = async () => {
    setState({ kind: 'checking', url: '' });
    if (await source.clearPhoto()) {
      setCurrent(null);
      setState({ kind: 'removed' });
      profileChanged();
      return;
    }
    setState({ kind: 'problem', problem: 'unavailable' });
  };

  const line =
    state.kind === 'preparing'
      ? PHOTO_COPY.preparing
      : state.kind === 'pending'
        ? PHOTO_COPY.ready
        : state.kind === 'checking'
          ? PHOTO_COPY.checking
          : state.kind === 'saved'
            ? PHOTO_COPY.saved
            : state.kind === 'removed'
              ? PHOTO_COPY.removed
              : state.kind === 'problem'
                ? PHOTO_PROBLEMS[state.problem]
                : '';
  return (
    <div className="edit-photo" role="group" aria-labelledby={labelId} data-testid="edit-photo" data-state={state.kind}>
      <p className="identity__label" id={labelId}>
        {PHOTO_LABEL}
      </p>
      <div className="edit-photo__row">
        {/* The sheet's head already shows the face on the page now: here only a picked picture, before it is used. */}
        {shown ? (
          <span className="edit-photo__face">
            <img className="avatar avatar--lg face__photo" src={shown} alt="" aria-hidden="true" data-face="picked" />
          </span>
        ) : null}
        <div className="edit-photo__actions">
          {state.kind === 'pending' || state.kind === 'checking' ? (
            <>
              <button type="button" className="btn edit-photo__btn" data-testid="photo-use" aria-disabled={busy ? 'true' : undefined} onClick={() => void (busy ? undefined : use())}>
                {PHOTO_COPY.use}
              </button>
              <button type="button" className="btn btn--ghost edit-photo__btn" data-testid="photo-cancel" disabled={busy} onClick={() => setState({ kind: 'idle' })}>
                {PHOTO_COPY.cancel}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn edit-photo__btn" data-testid="photo-take" disabled={busy} onClick={() => camera.current?.click()}>
                {PHOTO_COPY.take}
              </button>
              <button type="button" className="btn edit-photo__btn" data-testid="photo-pick" disabled={busy} onClick={() => library.current?.click()}>
                {PHOTO_COPY.pick}
              </button>
              {current ? (
                <button type="button" className="btn btn--ghost edit-photo__btn" data-testid="photo-remove" disabled={busy} onClick={() => void remove()}>
                  {PHOTO_COPY.remove}
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
      <input ref={camera} className="visually-hidden" type="file" accept="image/*" capture="user" tabIndex={-1} aria-hidden="true" data-testid="photo-camera" onChange={(event) => void pick(event.currentTarget)} />
      <input ref={library} className="visually-hidden" type="file" accept="image/*" tabIndex={-1} aria-hidden="true" data-testid="photo-file" onChange={(event) => void pick(event.currentTarget)} />
      <p className={state.kind === 'problem' ? 'edit-photo__line edit-photo__line--problem' : 'edit-photo__line'} aria-live="polite" data-testid="photo-status">
        {line}
      </p>
    </div>
  );
}

export interface TextFieldsProps {
  adult: boolean;
  name: string;
  bio: string;
  onName: (value: string) => void;
  onBio: (value: string) => void;
  /** The server's refusal of the last save, by field. */
  refused: { field?: 'name' | 'bio'; message?: string } | null;
  disabled?: boolean;
}

/** The first problem of a typed name or bio as the player reads it, or null. */
export function typedProblem(field: 'name' | 'bio', raw: string): string | null {
  const text = field === 'name' ? tidyProfileName(raw) : tidyBio(raw);
  const first = (field === 'name' ? profileNameProblems(text) : bioProblems(text))[0];
  return first ? profileTextProblemLine(field, first) : null;
}

/** The name (16 and over) and the bio with their counters and problems; 13 to 15 see the lock line. */
export function ProfileTextFields({ adult, name, bio, onName, onBio, refused, disabled = false }: TextFieldsProps) {
  const nameId = useId();
  const nameLine = useId();
  const bioId = useId();
  const bioLine = useId();
  const nameProblem = typedProblem('name', name) ?? (refused?.field === 'name' ? (refused.message ?? NAME_REFUSED) : null);
  const bioProblem = typedProblem('bio', bio) ?? (refused?.field === 'bio' ? BIO_REFUSED : null);
  return (
    <div className="edit-texts">
      {adult ? (
        <div className="edit-field">
          <label className="identity__label" htmlFor={nameId}>
            {NAME_LABEL}
          </label>
          <input
            id={nameId}
            className="edit-field__input"
            data-testid="name-input"
            value={name}
            maxLength={PROFILE_NAME_MAX + 10}
            autoComplete="name"
            disabled={disabled}
            aria-invalid={nameProblem ? true : undefined}
            aria-describedby={nameLine}
            onChange={(event) => onName(event.target.value)}
          />
          <p className={nameProblem ? 'edit-field__line edit-field__line--problem' : 'edit-field__line'} id={nameLine} data-testid="name-problem" aria-live="polite">
            <span>{nameProblem ?? ''}</span>
            <span className="edit-field__count">
              {profileTextLength(tidyProfileName(name))}/{PROFILE_NAME_MAX}
            </span>
          </p>
        </div>
      ) : (
        <p className="profile__lock edit-texts__lock" data-testid="edit-teen-lock">
          <LockIcon width={16} height={16} />
          {PROFILE_TEEN_LOCK}
        </p>
      )}
      <div className="edit-field">
        <label className="identity__label" htmlFor={bioId}>
          {BIO_LABEL}
        </label>
        <textarea
          id={bioId}
          className="edit-field__input edit-field__input--bio"
          data-testid="bio-input"
          value={bio}
          rows={3}
          maxLength={PROFILE_BIO_MAX + 40}
          disabled={disabled}
          aria-invalid={bioProblem ? true : undefined}
          aria-describedby={bioLine}
          onChange={(event) => onBio(event.target.value)}
        />
        <p className={bioProblem ? 'edit-field__line edit-field__line--problem' : 'edit-field__line'} id={bioLine} data-testid="bio-problem" aria-live="polite">
          <span>{bioProblem ?? ''}</span>
          <span className="edit-field__count">
            {profileTextLength(tidyBio(bio))}/{PROFILE_BIO_MAX}
          </span>
        </p>
      </div>
    </div>
  );
}
