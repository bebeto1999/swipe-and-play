import { getManifest, validateGame, type Game, type Issue, type TemplateManifest } from '@sap/templates';

export interface LoadedGame {
  game: Game;
  manifest: TemplateManifest;
}

/** A game JSON that cannot run, with the issues named by path. */
export class GameLoadError extends Error {
  readonly issues: ReadonlyArray<Issue>;
  readonly url: string | null;

  constructor(message: string, issues: ReadonlyArray<Issue>, url: string | null = null) {
    super(message);
    this.name = 'GameLoadError';
    this.issues = issues;
    this.url = url;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Checks a parsed game JSON against its template's manifest. Pure; no network. */
export function resolveGame(input: unknown, url: string | null = null): LoadedGame {
  const template = isRecord(input) && typeof input.template === 'string' ? input.template : null;
  if (template === null) throw new GameLoadError('The game JSON names no template', [{ path: 'template', message: 'missing' }], url);
  const manifest = getManifest(template);
  if (!manifest) throw new GameLoadError(`Unknown template "${template}"`, [{ path: 'template', message: `unknown template "${template}"` }], url);
  const checked = validateGame(manifest, input);
  if (!checked.ok) throw new GameLoadError(`The game does not fit template "${template}"`, checked.issues, url);
  return { game: checked.value, manifest };
}

/** Fetches a game JSON by URL and checks it. Rejects with a GameLoadError. */
export async function loadGame(url: string, fetchImpl: typeof fetch = fetch): Promise<LoadedGame> {
  let response: Response;
  try {
    response = await fetchImpl(url, { credentials: 'omit' });
  } catch (error) {
    throw new GameLoadError(`Could not fetch ${url}`, [{ path: '', message: error instanceof Error ? error.message : 'network error' }], url);
  }
  if (!response.ok) throw new GameLoadError(`Could not fetch ${url}`, [{ path: '', message: `HTTP ${response.status}` }], url);
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new GameLoadError(`${url} is not JSON`, [{ path: '', message: 'not valid JSON' }], url);
  }
  return resolveGame(json, url);
}
