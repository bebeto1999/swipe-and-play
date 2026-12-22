/**
 * Where the Create screens live (step 35): `/?create=1` (the Create tab's root) and, step 41, `&submit=1` (Submit a
 * game). Plain TS: the app reads it without loading the Create chunk.
 *
 * Branch app-without-engine (2026-12-07): the makers (the template editor, Lite, Studio, a game's stats) went with the
 * engine, and their parameters with them; the new engine's makers add their screens back here.
 */

import { t } from '@sap/shared/i18n';
export const CREATE_PARAM = 'create';
/** The dev and design-lint seeds' parameter (`&seed=...`): a tab move drops it with the Create parameters. */
export const CREATE_SEED_PARAM = 'seed';
/** Step 41: `&submit=1` (Submit a game: your submissions, and the upload form for accounts of 16 and over). */
export const CREATE_SUBMIT_PARAM = 'submit';
/** Every parameter the Create screens use (the app drops them all when it leaves). */
export const CREATE_PARAMS = [CREATE_PARAM, CREATE_SUBMIT_PARAM] as const;

export const CREATE_HREF = `/?${CREATE_PARAM}=1`;
/** The profile's entry. */
export const CREATE_ENTRY = t('Create');

export type CreateView = { kind: 'home' } | { kind: 'submit' };

/** Whether the URL asks for the Create screens. */
export const createWanted = (search: string): boolean => new URLSearchParams(search).get(CREATE_PARAM) === '1';

/** The Create screen a URL names. */
export function createViewOf(search: string): CreateView {
  return new URLSearchParams(search).get(CREATE_SUBMIT_PARAM) === '1' ? { kind: 'submit' } : { kind: 'home' };
}

/** `href` showing `view` (the other parameters, `debug` say, kept). */
export function createUrl(view: CreateView, href: string): URL {
  const url = new URL(href);
  for (const name of CREATE_PARAMS) url.searchParams.delete(name);
  url.searchParams.set(CREATE_PARAM, '1');
  if (view.kind === 'submit') url.searchParams.set(CREATE_SUBMIT_PARAM, '1');
  return url;
}
