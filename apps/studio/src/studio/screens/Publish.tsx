/**
 * Publish to Swipe & Play, at the foot of Export's Swipe & Play card (inside Swipe & Play only, where the
 * studio has accounts). A guest is sent to sign in; an account ticks the rules, and the studio builds the
 * feed zip with the shared engine (buildSapPackage(p, {sharedRuntime: true})), sends it to the review
 * (publish.ts) and follows where it stands: waiting, being reviewed, published (with a link to its card in
 * the app's feed), or not published with calm reasons. The listing (title, kind of game, moods, length) is checked here first, so it never
 * comes back as a refusal. Above the button, "Ready to publish?" (the polish plan, point 3): a score and advice, never
 * a block (the button does not wait for it).
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Project } from '@sap/mminer/core/schema';
import { estimateFeedBytes, readiness } from '@sap/mminer/export/readiness';
import type { FeedCheck } from '@sap/mminer/export/swipeandplay';
import { buildSapPackage } from '@sap/mminer/export/swipeandplay-build';
import { warmProject } from '../play/frame';
import { keepProject, kept, showToast } from '../store';
import { track } from '../metrics';
import { accessToken, currentAccount, SIGN_IN_URL, type Account } from '../account';
import {
  feedLink, listReviews, pending, projectReview, PUBLISH_RULES, reasonWords, rememberReview, REVIEW_POLL_MS, sendForReview,
  sendWords, statusLine, statusWords, TEEN_PICTURE_RULE, type Review,
} from '../publish';
import { Button } from '../components/ui';
import { ReadinessCard } from './Readiness';
import { PREVIEW_NOT_SENT, previewUploadOn, sendKeptPreview } from '../preview/upload';
import { PREVIEW_POLL_MS, previewLine, previewPending, readPreview, type PreviewState } from '../preview/status';

const unknownAccount: Account = { kind: 'account', id: '', band: null };

/** problems: the listing's (shown here); blocked: the feed checks above have an error. */
export function PublishPanel({ p, problems, blocked }: { p: Project; problems: FeedCheck[]; blocked: boolean }) {
  const [acct, setAcct] = useState<Account | null>(null);
  const [rulesOk, setRulesOk] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [previewNote, setPreviewNote] = useState<string | null>(null);
  // Part 5b: where the preview sent with this review stands (checking, live, or not used and why).
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  // Advice only: the same checklist the review stores with the game, the build's size estimated here.
  const ready = useMemo(() => readiness(p, { bytes: estimateFeedBytes(p) }), [p]);

  const checkAccount = () => {
    setAcct(null);
    void currentAccount().catch(() => unknownAccount).then((a) => { if (alive.current) setAcct(a); });
  };
  useEffect(checkAccount, []);

  // This project's last review on this device: where it stands now.
  useEffect(() => {
    setReview(null);
    setSendError(null);
    if (acct?.kind !== 'account') return;
    const id = projectReview(p.id);
    if (!id) return;
    let live = true;
    void (async () => {
      const token = await accessToken();
      if (!token) return;
      const r = await listReviews(token);
      const mine = r.ok ? r.reviews.find((x) => x.id === id) : undefined;
      if (live && mine) setReview(mine);
      if (mine && previewUploadOn()) {
        const state = await readPreview(id, token);
        if (live) setPreview(state);
      }
    })();
    return () => { live = false; };
  }, [p.id, acct?.kind]);

  // Part 5b: while the preview waits or is being made, a look every 15 s.
  useEffect(() => {
    if (!review || !previewPending(preview)) return;
    let live = true;
    const t = setInterval(() => {
      void (async () => {
        const token = await accessToken();
        if (!token || !live) return;
        const state = await readPreview(review.id, token);
        if (live && state) setPreview(state);
      })();
    }, PREVIEW_POLL_MS);
    return () => { live = false; clearInterval(t); };
  }, [review?.id, preview?.status]);

  // While it waits or is under way: a look every 10 s.
  useEffect(() => {
    if (!review || !pending(review.status)) return;
    let live = true;
    const t = setInterval(() => {
      void (async () => {
        const token = await accessToken();
        if (!token || !live) return;
        const r = await listReviews(token);
        const mine = r.ok ? r.reviews.find((x) => x.id === review.id) : undefined;
        if (live && mine) setReview(mine);
      })();
    }, REVIEW_POLL_MS);
    return () => { live = false; clearInterval(t); };
  }, [review?.id, review?.status]);

  const publish = async () => {
    if (sending) return;
    if (problems.length || blocked) { showToast(problems[0]?.text ?? 'Fix the checks above first.', true); return; }
    if (!rulesOk) { showToast('Tick the rules first.', true); return; }
    setSending(true);
    setSendError(null);
    try {
      const token = await accessToken();
      if (!token) { setAcct({ kind: 'guest' }); setSendError(sendWords('session')); return; }
      // A published game stays editable: an unsaved draft goes to My projects first (keepProject says so).
      if (!kept.peek() && !(await keepProject())) return;
      await warmProject(p);
      // The same project always packs to the same zip, so sending it again finds its review.
      const built = await buildSapPackage(p, { sharedRuntime: true });
      const bad = built.checks.find((c) => c.level === 'error');
      if (bad) { showToast(bad.text, true); return; }
      const r = await sendForReview(built.zip, token, { filename: built.filename });
      if (!alive.current) return;
      if (!r.ok) {
        setSendError(sendWords(r.problem));
        if (r.problem === 'session') setAcct({ kind: 'guest' });
        return;
      }
      rememberReview(p.id, r.review.id);
      setReview({ id: r.review.id, title: p.name, status: r.review.status, reasons: [], game: null, createdAt: '' });
      track('publish', { bytes: built.bytes, reused: r.review.reused });
      // The made preview goes with it only once the server side is live (the flag); off, nothing more is read or sent.
      setPreviewNote(null);
      setPreview(null);
      if (previewUploadOn()) {
        const sent = await sendKeptPreview(p.id, r.review.id, token, acct?.kind === 'account' ? acct.band : null).catch(() => 'failed' as const);
        if (alive.current && sent === 'failed') setPreviewNote(PREVIEW_NOT_SENT);
        if (alive.current && sent === 'sent') setPreview({ status: 'queued', reason: null });
      }
      showToast(r.review.reused ? 'You sent this exact build before: here is where it stands.' : `${p.name} is in line for review.`);
    } catch (e) {
      if (alive.current) setSendError(`The build failed: ${(e as Error).message}`);
    } finally {
      if (alive.current) setSending(false);
    }
  };

  if (!acct) return <div class="mm-hint" data-testid="publish-checking">Checking your account…</div>;

  if (acct.kind !== 'account') {
    return (
      <div class="mm-card is-warn" style={{ gap: 8, padding: '10px 12px', borderRadius: 12 }} data-testid="publish-guest">
        <span style={{ lineHeight: 1.4 }}><b>Sign in to publish.</b> <span class="mm-muted">Games in the feed come from Swipe & Play accounts. Your game stays here while you sign in.</span></span>
        <div class="mm-row" style={{ gap: 8 }}>
          <a class="mm-btn is-primary" href={SIGN_IN_URL} style={{ flex: 1, justifyContent: 'center' }}>Sign in</a>
          <Button variant="ghost" onClick={checkAccount}>I signed in</Button>
        </div>
      </div>
    );
  }

  const tone = !review ? '' : review.status === 'published' ? 'ok' : review.status === 'refused' ? 'bad' : 'warn';
  const play = review?.status === 'published' ? feedLink(review.game) : null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="publish">
      <span style={{ fontWeight: 600, marginTop: 4 }}>Publish to the feed</span>
      {acct.band === 'teen' ? <div class="mm-card is-warn" style={{ padding: '8px 10px', borderRadius: 10, lineHeight: 1.4 }} data-testid="publish-teen">{TEEN_PICTURE_RULE}</div> : null}
      <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, lineHeight: 1.4, color: 'var(--muted)' }}>
        {PUBLISH_RULES.map((rule) => <li key={rule}>{rule}</li>)}
      </ul>
      <label class="mm-toggle" style={{ border: 0, background: 'transparent', padding: 0, minHeight: 32 }}>
        <span>I made this game and it follows these rules</span>
        <input type="checkbox" checked={rulesOk} onChange={(e) => setRulesOk((e.currentTarget as HTMLInputElement).checked)} data-testid="publish-rules" />
      </label>
      {problems.map((c, i) => (
        <div key={i} class="mm-card is-bad" style={{ padding: '8px 10px', borderRadius: 10, lineHeight: 1.4 }}><b style={{ color: 'var(--red-text)' }}>Before publishing</b> <span class="mm-muted">{c.text}</span></div>
      ))}
      <ReadinessCard r={ready} />
      <button class="mm-btn is-primary is-block" style={{ height: 48, borderRadius: 14 }} disabled={sending || blocked || problems.length > 0 || !rulesOk} title={blocked ? 'Fix the checks above first' : undefined} onClick={() => void publish()} data-testid="publish-send">
        {sending ? 'Sending…' : review ? 'Publish again' : 'Publish to Swipe & Play'}
      </button>
      {previewNote ? <div class="mm-card is-warn" style={{ padding: '8px 10px', borderRadius: 10, lineHeight: 1.4 }} role="status" data-testid="publish-preview-note">{previewNote}</div> : null}
      {sendError ? <div class="mm-card is-bad" style={{ padding: '8px 10px', borderRadius: 10, lineHeight: 1.4 }} role="alert" data-testid="publish-error">{sendError}</div> : null}
      {review ? (
        <div class={`mm-card is-${tone}`} style={{ padding: '10px 12px', borderRadius: 12, gap: 6 }} role="status" data-testid="publish-review" data-status={review.status}>
          <span style={{ lineHeight: 1.4 }}><b>{statusWords(review.status)}</b> <span class="mm-muted">{statusLine(review.status)}</span></span>
          {review.status === 'refused' && review.reasons.length ? (
            <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, lineHeight: 1.4 }}>
              {review.reasons.map((r, i) => <li key={i}>{reasonWords(r)}</li>)}
            </ul>
          ) : null}
          {play ? (
            <a class="mm-btn is-primary" href={play} style={{ justifyContent: 'center' }} data-testid="publish-play">Play it in the feed</a>
          ) : null}
          {review.status === 'error' ? <Button variant="accent" disabled={sending || !rulesOk} onClick={() => void publish()} title={rulesOk ? undefined : 'Tick the rules first'}>Send again</Button> : null}
        </div>
      ) : null}
      {review && preview ? (
        <div class={`mm-card is-${previewLine(preview).tone}`} style={{ padding: '8px 10px', borderRadius: 10, lineHeight: 1.4 }} role="status" data-testid="publish-preview" data-status={preview.status}>
          <b>Preview</b> <span class="mm-muted">{previewLine(preview).text}</span>
        </div>
      ) : null}
    </div>
  );
}
