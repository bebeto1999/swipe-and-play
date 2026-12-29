import { t } from '@sap/shared/i18n';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { GAME_MOODS_MAX, MOODS, MOOD_LABELS, SUBMISSION_CATEGORIES, SUBMISSION_LENGTHS, SUBMISSION_TITLE_MAX, type SubmissionIssues } from '@sap/shared';
import { SubBack } from '../shell/SubBack';
import { dayLabel } from '../profile/Profile';
import { SongListen } from './SongListen';
import { CheckIcon, DownloadIcon, PencilIcon, UploadIcon } from '../feed/icons';
import { PREVIEW_MUSIC } from '@sap/shared/preview';
import { CATEGORY_WORDS, LENGTH_WORDS, NOTE_TYPED_MAX, STATUS_WORDS, SUBMIT_COPY, SUBMIT_RULES, formIssues, refusalWords, submissionLine, type SendResult, type SubmissionItem, type SubmissionsApi, type SubmitAccess } from './submissions';
import '../styles/submit.css';

/**
 * Submit a game (step 41, `u70s587`; the look in design.md "Submit a game"), reached from Your games
 * (`&submit=1`): "Your submissions", one list of the player's uploaded builds and the games they made in
 * Create, each with where it stands (the server's `my_submissions`), then, for a signed-in account of 16 and
 * over, the upload: the rules in a few lines and the SDK to download, then the form (title, moods, length,
 * category, an optional note, the zip, the two ticks) and the pink Send for review, the screen's one
 * action. A guest or a teen sees one plain line in the form's place.
 * Afterglow (2026-12-07, AfterglowSubmit): the round back, the head and its muted line; the submissions as rows on
 * hairlines (a 48px glass thumb, the title, a muted line, where it stands as a tag: Published cyan, Checked outlined, In
 * review glass, Not accepted outlined in the error colour); "Upload a build": the rules in a glass box (cyan dots) with the
 * cyan Download the SDK, then the form in the glass input build (the moods and the kind as chips, the length as two
 * choice tiles), the two ticks and the coral Send for review across the column.
 */
export const SDK_HREF = '/sdk/sap-sdk.js';
/** The public guide for game makers (2026-12-22): a plain page next to the SDK file, the rules in full. */
export const GUIDE_HREF = '/sdk/guide.html';

type ListState = { status: 'loading' } | { status: 'ready'; items: SubmissionItem[] } | { status: 'failed' } | { status: 'none' };
type SendState = { status: 'idle' } | { status: 'sending' } | { status: 'done'; result: SendResult; title: string };

export interface SubmitProps {
  access: SubmitAccess;
  /** The server (null: none here; the list says so and the form cannot send). */
  api: SubmissionsApi | null;
  onBack: () => void;
  backLabel?: string;
  now?: () => number;
}

/** 2026-12-22: the ready-made songs a creator may pick for their card. */
const SONGS = PREVIEW_MUSIC.map((track) => track.id);
const SONG_WORDS = Object.fromEntries(PREVIEW_MUSIC.map((track) => [track.id, track.name]));

const EMPTY = { title: '', moods: [] as string[], length: '', category: '', song: '', note: '', rights: false, rules: false };

export function Submit({ access, api, onBack, backLabel = SUBMIT_COPY.back, now = Date.now }: SubmitProps) {
  const titleId = useId();
  const mineId = useId();
  const formId = useId();
  const [list, setList] = useState<ListState>(() => (api ? { status: 'loading' } : { status: 'none' }));
  const [attempt, setAttempt] = useState(0);
  const [fields, setFields] = useState(EMPTY);
  const [file, setFile] = useState<File | null>(null);
  const [issues, setIssues] = useState<SubmissionIssues>({});
  const [send, setSend] = useState<SendState>({ status: 'idle' });
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!api) return;
    let live = true;
    setList({ status: 'loading' });
    api.list().then(
      (items) => {
        if (live) setList({ status: 'ready', items });
      },
      () => {
        if (live) setList({ status: 'failed' });
      },
    );
    return () => {
      live = false;
    };
  }, [api, attempt]);

  const set = <K extends keyof typeof EMPTY>(name: K, value: (typeof EMPTY)[K]) => {
    setFields((current) => ({ ...current, [name]: value }));
    setIssues((current) => {
      if (!(name in current)) return current;
      const next = { ...current };
      delete next[name as keyof SubmissionIssues];
      return next;
    });
  };
  const toggleMood = (mood: string) => set('moods', fields.moods.includes(mood) ? fields.moods.filter((m) => m !== mood) : fields.moods.length < GAME_MOODS_MAX ? [...fields.moods, mood] : fields.moods);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (send.status === 'sending' || !api) return;
    const form = { ...fields, file };
    const found = await formIssues(form);
    setIssues(found);
    if (Object.keys(found).length) {
      setSend({ status: 'idle' });
      return;
    }
    setSend({ status: 'sending' });
    const result = await api.send(form);
    if (result.outcome === 'refused' && result.reason === 'fields' && result.fields?.length) {
      setIssues(Object.fromEntries(result.fields.map((name) => [name, SUBMIT_COPY.fixFirst])));
    }
    setSend({ status: 'done', result, title: fields.title.trim() });
    if (result.outcome === 'sent') {
      setFields(EMPTY);
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      setAttempt((n) => n + 1);
    }
  };

  const sending = send.status === 'sending';
  const result = send.status === 'done' ? send.result : null;
  const sendState = sending ? 'sending' : result ? (result.outcome === 'sent' ? 'sent' : result.outcome) : Object.keys(issues).length ? 'invalid' : 'idle';
  const errorOf = (name: keyof SubmissionIssues) => issues[name];
  const errorId = (name: string) => `${formId}-${name}-error`;
  const today = now();

  return (
    <div className="create__screen">
      <SubBack label={backLabel} onBack={onBack} name={t('Create')} />
      <section className="create submit" aria-labelledby={titleId} data-testid="submit" data-access={access}>
        <div className="create__body submit__body">
          <div className="page-head create__head">
            <h2 className="create__title" id={titleId} tabIndex={-1}>
              {SUBMIT_COPY.title}
            </h2>
            <p className="page-head__line">{SUBMIT_COPY.line}</p>
          </div>

          <section className="create__section submit__mine" aria-labelledby={mineId} data-testid="submissions" data-view={list.status}>
            <h3 className="create__section-title" id={mineId}>
              {SUBMIT_COPY.mineTitle}
            </h3>
            <p className="create__hint">{SUBMIT_COPY.mineLine}</p>
            {list.status === 'loading' ? (
              <p className="submit__note" role="status" data-testid="submissions-loading">
                {SUBMIT_COPY.mineLoading}
              </p>
            ) : null}
            {list.status === 'none' ? (
              <p className="create__empty-line" data-testid="submissions-none">
                {SUBMIT_COPY.mineNone}
              </p>
            ) : null}
            {list.status === 'failed' ? (
              <div className="submit__problem" role="alert" data-testid="submissions-failed">
                <p className="create__error">{SUBMIT_COPY.mineFailed}</p>
                <button type="button" className="btn btn--ghost submit__retry" data-testid="submissions-retry" onClick={() => setAttempt((n) => n + 1)}>
                  {SUBMIT_COPY.tryAgain}
                </button>
              </div>
            ) : null}
            {list.status === 'ready' && !list.items.length ? (
              <p className="create__empty-line" data-testid="submissions-empty">
                {SUBMIT_COPY.mineEmpty}
              </p>
            ) : null}
            {list.status === 'ready' && list.items.length ? (
              <ol className="create__list" role="list" aria-labelledby={mineId}>
                {list.items.map((item) => (
                  <li key={`${item.kind}:${item.id}`} className="create__item submit__item" data-testid="submission-row" data-kind={item.kind} data-status={item.status}>
                    <span className="create__thumb" aria-hidden="true">
                      {item.kind === 'build' ? <UploadIcon width={20} height={20} /> : <PencilIcon width={20} height={20} />}
                    </span>
                    <span className="create__row">
                      <span className="create__row-title">{item.title}</span>
                      <span className="create__row-line">
                        {submissionLine(item)}
                        {item.updatedAt ? t` Updated ${updatedWords(dayLabel(Date.parse(item.updatedAt), today))}.` : ''}
                      </span>
                    </span>
                    <span className={`tag create__state${STATUS_TAG[item.status] ? ` ${STATUS_TAG[item.status]}` : ''}`} data-testid="submission-status">
                      {STATUS_WORDS[item.status]}
                    </span>
                  </li>
                ))}
              </ol>
            ) : null}
          </section>

          <section className="create__section submit__upload" aria-labelledby={`${formId}-title`} data-testid="submit-upload">
            <h3 className="create__section-title" id={`${formId}-title`}>
              {SUBMIT_COPY.formTitle}
            </h3>
            {access !== 'allowed' ? (
              <p className="create__empty-line" data-testid="submit-gate">
                {access === 'guest' ? SUBMIT_COPY.guest : access === 'teen' ? SUBMIT_COPY.teen : SUBMIT_COPY.unknown}
              </p>
            ) : (
              <>
                <div className="submit__rules" data-testid="submit-rules">
                  <h4 className="submit__rules-title">{SUBMIT_COPY.rulesTitle}</h4>
                  <ul className="submit__rule-list">
                    {SUBMIT_RULES.map((rule) => (
                      <li key={rule} className="submit__rule">
                        {rule}
                      </li>
                    ))}
                  </ul>
                  <p className="submit__sdk-line">{SUBMIT_COPY.sdkLine}</p>
                  <a className="submit__sdk" href={SDK_HREF} download="sap-sdk.js" data-testid="submit-sdk">
                    <DownloadIcon width={20} height={20} />
                    {SUBMIT_COPY.sdk}
                  </a>
                  <a className="submit__sdk submit__guide" href={GUIDE_HREF} target="_blank" rel="noopener" data-testid="submit-guide">
                    {SUBMIT_COPY.guide}
                  </a>
                </div>
                <form className="submit__form" noValidate onSubmit={(event) => void submit(event)} data-testid="submit-form" data-state={sendState} aria-describedby={`${formId}-status`}>
                  <div className="create__field" data-testid="submit-field" data-field="title">
                    <label className="create__label" htmlFor={`${formId}-title-input`}>
                      {SUBMIT_COPY.gameTitle}
                    </label>
                    <input id={`${formId}-title-input`} className="create__input" type="text" value={fields.title} maxLength={SUBMISSION_TITLE_MAX} autoComplete="off" aria-invalid={errorOf('title') ? true : undefined} aria-describedby={errorOf('title') ? errorId('title') : undefined} data-testid="submit-title" onChange={(event) => set('title', event.target.value)} />
                    <FieldError id={errorId('title')} text={errorOf('title')} />
                  </div>

                  <div className="create__field" data-testid="submit-field" data-field="moods">
                    <span className="create__label" id={`${formId}-moods`}>
                      {SUBMIT_COPY.moods}
                    </span>
                    <div className="create__chipset" role="group" aria-labelledby={`${formId}-moods`} aria-describedby={errorOf('moods') ? errorId('moods') : undefined}>
                      {MOODS.map((mood) => {
                        const on = fields.moods.includes(mood);
                        return (
                          <button key={mood} type="button" className="chip" aria-pressed={on} aria-disabled={!on && fields.moods.length >= GAME_MOODS_MAX ? 'true' : undefined} data-mood={mood} onClick={() => toggleMood(mood)}>
                            {MOOD_LABELS[mood]}
                          </button>
                        );
                      })}
                    </div>
                    <FieldError id={errorId('moods')} text={errorOf('moods')} />
                  </div>

                  <ChoiceField label={SUBMIT_COPY.length} name="length" choices={SUBMISSION_LENGTHS} words={LENGTH_WORDS} value={fields.length} onPick={(v) => set('length', v)} error={errorOf('length')} errorId={errorId('length')} groupId={`${formId}-length`} tiles />
                  <ChoiceField label={SUBMIT_COPY.category} name="category" choices={SUBMISSION_CATEGORIES} words={CATEGORY_WORDS} value={fields.category} onPick={(v) => set('category', v)} error={errorOf('category')} errorId={errorId('category')} groupId={`${formId}-category`} />

                  <ChoiceField label={SUBMIT_COPY.song} name="song" choices={SONGS} words={SONG_WORDS} value={fields.song} onPick={(v) => set('song', v === fields.song ? '' : v)} error={undefined} errorId={errorId('song')} groupId={`${formId}-song`} hint={SUBMIT_COPY.songHint}>
                    <SongListen song={fields.song} />
                  </ChoiceField>

                  <div className="create__field" data-testid="submit-field" data-field="note">
                    <label className="create__label" htmlFor={`${formId}-note-input`}>
                      {SUBMIT_COPY.note}
                    </label>
                    <textarea id={`${formId}-note-input`} className="create__input submit__note-field" rows={3} value={fields.note} maxLength={NOTE_TYPED_MAX} aria-invalid={errorOf('note') ? true : undefined} aria-describedby={`${formId}-note-hint`} data-testid="submit-note" onChange={(event) => set('note', event.target.value)} />
                    <p className="create__hint" id={`${formId}-note-hint`}>
                      {SUBMIT_COPY.noteHint}
                    </p>
                    <FieldError id={errorId('note')} text={errorOf('note')} />
                  </div>

                  <div className="create__field" data-testid="submit-field" data-field="build">
                    <span className="create__label" id={`${formId}-file`}>
                      {SUBMIT_COPY.file}
                    </span>
                    <p className="create__hint">{SUBMIT_COPY.fileHint}</p>
                    <div className="submit__file">
                      <button type="button" className="btn btn--ghost submit__pick" aria-describedby={errorOf('build') ? errorId('build') : `${formId}-file`} data-testid="submit-pick" onClick={() => fileInput.current?.click()}>
                        <UploadIcon width={20} height={20} />
                        {file ? SUBMIT_COPY.another : SUBMIT_COPY.pick}
                      </button>
                      {file ? (
                        <span className="submit__file-name" data-testid="submit-file-name">
                          {file.name}, {file.size >= 1024 * 1024 ? t`${(file.size / 1024 / 1024).toFixed(1)} MB` : t`${Math.max(1, Math.round(file.size / 1024))} KB`}
                        </span>
                      ) : null}
                    </div>
                    <input
                      ref={fileInput}
                      type="file"
                      accept=".zip,application/zip,application/x-zip-compressed"
                      hidden
                      tabIndex={-1}
                      data-testid="submit-file"
                      onChange={(event) => {
                        setFile(event.target.files?.[0] ?? null);
                        setIssues((current) => {
                          const next = { ...current };
                          delete next.build;
                          return next;
                        });
                      }}
                    />
                    <FieldError id={errorId('build')} text={errorOf('build')} />
                  </div>

                  <div className="submit__ticks">
                    <Tick label={SUBMIT_COPY.rights} checked={fields.rights} onChange={(v) => set('rights', v)} error={errorOf('rights')} errorId={errorId('rights')} testId="submit-rights" />
                    <Tick label={SUBMIT_COPY.rules} checked={fields.rules} onChange={(v) => set('rules', v)} error={errorOf('rules')} errorId={errorId('rules')} testId="submit-rules-tick" />
                  </div>

                  <button type="submit" className="btn btn--primary submit__send" aria-disabled={sending ? 'true' : undefined} data-testid="submit-send">
                    {SUBMIT_COPY.send}
                  </button>
                  <p className={`submit__status${sendState === 'invalid' || (result && result.outcome !== 'sent') ? ' submit__status--problem' : ''}`} id={`${formId}-status`} role="status" aria-live="polite" data-testid="submit-status" data-state={sendState}>
                    {sending ? SUBMIT_COPY.sending : null}
                    {!sending && Object.keys(issues).length && !result ? SUBMIT_COPY.fixFirst : null}
                    {send.status === 'done' && result?.outcome === 'sent' ? (result.reused ? SUBMIT_COPY.already(send.title) : SUBMIT_COPY.sent(send.title)) : null}
                    {send.status === 'done' && result?.outcome === 'refused' ? refusalWords(result) : null}
                    {send.status === 'done' && result?.outcome === 'failed' ? SUBMIT_COPY.failed : null}
                  </p>
                </form>
              </>
            )}
          </section>
        </div>
      </section>
    </div>
  );
}

/** Where a submission stands, as a tag: live in cyan, checked outlined, in review and hidden on glass, not accepted outlined in the error colour. */
const STATUS_TAG: Readonly<Record<SubmissionItem['status'], string>> = { published: '', checked: 'tag--outline', review: 'tag--glass', rejected: 'tag--outline create__state--no', private: 'tag--glass' };

/** dayLabel's words inside a sentence: today, yesterday, on 12 Nov. */
const updatedWords = (label: string): string => (label === t('Today') || label === t('Yesterday') ? label.toLowerCase() : t`on ${label}`);

function FieldError({ id, text }: { id: string; text: string | undefined }) {
  if (!text) return null;
  return (
    <p className="create__error" id={id} data-testid="submit-error">
      {text}
    </p>
  );
}

function ChoiceField({ label, name, choices, words, value, onPick, error, errorId, groupId, tiles = false, hint, children }: { hint?: string; children?: ReactNode; label: string; name: string; choices: readonly string[]; words: Readonly<Record<string, string>>; value: string; onPick: (value: string) => void; error: string | undefined; errorId: string; groupId: string; tiles?: boolean }) {
  return (
    <div className="create__field" data-testid="submit-field" data-field={name}>
      <span className="create__label" id={groupId}>
        {label}
      </span>
      <div className={tiles ? 'create__tiles' : 'create__chipset'} role="group" aria-labelledby={groupId} aria-describedby={error ? errorId : undefined}>
        {choices.map((choice) => (
          <button key={choice} type="button" className={tiles ? 'chip chip--tile' : 'chip'} aria-pressed={value === choice} data-choice={choice} onClick={() => onPick(choice)}>
            {words[choice] ?? choice}
            {tiles && value === choice ? <CheckIcon width={18} height={18} strokeWidth={2.8} /> : null}
          </button>
        ))}
      </div>
      {children}
      {hint ? <p className="create__hint">{hint}</p> : null}
      <FieldError id={errorId} text={error} />
    </div>
  );
}

function Tick({ label, checked, onChange, error, errorId, testId }: { label: string; checked: boolean; onChange: (value: boolean) => void; error: string | undefined; errorId: string; testId: string }) {
  return (
    <div className="submit__tick">
      <label className="submit__check">
        <input type="checkbox" className="submit__checkbox" checked={checked} required aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} data-testid={testId} onChange={(event) => onChange(event.target.checked)} />
        <span>{label}</span>
      </label>
      <FieldError id={errorId} text={error} />
    </div>
  );
}
