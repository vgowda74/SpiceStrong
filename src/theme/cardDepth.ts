import type { ViewStyle } from 'react-native';
import type { ThemeId } from './AppTheme';

// Shared only by the dashboard and tracker while this visual treatment is trialled.
export const cardAccent = (theme: ThemeId) => theme === 'performance' ? '#1664D9' : '#8F3A1F';

export function cardDepth(theme: ThemeId): ViewStyle {
  return {
    borderWidth: 1, borderBottomWidth: 3, borderRadius: 6,
    borderColor: theme === 'performance' ? '#D7E0EC' : '#49382D',
    borderBottomColor: cardAccent(theme),
    shadowColor: theme === 'performance' ? '#25374E' : '#000000',
    shadowOffset: { width: 0, height: 4 }, shadowOpacity: theme === 'performance' ? 0.16 : 0.28,
    shadowRadius: 6, elevation: 5,
  };
}
