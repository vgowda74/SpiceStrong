import React from 'react';
import { View } from 'react-native';
import { Image, type ImageRef } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { EQUIPMENT_PHOTO_ASSETS } from '@/src/workouts/equipmentPhotoAssets';

/** Supplied images are reused verbatim; every physical equipment choice has a product image. */
export function WorkoutEquipmentImage({ equipment, size = 72, preparedImage }: { equipment: string; size?: number; preparedImage?: number | ImageRef }) {
  const photo = Object.prototype.hasOwnProperty.call(EQUIPMENT_PHOTO_ASSETS, equipment)
    ? EQUIPMENT_PHOTO_ASSETS[equipment] : undefined;
  if (photo) return <Image source={preparedImage ?? photo} contentFit="contain" cachePolicy="memory-disk" accessible={false}
    style={{ width: size, height: size, backgroundColor: '#FFFFFF' }} />;
  // Bodyweight has no physical product; do not imply that a mat or other kit is required.
  return <View accessible={false} style={{ width: size, height: size, backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center' }}>
    <Ionicons name={equipment === 'Bodyweight' ? 'body-outline' : 'help-circle-outline'}
      size={Math.round(size * 0.7)} color="#435466" />
  </View>;
}
