import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { unlockReads, type Deck } from '@sap/deck';
import { CloseIcon } from '../feed/icons';
import { PROGRESS_COPY, progressLines, progressRows, unlockThings, unlockWhens, type ProgressChoice } from './progress';
import { TIER_COPY, tierRows } from './tier';
import { EXPORT_COPY, sizeWords, type ExportResult } from './export';
import { exportPictureRefs } from '@sap/runtime/export';
import { REMIX_COPY } from './remix';

/**
 * The game's own sheets on Studio's world (v2.0 step 21, `e2progr`; the look in `design.md` "Studio"): under the Bricks a
 * "This game" group whose doors open a sheet over the world, the tray's build (paper-3, LEVEL, not modal): Progress (the
 * progression stickers: Best run, Levels, a daily game, Unlocks) and, since part 21b, Studio tier (what the tier lifts, with
 * what this game uses; free during the beta).
 */
export const GAME_COPY = {
  group: 'This game',
  groupLine: 'What it keeps from play to play, how big it can grow, a copy to play anywhere, and who may remix it.',
} as const;

const escapeCloses = (onClose: () => void) => (event: KeyboardEvent<HTMLElement>) => {
  if (event.key !== 'Escape') return;
  event.stopPropagation();
  onClose();
};

function SheetHead({ id, title, onClose, testId }: { id: string; title: string; onClose: () => void; testId: string }) {
  return (
    <div className="partsheet__head">
      <h3 className="partsheet__title" id={`${id}-title`}>
        {title}
      </h3>
      <button type="button" className="partsheet__close" aria-label={PROGRESS_COPY.close} data-testid={testId} onClick={onClose}>
        <CloseIcon width={20} height={20} />
      </button>
    </div>
  );
}

/** Under the Bricks: the game's own doors (Progress, Studio tier; since 21c Export as HTML5). */
export function GameSection({ open, onProgress, onTier, onExport, noRemix = false, onRemixFlag }: { open: string | null; onProgress: () => void; onTier: () => void; onExport: () => void; noRemix?: boolean; onRemixFlag?: (no: boolean) => void }) {
  const id = useId();
  return (
    <div className="quick__group studio__game" role="group" aria-labelledby={id} data-testid="studio-game">
      <span className="quick__feel-name" id={id}>
        {GAME_COPY.group}
      </span>
      <p className="create__hint">{GAME_COPY.groupLine}</p>
      <div className="studio__pair">
        <button type="button" className="btn btn--ghost" aria-expanded={open === 'progress'} data-testid="studio-progress" onClick={onProgress}>
          {PROGRESS_COPY.open}
        </button>
        <button type="button" className="btn btn--ghost" aria-expanded={open === 'tier'} data-testid="studio-tier" onClick={onTier}>
          {TIER_COPY.open}
        </button>
        <button type="button" className="btn btn--ghost studio__export-door" aria-expanded={open === 'export'} data-testid="studio-export" onClick={onExport}>
          {EXPORT_COPY.open}
        </button>
      </div>
      {onRemixFlag ? (
        // v2.0 step 22: the "no remix" flag (one edit; Undo walks it back): open by default, a remix's too.
        <div className="quick__feel studio__remix-flag" role="group" aria-labelledby={`${id}-remix`} data-testid="studio-remix-flag" data-no={noRemix ? 'true' : 'false'}>
          <span className="quick__feel-name" id={`${id}-remix`}>
            {REMIX_COPY.flag}
          </span>
          <div className="quick__row quick__row--wrap">
            <button type="button" className="mood" aria-pressed={!noRemix} data-testid="remix-flag" data-key="open" onClick={() => onRemixFlag(false)}>
              {REMIX_COPY.flagOpen}
            </button>
            <button type="button" className="mood" aria-pressed={noRemix} data-testid="remix-flag" data-key="no" onClick={() => onRemixFlag(true)}>
              {REMIX_COPY.flagNo}
            </button>
          </div>
          <p className="create__hint" data-testid="studio-remix-flag-line">
            {noRemix ? REMIX_COPY.flagNoLine : REMIX_COPY.flagOpenLine}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Progress: Best run (off, or the count kept), Levels (every card a level), a daily game (a new one every day), and Unlocks
 * (a thing's chip, then when it comes: from the start, at a best, at a level); each pick one edit, the reading under them.
 */
export function ProgressSheet({ deck, refused, onPick, onClose }: { deck: Deck; refused: string | null; onPick: (choice: ProgressChoice) => void; onClose: () => void }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const things = unlockThings(deck);
  const [thing, setThing] = useState<string | null>(() => things.find((t) => t.unlock)?.id ?? null);
  const canWait = Boolean(deck.progress?.best || deck.progress?.levels);
  const picked = things.find((t) => t.id === thing) ?? null;
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('button[aria-pressed="true"]')?.focus({ preventScroll: true });
  }, []);
  return (
    <section ref={panel} className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="progress-sheet" onKeyDown={escapeCloses(onClose)}>
      <SheetHead id={id} title={PROGRESS_COPY.title} onClose={onClose} testId="progress-close" />
      <p className="create__hint">{PROGRESS_COPY.line}</p>
      {progressRows(deck).map((row) => (
        <div key={row.key} className="quick__feel" role="group" aria-labelledby={`${id}-${row.key}`} data-testid="progress-row" data-row={row.key}>
          <span className="quick__feel-name" id={`${id}-${row.key}`}>
            {row.label}
          </span>
          {row.line ? (
            <p className="create__empty-line">{row.line}</p>
          ) : (
            <div className="quick__row quick__row--wrap">
              {row.choices.map((c) => (
                <button key={c.key} type="button" className="mood" aria-pressed={c.chosen} data-testid="progress-pill" data-key={c.key} onClick={() => onPick(c)}>
                  {c.label}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      <div className="quick__feel" role="group" aria-labelledby={`${id}-unlocks`} data-testid="progress-row" data-row="unlocks">
        <span className="quick__feel-name" id={`${id}-unlocks`}>
          {PROGRESS_COPY.unlocks}
        </span>
        {!canWait ? (
          <p className="create__empty-line">{PROGRESS_COPY.unlocksNeed}</p>
        ) : !things.length ? (
          <p className="create__empty-line">{PROGRESS_COPY.unlocksNone}</p>
        ) : (
          <>
            <p className="create__hint">{PROGRESS_COPY.unlocksLine}</p>
            <div className="quick__row quick__row--wrap">
              {things.map((t) => (
                <button key={t.id} type="button" className="mood" aria-pressed={thing === t.id} data-testid="progress-thing" data-thing={t.id} data-waits={t.unlock ? 'yes' : undefined} onClick={() => setThing((was) => (was === t.id ? null : t.id))}>
                  {t.name}
                </button>
              ))}
            </div>
            {picked ? (
              <div className="studio__unlock" role="group" aria-label={PROGRESS_COPY.when(picked.name.toLowerCase())} data-testid="progress-when">
                <span className="quick__feel-name">{PROGRESS_COPY.when(picked.name.toLowerCase())}</span>
                <div className="quick__row quick__row--wrap">
                  {unlockWhens(deck, picked.id).map((c) => (
                    <button key={c.key} type="button" className="mood" aria-pressed={c.chosen} data-testid="progress-when-pill" data-key={c.key} onClick={() => onPick(c)}>
                      {c.label}
                    </button>
                  ))}
                </div>
                {picked.unlock ? <p className="create__hint">{unlockReads(deck, picked.unlock)}</p> : null}
              </div>
            ) : null}
          </>
        )}
      </div>
      {refused ? (
        <p className="create__hint studio__refused" role="status" data-testid="studio-refused">
          {refused}
        </p>
      ) : null}
      <p className="studio__reads" data-testid="progress-reads">
        <span className="studio__reads-label">{PROGRESS_COPY.readsAs}</span> {progressLines(deck).join(' ')}
      </p>
      <button type="button" className="btn btn--ghost studio__done" data-testid="progress-done" onClick={onClose}>
        {PROGRESS_COPY.done}
      </button>
    </section>
  );
}

/**
 * v2.0 step 21b: the Studio tier: free during the beta (no price, no payment, nothing to buy), what it lifts over a Lite game
 * with what this game uses (cards and things with a bar, the creator's own art, soft shadows), and what every game keeps.
 */
export function TierSheet({ deck, onClose }: { deck: Deck; onClose: () => void }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[data-testid="tier-done"]')?.focus({ preventScroll: true });
  }, []);
  return (
    <section ref={panel} className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="tier-sheet" onKeyDown={escapeCloses(onClose)}>
      <SheetHead id={id} title={TIER_COPY.title} onClose={onClose} testId="tier-close" />
      <p className="studio__tier-free" data-testid="tier-free">
        {TIER_COPY.free}
      </p>
      <p className="create__hint">{TIER_COPY.line}</p>
      <ul className="studio__tier" role="list">
        {tierRows(deck).map((row) => (
          <li key={row.key} className="studio__tier-row" data-testid="tier-row" data-row={row.key}>
            <span className="studio__tier-name">{row.label}</span>
            <span className="studio__tier-value" data-testid="tier-value">
              {row.value}
            </span>
            {row.share !== undefined ? (
              <span className="studio__tier-bar" aria-hidden="true">
                <span className="studio__tier-fill" style={{ transform: `scaleX(${Math.max(0.02, Math.min(1, row.share))})` }} />
              </span>
            ) : null}
            <span className="studio__tier-line">{row.line}</span>
          </li>
        ))}
      </ul>
      <p className="create__hint" data-testid="tier-same">
        {TIER_COPY.same}
      </p>
      <button type="button" className="btn btn--ghost studio__done" data-testid="tier-done" onClick={onClose}>
        {TIER_COPY.done}
      </button>
    </section>
  );
}

/** A pack's id in words ("hill-road" → "Hill Road"). */
const packName = (id: string) => id.split('-').map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(' ');

/** v2.0 step 21c: Export as HTML5: what goes in the zip, Make the zip, then Save the zip (a download on this device). */
export function ExportSheet({ deck, make, onClose }: { deck: Deck; make: () => Promise<ExportResult>; onClose: () => void }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const [state, setState] = useState<{ kind: 'idle' } | { kind: 'making' } | { kind: 'made'; result: ExportResult; url: string } | { kind: 'failed' }>({ kind: 'idle' });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    panel.current?.querySelector<HTMLElement>('[data-testid="export-make"]')?.focus({ preventScroll: true });
    return () => void (mounted.current = false);
  }, []);
  const url = state.kind === 'made' ? state.url : null;
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const pictures = exportPictureRefs(deck).length;
  const go = async () => {
    if (state.kind === 'making') return;
    setState({ kind: 'making' });
    try {
      const result = await make();
      if (!mounted.current) return;
      const blob = new Blob([result.zip.slice().buffer], { type: 'application/zip' });
      setState({ kind: 'made', result, url: URL.createObjectURL(blob) });
    } catch {
      if (mounted.current) setState({ kind: 'failed' });
    }
  };
  return (
    <section ref={panel} className="partsheet diecut studio-sheet" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="export-sheet" onKeyDown={escapeCloses(onClose)}>
      <SheetHead id={id} title={EXPORT_COPY.title} onClose={onClose} testId="export-close" />
      <p className="create__hint">{EXPORT_COPY.line}</p>
      <span className="quick__feel-name">{EXPORT_COPY.inIt}</span>
      <ul className="studio__export-list" role="list" data-testid="export-list">
        <li>{EXPORT_COPY.page}</li>
        <li>{EXPORT_COPY.cards(deck.cards.length)}</li>
        <li>{deck.pack ? EXPORT_COPY.pack(packName(deck.pack)) : EXPORT_COPY.noPack}</li>
        {pictures ? <li>{EXPORT_COPY.pictures(pictures)}</li> : null}
        <li>{EXPORT_COPY.credits}</li>
      </ul>
      <p className="create__hint">{EXPORT_COPY.rules}</p>
      {state.kind === 'made' ? (
        <div className="studio__export-made" role="status" data-testid="export-made">
          <p className="studio__reads">{EXPORT_COPY.made(state.result.name, sizeWords(state.result.zip.length))}</p>
          {state.result.left.length ? <p className="create__hint">{EXPORT_COPY.left(state.result.left.length)}</p> : null}
          <a className="btn btn--ghost studio__done studio__export-save" href={state.url} download={state.result.name} data-testid="export-save">
            {EXPORT_COPY.save}
          </a>
          <p className="create__hint">{EXPORT_COPY.howTo}</p>
        </div>
      ) : (
        <>
          {state.kind === 'failed' ? (
            <p className="create__hint studio__refused" role="status" data-testid="export-failed">
              {EXPORT_COPY.failed}
            </p>
          ) : null}
          <button type="button" className="btn btn--ghost studio__done" disabled={state.kind === 'making'} data-testid="export-make" onClick={() => void go()}>
            {state.kind === 'making' ? EXPORT_COPY.making : EXPORT_COPY.make}
          </button>
        </>
      )}
    </section>
  );
}
