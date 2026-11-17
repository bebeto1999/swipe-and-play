import type { z } from 'zod';
import { TemplateManifestSchema, type TemplateManifest } from './manifest';

/** One thing wrong, with a readable path such as `params[2].default` or `assets.hero`. */
export interface Issue {
  path: string;
  message: string;
}

export type Validation<T> = { ok: true; value: T } | { ok: false; issues: Issue[] };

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

/** Checks a template manifest (data from a file, an editor or an AI draft). */
export function validateManifest(input: unknown): Validation<TemplateManifest> {
  const parsed = TemplateManifestSchema.safeParse(input);
  return parsed.success ? { ok: true, value: parsed.data } : fail(issuesOf(parsed.error));
}

/** One line per issue, for CLIs and test failures. */
export function describeIssues(issues: ReadonlyArray<Issue>): string {
  return issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join('\n');
}
