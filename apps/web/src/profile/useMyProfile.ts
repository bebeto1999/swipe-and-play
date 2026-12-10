import { useEffect, useState } from 'react';
import { onProfileChanged, type MyProfile, type ProfileSource } from './profileData';

/**
 * The signed-in player's own page (`ProfileSource.mine`), read for the account `key` (its id: a sign-out or another account
 * starts over) and again after every save (`profileChanged`). Null while it loads, without a source, or when the server
 * has none (an older server): the profile is then the device's, as before.
 */
export function useMyProfile(source: ProfileSource | null, key: string | null): MyProfile | null {
  const [state, setState] = useState<{ key: string; value: MyProfile | null } | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => onProfileChanged(() => setTick((n) => n + 1)), []);
  useEffect(() => {
    if (!source || !key) return;
    let live = true;
    source
      .mine()
      .then((value) => {
        if (live) setState({ key, value });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [source, key, tick]);
  return state && key && state.key === key ? state.value : null;
}
