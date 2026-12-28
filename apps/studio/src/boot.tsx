import { render } from 'preact';
import { App } from './studio/app';
import { installPlayFrame } from './studio/play/frame';
import { installAccount } from './studio/account';
import { AccountGate } from './studio/gate';
import { sweepPreviewsAtStart } from './studio/preview/sweep';

// Game code runs in the play frame only (this page's Content-Security-Policy refuses eval).
installPlayFrame();
// Inside Swipe & Play: the app's sign-in, so /api/ai gets the account's session.
installAccount();

// Inside Swipe & Play the game maker is for accounts: a guest sees a sign-in screen instead (gate.tsx).
const root = document.getElementById('app')!;
root.replaceChildren(); // the name and ring index.html shows while this file comes
render(<AccountGate><App /></AccountGate>, root);
// Preview recordings left by a draft that was never saved (part 5a) are let go.
void sweepPreviewsAtStart();
