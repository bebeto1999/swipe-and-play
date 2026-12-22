import { t } from '@sap/shared/i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { AVATARS, HANDLE_MAX, HANDLE_PROBLEM_WORDS, defaultAvatar, handleProblem, normalizeHandle, type HandleProblem } from '@sap/shared';
import type { SocialSource } from '../social/creators';
import type { Accounts } from './account';
import { Avatar, avatarGround } from './Avatar';
import { Face } from './Face';
import { useAccount } from './useAccount';
import { useSheetViewport } from '../shell/keyboard';
import { EDIT_PROFILE_LINE, EDIT_PROFILE_LINE_TEEN, EDIT_PROFILE_TITLE, PhotoField, ProfileTextFields, TEXT_PROBLEMS, typedProblem } from '../profile/EditProfileFields';
import { profileChanged, type ProfileSource, type SaveTextProblem } from '../profile/profileData';
import { useMyProfile } from '../profile/useMyProfile';
import { tidyBio, tidyProfileName } from '@sap/shared';

/**
 * v1.1 step 3: an account's creator identity, a handle and a library avatar, picked right after its first
 * sign-in (the app opens this sheet then) and changed later from the profile (Edit profile). Afterglow's sheet (the
 * raised panel from the foot with its grabber, over the scrim; modal, keys stop here, Escape and the scrim close it): the
 * preview, the handle in a glass field with its "@", the avatars as a radio group of rounds (the picked one ringed in the
 * light text), the coral Save and a quiet Not now. The
 * handle's rules are `@sap/shared`'s (`handleProblem`, the server's own `private.handle_issue`); a taken
 * handle is the server's to say (`check_handle` as the player types, `set_creator_identity` on Save).
 * Avatars come from the library only, for every age. Guests never see it (they have no handle). Without a server (dev and
 * lint builds, the e2e) Save keeps the pick on this device only.
 *
 * The Instagram-style profile (2026-12-09): with the profile's source (`profile`), the sheet is "Edit profile" once a handle
 * is picked, and carries the photo (16 and over), the name (16 and over) and the bio (everyone) above the handle and the
 * avatar (`profile/EditProfileFields.tsx`). Save writes the handle and avatar when they changed, then the name and bio through
 * the filter when they changed; a refusal keeps the sheet open on the field it names. The photo saves on its own button.
 */
export const IDENTITY_TITLE = t('Pick your handle');
export const IDENTITY_LINE = t('Your handle and avatar show on your games and your creator page.');
export const HANDLE_LABEL = t('Handle');
export const HANDLE_HINT = t('Lower-case letters, numbers and underscores.');
export const AVATAR_LABEL = t('Avatar');
export const IDENTITY_SAVE = t('Save');
export const IDENTITY_SAVING = t('Saving');
export const IDENTITY_LATER = t('Not now');
export const IDENTITY_FAILED = t('Couldn’t save it. Check your connection and try again.');
export const IDENTITY_ACCOUNT_ONLY = t('Handles are for signed-in players.');
export const AVATAR_NAMES: Readonly<Record<string, string>> = {
  star: t('Star'),
  bolt: t('Bolt'),
  heart: t('Heart'),
  moon: t('Moon'),
  drop: t('Drop'),
  leaf: t('Leaf'),
  note: t('Note'),
  flower: t('Flower'),
  wave: t('Wave'),
  diamond: t('Diamond'),
  cloud: t('Cloud'),
  smile: t('Smile'),
};

/** An avatar's name for assistive tech ("Star, coral": the ground it is drawn on). */
export const avatarName = (id: string): string => {
  const [glyph = '', tone = ''] = id.split('-');
  return `${AVATAR_NAMES[glyph] ?? glyph}, ${avatarGround(tone)}`;
};

export interface AvatarPickerProps {
  value: string;
  onChange: (id: string) => void;
  labelledBy: string;
  disabled?: boolean;
}

/** The twelve library avatars as one radio group (arrow keys move the pick, like native radios). */
export function AvatarPicker({ value, onChange, labelledBy, disabled = false }: AvatarPickerProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const move = (from: number, step: number) => {
    const next = (from + step + AVATARS.length) % AVATARS.length;
    const id = AVATARS[next];
    if (!id) return;
    onChange(id);
    refs.current[next]?.focus();
  };
  return (
    <div className="avatar-picker" role="radiogroup" aria-labelledby={labelledBy} data-testid="avatar-picker">
      {AVATARS.map((id, i) => (
        <button
          key={id}
          ref={(node) => {
            refs.current[i] = node;
          }}
          type="button"
          role="radio"
          className="avatar-picker__choice"
          aria-checked={id === value}
          aria-label={avatarName(id)}
          tabIndex={id === value ? 0 : -1}
          data-avatar={id}
          disabled={disabled}
          onClick={() => onChange(id)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
              event.preventDefault();
              move(i, 1);
            } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
              event.preventDefault();
              move(i, -1);
            }
          }}
        >
          <Avatar id={id} size="md" />
        </button>
      ))}
    </div>
  );
}

export interface HandlePickerProps {
  value: string;
  onChange: (value: string) => void;
  /** The problem to show under the field (the rules', or the server's "taken"), if any. */
  problem: HandleProblem | 'taken' | null;
  inputId: string;
  problemId: string;
  disabled?: boolean;
}

/** The handle field: an "@" in front, what the player types normalized as they go, the problem under it. */
export function HandlePicker({ value, onChange, problem, inputId, problemId, disabled = false }: HandlePickerProps) {
  return (
    <div className="handle-picker">
      <label className="handle-picker__label" htmlFor={inputId}>
        {HANDLE_LABEL}
      </label>
      <div className="handle-picker__field" data-invalid={problem ? 'true' : undefined}>
        <span className="handle-picker__at" aria-hidden="true">
          @
        </span>
        <input
          id={inputId}
          className="handle-picker__input"
          data-testid="handle-input"
          value={value}
          maxLength={HANDLE_MAX + 4}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problemId}
          onChange={(event) => onChange(normalizeHandle(event.target.value))}
        />
      </div>
      <p className={problem ? 'handle-picker__problem' : 'handle-picker__hint'} id={problemId} data-testid="handle-problem" aria-live="polite">
        {problem ? HANDLE_PROBLEM_WORDS[problem] : HANDLE_HINT}
      </p>
    </div>
  );
}

export interface CreatorIdentitySheetProps {
  accounts: Accounts;
  /** The server (null: keep the pick on this device only). */
  social: SocialSource | null;
  onClose: () => void;
  /** How long typing waits before asking whether the handle is free. */
  checkMs?: number;
  /** 2026-12-09: the profile's photo, name and bio (null: the handle and avatar only, as before). */
  profile?: ProfileSource | null;
}

export function CreatorIdentitySheet({ accounts: accountsProp, social, onClose, checkMs = 400, profile = null }: CreatorIdentitySheetProps) {
  // 2026-12-09: the sheet stays above a phone's keyboard while its field has it (shell/keyboard.ts).
  const viewport = useSheetViewport();
  const accounts = useAccount(accountsProp);
  const view = accounts.view();
  const account = view.kind === 'account' ? view : null;
  const titleId = useId();
  const bodyId = useId();
  const inputId = useId();
  const problemId = useId();
  const avatarLabelId = useId();
  const input = useRef<HTMLInputElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  const [handle, setHandle] = useState(() => account?.handle ?? '');
  const [avatar, setAvatar] = useState(() => account?.avatar ?? defaultAvatar(account?.id ?? 'guest'));
  const [shown, setShown] = useState<HandleProblem | 'taken' | null>(null);
  const [taken, setTaken] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'failed'>('idle');
  const saving = status === 'saving';
  // 2026-12-09: the page's photo, name and bio (as the server keeps them); a field the player has not touched shows the kept value.
  const mine = useMyProfile(profile, account?.id ?? null);
  const adult = mine ? mine.adult : account?.band === 'adult';
  const [typedName, setTypedName] = useState<string | null>(null);
  const [typedBio, setTypedBio] = useState<string | null>(null);
  const name = typedName ?? mine?.displayName ?? '';
  const bio = typedBio ?? mine?.bio ?? '';
  const [refused, setRefused] = useState<{ field?: 'name' | 'bio'; message?: string } | null>(null);
  const [textProblem, setTextProblem] = useState<SaveTextProblem | null>(null);
  const editing = profile !== null && Boolean(account?.handle);

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  // Keys stop at the sheet (the feed and the cards under it never see them): a key inside it reaches its
  // own controls (the avatars' arrows) and stops at the panel; anything else stops here.
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.target instanceof Node && panel.current?.contains(event.target))) event.stopPropagation();
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // As the player types: whether the server already has the handle (the rules are checked here first).
  useEffect(() => {
    if (!social || handleProblem(handle) || handle === account?.handle) return;
    let live = true;
    const timer = setTimeout(() => {
      social
        .checkHandle(handle)
        .then((said) => {
          if (!live) return;
          if (said === 'taken') setTaken(handle);
          else if (said) setShown(said);
        })
        .catch(() => undefined);
    }, checkMs);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [handle, social, checkMs, account?.handle]);

  const type = (next: string) => {
    setHandle(next);
    setStatus('idle');
    // A problem shows once the field has enough to judge (a too-short handle is not wrong while typing). The handle the
    // account already holds is never judged again (the house account's is a reserved word on purpose).
    const problem = next === account?.handle ? null : handleProblem(next);
    setShown(problem && problem !== 'short' ? problem : null);
  };

  const problem: HandleProblem | 'taken' | null = shown ?? (taken === handle ? 'taken' : null);

  /** The name and bio, when the profile is there and they changed: through the filter. True when nothing stands in the way. */
  const nextName = adult ? tidyProfileName(name) : '';
  const nextBio = tidyBio(bio);
  const textsChanged = profile !== null && mine !== null && (nextName !== (mine.displayName ?? '') || nextBio !== (mine.bio ?? ''));
  const saveTexts = async (): Promise<boolean> => {
    if (!profile || !textsChanged) return true;
    const result = await profile.saveText(nextName || null, nextBio || null);
    if (result.ok) {
      profileChanged();
      return true;
    }
    if (result.problem === 'refused') setRefused({ ...(result.field ? { field: result.field } : {}), ...(result.message ? { message: result.message } : {}) });
    else setTextProblem(result.problem);
    return false;
  };

  const save = async () => {
    if (saving || !account) return;
    const rule = handle === account.handle ? null : handleProblem(handle);
    if (rule) {
      setShown(rule);
      input.current?.focus();
      return;
    }
    if (taken === handle) return;
    setStatus('saving');
    setRefused(null);
    setTextProblem(null);
    if (!social) {
      accounts.setCreatorIdentity(handle, avatar);
      if (!textsChanged) {
        close.current();
        return;
      }
      if (await saveTexts()) close.current();
      else setStatus('idle');
      return;
    }
    // The handle and avatar when they changed (a first pick always).
    if (handle !== account.handle || avatar !== account.avatar) {
      const result = await social.setIdentity(handle, avatar);
      if (!result.ok) {
        if (result.problem === 'taken') setTaken(handle);
        else if (result.problem !== 'failed' && result.problem !== 'account') setShown(result.problem);
        setStatus(result.problem === 'failed' || result.problem === 'account' ? 'failed' : 'idle');
        input.current?.focus();
        return;
      }
      accounts.setCreatorIdentity(result.handle, result.avatar);
    }
    if (await saveTexts()) {
      close.current();
      return;
    }
    setStatus('idle');
  };

  const textsWrong = profile !== null && ((adult && typedProblem('name', name) !== null) || typedProblem('bio', bio) !== null);
  const blocked = saving || !account || handle.length === 0 || problem !== null || textsWrong;
  return (
    <div
      className="sheet"
      data-testid="identity-sheet"
      data-keyboard={viewport.keyboard ? 'open' : undefined}
      style={viewport.style}
      onClick={(event) => {
        if (event.target === event.currentTarget) close.current();
      }}
    >
      <section ref={panel} className="sheet__panel identity" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={bodyId} onKeyDown={(event) => event.stopPropagation()}>
        <h2 className="sheet__title" id={titleId}>
          {editing ? EDIT_PROFILE_TITLE : IDENTITY_TITLE}
        </h2>
        <p className="identity__line" id={bodyId}>
          {account ? (editing ? (adult ? EDIT_PROFILE_LINE : EDIT_PROFILE_LINE_TEEN) : IDENTITY_LINE) : IDENTITY_ACCOUNT_ONLY}
        </p>
        <div className="identity__preview" data-testid="identity-preview">
          <Face id={avatar} photo={mine?.photo} adult={adult} size="lg" />
          <span className="identity__handle">@{handle || 'your_handle'}</span>
        </div>
        {profile && account && mine ? (
          <>
            {adult ? <PhotoField source={profile} photo={mine.photo} disabled={saving} /> : null}
            <ProfileTextFields
              adult={adult}
              name={name}
              bio={bio}
              onName={(value) => {
                setTypedName(value);
                setRefused(null);
              }}
              onBio={(value) => {
                setTypedBio(value);
                setRefused(null);
              }}
              refused={refused}
              disabled={saving}
            />
            {textProblem ? (
              <p className="identity__problem" role="alert" data-testid="profile-text-problem">
                {TEXT_PROBLEMS[textProblem]}
              </p>
            ) : null}
          </>
        ) : null}
        <HandlePicker value={handle} onChange={type} problem={problem} inputId={inputId} problemId={problemId} disabled={saving || !account} />
        <p className="identity__label" id={avatarLabelId}>
          {AVATAR_LABEL}
        </p>
        <AvatarPicker value={avatar} onChange={setAvatar} labelledBy={avatarLabelId} disabled={saving || !account} />
        {status === 'failed' ? (
          <p className="identity__problem" role="alert" data-testid="identity-problem">
            {IDENTITY_FAILED}
          </p>
        ) : null}
        <button type="button" className="btn btn--primary identity__save" data-testid="identity-save" aria-disabled={blocked ? 'true' : undefined} onClick={() => void save()}>
          {saving ? IDENTITY_SAVING : IDENTITY_SAVE}
        </button>
        <button type="button" className="btn btn--ghost sheet__back identity__later" data-testid="identity-later" onClick={() => close.current()}>
          {IDENTITY_LATER}
        </button>
      </section>
    </div>
  );
}
