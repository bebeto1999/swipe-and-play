/**
 * `_headers` as Cloudflare Pages reads and applies it (the web build writes the file for Pages:
 * apps/web/src/hosting/headers.ts `feedHeadersFile`), so the app behaves the same on the owner's server.
 * Ported from Pages' own asset server (workers-sdk `pages-shared`: `parseHeaders`, `generateRulesMatcher`,
 * `attachHeaders`):
 *
 * - A line starting `/` (or `https://`) opens a rule; indented `Name: value` lines set a header (two lines of one name in
 *   one rule are joined with `, `); `! Name` detaches a header an earlier rule (or Pages' defaults) set. Blank lines and
 *   `#` comments are skipped; at most 100 rules, a line at most 2,000 characters.
 * - A rule's `*` is a splat (any characters, slashes included; one per rule) and `:name` a placeholder (one segment);
 *   their values may be used in the header values (`:splat`, `:name`). A path is matched raw (still percent-encoded).
 * - The same path twice: the later rule replaces the earlier, in the earlier's place.
 * - Every rule that matches applies, in file order: its detaches first, then its headers. A header that `_headers`
 *   already set is joined (`, `); one that only Pages' defaults or the file itself set is replaced.
 * - Pages' defaults on every static answer: `Access-Control-Allow-Origin: *`, `Referrer-Policy:
 *   strict-origin-when-cross-origin`, and `X-Content-Type-Options: nosniff` when there is a content type.
 * - Function answers (`/api/*`) never get `_headers` (as on Pages).
 */

export const MAX_HEADER_RULES = 100;
export const MAX_LINE_LENGTH = 2000;

export interface HeaderRule {
  /** As written (a path, or `https://host/path`), query and fragment dropped. */
  path: string;
  /** Lower-case names. */
  set: Record<string, string>;
  unset: string[];
}

export interface InvalidHeaderLine {
  line?: string;
  lineNumber?: number;
  message: string;
}

export interface ParsedHeaders {
  rules: HeaderRule[];
  invalid: InvalidHeaderLine[];
}

const LINE_IS_PROBABLY_A_PATH = /^([^\s]+:\/\/|^\/)/;
const UNSET_OPERATOR = '! ';

/** The rule's path: a relative path as written, or `https://host/path` for an absolute one (query and fragment dropped). */
function rulePath(line: string): string | { problem: string } {
  if (line.startsWith('/')) {
    if (line.startsWith('//')) return { problem: 'URLs should either be relative (e.g. begin with a forward-slash), or use HTTPS (e.g. begin with "https://").' };
    return line.replace(/[?#].*$/, '');
  }
  if (!line.startsWith('https://')) return { problem: 'URLs should either be relative (e.g. begin with a forward-slash), or use HTTPS (e.g. begin with "https://").' };
  const rest = line.slice('https://'.length);
  const slash = rest.indexOf('/');
  const host = slash === -1 ? rest : rest.slice(0, slash);
  const path = slash === -1 ? '/' : rest.slice(slash).replace(/[?#].*$/, '');
  if (!host) return { problem: 'The URL has no host.' };
  return `https://${host}${path}`;
}

/** Reads a `_headers` file. Lines Pages would refuse are listed in `invalid` and skipped, as Pages skips them. */
export function parseHeaders(input: string, { maxRules = MAX_HEADER_RULES, maxLineLength = MAX_LINE_LENGTH } = {}): ParsedHeaders {
  const lines = input.split('\n');
  const closed: HeaderRule[] = [];
  const invalid: InvalidHeaderLine[] = [];
  let rule: (HeaderRule & { line: string }) | undefined;

  const close = (lineNumber?: number) => {
    if (!rule) return;
    if (Object.keys(rule.set).length > 0 || rule.unset.length > 0) closed.push({ path: rule.path, set: rule.set, unset: rule.unset });
    else invalid.push({ line: rule.line, ...(lineNumber ? { lineNumber } : {}), message: 'No headers specified' });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] ?? '').trim();
    if (line.length === 0 || line.startsWith('#')) continue;
    if (line.length > maxLineLength) {
      invalid.push({ lineNumber: i + 1, message: `Ignoring line ${i + 1} as it exceeds the maximum allowed length of ${maxLineLength}.` });
      continue;
    }
    if (LINE_IS_PROBABLY_A_PATH.test(line)) {
      // Pages' own count: the rules closed so far (the one still open at the limit is kept at the end).
      if (closed.length >= maxRules) {
        invalid.push({ message: `Maximum number of rules supported is ${maxRules}. Skipping remaining ${lines.length - i} lines of file.` });
        break;
      }
      close(i + 1);
      const path = rulePath(line);
      if (typeof path !== 'string') {
        invalid.push({ line, lineNumber: i + 1, message: path.problem });
        rule = undefined;
        continue;
      }
      rule = { path, line, set: {}, unset: [] };
      continue;
    }
    if (!line.includes(':')) {
      if (!rule) invalid.push({ line, lineNumber: i + 1, message: 'Expected a path beginning with at least one forward-slash' });
      else if (line.startsWith(UNSET_OPERATOR)) rule.unset.push(line.slice(UNSET_OPERATOR.length).trim());
      else invalid.push({ line, lineNumber: i + 1, message: 'Expected a colon-separated header pair (e.g. name: value)' });
      continue;
    }
    const at = line.indexOf(':');
    const name = line.slice(0, at).trim().toLowerCase();
    const value = line.slice(at + 1).trim();
    if (name.includes(' ')) {
      invalid.push({ line, lineNumber: i + 1, message: 'Header name cannot include spaces' });
      continue;
    }
    if (name === '') {
      invalid.push({ line, lineNumber: i + 1, message: 'No header name specified' });
      continue;
    }
    if (value === '') {
      invalid.push({ line, lineNumber: i + 1, message: 'No header value specified' });
      continue;
    }
    if (!rule) {
      invalid.push({ line, lineNumber: i + 1, message: `Path should come before header (${name}: ${value})` });
      continue;
    }
    const existing = rule.set[name];
    rule.set[name] = existing ? `${existing}, ${value}` : value;
  }
  close();
  // Pages keeps the rules by path: the same path twice, the later rule in the earlier's place.
  const byPath = new Map<string, HeaderRule>();
  for (const r of closed) byPath.set(r.path, r);
  return { rules: [...byPath.values()], invalid };
}

export interface CompiledHeaderRule {
  rule: HeaderRule;
  crossHost: boolean;
  regExp: RegExp;
}

const escapeRegex = (text: string): string => text.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');

/** Each rule as Pages matches it; a rule whose pattern makes no regular expression (two splats) is dropped, as on Pages. */
export function compileHeaderRules(rules: readonly HeaderRule[]): CompiledHeaderRule[] {
  const compiled: CompiledHeaderRule[] = [];
  for (const rule of rules) {
    const crossHost = rule.path.startsWith('https://');
    let pattern = rule.path.split('*').map(escapeRegex).join('(?<splat>.*)');
    for (const match of [...pattern.matchAll(/(?<=^https:\\\/\\\/[^/]*?):([A-Za-z]\w*)(?=\\)/g)]) pattern = pattern.split(match[0]).join(`(?<${match[1]}>[^/.]+)`);
    for (const match of [...pattern.matchAll(/:([A-Za-z]\w*)/g)]) pattern = pattern.split(match[0]).join(`(?<${match[1]}>[^/]+)`);
    try {
      compiled.push({ rule, crossHost, regExp: new RegExp(`^${pattern}$`) });
    } catch {
      // Pages drops it too.
    }
  }
  return compiled;
}

export interface HeaderMatch {
  set: Record<string, string>;
  unset: string[];
}

const replace = (value: string, replacements: Record<string, string>): string => {
  let out = value;
  for (const [name, part] of Object.entries(replacements)) out = out.replaceAll(`:${name}`, part);
  return out;
};

/** The rules that match a URL, in file order, with their placeholders filled in. */
export function matchHeaderRules(rules: readonly CompiledHeaderRule[], url: URL): HeaderMatch[] {
  const matches: HeaderMatch[] = [];
  for (const { rule, crossHost, regExp } of rules) {
    const found = regExp.exec(crossHost ? `https://${url.host}${url.pathname}` : url.pathname);
    if (!found) continue;
    const groups = found.groups ?? {};
    const set: Record<string, string> = {};
    for (const [name, value] of Object.entries(rule.set)) set[name] = replace(value, groups);
    matches.push({ set, unset: rule.unset });
  }
  return matches;
}

/** The headers Pages puts on every static answer before `_headers` (they override the asset's own). */
export function pagesDefaults(headers: Headers): Headers {
  const out = new Headers(headers);
  out.set('access-control-allow-origin', '*');
  out.set('referrer-policy', 'strict-origin-when-cross-origin');
  if (headers.has('content-type')) out.set('x-content-type-options', 'nosniff');
  return out;
}

/** Pages' `attachHeaders`: the defaults, then every matching rule in order (detaches, then sets or joins). */
export function attachHeaders(headers: Headers, matches: readonly HeaderMatch[]): Headers {
  const out = pagesDefaults(headers);
  const setByFile = new Set<string>();
  for (const { set, unset } of matches) {
    for (const name of unset) out.delete(name);
    for (const [name, value] of Object.entries(set)) {
      if (setByFile.has(name)) out.append(name, value);
      else {
        out.set(name, value);
        setByFile.add(name);
      }
    }
  }
  return out;
}
