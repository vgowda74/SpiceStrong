import React, { useState } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType } from 'react-native';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';

export type OnboardingScreenshot = {
  source: ImageSourcePropType;
  description: string;
  label?: string;
  /** Fraction of the original image height hidden above the preview. */
  cropTop?: number;
};

const FRAME_BORDER_WIDTH = 2;

/** Preserve screenshot proportions, with optional clipping of a repeated header. */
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
        const sourceRatio = asset?.width && asset?.height ? asset.width / asset.height : 0.46;
        const cropTop = Math.min(0.9, Math.max(0, screenshot.cropTop ?? 0));
        const ratio = sourceRatio / (1 - cropTop);
        const width = Math.min(columnWidth, maxImageHeight * ratio, screenshots.length > 1 ? 250 : 340);
        const imageWidth = Math.max(0, width - FRAME_BORDER_WIDTH * 2);
        const imageHeight = imageWidth / sourceRatio;
        const frameHeight = cropTop > 0 ? imageHeight * (1 - cropTop) + FRAME_BORDER_WIDTH * 2 : width / ratio;
        return <View key={screenshot.description} accessible accessibilityRole="image"
          accessibilityLabel={screenshot.description} style={[s.column, { width }]}>
          <View style={[s.phone, { width, height: frameHeight, borderColor: light ? '#CAD4E3' : '#58402C' }]}>
            {cropTop > 0 ? <View style={s.cropViewport}>
              <Image source={screenshot.source} resizeMode="contain" accessible={false}
                style={{ position: 'absolute', left: 0, top: -imageHeight * cropTop, width: imageWidth, height: imageHeight }} />
            </View> : <Image source={screenshot.source} resizeMode="contain" accessible={false} style={s.screenshot} />}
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
  phone: { overflow: 'hidden', borderWidth: FRAME_BORDER_WIDTH, borderRadius: 16, backgroundColor: '#FFFFFF' },
  cropViewport: { flex: 1, overflow: 'hidden' },
  screenshot: { flex: 1, width: '100%' },
  label: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 18, fontWeight: '700', textAlign: 'center' },
});
