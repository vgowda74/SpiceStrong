import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useId, useRef } from 'react';

/** Mount only while the focused, foreground scan is in progress. */
export default function ScanKeepAwake() {
  const instanceId = useId();
  const leaseSequence = useRef(0);

  useEffect(() => {
    // A separate lease for each effect prevents a late cleanup from releasing
    // a newer scan's lock, including React's development effect replay.
    const tag = `body-scan-${instanceId}-${++leaseSequence.current}`;
    let mounted = true;
    let acquired = false;
    const release = () => { void deactivateKeepAwake(tag).catch(() => {}); };

    void activateKeepAwakeAsync(tag).then(() => {
      acquired = true;
      if (!mounted) release();
    }).catch(() => {
      release();
      if (__DEV__) console.warn('Body scan could not prevent automatic screen sleep.');
    });

    return () => {
      mounted = false;
      if (acquired) release();
    };
  }, [instanceId]);

  return null;
}
