import React from 'react';
import { Image } from 'expo-image';
import Svg, { Ellipse, G, Path } from 'react-native-svg';
import { regionalMuscleArtwork } from '@/src/workouts/muscleArtwork';

export type MuscleFocusIconProps = {
  muscle: string;
  selected: boolean;
  accent: string;
  size?: number;
  view?: 'front' | 'back';
  selectedMuscles?: readonly string[];
  bodyFill?: string;
  bodyLine?: string;
  muscleFill?: string;
  focused?: boolean;
};

type MuscleRegion = { muscle: string; paths: string[] };

const BACK_VIEW = new Set(['triceps', 'back', 'lower_back', 'glutes', 'hamstrings', 'calves', 'trapezius']);
const MUSCLE_ALIASES: Readonly<Record<string, string>> = {
  traps: 'trapezius', upper_traps: 'trapezius',
  adductor: 'adductors', inner_thigh: 'adductors', inner_thighs: 'adductors',
  tibialis_anterior: 'tibialis', shin: 'tibialis', shins: 'tibialis',
  quadriceps: 'quads', quadricep: 'quads', quad: 'quads',
  shoulder: 'shoulders', deltoids: 'shoulders', bicep: 'biceps', tricep: 'triceps',
  forearm: 'forearms', hamstring: 'hamstrings', calf: 'calves', glute: 'glutes',
  core: 'abs', abdominals: 'abs', abdomen: 'abs', abdominal: 'abs',
  fullbody: 'full_body', whole_body: 'full_body',
};
const muscleKey = (value: string) => {
  const key = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return MUSCLE_ALIASES[key] ?? key;
};
const BODY_FILL = '#E3E6EA';
const BODY_LINE = '#9EA6B1';
const MUSCLE_FILL = '#B5BDC7';

// Tight views show the highlighted area at thumbnail size. Arms use one side;
// torso and leg views keep nearby landmarks for orientation.
const FOCUSED_VIEW_BOXES: Readonly<Record<string, string>> = {
  shoulders: '30 27 23 27', biceps: '26 42 23 29', triceps: '26 42 23 29',
  forearms: '17 60 26 39', chest: '40 29 40 29', back: '40 25 40 48',
  abs: '44 48 32 35', lower_back: '42 61 36 30', glutes: '40 78 40 28',
  quads: '40 82 40 44', hamstrings: '40 94 40 34', calves: '40 116 40 42',
  trapezius: '40 23 40 27', adductors: '43 82 34 37', tibialis: '40 116 40 42',
  neck: '45 13 30 27',
};

// Original schematic, viewed straight on: relaxed arms, distinct upper/lower
// limbs, and a narrow gap between the legs. These are selection cues, not a
// diagnostic anatomy chart. Each path is authored for this icon family.
const BODY = [
  'M54 24 L54 28',
  'C48 29 41 30 37 35 C34 40 32 47 30 55',
  'L24 73 L21 88 C20 94 27 96 29 90',
  'L33 76 L39 62 L42 52 L44 69 L45 82',
  'C42 91 42 101 43 111 L46 132 L44 149',
  'Q44 153 49 153 L53 153 Q57 152 56 148',
  'L55 132 L59 112 L60 101 L61 112 L65 132',
  'L64 148 Q63 152 67 153 L71 153 Q76 153 76 149',
  'L74 132 L77 111 C78 101 78 91 75 82',
  'L76 69 L78 52 L81 62 L87 76 L91 90',
  'C93 96 100 94 99 88 L96 73 L90 55',
  'C88 47 86 40 83 35 C79 30 72 29 66 28',
  'L66 24 Z',
].join(' ');

const SHOULDERS: MuscleRegion = {
  muscle: 'shoulders',
  paths: [
    'M45 32 C39 33 36 38 35 44 L41 48 C44 44 46 39 47 34 Z',
    'M75 32 C81 33 84 38 85 44 L79 48 C76 44 74 39 73 34 Z',
  ],
};

const FOREARMS: MuscleRegion = {
  muscle: 'forearms',
  paths: [
    'M32 65 L37 67 L31 81 L27 89 L24 88 L27 75 Z',
    'M88 65 L83 67 L89 81 L93 89 L96 88 L93 75 Z',
  ],
};

const NECK: MuscleRegion = {
  muscle: 'neck',
  paths: ['M55 24 L65 24 L65 28 L60 32 L55 28 Z'],
};

const FRONT_REGIONS: MuscleRegion[] = [
  NECK,
  SHOULDERS,
  {
    muscle: 'chest',
    paths: [
      'M47 35 L58 37 L59 47 C55 51 49 50 45 46 Z',
      'M73 35 L62 37 L61 47 C65 51 71 50 75 46 Z',
    ],
  },
  {
    muscle: 'biceps',
    paths: [
      'M35 47 L41 50 C41 56 39 61 36 65 L32 62 C32 57 33 51 35 47 Z',
      'M85 47 L79 50 C79 56 81 61 84 65 L88 62 C88 57 87 51 85 47 Z',
    ],
  },
  FOREARMS,
  {
    muscle: 'abs',
    paths: [
      'M51 53 Q55 51 59 52 L59 59 L51 59 Z',
      'M61 52 Q65 51 69 53 L69 59 L61 59 Z',
      'M51 61 L59 61 L59 68 L52 68 Z',
      'M61 61 L69 61 L68 68 L61 68 Z',
      'M53 70 L59 70 L59 78 L55 77 Z',
      'M61 70 L67 70 L65 77 L61 78 Z',
    ],
  },
  {
    muscle: 'quads',
    paths: [
      'M47 88 Q52 85 57 89 L57 101 L54 116 Q51 120 48 115 L46 103 Z',
      'M73 88 Q68 85 63 89 L63 101 L66 116 Q69 120 72 115 L74 103 Z',
    ],
  },
  {
    muscle: 'adductors',
    paths: [
      'M57 87 L59 91 L58 103 L55 114 L53 110 L55 98 Z',
      'M63 87 L61 91 L62 103 L65 114 L67 110 L65 98 Z',
    ],
  },
  {
    muscle: 'tibialis',
    paths: [
      'M48 124 L53 124 L52 137 L51 145 L48 144 L47 134 Z',
      'M72 124 L67 124 L68 137 L69 145 L72 144 L73 134 Z',
    ],
  },
];

const BACK_REGIONS: MuscleRegion[] = [
  NECK,
  SHOULDERS,
  {
    muscle: 'back',
    paths: [
      'M50 32 L59 35 L59 46 L47 42 Z',
      'M70 32 L61 35 L61 46 L73 42 Z',
      'M45 45 L58 49 L58 63 L50 69 L47 60 Z',
      'M75 45 L62 49 L62 63 L70 69 L73 60 Z',
    ],
  },
  {
    muscle: 'trapezius',
    paths: [
      'M54 28 L59 32 L59 43 L51 37 L46 32 Z',
      'M66 28 L61 32 L61 43 L69 37 L74 32 Z',
    ],
  },
  {
    muscle: 'triceps',
    paths: [
      'M35 47 L41 50 L40 58 L36 65 L32 62 Z',
      'M85 47 L79 50 L80 58 L84 65 L88 62 Z',
    ],
  },
  FOREARMS,
  {
    muscle: 'lower_back',
    paths: [
      'M50 71 L58 66 L59 81 L48 83 Z',
      'M70 71 L62 66 L61 81 L72 83 Z',
    ],
  },
  {
    muscle: 'glutes',
    paths: [
      'M47 85 Q53 82 59 85 L59 96 Q51 100 45 95 Z',
      'M73 85 Q67 82 61 85 L61 96 Q69 100 75 95 Z',
    ],
  },
  {
    muscle: 'hamstrings',
    paths: [
      'M46 99 Q51 102 57 99 L56 110 L53 119 L48 119 Z',
      'M74 99 Q69 102 63 99 L64 110 L67 119 L72 119 Z',
    ],
  },
  {
    muscle: 'calves',
    paths: [
      'M48 123 Q51 120 54 124 L53 133 L51 142 L48 139 L47 131 Z',
      'M72 123 Q69 120 66 124 L67 133 L69 142 L72 139 L73 131 Z',
    ],
  },
];

/** Decorative anatomy cue; the parent tile supplies the accessible label. */
export function MuscleFocusIcon({ muscle, selected, accent, size = 86, view, selectedMuscles, bodyFill = BODY_FILL, bodyLine = BODY_LINE, muscleFill = MUSCLE_FILL, focused = true }: MuscleFocusIconProps) {
  const primaryMuscle = muscleKey(muscle);
  const highlightedMuscles = selectedMuscles?.map(muscleKey);
  const backView = view ? view === 'back' : BACK_VIEW.has(primaryMuscle);
  const regions = backView ? BACK_REGIONS : FRONT_REGIONS;
  const focusedViewBox = focused && selectedMuscles === undefined && primaryMuscle !== 'full_body'
    ? FOCUSED_VIEW_BOXES[primaryMuscle] : undefined;

  // Individual targets use detailed regional artwork. The SVG remains the
  // overview for multiple muscles and explicit alternate front/back views.
  const artwork = focused && selected && selectedMuscles === undefined && backView === BACK_VIEW.has(primaryMuscle)
    ? regionalMuscleArtwork(primaryMuscle) : undefined;
  if (artwork) return <Image source={artwork} contentFit="contain" transition={0}
    style={{ width: size, height: size }} accessible={false}
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" />;

  return (
    <Svg
      width={size}
      height={size}
      viewBox={focusedViewBox ?? '0 0 120 160'}
      preserveAspectRatio="xMidYMid meet"
      style={{ overflow: 'hidden' }}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      <G stroke={bodyLine} strokeWidth={1.1} strokeLinejoin="round" strokeLinecap="round">
        <Path d={BODY} fill={bodyFill} />
        {(!focusedViewBox || primaryMuscle === 'neck') && <Ellipse cx={60} cy={13} rx={8} ry={10} fill={bodyFill} />}
      </G>

      {regions.map(region => {
        const highlighted = highlightedMuscles
          ? highlightedMuscles.includes('full_body') || highlightedMuscles.includes(region.muscle)
          : selected && region.muscle === primaryMuscle;
        return (
          <G
            key={region.muscle}
            fill={highlighted ? accent : muscleFill}
            fillOpacity={highlighted ? 1 : 0.75}
            stroke={highlighted ? accent : bodyLine}
            strokeWidth={0.55}
            strokeLinejoin="round"
          >
            {region.paths.map((d, index) => <Path key={index} d={d} />)}
          </G>
        );
      })}

      <G fill="none" stroke={bodyLine} strokeWidth={0.8} strokeLinecap="round" opacity={0.85}>
        {backView ? (
          <Path d="M60 35 L60 80 M60 86 L60 96 M48 121 L54 121 M66 121 L72 121" />
        ) : (
          <Path d="M60 36 L60 49 M48 79 Q60 85 72 79 M48 121 Q51 124 54 121 M66 121 Q69 124 72 121 M48 126 L50 140 M72 126 L70 140" />
        )}
      </G>
    </Svg>
  );
}
