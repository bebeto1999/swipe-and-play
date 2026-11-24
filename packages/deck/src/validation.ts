import type { z } from 'zod';

/** One thing wrong, with a readable path such as `cards[1].moments[0].then.count` or `things[2].look.art`. */
export interface Issue {
  path: string;
  message: string;
}

/** The shape every check of this package answers with (the same as `@sap/templates` `Validation`, under its own names). */
export type Validation<T> = { ok: true; deck: T } | { ok: false; issues: Issue[] };

export function formatPath(path: ReadonlyArray<PropertyKey>): string {
  return path.reduce<string>((acc, part) => {
    if (typeof part === 'number') return `${acc}[${part}]`;
    const key = String(part);
    return acc ? `${acc}.${key}` : key;
  }, '');
}

export function issuesOf(error: z.ZodError): Issue[] {
  return error.issues.map((issue) => ({ path: formatPath(issue.path), message: issue.message }));
}

export function fail<T>(issues: Issue[]): Validation<T> {
  return { ok: false, issues };
}

/** One line per issue, for CLIs and test failures. */
export function describeIssues(issues: ReadonlyArray<Issue>): string {
  return issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join('\n');
}
