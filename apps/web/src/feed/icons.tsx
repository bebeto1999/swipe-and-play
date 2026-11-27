import type { SVGProps } from 'react';

/**
 * The feed's own icon set: four strokes for the side rail (like, save, share, report), 24px,
 * drawn in the current ink. Decorative (`aria-hidden`): the button's text (or, on the icon-only rail since v2.0
 * step 24, its `aria-label`) is the label. No emoji,
 * no icon library (design.md, Floor 30a/30b).
 */
type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'>;

function Icon({ children, ...rest }: SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...rest}>
      {children}
    </svg>
  );
}

export function HeartIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 20.5s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.9c0 5.4-7.5 10-7.5 10Z" />
    </Icon>
  );
}

export function SaveIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M7 4h10v16l-5-3.5L7 20V4Z" />
    </Icon>
  );
}

export function ShareIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 15V4m0 0-4 4m4-4 4 4M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6" />
    </Icon>
  );
}

/** v2.0 step 24: the rail's Challenge a friend (in Share's place): a cup, the score to beat. */
export function ChallengeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" />
      <path d="M8 6H5v1.5A3.5 3.5 0 0 0 8.5 11M16 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 13v4m-4 3h8" />
    </Icon>
  );
}

/** v2.0 step 24: the rail's More (three dots): Remix and Report wait behind it. */
export function MoreIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5.5 12h.01M12 12h.01M18.5 12h.01" strokeWidth="3.4" />
    </Icon>
  );
}

/** v2.0 step 22: Remix (two arrows going round: the game made again, by you). */
export function RemixIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.7M20 4v4.7h-4.7M20 12a8 8 0 0 1-13.7 5.6L4 15.3M4 20v-4.7h4.7" />
    </Icon>
  );
}

export function FlagIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 21V4m0 0h11l-2 4 2 4H6" />
    </Icon>
  );
}

/** The top bar's Profile entry (step 30): a head and shoulders. */
export function PersonIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
    </Icon>
  );
}

/** The profile's Settings entry (step 32): two sliders. */
export function SlidersIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 7h9m4 0h3M4 17h3m4 0h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </Icon>
  );
}

/** The edge handle's chevron (step 13): points into the card, away from the edge it hangs on. */
export function ChevronIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M14 6l-6 6 6 6" />
    </Icon>
  );
}

/** The profile's Create entry and the New game pill (step 35): a plus. */
export function PlusIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 5v14M5 12h14" />
    </Icon>
  );
}

/** A sound in the editor's library picker (step 35): a speaker with one wave. */
export function SoundIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 10v4h3l5 4V6L7 10H4Z" />
      <path d="M16 9a4 4 0 0 1 0 6" />
    </Icon>
  );
}

/** The level list's move controls (step 35): an arrow up (turned for down). */
export function ArrowIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 19V5m0 0-6 6m6-6 6 6" />
    </Icon>
  );
}

/** v1.1 step 2, the tab bar's Feed: a phone-shaped card with a play mark (one game a screen). */
export function FeedIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="5" y="3" width="14" height="18" rx="3" />
      <path d="M10.5 9.5v5l4-2.5-4-2.5Z" />
    </Icon>
  );
}

/** v1.1 step 2, the tab bar's Discover: four tiles (the grid of posters). */
export function DiscoverIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </Icon>
  );
}

/** v1.1 step 2, the tab bar's Activity: a bell. */
export function BellIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </Icon>
  );
}

/** v1.1 step 2, an opened game's pause corner during play: two bars. */
export function PauseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 6v12M15 6v12" />
    </Icon>
  );
}

/** v2.0 step 10+, the first-games tips: a tap (a hand, its finger up, two short marks where the tip meets the glass). */
export function TapIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M10 13V6.5a1.5 1.5 0 0 1 3 0V12" />
      <path d="M13 11.5a1.5 1.5 0 0 1 3 0V13" />
      <path d="M16 12.5a1.5 1.5 0 0 1 3 0V16a6 6 0 0 1-6 6h-1a5 5 0 0 1-4-2l-3-4a1.5 1.5 0 0 1 2.3-1.9L10 16" />
      <path d="M8 3.5l1.2 1.2M16 3.5l-1.2 1.2M12 1.8v1.4" />
    </Icon>
  );
}

/** A note's way to dismiss it (v1.1 step 1: the one-time offline note): a cross. */
export function CloseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Icon>
  );
}

/** v1.1 step 6: the rail's Comment, a speech bubble. */
export function CommentIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4.5 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />
    </Icon>
  );
}

/** v1.1 step 6: a comment's delete, a bin. */
export function BinIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" />
    </Icon>
  );
}
