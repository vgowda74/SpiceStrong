import { Platform } from 'react-native';

/** Native sans-serif typography; respects the user's system text-size setting. */
export const Typography = {
  fontFamily: Platform.select({ ios: 'System', android: 'sans-serif', default: 'System' }),
  pageTitle: 24,
  sectionTitle: 20,
  cardTitle: 18,
  body: 16,
  label: 14,
  caption: 12,
} as const;
