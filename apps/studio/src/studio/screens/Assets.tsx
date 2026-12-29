/**
 * Assets: the built-in library (characters, props, sprites, sounds, effects) and the creator's own
 * imports. Pick a card, then "Drop … into the scene" makes the object(s) in the current scene. Music
 * is one song for the whole game (Music.tsx), nothing in the scene.
 */
import { t as tr, tn } from '@sap/shared/i18n';
import { bothWords, named, sizeText } from '@/i18n/say';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren, JSX } from 'preact';
import type { Asset, SceneObject, Vec3 } from '@sap/mminer/core/schema';
import { newObject } from '@sap/mminer/core/defaults';
import { AudioEngine } from '@sap/mminer/runtime/audio';
import { currentScene, project, scene, select, selected, showToast, update, updateObject } from '../store';
import { freeInTap } from '../freeInTap';
import { accountsOn, cameraAccess, CAMERA_REFUSALS, currentAccount, type Account } from '../account';
import { go } from '../router';
import { Button, Empty, IconButton, Label, TopBar } from '../components/ui';
import { Icon, KIND_COLOR } from '../components/icons';
import { LIBRARY, libraryCount, renderSprite, spriteBlob, type LibraryCharacter, type LibraryEffect, type LibraryModel, type LibrarySound, type LibrarySprite } from '@sap/mminer/library';
import { PACK_ANIMS, PACK_IMAGES, PACK_MODELS, PACK_SPRITES, dropPackImage, dropPackModel, dropPackSprite, packUrl, type PackDrop, type PackImage, type PackModel, type PackSprite } from '@sap/mminer/library/pack';
import { assetUrl, assetUsage, deleteAsset, describeModelMeta, formatBytes, importFiles, markAsSpriteSheet, ownPictureRoom, storeBlobAsset } from '../import';
import { OWN_PICTURES_FULL } from '@sap/mminer/export/own-pictures';
import { uniqueName, worldPosition } from './Objects';
import { SONG_INFO } from '@sap/mminer/library/song-info';
import { MusicTab, searchSongs } from './Music';
import { track } from '../metrics';

type Tab = 'characters' | 'models' | 'sprites' | 'music' | 'sounds' | 'effects' | 'imports';
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'characters', label: tr('Characters') }, { id: 'models', label: tr('Models') }, { id: 'sprites', label: tr('Sprites') },
  { id: 'music', label: tr('Music') }, { id: 'sounds', label: tr('Sounds') }, { id: 'effects', label: tr('Effects') }, { id: 'imports', label: tr('Imports') },
];

type Pick =
  | { type: 'character'; id: string }
  | { type: 'model'; id: string }
  | { type: 'sprite'; id: string }
  | { type: 'sound'; id: string }
  | { type: 'effect'; id: string }
  | { type: 'asset'; id: string }
  | { type: 'packImage'; id: string }
  | { type: 'packSprite'; id: string }
  | { type: 'packModel'; id: string };

const samePick = (a: Pick | null, b: Pick): boolean => !!a && a.type === b.type && a.id === b.id;

const synth = new AudioEngine();

export function AssetsScreen({ tab: tabProp }: { tab?: string }) {
  const p = project.value;
  const s = scene.value;
  const [query, setQuery] = useState('');
  const [pick, setPick] = useState<Pick | null>(null);
  const [busy, setBusy] = useState(false);
  const [askSheet, setAskSheet] = useState<Asset[]>([]);
  const [camera, setCamera] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const audioEl = useRef<HTMLAudioElement | null>(null);
  const cameraCheck = useRef(false);
  const tab: Tab = TABS.some((t) => t.id === tabProp) ? (tabProp as Tab) : 'characters';
  // A sound of the creator's own stops with its list: it would play on under a song of the Music tab.
  useEffect(() => () => { audioEl.current?.pause(); }, [tab]);
  // Music, opened from another screen, may be past the edge of a narrow phone.
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => { tabs.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ inline: 'center', block: 'nearest' }); }, [tab]);

  if (!p || !s) return null;

  const total = libraryCount() + SONG_INFO.length + p.assets.length;
  const q = query.trim().toLowerCase();
  const match = (...texts: Array<string | undefined>) => !q || texts.some((t) => bothWords(t, 'library').toLowerCase().includes(q));
  const mine = (kinds: Asset['kind'][]) => p.assets.filter((a) => kinds.includes(a.kind) && match(a.name, a.kind));

  // ---- names for the CTA ----
  const pickName = (pk: Pick | null): string => {
    if (!pk) return '';
    switch (pk.type) {
      case 'character': return named(LIBRARY.characters.find((c) => c.id === pk.id)?.name ?? '', 'library');
      case 'model': return named(LIBRARY.models.find((m) => m.id === pk.id)?.name ?? '', 'library');
      case 'sprite': return named(LIBRARY.sprites.find((x) => x.id === pk.id)?.name ?? '', 'library');
      case 'sound': return named(LIBRARY.sounds.find((x) => x.id === pk.id)?.name ?? '', 'library');
      case 'effect': return named(LIBRARY.effects.find((x) => x.id === pk.id)?.name ?? '', 'library');
      case 'asset': return p.assets.find((a) => a.id === pk.id)?.name ?? '';
      case 'packImage': return named(PACK_IMAGES.find((x) => x.id === pk.id)?.name ?? '', 'library');
      case 'packSprite': return named(PACK_SPRITES.find((x) => x.id === pk.id)?.name ?? '', 'library');
      case 'packModel': return named(PACK_MODELS.find((x) => x.id === pk.id)?.name ?? '', 'library');
    }
  };
  const pickedAsset = pick?.type === 'asset' ? p.assets.find((a) => a.id === pick.id) : undefined;
  const canDrop = !!pick && pickName(pick) !== '' && (pick.type !== 'asset' || (pickedAsset && ['image', 'spritesheet', 'model', 'audio'].includes(pickedAsset.kind)));

  // ---- placing things ----
  const mode = s.mode ?? p.mode;
  const dropPosition = (floor: boolean, lift = 0): Vec3 => {
    const sel = selected.value;
    const floorY = s.floorY ?? 0;
    if (sel) {
      const w = worldPosition(s.objects, sel);
      const yaw = (sel.rotation[1] * Math.PI) / 180;
      const pos: Vec3 = mode === '2d' ? [w[0] + 1.2, w[1], w[2]] : [w[0] + Math.sin(yaw), w[1], w[2] + Math.cos(yaw)];
      if (floor) pos[1] = floorY;
      pos[1] += lift;
      return [Math.round(pos[0] * 100) / 100, Math.round(pos[1] * 100) / 100, Math.round(pos[2] * 100) / 100];
    }
    return [0, (floor ? floorY : mode === '2d' ? 0 : 0.5) + lift, 0];
  };

  const addObjects = (objs: SceneObject[], name: string) => {
    if (!objs.length) return;
    update((d) => { currentScene(d).objects.push(...objs); });
    select(objs[0].id);
    track('object_added', { kind: objs[0].kind, from: 'assets' });
    showToast(tr`${name} is in the scene`);
    go('scene');
  };

  const addPack = (d: PackDrop) => {
    if (!d.objects.length) return;
    update((draft) => { draft.assets.push(...d.newAssets); currentScene(draft).objects.push(...d.objects); });
    select(d.objects[0].id);
    track('object_added', { kind: d.objects[0].kind, from: 'pack' });
    showToast(tr`${d.objects[0].name} is in the scene`);
    go('scene');
  };

  const drop = async () => {
    if (!pick || busy) return;
    setBusy(true);
    try {
      switch (pick.type) {
        case 'character': {
          const c = LIBRARY.characters.find((x) => x.id === pick.id); if (!c) return;
          const o = newObject('character', uniqueName(s, c.name), dropPosition(true));
          o.character = { preset: c.id, colors: { ...c.colors }, height: 1.75, prop: 'none' };
          o.about = `a ${c.name.toLowerCase()} character`;
          addObjects([o], o.name);
          break;
        }
        case 'model': {
          const m = LIBRARY.models.find((x) => x.id === pick.id); if (!m) return;
          const objs = m.make(dropPosition(true));
          objs[0].name = uniqueName(s, objs[0].name);
          addObjects(objs, objs[0].name);
          break;
        }
        case 'sprite': {
          const sp = LIBRARY.sprites.find((x) => x.id === pick.id); if (!sp) return;
          let asset = p.assets.find((a) => a.meta.library === sp.id && a.blobKey);
          if (!asset) {
            const blob = await spriteBlob(sp);
            asset = await storeBlobAsset(p.id, sp.name, 'image', blob, { width: sp.size, height: sp.size, library: sp.id }, 'library');
          }
          const o = newObject('sprite', uniqueName(s, sp.name), dropPosition(false));
          o.sprite = { asset: asset.id, color: '#FFFFFF', width: 1, height: 1 };
          addObjects([o], o.name);
          break;
        }
        case 'sound': {
          const snd = LIBRARY.sounds.find((x) => x.id === pick.id); if (!snd) return;
          const o = newObject('sound', uniqueName(s, `${snd.name} sound`), dropPosition(false));
          o.sound = { preset: snd.id, volume: 0.8, loop: !!snd.loops, autoplay: !!snd.loops };
          addObjects([o], o.name);
          break;
        }
        case 'effect': {
          const ef = LIBRARY.effects.find((x) => x.id === pick.id); if (!ef) return;
          const o = newObject('effect', uniqueName(s, ef.name), dropPosition(false, selected.value ? 0 : 0.5));
          o.effect = { ...ef.def };
          addObjects([o], o.name);
          break;
        }
        case 'packImage': {
          const im = PACK_IMAGES.find((x) => x.id === pick.id); if (!im) return;
          const camObj = s.objects.find((o) => o.kind === 'camera' && o.camera?.main) ?? s.objects.find((o) => o.kind === 'camera');
          const cam = camObj?.camera ? { position: camObj.position, ortho: camObj.camera.ortho, orthoHeight: camObj.camera.orthoHeight, fov: camObj.camera.fov } : undefined;
          addPack(dropPackImage(p.assets, im, dropPosition(false), uniqueName(s, im.name), cam));
          break;
        }
        case 'packSprite': {
          const sp = PACK_SPRITES.find((x) => x.id === pick.id); if (!sp) return;
          addPack(dropPackSprite(p.assets, sp, dropPosition(false), uniqueName(s, sp.name)));
          break;
        }
        case 'packModel': {
          const m = PACK_MODELS.find((x) => x.id === pick.id); if (!m) return;
          addPack(dropPackModel(p.assets, m, dropPosition(true), uniqueName(s, m.name)));
          break;
        }
        case 'asset': {
          const a = p.assets.find((x) => x.id === pick.id); if (!a) return;
          if (a.kind === 'image' || a.kind === 'spritesheet') {
            const w = Number(a.kind === 'spritesheet' ? a.meta.frameWidth : a.meta.width) || 1;
            const h = Number(a.kind === 'spritesheet' ? a.meta.frameHeight : a.meta.height) || 1;
            const o = newObject('sprite', uniqueName(s, a.name), dropPosition(false));
            o.sprite = { asset: a.id, color: '#FFFFFF', width: Math.round((w / h) * 100) / 100, height: 1 };
            if (a.kind === 'spritesheet') { o.sprite.frames = Number(a.meta.cols) || Number(a.meta.frames) || 1; o.sprite.fps = Number(a.meta.fps) || 8; o.sprite.frame = 0; }
            addObjects([o], o.name);
          } else if (a.kind === 'model') {
            const o = newObject('model', uniqueName(s, a.name), dropPosition(true));
            o.render = { ...(o.render ?? {}), asset: a.id };
            o.about = `the ${a.name} model`;
            addObjects([o], o.name);
          } else if (a.kind === 'audio') {
            const o = newObject('sound', uniqueName(s, a.name), dropPosition(false));
            const secs = Number(a.meta.seconds) || 0;
            o.sound = { asset: a.id, volume: 0.8, loop: secs > 20, autoplay: secs > 20 };
            addObjects([o], o.name);
          } else {
            showToast(tr('This asset is used from the Inspector, not dropped into the scene'));
          }
          break;
        }
      }
    } catch (e) {
      showToast(tr`Could not add it: ${e instanceof Error ? e.message : String(e)}`, true);
    } finally { setBusy(false); }
  };

  // ---- importing ----
  const onFiles = async () => {
    const input = fileInput.current; if (!input) return;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;
    setBusy(true);
    try {
      const assets = await importFiles(files, p.id, { warn: (t) => showToast(t, true) });
      if (assets.length) {
        showToast(assets.length === 1 ? tr`Imported ${assets[0].name}` : tn(assets.length, 'Imported {n} file', 'Imported {n} files'));
        track('asset_imported', { n: assets.length });
        const plainImages = assets.filter((a) => a.kind === 'image');
        if (plainImages.length) setAskSheet((cur) => [...cur, ...plainImages]);
        setPick({ type: 'asset', id: assets[0].id });
        go('assets', 'imports');
      }
    } finally { setBusy(false); }
  };

  const remove = async (a: Asset) => {
    const used = assetUsage(p, a.id);
    const msg = used.length
      ? tr`${a.name} is used by ${used.slice(0, 3).join(', ')}${used.length > 3 ? tr` and ${used.length - 3} more` : ''}. Remove it anyway? Those objects lose it.`
      : tr`Remove ${a.name}? The file is deleted from this phone.`;
    if (!confirm(msg)) return;
    await deleteAsset(a);
    if (pick?.type === 'asset' && pick.id === a.id) setPick(null);
    setAskSheet((cur) => cur.filter((x) => x.id !== a.id));
    showToast(tr`${a.name} removed`);
  };

  // ---- previews ----
  const playSynth = (id: LibrarySound['id']) => { synth.unlock(); synth.synth(id, 0.9); };
  const playAsset = async (a: Asset) => {
    const el = new Audio();
    freeInTap(el);
    const url = await assetUrl(a);
    if (!url) { showToast(tr('That file is missing'), true); return; }
    audioEl.current?.pause();
    el.src = url;
    audioEl.current = el;
    el.play().catch(() => showToast(tr('Could not play it'), true));
  };

  // ---- face photo ----
  const startCamera = async () => {
    if (ownPictureRoom() <= 0) { showToast(OWN_PICTURES_FULL, true); return; }
    if (cameraCheck.current) return;
    // Photos are for 16 and over: inside Swipe & Play the account's profile says so; on its own the studio asks.
    // The profile read retries a failing network (up to about 7 s), so the click says it is checking.
    if (accountsOn()) showToast(tr('Checking your account…'));
    cameraCheck.current = true;
    const access = cameraAccess(await currentAccount().catch((): Account => ({ kind: 'account', id: '', band: null })).finally(() => { cameraCheck.current = false; }));
    if (access === 'guest' || access === 'teen' || access === 'unknown') { showToast(CAMERA_REFUSALS[access], true); return; }
    if (access === 'ask' && !confirm(tr('This is for ages 16 and over. Are you 16 or older?'))) return;
    if (!navigator.mediaDevices?.getUserMedia) { showToast(tr('No camera here. Open the studio over https or on your phone.'), true); return; }
    setCamera(true);
  };
  const onPhoto = async (blob: Blob | null, reason?: string) => {
    setCamera(false);
    if (!blob) {
      showToast(reason === 'denied' ? tr('Camera not allowed. Allow it in the browser settings and try again.') : reason === 'cancel' ? tr('No photo taken') : tr('The camera did not give a photo.'), reason !== 'cancel');
      return;
    }
    try {
      const asset = await storeBlobAsset(p.id, 'My face', 'image', blob, { width: 512, height: 512, face: true });
      const sel = selected.value;
      if (sel?.kind === 'character') {
        updateObject(sel.id, (x) => { if (x.character) x.character.face = asset.id; });
        showToast(tr`Your face is on ${sel.name}`);
      } else {
        showToast(tr('Pick a character in the Inspector › Look › Face photo'));
      }
      track('face_photo');
    } catch { showToast(tr('Could not save the photo'), true); }
  };

  const toggle = (pk: Pick) => setPick(samePick(pick, pk) ? null : pk);

  // ---- tabs ----
  const importedModels = mine(['model']);
  const importedImages = mine(['image', 'spritesheet']).filter((a) => !a.meta.face);
  const importedAudio = mine(['audio']);
  const imports = p.assets.filter((a) => a.source === 'import' && match(a.name, a.kind));
  const fromLibrary = p.assets.filter((a) => a.source === 'library' && a.blobKey && match(a.name, a.kind));
  const characters = LIBRARY.characters.filter((c) => match(c.name, c.set, c.blurb));
  const packModels = PACK_MODELS.filter((m) => match(m.name, m.set, m.animated ? 'animated rigged' : ''));
  const props = LIBRARY.models.filter((m) => match(m.name, m.set, m.blurb));
  const packSprites = PACK_SPRITES.filter((x) => match(x.name, x.set, x.blurb, 'animated'));
  const packImages = PACK_IMAGES.filter((x) => match(x.name, x.set));
  const drawn = LIBRARY.sprites.filter((x) => match(x.name, x.set));
  const sounds = LIBRARY.sounds.filter((x) => match(x.name, x.blurb));
  const effects = LIBRARY.effects.filter((x) => match(x.name, x.blurb));
  // What the search finds in each tab: the numbers on the chips.
  const hits: Record<Tab, number> = {
    characters: characters.length,
    models: packModels.length + props.length + importedModels.length,
    sprites: packSprites.length + packImages.length + drawn.length + importedImages.length,
    music: searchSongs(q).length,
    sounds: sounds.length + importedAudio.length,
    effects: effects.length,
    imports: imports.length + fromLibrary.length,
  };
  const elsewhere = TABS.filter((t) => hits[t.id] > 0);
  const nothing = q && !hits[tab] ? (
    <div class="mm-card" style={{ gap: 8 }} role="status">
      <span class="mm-muted">{elsewhere.length ? tr('Nothing here. Look in:') : tr`Nothing matches "${query.trim()}".`}</span>
      {elsewhere.length ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {elsewhere.map((t) => <button key={t.id} class="mm-chip is-outline" style={{ minHeight: 44 }} onClick={() => go('assets', t.id)}>{t.label} <span class="mm-muted">{hits[t.id]}</span></button>)}
        </div>
      ) : null}
    </div>
  ) : null;

  return (
    <>
      <TopBar title={tr('Assets')} subtitle={tr('Library and your imports')}
        right={<>
          {/* Not beside the songs: they are ours, and a file of the creator's never becomes one. */}
          {tab === 'music' ? null : <Button variant="ghost" size="sm" icon="import" onClick={() => fileInput.current?.click()} disabled={busy}>{busy ? tr('Working…') : tr('Import')}</Button>}
          <input ref={fileInput} type="file" multiple accept="image/*,audio/*,.glb,.gltf,.json,model/gltf-binary,model/gltf+json" style={{ display: 'none' }} onChange={() => void onFiles()} />
        </>} />
      <label style={{ flex: 'none', margin: '10px 16px 0', display: 'flex', alignItems: 'center', gap: 8, height: 44, padding: '0 12px', borderRadius: 12, background: 'var(--surface)', border: '1px solid var(--line-2)' }}>
        <span style={{ color: 'var(--muted)', display: 'inline-flex' }}><Icon.search size={18} /></span>
        <input value={query} placeholder={tr`Search ${total.toLocaleString()} assets`} onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)} style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', padding: 0, minHeight: 0, height: '100%' }} />
        {query ? <button aria-label={tr('Clear search')} onClick={() => setQuery('')} style={{ color: 'var(--muted)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', width: 44, height: 44, marginRight: -12 }}><Icon.close size={16} /></button> : null}
      </label>
      <div ref={tabs} class="mm-chips" style={{ flex: 'none', padding: '10px 16px 0' }}>
        {TABS.map((t) => (
          <button key={t.id} class={`mm-chip${tab === t.id ? ' is-on' : ' is-outline'}`} style={{ height: 44, borderRadius: 10, padding: '0 12px' }} aria-pressed={tab === t.id} onClick={() => go('assets', t.id)}>
            {t.label}{q || (t.id === 'imports' && imports.length) ? <span class="mm-muted" style={{ fontWeight: 400, color: tab === t.id ? 'var(--bg)' : undefined }}>{q ? hits[t.id] : imports.length}</span> : null}
          </button>
        ))}
      </div>

      {tab === 'music' ? <MusicTab p={p} query={query} nothing={nothing} /> : <div class="mm-body">
        {nothing}
        {tab === 'characters' ? (
          <>
            <div class="mm-row" style={{ justifyContent: 'space-between' }}><Label>{tr('Rigged, with animation sets')}</Label><span class="mm-hint">{tr('Any outfit, any colour')}</span></div>
            <div class="mm-grid-2" style={{ gap: 10 }}>
              {characters.map((c) => <CharacterCard key={c.id} c={c} on={samePick(pick, { type: 'character', id: c.id })} onClick={() => toggle({ type: 'character', id: c.id })} />)}
            </div>
            <div class="mm-card" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <div class="grow"><div style={{ fontWeight: 600 }}>{tr('Your face on a character')}</div><div class="mm-small mm-muted">{tr('Take a photo, mMiner fits it to any character. 16+ only.')}</div></div>
              <Button variant="ghost" size="sm" icon="cameraPhoto" onClick={() => void startCamera()}>{tr('Camera')}</Button>
            </div>
            {p.assets.some((a) => a.meta.face) ? <div class="mm-hint">{tr('Face photos are in Imports. Put one on a character in the Inspector › Look › Face photo.')}</div> : null}
            <div class="mm-hint" style={{ lineHeight: 1.4 }}>{tr('Models are compressed glTF. The size shown is what it adds to your export.')}</div>
          </>
        ) : null}

        {tab === 'models' ? (
          <>
            <div class="mm-row" style={{ justifyContent: 'space-between' }}><Label>{tr('Made with AI, textured 3D')}</Label><span class="mm-hint">{tr('glTF, sized for phones')}</span></div>
            <div class="mm-grid-2" style={{ gap: 10 }}>
              {packModels.map((m) => <PackModelCard key={m.id} m={m} on={samePick(pick, { type: 'packModel', id: m.id })} onClick={() => toggle({ type: 'packModel', id: m.id })} />)}
            </div>
            <div class="mm-row" style={{ justifyContent: 'space-between' }}><Label>{tr('Props, built from shapes')}</Label><span class="mm-hint">{tr('0 MB each')}</span></div>
            <div class="mm-grid-2" style={{ gap: 10 }}>
              {props.map((m) => <PropCard key={m.id} m={m} on={samePick(pick, { type: 'model', id: m.id })} onClick={() => toggle({ type: 'model', id: m.id })} />)}
            </div>
            <Label>{tr('Your models')}</Label>
            {importedModels.length === 0 ? <div class="mm-hint">{tr('No glTF yet. Import a .glb and it shows here (without Draco compression).')}</div> : (
              <div class="mm-grid-2" style={{ gap: 10 }}>
                {importedModels.map((a) => <AssetCard key={a.id} a={a} on={samePick(pick, { type: 'asset', id: a.id })} onClick={() => toggle({ type: 'asset', id: a.id })} />)}
              </div>
            )}
            <div class="mm-hint" style={{ lineHeight: 1.4 }}>{tr('Models are compressed glTF. The size shown is what it adds to your export.')}</div>
          </>
        ) : null}

        {tab === 'sprites' ? (
          <>
            <div class="mm-row" style={{ justifyContent: 'space-between' }}><Label>{tr('Animated sprites')}</Label><span class="mm-hint">{tr('play("run") switches clips')}</span></div>
            <div class="mm-grid-3">
              {packSprites.map((x) => <PackSpriteCard key={x.id} sp={x} on={samePick(pick, { type: 'packSprite', id: x.id })} onClick={() => toggle({ type: 'packSprite', id: x.id })} />)}
            </div>
            {[...new Set(packImages.map((x) => x.set))].map((set) => {
              const items = packImages.filter((x) => x.set === set);
              return (
                <div key={set} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div class="mm-row" style={{ justifyContent: 'space-between' }}><Label>{set}</Label><span class="mm-hint">{tr`${items.length} · WebP`}</span></div>
                  <div class={set === 'Backgrounds' ? 'mm-grid-3' : 'mm-grid-4'} style={{ gap: 8 }}>
                    {items.map((x) => <PackImageCard key={x.id} im={x} on={samePick(pick, { type: 'packImage', id: x.id })} onClick={() => toggle({ type: 'packImage', id: x.id })} />)}
                  </div>
                </div>
              );
            })}
            <div class="mm-row" style={{ justifyContent: 'space-between' }}><Label>{tr('Drawn sprites')}</Label><span class="mm-hint">{tr('a small PNG once used')}</span></div>
            <div class="mm-grid-3">
              {drawn.map((x) => <SpriteCard key={x.id} sp={x} on={samePick(pick, { type: 'sprite', id: x.id })} onClick={() => toggle({ type: 'sprite', id: x.id })} />)}
            </div>
            <Label>{tr('Your images and sheets')}</Label>
            {importedImages.length === 0 ? <div class="mm-hint">{tr('Import a PNG, JPG or WebP. Name a sheet like hero_8x1.png and mMiner reads the grid.')}</div> : (
              <div class="mm-grid-3">
                {importedImages.map((a) => <AssetCard key={a.id} a={a} compact on={samePick(pick, { type: 'asset', id: a.id })} onClick={() => toggle({ type: 'asset', id: a.id })} />)}
              </div>
            )}
          </>
        ) : null}

        {tab === 'sounds' ? (
          <>
            <div class="mm-row" style={{ justifyContent: 'space-between' }}><Label>{tr('Built-in sounds')}</Label><span class="mm-hint">{tr('made by code, 0 MB')}</span></div>
            <div class="mm-card" style={{ gap: 2, padding: '4px 4px' }}>
              {sounds.map((x) => {
                const on = samePick(pick, { type: 'sound', id: x.id });
                return (
                  <div key={x.id} class={`mm-list-row${on ? ' is-on' : ''}`} style={{ paddingLeft: 4, paddingRight: 4, gap: 6 }}>
                    <IconButton icon="play" label={tr`Play ${named(x.name, 'library')}`} variant="surface" size={16} onClick={() => playSynth(x.id)} />
                    <button onClick={() => toggle({ type: 'sound', id: x.id })} style={{ flex: 1, minWidth: 0, textAlign: 'left', minHeight: 44, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 1 }}>
                      <span style={{ fontWeight: 600 }}>{named(x.name, 'library')}</span><span class="mm-small mm-muted">{named(x.blurb, 'library')}</span>
                    </button>
                    {on ? <span style={{ color: 'var(--primary)', display: 'inline-flex' }}><Icon.check size={16} /></span> : null}
                  </div>
                );
              })}
            </div>
            <Label>{tr('Your sounds')}</Label>
            {importedAudio.length === 0 ? <div class="mm-hint">{tr('Import an MP3, OGG, WAV or M4A to use your own.')}</div> : (
              <div class="mm-card" style={{ gap: 2, padding: '4px 4px' }}>
                {importedAudio.map((a) => {
                  const on = samePick(pick, { type: 'asset', id: a.id });
                  return (
                    <div key={a.id} class={`mm-list-row${on ? ' is-on' : ''}`} style={{ paddingLeft: 4, paddingRight: 4, gap: 6 }}>
                      <IconButton icon="play" label={tr`Play ${a.name}`} variant="surface" size={16} onClick={() => void playAsset(a)} />
                      <button onClick={() => toggle({ type: 'asset', id: a.id })} style={{ flex: 1, minWidth: 0, textAlign: 'left', minHeight: 44, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 1 }}>
                        <span style={{ fontWeight: 600 }}>{a.name}</span><span class="mm-small mm-muted">{a.meta.seconds ? `${a.meta.seconds} s · ` : ''}{sizeText(formatBytes(a.bytes))}</span>
                      </button>
                      {on ? <span style={{ color: 'var(--primary)', display: 'inline-flex' }}><Icon.check size={16} /></span> : null}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : null}

        {tab === 'effects' ? (
          <>
            <div class="mm-row" style={{ justifyContent: 'space-between' }}><Label>{tr('Particle effects')}</Label><span class="mm-hint">{tr('tune them in the Inspector')}</span></div>
            <div class="mm-grid-2" style={{ gap: 10 }}>
              {effects.map((x) => <EffectCard key={x.id} e={x} on={samePick(pick, { type: 'effect', id: x.id })} onClick={() => toggle({ type: 'effect', id: x.id })} />)}
            </div>
            <div class="mm-hint">{tr('Trail, sparkle and smoke run all the time; burst and confetti fire from a rule ("effect › burst").')}</div>
          </>
        ) : null}

        {tab === 'imports' ? (
          <>
            {askSheet.map((a) => <SheetQuestion key={a.id} a={a} onDone={() => setAskSheet((cur) => cur.filter((x) => x.id !== a.id))} />)}
            <div class="mm-row" style={{ justifyContent: 'space-between' }}><Label>{tr('Your imports')}</Label><span class="mm-hint">{tr`${sizeText(formatBytes(imports.reduce((n, a) => n + a.bytes, 0)))} in your export`}</span></div>
            {imports.length === 0 ? (
              <Empty><Icon.import size={28} /><div>{tr('Nothing imported yet. Images, audio and .glb models from this phone end up here.')}</div><Button variant="ghost" size="sm" icon="import" onClick={() => fileInput.current?.click()}>{tr('Import a file')}</Button></Empty>
            ) : (
              <div class="mm-card" style={{ gap: 2, padding: '4px 4px' }}>
                {imports.map((a) => <ImportRow key={a.id} a={a} on={samePick(pick, { type: 'asset', id: a.id })} onClick={() => toggle({ type: 'asset', id: a.id })} onPlay={a.kind === 'audio' ? () => void playAsset(a) : undefined} onRemove={() => void remove(a)} />)}
              </div>
            )}
            {fromLibrary.length > 0 ? (
              <>
                <Label>{tr('From the library')}</Label>
                <div class="mm-card" style={{ gap: 2, padding: '4px 4px' }}>
                  {fromLibrary.map((a) => <ImportRow key={a.id} a={a} on={samePick(pick, { type: 'asset', id: a.id })} onClick={() => toggle({ type: 'asset', id: a.id })} onRemove={() => void remove(a)} />)}
                </div>
              </>
            ) : null}
            <div class="mm-hint" style={{ lineHeight: 1.4 }}>{tr('Files stay on this phone. Export bundles only what the scenes use.')}</div>
          </>
        ) : null}
      </div>}

      {canDrop && tab !== 'music' ? (
        <div style={{ flex: 'none', padding: '0 16px 12px' }}>
          <Button variant="primary" size="lg" block disabled={busy} onClick={() => void drop()}>{busy ? tr('Working…') : tr`Drop "${pickName(pick)}" into the scene`}</Button>
        </div>
      ) : null}

      {camera ? <FaceCamera onDone={(b, r) => void onPhoto(b, r)} /> : null}
    </>
  );
}

// ---------- cards ----------

function CardShell({ on, onClick, children, style }: { on: boolean; onClick: () => void; children: ComponentChildren; style?: JSX.CSSProperties }) {
  return (
    <button onClick={onClick} aria-pressed={on} style={{ borderRadius: 14, background: 'var(--surface)', border: `1px solid ${on ? 'var(--primary)' : 'var(--line-2)'}`, boxShadow: on ? '0 0 0 1px var(--primary)' : undefined, overflow: 'hidden', display: 'flex', flexDirection: 'column', textAlign: 'left', color: 'var(--text)', ...style }}>
      {children}
    </button>
  );
}

function CharacterCard({ c, on, onClick }: { c: LibraryCharacter; on: boolean; onClick: () => void }) {
  return (
    <CardShell on={on} onClick={onClick}>
      <div style={{ height: 118, position: 'relative', background: c.bg }}>
        <div style={{ position: 'absolute', left: '50%', top: 22, width: 22, height: 22, marginLeft: -11, borderRadius: '50%', background: c.colors.skin }} />
        <div style={{ position: 'absolute', left: '50%', top: 46, width: 34, height: 40, marginLeft: -17, borderRadius: 10, background: c.colors.shirt }} />
        <div style={{ position: 'absolute', left: '50%', top: 84, width: 30, height: 26, marginLeft: -15, borderRadius: 6, background: c.colors.pants }} />
        <span style={{ position: 'absolute', left: 8, top: 8, padding: '3px 7px', borderRadius: 999, background: 'rgba(14,10,20,0.82)', fontSize: 10, fontWeight: 600 }}>{tn(c.animations, '{n} animation', '{n} animations')}</span>
        {on ? <span style={{ position: 'absolute', right: 8, top: 8, width: 22, height: 22, borderRadius: 11, background: 'var(--primary)', color: 'var(--on-primary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Icon.check size={14} /></span> : null}
      </div>
      <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontWeight: 600 }}>{named(c.name, 'library')}</span>
        <span class="mm-small mm-muted">{tr`${named(c.set, 'library')} · built in`}</span>
      </div>
    </CardShell>
  );
}

/** A side view of a prop drawn from its own shapes, so the card always matches what is dropped. */
function PropThumb({ m }: { m: LibraryModel }) {
  const parts = useMemo(() => {
    const objs = m.make([0, 0, 0]);
    type Part = { kind: 'rect' | 'ellipse' | 'ring' | 'tri' | 'glow'; x: number; y: number; w: number; h: number; color: string; opacity: number; rot: number; stroke?: number };
    const out: Part[] = [];
    for (const o of objs) {
      const [x, y] = worldPosition(objs, o);
      if (o.kind === 'light') { out.push({ kind: 'glow', x, y, w: 0.9, h: 0.9, color: o.light?.color ?? '#FFD27A', opacity: 0.5, rot: 0 }); continue; }
      if (o.kind !== 'primitive') continue;
      const shape = o.render?.primitive ?? 'box';
      const turned = Math.abs(Math.abs(o.rotation[0]) - 90) < 1;
      const w = o.scale[0], h = turned ? o.scale[2] : o.scale[1];
      const color = o.render?.material?.color ?? '#B8BEC9';
      const opacity = o.render?.material?.opacity !== undefined ? Math.max(0.3, o.render.material.opacity) : 1;
      const rot = -o.rotation[2];
      if (shape === 'sphere') out.push({ kind: 'ellipse', x, y, w, h, color, opacity, rot });
      else if (shape === 'torus') out.push({ kind: 'ring', x, y, w, h, color, opacity, rot, stroke: w * 0.4 });
      else if (shape === 'cone') out.push({ kind: 'tri', x, y, w, h, color, opacity, rot });
      else out.push({ kind: 'rect', x, y, w, h, color, opacity, rot });
    }
    return out;
  }, [m]);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const pt of parts) { minX = Math.min(minX, pt.x - pt.w / 2); maxX = Math.max(maxX, pt.x + pt.w / 2); minY = Math.min(minY, pt.y - pt.h / 2); maxY = Math.max(maxY, pt.y + pt.h / 2); }
  if (!Number.isFinite(minX)) { minX = -1; maxX = 1; minY = 0; maxY = 2; }
  minY = Math.min(minY, 0);
  const pad = 0.3;
  const vw = Math.max(maxX - minX, (maxY - minY) * 1.6) + pad * 2;
  const vh = (maxY - minY) + pad * 2;
  const cx = (minX + maxX) / 2;
  const vx = cx - vw / 2;
  const vy = -(maxY + pad);
  return (
    <svg viewBox={`${vx} ${vy} ${vw} ${vh}`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <line x1={vx} x2={vx + vw} y1={0} y2={0} stroke="rgba(255,255,255,0.18)" stroke-width={0.03} />
      {parts.map((pt, i) => {
        const move = `translate(${pt.x} ${-pt.y}) rotate(${pt.rot})`;
        if (pt.kind === 'glow') return <circle key={i} cx={0} cy={0} r={pt.w / 2} fill={pt.color} opacity={pt.opacity} transform={move} />;
        if (pt.kind === 'ellipse') return <ellipse key={i} cx={0} cy={0} rx={pt.w / 2} ry={pt.h / 2} fill={pt.color} opacity={pt.opacity} transform={move} />;
        if (pt.kind === 'ring') return <ellipse key={i} cx={0} cy={0} rx={pt.w / 2 - (pt.stroke ?? 0.1) / 2} ry={pt.h / 2 - (pt.stroke ?? 0.1) / 2} fill="none" stroke={pt.color} stroke-width={pt.stroke} opacity={pt.opacity} transform={move} />;
        if (pt.kind === 'tri') return <polygon key={i} points={`${-pt.w / 2},${pt.h / 2} ${pt.w / 2},${pt.h / 2} 0,${-pt.h / 2}`} fill={pt.color} opacity={pt.opacity} transform={move} />;
        return <rect key={i} x={-pt.w / 2} y={-pt.h / 2} width={pt.w} height={pt.h} rx={Math.min(pt.w, pt.h) * 0.12} fill={pt.color} opacity={pt.opacity} transform={move} />;
      })}
    </svg>
  );
}

function PropCard({ m, on, onClick }: { m: LibraryModel; on: boolean; onClick: () => void }) {
  return (
    <CardShell on={on} onClick={onClick}>
      <div style={{ height: 96, position: 'relative', background: 'linear-gradient(#2A3340 0 70%, #243329 70% 100%)', padding: 6 }}>
        <PropThumb m={m} />
        {on ? <span style={{ position: 'absolute', right: 8, top: 8, width: 22, height: 22, borderRadius: 11, background: 'var(--primary)', color: 'var(--on-primary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Icon.check size={14} /></span> : null}
      </div>
      <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontWeight: 600 }}>{named(m.name, 'library')}</span>
        <span class="mm-small mm-muted">{tr`${named(m.set, 'library')} · 0 MB · built in`}</span>
      </div>
    </CardShell>
  );
}

function SpriteCard({ sp, on, onClick }: { sp: LibrarySprite; on: boolean; onClick: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current; if (!el) return;
    el.innerHTML = '';
    const c = renderSprite(sp, 128);
    c.style.width = '64px'; c.style.height = '64px'; c.style.display = 'block';
    el.appendChild(c);
  }, [sp]);
  return (
    <CardShell on={on} onClick={onClick}>
      <div style={{ height: 84, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'repeating-conic-gradient(#2A2236 0 25%, #1E1828 0 50%) 0 0 / 16px 16px', position: 'relative' }}>
        <div ref={host} />
        {on ? <span style={{ position: 'absolute', right: 6, top: 6, width: 20, height: 20, borderRadius: 10, background: 'var(--primary)', color: 'var(--on-primary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Icon.check size={12} /></span> : null}
      </div>
      <div style={{ padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: 1 }}>
        <span style={{ fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{named(sp.name, 'library')}</span>
        <span class="mm-small mm-muted">{named(sp.set, 'library')}</span>
      </div>
    </CardShell>
  );
}

function EffectCard({ e, on, onClick }: { e: LibraryEffect; on: boolean; onClick: () => void }) {
  const dots = [[22, 60, 8], [40, 34, 6], [58, 52, 10], [74, 28, 5], [84, 64, 7], [50, 72, 4]];
  return (
    <CardShell on={on} onClick={onClick}>
      <div style={{ height: 84, position: 'relative', background: e.def.type === 'smoke' ? '#20242C' : '#161A24', overflow: 'hidden' }}>
        {dots.map(([x, y, r], i) => <span key={i} style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, width: r * 2, height: r * 2, marginLeft: -r, marginTop: -r, borderRadius: e.def.type === 'confetti' ? 2 : '50%', background: i % 2 ? (e.def.color2 ?? e.def.color) : e.def.color, opacity: 0.55 + (i % 3) * 0.15, boxShadow: e.def.type === 'smoke' ? undefined : `0 0 ${r * 2}px ${e.def.color}`, transform: e.def.type === 'confetti' ? `rotate(${i * 37}deg)` : undefined }} />)}
        {on ? <span style={{ position: 'absolute', right: 8, top: 8, width: 22, height: 22, borderRadius: 11, background: 'var(--primary)', color: 'var(--on-primary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Icon.check size={14} /></span> : null}
      </div>
      <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontWeight: 600 }}>{named(e.name, 'library')}</span>
        <span class="mm-small mm-muted" style={{ whiteSpace: 'normal' }}>{named(e.blurb, 'library')}</span>
      </div>
    </CardShell>
  );
}

function useAssetUrl(a: Asset): string | undefined {
  const [url, setUrl] = useState<string | undefined>(undefined);
  useEffect(() => { let live = true; void assetUrl(a).then((u) => { if (live) setUrl(u); }); return () => { live = false; }; }, [a.id, a.blobKey]);
  return url;
}

function AssetThumb({ a, size = 40 }: { a: Asset; size?: number }) {
  const url = useAssetUrl(a);
  const base: JSX.CSSProperties = { width: size, height: size, borderRadius: 8, flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' };
  if ((a.kind === 'image' || a.kind === 'spritesheet') && url) {
    const cols = Number(a.meta.cols) || 1, rows = Number(a.meta.rows) || 1;
    const sheet = a.kind === 'spritesheet' && (cols > 1 || rows > 1);
    return <span style={{ ...base, background: `repeating-conic-gradient(#2A2236 0 25%, #1E1828 0 50%) 0 0 / 12px 12px`, backgroundImage: undefined }}><span style={{ width: '100%', height: '100%', backgroundImage: `url(${url})`, backgroundRepeat: 'no-repeat', backgroundPosition: '0 0', backgroundSize: sheet ? `${cols * 100}% ${rows * 100}%` : 'contain', backgroundPositionX: sheet ? '0' : 'center', backgroundPositionY: sheet ? '0' : 'center' }} /></span>;
  }
  const color = a.kind === 'model' ? '#8B6FE8' : a.kind === 'audio' ? KIND_COLOR.sound : a.kind === 'shader' ? '#BDF3FA' : '#58A77D';
  const I = a.kind === 'model' ? Icon.model : a.kind === 'audio' ? Icon.sound : a.kind === 'shader' ? Icon.code : Icon.sprite;
  return <span style={{ ...base, background: color, color: '#1A0B07' }}><I size={Math.round(size * 0.55)} /></span>;
}

function assetLine(a: Asset): string {
  const parts: string[] = [];
  if (a.kind === 'spritesheet') parts.push(tr`sheet ${a.meta.cols ?? '?'}×${a.meta.rows ?? 1}`);
  else if (a.kind === 'image') parts.push(a.meta.width && a.meta.height ? `${a.meta.width}×${a.meta.height}` : named('image', 'kind'));
  else if (a.kind === 'audio') parts.push(a.meta.seconds ? `${a.meta.seconds} s` : named('audio', 'kind'));
  else if (a.kind === 'model') parts.push(describeModelMeta(a.meta) || 'glTF');
  else parts.push(named(a.kind, 'kind'));
  parts.push(sizeText(formatBytes(a.bytes)));
  if (a.meta.downscaledFrom) parts.push(tr('resized'));
  return parts.join(' · ');
}

function AssetCard({ a, on, onClick, compact }: { a: Asset; on: boolean; onClick: () => void; compact?: boolean }) {
  return (
    <CardShell on={on} onClick={onClick}>
      <div style={{ height: compact ? 84 : 96, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', background: 'var(--surface-2)' }}>
        <AssetThumb a={a} size={compact ? 64 : 72} />
        {on ? <span style={{ position: 'absolute', right: 6, top: 6, width: 20, height: 20, borderRadius: 10, background: 'var(--primary)', color: 'var(--on-primary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Icon.check size={12} /></span> : null}
        {a.meta.draco ? <span style={{ position: 'absolute', left: 6, top: 6, padding: '2px 6px', borderRadius: 999, background: 'rgba(14,10,20,0.82)', fontSize: 10, fontWeight: 600 }}>{tr('Draco')}</span> : null}
      </div>
      <div style={{ padding: compact ? '6px 8px' : '8px 10px', display: 'flex', flexDirection: 'column', gap: 1 }}>
        <span style={{ fontWeight: 600, fontSize: compact ? 12 : 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.name}</span>
        <span class="mm-small mm-muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{assetLine(a)}</span>
      </div>
    </CardShell>
  );
}

function ImportRow({ a, on, onClick, onPlay, onRemove }: { a: Asset; on: boolean; onClick: () => void; onPlay?: () => void; onRemove: () => void }) {
  return (
    <div class={`mm-list-row${on ? ' is-on' : ''}`} style={{ paddingLeft: 4, paddingRight: 0, gap: 8, minHeight: 52 }}>
      <button onClick={onClick} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', minHeight: 52 }}>
        <AssetThumb a={a} />
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <span style={{ fontWeight: on ? 600 : 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.name}</span>
          <span class="mm-small mm-muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.kind === 'spritesheet' ? tr('sprite sheet') : a.kind} · {assetLine(a)}</span>
        </span>
      </button>
      {onPlay ? <IconButton icon="play" label={tr`Play ${a.name}`} size={16} onClick={onPlay} /> : null}
      <IconButton icon="trash" label={tr`Remove ${a.name}`} size={16} onClick={onRemove} />
    </div>
  );
}

/** After an image import: "Is this a sprite sheet? Frames across: [n]". */
function SheetQuestion({ a, onDone }: { a: Asset; onDone: () => void }) {
  const [cols, setCols] = useState(4);
  const w = Number(a.meta.width) || 0, h = Number(a.meta.height) || 0;
  const guess = w && h && w > h * 1.5 ? Math.max(2, Math.round(w / h)) : 0;
  useEffect(() => { if (guess) setCols(guess); }, [guess]);
  return (
    <div class="mm-card is-accent mm-fade-in" style={{ gap: 8 }}>
      <div class="mm-row">
        <AssetThumb a={a} size={36} />
        <div class="grow"><div style={{ fontWeight: 600 }}>{tr`Is "${a.name}" a sprite sheet?`}</div><div class="mm-small mm-muted">{tr`${w && h ? `${w}×${h} px. ` : ''}A sheet holds the frames of one animation side by side.`}</div></div>
      </div>
      <div class="mm-row">
        <label class="mm-field-inline" style={{ flex: 1, gap: 8 }}><span style={{ width: 'auto', whiteSpace: 'nowrap' }}>{tr('Frames across')}</span><input type="number" inputMode="numeric" min={2} max={64} step={1} value={cols} onInput={(e) => { const v = parseInt((e.currentTarget as HTMLInputElement).value, 10); if (Number.isFinite(v)) setCols(v); }} /></label>
        <Button variant="primary" size="sm" onClick={() => { markAsSpriteSheet(a, Math.max(2, cols), 1); showToast(tr`${a.name} is a sheet of ${Math.max(2, cols)} frames`); onDone(); }}>{tr`Yes, ${Math.max(2, cols)} frames`}</Button>
        <Button variant="ghost" size="sm" onClick={onDone}>{tr('No')}</Button>
      </div>
    </div>
  );
}

/** Camera overlay: shows the front camera, takes a square 512 px photo. */
function FaceCamera({ onDone }: { onDone: (blob: Blob | null, reason?: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1024 }, height: { ideal: 1024 } }, audio: false });
        if (cancelled) { st.getTracks().forEach((t) => t.stop()); return; }
        stream.current = st;
        const v = video.current;
        if (v) { v.srcObject = st; await v.play().catch(() => undefined); }
        setReady(true);
      } catch (e) {
        const name = (e as { name?: string })?.name;
        onDone(null, name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'error');
      }
    })();
    return () => { cancelled = true; stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  }, []);
  const snap = () => {
    const v = video.current;
    if (!v || !v.videoWidth) { onDone(null, 'error'); return; }
    const size = 512;
    const side = Math.min(v.videoWidth, v.videoHeight);
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) { onDone(null, 'error'); return; }
    ctx.translate(size, 0); ctx.scale(-1, 1); // mirrored, like the preview
    ctx.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, size, size);
    c.toBlob((b) => onDone(b, b ? undefined : 'error'), 'image/png');
  };
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 40, background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
      <TopBar title={tr('Your face')} subtitle={tr('Look at the camera, fill the circle')} left={<IconButton icon="close" label={tr('Cancel')} onClick={() => onDone(null, 'cancel')} />} />
      <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <div style={{ position: 'relative', width: 'min(80vw, 340px)', aspectRatio: '1 / 1', borderRadius: 24, overflow: 'hidden', background: '#000' }}>
          <video ref={video} playsInline muted autoPlay style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }} />
          <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', boxShadow: '0 0 0 999px rgba(20,22,27,0.55)', border: '2px solid var(--primary)' }} />
          {!ready ? <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)' }}>{tr('Starting the camera…')}</div> : null}
        </div>
      </div>
      <div style={{ flex: 'none', padding: '0 16px 20px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Button variant="primary" size="lg" block icon="cameraPhoto" disabled={!ready} onClick={snap}>{tr('Take photo')}</Button>
        <div class="mm-hint" style={{ textAlign: 'center' }}>{tr('The photo stays on this phone, inside your game. 16+ only.')}</div>
      </div>
    </div>
  );
}

// ---------- generated pack cards ----------

function PackModelCard({ m, on, onClick }: { m: PackModel; on: boolean; onClick: () => void }) {
  return (
    <CardShell on={on} onClick={onClick}>
      <div style={{ position: 'relative', height: 104, background: 'var(--surface-2)' }}>
        <img src={packUrl(m.thumb)} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
        {m.animated ? <span class="mm-small" style={{ position: 'absolute', top: 6, left: 6, padding: '2px 6px', borderRadius: 6, background: 'var(--primary)', color: 'var(--bg)', fontWeight: 600 }}>{tr('Animated')}</span> : null}
      </div>
      <div style={{ padding: '8px 10px' }}>
        <div style={{ fontWeight: 600 }}>{named(m.name, 'library')}</div>
        <div class="mm-small mm-muted">{named(m.set, 'library')} · {sizeText(formatBytes(m.bytes))}</div>
      </div>
    </CardShell>
  );
}

function PackSpriteCard({ sp, on, onClick }: { sp: PackSprite; on: boolean; onClick: () => void }) {
  const an = PACK_ANIMS.find((a) => a.id === sp.clips[sp.clips.length > 1 ? 1 : 0].anim)!;
  const secs = an.frames / an.fps;
  return (
    <CardShell on={on} onClick={onClick}>
      <style>{'@keyframes mm-strip { from { background-position: 0% 0 } to { background-position: 100% 0 } }'}</style>
      <div style={{ height: 84, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--surface-2, #22252C)' }}>
        <div style={{ height: 68, aspectRatio: `${an.frameWidth} / ${an.frameHeight}`, maxWidth: '92%', backgroundImage: `url(${packUrl(an.file)})`, backgroundSize: `${an.frames * 100}% 100%`, backgroundRepeat: 'no-repeat', animation: `mm-strip ${secs}s steps(${an.frames - 1}, jump-none) infinite` }} />
      </div>
      <div style={{ padding: '6px 8px' }}>
        <div style={{ fontWeight: 600, fontSize: 13 }}>{named(sp.name, 'library')}</div>
        <div class="mm-small mm-muted">{named(sp.blurb, 'library')}</div>
      </div>
    </CardShell>
  );
}

function PackImageCard({ im, on, onClick }: { im: PackImage; on: boolean; onClick: () => void }) {
  const bg = im.set === 'Backgrounds';
  return (
    <CardShell on={on} onClick={onClick}>
      <div style={{ height: bg ? 120 : 64, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--surface-2, #22252C)' }}>
        <img src={packUrl(im.file)} alt="" loading="lazy" style={{ maxWidth: bg ? '100%' : '78%', maxHeight: bg ? '100%' : '78%', objectFit: bg ? 'cover' : 'contain', width: bg ? '100%' : undefined, height: bg ? '100%' : undefined }} />
      </div>
      <div class="mm-small" style={{ padding: '4px 6px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{named(im.name, 'library')}</div>
    </CardShell>
  );
}
