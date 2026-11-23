import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useId, useRef } from 'react';

/** The caller mounts this only for a focused, foreground session in progress. */
export default function SessionKeepAwake({ scope = 'session' }: { scope?: string }) {
  const instanceId = useId();
  const leaseSequence = useRef(0);

  useEffect(() => {
    // Separate leases make late activation/cleanup safe across rapid navigation
    // and React's development effect replay.
    const tag = `${scope}-${instanceId}-${++leaseSequence.current}`;
    let mounted = true;
    let acquired = false;
    const release = () => { void deactivateKeepAwake(tag).catch(() => {}); };
    void activateKeepAwakeAsync(tag).then(() => {
      acquired = true;
      if (!mounted) release();
    }).catch(() => {
      release();
      if (__DEV__) console.warn('The active session could not prevent automatic screen sleep.');
    });
    return () => {
      mounted = false;
      if (acquired) release();
    };
  }, [instanceId, scope]);

  return null;
}
