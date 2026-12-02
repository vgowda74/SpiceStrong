import { Typography } from '@/src/theme/typography';
import { useThemedStyles, useAppThemeColor } from '@/src/theme/AppTheme';
/**
 * MacroProgressBar.tsx - Premium Macro Progress Component
 * Horizontal progress bar with threshold fill.
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

interface MacroProgressBarProps {
  label: string;
  target: number;
  consumed: number;
  unit: string;
  color: string;
  colorMid?: string;
  colorFull?: string;
  height?: number;
  showPercentage?: boolean;
  showRemaining?: boolean;
}

const MacroProgressBar: React.FC<MacroProgressBarProps> = ({
  label,
  target,
  consumed,
  unit,
  color,
  colorMid = '#F59E0B',
  colorFull = '#EF4444',
  height = 8,
  showPercentage = true,
  showRemaining = true,
}) => {
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles);
  const safeTarget = Math.max(target, 1);
  const percentage = Math.min((consumed / safeTarget) * 100, 100);
  const isOver = consumed > target;
  const remaining = Math.max(target - consumed, 0);
  const displayPercent = Math.round((consumed / safeTarget) * 100);
  const fillColor = percentage >= 75 ? colorFull : percentage >= 50 ? colorMid : color;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.label}>{label}</Text>
        <View style={styles.statRow}>
          <Text style={styles.stat}>
            {consumed} {isOver && '/'} {isOver ? target : ''} {unit}
          </Text>
          {showPercentage && (
            <Text style={[styles.percent, { color: themeColor(isOver ? colorFull : color) }]}>
              {displayPercent}%
            </Text>
          )}
        </View>
      </View>

      <View style={[styles.barContainer, { height }]}>
        <View style={[styles.barTrack, { height }]} />
        <View
          style={[
            styles.barFill,
            {
              height,
              width: `${percentage}%`,
              backgroundColor: themeColor(fillColor),
            },
          ]}
        />
      </View>

      {showRemaining && (
        <View style={styles.footer}>
          <Text style={styles.consumed}>
            {consumed} {unit} logged
          </Text>
          {!isOver ? (
            <Text style={styles.remaining}>
              {remaining} {unit} left
            </Text>
          ) : (
            <Text style={styles.over}>
              {consumed - target} {unit} over
            </Text>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  label: { fontFamily: Typography.fontFamily,
    fontSize: Typography.label,
    fontWeight: '600',
    color: '#F8F1E8',
  },
  statRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  stat: { fontFamily: Typography.fontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(248, 241, 232, 0.75)',
  },
  percent: { fontFamily: Typography.fontFamily,
    fontSize: 13,
    fontWeight: '700',
    minWidth: 40,
    textAlign: 'right',
  },
  barContainer: {
    width: '100%',
    backgroundColor: 'transparent',
    overflow: 'hidden',
    borderRadius: 6,
    marginBottom: 6,
    position: 'relative',
  },
  barTrack: {
    position: 'absolute',
    width: '100%',
    backgroundColor: 'rgba(248, 241, 232, 0.08)',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(248, 241, 232, 0.12)',
  },
  barFill: {
    borderRadius: 6,
    width: '0%',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  consumed: { fontFamily: Typography.fontFamily,
    fontSize: Typography.caption,
    fontWeight: '600',
    color: 'rgba(248, 241, 232, 0.55)',
  },
  remaining: { fontFamily: Typography.fontFamily,
    fontSize: Typography.caption,
    fontWeight: '600',
    color: '#10B981',
  },
  over: { fontFamily: Typography.fontFamily,
    fontSize: Typography.caption,
    fontWeight: '600',
    color: '#EF4444',
  },
});

export default MacroProgressBar;

// Share the original palette with themed component styles.
const baseStyles = styles;
