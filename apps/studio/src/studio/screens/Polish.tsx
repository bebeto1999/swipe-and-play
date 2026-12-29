/**
 * Polish: the small touches that make a game feel good (a sound on taps, sparkles where you score, a thud
 * and a small shake when you lose a life, a soft start, a slow-motion beat at the end, a difficulty that
 * ramps up). The screen lists which ones the game has and adds a missing one in one tap, without the AI:
 * each touch is ordinary rules (group "polish" in Logic) that the creator can change, switch off or delete,
 * and Undo takes it back. The touches themselves live in the engine library (@sap/mminer/library/polish).
 * Music is a card of its own that leads to the list, not a touch: touches are added unasked to new games.
 */
import { t as tr, tn } from '@sap/shared/i18n';
import { named, said } from '@/i18n/say';
import { addMissingPolish, addPolish, polishName, polishReport, type PolishId, type PolishStatus } from '@sap/mminer/library/polish';
import { project, update, showToast } from '../store';
import { go } from '../router';
import { Button, IconButton, StatusCard, TopBar } from '../components/ui';
import { Icon } from '../components/icons';
import { songTitle } from '@sap/mminer/library/songs';
import { MusicDoor } from './Music';
import { track } from '../metrics';

export function PolishScreen() {
  const p = project.value;
  if (!p) return null;
  const song = p.settings.music?.song;
  const report = polishReport(p);
  const missing = report.filter((t) => t.state === 'missing');
  const applies = report.filter((t) => t.state !== 'na');
  const hasCount = applies.length - missing.length;

  const addOne = (id: PolishId) => {
    let n = 0;
    update((d) => { n = addPolish(d, id); }, `polish-${id}`);
    track('polish_added', { touch: id, places: n });
    showToast(n > 0 ? tr`${named(polishName(id))} added. Play test to feel it.` : tr`${named(polishName(id))}: nothing to add`, n === 0);
  };
  const addAll = () => {
    let added: PolishId[] = [];
    update((d) => { added = addMissingPolish(d); }, 'polish-all');
    track('polish_added', { touch: 'all', count: added.length });
    showToast(added.length ? tr`Added: ${added.map((id) => named(polishName(id))).join(', ')}` : tr('Nothing left to add'), added.length === 0);
  };

  return (
    <>
      <TopBar title={tr('Polish')} subtitle={tr`${p.name} · how the game feels`}
        left={<IconButton icon="back" label={tr('Back to Logic')} onClick={() => go('logic')} />}
        right={<IconButton icon="play" label={tr('Play test')} variant="surface" size={18} onClick={() => go('play')} />} />
      <div class="mm-body">
        <div class="mm-card">
          <b>{tr('A song for your game')}</b>
          <div class="mm-muted">{song ? `${tr`${songTitle(song)} plays in your game`}.` : tr('Ready-made songs. The first ones in the list go with your game.')}</div>
          <MusicDoor>{song ? tr('Change the song') : tr('Choose a song')}</MusicDoor>
        </div>
        {applies.length === 0
          ? <StatusCard kind="warn" title={tr('Nothing to polish yet.')} text={tr('Add a tap rule, a score or lives first; the touches follow what the game does.')} />
          : missing.length === 0
            ? <StatusCard kind="ok" title={tr('Polished.')} text={applies.length === 1 ? tr('Your game has the one touch that fits it so far.') : tn(applies.length, 'Your game has the {n} touch that fits it.', 'Your game has all {n} touches that fit it.')} />
            : <StatusCard kind="warn" title={tr`${hasCount} of ${applies.length} touches.`} text={missing.length === 1 ? tr('One more can be added in one tap.') : tn(missing.length, '{n} more can be added in one tap.', '{n} more can be added in one tap each.')} />}
        {missing.length > 1 ? <Button variant="primary" size="lg" block icon="sparkle" onClick={addAll}>{tr`Add all ${missing.length}`}</Button> : null}
        {report.map((t) => <TouchCard key={t.id} t={t} onAdd={() => addOne(t.id)} />)}
        <div class="mm-hint">
          {tr('Every touch is a few ordinary rules: find them under the Polish chip in Logic, change them, switch them off or delete them. Undo takes a touch back. The motion stays small (a short, light shake) so the game stays comfortable on a phone.')}
        </div>
        <Button variant="ghost" block icon="logic" onClick={() => go('logic', 'polish')}>{tr('See the polish rules')}</Button>
      </div>
    </>
  );
}

function TouchCard({ t, onAdd }: { t: PolishStatus; onAdd: () => void }) {
  const I = t.state === 'has' ? Icon.check : t.state === 'missing' ? Icon.sparkle : Icon.info;
  const color = t.state === 'has' ? 'var(--green-text)' : t.state === 'missing' ? 'var(--accent)' : 'var(--muted)';
  return (
    <div class="mm-card" style={{ gap: 6, opacity: t.state === 'na' ? 0.75 : 1 }}>
      <div class="mm-row" style={{ gap: 8, alignItems: 'center' }}>
        <span style={{ color, display: 'inline-flex' }}><I size={18} /></span>
        <b class="grow">{named(t.name)}</b>
        {t.state === 'missing'
          ? <Button variant="accent" size="sm" icon="plus" onClick={onAdd}>{tr('Add')}</Button>
          : <span class="mm-muted" style={{ fontSize: 13 }}>{t.state === 'has' ? tr('Has it') : tr('Not yet')}</span>}
      </div>
      <div class="mm-muted">{named(t.blurb)}</div>
      <div style={{ fontSize: 13 }}>{said(t.detail)}</div>
    </div>
  );
}
