import { useEffect, useRef, useState } from 'react';
import { BinIcon, CameraIcon } from '../feed/icons';
import { mediaCrossOrigin, mediaKeyUrl } from '../media/media';
import { prepareScreenshot } from '../profile/photoPrep';
import { COVER_COPY, COVER_PROBLEMS, type CoverProblem, type GameLook, type GameLooks } from './gameLooks';

/**
 * The screenshot of one game on its "Your games" card (2026-12-22): the tile as players see it on the creator's page (the
 * screenshot, else the preview's picture, else the game's name), a line that says which, and Add a screenshot or Change it
 * and Remove. A picked picture shows at once while it is checked, and goes again when it is refused.
 */
type State = { kind: 'idle' } | { kind: 'checking' } | { kind: 'removing' } | { kind: 'saved' } | { kind: 'removed' } | { kind: 'problem'; problem: CoverProblem | 'too-small' };

export interface GameCoverProps {
  game: string;
  title: string;
  look: GameLook;
  looks: GameLooks;
  onCover: (cover: string | null) => void;
  onGone: () => void;
}

const objectUrl = (blob: Blob): string => (typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : '');

export function GameCover({ game, title, look, looks, onCover, onGone }: GameCoverProps) {
  const [state, setState] = useState<State>({ kind: 'idle' });
  // The picked picture itself, while it is checked and once it is on (no wait for the bucket's copy).
  const [picked, setPicked] = useState<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => () => void (picked && typeof URL.revokeObjectURL === 'function' && URL.revokeObjectURL(picked)), [picked]);

  // After Remove (its button is gone, and Add a screenshot can be pressed again): the focus goes there.
  useEffect(() => {
    if (state.kind === 'removed') addRef.current?.focus({ preventScroll: true });
  }, [state.kind]);

  const busy = state.kind === 'checking' || state.kind === 'removing';
  const key = look.cover ?? look.picture;
  const stored = key ? mediaKeyUrl(key) : null;
  const src = picked ?? (stored && stored !== broken ? stored : null);

  const pick = async (file: File | undefined) => {
    if (!file || busy) return;
    setState({ kind: 'checking' });
    const prepared = await prepareScreenshot(file);
    if (!live.current) return;
    if (!prepared.ok) return setState({ kind: 'problem', problem: prepared.problem });
    setPicked(objectUrl(prepared.blob) || null);
    const result = await looks.set(game, prepared.blob);
    if (!live.current) return;
    if (result.ok) {
      onCover(result.cover);
      return setState({ kind: 'saved' });
    }
    setPicked(null);
    if (result.problem === 'gone') return onGone();
    setState({ kind: 'problem', problem: result.problem });
  };
  const remove = async () => {
    if (busy) return;
    setState({ kind: 'removing' });
    const result = await looks.clear(game);
    if (!live.current) return;
    if (result.ok) {
      setPicked(null);
      onCover(null);
      return setState({ kind: 'removed' });
    }
    if (result.problem === 'gone') return onGone();
    setState({ kind: 'problem', problem: result.problem === 'unavailable' ? 'offline' : result.problem });
  };

  const line =
    state.kind === 'checking' ? COVER_COPY.checking
    : state.kind === 'removing' ? COVER_COPY.removing
    : state.kind === 'saved' ? COVER_COPY.saved
    : state.kind === 'removed' ? COVER_COPY.removed
    : state.kind === 'problem' ? COVER_PROBLEMS[state.problem]
    : look.cover ? COVER_COPY.has
    : look.picture ? COVER_COPY.picture
    : COVER_COPY.none;

  return (
    <div className="your-games__cover" role="group" aria-label={`${COVER_COPY.label}, ${title}`} data-testid="your-game-cover" data-cover={look.cover ? 'own' : look.picture ? 'picture' : 'name'}>
      <span className="your-games__shot" aria-hidden="true">
        {src ? <img className="your-games__shot-img" src={src} crossOrigin={picked ? undefined : mediaCrossOrigin(src)} alt="" decoding="async" draggable={false} data-testid="your-game-shot" onError={() => (picked ? setPicked(null) : setBroken(src))} /> : <span className="your-games__shot-title">{title}</span>}
      </span>
      <div className="your-games__cover-side">
        <p className={state.kind === 'problem' ? 'create__error' : 'your-games__cover-line'} aria-live="polite" data-testid="your-game-cover-line">
          {line}
        </p>
        <div className="your-games__actions">
          <button ref={addRef} type="button" className="btn btn--ghost your-games__action" data-testid="your-game-cover-add" disabled={busy} onClick={() => input.current?.click()}>
            <CameraIcon width={18} height={18} />
            {look.cover ? COVER_COPY.change : COVER_COPY.add}
          </button>
          {look.cover ? (
            <button type="button" className="btn btn--ghost your-games__action" data-testid="your-game-cover-remove" disabled={busy} onClick={() => void remove()}>
              <BinIcon width={18} height={18} />
              {COVER_COPY.remove}
            </button>
          ) : null}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          tabIndex={-1}
          aria-hidden="true"
          data-testid="your-game-cover-file"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            void pick(file);
          }}
        />
      </div>
    </div>
  );
}
