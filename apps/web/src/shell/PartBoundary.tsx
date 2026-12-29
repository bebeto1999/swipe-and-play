import { t } from '@sap/shared/i18n';
import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * One part of the app that breaks, or whose file does not come, says so in its own place (2026-12-28). Without it React
 * takes the whole app off the page, the tab bar included, and an installed app has no reload button. Try again loads the
 * page again (the address keeps the screen): some browsers remember a file that failed and never ask for it a second time.
 * `onClose` is for a part that lies over the app (the story maker, the stories): the app under it is still there to go back to.
 */
export const PART_FAILED = t('Could not open this.');
export const PART_AGAIN = t('Try again');
export const PART_CLOSE = t('Close');

export interface PartBoundaryProps {
  children: ReactNode;
  onClose?: () => void;
  /** Loads the page again (tests pass a spy). */
  reload?: () => void;
}

export class PartBoundary extends Component<PartBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('[sap:part]', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { onClose, reload = () => window.location.reload() } = this.props;
    if (onClose) {
      return (
        <div className="sheet" data-testid="part-failed">
          <section className="sheet__panel" role="alertdialog" aria-modal="true" aria-label={PART_FAILED}>
            <h2 className="sheet__title">{PART_FAILED}</h2>
            <button type="button" className="btn btn--primary" autoFocus onClick={reload}>
              {PART_AGAIN}
            </button>
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              {PART_CLOSE}
            </button>
          </section>
        </div>
      );
    }
    return (
      <div className="feed__note feed__note--failed" role="alert" data-testid="part-failed">
        <p>{PART_FAILED}</p>
        <button type="button" className="btn btn--ghost" onClick={reload}>
          {PART_AGAIN}
        </button>
      </div>
    );
  }
}
