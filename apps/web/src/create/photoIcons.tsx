import type { ReactNode, SVGProps } from 'react';

/** Step 36: the camera on "Use your own picture" (the feed's icon build: 24px strokes in the current ink, decorative). Kept in the Create chunk. */
export function CameraIcon(props: Omit<SVGProps<SVGSVGElement>, 'children'>) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 8h3l1.6-2.4A1 1 0 0 1 9.4 5h5.2a1 1 0 0 1 .8.6L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

/** Step 39: the bars on a game's Stats pill (the same build: 24px strokes in the current ink, decorative). */
export function ChartIcon(props: Omit<SVGProps<SVGSVGElement>, 'children'>) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 20h16M7 16v-5M12 16V6M17 16v-8" />
    </svg>
  );
}

/** Step 41: the arrow into a tray on "Submit a game" and "Pick a zip" (the same build: 24px strokes in the current ink, decorative). */
export function UploadIcon(props: Omit<SVGProps<SVGSVGElement>, 'children'>) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
    </svg>
  );
}

type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'>;
/** v1.2 step 6, the pixel tool's icons (the same build: 24px strokes in the current ink, decorative). */
function ToolIcon({ children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      {children}
    </svg>
  );
}

export const PencilIcon = (props: IconProps) => (
  <ToolIcon {...props}>
    <path d="M4 20l1.2-4.6L15.6 5a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8 4 20Z" />
    <path d="M13.5 7l3.5 3.5" />
  </ToolIcon>
);
export const EraserIcon = (props: IconProps) => (
  <ToolIcon {...props}>
    <path d="M8.5 20H20" />
    <path d="M4.6 14.6 13.8 5.4a2 2 0 0 1 2.8 0l3 3a2 2 0 0 1 0 2.8L11 19.8H8.4l-3.8-3.8a1 1 0 0 1 0-1.4Z" />
    <path d="m9 10 5 5" />
  </ToolIcon>
);
export const FillIcon = (props: IconProps) => (
  <ToolIcon {...props}>
    <path d="M11 3 4 10a2 2 0 0 0 0 2.8l5.2 5.2a2 2 0 0 0 2.8 0L19 11 11 3Z" />
    <path d="M4.5 11.5h13.8" />
    <path d="M20.5 15.5s1.5 2 1.5 3a1.5 1.5 0 0 1-3 0c0-1 1.5-3 1.5-3Z" />
  </ToolIcon>
);
export const MirrorIcon = (props: IconProps) => (
  <ToolIcon {...props}>
    <path d="M12 3v18" strokeDasharray="2 3" />
    <path d="M9 7 4 17h5V7Z" />
    <path d="M15 7l5 10h-5V7Z" />
  </ToolIcon>
);
export const GridIcon = (props: IconProps) => (
  <ToolIcon {...props}>
    <rect x="4" y="4" width="16" height="16" rx="1.5" />
    <path d="M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16" />
  </ToolIcon>
);
