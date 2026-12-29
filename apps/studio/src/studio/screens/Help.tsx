/**
 * Help: publish guides, music and the beat, privacy (and the "delete everything" switch), local stats,
 * the developers' API text, and About. Topics are hash routes: #/help/<topic>.
 */
import { t as tr } from '@sap/shared/i18n';
import { named } from '@/i18n/say';
import { useEffect, useState } from 'preact/hooks';
import { API_DOC } from '@/ai/api-doc.js';
import { wipeEverything } from '@sap/mminer/storage/db';
import { GUIDES, guideById } from '@sap/mminer/export/guides';
import { MMINER_VERSION } from '@sap/mminer/export/bundle';
import { SONGS_IN_DOWNLOADS } from '@sap/mminer/export/song-files';
import { project, closeProject, showToast } from '../store';
import { go } from '../router';
import { metrics, resetMetrics, type Metrics } from '../metrics';
import { Button, Chip, IconButton, Label, TopBar } from '../components/ui';
import { Icon } from '../components/icons';

const TOPICS = [
  { id: 'publish', label: tr('Publish') },
  { id: 'music', label: tr('Music and the beat') },
  { id: 'privacy', label: tr('Privacy') },
  { id: 'stats', label: tr('Stats') },
  { id: 'developers', label: tr('Developers') },
  { id: 'about', label: tr('About') },
] as const;
type Topic = (typeof TOPICS)[number]['id'];

export function HelpScreen({ topic }: { topic?: string }) {
  const t: Topic = (TOPICS.find((x) => x.id === topic)?.id ?? 'publish');
  const p = project.value;
  return (
    <>
      <TopBar title={tr('Help')} subtitle={tr('Publishing guides, privacy, stats')} left={<IconButton icon="back" label={tr('Back')} onClick={() => go(p ? 'scene' : 'games')} />}
        right={<IconButton icon="settings" label={tr('Settings')} onClick={() => go('settings')} />} />
      <div style={{ padding: '10px 16px 0', flex: 'none' }}>
        <div class="mm-chips">{TOPICS.map((x) => <Chip key={x.id} on={x.id === t} outline={x.id !== t} onClick={() => go('help', x.id)}>{x.label}</Chip>)}</div>
      </div>
      <div class="mm-body">
        {t === 'publish' ? <Publish /> : null}
        {t === 'music' ? <Music /> : null}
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
        <span class="grow" style={{ lineHeight: 1.4 }}>{tr('First, download the HTML file in Export. Then put it where players are. The file runs on its own, from any host.')}</span>
        {p ? <Button size="xs" variant="ghost" onClick={() => go('export')}>{tr('Export')}</Button> : null}
      </div>
      <Label>{tr('Where')}</Label>
      <div class="mm-chips">{GUIDES.map((x) => <Chip key={x.id} on={x.id === g.id} outline={x.id !== g.id} onClick={() => setId(x.id)}>{named(x.title)}</Chip>)}</div>
      <div class="mm-card mm-fade-in" key={g.id} style={{ gap: 8 }}>
        <div style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: 16 }}>{named(g.title)}</div>
        <div class="mm-muted" style={{ lineHeight: 1.4 }}>{named(g.blurb)}</div>
        <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6, lineHeight: 1.45 }}>
          {g.steps.map((s, i) => <li key={i}>{named(s)}</li>)}
        </ol>
        {g.note ? <div class="mm-hint" style={{ lineHeight: 1.4 }}>{named(g.note)}</div> : null}
        {g.link ? <a href={g.link.href} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)', fontWeight: 600, fontSize: 12 }}>{tr`Open ${g.link.label} in the browser`}</a> : null}
      </div>
      <div class="mm-hint">{tr('mMiner hosts no games. Where the file goes, and who sees it, is your call.')}</div>
    </>
  );
}

/** A rule as Logic shows it: what starts it, then what it does. */
function ExampleRule({ when, then }: { when: string[]; then: string[] }) {
  const line = (label: string, parts: string[]) => <div><b>{label}</b>{' '}{parts.join(' + ')}</div>;
  return <div class="mm-card" style={{ gap: 4, lineHeight: 1.45 }}>{line(tr('When'), when)}{line(tr('Then'), then)}</div>;
}

/** The names of buttons, blocks and screens in these texts are the ones the studio shows (test/help-music.test.ts). */
function Music() {
  return (
    <>
      <Label>{tr('Choose a song')}</Label>
      <div class="mm-card" style={{ gap: 8, lineHeight: 1.45 }}>
        <p style={{ margin: 0 }}>{tr('Open Assets, then Music. Tap a song to hear it, and use the big button at the bottom to put it in your game.')}</p>
        <p style={{ margin: 0 }}>{tr('Every song in the list is our own. You may use any of them in your games.')}</p>
        {project.value ? <Button variant="ghost" onClick={() => go('assets', 'music')}>{tr('Open Music')}</Button> : null}
      </div>
      <Label>{tr('What the music does by itself')}</Label>
      <div class="mm-card" style={{ gap: 8, lineHeight: 1.45 }}>
        <p style={{ margin: 0 }}>{tr('It starts when a player taps Play, and goes on from scene to scene. When the game is paused it stops, and then goes on from the same place.')}</p>
        <p style={{ margin: 0 }}>{tr('When a run is over, it fades out. The next run begins at another place in the song.')}</p>
        <p style={{ margin: 0 }}>{tr('A run is over at the scene you chose under Run ends on (in Export), or with the action End the run. In a game with neither, the song plays on until the player leaves.')}</p>
        <p style={{ margin: 0 }}>{tr('Your card in the feed has a sound of its own: your preview video, or the Song on your card (in Export).')}</p>
        <p style={{ margin: 0 }}>{tr('Players with the sound off hear no music, and a phone that saves data may leave it out.')}</p>
        {SONGS_IN_DOWNLOADS ? null : <p style={{ margin: 0 }}>{tr('The music plays only in Swipe And Play.')} {tr('A downloaded file plays without it.')}</p>}
      </div>
      <Label>{tr('Rules that follow the beat')}</Label>
      <div class="mm-hint">{tr('Make them in Logic. An enemy every 4 beats:')}</div>
      <ExampleRule when={[tr('On the beat: Every 4 beats')]} then={[tr('Spawn a copy: Enemy')]} />
      <div class="mm-hint">{tr('Points for a tap at the right moment:')}</div>
      <ExampleRule when={[tr('The player taps'), tr('Right on the beat: Normal')]} then={[tr('Add to a variable: score, 2'), tr('Floating text: Perfect!')]} />
      <div class="mm-card" style={{ gap: 8, lineHeight: 1.45 }}>
        <p style={{ margin: 0 }}>{tr('Change the music and Stop the music are actions too: another song for a boss, or silence before the last ten seconds.')}</p>
        <p style={{ margin: 0 }}>{tr('The behaviour Bounce to the beat makes an object swell on the beat.')}</p>
        <p style={{ margin: 0 }}>{tr('Without music the beat goes on, at 120 beats a minute.')}</p>
      </div>
    </>
  );
}

function Privacy() {
  const [busy, setBusy] = useState(false);
  const wipe = async () => {
    if (!confirm(tr('Delete every game, file and setting mMiner keeps in this browser? Exported HTML files on your phone or computer stay. This cannot be undone.'))) return;
    setBusy(true);
    try {
      await wipeEverything();
      await resetMetrics();
      closeProject();
      go('games');
      showToast(tr('Everything on this device was deleted.'));
    } catch (e) { showToast(tr`Could not delete: ${(e as Error).message}`, true); }
    finally { setBusy(false); }
  };
  return (
    <>
      <Label>{tr('Your data')}</Label>
      <div class="mm-card" style={{ gap: 8, lineHeight: 1.45 }}>
        <p style={{ margin: 0 }}>{tr('No account. The games you save stay in this browser until you export them.')}</p>
        <p style={{ margin: 0 }}>{tr('Nothing is uploaded; the AI service only receives the sentence you write and a summary of the scene when it is configured. Without it, the offline writer answers on this device.')}</p>
        <p style={{ margin: 0 }}>{tr('Face photos stay on this device as part of your game; this feature is for ages 16 and over.')}</p>
        <p style={{ margin: 0 }}>{tr('mMiner hosts no games. An exported file is yours to publish, and it sends nothing anywhere while it plays.')}</p>
        <p style={{ margin: 0 }} class="mm-muted">{tr('Stats under Help › Stats are counts kept on this device only. Installing the studio as an app caches its own files, not your games.')}</p>
      </div>
      <Label>{tr('Leave no trace')}</Label>
      <Button variant="ghost" block icon="trash" disabled={busy} onClick={() => void wipe()}>{tr('Delete everything on this device')}</Button>
      <div class="mm-hint">{tr('Removes every game, imported file, setting and stat from this browser. Export what you want to keep first.')}</div>
    </>
  );
}

function day(t: number | null): string {
  if (!t) return tr('not yet');
  return new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function Stats() {
  const [m, setM] = useState<Metrics | null>(null);
  const load = () => metrics().then((x) => setM({ ...x }));
  useEffect(() => { void load(); }, []);
  const reset = async () => {
    if (!confirm(tr('Reset the stats on this device?'))) return;
    await resetMetrics();
    await load();
    showToast(tr('Stats reset'));
  };
  if (!m) return <div class="mm-muted">{tr('Loading…')}</div>;
  const row = (label: string, value: string | number) => (
    <div class="mm-list-row" style={{ minHeight: 38, padding: '0 4px' }}><span class="name">{label}</span><b>{value}</b></div>
  );
  const keptRate = m.aiAsked > 0 ? `${Math.round((m.aiKeptFirstTime / m.aiAsked) * 100)}%` : '–';
  return (
    <>
      <Label>{tr('On this device')}</Label>
      <div class="mm-card" style={{ gap: 0 }}>
        {row(tr('First opened'), day(m.firstOpenAt))}
        {row(tr('First export'), day(m.firstExportAt))}
        {row(tr('Active days'), m.activeDays.length)}
        {row(tr('Exports'), m.exports)}
        {row(tr('Games made'), m.projects)}
      </div>
      <Label>{tr('AI behaviours')}</Label>
      <div class="mm-card" style={{ gap: 0 }}>
        {row(tr('Asked'), m.aiAsked)}
        {row(tr('Kept first time'), `${m.aiKeptFirstTime} (${keptRate})`)}
        {row(tr('Rewrites'), m.aiRewrites)}
        {row(tr('Edit code opened'), m.aiEditCode)}
        {row(tr('Written offline'), m.aiOffline)}
      </div>
      <Button variant="ghost" size="sm" onClick={() => void reset()}>{tr('Reset stats')}</Button>
      <div class="mm-hint">{tr('These counts never leave this browser. They help you see how often the AI gets it right the first time.')}</div>
    </>
  );
}

function Developers() {
  const p = project.value;
  return (
    <>
      <div class="mm-card" style={{ gap: 6, lineHeight: 1.45 }}>
        <div style={{ fontWeight: 600 }}>{tr('Developer mode')}</div>
        <div class="mm-muted">{tr('Turn it on in Settings for this game. It adds the Code tab under Logic: real script files with the behaviour() API below, TypeScript, library imports (flagged at export), shaders, and project sync to a folder on your computer.')}</div>
        {p ? <Button size="xs" variant="ghost" onClick={() => go('settings')}>{p.settings.developer ? tr('Developer mode is on') : tr('Open Settings')}</Button> : null}
      </div>
      <Label>{tr('The behaviour API')}</Label>
      <div class="mm-card" style={{ padding: '10px 12px' }}>
        <pre class="mm-mono" style={{ margin: 0 }}>{API_DOC}</pre>
      </div>
      <div class="mm-hint">{tr('AI behaviours may only use this API. Developer scripts may use anything the browser offers; the export checks flag network calls and imports.')}</div>
      <Label>{tr('Licences')}</Label>
      <div class="mm-card" style={{ lineHeight: 1.45 }}>
        <div><b>{tr('PlayCanvas Engine')}</b>{tr(', MIT, ships inside every export.')}</div>
        <div class="mm-muted">{tr('The exported file holds the engine, your game and your files. It is yours to publish under any terms; the MIT notice travels with the engine code.')}</div>
      </div>
    </>
  );
}

function About() {
  return (
    <>
      <div class="mm-card" style={{ alignItems: 'center', textAlign: 'center', gap: 8, padding: 20 }}>
        <div style={{ width: 64, height: 64, borderRadius: 18, background: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--on-primary)' }}><Icon.scene size={36} /></div>
        <div style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: 18 }}>{tr('mMiner Studio')}</div>
        <div class="mm-muted">{tr`Version ${MMINER_VERSION}`}</div>
        <div style={{ lineHeight: 1.45 }}>{tr('mMiner is a tool, not a platform. A whole game engine on your phone; one tap makes an HTML file you own.')}</div>
      </div>
      <div class="mm-card" style={{ gap: 6, lineHeight: 1.45 }}>
        <div><b>{tr('No hosting.')}</b> <span class="mm-muted">{tr('Games leave as files. Publish them anywhere; guides are under Publish.')}</span></div>
        <div><b>{tr('No account.')}</b> <span class="mm-muted">{tr('Everything stays in this browser until you export it.')}</span></div>
        <div><b>{tr('Open engine.')}</b> <span class="mm-muted">{tr('Built on the PlayCanvas Engine (MIT).')}</span></div>
      </div>
    </>
  );
}
