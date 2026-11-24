import type { ReactElement, SVGProps } from 'react';
import type { PaintKind } from '@sap/templates';

/**
 * v1.2 step 4: the level painter's small pictures, one per kind (`@sap/templates` PAINT_KINDS): our own flat
 * shapes in the ink colour (`currentColor`), drawn on a 24-unit box, never a picture of any other game.
 */
const SHAPES: Readonly<Record<PaintKind, ReactElement>> = {
  crate: <rect x="6" y="9" width="12" height="12" rx="2" />,
  row: (
    <>
      <rect x="1" y="12" width="7" height="9" rx="1.5" />
      <rect x="8.5" y="12" width="7" height="9" rx="1.5" />
      <rect x="16" y="12" width="7" height="9" rx="1.5" />
    </>
  ),
  tower: (
    <>
      <rect x="7" y="3" width="10" height="9" rx="1.5" />
      <rect x="7" y="12.5" width="10" height="9" rx="1.5" />
    </>
  ),
  bar: (
    <>
      <rect x="7" y="1" width="1.6" height="8" />
      <rect x="15.4" y="1" width="1.6" height="8" />
      <rect x="5" y="9" width="14" height="5" rx="1.5" />
    </>
  ),
  gap: (
    <>
      <rect x="1" y="17" width="7" height="5" />
      <rect x="16" y="17" width="7" height="5" />
      <path d="M8 15 Q12 7 16 15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray="2 2" />
    </>
  ),
  'wide-gap': (
    <>
      <rect x="1" y="17" width="4" height="5" />
      <rect x="19" y="17" width="4" height="5" />
      <path d="M5 15 Q9 6 12 12 Q15 6 19 15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray="2 2" />
    </>
  ),
  coins: (
    <>
      <circle cx="5" cy="15" r="3" />
      <circle cx="12" cy="10" r="3" />
      <circle cx="19" cy="15" r="3" />
    </>
  ),
  shield: <path d="M12 3 L20 6 V12 C20 17 16 20 12 21 C8 20 4 17 4 12 V6 Z" />,
  magnet: <path d="M5 4 H10 V13 A2 2 0 0 0 14 13 V4 H19 V13 A7 7 0 0 1 5 13 Z" />,
  slow: <path d="M6 3 H18 L12 12 L18 21 H6 L12 12 Z" />,
  note: <circle cx="12" cy="12" r="7" />,
  long: (
    <>
      <rect x="4" y="9" width="17" height="6" rx="3" />
      <circle cx="6" cy="12" r="5" />
    </>
  ),
};

export function KindIcon({ kind, ...props }: { kind: PaintKind } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width={22} height={22} fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      {SHAPES[kind]}
    </svg>
  );
}

/** v2.0 step 2: the rail's "Shuffle the look": two crossing arrows. */
export function ShuffleIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...props}>
      <path d="M4 7h3.5c1.6 0 3 .8 3.9 2.1l1.2 1.8M4 17h3.5c1.6 0 3-.8 3.9-2.1l3.2-4.8c.9-1.3 2.3-2.1 3.9-2.1H20M12.6 13.9l1.2 1.8c.9 1.3 2.3 2.1 3.9 2.1H20" />
      <path d="M17.5 4.5 20 7l-2.5 2.5M17.5 14.5 20 17l-2.5 2.5" />
    </svg>
  );
}

/** Undo and redo: a curved arrow, turned for redo by the caller's class. */
export function UndoIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...props}>
      <path d="M9 5 L4 10 L9 15" />
      <path d="M4 10 H15 A5 5 0 0 1 15 20 H11" />
    </svg>
  );
}
