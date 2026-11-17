import { Typography } from '@/src/theme/typography';
import { BrandLockup } from '@/components/BrandName';
import { useThemedStyles, useAppThemeColor } from '@/src/theme/AppTheme';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Premium } from '../../src/theme/premium';

export default function SplashScreen() {
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles);
  const router = useRouter();

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={themeColor(['rgba(13,11,9,0.25)', 'rgba(13,11,9,0.70)', Premium.color.ink])}
        style={StyleSheet.absoluteFill}
      />
      <TouchableOpacity
        style={styles.content}
        onPress={() => router.dismissTo('/screens/HomeHubScreen')}
        activeOpacity={0.9}
      >
        <View style={styles.mark}>
          <Text style={styles.markText}>SS</Text>
        </View>

        <View style={styles.copy}>
          <Text style={styles.eyebrow}>Guided High-Protein Cooking</Text>
          <BrandLockup fontSize={36} />
          <Text style={styles.subtitle}>Build powerful meals with bold flavor, clean macros, and chef-guided steps.</Text>
        </View>

        <LinearGradient colors={themeColor([Premium.color.spiceSoft, Premium.color.spice])} style={styles.cta}>
          <Text style={styles.ctaText}>Get Started</Text>
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Premium.color.ink,
  },
  content: {
    flex: 1,
    paddingHorizontal: 28,
    paddingTop: 92,
    paddingBottom: 44,
    justifyContent: 'space-between',
  },
  mark: {
    width: 54,
    height: 54,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Premium.color.lineStrong,
    backgroundColor: 'rgba(248,241,232,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markText: { fontFamily: Typography.fontFamily,
    color: Premium.color.cream,
    fontSize: Typography.body,
    fontWeight: '700',
    letterSpacing: 1,
  },
  copy: {
    marginTop: 'auto',
    marginBottom: 34,
  },
  eyebrow: { fontFamily: Typography.fontFamily,
    color: Premium.color.brass,
    fontSize: Typography.caption,
    fontWeight: '700',
    letterSpacing: 2.4,
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  title: {
    fontSize: Typography.pageTitle,
    lineHeight: 34,
    fontWeight: '700',
    color: Premium.color.cream,
    fontFamily: Typography.fontFamily,
  },
  subtitle: { fontFamily: Typography.fontFamily,
    fontSize: Typography.body,
    lineHeight: 23,
    color: Premium.color.creamMuted,
    marginTop: 16,
    maxWidth: 330,
  },
  cta: {
    height: 58,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Premium.color.spice,
    shadowOpacity: 0.25,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  ctaText: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
