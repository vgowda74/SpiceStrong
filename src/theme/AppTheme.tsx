import { LIGHT_SCREEN_BACKGROUND } from './screenBackground';
import { accountPreferences } from '@/services/accountData';
import { useAuth } from '@/src/auth/AuthProvider';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';

export type ThemeId = 'classic' | 'performance';
export type CardStyleId = 'glass' | 'rounded';
export const CARD_STYLES = [
  { id: 'glass' as const, name: 'Raised Glass' },
  { id: 'rounded' as const, name: 'Rounded' },
];
const CARD_STYLE_KEY = 'spicestrong_card_style';
export const DEFAULT_APP_THEME: ThemeId = 'performance';
const STORAGE_KEY = 'spicestrong_theme';
export const APP_THEMES = [
  { id: 'classic' as const, name: 'SpiceStrong Classic', description: 'Warm copper, espresso surfaces, and cream text.', swatches: ['#0D0B09', '#8F3A1F', '#F8F1E8'] },
  { id: 'performance' as const, name: 'Performance Blue', description: 'White backgrounds, soft gray cards, dark text, and fresh blue accents.', swatches: ['#FFFFFF', '#1664D9', '#172334'] },
];
const blueColors: Record<string, string> = {
  '#0d0b09': '#FFFFFF', '#0f0f0f': '#FFFFFF', '#15120f': '#F8FAFD',
  '#1d1814': '#F3F6FA', '#1a1a1a': '#F3F6FA', '#2a211b': '#E8EEF6', '#252525': '#E8EEF6',
  '#8f3a1f': '#1664D9', '#a94724': '#1255BC', '#e85d26': '#1664D9',
  '#f8f1e8': '#172334', '#d8c8b8': '#46566B', '#9d8d7d': '#65758A',
  '#999999': '#65758A', '#333333': '#D7E0EC', '#b98a47': '#1664D9', '#6f8f55': '#237B62',
  '#2a1005': '#FFFFFF', '#faf7f2': LIGHT_SCREEN_BACKGROUND,
};
function recolor(value: unknown, property?: string): unknown {
  if (typeof value === 'string') {
    if ((!property || property === 'color') && ['#fff', '#ffffff'].includes(value.toLowerCase())) return '#172334';
    if (property === 'backgroundColor' && ['#000', '#000000', '#111', '#111111', '#121212'].includes(value.toLowerCase())) return '#FFFFFF';
    if (property === 'shadowColor' || property === 'textShadowColor') return value;
    const mapped = blueColors[value.toLowerCase()];
    if (mapped) return mapped;
    return value.replace(/rgba\(255,\s*255,\s*255,/g, 'rgba(23,35,52,').replace(/rgba\(248,\s*241,\s*232,/g, 'rgba(23,35,52,').replace(/rgba\(13,\s*11,\s*9,/g, 'rgba(255,255,255,').replace(/rgba\(143,\s*58,\s*31,/g, 'rgba(22,100,217,').replace(/rgba\(232,\s*168,\s*124,/g, 'rgba(22,100,217,');
  }
  if (Array.isArray(value)) return value.map(entry => recolor(entry, property));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, recolor(entry, key)]));
  return value;
}
const ThemeContext = createContext<{ theme: ThemeId; cardStyle: CardStyleId; ready: boolean; setTheme: (theme: ThemeId) => Promise<void>; setCardStyle: (style: CardStyleId) => Promise<void> }>({
  theme: DEFAULT_APP_THEME, cardStyle: 'glass', ready: false, setTheme: async (_theme: ThemeId) => {}, setCardStyle: async () => {},
});
export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, updateTheme] = useState<ThemeId>(DEFAULT_APP_THEME);
  const [cardStyle, updateCardStyle] = useState<CardStyleId>('glass');
  const [ready, setReady] = useState(false);
  const { session, ready: accountReady } = useAuth();
  const owner = session?.user.id;
  useEffect(() => {
    let active = true;
    setReady(false);
    if (!accountReady) return;
    updateTheme(DEFAULT_APP_THEME);
    updateCardStyle('glass');
    if (!owner) { setReady(true); return; }
    Promise.all([accountPreferences.getItem(STORAGE_KEY), accountPreferences.getItem(CARD_STYLE_KEY)]).then(([saved, savedStyle]) => {
      if (!active) return;
      if (saved === 'classic' || saved === 'performance') updateTheme(saved);
      if (savedStyle === 'glass' || savedStyle === 'rounded') updateCardStyle(savedStyle);
    }).catch(() => {}).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [owner, accountReady]);
  const setTheme = async (next: ThemeId) => {
    try { await accountPreferences.setItem(STORAGE_KEY, next); updateTheme(next); }
    catch { Alert.alert('Could not save theme', 'Please try again.'); }
  };
  const setCardStyle = async (next: CardStyleId) => {
    try { await accountPreferences.setItem(CARD_STYLE_KEY, next); updateCardStyle(next); }
    catch { Alert.alert('Could not save card style', 'Please try again.'); }
  };
  return <ThemeContext.Provider value={{ theme, cardStyle, ready, setTheme, setCardStyle }}>{children}</ThemeContext.Provider>;
}
export const useAppTheme = () => useContext(ThemeContext);
export function useThemedStyles<T>(styles: T, photoLabels: readonly string[] = []): T {
  const { theme } = useAppTheme();
  const photoLabelKey = photoLabels.join(',');
  return useMemo(() => {
    if (theme === 'classic') return styles;
    const mapped = recolor(styles) as Record<string, Record<string, unknown>>;
    const original = styles as Record<string, Record<string, unknown>>;
    const preserve = new Set(photoLabelKey.split(','));
    for (const name of ['screen', 'safeArea', 'page', 'bg']) {
      const style = mapped[name];
      if (style?.flex === 1 && style.backgroundColor && style.backgroundColor !== 'transparent') mapped[name] = { ...style, backgroundColor: LIGHT_SCREEN_BACKGROUND };
    }
    for (const [name, style] of Object.entries(original)) {
      if (preserve.has(name) && style) {
        mapped[name] = { ...style, ...(style.color ? { color: '#FFFFFF' } : {}) };
        continue;
      }
      // Keep photo overlays and labels on filled action buttons readable.
      if (style?.color && (/(?:save|confirm|primary|upgrade|submit|start|order|add|continue|done|generate|purchase|retry|send|finish|scan)\w*(?:text|label)$/i.test(name))) {
        mapped[name] = { ...mapped[name], color: '#FFFFFF' };
      }
    }
    return mapped as T;
  }, [styles, theme, photoLabelKey]);
}

/** Resolve inline colors and gradient stops without changing semantic status colors. */
export function useAppThemeColor() {
  const { theme } = useAppTheme();
  return <const T,>(value: T): T => theme === 'classic' || (typeof value !== 'string' && !Array.isArray(value)) ? value : recolor(value) as T;
}
