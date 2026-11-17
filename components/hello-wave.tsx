import { Typography } from '@/src/theme/typography';
import { Text } from 'react-native';

export function HelloWave() {
  return (
    <Text
      style={{ fontFamily: Typography.fontFamily,
        fontSize: 28,
        lineHeight: 32,
        marginTop: -6,
      }}>
      {'\uD83D\uDC4B'}
    </Text>
  );
}
