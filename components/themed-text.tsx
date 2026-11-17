import { Typography } from '@/src/theme/typography';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { StyleSheet, Text, type TextProps } from 'react-native';

import { useThemeColor } from '@/hooks/use-theme-color';

export type ThemedTextProps = TextProps & {
  lightColor?: string;
  darkColor?: string;
  type?: 'default' | 'title' | 'defaultSemiBold' | 'subtitle' | 'link';
};

export function ThemedText({
  style,
  lightColor,
  darkColor,
  type = 'default',
  ...rest
}: ThemedTextProps) {
  const styles = useThemedStyles(baseStyles);
  const color = useThemeColor({ light: lightColor, dark: darkColor }, 'text');

  return (
    <Text
      style={[
        { color },
        type === 'default' ? styles.default : undefined,
        type === 'title' ? styles.title : undefined,
        type === 'defaultSemiBold' ? styles.defaultSemiBold : undefined,
        type === 'subtitle' ? styles.subtitle : undefined,
        type === 'link' ? styles.link : undefined,
        style,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  default: { fontFamily: Typography.fontFamily,
    fontSize: Typography.body,
    lineHeight: 24,
  },
  defaultSemiBold: { fontFamily: Typography.fontFamily,
    fontSize: Typography.body,
    lineHeight: 24,
    fontWeight: '600',
  },
  title: { fontFamily: Typography.fontFamily,
    fontSize: Typography.pageTitle,
    fontWeight: 'bold',
    lineHeight: 32,
  },
  subtitle: { fontFamily: Typography.fontFamily,
    fontSize: Typography.body,
    fontWeight: 'bold',
  },
  link: { fontFamily: Typography.fontFamily,
    lineHeight: 30,
    fontSize: Typography.body,
    color: '#0a7ea4',
  },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
