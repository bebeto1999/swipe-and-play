/**
 * Inside Swipe & Play the game maker is for accounts (the owner's rule, 2026-12-08: only a signed-in
 * player makes games; accounts are 13 and over). The app links only accounts to /studio/, and a guest
 * who opens it anyway (a typed or shared address; no session, or Supabase's anonymous user) sees a calm
 * sign-in screen instead of the studio. Signing out while the studio is open, here or in the app's tab,
 * closes it the same way; the games stay in this browser for the next sign-in.
 *
 * On its own (accounts off) the studio opens as it always has: no check, no wait.
 */
import { t } from '@sap/shared/i18n';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { accessToken, accountsOn, APP_CREATE_URL, BACK_TO_APP, onAccountChange, SIGN_IN_URL } from './account';
import { Button, IconButton } from './components/ui';

export type Gate = 'checking' | 'open' | 'sign-in';

/** What a sign-in check opens: an account's token opens the studio, no token shows the sign-in screen. */
export const gateFor = (token: string | null): 'open' | 'sign-in' => (token ? 'open' : 'sign-in');

export const GATE_WORDS = {
  title: t('Sign in to make games'),
  body: t('The game maker is for Swipe & Play accounts, for players 13 and over. Sign in on Swipe & Play to start.'),
  still: t('You are not signed in yet. Sign in on Swipe & Play, then come back here.'),
};

export function AccountGate({ children }: { children: ComponentChildren }) {
  const on = accountsOn();
  const [gate, setGate] = useState<Gate>(on ? 'checking' : 'open');
  const [asked, setAsked] = useState(false);
  const live = useRef(true);

  const check = async (): Promise<'open' | 'sign-in'> => {
    const next = gateFor(await accessToken().catch(() => null));
    if (live.current) setGate(next);
    return next;
  };

  useEffect(() => {
    if (!on) return;
    live.current = true;
    void check();
    const off = onAccountChange(() => { void check(); });
    return () => { live.current = false; off(); };
  }, []);

  if (gate === 'open') return <>{children}</>;
  return (
    <div class="mm-column">
      {/* The owner, 2026-12-09: the back arrow returns to Swipe & Play's Create tab (no game is open here: a plain link). */}
      <div class="mm-topbar">
        <IconButton icon="back" label={BACK_TO_APP} href={APP_CREATE_URL} />
      </div>
      <div class="mm-body" style={{ justifyContent: 'center' }}>
        {gate === 'checking' ? (
          <div class="mm-empty" data-testid="gate-checking">{t('Opening the game maker…')}</div>
        ) : (
          <div class="mm-card" style={{ gap: 12, padding: '18px 16px', borderRadius: 16 }} data-testid="gate-sign-in">
            <b style={{ fontSize: 17 }}>{GATE_WORDS.title}</b>
            <span class="mm-muted" style={{ lineHeight: 1.45 }}>{GATE_WORDS.body}</span>
            <a class="mm-btn is-primary is-lg is-block" href={SIGN_IN_URL} data-testid="gate-sign-in-link">{t('Sign in')}</a>
            <Button variant="ghost" block onClick={() => void check().then((g) => { if (live.current) setAsked(g === 'sign-in'); })}>{t('I signed in')}</Button>
            {asked ? <span class="mm-muted" style={{ fontSize: 12, lineHeight: 1.4 }} role="status">{GATE_WORDS.still}</span> : null}
          </div>
        )}
      </div>
    </div>
  );
}
