import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, type TouchableOpacityProps } from 'react-native';

/** Preserve navigation and accessibility while making raised cards feel pressable. */
export function CardButton({ style, onPressIn, onPressOut, ...props }: TouchableOpacityProps) {
  const [pressed, setPressed] = useState(false);
  const baseTransform = StyleSheet.flatten(style)?.transform;
  const transform = Array.isArray(baseTransform) ? baseTransform : [];
  return <TouchableOpacity {...props}
    onPressIn={event => { setPressed(true); onPressIn?.(event); }}
    onPressOut={event => { setPressed(false); onPressOut?.(event); }}
    style={[style, pressed && !props.disabled && {
      transform: [...transform, { translateY: 3 }, { scale: 0.985 }],
      shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2, elevation: 1,
    }]} />;
}
