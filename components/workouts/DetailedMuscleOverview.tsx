import React from 'react';
import Svg, { G, Image as SvgImage, Path } from 'react-native-svg';
import { highlightedWorkoutMuscleRegions } from '@/src/workouts/workoutMuscleGeometry';

const BASES = {
  front: require('@/assets/images/muscle-groups-v2/body-front.png'),
  back: require('@/assets/images/muscle-groups-v2/body-back.png'),
};

/** Choose the side that actually exposes this muscle in the summary artwork. */
export function preferredMuscleOverviewView(muscle: string): 'front' | 'back' {
  return highlightedWorkoutMuscleRegions([muscle], 'back').length
    > highlightedWorkoutMuscleRegions([muscle], 'front').length ? 'back' : 'front';
}

/** Decorative overview; the surrounding summary retains its front/back labels. */
export function DetailedMuscleOverview({ selectedMuscles, view, accent = '#355CFF', size = 142 }: {
  selectedMuscles: readonly string[];
  view: 'front' | 'back';
  accent?: string;
  size?: number;
}) {
  const highlighted = highlightedWorkoutMuscleRegions(selectedMuscles, view);
  return <Svg width={size} height={size} viewBox="0 0 1254 1254" preserveAspectRatio="xMidYMid meet"
    accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
    <SvgImage href={BASES[view]} x={0} y={0} width={1254} height={1254} preserveAspectRatio="xMidYMid meet" />
    {highlighted.map(region => <G key={region.muscle} fill={accent} fillOpacity={0.6}
      stroke={accent} strokeOpacity={0.8} strokeWidth={2} strokeLinejoin="round">
      {region.paths.map((d, index) => <Path key={index} d={d} />)}
      {region.mirrored && <G transform="translate(1254 0) scale(-1 1)">
        {region.paths.map((d, index) => <Path key={index} d={d} />)}
      </G>}
    </G>)}
  </Svg>;
}
