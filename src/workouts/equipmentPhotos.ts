import type { ImageSourcePropType } from 'react-native';

const equipmentPhotos = {
  barbell: require('@/assets/images/equipment/barbell.jpg'),
  dumbbells: require('@/assets/images/equipment/dumbbells.jpg'),
  gymRoom: require('@/assets/images/equipment/gym-room.jpg'),
  treadmill: require('@/assets/images/equipment/treadmill-photo.jpg'),
  cableRow: require('@/assets/images/equipment/cable-row.jpg'),
  exerciseKit: require('@/assets/images/equipment/exercise-kit.jpg'),
  yogaMats: require('@/assets/images/equipment/yoga-mats.png'),
  weightBenches: require('@/assets/images/equipment/weight-benches.jpg'),
  foamRoller: require('@/assets/images/equipment/foam-roller.jpg'),
  exerciseBike: require('@/assets/images/equipment/exercise-bike.jpg'),
  kettlebell: require('@/assets/images/equipment/kettlebell.jpg'),
  abWheel: require('@/assets/images/equipment/ab-wheel.jpg'),
  resistanceBand: require('@/assets/images/equipment/resistance-band.jpg'),
} satisfies Record<string, ImageSourcePropType>;

export function getEquipmentPhoto(id: string): ImageSourcePropType {
  const key = id.toLowerCase();
  if (key.includes('kettlebell')) return equipmentPhotos.kettlebell;
  if (key.includes('dumbbell')) return equipmentPhotos.dumbbells;
  if (key.includes('barbell') || key.includes('ez-bar') || key.includes('trap-bar') || key.includes('weight-plate')) return equipmentPhotos.barbell;
  if (key.includes('bench')) return equipmentPhotos.weightBenches;
  if (key.includes('band') || key.includes('suspension') || key.includes('ring')) return equipmentPhotos.resistanceBand;
  if (key.includes('wheel')) return equipmentPhotos.abWheel;
  if (key.includes('roller')) return equipmentPhotos.foamRoller;
  if (key.includes('mat')) return equipmentPhotos.yogaMats;
  if (key.includes('jump-rope')) return equipmentPhotos.exerciseKit;
  if (key.includes('ball')) return equipmentPhotos.exerciseKit;
  if (key.includes('treadmill')) return equipmentPhotos.treadmill;
  if (key.includes('bike')) return equipmentPhotos.exerciseBike;
  if (key.includes('cable') || key.includes('pulldown') || key.includes('row')) return equipmentPhotos.cableRow;
  return equipmentPhotos.gymRoom;
}

export const EQUIPMENT_PHOTO_CREDITS = [
  { title: 'Man lifting a heavy barbell', credit: 'Binyamin Mellish · CC0', url: 'https://commons.wikimedia.org/wiki/File:Man_lifting_a_heavy_barbell.jpg' },
  { title: 'Brightly colored kettlebells and dumbbells', credit: 'Shixart1985 · CC BY 2.0', url: 'https://commons.wikimedia.org/wiki/File:Brightly_colored_kettlebells_and_dumbbells.jpg' },
  { title: 'Gym Equipment', credit: 'Teddyhtsai · CC0', url: 'https://commons.wikimedia.org/wiki/File:Gym_Equipment.jpg' },
  { title: 'Treadmills', credit: 'Wikideas1 · CC0', url: 'https://commons.wikimedia.org/wiki/File:Treadmills.webp' },
  { title: 'Woman using a seated cable row machine at the gym', credit: 'Miguel Angel Omaña Rojas · CC0', url: 'https://commons.wikimedia.org/wiki/File:Woman_using_a_seated_cable_row_machine_at_the_gym.jpg' },
  { title: 'Exercise equipment: ball, light dumbbells, jump rope', credit: 'CDC / Debora Cartagena · Public domain', url: 'https://commons.wikimedia.org/wiki/File:Exercise_equipment_(rubber_ball,_light-weight_dumbbells,_jump_rope).jpg' },
  { title: 'Yoga mats', credit: 'Sha89sha · CC0', url: 'https://commons.wikimedia.org/wiki/File:Yoga_mats.png' },
  { title: 'Weight benches', credit: 'Wikideas1 · CC0', url: 'https://commons.wikimedia.org/wiki/File:Weight_benches.webp' },
  { title: 'Foam rolling', credit: 'Roger Mommaerts · CC BY-SA 2.0', url: 'https://commons.wikimedia.org/wiki/File:Foam_rolling.jpg' },
  { title: 'The exercise bike', credit: 'Barry Pousman · CC BY 2.0', url: 'https://commons.wikimedia.org/wiki/File:The_exercise_bike_(6105580416).jpg' },
  { title: 'Kettlebell', credit: 'Filippo Fantolini · Public domain', url: 'https://commons.wikimedia.org/wiki/File:Kettlebell.JPG' },
  { title: 'Ab roller', credit: 'Wikideas1 · CC0', url: 'https://commons.wikimedia.org/wiki/File:Ab_roller.webp' },
  { title: 'Woman exercising with resistance band', credit: 'Shixart1985 · CC BY 2.0', url: 'https://commons.wikimedia.org/wiki/File:Woman_exercising_with_resistance_band_in_a_gym_setting.jpg' },
] as const;
