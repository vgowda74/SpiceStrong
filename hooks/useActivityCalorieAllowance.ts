import { useCallback, useRef, useState } from 'react';
import { AppState, DeviceEventEmitter } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/src/auth/AuthProvider';
import { ACTIVITY_ALLOWANCE_CHANGED, getDailyActivityAllowance, type DailyActivityAllowance } from '@/services/activityCalorieAllowanceService';

/** Never carry an allowance across account or date changes while a read is pending. */
export function useActivityCalorieAllowance(day: string): DailyActivityAllowance | null {
  const owner = useAuth().session?.user.id;
  const [loaded, setLoaded] = useState<{ owner: string; value: DailyActivityAllowance } | null>(null);
  const generation = useRef(0);

  useFocusEffect(useCallback(() => {
    let alive = true;
    const refresh = async (clear = false) => {
      const request = ++generation.current;
      if (clear) setLoaded(null);
      if (!owner || AppState.currentState !== 'active') return;
      try {
        const value = await getDailyActivityAllowance(day, owner);
        if (alive && request === generation.current) setLoaded({ owner, value });
      } catch {
        if (alive && request === generation.current) setLoaded(null);
      }
    };
    void refresh(true);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void refresh(true); });
    const settingsListener = DeviceEventEmitter.addListener(ACTIVITY_ALLOWANCE_CHANGED, (changedOwner: string) => {
      if (changedOwner === owner) void refresh(true);
    });
    const timer = setInterval(() => { void refresh(); }, 60000);
    return () => { alive = false; generation.current += 1; clearInterval(timer); listener.remove(); settingsListener.remove(); };
  }, [owner, day]));

  return loaded && loaded.owner === owner && loaded.value.day === day ? loaded.value : null;
}
