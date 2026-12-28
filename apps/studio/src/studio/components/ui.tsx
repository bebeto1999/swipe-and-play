import { t as tr } from '@sap/shared/i18n';
import type { ComponentChildren, JSX } from 'preact';
import { Icon, type IconName } from './icons';
import { go, route, TAB_SCREENS, type Screen } from '../router';
import { toast } from '../store';

export function IconButton({ icon, label, onClick, variant, size = 22, disabled, href }: { icon: IconName; label: string; onClick?: () => void; variant?: 'surface' | 'primary' | 'on' | 'dark'; size?: number; disabled?: boolean; href?: string }) {
  const I = Icon[icon];
  const cls = `mm-icon-btn${variant ? ` is-${variant}` : ''}`;
  if (href) return <a class={cls} aria-label={label} href={href}><I size={size} /></a>;
  return <button class={cls} aria-label={label} title={label} onClick={onClick} disabled={disabled}><I size={size} /></button>;
}

export function Button({ children, onClick, variant, size, block, disabled, icon, type = 'button', title }: { children?: ComponentChildren; onClick?: () => void; variant?: 'primary' | 'ghost' | 'accent'; size?: 'sm' | 'xs' | 'lg'; block?: boolean; disabled?: boolean; icon?: IconName; type?: 'button' | 'submit'; title?: string }) {
  const I = icon ? Icon[icon] : null;
  return (
    <button type={type} title={title} class={`mm-btn${variant ? ` is-${variant}` : ''}${size ? ` is-${size}` : ''}${block ? ' is-block' : ''}`} onClick={onClick} disabled={disabled}>
      {I ? <I size={size === 'xs' ? 14 : 18} /> : null}{children}
    </button>
  );
}

export function Chip({ children, accent, muted, on, outline, onClick }: { children: ComponentChildren; accent?: boolean; muted?: boolean; on?: boolean; outline?: boolean; onClick?: () => void }) {
  const cls = `mm-chip${accent ? ' is-accent' : ''}${muted ? ' is-muted' : ''}${on ? ' is-on' : ''}${outline ? ' is-outline' : ''}`;
  // A chip that can be chosen says whether it is; one that only does something (no `on`) stays a plain button.
  return onClick ? <button class={cls} aria-pressed={on} onClick={onClick}>{children}</button> : <span class={cls}>{children}</span>;
}

export function TopBar({ title, subtitle, left, right }: { title: string; subtitle?: string; left?: ComponentChildren; right?: ComponentChildren }) {
  return (
    <div class="mm-topbar">
      {left}
      <div class="mm-title" style={left ? undefined : { paddingLeft: 8 }}><b>{title}</b>{subtitle ? <span>{subtitle}</span> : null}</div>
      {right}
    </div>
  );
}

export function BackButton({ to = 'scene', label = tr('Back') }: { to?: Screen; label?: string }) {
  return <IconButton icon="back" label={label} onClick={() => go(to)} />;
}

const TABS: Array<{ screen: Screen; label: string; icon: IconName }> = [
  { screen: 'scene', label: tr('Scene'), icon: 'scene' },
  { screen: 'objects', label: tr('Objects'), icon: 'objects' },
  { screen: 'logic', label: tr('Logic'), icon: 'logic' },
  { screen: 'assets', label: tr('Assets'), icon: 'assets' },
  { screen: 'flow', label: tr('Flow'), icon: 'flow' },
];

export function TabBar() {
  const cur = route.value.screen;
  const active: Screen = TAB_SCREENS.includes(cur) ? cur : cur === 'inspect' || cur === 'describe' ? 'scene' : cur === 'rule' || cur === 'variables' || cur === 'code' ? 'logic' : cur === 'screen' ? 'flow' : 'scene';
  return (
    <nav class="mm-tabbar" aria-label={tr('Studio tabs')}>
      {TABS.map((t) => { const I = Icon[t.icon]; return <a key={t.screen} class={`mm-tab${active === t.screen ? ' is-on' : ''}`} href={`#/${t.screen}`}><I size={22} />{t.label}</a>; })}
    </nav>
  );
}

export function Sheet({ children, style }: { children: ComponentChildren; style?: JSX.CSSProperties }) {
  return <div class="mm-sheet" style={style}><div class="mm-handle" />{children}</div>;
}

export function Toast() {
  const t = toast.value;
  if (!t) return null;
  return <div class={`mm-toast mm-fade-in${t.bad ? ' is-bad' : ''}`} role="status">{t.text}</div>;
}

export function Label({ children }: { children: ComponentChildren }) { return <div class="mm-label">{children}</div>; }

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void }) {
  return <div class="mm-seg">{options.map((o) => <button key={o.value} class={value === o.value ? 'is-on' : ''} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>)}</div>;
}

export function Toggle({ label, hint, checked, onChange, disabled }: { label: ComponentChildren; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label class="mm-toggle" style={disabled ? { opacity: 0.6 } : undefined}>
      <span><span>{label}</span>{hint ? <span class="mm-muted"> · {hint}</span> : null}</span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked)} />
    </label>
  );
}

export function NumberField({ label, value, onChange, step = 0.1, min, max, unit }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; unit?: string }) {
  return (
    <label class="mm-field-inline" title={unit}>
      <span>{label}</span>
      <input type="number" inputMode="decimal" step={step} min={min} max={max} value={Number.isFinite(value) ? Math.round(value * 1000) / 1000 : 0}
        onChange={(e) => { const v = parseFloat((e.currentTarget as HTMLInputElement).value); if (Number.isFinite(v)) onChange(v); }} />
    </label>
  );
}

export function Range({ label, value, onChange, min = 0, max = 1, step = 0.05, unit, onCommit }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; unit?: string; onCommit?: () => void }) {
  return (
    <div class="mm-range">
      <div class="mm-row"><span>{label}</span><b>{Math.round(value * 100) / 100}{unit ? ` ${unit}` : ''}</b></div>
      <input type="range" min={min} max={max} step={step} value={value}
        onInput={(e) => onChange(parseFloat((e.currentTarget as HTMLInputElement).value))}
        onChange={() => onCommit?.()} />
    </div>
  );
}

export function Empty({ children }: { children: ComponentChildren }) { return <div class="mm-empty">{children}</div>; }

export function StatusCard({ kind, title, text }: { kind: 'ok' | 'warn' | 'bad'; title: string; text: string }) {
  const I = kind === 'ok' ? Icon.check : kind === 'warn' ? Icon.info : Icon.warn;
  const color = kind === 'ok' ? 'var(--green-text)' : kind === 'warn' ? 'var(--warn)' : 'var(--red-text)';
  return (
    <div class={`mm-card is-${kind}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <span style={{ color, display: 'inline-flex' }}><I size={18} /></span>
      <span><b style={{ color }}>{title}</b> <span class="mm-muted">{text}</span></span>
    </div>
  );
}
