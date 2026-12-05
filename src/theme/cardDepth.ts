import type { ViewStyle } from 'react-native';
import type { ThemeId, CardStyleId } from './AppTheme';

// Shared card appearance across dashboard, nutrition, workouts, recipes, and settings.
export const cardAccent = (theme: ThemeId) => theme === 'performance' ? '#1664D9' : '#8F3A1F';

/** Shared pressed state; transforms do not change the surrounding layout. */
export function cardPressedDepth(style: CardStyleId = 'glass'): ViewStyle {
  return {
    transform: [{ translateY: style === 'rounded' ? 1.5 : 3 }, { scale: 0.985 }],
    shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1,
    shadowRadius: 2, elevation: 1,
  };
}

export function cardDepth(theme: ThemeId, style: CardStyleId = 'glass'): ViewStyle {
  const light = theme === 'performance';
  if (style === 'rounded') return {
    borderRadius: 22, borderWidth: 1, borderTopWidth: 1, borderLeftWidth: 1,
    borderBottomWidth: 1, borderRightWidth: 1,
    borderColor: light ? '#D4DFEC' : '#514238',
    borderTopColor: light ? '#D4DFEC' : '#514238', borderLeftColor: light ? '#D4DFEC' : '#514238',
    borderRightColor: light ? '#D4DFEC' : '#514238', borderBottomColor: light ? '#D4DFEC' : '#514238',
    shadowColor: light ? '#25374E' : '#000000', shadowOffset: { width: 0, height: 3 },
    shadowOpacity: light ? 0.1 : 0.24, shadowRadius: 8, elevation: 3, overflow: 'visible',
  };
  return {
    borderWidth: 1, borderBottomWidth: 6, borderRightWidth: 3, borderRadius: 6,
    borderColor: light ? '#BCD1F0' : '#A15B3A',
    borderTopColor: light ? '#EAF2FF' : '#C38661',
    borderLeftColor: light ? '#D7E6FA' : '#A96B46',
    borderRightColor: light ? '#1255BC' : '#662A17',
    borderBottomColor: cardAccent(theme),
    shadowColor: light ? '#25374E' : '#000000',
    shadowOffset: { width: 1, height: 6 }, shadowOpacity: light ? 0.25 : 0.55,
    shadowRadius: 4, elevation: 9,
    overflow: 'visible',
  };
}
