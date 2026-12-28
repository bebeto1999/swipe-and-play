/**
 * Publish to Swipe & Play, on the Export screen (inside Swipe & Play only, where the studio has accounts). One piece of
 * state, `usePublish`, drives two parts:
 * - `PublishPanel`, at the foot of Export's Swipe & Play card: a guest is sent to sign in; an account reads and ticks the
 *   rules, sees what the listing still needs, the "Ready to publish?" advice, and where the review stands: waiting,
 *   being reviewed, published (with a link to its card in the app's feed), or not published with calm reasons;
 * - `PublishBar`, at the bottom of the screen: the big button ("Publish to Swipe And Play", or "Update my game" when the
 *   project already has a game in the feed), and right above it the checklist of what Publish REQUIRES, each ticked or
 *   not (the owner, 2026-12-14: "you can only publish if all the conditions are filled"): signed in, the game has an end,
 *   the listing is complete and nothing blocks the build, the rules are ticked (`publishConditions`). The button waits
 *   for all four. The rest of "Ready to publish?" (the polish plan, point 3: sound, instructions, a cover…) is advice:
 *   the button does not wait for it.
 * The studio builds the feed zip with the shared engine (buildSapPackage(p, {sharedRuntime: true})) and sends it to the
 * review (publish.ts). The listing (title, kind of game, moods, length) is checked here first, so it never comes back as
 * a refusal.
 *
 * Game updates (2026-12-14): a project that has a game in the feed (publish.ts `projectGame`, learnt from its published
 * review) sends the game's id with the build, and the build that passes replaces that game's version: same card, likes,
 * comments and best scores. The panel says so before the creator presses the button.
 */
import { t as tr } from '@sap/shared/i18n';
import { said } from '@/i18n/say';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Project } from '@sap/mminer/core/schema';
import { estimateFeedBytes, readiness, type Readiness } from '@sap/mminer/export/readiness';
import { endsRuns, type FeedCheck } from '@sap/mminer/export/swipeandplay';
import { buildSapPackage } from '@sap/mminer/export/swipeandplay-build';
import { warmProject } from '../play/frame';
import { keepProject, kept, showToast } from '../store';
import { track } from '../metrics';
import { accessToken, currentAccount, SIGN_IN_URL, type Account } from '../account';
import {
  conditionsMet, feedLink, forgetGame, gameOfReviews, LAST_VERSION_WAITS, listReviews, pending, projectGame, projectReview, publishButtonWords, publishConditions,
  PUBLISH_RULES, reasonWords, rememberGame, rememberReview, REVIEW_POLL_MS, sendForReview, sendWords, statusLine, statusWords, TEEN_PICTURE_RULE,
  UPDATE_LINE, type PublishCondition, type PublishConditionId, type Review, type SendProblem,
} from '../publish';
import { Button } from '../components/ui';
import { ReadinessCard } from './Readiness';
import { PREVIEW_NOT_SENT, previewUploadOn, sendKeptPreview } from '../preview/upload';
import { PREVIEW_POLL_MS, previewLine, previewPending, readPreview, type PreviewState } from '../preview/status';

const unknownAccount: Account = { kind: 'account', id: '', band: null };
/** Projects whose build is on its way now. It outlives the screen: a creator may leave it, change the game and be back before the answer. */
const onItsWay = new Set<string>();

/** Publish's state and actions, shared by the panel in the card and the bar at the bottom. */
export interface Publishing {
  /** Null while the account is being checked. */
  acct: Account | null;
  checkAccount: () => void;
  rulesOk: boolean;
  setRulesOk: (ok: boolean) => void;
  /** The listing's problems (shown in the panel). */
  problems: FeedCheck[];
  sending: boolean;
  sendError: string | null;
  /** This project's last review, where it stands. */
  review: Review | null;
  previewNote: string | null;
  preview: PreviewState | null;
  /** The game this project has in the feed (the next Publish updates it), or null. */
  game: string | null;
  /** Whether this project has a published game on Swipe & Play (the downloads wait for it). */
  published: boolean;
  /** "Ready to publish?": advice, never a block (its ending point aside: `conditions`). */
  ready: Readiness | null;
  /** What Publish requires, each ticked or not. */
  conditions: PublishCondition[];
  /** Every condition holds and nothing is being sent. */
  canSend: boolean;
  publish: () => Promise<void>;
}

/**
 * Publish for one project (null: no project, or the studio has no accounts here: nothing is asked or sent).
 * problems: the listing's; blocked: the feed checks have an error.
 */
export function usePublish(p: Project | null, problems: FeedCheck[], blocked: boolean): Publishing {
  const [acct, setAcct] = useState<Account | null>(null);
  const [rulesOk, setRulesOk] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [previewNote, setPreviewNote] = useState<string | null>(null);
  // Part 5b: where the preview sent with this review stands (checking, live, or not used and why).
  const [preview, setPreview] = useState<PreviewState | null>(null);
  // Game updates: the game this project has in the feed, as this device remembers it.
  const [game, setGame] = useState<string | null>(() => (p ? projectGame(p.id) : null));
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const on = p !== null;
  // Advice: the same checklist the review stores with the game, the build's size estimated here.
  const ready = useMemo(() => (p ? readiness(p, { bytes: estimateFeedBytes(p) }) : null), [p]);
  // Required: the game has an end (the review refuses one that has none).
  const ends = useMemo(() => (p ? endsRuns(p) : false), [p]);

  const checkAccount = () => {
    setAcct(null);
    void currentAccount().catch(() => unknownAccount).then((a) => { if (alive.current) setAcct(a); });
  };
  useEffect(() => { if (on) checkAccount(); }, [on]);

  /** The server's row, keeping what this device knows it was sent as when the server does not say. */
  const takeReview = (mine: Review) => setReview((was) => (was && was.id === mine.id && !mine.replaces && was.replaces ? { ...mine, replaces: was.replaces } : mine));

  // This project's last review on this device, where it stands now, and the game it has in the feed.
  useEffect(() => {
    setReview(null);
    setSendError(null);
    setGame(p ? projectGame(p.id) : null);
    if (!p || acct?.kind !== 'account') return;
    const id = projectReview(p.id);
    if (!id) return;
    let live = true;
    void (async () => {
      const token = await accessToken();
      if (!token) return;
      const r = await listReviews(token);
      const mine = r.ok ? r.reviews.find((x) => x.id === id) : undefined;
      if (live && mine) setReview(mine);
      // A game published before the studio kept its id (or on a cleared device) is learnt from its review.
      const known = r.ok ? gameOfReviews(r.reviews, id) : null;
      if (known) {
        rememberGame(p.id, known);
        if (live) setGame(known);
      }
      if (mine && previewUploadOn()) {
        const state = await readPreview(id, token);
        if (live) setPreview(state);
      }
    })();
    return () => { live = false; };
  }, [p?.id, acct?.kind]);

  // A review that passed: its game is the one the next Publish updates.
  useEffect(() => {
    if (!p || review?.status !== 'published' || !review.game) return;
    rememberGame(p.id, review.game);
    setGame(projectGame(p.id));
  }, [p?.id, review?.status, review?.game]);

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
        if (live && mine) takeReview(mine);
      })();
    }, REVIEW_POLL_MS);
    return () => { live = false; clearInterval(t); };
  }, [review?.id, review?.status]);

  const conditions = publishConditions({
    account: !acct ? 'checking' : acct.kind === 'account' ? 'account' : 'guest',
    ends,
    problems: problems.map((c) => said(c.text)),
    blocked,
    rulesOk,
  });
  const canSend = on && conditionsMet(conditions) && !sending;

  /** It did not go. A creator who left the screen meanwhile reads it where they are. */
  const tell = (words: string) => { if (alive.current) setSendError(words); else showToast(words, true); };
  const failed = (problem: SendProblem) => {
    tell(sendWords(problem));
    if (!alive.current) return;
    if (problem === 'session') setAcct({ kind: 'guest' });
    if (problem === 'update-gone') setGame(null);
  };

  const publish = async () => {
    if (!p || sending) return;
    const missing = conditions.find((c) => !c.ok);
    if (missing) { showToast(missing.text, true); return; }
    if (onItsWay.has(p.id)) { setSendError(LAST_VERSION_WAITS); return; }
    onItsWay.add(p.id);
    setSending(true);
    setSendError(null);
    // The button is free again once, when this build is in or did not go: by the time its preview is up, the next one may be on its way.
    let held = true;
    const free = () => {
      if (!held) return;
      held = false;
      onItsWay.delete(p.id);
      if (alive.current) setSending(false);
    };
    try {
      const token = await accessToken();
      if (!token) { failed('session'); return; }
      // A last version whose game is not known here yet: its review says which one, or this build would be a second game.
      const last = projectReview(p.id);
      if (last && !projectGame(p.id)) {
        const listed = await listReviews(token);
        if (!listed.ok) { failed(listed.problem); return; }
        if (listed.reviews.some((r) => r.id === last && pending(r.status))) { tell(LAST_VERSION_WAITS); return; }
        const known = gameOfReviews(listed.reviews, last);
        if (known) rememberGame(p.id, known);
      }
      // A published game stays editable: an unsaved draft goes to My projects first (keepProject says so).
      if (!kept.peek() && !(await keepProject())) return;
      await warmProject(p);
      // The same project always packs to the same zip, so sending it again finds its review.
      const built = await buildSapPackage(p, { sharedRuntime: true });
      const bad = built.checks.find((c) => c.level === 'error');
      if (bad) { showToast(said(bad.text), true); return; }
      // Game updates: a project with a game in the feed updates it; Swipe & Play never makes a second one by surprise.
      const replaces = projectGame(p.id);
      const r = await sendForReview(built.zip, token, { filename: built.filename, replaces });
      if (!r.ok) {
        // The game is gone from Swipe & Play: the link is dropped, and the words say the next press makes a new game.
        if (r.problem === 'update-gone') forgetGame(p.id);
        failed(r.problem);
        return;
      }
      // Kept whether or not the creator is still on this screen: without it the next Publish would make a second game.
      rememberReview(p.id, r.review.id);
      free();
      track('publish', { bytes: built.bytes, reused: r.review.reused, update: replaces !== null });
      if (alive.current) {
        setReview({ id: r.review.id, title: p.name, status: r.review.status, reasons: [], game: null, replaces, createdAt: '' });
        setPreviewNote(null);
        setPreview(null);
      }
      showToast(r.review.reused ? tr('You sent this exact version before: here is where it stands.') : replaces ? tr`Your update of ${p.name} is in line for review.` : tr`${p.name} is in line for review.`);
      // A review already decided (the same version sent again) is read once: its game and its reasons.
      if (!pending(r.review.status)) {
        const listed = await listReviews(token);
        const mine = listed.ok ? listed.reviews.find((x) => x.id === r.review.id) : undefined;
        if (alive.current && mine) takeReview(mine);
      }
      // The made preview goes with it only once the server side is live (the flag); off, nothing more is read or sent.
      // Last, and not waited for by the button: the game is already in line.
      if (previewUploadOn()) {
        const sent = await sendKeptPreview(p.id, r.review.id, token, acct?.kind === 'account' ? acct.band : null).catch(() => 'failed' as const);
        // (Said of this version only: a newer one sent meanwhile has a preview of its own.)
        const shown = alive.current && projectReview(p.id) === r.review.id;
        if (shown && sent === 'failed') setPreviewNote(PREVIEW_NOT_SENT);
        if (shown && sent === 'sent') setPreview({ status: 'queued', reason: null });
      }
    } catch (e) {
      tell(tr`The build failed: ${(e as Error).message}`);
    } finally {
      free();
    }
  };

  return {
    acct, checkAccount, rulesOk, setRulesOk, problems, sending, sendError, review, previewNote, preview, game,
    published: game !== null || review?.status === 'published',
    ready, conditions, canSend, publish,
  };
}

/** The part in Export's Swipe & Play card: sign in, the rules, what the listing needs, the advice, where the review stands. */
export function PublishPanel({ pub }: { pub: Publishing }) {
  const { acct, review, preview } = pub;
  if (!acct) return <div class="mm-hint" data-testid="publish-checking">{tr('Checking your account…')}</div>;

  if (acct.kind !== 'account') {
    return (
      <div class="mm-card is-warn" style={{ gap: 8, padding: '10px 12px', borderRadius: 12 }} data-testid="publish-guest">
        <span style={{ lineHeight: 1.4 }}><b>{tr('Sign in to publish.')}</b> <span class="mm-muted">{tr('Games in the feed come from Swipe & Play accounts. Your game stays here while you sign in.')}</span></span>
        <div class="mm-row" style={{ gap: 8 }}>
          <a class="mm-btn is-primary" href={SIGN_IN_URL} style={{ flex: 1, justifyContent: 'center' }}>{tr('Sign in')}</a>
          <Button variant="ghost" onClick={pub.checkAccount}>{tr('I signed in')}</Button>
        </div>
      </div>
    );
  }

  const update = !!review?.replaces;
  const tone = !review ? '' : review.status === 'published' ? 'ok' : review.status === 'refused' ? 'bad' : 'warn';
  const play = review?.status === 'published' ? feedLink(review.game) : null;
  const needsEnd = pub.conditions.some((c) => c.id === 'end' && !c.ok);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="publish">
      <span style={{ fontWeight: 600, marginTop: 4 }}>{pub.game ? tr('Update your game in the feed') : tr('Publish to the feed')}</span>
      {pub.game ? <div class="mm-card is-accent" style={{ padding: '8px 10px', borderRadius: 10, lineHeight: 1.4 }} data-testid="publish-update">{UPDATE_LINE}</div> : null}
      {acct.band === 'teen' ? <div class="mm-card is-warn" style={{ padding: '8px 10px', borderRadius: 10, lineHeight: 1.4 }} data-testid="publish-teen">{TEEN_PICTURE_RULE}</div> : null}
      <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, lineHeight: 1.4, color: 'var(--muted)' }}>
        {PUBLISH_RULES.map((rule) => <li key={rule}>{rule}</li>)}
      </ul>
      <label class="mm-toggle" style={{ border: 0, background: 'transparent', padding: 0, minHeight: 32 }}>
        <span>{tr('I made this game and it follows these rules')}</span>
        <input type="checkbox" checked={pub.rulesOk} onChange={(e) => pub.setRulesOk((e.currentTarget as HTMLInputElement).checked)} data-testid="publish-rules" />
      </label>
      {pub.problems.map((c, i) => (
        <div key={i} class="mm-card is-bad" style={{ padding: '8px 10px', borderRadius: 10, lineHeight: 1.4 }}><b style={{ color: 'var(--red-text)' }}>{tr('Before publishing')}</b> <span class="mm-muted">{said(c.text)}</span></div>
      ))}
      {pub.ready ? <ReadinessCard r={pub.ready} needsEnd={needsEnd} /> : null}
      {pub.previewNote ? <div class="mm-card is-warn" style={{ padding: '8px 10px', borderRadius: 10, lineHeight: 1.4 }} role="status" data-testid="publish-preview-note">{pub.previewNote}</div> : null}
      {pub.sendError ? <div class="mm-card is-bad" style={{ padding: '8px 10px', borderRadius: 10, lineHeight: 1.4 }} role="alert" data-testid="publish-error">{pub.sendError}</div> : null}
      {review ? (
        <div class={`mm-card is-${tone}`} style={{ padding: '10px 12px', borderRadius: 12, gap: 6 }} role="status" data-testid="publish-review" data-status={review.status} data-update={String(update)}>
          <span style={{ lineHeight: 1.4 }}><b>{statusWords(review.status, update)}</b> <span class="mm-muted">{statusLine(review.status, update)}</span></span>
          {review.status === 'refused' && review.reasons.length ? (
            <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, lineHeight: 1.4 }}>
              {review.reasons.map((r, i) => <li key={i}>{reasonWords(r)}</li>)}
            </ul>
          ) : null}
          {play ? (
            <a class="mm-btn is-primary" href={play} style={{ justifyContent: 'center' }} data-testid="publish-play">{tr('Play it in the feed')}</a>
          ) : null}
          {review.status === 'error' ? <Button variant="accent" disabled={!pub.canSend} onClick={() => void pub.publish()} title={pub.canSend ? undefined : pub.conditions.find((c) => !c.ok)?.text}>{tr('Send again')}</Button> : null}
        </div>
      ) : null}
      {review && preview ? (
        <div class={`mm-card is-${previewLine(preview).tone}`} style={{ padding: '8px 10px', borderRadius: 10, lineHeight: 1.4 }} role="status" data-testid="publish-preview" data-status={preview.status}>
          <b>{tr('Preview')}</b> <span class="mm-muted">{previewLine(preview).text}</span>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The bottom of the Export screen: what Publish requires, each ticked or not, then the big button. A condition that
 * does not hold says what is missing; "Show" takes the creator to where it is fixed (`onShow`), and a guest gets the
 * sign-in link. Under the button, one line of where the last send stands (the details are in the panel).
 */
export function PublishBar({ pub, onShow }: { pub: Publishing; onShow?: (id: PublishConditionId) => void }) {
  const { review } = pub;
  const update = !!review?.replaces;
  const guest = pub.acct !== null && pub.acct.kind !== 'account';
  const missing = pub.conditions.find((c) => !c.ok);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="publish-bar">
      <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, lineHeight: 1.35 }} aria-label={tr('Needed to publish')} data-testid="publish-conditions">
        {pub.conditions.map((c) => (
          <li key={c.id} data-condition={c.id} data-ok={String(c.ok)} style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
            <span aria-hidden="true" style={{ flex: 'none', width: 14, fontWeight: 700, color: c.ok ? 'var(--green-text)' : 'var(--red-text)' }}>{c.ok ? '✓' : '○'}</span>
            <span style={{ flex: 1, minWidth: 0, ...(c.ok ? { color: 'var(--muted)' } : { fontWeight: 600 }) }}>
              <span class="mm-sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{c.ok ? tr('Done: ') : tr('Missing: ')}</span>{c.text}
            </span>
            {c.ok ? null : c.id === 'account'
              ? (guest ? <a href={SIGN_IN_URL} style={{ flex: 'none', color: 'var(--accent)', fontWeight: 600 }} data-testid="publish-signin">{tr('Sign in')}</a> : null)
              : (onShow ? <button type="button" style={{ flex: 'none', color: 'var(--accent)', fontWeight: 600 }} onClick={() => onShow(c.id)}>{tr('Show')}</button> : null)}
          </li>
        ))}
      </ul>
      <button class="mm-btn is-primary is-block" style={{ height: 52, borderRadius: 14, fontSize: 15 }} disabled={!pub.canSend} title={missing?.text} onClick={() => void pub.publish()} data-testid="publish-send">
        {pub.sending ? tr('Sending…') : publishButtonWords(pub.game !== null)}
      </button>
      <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', lineHeight: 1.4 }} role="status" data-testid="publish-bar-status">
        {pub.sendError
          ? <span style={{ color: 'var(--red-text)' }}>{pub.sendError}</span>
          : review
            ? <><b>{statusWords(review.status, update)}.</b> {review.status === 'refused' ? tr('The reasons are in the Swipe & Play card above.') : review.status === 'published' ? (update ? tr('The feed plays this version now.') : tr('It is in the feed now.')) : review.status === 'error' ? tr('Send it again: it does not count twice.') : tr('You can leave this page.')}</>
            : pub.game
              ? tr('Your game is in the feed. Publishing again updates it; nothing is lost.')
              : tr('Every game is checked before anyone plays it.')}
      </div>
    </div>
  );
}
