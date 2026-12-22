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

/** 2026-12-22: a globe, Settings' language row. */
export function LanguageIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.6 2.5 3.9 5.5 3.9 9s-1.3 6.5-3.9 9c-2.6-2.5-3.9-5.5-3.9-9s1.3-6.5 3.9-9z" />
    </Icon>
  );
}

export function HeartIcon(props: IconProps) {
  return (
    <Icon {...props}>
      {/* The canvas parity step: the artboards' heart (A2, A4). */}
      <path d="M12 20 4.5 12.5a4.5 4.5 0 0 1 6.4-6.4L12 7.2l1.1-1.1a4.5 4.5 0 0 1 6.4 6.4z" />
    </Icon>
  );
}

export function SaveIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 3h12v18l-6-4-6 4z" />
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

/** v2.0 step 24: the rail's More (three dots): Report waits behind it (Remix went with the old engine). */
export function MoreIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="6" cy="12" r="2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="2" fill="currentColor" stroke="none" />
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
      {/* The canvas parity step: A4's pointing hand. */}
      <path d="M9 11V4a1.5 1.5 0 0 1 3 0v6" strokeWidth="2.2" />
      <path d="M12 10V8.5a1.5 1.5 0 0 1 3 0V11" strokeWidth="2.2" />
      <path d="M15 11v-.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L3.6 14a1.5 1.5 0 0 1 2.4-1.8L9 15" strokeWidth="2.2" />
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

/* Afterglow (2026-12-07): the artboards' icons, shared by every screen (docs/afterglow/canvas). Same build: 24px, stroked in
   the current colour, decorative. */

/** Discover's tab: a magnifier. */
export function SearchIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4" />
    </Icon>
  );
}

/** The rail's Challenge a friend ("Dare"): a paper plane. */
export function PlaneIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 12l16-8-6 16-2-6z" />
    </Icon>
  );
}

/** A record or a best: a cup. */
export function TrophyIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6H5a3 3 0 0 0 3 4" />
      <path d="M16 6h3a3 3 0 0 1-3 4" />
      <path d="M12 13v4" />
      <path d="M8 20h8" />
    </Icon>
  );
}

/** Weekly crowns (2026-12-10): this week's first place, a crown (the house set's stroke; no emoji). */
export function CrownIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 17 3.5 8l5 4L12 6l3.5 6 5-4L19 17z" />
      <path d="M5 20.5h14" />
    </Icon>
  );
}

/** A tick: a picked chip, a list's bullet. */
export function CheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Icon>
  );
}

/** A lock: what a 13 to 15 page keeps to itself. */
export function LockIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Icon>
  );
}

/** The profile's grid tab: nine tiles. */
export function GridIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M9.33 4v16M14.67 4v16M4 9.33h16M4 14.67h16" />
    </Icon>
  );
}

/** Played games, play history: a clock. */
export function ClockIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4l3 2" />
    </Icon>
  );
}

/** Moods: a star. */
export function StarIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3l2.2 5.4L20 9l-4.4 3.8L17 19l-5-3-5 3 1.4-6.2L4 9l5.8-.6z" />
    </Icon>
  );
}

/** Edit: a pencil. */
export function PencilIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 19l1-4L16 5l3 3L9 18z" />
      <path d="M14 7l3 3" />
    </Icon>
  );
}

/** Stats: three bars. */
export function BarsIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 20V12" />
      <path d="M12 20V5" />
      <path d="M18 20v-6" />
    </Icon>
  );
}

/** Sign-in: a key. */
export function KeyIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l9-9" />
      <path d="M17 6l3 3" />
    </Icon>
  );
}

/** Age: a calendar. */
export function CalendarIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 10h16" />
      <path d="M9 3v4M15 3v4" />
    </Icon>
  );
}

/** Privacy: a shield. */
export function ShieldIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />
    </Icon>
  );
}

/** Rules, a page of words: a document. */
export function DocIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 4h9l3 3v13H6z" />
      <path d="M9 11h6M9 15h6" />
    </Icon>
  );
}

/** Sign out: a door with an arrow leaving it. */
export function SignOutIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M14 4h5v16h-5" />
      <path d="M10 8l-4 4 4 4" />
      <path d="M6 12h10" />
    </Icon>
  );
}

/** Upload: an arrow up onto a line. */
export function UploadIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 4v12" />
      <path d="M7 9l5-5 5 5" />
      <path d="M4 20h16" />
    </Icon>
  );
}

/** Download: an arrow down onto a line. */
export function DownloadIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 4v12" />
      <path d="M7 11l5 5 5-5" />
      <path d="M4 20h16" />
    </Icon>
  );
}

/** A row that opens something: a chevron pointing right. */
export function ChevronRightIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M10 6l6 6-6 6" />
    </Icon>
  );
}

/** Data on this device: a bin's sibling, a box of rows (Your data). */
export function DataIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6" />
      <path d="M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" />
    </Icon>
  );
}

/** Offline ready: a cloud with a tick. */
export function OfflineIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.4 1.6A3.3 3.3 0 0 0 7 18z" />
      <path d="M9.5 13.5l2 2 3.5-3.5" />
    </Icon>
  );
}

/** Motion: two arcs. */
export function MotionIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 12a8 8 0 0 1 14-5.3" />
      <path d="M20 12a8 8 0 0 1-14 5.3" />
      <path d="M18 3v4h-4M6 21v-4h4" />
    </Icon>
  );
}

/** Hidden games: an eye with a slash. */
export function HiddenIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M4 4l16 16" />
    </Icon>
  );
}

/** The menu (three lines): the profile's way to Settings. */
export function MenuIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </Icon>
  );
}

/** Play: a filled triangle (the card's Tap to play, a play count). */
export function PlayIcon(props: IconProps) {
  return (
    <Icon fill="currentColor" stroke="none" {...props}>
      <path d="M8 5l11 7-11 7z" />
    </Icon>
  );
}

/** Part 5b: a preview's sound off, the speaker with a cross (the sound toggle while muted). */
export function MutedIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 10v4h3l5 4V6L7 10H4Z" />
      <path d="M16 10l4 4M20 10l-4 4" />
    </Icon>
  );
}

/** Part 2 (teasers): a track, the maker's Music. */
export function MusicIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 18V5l11-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="17" cy="16" r="3" />
    </Icon>
  );
}

/** Part 2 (teasers): a sticker with a peeled corner, the maker's Sticker. */
export function StickerIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 4h16v10l-6 6H4z" />
      <path d="M14 20v-6h6" />
    </Icon>
  );
}

/** Part 2 (teasers): a face, the maker's Face and voice. */
export function FaceIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 14.5s1.3 1.8 3.5 1.8 3.5-1.8 3.5-1.8" />
      <path d="M9 10h.01M15 10h.01" />
    </Icon>
  );
}

/** Remix, rethought (2026-12-16): a microphone ("Voice: @them" on a remix that carries its maker's voice). */
export function MicIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </Icon>
  );
}

/** Remix, rethought (2026-12-16): a face with a spark, "put yourself in it" (the rail's fifth button, the end card's Remix this game). */
export function RemixIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M19.4 12.6A8 8 0 1 1 11.4 4" />
      <path d="M8.5 14.3s1.3 1.7 3.5 1.7 3.5-1.7 3.5-1.7" />
      <path d="M9 10h.01M15 10h.01" />
      <path d="M18 2.5v5M15.5 5h5" />
    </Icon>
  );
}

/** Part 2 (teasers): a kept run, the maker's My last run (a clip with a play mark). */
export function ClipIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="4" y="3" width="16" height="18" rx="3" />
      <path d="M10 9v6l5-3z" />
    </Icon>
  );
}

/** Stories: the camera (the maker's fallback "Take a photo", the camera that could not open). */
export function CameraIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </Icon>
  );
}

/** Stories: the gallery (a picture: a frame, a sun, a hill). */
export function GalleryIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M4 18l5-4.5 3.5 3L16 13l5 4.5" />
    </Icon>
  );
}

/** Stories: flip the camera (two arrows turning round). */
export function FlipIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5" />
      <path d="M20 4v4.5h-4.5" />
      <path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5" />
      <path d="M4 20v-4.5h4.5" />
    </Icon>
  );
}

/** Stories: the caption tool (two letters). */
export function TextIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 18 7.5 6 12 18" />
      <path d="M4.7 14h5.6" />
      <path d="M21 18v-7" />
      <circle cx="17.8" cy="14.5" r="3.2" />
    </Icon>
  );
}

/** Stories: tag a game (a label with its hole). */
export function TagIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 4h8l10 10-7 7L4 11z" />
      <path d="M8 8h.01" />
    </Icon>
  );
}

/** Stories: the Devlog sticker's mark (code's two brackets and its slash). */
export function CodeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 7l-5 5 5 5" />
      <path d="M16 7l5 5-5 5" />
      <path d="M13.5 5l-3 14" />
    </Icon>
  );
}

/** Stories: the Behind the scenes sticker's mark (a clapperboard). */
export function ClapperIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 10h16v10H4z" />
      <path d="M4 10l1-4 15.5-2 .5 3.5z" />
      <path d="M9 5.4l2 3.6M14 4.8l2 3.6" />
    </Icon>
  );
}
