import { ChevronIcon } from '../feed/icons';

/**
 * A screen's single way back to its tab's root (v1.1 step 2, `soctabs`): the "Back to ..." pill bars
 * went with the tab bar (the tabs and the phone's back are the way around); a screen opened INSIDE a tab
 * (Settings over the profile; Create's template pick, editor, stats and Submit over Your games) keeps
 * one small way back: a 44px round ghost chevron at the top left, its name the whole sentence ("Back to
 * your games"). A tab's root has none. Styles: `styles/shell.css` (`.sub-back`).
 */
export interface SubBackProps {
  /** The accessible name: where it goes ("Back to your games"). */
  label: string;
  onBack: () => void;
  /** The row's name for assistive tech (the screen's: "Settings", "Create"). */
  name: string;
}

export function SubBack({ label, onBack, name }: SubBackProps) {
  return (
    <nav className="sub-back" aria-label={name}>
      <button type="button" className="sub-back__btn" aria-label={label} title={label} data-testid="sub-back" onClick={onBack}>
        <ChevronIcon width={22} height={22} />
      </button>
    </nav>
  );
}
