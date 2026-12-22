/**
 * Export: one HTML file you own. Size budget, quality on the player's device, checks, the splash
 * and store-package switches, and the download. Matches the Export artboard of the design canvas.
 *
 * Inside Swipe & Play (the studio has accounts: `accountsOn()`), since 2026-12-14 (the owner):
 * - the big button at the bottom is Publish ("Publish to Swipe And Play", or "Update my game" when the project
 *   already has a game in the feed), with the checklist of what Publish requires right above it; it waits until
 *   every condition holds (Publish.tsx `PublishBar`, publish.ts `publishConditions`);
 * - "games made in the engine should always be published in swipe and play before any export": every download
 *   here (the HTML file with its store package, the Swipe & Play zip) is a secondary button, locked until this
 *   project has a published game (publish.ts `downloadsLocked`), with one line saying why.
 * The studio on its own (no accounts) is as before: the big button downloads the HTML file.
 */
import { t as tr } from '@sap/shared/i18n';
import { named, said, sizeText } from '@/i18n/say';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { FEED_CATEGORIES, FEED_MOODS, type Asset, type FeedCategory, type FeedMood, type FeedSettings, type Project, type QualityTier } from '@sap/mminer/core/schema';
import { newAsset } from '@sap/mminer/core/defaults';
import { getBlob, putBlob } from '@sap/mminer/storage/db';
import { runtimeSize } from '@sap/mminer/export/runtime-source';
import { computeSizes, formatMB, loadTimeTip, slugify } from '@sap/mminer/export/sizes';
import { runChecks, type CheckItem } from '@sap/mminer/export/checks';
import { buildHtml, bytesToBlob, downloadBlob, dracoDataUrls, needsDraco } from '@sap/mminer/export/bundle';
import { buildStorePackage, storePackageFilename } from '@sap/mminer/export/store-package';
import { SAP_MOODS_MAX, SAP_TITLE_MAX, endsRuns, noEndingText, sapChecks, sapListingChecks, type FeedCheck } from '@sap/mminer/export/swipeandplay';
import { DESCRIPTION_MAX, descriptionLength, descriptionProblemText, descriptionProblems, tidyDescription } from '@sap/mminer/export/description';
import { prefillDescription, setDescription } from '../description';
import { PublishBar, PublishPanel, usePublish, type Publishing } from './Publish';
import { DOWNLOAD_LOCKED_LINE, downloadsLocked, type PublishConditionId } from '../publish';
import { PreviewRow } from './PreviewRow';
import { warmProject } from '../play/frame';
import { buildSapPackage } from '@sap/mminer/export/swipeandplay-build';
import { feedStarts, resultsScenes } from '@sap/mminer/runtime/feed';
import { project, update, showToast } from '../store';
import { go } from '../router';
import { getPlan } from '@sap/mminer/core/plan';
import { track } from '../metrics';
import { accountsOn } from '../account';
import { Button, Chip, IconButton, Label, Segmented, TopBar } from '../components/ui';
import { Icon } from '../components/icons';

const TIER_LABEL: Record<QualityTier, string> = { low: tr('Low'), medium: tr('Medium'), high: tr('High') };
const TIERS: Array<{ value: QualityTier; label: string }> = [{ value: 'low', label: tr('Low') }, { value: 'medium', label: tr('Medium') }, { value: 'high', label: tr('High') }];

/**
 * Bumps once the play frame has answered for the project's scripts (the checks run them there), so the
 * checks recompute with the answers.
 */
function useScriptsChecked(p: Project | null): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!p) return;
    let alive = true;
    void warmProject(p).then((fresh) => { if (alive && fresh) setN((x) => x + 1); }, () => undefined);
    return () => { alive = false; };
  }, [p]);
  return n;
}

export function ExportScreen() {
  const p = project.value;
  const plan = getPlan();
  const [engineBytes, setEngineBytes] = useState<number | null>(null);
  const [runtimeOk, setRuntimeOk] = useState(true);
  const [dracoMissing, setDracoMissing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    runtimeSize().then((n) => { if (!alive) return; setEngineBytes(n); setRuntimeOk(n > 0); });
    return () => { alive = false; };
  }, []);

  const draco = p ? needsDraco(p) : false;
  useEffect(() => {
    if (!draco) { setDracoMissing(false); return; }
    let alive = true;
    dracoDataUrls().then((d) => { if (alive) setDracoMissing(!d); });
    return () => { alive = false; };
  }, [draco]);

  const sizes = useMemo(() => (p ? computeSizes(p, engineBytes ?? 0) : null), [p, engineBytes]);
  const checked = useScriptsChecked(p);
  const checks = useMemo(() => (p ? runChecks(p, runtimeOk, { dracoMissing }) : null), [p, runtimeOk, dracoMissing, checked]);
  // Swipe & Play: the feed build's checks and, inside Swipe & Play, the listing and Publish (one state for the
  // panel in the card and the big button at the bottom).
  const accounts = accountsOn();
  const feedChecks = useMemo(() => (p ? sapChecks(p) : []), [p, checked]);
  const blocked = feedChecks.some((c) => c.level === 'error');
  const listing = useMemo(() => (accounts && p ? sapListingChecks(p) : []), [p, accounts]);
  const pub = usePublish(accounts ? p : null, listing, blocked);
  // Inside Swipe & Play a game is published there before any download.
  const locked = downloadsLocked(accounts, pub.published);

  if (!p || !sizes || !checks) {
    return <><TopBar title={tr('Export')} left={<IconButton icon="back" label={tr('Back')} onClick={() => go('games')} />} /><div class="mm-body"><div class="mm-empty">{tr('Open a game first.')}</div></div></>;
  }

  const slug = slugify(p.name);
  const q = p.settings.quality;
  const splashOn = plan === 'free' ? true : p.settings.splash;
  const storeOn = plan === 'creator' && p.settings.storePackage;
  const images = p.assets.filter((a) => a.kind === 'image');

  const setQuality = (mode: Project['settings']['quality']['mode']) => update((d) => { d.settings.quality.mode = mode; });
  const setTier = (tier: QualityTier) => update((d) => { d.settings.quality.tier = tier; });

  const removeAsset = (a: Asset) => {
    update((d) => { d.assets = d.assets.filter((x) => x.id !== a.id); });
    showToast(tr`${a.name} removed. Undo with Ctrl+Z.`);
  };

  const makeIcon = async () => {
    try {
      const blob = await drawLetterIcon(p.name);
      const asset = newAsset(`${p.name} icon`, 'image', 'import', blob.size, { width: 512, height: 512, generated: 'icon' });
      asset.mime = 'image/png';
      asset.blobKey = `${p.id}/${asset.id}`;
      await putBlob(asset.blobKey, blob);
      update((d) => { d.assets.push(asset); d.settings.icon = asset.id; });
      showToast(tr('Icon made from the first letter. Change it any time in Assets.'));
    } catch (e) { showToast(tr`Could not make the icon: ${(e as Error).message}`, true); }
  };

  const download = async () => {
    if (busy || locked) return;
    setBusy(true);
    try {
      await warmProject(p);
      const built = await buildHtml(p);
      downloadBlob(built.filename, new Blob([built.html], { type: 'text/html' }));
      track('export', { bytes: built.bytes, store: storeOn, plan });
      showToast(tr`${built.filename} downloaded. The file is yours.`);
      if (storeOn) {
        const iconPng = await iconPngBytes(p);
        const zip = buildStorePackage(p, { html: built.html, iconPng });
        setTimeout(() => downloadBlob(storePackageFilename(p), bytesToBlob(zip, 'application/zip')), 300);
      }
      if (built.warnings.length) setTimeout(() => showToast(said(built.warnings[0]), true), 2600);
    } catch (e) {
      showToast(tr`Export failed: ${(e as Error).message}`, true);
    } finally { setBusy(false); }
  };

  const barMax = Math.max(sizes.total, sizes.budget);

  /** Takes the creator to where a condition of Publish is met. */
  const showCondition = (id: PublishConditionId) => {
    const target = id === 'rules' ? '[data-testid="publish-rules"]' : id === 'end' ? '[data-testid="run-ends-on"]' : blocked ? '[data-testid="sap-checks"]' : '[data-testid="sap-card"]';
    const el = document.querySelector<HTMLElement>(target);
    if (!el) return;
    el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    el.focus?.({ preventScroll: true });
  };

  return (
    <>
      <TopBar title={tr('Export')} subtitle={accounts ? tr`${p.name} · publish it, then the file is yours` : tr`${p.name} · one HTML file you own`} left={<IconButton icon="back" label={tr('Back to the scene')} onClick={() => go('scene')} />} />
      <div class="mm-body" style={{ gap: 12, padding: '14px 16px' }}>

        <div class="mm-card" style={{ gap: 8, borderRadius: 14, padding: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ fontWeight: 600 }}>{tr('Size')}</span>
            <span style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: 18, color: sizes.over ? 'var(--red-text)' : undefined }}>
              {engineBytes === null ? '…' : sizeText(formatMB(sizes.total))} <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--muted)' }}>{tr`of ${p.settings.budgetMB} MB budget`}</span>
            </span>
          </div>
          <div class="mm-bar-stack" style={{ height: 8 }} role="img" aria-label={tr`${sizeText(formatMB(sizes.total))} of ${p.settings.budgetMB} MB`}>
            {sizes.segments.filter((s) => s.bytes > 0).map((s) => <div key={s.key} style={{ width: `${(s.bytes / barMax) * 100}%`, background: s.color, minWidth: 2 }} />)}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 12px', fontSize: 11, color: 'var(--muted)' }}>
            {sizes.segments.map((s) => <span key={s.key}><span style={{ color: s.color }}>■</span> {named(s.label)} {s.builtIn ? tr('built in') : sizeText(formatMB(s.bytes))}</span>)}
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>
            {said(loadTimeTip(sizes.total))}
            {sizes.over ? ` ${tr('The game is over its budget: it still exports, but players wait longer. Raise the budget in Settings or remove files.')}` : ''}
          </div>
          {sizes.unused.slice(0, 2).map((u) => (
            <div key={u.asset.id} class="mm-row" style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>
              <span class="grow">{tr`Tip: ${u.asset.name} is unused in any scene, removing it saves ${sizeText(formatMB(u.bytes))}.`}</span>
              <Button size="xs" variant="ghost" onClick={() => removeAsset(u.asset)}>{tr('Remove')}</Button>
            </div>
          ))}
        </div>

        <Label>{tr('Quality on the player\'s device')}</Label>
        <div class="mm-grid-3">
          <QualityTile on={q.mode === 'auto'} title={tr('Auto')} sub={tr('picks per phone')} onClick={() => setQuality('auto')} />
          <QualityTile on={q.mode === 'auto-cap'} title={tr('Auto + cap')} sub={tr`never below ${TIER_LABEL[q.mode === 'auto-cap' ? q.tier : 'medium']}`} onClick={() => { update((d) => { d.settings.quality.mode = 'auto-cap'; if (d.settings.quality.tier === 'low') d.settings.quality.tier = 'medium'; }); }} />
          <QualityTile on={q.mode === 'fixed'} title={tr('Fixed')} sub={tr('one tier for all')} onClick={() => setQuality('fixed')} />
        </div>
        {q.mode !== 'auto' ? (
          <div class="mm-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Segmented<QualityTier> value={q.tier} options={TIERS} onChange={setTier} />
            <div class="mm-hint">{q.mode === 'auto-cap' ? tr('Phones that would pick a lower tier get this one instead. Low turns shadows and effects off.') : tr('Every phone runs this tier. High needs a recent phone; Low turns shadows and effects off.')}</div>
          </div>
        ) : null}

        <Label>{tr('Checks')}</Label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {checks.items.map((item, i) => (
            <CheckCard key={i} item={item}>
              {item.fix === 'icon' ? (
                <div class="mm-row" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                  <Button size="xs" variant="accent" onClick={() => void makeIcon()}>{tr('Make one')}</Button>
                  {images.length > 0 ? (
                    <select style={{ minHeight: 32, padding: '0 8px', fontSize: 12, flex: 1 }} value="" onChange={(e) => { const id = (e.currentTarget as HTMLSelectElement).value; if (id) update((d) => { d.settings.icon = id; }); }}>
                      <option value="">{tr('Use an image…')}</option>
                      {images.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  ) : null}
                </div>
              ) : null}
            </CheckCard>
          ))}
        </div>

        <div class="mm-card" style={{ gap: 8 }}>
          <label class="mm-toggle" style={{ border: 0, background: 'transparent', padding: 0, minHeight: 32 }}>
            <span><span>{tr('"Made with mMiner" splash')}</span><span class="mm-muted"> · {plan === 'free' ? tr('free plan') : tr('creator plan')}</span></span>
            <input type="checkbox" checked={splashOn} disabled={plan === 'free'} title={plan === 'free' ? tr('The free plan keeps the splash on') : undefined}
              onChange={(e) => { if (plan === 'free') return; const v = (e.currentTarget as HTMLInputElement).checked; update((d) => { d.settings.splash = v; }); }} />
          </label>
          <label class="mm-toggle" style={{ border: 0, background: 'transparent', padding: 0, minHeight: 32 }}>
            <span><span>{tr('Also make a store package (Android, iOS)')}</span>{plan === 'free' ? <span class="mm-muted"> {tr('· creator plan')}</span> : null}</span>
            <input type="checkbox" checked={storeOn} disabled={plan === 'free'} title={plan === 'free' ? tr('Store packages come with the creator plan (Settings › Plan)') : undefined}
              onChange={(e) => { if (plan === 'free') return; const v = (e.currentTarget as HTMLInputElement).checked; update((d) => { d.settings.storePackage = v; }); }} />
          </label>
        </div>

        <SwipeAndPlayCard p={p} checks={feedChecks} accounts={accounts} pub={pub} />

        {accounts ? (
          <div class="mm-card" style={{ gap: 8 }} data-testid="downloads" data-locked={String(locked)}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontWeight: 600 }}>{tr('Download')}</span>
              <span class="mm-muted" style={{ fontSize: 11 }}>{tr('files you own')}</span>
            </div>
            <span style={{ fontSize: 12, lineHeight: 1.4, ...(locked ? {} : { color: 'var(--muted)' }) }} data-testid="downloads-line">
              {locked ? DOWNLOAD_LOCKED_LINE : tr('Your game is on Swipe And Play. These files are yours to keep or to publish elsewhere.')}
            </span>
            <Button variant="ghost" block icon="export" disabled={locked || busy || engineBytes === null} onClick={() => void download()} title={locked ? DOWNLOAD_LOCKED_LINE : undefined}>
              {busy ? tr('Building…') : tr`Download ${slug}.html`}{storeOn && !busy ? tr(' + store zip') : ''}
            </Button>
            <SapZipButton p={p} shared disabled={locked || blocked} title={locked ? DOWNLOAD_LOCKED_LINE : blocked ? tr('Fix the checks above first') : undefined} />
          </div>
        ) : null}

        <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>{accounts ? tr('Once it is on Swipe And Play, you can also publish the file where you like: itch.io, your own site, a game portal, or the stores.') : tr('After export, publish it where you like: itch.io, your own site, a game portal, or the stores.')}{' '}<button style={{ color: 'var(--accent)', fontWeight: 600 }} onClick={() => go('help', 'publish')}>{tr('Guides are in Help.')}</button>
        </div>
      </div>

      <div style={{ flex: 'none', padding: accounts ? '12px 16px 16px' : '0 16px 16px', ...(accounts ? { borderTop: '1px solid var(--line-2)' } : {}), display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}>
        {accounts ? <PublishBar pub={pub} onShow={showCondition} /> : (
          <>
            <button class="mm-btn is-primary is-block" style={{ height: 52, borderRadius: 14, fontSize: 15 }} onClick={() => void download()} disabled={busy || engineBytes === null}>
              <Icon.export size={20} />{busy ? tr('Building…') : tr`Download ${slug}.html`}{storeOn && !busy ? tr(' + store zip') : ''}
            </button>
            <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center' }}>{tr('The file is yours. mMiner keeps no copy and hosts nothing.')}</div>
          </>
        )}
      </div>
    </>
  );
}

/**
 * The Swipe & Play zip as a file (a secondary button). `shared`: inside Swipe & Play the build names the engine
 * file the game origin hosts (as Publish does); on its own it ships runtime.js.
 */
function SapZipButton({ p, shared, disabled, title }: { p: Project; shared: boolean; disabled: boolean; title?: string }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    if (busy || disabled) return;
    setBusy(true);
    try {
      await warmProject(p);
      const built = await buildSapPackage(p, { sharedRuntime: shared });
      const bad = built.checks.find((c) => c.level === 'error');
      if (bad) { showToast(said(bad.text), true); return; }
      downloadBlob(built.filename, bytesToBlob(built.zip, 'application/zip'));
      track('export', { bytes: built.bytes, target: 'swipeandplay' });
      showToast(tr`${built.filename} downloaded: ${sizeText(formatMB(built.bytes))} in ${built.files.length} files.`);
    } catch (e) {
      showToast(tr`Swipe & Play build failed: ${(e as Error).message}`, true);
    } finally { setBusy(false); }
  };
  return (
    <Button variant="ghost" block disabled={busy || disabled} onClick={() => void download()} title={title}>
      {busy ? tr('Building…') : tr('Download the Swipe & Play zip')}
    </Button>
  );
}

const MOOD_LABEL: Record<FeedMood, string> = { chill: tr('Chill'), 'quick-reflex': tr('Quick reflex'), aim: tr('Aim'), rhythm: tr('Rhythm'), brainy: tr('Brainy'), silly: tr('Silly') };
const CATEGORY_LABEL: Record<FeedCategory, string> = { timing: tr('Timing'), runner: tr('Runner'), physics: tr('Physics'), quiz: tr('Quiz'), story: tr('Story') };

/**
 * The Swipe & Play feed build: a card in the app's game feed (portrait, silent self-playing preview,
 * Play straight into the game, the feed's own end card). The listing (length, moods, category), where
 * Play and the preview start, the feed's checks and the zip. The HTML file above stays SDK-free.
 * Inside Swipe & Play the zip loads the shared engine (/assets/mminer-runtime-<sha8>.js on the game
 * origin) instead of carrying runtime.js. Inside Swipe & Play (`accounts`) the card ends with Publish's panel (the
 * rules, the advice, where the review stands) and the zip is with the other downloads below the card; on its own
 * the card ends with the zip.
 */
function SwipeAndPlayCard({ p, checks, accounts, pub }: { p: Project; checks: FeedCheck[]; accounts: boolean; pub: Publishing }) {
  const f = p.settings.feed ?? {};
  const starts = feedStarts(p);
  const errors = checks.filter((c) => c.level === 'error').length;
  // Inside Swipe & Play a game with no end cannot be published: its line among the checks says so (not a "Tip").
  const noEnd = accounts && !endsRuns(p) ? noEndingText(p) : null;
  const checkTitle = (c: FeedCheck) => (c.level === 'ok' ? tr('Ready') : c.level === 'error' ? tr('Blocks the build') : c.text === noEnd ? tr('Needed to publish') : tr('Tip'));
  // "Run ends on": the scene that shows the result. In the feed, going to it ends the run (no code needed).
  const endsOn = resultsScenes(p)[0]?.id ?? '';
  const playScene = p.scenes.find((s) => s.id === starts.play.scene || s.name === starts.play.scene);
  const setFeed = (fn: (feed: FeedSettings) => void) => update((d) => { const feed = d.settings.feed ?? (d.settings.feed = {}); fn(feed); });
  const moods = f.moods ?? [];
  const toggleMood = (m: FeedMood) => setFeed((feed) => {
    // Known moods only, each once (an AI-made project may list others): at most three.
    const now = [...new Set(feed.moods ?? [])].filter((x) => FEED_MOODS.includes(x));
    feed.moods = now.includes(m) ? now.filter((x) => x !== m) : [...now, m].slice(-SAP_MOODS_MAX);
  });
  // The title as typed (spaces and all); the project's name takes it trimmed, never empty.
  const [title, setTitle] = useState(p.name);
  useEffect(() => { if (title.trim() !== p.name) setTitle(p.name); }, [p.name]);
  const typeTitle = (v: string) => {
    setTitle(v);
    const t = v.trim();
    if (t && t !== p.name) update((d) => { d.name = t; }, 'feed-title');
  };
  // The description as typed; the game keeps it tidied. An AI-made game starts with the AI's pitch (once).
  const [description, setTyped] = useState(f.description ?? '');
  useEffect(() => { if (tidyDescription(description) !== (f.description ?? '')) setTyped(f.description ?? ''); }, [f.description]);
  useEffect(() => { void prefillDescription(p); }, [p.id]);
  const typeDescription = (v: string) => { setTyped(v); setDescription(v); };
  const described = tidyDescription(description);
  const left = DESCRIPTION_MAX - descriptionLength(described);
  const descriptionProblem = descriptionProblems(described).find((x) => x !== 'long');
  const sceneName = (id: string) => p.scenes.find((s) => s.id === id || s.name === id)?.name ?? id;
  const sceneSelect = (value: string, onChange: (name: string) => void) => (
    <select style={{ minHeight: 32, padding: '0 8px', fontSize: 12, flex: 1 }} value={sceneName(value)} onChange={(e) => onChange((e.currentTarget as HTMLSelectElement).value)}>
      {p.scenes.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
    </select>
  );
  return (
    <div class="mm-card" style={{ gap: 10 }} data-testid="sap-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span style={{ fontWeight: 600 }}>{tr('Swipe & Play')}</span>
        <span class="mm-muted" style={{ fontSize: 11 }}>{tr('a card in the game feed')}</span>
      </div>
      <div class="mm-row" style={{ gap: 8, fontSize: 12 }}>
        <span style={{ width: 84, flex: 'none', whiteSpace: 'nowrap' }}>{tr('Title')}</span>
        <input style={{ minHeight: 32, padding: '0 8px', fontSize: 12, flex: 1, minWidth: 0 }} value={title} maxLength={SAP_TITLE_MAX} aria-label={tr('Title in the feed')} onInput={(e) => typeTitle((e.currentTarget as HTMLInputElement).value)} onBlur={() => setTitle(p.name)} />
        <span class="mm-muted" style={{ fontSize: 11, flex: 'none' }}>{title.trim().length}/{SAP_TITLE_MAX}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <label for="sap-description">{tr('Description (optional)')}</label>
          {left <= 20 ? <span class="mm-muted" style={{ fontSize: 11, ...(left < 0 ? { color: 'var(--red-text)' } : {}) }} aria-live="polite">{left < 0 ? tr`${-left} too many` : tr`${left} left`}</span> : null}
        </div>
        <textarea id="sap-description" rows={2} value={description} placeholder={tr('One or two lines under the title, like a caption')}
          style={{ fontSize: 12, resize: 'none', lineHeight: 1.4 }}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.currentTarget as HTMLTextAreaElement).value.includes('\n')) e.preventDefault(); }}
          onInput={(e) => typeDescription((e.currentTarget as HTMLTextAreaElement).value)} onBlur={() => setTyped(f.description ?? '')} />
        {descriptionProblem ? <span style={{ fontSize: 11, color: 'var(--red-text)' }}>{descriptionProblemText(descriptionProblem, described)}</span> : null}
      </div>
      <div class="mm-row" style={{ gap: 8, fontSize: 12 }}>
        <span style={{ width: 84, flex: 'none', whiteSpace: 'nowrap' }}>{tr('Play in')}</span>
        {sceneSelect(starts.play.scene, (name) => setFeed((feed) => { feed.play = { ...(feed.play ?? {}), scene: name }; }))}
      </div>
      <div class="mm-row" style={{ gap: 8, fontSize: 12 }}>
        <span style={{ width: 84, flex: 'none', whiteSpace: 'nowrap' }}>{tr('Preview')}</span>
        {sceneSelect(starts.preview.scene, (name) => setFeed((feed) => { feed.preview = { ...(feed.preview ?? {}), scene: name, autoplay: feed.preview?.autoplay ?? 'taps' }; }))}
      </div>
      <div class="mm-row" style={{ gap: 8, fontSize: 12 }}>
        <span style={{ width: 84, flex: 'none', whiteSpace: 'nowrap' }}>{tr('Run ends on')}</span>
        <select style={{ minHeight: 32, padding: '0 8px', fontSize: 12, flex: 1 }} value={endsOn} aria-label={tr('Run ends on: the scene that shows the result')} data-testid="run-ends-on"
          onChange={(e) => { const id = (e.currentTarget as HTMLSelectElement).value; setFeed((feed) => { feed.results = { ...(feed.results ?? {}), scenes: id ? [id] : [] }; }); }}>
          <option value="">{tr('No scene')}</option>
          {p.scenes.filter((s) => s !== playScene).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <span class="mm-muted" style={{ fontSize: 11, lineHeight: 1.4, marginTop: -4 }}>{tr('The scene that shows the result. When the game goes there, the run is over in the feed. A rule with the “End the run” action ends it too.')}</span>
      <label class="mm-toggle" style={{ border: 0, background: 'transparent', padding: 0, minHeight: 32 }}>
        <span><span>{tr('Stand-in taps in the preview')}</span><span class="mm-muted"> {tr('· off when the game plays its own demo')}</span></span>
        <input type="checkbox" checked={starts.preview.autoplay} onChange={(e) => { const on = (e.currentTarget as HTMLInputElement).checked; setFeed((feed) => { feed.preview = { scene: starts.preview.scene, ...(feed.preview ?? {}), autoplay: on ? 'taps' : 'none' }; }); }} />
      </label>
      <PreviewRow p={p} />
      <Segmented<'short' | 'medium'> value={f.length ?? 'short'} options={[{ value: 'short', label: tr('Short run (1 min)') }, { value: 'medium', label: tr('Medium (5 min)') }]} onChange={(v) => setFeed((feed) => { feed.length = v; })} />
      <span class="mm-muted" style={{ fontSize: 11 }}>{tr('Mood · up to 3')}</span>
      <div class="mm-chips" style={{ flexWrap: 'wrap' }}>
        {FEED_MOODS.map((m) => <Chip key={m} on={moods.includes(m)} onClick={() => toggleMood(m)}>{MOOD_LABEL[m]}</Chip>)}
      </div>
      <span class="mm-muted" style={{ fontSize: 11 }}>{accounts ? tr('Kind of game · needed to publish') : tr('Kind of game')}</span>
      <div class="mm-chips" style={{ flexWrap: 'wrap' }}>
        {FEED_CATEGORIES.map((c) => <Chip key={c} on={f.category === c} onClick={() => setFeed((feed) => { feed.category = c; })}>{CATEGORY_LABEL[c]}</Chip>)}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="sap-checks" tabIndex={-1}>
        {checks.map((c, i) => { const title = checkTitle(c); return <CheckCard key={i} item={{ kind: c.level === 'error' || title === tr('Needed to publish') ? 'bad' : c.level, title, text: c.text }} />; })}
      </div>
      {accounts
        ? <PublishPanel pub={pub} />
        : <SapZipButton p={p} shared={false} disabled={errors > 0} title={errors ? tr('Fix the checks above first') : undefined} />}
    </div>
  );
}

function QualityTile({ on, title, sub, onClick }: { on: boolean; title: string; sub: string; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-pressed={on} style={{ height: 56, border: on ? '2px solid var(--primary)' : '1px solid var(--line-2)', borderRadius: 12, background: on ? 'var(--surface-2)' : 'var(--surface)', color: 'var(--text)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
      <span style={{ fontWeight: 600 }}>{title}</span>
      <span style={{ fontSize: 11, color: 'var(--muted)' }}>{sub}</span>
    </button>
  );
}

function CheckCard({ item, children }: { item: CheckItem; children?: preact.ComponentChildren }) {
  const I = item.kind === 'ok' ? Icon.check : item.kind === 'warn' ? Icon.info : Icon.warn;
  const color = item.kind === 'ok' ? 'var(--green-text)' : item.kind === 'warn' ? 'var(--warn)' : 'var(--red-text)';
  return (
    <div class={`mm-card is-${item.kind}`} style={{ padding: '8px 10px', borderRadius: 10, gap: 0 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <span style={{ color, display: 'inline-flex', flex: 'none', marginTop: 1 }}><I size={18} /></span>
        <span style={{ lineHeight: 1.4 }}><b style={{ color }}>{said(item.title)}</b>{item.text ? <> <span class="mm-muted">{said(item.text)}</span></> : null}</span>
      </div>
      {children}
    </div>
  );
}

/** A 512 px PNG: the first letter of the name, dark on the amber rounded square. */
async function drawLetterIcon(name: string): Promise<Blob> {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error(tr('no canvas'));
  const r = size * 0.28;
  ctx.beginPath();
  ctx.moveTo(r, 0); ctx.lineTo(size - r, 0); ctx.arcTo(size, 0, size, r, r); ctx.lineTo(size, size - r); ctx.arcTo(size, size, size - r, size, r);
  ctx.lineTo(r, size); ctx.arcTo(0, size, 0, size - r, r); ctx.lineTo(0, r); ctx.arcTo(0, 0, r, 0, r); ctx.closePath();
  ctx.fillStyle = '#FF6A4D';
  ctx.fill();
  const letter = (name.trim().match(/\p{L}|\p{N}/u)?.[0] ?? 'M').toUpperCase();
  ctx.fillStyle = '#1A0B07';
  ctx.font = `700 ${Math.round(size * 0.5)}px Unbounded, Manrope, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, size / 2, size / 2 + size * 0.03);
  return new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
}

/** The project's icon as PNG bytes (converted through a canvas when it is another format). */
async function iconPngBytes(p: Project): Promise<Uint8Array | undefined> {
  const asset = p.settings.icon ? p.assets.find((a) => a.id === p.settings.icon) : undefined;
  if (!asset?.blobKey) return undefined;
  const blob = await getBlob(asset.blobKey);
  if (!blob) return undefined;
  if (blob.type === 'image/png' || asset.mime === 'image/png') return new Uint8Array(await blob.arrayBuffer());
  try {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(bmp, 0, 0, 512, 512);
    const png = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/png'));
    return png ? new Uint8Array(await png.arrayBuffer()) : undefined;
  } catch { return undefined; }
}
