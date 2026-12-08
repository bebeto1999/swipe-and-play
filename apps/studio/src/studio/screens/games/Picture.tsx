import { useState } from 'preact/hooks';
import { Icon } from '../../components/icons';
import { initials, inkOn } from './model';

/** A game picture: lazy image over a coloured tile with the game's initials (shown while loading, or when there is no picture). */
export function Picture({ src, color, name, mode, size = 'md', class: cls }: { src?: string; color: string; name: string; mode?: string; size?: 'sm' | 'md' | 'lg'; class?: string }) {
  const [failed, setFailed] = useState(false);
  const ink = inkOn(color);
  const font = size === 'sm' ? 16 : size === 'lg' ? 40 : 26;
  const I = mode === '2d' ? Icon.sprite : Icon.scene;
  return (
    <span class={`mm-pic${cls ? ` ${cls}` : ''}`} style={{ background: `linear-gradient(145deg, ${color} 0%, color-mix(in srgb, ${color} 62%, #0E0A14) 100%)` }}>
      <span class="mm-pic-ph" style={{ color: ink, fontSize: font }} aria-hidden="true">
        {initials(name)}
        {size !== 'sm' ? <I size={size === 'lg' ? 34 : 22} /> : null}
      </span>
      {src && !failed ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} /> : null}
    </span>
  );
}

/** Public path (examples/thumbs/x.webp) → URL under the app base. */
export function publicUrl(path?: string): string | undefined {
  if (!path) return undefined;
  if (/^(data:|blob:|https?:)/.test(path)) return path;
  return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;
}
