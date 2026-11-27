import React from 'react';
import Svg, { G, Image as SvgImage, Path } from 'react-native-svg';

type Region = { muscle: string; paths: readonly string[]; mirrored?: boolean };

const BASES = {
  front: require('@/assets/images/muscle-groups-v2/body-front.png'),
  back: require('@/assets/images/muscle-groups-v2/body-back.png'),
};

const ALIASES: Readonly<Record<string, string>> = {
  shoulder: 'shoulders', deltoid: 'shoulders', deltoids: 'shoulders',
  bicep: 'biceps', tricep: 'triceps', forearm: 'forearms',
  core: 'abs', abdominal: 'abs', abdominals: 'abs', abdomen: 'abs', obliques: 'abs',
  lowerback: 'lower_back', glute: 'glutes', quadriceps: 'quads', quadricep: 'quads', quad: 'quads',
  hamstring: 'hamstrings', calf: 'calves', traps: 'trapezius', upper_traps: 'trapezius', upper_trapezius: 'trapezius',
  adductor: 'adductors', inner_thigh: 'adductors', inner_thighs: 'adductors',
  shin: 'tibialis', shins: 'tibialis', tibialis_anterior: 'tibialis',
  fullbody: 'full_body', whole_body: 'full_body',
};

function muscleKey(value: string): string {
  const key = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return Object.prototype.hasOwnProperty.call(ALIASES, key) ? ALIASES[key] : key;
}

// Coordinates follow the two 1254-square anatomy bases, not the schematic used
// by the older icon. Paired regions are mirrored around the figure's midline.
const SHOULDERS: Region = { muscle: 'shoulders', mirrored: true, paths: [
  'M504 220 C476 225 451 247 445 277 Q441 302 450 319 L476 300 Q511 272 545 228 Z',
] };
const FOREARMS: Region = { muscle: 'forearms', mirrored: true, paths: [
  'M430 434 Q447 445 465 433 Q455 473 438 504 L405 568 L375 574 L392 497 Q403 458 430 434 Z',
] };

const FRONT_REGIONS: readonly Region[] = [
  SHOULDERS,
  { muscle: 'neck', mirrored: true, paths: [
    'M586 160 Q601 197 620 232 L610 236 Q590 211 581 183 Z',
  ] },
  { muscle: 'chest', mirrored: true, paths: [
    'M547 234 Q581 233 615 246 L623 264 L621 316 Q612 343 581 343 Q533 340 504 303 Q521 264 547 234 Z',
  ] },
  { muscle: 'biceps', mirrored: true, paths: [
    'M476 312 Q498 317 500 342 Q496 384 469 420 L452 432 Q439 411 441 380 Q449 340 476 312 Z',
  ] },
  FOREARMS,
  { muscle: 'abs', mirrored: true, paths: [
    'M576 347 Q598 343 622 346 L622 447 L612 510 Q582 484 577 452 L571 401 Z',
    'M524 348 Q548 356 566 374 L568 439 L594 514 L548 477 Q527 436 524 401 Z',
  ] },
  { muscle: 'quads', mirrored: true, paths: [
    'M526 550 Q555 564 580 610 Q600 658 599 718 Q597 778 571 804 L546 790 L529 804 Q503 775 494 724 Q488 668 500 614 Z',
  ] },
  { muscle: 'adductors', mirrored: true, paths: [
    'M586 552 Q604 583 621 607 L614 652 L599 703 L590 669 L596 616 Z',
  ] },
  { muscle: 'tibialis', mirrored: true, paths: [
    'M539 847 L550 871 L544 960 L535 1087 L520 1091 L522 1013 L528 941 L527 882 Z',
  ] },
];

const BACK_REGIONS: readonly Region[] = [
  SHOULDERS,
  { muscle: 'neck', mirrored: true, paths: [
    'M592 120 Q607 129 621 124 L621 192 L589 181 Q595 153 592 120 Z',
  ] },
  { muscle: 'trapezius', paths: [
    'M584 177 Q572 197 514 219 Q570 235 585 284 L620 350 L627 361 L634 350 L669 284 Q684 235 740 219 Q682 197 670 177 L652 192 L627 205 L602 192 Z',
  ] },
  { muscle: 'back', mirrored: true, paths: [
    'M510 318 Q565 330 615 360 L604 405 L575 449 L553 477 Q540 425 523 402 Q508 370 510 318 Z',
    'M564 261 Q582 275 589 299 L565 315 L549 285 Z',
  ] },
  { muscle: 'triceps', mirrored: true, paths: [
    'M478 307 Q501 315 503 346 Q496 391 465 426 L446 440 Q435 415 431 386 Q429 345 450 326 Z',
  ] },
  FOREARMS,
  { muscle: 'lower_back', mirrored: true, paths: [
    'M600 386 L622 372 L622 529 L601 510 L584 473 L588 421 Z',
  ] },
  { muscle: 'glutes', mirrored: true, paths: [
    'M547 505 Q586 506 622 548 L621 606 Q603 635 555 636 L505 647 Q507 590 526 545 Z',
  ] },
  { muscle: 'hamstrings', mirrored: true, paths: [
    'M516 647 Q559 640 619 620 Q615 689 594 748 L577 819 L559 850 L533 820 L510 780 Q491 725 501 678 Z',
  ] },
  { muscle: 'calves', mirrored: true, paths: [
    'M523 850 Q540 831 556 845 Q578 884 577 934 Q575 971 549 999 L529 1010 L510 988 Q478 960 478 918 Q480 876 502 850 Z',
  ] },
];

/** Decorative overview; the surrounding summary retains its front/back labels. */
export function DetailedMuscleOverview({ selectedMuscles, view, accent = '#355CFF', size = 142 }: {
  selectedMuscles: readonly string[];
  view: 'front' | 'back';
  accent?: string;
  size?: number;
}) {
  const selected = new Set(selectedMuscles.map(muscleKey));
  const regions = view === 'front' ? FRONT_REGIONS : BACK_REGIONS;
  const highlighted = regions.filter(region => selected.has('full_body') || selected.has(region.muscle));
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
