import { cspHeader } from '@sap/games/csp';
import { idFrom, readBuild, type BuildInput } from './input';
import { BUDGET, judge, verdictOf, verticalReasons, type CheckId, type CheckResult, type Status } from './judge';
import { IDLE_SECONDS, observeBuild, VIEWPORT, type Observations } from './observe';

/** The checker's version, in every report. */
export const CHECKER_VERSION = '1.0.0';

/**
 * What wrapping means for a build without source (the board's middle tier): nothing is injected into the
 * developer's files. The checker checks, and tags drag mode when the game needs vertical swipes; the
 * bridge (the SDK) is the developer's to add by hand. The AI agent that integrates a game whose source is
 * given is a separate, later build.
 */
export const WRAPPING_NOTE =
  'No source: nothing is injected into the build. Wrapping is the checker plus drag-mode tagging; the SDK is added by the developer by hand (the guide: https://play.sholagames.com/sdk/guide.html). The AI integration agent for games with source is a later build.';

export interface InputCheck extends Omit<CheckResult, 'id'> {
  id: CheckId | 'input';
}

export interface Report {
  tool: 'sap-check';
  version: string;
  checkedAt: string;
  id: string;
  input: { path: string; kind: BuildInput['kind']; from?: 'folder' | 'zip'; files?: number; bytes?: number; engine?: string | null; sdk?: string | null; native?: string };
  profile: { device: string; viewport: { width: number; height: number }; sandbox: string; csp: string; idleSeconds: number };
  verdict: Status;
  checks: InputCheck[];
  /** The checker's tag: the game needs vertical input (the feed runs it in drag mode: it holds still while the game plays). */
  handleMode: boolean;
  measured: { readyMs: number | null; firstFrameMs: number | null; transferBytes: number; idleRunSeconds: number | null };
  /** The catalog entry fields the check decides (the rest is the developer's: title, creator, moods, length, category). */
  suggested: { id: string; source: 'submitted'; build: string; handleMode?: true } | null;
  budget: typeof BUDGET;
  wrapping: string;
  /** Native builds: how to make the web build the checker takes. */
  guidance?: string;
}

export interface CheckOptions {
  /** The build's id (its folder on the game origin); default from the file or folder name. */
  id?: string;
  /** Run the fake-clock comparison of the vertical-swipe check (default true). */
  compare?: boolean;
  /** A folder served at `/assets/` on the game origin beside the build (a shared engine runtime). */
  shared?: string | null;
  log?: (line: string) => void;
  now?: () => Date;
}

const profile = (hostOrigin: string) => ({
  device: 'Pixel 7 (Playwright profile, touch, mobile user agent)',
  viewport: { ...VIEWPORT },
  sandbox: 'allow-scripts',
  // Step 41: the policy a build page runs under (the origin's plus 'wasm-unsafe-eval'; apps/games/src/headers.ts).
  csp: cspHeader({ feedOrigins: [hostOrigin], dev: false, gamesOrigin: '<the game origin>', supabaseOrigin: null, mediaOrigin: null, build: true }),
  idleSeconds: IDLE_SECONDS,
});

/** The report of one build from its observations (pure: the unit tests feed it observations). */
export function reportOf(input: BuildInput & { kind: 'html5' }, id: string, o: Observations, checkedAt: Date): Report {
  const checks = judge(o);
  const handleMode = o.playAt !== null && verticalReasons(o).length > 0;
  const transferBytes = o.served.filter((s) => s.status === 200 || s.status === 206).reduce((sum, s) => sum + s.bytes, 0);
  const verdict = verdictOf(checks);
  return {
    tool: 'sap-check',
    version: CHECKER_VERSION,
    checkedAt: checkedAt.toISOString(),
    id,
    input: { path: input.path, kind: 'html5', from: input.from, files: input.files, bytes: input.bytes, engine: input.engine, sdk: input.sdk },
    profile: profile('<the feed origin>'),
    verdict,
    checks,
    handleMode,
    measured: {
      readyMs: o.readyAt === null ? null : o.readyAt - o.startedAt,
      firstFrameMs: o.firstFrameAt === null ? null : o.firstFrameAt - o.startedAt,
      transferBytes,
      idleRunSeconds: o.overAt !== null && o.playAt !== null ? Math.round((o.overAt - o.playAt) / 100) / 10 : null,
    },
    suggested: verdict === 'fail' ? null : { id, source: 'submitted', build: `/builds/${id}/`, ...(handleMode ? { handleMode: true as const } : {}) },
    budget: BUDGET,
    wrapping: WRAPPING_NOTE,
  };
}

/** The report of something that is not an HTML5 build. */
export function refusedReport(input: Exclude<BuildInput, { kind: 'html5' }>, id: string, checkedAt: Date): Report {
  const native = input.kind === 'native';
  return {
    tool: 'sap-check',
    version: CHECKER_VERSION,
    checkedAt: checkedAt.toISOString(),
    id,
    input: { path: input.path, kind: input.kind, ...(native ? { native: input.what } : {}) },
    profile: profile('<the feed origin>'),
    verdict: 'fail',
    checks: [
      {
        id: 'input',
        title: 'HTML5 build',
        status: 'fail',
        summary: native ? `not an HTML5 build: ${input.evidence} is native (${input.what}); export it to the web first` : input.reason,
        details: native ? input.guidance.split('\n').map((line) => line.replace(/^- /, '')) : [],
      },
    ],
    handleMode: false,
    measured: { readyMs: null, firstFrameMs: null, transferBytes: 0, idleRunSeconds: null },
    suggested: null,
    budget: BUDGET,
    wrapping: WRAPPING_NOTE,
    ...(native ? { guidance: input.guidance } : {}),
  };
}

/** Checks one build (a folder, a zip, or a native file that gets the guidance). */
export async function checkBuild(path: string, options: CheckOptions = {}): Promise<Report> {
  const now = options.now ?? (() => new Date());
  const id = options.id ?? idFrom(path);
  const input = readBuild(path);
  if (input.kind !== 'html5') return refusedReport(input, id, now());
  try {
    options.log?.(`sap:check: ${input.from === 'zip' ? 'unpacked' : 'serving'} ${input.files} files (${Math.round(input.bytes / 1024)} KB) as /builds/${id}/`);
    if (options.shared) options.log?.(`sap:check: serving ${options.shared} as /assets/`);
    const observed = await observeBuild(input.dir, id, { compare: options.compare, shared: options.shared, log: options.log });
    return reportOf(input, id, observed, now());
  } finally {
    input.dispose();
  }
}
