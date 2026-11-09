import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';

export type ThemeId = 'classic' | 'performance';
const STORAGE_KEY = 'spicestrong_theme';
export const APP_THEMES = [
  { id: 'classic' as const, name: 'SpiceStrong Classic', description: 'Warm copper, espresso surfaces, and cream text.', swatches: ['#0D0B09', '#8F3A1F', '#F8F1E8'] },
  { id: 'performance' as const, name: 'Performance Blue', description: 'Clean charcoal surfaces, crisp white text, and energetic blue accents.', swatches: ['#0C111B', '#387DFF', '#F4F7FC'] },
];
const blueColors: Record<string, string> = {
  '#0d0b09': '#0C111B', '#0f0f0f': '#0C111B', '#15120f': '#121B29',
  '#1d1814': '#182333', '#1a1a1a': '#182333', '#2a211b': '#223147', '#252525': '#223147',
  '#8f3a1f': '#387DFF', '#a94724': '#5591FF', '#e85d26': '#387DFF',
  '#f8f1e8': '#F4F7FC', '#d8c8b8': '#C2CEE0', '#9d8d7d': '#98A9C1',
  '#999999': '#98A9C1', '#333333': '#31435E', '#b98a47': '#79A7FF', '#6f8f55': '#5CBAA0',
  '#2a1005': '#121B29', '#faf7f2': '#EDF3FC',
};
function recolor(value: unknown): unknown {
  if (typeof value === 'string') {
    const mapped = blueColors[value.toLowerCase()];
    if (mapped) return mapped;
    return value.replace(/rgba\(248,\s*241,\s*232,/g, 'rgba(194,206,224,').replace(/rgba\(143,\s*58,\s*31,/g, 'rgba(56,125,255,').replace(/rgba\(232,\s*168,\s*124,/g, 'rgba(121,167,255,');
  }
  if (Array.isArray(value)) return value.map(recolor);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, recolor(entry)]));
  return value;
}
const ThemeContext = createContext({ theme: 'classic' as ThemeId, ready: false, setTheme: async (_theme: ThemeId) => {} });
export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, updateTheme] = useState<ThemeId>('classic');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then(saved => { if (saved === 'classic' || saved === 'performance') updateTheme(saved); }).catch(() => {}).finally(() => setReady(true));
  }, []);
  const setTheme = async (next: ThemeId) => {
    try { await AsyncStorage.setItem(STORAGE_KEY, next); updateTheme(next); }
    catch { Alert.alert('Could not save theme', 'Please try again.'); }
  };
  return <ThemeContext.Provider value={{ theme, ready, setTheme }}>{children}</ThemeContext.Provider>;
}
export const useAppTheme = () => useContext(ThemeContext);
export function useThemedStyles<T>(styles: T): T {
  const { theme } = useAppTheme();
  return useMemo(() => theme === 'classic' ? styles : recolor(styles) as T, [styles, theme]);
}

/** Resolve inline colors and gradient stops without changing semantic status colors. */
export function useAppThemeColor() {
  const { theme } = useAppTheme();
  return <const T,>(value: T): T => theme === 'classic' || (typeof value !== 'string' && !Array.isArray(value)) ? value : recolor(value) as T;
}
