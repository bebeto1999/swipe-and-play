/**
 * Help: publish guides, privacy (and the "delete everything" switch), local stats, the developers'
 * API text, and About. Topics are hash routes: #/help/<topic>.
 */
import { useEffect, useState } from 'preact/hooks';
import { API_DOC } from '@/ai/api-doc.js';
import { wipeEverything } from '@sap/mminer/storage/db';
import { GUIDES, guideById } from '@sap/mminer/export/guides';
import { MMINER_VERSION } from '@sap/mminer/export/bundle';
import { project, closeProject, showToast } from '../store';
import { go } from '../router';
import { metrics, resetMetrics, type Metrics } from '../metrics';
import { Button, Chip, IconButton, Label, TopBar } from '../components/ui';
import { Icon } from '../components/icons';

const TOPICS = [
  { id: 'publish', label: 'Publish' },
  { id: 'privacy', label: 'Privacy' },
  { id: 'stats', label: 'Stats' },
  { id: 'developers', label: 'Developers' },
  { id: 'about', label: 'About' },
] as const;
type Topic = (typeof TOPICS)[number]['id'];

export function HelpScreen({ topic }: { topic?: string }) {
  const t: Topic = (TOPICS.find((x) => x.id === topic)?.id ?? 'publish');
  const p = project.value;
  return (
    <>
      <TopBar title="Help" subtitle="Publishing guides, privacy, stats" left={<IconButton icon="back" label="Back" onClick={() => go(p ? 'scene' : 'games')} />}
        right={<IconButton icon="settings" label="Settings" onClick={() => go('settings')} />} />
      <div style={{ padding: '10px 16px 0', flex: 'none' }}>
        <div class="mm-chips">{TOPICS.map((x) => <Chip key={x.id} on={x.id === t} outline={x.id !== t} onClick={() => go('help', x.id)}>{x.label}</Chip>)}</div>
      </div>
      <div class="mm-body">
        {t === 'publish' ? <Publish /> : null}
        {t === 'privacy' ? <Privacy /> : null}
        {t === 'stats' ? <Stats /> : null}
        {t === 'developers' ? <Developers /> : null}
        {t === 'about' ? <About /> : null}
      </div>
    </>
  );
}

function Publish() {
  const [id, setId] = useState(GUIDES[0].id);
  const g = guideById(id);
  const p = project.value;
  return (
    <>
      <div class="mm-card" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <span style={{ color: 'var(--primary)', display: 'inline-flex' }}><Icon.export size={20} /></span>
        <span class="grow" style={{ lineHeight: 1.4 }}>First, download the HTML file in Export. Then put it where players are. The file runs on its own, from any host.</span>
        {p ? <Button size="xs" variant="ghost" onClick={() => go('export')}>Export</Button> : null}
      </div>
      <Label>Where</Label>
      <div class="mm-chips">{GUIDES.map((x) => <Chip key={x.id} on={x.id === g.id} outline={x.id !== g.id} onClick={() => setId(x.id)}>{x.title}</Chip>)}</div>
      <div class="mm-card mm-fade-in" key={g.id} style={{ gap: 8 }}>
        <div style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: 16 }}>{g.title}</div>
        <div class="mm-muted" style={{ lineHeight: 1.4 }}>{g.blurb}</div>
        <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6, lineHeight: 1.45 }}>
          {g.steps.map((s, i) => <li key={i}>{s}</li>)}
        </ol>
        {g.note ? <div class="mm-hint" style={{ lineHeight: 1.4 }}>{g.note}</div> : null}
        {g.link ? <a href={g.link.href} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)', fontWeight: 600, fontSize: 12 }}>Open {g.link.label} in the browser</a> : null}
      </div>
      <div class="mm-hint">mMiner hosts no games. Where the file goes, and who sees it, is your call.</div>
    </>
  );
}

function Privacy() {
  const [busy, setBusy] = useState(false);
  const wipe = async () => {
    if (!confirm('Delete every game, file and setting mMiner keeps in this browser? Exported HTML files on your phone or computer stay. This cannot be undone.')) return;
    setBusy(true);
    try {
      await wipeEverything();
      await resetMetrics();
      closeProject();
      go('games');
      showToast('Everything on this device was deleted.');
    } catch (e) { showToast(`Could not delete: ${(e as Error).message}`, true); }
    finally { setBusy(false); }
  };
  return (
    <>
      <Label>Your data</Label>
      <div class="mm-card" style={{ gap: 8, lineHeight: 1.45 }}>
        <p style={{ margin: 0 }}>No account. The games you save stay in this browser until you export them.</p>
        <p style={{ margin: 0 }}>Nothing is uploaded; the AI service only receives the sentence you write and a summary of the scene when it is configured. Without it, the offline writer answers on this device.</p>
        <p style={{ margin: 0 }}>Face photos stay on this device as part of your game; this feature is for ages 16 and over.</p>
        <p style={{ margin: 0 }}>mMiner hosts no games. An exported file is yours to publish, and it sends nothing anywhere while it plays.</p>
        <p style={{ margin: 0 }} class="mm-muted">Stats under Help › Stats are counts kept on this device only. Installing the studio as an app caches its own files, not your games.</p>
      </div>
      <Label>Leave no trace</Label>
      <Button variant="ghost" block icon="trash" disabled={busy} onClick={() => void wipe()}>Delete everything on this device</Button>
      <div class="mm-hint">Removes every game, imported file, setting and stat from this browser. Export what you want to keep first.</div>
    </>
  );
}

function day(t: number | null): string {
  if (!t) return 'not yet';
  return new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function Stats() {
  const [m, setM] = useState<Metrics | null>(null);
  const load = () => metrics().then((x) => setM({ ...x }));
  useEffect(() => { void load(); }, []);
  const reset = async () => {
    if (!confirm('Reset the stats on this device?')) return;
    await resetMetrics();
    await load();
    showToast('Stats reset');
  };
  if (!m) return <div class="mm-muted">Loading…</div>;
  const row = (label: string, value: string | number) => (
    <div class="mm-list-row" style={{ minHeight: 38, padding: '0 4px' }}><span class="name">{label}</span><b>{value}</b></div>
  );
  const keptRate = m.aiAsked > 0 ? `${Math.round((m.aiKeptFirstTime / m.aiAsked) * 100)}%` : '–';
  return (
    <>
      <Label>On this device</Label>
      <div class="mm-card" style={{ gap: 0 }}>
        {row('First opened', day(m.firstOpenAt))}
        {row('First export', day(m.firstExportAt))}
        {row('Active days', m.activeDays.length)}
        {row('Exports', m.exports)}
        {row('Games made', m.projects)}
      </div>
      <Label>AI behaviours</Label>
      <div class="mm-card" style={{ gap: 0 }}>
        {row('Asked', m.aiAsked)}
        {row('Kept first time', `${m.aiKeptFirstTime} (${keptRate})`)}
        {row('Rewrites', m.aiRewrites)}
        {row('Edit code opened', m.aiEditCode)}
        {row('Written offline', m.aiOffline)}
      </div>
      <Button variant="ghost" size="sm" onClick={() => void reset()}>Reset stats</Button>
      <div class="mm-hint">These counts never leave this browser. They help you see how often the AI gets it right the first time.</div>
    </>
  );
}

function Developers() {
  const p = project.value;
  return (
    <>
      <div class="mm-card" style={{ gap: 6, lineHeight: 1.45 }}>
        <div style={{ fontWeight: 600 }}>Developer mode</div>
        <div class="mm-muted">Turn it on in Settings for this game. It adds the Code tab under Logic: real script files with the behaviour() API below, TypeScript, library imports (flagged at export), shaders, and project sync to a folder on your computer.</div>
        {p ? <Button size="xs" variant="ghost" onClick={() => go('settings')}>{p.settings.developer ? 'Developer mode is on' : 'Open Settings'}</Button> : null}
      </div>
      <Label>The behaviour API</Label>
      <div class="mm-card" style={{ padding: '10px 12px' }}>
        <pre class="mm-mono" style={{ margin: 0 }}>{API_DOC}</pre>
      </div>
      <div class="mm-hint">AI behaviours may only use this API. Developer scripts may use anything the browser offers; the export checks flag network calls and imports.</div>
      <Label>Licences</Label>
      <div class="mm-card" style={{ lineHeight: 1.45 }}>
        <div><b>PlayCanvas Engine</b>, MIT, ships inside every export.</div>
        <div class="mm-muted">The exported file holds the engine, your game and your files. It is yours to publish under any terms; the MIT notice travels with the engine code.</div>
      </div>
    </>
  );
}

function About() {
  return (
    <>
      <div class="mm-card" style={{ alignItems: 'center', textAlign: 'center', gap: 8, padding: 20 }}>
        <div style={{ width: 64, height: 64, borderRadius: 18, background: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--on-primary)' }}><Icon.scene size={36} /></div>
        <div style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: 18 }}>mMiner Studio</div>
        <div class="mm-muted">Version {MMINER_VERSION}</div>
        <div style={{ lineHeight: 1.45 }}>mMiner is a tool, not a platform. A whole game engine on your phone; one tap makes an HTML file you own.</div>
      </div>
      <div class="mm-card" style={{ gap: 6, lineHeight: 1.45 }}>
        <div><b>No hosting.</b> <span class="mm-muted">Games leave as files. Publish them anywhere; guides are under Publish.</span></div>
        <div><b>No account.</b> <span class="mm-muted">Everything stays in this browser until you export it.</span></div>
        <div><b>Open engine.</b> <span class="mm-muted">Built on the PlayCanvas Engine (MIT).</span></div>
      </div>
    </>
  );
}
