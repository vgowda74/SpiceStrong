import type { ViewStyle } from 'react-native';
import type { ThemeId } from './AppTheme';

// Shared only by the dashboard and tracker while this visual treatment is trialled.
export const cardAccent = (theme: ThemeId) => theme === 'performance' ? '#1664D9' : '#8F3A1F';

export function cardDepth(theme: ThemeId): ViewStyle {
  const light = theme === 'performance';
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
