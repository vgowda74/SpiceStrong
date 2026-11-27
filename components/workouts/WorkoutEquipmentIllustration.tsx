import React from 'react';
import { Image } from 'expo-image';
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Rect } from 'react-native-svg';
import { EQUIPMENT_PHOTO_ASSETS } from '@/src/workouts/equipmentPhotoAssets';

const STEEL = '#546579';
const FILL = '#CFD8E2';
const ACCENT = '#3A6CE0';

/** Supplied or licensed product photos; original drawings for other supported gear. */
export function WorkoutEquipmentIllustration({ equipment, size = 62 }: { equipment: string; size?: number }) {
  const photo = Object.prototype.hasOwnProperty.call(EQUIPMENT_PHOTO_ASSETS, equipment)
    ? EQUIPMENT_PHOTO_ASSETS[equipment] : undefined;
  if (photo) return <Image source={photo} contentFit="contain" cachePolicy="memory-disk" accessible={false}
    style={{ width: size, height: size, backgroundColor: '#FFFFFF' }} />;
  let drawing: React.ReactNode;
  switch (equipment) {
    case 'Dumbbells':
      drawing = <><Rect x={30} y={45} width={40} height={10} rx={3} fill={STEEL} />{[19, 29, 63, 73].map(x => <Rect key={x} x={x} y={x === 19 || x === 73 ? 33 : 25} width={8} height={x === 19 || x === 73 ? 34 : 50} rx={3} fill={ACCENT} />)}</>;
      break;
    case 'Kettlebell':
      drawing = <><Path d="M34 40V31a16 16 0 0 1 32 0v9h-8v-9a8 8 0 0 0-16 0v9Z" fill={STEEL} /><Path d="M31 40Q50 31 69 40L77 68Q79 85 50 85T23 68Z" fill={ACCENT} /></>;
      break;
    case 'Barbell':
      drawing = <><Rect x={8} y={47} width={84} height={6} rx={2} fill={STEEL} />{[19, 29, 63, 73].map(x => <Rect key={x} x={x} y={x === 19 || x === 73 ? 32 : 22} width={8} height={x === 19 || x === 73 ? 36 : 56} rx={2} fill={ACCENT} />)}</>;
      break;
    case 'Weight Plate':
      drawing = <><Circle cx={50} cy={50} r={33} fill={ACCENT} /><Circle cx={50} cy={50} r={10} fill="#F3F5F6" /><Path d="M33 30Q50 18 67 30M27 60Q28 73 41 76M73 60Q72 73 59 76" fill="none" stroke={FILL} strokeWidth={6} /></>;
      break;
    case 'Bench':
      drawing = <><Polygon points="16,40 63,28 86,41 39,55" fill={ACCENT} /><Path d="M23 48v29m51-29v29M13 78h25m26 0h25M24 64h50" fill="none" stroke={STEEL} strokeWidth={6} /></>;
      break;
    case 'Chair':
      drawing = <><Rect x={25} y={17} width={43} height={33} rx={5} fill={ACCENT} /><Path d="M28 47v37m37-37v37m-35-28h43v10H29" fill={FILL} stroke={STEEL} strokeWidth={5} /></>;
      break;
    case 'Box':
      drawing = <><Polygon points="20,34 61,21 81,35 40,49" fill={FILL} /><Polygon points="20,34 40,49 40,81 20,65" fill={STEEL} /><Polygon points="40,49 81,35 81,69 40,81" fill={ACCENT} /><Path d="M55 56l13-4" stroke={FILL} strokeWidth={5} /></>;
      break;
    case 'Backpack':
      drawing = <><Path d="M38 22v-5h24v5M27 30Q17 36 18 65l7 10m48-45q10 6 9 35l-7 10" fill="none" stroke={STEEL} strokeWidth={5} /><Rect x={27} y={22} width={46} height={63} rx={12} fill={ACCENT} /><Rect x={34} y={54} width={32} height={23} rx={5} fill={FILL} /><Line x1={34} y1={61} x2={65} y2={61} stroke={STEEL} strokeWidth={3} /></>;
      break;
    case 'Resistance band':
      drawing = <><Ellipse cx={50} cy={50} rx={23} ry={34} fill="none" stroke={ACCENT} strokeWidth={9} /><Ellipse cx={50} cy={50} rx={14} ry={26} fill="none" stroke={STEEL} strokeWidth={2} /></>;
      break;
    case 'Battle Ropes':
      drawing = <><Path d="M19 76Q7 55 25 49T40 29Q33 15 52 16M42 82Q28 67 47 58T61 35Q56 23 76 22" fill="none" stroke={ACCENT} strokeWidth={7} /><Path d="M17 76l6 9m17-4 7 10" stroke={STEEL} strokeWidth={9} /></>;
      break;
    case 'Cable':
      drawing = <><Path d="M20 85V17h58v68M12 85h76" fill="none" stroke={STEEL} strokeWidth={5} /><Rect x={31} y={54} width={30} height={25} rx={2} fill={ACCENT} /><Path d="M32 61h28m-28 8h28m-28 8h28M48 54V24h22v31" fill="none" stroke={FILL} strokeWidth={3} /><Circle cx={48} cy={24} r={5} fill={STEEL} /><Path d="M62 58h16l-3 8H65Z" fill={ACCENT} /></>;
      break;
    case 'Machine':
      drawing = <><Path d="M20 85V17h26v49h26v19M12 85h76M44 25h25l12 22M69 25V15" fill="none" stroke={STEEL} strokeWidth={5} /><Rect x={24} y={29} width={16} height={39} rx={2} fill={ACCENT} /><Rect x={51} y={56} width={24} height={9} rx={3} fill={ACCENT} /><Path d="M27 38h10m-10 9h10m-10 9h10" stroke={FILL} strokeWidth={2} /></>;
      break;
    case 'Squat Rack':
      drawing = <><Path d="M24 85V17h52v68M12 85h25m26 0h25M27 36h46M27 58h46" fill="none" stroke={STEEL} strokeWidth={5} /><Path d="M9 39h82" stroke={ACCENT} strokeWidth={5} /><Rect x={13} y={28} width={8} height={23} rx={2} fill={ACCENT} /><Rect x={79} y={28} width={8} height={23} rx={2} fill={ACCENT} /></>;
      break;
    case 'Pull-up Bar':
      drawing = <><Path d="M17 82V24h66v58M9 82h18m46 0h18" fill="none" stroke={STEEL} strokeWidth={5} /><Path d="M11 28l14-8h50l14 8" fill="none" stroke={ACCENT} strokeWidth={8} /></>;
      break;
    case 'Dip Bars':
      drawing = <><Path d="M18 83V37q0-8 8-8h17M56 83V30q0-8 8-8h17M10 83h29m9 0h32" fill="none" stroke={STEEL} strokeWidth={6} /><Path d="M28 29h18m20-7h18" stroke={ACCENT} strokeWidth={8} /></>;
      break;
    case 'Landmine':
      drawing = <><Ellipse cx={25} cy={81} rx={19} ry={8} fill={STEEL} /><Path d="M24 79 77 24" stroke={STEEL} strokeWidth={7} /><Path d="m69 20 16 15m-22-8 15 15" stroke={ACCENT} strokeWidth={8} /><Circle cx={25} cy={80} r={6} fill={FILL} /></>;
      break;
    case 'Bicycle':
      drawing = <><Circle cx={24} cy={66} r={18} fill="none" stroke={STEEL} strokeWidth={4} /><Circle cx={77} cy={66} r={18} fill="none" stroke={STEEL} strokeWidth={4} /><Path d="m24 66 18-30 16 30H24l31-25h14l8 25M41 35h-8m32 6 4-13h10" fill="none" stroke={ACCENT} strokeWidth={4} /><Circle cx={57} cy={66} r={5} fill={STEEL} /></>;
      break;
    case 'Medicine Ball':
      drawing = <><Circle cx={50} cy={50} r={31} fill={ACCENT} /><Path d="M20 50h60M50 19q-30 31 0 62M50 19q30 31 0 62" fill="none" stroke={FILL} strokeWidth={4} /></>;
      break;
    case 'Stability Ball':
      drawing = <><Circle cx={50} cy={50} r={36} fill={ACCENT} /><Path d="M17 42q33-14 66 0M15 54q35-14 70 0M19 66q31-12 62 0" fill="none" stroke={FILL} strokeWidth={3} /></>;
      break;
    case 'Foam Roller':
      drawing = <><Path d="M23 27h51v46H23Z" fill={ACCENT} /><Ellipse cx={74} cy={50} rx={13} ry={23} fill={STEEL} /><Ellipse cx={23} cy={50} rx={13} ry={23} fill={FILL} /><Ellipse cx={23} cy={50} rx={5} ry={10} fill={STEEL} /><Path d="M40 29v42m12-42v42" stroke={FILL} strokeWidth={3} /></>;
      break;
    case 'Sled':
      drawing = <><Path d="M15 82h67l7-6M22 72V30m49 42V25M19 69h58" fill="none" stroke={STEEL} strokeWidth={6} /><Ellipse cx={49} cy={64} rx={20} ry={7} fill={ACCENT} /><Ellipse cx={49} cy={56} rx={20} ry={7} fill={FILL} /><Path d="M49 61V39" stroke={STEEL} strokeWidth={5} /></>;
      break;
    case 'Slider':
      drawing = <><Ellipse cx={32} cy={52} rx={21} ry={28} transform="rotate(-15 32 52)" fill={ACCENT} /><Ellipse cx={70} cy={52} rx={18} ry={25} transform="rotate(15 70 52)" fill={STEEL} /><Path d="m23 36 6 30m36-30 6 26" stroke={FILL} strokeWidth={4} /></>;
      break;
    case 'TRX':
      drawing = <><Circle cx={50} cy={17} r={6} fill={STEEL} /><Path d="M49 23 29 68m22-45 20 45" stroke="#C28B22" strokeWidth={5} /><Path d="M20 67h20v14H20Zm40 0h20v14H60Z" fill="none" stroke={STEEL} strokeWidth={5} /></>;
      break;
    case 'Towel':
      drawing = <><Path d="m23 20 54 9-10 58-54-9Z" fill={FILL} stroke={STEEL} strokeWidth={2} /><Path d="m20 39 54 9m-56 0 54 9" stroke={ACCENT} strokeWidth={6} /><Path d="m16 80-1 6m11-4-1 6m11-4-1 6m11-4-1 6m11-4-1 6" stroke={STEEL} strokeWidth={2} /></>;
      break;
    case 'Wall':
      drawing = <><Rect x={14} y={18} width={72} height={65} rx={2} fill={FILL} stroke={STEEL} strokeWidth={3} /><Path d="M14 39h72M14 61h72M37 18v21m25-21v21M26 39v22m25-22v22m24-22v22M37 61v22m25-22v22" fill="none" stroke={STEEL} strokeWidth={3} /></>;
      break;
    case 'Wrist Roller':
      drawing = <><Path d="M18 24h64" stroke={STEEL} strokeWidth={10} /><Path d="M50 25v37" stroke={ACCENT} strokeWidth={3} /><Ellipse cx={50} cy={75} rx={22} ry={9} fill={ACCENT} /><Ellipse cx={50} cy={72} rx={22} ry={9} fill={FILL} /><Circle cx={50} cy={72} r={4} fill={STEEL} /></>;
      break;
    case 'Dowel':
      drawing = <><Path d="m23 79 54-57" stroke="#B58B5C" strokeWidth={9} /><Path d="m23 79 54-57" stroke="#E8C79F" strokeWidth={3} /></>;
      break;
    case 'Pole':
      drawing = <><Path d="M50 17v65" stroke={STEEL} strokeWidth={7} /><Path d="M37 83h26" stroke={ACCENT} strokeWidth={5} /></>;
      break;
    case 'Bodyweight':
      drawing = <><Circle cx={50} cy={50} r={32} fill="none" stroke={ACCENT} strokeWidth={4} /><Path d="m32 50 12 12 25-27" fill="none" stroke={ACCENT} strokeWidth={7} /></>;
      break;
    default:
      drawing = <Rect x={24} y={24} width={52} height={52} rx={10} fill={FILL} stroke={STEEL} strokeWidth={3} />;
  }
  return <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
    <G strokeLinecap="round" strokeLinejoin="round">{drawing}</G>
  </Svg>;
}
