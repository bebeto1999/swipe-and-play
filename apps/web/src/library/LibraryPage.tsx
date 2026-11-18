import { useEffect, useId, useRef, useState } from 'react';
import '../styles/library.css';

/**
 * The library gallery (step 19, `/?library=1`, dev builds only: App loads it behind
 * `import.meta.env.DEV`, so it never reaches the production bundle or the Hallmark render tier).
 * Every entry of the built-in asset library (`/library/library.json`, written by `npm run library`),
 * template by template and slot by slot: the pictures as they are, a Play button per sound. For the
 * owner to look and listen through the library; not a product screen. The manifest's schema lives in
 * `@sap/templates` (library.ts); the web app reads only the fields it shows, so zod stays out.
 */
export const LIBRARY_JSON_URL = '/library/library.json';

export interface GalleryEntry {
  id: string;
  template: string;
  slot: string;
  kind: 'image' | 'sound';
  look: string;
  tags: string[];
  url: string;
  width?: number;
  height?: number;
  seconds?: number;
  bytes: number;
}

export interface GalleryLibrary {
  license: { holder: string; terms: string };
  looks: Array<{ id: string; kind: 'image' | 'sound'; label: string }>;
  templates: Record<string, Record<string, GalleryEntry[]>>;
}

/** Fetches and lightly checks the library manifest (the page shows what it can read). */
export async function loadGalleryLibrary(fetchImpl: typeof fetch = fetch, signal?: AbortSignal): Promise<GalleryLibrary> {
  const response = await fetchImpl(LIBRARY_JSON_URL, { signal });
  if (!response.ok) throw new Error(`library.json: HTTP ${response.status}`);
  const data = (await response.json()) as Partial<GalleryLibrary>;
  if (!data || typeof data.templates !== 'object' || !Array.isArray(data.looks)) throw new Error('library.json has no templates');
  return data as GalleryLibrary;
}

/** `12.3 KB` (one decimal), or bytes under a kilobyte. */
export const sizeLabel = (bytes: number): string => (bytes < 1024 ? `${bytes} B` : `${Math.round(bytes / 102.4) / 10} KB`);

export function gallerySummary(library: GalleryLibrary): { entries: number; bytes: number; images: number; sounds: number } {
  const all = Object.values(library.templates).flatMap((slots) => Object.values(slots).flat());
  return {
    entries: all.length,
    bytes: all.reduce((sum, e) => sum + e.bytes, 0),
    images: all.filter((e) => e.kind === 'image').length,
    sounds: all.filter((e) => e.kind === 'sound').length,
  };
}

const firstTemplate = (library: GalleryLibrary) => Object.keys(library.templates)[0];
const firstSlot = (library: GalleryLibrary) => Object.keys(Object.values(library.templates)[0] ?? {})[0];
/** The id of the page's first picture: loaded eagerly, at high priority (the page's largest early paint). */
const firstImage = (library: GalleryLibrary) =>
  Object.values(library.templates)
    .flatMap((slots) => Object.values(slots).flat())
    .find((e) => e.kind === 'image')?.id;

export interface LibraryPageProps {
  /** The manifest's loader; fetches `/library/library.json` by default (tests hand one in). */
  load?: (signal: AbortSignal) => Promise<GalleryLibrary>;
}

type Load = { status: 'loading' } | { status: 'failed'; message: string } | { status: 'ready'; library: GalleryLibrary };

export function LibraryPage({ load }: LibraryPageProps) {
  const titleId = useId();
  const [state, setState] = useState<Load>({ status: 'loading' });
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    (load ?? ((signal: AbortSignal) => loadGalleryLibrary(fetch, signal)))(controller.signal)
      .then((library) => {
        if (!controller.signal.aborted) setState({ status: 'ready', library });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ status: 'failed', message: error instanceof Error ? error.message : String(error) });
      });
    return () => controller.abort();
  }, [load]);

  useEffect(() => () => audio.current?.pause(), []);

  const play = (entry: GalleryEntry) => {
    audio.current?.pause();
    const element = new Audio(entry.url);
    audio.current = element;
    setPlaying(entry.id);
    element.addEventListener('ended', () => setPlaying((current) => (current === entry.id ? null : current)));
    void element.play().catch(() => setPlaying((current) => (current === entry.id ? null : current)));
  };

  const lookLabel = (library: GalleryLibrary, id: string) => library.looks.find((l) => l.id === id)?.label ?? id;

  return (
    <section className="library-page" aria-labelledby={titleId} data-testid="library-page">
      <h2 className="library-page__title" id={titleId}>
        Asset library
      </h2>
      {state.status === 'loading' ? <p className="library-page__line">Opening the library</p> : null}
      {state.status === 'failed' ? (
        <p className="library-page__line" role="alert">
          The library could not be read: {state.message}. Run npm run library.
        </p>
      ) : null}
      {state.status === 'ready' ? (
        <>
          <p className="library-page__line" data-testid="library-summary">
            {(() => {
              const s = gallerySummary(state.library);
              return `${s.entries} entries: ${s.images} pictures and ${s.sounds} sounds, ${sizeLabel(s.bytes)} in all. Dev builds only.`;
            })()}
          </p>
          <p className="library-page__line">{state.library.license.terms}</p>
          {Object.entries(state.library.templates).map(([template, slots]) => (
            <section key={template} className="library-page__template" aria-label={template} data-testid="library-template" data-template={template}>
              <h3 className="library-page__heading">{template}</h3>
              {Object.entries(slots).map(([slot, entries]) => (
                <div key={slot} className="library-page__slot" data-testid="library-slot" data-asset-slot={slot}>
                  <h4 className="library-page__slot-name">
                    {slot} <span className="library-page__meta">{entries[0]?.kind === 'sound' ? 'sound' : 'picture'}, {entries.length} looks</span>
                  </h4>
                  <ul className="library-page__looks">
                    {entries.map((entry) => (
                      <li key={entry.id} className="library-page__entry" data-testid="library-entry" data-kind={entry.kind} data-template={entry.template} data-asset-slot={entry.slot} data-look={entry.look}>
                        {entry.kind === 'image' ? (
                          <img
                            className="library-page__picture"
                            src={entry.url}
                            alt={`${lookLabel(state.library, entry.look)} ${slot}`}
                            width={entry.width}
                            height={entry.height}
                            // The first row is on screen at once; the rest load as they scroll in.
                            loading={entry.slot === firstSlot(state.library) && entry.template === firstTemplate(state.library) ? 'eager' : 'lazy'}
                            fetchPriority={entry.id === firstImage(state.library) ? 'high' : undefined}
                          />
                        ) : (
                          <button type="button" className="btn btn--ghost library-page__play" data-testid="library-play" aria-pressed={playing === entry.id} onClick={() => play(entry)}>
                            Play {lookLabel(state.library, entry.look)}
                          </button>
                        )}
                        <span className="library-page__look">{lookLabel(state.library, entry.look)}</span>
                        <span className="library-page__meta">
                          {sizeLabel(entry.bytes)}
                          {entry.seconds !== undefined ? `, ${entry.seconds} s` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ))}
        </>
      ) : null}
    </section>
  );
}
