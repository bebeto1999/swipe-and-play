/**
 * Where the Create screens live (step 35): `/?create=1` (your games and New game), `&new=1` (pick a
 * template), `&draft=<id>` (the editor), `&draft=<id>&test=1` (the draft full-screen in play mode, like a
 * feed card). Reached from the profile's Create pill (the phone's top bar stays two entries wide). Plain
 * TS: the app reads it without loading the editor's chunk (which carries the templates and zod).
 */
export const CREATE_PARAM = 'create';
export const CREATE_NEW_PARAM = 'new';
export const CREATE_DRAFT_PARAM = 'draft';
export const CREATE_TEST_PARAM = 'test';
/** Dev and design-lint builds only: `&seed=<template>` keeps a draft `seed-<template>` (the lint renders the list and the editor). */
export const CREATE_SEED_PARAM = 'seed';
/** Every parameter the Create screens use (the app drops them all when it leaves). */
export const CREATE_PARAMS = [CREATE_PARAM, CREATE_NEW_PARAM, CREATE_DRAFT_PARAM, CREATE_TEST_PARAM] as const;

export const CREATE_HREF = `/?${CREATE_PARAM}=1`;
/** The profile's entry. */
export const CREATE_ENTRY = 'Create';
export const BACK_TO_PROFILE_FROM_CREATE = 'Back to your profile';

export type CreateView = { kind: 'home' } | { kind: 'pick' } | { kind: 'edit'; id: string } | { kind: 'test'; id: string };

/** Whether the URL asks for the Create screens. */
export const createWanted = (search: string): boolean => new URLSearchParams(search).get(CREATE_PARAM) === '1';

/** The Create screen a URL names. */
export function createViewOf(search: string): CreateView {
  const query = new URLSearchParams(search);
  const id = query.get(CREATE_DRAFT_PARAM);
  if (id) return query.get(CREATE_TEST_PARAM) === '1' ? { kind: 'test', id } : { kind: 'edit', id };
  return query.get(CREATE_NEW_PARAM) === '1' ? { kind: 'pick' } : { kind: 'home' };
}

/** `href` showing `view` (the other parameters, `debug` say, kept). */
export function createUrl(view: CreateView, href: string): URL {
  const url = new URL(href);
  for (const name of CREATE_PARAMS) url.searchParams.delete(name);
  url.searchParams.set(CREATE_PARAM, '1');
  if (view.kind === 'pick') url.searchParams.set(CREATE_NEW_PARAM, '1');
  if (view.kind === 'edit' || view.kind === 'test') url.searchParams.set(CREATE_DRAFT_PARAM, view.id);
  if (view.kind === 'test') url.searchParams.set(CREATE_TEST_PARAM, '1');
  return url;
}

/** The note under the top bar after Publish. */
export const publishedNote = (title: string): string => `${title} is in your feed on this device. Others see it once it passes review.`;
