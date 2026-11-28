import React, { useState } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType } from 'react-native';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';

export type OnboardingScreenshot = { source: ImageSourcePropType; description: string; label?: string };

/** Show the supplied screenshots in full, without cropping their app content. */
export function OnboardingScreenshotGallery({ screenshots, maxImageHeight }: {
  screenshots: readonly OnboardingScreenshot[];
  maxImageHeight: number;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const { theme } = useAppTheme();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const gap = 12;
  const availableWidth = Math.max(0, (measuredWidth || Math.min(640, windowWidth - 40)) - 24);
  const columnWidth = Math.max(0, (availableWidth - gap * (screenshots.length - 1)) / screenshots.length);
  const light = theme === 'performance';
  return <View onLayout={event => {
    const next = event.nativeEvent.layout.width;
    if (next > 0 && Math.abs(next - measuredWidth) > 0.5) setMeasuredWidth(next);
  }} style={s.gallery}>
    <View style={[s.row, { gap }]}>
      {screenshots.map(screenshot => {
        const asset = Image.resolveAssetSource(screenshot.source);
        const ratio = asset?.width && asset?.height ? asset.width / asset.height : 0.46;
        const width = Math.min(columnWidth, maxImageHeight * ratio, screenshots.length > 1 ? 250 : 340);
        return <View key={screenshot.description} accessible accessibilityRole="image"
          accessibilityLabel={screenshot.description} style={[s.column, { width }]}>
          <View style={[s.phone, { width, height: width / ratio, borderColor: light ? '#CAD4E3' : '#58402C' }]}>
            <Image source={screenshot.source} resizeMode="contain" accessible={false} style={s.screenshot} />
          </View>
          {!!screenshot.label && <Text style={[s.label, { color: light ? '#46566B' : '#E6DACC' }]}>{screenshot.label}</Text>}
        </View>;
      })}
    </View>
  </View>;
}

const s = StyleSheet.create({
  gallery: { width: '100%', paddingHorizontal: 12, paddingBottom: 20 },
  row: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center' },
  column: { alignItems: 'center', gap: 8 },
  phone: { overflow: 'hidden', borderWidth: 2, borderRadius: 16, backgroundColor: '#FFFFFF' },
  screenshot: { flex: 1, width: '100%' },
  label: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 18, fontWeight: '700', textAlign: 'center' },
});
