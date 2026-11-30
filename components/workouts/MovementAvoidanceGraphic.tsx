import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

// Small movement pictograms supplement the written labels; they never replace them.
const poses: Record<string, { head: [number, number]; body: string; ground?: boolean }> = {
  avoid_impact: { head: [30, 12], body: 'M30 19 L30 34 M30 24 L18 17 M30 24 L42 17 M30 34 L20 44 M30 34 L40 44' },
  avoid_floor: { head: [43, 31], body: 'M37 32 L19 32 M33 32 L35 46 M20 32 L14 46', ground: true },
  avoid_knee_bend: { head: [33, 12], body: 'M31 19 L24 32 L39 35 L30 48 M27 24 L43 24 M24 32 L15 37 L12 48', ground: true },
  avoid_overhead: { head: [30, 20], body: 'M30 27 L30 40 M30 30 L18 18 L18 7 M30 30 L42 18 L42 7 M30 40 L22 52 M30 40 L38 52' },
  avoid_wrist_load: { head: [46, 24], body: 'M40 27 L19 30 M37 28 L40 47 M19 30 L10 47', ground: true },
  avoid_hip_hinge: { head: [44, 20], body: 'M38 24 L23 29 L22 40 L17 50 M23 29 L31 40 L32 50 M35 25 L35 42', ground: true },
  avoid_balance: { head: [30, 12], body: 'M30 19 L30 35 L30 51 M30 26 L13 26 M30 26 L47 26 M30 35 L43 39 L36 46', ground: true },
};

export function MovementAvoidanceGraphic({ id, color, background }: { id: string; color: string; background: string }) {
  const pose = poses[id];
  if (!pose) return null;
  return <View accessible={false} importantForAccessibility="no-hide-descendants"
    style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: background, flexShrink: 0 }}>
    <Svg width={64} height={64} viewBox="0 0 60 60">
      <Circle cx={pose.head[0]} cy={pose.head[1]} r={4.5} fill={color} />
      <Path d={pose.body} stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      {pose.ground && <Line x1={8} y1={53} x2={48} y2={53} stroke={color} strokeOpacity={0.3} strokeWidth={2} />}
      <Circle cx={51} cy={9} r={6} fill={background} stroke="#C84747" strokeWidth={1.7} />
      <Line x1={47} y1={13} x2={55} y2={5} stroke="#C84747" strokeWidth={1.7} />
    </Svg>
  </View>;
}
