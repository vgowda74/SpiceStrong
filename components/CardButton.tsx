import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, type TouchableOpacityProps } from 'react-native';
import { useAppTheme } from '@/src/theme/AppTheme';
import { cardPressedDepth } from '@/src/theme/cardDepth';

/** Preserve navigation and accessibility while making raised cards feel pressable. */
export function CardButton({ style, onPressIn, onPressOut, ...props }: TouchableOpacityProps) {
  const [pressed, setPressed] = useState(false);
  const { cardStyle } = useAppTheme();
  const feedback = cardPressedDepth(cardStyle);
  const baseTransform = StyleSheet.flatten(style)?.transform;
  const transform = Array.isArray(baseTransform) ? baseTransform : [];
  return <TouchableOpacity {...props}
    onPressIn={event => { setPressed(true); onPressIn?.(event); }}
    onPressOut={event => { setPressed(false); onPressOut?.(event); }}
    style={[style, pressed && !props.disabled && {
      ...feedback,
      transform: [...transform, ...(Array.isArray(feedback.transform) ? feedback.transform : [])],
    }]} />;
}
